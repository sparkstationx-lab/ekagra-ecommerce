import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Order, PaymentTransaction, Product } from '../src/types.ts';

const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_SERVICE_ROLE_KEY = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
const SUPABASE_ANON_KEY = (process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseServerConfigured = Boolean(
  SUPABASE_URL && (SUPABASE_SERVICE_ROLE_KEY || SUPABASE_ANON_KEY),
);

let adminClient: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient | null {
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) return null;
  if (!adminClient) {
    adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return adminClient;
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
    if (error || !data?.user || !data.user.email) return null;

    const { data: profile } = await client
      .from('profiles')
      .select('role, full_name')
      .eq('id', data.user.id)
      .maybeSingle();

    const role =
      profile?.role === 'admin' || profile?.role === 'manager' ? profile.role : 'customer';
    const name =
      profile?.full_name ||
      String(data.user.user_metadata?.full_name || data.user.user_metadata?.name || data.user.email.split('@')[0]);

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

const ALLOWED_IMAGE_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export async function uploadProductImage(dataUrl: string, fileNameHint = 'product'): Promise<string> {
  const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw new Error('Only PNG, JPEG, WEBP, or GIF images are allowed.');
  }
  const mime = match[1];
  const base64 = match[2];
  const ext = ALLOWED_IMAGE_MIME[mime];
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length > 5 * 1024 * 1024) {
    throw new Error('Image exceeds the 5 MB upload limit.');
  }

  const safeSlug = fileNameHint.toLowerCase().replace(/[^a-z0-9-_]/g, '').slice(0, 32) || 'product';
  const uniqueName = `${safeSlug}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;

  // Upload to Supabase Storage when configured
  const supa = getSupabaseAdmin();
  if (supa) {
    const { error } = await supa.storage
      .from('product-images')
      .upload(uniqueName, buffer, { contentType: mime, upsert: false });
    if (!error) {
      const { data: pub } = supa.storage.from('product-images').getPublicUrl(uniqueName);
      if (pub?.publicUrl) {
        return pub.publicUrl;
      }
    } else {
      console.error('[Supabase Storage] Upload failed, falling back to local public/uploads:', error.message);
    }
  }

  // Local confined public/uploads fallback (path traversal protected)
  const uploadsDir = path.resolve(process.cwd(), 'public', 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  const resolvedTarget = path.resolve(uploadsDir, uniqueName);
  if (!resolvedTarget.startsWith(uploadsDir + path.sep)) {
    throw new Error('Invalid upload destination path.');
  }
  fs.writeFileSync(resolvedTarget, buffer);
  return `/uploads/${uniqueName}`;
}

// Optional fire-and-forget Supabase PostgreSQL mirrors when SUPABASE_SERVICE_ROLE_KEY is set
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
    console.error('[Supabase Sync] Product upsert skipped:', err instanceof Error ? err.message : err);
  }
}

export async function syncOrderToSupabase(order: Order): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('orders').upsert({
      id: order.id,
      order_number: order.orderNumber,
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
      taxable_amount: order.taxableAmount ?? order.subtotal - order.discount,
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
      razorpay_order_id: order.razorpayOrderId || null,
      razorpay_payment_id: order.razorpayPaymentId || null,
      status: order.status,
      tracking_number: order.trackingNumber,
      estimated_delivery: order.estimatedDelivery,
      refund_amount: order.refundAmount ?? 0,
      refund_status: order.refundStatus || 'None',
      timeline: order.timeline,
      email_confirmation_sent: order.emailConfirmationSent,
    });
  } catch (err) {
    console.error('[Supabase Sync] Order upsert skipped:', err instanceof Error ? err.message : err);
  }
}

export async function syncTransactionToSupabase(tx: PaymentTransaction): Promise<void> {
  const supa = getSupabaseAdmin();
  if (!supa) return;
  try {
    await supa.from('payment_transactions').upsert({
      id: tx.id,
      order_id: tx.orderId,
      order_number: tx.orderNumber,
      razorpay_order_id: tx.razorpayOrderId,
      razorpay_payment_id: tx.razorpayPaymentId,
      razorpay_signature: tx.razorpaySignature || null,
      amount: tx.amount,
      currency: tx.currency,
      status: tx.status,
      method: tx.method,
      refund_id: tx.refundId || null,
      refund_amount: tx.refundAmount,
      error_reason: tx.errorReason || null,
    });
  } catch (err) {
    console.error('[Supabase Sync] Transaction upsert skipped:', err instanceof Error ? err.message : err);
  }
}
