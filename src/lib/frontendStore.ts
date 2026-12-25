import type {
  Address,
  CartItem,
  Category,
  Coupon,
  GstBreakdown,
  Order,
  OrderAddress,
  OrderStatus,
  PaymentMethod,
  Product,
  Review,
  ShippingMethod,
  ShippingZone,
} from '../types';

export const FRONTEND_ORDERS_KEY = 'ekagra_frontend_orders_v1';
export const FRONTEND_ADDRESSES_KEY = 'ekagra_frontend_addresses_v1';
export const FRONTEND_CUSTOMER_KEY = 'ekagra_frontend_customer_v1';

export const FRONTEND_CATEGORIES: Category[] = [
  {
    id: 'cat-devotional-2027',
    slug: 'devotional-2027',
    name: '2027 Devotional Calendar',
    tagline: '14-page archival wall edition printed in Gwalior',
    description:
      'Fine devotional artwork and Vikram Samvat 2083 Panchang wall calendar crafted on heavy glossy archival paper.',
    imageUrl: '/assets/aistudio/1_b5246635.jpg',
    artworkVariant: 'festival-heritage',
    displayOrder: 1,
  },
];

export const FRONTEND_PRODUCTS: Product[] = [
  {
    id: 'jan-2027',
    slug: 'january-2027-radha-naam-edition',
    sku: 'EKG-2027-002',
    name: 'जनवरी 2027 · Radha Naam Wall Calendar Edition',
    categorySlug: 'devotional-2027',
    categoryName: '2027 Devotional Calendar',
    shortDescription:
      'नाम ही जीवन है, नाम ही आधार है — 14-page 2027 Vikram Samvat 2083 devotional calendar.',
    description:
      'Crafted for homes, mandirs, and thoughtful gifting across India. Features crisp Devanagari typography, daily tithi details, Vikram Samvat 2083 Panchang, and protective flat rigid mailer shipping from Gwalior.',
    price: 199,
    compareAtPrice: 299,
    dimensions: 'Width 48 cm · Length 73 cm',
    sizes: ['Standard Wall (48 × 73 cm)'],
    paperQualities: ['300 GSM Archival Gloss', '350 GSM Cotton Matte'],
    pageCount: 14,
    designs: [{ name: 'Radha Naam Saffron', hex: '#C2410C' }],
    images: [
      '/assets/aistudio/1_b5246635.jpg',
      '/assets/aistudio/3_d4de1b04.jpg',
      '/assets/aistudio/5_38eb2ff3.jpg',
      '/assets/aistudio/7_9fc0e2d7.jpg',
      '/assets/aistudio/9_1f23a0ef.jpg',
      '/assets/aistudio/11_2fecae5b.jpg',
      '/assets/aistudio/14_a3914a2c.jpg',
      '/assets/aistudio/10_49d608e9.jpg',
      '/assets/aistudio/8_7661a297.jpg',
      '/assets/aistudio/6_04012f58.jpg',
      '/assets/aistudio/4_71290f09.jpg',
      '/assets/aistudio/2_037da0c2.jpg',
      '/assets/aistudio/12_f5d4f65a.jpg',
      '/assets/aistudio/13_3217500e.jpg',
    ],
    artworkVariant: 'festival-heritage',
    hsnCode: '4910',
    gstRate: 12,
    rating: 4.9,
    reviewCount: 42,
    stock: 220,
    lowStockThreshold: 20,
    status: 'published',
    isFeatured: true,
    isBestSeller: true,
    isNewArrival: true,
    isSeasonalOffer: false,
    deliveryDaysMin: 5,
    deliveryDaysMax: 10,
    createdAt: '2026-12-02T10:00:00.000Z',
  },
  {
    id: 'desk-2027',
    slug: 'radha-naam-spiral-desk-calendar-2027',
    sku: 'EKG-2027-DSK',
    name: 'जनवरी 2027 · Radha Naam Spiral Desk Calendar',
    categorySlug: 'devotional-2027',
    categoryName: '2027 Devotional Calendar',
    shortDescription:
      'नाम ही जीवन है, नाम ही आधार है — Twin-loop spiral desk tent calendar with rigid white stand.',
    description:
      'Compact landscape spiral-bound 2027 Radha Naam desk calendar crafted in Gwalior for office desks, study tables, and home mandirs. Features crisp Devanagari Vikram Samvat 2083 Panchang dates, white twin-loop Wire-O spiral binding, and a rigid foldable white A-frame tabletop stand.',
    price: 249,
    compareAtPrice: 349,
    dimensions: 'Width 24 cm · Height 16 cm',
    sizes: ['Desk Tent (24 × 16 cm)'],
    paperQualities: ['300 GSM Heavy Glossy + Rigid Stand', '350 GSM Archival Matte + Rigid Stand'],
    pageCount: 14,
    designs: [{ name: 'Saffron White Tent', hex: '#C2410C' }],
    images: [
      '/assets/aistudio/Products_ekagra_p1_0559c041.jpg',
      '/assets/aistudio/Products_ekagra_p2_38c2e806.jpg',
      '/assets/aistudio/Products_ekagra_p3_04e430b8.jpg',
      '/assets/aistudio/Products_ekagra_p4_439fa0e8.jpg',
      '/assets/aistudio/Products_ekagra_p5_9a341e1f.jpg',
    ],
    artworkVariant: 'desk-minimal',
    hsnCode: '4910',
    gstRate: 12,
    rating: 4.9,
    reviewCount: 18,
    stock: 200,
    lowStockThreshold: 20,
    status: 'published',
    isFeatured: true,
    isBestSeller: true,
    isNewArrival: true,
    isSeasonalOffer: false,
    deliveryDaysMin: 5,
    deliveryDaysMax: 10,
    createdAt: '2026-12-25T02:00:00.000Z',
  },
];

