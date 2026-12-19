import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AdminAnalytics,
  AdminCustomerSummary,
  Category,
  ContactMessage,
  Coupon,
  GstBreakdown,
  GstSettings,
  InventoryLog,
  NewsletterSubscriber,
  Order,
  PaymentTransaction,
  Product,
  Review,
  ShippingMethod,
  ShippingZone,
  UserProfile,
} from '../src/types.ts';
import {
  INITIAL_CATEGORIES,
  INITIAL_COUPONS,
  INITIAL_GST_SETTINGS,
  INITIAL_ORDERS,
  INITIAL_PRODUCTS,
  INITIAL_REVIEWS,
  INITIAL_SHIPPING_ZONES,
} from './seed.ts';

export interface StoredUser extends UserProfile {
  passwordHash: string;
}

export interface PasswordResetRecord {
  email: string;
  code: string;
  expiresAt: number;
  used: boolean;
}

export interface WebhookEventRecord {
  eventId: string;
  provider: string;
  eventType: string;
  processedAt: string;
}

export interface StoreDatabase {
  categories: Category[];
  products: Product[];
  reviews: Review[];
  coupons: Coupon[];
  shippingZones: ShippingZone[];
  gstSettings: GstSettings;
  orders: Order[];
  users: StoredUser[];
  inventoryLogs: InventoryLog[];
  paymentTransactions: PaymentTransaction[];
  webhookEvents: WebhookEventRecord[];
  passwordResetTokens: PasswordResetRecord[];
  contactMessages: ContactMessage[];
  newsletterSubscribers: NewsletterSubscriber[];
  adminCredentialHash: string | null;
  orderSequence: number;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_PATH = path.resolve(DATA_DIR, 'kalendaria-db.json');

function createInitialDb(): StoreDatabase {
  return {
    categories: structuredClone(INITIAL_CATEGORIES),
    products: structuredClone(INITIAL_PRODUCTS),
    reviews: structuredClone(INITIAL_REVIEWS),
    coupons: structuredClone(INITIAL_COUPONS),
    shippingZones: structuredClone(INITIAL_SHIPPING_ZONES),
    gstSettings: structuredClone(INITIAL_GST_SETTINGS),
    orders: structuredClone(INITIAL_ORDERS),
    users: [],
    inventoryLogs: [],
    paymentTransactions: [],
    webhookEvents: [],
    passwordResetTokens: [],
    contactMessages: [],
    newsletterSubscribers: [
      { id: 'nl-1', email: 'editorial.reader@example.in', createdAt: '2026-11-10T09:00:00Z' },
    ],
    adminCredentialHash: null,
    orderSequence: 1044,
  };
}

let dbCache: StoreDatabase | null = null;

function hydrateMissingCollections(parsed: Partial<StoreDatabase>): { db: StoreDatabase; mutated: boolean } {
  let mutated = false;
  const fresh = createInitialDb();

  const db: StoreDatabase = {
    categories: Array.isArray(parsed.categories) ? parsed.categories : fresh.categories,
    products: Array.isArray(parsed.products) ? parsed.products : fresh.products,
    reviews: Array.isArray(parsed.reviews) ? parsed.reviews : fresh.reviews,
    coupons: Array.isArray(parsed.coupons) ? parsed.coupons : fresh.coupons,
    shippingZones:
      Array.isArray(parsed.shippingZones) && parsed.shippingZones.length > 0
        ? parsed.shippingZones
        : fresh.shippingZones,
    gstSettings: parsed.gstSettings ? { ...fresh.gstSettings, ...parsed.gstSettings } : fresh.gstSettings,
    orders: Array.isArray(parsed.orders) ? parsed.orders : fresh.orders,
    users: Array.isArray(parsed.users) ? parsed.users : [],
    inventoryLogs: Array.isArray(parsed.inventoryLogs) ? parsed.inventoryLogs : [],
    paymentTransactions: Array.isArray(parsed.paymentTransactions) ? parsed.paymentTransactions : [],
    webhookEvents: Array.isArray(parsed.webhookEvents) ? parsed.webhookEvents : [],
    passwordResetTokens: Array.isArray(parsed.passwordResetTokens) ? parsed.passwordResetTokens : [],
    contactMessages: Array.isArray(parsed.contactMessages) ? parsed.contactMessages : [],
    newsletterSubscribers: Array.isArray(parsed.newsletterSubscribers)
      ? parsed.newsletterSubscribers
      : fresh.newsletterSubscribers,
    adminCredentialHash: typeof parsed.adminCredentialHash === 'string' ? parsed.adminCredentialHash : null,
    orderSequence: typeof parsed.orderSequence === 'number' ? parsed.orderSequence : 1044,
  };

  if (!Array.isArray(parsed.shippingZones) || parsed.shippingZones.length === 0) mutated = true;
  if (!parsed.gstSettings) mutated = true;
  if (!Array.isArray(parsed.inventoryLogs)) mutated = true;
  if (!Array.isArray(parsed.paymentTransactions)) mutated = true;
  if (!Array.isArray(parsed.webhookEvents)) mutated = true;

  // Non-destructive initial catalog hydration ONLY when both categories and products are completely empty
  if (db.categories.length === 0 && db.products.length === 0) {
    db.categories = structuredClone(INITIAL_CATEGORIES);
    db.products = structuredClone(INITIAL_PRODUCTS);
    mutated = true;
  }

  // Upgrade legacy uncustomized seed coupons & shipping zones to match storefront rules
  const hasLegacyCorpCoupon = db.coupons.some((c) => c.code === 'CORP25' && c.usageCount === 0);
  if (hasLegacyCorpCoupon && !db.coupons.some((c) => c.code === 'EKAGRA50')) {
    db.coupons = structuredClone(INITIAL_COUPONS);
    mutated = true;
  }
  if (db.shippingZones.some((z) => z.id === 'zone-mp-local')) {
    db.shippingZones = structuredClone(INITIAL_SHIPPING_ZONES);
    mutated = true;
  }

  return { db, mutated };
}

export function getDb(): StoreDatabase {
  if (dbCache) return dbCache;
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<StoreDatabase>;
      if (parsed && typeof parsed === 'object') {
        const { db, mutated } = hydrateMissingCollections(parsed);
        dbCache = db;
        if (mutated) {
          persistDb(db);
        }
        return dbCache;
      }
    }
  } catch (err) {
    console.error('[Store] Failed to load persisted DB, initializing fresh seed:', err);
  }
  dbCache = createInitialDb();
  persistDb(dbCache);
  return dbCache;
}

