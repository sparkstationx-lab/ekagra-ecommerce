export type ArtworkVariant = string;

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
  designs: { name: string; hex: string }[];
  images: string[];
  artworkVariant?: string;
  hsnCode?: string;
  gstRate?: number;
  stock: number;
  lowStockThreshold?: number;
  status?: 'published' | 'draft' | 'archived';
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

export interface CartItem {
  id: string;
  productId: string;
  slug: string;
  name: string;
  image?: string;
  artworkVariant?: string;
  unitPrice: number;
  quantity: number;
  selectedSize: string;
  selectedPaper: string;
  selectedDesign: string;
}

export type PaymentMethod = 'Razorpay' | 'Cash on Delivery';

export type PaymentStatus =
  | 'Pending'
  | 'Paid'
  | 'Pending COD'
  | 'Failed'
  | 'Partially Refunded'
  | 'Refunded';

export type OrderStatus =
  | 'Pending Payment'
  | 'Confirmed'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled'
  | 'Refunded';

export interface OrderTimelineEntry {
  status: string;
  timestamp: string;
  note: string;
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
  idempotencyKey?: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: OrderAddress;
  billingAddress?: OrderAddress;
  items: CartItem[];
  subtotal: number;
  discount: number;
  shippingFee: number;
  codFee: number;
  gstAmount: number;
  totalAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  paymentReference: string;
  gatewayOrderId?: string | null;
  gatewayPaymentId?: string | null;
  status: OrderStatus;
  trackingNumber: string;
  estimatedDelivery: string;
  refundAmount?: number;
  refundStatus?: 'None' | 'Partial' | 'Full';
  stockDeducted?: boolean;
  shiprocketOrderId?: string | null;
  shiprocketShipmentId?: string | null;
  awbCode?: string | null;
  courierCompanyId?: string | null;
  courierName?: string | null;
  trackingUrl?: string | null;
  labelUrl?: string | null;
  pickupScheduledAt?: string | null;
  shipmentStatus?: string | null;
  shiprocketSyncedAt?: string | null;
  timeline: OrderTimelineEntry[];
  createdAt: string;
}

export interface PaymentTransaction {
  id: string;
  orderId: string | null;
  orderNumber: string | null;
  gatewayOrderId: string;
  gatewayPaymentId: string | null;
  gatewaySignature?: string | null;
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

export type UserRole = 'admin' | 'manager' | 'customer';
