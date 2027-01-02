import type { CartItem, Product } from '../types';

export const FREE_SHIPPING_THRESHOLD = 0;
export const STANDARD_SHIPPING_FEE = 0;
export const WALL_CALENDAR_PRICE = 199;
export const TABLE_CALENDAR_PRICE = 249;

export const FRONTEND_PRODUCTS: Product[] = [
  {
    id: 'jan-2027',
    slug: 'january-2027-radha-naam-edition',
    sku: 'EKG-2027-002',
    name: 'जनवरी 2027 · Radha Naam Wall Calendar Edition',
    categorySlug: 'devotional-2027',
    categoryName: '2027 Devotional Calendar',
    shortDescription: 'नाम ही जीवन है, नाम ही आधार है · Vikram Samvat 2083 devotional plate.',
    description:
      'Full 14-page 2027 Calendar edition highlighting the January 2027 Radha Naam plate on heavy glossy paper stock (48 × 73 cm) packed flat in protective rigid mailers.',
    price: WALL_CALENDAR_PRICE,
    compareAtPrice: 299,
    dimensions: 'Width 48 cm · Length 73 cm',
    sizes: ['48 × 73 cm Wall Edition'],
    paperQualities: ['Heavy Glossy Paper (14 Pages Front & Back)'],
    pageCount: 14,
    designs: [{ name: 'Radha Naam Classic', hex: '#9A3412' }],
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
    stock: 180,
    lowStockThreshold: 20,
    status: 'published',
    deliveryDaysMin: 5,
    deliveryDaysMax: 10,
    createdAt: '2026-12-02T10:00:00Z',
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
    price: TABLE_CALENDAR_PRICE,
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
    stock: 200,
    lowStockThreshold: 20,
    status: 'published',
    deliveryDaysMin: 5,
    deliveryDaysMax: 10,
    createdAt: '2026-12-25T02:00:00Z',
  },
];

export function resolveCalendarUnitPrice(
  item: Pick<CartItem, 'productId' | 'slug' | 'unitPrice'>,
  products?: Product[],
): number {
  const matched = products?.find((p) => p.id === item.productId || p.slug === item.slug);
  if (matched && Number.isFinite(matched.price) && matched.price > 0) {
    return matched.price;
  }
  if (item.productId === 'desk-2027' || item.slug.includes('desk')) {
    return TABLE_CALENDAR_PRICE;
  }
  if (item.productId === 'jan-2027' || item.slug.includes('january-2027')) {
    return WALL_CALENDAR_PRICE;
  }
  return item.unitPrice;
}

export function syncCartPricesWithProducts(items: CartItem[], products: Product[]): CartItem[] {
  let changed = false;
  const next = items.map((item) => {
    const resolvedPrice = resolveCalendarUnitPrice(item, products);
    if (item.unitPrice === resolvedPrice) return item;
    changed = true;
    return { ...item, unitPrice: resolvedPrice };
  });
  return changed ? next : items;
}

export function calculateSimpleTotals(
  items: CartItem[],
  products?: Product[],
): {
  subtotal: number;
  shippingFee: number;
  totalAmount: number;
} {
  const subtotal = items.reduce(
    (sum, item) => sum + resolveCalendarUnitPrice(item, products) * item.quantity,
    0,
  );
  const shippingFee = 0;
  return {
    subtotal,
    shippingFee,
    totalAmount: subtotal + shippingFee,
  };
}
