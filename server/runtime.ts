/**
 * Shared runtime environment detection for Vercel Serverless vs. local Node.js dev.
 */

export function isVercelRuntime(): boolean {
  return process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV);
}

export function isProductionEnv(): boolean {
  return process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production';
}

export function getAdminSessionSecretError(): string | null {
  const secret = (process.env.SESSION_SECRET || '').trim();
  if (secret.length >= 16) return null;
  if (isVercelRuntime()) {
    return 'SESSION_SECRET is not configured (minimum 16 characters). Set SESSION_SECRET in Vercel Project Settings → Environment Variables.';
  }
  return null;
}

export function getAdminPasscodeError(): string | null {
  const passcode = (process.env.ADMIN_PASSCODE || '').trim();
  if (passcode.length > 0) return null;
  if (isVercelRuntime()) {
    return 'ADMIN_PASSCODE is not configured. Set ADMIN_PASSCODE in Vercel Project Settings → Environment Variables.';
  }
  return null;
}
