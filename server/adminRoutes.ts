import crypto from 'node:crypto';
import type { Express, NextFunction, Request, Response } from 'express';
import {
  extractBearerToken,
  hashPassword,
  isSafeImageUrl,
  safeEqualStrings,
  signToken,
  verifyPassword,
  verifyToken,
} from './auth.ts';
import {
  buildAdminAnalytics,
  buildAdminCustomers,
  findTransactionByIdentifiers,
  getDb,
  logInventoryChange,
  persistDb,
} from './store.ts';
import { createRazorpayRefund, RazorpayGatewayError } from './razorpay.ts';
import {
  deleteCategoryFromSupabase,
  deleteCouponFromSupabase,
  deleteProductFromSupabase,
  deleteShippingZoneFromSupabase,
  syncCategoryToSupabase,
  syncCouponToSupabase,
  syncGstSettingsToSupabase,
  syncOrderToSupabase,
  syncProductToSupabase,
  syncRefundToSupabase,
  syncShippingZoneToSupabase,
  syncTransactionToSupabase,
  verifySupabaseJwt,
} from './supabase.ts';
import { uploadProductImage } from './uploads.ts';
import type {
  Category,
  Coupon,
  OrderNote,
  OrderStatus,
  Product,
  ShippingMethod,
  ShippingZone,
  UserRole,
} from '../src/types.ts';

export interface AdminRequest extends Request {
  adminActor?: {
    id: string;
    email: string;
    role: UserRole;
  };
}

const VALID_ORDER_STATUSES: OrderStatus[] = [
  'Pending Payment',
  'Confirmed',
  'In Production',
  'Quality Check',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
  'Refunded',
];

