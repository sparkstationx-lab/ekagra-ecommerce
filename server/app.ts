import crypto from 'node:crypto';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { registerAdminRoutes } from './adminRoutes.ts';
import {
  buildEstimatedDelivery,
  calculateOrderTotalsFromProducts,
  deductStockForOrderOnce,
  ensureShiprocketShipmentForOrder,
  recordOrUpdateTransactionAwaited,
  restoreStockForOrderOnce,
} from './orderOps.ts';
import {
  createRazorpayOrder,
  fetchRazorpayPayment,
  getRazorpayCredentials,
  RazorpayGatewayError,
  verifyRazorpayPaymentSignature,
} from './razorpay.ts';
import { isProductionEnv, isVercelRuntime } from './runtime.ts';
import {
  checkCourierServiceability,
  getShiprocketConfig,
  isShiprocketConfigured,
  ShiprocketError,
  trackShiprocketByAwb,
  trackShiprocketByShipmentId,
} from './shiprocket.ts';
import {
  findOrderByIdentifiers,
  getDb,
  persistDb,
} from './store.ts';
import {
  fetchProductByKeyFromSupabase,
  fetchProductsFromSupabase,
  findOrderInSupabase,
  getMaxOrderSequenceFromSupabase,
  insertOrderToSupabase,
  isSupabaseServerConfigured,
  syncOrderToSupabase,
  tryClaimOrderPaidInSupabase,
} from './supabase.ts';
import {
  getHarivanshChantWav,
  hasStaticChantAsset,
  STATIC_CHANT_PUBLIC_URL,
} from './tts.ts';
import { handleRazorpayWebhookRaw } from './webhookHandler.ts';
import type { CartItem, Order, PaymentMethod } from '../src/types.ts';

const ALLOWED_PAYMENT_METHODS: PaymentMethod[] = ['Razorpay', 'Cash on Delivery'];
const OFFICIAL_ORIGINS = ['https://www.ekagra.shop', 'https://ekagra.shop'];