export function persistDb(db: StoreDatabase): void {
  dbCache = db;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpPath = path.resolve(
      DATA_DIR,
      `kalendaria-db.${crypto.randomBytes(4).toString('hex')}.tmp`,
    );
    fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpPath, DB_PATH);
  } catch (err) {
    console.error('[Store] Failed to persist DB:', err);
  }
}

export function toPublicUser(user: StoredUser): UserProfile {
  const { passwordHash: _ignored, ...rest } = user;
  return rest;
}

export function findOrderByIdentifiers(
  db: StoreDatabase,
  ids: {
    internalOrderId?: string | null;
    orderNumber?: string | null;
    razorpayOrderId?: string | null;
    razorpayPaymentId?: string | null;
  },
): Order | undefined {
  const internalId = (ids.internalOrderId || '').trim();
  const orderNo = (ids.orderNumber || '').trim().toUpperCase();
  const rzpOrderId = (ids.razorpayOrderId || '').trim();
  const rzpPayId = (ids.razorpayPaymentId || '').trim();

  return db.orders.find(
    (o) =>
      (internalId && o.id === internalId) ||
      (orderNo && o.orderNumber.toUpperCase() === orderNo) ||
      (rzpOrderId && o.razorpayOrderId === rzpOrderId) ||
      (rzpPayId && o.razorpayPaymentId === rzpPayId),
  );
}

