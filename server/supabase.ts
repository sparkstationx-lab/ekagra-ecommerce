import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  Category,
  ContactMessage,
  Coupon,
  GstSettings,
  NewsletterSubscriber,
  Order,
  PaymentTransaction,
  Product,
  Review,
  ShippingZone,
} from '../src/types.ts';
import type { StoreDatabase } from './store.ts';
import { INITIAL_PRODUCTS } from './seed.ts';

function getSupabaseEnv() {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceRoleKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();
  return { url, serviceRoleKey, anonKey };
}

export function isSupabaseServerConfigured(): boolean {
  const { url, serviceRoleKey, anonKey } = getSupabaseEnv();
  return Boolean(url && (serviceRoleKey || anonKey));
}

let cachedClient: SupabaseClient | null = null;
let cachedKey = '';

export function getSupabaseAdmin(): SupabaseClient | null {
  const { url, serviceRoleKey } = getSupabaseEnv();
  if (!url || !serviceRoleKey) return null;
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

export async function verifySupabaseJwt(token: string): Promise<{
  id: string;
  email: string;
  name: string;
  role: 'customer' | 'manager' | 'admin';
} | null> {
  const client = getSupabaseAdmin();
  if (!client || !token) return null;
  try {
    const { data, error } = await client.auth.getUser(token);
    if (error || !data?.user?.email) return null;

    const { data: profile } = await client
      .from('profiles')
      .select('role, full_name')
      .eq('id', data.user.id)
      .maybeSingle();

    const role =
      profile?.role === 'admin' || profile?.role === 'manager' ? profile.role : 'customer';
    const name =
      profile?.full_name ||
      String(
        data.user.user_metadata?.full_name ||
          data.user.user_metadata?.name ||
          data.user.email.split('@')[0],
      );

    return {
      id: data.user.id,
      email: data.user.email.toLowerCase(),
      name,
      role,
    };
  } catch {
    return null;
  }
}

export async function uploadProductImageToSupabase(
  fileName: string,
  buffer: Buffer,
  mimeType: string,
): Promise<string | null> {
  const supa = getSupabaseAdmin();
  if (!supa) return null;
  try {
    const { error } = await supa.storage
      .from('product-images')
      .upload(fileName, buffer, { contentType: mimeType, upsert: false });
    if (error) {
      console.error('[Supabase Storage] Upload failed:', error.message);
      return null;
    }
    const { data } = supa.storage.from('product-images').getPublicUrl(fileName);
    return data?.publicUrl || null;
  } catch (err) {
    console.error('[Supabase Storage] Upload exception:', err instanceof Error ? err.message : err);
    return null;
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function syncCategoryToSupabase(category: Category): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('categories').upsert({
      id: category.id,
      slug: category.slug,
      name: category.name,
      tagline: category.tagline,
      description: category.description,
      image_url: category.imageUrl || null,
      artwork_variant: category.artworkVariant || null,
      display_order: category.displayOrder,
    });
  } catch (err) {
    console.error('[Supabase Sync] Category failed:', err instanceof Error ? err.message : err);
  }
}

export async function deleteCategoryFromSupabase(categoryId: string): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('categories').delete().eq('id', categoryId);
  } catch (err) {
    console.error('[Supabase Sync] Category delete failed:', err instanceof Error ? err.message : err);
  }
}

export async function syncProductToSupabase(product: Product): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('products').upsert({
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
      rating: product.rating,
      review_count: product.reviewCount,
      stock: product.stock,
      low_stock_threshold: product.lowStockThreshold ?? 15,
      status: product.status || 'published',
      is_featured: product.isFeatured,
      is_best_seller: product.isBestSeller,
      is_new_arrival: product.isNewArrival,
      is_seasonal_offer: product.isSeasonalOffer,
      delivery_days_min: product.deliveryDaysMin,
      delivery_days_max: product.deliveryDaysMax,
    });
  } catch (err) {
    console.error('[Supabase Sync] Product failed:', err instanceof Error ? err.message : err);
  }
}

