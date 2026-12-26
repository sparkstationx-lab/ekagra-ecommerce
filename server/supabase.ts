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
    const storeState = (process.env.STORE_ORIGIN_STATE || 'Madhya Pradesh').trim().toLowerCase();
    const shipState = (order.shippingAddress.state || '').trim().toLowerCase();
    const isIntraState = shipState === storeState;
    const taxableAmount = Math.max(0, order.subtotal - order.gstAmount);
    const halfGst = Math.round(order.gstAmount / 2);

    const { error: orderErr } = await supa.from('orders').upsert({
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
    });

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

export async function hydrateStoreFromSupabase(db: StoreDatabase): Promise<boolean> {
  const supa = getSupabaseAdmin();
  if (!supa) return false;

  try {
    let hydrated = false;
    const [
      { data: products, error: productsError },
      { data: orders, error: ordersError },
      { data: transactions, error: transactionsError },
      { data: webhooks, error: webhooksError },
    ] = await Promise.all([
      supa.from('products').select('*'),
      supa.from('orders').select('*, order_items(*)').order('created_at', { ascending: false }).limit(500),
      supa.from('payment_transactions').select('*').order('created_at', { ascending: false }).limit(500),
      supa.from('webhook_events').select('event_id, event_type, processed_at').order('processed_at', { ascending: false }).limit(500),
    ]);

    if (productsError) {
      console.error('[Supabase Hydrate] Products query failed:', productsError.message);
    } else if (products && products.length > 0) {
      db.products = products.map((p) => {
        const seed = INITIAL_PRODUCTS.find((s) => s.id === String(p.id));
        const rawImages = Array.isArray(p.images) ? p.images.map(String) : [];
        return {
          id: String(p.id),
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
          designs: Array.isArray(p.designs) ? p.designs : [],
          images: rawImages.length > 0 ? rawImages : seed?.images || [],
          artworkVariant: p.artwork_variant || seed?.artworkVariant,
          hsnCode: String(p.hsn_code || '4910'),
          gstRate: Number(p.gst_rate ?? 12),
          stock: Number(p.stock ?? 0),
          lowStockThreshold: Number(p.low_stock_threshold ?? 20),
          status: p.status === 'draft' || p.status === 'archived' ? p.status : 'published',
          deliveryDaysMin: Number(p.delivery_days_min ?? 5),
          deliveryDaysMax: Number(p.delivery_days_max ?? 10),
          createdAt: String(p.created_at || new Date().toISOString()),
        };
      });
      hydrated = true;
    } else {
      // Only seed when the query succeeded and returned zero rows
      for (const p of db.products) void syncProductToSupabase(p);
    }

    if (ordersError) {
      console.error('[Supabase Hydrate] Orders query failed:', ordersError.message);
    }
    if (transactionsError) {
      console.error('[Supabase Hydrate] Transactions query failed:', transactionsError.message);
    }
    if (webhooksError) {
      console.error('[Supabase Hydrate] Webhook events query failed:', webhooksError.message);
    }

    if (orders && orders.length > 0) {
      db.orders = orders.map((row) => ({
        id: String(row.id),
        orderNumber: String(row.order_number),
        customerName: String(row.customer_name),
        customerEmail: String(row.customer_email || ''),
        customerPhone: String(row.customer_phone),
        shippingAddress: row.shipping_address,
        billingAddress: row.billing_address || row.shipping_address,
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
        paymentStatus: row.payment_status,
        paymentReference: String(row.payment_reference || ''),
        gatewayOrderId: row.gateway_order_id ? String(row.gateway_order_id) : null,
        gatewayPaymentId: row.gateway_payment_id ? String(row.gateway_payment_id) : null,
        status: row.status,
        trackingNumber: String(row.tracking_number || ''),
        estimatedDelivery: String(row.estimated_delivery || ''),
        refundAmount: Number(row.refund_amount || 0),
        refundStatus: row.refund_status || 'None',
        stockDeducted: Boolean(row.stock_deducted ?? true),
        timeline: Array.isArray(row.timeline) ? row.timeline : [],
        createdAt: String(row.created_at || new Date().toISOString()),
      }));
      const maxSeq = db.orders.reduce((max, o) => {
        const parts = o.orderNumber.split('-');
        const num = Number(parts[parts.length - 1]);
        return Number.isFinite(num) && num > max ? num : max;
      }, db.orderSequence);
      db.orderSequence = maxSeq;
      hydrated = true;
    }

    if (transactions && transactions.length > 0) {
      db.paymentTransactions = transactions.map((t) => ({
        id: String(t.id),
        orderId: t.order_id ? String(t.order_id) : null,
        orderNumber: t.order_number ? String(t.order_number) : null,
        gatewayOrderId: String(t.gateway_order_id),
        gatewayPaymentId: t.gateway_payment_id ? String(t.gateway_payment_id) : null,
        gatewaySignature: t.gateway_signature ? String(t.gateway_signature) : null,
        amount: Number(t.amount),
        currency: String(t.currency || 'INR'),
        status: t.status,
        method: String(t.method || 'Razorpay'),
        refundId: t.refund_id ? String(t.refund_id) : null,
        refundAmount: Number(t.refund_amount || 0),
        errorReason: t.error_reason ? String(t.error_reason) : null,
        createdAt: String(t.created_at || new Date().toISOString()),
        updatedAt: String(t.updated_at || t.created_at || new Date().toISOString()),
      }));
      hydrated = true;
    }

    if (webhooks && webhooks.length > 0) {
      db.webhookEvents = webhooks.map((w) => ({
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
