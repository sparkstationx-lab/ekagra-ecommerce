import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  InventoryLog,
  Order,
  PaymentMethod,
  PaymentTransaction,
  Product,
} from '../src/types.ts';
import {
  FREE_SHIPPING_THRESHOLD,
  INITIAL_PRODUCTS,
  STANDARD_SHIPPING_FEE,
} from './seed.ts';
import { isVercelRuntime } from './runtime.ts';

export interface WebhookEventRecord {
  id: string;
  event: string;
  entityId: string;
  processedAt: string;
}

export interface StoreDatabase {
  products: Product[];
  orders: Order[];
  inventoryLogs: InventoryLog[];
  paymentTransactions: PaymentTransaction[];
  webhookEvents: WebhookEventRecord[];
  adminCredentialHash: string | null;
  orderSequence: number;
}

const DATA_DIR = path.resolve(process.cwd(), '.data');
const DB_PATH = path.resolve(DATA_DIR, 'kalendaria-db.json');

function createInitialDb(): StoreDatabase {
  return {
    products: structuredClone(INITIAL_PRODUCTS),
    orders: [],
    inventoryLogs: [],
    paymentTransactions: [],
    webhookEvents: [],
    adminCredentialHash: null,
    orderSequence: 1044,
  };
}

let dbCache: StoreDatabase | null = null;

function hydrateStoreShape(parsed: Partial<StoreDatabase>): { db: StoreDatabase; mutated: boolean } {
  let mutated = false;
  const fresh = createInitialDb();

  const db: StoreDatabase = {
    products: Array.isArray(parsed.products) ? parsed.products : fresh.products,
    orders: Array.isArray(parsed.orders) ? parsed.orders : [],
    inventoryLogs: Array.isArray(parsed.inventoryLogs) ? parsed.inventoryLogs : [],
    paymentTransactions: Array.isArray(parsed.paymentTransactions) ? parsed.paymentTransactions : [],
    webhookEvents: Array.isArray(parsed.webhookEvents) ? parsed.webhookEvents : [],
    adminCredentialHash: typeof parsed.adminCredentialHash === 'string' ? parsed.adminCredentialHash : null,
    orderSequence: typeof parsed.orderSequence === 'number' ? parsed.orderSequence : 1044,
  };

  if (db.products.length === 0) {
    db.products = structuredClone(INITIAL_PRODUCTS);
    mutated = true;
  } else {
    for (const seed of INITIAL_PRODUCTS) {
      if (!db.products.some((p) => p.id === seed.id)) {
        db.products.push(structuredClone(seed));
        mutated = true;
      }
    }
  }

  return { db, mutated };
}

export function getDb(): StoreDatabase {
  if (dbCache) return dbCache;
  if (!isVercelRuntime()) {
    try {
      if (fs.existsSync(DB_PATH)) {
        const raw = fs.readFileSync(DB_PATH, 'utf8');
        const parsed = JSON.parse(raw) as Partial<StoreDatabase>;
        if (parsed && typeof parsed === 'object') {
          const { db, mutated } = hydrateStoreShape(parsed);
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
  }
  dbCache = createInitialDb();
  if (!isVercelRuntime()) {
    persistDb(dbCache);
  }
  return dbCache;
}

export function persistDb(db: StoreDatabase): void {
  dbCache = db;
  if (isVercelRuntime()) return;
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

export function findOrderByIdentifiers(
  db: StoreDatabase,
  ids: {
    internalOrderId?: string | null;
    orderNumber?: string | null;
    idempotencyKey?: string | null;
    gatewayOrderId?: string | null;
    gatewayPaymentId?: string | null;
  },
): Order | undefined {
  const internalId = (ids.internalOrderId || '').trim();
  const orderNo = (ids.orderNumber || '').trim().toUpperCase();
  const idemKey = (ids.idempotencyKey || '').trim();
  const gwOrderId = (ids.gatewayOrderId || '').trim();
  const gwPayId = (ids.gatewayPaymentId || '').trim();

  return db.orders.find(
    (o) =>
      (internalId && o.id === internalId) ||
      (orderNo && o.orderNumber.toUpperCase() === orderNo) ||
      (idemKey && o.idempotencyKey === idemKey) ||
      (gwOrderId && o.gatewayOrderId === gwOrderId) ||
      (gwPayId && o.gatewayPaymentId === gwPayId),
  );
}

export function findTransactionByIdentifiers(
  db: StoreDatabase,
  ids: {
    internalOrderId?: string | null;
    orderNumber?: string | null;
    gatewayOrderId?: string | null;
    gatewayPaymentId?: string | null;
  },
): PaymentTransaction | undefined {
  const internalId = (ids.internalOrderId || '').trim();
  const orderNo = (ids.orderNumber || '').trim().toUpperCase();
  const gwOrderId = (ids.gatewayOrderId || '').trim();
  const gwPayId = (ids.gatewayPaymentId || '').trim();

  return db.paymentTransactions.find(
    (t) =>
      (gwOrderId && t.gatewayOrderId === gwOrderId) ||
      (internalId && t.orderId === internalId) ||
      (orderNo && t.orderNumber?.toUpperCase() === orderNo) ||
      (gwPayId && t.gatewayPaymentId === gwPayId),
  );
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
    actorEmail: string;
  },
): void {
  db.inventoryLogs.unshift({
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
    actorEmail: params.actorEmail,
    createdAt: new Date().toISOString(),
  });
  if (db.inventoryLogs.length > 500) {
    db.inventoryLogs = db.inventoryLogs.slice(0, 500);
  }
}

export function calculateSimpleOrderTotals(
  db: StoreDatabase,
  items: { productId: string; quantity: number }[],
  _paymentMethod: PaymentMethod,
): {
  subtotal: number;
  shippingFee: number;
  codFee: number;
  gstAmount: number;
  totalAmount: number;
  resolvedItems: { product: Product; quantity: number }[];
} {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('Your cart is empty.');
  }

  let subtotal = 0;
  const qtyByProduct = new Map<string, { product: Product; quantity: number }>();

  for (const item of items) {
    const product = db.products.find(
      (p) =>
        (p.id === item.productId || p.slug === item.productId) &&
        (!p.status || p.status === 'published'),
    );
    if (!product) {
      throw new Error('One of the items in your cart is no longer available.');
    }
    const qty = Math.floor(Number(item.quantity));
    if (!Number.isFinite(qty) || qty < 1 || qty > 100) {
      throw new Error(`Invalid quantity for "${product.name}".`);
    }
    const existing = qtyByProduct.get(product.id);
    const combinedQty = (existing?.quantity || 0) + qty;
    if (product.stock < combinedQty) {
      throw new Error(
        product.stock <= 0
          ? `"${product.name}" is currently out of stock.`
          : `Only ${product.stock} unit(s) of "${product.name}" available in stock.`,
      );
    }
    qtyByProduct.set(product.id, { product, quantity: combinedQty });
    subtotal += product.price * qty;
  }

  const shippingFee = subtotal >= FREE_SHIPPING_THRESHOLD ? 0 : STANDARD_SHIPPING_FEE;
  const codFee = 0;
  // GST (12%) is included in listed product prices
  const gstAmount = Math.round(subtotal - subtotal / 1.12);
  const totalAmount = subtotal + shippingFee + codFee;

  return {
    subtotal,
    shippingFee,
    codFee,
    gstAmount,
    totalAmount,
    resolvedItems: Array.from(qtyByProduct.values()),
  };
}