async function requireAdmin(req: AdminRequest, res: Response, next: NextFunction) {
  const token = extractBearerToken(req.headers.authorization);
  if (!token) {
    res.status(401).json({ error: 'Admin authentication required.' });
    return;
  }

  const localPayload = verifyToken(token);
  if (localPayload && (localPayload.role === 'admin' || localPayload.role === 'manager')) {
    req.adminActor = {
      id: localPayload.sub,
      email: localPayload.email,
      role: localPayload.role,
    };
    next();
    return;
  }

  const supaUser = await verifySupabaseJwt(token);
  if (supaUser && (supaUser.role === 'admin' || supaUser.role === 'manager')) {
    req.adminActor = {
      id: supaUser.id,
      email: supaUser.email,
      role: supaUser.role,
    };
    next();
    return;
  }

  res.status(403).json({ error: 'Administrator or Store Manager access required.' });
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function registerAdminRoutes(app: Express): void {
  // =========================================================================
  // ADMIN AUTHENTICATION (ENV PASSCODE / FIRST-RUN CLAIM / ADMIN USER)
  // =========================================================================

  app.get('/api/admin/auth/status', (_req, res) => {
    const db = getDb();
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    const configuredViaEnv = Boolean(envPasscode);
    const claimed = Boolean(db.adminCredentialHash);
    res.json({
      configuredViaEnv,
      claimed,
      needsFirstRunSetup: !configuredViaEnv && !claimed,
    });
  });

  app.post('/api/admin/auth/claim', (req, res) => {
    const db = getDb();
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode) {
      res.status(403).json({ error: 'Admin passcode is managed via server environment variables.' });
      return;
    }
    if (db.adminCredentialHash) {
      res.status(409).json({ error: 'Admin password has already been claimed. Please sign in.' });
      return;
    }
    const { password, email } = req.body || {};
    if (typeof password !== 'string' || password.trim().length < 8) {
      res.status(400).json({ error: 'Choose an admin password of at least 8 characters.' });
      return;
    }
    db.adminCredentialHash = hashPassword(password.trim());
    persistDb(db);

    const adminEmail =
      typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
        ? email.trim().toLowerCase()
        : 'admin@ekagra.in';

    const token = signToken({ sub: 'admin-studio', email: adminEmail, role: 'admin' });
    res.status(201).json({
      token,
      actor: { id: 'admin-studio', email: adminEmail, role: 'admin' },
    });
  });

  app.post('/api/admin/auth/login', (req, res) => {
    const db = getDb();
    const { password, email } = req.body || {};
    if (typeof password !== 'string' || !password.trim()) {
      res.status(400).json({ error: 'Please enter the admin password.' });
      return;
    }

    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode) {
      if (safeEqualStrings(password.trim(), envPasscode)) {
        const token = signToken({ sub: 'admin-studio', email: 'admin@ekagra.in', role: 'admin' });
        res.json({ token, actor: { id: 'admin-studio', email: 'admin@ekagra.in', role: 'admin' } });
        return;
      }
    } else if (db.adminCredentialHash && verifyPassword(password.trim(), db.adminCredentialHash)) {
      const token = signToken({ sub: 'admin-studio', email: 'admin@ekagra.in', role: 'admin' });
      res.json({ token, actor: { id: 'admin-studio', email: 'admin@ekagra.in', role: 'admin' } });
      return;
    }

    // Also allow registered admin/manager user login
    if (typeof email === 'string' && email.trim()) {
      const cleanEmail = email.trim().toLowerCase();
      const user = db.users.find(
        (u) => u.email === cleanEmail && (u.role === 'admin' || u.role === 'manager'),
      );
      if (user && verifyPassword(password, user.passwordHash)) {
        const token = signToken({ sub: user.id, email: user.email, role: user.role });
        res.json({ token, actor: { id: user.id, email: user.email, role: user.role } });
        return;
      }
    }

    res.status(401).json({ error: 'Invalid admin credentials.' });
  });

  // =========================================================================
  // ANALYTICS & OVERVIEW
  // =========================================================================

  app.get('/api/admin/analytics', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ analytics: buildAdminAnalytics(db) });
  });

  // =========================================================================
  // IMAGE UPLOAD (LOCAL CONFINED UPLOADS)
  // =========================================================================

  app.post('/api/admin/upload-image', requireAdmin, async (req, res) => {
    try {
      const { dataUrl, fileName } = req.body || {};
      if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
        res.status(400).json({ error: 'Please provide a valid image file.' });
        return;
      }
      const url = await uploadProductImage(dataUrl, typeof fileName === 'string' ? fileName : 'product');
      res.status(201).json({ url });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Image upload failed.' });
    }
  });

  // =========================================================================
  // CATEGORIES CRUD
  // =========================================================================

  app.get('/api/admin/categories', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ categories: [...db.categories].sort((a, b) => a.displayOrder - b.displayOrder) });
  });

  app.post('/api/admin/categories', requireAdmin, (req, res) => {
    const db = getDb();
    const { name, slug, tagline, description, imageUrl, displayOrder } = req.body || {};
    if (typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Category name is required.' });
      return;
    }
    const cleanSlug = slugify(typeof slug === 'string' && slug.trim() ? slug : name);
    if (!cleanSlug) {
      res.status(400).json({ error: 'Invalid category slug.' });
      return;
    }
    if (db.categories.some((c) => c.slug === cleanSlug)) {
      res.status(409).json({ error: `Category slug "${cleanSlug}" already exists.` });
      return;
    }
    const category: Category = {
      id: `cat-${crypto.randomUUID().slice(0, 8)}`,
      slug: cleanSlug,
      name: name.trim().slice(0, 80),
      tagline: typeof tagline === 'string' ? tagline.trim().slice(0, 160) : '',
      description: typeof description === 'string' ? description.trim().slice(0, 500) : '',
      imageUrl: typeof imageUrl === 'string' && isSafeImageUrl(imageUrl) ? imageUrl.trim() : undefined,
      displayOrder: Number.isFinite(Number(displayOrder)) ? Number(displayOrder) : db.categories.length + 1,
    };
    db.categories.push(category);
    persistDb(db);
    void syncCategoryToSupabase(category);
    res.status(201).json({ category });
  });

  app.put('/api/admin/categories/:id', requireAdmin, (req, res) => {
    const db = getDb();
    const cat = db.categories.find((c) => c.id === req.params.id);
    if (!cat) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    const { name, slug, tagline, description, imageUrl, displayOrder } = req.body || {};
    if (typeof name === 'string' && name.trim().length >= 2) cat.name = name.trim().slice(0, 80);
    if (typeof slug === 'string' && slug.trim()) {
      const nextSlug = slugify(slug);
      if (nextSlug && !db.categories.some((c) => c.id !== cat.id && c.slug === nextSlug)) {
        const oldSlug = cat.slug;
        cat.slug = nextSlug;
        for (const p of db.products) {
          if (p.categorySlug === oldSlug) {
            p.categorySlug = nextSlug;
            p.categoryName = cat.name;
            void syncProductToSupabase(p);
          }
        }
      }
    }
    if (typeof tagline === 'string') cat.tagline = tagline.trim().slice(0, 160);
    if (typeof description === 'string') cat.description = description.trim().slice(0, 500);
    if (typeof imageUrl === 'string') {
      cat.imageUrl = imageUrl.trim() && isSafeImageUrl(imageUrl) ? imageUrl.trim() : undefined;
    }
    if (Number.isFinite(Number(displayOrder))) cat.displayOrder = Number(displayOrder);
    persistDb(db);
    void syncCategoryToSupabase(cat);
    res.json({ category: cat });
  });

  app.delete('/api/admin/categories/:id', requireAdmin, (req, res) => {
    const db = getDb();
    const idx = db.categories.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    const cat = db.categories[idx];
    const inUse = db.products.some((p) => p.categorySlug === cat.slug);
    if (inUse) {
      res.status(409).json({ error: 'Reassign or delete products in this category before removing it.' });
      return;
    }
    db.categories.splice(idx, 1);
    persistDb(db);
    void deleteCategoryFromSupabase(cat.id);
    res.json({ deleted: true });
  });

  // =========================================================================
  // PRODUCTS & INVENTORY CRUD
  // =========================================================================

  app.get('/api/admin/products', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ products: db.products });
  });

  app.post('/api/admin/products', requireAdmin, async (req: AdminRequest, res) => {
    const db = getDb();
    const body = req.body || {};
    if (typeof body.name !== 'string' || body.name.trim().length < 2) {
      res.status(400).json({ error: 'Product name is required.' });
      return;
    }
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0) {
      res.status(400).json({ error: 'Enter a valid non-negative product price.' });
      return;
    }
    const sku = String(body.sku || `EKG-${crypto.randomBytes(3).toString('hex').toUpperCase()}`)
      .trim()
      .toUpperCase()
      .slice(0, 40);
    if (db.products.some((p) => p.sku.toUpperCase() === sku)) {
      res.status(409).json({ error: `SKU "${sku}" is already assigned to another product.` });
      return;
    }

    const baseSlug = slugify(typeof body.slug === 'string' && body.slug.trim() ? body.slug : body.name);
    const slug = db.products.some((p) => p.slug === baseSlug)
      ? `${baseSlug}-${crypto.randomBytes(2).toString('hex')}`
      : baseSlug || `prod-${crypto.randomBytes(3).toString('hex')}`;

    const cat = db.categories.find((c) => c.slug === body.categorySlug) || db.categories[0];
    const rawImages = Array.isArray(body.images)
      ? body.images.filter((u: unknown) => typeof u === 'string' && isSafeImageUrl(u))
      : [];

    const stock = Math.max(0, Math.floor(Number(body.stock) || 0));
    const product: Product = {
      id: `prod-${crypto.randomUUID().slice(0, 8)}`,
      slug,
      sku,
      name: body.name.trim().slice(0, 140),
      categorySlug: cat?.slug || 'devotional-2027',
      categoryName: cat?.name || String(body.categoryName || '2027 Editions'),
      shortDescription: String(body.shortDescription || '').trim().slice(0, 260),
      description: String(body.description || body.shortDescription || '').trim().slice(0, 3000),
      price: Math.round(price),
      compareAtPrice: Math.max(0, Math.round(Number(body.compareAtPrice) || 0)),
      dimensions: String(body.dimensions || 'Width 48 cm · Length 73 cm').trim().slice(0, 80),
      sizes:
        Array.isArray(body.sizes) && body.sizes.length > 0
          ? body.sizes.map((s: unknown) => String(s).trim()).filter(Boolean)
          : ['48 × 73 cm Wall Edition'],
      paperQualities:
        Array.isArray(body.paperQualities) && body.paperQualities.length > 0
          ? body.paperQualities.map((s: unknown) => String(s).trim()).filter(Boolean)
          : ['Heavy Glossy Paper (14 Pages Front & Back)'],
      pageCount: Math.max(1, Math.floor(Number(body.pageCount) || 14)),
      designs:
        Array.isArray(body.designs) && body.designs.length > 0
          ? body.designs
              .filter((d: unknown) => d && typeof d === 'object')
              .map((d: { name?: unknown; hex?: unknown }) => ({
                name: String(d.name || 'Standard').slice(0, 50),
                hex: String(d.hex || '#1E3A8A').slice(0, 16),
              }))
          : [{ name: 'Standard Edition', hex: '#1E3A8A' }],
      images: rawImages,
      hsnCode: String(body.hsnCode || db.gstSettings.defaultHsnCode || '4910').trim().slice(0, 12),
      gstRate: Number.isFinite(Number(body.gstRate))
        ? Math.max(0, Math.min(28, Number(body.gstRate)))
        : db.gstSettings.defaultGstRate,
      rating: 5.0,
      reviewCount: 0,
      stock,
      lowStockThreshold: Math.max(0, Math.floor(Number(body.lowStockThreshold) || 15)),
      status: body.status === 'draft' || body.status === 'archived' ? body.status : 'published',
      isFeatured: Boolean(body.isFeatured),
      isBestSeller: Boolean(body.isBestSeller),
      isNewArrival: body.isNewArrival !== false,
      isSeasonalOffer: Boolean(body.isSeasonalOffer),
      deliveryDaysMin: Math.max(1, Math.floor(Number(body.deliveryDaysMin) || 5)),
      deliveryDaysMax: Math.max(1, Math.floor(Number(body.deliveryDaysMax) || 10)),
      createdAt: new Date().toISOString(),
    };

    db.products.unshift(product);
    if (stock > 0) {
      logInventoryChange(db, {
        product,
        changeQty: stock,
        previousStock: 0,
        newStock: stock,
        reason: 'restock',
        note: 'Initial stock on product creation',
        actorEmail: req.adminActor?.email,
      });
    }
    persistDb(db);
    void syncProductToSupabase(product);
    res.status(201).json({ product });
  });

  app.put('/api/admin/products/:id', requireAdmin, async (req: AdminRequest, res) => {
    const db = getDb();
    const product = db.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    const body = req.body || {};
    if (typeof body.name === 'string' && body.name.trim().length >= 2) {
      product.name = body.name.trim().slice(0, 140);
    }
    if (typeof body.sku === 'string' && body.sku.trim()) {
      const nextSku = body.sku.trim().toUpperCase().slice(0, 40);
      if (db.products.some((p) => p.id !== product.id && p.sku.toUpperCase() === nextSku)) {
        res.status(409).json({ error: `SKU "${nextSku}" is already in use.` });
        return;
      }
      product.sku = nextSku;
    }
    if (typeof body.categorySlug === 'string') {
      const cat = db.categories.find((c) => c.slug === body.categorySlug);
      if (cat) {
        product.categorySlug = cat.slug;
        product.categoryName = cat.name;
      }
    }
    if (typeof body.shortDescription === 'string') product.shortDescription = body.shortDescription.trim().slice(0, 260);
    if (typeof body.description === 'string') product.description = body.description.trim().slice(0, 3000);
    if (Number.isFinite(Number(body.price)) && Number(body.price) >= 0) product.price = Math.round(Number(body.price));
    if (Number.isFinite(Number(body.compareAtPrice)) && Number(body.compareAtPrice) >= 0) {
      product.compareAtPrice = Math.round(Number(body.compareAtPrice));
    }
    if (typeof body.dimensions === 'string') product.dimensions = body.dimensions.trim().slice(0, 80);
    if (Array.isArray(body.sizes)) {
      const cleaned = body.sizes.map((s: unknown) => String(s).trim()).filter(Boolean);
      if (cleaned.length > 0) product.sizes = cleaned;
    }
    if (Array.isArray(body.paperQualities)) {
      const cleaned = body.paperQualities.map((s: unknown) => String(s).trim()).filter(Boolean);
      if (cleaned.length > 0) product.paperQualities = cleaned;
    }
    if (Number.isFinite(Number(body.pageCount)) && Number(body.pageCount) > 0) {
      product.pageCount = Math.floor(Number(body.pageCount));
    }
    if (Array.isArray(body.images)) {
      product.images = body.images.filter((u: unknown) => typeof u === 'string' && isSafeImageUrl(u));
    }
    if (typeof body.hsnCode === 'string') product.hsnCode = body.hsnCode.trim().slice(0, 12);
    if (Number.isFinite(Number(body.gstRate))) {
      product.gstRate = Math.max(0, Math.min(28, Number(body.gstRate)));
    }
    if (Number.isFinite(Number(body.lowStockThreshold)) && Number(body.lowStockThreshold) >= 0) {
      product.lowStockThreshold = Math.floor(Number(body.lowStockThreshold));
    }
    if (body.status === 'published' || body.status === 'draft' || body.status === 'archived') {
      product.status = body.status;
    }
    if (typeof body.isFeatured === 'boolean') product.isFeatured = body.isFeatured;
    if (typeof body.isBestSeller === 'boolean') product.isBestSeller = body.isBestSeller;
    if (typeof body.isNewArrival === 'boolean') product.isNewArrival = body.isNewArrival;
    if (typeof body.isSeasonalOffer === 'boolean') product.isSeasonalOffer = body.isSeasonalOffer;
    if (Number.isFinite(Number(body.deliveryDaysMin)) && Number(body.deliveryDaysMin) >= 1) {
      product.deliveryDaysMin = Math.floor(Number(body.deliveryDaysMin));
    }
    if (Number.isFinite(Number(body.deliveryDaysMax)) && Number(body.deliveryDaysMax) >= 1) {
      product.deliveryDaysMax = Math.max(product.deliveryDaysMin, Math.floor(Number(body.deliveryDaysMax)));
    }

    if (Number.isFinite(Number(body.stock)) && Number(body.stock) >= 0) {
      const nextStock = Math.floor(Number(body.stock));
      if (nextStock !== product.stock) {
        const prev = product.stock;
        product.stock = nextStock;
        logInventoryChange(db, {
          product,
          changeQty: nextStock - prev,
          previousStock: prev,
          newStock: nextStock,
          reason: 'manual_adjustment',
          note: 'Updated via product editor',
          actorEmail: req.adminActor?.email,
        });
      }
    }

    persistDb(db);
    void syncProductToSupabase(product);
    res.json({ product });
  });

  app.post('/api/admin/products/:id/stock', requireAdmin, (req: AdminRequest, res) => {
    const db = getDb();
    const product = db.products.find((p) => p.id === req.params.id);
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const { delta, setStock, note, reason } = req.body || {};
    const prev = product.stock;
    let next = prev;
    if (Number.isFinite(Number(setStock)) && Number(setStock) >= 0) {
      next = Math.floor(Number(setStock));
    } else if (Number.isFinite(Number(delta))) {
      next = Math.max(0, prev + Math.floor(Number(delta)));
    } else {
      res.status(400).json({ error: 'Provide either a stock delta or target stock quantity.' });
      return;
    }
    product.stock = next;
    const log = logInventoryChange(db, {
      product,
      changeQty: next - prev,
      previousStock: prev,
      newStock: next,
      reason: reason === 'restock' ? 'restock' : 'manual_adjustment',
      note: typeof note === 'string' && note.trim() ? note.trim().slice(0, 200) : 'Manual inventory adjustment',
      actorEmail: req.adminActor?.email,
    });
    persistDb(db);
    void syncProductToSupabase(product);
    res.json({ product, log });
  });

  app.get('/api/admin/inventory-logs', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ logs: db.inventoryLogs });
  });

  app.delete('/api/admin/products/:id', requireAdmin, (req, res) => {
    const db = getDb();
    const idx = db.products.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    const [removed] = db.products.splice(idx, 1);
    persistDb(db);
    void deleteProductFromSupabase(removed.id);
    res.json({ deleted: true });
  });

  // =========================================================================
  // ORDERS MANAGEMENT, NOTES, CANCELLATIONS & REFUNDS
  // =========================================================================

  app.get('/api/admin/orders', requireAdmin, (req, res) => {
    const db = getDb();
    let list = [...db.orders];
    const { status, paymentStatus, search } = req.query;
    if (typeof status === 'string' && status && status !== 'all') {
      list = list.filter((o) => o.status === status);
    }
    if (typeof paymentStatus === 'string' && paymentStatus && paymentStatus !== 'all') {
      list = list.filter((o) => o.paymentStatus === paymentStatus);
    }
    if (typeof search === 'string' && search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerEmail.toLowerCase().includes(q) ||
          o.customerPhone.includes(q) ||
          o.trackingNumber.toLowerCase().includes(q),
      );
    }
    res.json({ orders: list });
  });

  app.patch('/api/admin/orders/:id/status', requireAdmin, (req: AdminRequest, res) => {
    const db = getDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const { status, trackingNumber, note, paymentStatus } = req.body || {};
    if (status && !VALID_ORDER_STATUSES.includes(status)) {
      res.status(400).json({ error: 'Invalid order status.' });
      return;
    }

    const previousStatus = order.status;
    if (status) order.status = status;
    if (typeof trackingNumber === 'string' && trackingNumber.trim()) {
      order.trackingNumber = trackingNumber.trim().slice(0, 60);
    }
    if (
      paymentStatus &&
      ['Pending', 'Paid', 'Pending COD', 'Failed', 'Partially Refunded', 'Refunded'].includes(paymentStatus)
    ) {
      order.paymentStatus = paymentStatus;
    }

    if (
      status === 'Cancelled' &&
      previousStatus !== 'Cancelled' &&
      previousStatus !== 'Refunded' &&
      order.stockDeducted !== false &&
      previousStatus !== 'Pending Payment'
    ) {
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
            note: `Restocked from cancelled order ${order.orderNumber}`,
            actorEmail: req.adminActor?.email,
          });
          void syncProductToSupabase(prod);
        }
      }
      order.stockDeducted = false;
    }

    order.timeline.push({
      status: order.status,
      timestamp: new Date().toISOString(),
      note:
        typeof note === 'string' && note.trim()
          ? note.trim().slice(0, 300)
          : `Order status updated to ${order.status} by ${req.adminActor?.email || 'Admin'}.`,
    });

    persistDb(db);
    void syncOrderToSupabase(order);
    res.json({ order });
  });

  app.post('/api/admin/orders/:id/notes', requireAdmin, (req: AdminRequest, res) => {
    const db = getDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    const { note, isCustomerVisible } = req.body || {};
    if (typeof note !== 'string' || note.trim().length < 2) {
      res.status(400).json({ error: 'Please enter a note.' });
      return;
    }
    if (!Array.isArray(order.notes)) order.notes = [];
    const newNote: OrderNote = {
      id: `note-${crypto.randomUUID().slice(0, 8)}`,
      orderId: order.id,
      authorName: req.adminActor?.email || 'Ekagra Admin',
      authorRole: req.adminActor?.role || 'admin',
      note: note.trim().slice(0, 1000),
      isCustomerVisible: Boolean(isCustomerVisible),
      createdAt: new Date().toISOString(),
    };
    order.notes.unshift(newNote);
    persistDb(db);
    void syncOrderToSupabase(order);
    res.status(201).json({ note: newNote, order });
  });

  app.post('/api/admin/orders/:id/cancel', requireAdmin, (req: AdminRequest, res) => {
    const db = getDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.status === 'Cancelled' || order.status === 'Refunded') {
      res.status(400).json({ error: 'Order is already cancelled or refunded.' });
      return;
    }
    const reason = typeof req.body?.reason === 'string' && req.body.reason.trim()
      ? req.body.reason.trim().slice(0, 240)
      : 'Cancelled by store administrator';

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
            note: `Auto-restock on order cancellation (${reason})`,
            actorEmail: req.adminActor?.email,
          });
          void syncProductToSupabase(prod);
        }
      }
      order.stockDeducted = false;
    }

    order.timeline.push({
      status: 'Cancelled',
      timestamp: new Date().toISOString(),
      note:
        previousStatus !== 'Pending Payment'
          ? `Order cancelled: ${reason}. Inventory restored.`
          : `Unpaid order cancelled: ${reason}.`,
    });

    persistDb(db);
    void syncOrderToSupabase(order);
    res.json({ order });
  });

  app.post('/api/admin/orders/:id/refund', requireAdmin, async (req: AdminRequest, res) => {
    const db = getDb();
    const order = db.orders.find((o) => o.id === req.params.id);
    if (!order) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    if (order.paymentStatus !== 'Paid' && order.paymentStatus !== 'Partially Refunded') {
      res.status(400).json({ error: 'Only paid orders can be refunded.' });
      return;
    }

    const alreadyRefunded = order.refundAmount || 0;
    const maxRefundable = Math.max(0, order.totalAmount - alreadyRefunded);
    if (maxRefundable <= 0) {
      res.status(400).json({ error: 'Order has already been fully refunded.' });
      return;
    }

    const requestedAmount = Number(req.body?.amount);
    const refundAmount = Number.isFinite(requestedAmount) && requestedAmount > 0
      ? Math.min(Math.round(requestedAmount), maxRefundable)
      : maxRefundable;
    const reason =
      typeof req.body?.reason === 'string' && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 240)
        : 'Customer refund recorded';
    const restockItems = req.body?.restockItems !== false;

    const tx = findTransactionByIdentifiers(db, {
      internalOrderId: order.id,
      orderNumber: order.orderNumber,
      gatewayOrderId: order.gatewayOrderId,
      gatewayPaymentId: order.gatewayPaymentId,
    });

    const gatewayPayId = (order.gatewayPaymentId || tx?.gatewayPaymentId || '').trim();
    let refundId = `rfnd_${crypto.randomBytes(6).toString('hex')}`;
    let refundGatewayStatus = 'recorded';

    if (gatewayPayId.startsWith('pay_')) {
      try {
        const gwRefund = await createRazorpayRefund({
          razorpayPaymentId: gatewayPayId,
          amountInRupees: refundAmount,
          reason,
        });
        refundId = gwRefund.refundId;
        refundGatewayStatus = gwRefund.status;
      } catch (err) {
        const status = err instanceof RazorpayGatewayError ? err.statusCode : 502;
        res.status(status).json({
          error: err instanceof Error ? err.message : 'Unable to process Razorpay refund.',
        });
        return;
      }
    }

    const totalRefundedNow = alreadyRefunded + refundAmount;
    const isFullRefund = totalRefundedNow >= order.totalAmount;

    order.refundAmount = totalRefundedNow;
    order.refundStatus = isFullRefund ? 'Full' : 'Partial';
    order.paymentStatus = isFullRefund ? 'Refunded' : 'Partially Refunded';
    if (isFullRefund) {
      const wasCancelled = order.status === 'Cancelled';
      order.status = 'Refunded';
      if (restockItems && !wasCancelled && order.stockDeducted !== false) {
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
              reason: 'order_refunded',
              referenceId: order.orderNumber,
              note: `Restocked on full refund (${refundId})`,
              actorEmail: req.adminActor?.email,
            });
            void syncProductToSupabase(prod);
          }
        }
        order.stockDeducted = false;
      }
    }

    const nowIso = new Date().toISOString();
    order.timeline.push({
      status: isFullRefund ? 'Refunded' : 'Partially Refunded',
      timestamp: nowIso,
      note: `Refund of ₹${refundAmount.toLocaleString('en-IN')} (${refundId}) ${refundGatewayStatus}. Reason: ${reason}`,
    });

    let syncedTx = tx;
    if (syncedTx) {
      syncedTx.refundId = refundId;
      syncedTx.refundAmount = totalRefundedNow;
      syncedTx.status = isFullRefund ? 'refunded' : 'partially_refunded';
      syncedTx.updatedAt = nowIso;
    } else {
      syncedTx = {
        id: `tx-${crypto.randomUUID().slice(0, 8)}`,
        orderId: order.id,
        orderNumber: order.orderNumber,
        gatewayOrderId: order.gatewayOrderId || `ord_${order.orderNumber}`,
        gatewayPaymentId: gatewayPayId || order.paymentReference,
        amount: order.totalAmount,
        currency: 'INR',
        status: isFullRefund ? 'refunded' : 'partially_refunded',
        method: order.paymentMethod,
        refundId,
        refundAmount: totalRefundedNow,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.paymentTransactions.unshift(syncedTx);
    }

    persistDb(db);
    void syncOrderToSupabase(order);
    void syncTransactionToSupabase(syncedTx);
    void syncRefundToSupabase({
      orderId: order.id,
      paymentTransactionId: syncedTx.id,
      gatewayRefundId: refundId,
      gatewayPaymentId: gatewayPayId || order.paymentReference,
      amount: refundAmount,
      status: refundGatewayStatus === 'pending' ? 'pending' : 'processed',
      reason,
      initiatedByEmail: req.adminActor?.email || 'admin',
    });

    res.json({ order, refund: { refundId, amount: refundAmount, status: refundGatewayStatus } });
  });

  // =========================================================================
  // COUPONS CRUD
  // =========================================================================

  app.get('/api/admin/coupons', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ coupons: db.coupons });
  });

  app.post('/api/admin/coupons', requireAdmin, (req, res) => {
    const db = getDb();
    const { code, description, type, value, minOrderAmount, maxDiscount, usageLimit, expiresAt, active } =
      req.body || {};
    if (typeof code !== 'string' || code.trim().length < 3) {
      res.status(400).json({ error: 'Coupon code must be at least 3 characters.' });
      return;
    }
    const cleanCode = code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (db.coupons.some((c) => c.code.toUpperCase() === cleanCode)) {
      res.status(409).json({ error: `Coupon code "${cleanCode}" already exists.` });
      return;
    }
    const numVal = Number(value);
    if (!Number.isFinite(numVal) || numVal <= 0) {
      res.status(400).json({ error: 'Discount value must be greater than zero.' });
      return;
    }
    const coupon: Coupon = {
      id: `cpn-${crypto.randomUUID().slice(0, 8)}`,
      code: cleanCode,
      description: String(description || `${cleanCode} promo discount`).trim().slice(0, 200),
      type: type === 'flat' ? 'flat' : 'percent',
      value: Math.round(numVal),
      minOrderAmount: Math.max(0, Math.round(Number(minOrderAmount) || 0)),
      maxDiscount: Math.max(0, Math.round(Number(maxDiscount) || (type === 'flat' ? numVal : 1000))),
      usageLimit:
        usageLimit === null || usageLimit === '' || usageLimit === undefined
          ? null
          : Math.max(1, Math.floor(Number(usageLimit))),
      active: active !== false,
      usageCount: 0,
      expiresAt: typeof expiresAt === 'string' && expiresAt.trim() ? expiresAt.trim() : '2027-12-31',
    };
    db.coupons.unshift(coupon);
    persistDb(db);
    void syncCouponToSupabase(coupon);
    res.status(201).json({ coupon });
  });

  app.put('/api/admin/coupons/:id', requireAdmin, (req, res) => {
    const db = getDb();
    const coupon = db.coupons.find((c) => c.id === req.params.id);
    if (!coupon) {
      res.status(404).json({ error: 'Coupon not found.' });
      return;
    }
    const body = req.body || {};
    if (typeof body.description === 'string') coupon.description = body.description.trim().slice(0, 200);
    if (body.type === 'percent' || body.type === 'flat') coupon.type = body.type;
    if (Number.isFinite(Number(body.value)) && Number(body.value) > 0) coupon.value = Math.round(Number(body.value));
    if (Number.isFinite(Number(body.minOrderAmount)) && Number(body.minOrderAmount) >= 0) {
      coupon.minOrderAmount = Math.round(Number(body.minOrderAmount));
    }
    if (Number.isFinite(Number(body.maxDiscount)) && Number(body.maxDiscount) >= 0) {
      coupon.maxDiscount = Math.round(Number(body.maxDiscount));
    }
    if (body.usageLimit === null || body.usageLimit === '') {
      coupon.usageLimit = null;
    } else if (Number.isFinite(Number(body.usageLimit)) && Number(body.usageLimit) > 0) {
      coupon.usageLimit = Math.floor(Number(body.usageLimit));
    }
    if (typeof body.active === 'boolean') coupon.active = body.active;
    if (typeof body.expiresAt === 'string') coupon.expiresAt = body.expiresAt.trim();
    persistDb(db);
    void syncCouponToSupabase(coupon);
    res.json({ coupon });
  });

  app.delete('/api/admin/coupons/:id', requireAdmin, (req, res) => {
    const db = getDb();
    const idx = db.coupons.findIndex((c) => c.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Coupon not found.' });
      return;
    }
    const [removed] = db.coupons.splice(idx, 1);
    persistDb(db);
    void deleteCouponFromSupabase(removed.id);
    res.json({ deleted: true });
  });

  // =========================================================================
  // SHIPPING ZONES & METHODS CRUD
  // =========================================================================

  app.get('/api/admin/shipping-zones', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ zones: [...db.shippingZones].sort((a, b) => a.priority - b.priority) });
  });

  app.post('/api/admin/shipping-zones', requireAdmin, (req, res) => {
    const db = getDb();
    const { name, states, pinPrefixes, isDefault, priority, active, methods } = req.body || {};
    if (typeof name !== 'string' || name.trim().length < 2) {
      res.status(400).json({ error: 'Zone name is required.' });
      return;
    }
    const zoneId = `zone-${crypto.randomUUID().slice(0, 8)}`;
    const parsedMethods: ShippingMethod[] = Array.isArray(methods)
      ? methods.map((m: Partial<ShippingMethod>) => ({
          id: m.id || `meth-${crypto.randomUUID().slice(0, 8)}`,
          zoneId,
          name: String(m.name || 'Standard Courier').trim().slice(0, 80),
          description: String(m.description || '').trim().slice(0, 160),
          methodType:
            m.methodType === 'free_shipping' || m.methodType === 'express' ? m.methodType : 'flat_rate',
          rate: Math.max(0, Math.round(Number(m.rate) || 0)),
          freeShippingMinOrder:
            m.freeShippingMinOrder === null || m.freeShippingMinOrder === undefined
              ? null
              : Math.max(0, Math.round(Number(m.freeShippingMinOrder))),
          codEnabled: m.codEnabled !== false,
          codFee: Math.max(0, Math.round(Number(m.codFee) || 0)),
          estimatedDaysMin: Math.max(1, Math.floor(Number(m.estimatedDaysMin) || 3)),
          estimatedDaysMax: Math.max(1, Math.floor(Number(m.estimatedDaysMax) || 6)),
          active: m.active !== false,
        }))
      : [];

    const zone: ShippingZone = {
      id: zoneId,
      name: name.trim().slice(0, 80),
      states: Array.isArray(states) ? states.map((s: unknown) => String(s).trim()).filter(Boolean) : [],
      pinPrefixes: Array.isArray(pinPrefixes)
        ? pinPrefixes.map((p: unknown) => String(p).trim()).filter(Boolean)
        : [],
      isDefault: Boolean(isDefault),
      priority: Number.isFinite(Number(priority)) ? Number(priority) : 10,
      active: active !== false,
      methods: parsedMethods,
    };

    if (zone.isDefault) {
      for (const z of db.shippingZones) z.isDefault = false;
    }

    db.shippingZones.push(zone);
    persistDb(db);
    void syncShippingZoneToSupabase(zone);
    res.status(201).json({ zone });
  });

  app.put('/api/admin/shipping-zones/:id', requireAdmin, (req, res) => {
    const db = getDb();
    const zone = db.shippingZones.find((z) => z.id === req.params.id);
    if (!zone) {
      res.status(404).json({ error: 'Shipping zone not found.' });
      return;
    }
    const { name, states, pinPrefixes, isDefault, priority, active, methods } = req.body || {};
    if (typeof name === 'string' && name.trim().length >= 2) zone.name = name.trim().slice(0, 80);
    if (Array.isArray(states)) zone.states = states.map((s: unknown) => String(s).trim()).filter(Boolean);
    if (Array.isArray(pinPrefixes)) {
      zone.pinPrefixes = pinPrefixes.map((p: unknown) => String(p).trim()).filter(Boolean);
    }
    if (typeof isDefault === 'boolean') {
      if (isDefault) {
        for (const z of db.shippingZones) z.isDefault = false;
      }
      zone.isDefault = isDefault;
    }
    if (Number.isFinite(Number(priority))) zone.priority = Number(priority);
    if (typeof active === 'boolean') zone.active = active;
    if (Array.isArray(methods)) {
      zone.methods = methods.map((m: Partial<ShippingMethod>) => ({
        id: m.id || `meth-${crypto.randomUUID().slice(0, 8)}`,
        zoneId: zone.id,
        name: String(m.name || 'Standard Courier').trim().slice(0, 80),
        description: String(m.description || '').trim().slice(0, 160),
        methodType:
          m.methodType === 'free_shipping' || m.methodType === 'express' ? m.methodType : 'flat_rate',
        rate: Math.max(0, Math.round(Number(m.rate) || 0)),
        freeShippingMinOrder:
          m.freeShippingMinOrder === null || m.freeShippingMinOrder === undefined
            ? null
            : Math.max(0, Math.round(Number(m.freeShippingMinOrder))),
        codEnabled: m.codEnabled !== false,
        codFee: Math.max(0, Math.round(Number(m.codFee) || 0)),
        estimatedDaysMin: Math.max(1, Math.floor(Number(m.estimatedDaysMin) || 3)),
        estimatedDaysMax: Math.max(1, Math.floor(Number(m.estimatedDaysMax) || 6)),
        active: m.active !== false,
      }));
    }
    persistDb(db);
    void syncShippingZoneToSupabase(zone);
    res.json({ zone });
  });

  app.delete('/api/admin/shipping-zones/:id', requireAdmin, (req, res) => {
    const db = getDb();
    if (db.shippingZones.length <= 1) {
      res.status(400).json({ error: 'At least one shipping zone must remain active.' });
      return;
    }
    const idx = db.shippingZones.findIndex((z) => z.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Shipping zone not found.' });
      return;
    }
    const [removed] = db.shippingZones.splice(idx, 1);
    persistDb(db);
    void deleteShippingZoneFromSupabase(removed.id);
    res.json({ deleted: true });
  });

  // =========================================================================
  // GST & TAX SETTINGS (CGST, SGST, IGST)
  // =========================================================================

  app.get('/api/admin/gst-settings', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ gstSettings: db.gstSettings });
  });

  app.put('/api/admin/gst-settings', requireAdmin, (req, res) => {
    const db = getDb();
    const { storeState, storeGstin, legalName, defaultGstRate, defaultHsnCode, pricesIncludeGst, gstEnabled } =
      req.body || {};
    if (typeof storeState === 'string' && storeState.trim()) {
      db.gstSettings.storeState = storeState.trim().slice(0, 60);
    }
    if (typeof storeGstin === 'string') {
      db.gstSettings.storeGstin = storeGstin.trim().toUpperCase().slice(0, 20);
    }
    if (typeof legalName === 'string' && legalName.trim()) {
      db.gstSettings.legalName = legalName.trim().slice(0, 120);
    }
    if (Number.isFinite(Number(defaultGstRate))) {
      db.gstSettings.defaultGstRate = Math.max(0, Math.min(28, Number(defaultGstRate)));
    }
    if (typeof defaultHsnCode === 'string' && defaultHsnCode.trim()) {
      db.gstSettings.defaultHsnCode = defaultHsnCode.trim().slice(0, 12);
    }
    if (typeof pricesIncludeGst === 'boolean') db.gstSettings.pricesIncludeGst = pricesIncludeGst;
    if (typeof gstEnabled === 'boolean') db.gstSettings.gstEnabled = gstEnabled;
    db.gstSettings.updatedAt = new Date().toISOString();
    persistDb(db);
    void syncGstSettingsToSupabase(db.gstSettings);
    res.json({ gstSettings: db.gstSettings });
  });

  // =========================================================================
  // CUSTOMERS, ROLE-BASED ACCESS (RBAC), TRANSACTIONS & INQUIRIES
  // =========================================================================

  app.get('/api/admin/customers', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ customers: buildAdminCustomers(db) });
  });

  app.patch('/api/admin/customers/:id/role', requireAdmin, (req: AdminRequest, res) => {
    if (req.adminActor?.role !== 'admin') {
      res.status(403).json({ error: 'Only full Administrators can modify user roles.' });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === req.params.id);
    if (!user) {
      res.status(404).json({ error: 'Registered customer account not found.' });
      return;
    }
    const role = req.body?.role;
    if (role !== 'customer' && role !== 'manager' && role !== 'admin') {
      res.status(400).json({ error: 'Role must be customer, manager, or admin.' });
      return;
    }
    user.role = role;
    persistDb(db);
    res.json({ customer: { id: user.id, email: user.email, name: user.name, role: user.role } });
  });

  app.get('/api/admin/transactions', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({ transactions: db.paymentTransactions });
  });

  app.get('/api/admin/inquiries', requireAdmin, (_req, res) => {
    const db = getDb();
    res.json({
      contactMessages: db.contactMessages,
      newsletterSubscribers: db.newsletterSubscribers,
    });
  });

  app.patch('/api/admin/inquiries/:id', requireAdmin, (req, res) => {
    const db = getDb();
    const msg = db.contactMessages.find((m) => m.id === req.params.id);
    if (!msg) {
      res.status(404).json({ error: 'Inquiry not found.' });
      return;
    }
    msg.status = req.body?.status === 'resolved' ? 'resolved' : 'new';
    persistDb(db);
    res.json({ inquiry: msg });
  });
}
