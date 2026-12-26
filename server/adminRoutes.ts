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

function requireAdmin(req: AdminAuthedRequest, res: Response, next: NextFunction): void {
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
  // ADMIN AUTHENTICATION (env passcode or one-time claimed password)
  // -------------------------------------------------------------------------

  app.get('/api/admin/auth/status', (_req, res) => {
    const db = getDb();
    const configuredViaEnv = Boolean(getAdminEnvPasscode());
    const claimed = Boolean(db.adminCredentialHash);
    res.json({
      configuredViaEnv,
      claimed,
      needsFirstRunSetup: !configuredViaEnv && !claimed,
    });
  });

  app.post('/api/admin/auth/claim', (req, res) => {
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
    const db = getDb();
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
    } else if (db.adminCredentialHash) {
      authorized = verifyPassword(candidate, db.adminCredentialHash);
    } else {
      res.status(409).json({
        error: 'Admin password has not been set up yet.',
      });
      return;
    }

    if (!authorized) {
      res.status(401).json({ error: 'Incorrect admin password.' });
      return;
    }

    const token = signToken({
      sub: 'admin-owner',
      email: 'admin@ekagra.shop',
      role: 'admin',
    });
    res.json({
      token,
      user: { email: 'admin@ekagra.shop', role: 'admin' },
    });
  });

  // -------------------------------------------------------------------------
  // ORDERS MANAGEMENT
  // -------------------------------------------------------------------------

  app.get('/api/admin/orders', requireAdmin, (_req, res) => {
    const db = getDb();
    const orders = [...db.orders].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const summary = {
      total: orders.length,
      paidOnline: orders.filter((o) => o.paymentMethod === 'Razorpay' && o.paymentStatus === 'Paid').length,
      pendingCod: orders.filter((o) => o.paymentMethod === 'Cash on Delivery' && o.paymentStatus === 'Pending COD' && o.status !== 'Cancelled').length,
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
    const db = getDb();
    const order = db.orders.find(
      (o) => o.id === req.params.id || o.orderNumber.toUpperCase() === req.params.id.toUpperCase(),
    );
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

        // Restore stock once if order is cancelled and stock had been deducted
        if (status === 'Cancelled' && order.stockDeducted) {
          for (const item of order.items) {
            const product = db.products.find((p) => p.id === item.productId);
            if (!product) continue;
            const prevStock = product.stock;
            if (isSupabaseServerConfigured()) {
              const rpc = await adjustProductStockInSupabase({
                productId: product.id,
                delta: item.quantity,
                reason: 'order_cancelled',
                referenceId: order.orderNumber,
                note: `Order ${order.orderNumber} cancelled by admin`,
                actorEmail: req.adminUser?.email || 'admin',
              });
              product.stock = rpc.ok && typeof rpc.newStock === 'number' ? rpc.newStock : prevStock + item.quantity;
            } else {
              product.stock = prevStock + item.quantity;
            }
            logInventoryChange(db, {
              product,
              changeQty: item.quantity,
              previousStock: prevStock,
              newStock: product.stock,
              reason: 'order_cancelled',
              referenceId: order.orderNumber,
              note: `Order ${order.orderNumber} cancelled by admin`,
              actorEmail: req.adminUser?.email || 'admin',
            });
            void syncProductToSupabase(product);
          }
          order.stockDeducted = false;
          updates.push('Stock restored');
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

    persistDb(db);
    if (isSupabaseServerConfigured()) {
      const synced = await syncOrderToSupabase(order);
      if (!synced.ok) {
        console.error('[Admin] Failed to sync updated order to Supabase:', synced.error);
      }
    }

    res.json({ order });
  });

  app.post('/api/admin/orders/:id/refund', requireAdmin, async (req: AdminAuthedRequest, res) => {
    const db = getDb();
    const order = db.orders.find(
      (o) => o.id === req.params.id || o.orderNumber.toUpperCase() === req.params.id.toUpperCase(),
    );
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
        for (const item of order.items) {
          const product = db.products.find((p) => p.id === item.productId);
          if (!product) continue;
          const prevStock = product.stock;
          if (isSupabaseServerConfigured()) {
            const rpc = await adjustProductStockInSupabase({
              productId: product.id,
              delta: item.quantity,
              reason: 'order_refunded',
              referenceId: order.orderNumber,
              note: `Full refund ${refund.refundId}`,
              actorEmail: req.adminUser?.email || 'admin',
            });
            product.stock = rpc.ok && typeof rpc.newStock === 'number' ? rpc.newStock : prevStock + item.quantity;
          } else {
            product.stock = prevStock + item.quantity;
          }
          logInventoryChange(db, {
            product,
            changeQty: item.quantity,
            previousStock: prevStock,
            newStock: product.stock,
            reason: 'order_refunded',
            referenceId: order.orderNumber,
            note: `Full refund ${refund.refundId}`,
            actorEmail: req.adminUser?.email || 'admin',
          });
          void syncProductToSupabase(product);
        }
        order.stockDeducted = false;
      }

      const tx = db.paymentTransactions.find(
        (t) => t.gatewayPaymentId === order.gatewayPaymentId || t.orderId === order.id,
      );
      if (tx) {
        tx.refundId = refund.refundId;
        tx.refundAmount = nextRefundTotal;
        tx.status = isFullRefund ? 'refunded' : 'partially_refunded';
        tx.updatedAt = new Date().toISOString();
        void syncTransactionToSupabase(tx);
      }

      void syncRefundToSupabase({
        orderId: order.id,
        paymentTransactionId: tx?.id || null,
        gatewayRefundId: refund.refundId,
        gatewayPaymentId: order.gatewayPaymentId,
        amount: refund.amount,
        status: refund.status === 'failed' ? 'failed' : 'processed',
        reason,
        initiatedByEmail: req.adminUser?.email || 'admin',
      });

      persistDb(db);
      if (isSupabaseServerConfigured()) {
        await syncOrderToSupabase(order);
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
  // SIMPLE PRODUCTS & STOCK MANAGEMENT
  // -------------------------------------------------------------------------

  app.get('/api/admin/products', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ products: db.products });
  });

  app.patch('/api/admin/products/:id', requireAdmin, async (req: AdminAuthedRequest, res) => {
    const db = getDb();
    const product = db.products.find((p) => p.id === req.params.id || p.slug === req.params.id);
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
        if (isSupabaseServerConfigured()) {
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
        }
        logInventoryChange(db, {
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

    if (status !== undefined) {
      if (status !== 'published' && status !== 'draft' && status !== 'archived') {
        res.status(400).json({ error: 'Invalid product status.' });
        return;
      }
      product.status = status;
    }

    persistDb(db);
    if (isSupabaseServerConfigured()) {
      await syncProductToSupabase(product);
    }

    res.json({ product });
  });
}
