import dotenv from 'dotenv';
dotenv.config({ override: true });
import crypto from 'node:crypto';
import express from 'express';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import {
  extractBearerToken,
  hashPassword,
  isSafeImageUrl,
  signToken,
  verifyPassword,
  verifyToken,
} from './server/auth.ts';
import {
  calculateOrderTotals,
  findOrderByIdentifiers,
  findTransactionByIdentifiers,
  getDb,
  logInventoryChange,
  persistDb,
  recalculateProductRating,
  resolveShippingOptionsForDestination,
  toPublicUser,
  validateCouponForSubtotal,
  type StoreDatabase,
} from './server/store.ts';
import { registerAdminRoutes } from './server/adminRoutes.ts';
import {
  createRazorpayOrder,
  getRazorpayCredentials,
  RazorpayGatewayError,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from './server/razorpay.ts';
import {
  hydrateStoreFromSupabase,
  syncContactMessageToSupabase,
  syncNewsletterToSupabase,
  syncOrderToSupabase,
  syncProductToSupabase,
  syncReviewToSupabase,
  syncTransactionToSupabase,
  syncWebhookEventToSupabase,
  verifySupabaseJwt,
} from './server/supabase.ts';
import { getHarivanshChantWav } from './server/tts.ts';
import type {
  Address,
  CartItem,
  Order,
  PaymentMethod,
  PaymentTransaction,
  Review,
  UserRole,
} from './src/types.ts';

interface AuthedRequest extends Request {
  authUser?: {
    id: string;
    email: string;
    role: UserRole;
  };
}

const VALID_PAYMENT_METHODS: PaymentMethod[] = [
  'UPI',
  'Google Pay',
  'PhonePe',
  'Paytm',
  'Card',
  'Net Banking',
  'Cash on Delivery',
];

function ensureSupabaseUserMirror(
  db: StoreDatabase,
  supaUser: { id: string; email: string; name: string; role: UserRole },
) {
  let existing = db.users.find((u) => u.id === supaUser.id || u.email === supaUser.email);
  if (!existing) {
    existing = {
      id: supaUser.id,
      name: supaUser.name,
      email: supaUser.email,
      phone: '',
      role: supaUser.role,
      addresses: [],
      wishlist: [],
      cart: [],
      passwordHash: '',
      createdAt: new Date().toISOString(),
    };
    db.users.push(existing);
    persistDb(db);
  }
  return existing;
}

async function resolveOptionalAuth(
  req: Request,
): Promise<{ id: string; email: string; role: UserRole } | null> {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) return null;

  const localPayload = verifyToken(token);
  if (localPayload) {
    return { id: localPayload.sub, email: localPayload.email, role: localPayload.role };
  }

  const supaUser = await verifySupabaseJwt(token);
  if (supaUser) {
    const db = getDb();
    const mirrored = ensureSupabaseUserMirror(db, supaUser);
    return { id: mirrored.id, email: mirrored.email, role: supaUser.role };
  }

  return null;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const auth = await resolveOptionalAuth(req);
  if (!auth) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  req.authUser = auth;
  next();
}

