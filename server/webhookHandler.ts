import { getRazorpayCredentials, verifyRazorpayWebhookSignature } from './razorpay.ts';
import {
  deductStockForOrderOnce,
  ensureShiprocketShipmentForOrder,
  recordOrUpdateTransactionAwaited,
} from './orderOps.ts';
import { findOrderByIdentifiers, getDb, persistDb } from './store.ts';
import {
  claimWebhookEventInSupabase,
  fetchProductsFromSupabase,
  findOrderInSupabase,
  isSupabaseServerConfigured,
  releaseWebhookEventInSupabase,
  syncOrderToSupabase,
  tryClaimOrderPaidInSupabase,
} from './supabase.ts';

export interface WebhookHandleResult {
  statusCode: number;
  body: Record<string, unknown>;
}

/**
 * Verifies and processes a raw Razorpay webhook request.
 * Strictly requires the untouched raw request Buffer so HMAC-SHA256 verification
 * always matches Razorpay's exact signed payload bytes.
 */
export async function handleRazorpayWebhookRaw(params: {
  rawBody: unknown;
  signatureHeader: string;
  eventIdHeader?: string;
}): Promise<WebhookHandleResult> {
  const { webhookConfigured } = getRazorpayCredentials();
  if (!webhookConfigured) {
    return {
      statusCode: 503,
      body: { error: 'Razorpay webhook secret is not configured on the server.' },
    };
  }

  if (!Buffer.isBuffer(params.rawBody) || params.rawBody.length === 0) {
    return {
      statusCode: 400,
      body: { error: 'Missing raw webhook request body.' },
    };
  }

  const signature = (params.signatureHeader || '').trim();
  if (!verifyRazorpayWebhookSignature(params.rawBody, signature)) {
    return {
      statusCode: 401,
      body: { error: 'Invalid webhook signature.' },
    };
  }

  let payload: Record<string, any>;
  try {
    payload = JSON.parse(params.rawBody.toString('utf8'));
  } catch {
    return {
      statusCode: 400,
      body: { error: 'Malformed webhook JSON payload.' },
    };
  }

  const eventType = String(payload?.event || '');
  const paymentEntity = payload?.payload?.payment?.entity;
  const orderEntity = payload?.payload?.order?.entity;
  const refundEntity = payload?.payload?.refund?.entity;

  const entityId = String(refundEntity?.id || paymentEntity?.id || orderEntity?.id || '');
  const eventId = (params.eventIdHeader || '').trim() || `${eventType}:${entityId}`;
  const useSupabase = isSupabaseServerConfigured();

  let claimedInSupabase = false;
  if (useSupabase) {
    const claim = await claimWebhookEventInSupabase({
      eventId,
      eventType,
      payload,
    });
    if (claim.duplicate) {
      return { statusCode: 200, body: { received: true, duplicate: true } };
    }
    if (!claim.claimed) {
      return {
        statusCode: 502,
        body: { error: 'Unable to record webhook event in database.' },
      };
    }
    claimedInSupabase = true;
  } else {
    const store = getDb();
    if (store.webhookEvents.some((ev) => ev.id === eventId)) {
      return { statusCode: 200, body: { received: true, duplicate: true } };
    }
  }

  try {
    const gatewayOrderId = String(paymentEntity?.order_id || orderEntity?.id || '');
    const gatewayPaymentId = String(paymentEntity?.id || refundEntity?.payment_id || '');
    const notes = (paymentEntity?.notes || orderEntity?.notes || {}) as Record<string, string>;
    const internalOrderId = String(notes.internal_order_id || '');

    const order = useSupabase
      ? (
          await findOrderInSupabase({
            gatewayOrderId: gatewayOrderId || null,
            gatewayPaymentId: gatewayPaymentId || null,
            internalOrderId: internalOrderId || null,
          })
        ).order
      : findOrderByIdentifiers(getDb(), {
          gatewayOrderId: gatewayOrderId || null,
          gatewayPaymentId: gatewayPaymentId || null,
          internalOrderId: internalOrderId || null,
        }) || null;

    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      const paidPaise = Number(paymentEntity?.amount || orderEntity?.amount_paid || 0);
      const currency = String(paymentEntity?.currency || orderEntity?.currency || 'INR').toUpperCase();

      if (order) {
        const expectedPaise = Math.round(order.totalAmount * 100);
        if (currency !== 'INR' || paidPaise !== expectedPaise) {
          console.error(
            `[Razorpay Webhook] Amount/currency mismatch for ${order.orderNumber}: expected ${expectedPaise} INR, got ${paidPaise} ${currency}`,
          );
          return {
            statusCode: 400,
            body: { error: 'Webhook payment amount mismatch.' },
          };
        }

        const nextStatus = order.status === 'Pending Payment' ? 'Confirmed' : order.status;
        const nextGatewayOrderId = gatewayOrderId || order.gatewayOrderId || null;
        const nextGatewayPaymentId = gatewayPaymentId || order.gatewayPaymentId || null;
        const nextReference = gatewayPaymentId || gatewayOrderId || order.paymentReference;

        let wonPaidTransition = false;
        if (useSupabase) {
          wonPaidTransition = await tryClaimOrderPaidInSupabase({
            orderId: order.id,
            gatewayOrderId: nextGatewayOrderId,
            gatewayPaymentId: nextGatewayPaymentId,
            paymentReference: nextReference,
            nextStatus,
          });
        } else {
          wonPaidTransition = order.paymentStatus !== 'Paid';
        }

        if (wonPaidTransition) {
          order.paymentStatus = 'Paid';
          order.status = nextStatus;
          order.gatewayOrderId = nextGatewayOrderId;
          order.gatewayPaymentId = nextGatewayPaymentId;
          order.paymentReference = nextReference;

          const products = useSupabase
            ? (await fetchProductsFromSupabase(true)).products
            : getDb().products;

          const stockResult = await deductStockForOrderOnce({
            order,
            products,
            note: `Razorpay webhook ${eventType} (${gatewayPaymentId})`,
            claimOrderInDb: useSupabase,
          });

          order.timeline.push({
            status: order.status,
            timestamp: new Date().toISOString(),
            note: stockResult.ok
              ? `Payment confirmed via Razorpay webhook (${gatewayPaymentId}).`
              : `Payment captured (${gatewayPaymentId}) — manual stock check required: ${stockResult.error}`,
          });

          if (useSupabase) {
            await syncOrderToSupabase(order);
          } else {
            persistDb(getDb());
          }
        }

        await recordOrUpdateTransactionAwaited({
          orderId: order.id,
          orderNumber: order.orderNumber,
          gatewayOrderId: nextGatewayOrderId || '',
          gatewayPaymentId: nextGatewayPaymentId,
          amount: Math.round(paidPaise / 100),
          currency,
          status: 'captured',
          method: String(paymentEntity?.method || 'Razorpay'),
        });

        // Non-fatal, idempotent shipment creation only after verified payment capture
        if (order.paymentStatus === 'Paid' && !order.shiprocketOrderId) {
          await ensureShiprocketShipmentForOrder({
            order,
            requireAutoCreateEnabled: true,
          });
        }
      }
    } else if (eventType === 'payment.failed') {
      if (order && order.paymentStatus !== 'Paid') {
        order.paymentStatus = 'Failed';
        order.timeline.push({
          status: order.status,
          timestamp: new Date().toISOString(),
          note: `Payment failed (${paymentEntity?.error_description || 'Gateway declined'}).`,
        });
        if (useSupabase) {
          await syncOrderToSupabase(order);
        } else {
          persistDb(getDb());
        }
      }
      if (gatewayOrderId) {
        await recordOrUpdateTransactionAwaited({
          orderId: order?.id || null,
          orderNumber: order?.orderNumber || null,
          gatewayOrderId,
          gatewayPaymentId: gatewayPaymentId || null,
          amount: paymentEntity?.amount
            ? Math.round(Number(paymentEntity.amount) / 100)
            : order?.totalAmount || 0,
          status: 'failed',
          method: String(paymentEntity?.method || 'Razorpay'),
          errorReason: String(paymentEntity?.error_description || 'Payment failed'),
        });
      }
    } else if (eventType === 'refund.created' || eventType === 'refund.processed') {
      if (order && refundEntity) {
        const refundedRupees = Math.round(Number(refundEntity.amount || 0) / 100);
        const totalRefund = Math.min(order.totalAmount, Math.max(order.refundAmount || 0, refundedRupees));
        const isFull = totalRefund >= order.totalAmount;
        order.refundAmount = totalRefund;
        order.refundStatus = isFull ? 'Full' : 'Partial';
        order.paymentStatus = isFull ? 'Refunded' : 'Partially Refunded';
        if (isFull) order.status = 'Refunded';
        order.timeline.push({
          status: order.status,
          timestamp: new Date().toISOString(),
          note: `Razorpay refund ${refundEntity.id} (${eventType}) for ₹${refundedRupees}.`,
        });
        if (useSupabase) {
          await syncOrderToSupabase(order);
        } else {
          persistDb(getDb());
        }
      }
    }

    if (!useSupabase) {
      const store = getDb();
      store.webhookEvents.unshift({
        id: eventId,
        event: eventType,
        entityId,
        processedAt: new Date().toISOString(),
      });
      if (store.webhookEvents.length > 1000) {
        store.webhookEvents = store.webhookEvents.slice(0, 1000);
      }
      persistDb(store);
    }

    return { statusCode: 200, body: { received: true } };
  } catch (err) {
    console.error('[Razorpay Webhook] Unexpected processing error:', err);
    if (claimedInSupabase) {
      await releaseWebhookEventInSupabase(eventId);
    }
    return {
      statusCode: 500,
      body: { error: 'Temporary webhook processing error. Please retry.' },
    };
  }
}
