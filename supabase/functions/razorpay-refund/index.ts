import Razorpay from 'razorpay';
import { handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';
import { getSupabaseServiceClient, requireAdminUser } from '../_shared/supabase.ts';

/**
 * Supabase Edge Function: razorpay-refund
 * Admin-only server function that initiates partial or full Razorpay refunds
 * via Razorpay Node SDK, updates `refunds`, `payment_transactions`, `orders`,
 * restocks inventory on full refund, and logs to `admin_audit_logs`.
 */
Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'Method not allowed.' }, 405);
  }

  try {
    const keyId = (Deno.env.get('RAZORPAY_KEY_ID') || '').trim();
    const keySecret = (Deno.env.get('RAZORPAY_KEY_SECRET') || '').trim();
    if (!keyId || !keySecret) {
      return jsonResponse(req, { error: 'Razorpay credentials are not configured.' }, 503);
    }

    const supa = getSupabaseServiceClient();
    const admin = await requireAdminUser(req, supa);

    const body = await req.json();
    const orderId = String(body.orderId || '').trim();
    const reason = String(body.reason || 'Admin initiated refund').trim();
    const restockOnFullRefund = body.restock !== false;

    if (!orderId) {
      return jsonResponse(req, { error: 'orderId is required.' }, 400);
    }

    const { data: order, error: orderErr } = await supa
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .maybeSingle();

    if (orderErr) throw Object.assign(new Error(orderErr.message), { status: 500 });
    if (!order) return jsonResponse(req, { error: 'Order not found.' }, 404);
    if (!order.razorpay_payment_id) {
      return jsonResponse(req, { error: 'Order does not have a captured Razorpay payment ID.' }, 400);
    }

    const alreadyRefunded = Number(order.refund_amount || 0);
    const remaining = Math.max(0, Number(order.total_amount) - alreadyRefunded);
    if (remaining <= 0) {
      return jsonResponse(req, { error: 'This order has already been fully refunded.' }, 409);
    }

    const requestedAmount =
      body.amount !== undefined && body.amount !== null
        ? Math.round(Number(body.amount))
        : remaining;

    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0 || requestedAmount > remaining) {
      return jsonResponse(
        req,
        { error: `Refund amount must be between ₹1 and ₹${remaining}.` },
        400,
      );
    }

    // Call Razorpay Node SDK inside Supabase Edge Function ONLY
    const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
    const rzpRefund = await razorpay.payments.refund(order.razorpay_payment_id, {
      amount: requestedAmount * 100,
      speed: 'normal',
      notes: {
        order_id: order.id,
        order_number: order.order_number,
        reason,
        initiated_by: admin.email,
      },
    });

    const { data: txRow } = await supa
      .from('payment_transactions')
      .select('id')
      .eq('razorpay_payment_id', order.razorpay_payment_id)
      .maybeSingle();

    const { data: refundRecord, error: refErr } = await supa
      .from('refunds')
      .insert({
        order_id: order.id,
        payment_transaction_id: txRow?.id || null,
        razorpay_refund_id: rzpRefund.id,
        razorpay_payment_id: order.razorpay_payment_id,
        amount: requestedAmount,
        currency: 'INR',
        status: rzpRefund.status === 'failed' ? 'failed' : 'processed',
        reason,
        initiated_by: admin.id,
        initiated_by_email: admin.email,
        raw_payload: rzpRefund,
      })
      .select('*')
      .single();

    if (refErr) throw Object.assign(new Error(refErr.message), { status: 500 });

    const newTotalRefunded = alreadyRefunded + requestedAmount;
    const isFullRefund = newTotalRefunded >= Number(order.total_amount);

    const timeline = Array.isArray(order.timeline) ? order.timeline : [];
    const { data: updatedOrder } = await supa
      .from('orders')
      .update({
        refund_amount: newTotalRefunded,
        refund_status: isFullRefund ? 'Full' : 'Partial',
        payment_status: isFullRefund ? 'Refunded' : 'Partially Refunded',
        status: isFullRefund ? 'Refunded' : order.status,
        timeline: [
          ...timeline,
          {
            status: isFullRefund ? 'Refunded' : order.status,
            at: new Date().toISOString(),
            note: `Refund ₹${requestedAmount} issued (${rzpRefund.id}) — ${reason}`,
          },
        ],
      })
      .eq('id', order.id)
      .select('*')
      .single();

    await supa
      .from('payment_transactions')
      .update({
        refund_id: rzpRefund.id,
        refund_amount: newTotalRefunded,
        status: isFullRefund ? 'refunded' : 'partially_refunded',
      })
      .eq('razorpay_payment_id', order.razorpay_payment_id);

    // Restock items automatically on full refund when enabled
    if (isFullRefund && restockOnFullRefund && order.status !== 'Cancelled' && order.status !== 'Refunded') {
      const { data: orderItems } = await supa
        .from('order_items')
        .select('product_id, quantity')
        .eq('order_id', order.id);

      for (const item of orderItems || []) {
        await supa.rpc('adjust_product_stock', {
          p_product_id: item.product_id,
          p_delta: Math.abs(Number(item.quantity)),
          p_reason: 'order_refunded',
          p_reference_id: order.order_number,
          p_note: `Restocked after full refund ${rzpRefund.id}`,
          p_actor_email: admin.email,
        });
      }
    }

    await Promise.all([
      supa.from('order_status_history').insert({
        order_id: order.id,
        previous_status: order.status,
        new_status: isFullRefund ? 'Refunded' : order.status,
        tracking_number: order.tracking_number,
        note: `Refund ₹${requestedAmount} (${rzpRefund.id}) — ${reason}`,
        changed_by: admin.id,
        changed_by_email: admin.email,
      }),
      supa.from('admin_audit_logs').insert({
        actor_id: admin.id,
        actor_email: admin.email,
        actor_role: admin.role,
        action: 'order.refund',
        entity_type: 'order',
        entity_id: order.id,
        changes: {
          refundId: rzpRefund.id,
          amount: requestedAmount,
          isFullRefund,
          reason,
        },
      }),
    ]);

    return jsonResponse(req, { refund: refundRecord, order: updatedOrder }, 200);
  } catch (err) {
    const status = typeof (err as { status?: number })?.status === 'number'
      ? (err as { status: number }).status
      : 500;
    return jsonResponse(
      req,
      { error: err instanceof Error ? err.message : 'Refund failed.' },
      status,
    );
  }
});
