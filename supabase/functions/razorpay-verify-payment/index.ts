import Razorpay from 'razorpay';
import { handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';
import { getSupabaseServiceClient } from '../_shared/supabase.ts';
import { verifyRazorpayCheckoutSignature } from '../_shared/razorpayVerify.ts';

/**
 * Supabase Edge Function: razorpay-verify-payment
 * 1. Verifies HMAC-SHA256 signature (razorpay_order_id | razorpay_payment_id).
 * 2. Fetches authoritative payment details via Razorpay Node SDK to confirm status & amount.
 * 3. Protects against duplicate payment confirmation.
 * 4. Atomically deducts stock via adjust_product_stock RPC & increments coupon usage.
 * 5. Updates orders, payment_transactions, and order_status_history in Supabase.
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

    const body = await req.json();
    const razorpayOrderId = String(body.razorpay_order_id || body.razorpayOrderId || '').trim();
    const razorpayPaymentId = String(body.razorpay_payment_id || body.razorpayPaymentId || '').trim();
    const razorpaySignature = String(body.razorpay_signature || body.razorpaySignature || '').trim();

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return jsonResponse(
        req,
        { error: 'razorpay_order_id, razorpay_payment_id, and razorpay_signature are required.' },
        400,
      );
    }

    // 1. Constant-time HMAC-SHA256 verification
    const signatureValid = await verifyRazorpayCheckoutSignature({
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
      keySecret,
    });

    if (!signatureValid) {
      return jsonResponse(req, { error: 'Invalid Razorpay payment signature.' }, 400);
    }

    const supa = getSupabaseServiceClient();

    // 2. Locate pending order by razorpay_order_id
    const { data: order, error: orderFetchErr } = await supa
      .from('orders')
      .select('*')
      .eq('razorpay_order_id', razorpayOrderId)
      .maybeSingle();

    if (orderFetchErr) {
      throw Object.assign(new Error(`Order lookup failed: ${orderFetchErr.message}`), { status: 500 });
    }
    if (!order) {
      return jsonResponse(req, { error: 'Order not found for the given Razorpay order ID.' }, 404);
    }

    // 3. Duplicate payment protection (idempotent return if already confirmed with same payment)
    if (order.payment_status === 'Paid' && order.razorpay_payment_id === razorpayPaymentId) {
      return jsonResponse(req, { verified: true, duplicate: true, order }, 200);
    }

    const { data: existingTx } = await supa
      .from('payment_transactions')
      .select('id, order_id')
      .eq('razorpay_payment_id', razorpayPaymentId)
      .maybeSingle();

    if (existingTx && existingTx.order_id && existingTx.order_id !== order.id) {
      return jsonResponse(
        req,
        { error: 'This Razorpay payment ID is already associated with another order.' },
        409,
      );
    }

    // 4. Authoritative verification against Razorpay API via Razorpay Node SDK
    const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
    const rzpPayment = await razorpay.payments.fetch(razorpayPaymentId);

    if (rzpPayment.order_id !== razorpayOrderId) {
      return jsonResponse(req, { error: 'Payment does not belong to this Razorpay order.' }, 400);
    }

    const expectedPaise = Math.round(Number(order.total_amount) * 100);
    if (Number(rzpPayment.amount) !== expectedPaise) {
      return jsonResponse(req, { error: 'Paid amount does not match order total.' }, 400);
    }

    if (rzpPayment.status !== 'captured' && rzpPayment.status !== 'authorized') {
      return jsonResponse(
        req,
        { error: `Payment is not completed (status: ${rzpPayment.status}).` },
        400,
      );
    }

    // 5. Fetch order items and atomically deduct stock via PostgreSQL RPC
    const { data: orderItems } = await supa
      .from('order_items')
      .select('product_id, quantity')
      .eq('order_id', order.id);

    for (const item of orderItems || []) {
      const { error: stockErr } = await supa.rpc('adjust_product_stock', {
        p_product_id: item.product_id,
        p_delta: -Math.abs(Number(item.quantity)),
        p_reason: 'order_placed',
        p_reference_id: order.order_number,
        p_note: `Payment verified (${razorpayPaymentId})`,
        p_actor_email: order.customer_email,
      });
      if (stockErr) {
        console.error('[Stock Deduction Warning]', stockErr.message);
      }
    }

    // 6. Atomically record coupon redemption if a coupon was applied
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

    // 7. Mark order Paid & Confirmed + upsert payment transaction + append history
    const nowIso = new Date().toISOString();
    const existingTimeline = Array.isArray(order.timeline) ? order.timeline : [];
    const nextTimeline = [
      ...existingTimeline,
      {
        status: 'Confirmed',
        at: nowIso,
        note: `Payment captured via Razorpay (${rzpPayment.method || 'online'} · ${razorpayPaymentId})`,
      },
    ];

    const { data: updatedOrder, error: updateErr } = await supa
      .from('orders')
      .update({
        payment_status: 'Paid',
        payment_reference: razorpayPaymentId,
        razorpay_payment_id: razorpayPaymentId,
        payment_method: String(rzpPayment.method || order.payment_method || 'Razorpay'),
        status: 'Confirmed',
        timeline: nextTimeline,
      })
      .eq('id', order.id)
      .select('*')
      .single();

    if (updateErr) {
      throw Object.assign(new Error(`Failed to confirm order: ${updateErr.message}`), { status: 500 });
    }

    await Promise.all([
      supa
        .from('payment_transactions')
        .update({
          razorpay_payment_id: razorpayPaymentId,
          razorpay_signature: razorpaySignature,
          status: rzpPayment.status === 'captured' ? 'captured' : 'authorized',
          method: String(rzpPayment.method || 'Razorpay'),
          raw_payload: rzpPayment,
        })
        .eq('razorpay_order_id', razorpayOrderId),
      supa.from('order_status_history').insert({
        order_id: order.id,
        previous_status: order.status,
        new_status: 'Confirmed',
        tracking_number: order.tracking_number,
        note: `Verified Razorpay payment ${razorpayPaymentId}`,
        changed_by: order.user_id || null,
        changed_by_email: order.customer_email,
      }),
    ]);

    return jsonResponse(req, { verified: true, order: updatedOrder }, 200);
  } catch (err) {
    const status = typeof (err as { status?: number })?.status === 'number'
      ? (err as { status: number }).status
      : 500;
    return jsonResponse(
      req,
      { error: err instanceof Error ? err.message : 'Payment verification failed.' },
      status,
    );
  }
});
