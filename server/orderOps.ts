import crypto from 'node:crypto';
import type { Order, PaymentTransaction, Product } from '../src/types.ts';
import { FREE_SHIPPING_THRESHOLD, STANDARD_SHIPPING_FEE } from './seed.ts';
import {
  findTransactionByIdentifiers,
  getDb,
  logInventoryChange,
  persistDb,
} from './store.ts';
import {
  adjustProductStockInSupabase,
  findTransactionInSupabase,
  isSupabaseServerConfigured,
  setOrderStockDeductedInSupabase,
  syncTransactionToSupabase,
  tryClaimOrderStockDeductionInSupabase,
  tryClaimOrderStockRestoreInSupabase,
} from './supabase.ts';

export function buildEstimatedDelivery(daysMin = 5, daysMax = 10): string {
  const start = new Date();
  start.setDate(start.getDate() + daysMin);
  const end = new Date();
  end.setDate(end.getDate() + daysMax);
  const fmt = (d: Date) =>
    d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return `${fmt(start)} – ${fmt(end)}`;
}

export function calculateOrderTotalsFromProducts(
  products: Product[],
  items: { productId: string; quantity: number }[],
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
    const product = products.find(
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

/**
 * Atomically deducts stock for an order at most once.
 * - For existing orders in Supabase (`claimOrderInDb = true`), performs a conditional
 *   `UPDATE orders SET stock_deducted = true WHERE id = ... AND stock_deducted = false`
 *   so concurrent Razorpay webhook + client verify calls can never double-deduct stock.
 * - For brand-new COD orders (`claimOrderInDb = false`), deducts stock via the
 *   `adjust_product_stock` FOR UPDATE RPC before inserting the order row.
 */
export async function deductStockForOrderOnce(params: {
  order: Order;
  products: Product[];
  note: string;
  claimOrderInDb?: boolean;
}): Promise<{ ok: boolean; alreadyDeducted?: boolean; error?: string }> {
  const { order, products, note, claimOrderInDb = false } = params;
  if (order.stockDeducted) return { ok: true, alreadyDeducted: true };

  const useSupabase = isSupabaseServerConfigured();
  let claimedInDb = false;

  if (useSupabase && claimOrderInDb) {
    const won = await tryClaimOrderStockDeductionInSupabase(order.id);
    if (!won) {
      order.stockDeducted = true;
      return { ok: true, alreadyDeducted: true };
    }
    claimedInDb = true;
  }

  const qtyByProduct = new Map<string, number>();
  for (const item of order.items) {
    qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + item.quantity);
  }

  const applied: { productId: string; qty: number; previousStock: number }[] = [];

  for (const [productId, qty] of qtyByProduct.entries()) {
    const product = products.find((p) => p.id === productId);
    if (!product) {
      if (claimedInDb) await setOrderStockDeductedInSupabase(order.id, false);
      return { ok: false, error: 'A product in this order is no longer available.' };
    }
    if (!useSupabase && product.stock < qty) {
      return {
        ok: false,
        error:
          product.stock <= 0
            ? `"${product.name}" is out of stock.`
            : `Only ${product.stock} unit(s) of "${product.name}" remain in stock.`,
      };
    }

    const prevStock = product.stock;
    if (useSupabase) {
      const rpc = await adjustProductStockInSupabase({
        productId: product.id,
        delta: -qty,
        reason: 'order_placed',
        referenceId: order.orderNumber,
        note,
        actorEmail: 'checkout',
      });
      if (!rpc.ok) {
        for (const prev of applied) {
          await adjustProductStockInSupabase({
            productId: prev.productId,
            delta: prev.qty,
            reason: 'manual_adjustment',
            referenceId: order.orderNumber,
            note: 'Rollback after insufficient stock',
            actorEmail: 'system',
          });
          const rollbackProd = products.find((p) => p.id === prev.productId);
          if (rollbackProd) rollbackProd.stock = prev.previousStock;
        }
        if (claimedInDb) await setOrderStockDeductedInSupabase(order.id, false);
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
      const db = getDb();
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
    }

    applied.push({ productId: product.id, qty, previousStock: prevStock });
  }

  order.stockDeducted = true;
  if (!useSupabase) {
    persistDb(getDb());
  }
  return { ok: true };
}

export async function restoreStockForOrderOnce(params: {
  order: Order;
  products: Product[];
  reason: 'order_cancelled' | 'order_refunded' | 'manual_adjustment';
  note: string;
  actorEmail: string;
  claimOrderInDb?: boolean;
}): Promise<{ ok: boolean; alreadyRestored?: boolean }> {
  const { order, products, reason, note, actorEmail, claimOrderInDb = true } = params;
  if (!order.stockDeducted) return { ok: true, alreadyRestored: true };

  const useSupabase = isSupabaseServerConfigured();
  if (useSupabase && claimOrderInDb) {
    const won = await tryClaimOrderStockRestoreInSupabase(order.id);
    if (!won) {
      order.stockDeducted = false;
      return { ok: true, alreadyRestored: true };
    }
  }

  for (const item of order.items) {
    const product = products.find((p) => p.id === item.productId);
    const prevStock = product?.stock ?? 0;

    if (useSupabase) {
      const rpc = await adjustProductStockInSupabase({
        productId: item.productId,
        delta: item.quantity,
        reason,
        referenceId: order.orderNumber,
        note,
        actorEmail,
      });
      if (product && rpc.ok && typeof rpc.newStock === 'number') {
        product.stock = rpc.newStock;
      }
    } else if (product) {
      product.stock = prevStock + item.quantity;
      const db = getDb();
      logInventoryChange(db, {
        product,
        changeQty: item.quantity,
        previousStock: prevStock,
        newStock: product.stock,
        reason,
        referenceId: order.orderNumber,
        note,
        actorEmail,
      });
    }
  }

  order.stockDeducted = false;
  if (!useSupabase) {
    persistDb(getDb());
  }
  return { ok: true };
}

export async function recordOrUpdateTransactionAwaited(params: {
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
}): Promise<PaymentTransaction> {
  const useSupabase = isSupabaseServerConfigured();
  const now = new Date().toISOString();

  const existing = useSupabase
    ? await findTransactionInSupabase({
        gatewayPaymentId: params.gatewayPaymentId || null,
        gatewayOrderId: params.gatewayOrderId,
      })
    : findTransactionByIdentifiers(getDb(), {
        gatewayOrderId: params.gatewayOrderId,
        gatewayPaymentId: params.gatewayPaymentId || null,
      }) || null;

  let tx: PaymentTransaction;
  if (existing) {
    if (params.orderId) existing.orderId = params.orderId;
    if (params.orderNumber) existing.orderNumber = params.orderNumber;
    if (params.gatewayPaymentId) existing.gatewayPaymentId = params.gatewayPaymentId;
    if (params.gatewaySignature) existing.gatewaySignature = params.gatewaySignature;
    if (params.amount > 0) existing.amount = params.amount;
    if (params.method) existing.method = params.method;
    if (params.errorReason !== undefined) existing.errorReason = params.errorReason;
    const locked =
      existing.status === 'captured' ||
      existing.status === 'refunded' ||
      existing.status === 'partially_refunded';
    if (!locked || params.status === 'refunded' || params.status === 'partially_refunded') {
      existing.status = params.status;
    }
    existing.updatedAt = now;
    tx = existing;
  } else {
    tx = {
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
    if (!useSupabase) {
      getDb().paymentTransactions.unshift(tx);
    }
  }

  if (useSupabase) {
    await syncTransactionToSupabase(tx);
  } else {
    persistDb(getDb());
  }

  return tx;
}
