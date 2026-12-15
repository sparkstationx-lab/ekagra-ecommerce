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
    name: '2027 Devotional Calendars',
    tagline: '14-page archival wall editions printed in Gwalior',
    description:
      'Fine devotional artwork and Vikram Samvat 2083–84 Panchang wall calendars crafted on heavy glossy archival paper.',
    imageUrl: '/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.30_2a33055b.jpeg',
    artworkVariant: 'festival-heritage',
    displayOrder: 1,
  },
  {
    id: 'cat-vrindavan-editions',
    slug: 'vrindavan-editions',
    name: 'Shri Vrindavan Editions',
    tagline: 'Sacred temple darshan sheets with Hindi Panchang',
    description:
      'Dedicated editions featuring Shri Vrindavan Dham, Barsana, Shri Radha Vallabh Mandir, and Shri Banke Bihari Ji Mandir.',
    imageUrl: '/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.31__1__045c76a7.jpeg',
    artworkVariant: 'festival-miniature',
    displayOrder: 2,
  },
];

export const FRONTEND_PRODUCTS: Product[] = [
  {
    id: 'cover-2027',
    slug: 'shri-radha-krishna-2027-cover-edition',
    sku: 'EKG-2027-001',
    name: 'Shri Radha Krishna & Sant Shri Hit Premanand Ji · 2027 Calendar',
    categorySlug: 'devotional-2027',
    categoryName: '2027 Devotional Calendars',
    shortDescription:
      'Complete 14-page (front & back) 2027 devotional calendar featuring the ornamental floral gold frame cover plate.',
    description:
      'Printed in-house at Ekagra Print & Publishing, Gwalior on heavy glossy archival stock. Includes 14 full-color pages (front & back) with clear Hindi & English dates, Vikram Samvat 2083–84 Panchang, Ekadashi & major vrat-tyohar markings.',
    price: 199,
    compareAtPrice: 299,
    dimensions: 'Width 48 cm · Length 73 cm',
    sizes: ['Standard Wall (48 × 73 cm)'],
    paperQualities: ['300 GSM Archival Gloss', '350 GSM Cotton Matte'],
    pageCount: 14,
    designs: [
      { name: 'Ornamental Gold Frame', hex: '#D97706' },
      { name: 'Saffron Heritage Border', hex: '#EA580C' },
    ],
    images: [
      '/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.30_2a33055b.jpeg',
      '/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.32__1__7397d802.jpeg',
    ],
    artworkVariant: 'festival-heritage',
    hsnCode: '4910',
    gstRate: 12,
    rating: 4.9,
    reviewCount: 42,
    stock: 250,
    lowStockThreshold: 20,
    status: 'published',
    isFeatured: true,
    isBestSeller: true,
    isNewArrival: true,
    isSeasonalOffer: false,
    deliveryDaysMin: 4,
    deliveryDaysMax: 7,
    createdAt: '2026-12-01T10:00:00.000Z',
  },
  {
    id: 'jan-2027',
    slug: 'january-2027-radha-naam-edition',
    sku: 'EKG-2027-002',
    name: 'जनवरी 2027 · Radha Naam Wall Calendar Edition',
    categorySlug: 'devotional-2027',
    categoryName: '2027 Devotional Calendars',
    shortDescription:
      'नाम ही जीवन है, नाम ही आधार है — 14-page 2027 Vikram Samvat 2083 devotional calendar.',
    description:
      'Crafted for homes, mandirs, and thoughtful gifting across India. Features crisp Devanagari typography, daily tithi details, and protective flat rigid mailer shipping from Gwalior.',
    price: 199,
    compareAtPrice: 299,
    dimensions: 'Width 48 cm · Length 73 cm',
    sizes: ['Standard Wall (48 × 73 cm)'],
    paperQualities: ['300 GSM Archival Gloss', '350 GSM Cotton Matte'],
    pageCount: 14,
    designs: [{ name: 'Radha Naam Saffron', hex: '#C2410C' }],
    images: ['/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.32__1__7397d802.jpeg'],
    artworkVariant: 'festival-heritage',
    hsnCode: '4910',
    gstRate: 12,
    rating: 4.9,
    reviewCount: 31,
    stock: 220,
    lowStockThreshold: 20,
    status: 'published',
    isFeatured: true,
    isBestSeller: true,
    isNewArrival: true,
    isSeasonalOffer: false,
    deliveryDaysMin: 4,
    deliveryDaysMax: 7,
    createdAt: '2026-12-02T10:00:00.000Z',
  },
  {
    id: 'feb-2027',
    slug: 'february-2027-shri-vrindavan-dham',
    sku: 'EKG-2027-003',
    name: 'फरवरी 2027 · Shri Vrindavan Dham Calendar Edition',
    categorySlug: 'vrindavan-editions',
    categoryName: 'Shri Vrindavan Editions',
    shortDescription:
      'श्री वृन्दावन धाम प्रवेश द्वार · बाँके बिहारी जी — 14-page full-color 2027 wall calendar.',
    description:
      'Celebrating Shri Vrindavan Dham with rich print fidelity, spacious monthly date blocks, and traditional Hindu Panchang festival highlights.',
    price: 199,
    compareAtPrice: 299,
    dimensions: 'Width 48 cm · Length 73 cm',
    sizes: ['Standard Wall (48 × 73 cm)'],
    paperQualities: ['300 GSM Archival Gloss', '350 GSM Cotton Matte'],
    pageCount: 14,
    designs: [{ name: 'Vrindavan Crimson Gold', hex: '#B91C1C' }],
    images: ['/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.31__1__045c76a7.jpeg'],
    artworkVariant: 'festival-miniature',
    hsnCode: '4910',
    gstRate: 12,
    rating: 4.8,
    reviewCount: 24,
    stock: 185,
    lowStockThreshold: 20,
    status: 'published',
    isFeatured: true,
    isBestSeller: false,
    isNewArrival: true,
    isSeasonalOffer: true,
    deliveryDaysMin: 4,
    deliveryDaysMax: 7,
    createdAt: '2026-12-03T10:00:00.000Z',
  },
  {
    id: 'mar-2027',
    slug: 'march-2027-shri-radha-rani-barsana',
    sku: 'EKG-2027-004',
    name: 'मार्च 2027 · Shri Radha Rani, Barsana Edition',
    categorySlug: 'vrindavan-editions',
    categoryName: 'Shri Vrindavan Editions',
    shortDescription:
      'बरसाना धाम · होली एवं प्रमुख व्रत-त्यौहार — 14-page 2027 archival wall calendar.',
    description:
      'Highlighting Barsana Dham and Holi festival traditions in Vikram Samvat 2083, finished with durable metal hanging strip and protective packaging.',
    price: 199,
    compareAtPrice: 299,
    dimensions: 'Width 48 cm · Length 73 cm',
    sizes: ['Standard Wall (48 × 73 cm)'],
    paperQualities: ['300 GSM Archival Gloss', '350 GSM Cotton Matte'],
    pageCount: 14,
    designs: [{ name: 'Barsana Marigold', hex: '#CA8A04' }],
    images: ['/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.31_d549da08.jpeg'],
    artworkVariant: 'festival-miniature',
    hsnCode: '4910',
    gstRate: 12,
    rating: 4.9,
    reviewCount: 19,
    stock: 190,
    lowStockThreshold: 20,
    status: 'published',
    isFeatured: false,
    isBestSeller: true,
    isNewArrival: false,
    isSeasonalOffer: true,
    deliveryDaysMin: 4,
    deliveryDaysMax: 7,
    createdAt: '2026-12-04T10:00:00.000Z',
  },
  {
    id: 'apr-2027',
    slug: 'april-2027-shri-radha-vallabh-mandir',
    sku: 'EKG-2027-005',
    name: 'अप्रैल 2027 · Shri Radha Vallabh Mandir Edition',
    categorySlug: 'vrindavan-editions',
    categoryName: 'Shri Vrindavan Editions',
    shortDescription:
      'श्री राधा वल्लभ मंदिर · पंचांग व राशिफल — 14-page Vikram Samvat 2083–84 edition.',
    description:
      'Includes complete monthly Panchang, Rashifal, Ekadashi calendar, and vibrant Shri Radha Vallabh Mandir artwork printed in Gwalior.',
    price: 199,
    compareAtPrice: 299,
    dimensions: 'Width 48 cm · Length 73 cm',
    sizes: ['Standard Wall (48 × 73 cm)'],
    paperQualities: ['300 GSM Archival Gloss', '350 GSM Cotton Matte'],
    pageCount: 14,
    designs: [{ name: 'Mandir Saffron Ivory', hex: '#92400E' }],
    images: ['/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.32_beea687a.jpeg'],
    artworkVariant: 'festival-heritage',
    hsnCode: '4910',
    gstRate: 12,
    rating: 4.8,
    reviewCount: 17,
    stock: 170,
    lowStockThreshold: 20,
    status: 'published',
    isFeatured: false,
    isBestSeller: false,
    isNewArrival: true,
    isSeasonalOffer: false,
    deliveryDaysMin: 4,
    deliveryDaysMax: 7,
    createdAt: '2026-12-05T10:00:00.000Z',
  },
  {
    id: 'aug-2027',
    slug: 'august-2027-shri-banke-bihari-ji-mandir',
    sku: 'EKG-2027-006',
    name: 'अगस्त 2027 · Shri Banke Bihari Ji Mandir Edition',
    categorySlug: 'vrindavan-editions',
    categoryName: 'Shri Vrindavan Editions',
    shortDescription:
      'श्री बाँके बिहारी जी मंदिर, वृन्दावन — Janmashtami & festive 14-page 2027 calendar.',
    description:
      'Collector devotional wall edition celebrating Shri Banke Bihari Ji Mandir, Vrindavan with Vikram Samvat 2084 Panchang and festive milestones.',
    price: 199,
    compareAtPrice: 299,
    dimensions: 'Width 48 cm · Length 73 cm',
    sizes: ['Standard Wall (48 × 73 cm)'],
    paperQualities: ['300 GSM Archival Gloss', '350 GSM Cotton Matte'],
    pageCount: 14,
    designs: [{ name: 'Vrindavan Royal Indigo', hex: '#1E3A8A' }],
    images: ['/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.31__2__d389405a.jpeg'],
    artworkVariant: 'festival-miniature',
    hsnCode: '4910',
    gstRate: 12,
    rating: 5.0,
    reviewCount: 28,
    stock: 210,
    lowStockThreshold: 20,
    status: 'published',
    isFeatured: true,
    isBestSeller: true,
    isNewArrival: false,
    isSeasonalOffer: true,
    deliveryDaysMin: 4,
    deliveryDaysMax: 7,
    createdAt: '2026-12-06T10:00:00.000Z',
  },
];

