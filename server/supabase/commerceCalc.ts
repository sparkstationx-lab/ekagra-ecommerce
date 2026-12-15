import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdmin } from '../supabase.ts';

export interface DbCoupon {
  id: string;
  code: string;
  description: string;
  type: 'percent' | 'flat';
  value: number;
  min_order_amount: number;
  max_discount: number;
  usage_limit: number | null;
  usage_count: number;
  active: boolean;
  expires_at: string | null;
}

export interface DbShippingZone {
  id: string;
  name: string;
  states: string[];
  pin_prefixes: string[];
  is_default: boolean;
  priority: number;
  active: boolean;
}

export interface DbShippingMethod {
  id: string;
  zone_id: string;
  name: string;
  description: string;
  method_type: 'flat_rate' | 'free_shipping' | 'express';
  rate: number;
  free_shipping_min_order: number | null;
  cod_enabled: boolean;
  cod_fee: number;
  estimated_days_min: number;
  estimated_days_max: number;
  active: boolean;
}

export interface DbGstSettings {
  store_state: string;
  store_gstin: string;
  legal_name: string;
  default_gst_rate: number;
  default_hsn_code: string;
  prices_include_gst: boolean;
  gst_enabled: boolean;
}

export interface PricedLineItem {
  productId: string;
  sku: string;
  name: string;
  unitPrice: number;
  quantity: number;
  gstRate: number;
  hsnCode: string;
  lineTotal: number;
}

export interface CouponEvaluation {
  valid: boolean;
  coupon: DbCoupon | null;
  discount: number;
  error?: string;
}

export interface ResolvedShippingOption extends DbShippingMethod {
  effectiveRate: number;
  qualifiesForFreeShipping: boolean;
}

export interface GstCalculationResult {
  gstType: 'CGST+SGST' | 'IGST' | 'EXEMPT';
  gstRate: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  gstAmount: number;
  pricesIncludeGst: boolean;
}

export interface CheckoutCalculationResult {
  items: PricedLineItem[];
  subtotal: number;
  discount: number;
  discountedSubtotal: number;
  appliedCoupon: { id: string; code: string; description: string; discount: number } | null;
  couponError?: string;
  shippingZone: { id: string; name: string } | null;
  selectedShippingMethod: ResolvedShippingOption | null;
  availableShippingMethods: ResolvedShippingOption[];
  shippingFee: number;
  codFee: number;
  gst: GstCalculationResult;
  totalAmount: number;
}

/**
 * Pure backend coupon calculation and validation utility.
 */
export function evaluateCoupon(
  coupon: DbCoupon | null,
  subtotal: number,
  options?: { priorUserRedemptions?: number; maxPerUser?: number; now?: Date },
): CouponEvaluation {
  if (!coupon) {
    return { valid: false, coupon: null, discount: 0, error: 'Coupon code not found.' };
  }
  if (!coupon.active) {
    return { valid: false, coupon: null, discount: 0, error: 'This coupon is currently inactive.' };
  }
  if (coupon.expires_at) {
    const today = (options?.now || new Date()).toISOString().slice(0, 10);
    if (coupon.expires_at < today) {
      return { valid: false, coupon: null, discount: 0, error: 'This coupon has expired.' };
    }
  }
  if (coupon.usage_limit !== null && coupon.usage_count >= coupon.usage_limit) {
    return { valid: false, coupon: null, discount: 0, error: 'Coupon redemption limit reached.' };
  }
  if (
    options?.maxPerUser &&
    options.priorUserRedemptions !== undefined &&
    options.priorUserRedemptions >= options.maxPerUser
  ) {
    return { valid: false, coupon: null, discount: 0, error: 'You have already redeemed this coupon.' };
  }
  if (subtotal < coupon.min_order_amount) {
    return {
      valid: false,
      coupon: null,
      discount: 0,
      error: `Minimum order value of ₹${coupon.min_order_amount} required for ${coupon.code}.`,
    };
  }

  let discount = 0;
  if (coupon.type === 'percent') {
    discount = Math.round((subtotal * coupon.value) / 100);
    if (coupon.max_discount > 0) {
      discount = Math.min(discount, coupon.max_discount);
    }
  } else {
    discount = Math.round(coupon.value);
  }
  discount = Math.max(0, Math.min(discount, subtotal));

  return { valid: true, coupon, discount };
}

/**
 * Pure backend shipping zone and method matcher for Indian states & 6-digit PIN prefixes.
 */