export const FRONTEND_REVIEWS: Review[] = [
  {
    id: 'rev-1',
    productId: 'jan-2027',
    productName: 'जनवरी 2027 · Radha Naam Edition',
    userName: 'Ananya Sharma',
    userCity: 'Jaipur',
    rating: 5,
    title: 'Sharp colors & sturdy glossy pages',
    comment:
      'The Radha Naam lettering and Devanagari Panchang dates are super crisp. Packed flat in a strong mailer so there was not a single crease.',
    verifiedPurchase: true,
    status: 'approved',
    createdAt: '2026-12-08T09:15:00.000Z',
  },
  {
    id: 'rev-2',
    productId: 'jan-2027',
    productName: 'जनवरी 2027 · Radha Naam Edition',
    userName: 'Rajesh Agrawal',
    userCity: 'Gwalior',
    rating: 5,
    title: 'Ordered 10 copies for family gifting',
    comment:
      'Beautiful print finish and safe, timely delivery inside Madhya Pradesh. Everyone in our family loved the Radha Naam 2027 calendar.',
    verifiedPurchase: true,
    status: 'approved',
    createdAt: '2026-12-09T14:20:00.000Z',
  },
  {
    id: 'rev-3',
    productId: 'jan-2027',
    productName: 'जनवरी 2027 · Radha Naam Edition',
    userName: 'Meera Kulkarni',
    userCity: 'Pune',
    rating: 5,
    title: 'Clear Ekadashi & Vrat markings',
    comment:
      'Finally a devotional calendar where both Hindi tithis and English dates are easy to read from across the room.',
    verifiedPurchase: true,
    status: 'approved',
    createdAt: '2026-12-10T11:45:00.000Z',
  },
];

export const FRONTEND_COUPONS: Coupon[] = [
  {
    id: 'cpn-welcome15',
    code: 'WELCOME15',
    description: '15% off on orders above ₹299 (up to ₹250)',
    type: 'percent',
    value: 15,
    minOrderAmount: 299,
    maxDiscount: 250,
    usageLimit: 500,
    usageCount: 34,
    active: true,
    expiresAt: '2027-12-31',
  },
  {
    id: 'cpn-festive20',
    code: 'FESTIVE20',
    description: '20% off on orders above ₹599 (up to ₹400)',
    type: 'percent',
    value: 20,
    minOrderAmount: 599,
    maxDiscount: 400,
    usageLimit: 500,
    usageCount: 19,
    active: true,
    expiresAt: '2027-12-31',
  },
  {
    id: 'cpn-ekagra50',
    code: 'EKAGRA50',
    description: 'Flat ₹50 off on any order above ₹199',
    type: 'flat',
    value: 50,
    minOrderAmount: 199,
    maxDiscount: 50,
    usageLimit: 1000,
    usageCount: 41,
    active: true,
    expiresAt: '2027-12-31',
  },
];

