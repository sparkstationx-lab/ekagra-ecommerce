import type { VercelRequest, VercelResponse } from '@vercel/node';
import { handleRazorpayWebhookRaw } from '../../server/webhookHandler.ts';

// Disable Vercel automatic JSON body parsing so HMAC-SHA256 runs on exact raw bytes
export const config = {
  api: {
    bodyParser: false,
  },
};

const MAX_WEBHOOK_BYTES = 2 * 1024 * 1024; // 2 MB (under Vercel's 4.5 MB ceiling)

async function readRawStream(req: VercelRequest): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_WEBHOOK_BYTES) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    chunks.push(buf);
  }

  return Buffer.concat(chunks);
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed.' });
    return;
  }

  let rawBody: Buffer;
  try {
    rawBody = await readRawStream(req);
  } catch (err) {
    if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
      res.status(413).json({ error: 'Webhook payload exceeds maximum allowed size.' });
      return;
    }
    res.status(400).json({ error: 'Unable to read raw webhook request stream.' });
    return;
  }

  const sigHeader = req.headers['x-razorpay-signature'];
  const eventIdHeader = req.headers['x-razorpay-event-id'];

  const result = await handleRazorpayWebhookRaw({
    rawBody,
    signatureHeader: Array.isArray(sigHeader) ? sigHeader[0] || '' : String(sigHeader || ''),
    eventIdHeader: Array.isArray(eventIdHeader) ? eventIdHeader[0] || '' : String(eventIdHeader || ''),
  });

  res.status(result.statusCode).json(result.body);
}