export function calculateShippingOptions(params: {
  zones: DbShippingZone[];
  methods: DbShippingMethod[];
  state?: string;
  pinCode?: string;
  discountedSubtotal: number;
  selectedMethodId?: string;
}): {
  zone: DbShippingZone | null;
  methods: ResolvedShippingOption[];
  selectedMethod: ResolvedShippingOption | null;
} {
  const activeZones = params.zones
    .filter((z) => z.active)
    .sort((a, b) => a.priority - b.priority);

  const normalizedState = (params.state || '').trim().toLowerCase();
  const normalizedPin = (params.pinCode || '').trim();

  let matchedZone: DbShippingZone | null = null;
  for (const zone of activeZones) {
    const pinMatch =
      normalizedPin &&
      zone.pin_prefixes.some((prefix) => prefix && normalizedPin.startsWith(prefix.trim()));
    const stateMatch =
      normalizedState &&
      zone.states.some((s) => s.trim().toLowerCase() === normalizedState);
    if (pinMatch || stateMatch) {
      matchedZone = zone;
      break;
    }
  }
  if (!matchedZone) {
    matchedZone = activeZones.find((z) => z.is_default) || activeZones[0] || null;
  }

  const zoneMethods = matchedZone
    ? params.methods.filter((m) => m.zone_id === matchedZone!.id && m.active)
    : [];

  const resolved: ResolvedShippingOption[] = zoneMethods.map((m) => {
    const qualifiesForFreeShipping =
      m.method_type === 'free_shipping' ||
      (m.free_shipping_min_order !== null &&
        params.discountedSubtotal >= m.free_shipping_min_order);
    return {
      ...m,
      effectiveRate: qualifiesForFreeShipping ? 0 : m.rate,
      qualifiesForFreeShipping,
    };
  });

  const selectedMethod =
    resolved.find((m) => m.id === params.selectedMethodId) || resolved[0] || null;

  return {
    zone: matchedZone,
    methods: resolved,
    selectedMethod,
  };
}

/**
 * Pure Indian GST (CGST+SGST intra-state vs IGST inter-state) calculator.
 * Supports GST-inclusive and GST-exclusive store pricing and per-item GST rates.
 */
export function calculateIndianGstBreakdown(params: {
  gstSettings: DbGstSettings;
  destinationState?: string;
  items: PricedLineItem[];
  totalDiscount: number;
}): GstCalculationResult {
  const { gstSettings, destinationState, items, totalDiscount } = params;
  const grossSubtotal = items.reduce((sum, it) => sum + it.lineTotal, 0);
  const netSubtotal = Math.max(0, grossSubtotal - Math.max(0, totalDiscount));

  if (!gstSettings.gst_enabled || netSubtotal === 0) {
    return {
      gstType: 'EXEMPT',
      gstRate: 0,
      taxableAmount: netSubtotal,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      gstAmount: 0,
      pricesIncludeGst: gstSettings.prices_include_gst,
    };
  }

  const origin = gstSettings.store_state.trim().toLowerCase();
  const dest = (destinationState || gstSettings.store_state).trim().toLowerCase();
  const isIntraState = Boolean(dest && dest === origin);

  let totalTaxable = 0;
  let totalGst = 0;
  let weightedRateNumerator = 0;

  for (const item of items) {
    const share = grossSubtotal > 0 ? item.lineTotal / grossSubtotal : 0;
    const itemDiscount = totalDiscount * share;
    const itemNet = Math.max(0, item.lineTotal - itemDiscount);
    const rate = Number.isFinite(item.gstRate) ? item.gstRate : gstSettings.default_gst_rate;
    weightedRateNumerator += rate * itemNet;

    if (rate <= 0) {
      totalTaxable += itemNet;
    } else if (gstSettings.prices_include_gst) {
      const taxable = itemNet / (1 + rate / 100);
      totalTaxable += taxable;
      totalGst += itemNet - taxable;
    } else {
      totalTaxable += itemNet;
      totalGst += (itemNet * rate) / 100;
    }
  }

  const gstAmount = Math.round(totalGst);
  const taxableAmount = gstSettings.prices_include_gst
    ? Math.max(0, netSubtotal - gstAmount)
    : Math.round(totalTaxable);
  const effectiveRate = netSubtotal > 0 ? Number((weightedRateNumerator / netSubtotal).toFixed(2)) : gstSettings.default_gst_rate;

  if (isIntraState) {
    const cgstAmount = Math.floor(gstAmount / 2);
    const sgstAmount = gstAmount - cgstAmount;
    return {
      gstType: 'CGST+SGST',
      gstRate: effectiveRate,
      taxableAmount,
      cgstAmount,
      sgstAmount,
      igstAmount: 0,
      gstAmount,
      pricesIncludeGst: gstSettings.prices_include_gst,
    };
  }

  return {
    gstType: 'IGST',
    gstRate: effectiveRate,
    taxableAmount,
    cgstAmount: 0,
    sgstAmount: 0,
    igstAmount: gstAmount,
    gstAmount,
    pricesIncludeGst: gstSettings.prices_include_gst,
  };
}

/**
 * Full authoritative server-side checkout calculation powered directly by Supabase PostgreSQL.
 */
