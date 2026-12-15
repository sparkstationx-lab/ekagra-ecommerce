const encoder = new TextEncoder();

/**
 * Constant-time hex string comparison to prevent timing side-channels.
 */
export function constantTimeEqualHex(a: string, b: string): boolean {
  const normA = a.trim().toLowerCase();
  const normB = b.trim().toLowerCase();
  if (normA.length === 0 || normA.length !== normB.length) return false;
  let diff = 0;
  for (let i = 0; i < normA.length; i++) {
    diff |= normA.charCodeAt(i) ^ normB.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Computes lowercase hex HMAC-SHA256 via Web Crypto API.
 */
export async function computeHmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  const bytes = new Uint8Array(sigBuffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Verifies Razorpay Checkout payment signature:
 * HMAC_SHA256(razorpay_order_id + "|" + razorpay_payment_id, RAZORPAY_KEY_SECRET)
 */
export async function verifyRazorpayCheckoutSignature(params: {
  razorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  keySecret: string;
}): Promise<boolean> {
  if (
    !params.keySecret ||
    !params.razorpayOrderId ||
    !params.razorpayPaymentId ||
    !params.razorpaySignature
  ) {
    return false;
  }
  const expected = await computeHmacSha256Hex(
    params.keySecret,
    `${params.razorpayOrderId}|${params.razorpayPaymentId}`,
  );
  return constantTimeEqualHex(expected, params.razorpaySignature);
}

/**
 * Verifies Razorpay Webhook signature against exact raw request body string:
 * HMAC_SHA256(rawBody, RAZORPAY_WEBHOOK_SECRET)
 */
export async function verifyRazorpayWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string;
  webhookSecret: string;
}): Promise<boolean> {
  if (!params.webhookSecret || !params.signatureHeader || !params.rawBody) {
    return false;
  }
  const expected = await computeHmacSha256Hex(params.webhookSecret, params.rawBody);
  return constantTimeEqualHex(expected, params.signatureHeader);
}