function promoteOrderAndTransactionPaid(
  db: StoreDatabase,
  params: {
    order?: Order;
    gatewayOrderId: string;
    gatewayPaymentId: string;
    gatewaySignature?: string | null;
    method?: string;
    amountInRupees?: number;
    source: 'verify-payment' | 'webhook';
  },
): { order: Order | null; transaction: PaymentTransaction } {
  const nowIso = new Date().toISOString();
  const order =
    params.order ||
    findOrderByIdentifiers(db, {
      gatewayOrderId: params.gatewayOrderId,
      gatewayPaymentId: params.gatewayPaymentId,
    });

  if (order) {
    order.paymentStatus = 'Paid';
    order.paymentReference = params.gatewayPaymentId;
    order.gatewayOrderId = params.gatewayOrderId || order.gatewayOrderId || null;
    order.gatewayPaymentId = params.gatewayPaymentId;

    if (order.status === 'Pending Payment') {
      order.status = 'Confirmed';
    }

    if (order.stockDeducted === false) {
      for (const item of order.items) {
        const prod = db.products.find((p) => p.id === item.productId);
        if (prod) {
          const prevStock = prod.stock;
          prod.stock = Math.max(0, prevStock - item.quantity);
          logInventoryChange(db, {
            product: prod,
            changeQty: -item.quantity,
            previousStock: prevStock,
            newStock: prod.stock,
            reason: 'order_placed',
            referenceId: order.orderNumber,
            note: `Deducted upon ${params.source} payment capture (${params.gatewayPaymentId})`,
            actorEmail: order.customerEmail,
          });
          void syncProductToSupabase(prod);
        }
      }
      order.stockDeducted = true;
    }

    if (order.couponCode && !order.couponCounted) {
      const coupon = db.coupons.find(
        (c) => c.code.toUpperCase() === order.couponCode!.toUpperCase(),
      );
      if (coupon) {
        coupon.usageCount += 1;
      }
      order.couponCounted = true;
    }

    if (order.userId) {
      const usr = db.users.find((u) => u.id === order.userId);
      if (usr) usr.cart = [];
    }

    const alreadyLogged = order.timeline.some((t) =>
      t.note.includes(params.gatewayPaymentId),
    );
    if (!alreadyLogged) {
      order.timeline.push({
        status: 'Confirmed',
        timestamp: nowIso,
        note: `Payment verified via ${params.source} (${params.gatewayPaymentId}).`,
      });
    }
  }

  let tx = findTransactionByIdentifiers(db, {
    internalOrderId: order?.id,
    orderNumber: order?.orderNumber,
    gatewayOrderId: params.gatewayOrderId,
    gatewayPaymentId: params.gatewayPaymentId,
  });

  if (tx) {
    tx.orderId = order?.id || tx.orderId;
    tx.orderNumber = order?.orderNumber || tx.orderNumber;
    tx.gatewayOrderId = params.gatewayOrderId || tx.gatewayOrderId;
    tx.gatewayPaymentId = params.gatewayPaymentId;
    if (params.gatewaySignature) {
      tx.gatewaySignature = params.gatewaySignature;
    }
    tx.status = 'captured';
    tx.method = params.method || tx.method || order?.paymentMethod || 'Online';
    tx.errorReason = null;
    tx.updatedAt = nowIso;
  } else {
    tx = {
      id: `tx-${crypto.randomUUID().slice(0, 8)}`,
      orderId: order?.id || null,
      orderNumber: order?.orderNumber || null,
      gatewayOrderId: params.gatewayOrderId,
      gatewayPaymentId: params.gatewayPaymentId,
      gatewaySignature: params.gatewaySignature || null,
      amount: params.amountInRupees ?? order?.totalAmount ?? 0,
      currency: 'INR',
      status: 'captured',
      method: params.method || order?.paymentMethod || 'Online',
      refundAmount: 0,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    db.paymentTransactions.unshift(tx);
  }

  persistDb(db);
  if (order) void syncOrderToSupabase(order);
  void syncTransactionToSupabase(tx);

  return { order: order || null, transaction: tx };
}

function formatEstimatedDate(daysMin: number, daysMax: number): string {
  const now = new Date();
  const d1 = new Date(now.getTime() + daysMin * 86400000);
  const d2 = new Date(now.getTime() + daysMax * 86400000);
  const fmt = (d: Date) =>
    d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${fmt(d1)} – ${fmt(d2)}`;
}

function isAllowedCorsOrigin(origin: string): boolean {
  const configuredOrigins = [
    process.env.APP_URL || '',
    ...(process.env.ALLOWED_ORIGINS || '').split(','),
  ]
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  const normalized = origin.trim().replace(/\/+$/, '');
  if (configuredOrigins.includes(normalized)) {
    return true;
  }

  try {
    const parsed = new URL(normalized);
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    if (parsed.protocol === 'https:' && parsed.hostname.endsWith('.vercel.app')) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

async function startServer() {
  const db = getDb();
  const hydratedFromSupabase = await hydrateStoreFromSupabase(db);
  if (hydratedFromSupabase) {
    persistDb(db);
  }

  const app = express();
  app.set('trust proxy', 1);

  // CORS middleware for Vercel frontend -> Cloud Run Express backend
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && isAllowedCorsOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  // Mount Razorpay webhook BEFORE express.json() so raw body bytes remain intact for HMAC verification
  app.post(
    '/api/webhooks/razorpay',
    express.raw({ type: 'application/json', limit: '2mb' }),
    (req, res) => {
      const creds = getRazorpayCredentials();
      if (!creds.webhookConfigured) {
        res.status(503).json({
          error: 'Razorpay webhook secret is not configured on the server.',
        });
        return;
      }

      const rawBody = Buffer.isBuffer(req.body)
        ? req.body
        : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || ''));
      const signature = String(req.headers['x-razorpay-signature'] || '').trim();

      if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
        res.status(401).json({ error: 'Invalid Razorpay webhook signature.' });
        return;
      }

      let payload: Record<string, unknown>;
      try {
        payload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
      } catch {
        res.status(400).json({ error: 'Malformed webhook JSON payload.' });
        return;
      }

      const store = getDb();
      const eventType = String(payload.event || 'unknown');
      const payloadObj = (payload.payload as Record<string, { entity?: Record<string, unknown> }>) || {};
      const paymentEntity = payloadObj.payment?.entity;
      const orderEntity = payloadObj.order?.entity;
      const refundEntity = payloadObj.refund?.entity;

      const entityId = String(
        paymentEntity?.id || orderEntity?.id || refundEntity?.id || '',
      );
      const headerEventId = String(req.headers['x-razorpay-event-id'] || '').trim();
      const eventKey = headerEventId || `${eventType}:${entityId}`;

      if (eventKey && store.webhookEvents.some((w) => w.id === eventKey)) {
        res.status(200).json({ status: 'ok', duplicate: true });
        return;
      }

      const notes = ((paymentEntity?.notes || orderEntity?.notes || {}) as Record<string, unknown>);
      const internalOrderId = typeof notes.internal_order_id === 'string' ? notes.internal_order_id : undefined;
      const orderNumber = typeof notes.order_number === 'string' ? notes.order_number : undefined;
      const gatewayOrderId = String(paymentEntity?.order_id || orderEntity?.id || '').trim();
      const gatewayPaymentId = String(paymentEntity?.id || refundEntity?.payment_id || '').trim();

      if (eventType === 'payment.captured' || eventType === 'order.paid') {
        const matchedOrder = findOrderByIdentifiers(store, {
          internalOrderId,
          orderNumber,
          gatewayOrderId,
          gatewayPaymentId,
        });
        const amountRupees = Math.round(
          Number(paymentEntity?.amount || orderEntity?.amount || 0) / 100,
        );
        promoteOrderAndTransactionPaid(store, {
          order: matchedOrder,
          gatewayOrderId: gatewayOrderId || matchedOrder?.gatewayOrderId || '',
          gatewayPaymentId: gatewayPaymentId || matchedOrder?.gatewayPaymentId || '',
          method: typeof paymentEntity?.method === 'string' ? paymentEntity.method : undefined,
          amountInRupees: amountRupees > 0 ? amountRupees : undefined,
          source: 'webhook',
        });
      } else if (eventType === 'payment.failed') {
        const matchedOrder = findOrderByIdentifiers(store, {
          internalOrderId,
          orderNumber,
          gatewayOrderId,
          gatewayPaymentId,
        });
        const reason = String(
          paymentEntity?.error_description ||
            paymentEntity?.error_reason ||
            'Payment failed at Razorpay gateway',
        );
        const nowIso = new Date().toISOString();

        if (matchedOrder && matchedOrder.paymentStatus !== 'Paid') {
          matchedOrder.paymentStatus = 'Failed';
          matchedOrder.gatewayOrderId = gatewayOrderId || matchedOrder.gatewayOrderId || null;
          matchedOrder.timeline.push({
            status: matchedOrder.status,
            timestamp: nowIso,
            note: `Webhook recorded payment failure (${gatewayPaymentId || 'N/A'}): ${reason}`,
          });
          void syncOrderToSupabase(matchedOrder);
        }

        let tx = findTransactionByIdentifiers(store, {
          internalOrderId: matchedOrder?.id,
          orderNumber: matchedOrder?.orderNumber,
          gatewayOrderId,
          gatewayPaymentId,
        });
        if (tx) {
          tx.status = 'failed';
          tx.errorReason = reason;
          tx.updatedAt = nowIso;
        } else if (gatewayOrderId || gatewayPaymentId) {
          tx = {
            id: `tx-${crypto.randomUUID().slice(0, 8)}`,
            orderId: matchedOrder?.id || null,
            orderNumber: matchedOrder?.orderNumber || null,
            gatewayOrderId: gatewayOrderId || `ord_${orderNumber || 'unknown'}`,
            gatewayPaymentId: gatewayPaymentId || null,
            amount: Math.round(Number(paymentEntity?.amount || 0) / 100) || matchedOrder?.totalAmount || 0,
            currency: 'INR',
            status: 'failed',
            method: typeof paymentEntity?.method === 'string' ? paymentEntity.method : 'Online',
            refundAmount: 0,
            errorReason: reason,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          store.paymentTransactions.unshift(tx);
        }
        if (tx) void syncTransactionToSupabase(tx);
      } else if (eventType === 'refund.created' || eventType === 'refund.processed') {
        const matchedOrder = findOrderByIdentifiers(store, {
          internalOrderId,
          orderNumber,
          gatewayOrderId,
          gatewayPaymentId,
        });
        const refundId = String(refundEntity?.id || '').trim();
        const refundAmtRupees = Math.round(Number(refundEntity?.amount || 0) / 100);
        const nowIso = new Date().toISOString();

        if (matchedOrder && refundAmtRupees > 0) {
          const isFull = refundAmtRupees >= matchedOrder.totalAmount;
          matchedOrder.refundAmount = Math.max(matchedOrder.refundAmount || 0, refundAmtRupees);
          matchedOrder.refundStatus = isFull ? 'Full' : 'Partial';
          matchedOrder.paymentStatus = isFull ? 'Refunded' : 'Partially Refunded';
          if (isFull) matchedOrder.status = 'Refunded';
          matchedOrder.timeline.push({
            status: matchedOrder.status,
            timestamp: nowIso,
            note: `Webhook synced refund ${refundId} (₹${refundAmtRupees.toLocaleString('en-IN')}).`,
          });
          void syncOrderToSupabase(matchedOrder);
        }
        const tx = findTransactionByIdentifiers(store, {
          internalOrderId: matchedOrder?.id,
          gatewayOrderId,
          gatewayPaymentId,
        });
        if (tx && refundAmtRupees > 0) {
          tx.refundId = refundId || tx.refundId;
          tx.refundAmount = Math.max(tx.refundAmount || 0, refundAmtRupees);
          tx.status =
            tx.refundAmount >= tx.amount ? 'refunded' : 'partially_refunded';
          tx.updatedAt = nowIso;
          void syncTransactionToSupabase(tx);
        }
      }

      if (eventKey) {
        store.webhookEvents.unshift({
          id: eventKey,
          event: eventType,
          entityId,
          processedAt: new Date().toISOString(),
        });
        if (store.webhookEvents.length > 500) {
          store.webhookEvents = store.webhookEvents.slice(0, 500);
        }
        void syncWebhookEventToSupabase({ eventId: eventKey, eventType, payload });
      }

      persistDb(store);
      res.status(200).json({ status: 'ok', event: eventType });
    },
  );

  // Standard JSON parser for all routes
  app.use(express.json({ limit: '8mb' }));

  // Serve uploaded product images statically
  const uploadsDir = path.resolve(process.cwd(), 'public', 'uploads');
  app.use('/uploads', express.static(uploadsDir));

  // Register WooCommerce-level Admin API routes
  registerAdminRoutes(app);

  // =========================================================================
  // PUBLIC CATALOG, CATEGORIES, REVIEWS, COUPONS & TAX/SHIPPING
  // =========================================================================

  app.get('/api/categories', (_req, res) => {
    const db = getDb();
    const sorted = [...db.categories].sort((a, b) => a.displayOrder - b.displayOrder);
    res.json({ categories: sorted });
  });

  app.get('/api/products', (req, res) => {
    const db = getDb();
    let list = db.products.filter((p) => !p.status || p.status === 'published');
    const { category, search, minPrice, maxPrice, size, sort, tag } = req.query;

    if (typeof category === 'string' && category && category !== 'all') {
      list = list.filter((p) => p.categorySlug === category);
    }
    if (typeof search === 'string' && search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q) ||
          p.shortDescription.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q),
      );
    }
    if (typeof minPrice === 'string' && !Number.isNaN(Number(minPrice))) {
      list = list.filter((p) => p.price >= Number(minPrice));
    }
    if (typeof maxPrice === 'string' && !Number.isNaN(Number(maxPrice))) {
      list = list.filter((p) => p.price <= Number(maxPrice));
    }
    if (typeof size === 'string' && size && size !== 'all') {
      list = list.filter((p) => p.sizes.some((s) => s.toLowerCase().includes(size.toLowerCase())));
    }
    if (typeof tag === 'string') {
      if (tag === 'featured') list = list.filter((p) => p.isFeatured);
      if (tag === 'bestseller') list = list.filter((p) => p.isBestSeller);
      if (tag === 'new') list = list.filter((p) => p.isNewArrival);
      if (tag === 'offers') list = list.filter((p) => p.isSeasonalOffer);
    }

    if (sort === 'price-asc') list.sort((a, b) => a.price - b.price);
    else if (sort === 'price-desc') list.sort((a, b) => b.price - a.price);
    else if (sort === 'rating') list.sort((a, b) => b.rating - a.rating);
    else if (sort === 'newest') list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    res.json({ products: list });
  });

  app.get('/api/products/:slugOrId', (req, res) => {
    const db = getDb();
    const { slugOrId } = req.params;
    const product = db.products.find(
      (p) => (p.slug === slugOrId || p.id === slugOrId) && (!p.status || p.status === 'published'),
    );
    if (!product) {
      res.status(404).json({ error: 'Calendar product not found.' });
      return;
    }
    const reviews = db.reviews
      .filter((r) => r.productId === product.id && r.status === 'approved')
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ product, reviews });
  });

  app.get('/api/reviews', (req, res) => {
    const db = getDb();
    const { productId } = req.query;
    let list = db.reviews.filter((r) => r.status === 'approved');
    if (typeof productId === 'string' && productId) {
      list = list.filter((r) => r.productId === productId);
    }
    list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ reviews: list });
  });

  app.post('/api/products/:productId/reviews', async (req: AuthedRequest, res) => {
    const db = getDb();
    const { productId } = req.params;
    const product = db.products.find((p) => p.id === productId);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const { userName, userCity, rating, title, comment } = req.body || {};
    const numRating = Number(rating);
    if (!userName || typeof userName !== 'string' || userName.trim().length < 2) {
      res.status(400).json({ error: 'Please provide your name.' });
      return;
    }
    if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
      res.status(400).json({ error: 'Rating must be between 1 and 5.' });
      return;
    }
    if (!comment || typeof comment !== 'string' || comment.trim().length < 8) {
      res.status(400).json({ error: 'Please write at least 8 characters for your review.' });
      return;
    }

    const auth = await resolveOptionalAuth(req);
    const newReview: Review = {
      id: `rev-${crypto.randomUUID().slice(0, 8)}`,
      productId: product.id,
      productName: product.name,
      userId: auth?.id || null,
      userName: userName.trim().slice(0, 60),
      userCity: typeof userCity === 'string' ? userCity.trim().slice(0, 40) : 'India',
      rating: numRating,
      title: typeof title === 'string' && title.trim() ? title.trim().slice(0, 100) : 'Verified Ekagra Customer',
      comment: comment.trim().slice(0, 1000),
      verifiedPurchase: Boolean(auth),
      status: 'approved',
      createdAt: new Date().toISOString(),
    };

    db.reviews.unshift(newReview);
    recalculateProductRating(db, product.id);
    persistDb(db);
    void syncReviewToSupabase(newReview);
    void syncProductToSupabase(product);
    res.status(201).json({ review: newReview, product });
  });

  app.post('/api/coupons/validate', (req, res) => {
    const db = getDb();
    const { code, subtotal } = req.body || {};
    if (!code || typeof code !== 'string') {
      res.status(400).json({ error: 'Enter a coupon code.' });
      return;
    }
    try {
      const result = validateCouponForSubtotal(db, code, Number(subtotal) || 0);
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid coupon.' });
    }
  });

  app.get('/api/coupons/public', (_req, res) => {
    const db = getDb();
    const now = Date.now();
    const active = db.coupons.filter(
      (c) =>
        c.active &&
        (!c.expiresAt || new Date(`${c.expiresAt}T23:59:59Z`).getTime() >= now) &&
        (!c.usageLimit || c.usageCount < c.usageLimit),
    );
    res.json({ coupons: active });
  });

  app.get('/api/store/gst-settings', (_req, res) => {
    const db = getDb();
    res.json({ gstSettings: db.gstSettings });
  });

  app.get('/api/shipping/zones', (_req, res) => {
    const db = getDb();
    const zones = [...db.shippingZones]
      .filter((z) => z.active)
      .sort((a, b) => a.priority - b.priority)
      .map((z) => ({
        ...z,
        methods: z.methods.filter((m) => m.active),
      }));
    res.json({ zones });
  });

  app.get('/api/store/config', (_req, res) => {
    const db = getDb();
    const now = Date.now();
    const coupons = db.coupons.filter(
      (c) =>
        c.active &&
        (!c.expiresAt || new Date(`${c.expiresAt}T23:59:59Z`).getTime() >= now) &&
        (!c.usageLimit || c.usageCount < c.usageLimit),
    );
    const shippingZones = [...db.shippingZones]
      .filter((z) => z.active)
      .sort((a, b) => a.priority - b.priority)
      .map((z) => ({
        ...z,
        methods: z.methods.filter((m) => m.active),
      }));
    res.json({
      coupons,
      shippingZones,
      gstSettings: db.gstSettings,
    });
  });

  // =========================================================================
  // SHIPPING ZONES, METHODS & LIVE CHECKOUT CALCULATOR
  // =========================================================================

  app.get('/api/shipping/estimate', (req, res) => {
    const db = getDb();
    const pin = String(req.query.pin || '').trim();
    const state = String(req.query.state || '').trim();
    if (!/^[1-9][0-9]{5}$/.test(pin)) {
      res.status(400).json({ error: 'Enter a valid 6-digit Indian PIN code.' });
      return;
    }
    const resolved = resolveShippingOptionsForDestination(db, {
      state,
      pinCode: pin,
      discountedSubtotal: 0,
    });
    const best = resolved.methods[0];
    const daysMin = best?.estimatedDaysMin ?? 3;
    const daysMax = best?.estimatedDaysMax ?? 6;
    res.json({
      pin,
      serviceable: true,
      codAvailable: best?.codEnabled !== false,
      zone: resolved.zone.name,
      estimatedRange: formatEstimatedDate(daysMin, daysMax),
      daysMin,
      daysMax,
      methods: resolved.methods,
    });
  });

  app.post('/api/checkout/calculate', (req, res) => {
    const db = getDb();
    const { items, couponCode, paymentMethod, shippingState, shippingPinCode, shippingMethodId } =
      req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Your bag is empty.' });
      return;
    }
    try {
      const totals = calculateOrderTotals(db, items, couponCode, String(paymentMethod || 'UPI'), {
        shippingState,
        shippingPinCode,
        shippingMethodId,
        validateStock: true,
      });
      res.json({
        subtotal: totals.subtotal,
        discount: totals.discount,
        discountedSubtotal: totals.discountedSubtotal,
        appliedCoupon: totals.appliedCoupon,
        shippingZone: { id: totals.shippingZone.id, name: totals.shippingZone.name },
        selectedShippingMethod: totals.shippingMethod,
        availableShippingMethods: totals.availableShippingMethods,
        shippingFee: totals.shippingFee,
        codFee: totals.codFee,
        gst: totals.gst,
        gstAmount: totals.gstAmount,
        totalAmount: totals.totalAmount,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to calculate order totals.' });
    }
  });

  // =========================================================================
  // RAZORPAY PAYMENTS, VERIFICATION & ORDER CREATION
  // =========================================================================

  app.get('/api/payments/config', (_req, res) => {
    const creds = getRazorpayCredentials();
    res.json({
      configured: creds.configured,
      webhookConfigured: creds.webhookConfigured,
      keyId: creds.configured ? creds.keyId : null,
    });
  });

  app.post('/api/create-order', async (req, res) => {
    const db = getDb();
    const {
      amount,
      currency,
      receipt,
      internal_order_id,
      order_number,
      notes,
    } = req.body || {};

    const existingOrder = findOrderByIdentifiers(db, {
      internalOrderId: typeof internal_order_id === 'string' ? internal_order_id : undefined,
      orderNumber: typeof order_number === 'string' ? order_number : undefined,
    });

    const authoritativePaise = existingOrder
      ? Math.round(existingOrder.totalAmount * 100)
      : Math.round(Number(amount));

    if (!Number.isFinite(authoritativePaise) || authoritativePaise < 100) {
      res.status(400).json({ error: 'Order amount must be at least ₹1.00 (100 paise).' });
      return;
    }

    try {
      const mergedNotes: Record<string, string> = {};
      if (notes && typeof notes === 'object') {
        for (const [k, v] of Object.entries(notes as Record<string, unknown>)) {
          if (typeof v === 'string' || typeof v === 'number') {
            mergedNotes[String(k).slice(0, 40)] = String(v).slice(0, 250);
          }
        }
      }
      if (existingOrder) {
        mergedNotes.internal_order_id = existingOrder.id;
        mergedNotes.order_number = existingOrder.orderNumber;
      }

      const created = await createRazorpayOrder({
        amountPaise: authoritativePaise,
        currency: typeof currency === 'string' ? currency : 'INR',
        receipt:
          typeof receipt === 'string' && receipt.trim()
            ? receipt.trim()
            : existingOrder?.orderNumber || `rcpt_${Date.now()}`,
        notes: mergedNotes,
      });

      const nowIso = new Date().toISOString();
      if (existingOrder) {
        existingOrder.gatewayOrderId = created.order_id;
        void syncOrderToSupabase(existingOrder);
      }

      const tx: PaymentTransaction = {
        id: `tx-${crypto.randomUUID().slice(0, 8)}`,
        orderId: existingOrder?.id || null,
        orderNumber: existingOrder?.orderNumber || null,
        gatewayOrderId: created.order_id,
        gatewayPaymentId: null,
        amount: Math.round(created.amount / 100),
        currency: created.currency,
        status: 'created',
        method: existingOrder?.paymentMethod || 'Online',
        refundAmount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.paymentTransactions.unshift(tx);
      persistDb(db);
      void syncTransactionToSupabase(tx);

      const { keyId } = getRazorpayCredentials();
      res.json({
        order_id: created.order_id,
        amount: created.amount,
        currency: created.currency,
        key_id: keyId,
      });
    } catch (err) {
      const status = err instanceof RazorpayGatewayError ? err.statusCode : 500;
      res.status(status).json({
        error: err instanceof Error ? err.message : 'Unable to create Razorpay payment order.',
      });
    }
  });

  app.post('/api/verify-payment', (req, res) => {
    const db = getDb();
    const {
      razorpay_payment_id,
      razorpay_order_id,
      razorpay_signature,
      internal_order_id,
      order_number,
    } = req.body || {};

    if (
      typeof razorpay_payment_id !== 'string' ||
      typeof razorpay_order_id !== 'string' ||
      typeof razorpay_signature !== 'string' ||
      !razorpay_payment_id.trim() ||
      !razorpay_order_id.trim() ||
      !razorpay_signature.trim()
    ) {
      res.status(400).json({
        verified: false,
        error: 'Missing Razorpay payment verification parameters.',
      });
      return;
    }

    const valid = verifyRazorpayPaymentSignature({
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
    });

    if (!valid) {
      res.status(400).json({
        verified: false,
        error: 'Payment signature verification failed. Please contact support.',
      });
      return;
    }

    const matchedOrder = findOrderByIdentifiers(db, {
      internalOrderId: typeof internal_order_id === 'string' ? internal_order_id : undefined,
      orderNumber: typeof order_number === 'string' ? order_number : undefined,
      gatewayOrderId: razorpay_order_id,
      gatewayPaymentId: razorpay_payment_id,
    });

    const { order } = promoteOrderAndTransactionPaid(db, {
      order: matchedOrder,
      gatewayOrderId: razorpay_order_id.trim(),
      gatewayPaymentId: razorpay_payment_id.trim(),
      gatewaySignature: razorpay_signature.trim(),
      source: 'verify-payment',
    });

    res.json({
      verified: true,
      razorpay_order_id: razorpay_order_id.trim(),
      razorpay_payment_id: razorpay_payment_id.trim(),
      order,
    });
  });

  app.post('/api/payments/failed', (req, res) => {
    const db = getDb();
    const {
      gatewayOrderId,
      gatewayPaymentId,
      internalOrderId,
      orderNumber,
      reason,
    } = req.body || {};

    const cleanOrderId = typeof gatewayOrderId === 'string' ? gatewayOrderId.trim() : '';
    const cleanPayId = typeof gatewayPaymentId === 'string' ? gatewayPaymentId.trim() : null;
    const cleanReason =
      typeof reason === 'string' && reason.trim()
        ? reason.trim().slice(0, 300)
        : 'Payment cancelled or failed at checkout.';

    const order = findOrderByIdentifiers(db, {
      internalOrderId: typeof internalOrderId === 'string' ? internalOrderId : undefined,
      orderNumber: typeof orderNumber === 'string' ? orderNumber : undefined,
      gatewayOrderId: cleanOrderId,
      gatewayPaymentId: cleanPayId,
    });

    const nowIso = new Date().toISOString();
    if (order && order.paymentStatus !== 'Paid') {
      order.paymentStatus = 'Failed';
      order.gatewayOrderId = cleanOrderId || order.gatewayOrderId || null;
      order.timeline.push({
        status: order.status,
        timestamp: nowIso,
        note: `Online payment failed: ${cleanReason}`,
      });
      void syncOrderToSupabase(order);
    }

    let tx = findTransactionByIdentifiers(db, {
      internalOrderId: order?.id,
      orderNumber: order?.orderNumber,
      gatewayOrderId: cleanOrderId,
      gatewayPaymentId: cleanPayId,
    });
    if (tx) {
      tx.status = 'failed';
      tx.gatewayPaymentId = cleanPayId || tx.gatewayPaymentId;
      tx.errorReason = cleanReason;
      tx.updatedAt = nowIso;
    } else if (cleanOrderId || order) {
      tx = {
        id: `tx-${crypto.randomUUID().slice(0, 8)}`,
        orderId: order?.id || null,
        orderNumber: order?.orderNumber || null,
        gatewayOrderId: cleanOrderId || `ord_${order?.orderNumber || 'failed'}`,
        gatewayPaymentId: cleanPayId,
        amount: order?.totalAmount || 0,
        currency: 'INR',
        status: 'failed',
        method: order?.paymentMethod || 'Online',
        refundAmount: 0,
        errorReason: cleanReason,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.paymentTransactions.unshift(tx);
    }

    persistDb(db);
    if (tx) void syncTransactionToSupabase(tx);
    res.json({ recorded: true, order: order || null });
  });

  app.post('/api/orders', async (req: AuthedRequest, res) => {
    const db = getDb();
    const {
      customerName,
      customerEmail,
      customerPhone,
      shippingAddress,
      billingAddress,
      customerGstin,
      shippingMethodId,
      items,
      couponCode,
      paymentMethod,
      pendingOnlinePayment,
      internalOrderId,
    } = req.body || {};

    if (!customerName || typeof customerName !== 'string' || customerName.trim().length < 2) {
      res.status(400).json({ error: 'Please enter the recipient full name.' });
      return;
    }
    if (!customerEmail || typeof customerEmail !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    const cleanPhone = String(customerPhone || '').replace(/[^0-9]/g, '');
    if (cleanPhone.length < 10 || cleanPhone.length > 12) {
      res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number.' });
      return;
    }
    if (
      !shippingAddress ||
      typeof shippingAddress.line1 !== 'string' ||
      shippingAddress.line1.trim().length < 4 ||
      typeof shippingAddress.city !== 'string' ||
      !shippingAddress.city.trim() ||
      typeof shippingAddress.state !== 'string' ||
      !shippingAddress.state.trim() ||
      !/^[1-9][0-9]{5}$/.test(String(shippingAddress.pinCode || '').trim())
    ) {
      res.status(400).json({ error: 'Please complete your delivery address with a valid 6-digit PIN code.' });
      return;
    }
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Your cart is empty.' });
      return;
    }
    if (!VALID_PAYMENT_METHODS.includes(paymentMethod)) {
      res.status(400).json({ error: 'Please select a valid payment method.' });
      return;
    }

    const isCod = paymentMethod === 'Cash on Delivery';
    const isPendingOnline = !isCod && Boolean(pendingOnlinePayment);
    if (!isCod && !isPendingOnline) {
      res.status(400).json({
        error: 'Online payment orders must initialize a pending gateway session via /api/create-order.',
      });
      return;
    }

    // Reuse existing pending online order if client retries checkout creation for same draft ID
    if (typeof internalOrderId === 'string' && internalOrderId.trim()) {
      const existing = findOrderByIdentifiers(db, { internalOrderId });
      if (existing) {
        res.status(200).json({ order: existing });
        return;
      }
    }

    try {
      const calcInput = items.map((it: CartItem) => ({
        productId: it.productId,
        quantity: it.quantity,
      }));
      const totals = calculateOrderTotals(db, calcInput, couponCode, paymentMethod, {
        shippingState: shippingAddress.state,
        shippingPinCode: shippingAddress.pinCode,
        shippingMethodId,
        validateStock: true,
      });

      const authPayload = await resolveOptionalAuth(req);
      db.orderSequence += 1;
      const orderNumber = `EKG-2027-${db.orderSequence}`;
      const nowIso = new Date().toISOString();

      const sanitizedItems: CartItem[] = items.map((it: CartItem) => {
        const qty = Math.max(1, Math.min(100, Math.floor(Number(it.quantity) || 1)));
        const prod = db.products.find((p) => p.id === it.productId || p.slug === it.productId)!;
        if (isCod) {
          const prevStock = prod.stock;
          prod.stock = Math.max(0, prevStock - qty);
          logInventoryChange(db, {
            product: prod,
            changeQty: -qty,
            previousStock: prevStock,
            newStock: prod.stock,
            reason: 'order_placed',
            referenceId: orderNumber,
            note: `Deducted for COD order ${orderNumber}`,
            actorEmail: customerEmail.trim().toLowerCase(),
          });
          void syncProductToSupabase(prod);
        }
        return {
          id: `oi-${crypto.randomUUID().slice(0, 8)}`,
          productId: prod.id,
          slug: prod.slug,
          name: prod.name,
          image: prod.images[0],
          artworkVariant: prod.artworkVariant,
          unitPrice: prod.price,
          quantity: qty,
          selectedSize: String(it.selectedSize || prod.sizes[0] || prod.dimensions).slice(0, 60),
          selectedPaper: String(it.selectedPaper || prod.paperQualities[0] || 'Heavy Glossy Paper').slice(0, 60),
          selectedDesign: String(it.selectedDesign || prod.designs[0]?.name || 'Standard').slice(0, 60),
        };
      });

      let couponCounted = false;
      if (isCod && totals.appliedCoupon) {
        totals.appliedCoupon.usageCount += 1;
        couponCounted = true;
      }

      const resolvedPaymentRef = isCod ? `COD-${db.orderSequence}` : `PEND-${db.orderSequence}`;

      const cleanShipping = {
        fullName: customerName.trim().slice(0, 80),
        phone: cleanPhone.slice(-10),
        line1: shippingAddress.line1.trim().slice(0, 160),
        line2: typeof shippingAddress.line2 === 'string' ? shippingAddress.line2.trim().slice(0, 120) : '',
        city: shippingAddress.city.trim().slice(0, 60),
        state: shippingAddress.state.trim().slice(0, 60),
        pinCode: String(shippingAddress.pinCode).trim(),
      };

      const cleanBilling =
        billingAddress &&
        typeof billingAddress.line1 === 'string' &&
        billingAddress.line1.trim().length >= 4 &&
        typeof billingAddress.city === 'string' &&
        billingAddress.city.trim() &&
        typeof billingAddress.state === 'string' &&
        billingAddress.state.trim() &&
        /^[1-9][0-9]{5}$/.test(String(billingAddress.pinCode || '').trim())
          ? {
              fullName: String(billingAddress.fullName || customerName).trim().slice(0, 80),
              phone: String(billingAddress.phone || cleanPhone).replace(/[^0-9]/g, '').slice(-10),
              line1: billingAddress.line1.trim().slice(0, 160),
              line2: typeof billingAddress.line2 === 'string' ? billingAddress.line2.trim().slice(0, 120) : '',
              city: billingAddress.city.trim().slice(0, 60),
              state: billingAddress.state.trim().slice(0, 60),
              pinCode: String(billingAddress.pinCode).trim(),
            }
          : cleanShipping;

      const daysMin = totals.shippingMethod?.estimatedDaysMin ?? 5;
      const daysMax = totals.shippingMethod?.estimatedDaysMax ?? 10;

      const order: Order = {
        id: `ord-${crypto.randomUUID().slice(0, 10)}`,
        orderNumber,
        userId: authPayload?.id || null,
        customerName: customerName.trim().slice(0, 80),
        customerEmail: customerEmail.trim().toLowerCase().slice(0, 100),
        customerPhone: cleanPhone.slice(-10),
        shippingAddress: cleanShipping,
        billingAddress: cleanBilling,
        customerGstin:
          typeof customerGstin === 'string' && customerGstin.trim()
            ? customerGstin.trim().toUpperCase().slice(0, 20)
            : null,
        items: sanitizedItems,
        subtotal: totals.subtotal,
        discount: totals.discount,
        couponCode: totals.appliedCoupon?.code || null,
        shippingZoneName: totals.shippingZone.name,
        shippingMethodName: totals.shippingMethod?.name || 'Standard Delivery',
        shippingFee: totals.shippingFee,
        codFee: totals.codFee,
        taxableAmount: totals.gst.taxableAmount,
        gstType: totals.gst.gstType,
        gstRate: totals.gst.gstRate,
        cgstAmount: totals.gst.cgstAmount,
        sgstAmount: totals.gst.sgstAmount,
        igstAmount: totals.gst.igstAmount,
        gstAmount: totals.gst.gstAmount,
        totalAmount: totals.totalAmount,
        paymentMethod,
        paymentStatus: isCod ? 'Pending COD' : 'Pending',
        paymentReference: resolvedPaymentRef,
        gatewayOrderId: null,
        gatewayPaymentId: null,
        status: isCod ? 'Confirmed' : 'Pending Payment',
        trackingNumber: `EKG-TRK-${db.orderSequence}`,
        estimatedDelivery: formatEstimatedDate(daysMin, daysMax),
        refundAmount: 0,
        refundStatus: 'None',
        stockDeducted: isCod,
        couponCounted,
        notes: [],
        timeline: [
          {
            status: isCod ? 'Confirmed' : 'Pending Payment',
            timestamp: nowIso,
            note: isCod
              ? 'Order confirmed with Cash on Delivery.'
              : 'Order initiated; awaiting Razorpay online payment verification.',
          },
        ],
        emailConfirmationSent: isCod,
        createdAt: nowIso,
      };

      if (isCod && authPayload) {
        const u = db.users.find((usr) => usr.id === authPayload.id);
        if (u) u.cart = [];
      }

      db.orders.unshift(order);
      persistDb(db);
      void syncOrderToSupabase(order);
      res.status(201).json({ order });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to place order.' });
    }
  });

  app.get('/api/orders/track', (req, res) => {
    const db = getDb();
    const orderNumber = String(req.query.orderNumber || '').trim().toUpperCase();
    const email = String(req.query.email || '').trim().toLowerCase();
    if (!orderNumber) {
      res.status(400).json({ error: 'Please enter your Order Number (e.g., EKG-2027-1045).' });
      return;
    }
    const order = db.orders.find(
      (o) =>
        o.orderNumber.toUpperCase() === orderNumber &&
        (!email || o.customerEmail.toLowerCase() === email),
    );
    if (!order) {
      res.status(404).json({ error: 'No matching order found. Please check your Order Number and email.' });
      return;
    }
    const visibleNotes = (order.notes || []).filter((n) => n.isCustomerVisible);
    const emailMatches = Boolean(email && order.customerEmail.toLowerCase() === email);
    if (!emailMatches) {
      const maskedOrder: Order = {
        ...order,
        notes: visibleNotes,
        customerEmail: order.customerEmail.replace(/(^.).*(@.*$)/, '$1***$2'),
        customerPhone: `******${order.customerPhone.slice(-4)}`,
        shippingAddress: {
          ...order.shippingAddress,
          line1: 'Verified Delivery Address (Enter order email to view full street address)',
          line2: '',
        },
        billingAddress: undefined,
      };
      res.json({ order: maskedOrder });
      return;
    }
    res.json({ order: { ...order, notes: visibleNotes } });
  });

  // =========================================================================
  // CUSTOMER AUTHENTICATION, PASSWORD RESET & ACCOUNT MANAGEMENT
  // =========================================================================

  app.post('/api/auth/register', (req, res) => {
    const db = getDb();
    const { name, email, phone, password } = req.body || {};
    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Please enter your full name.' });
      return;
    }
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!password || typeof password !== 'string' || password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    if (db.users.some((u) => u.email === cleanEmail)) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const user = {
      id: `usr-${crypto.randomUUID().slice(0, 10)}`,
      name: name.trim().slice(0, 80),
      email: cleanEmail,
      phone: String(phone || '').replace(/[^0-9]/g, '').slice(-10),
      role: 'customer' as const,
      addresses: [] as Address[],
      wishlist: [] as string[],
      cart: [] as CartItem[],
      passwordHash: hashPassword(password),
      createdAt: new Date().toISOString(),
    };

    db.users.push(user);
    persistDb(db);

    const token = signToken({ sub: user.id, email: user.email, role: 'customer' });
    res.status(201).json({ token, user: toPublicUser(user) });
  });

  app.post('/api/auth/login', (req, res) => {
    const db = getDb();
    const { email, password } = req.body || {};
    const cleanEmail = String(email || '').trim().toLowerCase();
    const user = db.users.find((u) => u.email === cleanEmail);
    if (!user || typeof password !== 'string' || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const token = signToken({ sub: user.id, email: user.email, role: user.role });
    res.json({ token, user: toPublicUser(user) });
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    const db = getDb();
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    const user = db.users.find((u) => u.email === cleanEmail);
    if (!user) {
      // Do not reveal account enumeration; respond uniformly
      res.json({
        message: 'If an account exists for that email, a reset code has been generated.',
      });
      return;
    }

    const code = String(crypto.randomInt(100000, 999999));
    db.passwordResetTokens = db.passwordResetTokens.filter(
      (r) => r.email !== cleanEmail && r.expiresAt > Date.now(),
    );
    db.passwordResetTokens.push({
      email: cleanEmail,
      code,
      expiresAt: Date.now() + 15 * 60 * 1000,
      used: false,
    });
    persistDb(db);

    res.json({
      message: 'A 6-digit password reset verification code has been issued (valid for 15 minutes).',
      previewCode: process.env.NODE_ENV === 'production' ? undefined : code,
    });
  });

  app.post('/api/auth/reset-password', (req, res) => {
    const db = getDb();
    const cleanEmail = String(req.body?.email || '').trim().toLowerCase();
    const code = String(req.body?.code || '').trim();
    const newPassword = String(req.body?.newPassword || '');

    if (!cleanEmail || !code || newPassword.length < 6) {
      res.status(400).json({ error: 'Provide your email, 6-digit code, and a new password (min 6 characters).' });
      return;
    }

    const rec = db.passwordResetTokens.find(
      (r) => r.email === cleanEmail && r.code === code && !r.used && r.expiresAt > Date.now(),
    );
    if (!rec) {
      res.status(400).json({ error: 'Invalid or expired password reset code.' });
      return;
    }
    const user = db.users.find((u) => u.email === cleanEmail);
    if (!user) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }

    user.passwordHash = hashPassword(newPassword);
    rec.used = true;
    persistDb(db);
    res.json({ message: 'Your password has been updated. Please sign in with your new password.' });
  });

  app.get('/api/account/me', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }
    const orders = db.orders
      .filter((o) => o.userId === user.id || o.customerEmail.toLowerCase() === user.email.toLowerCase())
      .map((o) => ({
        ...o,
        notes: (o.notes || []).filter((n) => n.isCustomerVisible),
      }));
    res.json({ user: toPublicUser(user), orders });
  });

  app.put('/api/account/profile', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const { name, phone } = req.body || {};
    if (typeof name === 'string' && name.trim().length >= 2) {
      user.name = name.trim().slice(0, 80);
    }
    if (typeof phone === 'string') {
      user.phone = phone.replace(/[^0-9]/g, '').slice(-10);
    }
    persistDb(db);
    res.json({ user: toPublicUser(user) });
  });

  app.post('/api/account/addresses', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const { label, addressType, fullName, phone, line1, line2, city, state, pinCode, gstin, isDefault } =
      req.body || {};
    if (!fullName || !line1 || !city || !state || !/^[1-9][0-9]{5}$/.test(String(pinCode || '').trim())) {
      res.status(400).json({ error: 'Please complete all address fields with a valid 6-digit PIN code.' });
      return;
    }
    const makeDefault = Boolean(isDefault) || user.addresses.length === 0;
    if (makeDefault) {
      for (const a of user.addresses) a.isDefault = false;
    }
    const addr: Address = {
      id: `addr-${crypto.randomUUID().slice(0, 8)}`,
      label: String(label || 'Home').slice(0, 30),
      addressType:
        addressType === 'billing' || addressType === 'both' ? addressType : 'shipping',
      fullName: String(fullName).trim().slice(0, 80),
      phone: String(phone || user.phone).replace(/[^0-9]/g, '').slice(-10),
      line1: String(line1).trim().slice(0, 160),
      line2: typeof line2 === 'string' ? line2.trim().slice(0, 120) : '',
      city: String(city).trim().slice(0, 60),
      state: String(state).trim().slice(0, 60),
      pinCode: String(pinCode).trim(),
      gstin: typeof gstin === 'string' && gstin.trim() ? gstin.trim().toUpperCase().slice(0, 20) : undefined,
      isDefault: makeDefault,
    };
    user.addresses.push(addr);
    persistDb(db);
    res.status(201).json({ user: toPublicUser(user), address: addr });
  });

  app.put('/api/account/addresses/:addressId', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const addr = user.addresses.find((a) => a.id === req.params.addressId);
    if (!addr) {
      res.status(404).json({ error: 'Address not found.' });
      return;
    }
    const { label, addressType, fullName, phone, line1, line2, city, state, pinCode, gstin, isDefault } =
      req.body || {};
    if (typeof label === 'string' && label.trim()) addr.label = label.trim().slice(0, 30);
    if (addressType === 'shipping' || addressType === 'billing' || addressType === 'both') {
      addr.addressType = addressType;
    }
    if (typeof fullName === 'string' && fullName.trim()) addr.fullName = fullName.trim().slice(0, 80);
    if (typeof phone === 'string') addr.phone = phone.replace(/[^0-9]/g, '').slice(-10);
    if (typeof line1 === 'string' && line1.trim()) addr.line1 = line1.trim().slice(0, 160);
    if (typeof line2 === 'string') addr.line2 = line2.trim().slice(0, 120);
    if (typeof city === 'string' && city.trim()) addr.city = city.trim().slice(0, 60);
    if (typeof state === 'string' && state.trim()) addr.state = state.trim().slice(0, 60);
    if (typeof pinCode === 'string' && /^[1-9][0-9]{5}$/.test(pinCode.trim())) addr.pinCode = pinCode.trim();
    if (typeof gstin === 'string') addr.gstin = gstin.trim().toUpperCase().slice(0, 20) || undefined;
    if (isDefault === true) {
      for (const a of user.addresses) a.isDefault = a.id === addr.id;
    }
    persistDb(db);
    res.json({ user: toPublicUser(user), address: addr });
  });

  app.delete('/api/account/addresses/:addressId', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    user.addresses = user.addresses.filter((a) => a.id !== req.params.addressId);
    persistDb(db);
    res.json({ user: toPublicUser(user) });
  });

  app.post('/api/account/wishlist/toggle', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const { productId } = req.body || {};
    if (!productId || typeof productId !== 'string') {
      res.status(400).json({ error: 'Invalid product ID.' });
      return;
    }
    const exists = user.wishlist.includes(productId);
    user.wishlist = exists
      ? user.wishlist.filter((id) => id !== productId)
      : [...user.wishlist, productId];
    persistDb(db);
    res.json({ wishlist: user.wishlist });
  });

  app.get('/api/account/cart', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    res.json({ items: user.cart || [] });
  });

  app.put('/api/account/cart', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const rawItems = Array.isArray(req.body?.items) ? req.body.items.slice(0, 50) : [];
    const sanitized: CartItem[] = [];
    for (const raw of rawItems) {
      if (!raw || typeof raw !== 'object') continue;
      const productId = typeof raw.productId === 'string' ? raw.productId.trim().slice(0, 80) : '';
      if (!productId) continue;
      const quantity = Math.max(1, Math.min(100, Math.floor(Number(raw.quantity) || 1)));
      const unitPrice = Math.max(0, Math.round(Number(raw.unitPrice) || 0));
      sanitized.push({
        id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 80) : `${productId}-${Date.now()}`,
        productId,
        slug: typeof raw.slug === 'string' ? raw.slug.trim().slice(0, 80) : productId,
        name: typeof raw.name === 'string' ? raw.name.trim().slice(0, 140) : productId,
        image: typeof raw.image === 'string' && isSafeImageUrl(raw.image) ? raw.image : undefined,
        artworkVariant: typeof raw.artworkVariant === 'string' ? raw.artworkVariant.slice(0, 40) : undefined,
        unitPrice,
        quantity,
        selectedSize: typeof raw.selectedSize === 'string' ? raw.selectedSize.trim().slice(0, 80) : '',
        selectedPaper: typeof raw.selectedPaper === 'string' ? raw.selectedPaper.trim().slice(0, 80) : '',
        selectedDesign: typeof raw.selectedDesign === 'string' ? raw.selectedDesign.trim().slice(0, 80) : '',
      });
    }
    user.cart = sanitized;
    persistDb(db);
    res.json({ items: user.cart });
  });

  app.post('/api/account/orders/:orderId/cancel', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = db.users.find((u) => u.id === req.authUser!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    const order = db.orders.find(
      (o) =>
        o.id === req.params.orderId &&
        (o.userId === user.id || o.customerEmail.toLowerCase() === user.email.toLowerCase()),
    );
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (!['Pending Payment', 'Confirmed', 'In Production'].includes(order.status)) {
      res.status(400).json({ error: 'Orders that have already shipped or been delivered cannot be cancelled online.' });
      return;
    }

    const previousStatus = order.status;
    order.status = 'Cancelled';
    if (previousStatus !== 'Pending Payment' && order.stockDeducted !== false) {
      for (const item of order.items) {
        const prod = db.products.find((p) => p.id === item.productId);
        if (prod) {
          const prev = prod.stock;
          prod.stock += item.quantity;
          logInventoryChange(db, {
            product: prod,
            changeQty: item.quantity,
            previousStock: prev,
            newStock: prod.stock,
            reason: 'order_cancelled',
            referenceId: order.orderNumber,
            note: `Customer cancelled order ${order.orderNumber}`,
            actorEmail: user.email,
          });
          void syncProductToSupabase(prod);
        }
      }
      order.stockDeducted = false;
    }
    const refundSuffix =
      order.paymentStatus === 'Paid'
        ? ' Studio team will process your online payment refund.'
        : '';
    order.timeline.push({
      status: 'Cancelled',
      timestamp: new Date().toISOString(),
      note:
        previousStatus !== 'Pending Payment'
          ? `Order cancelled by customer from Account Dashboard. Inventory restored.${refundSuffix}`
          : 'Unpaid pending order cancelled by customer from Account Dashboard.',
    });
    persistDb(db);
    void syncOrderToSupabase(order);
    res.json({ order });
  });

  // =========================================================================
  // NEWSLETTER & CONTACT FORM
  // =========================================================================

  app.post('/api/newsletter', (req, res) => {
    const db = getDb();
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!db.newsletterSubscribers.some((s) => s.email === email)) {
      const sub = {
        id: `nl-${crypto.randomUUID().slice(0, 8)}`,
        email,
        createdAt: new Date().toISOString(),
      };
      db.newsletterSubscribers.unshift(sub);
      persistDb(db);
      void syncNewsletterToSupabase(sub);
    }
    res.status(201).json({ subscribed: true, message: 'Thank you for joining the Ekagra Dispatch.' });
  });

  app.post('/api/contact', (req, res) => {
    const db = getDb();
    const { name, email, phone, subject, message } = req.body || {};
    if (!name || typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Please enter your name.' });
      return;
    }
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please enter a valid email address.' });
      return;
    }
    if (!message || typeof message !== 'string' || message.trim().length < 10) {
      res.status(400).json({ error: 'Please provide details of your inquiry (minimum 10 characters).' });
      return;
    }
    const entry = {
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      name: name.trim().slice(0, 80),
      email: cleanEmail,
      phone: typeof phone === 'string' ? phone.replace(/[^0-9+]/g, '').slice(0, 15) : '',
      subject: typeof subject === 'string' && subject.trim() ? subject.trim().slice(0, 120) : 'General Inquiry',
      message: message.trim().slice(0, 2000),
      status: 'new' as const,
      createdAt: new Date().toISOString(),
    };
    db.contactMessages.unshift(entry);
    persistDb(db);
    void syncContactMessageToSupabase(entry);
    res.status(201).json({
      message: 'Your inquiry has been received. Our Gwalior studio responds within 1 business day.',
      inquiry: entry,
    });
  });

  // =========================================================================
  // SACRED INVOCATION VOICE AUDIO (EXISTING CACHED WAV)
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