export const FRONTEND_SHIPPING_ZONES: ShippingZone[] = [
  {
    id: 'zone-mp',
    name: 'Madhya Pradesh (Gwalior Hub)',
    states: ['Madhya Pradesh'],
    pinPrefixes: ['45', '46', '47', '48'],
    isDefault: false,
    priority: 1,
    active: true,
    methods: [
      {
        id: 'meth-mp-std',
        zoneId: 'zone-mp',
        name: 'MP Standard Tracked Delivery',
        description: 'Direct dispatch from Sikandar Kampoo, Gwalior press',
        methodType: 'flat_rate',
        rate: 49,
        freeShippingMinOrder: 499,
        codEnabled: true,
        codFee: 30,
        estimatedDaysMin: 5,
        estimatedDaysMax: 10,
        active: true,
      },
      {
        id: 'meth-mp-exp',
        zoneId: 'zone-mp',
        name: 'MP Priority Tracked Courier',
        description: 'Insured flat-mailer courier across MP',
        methodType: 'express',
        rate: 99,
        freeShippingMinOrder: 1499,
        codEnabled: true,
        codFee: 30,
        estimatedDaysMin: 5,
        estimatedDaysMax: 10,
        active: true,
      },
    ],
  },
  {
    id: 'zone-metro',
    name: 'Metro Express Corridors',
    states: ['Delhi', 'Maharashtra', 'Karnataka', 'Tamil Nadu', 'Telangana', 'West Bengal', 'Gujarat', 'Uttar Pradesh', 'Rajasthan'],
    pinPrefixes: ['11', '40', '56', '60', '50', '70', '38', '20', '30'],
    isDefault: false,
    priority: 2,
    active: true,
    methods: [
      {
        id: 'meth-metro-std',
        zoneId: 'zone-metro',
        name: 'Metro Tracked Surface Delivery',
        description: 'Free delivery on orders ₹999 and above',
        methodType: 'flat_rate',
        rate: 69,
        freeShippingMinOrder: 999,
        codEnabled: true,
        codFee: 49,
        estimatedDaysMin: 5,
        estimatedDaysMax: 10,
        active: true,
      },
      {
        id: 'meth-metro-exp',
        zoneId: 'zone-metro',
        name: 'Metro Express Air Courier',
        description: 'Priority air parcel with SMS tracking updates',
        methodType: 'express',
        rate: 139,
        freeShippingMinOrder: 1999,
        codEnabled: true,
        codFee: 49,
        estimatedDaysMin: 5,
        estimatedDaysMax: 10,
        active: true,
      },
    ],
  },
  {
    id: 'zone-pan-india',
    name: 'Rest of India (Pan-India)',
    states: [],
    pinPrefixes: [],
    isDefault: true,
    priority: 99,
    active: true,
    methods: [
      {
        id: 'meth-roi-std',
        zoneId: 'zone-pan-india',
        name: 'Pan-India Tracked Delivery',
        description: 'Free delivery on orders ₹999 and above',
        methodType: 'flat_rate',
        rate: 79,
        freeShippingMinOrder: 999,
        codEnabled: true,
        codFee: 49,
        estimatedDaysMin: 5,
        estimatedDaysMax: 10,
        active: true,
      },
      {
        id: 'meth-roi-exp',
        zoneId: 'zone-pan-india',
        name: 'Priority Air Mailer',
        description: 'Expedited courier service across India',
        methodType: 'express',
        rate: 169,
        freeShippingMinOrder: 2499,
        codEnabled: true,
        codFee: 49,
        estimatedDaysMin: 5,
        estimatedDaysMax: 10,
        active: true,
      },
    ],
  },
];

export interface CalculatedShippingMethod extends ShippingMethod {
  effectiveRate: number;
  qualifiesForFreeShipping: boolean;
}

export interface FrontendCheckoutSummary {
  subtotal: number;
  discount: number;
  discountedSubtotal: number;
  shippingZone: { id: string; name: string };
  selectedShippingMethod: CalculatedShippingMethod;
  availableShippingMethods: CalculatedShippingMethod[];
  shippingFee: number;
  codFee: number;
  gst: GstBreakdown;
  gstAmount: number;
  totalAmount: number;
}

