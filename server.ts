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
  getDb,
  logInventoryChange,
  persistDb,
  recalculateProductRating,
  resolveShippingOptionsForDestination,
  toPublicUser,
  validateCouponForSubtotal,
} from './server/store.ts';
import {
  RazorpayGatewayError,
  createRazorpayOrderDirect,
  createRazorpayOrderOnGateway,
  getRazorpayCredentials,
  verifyRazorpayPaymentSignature,
  verifyRazorpayWebhookSignature,
} from './server/razorpay.ts';
import {
  syncOrderToSupabase,
  syncTransactionToSupabase,
  verifySupabaseJwt,
} from './server/supabase.ts';
import { registerAdminRoutes } from './server/adminRoutes.ts';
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

async function resolveOptionalAuth(req: Request): Promise<{ id: string; email: string; role: UserRole } | null> {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) return null;

  const localPayload = verifyToken(token);
  if (localPayload) {
    return { id: localPayload.sub, email: localPayload.email, role: localPayload.role };
  }

  const supaUser = await verifySupabaseJwt(token);
  if (supaUser) {
    const db = getDb();
    let user = db.users.find((u) => u.email === supaUser.email);
    if (!user) {
      user = {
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
      db.users.push(user);
      persistDb(db);
    }
    return { id: user.id, email: user.email, role: user.role };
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

function formatEstimatedDate(daysMin: number, daysMax: number): string {
  const now = new Date();
  const d1 = new Date(now.getTime() + daysMin * 86400000);
  const d2 = new Date(now.getTime() + daysMax * 86400000);
  const fmt = (d: Date) =>
    d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${fmt(d1)} – ${fmt(d2)}`;
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // =========================================================================
  // RAZORPAY WEBHOOK (RAW BODY REQUIRED FOR HMAC-SHA256 SIGNATURE CHECK)
  // =========================================================================
  app.post(
    '/api/webhooks/razorpay',
    express.raw({ type: 'application/json', limit: '2mb' }),
    (req, res) => {
      const signature = String(req.headers['x-razorpay-signature'] || '');
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(String(req.body || ''), 'utf8');

      if (!verifyRazorpayWebhookSignature(rawBody, signature)) {
        res.status(401).json({ error: 'Invalid Razorpay webhook signature.' });
        return;
      }

      let payload: {
        event?: string;
        payload?: {
          payment?: { entity?: { id?: string; order_id?: string; amount?: number; method?: string; error_description?: string } };
          refund?: { entity?: { id?: string; payment_id?: string; amount?: number } };
        };
      };
      try {
        payload = JSON.parse(rawBody.toString('utf8'));
      } catch {
        res.status(400).json({ error: 'Invalid webhook JSON payload.' });
        return;
      }

      const eventId =
        String(req.headers['x-razorpay-event-id'] || '') ||
        crypto.createHash('sha256').update(rawBody).digest('hex');
      const eventType = String(payload.event || 'unknown');

      const db = getDb();
      // Idempotency guard against duplicate webhook deliveries
      if (db.webhookEvents.some((ev) => ev.eventId === eventId)) {
        res.json({ received: true, duplicate: true });
        return;
      }

      db.webhookEvents.unshift({
        eventId,
        provider: 'razorpay',
        eventType,
        processedAt: new Date().toISOString(),
      });
      if (db.webhookEvents.length > 500) {
        db.webhookEvents = db.webhookEvents.slice(0, 500);
      }

      const nowIso = new Date().toISOString();
      const paymentEntity = payload.payload?.payment?.entity;
      const refundEntity = payload.payload?.refund?.entity;

      if (eventType === 'payment.captured' && paymentEntity?.order_id) {
        const order = db.orders.find((o) => o.razorpayOrderId === paymentEntity.order_id);
        if (order && order.paymentStatus !== 'Paid') {
          order.paymentStatus = 'Paid';
          order.razorpayPaymentId = paymentEntity.id || order.razorpayPaymentId;
          order.paymentReference = paymentEntity.id || order.paymentReference;
          if (order.status === 'Pending Payment') order.status = 'Confirmed';
          order.timeline.push({
            status: 'Confirmed',
            timestamp: nowIso,
            note: `Payment captured via Razorpay webhook (${paymentEntity.id}).`,
          });
          void syncOrderToSupabase(order);
        }
        const tx = db.paymentTransactions.find((t) => t.razorpayOrderId === paymentEntity.order_id);
        if (tx) {
          tx.razorpayPaymentId = paymentEntity.id || tx.razorpayPaymentId;
          tx.status = 'captured';
          tx.updatedAt = nowIso;
          void syncTransactionToSupabase(tx);
        }
      } else if (eventType === 'payment.failed' && paymentEntity?.order_id) {
        const order = db.orders.find((o) => o.razorpayOrderId === paymentEntity.order_id);
        if (order && order.paymentStatus !== 'Paid') {
          order.paymentStatus = 'Failed';
          order.timeline.push({
            status: 'Payment Failed',
            timestamp: nowIso,
            note: paymentEntity.error_description || 'Razorpay reported payment failure.',
          });
          void syncOrderToSupabase(order);
        }
        const tx = db.paymentTransactions.find((t) => t.razorpayOrderId === paymentEntity.order_id);
        if (tx) {
          tx.razorpayPaymentId = paymentEntity.id || tx.razorpayPaymentId;
          tx.status = 'failed';
          tx.errorReason = paymentEntity.error_description || 'Payment failed';
          tx.updatedAt = nowIso;
          void syncTransactionToSupabase(tx);
        }
      } else if (
        (eventType === 'refund.processed' || eventType === 'refund.created') &&
        refundEntity?.payment_id
      ) {
        const order = db.orders.find((o) => o.razorpayPaymentId === refundEntity.payment_id);
        if (order) {
          const refundedRupees = Math.round((refundEntity.amount || 0) / 100);
          const nextTotalRefund = Math.min(order.totalAmount, Math.max(order.refundAmount || 0, refundedRupees));
          const isFull = nextTotalRefund >= order.totalAmount;
          order.refundAmount = nextTotalRefund;
          order.refundStatus = isFull ? 'Full' : 'Partial';
          order.paymentStatus = isFull ? 'Refunded' : 'Partially Refunded';
          if (isFull) order.status = 'Refunded';
          order.timeline.push({
            status: isFull ? 'Refunded' : 'Partially Refunded',
            timestamp: nowIso,
            note: `Razorpay webhook confirmed refund ${refundEntity.id} (₹${refundedRupees}).`,
          });
          void syncOrderToSupabase(order);
        }
      }

      persistDb(db);
      res.json({ received: true });
    },
  );

  // Standard JSON parser for all remaining routes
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
  // RAZORPAY PAYMENT GATEWAY (ORDER CREATION, SIGNATURE VERIFICATION)
  // =========================================================================

  app.get('/api/payments/config', (_req, res) => {
    const { keyId, configured } = getRazorpayCredentials();
    res.json({
      razorpayConfigured: configured,
      razorpayKeyId: configured ? keyId : null,
      currency: 'INR',
      supportedMethods: VALID_PAYMENT_METHODS,
    });
  });

  app.post('/api/create-order', async (req, res) => {
    const { amount, currency, receipt, notes } = req.body || {};
    const parsedAmount = Number(amount);

    if (!Number.isFinite(parsedAmount) || !Number.isInteger(parsedAmount) || parsedAmount < 100) {
      res.status(400).json({ error: 'Amount must be an integer of at least 100 paise (₹1.00).' });
      return;
    }

    const cleanCurrency = typeof currency === 'string' && currency.trim() ? currency.trim().toUpperCase() : 'INR';
    const cleanReceipt = typeof receipt === 'string' && receipt.trim() ? receipt.trim().slice(0, 40) : `ekg_${Date.now()}`;
    const cleanNotes =
      notes && typeof notes === 'object' && !Array.isArray(notes)
        ? Object.fromEntries(
            Object.entries(notes as Record<string, unknown>)
              .slice(0, 15)
              .map(([k, v]) => [String(k).slice(0, 64), String(v ?? '').slice(0, 256)]),
          )
        : undefined;

    try {
      const order = await createRazorpayOrderDirect({
        amountPaise: parsedAmount,
        currency: cleanCurrency,
        receipt: cleanReceipt,
        notes: cleanNotes,
      });

      const db = getDb();
      const nowIso = new Date().toISOString();
      const tx: PaymentTransaction = {
        id: `tx-${crypto.randomUUID().slice(0, 8)}`,
        orderId: null,
        orderNumber: null,
        razorpayOrderId: order.order_id,
        razorpayPaymentId: null,
        amount: Math.round(order.amount / 100),
        currency: order.currency,
        status: 'created',
        method: 'Razorpay',
        refundAmount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.paymentTransactions.unshift(tx);
      persistDb(db);
      void syncTransactionToSupabase(tx);

      res.status(200).json({
        order_id: order.order_id,
        amount: order.amount,
        currency: order.currency,
      });
    } catch (err) {
      if (err instanceof RazorpayGatewayError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Unable to create Razorpay order.' });
    }
  });

  app.post('/api/verify-payment', (req, res) => {
    const body = req.body || {};
    const razorpayOrderId =
      typeof body.razorpay_order_id === 'string'
        ? body.razorpay_order_id.trim()
        : typeof body.razorpayOrderId === 'string'
          ? body.razorpayOrderId.trim()
          : '';
    const razorpayPaymentId =
      typeof body.razorpay_payment_id === 'string'
        ? body.razorpay_payment_id.trim()
        : typeof body.razorpayPaymentId === 'string'
          ? body.razorpayPaymentId.trim()
          : '';
    const razorpaySignature =
      typeof body.razorpay_signature === 'string'
        ? body.razorpay_signature.trim()
        : typeof body.razorpaySignature === 'string'
          ? body.razorpaySignature.trim()
          : '';

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      res.status(400).json({
        verified: false,
        error: 'Missing required payment fields: razorpay_order_id, razorpay_payment_id, razorpay_signature.',
      });
      return;
    }

    const { configured } = getRazorpayCredentials();
    if (!configured) {
      res.status(401).json({
        verified: false,
        error: 'Razorpay credentials are not configured on the server.',
      });
      return;
    }

    const isValid = verifyRazorpayPaymentSignature({
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    });

    const db = getDb();
    const nowIso = new Date().toISOString();
    const tx = db.paymentTransactions.find((t) => t.razorpayOrderId === razorpayOrderId);

    if (!isValid) {
      if (tx && tx.status !== 'captured') {
        tx.razorpayPaymentId = razorpayPaymentId;
        tx.status = 'failed';
        tx.errorReason = 'Signature verification failed';
        tx.updatedAt = nowIso;
        persistDb(db);
        void syncTransactionToSupabase(tx);
      }
      res.status(400).json({
        verified: false,
        error: 'Invalid payment signature. Order was not marked as paid.',
      });
      return;
    }

    if (tx) {
      tx.razorpayPaymentId = razorpayPaymentId;
      tx.razorpaySignature = razorpaySignature;
      tx.status = 'captured';
      tx.updatedAt = nowIso;
      persistDb(db);
      void syncTransactionToSupabase(tx);
    }

    res.status(200).json({
      verified: true,
      success: true,
      razorpay_order_id: razorpayOrderId,
      razorpay_payment_id: razorpayPaymentId,
    });
  });

  app.post('/api/payments/razorpay/order', async (req, res) => {
    const db = getDb();
    const { items, couponCode, paymentMethod, shippingState, shippingPinCode, shippingMethodId } =
      req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({ error: 'Your cart is empty.' });
      return;
    }

    try {
      const totals = calculateOrderTotals(db, items, couponCode, String(paymentMethod || 'UPI'), {
        shippingState,
        shippingPinCode,
        shippingMethodId,
        validateStock: true,
      });

      const rzp = await createRazorpayOrderOnGateway({
        amountInRupees: totals.totalAmount,
        receipt: `ekg_${Date.now()}`,
        notes: {
          zone: totals.shippingZone.name,
          gstType: totals.gst.gstType,
        },
      });

      const nowIso = new Date().toISOString();
      const tx: PaymentTransaction = {
        id: `tx-${crypto.randomUUID().slice(0, 8)}`,
        orderId: null,
        orderNumber: null,
        razorpayOrderId: rzp.razorpayOrderId,
        razorpayPaymentId: null,
        amount: totals.totalAmount,
        currency: rzp.currency,
        status: 'created',
        method: String(paymentMethod || 'UPI'),
        refundAmount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.paymentTransactions.unshift(tx);
      persistDb(db);
      void syncTransactionToSupabase(tx);

      res.json({
        mode: rzp.mode,
        razorpayOrderId: rzp.razorpayOrderId,
        amount: rzp.amount,
        currency: rzp.currency,
        keyId: rzp.keyId,
        totals,
      });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to initialize payment.' });
    }
  });

  app.post('/api/payments/razorpay/failed', (req, res) => {
    const db = getDb();
    const { razorpayOrderId, razorpayPaymentId, reason } = req.body || {};
    if (typeof razorpayOrderId === 'string' && razorpayOrderId) {
      const tx = db.paymentTransactions.find((t) => t.razorpayOrderId === razorpayOrderId);
      if (tx && tx.status !== 'captured') {
        tx.razorpayPaymentId = typeof razorpayPaymentId === 'string' ? razorpayPaymentId : tx.razorpayPaymentId;
        tx.status = 'failed';
        tx.errorReason = typeof reason === 'string' ? reason.slice(0, 300) : 'Payment cancelled or declined';
        tx.updatedAt = new Date().toISOString();
        persistDb(db);
        void syncTransactionToSupabase(tx);
      }
    }
    res.json({ recorded: true });
  });

  // =========================================================================
  // ORDERS CREATION & TRACKING (WITH DUPLICATE GUARD, GST, INVENTORY LOGS)
  // =========================================================================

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
      paymentDetails,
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

    // Duplicate payment/order idempotency guard
    const incomingPaymentId =
      typeof paymentDetails?.razorpayPaymentId === 'string' ? paymentDetails.razorpayPaymentId.trim() : '';
    const incomingRzpOrderId =
      typeof paymentDetails?.razorpayOrderId === 'string' ? paymentDetails.razorpayOrderId.trim() : '';

    if (incomingPaymentId) {
      const existingOrder = db.orders.find((o) => o.razorpayPaymentId === incomingPaymentId);
      if (existingOrder) {
        res.status(200).json({ order: existingOrder, duplicate: true });
        return;
      }
    }

    // Cryptographic Razorpay signature verification when live credentials are configured
    const { configured: rzpLive } = getRazorpayCredentials();
    if (paymentMethod !== 'Cash on Delivery') {
      if (rzpLive) {
        if (!incomingRzpOrderId || !incomingPaymentId || !paymentDetails?.razorpaySignature) {
          res.status(400).json({ error: 'Missing Razorpay payment verification signature.' });
          return;
        }
        const valid = verifyRazorpayPaymentSignature({
          razorpayOrderId: incomingRzpOrderId,
          razorpayPaymentId: incomingPaymentId,
          razorpaySignature: String(paymentDetails.razorpaySignature),
        });
        if (!valid) {
          res.status(400).json({ error: 'Payment signature verification failed. Order was not created.' });
          return;
        }
      }
    }

    try {
      const calcInput = items.map((it: CartItem) => ({
        productId: it.productId,
        quantity: it.quantity,
        customSize: it.selectedSize,
        customPaper: it.selectedPaper,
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

      // Build sanitized order items & deduct inventory atomically with audit logs
      const sanitizedItems: CartItem[] = items.map((it: CartItem) => {
        const qty = Math.max(1, Math.min(100, Math.floor(Number(it.quantity) || 1)));
        if (it.productId === 'custom-studio-calendar') {
          let unitPrice = 999;
          if (it.selectedSize?.includes('A3')) unitPrice = 1249;
          else if (it.selectedSize?.includes('Desktop')) unitPrice = 849;
          else if (it.selectedSize?.includes('Square')) unitPrice = 1149;
          if (it.selectedPaper?.includes('350 GSM')) unitPrice += 150;
          return {
            id: `oi-${crypto.randomUUID().slice(0, 8)}`,
            productId: 'custom-studio-calendar',
            slug: 'custom-studio-calendar',
            name: String(it.name || 'Custom Studio Calendar 2027').slice(0, 120),
            image: it.image && isSafeImageUrl(it.image) ? it.image : undefined,
            unitPrice,
            quantity: qty,
            selectedSize: String(it.selectedSize || 'A4 Wall (21 × 30 cm)').slice(0, 60),
            selectedPaper: String(it.selectedPaper || '300 GSM Archival Matte').slice(0, 60),
            selectedDesign: String(it.selectedDesign || 'Custom Edition').slice(0, 60),
            customConfig: it.customConfig || null,
          };
        }
        const prod = db.products.find((p) => p.id === it.productId || p.slug === it.productId)!;
        const prevStock = prod.stock;
        prod.stock = Math.max(0, prevStock - qty);
        logInventoryChange(db, {
          product: prod,
          changeQty: -qty,
          previousStock: prevStock,
          newStock: prod.stock,
          reason: 'order_placed',
          referenceId: orderNumber,
          note: `Deducted for order ${orderNumber}`,
          actorEmail: customerEmail.trim().toLowerCase(),
        });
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
          customConfig: null,
        };
      });

      if (totals.appliedCoupon) {
        totals.appliedCoupon.usageCount += 1;
      }

      const paymentStatus = paymentMethod === 'Cash on Delivery' ? 'Pending COD' : 'Paid';
      const resolvedPaymentId =
        incomingPaymentId ||
        (paymentMethod === 'Cash on Delivery'
          ? `COD-${db.orderSequence}`
          : `pay_ekg_${crypto.randomBytes(6).toString('hex')}`);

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

      const daysMin = totals.shippingMethod?.estimatedDaysMin ?? 4;
      const daysMax = totals.shippingMethod?.estimatedDaysMax ?? 7;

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
        paymentStatus,
        paymentReference: resolvedPaymentId,
        razorpayOrderId: incomingRzpOrderId || null,
        razorpayPaymentId: paymentMethod === 'Cash on Delivery' ? null : resolvedPaymentId,
        status: 'Confirmed',
        trackingNumber: `EKG-TRK-${db.orderSequence}`,
        estimatedDelivery: formatEstimatedDate(daysMin, daysMax),
        refundAmount: 0,
        refundStatus: 'None',
        notes: [],
        timeline: [
          {
            status: 'Confirmed',
            timestamp: nowIso,
            note:
              paymentMethod === 'Cash on Delivery'
                ? 'Order confirmed with Cash on Delivery.'
                : `Payment verified via ${paymentMethod} (${resolvedPaymentId}).`,
          },
        ],
        emailConfirmationSent: true,
        createdAt: nowIso,
      };

      // Update or create payment transaction record
      if (paymentMethod !== 'Cash on Delivery') {
        const existingTx = incomingRzpOrderId
          ? db.paymentTransactions.find((t) => t.razorpayOrderId === incomingRzpOrderId)
          : undefined;
        if (existingTx) {
          existingTx.orderId = order.id;
          existingTx.orderNumber = order.orderNumber;
          existingTx.razorpayPaymentId = resolvedPaymentId;
          existingTx.razorpaySignature =
            typeof paymentDetails?.razorpaySignature === 'string' ? paymentDetails.razorpaySignature : null;
          existingTx.status = 'captured';
          existingTx.updatedAt = nowIso;
          void syncTransactionToSupabase(existingTx);
        } else {
          const newTx: PaymentTransaction = {
            id: `tx-${crypto.randomUUID().slice(0, 8)}`,
            orderId: order.id,
            orderNumber: order.orderNumber,
            razorpayOrderId: incomingRzpOrderId || `ord_${order.orderNumber}`,
            razorpayPaymentId: resolvedPaymentId,
            razorpaySignature:
              typeof paymentDetails?.razorpaySignature === 'string' ? paymentDetails.razorpaySignature : null,
            amount: order.totalAmount,
            currency: 'INR',
            status: 'captured',
            method: paymentMethod,
            refundAmount: 0,
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          db.paymentTransactions.unshift(newTx);
          void syncTransactionToSupabase(newTx);
        }
      }

      // Clear logged-in user's server cart after order placement
      if (authPayload) {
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
    const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 50) : [];
    user.cart = items;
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

    order.status = 'Cancelled';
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
      }
    }
    order.timeline.push({
      status: 'Cancelled',
      timestamp: new Date().toISOString(),
      note: 'Order cancelled by customer from Account Dashboard. Inventory restored.',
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
      db.newsletterSubscribers.unshift({
        id: `nl-${crypto.randomUUID().slice(0, 8)}`,
        email,
        createdAt: new Date().toISOString(),
      });
      persistDb(db);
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

  // =========================================================================
  // VITE DEV MIDDLEWARE / PRODUCTION STATIC ASSETS
  // =========================================================================

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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

  const PORT = Number(process.env.PORT || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Ekagra server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
