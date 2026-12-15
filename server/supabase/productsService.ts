import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdmin, verifySupabaseJwt } from '../supabase.ts';
import { isSafeImageUrl } from '../auth.ts';
import {
  deleteProductImageFromSupabase,
  uploadProductImageDataUrlToSupabase,
} from './storageService.ts';

export interface SupabaseAdminActor {
  id: string;
  email: string;
  role: 'admin' | 'manager';
}

export interface ProductVariantInput {
  sku: string;
  sizeLabel: string;
  paperQuality: string;
  designName: string;
  priceOverride?: number | null;
  compareAtPriceOverride?: number | null;
  stock: number;
  imageUrl?: string | null;
  isActive?: boolean;
}

export interface AdminProductPayload {
  id?: string;
  slug?: string;
  sku: string;
  name: string;
  categorySlug: string;
  categoryName?: string;
  shortDescription?: string;
  description?: string;
  price: number;
  compareAtPrice?: number;
  dimensions?: string;
  sizes?: string[];
  paperQualities?: string[];
  pageCount?: number;
  designs?: Array<{ name: string; swatch: string }>;
  images?: string[];
  imageDataUrls?: string[];
  artworkVariant?: string | null;
  hsnCode?: string;
  gstRate?: number;
  stock?: number;
  lowStockThreshold?: number;
  status?: 'published' | 'draft' | 'archived';
  isFeatured?: boolean;
  isBestSeller?: boolean;
  isNewArrival?: boolean;
  isSeasonalOffer?: boolean;
  deliveryDaysMin?: number;
  deliveryDaysMax?: number;
  variants?: ProductVariantInput[];
}