export function validateFrontendCoupon(
  code: string,
  subtotal: number,
  couponsOverride?: Coupon[],
): { valid: true; coupon: Coupon; discount: number } | { valid: false; error: string } {
  const clean = code.trim().toUpperCase();
  if (!clean) return { valid: false, error: 'Please enter a coupon code.' };
  const pool = couponsOverride && couponsOverride.length > 0 ? couponsOverride : FRONTEND_COUPONS;
  const now = Date.now();
  const found = pool.find(
    (c) =>
      c.code.toUpperCase() === clean &&
      c.active &&
      (!c.expiresAt || new Date(`${c.expiresAt}T23:59:59Z`).getTime() >= now) &&
      (!c.usageLimit || c.usageCount < c.usageLimit),
  );
  if (!found) {
    return {
      valid: false,
      error: 'Invalid or inactive coupon code.',
    };
  }
  if (subtotal < found.minOrderAmount) {
    return {
      valid: false,
      error: `Add ₹${found.minOrderAmount - subtotal} more to unlock ${found.code} (min. order ₹${found.minOrderAmount}).`,
    };
  }
  const rawDiscount =
    found.type === 'percent' ? Math.round((subtotal * found.value) / 100) : found.value;
  const discount = Math.min(subtotal, found.maxDiscount > 0 ? Math.min(rawDiscount, found.maxDiscount) : rawDiscount);
  return { valid: true, coupon: found, discount };
}

export function calculateFrontendCheckout(params: {
  items: CartItem[];
  couponCode?: string | null;
  shippingState: string;
  shippingPinCode?: string;
  shippingMethodId?: string;
  paymentMethod: PaymentMethod;
  coupons?: Coupon[];
  shippingZones?: ShippingZone[];
  gstSettings?: {
    storeState: string;
    defaultGstRate: number;
    pricesIncludeGst: boolean;
    gstEnabled: boolean;
  };
}): FrontendCheckoutSummary {
  const subtotal = params.items.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0);

  let discount = 0;
  if (params.couponCode) {
    const res = validateFrontendCoupon(params.couponCode, subtotal, params.coupons);
    if (res.valid) discount = res.discount;
  }

  const discountedSubtotal = Math.max(0, subtotal - discount);

  const normalizedState = params.shippingState.trim().toLowerCase();
  const normalizedPin = (params.shippingPinCode || '').trim();

  const zonesPool =
    params.shippingZones && params.shippingZones.length > 0
      ? params.shippingZones.filter((z) => z.active)
      : FRONTEND_SHIPPING_ZONES;

  const sortedZones = [...zonesPool].sort((a, b) => a.priority - b.priority);
  const byPin =
    normalizedPin.length >= 2
      ? sortedZones.find((z) => z.pinPrefixes.some((p) => p && normalizedPin.startsWith(p.trim())))
      : undefined;
  const byState = normalizedState
    ? sortedZones.find((z) => z.states.some((st) => st.trim().toLowerCase() === normalizedState))
    : undefined;
  const matchedZone =
    byPin ||
    byState ||
    sortedZones.find((z) => z.isDefault) ||
    sortedZones[0] ||
    FRONTEND_SHIPPING_ZONES[FRONTEND_SHIPPING_ZONES.length - 1];

  const activeZoneMethods = matchedZone.methods.filter((m) => m.active);
  const methodsToCalc = activeZoneMethods.length > 0 ? activeZoneMethods : matchedZone.methods;

  const availableMethods: CalculatedShippingMethod[] = methodsToCalc.map((m) => {
    const qualifiesForFreeShipping =
      m.methodType === 'free_shipping' ||
      (m.freeShippingMinOrder !== undefined &&
        m.freeShippingMinOrder !== null &&
        discountedSubtotal >= m.freeShippingMinOrder);
    return {
      ...m,
      effectiveRate: qualifiesForFreeShipping ? 0 : m.rate,
      qualifiesForFreeShipping,
    };
  });

  const selectedMethod =
    availableMethods.find((m) => m.id === params.shippingMethodId) || availableMethods[0];

  const shippingFee = discountedSubtotal === 0 ? 0 : selectedMethod?.effectiveRate ?? 0;
  const codFee =
    params.paymentMethod === 'Cash on Delivery' && selectedMethod?.codEnabled ? selectedMethod.codFee : 0;

  const gstEnabled = params.gstSettings ? params.gstSettings.gstEnabled : true;
  const pricesIncludeGst = params.gstSettings ? params.gstSettings.pricesIncludeGst : true;
  const gstRate = params.gstSettings ? params.gstSettings.defaultGstRate : 12;
  const storeOriginState = (params.gstSettings?.storeState || 'Madhya Pradesh').trim().toLowerCase();
  const isIntraState = Boolean(normalizedState && storeOriginState && normalizedState === storeOriginState);

  let gst: GstBreakdown;
  if (!gstEnabled || discountedSubtotal <= 0) {
    gst = {
      gstType: 'EXEMPT',
      gstRate: 0,
      taxableAmount: discountedSubtotal,
      cgstAmount: 0,
      sgstAmount: 0,
      igstAmount: 0,
      gstAmount: 0,
      pricesIncludeGst,
    };
  } else {
    const gstAmount = pricesIncludeGst
      ? Math.round((discountedSubtotal * gstRate) / (100 + gstRate))
      : Math.round((discountedSubtotal * gstRate) / 100);
    const taxableAmount = pricesIncludeGst ? Math.max(0, discountedSubtotal - gstAmount) : discountedSubtotal;
    const cgstAmount = isIntraState ? Math.floor(gstAmount / 2) : 0;
    const sgstAmount = isIntraState ? gstAmount - cgstAmount : 0;
    const igstAmount = isIntraState ? 0 : gstAmount;
    gst = {
      gstType: isIntraState ? 'CGST+SGST' : 'IGST',
      gstRate,
      taxableAmount,
      cgstAmount,
      sgstAmount,
      igstAmount,
      gstAmount,
      pricesIncludeGst,
    };
  }

  const taxAddition = gst.pricesIncludeGst ? 0 : gst.gstAmount;

  return {
    subtotal,
    discount,
    discountedSubtotal,
    shippingZone: { id: matchedZone.id, name: matchedZone.name },
    selectedShippingMethod: selectedMethod,
    availableShippingMethods: availableMethods,
    shippingFee,
    codFee,
    gst,
    gstAmount: gst.gstAmount,
    totalAmount: discountedSubtotal + taxAddition + shippingFee + codFee,
  };
}