export function findTransactionByIdentifiers(
  db: StoreDatabase,
  ids: {
    internalOrderId?: string | null;
    orderNumber?: string | null;
    razorpayOrderId?: string | null;
    razorpayPaymentId?: string | null;
  },
): PaymentTransaction | undefined {
  const internalId = (ids.internalOrderId || '').trim();
  const orderNo = (ids.orderNumber || '').trim().toUpperCase();
  const rzpOrderId = (ids.razorpayOrderId || '').trim();
  const rzpPayId = (ids.razorpayPaymentId || '').trim();

  return db.paymentTransactions.find(
    (t) =>
      (rzpOrderId && t.razorpayOrderId === rzpOrderId) ||
      (internalId && t.orderId === internalId) ||
      (orderNo && t.orderNumber?.toUpperCase() === orderNo) ||
      (rzpPayId && t.razorpayPaymentId === rzpPayId),
  );
}

export function recalculateProductRating(db: StoreDatabase, productId: string): void {
  const product = db.products.find((p) => p.id === productId);
  if (!product) return;
  const approved = db.reviews.filter((r) => r.productId === productId && r.status === 'approved');
  if (approved.length === 0) return;
  const sum = approved.reduce((acc, r) => acc + r.rating, 0);
  product.rating = Number((sum / approved.length).toFixed(1));
  product.reviewCount = approved.length;
}

export function logInventoryChange(
  db: StoreDatabase,
  params: {
    product: Product;
    changeQty: number;
    previousStock: number;
    newStock: number;
    reason: InventoryLog['reason'];
    referenceId?: string;
    note: string;
    actorEmail?: string;
  },
): InventoryLog {
  const entry: InventoryLog = {
    id: `inv-${crypto.randomUUID().slice(0, 8)}`,
    productId: params.product.id,
    sku: params.product.sku,
    productName: params.product.name,
    changeQty: params.changeQty,
    previousStock: params.previousStock,
    newStock: params.newStock,
    reason: params.reason,
    referenceId: params.referenceId,
    note: params.note,
    actorEmail: params.actorEmail || 'system',
    createdAt: new Date().toISOString(),
  };
  db.inventoryLogs.unshift(entry);
  if (db.inventoryLogs.length > 500) {
    db.inventoryLogs = db.inventoryLogs.slice(0, 500);
  }
  return entry;
}

export function resolveShippingZone(
  db: StoreDatabase,
  state?: string,
  pinCode?: string,
): ShippingZone {
  const activeZones = [...db.shippingZones]
    .filter((z) => z.active)
    .sort((a, b) => a.priority - b.priority);

  const cleanPin = String(pinCode || '').trim();
  const cleanState = String(state || '').trim().toLowerCase();

  if (cleanPin.length >= 3) {
    const byPin = activeZones.find((z) =>
      z.pinPrefixes.some((prefix) => prefix && cleanPin.startsWith(prefix.trim())),
    );
    if (byPin) return byPin;
  }

  if (cleanState) {
    const byState = activeZones.find((z) =>
      z.states.some((s) => s.trim().toLowerCase() === cleanState),
    );
    if (byState) return byState;
  }

  return (
    activeZones.find((z) => z.isDefault) ||
    activeZones[0] ||
    INITIAL_SHIPPING_ZONES[INITIAL_SHIPPING_ZONES.length - 1]
  );
}

export function resolveShippingOptionsForDestination(
  db: StoreDatabase,
  params: { state?: string; pinCode?: string; discountedSubtotal: number },
): {
  zone: ShippingZone;
  methods: Array<ShippingMethod & { effectiveRate: number; qualifiesForFreeShipping: boolean }>;
} {
  const zone = resolveShippingZone(db, params.state, params.pinCode);
  const activeMethods = zone.methods.filter((m) => m.active);
  const methods = (activeMethods.length > 0 ? activeMethods : zone.methods).map((m) => {
    const freeMin =
      typeof m.freeShippingMinOrder === 'number' && m.freeShippingMinOrder >= 0
        ? m.freeShippingMinOrder
        : null;
    const qualifies =
      m.methodType === 'free_shipping' ||
      (freeMin !== null && params.discountedSubtotal >= freeMin) ||
      params.discountedSubtotal === 0;
    return {
      ...m,
      effectiveRate: qualifies ? 0 : m.rate,
      qualifiesForFreeShipping: qualifies,
    };
  });
  return { zone, methods };
}

