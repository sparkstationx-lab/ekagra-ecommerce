import Razorpay from 'razorpay';
import { handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';
import { getOptionalAuthUser, getSupabaseServiceClient } from '../_shared/supabase.ts';
import { calculateAuthoritativeCheckout } from '../_shared/commerceCalc.ts';

function generateOrderNumber(): string {
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase();
  return `EKG-${y}${m}${d}-${rand}`;
}

function generateTrackingNumber(): string {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
  return `EKGTRK${rand}`;
}

/**
 * Supabase Edge Function: razorpay-create-order
 * Uses Razorpay Node SDK exclusively inside the Edge Function to create an
 * authoritative server-priced Razorpay order and a Pending Payment record in Supabase.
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
      return jsonResponse(
        req,
        { error: 'Razorpay credentials are not configured in Edge Function secrets.' },
        503,
      );
    }

    const body = await req.json();
    const customerName = String(body.customerName || '').trim();
    const customerEmail = String(body.customerEmail || '').trim().toLowerCase();
    const customerPhone = String(body.customerPhone || '').trim();
    const shippingAddress = body.shippingAddress || {};
    const billingAddress = body.billingAddress || shippingAddress;
    const customerGstin = body.customerGstin ? String(body.customerGstin).trim().toUpperCase() : null;

    if (!customerName || !customerEmail || !customerPhone) {
      return jsonResponse(req, { error: 'Customer name, email, and phone are required.' }, 400);
    }
    if (!shippingAddress.line1 || !shippingAddress.city || !shippingAddress.state || !shippingAddress.pinCode) {
      return jsonResponse(req, { error: 'Complete shipping address is required.' }, 400);
    }

    const supa = getSupabaseServiceClient();
    const authUser = await getOptionalAuthUser(req, supa);

    // 1. Compute authoritative prices, coupon discount, shipping, and Indian GST from Supabase DB
    const summary = await calculateAuthoritativeCheckout(supa, {
      items: body.items,
      couponCode: body.couponCode,
      state: shippingAddress.state,
      pinCode: shippingAddress.pinCode,
      shippingMethodId: body.shippingMethodId,
      paymentMethod: 'Razorpay',
    });

    if (summary.totalAmount <= 0) {
      return jsonResponse(req, { error: 'Payable total must be greater than ₹0.' }, 400);
    }

    const orderId = `ord_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
    const orderNumber = generateOrderNumber();
    const trackingNumber = generateTrackingNumber();
    const amountPaise = Math.max(100, Math.round(summary.totalAmount * 100));

    // 2. Initialize Razorpay Node SDK inside Supabase Edge Function ONLY
    const razorpay = new Razorpay({
      key_id: keyId,
      key_secret: keySecret,
    });

    const rzpOrder = await razorpay.orders.create({
      amount: amountPaise,
      currency: 'INR',
      receipt: orderNumber.slice(0, 40),
      notes: {
        order_id: orderId,
        order_number: orderNumber,
        customer_email: customerEmail,
      },
    });

    const estDaysMax = summary.selectedShippingMethod?.estimated_days_max ?? 7;
    const estimatedDeliveryDate = new Date(Date.now() + estDaysMax * 86400 * 1000)
      .toISOString()
      .slice(0, 10);

    // 3. Persist Pending Payment order in Supabase public.orders
    const { error: orderErr } = await supa.from('orders').insert({
      id: orderId,
      order_number: orderNumber,
      user_id: authUser?.id || null,
      customer_name: customerName,
      customer_email: customerEmail,
      customer_phone: customerPhone,
      shipping_address: shippingAddress,
      billing_address: billingAddress,
      customer_gstin: customerGstin,
      subtotal: summary.subtotal,
      discount: summary.discount,
      coupon_code: summary.appliedCoupon?.code || null,
      shipping_zone_name: summary.shippingZone?.name || null,
      shipping_method_name: summary.selectedShippingMethod?.name || null,
      shipping_fee: summary.shippingFee,
      cod_fee: 0,
      taxable_amount: summary.gst.taxableAmount,
      gst_type: summary.gst.gstType,
      gst_rate: summary.gst.gstRate,
      cgst_amount: summary.gst.cgstAmount,
      sgst_amount: summary.gst.sgstAmount,
      igst_amount: summary.gst.igstAmount,
      gst_amount: summary.gst.gstAmount,
      total_amount: summary.totalAmount,
      payment_method: 'Razorpay',
      payment_status: 'Pending',
      payment_reference: rzpOrder.id,
      razorpay_order_id: rzpOrder.id,
      status: 'Pending Payment',
      tracking_number: trackingNumber,
      estimated_delivery: estimatedDeliveryDate,
      timeline: [
        {
          status: 'Pending Payment',
          at: new Date().toISOString(),
          note: `Razorpay order ${rzpOrder.id} initialized`,
        },
      ],
    });

    if (orderErr) {
      throw Object.assign(new Error(`Failed to persist pending order: ${orderErr.message}`), { status: 500 });
    }

    // 4. Persist order line items
    const itemRows = summary.items.map((it, idx) => ({
      id: `${orderId}_item_${idx + 1}`,
      order_id: orderId,
      product_id: it.productId,
      slug: it.slug,
      sku: it.sku,
      name: it.name,
      image: it.image,
      unit_price: it.unitPrice,
      quantity: it.quantity,
      selected_size: it.selectedSize,
      selected_paper: it.selectedPaper,
      selected_design: it.selectedDesign,
    }));

    const { error: itemsErr } = await supa.from('order_items').insert(itemRows);
    if (itemsErr) {
      throw Object.assign(new Error(`Failed to persist order items: ${itemsErr.message}`), { status: 500 });
    }

    // 5. Record initial transaction + status history
    await Promise.all([
      supa.from('payment_transactions').insert({
        order_id: orderId,
        order_number: orderNumber,
        razorpay_order_id: rzpOrder.id,
        amount: summary.totalAmount,
        currency: 'INR',
        status: 'created',
        method: 'Razorpay',
        raw_payload: rzpOrder,
      }),
      supa.from('order_status_history').insert({
        order_id: orderId,
        previous_status: null,
        new_status: 'Pending Payment',
        tracking_number: trackingNumber,
        note: `Awaiting Razorpay payment (${rzpOrder.id})`,
        changed_by: authUser?.id || null,
        changed_by_email: authUser?.email || customerEmail,
      }),
    ]);

    return jsonResponse(req, {
      orderId,
      orderNumber,
      razorpayOrderId: rzpOrder.id,
      amount: rzpOrder.amount,
      currency: rzpOrder.currency,
      keyId,
      summary,
    }, 201);
  } catch (err) {
    const status = typeof (err as { status?: number })?.status === 'number'
      ? (err as { status: number }).status
      : 500;
    return jsonResponse(
      req,
      { error: err instanceof Error ? err.message : 'Unable to create Razorpay order.' },
      status,
    );
  }
});
