export interface Category {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  description: string;
  imageUrl?: string;
  artworkVariant?: ArtworkVariant;
  displayOrder: number;
}

export type ArtworkVariant =
  | 'desk-minimal'
  | 'monthly-swiss'
  | 'monthly-pad'
  | 'yearly-chart'
  | 'yearly-linear'
  | 'business-slate'
  | 'motivational-stoic'
  | 'motivational-type'
  | 'festival-heritage'
  | 'festival-miniature';

export interface ProductDesignOption {
  name: string;
  hex: string;
}

export interface Product {
  id: string;
  slug: string;
  sku: string;
  name: string;
  categorySlug: string;
  categoryName: string;
  shortDescription: string;
  description: string;
  price: number;
  compareAtPrice: number;
  dimensions: string;
  sizes: string[];
  paperQualities: string[];
  pageCount: number;
  designs: ProductDesignOption[];
  images: string[];
  artworkVariant?: ArtworkVariant;
  hsnCode?: string;
  gstRate?: number;
  rating: number;
  reviewCount: number;
  stock: number;
  lowStockThreshold?: number;
  status?: 'published' | 'draft' | 'archived';
  isFeatured: boolean;
  isBestSeller: boolean;
  isNewArrival: boolean;
  isSeasonalOffer: boolean;
  deliveryDaysMin: number;
  deliveryDaysMax: number;
  createdAt: string;
}

export interface InventoryLog {
  id: string;
  productId: string;
  sku: string;
  productName: string;
  changeQty: number;
  previousStock: number;
  newStock: number;
  reason: 'order_placed' | 'order_cancelled' | 'order_refunded' | 'manual_adjustment' | 'restock';
  referenceId?: string;
  note: string;
  actorEmail: string;
  createdAt: string;
}

export interface Review {
  id: string;
  productId: string;
  productName: string;
  userId?: string | null;
  userName: string;
  userCity?: string;
  rating: number;
  title: string;
  comment: string;
  verifiedPurchase: boolean;
  status: 'approved' | 'pending' | 'hidden';
  createdAt: string;
}

export interface Coupon {
  id: string;
  code: string;
  description: string;
  type: 'percent' | 'flat';
  value: number;
  minOrderAmount: number;
  maxDiscount: number;
  usageLimit?: number | null;
  active: boolean;
  usageCount: number;
  expiresAt: string;
}

export interface ShippingMethod {
  id: string;
  zoneId: string;
  name: string;
  description: string;
  methodType: 'flat_rate' | 'free_shipping' | 'express';
  rate: number;
  freeShippingMinOrder?: number | null;
  codEnabled: boolean;
  codFee: number;
  estimatedDaysMin: number;
  estimatedDaysMax: number;
  active: boolean;
}

export interface ShippingZone {
  id: string;
  name: string;
  states: string[];
  pinPrefixes: string[];
  isDefault: boolean;
  priority: number;
  active: boolean;
  methods: ShippingMethod[];
}

export interface GstSettings {
  storeState: string;
  storeGstin: string;
  legalName: string;
  defaultGstRate: number;
  defaultHsnCode: string;
  pricesIncludeGst: boolean;
  gstEnabled: boolean;
  updatedAt: string;
}

export interface GstBreakdown {
  gstType: 'CGST+SGST' | 'IGST' | 'EXEMPT';
  gstRate: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  gstAmount: number;
  pricesIncludeGst: boolean;
}

export interface ImportantDate {
  id: string;
  month: number; // 0-11
  day: number; // 1-31
  label: string;
  color: string;
}

export type CustomTemplateId = 'editorial' | 'classic' | 'executive' | 'heritage';

export interface CustomCalendarConfig {
  title: string;
  subtitle: string;
  template: CustomTemplateId;
  size: string;
  paperQuality: string;
  accentColor: string;
  fontFamily: 'serif' | 'sans' | 'mono';
  year: number;
  coverPhotoDataUrl?: string;
  monthPhotos: Record<number, string>;
  logoDataUrl?: string;
  importantDates: ImportantDate[];
}

