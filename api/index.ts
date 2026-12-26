import { createApiApp } from '../server/app.ts';

// Dedicated raw-body webhook lives at /api/webhooks/razorpay.ts
const app = createApiApp({ includeWebhook: false });

export default app;
