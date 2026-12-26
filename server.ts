import dotenv from 'dotenv';
dotenv.config({ override: true });
import crypto from 'node:crypto';
import express from 'express';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import {
  calculateSimpleOrderTotals,
  findOrderByIdentifiers,
  findTransactionByIdentifiers,
  getDb,
  logInventoryChange,
  persistDb,
  type StoreDatabase,
} from './server/store.ts';
import { registerAdminRoutes } from './server/adminRoutes.ts';
import {
  createRazorpayOrder,
  fetchRazorpayPayment,
  getRazorpayCredentials,
  RazorpayGatewayError,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from './server/razorpay.ts';
import {
  adjustProductStockInSupabase,
  hydrateStoreFromSupabase,
  isSupabaseServerConfigured,
  syncOrderToSupabase,
  syncProductToSupabase,
  syncTransactionToSupabase,
  syncWebhookEventToSupabase,
} from './server/supabase.ts';
import { getHarivanshChantWav } from './server/tts.ts';
import type {
  CartItem,
  Order,
  PaymentMethod,
  PaymentTransaction,
} from './src/types.ts';

const ALLOWED_PAYMENT_METHODS: PaymentMethod[] = ['Razorpay', 'Cash on Delivery'];

function buildEstimatedDelivery(daysMin = 5, daysMax = 10): string {
  const start = new Date();
  start.setDate(start.getDate() + daysMin);
  const end = new Date();
  end.setDate(end.getDate() + daysMax);
  const fmt = (d: Date) =>
    d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return `${fmt(start)} – ${fmt(end)}`;
}

async function deductStockForOrderOnce(
  db: StoreDatabase,
  order: Order,
  note: string,
): Promise<{ ok: boolean; error?: string }> {
  if (order.stockDeducted) return { ok: true };

  // Group quantities per product ID
  const qtyByProduct = new Map<string, number>();
  for (const item of order.items) {
    qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.quantity);
  }

  // First pass: check local stock availability before mutating anything
  for (const [productId, qty] of qtyByProduct.entries()) {
    const product = db.products.find((p) => p.id === productId);
    if (!product) {
      return { ok: false, error: 'A product in this order is no longer available.' };
    }
    if (product.stock < qty) {
      return {
        ok: false,
        error:
          product.stock <= 0
            ? `"${product.name}" is out of stock.`
            : `Only ${product.stock} unit(s) of "${product.name}" remain in stock.`,
      };
    }
  }

  const applied: { productId: string; qty: number; previousStock: number }[] = [];

  for (const [productId, qty] of qtyByProduct.entries()) {
    const product = db.products.find((p) => p.id === productId)!;
    const prevStock = product.stock;

    if (isSupabaseServerConfigured()) {
      const rpc = await adjustProductStockInSupabase({
        productId: product.id,
        delta: -qty,
        reason: 'order_placed',
        referenceId: order.orderNumber,
        note,
        actorEmail: 'checkout',
      });
      if (!rpc.ok) {
        // Roll back previously deducted products in this loop
        for (const prev of applied) {
          const rollbackProd = db.products.find((p) => p.id === prev.productId);
          if (rollbackProd) {
            await adjustProductStockInSupabase({
              productId: prev.productId,
              delta: prev.qty,
              reason: 'manual_adjustment',
              referenceId: order.orderNumber,
              note: 'Rollback after insufficient stock',
              actorEmail: 'system',
            });
            rollbackProd.stock = prev.previousStock;
          }
        }
        return {
          ok: false,
          error: rpc.error?.toLowerCase().includes('insufficient')
            ? `Insufficient stock for "${product.name}".`
            : 'Unable to reserve stock right now. Please try again.',
        };
      }
      product.stock = typeof rpc.newStock === 'number' ? rpc.newStock : Math.max(0, prevStock - qty);
    } else {
      product.stock = Math.max(0, prevStock - qty);
    }

    applied.push({ productId: product.id, qty, previousStock: prevStock });
    logInventoryChange(db, {
      product,
      changeQty: -qty,
      previousStock: prevStock,
      newStock: product.stock,
      reason: 'order_placed',
      referenceId: order.orderNumber,
      note,
      actorEmail: 'checkout',
    });
    void syncProductToSupabase(product);
  }

  order.stockDeducted = true;
  return { ok: true };
}