export const FRONTEND_REVIEWS: Review[] = [
  {
    id: 'rev-1',
    productId: 'cover-2027',
    productName: 'Shri Radha Krishna 2027 Calendar',
    userName: 'Ananya Sharma',
    userCity: 'Jaipur',
    rating: 5,
    title: 'Sharp colors & sturdy glossy pages',
    comment:
      'The gold border and Devanagari Panchang dates are super crisp. Packed flat in a strong mailer so there was not a single crease.',
    verifiedPurchase: true,
    status: 'approved',
    createdAt: '2026-12-08T09:15:00.000Z',
  },
  {
    id: 'rev-2',
    productId: 'feb-2027',
    productName: 'Shri Vrindavan Dham Edition',
    userName: 'Rajesh Agrawal',
    userCity: 'Gwalior',
    rating: 5,
    title: 'Ordered 10 copies for family gifting',
    comment:
      'Beautiful darshan sheets and timely delivery within 2 days inside Madhya Pradesh. Everyone in our family loved the print quality.',
    verifiedPurchase: true,
    status: 'approved',
    createdAt: '2026-12-09T14:20:00.000Z',
  },
  {
    id: 'rev-3',
    productId: 'aug-2027',
    productName: 'Shri Banke Bihari Ji Edition',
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
        estimatedDaysMin: 2,
        estimatedDaysMax: 3,
        active: true,
      },
      {
        id: 'meth-mp-exp',
        zoneId: 'zone-mp',
        name: 'MP Next-Day Priority Courier',
        description: 'Fastest insured flat-mailer courier across MP',
        methodType: 'express',
        rate: 99,
        freeShippingMinOrder: 1499,
        codEnabled: true,
        codFee: 30,
        estimatedDaysMin: 1,
        estimatedDaysMax: 2,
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
        estimatedDaysMin: 3,
        estimatedDaysMax: 5,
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
        estimatedDaysMin: 2,
        estimatedDaysMax: 3,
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
        estimatedDaysMax: 7,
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
        estimatedDaysMin: 3,
        estimatedDaysMax: 5,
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
): { valid: true; coupon: Coupon; discount: number } | { valid: false; error: string } {
  const clean = code.trim().toUpperCase();
  if (!clean) return { valid: false, error: 'Please enter a coupon code.' };
  const found = FRONTEND_COUPONS.find((c) => c.code.toUpperCase() === clean && c.active);
  if (!found) {
    return {
      valid: false,
      error: 'Invalid coupon code. Try WELCOME15, FESTIVE20, or EKAGRA50.',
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
}): FrontendCheckoutSummary {
  const subtotal = params.items.reduce((sum, it) => sum + it.unitPrice * it.quantity, 0);

  let discount = 0;
  if (params.couponCode) {
    const res = validateFrontendCoupon(params.couponCode, subtotal);
    if (res.valid) discount = res.discount;
  }

  const discountedSubtotal = Math.max(0, subtotal - discount);

  const normalizedState = params.shippingState.trim().toLowerCase();
  const normalizedPin = (params.shippingPinCode || '').trim();

  const sortedZones = [...FRONTEND_SHIPPING_ZONES].sort((a, b) => a.priority - b.priority);
  const matchedZone =
    sortedZones.find(
      (z) =>
        (normalizedPin.length >= 2 && z.pinPrefixes.some((p) => normalizedPin.startsWith(p))) ||
        z.states.some((st) => st.toLowerCase() === normalizedState),
    ) ||
    sortedZones.find((z) => z.isDefault) ||
    sortedZones[0];

  const availableMethods: CalculatedShippingMethod[] = matchedZone.methods.map((m) => {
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

  const shippingFee = discountedSubtotal === 0 ? 0 : selectedMethod.effectiveRate;
  const codFee =
    params.paymentMethod === 'Cash on Delivery' && selectedMethod.codEnabled ? selectedMethod.codFee : 0;

  const isIntraState = normalizedState === 'madhya pradesh';
  const gstRate = 12;
  const gstAmount = discountedSubtotal > 0 ? Math.round((discountedSubtotal * gstRate) / (100 + gstRate)) : 0;
  const taxableAmount = Math.max(0, discountedSubtotal - gstAmount);
  const cgstAmount = isIntraState ? Math.floor(gstAmount / 2) : 0;
  const sgstAmount = isIntraState ? gstAmount - cgstAmount : 0;
  const igstAmount = isIntraState ? 0 : gstAmount;

  const gst: GstBreakdown = {
    gstType: isIntraState ? 'CGST+SGST' : 'IGST',
    gstRate,
    taxableAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    gstAmount,
    pricesIncludeGst: true,
  };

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
    gstAmount,
    totalAmount: discountedSubtotal + shippingFee + codFee,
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
    return Array.isArray(parsed) ? (parsed as Order[]) : [];
  } catch {
    return [];
  }
}

export function saveFrontendOrder(order: Order): Order[] {
  const existing = loadFrontendOrders();
  const next = [order, ...existing.filter((o) => o.id !== order.id)];
  try {
    localStorage.setItem(FRONTEND_ORDERS_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function updateFrontendOrder(orderId: string, updater: (order: Order) => Order): Order | null {
  const existing = loadFrontendOrders();
  let updated: Order | null = null;
  const next = existing.map((o) => {
    if (o.id === orderId) {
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
    razorpayPaymentId: isCod ? null : params.paymentReference,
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
