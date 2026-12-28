import type { Express, NextFunction, Request, Response } from 'express';
import crypto from 'node:crypto';
import {
  extractBearerToken,
  hashPassword,
  safeEqualStrings,
  signToken,
  verifyPassword,
  verifyToken,
} from './auth.ts';
import {
  cancelShiprocketShipmentForOrder,
  ensureShiprocketShipmentForOrder,
  restoreStockForOrderOnce,
} from './orderOps.ts';
import {
  assignShiprocketAwb,
  checkCourierServiceability,
  estimateOrderPackage,
  generateShiprocketLabel,
  getShiprocketConfig,
  scheduleShiprocketPickup,
  ShiprocketError,
  trackShiprocketByAwb,
  trackShiprocketByShipmentId,
} from './shiprocket.ts';
import {
  getAdminPasscodeError,
  getAdminSessionSecretError,
  isVercelRuntime,
} from './runtime.ts';
import {
  getDb,
  logInventoryChange,
  persistDb,
} from './store.ts';
import {
  createRazorpayRefund,
  RazorpayGatewayError,
} from './razorpay.ts';
import {
  adjustProductStockInSupabase,
  fetchOrdersFromSupabase,
  fetchProductByKeyFromSupabase,
  fetchProductsFromSupabase,
  findOrderInSupabase,
  findTransactionInSupabase,
  isSupabaseServerConfigured,
  syncOrderToSupabase,
  syncProductToSupabase,
  syncRefundToSupabase,
  syncTransactionToSupabase,
} from './supabase.ts';
import type { OrderStatus, PaymentStatus, UserRole } from '../src/types.ts';

interface AdminAuthedRequest extends Request {
  adminUser?: {
    id: string;
    email: string;
    role: UserRole;
  };
}

const ALLOWED_ORDER_STATUSES: OrderStatus[] = [
  'Pending Payment',
  'Confirmed',
  'Shipped',
  'Delivered',
  'Cancelled',
  'Refunded',
];

const ALLOWED_PAYMENT_STATUSES: PaymentStatus[] = [
  'Pending',
  'Paid',
  'Pending COD',
  'Failed',
  'Partially Refunded',
  'Refunded',
];

function getAdminEnvPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function getVercelAdminConfigError(): string | null {
  return getAdminSessionSecretError() || getAdminPasscodeError();
}

function requireAdmin(req: AdminAuthedRequest, res: Response, next: NextFunction): void {
  const sessionErr = getAdminSessionSecretError();
  if (sessionErr) {
    res.status(503).json({ error: sessionErr });
    return;
  }
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'admin') {
    res.status(403).json({ error: 'Administrator access required.' });
    return;
  }
  req.adminUser = {
    id: payload.sub,
    email: payload.email,
    role: payload.role,
  };
  next();
}