export async function calculateCheckoutFromSupabase(
  params: {
    items: Array<{ productId: string; quantity: number }>;
    couponCode?: string;
    state?: string;
    pinCode?: string;
    shippingMethodId?: string;
    paymentMethod?: string;
    customerEmail?: string;
  },
  client?: SupabaseClient,
): Promise<CheckoutCalculationResult> {
  const supa = client || getSupabaseAdmin();
  if (!supa) {
    throw new Error('Supabase client is not configured.');
  }
  if (!Array.isArray(params.items) || params.items.length === 0) {
    throw new Error('Cart must contain at least one item.');
  }

  const productIds = Array.from(new Set(params.items.map((i) => i.productId)));
  const [{ data: products, error: prodErr }, { data: zones }, { data: methods }, { data: gstRow }] =
    await Promise.all([
      supa
        .from('products')
        .select('id, sku, name, price, gst_rate, hsn_code, stock, status')
        .in('id', productIds),
      supa.from('shipping_zones').select('*').eq('active', true),
      supa.from('shipping_methods').select('*').eq('active', true),
      supa.from('gst_settings').select('*').eq('id', 1).maybeSingle(),
    ]);

  if (prodErr) throw new Error(`Product lookup failed: ${prodErr.message}`);

  const productMap = new Map((products || []).map((p) => [p.id as string, p]));
  const pricedItems: PricedLineItem[] = [];

  for (const item of params.items) {
    const qty = Math.floor(Number(item.quantity));
    if (!Number.isFinite(qty) || qty <= 0 || qty > 100) {
      throw new Error('Item quantity must be between 1 and 100.');
    }
    const dbProd = productMap.get(item.productId);
    if (!dbProd || dbProd.status !== 'published') {
      throw new Error(`Product "${item.productId}" is unavailable.`);
    }
    if (Number(dbProd.stock) < qty) {
      throw new Error(`Insufficient stock for "${dbProd.name}" (available: ${dbProd.stock}).`);
    }
    const unitPrice = Number(dbProd.price);
    pricedItems.push({
      productId: dbProd.id,
      sku: dbProd.sku,
      name: dbProd.name,
      unitPrice,
      quantity: qty,
      gstRate: Number(dbProd.gst_rate ?? 12),
      hsnCode: String(dbProd.hsn_code || '4910'),
      lineTotal: unitPrice * qty,
    });
  }

  const subtotal = pricedItems.reduce((sum, it) => sum + it.lineTotal, 0);

  let appliedCoupon: CheckoutCalculationResult['appliedCoupon'] = null;
  let couponError: string | undefined;
  let discount = 0;

  const cleanCode = (params.couponCode || '').trim().toUpperCase();
  if (cleanCode) {
    const { data: couponRow } = await supa
      .from('coupons')
      .select('*')
      .ilike('code', cleanCode)
      .maybeSingle();

    const evalRes = evaluateCoupon((couponRow as DbCoupon | null) || null, subtotal);
    if (evalRes.valid && evalRes.coupon) {
      discount = evalRes.discount;
      appliedCoupon = {
        id: evalRes.coupon.id,
        code: evalRes.coupon.code,
        description: evalRes.coupon.description,
        discount,
      };
    } else {
      couponError = evalRes.error;
    }
  }

  const discountedSubtotal = Math.max(0, subtotal - discount);
  const shippingRes = calculateShippingOptions({
    zones: (zones as DbShippingZone[]) || [],
    methods: (methods as DbShippingMethod[]) || [],
    state: params.state,
    pinCode: params.pinCode,
    discountedSubtotal,
    selectedMethodId: params.shippingMethodId,
  });

  const shippingFee = shippingRes.selectedMethod ? shippingRes.selectedMethod.effectiveRate : 0;
  const isCod = (params.paymentMethod || '').toUpperCase() === 'COD';
  const codFee =
    isCod && shippingRes.selectedMethod?.cod_enabled ? shippingRes.selectedMethod.cod_fee : 0;

  const gstSettings: DbGstSettings = (gstRow as DbGstSettings | null) || {
    store_state: 'Madhya Pradesh',
    store_gstin: '',
    legal_name: 'Ekagra Print & Publishing',
    default_gst_rate: 12,
    default_hsn_code: '4910',
    prices_include_gst: true,
    gst_enabled: true,
  };

  const gst = calculateIndianGstBreakdown({
    gstSettings,
    destinationState: params.state,
    items: pricedItems,
    totalDiscount: discount,
  });

  const totalAmount = gstSettings.prices_include_gst
    ? discountedSubtotal + shippingFee + codFee
    : discountedSubtotal + gst.gstAmount + shippingFee + codFee;

  return {
    items: pricedItems,
    subtotal,
    discount,
    discountedSubtotal,
    appliedCoupon,
    couponError,
    shippingZone: shippingRes.zone ? { id: shippingRes.zone.id, name: shippingRes.zone.name } : null,
    selectedShippingMethod: shippingRes.selectedMethod,
    availableShippingMethods: shippingRes.methods,
    shippingFee,
    codFee,
    gst,
    totalAmount,
  };
}