export function formatEstimatedDeliveryWindow(minDays: number, maxDays: number): string {
  const start = new Date(Date.now() + minDays * 86400 * 1000);
  const end = new Date(Date.now() + maxDays * 86400 * 1000);
  const fmt = (d: Date) =>
    d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return `${fmt(start)} – ${fmt(end)}`;
}

export function loadFrontendOrders(): Order[] {
  try {
    const raw = localStorage.getItem(FRONTEND_ORDERS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (o): o is Order =>
        Boolean(o && typeof o === 'object' && typeof o.id === 'string' && typeof o.orderNumber === 'string'),
    );
  } catch {
    return [];
  }
}

export function saveFrontendOrder(order: Order): Order[] {
  const existing = loadFrontendOrders();
  if (!order || typeof order !== 'object' || typeof order.id !== 'string' || !order.id) {
    return existing;
  }
  const next = [order, ...existing.filter((o) => o && o.id !== order.id)];
  try {
    localStorage.setItem(FRONTEND_ORDERS_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function updateFrontendOrder(orderId: string, updater: (order: Order) => Order): Order | null {
  if (!orderId) return null;
  const existing = loadFrontendOrders();
  let updated: Order | null = null;
  const next = existing.map((o) => {
    if (o && o.id === orderId) {
      updated = updater(o);
      return updated;
    }
    return o;
  });
  if (updated) {
    try {
      localStorage.setItem(FRONTEND_ORDERS_KEY, JSON.stringify(next));
    } catch {}
  }
  return updated;
}

export interface SavedFrontendCustomer {
  name: string;
  email: string;
  phone: string;
  gstin?: string;
}

export function loadFrontendCustomer(): SavedFrontendCustomer | null {
  try {
    const raw = localStorage.getItem(FRONTEND_CUSTOMER_KEY);
    return raw ? (JSON.parse(raw) as SavedFrontendCustomer) : null;
  } catch {
    return null;
  }
}

export function saveFrontendCustomer(customer: SavedFrontendCustomer): void {
  try {
    localStorage.setItem(FRONTEND_CUSTOMER_KEY, JSON.stringify(customer));
  } catch {}
}

export function loadFrontendAddresses(): Address[] {
  try {
    const raw = localStorage.getItem(FRONTEND_ADDRESSES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Address[]) : [];
  } catch {
    return [];
  }
}

export function saveFrontendAddress(addr: Omit<Address, 'id'>): Address[] {
  const existing = loadFrontendAddresses();
  const duplicate = existing.find(
    (a) =>
      a.line1.trim().toLowerCase() === addr.line1.trim().toLowerCase() &&
      a.pinCode.trim() === addr.pinCode.trim(),
  );
  if (duplicate) return existing;
  const created: Address = {
    ...addr,
    id: `addr_${Date.now().toString(36)}`,
  };
  const next = [created, ...existing].slice(0, 6);
  try {
    localStorage.setItem(FRONTEND_ADDRESSES_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function createFrontendOrderObject(params: {
  items: CartItem[];
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: OrderAddress;
  billingAddress: OrderAddress;
  customerGstin?: string | null;
  couponCode?: string | null;
  paymentMethod: PaymentMethod;
  paymentReference: string;
  gatewayOrderId?: string | null;
  paymentChannelLabel: string;
  summary: FrontendCheckoutSummary;
}): Order {
  const now = new Date();
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  const orderNumber = `EKG-${String(now.getFullYear()).slice(-2)}${String(now.getMonth() + 1).padStart(2, '0')}-${rand}`;
  const trackingNumber = `EKGTRK${Date.now().toString().slice(-6)}${rand.slice(0, 2)}`;
  const isCod = params.paymentMethod === 'Cash on Delivery';
  const estWindow = formatEstimatedDeliveryWindow(
    params.summary.selectedShippingMethod.estimatedDaysMin,
    params.summary.selectedShippingMethod.estimatedDaysMax,
  );

  const initialStatus: OrderStatus = 'Confirmed';
  return {
    id: `ord_${Date.now().toString(36)}_${rand.toLowerCase()}`,
    orderNumber,
    customerName: params.customerName.trim(),
    customerEmail: params.customerEmail.trim().toLowerCase(),
    customerPhone: params.customerPhone.trim(),
    shippingAddress: params.shippingAddress,
    billingAddress: params.billingAddress,
    customerGstin: params.customerGstin || null,
    items: params.items,
    subtotal: params.summary.subtotal,
    discount: params.summary.discount,
    couponCode: params.couponCode || null,
    shippingZoneName: params.summary.shippingZone.name,
    shippingMethodName: params.summary.selectedShippingMethod.name,
    shippingFee: params.summary.shippingFee,
    codFee: params.summary.codFee,
    taxableAmount: params.summary.gst.taxableAmount,
    gstType: params.summary.gst.gstType,
    gstRate: params.summary.gst.gstRate,
    cgstAmount: params.summary.gst.cgstAmount,
    sgstAmount: params.summary.gst.sgstAmount,
    igstAmount: params.summary.gst.igstAmount,
    gstAmount: params.summary.gstAmount,
    totalAmount: params.summary.totalAmount,
    paymentMethod: params.paymentMethod,
    paymentStatus: isCod ? 'Pending COD' : 'Paid',
    paymentReference: params.paymentReference,
    gatewayOrderId: isCod ? null : params.gatewayOrderId || null,
    gatewayPaymentId: isCod ? null : params.paymentReference,
    status: initialStatus,
    trackingNumber,
    estimatedDelivery: estWindow,
    refundAmount: 0,
    refundStatus: 'None',
    notes: [
      {
        id: `note_${Date.now()}`,
        orderId: orderNumber,
        authorName: 'Ekagra Dispatch Desk',
        authorRole: 'admin',
        note: isCod
          ? `Cash on Delivery order confirmed (${params.summary.selectedShippingMethod.name}). Please keep ₹${params.summary.totalAmount} ready at delivery.`
          : `Payment received via ${params.paymentChannelLabel} (${params.paymentReference}). Queued for flat-mailer packing at Gwalior Press.`,
        isCustomerVisible: true,
        createdAt: now.toISOString(),
      },
    ],
    timeline: [
      {
        status: 'Confirmed',
        timestamp: now.toISOString(),
        note: isCod
          ? 'COD Order confirmed — queued at Gwalior studio'
          : `Paid ₹${params.summary.totalAmount} via ${params.paymentChannelLabel}`,
      },
    ],
    emailConfirmationSent: true,
    createdAt: now.toISOString(),
  };
}
