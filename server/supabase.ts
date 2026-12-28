import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Order, PaymentTransaction, Product } from '../src/types.ts';
import type { StoreDatabase } from './store.ts';
import { INITIAL_PRODUCTS } from './seed.ts';

let lastSupabaseEnvWarning = '';

function logSupabaseConfigWarningOnce(message: string): void {
  if (lastSupabaseEnvWarning === message) return;
  lastSupabaseEnvWarning = message;
  console.warn(`[Supabase Config] ${message}`);
}

function normalizeSupabaseUrl(raw: string): { url: string; rawPresent: boolean; error?: string } {
  const cleaned = raw.trim().replace(/^['"]+|['"]+$/g, '').trim();
  if (!cleaned) return { url: '', rawPresent: false };

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return {
      url: '',
      rawPresent: true,
      error: 'SUPABASE_URL is not a valid URL. Use https://<project-ref>.supabase.co from Supabase Project Settings → Data API.',
    };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return {
      url: '',
      rawPresent: true,
      error: 'SUPABASE_URL must start with https:// (do not use a postgresql:// connection string).',
    };
  }

  if (parsed.hostname === 'supabase.com' || parsed.hostname === 'app.supabase.com') {
    return {
      url: '',
      rawPresent: true,
      error: 'SUPABASE_URL points to the Supabase Dashboard instead of your Project API URL (https://<project-ref>.supabase.co).',
    };
  }

  // Strip accidental trailing paths such as /rest/v1, /auth/v1, /storage/v1, or trailing slashes
  const normalized = parsed.origin;
  if (parsed.pathname && parsed.pathname !== '/' && parsed.pathname !== '') {
    logSupabaseConfigWarningOnce(
      `Normalized SUPABASE_URL path "${parsed.pathname}" to "${normalized}".`,
    );
  }
  return { url: normalized, rawPresent: true };
}

function getSupabaseEnv() {
  const rawUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '')
    .trim()
    .replace(/^['"]+|['"]+$/g, '')
    .trim();
  const normalized = normalizeSupabaseUrl(rawUrl);
  if (normalized.error) {
    logSupabaseConfigWarningOnce(normalized.error);
  }
  return {
    url: normalized.url,
    serviceRoleKey,
    urlError: normalized.error,
  };
}

export function isSupabaseServerConfigured(): boolean {
  const { url, serviceRoleKey, urlError } = getSupabaseEnv();
  return Boolean(serviceRoleKey && (url || urlError));
}

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export function getSupabaseAdmin(): SupabaseClient | null {
  const { url, serviceRoleKey, urlError } = getSupabaseEnv();
  if (!url || !serviceRoleKey || urlError) return null;
  const sig = `${url}|${serviceRoleKey.slice(0, 12)}`;
  if (!cachedClient || cachedKey !== sig) {
    cachedClient = createClient(url, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
    cachedKey = sig;
  }
  return cachedClient;
}

export async function adjustProductStockInSupabase(params: {
  productId: string;
  delta: number;
  reason: 'order_placed' | 'order_cancelled' | 'order_refunded' | 'manual_adjustment' | 'restock';
  referenceId?: string;
  note?: string;
  actorEmail?: string;
}): Promise<{ ok: boolean; newStock?: number; error?: string }> {
  const { urlError } = getSupabaseEnv();
  if (urlError) return { ok: false, error: urlError };
  const supa = getSupabaseAdmin();
  if (!supa) return { ok: true };

  try {
    const { data, error } = await supa.rpc('adjust_product_stock', {
      p_product_id: params.productId,
      p_delta: params.delta,
      p_reason: params.reason,
      p_reference_id: params.referenceId || null,
      p_note: params.note || '',
      p_actor_email: params.actorEmail || 'system',
    });
    if (error) {
      console.error('[Supabase RPC] adjust_product_stock failed:', error.message);
      return { ok: false, error: error.message };
    }
    const row = Array.isArray(data) ? data[0] : data;
    return {
      ok: true,
      newStock: row && typeof row.new_stock === 'number' ? row.new_stock : undefined,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[Supabase RPC] adjust_product_stock exception:', msg);
    return { ok: false, error: msg };
  }
}

export async function syncProductToSupabase(product: Product): Promise<boolean> {
  const supa = getSupabaseAdmin();
  if (!supa) return false;
  try {
    const { error } = await supa.from('products').upsert({
      id: product.id,
      slug: product.slug,
      sku: product.sku,
      name: product.name,
      category_slug: product.categorySlug,
      category_name: product.categoryName,
      short_description: product.shortDescription,
      description: product.description,
      price: product.price,
      compare_at_price: product.compareAtPrice,
      dimensions: product.dimensions,
      sizes: product.sizes,
      paper_qualities: product.paperQualities,
      page_count: product.pageCount,
      designs: product.designs,
      images: product.images,
      artwork_variant: product.artworkVariant || null,
      hsn_code: product.hsnCode || '4910',
      gst_rate: product.gstRate ?? 12,
      stock: product.stock,
      low_stock_threshold: product.lowStockThreshold ?? 20,
      status: product.status || 'published',
      delivery_days_min: product.deliveryDaysMin,
      delivery_days_max: product.deliveryDaysMax,
    });
    if (error) {
      console.error('[Supabase Sync] Product failed:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[Supabase Sync] Product exception:', err instanceof Error ? err.message : err);
    return false;
  }
}

export async function syncOrderToSupabase(order: Order): Promise<{ ok: boolean; error?: string }> {
  const { urlError } = getSupabaseEnv();
  if (urlError) return { ok: false, error: urlError };
  const supa = getSupabaseAdmin();
  if (!supa) return { ok: false, error: 'Supabase service credentials not configured.' };
  try {
    const baseOrderPayload = buildOrderDbPayload(order);
    const shiprocketPayload = buildShiprocketOrderColumns(order);

    let { error: orderErr } = await supa.from('orders').upsert({
      ...baseOrderPayload,
      idempotency_key: order.idempotencyKey || null,
      ...shiprocketPayload,
    });

    // Safe compatibility fallback if 002_shiprocket_shipping.sql has not been run yet
    if (orderErr && isMissingShiprocketColumnError(orderErr.message)) {
      console.warn(
        '[Supabase Sync] Shiprocket columns missing on public.orders; retrying without them. Run 002_shiprocket_shipping.sql to persist shipment fields.',
      );
      const retry = await supa.from('orders').upsert({
        ...baseOrderPayload,
        idempotency_key: order.idempotencyKey || null,
      });
      orderErr = retry.error;
    }

    // Safe compatibility fallback if an older DB has not yet added idempotency_key
    if (orderErr && orderErr.message.toLowerCase().includes('idempotency_key')) {
      console.warn('[Supabase Sync] orders.idempotency_key column missing; retrying without it. Run 001_ecommerce_schema.sql to enable DB-level duplicate protection.');
      const retry = await supa.from('orders').upsert(baseOrderPayload);
      orderErr = retry.error;
    }

    if (orderErr) {
      console.error('[Supabase Sync] Order failed:', orderErr.message);
      return { ok: false, error: orderErr.message };
    }

    if (Array.isArray(order.items) && order.items.length > 0) {
      const { error: itemsErr } = await supa.from('order_items').upsert(
        order.items.map((item) => ({
          id: item.id,
          order_id: order.id,
          product_id: item.productId,
          slug: item.slug || item.productId,
          name: item.name,
          image: item.image || null,
          unit_price: item.unitPrice,
          quantity: item.quantity,
          selected_size: item.selectedSize || '',
          selected_paper: item.selectedPaper || '',
          selected_design: item.selectedDesign || '',
        })),
      );
      if (itemsErr) {
        console.error('[Supabase Sync] Order items failed:', itemsErr.message);
        return { ok: false, error: itemsErr.message };
      }
    }

    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[Supabase Sync] Order exception:', msg);
    return { ok: false, error: msg };
  }
}

export async function syncTransactionToSupabase(tx: PaymentTransaction): Promise<boolean> {
  const supa = getSupabaseAdmin();
  if (!supa) return false;
  try {
    const { error } = await supa.from('payment_transactions').upsert(
      {
        id: tx.id,
        order_id: tx.orderId,
        order_number: tx.orderNumber,
        gateway_order_id: tx.gatewayOrderId,
        gateway_payment_id: tx.gatewayPaymentId,
        gateway_signature: tx.gatewaySignature || null,
        amount: tx.amount,
        currency: tx.currency,
        status: tx.status,
        method: tx.method,
        refund_id: tx.refundId || null,
        refund_amount: tx.refundAmount,
        error_reason: tx.errorReason || null,
        created_at: tx.createdAt,
      },
      {
        onConflict: tx.gatewayPaymentId ? 'gateway_payment_id' : 'id',
      },
    );
    if (error) {
      console.error('[Supabase Sync] Transaction failed:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[Supabase Sync] Transaction exception:', err instanceof Error ? err.message : err);
    return false;
  }
}

export async function syncWebhookEventToSupabase(params: {
  eventId: string;
  eventType: string;
  payload: unknown;
}): Promise<boolean> {
  const supa = getSupabaseAdmin();
  if (!supa) return false;
  try {
    const { error } = await supa.from('webhook_events').upsert({
      event_id: params.eventId,
      provider: 'razorpay',
      event_type: params.eventType,
      payload: params.payload as Record<string, unknown>,
    });
    if (error) {
      console.error('[Supabase Sync] Webhook event failed:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[Supabase Sync] Webhook event exception:', err instanceof Error ? err.message : err);
    return false;
  }
}

export async function syncRefundToSupabase(params: {
  orderId: string;
  paymentTransactionId?: string | null;
  gatewayRefundId: string;
  gatewayPaymentId: string;
  amount: number;
  status: 'pending' | 'processed' | 'failed';
  reason: string;
  initiatedByEmail: string;
}): Promise<boolean> {
  const supa = getSupabaseAdmin();
  if (!supa) return false;
  try {
    const { error } = await supa.from('refunds').upsert(
      {
        order_id: params.orderId,
        payment_transaction_id: params.paymentTransactionId || null,
        gateway_refund_id: params.gatewayRefundId,
        gateway_payment_id: params.gatewayPaymentId,
        amount: params.amount,
        currency: 'INR',
        status: params.status,
        reason: params.reason,
        initiated_by_email: params.initiatedByEmail,
      },
      { onConflict: 'gateway_refund_id' },
    );
    if (error) {
      console.error('[Supabase Sync] Refund failed:', error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.error('[Supabase Sync] Refund exception:', err instanceof Error ? err.message : err);
    return false;
  }
}

export function mapProductRow(p: Record<string, unknown>): Product {
  const id = String(p.id);
  const seed = INITIAL_PRODUCTS.find((s) => s.id === id);
  const rawImages = Array.isArray(p.images) ? p.images.map(String) : [];
  return {
    id,
    slug: String(p.slug),
    sku: String(p.sku),
    name: String(p.name),
    categorySlug: String(p.category_slug),
    categoryName: String(p.category_name),
    shortDescription: String(p.short_description || ''),
    description: String(p.description || ''),
    price: Number(p.price),
    compareAtPrice: Number(p.compare_at_price || 0),
    dimensions: String(p.dimensions || ''),
    sizes: Array.isArray(p.sizes) ? p.sizes.map(String) : [],
    paperQualities: Array.isArray(p.paper_qualities) ? p.paper_qualities.map(String) : [],
    pageCount: Number(p.page_count || 14),
    designs: Array.isArray(p.designs) ? (p.designs as Product['designs']) : [],
    images: rawImages.length > 0 ? rawImages : seed?.images || [],
    artworkVariant: (p.artwork_variant as string | undefined) || seed?.artworkVariant,
    hsnCode: String(p.hsn_code || '4910'),
    gstRate: Number(p.gst_rate ?? 12),
    stock: Number(p.stock ?? 0),
    lowStockThreshold: Number(p.low_stock_threshold ?? 20),
    status: p.status === 'draft' || p.status === 'archived' ? p.status : 'published',
    deliveryDaysMin: Number(p.delivery_days_min ?? 5),
    deliveryDaysMax: Number(p.delivery_days_max ?? 10),
    createdAt: String(p.created_at || new Date().toISOString()),
  };
}

export function mapOrderRow(row: Record<string, unknown>): Order {
  return {
    id: String(row.id),
    orderNumber: String(row.order_number),
    idempotencyKey: row.idempotency_key ? String(row.idempotency_key) : null,
    customerName: String(row.customer_name),
    customerEmail: String(row.customer_email || ''),
    customerPhone: String(row.customer_phone),
    shippingAddress: row.shipping_address as Order['shippingAddress'],
    billingAddress: (row.billing_address || row.shipping_address) as Order['billingAddress'],
    items: Array.isArray(row.order_items)
      ? row.order_items.map((it: Record<string, unknown>) => ({
          id: String(it.id),
          productId: String(it.product_id),
          slug: String(it.slug || it.product_id),
          name: String(it.name),
          image: it.image ? String(it.image) : undefined,
          unitPrice: Number(it.unit_price),
          quantity: Number(it.quantity),
          selectedSize: String(it.selected_size || ''),
          selectedPaper: String(it.selected_paper || ''),
          selectedDesign: String(it.selected_design || ''),
        }))
      : [],
    subtotal: Number(row.subtotal),
    discount: Number(row.discount || 0),
    shippingFee: Number(row.shipping_fee || 0),
    codFee: Number(row.cod_fee || 0),
    gstAmount: Number(row.gst_amount || 0),
    totalAmount: Number(row.total_amount),
    paymentMethod: row.payment_method === 'Cash on Delivery' ? 'Cash on Delivery' : 'Razorpay',
    paymentStatus: row.payment_status as Order['paymentStatus'],
    paymentReference: String(row.payment_reference || ''),
    gatewayOrderId: row.gateway_order_id ? String(row.gateway_order_id) : null,
    gatewayPaymentId: row.gateway_payment_id ? String(row.gateway_payment_id) : null,
    status: row.status as Order['status'],
    trackingNumber: String(row.tracking_number || ''),
    estimatedDelivery: String(row.estimated_delivery || ''),
    refundAmount: Number(row.refund_amount || 0),
    refundStatus: (row.refund_status as Order['refundStatus']) || 'None',
    stockDeducted: Boolean(row.stock_deducted ?? false),
    shiprocketOrderId: row.shiprocket_order_id ? String(row.shiprocket_order_id) : null,
    shiprocketShipmentId: row.shiprocket_shipment_id ? String(row.shiprocket_shipment_id) : null,
    awbCode: row.awb_code ? String(row.awb_code) : null,
    courierCompanyId: row.courier_company_id ? String(row.courier_company_id) : null,
    courierName: row.courier_name ? String(row.courier_name) : null,
    trackingUrl: row.tracking_url ? String(row.tracking_url) : null,
    labelUrl: row.label_url ? String(row.label_url) : null,
    pickupScheduledAt: row.pickup_scheduled_at ? String(row.pickup_scheduled_at) : null,
    shipmentStatus: row.shipment_status ? String(row.shipment_status) : null,
    shiprocketSyncedAt: row.shiprocket_synced_at ? String(row.shiprocket_synced_at) : null,
    timeline: Array.isArray(row.timeline) ? (row.timeline as Order['timeline']) : [],
    createdAt: String(row.created_at || new Date().toISOString()),
  };
}

export function mapTransactionRow(t: Record<string, unknown>): PaymentTransaction {
  return {
    id: String(t.id),
    orderId: t.order_id ? String(t.order_id) : null,
    orderNumber: t.order_number ? String(t.order_number) : null,
    gatewayOrderId: String(t.gateway_order_id),
    gatewayPaymentId: t.gateway_payment_id ? String(t.gateway_payment_id) : null,
    gatewaySignature: t.gateway_signature ? String(t.gateway_signature) : null,
    amount: Number(t.amount),
    currency: String(t.currency || 'INR'),
    status: t.status as PaymentTransaction['status'],
    method: String(t.method || 'Razorpay'),
    refundId: t.refund_id ? String(t.refund_id) : null,
    refundAmount: Number(t.refund_amount || 0),
    errorReason: t.error_reason ? String(t.error_reason) : null,
    createdAt: String(t.created_at || new Date().toISOString()),
    updatedAt: String(t.updated_at || t.created_at || new Date().toISOString()),
  };
}

function buildOrderDbPayload(order: Order) {
  const storeState = (process.env.STORE_ORIGIN_STATE || 'Madhya Pradesh').trim().toLowerCase();
  const shipState = (order.shippingAddress.state || '').trim().toLowerCase();
  const isIntraState = shipState === storeState;
  const taxableAmount = Math.max(0, order.subtotal - order.gstAmount);
  const halfGst = Math.round(order.gstAmount / 2);

  return {
    id: order.id,
    order_number: order.orderNumber,
    user_id: null,
    customer_name: order.customerName,
    customer_email: order.customerEmail || '',
    customer_phone: order.customerPhone,
    shipping_address: order.shippingAddress,
    billing_address: order.billingAddress || order.shippingAddress,
    customer_gstin: null,
    subtotal: order.subtotal,
    discount: order.discount || 0,
    coupon_code: null,
    shipping_zone_name: 'Pan-India',
    shipping_method_name: order.shippingFee === 0 ? 'Free Standard Delivery' : 'Standard Delivery',
    shipping_fee: order.shippingFee,
    cod_fee: order.codFee || 0,
    taxable_amount: taxableAmount,
    gst_type: isIntraState ? 'CGST+SGST' : 'IGST',
    gst_rate: 12,
    cgst_amount: isIntraState ? halfGst : 0,
    sgst_amount: isIntraState ? order.gstAmount - halfGst : 0,
    igst_amount: isIntraState ? 0 : order.gstAmount,
    gst_amount: order.gstAmount,
    total_amount: order.totalAmount,
    payment_method: order.paymentMethod,
    payment_status: order.paymentStatus,
    payment_reference: order.paymentReference,
    gateway_order_id: order.gatewayOrderId || null,
    gateway_payment_id: order.gatewayPaymentId || null,
    status: order.status,
    tracking_number: order.trackingNumber,
    estimated_delivery: order.estimatedDelivery,
    refund_amount: order.refundAmount ?? 0,
    refund_status: order.refundStatus || 'None',
    stock_deducted: Boolean(order.stockDeducted),
    coupon_counted: false,
    timeline: order.timeline,
    email_confirmation_sent: false,
    created_at: order.createdAt,
  };
}

function buildShiprocketOrderColumns(order: Order) {
  return {
    shiprocket_order_id: order.shiprocketOrderId || null,
    shiprocket_shipment_id: order.shiprocketShipmentId || null,
    awb_code: order.awbCode || null,
    courier_company_id: order.courierCompanyId || null,
    courier_name: order.courierName || null,
    tracking_url: order.trackingUrl || null,
    label_url: order.labelUrl || null,
    pickup_scheduled_at: order.pickupScheduledAt || null,
    shipment_status: order.shipmentStatus || null,
    shiprocket_synced_at: order.shiprocketSyncedAt || null,
  };
}

function isMissingShiprocketColumnError(message: string): boolean {
  const lower = (message || '').toLowerCase();
  return (
    lower.includes('shiprocket_') ||
    lower.includes('awb_code') ||
    lower.includes('courier_company_id') ||
    lower.includes('courier_name') ||
    lower.includes('tracking_url') ||
    lower.includes('label_url') ||
    lower.includes('pickup_scheduled_at') ||
    lower.includes('shipment_status')
  );
}

/**
 * Atomically claims an order for Shiprocket shipment creation so concurrent
 * Razorpay webhook + browser verify requests cannot create duplicate shipments.
 * If 002_shiprocket_shipping.sql has not been applied yet, allows caller to proceed
 * safely (best-effort) and warns in logs.
 */
export async function tryClaimOrderShiprocketSyncInSupabase(orderId: string): Promise<{
  claimed: boolean;
  alreadyClaimed?: boolean;
  migrationMissing?: boolean;
}> {
  const supa = getSupabaseAdmin();
  if (!supa) return { claimed: true };

  const { data, error } = await supa
    .from('orders')
    .update({ shiprocket_synced_at: new Date().toISOString() })
    .eq('id', orderId)
    .is('shiprocket_order_id', null)
    .is('shiprocket_synced_at', null)
    .select('id');

  if (error) {
    if (isMissingShiprocketColumnError(error.message)) {
      console.warn(
        '[Supabase] Shiprocket columns missing; run 002_shiprocket_shipping.sql for DB-level shipment deduplication.',
      );
      return { claimed: false, migrationMissing: true };
    }
    console.error('[Supabase] tryClaimOrderShiprocketSync failed:', error.message);
    return { claimed: false };
  }

  if (Array.isArray(data) && data.length > 0) {
    return { claimed: true };
  }
  return { claimed: false, alreadyClaimed: true };
}

export async function clearOrderShiprocketClaimInSupabase(orderId: string): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa
      .from('orders')
      .update({ shiprocket_synced_at: null })
      .eq('id', orderId)
      .is('shiprocket_order_id', null);
  } catch (err) {
    console.error('[Supabase] clearOrderShiprocketClaim exception:', err instanceof Error ? err.message : err);
  }
}

export async function fetchProductsFromSupabase(
  includeUnpublished = false,
): Promise<{ ok: boolean; products: Product[]; error?: string }> {
  const { urlError } = getSupabaseEnv();
  if (urlError) return { ok: false, products: [], error: urlError };
  const supa = getSupabaseAdmin();
  if (!supa) return { ok: false, products: [], error: 'Supabase service credentials not configured.' };

  let query = supa.from('products').select('*').order('created_at', { ascending: true });
  if (!includeUnpublished) {
    query = query.eq('status', 'published');
  }
  const { data, error } = await query;
  if (error) {
    console.error('[Supabase] fetchProducts failed:', error.message);
    return { ok: false, products: [], error: error.message };
  }
  return {
    ok: true,
    products: (data || []).map((row) => mapProductRow(row as Record<string, unknown>)),
  };
}

export async function fetchProductByKeyFromSupabase(
  key: string,
  includeUnpublished = false,
): Promise<{ ok: boolean; product: Product | null; error?: string }> {
  const { urlError } = getSupabaseEnv();
  if (urlError) return { ok: false, product: null, error: urlError };
  const supa = getSupabaseAdmin();
  if (!supa) return { ok: false, product: null, error: 'Supabase service credentials not configured.' };

  const cleanKey = key.trim();
  if (!cleanKey) return { ok: true, product: null };

  const byId = await supa.from('products').select('*').eq('id', cleanKey).maybeSingle();
  if (byId.error) {
    console.error('[Supabase] fetchProductById failed:', byId.error.message);
    return { ok: false, product: null, error: byId.error.message };
  }
  let row = byId.data;
  if (!row) {
    const bySlug = await supa.from('products').select('*').eq('slug', cleanKey).maybeSingle();
    if (bySlug.error) {
      console.error('[Supabase] fetchProductBySlug failed:', bySlug.error.message);
      return { ok: false, product: null, error: bySlug.error.message };
    }
    row = bySlug.data;
  }
  if (!row) return { ok: true, product: null };
  const mapped = mapProductRow(row as Record<string, unknown>);
  if (!includeUnpublished && mapped.status && mapped.status !== 'published') {
    return { ok: true, product: null };
  }
  return { ok: true, product: mapped };
}

export async function fetchOrdersFromSupabase(limit = 500): Promise<{ ok: boolean; orders: Order[]; error?: string }> {
  const { urlError } = getSupabaseEnv();
  if (urlError) return { ok: false, orders: [], error: urlError };
  const supa = getSupabaseAdmin();
  if (!supa) return { ok: false, orders: [], error: 'Supabase service credentials not configured.' };

  const { data, error } = await supa
    .from('orders')
    .select('*, order_items(*)')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    console.error('[Supabase] fetchOrders failed:', error.message);
    return { ok: false, orders: [], error: error.message };
  }
  return {
    ok: true,
    orders: (data || []).map((row) => mapOrderRow(row as Record<string, unknown>)),
  };
}

export async function findOrderInSupabase(ids: {
  internalOrderId?: string | null;
  orderNumber?: string | null;
  idempotencyKey?: string | null;
  gatewayOrderId?: string | null;
  gatewayPaymentId?: string | null;
}): Promise<{ ok: boolean; order: Order | null; error?: string }> {
  const { urlError } = getSupabaseEnv();
  if (urlError) return { ok: false, order: null, error: urlError };
  const supa = getSupabaseAdmin();
  if (!supa) return { ok: false, order: null, error: 'Supabase service credentials not configured.' };

  const lookupSteps: { col: string; value: string; ignoreMissingCol?: boolean }[] = [];
  if (ids.internalOrderId?.trim()) lookupSteps.push({ col: 'id', value: ids.internalOrderId.trim() });
  if (ids.orderNumber?.trim()) lookupSteps.push({ col: 'order_number', value: ids.orderNumber.trim().toUpperCase() });
  if (ids.idempotencyKey?.trim()) {
    lookupSteps.push({ col: 'idempotency_key', value: ids.idempotencyKey.trim(), ignoreMissingCol: true });
  }
  if (ids.gatewayOrderId?.trim()) lookupSteps.push({ col: 'gateway_order_id', value: ids.gatewayOrderId.trim() });
  if (ids.gatewayPaymentId?.trim()) lookupSteps.push({ col: 'gateway_payment_id', value: ids.gatewayPaymentId.trim() });

  for (const step of lookupSteps) {
    const { data, error } = await supa
      .from('orders')
      .select('*, order_items(*)')
      .eq(step.col, step.value)
      .maybeSingle();

    if (error) {
      if (step.ignoreMissingCol && error.message.toLowerCase().includes(step.col)) {
        continue;
      }
      console.error(`[Supabase] findOrder by ${step.col} failed:`, error.message);
      return { ok: false, order: null, error: error.message };
    }
    if (data) {
      return { ok: true, order: mapOrderRow(data as Record<string, unknown>) };
    }
  }
  return { ok: true, order: null };
}

export async function findTransactionInSupabase(ids: {
  orderId?: string | null;
  gatewayOrderId?: string | null;
  gatewayPaymentId?: string | null;
}): Promise<PaymentTransaction | null> {
  const supa = getSupabaseAdmin();
  if (!supa) return null;

  const steps: { col: string; value: string }[] = [];
  if (ids.gatewayPaymentId?.trim()) steps.push({ col: 'gateway_payment_id', value: ids.gatewayPaymentId.trim() });
  if (ids.gatewayOrderId?.trim()) steps.push({ col: 'gateway_order_id', value: ids.gatewayOrderId.trim() });
  if (ids.orderId?.trim()) steps.push({ col: 'order_id', value: ids.orderId.trim() });

  for (const step of steps) {
    const { data, error } = await supa
      .from('payment_transactions')
      .select('*')
      .eq(step.col, step.value)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (!error && data) {
      return mapTransactionRow(data as Record<string, unknown>);
    }
  }
  return null;
}

export async function getMaxOrderSequenceFromSupabase(): Promise<number> {
  const supa = getSupabaseAdmin();
  if (!supa) return 1044;
  const { data, error } = await supa
    .from('orders')
    .select('order_number')
    .order('created_at', { ascending: false })
    .limit(100);
  if (error || !data) return 1044;

  return data.reduce((max, row) => {
    const orderNumber = String((row as Record<string, unknown>).order_number || '');
    const match = orderNumber.match(/^EKG-2027-(\d+)$/);
    if (!match) return max;
    const num = Number(match[1]);
    return Number.isFinite(num) && num > max ? num : max;
  }, 1044);
}

export async function insertOrderToSupabase(order: Order): Promise<{
  ok: boolean;
  duplicateIdempotencyKey?: boolean;
  duplicateOrderNumber?: boolean;
  error?: string;
}> {
  const { urlError } = getSupabaseEnv();
  if (urlError) return { ok: false, error: urlError };
  const supa = getSupabaseAdmin();
  if (!supa) return { ok: false, error: 'Supabase service credentials not configured.' };

  const basePayload = buildOrderDbPayload(order);
  let { error: orderErr } = await supa.from('orders').insert({
    ...basePayload,
    idempotency_key: order.idempotencyKey || null,
  });

  if (orderErr && orderErr.message.toLowerCase().includes('idempotency_key') && orderErr.code !== '23505') {
    console.warn('[Supabase Insert] orders.idempotency_key column missing; retrying without it.');
    const retry = await supa.from('orders').insert(basePayload);
    orderErr = retry.error;
  }

  if (orderErr) {
    if (orderErr.code === '23505') {
      const msg = `${orderErr.message} ${orderErr.details || ''}`.toLowerCase();
      if (msg.includes('idempotency_key')) {
        return { ok: false, duplicateIdempotencyKey: true, error: orderErr.message };
      }
      if (msg.includes('order_number')) {
        return { ok: false, duplicateOrderNumber: true, error: orderErr.message };
      }
    }
    console.error('[Supabase Insert] Order failed:', orderErr.message);
    return { ok: false, error: orderErr.message };
  }

  if (Array.isArray(order.items) && order.items.length > 0) {
    const { error: itemsErr } = await supa.from('order_items').insert(
      order.items.map((item) => ({
        id: item.id,
        order_id: order.id,
        product_id: item.productId,
        slug: item.slug || item.productId,
        name: item.name,
        image: item.image || null,
        unit_price: item.unitPrice,
        quantity: item.quantity,
        selected_size: item.selectedSize || '',
        selected_paper: item.selectedPaper || '',
        selected_design: item.selectedDesign || '',
      })),
    );
    if (itemsErr) {
      console.error('[Supabase Insert] Order items failed:', itemsErr.message);
      await supa.from('orders').delete().eq('id', order.id);
      return { ok: false, error: itemsErr.message };
    }
  }

  return { ok: true };
}

export async function claimWebhookEventInSupabase(params: {
  eventId: string;
  eventType: string;
  payload: unknown;
}): Promise<{ claimed: boolean; duplicate?: boolean; error?: string }> {
  const { urlError } = getSupabaseEnv();
  if (urlError) return { claimed: false, error: urlError };
  const supa = getSupabaseAdmin();
  if (!supa) return { claimed: false, error: 'Supabase service credentials not configured.' };

  const { error } = await supa.from('webhook_events').insert({
    event_id: params.eventId,
    provider: 'razorpay',
    event_type: params.eventType,
    payload: params.payload as Record<string, unknown>,
  });

  if (error) {
    if (error.code === '23505') {
      return { claimed: false, duplicate: true };
    }
    console.error('[Supabase] claimWebhookEvent failed:', error.message);
    return { claimed: false, error: error.message };
  }
  return { claimed: true };
}

export async function releaseWebhookEventInSupabase(eventId: string): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('webhook_events').delete().eq('event_id', eventId);
  } catch (err) {
    console.error('[Supabase] releaseWebhookEvent exception:', err instanceof Error ? err.message : err);
  }
}

export async function tryClaimOrderStockDeductionInSupabase(orderId: string): Promise<boolean> {
  const supa = getSupabaseAdmin();
  if (!supa) return false;
  const { data, error } = await supa
    .from('orders')
    .update({ stock_deducted: true })
    .eq('id', orderId)
    .eq('stock_deducted', false)
    .select('id');
  if (error) {
    console.error('[Supabase] tryClaimOrderStockDeduction failed:', error.message);
    return false;
  }
  return Array.isArray(data) && data.length > 0;
}

export async function tryClaimOrderStockRestoreInSupabase(orderId: string): Promise<boolean> {
  const supa = getSupabaseAdmin();
  if (!supa) return false;
  const { data, error } = await supa
    .from('orders')
    .update({ stock_deducted: false })
    .eq('id', orderId)
    .eq('stock_deducted', true)
    .select('id');
  if (error) {
    console.error('[Supabase] tryClaimOrderStockRestore failed:', error.message);
    return false;
  }
  return Array.isArray(data) && data.length > 0;
}

export async function setOrderStockDeductedInSupabase(orderId: string, deducted: boolean): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  await supa.from('orders').update({ stock_deducted: deducted }).eq('id', orderId);
}

export async function tryClaimOrderPaidInSupabase(params: {
  orderId: string;
  gatewayOrderId: string | null;
  gatewayPaymentId: string | null;
  paymentReference: string;
  nextStatus: Order['status'];
}): Promise<boolean> {
  const supa = getSupabaseAdmin();
  if (!supa) return false;
  const { data, error } = await supa
    .from('orders')
    .update({
      payment_status: 'Paid',
      status: params.nextStatus,
      gateway_order_id: params.gatewayOrderId,
      gateway_payment_id: params.gatewayPaymentId,
      payment_reference: params.paymentReference,
    })
    .eq('id', params.orderId)
    .neq('payment_status', 'Paid')
    .select('id');
  if (error) {
    console.error('[Supabase] tryClaimOrderPaid failed:', error.message);
    return false;
  }
  return Array.isArray(data) && data.length > 0;
}

export async function hydrateStoreFromSupabase(db: StoreDatabase): Promise<boolean> {
  const supa = getSupabaseAdmin();
  if (!supa) return false;

  try {
    let hydrated = false;
    const [productsRes, ordersRes, transactionsRes, webhooksRes] = await Promise.all([
      fetchProductsFromSupabase(true),
      fetchOrdersFromSupabase(500),
      supa.from('payment_transactions').select('*').order('created_at', { ascending: false }).limit(500),
      supa.from('webhook_events').select('event_id, event_type, processed_at').order('processed_at', { ascending: false }).limit(500),
    ]);

    if (productsRes.ok) {
      if (productsRes.products.length > 0) {
        db.products = productsRes.products;
        hydrated = true;
      } else {
        for (const p of db.products) {
          await syncProductToSupabase(p);
        }
      }
    }

    if (ordersRes.ok && ordersRes.orders.length > 0) {
      db.orders = ordersRes.orders;
      const maxSeq = db.orders.reduce((max, o) => {
        const parts = o.orderNumber.split('-');
        const num = Number(parts[parts.length - 1]);
        return Number.isFinite(num) && num > max ? num : max;
      }, db.orderSequence);
      db.orderSequence = maxSeq;
      hydrated = true;
    }

    if (transactionsRes.error) {
      console.error('[Supabase Hydrate] Transactions query failed:', transactionsRes.error.message);
    } else if (transactionsRes.data && transactionsRes.data.length > 0) {
      db.paymentTransactions = transactionsRes.data.map((t) =>
        mapTransactionRow(t as Record<string, unknown>),
      );
      hydrated = true;
    }

    if (webhooksRes.error) {
      console.error('[Supabase Hydrate] Webhook events query failed:', webhooksRes.error.message);
    } else if (webhooksRes.data && webhooksRes.data.length > 0) {
      db.webhookEvents = webhooksRes.data.map((w) => ({
        id: String(w.event_id),
        event: String(w.event_type),
        entityId: '',
        processedAt: String(w.processed_at || new Date().toISOString()),
      }));
      hydrated = true;
    }

    return hydrated;
  } catch (err) {
    console.error('[Supabase Hydrate] Failed:', err instanceof Error ? err.message : err);
    return false;
  }
}
