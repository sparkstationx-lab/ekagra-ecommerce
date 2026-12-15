import type { SupabaseClient } from '@supabase/supabase-js';

export interface EdgeCoupon {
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

export interface EdgeShippingZone {
  id: string;
  name: string;
  states: string[];
  pin_prefixes: string[];
  is_default: boolean;
  priority: number;
  active: boolean;
}

export interface EdgeShippingMethod {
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

export interface EdgeGstSettings {
  store_state: string;
  store_gstin: string;
  legal_name: string;
  default_gst_rate: number;
  default_hsn_code: string;
  prices_include_gst: boolean;
  gst_enabled: boolean;
}

export interface EdgePricedItem {
  productId: string;
  slug: string;
  sku: string;
  name: string;
  image: string | null;
  unitPrice: number;
  quantity: number;
  gstRate: number;
  hsnCode: string;
  lineTotal: number;
  selectedSize: string;
  selectedPaper: string;
  selectedDesign: string;
}

export interface EdgeGstBreakdown {
  gstType: 'CGST+SGST' | 'IGST' | 'EXEMPT';
  gstRate: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  gstAmount: number;
  pricesIncludeGst: boolean;
}

export interface EdgeShippingOption extends EdgeShippingMethod {
  effectiveRate: number;
  qualifiesForFreeShipping: boolean;
}

export interface EdgeCheckoutSummary {
  items: EdgePricedItem[];
  subtotal: number;
  discount: number;
  discountedSubtotal: number;
  appliedCoupon: { id: string; code: string; description: string; discount: number } | null;
  couponError?: string;
  shippingZone: { id: string; name: string } | null;
  selectedShippingMethod: EdgeShippingOption | null;
  availableShippingMethods: EdgeShippingOption[];
  shippingFee: number;
  codFee: number;
  gst: EdgeGstBreakdown;
  totalAmount: number;
}

export function evaluateEdgeCoupon(
  coupon: EdgeCoupon | null,
  subtotal: number,
): { valid: boolean; coupon: EdgeCoupon | null; discount: number; error?: string } {
  if (!coupon) return { valid: false, coupon: null, discount: 0, error: 'Invalid coupon code.' };
  if (!coupon.active) return { valid: false, coupon: null, discount: 0, error: 'Coupon is inactive.' };
  if (coupon.expires_at) {
    const today = new Date().toISOString().slice(0, 10);
    if (coupon.expires_at < today) {
      return { valid: false, coupon: null, discount: 0, error: 'Coupon has expired.' };
    }
  }
  if (coupon.usage_limit !== null && coupon.usage_count >= coupon.usage_limit) {
    return { valid: false, coupon: null, discount: 0, error: 'Coupon usage limit reached.' };
  }
  if (subtotal < coupon.min_order_amount) {
    return {
      valid: false,
      coupon: null,
      discount: 0,
      error: `Minimum order value of ₹${coupon.min_order_amount} required.`,
    };
  }

  let discount =
    coupon.type === 'percent'
      ? Math.round((subtotal * coupon.value) / 100)
      : Math.round(coupon.value);
  if (coupon.type === 'percent' && coupon.max_discount > 0) {
    discount = Math.min(discount, coupon.max_discount);
  }
  discount = Math.max(0, Math.min(discount, subtotal));
  return { valid: true, coupon, discount };
}

export function resolveEdgeShipping(params: {
  zones: EdgeShippingZone[];
  methods: EdgeShippingMethod[];
  state?: string;
  pinCode?: string;
  discountedSubtotal: number;
  shippingMethodId?: string;
}): {
  zone: EdgeShippingZone | null;
  methods: EdgeShippingOption[];
  selectedMethod: EdgeShippingOption | null;
} {
  const activeZones = params.zones
    .filter((z) => z.active)
    .sort((a, b) => a.priority - b.priority);
  const normState = (params.state || '').trim().toLowerCase();
  const normPin = (params.pinCode || '').trim();

  let matched =
    activeZones.find(
      (z) =>
        (normPin && z.pin_prefixes.some((p) => p && normPin.startsWith(p.trim()))) ||
        (normState && z.states.some((s) => s.trim().toLowerCase() === normState)),
    ) ||
    activeZones.find((z) => z.is_default) ||
    activeZones[0] ||
    null;

  const resolved: EdgeShippingOption[] = (matched
    ? params.methods.filter((m) => m.zone_id === matched.id && m.active)
    : []
  ).map((m) => {
    const qualifiesForFreeShipping =
      m.method_type === 'free_shipping' ||
      (m.free_shipping_min_order !== null && params.discountedSubtotal >= m.free_shipping_min_order);
    return {
      ...m,
      effectiveRate: qualifiesForFreeShipping ? 0 : m.rate,
      qualifiesForFreeShipping,
    };
  });

  const selectedMethod =
    resolved.find((m) => m.id === params.shippingMethodId) || resolved[0] || null;
  return { zone: matched, methods: resolved, selectedMethod };
}

export function calculateEdgeGst(params: {
  gstSettings: EdgeGstSettings;
  destinationState?: string;
  items: EdgePricedItem[];
  totalDiscount: number;
}): EdgeGstBreakdown {
  const { gstSettings, destinationState, items, totalDiscount } = params;
  const gross = items.reduce((s, it) => s + it.lineTotal, 0);
  const net = Math.max(0, gross - Math.max(0, totalDiscount));

  if (!gstSettings.gst_enabled || net === 0) {
    return {
      gstType: 'EXEMPT',
      gstRate: 0,
      taxableAmount: net,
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
  let weightedRateSum = 0;

  for (const item of items) {
    const share = gross > 0 ? item.lineTotal / gross : 0;
    const itemNet = Math.max(0, item.lineTotal - totalDiscount * share);
    const rate = Number.isFinite(item.gstRate) ? item.gstRate : gstSettings.default_gst_rate;
    weightedRateSum += rate * itemNet;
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
    ? Math.max(0, net - gstAmount)
    : Math.round(totalTaxable);
  const effectiveRate =
    net > 0 ? Number((weightedRateSum / net).toFixed(2)) : gstSettings.default_gst_rate;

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

export async function calculateAuthoritativeCheckout(
  supa: SupabaseClient,
  input: {
    items: Array<{
      productId: string;
      quantity: number;
      selectedSize?: string;
      selectedPaper?: string;
      selectedDesign?: string;
    }>;
    couponCode?: string;
    state?: string;
    pinCode?: string;
    shippingMethodId?: string;
    paymentMethod?: string;
  },
): Promise<EdgeCheckoutSummary> {
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw Object.assign(new Error('Cart must contain at least one item.'), { status: 400 });
  }

  const productIds = Array.from(new Set(input.items.map((i) => i.productId)));
  const [{ data: products, error: prodErr }, { data: zones }, { data: methods }, { data: gstRow }] =
    await Promise.all([
      supa
        .from('products')
        .select('id, slug, sku, name, images, price, gst_rate, hsn_code, stock, status, dimensions, paper_qualities')
        .in('id', productIds),
      supa.from('shipping_zones').select('*').eq('active', true),
      supa.from('shipping_methods').select('*').eq('active', true),
      supa.from('gst_settings').select('*').eq('id', 1).maybeSingle(),
    ]);

  if (prodErr) throw Object.assign(new Error(`Product lookup failed: ${prodErr.message}`), { status: 500 });

  const prodMap = new Map((products || []).map((p) => [p.id as string, p]));
  const pricedItems: EdgePricedItem[] = [];

  for (const reqItem of input.items) {
    const qty = Math.floor(Number(reqItem.quantity));
    if (!Number.isFinite(qty) || qty <= 0 || qty > 100) {
      throw Object.assign(new Error('Quantity must be between 1 and 100.'), { status: 400 });
    }
    const dbProd = prodMap.get(reqItem.productId);
    if (!dbProd || dbProd.status !== 'published') {
      throw Object.assign(new Error(`Product "${reqItem.productId}" is unavailable.`), { status: 400 });
    }
    if (Number(dbProd.stock) < qty) {
      throw Object.assign(
        new Error(`Insufficient stock for "${dbProd.name}" (available: ${dbProd.stock}).`),
        { status: 409 },
      );
    }

    const unitPrice = Number(dbProd.price);
    const images = Array.isArray(dbProd.images) ? dbProd.images : [];
    pricedItems.push({
      productId: dbProd.id,
      slug: dbProd.slug,
      sku: dbProd.sku,
      name: dbProd.name,
      image: images[0] || null,
      unitPrice,
      quantity: qty,
      gstRate: Number(dbProd.gst_rate ?? 12),
      hsnCode: String(dbProd.hsn_code || '4910'),
      lineTotal: unitPrice * qty,
      selectedSize: String(reqItem.selectedSize || dbProd.dimensions || ''),
      selectedPaper: String(
        reqItem.selectedPaper ||
          (Array.isArray(dbProd.paper_qualities) ? dbProd.paper_qualities[0] : '') ||
          '',
      ),
      selectedDesign: String(reqItem.selectedDesign || 'Standard'),
    });
  }

  const subtotal = pricedItems.reduce((s, it) => s + it.lineTotal, 0);

  let appliedCoupon: EdgeCheckoutSummary['appliedCoupon'] = null;
  let couponError: string | undefined;
  let discount = 0;

  const cleanCode = (input.couponCode || '').trim().toUpperCase();
  if (cleanCode) {
    const { data: couponRow } = await supa
      .from('coupons')
      .select('*')
      .ilike('code', cleanCode)
      .maybeSingle();

    const evalRes = evaluateEdgeCoupon((couponRow as EdgeCoupon | null) || null, subtotal);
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
  const shippingRes = resolveEdgeShipping({
    zones: (zones as EdgeShippingZone[]) || [],
    methods: (methods as EdgeShippingMethod[]) || [],
    state: input.state,
    pinCode: input.pinCode,
    discountedSubtotal,
    shippingMethodId: input.shippingMethodId,
  });

  const shippingFee = shippingRes.selectedMethod ? shippingRes.selectedMethod.effectiveRate : 0;
  const isCod = (input.paymentMethod || '').toUpperCase() === 'COD';
  const codFee =
    isCod && shippingRes.selectedMethod?.cod_enabled ? shippingRes.selectedMethod.cod_fee : 0;

  const gstSettings: EdgeGstSettings = (gstRow as EdgeGstSettings | null) || {
    store_state: 'Madhya Pradesh',
    store_gstin: '',
    legal_name: 'Ekagra Print & Publishing',
    default_gst_rate: 12,
    default_hsn_code: '4910',
    prices_include_gst: true,
    gst_enabled: true,
  };

  const gst = calculateEdgeGst({
    gstSettings,
    destinationState: input.state,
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
