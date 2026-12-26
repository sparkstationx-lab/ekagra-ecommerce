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

const RAZORPAY_KEY_ID_PATTERN = /^rzp_(live|test)_[A-Za-z0-9]+$/;

export function getRazorpayCredentials() {
  const rawKeyId = (process.env.RAZORPAY_KEY_ID || '').trim();
  const keySecret = (process.env.RAZORPAY_KEY_SECRET || '').trim();
  const webhookSecret = (process.env.RAZORPAY_WEBHOOK_SECRET || '').trim();
  const keyIdValid = RAZORPAY_KEY_ID_PATTERN.test(rawKeyId);
  const keyId = keyIdValid ? rawKeyId : '';
  return {
    keyId,
    keySecret,
    webhookSecret,
    malformedKeyId: Boolean(rawKeyId && !keyIdValid),
    configured: Boolean(keyId && keySecret),
    webhookConfigured: Boolean(webhookSecret),
  };
}

function getRazorpayClient(): Razorpay {
  const { keyId, keySecret, configured, malformedKeyId } = getRazorpayCredentials();
  if (malformedKeyId) {
    throw new RazorpayGatewayError(
      'RAZORPAY_KEY_ID is malformed. Use only your rzp_live_* or rzp_test_* Key ID in RAZORPAY_KEY_ID and the secret in RAZORPAY_KEY_SECRET.',
      401,
    );
  }
  if (!configured) {
    throw new RazorpayGatewayError(
      'Razorpay API credentials are not configured on the server. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET.',
      503,
    );
  }
  return new Razorpay({
    key_id: keyId,
    key_secret: keySecret,
  });
}

function extractRazorpayStatusCode(err: unknown): number {
  if (err && typeof err === 'object') {
    const rec = err as { statusCode?: unknown; error?: { description?: unknown } };
    if (typeof rec.statusCode === 'number' && (rec.statusCode === 401 || rec.statusCode === 403)) {
      return rec.statusCode;
    }
    const desc = String(rec.error?.description || '').toLowerCase();
    if (desc.includes('authentication failed') || desc.includes('invalid api key')) {
      return 401;
    }
  }
  return 500;
}

export async function createRazorpayOrder(params: {
  amountPaise: number;
  currency?: string;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<{
  order_id: string;
  amount: number;
  currency: string;
}> {
  const amount = Math.round(Number(params.amountPaise));
  if (!Number.isFinite(amount) || amount < 100) {
    throw new RazorpayGatewayError('Order amount must be at least 100 paise (₹1.00).', 400);
  }

  const currency = (params.currency || 'INR').trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(currency)) {
    throw new RazorpayGatewayError('Currency must be a valid 3-letter ISO code (e.g. INR).', 400);
  }

  const receipt = params.receipt.trim().slice(0, 40) || `rcpt_${Date.now()}`;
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
      throw new RazorpayGatewayError(
        'Razorpay authentication failed (401). Update RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET with valid credentials.',
        401,
      );
    }
    if (status === 403 || desc.toLowerCase().includes('access denied')) {
      throw new RazorpayGatewayError(
        'Razorpay denied order creation for this key (403). Verify Live Mode & API activation in your Razorpay Dashboard.',
        403,
      );
    }
    throw new RazorpayGatewayError(`Razorpay order creation failed: ${desc}`, 502);
  }
}

export async function fetchRazorpayPayment(paymentId: string): Promise<{
  id: string;
  order_id: string;
  amount: number;
  currency: string;
  status: string;
  method?: string;
} | null> {
  const { configured } = getRazorpayCredentials();
  if (!configured || !paymentId.trim()) return null;
  const client = getRazorpayClient();
  const payment = await client.payments.fetch(paymentId.trim());
  return {
    id: String(payment.id),
    order_id: String(payment.order_id || ''),
    amount: Number(payment.amount || 0),
    currency: String(payment.currency || 'INR').toUpperCase(),
    status: String(payment.status || ''),
    method: payment.method ? String(payment.method) : undefined,
  };
}

export function verifyRazorpayPaymentSignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
}): boolean {
  const { keySecret, configured } = getRazorpayCredentials();
  if (!configured) return false;
  const orderId = params.razorpayOrderId.trim();
  const paymentId = params.razorpayPaymentId.trim();
  const signature = params.razorpaySignature.trim();
  if (!orderId || !paymentId || !signature) return false;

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

export async function createRazorpayRefund(params: {
  razorpayPaymentId: string;
  amountInRupees: number;
  reason?: string;
}): Promise<{
  refundId: string;
  amount: number;
  status: string;
}> {
  const paymentId = params.razorpayPaymentId.trim();
  if (!paymentId) {
    throw new RazorpayGatewayError('Missing gateway payment ID for Razorpay refund.', 400);
  }
  const amountPaise = Math.max(100, Math.round(params.amountInRupees * 100));
  const client = getRazorpayClient();

  try {
    const data = await client.payments.refund(paymentId, {
      amount: amountPaise,
      speed: 'normal',
      notes: { reason: params.reason || 'Admin initiated refund' },
    });
    return {
      refundId: data.id,
      amount: Math.round(Number(data.amount || amountPaise) / 100),
      status: data.status || 'processed',
    };
  } catch (err) {
    if (err instanceof RazorpayGatewayError) throw err;
    const desc =
      err && typeof err === 'object' && 'error' in err
        ? String((err as { error?: { description?: unknown } }).error?.description || 'Refund rejected')
        : err instanceof Error
          ? err.message
          : 'Refund rejected';
    throw new RazorpayGatewayError(`Razorpay refund failed: ${desc}`, 502);
  }
}