export async function deleteProductFromSupabase(productId: string): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('products').delete().eq('id', productId);
  } catch (err) {
    console.error('[Supabase Sync] Product delete failed:', err instanceof Error ? err.message : err);
  }
}

export async function syncOrderToSupabase(order: Order): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('orders').upsert({
      id: order.id,
      order_number: order.orderNumber,
      user_id: order.userId && UUID_RE.test(order.userId) ? order.userId : null,
      customer_name: order.customerName,
      customer_email: order.customerEmail,
      customer_phone: order.customerPhone,
      shipping_address: order.shippingAddress,
      billing_address: order.billingAddress || order.shippingAddress,
      customer_gstin: order.customerGstin || null,
      subtotal: order.subtotal,
      discount: order.discount,
      coupon_code: order.couponCode || null,
      shipping_zone_name: order.shippingZoneName || null,
      shipping_method_name: order.shippingMethodName || null,
      shipping_fee: order.shippingFee,
      cod_fee: order.codFee,
      taxable_amount: order.taxableAmount ?? Math.max(0, order.subtotal - order.discount),
      gst_type: order.gstType || 'IGST',
      gst_rate: order.gstRate ?? 12,
      cgst_amount: order.cgstAmount ?? 0,
      sgst_amount: order.sgstAmount ?? 0,
      igst_amount: order.igstAmount ?? order.gstAmount,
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
      stock_deducted: order.stockDeducted ?? true,
      coupon_counted: order.couponCounted ?? false,
      timeline: order.timeline,
      email_confirmation_sent: order.emailConfirmationSent,
      created_at: order.createdAt,
    });

    if (Array.isArray(order.items) && order.items.length > 0) {
      await supa.from('order_items').upsert(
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
    }

    if (Array.isArray(order.notes) && order.notes.length > 0) {
      await supa.from('order_notes').upsert(
        order.notes.map((n) => ({
          id: n.id,
          order_id: order.id,
          author_name: n.authorName,
          author_role: n.authorRole,
          note: n.note,
          is_customer_visible: n.isCustomerVisible,
          created_at: n.createdAt,
        })),
      );
    }
  } catch (err) {
    console.error('[Supabase Sync] Order failed:', err instanceof Error ? err.message : err);
  }
}

export async function syncTransactionToSupabase(tx: PaymentTransaction): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('payment_transactions').upsert(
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
  } catch (err) {
    console.error('[Supabase Sync] Transaction failed:', err instanceof Error ? err.message : err);
  }
}

export async function syncWebhookEventToSupabase(params: {
  eventId: string;
  eventType: string;
  payload: unknown;
}): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('webhook_events').upsert({
      event_id: params.eventId,
      provider: 'razorpay',
      event_type: params.eventType,
      payload: params.payload as Record<string, unknown>,
    });
  } catch (err) {
    console.error('[Supabase Sync] Webhook event failed:', err instanceof Error ? err.message : err);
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
}): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('refunds').upsert(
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
  } catch (err) {
    console.error('[Supabase Sync] Refund failed:', err instanceof Error ? err.message : err);
  }
}

export async function syncCouponToSupabase(coupon: Coupon): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('coupons').upsert({
      id: coupon.id,
      code: coupon.code,
      description: coupon.description,
      type: coupon.type,
      value: coupon.value,
      min_order_amount: coupon.minOrderAmount,
      max_discount: coupon.maxDiscount,
      usage_limit: coupon.usageLimit ?? null,
      usage_count: coupon.usageCount,
      active: coupon.active,
      expires_at: coupon.expiresAt || null,
    });
  } catch (err) {
    console.error('[Supabase Sync] Coupon failed:', err instanceof Error ? err.message : err);
  }
}

export async function deleteCouponFromSupabase(couponId: string): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('coupons').delete().eq('id', couponId);
  } catch (err) {
    console.error('[Supabase Sync] Coupon delete failed:', err instanceof Error ? err.message : err);
  }
}

