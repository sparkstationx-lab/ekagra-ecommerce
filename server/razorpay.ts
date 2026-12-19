import crypto from 'node:crypto';
import Razorpay from 'razorpay';
import { safeEqualStrings } from './auth.ts';

export class RazorpayGatewayError extends Error {
  statusCode: number;

  constructor(message: string, statusCode = 500) {
    super(message);
    this.name = 'RazorpayGatewayError';
    this.statusCode = statusCode;
  }
}

export function getRazorpayCredentials() {
  const keyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  return {
    keyId,
    keySecret,
    webhookSecret,
    configured: Boolean(keyId && keySecret),
  };
}

function getRazorpayClient(): Razorpay {
  const { keyId, keySecret, configured } = getRazorpayCredentials();
  if (!configured) {
    throw new RazorpayGatewayError(
      'Razorpay credentials are not configured on the server.',
      401,
    );
  }
  return new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });
}

function extractRazorpayStatusCode(err: unknown): number {
  if (err && typeof err === 'object') {
    const rec = err as { statusCode?: unknown; error?: { code?: unknown; description?: unknown } };
    if (typeof rec.statusCode === 'number') {
      if (rec.statusCode === 401 || rec.statusCode === 403) return 401;
    }
    const desc = String(rec.error?.description || '').toLowerCase();
    if (desc.includes('authentication failed') || desc.includes('invalid api key')) {
      return 401;
    }
  }
  return 500;
}

export async function createRazorpayOrderDirect(params: {
  amountPaise: number;
  currency?: string;
  receipt?: string;
  notes?: Record<string, string>;
}): Promise<{
  order_id: string;
  amount: number;
  currency: string;
}> {
  const amount = Math.round(Number(params.amountPaise));
  if (!Number.isFinite(amount) || amount < 100) {
    throw new RazorpayGatewayError('Amount must be at least 100 paise (₹1.00).', 400);
  }

  const currency = (params.currency || 'INR').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new RazorpayGatewayError('Currency must be a valid 3-letter ISO code (e.g. INR).', 400);
  }

  const receipt = (params.receipt || `rcpt_${Date.now()}`).trim().slice(0, 40);
  const client = getRazorpayClient();

  try {
    const order = await client.orders.create({
      amount,
      currency,
      receipt,
      notes: params.notes || {},
    });
    return {
      order_id: order.id,
      amount: Number(order.amount),
      currency: String(order.currency || currency),
    };
  } catch (err) {
    if (err instanceof RazorpayGatewayError) throw err;
    const status = extractRazorpayStatusCode(err);
    const desc =
      err && typeof err === 'object' && 'error' in err
        ? String((err as { error?: { description?: unknown } }).error?.description || 'Unknown error')
        : err instanceof Error
          ? err.message
          : 'Unknown error';
    if (status === 401) {
      console.warn(`[Razorpay] Order creation rejected (401): ${desc}`);
      throw new RazorpayGatewayError(
        'Razorpay authentication failed (401). Your Razorpay API Key ID / Secret may be revoked or invalid — please update RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET with an active key pair from your Razorpay Dashboard.',
        401,
      );
    }
    if (desc.toLowerCase().includes('access denied')) {
      console.warn(`[Razorpay] Order creation rejected (Access Denied): ${desc}`);
      throw new RazorpayGatewayError(
        'Razorpay returned Access Denied for this live key. Verify in your Razorpay Dashboard that Live Mode & KYC activation are approved for API orders.',
        403,
      );
    }
    console.warn(`[Razorpay] Order creation failed (${status}): ${desc}`);
    throw new RazorpayGatewayError(`Razorpay order creation failed: ${desc}`, 500);
  }
}

export async function createRazorpayOrderOnGateway(params: {
  amountInRupees: number;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<{
  mode: 'razorpay' | 'test';
  razorpayOrderId: string;
  amount: number;
  currency: string;
  keyId: string | null;
}> {
  const { keyId, configured } = getRazorpayCredentials();
  const amountPaise = Math.max(100, Math.round(params.amountInRupees * 100));

  if (configured) {
    const created = await createRazorpayOrderDirect({
      amountPaise,
      currency: 'INR',
      receipt: params.receipt,
      notes: params.notes,
    });
    return {
      mode: 'razorpay',
      razorpayOrderId: created.order_id,
      amount: created.amount,
      currency: created.currency,
      keyId,
    };
  }

  return {
    mode: 'test',
    razorpayOrderId: `order_ekg_${crypto.randomBytes(7).toString('hex')}`,
    amount: amountPaise,
    currency: 'INR',
    keyId: null,
  };
}

export function verifyRazorpayPaymentSignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): boolean {
  const { keySecret, configured } = getRazorpayCredentials();
  if (!configured) {
    return false;
  }
  const orderId = params.razorpayOrderId.trim();
  const paymentId = params.razorpayPaymentId.trim();
  const signature = params.razorpaySignature.trim();
  if (!orderId || !paymentId || !signature) {
    return false;
  }
  const expected = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  return safeEqualStrings(expected, signature);
}

export function verifyRazorpayWebhookSignature(rawBody: Buffer, signatureHeader: string): boolean {
  const { webhookSecret } = getRazorpayCredentials();
  if (!webhookSecret || !signatureHeader) return false;
  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  return safeEqualStrings(expected, signatureHeader.trim());
}

export async function createRazorpayRefundOnGateway(params: {
  razorpayPaymentId: string;
  amountInRupees: number;
  reason?: string;
}): Promise<{
  refundId: string;
  amount: number;
  status: string;
  mode: 'razorpay' | 'test';
}> {
  const { configured } = getRazorpayCredentials();
  const amountPaise = Math.max(100, Math.round(params.amountInRupees * 100));

  if (configured && params.razorpayPaymentId.startsWith('pay_')) {
    const client = getRazorpayClient();
    try {
      const data = await client.payments.refund(params.razorpayPaymentId, {
        amount: amountPaise,
        speed: 'normal',
        notes: { reason: params.reason || 'Admin initiated refund' },
      });
      return {
        refundId: data.id,
        amount: Math.round(Number(data.amount || amountPaise) / 100),
        status: data.status || 'processed',
        mode: 'razorpay',
      };
    } catch (err) {
      console.error('[Razorpay] SDK refund error:', err);
      throw new Error('Razorpay refund request failed. Verify payment status in Razorpay Dashboard.');
    }
  }

  return {
    refundId: `rfnd_${crypto.randomBytes(7).toString('hex')}`,
    amount: Math.round(params.amountInRupees),
    status: 'processed',
    mode: 'test',
  };
}
