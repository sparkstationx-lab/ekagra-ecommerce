import { getSupabaseServiceClient } from '../_shared/supabase.ts';
import { verifyRazorpayWebhookSignature } from '../_shared/razorpayVerify.ts';

/**
 * Supabase Edge Function: razorpay-webhook
 * Handles server-to-server Razorpay webhooks with:
 * - Raw body HMAC-SHA256 signature validation (`x-razorpay-signature`)
 * - Idempotent duplicate event protection via `public.webhook_events`
 * - Automatic synchronization of orders, payment_transactions, refunds, and inventory
 */
Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed.' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const webhookSecret = (Deno.env.get('RAZORPAY_WEBHOOK_SECRET') || '').trim();
  if (!webhookSecret) {
    return new Response(JSON.stringify({ error: 'Webhook secret not configured.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const signatureHeader = req.headers.get('x-razorpay-signature') || '';
  const rawBody = await req.text();

  const valid = await verifyRazorpayWebhookSignature({
    rawBody,
    signatureHeader,
    webhookSecret,
  });

  if (!valid) {
    return new Response(JSON.stringify({ error: 'Invalid webhook signature.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  let event: Record<string, unknown>;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return new Response(JSON.stringify({ error: 'Malformed webhook JSON payload.' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const eventType = String(event.event || '');
  const eventId =
    (req.headers.get('x-razorpay-event-id') || '').trim() ||
    `${eventType}:${String(event.created_at || Date.now())}`;

  const supa = getSupabaseServiceClient();

  // Idempotent duplicate webhook protection using primary key insert
  const { error: dedupeErr } = await supa.from('webhook_events').insert({
    event_id: eventId,
    provider: 'razorpay',
    event_type: eventType,
    payload: event,
  });

  if (dedupeErr) {
    if (dedupeErr.code === '23505') {
      return new Response(JSON.stringify({ received: true, duplicate: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify({ error: `Webhook log error: ${dedupeErr.message}` }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const payload = (event.payload as Record<string, { entity?: Record<string, unknown> }>) || {};
  const paymentEntity = payload.payment?.entity;
  const refundEntity = payload.refund?.entity;

  try {
    if (eventType === 'payment.captured' || eventType === 'order.paid') {
      const rzpOrderId = String(paymentEntity?.order_id || '');
      const rzpPaymentId = String(paymentEntity?.id || '');
      const payMethod = String(paymentEntity?.method || 'Razorpay');

      if (rzpOrderId && rzpPaymentId) {
        const { data: order } = await supa
          .from('orders')
          .select('*')
          .eq('razorpay_order_id', rzpOrderId)
          .maybeSingle();

        if (order && order.payment_status !== 'Paid') {
          const { data: orderItems } = await supa
            .from('order_items')
            .select('product_id, quantity')
            .eq('order_id', order.id);

          for (const item of orderItems || []) {
            await supa.rpc('adjust_product_stock', {
              p_product_id: item.product_id,
              p_delta: -Math.abs(Number(item.quantity)),
              p_reason: 'order_placed',
              p_reference_id: order.order_number,
              p_note: `Synced via Razorpay webhook (${eventType})`,
              p_actor_email: 'razorpay-webhook',
            });
          }

          if (order.coupon_code) {
            const { data: couponRow } = await supa
              .from('coupons')
              .select('id')
              .ilike('code', order.coupon_code)
              .maybeSingle();
            if (couponRow?.id) {
              await supa.rpc('increment_coupon_usage', {
                p_coupon_id: couponRow.id,
                p_order_id: order.id,
                p_user_id: order.user_id || null,
                p_customer_email: order.customer_email,
                p_discount_amount: Number(order.discount || 0),
              });
            }
          }

          const timeline = Array.isArray(order.timeline) ? order.timeline : [];
          await supa
            .from('orders')
            .update({
              payment_status: 'Paid',
              payment_reference: rzpPaymentId,
              razorpay_payment_id: rzpPaymentId,
              payment_method: payMethod,
              status: order.status === 'Pending Payment' ? 'Confirmed' : order.status,
              timeline: [
                ...timeline,
                {
                  status: 'Confirmed',
                  at: new Date().toISOString(),
                  note: `Webhook confirmed payment (${rzpPaymentId})`,
                },
              ],
            })
            .eq('id', order.id);

          await supa.from('order_status_history').insert({
            order_id: order.id,
            previous_status: order.status,
            new_status: 'Confirmed',
            tracking_number: order.tracking_number,
            note: `Razorpay webhook ${eventType} (${rzpPaymentId})`,
            changed_by_email: 'razorpay-webhook',
          });
        }

        await supa
          .from('payment_transactions')
          .update({
            razorpay_payment_id: rzpPaymentId,
            status: 'captured',
            method: payMethod,
            raw_payload: paymentEntity,
          })
          .eq('razorpay_order_id', rzpOrderId);
      }
    } else if (eventType === 'payment.failed') {
      const rzpOrderId = String(paymentEntity?.order_id || '');
      const rzpPaymentId = String(paymentEntity?.id || '');
      const reason = String(paymentEntity?.error_description || paymentEntity?.error_reason || 'Payment failed');

      if (rzpOrderId) {
        await supa
          .from('payment_transactions')
          .update({
            razorpay_payment_id: rzpPaymentId || null,
            status: 'failed',
            error_reason: reason,
            raw_payload: paymentEntity,
          })
          .eq('razorpay_order_id', rzpOrderId);

        await supa
          .from('orders')
          .update({ payment_status: 'Failed' })
          .eq('razorpay_order_id', rzpOrderId)
          .eq('payment_status', 'Pending');
      }
    } else if (eventType === 'refund.processed' || eventType === 'refund.failed') {
      const rzpRefundId = String(refundEntity?.id || '');
      const rzpPaymentId = String(refundEntity?.payment_id || '');
      const refundAmountRupees = Math.round(Number(refundEntity?.amount || 0) / 100);
      const refundStatus = eventType === 'refund.processed' ? 'processed' : 'failed';

      if (rzpRefundId && rzpPaymentId) {
        const { data: order } = await supa
          .from('orders')
          .select('*')
          .eq('razorpay_payment_id', rzpPaymentId)
          .maybeSingle();

        if (order) {
          await supa.from('refunds').upsert(
            {
              order_id: order.id,
              razorpay_refund_id: rzpRefundId,
              razorpay_payment_id: rzpPaymentId,
              amount: Math.max(1, refundAmountRupees),
              currency: 'INR',
              status: refundStatus,
              reason: 'Synced from Razorpay webhook',
              initiated_by_email: 'razorpay-webhook',
              raw_payload: refundEntity,
            },
            { onConflict: 'razorpay_refund_id' },
          );

          if (refundStatus === 'processed') {
            const { data: allProcessed } = await supa
              .from('refunds')
              .select('amount')
              .eq('order_id', order.id)
              .eq('status', 'processed');

            const totalRefunded = (allProcessed || []).reduce((s, r) => s + Number(r.amount || 0), 0);
            const isFull = totalRefunded >= Number(order.total_amount);

            await supa
              .from('orders')
              .update({
                refund_amount: Math.min(totalRefunded, Number(order.total_amount)),
                refund_status: isFull ? 'Full' : 'Partial',
                payment_status: isFull ? 'Refunded' : 'Partially Refunded',
                status: isFull ? 'Refunded' : order.status,
              })
              .eq('id', order.id);

            await supa
              .from('payment_transactions')
              .update({
                refund_id: rzpRefundId,
                refund_amount: totalRefunded,
                status: isFull ? 'refunded' : 'partially_refunded',
              })
              .eq('razorpay_payment_id', rzpPaymentId);
          }
        }
      }
    }

    return new Response(JSON.stringify({ received: true, eventType }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Webhook processing failed.' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    );
  }
});
