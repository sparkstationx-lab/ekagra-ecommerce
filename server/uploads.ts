import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { uploadProductImageToSupabase } from './supabase.ts';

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

  const supabasePublicUrl = await uploadProductImageToSupabase(uniqueName, buffer, mime);
  if (supabasePublicUrl) {
    return supabasePublicUrl;
  }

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
