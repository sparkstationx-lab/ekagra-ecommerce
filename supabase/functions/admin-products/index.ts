import { handleCorsPreflight, jsonResponse } from '../_shared/cors.ts';
import { getSupabaseServiceClient, requireAdminUser } from '../_shared/supabase.ts';

const ALLOWED_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function isSafeUrl(url: string): boolean {
  if (url.startsWith('/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function verifyMagicBytes(bytes: Uint8Array, mime: string): boolean {
  if (bytes.length < 12) return false;
  if (mime === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === 'image/png') {
    return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  }
  if (mime === 'image/gif') return bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46;
  if (mime === 'image/webp') {
    return (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }
  return false;
}

function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function uploadDataUrlToStorage(
  supa: ReturnType<typeof getSupabaseServiceClient>,
  dataUrl: string,
  hint: string,
): Promise<{ path: string; publicUrl: string }> {
  const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
  if (!match) {
    throw Object.assign(new Error('Only JPEG, PNG, WEBP, or GIF images are allowed.'), { status: 400 });
  }
  const mime = match[1];
  const ext = ALLOWED_MIME[mime];
  const bytes = decodeBase64(match[2]);
  if (bytes.byteLength > 5 * 1024 * 1024) {
    throw Object.assign(new Error('Image exceeds the 5 MB upload limit.'), { status: 400 });
  }
  if (!verifyMagicBytes(bytes, mime)) {
    throw Object.assign(new Error('Image binary header does not match MIME type.'), { status: 400 });
  }

  const objectPath = `products/${slugify(hint) || 'calendar'}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const { error } = await supa.storage.from('product-images').upload(objectPath, bytes, {
    contentType: mime,
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) {
    throw Object.assign(new Error(`Storage upload failed: ${error.message}`), { status: 500 });
  }

  const { data: pub } = supa.storage.from('product-images').getPublicUrl(objectPath);
  return { path: objectPath, publicUrl: pub.publicUrl };
}

/**
 * Supabase Edge Function: admin-products
 * Admin-only CRUD + Supabase Storage upload for Ekagra catalog management.
 * Supports:
 *   POST   /admin-products                -> Create product (or action='upload-image')
 *   PUT    /admin-products                -> Update product by id (with atomic stock RPC)
 *   DELETE /admin-products?id=<productId> -> Delete product
 */
Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  try {
    const supa = getSupabaseServiceClient();
    const admin = await requireAdminUser(req, supa);

    if (req.method === 'POST') {
      const body = await req.json();

      // Dedicated image upload action
      if (body.action === 'upload-image') {
        const uploaded = await uploadDataUrlToStorage(
          supa,
          String(body.dataUrl || ''),
          String(body.fileName || 'calendar'),
        );
        return jsonResponse(req, uploaded, 201);
      }

      const name = String(body.name || '').trim();
      const sku = String(body.sku || '').trim().toUpperCase();
      const categorySlug = slugify(String(body.categorySlug || ''));
      const price = Math.round(Number(body.price));
      if (!name || !sku || !categorySlug || !Number.isFinite(price) || price < 0) {
        return jsonResponse(req, { error: 'Valid name, sku, categorySlug, and price are required.' }, 400);
      }

      const { data: cat } = await supa
        .from('categories')
        .select('slug, name')
        .eq('slug', categorySlug)
        .maybeSingle();
      if (!cat) {
        return jsonResponse(req, { error: `Category "${categorySlug}" does not exist.` }, 400);
      }

      const finalImages: string[] = [];
      for (const rawImg of Array.isArray(body.images) ? body.images : []) {
        const val = String(rawImg || '').trim();
        if (!val) continue;
        if (val.startsWith('data:image/')) {
          const uploaded = await uploadDataUrlToStorage(supa, val, name);
          finalImages.push(uploaded.publicUrl);
        } else if (isSafeUrl(val)) {
          finalImages.push(val);
        }
      }

      const id = String(body.id || '').trim() || `prod-${crypto.randomUUID().slice(0, 12)}`;
      const slug = slugify(String(body.slug || `${name}-${sku}`)) || id;
      const stock = Math.max(0, Math.floor(Number(body.stock || 0)));

      const { data: created, error } = await supa
        .from('products')
        .insert({
          id,
          slug,
          sku,
          name,
          category_slug: cat.slug,
          category_name: String(body.categoryName || cat.name),
          short_description: String(body.shortDescription || '').trim(),
          description: String(body.description || '').trim(),
          price,
          compare_at_price: Math.max(price, Math.round(Number(body.compareAtPrice ?? price))),
          dimensions: String(body.dimensions || '').trim(),
          sizes: Array.isArray(body.sizes) ? body.sizes : [],
          paper_qualities: Array.isArray(body.paperQualities) ? body.paperQualities : [],
          page_count: Math.max(1, Math.floor(Number(body.pageCount || 14))),
          designs: Array.isArray(body.designs) ? body.designs : [],
          images: finalImages,
          artwork_variant: body.artworkVariant || null,
          hsn_code: String(body.hsnCode || '4910').trim(),
          gst_rate: Number(body.gstRate ?? 12),
          stock,
          low_stock_threshold: Math.max(0, Math.floor(Number(body.lowStockThreshold ?? 15))),
          status: body.status || 'published',
          is_featured: Boolean(body.isFeatured),
          is_best_seller: Boolean(body.isBestSeller),
          is_new_arrival: Boolean(body.isNewArrival),
          is_seasonal_offer: Boolean(body.isSeasonalOffer),
        })
        .select('*')
        .single();

      if (error) {
        throw Object.assign(new Error(error.message), { status: 400 });
      }

      await supa.from('admin_audit_logs').insert({
        actor_id: admin.id,
        actor_email: admin.email,
        actor_role: admin.role,
        action: 'product.create',
        entity_type: 'product',
        entity_id: created.id,
        changes: { sku: created.sku, name: created.name, price: created.price, stock: created.stock },
      });

      return jsonResponse(req, { product: created }, 201);
    }

    if (req.method === 'PUT' || req.method === 'PATCH') {
      const body = await req.json();
      const productId = String(body.id || '').trim();
      if (!productId) {
        return jsonResponse(req, { error: 'Product id is required for update.' }, 400);
      }

      const { data: existing } = await supa
        .from('products')
        .select('*')
        .eq('id', productId)
        .maybeSingle();

      if (!existing) {
        return jsonResponse(req, { error: 'Product not found.' }, 404);
      }

      const updates: Record<string, unknown> = {};
      if (body.name !== undefined) updates.name = String(body.name).trim();
      if (body.sku !== undefined) updates.sku = String(body.sku).trim().toUpperCase();
      if (body.slug !== undefined) updates.slug = slugify(String(body.slug));
      if (body.shortDescription !== undefined) updates.short_description = String(body.shortDescription).trim();
      if (body.description !== undefined) updates.description = String(body.description).trim();
      if (body.price !== undefined) updates.price = Math.max(0, Math.round(Number(body.price)));
      if (body.compareAtPrice !== undefined) updates.compare_at_price = Math.max(0, Math.round(Number(body.compareAtPrice)));
      if (body.dimensions !== undefined) updates.dimensions = String(body.dimensions).trim();
      if (body.sizes !== undefined) updates.sizes = body.sizes;
      if (body.paperQualities !== undefined) updates.paper_qualities = body.paperQualities;
      if (body.pageCount !== undefined) updates.page_count = Math.max(1, Math.floor(Number(body.pageCount)));
      if (body.designs !== undefined) updates.designs = body.designs;
      if (body.hsnCode !== undefined) updates.hsn_code = String(body.hsnCode).trim();
      if (body.gstRate !== undefined) updates.gst_rate = Number(body.gstRate);
      if (body.lowStockThreshold !== undefined) updates.low_stock_threshold = Math.max(0, Math.floor(Number(body.lowStockThreshold)));
      if (body.status !== undefined) updates.status = body.status;
      if (body.isFeatured !== undefined) updates.is_featured = Boolean(body.isFeatured);
      if (body.isBestSeller !== undefined) updates.is_best_seller = Boolean(body.isBestSeller);
      if (body.isNewArrival !== undefined) updates.is_new_arrival = Boolean(body.isNewArrival);
      if (body.isSeasonalOffer !== undefined) updates.is_seasonal_offer = Boolean(body.isSeasonalOffer);

      if (body.categorySlug !== undefined) {
        const catSlug = slugify(String(body.categorySlug));
        const { data: cat } = await supa.from('categories').select('slug, name').eq('slug', catSlug).maybeSingle();
        if (!cat) return jsonResponse(req, { error: `Category "${catSlug}" not found.` }, 400);
        updates.category_slug = cat.slug;
        updates.category_name = cat.name;
      }

      if (Array.isArray(body.images)) {
        const finalImages: string[] = [];
        for (const rawImg of body.images) {
          const val = String(rawImg || '').trim();
          if (!val) continue;
          if (val.startsWith('data:image/')) {
            const uploaded = await uploadDataUrlToStorage(supa, val, String(updates.name || existing.name));
            finalImages.push(uploaded.publicUrl);
          } else if (isSafeUrl(val)) {
            finalImages.push(val);
          }
        }
        updates.images = finalImages;
      }

      let updated = existing;
      if (Object.keys(updates).length > 0) {
        const { data, error } = await supa
          .from('products')
          .update(updates)
          .eq('id', productId)
          .select('*')
          .single();
        if (error) throw Object.assign(new Error(error.message), { status: 400 });
        updated = data;
      }

      if (body.stock !== undefined) {
        const targetStock = Math.max(0, Math.floor(Number(body.stock)));
        const delta = targetStock - Number(existing.stock);
        if (delta !== 0) {
          const { error: stockErr } = await supa.rpc('adjust_product_stock', {
            p_product_id: productId,
            p_delta: delta,
            p_reason: delta > 0 ? 'restock' : 'manual_adjustment',
            p_reference_id: null,
            p_note: 'Admin Edge Function product update',
            p_actor_email: admin.email,
          });
          if (stockErr) throw Object.assign(new Error(stockErr.message), { status: 400 });
          updated.stock = targetStock;
        }
      }

      await supa.from('admin_audit_logs').insert({
        actor_id: admin.id,
        actor_email: admin.email,
        actor_role: admin.role,
        action: 'product.update',
        entity_type: 'product',
        entity_id: productId,
        changes: { updatedFields: Object.keys(updates) },
      });

      return jsonResponse(req, { product: updated }, 200);
    }

    if (req.method === 'DELETE') {
      const url = new URL(req.url);
      const productId = (url.searchParams.get('id') || '').trim();
      if (!productId) {
        return jsonResponse(req, { error: 'Query parameter ?id=<productId> is required.' }, 400);
      }

      const { error } = await supa.from('products').delete().eq('id', productId);
      if (error) throw Object.assign(new Error(error.message), { status: 400 });

      await supa.from('admin_audit_logs').insert({
        actor_id: admin.id,
        actor_email: admin.email,
        actor_role: admin.role,
        action: 'product.delete',
        entity_type: 'product',
        entity_id: productId,
        changes: {},
      });

      return jsonResponse(req, { deletedId: productId }, 200);
    }

    return jsonResponse(req, { error: 'Method not allowed.' }, 405);
  } catch (err) {
    const status = typeof (err as { status?: number })?.status === 'number'
      ? (err as { status: number }).status
      : 500;
    return jsonResponse(
      req,
      { error: err instanceof Error ? err.message : 'Admin product request failed.' },
      status,
    );
  }
});