export interface SupabaseProductRow {
  id: string;
  slug: string;
  sku: string;
  name: string;
  category_slug: string;
  category_name: string;
  short_description: string;
  description: string;
  price: number;
  compare_at_price: number;
  dimensions: string;
  sizes: string[];
  paper_qualities: string[];
  page_count: number;
  designs: Array<{ name: string; swatch: string }>;
  images: string[];
  artwork_variant: string | null;
  hsn_code: string;
  gst_rate: number;
  rating: number;
  review_count: number;
  stock: number;
  low_stock_threshold: number;
  status: 'published' | 'draft' | 'archived';
  is_featured: boolean;
  is_best_seller: boolean;
  is_new_arrival: boolean;
  is_seasonal_offer: boolean;
  delivery_days_min: number;
  delivery_days_max: number;
  created_at: string;
  updated_at: string;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function requireClient(client?: SupabaseClient): SupabaseClient {
  const supa = client || getSupabaseAdmin();
  if (!supa) {
    throw new Error('Supabase client is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  }
  return supa;
}

/**
 * Verifies a Supabase Auth Bearer JWT and confirms admin/manager role from public.profiles.
 */
export async function requireSupabaseAdminActor(accessToken: string): Promise<SupabaseAdminActor> {
  const verified = await verifySupabaseJwt(accessToken);
  if (!verified || (verified.role !== 'admin' && verified.role !== 'manager')) {
    throw new Error('Administrator or Store Manager authorization required.');
  }
  return {
    id: verified.id,
    email: verified.email,
    role: verified.role,
  };
}

async function resolveAndValidateImages(
  images: string[] | undefined,
  imageDataUrls: string[] | undefined,
  fileHint: string,
  supa: SupabaseClient,
): Promise<string[]> {
  const finalUrls: string[] = [];

  if (Array.isArray(images)) {
    for (const rawUrl of images) {
      const url = String(rawUrl || '').trim();
      if (!url) continue;
      if (url.startsWith('data:image/')) {
        const uploaded = await uploadProductImageDataUrlToSupabase({
          dataUrl: url,
          fileNameHint: fileHint,
          folder: 'products',
          client: supa,
        });
        finalUrls.push(uploaded.publicUrl);
      } else if (isSafeImageUrl(url)) {
        finalUrls.push(url);
      } else {
        throw new Error(`Rejected unsafe product image URL: ${url.slice(0, 60)}`);
      }
    }
  }

  if (Array.isArray(imageDataUrls)) {
    for (const dataUrl of imageDataUrls) {
      const trimmed = String(dataUrl || '').trim();
      if (!trimmed) continue;
      const uploaded = await uploadProductImageDataUrlToSupabase({
        dataUrl: trimmed,
        fileNameHint: fileHint,
        folder: 'products',
        client: supa,
      });
      finalUrls.push(uploaded.publicUrl);
    }
  }

  return Array.from(new Set(finalUrls)).slice(0, 12);
}

async function writeAdminAuditLog(
  supa: SupabaseClient,
  actor: SupabaseAdminActor,
  action: string,
  entityType: string,
  entityId: string,
  changes: Record<string, unknown>,
): Promise<void> {
  const { error } = await supa.from('admin_audit_logs').insert({
    actor_id: /^[0-9a-f-]{36}$/i.test(actor.id) ? actor.id : null,
    actor_email: actor.email,
    actor_role: actor.role,
    action,
    entity_type: entityType,
    entity_id: entityId,
    changes,
  });
  if (error) {
    console.error('[Supabase Audit] Log insert skipped:', error.message);
  }
}

/**
 * Creates a new product in Supabase `public.products`, optionally uploading inline images
 * to Supabase Storage, creating `public.product_variants`, and writing inventory + audit logs.
 */
export async function createProductInSupabase(
  payload: AdminProductPayload,
  actor: SupabaseAdminActor,
  client?: SupabaseClient,
): Promise<SupabaseProductRow> {
  const supa = requireClient(client);

  const name = String(payload.name || '').trim();
  const sku = String(payload.sku || '').trim().toUpperCase();
  const categorySlug = slugify(String(payload.categorySlug || ''));
  const price = Math.round(Number(payload.price));

  if (!name || name.length < 2) throw new Error('Product name is required (min 2 characters).');
  if (!sku || sku.length < 2) throw new Error('A unique product SKU is required.');
  if (!categorySlug) throw new Error('Product categorySlug is required.');
  if (!Number.isFinite(price) || price < 0) throw new Error('Product price must be a non-negative integer.');

  const gstRate = payload.gstRate !== undefined ? Number(payload.gstRate) : 12;
  if (!Number.isFinite(gstRate) || gstRate < 0 || gstRate > 28) {
    throw new Error('GST rate must be between 0 and 28.');
  }

  const stock = payload.stock !== undefined ? Math.max(0, Math.floor(Number(payload.stock))) : 0;
  const compareAtPrice =
    payload.compareAtPrice !== undefined
      ? Math.max(price, Math.round(Number(payload.compareAtPrice)))
      : price;

  // Verify category exists in Supabase
  const { data: categoryRow, error: catErr } = await supa
    .from('categories')
    .select('slug, name')
    .eq('slug', categorySlug)
    .maybeSingle();

  if (catErr) throw new Error(`Category lookup failed: ${catErr.message}`);
  if (!categoryRow) {
    throw new Error(`Category "${categorySlug}" does not exist. Create the category first.`);
  }

  const id = payload.id?.trim() || `prod-${crypto.randomBytes(6).toString('hex')}`;
  const slug = slugify(payload.slug || `${name}-${sku}`) || id;
  const images = await resolveAndValidateImages(payload.images, payload.imageDataUrls, slug, supa);

  const insertRow = {
    id,
    slug,
    sku,
    name,
    category_slug: categoryRow.slug,
    category_name: payload.categoryName?.trim() || categoryRow.name,
    short_description: String(payload.shortDescription || '').trim(),
    description: String(payload.description || '').trim(),
    price,
    compare_at_price: compareAtPrice,
    dimensions: String(payload.dimensions || '').trim(),
    sizes: Array.isArray(payload.sizes) ? payload.sizes.map((s) => String(s).trim()).filter(Boolean) : [],
    paper_qualities: Array.isArray(payload.paperQualities)
      ? payload.paperQualities.map((p) => String(p).trim()).filter(Boolean)
      : [],
    page_count: Math.max(1, Math.floor(Number(payload.pageCount || 14))),
    designs: Array.isArray(payload.designs) ? payload.designs : [],
    images,
    artwork_variant: payload.artworkVariant || null,
    hsn_code: String(payload.hsnCode || '4910').trim(),
    gst_rate: gstRate,
    stock,
    low_stock_threshold: Math.max(0, Math.floor(Number(payload.lowStockThreshold ?? 15))),
    status: payload.status || 'published',
    is_featured: Boolean(payload.isFeatured),
    is_best_seller: Boolean(payload.isBestSeller),
    is_new_arrival: Boolean(payload.isNewArrival),
    is_seasonal_offer: Boolean(payload.isSeasonalOffer),
    delivery_days_min: Math.max(1, Math.floor(Number(payload.deliveryDaysMin ?? 4))),
    delivery_days_max: Math.max(1, Math.floor(Number(payload.deliveryDaysMax ?? 7))),
  };

  const { data: created, error } = await supa
    .from('products')
    .insert(insertRow)
    .select('*')
    .single();

  if (error || !created) {
    throw new Error(`Failed to create product: ${error?.message || 'Unknown database error'}`);
  }

  // Optional variants creation
  if (Array.isArray(payload.variants) && payload.variants.length > 0) {
    const variantRows = payload.variants.map((v) => ({
      product_id: created.id,
      sku: String(v.sku).trim().toUpperCase(),
      size_label: String(v.sizeLabel || '').trim(),
      paper_quality: String(v.paperQuality || '').trim(),
      design_name: String(v.designName || '').trim(),
      price_override: v.priceOverride ?? null,
      compare_at_price_override: v.compareAtPriceOverride ?? null,
      stock: Math.max(0, Math.floor(Number(v.stock || 0))),
      image_url: v.imageUrl && isSafeImageUrl(v.imageUrl) ? v.imageUrl : null,
      is_active: v.isActive !== false,
    }));
    const { error: varErr } = await supa.from('product_variants').insert(variantRows);
    if (varErr) {
      throw new Error(`Product created, but variant insert failed: ${varErr.message}`);
    }
  }

  if (stock > 0) {
    await supa.from('inventory_logs').insert({
      product_id: created.id,
      sku: created.sku,
      product_name: created.name,
      change_qty: stock,
      previous_stock: 0,
      new_stock: stock,
      reason: 'restock',
      note: 'Initial product stock on creation',
      actor_email: actor.email,
    });
  }

  await writeAdminAuditLog(supa, actor, 'product.create', 'product', created.id, {
    sku: created.sku,
    name: created.name,
    price: created.price,
    stock: created.stock,
  });

  return created as SupabaseProductRow;
}

/**
 * Updates an existing product in Supabase `public.products` with stock audit tracking
 * and optional image uploads / variant sync.
 */
export async function updateProductInSupabase(
  productId: string,
  patch: Partial<AdminProductPayload>,
  actor: SupabaseAdminActor,
  client?: SupabaseClient,
): Promise<SupabaseProductRow> {
  const supa = requireClient(client);

  const { data: existing, error: fetchErr } = await supa
    .from('products')
    .select('*')
    .eq('id', productId)
    .maybeSingle();

  if (fetchErr) throw new Error(`Failed to fetch product: ${fetchErr.message}`);
  if (!existing) throw new Error(`Product "${productId}" not found.`);

  const updates: Record<string, unknown> = {};

  if (patch.name !== undefined) {
    const name = String(patch.name).trim();
    if (name.length < 2) throw new Error('Product name must be at least 2 characters.');
    updates.name = name;
  }
  if (patch.slug !== undefined) {
    const slug = slugify(patch.slug);
    if (slug) updates.slug = slug;
  }
  if (patch.sku !== undefined) {
    const sku = String(patch.sku).trim().toUpperCase();
    if (sku.length < 2) throw new Error('Invalid SKU.');
    updates.sku = sku;
  }
  if (patch.categorySlug !== undefined) {
    const catSlug = slugify(patch.categorySlug);
    const { data: cat, error: catErr } = await supa
      .from('categories')
      .select('slug, name')
      .eq('slug', catSlug)
      .maybeSingle();
    if (catErr) throw new Error(`Category lookup failed: ${catErr.message}`);
    if (!cat) throw new Error(`Category "${catSlug}" not found.`);
    updates.category_slug = cat.slug;
    updates.category_name = patch.categoryName?.trim() || cat.name;
  }
  if (patch.shortDescription !== undefined) updates.short_description = String(patch.shortDescription).trim();
  if (patch.description !== undefined) updates.description = String(patch.description).trim();
  if (patch.price !== undefined) {
    const price = Math.round(Number(patch.price));
    if (!Number.isFinite(price) || price < 0) throw new Error('Price must be a non-negative integer.');
    updates.price = price;
  }
  if (patch.compareAtPrice !== undefined) {
    const cap = Math.round(Number(patch.compareAtPrice));
    if (!Number.isFinite(cap) || cap < 0) throw new Error('Compare-at price must be non-negative.');
    updates.compare_at_price = cap;
  }
  if (patch.dimensions !== undefined) updates.dimensions = String(patch.dimensions).trim();
  if (patch.sizes !== undefined) updates.sizes = patch.sizes.map((s) => String(s).trim()).filter(Boolean);
  if (patch.paperQualities !== undefined) {
    updates.paper_qualities = patch.paperQualities.map((p) => String(p).trim()).filter(Boolean);
  }
  if (patch.pageCount !== undefined) updates.page_count = Math.max(1, Math.floor(Number(patch.pageCount)));
  if (patch.designs !== undefined) updates.designs = patch.designs;
  if (patch.artworkVariant !== undefined) updates.artwork_variant = patch.artworkVariant || null;
  if (patch.hsnCode !== undefined) updates.hsn_code = String(patch.hsnCode).trim();
  if (patch.gstRate !== undefined) {
    const rate = Number(patch.gstRate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 28) throw new Error('GST rate must be between 0 and 28.');
    updates.gst_rate = rate;
  }
  if (patch.lowStockThreshold !== undefined) {
    updates.low_stock_threshold = Math.max(0, Math.floor(Number(patch.lowStockThreshold)));
  }
  if (patch.status !== undefined) {
    if (!['published', 'draft', 'archived'].includes(patch.status)) {
      throw new Error('Invalid product status.');
    }
    updates.status = patch.status;
  }
  if (patch.isFeatured !== undefined) updates.is_featured = Boolean(patch.isFeatured);
  if (patch.isBestSeller !== undefined) updates.is_best_seller = Boolean(patch.isBestSeller);
  if (patch.isNewArrival !== undefined) updates.is_new_arrival = Boolean(patch.isNewArrival);
  if (patch.isSeasonalOffer !== undefined) updates.is_seasonal_offer = Boolean(patch.isSeasonalOffer);
  if (patch.deliveryDaysMin !== undefined) updates.delivery_days_min = Math.max(1, Math.floor(Number(patch.deliveryDaysMin)));
  if (patch.deliveryDaysMax !== undefined) updates.delivery_days_max = Math.max(1, Math.floor(Number(patch.deliveryDaysMax)));

  if (patch.images !== undefined || patch.imageDataUrls !== undefined) {
    const baseImages = patch.images !== undefined ? patch.images : (existing.images as string[]);
    updates.images = await resolveAndValidateImages(
      baseImages,
      patch.imageDataUrls,
      String(updates.slug || existing.slug),
      supa,
    );
  }

  let updatedRow = existing as SupabaseProductRow;

  if (Object.keys(updates).length > 0) {
    const { data, error } = await supa
      .from('products')
      .update(updates)
      .eq('id', productId)
      .select('*')
      .single();

    if (error || !data) {
      throw new Error(`Failed to update product: ${error?.message || 'Unknown error'}`);
    }
    updatedRow = data as SupabaseProductRow;
  }

  // Handle stock delta atomically via PostgreSQL RPC so inventory_logs stay exact
  if (patch.stock !== undefined) {
    const desiredStock = Math.max(0, Math.floor(Number(patch.stock)));
    const delta = desiredStock - Number(existing.stock);
    if (delta !== 0) {
      const { error: stockErr } = await supa.rpc('adjust_product_stock', {
        p_product_id: productId,
        p_delta: delta,
        p_reason: delta > 0 ? 'restock' : 'manual_adjustment',
        p_reference_id: null,
        p_note: 'Admin product update stock change',
        p_actor_email: actor.email,
      });
      if (stockErr) {
        throw new Error(`Product updated, but stock adjustment failed: ${stockErr.message}`);
      }
      updatedRow.stock = desiredStock;
    }
  }

  await writeAdminAuditLog(supa, actor, 'product.update', 'product', productId, {
    updatedFields: Object.keys(updates),
    stockChanged: patch.stock !== undefined ? { from: existing.stock, to: patch.stock } : undefined,
  });

  return updatedRow;
}

/**
 * Deletes a product in Supabase and optionally removes its Supabase Storage images.
 */
export async function deleteProductInSupabase(
  productId: string,
  actor: SupabaseAdminActor,
  options?: { cleanupStorageImages?: boolean },
  client?: SupabaseClient,
): Promise<{ deletedId: string }> {
  const supa = requireClient(client);
  const { data: existing, error: fetchErr } = await supa
    .from('products')
    .select('id, sku, name, images')
    .eq('id', productId)
    .maybeSingle();

  if (fetchErr) throw new Error(`Product lookup failed: ${fetchErr.message}`);
  if (!existing) throw new Error(`Product "${productId}" not found.`);

  const { error: delErr } = await supa.from('products').delete().eq('id', productId);
  if (delErr) throw new Error(`Failed to delete product: ${delErr.message}`);

  if (options?.cleanupStorageImages && Array.isArray(existing.images)) {
    for (const img of existing.images as string[]) {
      if (img.includes('/storage/v1/object/public/product-images/')) {
        await deleteProductImageFromSupabase(img, supa).catch(() => {});
      }
    }
  }

  await writeAdminAuditLog(supa, actor, 'product.delete', 'product', productId, {
    sku: existing.sku,
    name: existing.name,
  });

  return { deletedId: productId };
}