export async function syncShippingZoneToSupabase(zone: ShippingZone): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('shipping_zones').upsert({
      id: zone.id,
      name: zone.name,
      states: zone.states,
      pin_prefixes: zone.pinPrefixes,
      is_default: zone.isDefault,
      priority: zone.priority,
      active: zone.active,
    });
    if (zone.methods.length > 0) {
      await supa.from('shipping_methods').upsert(
        zone.methods.map((m) => ({
          id: m.id,
          zone_id: zone.id,
          name: m.name,
          description: m.description,
          method_type: m.methodType,
          rate: m.rate,
          free_shipping_min_order: m.freeShippingMinOrder ?? null,
          cod_enabled: m.codEnabled,
          cod_fee: m.codFee,
          estimated_days_min: m.estimatedDaysMin,
          estimated_days_max: m.estimatedDaysMax,
          active: m.active,
        })),
      );
    }
  } catch (err) {
    console.error('[Supabase Sync] Shipping zone failed:', err instanceof Error ? err.message : err);
  }
}

export async function deleteShippingZoneFromSupabase(zoneId: string): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('shipping_zones').delete().eq('id', zoneId);
  } catch (err) {
    console.error('[Supabase Sync] Shipping zone delete failed:', err instanceof Error ? err.message : err);
  }
}

export async function syncGstSettingsToSupabase(gst: GstSettings): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('gst_settings').upsert({
      id: 1,
      store_state: gst.storeState,
      store_gstin: gst.storeGstin,
      legal_name: gst.legalName,
      default_gst_rate: gst.defaultGstRate,
      default_hsn_code: gst.defaultHsnCode,
      prices_include_gst: gst.pricesIncludeGst,
      gst_enabled: gst.gstEnabled,
      updated_at: gst.updatedAt,
    });
  } catch (err) {
    console.error('[Supabase Sync] GST settings failed:', err instanceof Error ? err.message : err);
  }
}

export async function syncReviewToSupabase(review: Review): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('reviews').upsert({
      id: review.id,
      product_id: review.productId,
      product_name: review.productName,
      user_id: review.userId && UUID_RE.test(review.userId) ? review.userId : null,
      user_name: review.userName,
      user_city: review.userCity || 'India',
      rating: review.rating,
      title: review.title,
      comment: review.comment,
      verified_purchase: review.verifiedPurchase,
      status: review.status,
      created_at: review.createdAt,
    });
  } catch (err) {
    console.error('[Supabase Sync] Review failed:', err instanceof Error ? err.message : err);
  }
}

export async function syncContactMessageToSupabase(msg: ContactMessage): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('contact_messages').upsert({
      id: msg.id,
      name: msg.name,
      email: msg.email,
      phone: msg.phone || '',
      subject: msg.subject,
      message: msg.message,
      status: msg.status,
      created_at: msg.createdAt,
    });
  } catch (err) {
    console.error('[Supabase Sync] Contact failed:', err instanceof Error ? err.message : err);
  }
}

export async function syncNewsletterToSupabase(sub: NewsletterSubscriber): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('newsletter_subscribers').upsert({
      id: sub.id,
      email: sub.email,
      created_at: sub.createdAt,
    });
  } catch (err) {
    console.error('[Supabase Sync] Newsletter failed:', err instanceof Error ? err.message : err);
  }
}