export function createApiApp(options: { includeWebhook?: boolean } = {}): express.Express {
  const { includeWebhook = true } = options;
  const app = express();
  app.set('trust proxy', 1);

  // CORS (official production domain + env-configured origins + localhost in non-prod only)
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
      const isLocalOrigin =
        !isProductionEnv() &&
        (normalizedOrigin.startsWith('http://localhost:') ||
          normalizedOrigin.startsWith('http://127.0.0.1:'));
      if (allowedOriginSet.has(normalizedOrigin) || isLocalOrigin) {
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
  // RAZORPAY WEBHOOK (mounted here for local Express dev; Vercel routes
  // /api/webhooks/razorpay directly to dedicated bodyParser:false handler)
  // =========================================================================

  if (includeWebhook) {
    app.post(
      '/api/webhooks/razorpay',
      express.raw({ type: 'application/json', limit: '2mb' }),
      async (req: Request, res: Response) => {
        const result = await handleRazorpayWebhookRaw({
          rawBody: req.body,
          signatureHeader: String(req.headers['x-razorpay-signature'] || ''),
          eventIdHeader: String(req.headers['x-razorpay-event-id'] || ''),
        });
        res.status(result.statusCode).json(result.body);
      },
    );
  }

  // Standard JSON parser for all remaining routes (well under Vercel's 4.5 MB ceiling)
  app.use(express.json({ limit: '2mb' }));

  // Protected admin routes
  registerAdminRoutes(app);

  // =========================================================================
  // PUBLIC STOREFRONT ENDPOINTS (Products + Payment Config)
  // =========================================================================

  app.get('/api/products', async (_req, res) => {
    const useSupabase = isSupabaseServerConfigured();
    if (useSupabase) {
      const fetched = await fetchProductsFromSupabase(false);
      if (!fetched.ok) {
        res.status(502).json({ error: fetched.error || 'Failed to load products.' });
        return;
      }
      res.setHeader('Cache-Control', 'public, s-maxage=30, stale-while-revalidate=60');
      res.json({ products: fetched.products });
      return;
    }
    if (isVercelRuntime()) {
      res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
      return;
    }
    const products = getDb().products.filter((p) => !p.status || p.status === 'published');
    res.json({ products });
  });

  app.get('/api/products/:slugOrId', async (req, res) => {
    const useSupabase = isSupabaseServerConfigured();
    const key = req.params.slugOrId;
    if (useSupabase) {
      const fetched = await fetchProductByKeyFromSupabase(key, false);
      if (!fetched.ok) {
        res.status(502).json({ error: fetched.error || 'Failed to load product.' });
        return;
      }
      if (!fetched.product) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }
      res.json({ product: fetched.product });
      return;
    }
    if (isVercelRuntime()) {
      res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
      return;
    }
    const product = getDb().products.find(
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
    const useSupabase = isSupabaseServerConfigured();
    if (!useSupabase && isVercelRuntime()) {
      res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
      return;
    }

    const {
      customerName,
      customerPhone,
      customerEmail,
      shippingAddress,
      items,
      paymentMethod,
      idempotencyKey,
    } = req.body || {};

    const cleanIdemKey =
      typeof idempotencyKey === 'string' && idempotencyKey.trim().length >= 8
        ? idempotencyKey.trim().slice(0, 100)
        : null;

    if (cleanIdemKey) {
      const existing = useSupabase
        ? (await findOrderInSupabase({ idempotencyKey: cleanIdemKey })).order
        : findOrderByIdentifiers(getDb(), { idempotencyKey: cleanIdemKey }) || null;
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

    let products;
    if (useSupabase) {
      const fetched = await fetchProductsFromSupabase(false);
      if (!fetched.ok) {
        res.status(502).json({ error: 'Unable to verify product availability right now.' });
        return;
      }
      products = fetched.products;
    } else {
      products = getDb().products;
    }

    let totals;
    try {
      totals = calculateOrderTotalsFromProducts(products, items);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to validate order items.',
      });
      return;
    }

    const orderItems: CartItem[] = items.map((raw: Record<string, unknown>) => {
      const pid = String(raw.productId || '');
      const prod = products.find((p) => p.id === pid || p.slug === pid)!;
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

    const isCod = paymentMethod === 'Cash on Delivery';
    const orderId = crypto.randomUUID();
    const baseSeq = useSupabase
      ? await getMaxOrderSequenceFromSupabase()
      : getDb().orderSequence;

    let orderNumber = `EKG-2027-${baseSeq + 1}`;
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
      const stockRes = await deductStockForOrderOnce({
        order,
        products,
        note: `COD order ${order.orderNumber}`,
        claimOrderInDb: false,
      });
      if (!stockRes.ok) {
        res.status(409).json({ error: stockRes.error || 'Insufficient stock.' });
        return;
      }
    }

    if (useSupabase) {
      let inserted = false;
      for (let attempt = 0; attempt < 4; attempt += 1) {
        orderNumber =
          attempt < 3
            ? `EKG-2027-${baseSeq + 1 + attempt}`
            : `EKG-2027-${Date.now().toString().slice(-4)}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
        order.orderNumber = orderNumber;

        const result = await insertOrderToSupabase(order);
        if (result.ok) {
          inserted = true;
          break;
        }
        if (result.duplicateIdempotencyKey && cleanIdemKey) {
          if (isCod && order.stockDeducted) {
            await restoreStockForOrderOnce({
              order,
              products,
              reason: 'manual_adjustment',
              note: 'Rollback duplicate idempotency checkout',
              actorEmail: 'system',
              claimOrderInDb: false,
            });
          }
          const existing = (await findOrderInSupabase({ idempotencyKey: cleanIdemKey })).order;
          if (existing) {
            res.status(200).json({ order: existing, duplicate: true });
            return;
          }
        }
        if (!result.duplicateOrderNumber) {
          break;
        }
      }

      if (!inserted) {
        if (isCod && order.stockDeducted) {
          await restoreStockForOrderOnce({
            order,
            products,
            reason: 'manual_adjustment',
            note: 'Rollback after failed order save',
            actorEmail: 'system',
            claimOrderInDb: false,
          });
        }
        res.status(502).json({
          error: 'Could not save your order to the database. Please try again.',
        });
        return;
      }
    } else {
      const store = getDb();
      store.orderSequence = baseSeq + 1;
      order.orderNumber = `EKG-2027-${store.orderSequence}`;
      store.orders.unshift(order);
      persistDb(store);
    }

    if (isCod) {
      await ensureShiprocketShipmentForOrder({
        order,
        requireAutoCreateEnabled: true,
      });
    }

    res.status(201).json({ order });
  });

  // =========================================================================
  // RAZORPAY ORDER CREATION (Server-side authoritative amount only)
  // =========================================================================

  app.post('/api/create-order', async (req, res) => {
    const useSupabase = isSupabaseServerConfigured();
    if (!useSupabase && isVercelRuntime()) {
      res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
      return;
    }

    const { internal_order_id } = req.body || {};
    if (!internal_order_id || typeof internal_order_id !== 'string') {
      res.status(400).json({ error: 'Missing internal order ID.' });
      return;
    }

    const order = useSupabase
      ? (await findOrderInSupabase({ internalOrderId: internal_order_id })).order
      : findOrderByIdentifiers(getDb(), { internalOrderId: internal_order_id }) || null;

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

    // Reuse existing Razorpay order ID to prevent duplicate gateway orders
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

      await recordOrUpdateTransactionAwaited({
        orderId: order.id,
        orderNumber: order.orderNumber,
        gatewayOrderId: gwOrder.order_id,
        amount: order.totalAmount,
        currency: gwOrder.currency,
        status: 'created',
        method: 'Razorpay',
      });

      if (useSupabase) {
        const synced = await syncOrderToSupabase(order);
        if (!synced.ok) {
          res.status(502).json({ error: 'Unable to link Razorpay order in database. Please retry.' });
          return;
        }
      } else {
        persistDb(getDb());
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
  // RAZORPAY PAYMENT VERIFICATION (HMAC signature + live fetch + atomic guard)
  // =========================================================================

  app.post('/api/verify-payment', async (req, res) => {
    const useSupabase = isSupabaseServerConfigured();
    if (!useSupabase && isVercelRuntime()) {
      res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
      return;
    }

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

    const order = useSupabase
      ? (await findOrderInSupabase({ internalOrderId: String(internal_order_id) })).order
      : findOrderByIdentifiers(getDb(), { internalOrderId: String(internal_order_id) }) || null;

    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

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

    if (order.paymentStatus === 'Paid') {
      res.json({ verified: true, duplicate: true, order });
      return;
    }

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

    const cleanPaymentId = String(razorpay_payment_id).trim();
    const wonPaidTransition = useSupabase
      ? await tryClaimOrderPaidInSupabase({
          orderId: order.id,
          gatewayOrderId: order.gatewayOrderId,
          gatewayPaymentId: cleanPaymentId,
          paymentReference: cleanPaymentId,
          nextStatus: 'Confirmed',
        })
      : true;

    if (!wonPaidTransition) {
      const latest = useSupabase
        ? (await findOrderInSupabase({ internalOrderId: order.id })).order || order
        : order;
      res.json({ verified: true, duplicate: true, order: latest });
      return;
    }

    order.paymentStatus = 'Paid';
    order.status = 'Confirmed';
    order.gatewayPaymentId = cleanPaymentId;
    order.paymentReference = cleanPaymentId;

    const products = useSupabase
      ? (await fetchProductsFromSupabase(true)).products
      : getDb().products;

    const stockResult = await deductStockForOrderOnce({
      order,
      products,
      note: `Verified Razorpay payment (${order.gatewayPaymentId})`,
      claimOrderInDb: useSupabase,
    });

    order.timeline.push({
      status: 'Confirmed',
      timestamp: new Date().toISOString(),
      note: stockResult.ok
        ? `Payment verified via Razorpay (${order.gatewayPaymentId}).`
        : `Payment verified (${order.gatewayPaymentId}) — manual stock check required: ${stockResult.error}`,
    });

    await recordOrUpdateTransactionAwaited({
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

    if (useSupabase) {
      await syncOrderToSupabase(order);
    } else {
      persistDb(getDb());
    }

    await ensureShiprocketShipmentForOrder({
      order,
      requireAutoCreateEnabled: true,
    });

    res.json({ verified: true, order });
  });

  app.post('/api/payments/failed', async (req, res) => {
    const useSupabase = isSupabaseServerConfigured();
    if (!useSupabase && isVercelRuntime()) {
      res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
      return;
    }

    const { internal_order_id, razorpay_order_id, reason } = req.body || {};
    const order = useSupabase
      ? (
          await findOrderInSupabase({
            internalOrderId: internal_order_id ? String(internal_order_id) : null,
            gatewayOrderId: razorpay_order_id ? String(razorpay_order_id) : null,
          })
        ).order
      : findOrderByIdentifiers(getDb(), {
          internalOrderId: internal_order_id ? String(internal_order_id) : null,
          gatewayOrderId: razorpay_order_id ? String(razorpay_order_id) : null,
        }) || null;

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
      await recordOrUpdateTransactionAwaited({
        orderId: order.id,
        orderNumber: order.orderNumber,
        gatewayOrderId: order.gatewayOrderId,
        amount: order.totalAmount,
        status: 'failed',
        errorReason: reason ? String(reason).slice(0, 180) : 'Cancelled by customer',
      });
    }

    if (useSupabase) {
      await syncOrderToSupabase(order);
    } else {
      persistDb(getDb());
    }

    res.json({ updated: true });
  });

  // =========================================================================
  // SHIPPING SERVICEABILITY & SECURE GUEST ORDER TRACKING (SHIPROCKET)
  // =========================================================================

  app.get('/api/shipping/serviceability', async (req, res) => {
    const pincode = String(req.query.pincode || '').replace(/\D/g, '');
    if (!/^[1-9]\d{5}$/.test(pincode)) {
      res.status(400).json({ error: 'Please enter a valid 6-digit PIN code.' });
      return;
    }

    if (!isShiprocketConfigured()) {
      res.json({
        configured: false,
        pickupPostcode: null,
        deliveryPostcode: pincode,
        serviceable: null,
        recommendedCourierId: null,
        couriers: [],
      });
      return;
    }

    const weightRaw = req.query.weight !== undefined ? Number(req.query.weight) : undefined;
    const weightKg =
      weightRaw !== undefined && Number.isFinite(weightRaw) && weightRaw > 0
        ? Math.min(25, weightRaw)
        : undefined;
    const cod =
      String(req.query.cod || '').toLowerCase() === 'true' ||
      String(req.query.cod || '') === '1';

    try {
      const cfg = getShiprocketConfig();
      const result = await checkCourierServiceability({
        deliveryPostcode: pincode,
        pickupPostcode: cfg.pickupPincode,
        weightKg,
        cod,
      });
      res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
      res.json({
        configured: true,
        ...result,
      });
    } catch (err) {
      if (err instanceof ShiprocketError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(502).json({ error: 'Unable to check PIN code serviceability right now.' });
    }
  });

  app.post('/api/orders/track', async (req, res) => {
    const useSupabase = isSupabaseServerConfigured();
    if (!useSupabase && isVercelRuntime()) {
      res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
      return;
    }

    const rawOrderNumber =
      typeof req.body?.orderNumber === 'string' ? req.body.orderNumber.trim().toUpperCase() : '';
    const cleanPhone = String(req.body?.phone || '').replace(/\D/g, '').slice(-10);

    if (rawOrderNumber.length < 4 || rawOrderNumber.length > 40) {
      res.status(400).json({ error: 'Please enter a valid Order ID (e.g. EKG-2027-1001).' });
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      res.status(400).json({ error: 'Please enter the 10-digit mobile number used for checkout.' });
      return;
    }

    const order = useSupabase
      ? (await findOrderInSupabase({ orderNumber: rawOrderNumber })).order
      : getDb().orders.find((o) => o.orderNumber.toUpperCase() === rawOrderNumber) || null;

    const orderPhone = order ? String(order.customerPhone || '').replace(/\D/g, '').slice(-10) : '';
    if (!order || order.orderNumber.toUpperCase() !== rawOrderNumber || orderPhone !== cleanPhone) {
      res.status(404).json({
        error: 'We could not find an order matching that Order ID and mobile number.',
      });
      return;
    }

    let liveTracking: Awaited<ReturnType<typeof trackShiprocketByAwb>> | null = null;
    if (isShiprocketConfigured() && (order.awbCode || order.shiprocketShipmentId)) {
      try {
        liveTracking = order.awbCode
          ? await trackShiprocketByAwb(order.awbCode)
          : await trackShiprocketByShipmentId(order.shiprocketShipmentId!);
      } catch (err) {
        console.error(
          `[Shiprocket Track] Live lookup skipped for ${order.orderNumber}:`,
          err instanceof Error ? err.message : err,
        );
      }
    }

    // Strictly return non-PII tracking details (no full address, email, phone, or gateway signatures)
    res.json({
      tracking: {
        orderNumber: order.orderNumber,
        status: order.status,
        paymentMethod: order.paymentMethod,
        paymentStatus: order.paymentStatus,
        totalAmount: order.totalAmount,
        estimatedDelivery: liveTracking?.etd || order.estimatedDelivery,
        itemSummary: order.items.map((item) => ({
          name: item.name,
          quantity: item.quantity,
          selectedSize: item.selectedSize,
          selectedDesign: item.selectedDesign,
        })),
        shipment: {
          awbCode: liveTracking?.awbCode || order.awbCode || order.trackingNumber || null,
          courierName: liveTracking?.courierName || order.courierName || null,
          shipmentStatus: liveTracking?.currentStatus || order.shipmentStatus || null,
          trackingUrl: liveTracking?.trackingUrl || order.trackingUrl || null,
          activities: liveTracking?.activities || [],
        },
        timeline: order.timeline.map((entry) => ({
          status: entry.status,
          timestamp: entry.timestamp,
          note: entry.note,
        })),
        createdAt: order.createdAt,
      },
    });
  });

  // =========================================================================
  // SACRED INVOCATION VOICE AUDIO (STATIC CDN REDIRECT ON VERCEL + WAV FALLBACK)
  // =========================================================================

  app.get('/api/audio/harivansh-chant', async (_req, res) => {
    if (isVercelRuntime()) {
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.redirect(302, STATIC_CHANT_PUBLIC_URL);
      return;
    }

    try {
      const wavBuffer = await getHarivanshChantWav();
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Content-Length', String(wavBuffer.length));
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.status(200).send(wavBuffer);
    } catch (err) {
      if (hasStaticChantAsset()) {
        res.redirect(302, STATIC_CHANT_PUBLIC_URL);
        return;
      }
      const message =
        err instanceof Error ? err.message : 'Unable to generate devotional voice audio.';
      const status = message.includes('Settings > Secrets') ? 503 : 500;
      res.status(status).json({ error: message });
    }
  });

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  return app;
}