export function registerAdminRoutes(app: Express): void {
  // -------------------------------------------------------------------------
  // ADMIN AUTHENTICATION (env passcode on Vercel; local claim in dev only)
  // -------------------------------------------------------------------------

  app.get('/api/admin/auth/status', (_req, res) => {
    const configuredViaEnv = Boolean(getAdminEnvPasscode());
    const claimed = isVercelRuntime() ? false : Boolean(getDb().adminCredentialHash);
    const configError = getVercelAdminConfigError();
    res.json({
      configuredViaEnv,
      claimed,
      needsFirstRunSetup: !isVercelRuntime() && !configuredViaEnv && !claimed,
      ...(configError ? { configError } : {}),
    });
  });

  app.post('/api/admin/auth/claim', (req, res) => {
    if (isVercelRuntime()) {
      res.status(409).json({
        error:
          'First-run password setup is disabled in serverless production. Set ADMIN_PASSCODE and SESSION_SECRET in Vercel Project Settings → Environment Variables.',
      });
      return;
    }
    const db = getDb();
    if (getAdminEnvPasscode()) {
      res.status(409).json({
        error: 'Admin passcode is configured via server environment variables.',
      });
      return;
    }
    if (db.adminCredentialHash) {
      res.status(409).json({
        error: 'Admin password is already set. Please sign in.',
      });
      return;
    }
    const { password } = req.body || {};
    if (typeof password !== 'string' || password.trim().length < 8) {
      res.status(400).json({ error: 'Please choose a password of at least 8 characters.' });
      return;
    }
    db.adminCredentialHash = hashPassword(password.trim());
    persistDb(db);

    const token = signToken({
      sub: 'admin-owner',
      email: 'admin@ekagra.shop',
      role: 'admin',
    });
    res.status(201).json({
      token,
      user: { email: 'admin@ekagra.shop', role: 'admin' },
    });
  });

  app.post('/api/admin/auth/login', (req, res) => {
    const configError = getVercelAdminConfigError();
    if (configError) {
      res.status(503).json({ error: configError });
      return;
    }

    const { password } = req.body || {};
    if (typeof password !== 'string' || !password.trim()) {
      res.status(400).json({ error: 'Please enter the admin password.' });
      return;
    }
    const candidate = password.trim();
    const envPasscode = getAdminEnvPasscode();

    let authorized = false;
    if (envPasscode) {
      authorized = safeEqualStrings(candidate, envPasscode);
    } else if (!isVercelRuntime()) {
      const db = getDb();
      if (!db.adminCredentialHash) {
        res.status(409).json({
          error: 'Admin password has not been set up yet.',
        });
        return;
      }
      authorized = verifyPassword(candidate, db.adminCredentialHash);
    } else {
      res.status(503).json({
        error: 'ADMIN_PASSCODE is not configured on this Vercel deployment.',
      });
      return;
    }

    if (!authorized) {
      res.status(401).json({ error: 'Incorrect admin password.' });
      return;
    }

    try {
      const token = signToken({
        sub: 'admin-owner',
        email: 'admin@ekagra.shop',
        role: 'admin',
      });
      res.json({
        token,
        user: { email: 'admin@ekagra.shop', role: 'admin' },
      });
    } catch (err) {
      res.status(503).json({
        error: err instanceof Error ? err.message : 'Unable to create admin session.',
      });
    }
  });

  // -------------------------------------------------------------------------
  // ORDERS MANAGEMENT (Direct Supabase reads + awaited writes)
  // -------------------------------------------------------------------------

  app.get('/api/admin/orders', requireAdmin, async (_req, res) => {
    const useSupabase = isSupabaseServerConfigured();
    let orders;

    if (useSupabase) {
      const fetched = await fetchOrdersFromSupabase(500);
      if (!fetched.ok) {
        res.status(502).json({ error: fetched.error || 'Failed to load orders from database.' });
        return;
      }
      orders = fetched.orders;
    } else {
      if (isVercelRuntime()) {
        res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
        return;
      }
      orders = [...getDb().orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    const summary = {
      total: orders.length,
      paidOnline: orders.filter((o) => o.paymentMethod === 'Razorpay' && o.paymentStatus === 'Paid').length,
      pendingCod: orders.filter(
        (o) =>
          o.paymentMethod === 'Cash on Delivery' &&
          o.paymentStatus === 'Pending COD' &&
          o.status !== 'Cancelled',
      ).length,
      confirmed: orders.filter((o) => o.status === 'Confirmed').length,
      shipped: orders.filter((o) => o.status === 'Shipped').length,
      delivered: orders.filter((o) => o.status === 'Delivered').length,
      cancelled: orders.filter((o) => o.status === 'Cancelled').length,
      revenue: orders
        .filter((o) => o.status !== 'Cancelled' && o.status !== 'Pending Payment' && o.status !== 'Refunded')
        .reduce((sum, o) => sum + Math.max(0, o.totalAmount - (o.refundAmount || 0)), 0),
    };

    res.json({ orders, summary });
  });

  app.patch('/api/admin/orders/:id/status', requireAdmin, async (req: AdminAuthedRequest, res) => {
    const useSupabase = isSupabaseServerConfigured();
    if (!useSupabase && isVercelRuntime()) {
      res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
      return;
    }

    const lookupId = req.params.id;
    const order = useSupabase
      ? (
          await findOrderInSupabase({
            internalOrderId: lookupId,
            orderNumber: lookupId,
          })
        ).order
      : getDb().orders.find(
          (o) => o.id === lookupId || o.orderNumber.toUpperCase() === lookupId.toUpperCase(),
        ) || null;

    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const { status, trackingNumber, paymentStatus, note } = req.body || {};
    const updates: string[] = [];

    if (status !== undefined) {
      if (!ALLOWED_ORDER_STATUSES.includes(status)) {
        res.status(400).json({ error: 'Invalid order status.' });
        return;
      }
      const prevStatus = order.status;
      if (status !== prevStatus) {
        order.status = status;
        updates.push(`Status changed to ${status}`);

        // Restore stock atomically at most once if order is cancelled
        if (status === 'Cancelled' && order.stockDeducted) {
          const products = useSupabase
            ? (await fetchProductsFromSupabase(true)).products
            : getDb().products;
          const restored = await restoreStockForOrderOnce({
            order,
            products,
            reason: 'order_cancelled',
            note: `Order ${order.orderNumber} cancelled by admin`,
            actorEmail: req.adminUser?.email || 'admin',
            claimOrderInDb: useSupabase,
          });
          if (!restored.alreadyRestored) {
            updates.push('Stock restored');
          }
        }

        // Cancel linked Shiprocket shipment non-fatally when cancelling order
        if (status === 'Cancelled' && (order.shiprocketOrderId || order.awbCode)) {
          const cancelled = await cancelShiprocketShipmentForOrder({ order });
          if (cancelled.ok && !cancelled.skipped) {
            updates.push('Shiprocket shipment cancelled');
          } else if (!cancelled.ok && cancelled.error) {
            updates.push(`Shiprocket cancel note: ${cancelled.error}`);
          }
        }
      }
    }

    if (trackingNumber !== undefined) {
      const cleanTracking = String(trackingNumber || '').trim().slice(0, 80);
      if (cleanTracking !== order.trackingNumber) {
        order.trackingNumber = cleanTracking;
        updates.push(cleanTracking ? `Tracking updated: ${cleanTracking}` : 'Tracking cleared');
      }
    }

    if (paymentStatus !== undefined) {
      if (!ALLOWED_PAYMENT_STATUSES.includes(paymentStatus)) {
        res.status(400).json({ error: 'Invalid payment status.' });
        return;
      }
      if (paymentStatus !== order.paymentStatus) {
        order.paymentStatus = paymentStatus;
        updates.push(`Payment status marked ${paymentStatus}`);
      }
    }

    if (updates.length > 0 || (typeof note === 'string' && note.trim())) {
      order.timeline.push({
        status: order.status,
        timestamp: new Date().toISOString(),
        note:
          typeof note === 'string' && note.trim()
            ? note.trim().slice(0, 240)
            : updates.join(' · '),
      });
    }

    if (useSupabase) {
      const synced = await syncOrderToSupabase(order);
      if (!synced.ok) {
        res.status(502).json({ error: synced.error || 'Failed to save order update to database.' });
        return;
      }
    } else {
      persistDb(getDb());
    }

    res.json({ order });
  });

  app.post('/api/admin/orders/:id/refund', requireAdmin, async (req: AdminAuthedRequest, res) => {
    const useSupabase = isSupabaseServerConfigured();
    if (!useSupabase && isVercelRuntime()) {
      res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
      return;
    }

    const lookupId = req.params.id;
    const order = useSupabase
      ? (
          await findOrderInSupabase({
            internalOrderId: lookupId,
            orderNumber: lookupId,
          })
        ).order
      : getDb().orders.find(
          (o) => o.id === lookupId || o.orderNumber.toUpperCase() === lookupId.toUpperCase(),
        ) || null;

    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.paymentMethod !== 'Razorpay' || !order.gatewayPaymentId) {
      res.status(400).json({ error: 'Only paid Razorpay orders can be refunded online.' });
      return;
    }

    const alreadyRefunded = Number(order.refundAmount || 0);
    const maxRefundable = Math.max(0, order.totalAmount - alreadyRefunded);
    if (maxRefundable <= 0) {
      res.status(400).json({ error: 'This order is already fully refunded.' });
      return;
    }

    const requestedAmount =
      req.body?.amount !== undefined ? Math.round(Number(req.body.amount)) : maxRefundable;
    if (!Number.isFinite(requestedAmount) || requestedAmount <= 0 || requestedAmount > maxRefundable) {
      res.status(400).json({
        error: `Refund amount must be between ₹1 and ₹${maxRefundable}.`,
      });
      return;
    }

    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 200)
        : 'Admin initiated refund';
    const restock = Boolean(req.body?.restock);

    try {
      const refund = await createRazorpayRefund({
        razorpayPaymentId: order.gatewayPaymentId,
        amountInRupees: requestedAmount,
        reason,
      });

      const nextRefundTotal = alreadyRefunded + refund.amount;
      const isFullRefund = nextRefundTotal >= order.totalAmount;

      order.refundAmount = nextRefundTotal;
      order.refundStatus = isFullRefund ? 'Full' : 'Partial';
      order.paymentStatus = isFullRefund ? 'Refunded' : 'Partially Refunded';
      if (isFullRefund) {
        order.status = 'Refunded';
      }
      order.timeline.push({
        status: order.status,
        timestamp: new Date().toISOString(),
        note: `Refund of ₹${refund.amount} initiated (${refund.refundId}). Reason: ${reason}`,
      });

      if (isFullRefund && restock && order.stockDeducted) {
        const products = useSupabase
          ? (await fetchProductsFromSupabase(true)).products
          : getDb().products;
        await restoreStockForOrderOnce({
          order,
          products,
          reason: 'order_refunded',
          note: `Full refund ${refund.refundId}`,
          actorEmail: req.adminUser?.email || 'admin',
          claimOrderInDb: useSupabase,
        });
      }

      const tx = useSupabase
        ? await findTransactionInSupabase({
            gatewayPaymentId: order.gatewayPaymentId,
            orderId: order.id,
          })
        : getDb().paymentTransactions.find(
            (t) => t.gatewayPaymentId === order.gatewayPaymentId || t.orderId === order.id,
          ) || null;

      if (tx) {
        tx.refundId = refund.refundId;
        tx.refundAmount = nextRefundTotal;
        tx.status = isFullRefund ? 'refunded' : 'partially_refunded';
        tx.updatedAt = new Date().toISOString();
        if (useSupabase) {
          await syncTransactionToSupabase(tx);
        }
      }

      if (useSupabase) {
        await syncRefundToSupabase({
          orderId: order.id,
          paymentTransactionId: tx?.id || null,
          gatewayRefundId: refund.refundId,
          gatewayPaymentId: order.gatewayPaymentId,
          amount: refund.amount,
          status: refund.status === 'failed' ? 'failed' : 'processed',
          reason,
          initiatedByEmail: req.adminUser?.email || 'admin',
        });
        const synced = await syncOrderToSupabase(order);
        if (!synced.ok) {
          console.error('[Admin Refund] Failed to sync updated order:', synced.error);
        }
      } else {
        persistDb(getDb());
      }

      res.json({ order, refund });
    } catch (err) {
      if (err instanceof RazorpayGatewayError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(500).json({ error: 'Unable to process refund right now.' });
    }
  });

  // -------------------------------------------------------------------------
  // SIMPLE PRODUCTS & STOCK MANAGEMENT (Direct Supabase reads + awaited RPC)
  // -------------------------------------------------------------------------

  app.get('/api/admin/products', requireAdmin, async (_req, res) => {
    const useSupabase = isSupabaseServerConfigured();
    if (useSupabase) {
      const fetched = await fetchProductsFromSupabase(true);
      if (!fetched.ok) {
        res.status(502).json({ error: fetched.error || 'Failed to load products from database.' });
        return;
      }
      res.json({ products: fetched.products });
      return;
    }
    if (isVercelRuntime()) {
      res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
      return;
    }
    res.json({ products: getDb().products });
  });

  app.patch('/api/admin/products/:id', requireAdmin, async (req: AdminAuthedRequest, res) => {
    const useSupabase = isSupabaseServerConfigured();
    if (!useSupabase && isVercelRuntime()) {
      res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
      return;
    }

    const product = useSupabase
      ? (await fetchProductByKeyFromSupabase(req.params.id, true)).product
      : getDb().products.find((p) => p.id === req.params.id || p.slug === req.params.id) || null;

    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const { price, compareAtPrice, stock, status } = req.body || {};

    if (price !== undefined) {
      const numPrice = Math.round(Number(price));
      if (!Number.isFinite(numPrice) || numPrice < 1) {
        res.status(400).json({ error: 'Price must be at least ₹1.' });
        return;
      }
      product.price = numPrice;
    }

    if (compareAtPrice !== undefined) {
      const numCompare = Math.round(Number(compareAtPrice));
      if (!Number.isFinite(numCompare) || numCompare < 0) {
        res.status(400).json({ error: 'Compare-at price must be 0 or greater.' });
        return;
      }
      product.compareAtPrice = numCompare;
    }

    if (stock !== undefined) {
      const nextStock = Math.floor(Number(stock));
      if (!Number.isFinite(nextStock) || nextStock < 0) {
        res.status(400).json({ error: 'Stock cannot be negative.' });
        return;
      }
      const delta = nextStock - product.stock;
      if (delta !== 0) {
        const prevStock = product.stock;
        if (useSupabase) {
          const rpc = await adjustProductStockInSupabase({
            productId: product.id,
            delta,
            reason: delta > 0 ? 'restock' : 'manual_adjustment',
            referenceId: `adj-${crypto.randomUUID().slice(0, 6)}`,
            note: 'Updated from admin panel',
            actorEmail: req.adminUser?.email || 'admin',
          });
          if (!rpc.ok) {
            res.status(502).json({ error: rpc.error || 'Failed to update stock in Supabase.' });
            return;
          }
          product.stock = typeof rpc.newStock === 'number' ? rpc.newStock : nextStock;
        } else {
          product.stock = nextStock;
          logInventoryChange(getDb(), {
            product,
            changeQty: product.stock - prevStock,
            previousStock: prevStock,
            newStock: product.stock,
            reason: delta > 0 ? 'restock' : 'manual_adjustment',
            note: 'Updated from admin panel',
            actorEmail: req.adminUser?.email || 'admin',
          });
        }
      }
    }

    if (status !== undefined) {
      if (status !== 'published' && status !== 'draft' && status !== 'archived') {
        res.status(400).json({ error: 'Invalid product status.' });
        return;
      }
      product.status = status;
    }

    if (useSupabase) {
      const ok = await syncProductToSupabase(product);
      if (!ok) {
        res.status(502).json({ error: 'Failed to save product updates to Supabase.' });
        return;
      }
    } else {
      persistDb(getDb());
    }

    res.json({ product });
  });

  // -------------------------------------------------------------------------
  // SHIPROCKET SHIPPING & FULFILLMENT (Protected Admin APIs)
  // -------------------------------------------------------------------------

  async function findAdminOrder(lookupId: string, useSupabase: boolean) {
    return useSupabase
      ? (
          await findOrderInSupabase({
            internalOrderId: lookupId,
            orderNumber: lookupId,
          })
        ).order
      : getDb().orders.find(
          (o) => o.id === lookupId || o.orderNumber.toUpperCase() === lookupId.toUpperCase(),
        ) || null;
  }

  async function persistAdminOrder(
    order: NonNullable<Awaited<ReturnType<typeof findAdminOrder>>>,
    useSupabase: boolean,
  ): Promise<{ ok: boolean; error?: string }> {
    if (useSupabase) {
      return syncOrderToSupabase(order);
    }
    persistDb(getDb());
    return { ok: true };
  }

  app.get('/api/admin/shiprocket/status', requireAdmin, (_req, res) => {
    const cfg = getShiprocketConfig();
    res.json({
      configured: cfg.configured,
      pickupLocation: cfg.pickupLocation,
      pickupPincode: cfg.pickupPincode,
      autoCreate: cfg.autoCreate,
    });
  });

  app.get('/api/admin/orders/:id/shiprocket/couriers', requireAdmin, async (req, res) => {
    const useSupabase = isSupabaseServerConfigured();
    if (!useSupabase && isVercelRuntime()) {
      res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
      return;
    }
    const order = await findAdminOrder(req.params.id, useSupabase);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    try {
      const cfg = getShiprocketConfig();
      const pkg = estimateOrderPackage(order);
      const serviceability = await checkCourierServiceability({
        pickupPostcode: cfg.pickupPincode,
        deliveryPostcode: order.shippingAddress.pinCode,
        weightKg: pkg.weightKg,
        cod: order.paymentMethod === 'Cash on Delivery',
        declaredValue: order.totalAmount,
      });
      res.json({ package: pkg, ...serviceability });
    } catch (err) {
      if (err instanceof ShiprocketError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(502).json({ error: 'Unable to fetch Shiprocket courier rates.' });
    }
  });

  app.post('/api/admin/orders/:id/shiprocket/create', requireAdmin, async (req, res) => {
    const useSupabase = isSupabaseServerConfigured();
    if (!useSupabase && isVercelRuntime()) {
      res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
      return;
    }
    const order = await findAdminOrder(req.params.id, useSupabase);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    const result = await ensureShiprocketShipmentForOrder({
      order,
      requireAutoCreateEnabled: false,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error || 'Could not create Shiprocket shipment.', order: result.order });
      return;
    }
    res.json({
      order: result.order,
      duplicate: Boolean(result.duplicate),
    });
  });

  app.post('/api/admin/orders/:id/shiprocket/assign-awb', requireAdmin, async (req, res) => {
    const useSupabase = isSupabaseServerConfigured();
    if (!useSupabase && isVercelRuntime()) {
      res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
      return;
    }
    const order = await findAdminOrder(req.params.id, useSupabase);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (!order.shiprocketShipmentId) {
      res.status(400).json({ error: 'Create a Shiprocket shipment before assigning an AWB.' });
      return;
    }

    try {
      const courierId =
        req.body?.courierId !== undefined && req.body?.courierId !== null && String(req.body.courierId).trim()
          ? req.body.courierId
          : undefined;
      const assigned = await assignShiprocketAwb({
        shipmentId: order.shiprocketShipmentId,
        courierId,
      });

      order.awbCode = assigned.awbCode;
      order.trackingNumber = assigned.awbCode;
      order.courierCompanyId = assigned.courierCompanyId || order.courierCompanyId || null;
      order.courierName = assigned.courierName || order.courierName || null;
      order.trackingUrl = assigned.trackingUrl;
      order.shipmentStatus = 'AWB ASSIGNED';
      if (order.status === 'Confirmed') {
        order.status = 'Shipped';
      }
      order.timeline.push({
        status: order.status,
        timestamp: new Date().toISOString(),
        note: `AWB assigned (${assigned.awbCode})${assigned.courierName ? ` via ${assigned.courierName}` : ''}.`,
      });

      const saved = await persistAdminOrder(order, useSupabase);
      if (!saved.ok) {
        res.status(502).json({ error: saved.error || 'AWB assigned in Shiprocket, but failed to save to database.' });
        return;
      }
      res.json({ order, assigned });
    } catch (err) {
      if (err instanceof ShiprocketError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(502).json({ error: 'Unable to assign AWB right now.' });
    }
  });

  app.post('/api/admin/orders/:id/shiprocket/label', requireAdmin, async (req, res) => {
    const useSupabase = isSupabaseServerConfigured();
    if (!useSupabase && isVercelRuntime()) {
      res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
      return;
    }
    const order = await findAdminOrder(req.params.id, useSupabase);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (!order.shiprocketShipmentId) {
      res.status(400).json({ error: 'Create a Shiprocket shipment before generating a shipping label.' });
      return;
    }

    try {
      const generated = await generateShiprocketLabel([order.shiprocketShipmentId]);
      order.labelUrl = generated.labelUrl;
      order.timeline.push({
        status: order.status,
        timestamp: new Date().toISOString(),
        note: 'Shiprocket shipping label generated.',
      });

      const saved = await persistAdminOrder(order, useSupabase);
      if (!saved.ok) {
        res.status(502).json({ error: saved.error || 'Label generated, but failed to save URL to database.' });
        return;
      }
      res.json({ order, labelUrl: generated.labelUrl });
    } catch (err) {
      if (err instanceof ShiprocketError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(502).json({ error: 'Unable to generate shipping label right now.' });
    }
  });

  app.post('/api/admin/orders/:id/shiprocket/pickup', requireAdmin, async (req, res) => {
    const useSupabase = isSupabaseServerConfigured();
    if (!useSupabase && isVercelRuntime()) {
      res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
      return;
    }
    const order = await findAdminOrder(req.params.id, useSupabase);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (!order.shiprocketShipmentId) {
      res.status(400).json({ error: 'Create a Shiprocket shipment before scheduling pickup.' });
      return;
    }

    try {
      const pickup = await scheduleShiprocketPickup([order.shiprocketShipmentId]);
      order.pickupScheduledAt = pickup.pickupScheduledDate || new Date().toISOString();
      order.shipmentStatus = 'PICKUP SCHEDULED';
      order.timeline.push({
        status: order.status,
        timestamp: new Date().toISOString(),
        note: `Courier pickup scheduled${pickup.pickupTokenNumber ? ` (Token ${pickup.pickupTokenNumber})` : ''}.`,
      });

      const saved = await persistAdminOrder(order, useSupabase);
      if (!saved.ok) {
        res.status(502).json({ error: saved.error || 'Pickup scheduled, but failed to save status to database.' });
        return;
      }
      res.json({ order, pickup });
    } catch (err) {
      if (err instanceof ShiprocketError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(502).json({ error: 'Unable to schedule Shiprocket pickup right now.' });
    }
  });

  app.get('/api/admin/orders/:id/shiprocket/track', requireAdmin, async (req, res) => {
    const useSupabase = isSupabaseServerConfigured();
    if (!useSupabase && isVercelRuntime()) {
      res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
      return;
    }
    const order = await findAdminOrder(req.params.id, useSupabase);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (!order.awbCode && !order.shiprocketShipmentId) {
      res.status(400).json({ error: 'No Shiprocket shipment or AWB is linked to this order yet.' });
      return;
    }

    try {
      const tracking = order.awbCode
        ? await trackShiprocketByAwb(order.awbCode)
        : await trackShiprocketByShipmentId(order.shiprocketShipmentId!);

      let changed = false;
      if (tracking.currentStatus && tracking.currentStatus !== order.shipmentStatus) {
        order.shipmentStatus = tracking.currentStatus;
        changed = true;
      }
      if (tracking.awbCode && tracking.awbCode !== order.awbCode) {
        order.awbCode = tracking.awbCode;
        order.trackingNumber = tracking.awbCode;
        changed = true;
      }
      if (tracking.courierName && tracking.courierName !== order.courierName) {
        order.courierName = tracking.courierName;
        changed = true;
      }
      if (tracking.trackingUrl && tracking.trackingUrl !== order.trackingUrl) {
        order.trackingUrl = tracking.trackingUrl;
        changed = true;
      }
      if (changed) {
        await persistAdminOrder(order, useSupabase);
      }

      res.json({ order, tracking });
    } catch (err) {
      if (err instanceof ShiprocketError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      res.status(502).json({ error: 'Unable to fetch live Shiprocket tracking right now.' });
    }
  });

  app.post('/api/admin/orders/:id/shiprocket/cancel', requireAdmin, async (req, res) => {
    const useSupabase = isSupabaseServerConfigured();
    if (!useSupabase && isVercelRuntime()) {
      res.status(503).json({ error: 'Supabase credentials are not configured on Vercel.' });
      return;
    }
    const order = await findAdminOrder(req.params.id, useSupabase);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (!order.shiprocketOrderId && !order.awbCode) {
      res.status(400).json({ error: 'No Shiprocket shipment is linked to this order.' });
      return;
    }

    const cancelled = await cancelShiprocketShipmentForOrder({ order });
    if (!cancelled.ok) {
      res.status(400).json({ error: cancelled.error || 'Could not cancel Shiprocket shipment.', order });
      return;
    }
    res.json({ order, message: cancelled.message || 'Shiprocket shipment cancelled.' });
  });
}