export interface CartItem {
  id: string;
  productId: string;
  slug: string;
  name: string;
  image?: string;
  artworkVariant?: ArtworkVariant;
  unitPrice: number;
  quantity: number;
  selectedSize: string;
  selectedPaper: string;
  selectedDesign: string;
  customConfig?: CustomCalendarConfig | null;
}

export interface Address {
  id: string;
  label: string;
  addressType?: 'shipping' | 'billing' | 'both';
  fullName: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pinCode: string;
  gstin?: string;
  isDefault?: boolean;
}

export type UserRole = 'customer' | 'manager' | 'admin';

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  addresses: Address[];
  wishlist: string[];
  cart?: CartItem[];
  createdAt: string;
}

export type OrderStatus =
  | 'Pending Payment'
  | 'Confirmed'
  | 'In Production'
  | 'Quality Check'
  | 'Shipped'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Cancelled'
  | 'Refunded';

export type PaymentMethod =
  | 'UPI'
  | 'Google Pay'
  | 'PhonePe'
  | 'Paytm'
  | 'Card'
  | 'Net Banking'
  | 'Cash on Delivery';

export type PaymentStatus =
  | 'Pending'
  | 'Paid'
  | 'Pending COD'
  | 'Failed'
  | 'Partially Refunded'
  | 'Refunded';

export interface OrderTimelineEntry {
  status: string;
  timestamp: string;
  note: string;
}

export interface OrderNote {
  id: string;
  orderId: string;
  authorName: string;
  authorRole: UserRole;
  note: string;
  isCustomerVisible: boolean;
  createdAt: string;
}

export interface PaymentTransaction {
  id: string;
  orderId: string | null;
  orderNumber: string | null;
  razorpayOrderId: string;
  razorpayPaymentId: string | null;
  razorpaySignature?: string | null;
  amount: number;
  currency: string;
  status: 'created' | 'authorized' | 'captured' | 'failed' | 'refunded' | 'partially_refunded';
  method: string;
  refundId?: string | null;
  refundAmount: number;
  errorReason?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OrderAddress {
  fullName?: string;
  phone?: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pinCode: string;
}

export interface Order {
  id: string;
  orderNumber: string;
  userId?: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: OrderAddress;
  billingAddress?: OrderAddress;
  customerGstin?: string | null;
  items: CartItem[];
  subtotal: number;
  discount: number;
  couponCode?: string | null;
  shippingZoneName?: string | null;
  shippingMethodName?: string | null;
  shippingFee: number;
  codFee: number;
  taxableAmount?: number;
  gstType?: 'CGST+SGST' | 'IGST' | 'EXEMPT';
  gstRate?: number;
  cgstAmount?: number;
  sgstAmount?: number;
  igstAmount?: number;
  gstAmount: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentReference: string;
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  status: OrderStatus;
  trackingNumber: string;
  estimatedDelivery: string;
  refundAmount?: number;
  refundStatus?: 'None' | 'Partial' | 'Full';
  notes?: OrderNote[];
  timeline: OrderTimelineEntry[];
  emailConfirmationSent: boolean;
  createdAt: string;
}

export interface ContactMessage {
  id: string;
  name: string;
  email: string;
  phone?: string;
  subject: string;
  message: string;
  status: 'new' | 'resolved';
  createdAt: string;
}

export interface NewsletterSubscriber {
  id: string;
  email: string;
  createdAt: string;
}

export interface AdminCustomerSummary {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  orderCount: number;
  totalSpent: number;
  lastOrderAt: string | null;
  createdAt: string;
}

export interface AdminAnalytics {
  totalRevenue: number;
  netRevenue: number;
  totalRefunded: number;
  totalGstCollected: number;
  totalOrders: number;
  paidOrders: number;
  averageOrderValue: number;
  totalCustomers: number;
  totalProducts: number;
  lowStockProducts: Product[];
  monthlySales: { month: string; revenue: number; orders: number }[];
  categoryBreakdown: { category: string; revenue: number; units: number }[];
  bestSellers: {
    productId: string;
    name: string;
    categoryName: string;
    unitsSold: number;
    revenue: number;
    stock: number;
  }[];
  ordersByStatus: Record<string, number>;
  recentTransactions: PaymentTransaction[];
}