export function calculateGstBreakdown(
  gstSettings: GstSettings,
  discountedSubtotal: number,
  customerState?: string,
  customRate?: number,
): GstBreakdown {
  if (!gstSettings.gstEnabled || discountedSubtotal <= 0) {
    return {
      gstType: 'EXEMPT',
      gstRate: 0,
      taxableAmount: discountedSubtotal,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      gstAmount: 0,
      pricesIncludeGst: gstSettings.pricesIncludeGst,
    };
  }

  const rate = typeof customRate === 'number' && customRate >= 0 ? customRate : gstSettings.defaultGstRate;
  const origin = gstSettings.storeState.trim().toLowerCase();
  const dest = String(customerState || '').trim().toLowerCase();
  const isIntraState = Boolean(dest && origin && dest === origin);

  let taxableAmount = discountedSubtotal;
  let gstAmount = 0;

  if (gstSettings.pricesIncludeGst) {
    gstAmount = Math.round((discountedSubtotal * rate) / (100 + rate));
    taxableAmount = Math.max(0, discountedSubtotal - gstAmount);
  } else {
    gstAmount = Math.round((discountedSubtotal * rate) / 100);
    taxableAmount = discountedSubtotal;
  }

  if (isIntraState) {
    const cgstAmount = Math.floor(gstAmount / 2);
    const sgstAmount = gstAmount - cgstAmount;
    return {
      gstType: 'CGST+SGST',
      gstRate: rate,
      taxableAmount,
      cgstAmount,
      sgstAmount,
      igstAmount: 0,
      gstAmount,
      pricesIncludeGst: gstSettings.pricesIncludeGst,
    };
  }

  return {
    gstType: 'IGST',
    gstRate: rate,
    taxableAmount,
    cgstAmount: 0,
    sgstAmount: 0,
    igstAmount: gstAmount,
    gstAmount,
    pricesIncludeGst: gstSettings.pricesIncludeGst,
  };
}

export function validateCouponForSubtotal(
  db: StoreDatabase,
  code: string,
  subtotal: number,
): { coupon: Coupon; discount: number } {
  const normalized = code.trim().toUpperCase();
  const coupon = db.coupons.find((c) => c.code.toUpperCase() === normalized && c.active);
  if (!coupon) {
    throw new Error('Invalid or inactive coupon code.');
  }
  if (coupon.expiresAt && new Date(`${coupon.expiresAt}T23:59:59Z`).getTime() < Date.now()) {
    throw new Error('This coupon has expired.');
  }
  if (
    typeof coupon.usageLimit === 'number' &&
    coupon.usageLimit > 0 &&
    coupon.usageCount >= coupon.usageLimit
  ) {
    throw new Error(`Coupon ${coupon.code} has reached its maximum usage limit.`);
  }
  if (subtotal < coupon.minOrderAmount) {
    throw new Error(
      `Minimum order of ₹${coupon.minOrderAmount.toLocaleString('en-IN')} required for ${coupon.code}.`,
    );
  }
  const maxCap = coupon.maxDiscount > 0 ? coupon.maxDiscount : subtotal;
  const discount =
    coupon.type === 'percent'
      ? Math.min(Math.round((subtotal * coupon.value) / 100), maxCap, subtotal)
      : Math.min(coupon.value, maxCap, subtotal);
  return { coupon, discount };
}

