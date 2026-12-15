import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdmin } from '../supabase.ts';

export const PRODUCT_IMAGES_BUCKET = 'product-images';
export const MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

export interface ProductImageUploadResult {
  bucket: string;
  path: string;
  publicUrl: string;
  contentType: string;
  sizeBytes: number;
}

/**
 * Verifies actual image file magic bytes so MIME spoofing is rejected server-side.
 */
function verifyImageMagicBytes(bytes: Uint8Array, mime: string): boolean {
  if (bytes.length < 12) return false;
  if (mime === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  if (mime === 'image/gif') {
    return (
      bytes[0] === 0x47 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x38 &&
      (bytes[4] === 0x37 || bytes[4] === 0x39) &&
      bytes[5] === 0x61
    );
  }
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

function sanitizeKeySegment(value: string, fallback: string): string {
  const cleaned = value
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || fallback;
}

function resolveClient(client?: SupabaseClient | null): SupabaseClient {
  const supa = client || getSupabaseAdmin();
  if (!supa) {
    throw new Error('Supabase Storage is not configured. Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  }
  return supa;
}

/**
 * Uploads a validated binary buffer directly to Supabase Storage (`product-images` bucket).
 */
export async function uploadProductImageBufferToSupabase(params: {
  buffer: Buffer | Uint8Array;
  contentType: string;
  fileNameHint?: string;
  folder?: string;
  upsert?: boolean;
  client?: SupabaseClient;
}): Promise<ProductImageUploadResult> {
  const contentType = params.contentType.trim().toLowerCase();
  const ext = ALLOWED_MIME_TO_EXT[contentType];
  if (!ext) {
    throw new Error('Unsupported image format. Allowed types: JPEG, PNG, WEBP, GIF.');
  }

  const bytes = params.buffer instanceof Uint8Array ? params.buffer : new Uint8Array(params.buffer);
  if (bytes.byteLength === 0) {
    throw new Error('Image file is empty.');
  }
  if (bytes.byteLength > MAX_PRODUCT_IMAGE_BYTES) {
    throw new Error('Image exceeds the 5 MB upload limit.');
  }
  if (!verifyImageMagicBytes(bytes, contentType)) {
    throw new Error('File contents do not match the declared image type.');
  }

  const folder = sanitizeKeySegment(params.folder || 'products', 'products');
  const slug = sanitizeKeySegment(params.fileNameHint || 'calendar', 'calendar');
  const objectPath = `${folder}/${slug}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;

  const supa = resolveClient(params.client);
  const { error } = await supa.storage.from(PRODUCT_IMAGES_BUCKET).upload(objectPath, bytes, {
    contentType,
    cacheControl: '31536000',
    upsert: Boolean(params.upsert),
  });

  if (error) {
    throw new Error(`Supabase Storage upload failed: ${error.message}`);
  }

  const { data: pub } = supa.storage.from(PRODUCT_IMAGES_BUCKET).getPublicUrl(objectPath);
  return {
    bucket: PRODUCT_IMAGES_BUCKET,
    path: objectPath,
    publicUrl: pub.publicUrl,
    contentType,
    sizeBytes: bytes.byteLength,
  };
}

/**
 * Decodes a base64 image Data URL, validates magic bytes & size, and uploads to Supabase Storage.
 */
export async function uploadProductImageDataUrlToSupabase(params: {
  dataUrl: string;
  fileNameHint?: string;
  folder?: string;
  client?: SupabaseClient;
}): Promise<ProductImageUploadResult> {
  const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/.exec(
    params.dataUrl.trim(),
  );
  if (!match) {
    throw new Error('Invalid image Data URL. Only PNG, JPEG, WEBP, or GIF images are allowed.');
  }
  const contentType = match[1];
  const buffer = Buffer.from(match[2], 'base64');
  return uploadProductImageBufferToSupabase({
    buffer,
    contentType,
    fileNameHint: params.fileNameHint,
    folder: params.folder,
    client: params.client,
  });
}

/**
 * Deletes an object from the `product-images` Supabase Storage bucket.
 * Accepts either a bucket-relative object path or a full Supabase public URL.
 */
export async function deleteProductImageFromSupabase(
  pathOrPublicUrl: string,
  client?: SupabaseClient,
): Promise<{ deleted: boolean; path: string }> {
  const supa = resolveClient(client);
  let objectPath = pathOrPublicUrl.trim();
  const marker = `/storage/v1/object/public/${PRODUCT_IMAGES_BUCKET}/`;
  const idx = objectPath.indexOf(marker);
  if (idx !== -1) {
    objectPath = decodeURIComponent(objectPath.slice(idx + marker.length));
  }
  objectPath = objectPath.replace(/^\/+/, '');
  if (!objectPath || objectPath.includes('..')) {
    throw new Error('Invalid storage object path.');
  }

  const { error } = await supa.storage.from(PRODUCT_IMAGES_BUCKET).remove([objectPath]);
  if (error) {
    throw new Error(`Failed to remove image from Supabase Storage: ${error.message}`);
  }
  return { deleted: true, path: objectPath };
}

/**
 * Creates a short-lived signed upload URL so an authenticated admin can upload directly to Supabase Storage.
 */
export async function createSignedProductUploadUrl(params: {
  fileNameHint: string;
  contentType: string;
  folder?: string;
  client?: SupabaseClient;
}): Promise<{ path: string; signedUrl: string; token: string; publicUrl: string }> {
  const contentType = params.contentType.trim().toLowerCase();
  const ext = ALLOWED_MIME_TO_EXT[contentType];
  if (!ext) {
    throw new Error('Unsupported image format. Allowed types: JPEG, PNG, WEBP, GIF.');
  }

  const folder = sanitizeKeySegment(params.folder || 'products', 'products');
  const slug = sanitizeKeySegment(params.fileNameHint || 'calendar', 'calendar');
  const objectPath = `${folder}/${slug}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;

  const supa = resolveClient(params.client);
  const { data, error } = await supa.storage
    .from(PRODUCT_IMAGES_BUCKET)
    .createSignedUploadUrl(objectPath);

  if (error || !data) {
    throw new Error(`Unable to create signed upload URL: ${error?.message || 'Unknown error'}`);
  }

  const { data: pub } = supa.storage.from(PRODUCT_IMAGES_BUCKET).getPublicUrl(objectPath);
  return {
    path: objectPath,
    signedUrl: data.signedUrl,
    token: data.token,
    publicUrl: pub.publicUrl,
  };
}