async function rollbackStockForOrder(db: StoreDatabase, order: Order): Promise<void> {
  if (!order.stockDeducted) return;
  for (const item of order.items) {
    const product = db.products.find((p) => p.id === item.productId);
    if (!product) continue;
    if (isSupabaseServerConfigured()) {
      await adjustProductStockInSupabase({
        productId: product.id,
        delta: item.quantity,
        reason: 'manual_adjustment',
        referenceId: order.orderNumber,
        note: 'Rollback after failed order save',
        actorEmail: 'system',
      });
    }
    product.stock += item.quantity;
  }
  order.stockDeducted = false;
}

function recordOrUpdateTransaction(
  db: StoreDatabase,
  params: {
    orderId: string | null;
    orderNumber: string | null;
    gatewayOrderId: string;
    gatewayPaymentId?: string | null;
    gatewaySignature?: string | null;
    amount: number;
    currency?: string;
    status: PaymentTransaction['status'];
    method?: string;
    errorReason?: string | null;
  },
): PaymentTransaction {
  const existing = findTransactionByIdentifiers(db, {
    gatewayOrderId: params.gatewayOrderId,
    gatewayPaymentId: params.gatewayPaymentId || null,
  });
  const now = new Date().toISOString();

  if (existing) {
    if (params.orderId) existing.orderId = params.orderId;
    if (params.orderNumber) existing.orderNumber = params.orderNumber;
    if (params.gatewayPaymentId) existing.gatewayPaymentId = params.gatewayPaymentId;
    if (params.gatewaySignature) existing.gatewaySignature = params.gatewaySignature;
    if (params.amount > 0) existing.amount = params.amount;
    if (params.method) existing.method = params.method;
    if (params.errorReason !== undefined) existing.errorReason = params.errorReason;
    // Never downgrade captured/refunded back to created/failed
    const locked = existing.status === 'captured' || existing.status === 'refunded' || existing.status === 'partially_refunded';
    if (!locked || params.status === 'refunded' || params.status === 'partially_refunded') {
      existing.status = params.status;
    }
    existing.updatedAt = now;
    void syncTransactionToSupabase(existing);
    return existing;
  }

  const tx: PaymentTransaction = {
    id: `tx-${crypto.randomUUID().slice(0, 10)}`,
    orderId: params.orderId,
    orderNumber: params.orderNumber,
    gatewayOrderId: params.gatewayOrderId,
    gatewayPaymentId: params.gatewayPaymentId || null,
    gatewaySignature: params.gatewaySignature || null,
    amount: params.amount,
    currency: params.currency || 'INR',
    status: params.status,
    method: params.method || 'Razorpay',
    refundId: null,
    refundAmount: 0,
    errorReason: params.errorReason || null,
    createdAt: now,
    updatedAt: now,
  };
  db.paymentTransactions.unshift(tx);
  void syncTransactionToSupabase(tx);
  return tx;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  const db = getDb();
  const hydrated = await hydrateStoreFromSupabase(db);
  if (hydrated) {
    persistDb(db);
    console.log('[Supabase] Store hydrated from database.');
  }

  // CORS (official production domain + env-configured origins + local/preview)
  const OFFICIAL_ORIGINS = ['https://www.ekagra.shop', 'https://ekagra.shop'];
  const configuredOrigins = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  const appUrlOrigin = (() => {
    try {
      return process.env.APP_URL ? new URL(process.env.APP_URL).origin : '';
    } catch {
      return '';
    }
  })();
  const allowedOriginSet = new Set<string>([
    ...OFFICIAL_ORIGINS,
    ...configuredOrigins,
    ...(appUrlOrigin ? [appUrlOrigin] : []),
  ]);

  app.use((req: Request, res: Response, next: NextFunction) => {
    const rawOrigin = req.headers.origin;
    if (rawOrigin) {
      const normalizedOrigin = rawOrigin.replace(/\/+$/, '');
      let hostname = '';
      try {
        hostname = new URL(normalizedOrigin).hostname;
      } catch {
        hostname = '';
      }
      const isAllowed =
        allowedOriginSet.has(normalizedOrigin) ||
        normalizedOrigin.startsWith('http://localhost:') ||
        normalizedOrigin.startsWith('http://127.0.0.1:') ||
        (Boolean(hostname) && /\.run\.app$/.test(hostname));
      if (isAllowed) {
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Origin', normalizedOrigin);
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,PUT,DELETE,OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
      }
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // =========================================================================
  // RAZORPAY WEBHOOK (raw body required BEFORE express.json)
  // =========================================================================

  app.post(
    '/api/webhooks/razorpay',
    express.raw({ type: 'application/json', limit: '2mb' }),
    async (req: Request, res: Response) => {
      const signatureHeader = String(req.headers['x-razorpay-signature'] || '');
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body || ''), 'utf8');

      if (!verifyRazorpayWebhookSignature(rawBody, signatureHeader)) {
        res.status(401).json({ error: 'Invalid webhook signature.' });
        return;
      }

      let payload: Record<string, any>;
      try {
        payload = JSON.parse(rawBody.toString('utf8'));
      } catch {
        res.status(400).json({ error: 'Malformed webhook JSON payload.' });
        return;
      }

      const eventType = String(payload?.event || '');
      const paymentEntity = payload?.payload?.payment?.entity;
      const orderEntity = payload?.payload?.order?.entity;
      const refundEntity = payload?.payload?.refund?.entity;

      const entityId = String(refundEntity?.id || paymentEntity?.id || orderEntity?.id || '');
      const eventIdHeader = String(req.headers['x-razorpay-event-id'] || '').trim();
      const eventId = eventIdHeader || `${eventType}:${entityId}`;

      const store = getDb();
      if (store.webhookEvents.some((ev) => ev.id === eventId)) {
        res.json({ received: true, duplicate: true });
        return;
      }

      const gatewayOrderId = String(paymentEntity?.order_id || orderEntity?.id || '');
      const gatewayPaymentId = String(paymentEntity?.id || refundEntity?.payment_id || '');
      const notes = (paymentEntity?.notes || orderEntity?.notes || {}) as Record<string, string>;
      const internalOrderId = String(notes.internal_order_id || '');

      const order = findOrderByIdentifiers(store, {
        gatewayOrderId: gatewayOrderId || null,
        gatewayPaymentId: gatewayPaymentId || null,
        internalOrderId: internalOrderId || null,
      });

      if (eventType === 'payment.captured' || eventType === 'order.paid') {
        const paidPaise = Number(paymentEntity?.amount || orderEntity?.amount_paid || 0);
        const currency = String(paymentEntity?.currency || orderEntity?.currency || 'INR').toUpperCase();

        if (order) {
          const expectedPaise = Math.round(order.totalAmount * 100);
          if (currency !== 'INR' || paidPaise !== expectedPaise) {
            console.error(
              `[Razorpay Webhook] Amount/currency mismatch for ${order.orderNumber}: expected ${expectedPaise} INR, got ${paidPaise} ${currency}`,
            );
            res.status(400).json({ error: 'Webhook payment amount mismatch.' });
            return;
          }

          if (order.paymentStatus !== 'Paid') {
            order.paymentStatus = 'Paid';
            order.status = order.status === 'Pending Payment' ? 'Confirmed' : order.status;
            order.gatewayOrderId = gatewayOrderId || order.gatewayOrderId || null;
            order.gatewayPaymentId = gatewayPaymentId || order.gatewayPaymentId || null;
            order.paymentReference = gatewayPaymentId || gatewayOrderId || order.paymentReference;

            const stockResult = await deductStockForOrderOnce(
              store,
              order,
              `Razorpay webhook ${eventType} (${gatewayPaymentId})`,
            );
            order.timeline.push({
              status: order.status,
              timestamp: new Date().toISOString(),
              note: stockResult.ok
                ? `Payment confirmed via Razorpay webhook (${gatewayPaymentId}).`
                : `Payment captured (${gatewayPaymentId}) — manual stock check required: ${stockResult.error}`,
            });
            await syncOrderToSupabase(order);
          }

          recordOrUpdateTransaction(store, {
            orderId: order.id,
            orderNumber: order.orderNumber,
            gatewayOrderId: gatewayOrderId || order.gatewayOrderId || '',
            gatewayPaymentId: gatewayPaymentId || null,
            amount: Math.round(paidPaise / 100),
            currency,
            status: 'captured',
            method: String(paymentEntity?.method || 'Razorpay'),
          });
        }
      } else if (eventType === 'payment.failed') {
        if (order && order.paymentStatus !== 'Paid') {
          order.paymentStatus = 'Failed';
          order.timeline.push({
            status: order.status,
            timestamp: new Date().toISOString(),
            note: `Payment failed (${paymentEntity?.error_description || 'Gateway declined'}).`,
          });
          await syncOrderToSupabase(order);
        }
        if (gatewayOrderId) {
          recordOrUpdateTransaction(store, {
            orderId: order?.id || null,
            orderNumber: order?.orderNumber || null,
            gatewayOrderId,
            gatewayPaymentId: gatewayPaymentId || null,
            amount: paymentEntity?.amount ? Math.round(Number(paymentEntity.amount) / 100) : order?.totalAmount || 0,
            status: 'failed',
            method: String(paymentEntity?.method || 'Razorpay'),
            errorReason: String(paymentEntity?.error_description || 'Payment failed'),
          });
        }
      } else if (eventType === 'refund.created' || eventType === 'refund.processed') {
        if (order && refundEntity) {
          const refundedRupees = Math.round(Number(refundEntity.amount || 0) / 100);
          const totalRefund = Math.min(order.totalAmount, Math.max(order.refundAmount || 0, refundedRupees));
          const isFull = totalRefund >= order.totalAmount;
          order.refundAmount = totalRefund;
          order.refundStatus = isFull ? 'Full' : 'Partial';
          order.paymentStatus = isFull ? 'Refunded' : 'Partially Refunded';
          if (isFull) order.status = 'Refunded';
          order.timeline.push({
            status: order.status,
            timestamp: new Date().toISOString(),
            note: `Razorpay refund ${refundEntity.id} (${eventType}) for ₹${refundedRupees}.`,
          });
          await syncOrderToSupabase(order);
        }
      }

      store.webhookEvents.unshift({
        id: eventId,
        event: eventType,
        entityId,
        processedAt: new Date().toISOString(),
      });
      if (store.webhookEvents.length > 1000) {
        store.webhookEvents = store.webhookEvents.slice(0, 1000);
      }
      persistDb(store);
      void syncWebhookEventToSupabase({ eventId, eventType, payload });

      res.json({ received: true });
    },
  );

  // Standard JSON parser for all remaining routes
  app.use(express.json({ limit: '2mb' }));

  // Protected admin routes
  registerAdminRoutes(app);

  // =========================================================================
  // PUBLIC STOREFRONT ENDPOINTS (Products + Payment Config)
  // =========================================================================

  app.get('/api/products', (_req, res) => {
    const store = getDb();
    const products = store.products.filter((p) => !p.status || p.status === 'published');
    res.json({ products });
  });

  app.get('/api/products/:slugOrId', (req, res) => {
    const store = getDb();
    const key = req.params.slugOrId;
    const product = store.products.find(
      (p) => (p.id === key || p.slug === key) && (!p.status || p.status === 'published'),
    );
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json({ product });
  });

  app.get('/api/payments/config', (_req, res) => {
    const creds = getRazorpayCredentials();
    res.json({
      configured: creds.configured,
      webhookConfigured: creds.webhookConfigured,
      keyId: creds.configured ? creds.keyId : null,
    });
  });

  // =========================================================================
  // GUEST ORDER CREATION (COD or Razorpay Pending Payment)
  // =========================================================================

  app.post('/api/orders', async (req, res) => {
    const store = getDb();
    const {
      customerName,
      customerPhone,
      customerEmail,
      shippingAddress,
      items,
      paymentMethod,
      idempotencyKey,
    } = req.body || {};

    // Deduplicate repeated submissions using client idempotency key
    const cleanIdemKey =
      typeof idempotencyKey === 'string' && idempotencyKey.trim().length >= 8
        ? idempotencyKey.trim().slice(0, 100)
        : null;
    if (cleanIdemKey) {
      const existing = findOrderByIdentifiers(store, { idempotencyKey: cleanIdemKey });
      if (existing) {
        res.status(200).json({ order: existing, duplicate: true });
        return;
      }
    }

    const cleanName = typeof customerName === 'string' ? customerName.trim().slice(0, 100) : '';
    if (cleanName.length < 2) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }

    const cleanPhone = String(customerPhone || '').replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
      return;
    }

    const cleanEmail =
      typeof customerEmail === 'string' && customerEmail.trim()
        ? customerEmail.trim().toLowerCase().slice(0, 120)
        : '';

    const addrLine1 = String(shippingAddress?.line1 || '').trim().slice(0, 200);
    const addrLine2 = String(shippingAddress?.line2 || '').trim().slice(0, 150);
    const addrCity = String(shippingAddress?.city || '').trim().slice(0, 80);
    const addrState = String(shippingAddress?.state || '').trim().slice(0, 80);
    const addrPin = String(shippingAddress?.pinCode || '').replace(/\D/g, '');

    if (addrLine1.length < 4) {
      res.status(400).json({ error: 'Please enter your complete delivery address.' });
      return;
    }
    if (addrCity.length < 2) {
      res.status(400).json({ error: 'Please enter your city.' });
      return;
    }
    if (addrState.length < 2) {
      res.status(400).json({ error: 'Please select your state.' });
      return;
    }
    if (!/^[1-9]\d{5}$/.test(addrPin)) {
      res.status(400).json({ error: 'Please enter a valid 6-digit PIN code.' });
      return;
    }

    if (!ALLOWED_PAYMENT_METHODS.includes(paymentMethod)) {
      res.status(400).json({ error: 'Please select Razorpay or Cash on Delivery.' });
      return;
    }

    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Your cart is empty.' });
      return;
    }

    let totals;
    try {
      totals = calculateSimpleOrderTotals(store, items, paymentMethod);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to validate order items.',
      });
      return;
    }

    const orderItems: CartItem[] = items.map((raw: Record<string, unknown>) => {
      const pid = String(raw.productId || '');
      const prod = store.products.find((p) => p.id === pid || p.slug === pid)!;
      const qty = Math.floor(Number(raw.quantity));
      return {
        id: `oi-${crypto.randomUUID().slice(0, 8)}`,
        productId: prod.id,
        slug: prod.slug,
        name: prod.name,
        image: prod.images[0],
        artworkVariant: prod.artworkVariant,
        unitPrice: prod.price,
        quantity: qty,
        selectedSize: String(raw.selectedSize || prod.sizes[0] || '').slice(0, 80),
        selectedPaper: String(raw.selectedPaper || prod.paperQualities[0] || '').slice(0, 100),
        selectedDesign: String(raw.selectedDesign || prod.designs[0]?.name || '').slice(0, 80),
      };
    });

    store.orderSequence += 1;
    const orderNumber = `EKG-2027-${store.orderSequence}`;
    const orderId = crypto.randomUUID();
    const isCod = paymentMethod === 'Cash on Delivery';

    const order: Order = {
      id: orderId,
      orderNumber,
      idempotencyKey: cleanIdemKey,
      customerName: cleanName,
      customerEmail: cleanEmail,
      customerPhone: cleanPhone,
      shippingAddress: {
        fullName: cleanName,
        phone: cleanPhone,
        line1: addrLine1,
        line2: addrLine2 || undefined,
        city: addrCity,
        state: addrState,
        pinCode: addrPin,
      },
      billingAddress: {
        fullName: cleanName,
        phone: cleanPhone,
        line1: addrLine1,
        line2: addrLine2 || undefined,
        city: addrCity,
        state: addrState,
        pinCode: addrPin,
      },
      items: orderItems,
      subtotal: totals.subtotal,
      discount: 0,
      shippingFee: totals.shippingFee,
      codFee: totals.codFee,
      gstAmount: totals.gstAmount,
      totalAmount: totals.totalAmount,
      paymentMethod,
      paymentStatus: isCod ? 'Pending COD' : 'Pending',
      paymentReference: isCod ? 'COD' : 'AWAITING_PAYMENT',
      gatewayOrderId: null,
      gatewayPaymentId: null,
      status: isCod ? 'Confirmed' : 'Pending Payment',
      trackingNumber: '',
      estimatedDelivery: buildEstimatedDelivery(5, 10),
      refundAmount: 0,
      refundStatus: 'None',
      stockDeducted: false,
      timeline: [
        {
          status: isCod ? 'Confirmed' : 'Pending Payment',
          timestamp: new Date().toISOString(),
          note: isCod
            ? 'Order placed with Cash on Delivery. Pay on delivery.'
            : 'Order created. Awaiting verified Razorpay payment.',
        },
      ],
      createdAt: new Date().toISOString(),
    };

    if (isCod) {
      const stockRes = await deductStockForOrderOnce(store, order, `COD order ${order.orderNumber}`);
      if (!stockRes.ok) {
        res.status(409).json({ error: stockRes.error || 'Insufficient stock.' });
        return;
      }

      if (isSupabaseServerConfigured()) {
        const synced = await syncOrderToSupabase(order);
        if (!synced.ok) {
          await rollbackStockForOrder(store, order);
          res.status(502).json({
            error: 'Could not save your order to the database. Please try again.',
          });
          return;
        }
      }
    } else if (isSupabaseServerConfigured()) {
      const synced = await syncOrderToSupabase(order);
      if (!synced.ok) {
        res.status(502).json({
          error: 'Could not save your order to the database. Please try again.',
        });
        return;
      }
    }

    store.orders.unshift(order);
    persistDb(store);

    res.status(201).json({ order });
  });

  // =========================================================================
  // RAZORPAY ORDER CREATION (Server-side authoritative amount only)
  // =========================================================================

  app.post('/api/create-order', async (req, res) => {
    const store = getDb();
    const { internal_order_id } = req.body || {};
    if (!internal_order_id || typeof internal_order_id !== 'string') {
      res.status(400).json({ error: 'Missing internal order ID.' });
      return;
    }

    const order = findOrderByIdentifiers(store, { internalOrderId: internal_order_id });
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.paymentMethod !== 'Razorpay') {
      res.status(400).json({ error: 'This order is not set to Razorpay online payment.' });
      return;
    }
    if (order.paymentStatus === 'Paid' || order.status === 'Confirmed') {
      res.status(409).json({ error: 'This order has already been paid.' });
      return;
    }
    if (order.status !== 'Pending Payment') {
      res.status(409).json({ error: 'This order cannot accept online payment.' });
      return;
    }

    // Reuse existing Razorpay order ID to avoid duplicate gateway orders
    if (order.gatewayOrderId && order.paymentStatus !== 'Failed') {
      const creds = getRazorpayCredentials();
      res.json({
        order_id: order.gatewayOrderId,
        amount: Math.round(order.totalAmount * 100),
        currency: 'INR',
        key_id: creds.configured ? creds.keyId : null,
        reused: true,
      });
      return;
    }

    const authoritativePaise = Math.round(order.totalAmount * 100);
    try {
      const gwOrder = await createRazorpayOrder({
        amountPaise: authoritativePaise,
        currency: 'INR',
        receipt: order.orderNumber,
        notes: {
          internal_order_id: order.id,
          order_number: order.orderNumber,
          customer_phone: order.customerPhone,
        },
      });

      order.gatewayOrderId = gwOrder.order_id;
      order.paymentStatus = 'Pending';
      recordOrUpdateTransaction(store, {
        orderId: order.id,
        orderNumber: order.orderNumber,
        gatewayOrderId: gwOrder.order_id,
        amount: order.totalAmount,
        currency: gwOrder.currency,
        status: 'created',
        method: 'Razorpay',
      });
      persistDb(store);
      if (isSupabaseServerConfigured()) {
        await syncOrderToSupabase(order);
      }

      const creds = getRazorpayCredentials();
      res.json({
        order_id: gwOrder.order_id,
        amount: gwOrder.amount,
        currency: gwOrder.currency,
        key_id: creds.configured ? creds.keyId : null,
      });
    } catch (err) {
      if (err instanceof RazorpayGatewayError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(502).json({ error: 'Unable to initiate Razorpay payment right now.' });
    }
  });

  // =========================================================================
  // RAZORPAY PAYMENT VERIFICATION (HMAC signature + amount/currency check)
  // =========================================================================

  app.post('/api/verify-payment', async (req, res) => {
    const store = getDb();
    const {
      internal_order_id,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = req.body || {};

    if (
      !internal_order_id ||
      !razorpay_order_id ||
      !razorpay_payment_id ||
      !razorpay_signature
    ) {
      res.status(400).json({ error: 'Missing required payment verification fields.' });
      return;
    }

    const order = findOrderByIdentifiers(store, {
      internalOrderId: String(internal_order_id),
    });
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    // Bind returned razorpay_order_id to the exact order record
    if (!order.gatewayOrderId || order.gatewayOrderId !== String(razorpay_order_id).trim()) {
      res.status(400).json({ error: 'Payment order ID does not match this order.' });
      return;
    }

    const validSig = verifyRazorpayPaymentSignature({
      razorpayOrderId: String(razorpay_order_id),
      razorpayPaymentId: String(razorpay_payment_id),
      razorpaySignature: String(razorpay_signature),
    });
    if (!validSig) {
      res.status(400).json({ error: 'Invalid Razorpay payment signature.' });
      return;
    }

    // Idempotent return if already confirmed (e.g. webhook won the race)
    if (order.paymentStatus === 'Paid') {
      res.json({ verified: true, duplicate: true, order });
      return;
    }

    // Fetch authoritative payment state from Razorpay to verify amount, currency, and status
    let verifiedMethod = 'Razorpay';
    try {
      const payment = await fetchRazorpayPayment(String(razorpay_payment_id));
      if (!payment) {
        res.status(503).json({ error: 'Razorpay verification is unavailable right now.' });
        return;
      }
      const expectedPaise = Math.round(order.totalAmount * 100);
      if (
        payment.order_id !== order.gatewayOrderId ||
        payment.currency !== 'INR' ||
        payment.amount !== expectedPaise ||
        (payment.status !== 'captured' && payment.status !== 'authorized')
      ) {
        res.status(400).json({ error: 'Payment details do not match the order total.' });
        return;
      }
      if (payment.method) verifiedMethod = payment.method;
    } catch {
      res.status(502).json({ error: 'Could not verify payment with Razorpay. Please retry.' });
      return;
    }

    order.paymentStatus = 'Paid';
    order.status = 'Confirmed';
    order.gatewayPaymentId = String(razorpay_payment_id).trim();
    order.paymentReference = String(razorpay_payment_id).trim();

    const stockResult = await deductStockForOrderOnce(
      store,
      order,
      `Verified Razorpay payment (${order.gatewayPaymentId})`,
    );
    order.timeline.push({
      status: 'Confirmed',
      timestamp: new Date().toISOString(),
      note: stockResult.ok
        ? `Payment verified via Razorpay (${order.gatewayPaymentId}).`
        : `Payment verified (${order.gatewayPaymentId}) — manual stock check required: ${stockResult.error}`,
    });

    recordOrUpdateTransaction(store, {
      orderId: order.id,
      orderNumber: order.orderNumber,
      gatewayOrderId: order.gatewayOrderId,
      gatewayPaymentId: order.gatewayPaymentId,
      gatewaySignature: String(razorpay_signature).trim(),
      amount: order.totalAmount,
      currency: 'INR',
      status: 'captured',
      method: verifiedMethod,
    });

    persistDb(store);
    if (isSupabaseServerConfigured()) {
      await syncOrderToSupabase(order);
    }

    res.json({ verified: true, order });
  });

  app.post('/api/payments/failed', async (req, res) => {
    const store = getDb();
    const { internal_order_id, razorpay_order_id, reason } = req.body || {};
    const order = findOrderByIdentifiers(store, {
      internalOrderId: internal_order_id ? String(internal_order_id) : null,
      gatewayOrderId: razorpay_order_id ? String(razorpay_order_id) : null,
    });
    if (!order || order.paymentStatus === 'Paid') {
      res.json({ updated: false });
      return;
    }

    order.paymentStatus = 'Failed';
    order.timeline.push({
      status: order.status,
      timestamp: new Date().toISOString(),
      note: reason ? `Payment failed: ${String(reason).slice(0, 180)}` : 'Payment cancelled or failed.',
    });

    if (order.gatewayOrderId) {
      recordOrUpdateTransaction(store, {
        orderId: order.id,
        orderNumber: order.orderNumber,
        gatewayOrderId: order.gatewayOrderId,
        amount: order.totalAmount,
        status: 'failed',
        errorReason: reason ? String(reason).slice(0, 180) : 'Cancelled by customer',
      });
    }

    persistDb(store);
    if (isSupabaseServerConfigured()) {
      await syncOrderToSupabase(order);
    }

    res.json({ updated: true });
  });

  // =========================================================================
  // SACRED INVOCATION VOICE AUDIO (CACHED WAV)
  // =========================================================================

  app.get('/api/audio/harivansh-chant', async (_req, res) => {
    try {
      const wavBuffer = await getHarivanshChantWav();
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Content-Length', String(wavBuffer.length));
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.status(200).send(wavBuffer);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Unable to generate devotional voice audio.';
      const status = message.includes('Settings > Secrets') ? 503 : 500;
      res.status(status).json({ error: message });
    }
  });

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // =========================================================================
  // VITE DEV MIDDLEWARE / PRODUCTION STATIC ASSETS
  // =========================================================================

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  const readCliArg = (name: string): string | undefined => {
    const prefix = `--${name}=`;
    for (let i = 0; i < process.argv.length; i += 1) {
      const arg = process.argv[i];
      if (arg === `--${name}` && i + 1 < process.argv.length) {
        return process.argv[i + 1];
      }
      if (arg.startsWith(prefix)) {
        return arg.slice(prefix.length);
      }
    }
    return undefined;
  };

  const cliPort = Number(readCliArg('port'));
  const cliHost = readCliArg('host');
  const envPort = Number(process.env.PORT || 0);
  const nginxPort = Number(process.env.NGINX_PORT || 0);
  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT || 3000);

  const PORT =
    Number.isFinite(cliPort) && cliPort > 0
      ? cliPort
      : process.env.NODE_ENV !== 'production' && nginxPort > 0 && envPort === nginxPort
        ? defaultAppPort
        : envPort > 0
          ? envPort
          : defaultAppPort;
  const HOST = cliHost || process.env.HOST || '0.0.0.0';

  app.listen(PORT, HOST, () => {
    console.log(`Ekagra server running on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