export function calculateOrderTotals(
  db: StoreDatabase,
  items: { productId: string; quantity: number; customSize?: string; customPaper?: string }[],
  couponCode: string | null | undefined,
  paymentMethod: string,
  options?: {
    shippingState?: string;
    shippingPinCode?: string;
    shippingMethodId?: string;
    validateStock?: boolean;
  },
) {
  let subtotal = 0;
  let weightedGstNumerator = 0;

  for (const item of items) {
    const qty = Math.max(1, Math.min(100, Math.floor(Number(item.quantity) || 1)));
    if (item.productId === 'custom-studio-calendar') {
      let base = 999;
      if (item.customSize?.includes('A3')) base = 1249;
      else if (item.customSize?.includes('Desktop')) base = 849;
      else if (item.customSize?.includes('Square')) base = 1149;
      if (item.customPaper?.includes('350 GSM')) base += 150;
      const lineTotal = base * qty;
      subtotal += lineTotal;
      weightedGstNumerator += lineTotal * db.gstSettings.defaultGstRate;
    } else {
      const product = db.products.find((p) => p.id === item.productId || p.slug === item.productId);
      if (!product) {
        throw new Error(`Product not found: ${item.productId}`);
      }
      if (options?.validateStock && product.stock < qty) {
        throw new Error(
          product.stock === 0
            ? `"${product.name}" is currently out of stock.`
            : `Only ${product.stock} unit(s) left in stock for "${product.name}".`,
        );
      }
      const lineTotal = product.price * qty;
      subtotal += lineTotal;
      const rate = typeof product.gstRate === 'number' ? product.gstRate : db.gstSettings.defaultGstRate;
      weightedGstNumerator += lineTotal * rate;
    }
  }

  let discount = 0;
  let appliedCoupon: Coupon | null = null;
  if (couponCode && couponCode.trim()) {
    try {
      const res = validateCouponForSubtotal(db, couponCode, subtotal);
      appliedCoupon = res.coupon;
      discount = res.discount;
    } catch {
      // Invalid coupons ignored softly unless validated explicitly via /api/coupons/validate
    }
  }

  const discountedSubtotal = Math.max(0, subtotal - discount);

  // Resolve shipping zone & method
  const shippingOptions = resolveShippingOptionsForDestination(db, {
    state: options?.shippingState,
    pinCode: options?.shippingPinCode,
    discountedSubtotal,
  });

  const chosenMethod =
    shippingOptions.methods.find((m) => m.id === options?.shippingMethodId) ||
    shippingOptions.methods[0];

  const shippingFee = chosenMethod ? chosenMethod.effectiveRate : discountedSubtotal >= 999 ? 0 : 79;
  const codFee =
    paymentMethod === 'Cash on Delivery'
      ? chosenMethod?.codEnabled === false
        ? 0
        : (chosenMethod?.codFee ?? 49)
      : 0;

  if (paymentMethod === 'Cash on Delivery' && chosenMethod && !chosenMethod.codEnabled) {
    throw new Error(`Cash on Delivery is not available for ${chosenMethod.name}.`);
  }

  const effectiveGstRate =
    subtotal > 0 ? Number((weightedGstNumerator / subtotal).toFixed(2)) : db.gstSettings.defaultGstRate;

  const gst = calculateGstBreakdown(
    db.gstSettings,
    discountedSubtotal,
    options?.shippingState,
    effectiveGstRate,
  );

  const taxAddition = gst.pricesIncludeGst ? 0 : gst.gstAmount;
  const totalAmount = discountedSubtotal + taxAddition + shippingFee + codFee;

  return {
    subtotal,
    discount,
    discountedSubtotal,
    appliedCoupon,
    shippingZone: shippingOptions.zone,
    shippingMethod: chosenMethod || null,
    availableShippingMethods: shippingOptions.methods,
    shippingFee,
    codFee,
    gst,
    gstAmount: gst.gstAmount,
    totalAmount,
  };
}

export function buildAdminCustomers(db: StoreDatabase): AdminCustomerSummary[] {
  const map = new Map<string, AdminCustomerSummary>();

  for (const u of db.users) {
    map.set(u.email.toLowerCase(), {
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: u.role,
      orderCount: 0,
      totalSpent: 0,
      lastOrderAt: null,
      createdAt: u.createdAt,
    });
  }

  for (const o of db.orders) {
    const key = o.customerEmail.toLowerCase();
    const existing = map.get(key) || {
      id: o.userId || `guest-${key}`,
      name: o.customerName,
      email: o.customerEmail,
      phone: o.customerPhone,
      role: 'customer' as const,
      orderCount: 0,
      totalSpent: 0,
      lastOrderAt: null,
      createdAt: o.createdAt,
    };
    existing.orderCount += 1;
    if (o.status !== 'Cancelled' && o.status !== 'Refunded') {
      existing.totalSpent += Math.max(0, o.totalAmount - (o.refundAmount || 0));
    }
    if (!existing.lastOrderAt || o.createdAt > existing.lastOrderAt) {
      existing.lastOrderAt = o.createdAt;
    }
    map.set(key, existing);
  }

  return Array.from(map.values()).sort((a, b) => b.totalSpent - a.totalSpent);
}