export async function hydrateStoreFromSupabase(db: StoreDatabase): Promise<boolean> {
  const supa = getSupabaseAdmin();
  if (!supa) return false;

  try {
    let hydrated = false;
    const [
      { data: categories },
      { data: products },
      { data: coupons },
      { data: zones },
      { data: methods },
      { data: gstRow },
      { data: orders },
      { data: transactions },
      { data: reviews },
    ] = await Promise.all([
      supa.from('categories').select('*').order('display_order', { ascending: true }),
      supa.from('products').select('*'),
      supa.from('coupons').select('*'),
      supa.from('shipping_zones').select('*').order('priority', { ascending: true }),
      supa.from('shipping_methods').select('*'),
      supa.from('gst_settings').select('*').eq('id', 1).maybeSingle(),
      supa.from('orders').select('*, order_items(*), order_notes(*)').order('created_at', { ascending: false }).limit(500),
      supa.from('payment_transactions').select('*').order('created_at', { ascending: false }).limit(500),
      supa.from('reviews').select('*').order('created_at', { ascending: false }),
    ]);

    if (categories && categories.length > 0) {
      db.categories = categories.map((c) => ({
        id: String(c.id),
        slug: String(c.slug),
        name: String(c.name),
        tagline: String(c.tagline || ''),
        description: String(c.description || ''),
        imageUrl: c.image_url ? String(c.image_url) : undefined,
        artworkVariant: c.artwork_variant || undefined,
        displayOrder: Number(c.display_order ?? 0),
      }));
      hydrated = true;
    } else {
      for (const cat of db.categories) void syncCategoryToSupabase(cat);
    }

    if (products && products.length > 0) {
      db.products = products.map((p) => ({
        id: String(p.id),
        slug: String(p.slug),
        sku: String(p.sku),
        name: String(p.name),
        categorySlug: String(p.category_slug),
        categoryName: String(p.category_name),
        shortDescription: String(p.short_description || ''),
        description: String(p.description || ''),
        price: Number(p.price ?? 0),
        compareAtPrice: Number(p.compare_at_price ?? 0),
        dimensions: String(p.dimensions || ''),
        sizes: Array.isArray(p.sizes) ? p.sizes : [],
        paperQualities: Array.isArray(p.paper_qualities) ? p.paper_qualities : [],
        pageCount: Number(p.page_count ?? 14),
        designs: Array.isArray(p.designs) ? p.designs : [],
        images: Array.isArray(p.images) ? p.images : [],
        artworkVariant: p.artwork_variant || undefined,
        hsnCode: String(p.hsn_code || '4910'),
        gstRate: Number(p.gst_rate ?? 12),
        rating: Number(p.rating ?? 5),
        reviewCount: Number(p.review_count ?? 0),
        stock: Number(p.stock ?? 0),
        lowStockThreshold: Number(p.low_stock_threshold ?? 15),
        status: p.status === 'draft' || p.status === 'archived' ? p.status : 'published',
        isFeatured: Boolean(p.is_featured),
        isBestSeller: Boolean(p.is_best_seller),
        isNewArrival: Boolean(p.is_new_arrival),
        isSeasonalOffer: Boolean(p.is_seasonal_offer),
        deliveryDaysMin: Number(p.delivery_days_min ?? 5),
        deliveryDaysMax: Number(p.delivery_days_max ?? 10),
        createdAt: String(p.created_at || new Date().toISOString()),
      }));
      hydrated = true;
      const deskSeed = INITIAL_PRODUCTS.find((p) => p.id === 'desk-2027');
      if (deskSeed && !db.products.some((p) => p.id === deskSeed.id)) {
        db.products.push(structuredClone(deskSeed));
        void syncProductToSupabase(deskSeed);
      }
    } else {
      for (const prod of db.products) void syncProductToSupabase(prod);
    }

    if (coupons && coupons.length > 0) {
      db.coupons = coupons.map((c) => ({
        id: String(c.id),
        code: String(c.code),
        description: String(c.description || ''),
        type: c.type === 'flat' ? 'flat' : 'percent',
        value: Number(c.value ?? 0),
        minOrderAmount: Number(c.min_order_amount ?? 0),
        maxDiscount: Number(c.max_discount ?? 0),
        usageLimit: c.usage_limit === null ? null : Number(c.usage_limit),
        usageCount: Number(c.usage_count ?? 0),
        active: Boolean(c.active),
        expiresAt: String(c.expires_at || '2027-12-31'),
      }));
      hydrated = true;
    } else {
      for (const c of db.coupons) void syncCouponToSupabase(c);
    }

    if (zones && zones.length > 0) {
      const methodsList = Array.isArray(methods) ? methods : [];
      db.shippingZones = zones.map((z) => ({
        id: String(z.id),
        name: String(z.name),
        states: Array.isArray(z.states) ? z.states : [],
        pinPrefixes: Array.isArray(z.pin_prefixes) ? z.pin_prefixes : [],
        isDefault: Boolean(z.is_default),
        priority: Number(z.priority ?? 10),
        active: Boolean(z.active),
        methods: methodsList
          .filter((m) => m.zone_id === z.id)
          .map((m) => ({
            id: String(m.id),
            zoneId: String(m.zone_id),
            name: String(m.name),
            description: String(m.description || ''),
            methodType:
              m.method_type === 'free_shipping' || m.method_type === 'express'
                ? m.method_type
                : 'flat_rate',
            rate: Number(m.rate ?? 0),
            freeShippingMinOrder:
              m.free_shipping_min_order === null ? null : Number(m.free_shipping_min_order),
            codEnabled: Boolean(m.cod_enabled),
            codFee: Number(m.cod_fee ?? 0),
            estimatedDaysMin: Number(m.estimated_days_min ?? 5),
            estimatedDaysMax: Number(m.estimated_days_max ?? 10),
            active: Boolean(m.active),
          })),
      }));
      hydrated = true;
    } else {
      for (const z of db.shippingZones) void syncShippingZoneToSupabase(z);
    }

    if (gstRow) {
      db.gstSettings = {
        storeState: String(gstRow.store_state || 'Madhya Pradesh'),
        storeGstin: String(gstRow.store_gstin || ''),
        legalName: String(gstRow.legal_name || 'Ekagra Print & Publishing'),
        defaultGstRate: Number(gstRow.default_gst_rate ?? 12),
        defaultHsnCode: String(gstRow.default_hsn_code || '4910'),
        pricesIncludeGst: Boolean(gstRow.prices_include_gst),
        gstEnabled: Boolean(gstRow.gst_enabled),
        updatedAt: String(gstRow.updated_at || new Date().toISOString()),
      };
      hydrated = true;
    } else {
      void syncGstSettingsToSupabase(db.gstSettings);
    }

    if (orders && orders.length > 0) {
      const existingIds = new Set(db.orders.map((o) => o.id));
      for (const row of orders) {
        if (existingIds.has(String(row.id))) continue;
        const rawItems = Array.isArray(row.order_items) ? row.order_items : [];
        const rawNotes = Array.isArray(row.order_notes) ? row.order_notes : [];
        db.orders.push({
          id: String(row.id),
          orderNumber: String(row.order_number),
          userId: row.user_id ? String(row.user_id) : null,
          customerName: String(row.customer_name),
          customerEmail: String(row.customer_email),
          customerPhone: String(row.customer_phone),
          shippingAddress: row.shipping_address,
          billingAddress: row.billing_address || row.shipping_address,
          customerGstin: row.customer_gstin || null,
          items: rawItems.map((it: Record<string, unknown>) => ({
            id: String(it.id),
            productId: String(it.product_id),
            slug: String(it.slug || it.product_id),
            name: String(it.name),
            image: it.image ? String(it.image) : undefined,
            unitPrice: Number(it.unit_price ?? 0),
            quantity: Number(it.quantity ?? 1),
            selectedSize: String(it.selected_size || ''),
            selectedPaper: String(it.selected_paper || ''),
            selectedDesign: String(it.selected_design || ''),
          })),
          subtotal: Number(row.subtotal ?? 0),
          discount: Number(row.discount ?? 0),
          couponCode: row.coupon_code || null,
          shippingZoneName: row.shipping_zone_name || undefined,
          shippingMethodName: row.shipping_method_name || undefined,
          shippingFee: Number(row.shipping_fee ?? 0),
          codFee: Number(row.cod_fee ?? 0),
          taxableAmount: Number(row.taxable_amount ?? 0),
          gstType: row.gst_type || 'IGST',
          gstRate: Number(row.gst_rate ?? 12),
          cgstAmount: Number(row.cgst_amount ?? 0),
          sgstAmount: Number(row.sgst_amount ?? 0),
          igstAmount: Number(row.igst_amount ?? 0),
          gstAmount: Number(row.gst_amount ?? 0),
          totalAmount: Number(row.total_amount ?? 0),
          paymentMethod: row.payment_method,
          paymentStatus: row.payment_status,
          paymentReference: String(row.payment_reference || ''),
          gatewayOrderId: row.gateway_order_id || null,
          gatewayPaymentId: row.gateway_payment_id || null,
          status: row.status,
          trackingNumber: String(row.tracking_number || ''),
          estimatedDelivery: String(row.estimated_delivery || ''),
          refundAmount: Number(row.refund_amount ?? 0),
          refundStatus: row.refund_status || 'None',
          stockDeducted: row.stock_deducted ?? true,
          couponCounted: row.coupon_counted ?? false,
          notes: rawNotes.map((n: Record<string, unknown>) => ({
            id: String(n.id),
            orderId: String(n.order_id),
            authorName: String(n.author_name || 'Admin'),
            authorRole:
              n.author_role === 'customer' || n.author_role === 'manager' ? n.author_role : 'admin',
            note: String(n.note || ''),
            isCustomerVisible: Boolean(n.is_customer_visible),
            createdAt: String(n.created_at || new Date().toISOString()),
          })),
          timeline: Array.isArray(row.timeline) ? row.timeline : [],
          emailConfirmationSent: Boolean(row.email_confirmation_sent),
          createdAt: String(row.created_at || new Date().toISOString()),
        });
        hydrated = true;
      }
    }

    if (transactions && transactions.length > 0) {
      const existingTxIds = new Set(db.paymentTransactions.map((t) => t.id));
      for (const tx of transactions) {
        if (existingTxIds.has(String(tx.id))) continue;
        db.paymentTransactions.push({
          id: String(tx.id),
          orderId: tx.order_id ? String(tx.order_id) : null,
          orderNumber: tx.order_number ? String(tx.order_number) : null,
          gatewayOrderId: String(tx.gateway_order_id || ''),
          gatewayPaymentId: tx.gateway_payment_id ? String(tx.gateway_payment_id) : null,
          gatewaySignature: tx.gateway_signature ? String(tx.gateway_signature) : null,
          amount: Number(tx.amount ?? 0),
          currency: String(tx.currency || 'INR'),
          status: tx.status,
          method: String(tx.method || 'Online'),
          refundId: tx.refund_id ? String(tx.refund_id) : null,
          refundAmount: Number(tx.refund_amount ?? 0),
          errorReason: tx.error_reason ? String(tx.error_reason) : null,
          createdAt: String(tx.created_at || new Date().toISOString()),
          updatedAt: String(tx.updated_at || new Date().toISOString()),
        });
      }
      hydrated = true;
    }

    if (reviews && reviews.length > 0) {
      db.reviews = reviews.map((r) => ({
        id: String(r.id),
        productId: String(r.product_id),
        productName: String(r.product_name),
        userId: r.user_id ? String(r.user_id) : null,
        userName: String(r.user_name),
        userCity: r.user_city ? String(r.user_city) : undefined,
        rating: Number(r.rating ?? 5),
        title: String(r.title),
        comment: String(r.comment),
        verifiedPurchase: Boolean(r.verified_purchase),
        status: r.status === 'pending' || r.status === 'hidden' ? r.status : 'approved',
        createdAt: String(r.created_at || new Date().toISOString()),
      }));
      hydrated = true;
    } else {
      for (const rev of db.reviews) void syncReviewToSupabase(rev);
    }

    return hydrated;
  } catch (err) {
    console.error('[Supabase] Startup hydration failed:', err instanceof Error ? err.message : err);
    return false;
  }
}