export function buildAdminAnalytics(db: StoreDatabase): AdminAnalytics {
  const validOrders = db.orders.filter((o) => o.status !== 'Cancelled');
  const totalRevenue = validOrders.reduce((acc, o) => acc + o.totalAmount, 0);
  const totalRefunded = db.orders.reduce((acc, o) => acc + (o.refundAmount || 0), 0);
  const netRevenue = Math.max(0, totalRevenue - totalRefunded);
  const totalGstCollected = validOrders.reduce((acc, o) => acc + (o.gstAmount || 0), 0);
  const totalOrders = db.orders.length;
  const paidOrders = db.orders.filter((o) => o.paymentStatus === 'Paid').length;
  const averageOrderValue = validOrders.length > 0 ? Math.round(netRevenue / validOrders.length) : 0;
  const customers = buildAdminCustomers(db);
  const totalCustomers = customers.length;

  const lowStockProducts = db.products
    .filter((p) => p.stock <= (p.lowStockThreshold ?? 20))
    .sort((a, b) => a.stock - b.stock);

  const ordersByStatus: Record<string, number> = {
    'Pending Payment': 0,
    Confirmed: 0,
    'In Production': 0,
    'Quality Check': 0,
    Shipped: 0,
    'Out for Delivery': 0,
    Delivered: 0,
    Cancelled: 0,
    Refunded: 0,
  };
  for (const o of db.orders) {
    ordersByStatus[o.status] = (ordersByStatus[o.status] || 0) + 1;
  }

  // Real monthly sales aggregation over the last 6 months
  const now = new Date();
  const months: { key: string; month: string; revenue: number; orders: number }[] = [];
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });
    months.push({ key, month: label, revenue: 0, orders: 0 });
  }
  for (const o of validOrders) {
    const k = o.createdAt.slice(0, 7);
    const bucket = months.find((m) => m.key === k);
    if (bucket) {
      bucket.revenue += Math.max(0, o.totalAmount - (o.refundAmount || 0));
      bucket.orders += 1;
    }
  }
  const monthlySales = months.map(({ month, revenue, orders }) => ({ month, revenue, orders }));

  const productSalesMap = new Map<
    string,
    { productId: string; name: string; categoryName: string; unitsSold: number; revenue: number; stock: number }
  >();
  const categoryMap = new Map<string, { category: string; revenue: number; units: number }>();

  for (const o of validOrders) {
    for (const item of o.items) {
      const prod = db.products.find((p) => p.id === item.productId);
      const catName = prod?.categoryName || '2027 Devotional Calendars';
      const entry = productSalesMap.get(item.productId) || {
        productId: item.productId,
        name: item.name,
        categoryName: catName,
        unitsSold: 0,
        revenue: 0,
        stock: prod?.stock ?? 0,
      };
      entry.unitsSold += item.quantity;
      entry.revenue += item.unitPrice * item.quantity;
      productSalesMap.set(item.productId, entry);

      const catEntry = categoryMap.get(catName) || { category: catName, revenue: 0, units: 0 };
      catEntry.revenue += item.unitPrice * item.quantity;
      catEntry.units += item.quantity;
      categoryMap.set(catName, catEntry);
    }
  }

  const bestSellers = Array.from(productSalesMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8);

  const categoryBreakdown = Array.from(categoryMap.values()).sort((a, b) => b.revenue - a.revenue);

  return {
    totalRevenue,
    netRevenue,
    totalRefunded,
    totalGstCollected,
    totalOrders,
    paidOrders,
    averageOrderValue,
    totalCustomers,
    totalProducts: db.products.length,
    lowStockProducts,
    monthlySales,
    categoryBreakdown,
    bestSellers,
    ordersByStatus,
    recentTransactions: db.paymentTransactions.slice(0, 20),
  };
}
