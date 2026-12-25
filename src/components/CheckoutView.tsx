import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
  Download,
  Lock,
  Mail,
  MapPin,
  MessageCircle,
  Minus,
  Package,
  Plus,
  Smartphone,
  Tag,
  Trash2,
  Truck,
  User,
} from 'lucide-react';
import type {
  Address,
  CartItem,
  Coupon,
  GstSettings,
  Order,
  OrderStatus,
  PaymentMethod,
  ShippingZone,
  UserProfile,
} from '../types';
import { INDIAN_STATES, downloadOrderInvoiceHtml, formatINR } from '../lib/format';
import {
  FRONTEND_COUPONS,
  calculateFrontendCheckout,
  createFrontendOrderObject,
  formatEstimatedDeliveryWindow,
  loadFrontendAddresses,
  loadFrontendCustomer,
  saveFrontendAddress,
  saveFrontendCustomer,
  saveFrontendOrder,
  updateFrontendOrder,
  validateFrontendCoupon,
} from '../lib/frontendStore';
import { CalendarVisual } from './CalendarVisual';
import { EkagraLogo } from './EkagraLogo';
import { ApiError, apiRequest } from '../lib/api';
import { loadRazorpayCheckoutScript } from '../lib/razorpayClient';

interface CheckoutViewProps {
  items: CartItem[];
  user: UserProfile | null;
  authToken: string | null;
  coupons?: Coupon[];
  shippingZones?: ShippingZone[];
  gstSettings?: GstSettings | null;
  onUpdateQty?: (itemId: string, delta: number) => void;
  onRemoveItem?: (itemId: string) => void;
  onOrderSuccess: (order: Order) => void;
  onViewOrders?: () => void;
  onBackToShop: () => void;
}

type CheckoutStep = 'customer' | 'delivery' | 'payment';

const PAYMENT_OPTIONS: {
  id: PaymentMethod;
  label: string;
  sub: string;
  group: 'upi' | 'card' | 'netbanking' | 'cod';
}[] = [
  { id: 'UPI', label: 'UPI ID / QR', sub: 'Scan QR or enter UPI ID · Zero fee', group: 'upi' },
  { id: 'Google Pay', label: 'Google Pay', sub: 'Instant GPay UPI collect request', group: 'upi' },
  { id: 'PhonePe', label: 'PhonePe', sub: 'Fast PhonePe UPI authorization', group: 'upi' },
  { id: 'Paytm', label: 'Paytm UPI', sub: 'Paytm UPI & linked bank accounts', group: 'upi' },
  { id: 'Card', label: 'Credit / Debit Card', sub: 'Visa, Mastercard, RuPay with 3DS OTP', group: 'card' },
  { id: 'Net Banking', label: 'Net Banking', sub: 'HDFC, ICICI, SBI, Axis, Kotak & more', group: 'netbanking' },
  { id: 'Cash on Delivery', label: 'Cash on Delivery (COD)', sub: 'Pay cash or UPI at your doorstep', group: 'cod' },
];

const DELIVERY_PIPELINE: { status: OrderStatus; label: string; detail: string }[] = [
  { status: 'Confirmed', label: 'Order Confirmed', detail: 'Order received & invoice generated' },
  { status: 'In Production', label: 'Printing at Press', detail: 'Prepared at Sikandar Kampoo press, Gwalior' },
  { status: 'Quality Check', label: 'Quality Check', detail: 'Flat-mailer inspection & moisture seal' },
  { status: 'Shipped', label: 'Shipped', detail: 'Handed over to tracked courier partner' },
  { status: 'Out for Delivery', label: 'Out for Delivery', detail: 'Courier en route to your PIN code' },
  { status: 'Delivered', label: 'Delivered', detail: 'Signed & delivered at doorstep' },
];

const BANKS = [
  'HDFC Bank',
  'ICICI Bank',
  'State Bank of India',
  'Axis Bank',
  'Kotak Mahindra Bank',
  'Punjab National Bank',
];

const BUSINESS_WHATSAPP_NUMBER = '918770636787';

function buildOrderWhatsAppMessage(order: Order): string {
  const isCod = order.paymentMethod === 'Cash on Delivery';
  const itemLines = order.items.map(
    (item, idx) =>
      `${idx + 1}. ${item.name} (${item.selectedSize}${item.selectedPaper ? `, ${item.selectedPaper}` : ''}) × ${item.quantity} — ${formatINR(item.unitPrice * item.quantity)}`,
  );

  const addressParts = [
    order.shippingAddress.line1,
    order.shippingAddress.line2,
    `${order.shippingAddress.city}, ${order.shippingAddress.state} - ${order.shippingAddress.pinCode}`,
  ].filter(Boolean);

  const lines = [
    isCod
      ? 'Namaste Ekagra, I would like to confirm my Cash on Delivery (COD) order:'
      : 'Namaste Ekagra, I have completed online payment and would like to finish my order:',
    '',
    `Order ID: ${order.orderNumber}`,
    `Tracking ID: ${order.trackingNumber}`,
    `Payment Method: ${order.paymentMethod} (${order.paymentStatus})`,
    ...(order.paymentReference ? [`Payment Ref: ${order.paymentReference}`] : []),
    '',
    'Items Ordered:',
    ...itemLines,
    '',
    `Subtotal: ${formatINR(order.subtotal)}`,
    ...(order.discount > 0 ? [`Discount${order.couponCode ? ` (${order.couponCode})` : ''}: -${formatINR(order.discount)}`] : []),
    `Delivery (${order.shippingMethodName}): ${order.shippingFee === 0 ? 'FREE' : formatINR(order.shippingFee)}`,
    ...(order.codFee > 0 ? [`COD Handling Fee: ${formatINR(order.codFee)}`] : []),
    `Total Amount: ${formatINR(order.totalAmount)}`,
    '',
    'Customer Information:',
    `Name: ${order.customerName}`,
    `Phone: +91 ${order.customerPhone}`,
    `Email: ${order.customerEmail}`,
    `Delivery Address: ${addressParts.join(', ')}`,
    ...(order.customerGstin ? [`GSTIN: ${order.customerGstin}`] : []),
  ];

  return lines.join('\n');
}

function buildOrderWhatsAppUrl(order: Order): string {
  return `https://wa.me/${BUSINESS_WHATSAPP_NUMBER}?text=${encodeURIComponent(
    buildOrderWhatsAppMessage(order),
  )}`;
}

function redirectToWhatsAppOrder(order: Order): string {
  const waUrl = buildOrderWhatsAppUrl(order);
  const link = document.createElement('a');
  link.href = waUrl;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return waUrl;
}

export function CheckoutView({
  items,
  user,
  authToken,
  coupons,
  shippingZones,
  gstSettings,
  onUpdateQty,
  onRemoveItem,
  onOrderSuccess,
  onViewOrders,
  onBackToShop,
}: CheckoutViewProps) {
  const savedCustomer = useMemo(() => loadFrontendCustomer(), []);
  const savedLocalAddresses = useMemo(() => loadFrontendAddresses(), []);
  const combinedSavedAddresses: Address[] = useMemo(() => {
    const userAddrs = user?.addresses || [];
    const seen = new Set(userAddrs.map((a) => `${a.line1.toLowerCase()}|${a.pinCode}`));
    return [
      ...userAddrs,
      ...savedLocalAddresses.filter((a) => !seen.has(`${a.line1.toLowerCase()}|${a.pinCode}`)),
    ];
  }, [user, savedLocalAddresses]);

  const defaultAddr = combinedSavedAddresses.find((a) => a.isDefault) || combinedSavedAddresses[0];

  const [step, setStep] = useState<CheckoutStep>('customer');

  // Step 1: User Information Collection
  const [customerName, setCustomerName] = useState(
    defaultAddr?.fullName || user?.name || savedCustomer?.name || '',
  );
  const [customerPhone, setCustomerPhone] = useState(
    defaultAddr?.phone || user?.phone || savedCustomer?.phone || '',
  );
  const [customerEmail, setCustomerEmail] = useState(
    user?.email || savedCustomer?.email || '',
  );
  const [customerGstin, setCustomerGstin] = useState(
    defaultAddr?.gstin || savedCustomer?.gstin || '',
  );
  const [saveDetails, setSaveDetails] = useState(true);

  // Step 2: Delivery & Billing Address
  const [line1, setLine1] = useState(defaultAddr?.line1 || '');
  const [line2, setLine2] = useState(defaultAddr?.line2 || '');
  const [city, setCity] = useState(defaultAddr?.city || '');
  const [stateName, setStateName] = useState(defaultAddr?.state || 'Madhya Pradesh');
  const [pinCode, setPinCode] = useState(defaultAddr?.pinCode || '');
  const [deliveryInstructions, setDeliveryInstructions] = useState('');

  const [sameAsShipping, setSameAsShipping] = useState(true);
  const [billingName, setBillingName] = useState('');
  const [billingPhone, setBillingPhone] = useState('');
  const [billingLine1, setBillingLine1] = useState('');
  const [billingLine2, setBillingLine2] = useState('');
  const [billingCity, setBillingCity] = useState('');
  const [billingState, setBillingState] = useState('Madhya Pradesh');
  const [billingPinCode, setBillingPinCode] = useState('');

  const [shippingMethodId, setShippingMethodId] = useState<string>('');

  // Coupons & Payment
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number } | null>(null);
  const [couponError, setCouponError] = useState('');

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('UPI');
  const [upiId, setUpiId] = useState('');
  const [selectedBank, setSelectedBank] = useState(BANKS[0]);

  const [processingPayment, setProcessingPayment] = useState(false);
  const [pendingOnlineOrderId, setPendingOnlineOrderId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [paymentFailedNotice, setPaymentFailedNotice] = useState<string | null>(null);
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null);
  const [whatsappRedirected, setWhatsappRedirected] = useState(false);

  const summary = useMemo(
    () =>
      calculateFrontendCheckout({
        items,
        couponCode: appliedCoupon?.code || null,
        shippingState: stateName,
        shippingPinCode: pinCode,
        shippingMethodId: shippingMethodId || undefined,
        paymentMethod,
        coupons,
        shippingZones,
        gstSettings: gstSettings || undefined,
      }),
    [items, appliedCoupon, stateName, pinCode, shippingMethodId, paymentMethod, coupons, shippingZones, gstSettings],
  );

  // Sync shippingMethodId when state/PIN switches zones
  useEffect(() => {
    if (
      summary.selectedShippingMethod?.id &&
      summary.selectedShippingMethod.id !== shippingMethodId
    ) {
      setShippingMethodId(summary.selectedShippingMethod.id);
    }
  }, [summary.selectedShippingMethod, shippingMethodId]);

  // Keep applied coupon synced if cart quantities change
  useEffect(() => {
    if (!appliedCoupon) return;
    const recheck = validateFrontendCoupon(appliedCoupon.code, summary.subtotal, coupons);
    if (!recheck.valid) {
      setAppliedCoupon(null);
      setCouponError(recheck.error);
    } else if (recheck.discount !== appliedCoupon.discount) {
      setAppliedCoupon({ code: recheck.coupon.code, discount: recheck.discount });
    }
  }, [summary.subtotal, appliedCoupon, coupons]);

  const applyCouponCode = async (codeToTry: string) => {
    setCouponError('');
    const normalized = codeToTry.trim().toUpperCase();
    if (!normalized) {
      setAppliedCoupon(null);
      setCouponError('Please enter a coupon code.');
      return;
    }

    try {
      const serverRes = await apiRequest<{ coupon: Coupon; discount: number }>(
        '/api/coupons/validate',
        {
          method: 'POST',
          body: { code: normalized, subtotal: summary.subtotal },
        },
      );
      setAppliedCoupon({ code: serverRes.coupon.code, discount: serverRes.discount });
      setCouponInput(serverRes.coupon.code);
      return;
    } catch (err) {
      if (!(err instanceof ApiError && err.isUnreachable)) {
        setAppliedCoupon(null);
        setCouponError(err instanceof Error ? err.message : 'Invalid coupon code.');
        return;
      }
    }

    const result = validateFrontendCoupon(normalized, summary.subtotal, coupons);
    if (!result.valid) {
      setAppliedCoupon(null);
      setCouponError(result.error);
      return;
    }
    setAppliedCoupon({ code: result.coupon.code, discount: result.discount });
    setCouponInput(result.coupon.code);
  };

  const validateCustomerStep = (): boolean => {
    setError('');
    if (customerName.trim().length < 2) {
      setError('Please enter your full name.');
      return false;
    }
    if (!/^[6-9]\d{9}$/.test(customerPhone.trim())) {
      setError('Please enter a valid 10-digit Indian mobile number.');
      return false;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail.trim())) {
      setError('Please enter a valid email address for order confirmation & GST invoice.');
      return false;
    }
    if (customerGstin.trim() && customerGstin.trim().length !== 15) {
      setError('GSTIN must be 15 characters (or leave blank for personal orders).');
      return false;
    }
    if (saveDetails) {
      saveFrontendCustomer({
        name: customerName.trim(),
        email: customerEmail.trim(),
        phone: customerPhone.trim(),
        gstin: customerGstin.trim() || undefined,
      });
    }
    return true;
  };

  const validateDeliveryStep = (): boolean => {
    setError('');
    if (line1.trim().length < 4) {
      setError('Please enter your Flat / House No., Building, and Street address.');
      return false;
    }
    if (city.trim().length < 2) {
      setError('Please enter your city.');
      return false;
    }
    if (!/^[1-9]\d{5}$/.test(pinCode.trim())) {
      setError('Please enter a valid 6-digit Indian PIN code (e.g. 474001).');
      return false;
    }
    if (
      !sameAsShipping &&
      (!billingLine1.trim() || !billingCity.trim() || !/^[1-9]\d{5}$/.test(billingPinCode.trim()))
    ) {
      setError('Please complete your billing address with a valid 6-digit PIN code.');
      return false;
    }
    if (saveDetails) {
      saveFrontendAddress({
        label: 'Home',
        addressType: sameAsShipping ? 'both' : 'shipping',
        fullName: customerName.trim(),
        phone: customerPhone.trim(),
        line1: line1.trim(),
        line2: line2.trim(),
        city: city.trim(),
        state: stateName,
        pinCode: pinCode.trim(),
        gstin: customerGstin.trim() || undefined,
        isDefault: true,
      });
    }
    return true;
  };

  const buildCheckoutAddresses = () => {
    const shippingAddress = {
      fullName: customerName.trim(),
      phone: customerPhone.trim(),
      line1: line1.trim(),
      line2: [line2.trim(), deliveryInstructions.trim()].filter(Boolean).join(' · '),
      city: city.trim(),
      state: stateName,
      pinCode: pinCode.trim(),
    };
    const billingAddress = sameAsShipping
      ? shippingAddress
      : {
          fullName: (billingName || customerName).trim(),
          phone: (billingPhone || customerPhone).trim(),
          line1: billingLine1.trim(),
          line2: billingLine2.trim(),
          city: billingCity.trim(),
          state: billingState,
          pinCode: billingPinCode.trim(),
        };
    return { shippingAddress, billingAddress };
  };

  const persistServerOrder = async (opts?: {
    pendingOnlinePayment?: boolean;
    internalOrderId?: string | null;
  }): Promise<Order> => {
    const { shippingAddress, billingAddress } = buildCheckoutAddresses();
    const res = await apiRequest<{ order: Order }>('/api/orders', {
      method: 'POST',
      token: authToken,
      body: {
        customerName: customerName.trim(),
        customerEmail: customerEmail.trim(),
        customerPhone: customerPhone.trim(),
        shippingAddress,
        billingAddress,
        customerGstin: customerGstin.trim() || null,
        shippingMethodId: summary.selectedShippingMethod?.id,
        items,
        couponCode: appliedCoupon?.code || null,
        paymentMethod,
        ...(opts?.pendingOnlinePayment ? { pendingOnlinePayment: true } : {}),
        ...(opts?.internalOrderId ? { internalOrderId: opts.internalOrderId } : {}),
      },
    });
    if (!res?.order?.id) {
      throw new ApiError('Server did not return a valid order record.', {
        status: 502,
        isUnreachable: true,
      });
    }
    return res.order;
  };

  const completeConfirmedOrder = (order: Order): Order => {
    if (!order || !order.id) {
      throw new Error('Unable to finalize order confirmation.');
    }
    saveFrontendOrder(order);
    setProcessingPayment(false);
    setPendingOnlineOrderId(null);
    setWhatsappRedirected(false);
    setCompletedOrder(order);
    onOrderSuccess(order);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    return order;
  };

  const handlePaymentAction = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setPaymentFailedNotice(null);

    if (!validateCustomerStep()) {
      setStep('customer');
      return;
    }
    if (!validateDeliveryStep()) {
      setStep('delivery');
      return;
    }

    if (paymentMethod === 'Cash on Delivery') {
      setProcessingPayment(true);
      try {
        let codOrder: Order;
        try {
          codOrder = await persistServerOrder();
        } catch (serverErr) {
          if (serverErr instanceof ApiError && serverErr.isUnreachable) {
            const { shippingAddress, billingAddress } = buildCheckoutAddresses();
            const codRef = `COD-${Date.now().toString().slice(-6)}`;
            codOrder = createFrontendOrderObject({
              items,
              customerName: customerName.trim(),
              customerEmail: customerEmail.trim(),
              customerPhone: customerPhone.trim(),
              shippingAddress,
              billingAddress,
              customerGstin: customerGstin.trim() || null,
              couponCode: appliedCoupon?.code || null,
              paymentMethod: 'Cash on Delivery',
              paymentReference: codRef,
              gatewayOrderId: null,
              paymentChannelLabel: 'Cash on Delivery',
              summary,
            });
          } else {
            throw serverErr;
          }
        }
        completeConfirmedOrder(codOrder);
        redirectToWhatsAppOrder(codOrder);
        setWhatsappRedirected(true);
      } catch (err) {
        setProcessingPayment(false);
        setError(err instanceof Error ? err.message : 'Unable to place COD order. Please retry.');
      }
      return;
    }

    if (paymentMethod === 'UPI' && upiId.trim() && !upiId.includes('@')) {
      setError('Enter a valid UPI ID (for example: name@okhdfcbank) or leave blank to scan QR.');
      return;
    }

    const amountPaise = Math.round(summary.totalAmount * 100);
    if (amountPaise < 100) {
      setError('Minimum online payment amount is ₹1.00 (100 paise).');
      return;
    }

    setProcessingPayment(true);
    try {
      const payConfig = await apiRequest<{
        configured: boolean;
        webhookConfigured?: boolean;
        keyId: string | null;
      }>('/api/payments/config');

      if (!payConfig.configured || !payConfig.keyId) {
        setProcessingPayment(false);
        setPaymentFailedNotice(
          'Online payments are not active yet because Razorpay server credentials are not configured. You can switch to Cash on Delivery (COD) below.',
        );
        return;
      }

      const scriptReady = await loadRazorpayCheckoutScript();
      if (!scriptReady || !window.Razorpay) {
        throw new Error('Unable to load Razorpay Checkout. Check your network connection and retry.');
      }

      const pendingOrder = await persistServerOrder({
        pendingOnlinePayment: true,
        internalOrderId: pendingOnlineOrderId,
      });
      setPendingOnlineOrderId(pendingOrder.id);

      const rzpOrder = await apiRequest<{
        order_id: string;
        amount: number;
        currency: string;
        key_id: string | null;
      }>('/api/create-order', {
        method: 'POST',
        body: {
          amount: Math.round(pendingOrder.totalAmount * 100),
          currency: 'INR',
          receipt: pendingOrder.orderNumber,
          internal_order_id: pendingOrder.id,
          order_number: pendingOrder.orderNumber,
          notes: {
            customer_name: customerName.trim(),
            customer_email: customerEmail.trim(),
            payment_method: paymentMethod,
            ...(paymentMethod === 'Net Banking' ? { selected_bank: selectedBank } : {}),
            ...(upiId.trim() ? { upi_id: upiId.trim() } : {}),
          },
        },
      });

      const checkoutKey = rzpOrder.key_id || payConfig.keyId;
      const rzp = new window.Razorpay({
        key: checkoutKey,
        amount: rzpOrder.amount,
        currency: rzpOrder.currency || 'INR',
        name: 'Ekagra',
        description: `Order ${pendingOrder.orderNumber} · जनवरी 2027 Radha Naam Calendar`,
        order_id: rzpOrder.order_id,
        prefill: {
          name: customerName.trim(),
          email: customerEmail.trim(),
          contact: `+91${customerPhone.trim()}`,
        },
        notes: {
          internal_order_id: pendingOrder.id,
          order_number: pendingOrder.orderNumber,
        },
        theme: {
          color: '#1E3A8A',
        },
        handler: async (response) => {
          try {
            const verifyRes = await apiRequest<{
              verified: boolean;
              razorpay_order_id: string;
              razorpay_payment_id: string;
              order: Order | null;
            }>('/api/verify-payment', {
              method: 'POST',
              body: {
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_signature: response.razorpay_signature,
                internal_order_id: pendingOrder.id,
                order_number: pendingOrder.orderNumber,
              },
            });

            if (!verifyRes.verified) {
              throw new Error('Payment signature verification failed. Please contact support.');
            }

            const confirmedOrder: Order = verifyRes.order || {
              ...pendingOrder,
              status: 'Confirmed',
              paymentStatus: 'Paid',
              paymentReference: response.razorpay_payment_id,
              gatewayOrderId: response.razorpay_order_id,
            };

            completeConfirmedOrder(confirmedOrder);
          } catch (verifyErr) {
            setProcessingPayment(false);
            setError(
              verifyErr instanceof Error
                ? verifyErr.message
                : 'Payment verification failed. Please check My Orders or contact Ekagra support.',
            );
          }
        },
        modal: {
          ondismiss: () => {
            setProcessingPayment(false);
            setPaymentFailedNotice(
              'Razorpay payment window was closed before completing payment. You can retry or switch to Cash on Delivery (COD).',
            );
          },
          escape: true,
          confirm_close: true,
        },
      });

      rzp.on('payment.failed', (failure) => {
        const reason =
          failure.error?.description ||
          failure.error?.reason ||
          'Payment declined or failed in Razorpay Checkout.';
        const failedOrderId = failure.error?.metadata?.order_id || rzpOrder.order_id;
        const failedPaymentId = failure.error?.metadata?.payment_id || null;
        void apiRequest('/api/payments/failed', {
          method: 'POST',
          body: {
            gatewayOrderId: failedOrderId,
            gatewayPaymentId: failedPaymentId,
            internalOrderId: pendingOrder.id,
            orderNumber: pendingOrder.orderNumber,
            reason,
          },
        }).catch(() => {});
        setProcessingPayment(false);
        setPaymentFailedNotice(`Payment failed: ${reason}. Please try again or use another method.`);
      });

      rzp.open();
    } catch (err) {
      setProcessingPayment(false);
      setError(err instanceof Error ? err.message : 'Unable to start Razorpay payment. Please retry.');
    }
  };

  const handleAdvanceDeliveryDemo = () => {
    if (!completedOrder) return;
    const currentIndex = DELIVERY_PIPELINE.findIndex((p) => p.status === completedOrder.status);
    if (currentIndex === -1 || currentIndex >= DELIVERY_PIPELINE.length - 1) return;
    const nextStage = DELIVERY_PIPELINE[currentIndex + 1];
    const updated = updateFrontendOrder(completedOrder.id, (prev) => ({
      ...prev,
      status: nextStage.status,
      paymentStatus:
        nextStage.status === 'Delivered' && prev.paymentStatus === 'Pending COD'
          ? 'Paid'
          : prev.paymentStatus,
      timeline: [
        ...prev.timeline,
        {
          status: nextStage.status,
          timestamp: new Date().toISOString(),
          note: nextStage.detail,
        },
      ],
    }));
    if (updated) setCompletedOrder(updated);
  };

  // =========================================================================
  // STEP 5: ORDER CONFIRMATION & LIVE DELIVERY TRACKER
  // =========================================================================
  if (completedOrder) {
    const activeStageIdx = Math.max(
      0,
      DELIVERY_PIPELINE.findIndex((p) => p.status === completedOrder.status),
    );
    const canAdvance = activeStageIdx < DELIVERY_PIPELINE.length - 1;

    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10 lg:py-14 space-y-6">
        <div className="bg-white border border-[#E4E4E7] rounded-lg p-6 sm:p-10 space-y-8">
          <EkagraLogo className="h-12 sm:h-14 w-auto" />
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-[#E4E4E7]">
            <div className="flex items-start gap-4">
              <CheckCircle2 className="w-9 h-9 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-mono font-semibold text-emerald-700">
                  Order Confirmed · {completedOrder.orderNumber}
                </p>
                <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B] mt-1">
                  Thank you, {completedOrder.customerName}
                </h1>
                <p className="text-sm text-[#52525B] mt-1.5">
                  Tracking ID{' '}
                  <span className="font-mono font-semibold text-[#18181B]">
                    {completedOrder.trackingNumber}
                  </span>{' '}
                  · Estimated delivery{' '}
                  <span className="font-semibold text-[#18181B]">
                    {completedOrder.estimatedDelivery}
                  </span>
                </p>
              </div>
            </div>

            <div className="sm:text-right shrink-0">
              <div className="text-xs text-[#71717A]">Total Paid / Payable</div>
              <div className="font-mono text-2xl font-bold text-[#18181B] tabular-nums">
                {formatINR(completedOrder.totalAmount)}
              </div>
              <div className="text-xs text-[#1E3A8A] font-medium mt-0.5">
                {completedOrder.paymentMethod} · {completedOrder.paymentStatus}
              </div>
            </div>
          </div>

          {/* Interactive Live Delivery Progress Pipeline */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-2xl font-semibold text-[#18181B]">
                  Live Delivery Tracking
                </h2>
                <p className="text-xs text-[#52525B] mt-0.5">
                  Current status: <strong className="text-[#18181B]">{completedOrder.status}</strong>
                  {' · '}
                  {completedOrder.shippingMethodName}
                </p>
              </div>
              {canAdvance && (
                <button
                  type="button"
                  onClick={handleAdvanceDeliveryDemo}
                  className="px-3.5 py-2 text-xs font-semibold text-[#1E3A8A] bg-[#1E3A8A]/8 hover:bg-[#1E3A8A] hover:text-white rounded-md transition-colors whitespace-nowrap"
                >
                  Simulate Next Delivery Stage →
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              {DELIVERY_PIPELINE.map((stageItem, idx) => {
                const done = idx <= activeStageIdx;
                const isCurrent = idx === activeStageIdx;
                return (
                  <div
                    key={stageItem.status}
                    className={`p-3 rounded-md border transition-colors ${
                      isCurrent
                        ? 'border-[#1E3A8A] bg-[#1E3A8A]/5'
                        : done
                          ? 'border-emerald-200 bg-emerald-50/50'
                          : 'border-[#E4E4E7] bg-[#FAFAF9]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono">
                      <span className={done ? 'text-emerald-700 font-semibold' : 'text-[#71717A]'}>
                        0{idx + 1}
                      </span>
                      {done && <Check className="w-3.5 h-3.5 text-emerald-700" />}
                    </div>
                    <div
                      className={`text-xs font-semibold mt-1.5 ${
                        done ? 'text-[#18181B]' : 'text-[#71717A]'
                      }`}
                    >
                      {stageItem.label}
                    </div>
                    <p className="text-[11px] text-[#71717A] mt-0.5 leading-snug">
                      {stageItem.detail}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Delivery & Payment Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-6 border-t border-[#E4E4E7] text-xs">
            <div className="space-y-1">
              <div className="font-semibold text-[#18181B] mb-1.5">Shipping &amp; Contact</div>
              <p className="font-medium text-[#18181B]">{completedOrder.customerName}</p>
              <p className="text-[#52525B]">{completedOrder.shippingAddress.line1}</p>
              {completedOrder.shippingAddress.line2 && (
                <p className="text-[#52525B]">{completedOrder.shippingAddress.line2}</p>
              )}
              <p className="text-[#52525B]">
                {completedOrder.shippingAddress.city}, {completedOrder.shippingAddress.state} –{' '}
                {completedOrder.shippingAddress.pinCode}
              </p>
              <p className="text-[#52525B] font-mono">
                +91 {completedOrder.customerPhone} · {completedOrder.customerEmail}
              </p>
              {completedOrder.customerGstin && (
                <p className="text-[#18181B] font-mono pt-1">
                  GSTIN: {completedOrder.customerGstin}
                </p>
              )}
            </div>

            <div className="space-y-1 sm:text-right">
              <div className="font-semibold text-[#18181B] mb-1.5">Payment &amp; Tax Receipt</div>
              <p className="text-[#52525B]">Method: {completedOrder.paymentMethod}</p>
              <p className="text-[#52525B]">Status: {completedOrder.paymentStatus}</p>
              <p className="font-mono text-[#71717A]">Ref: {completedOrder.paymentReference}</p>
              <p className="text-[#52525B] pt-1">
                Taxable Value: {formatINR(completedOrder.taxableAmount || 0)}
              </p>
              {completedOrder.gstType === 'CGST+SGST' ? (
                <p className="text-[#52525B]">
                  CGST {formatINR(completedOrder.cgstAmount || 0)} + SGST{' '}
                  {formatINR(completedOrder.sgstAmount || 0)}
                </p>
              ) : (
                <p className="text-[#52525B]">
                  IGST {formatINR(completedOrder.igstAmount || completedOrder.gstAmount)}
                </p>
              )}
            </div>
          </div>

          {/* Ordered Items */}
          <div className="border-t border-[#E4E4E7] pt-5 space-y-2.5">
            <div className="text-xs font-semibold text-[#18181B]">Items Ordered</div>
            {completedOrder.items.map((it) => (
              <div key={it.id} className="flex items-center justify-between text-sm gap-4">
                <div className="min-w-0">
                  <span className="font-medium text-[#18181B]">{it.name}</span>
                  <span className="text-xs text-[#71717A] ml-2">
                    × {it.quantity} · {it.selectedSize}
                  </span>
                </div>
                <span className="font-mono tabular-nums text-[#18181B] shrink-0">
                  {formatINR(it.unitPrice * it.quantity)}
                </span>
              </div>
            ))}
          </div>

          <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg space-y-3">
            <div className="flex items-start gap-3 text-xs text-emerald-950">
              <MessageCircle className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
              <div className="space-y-1">
                {completedOrder.paymentMethod === 'Cash on Delivery' ? (
                  <>
                    <div className="font-semibold">
                      COD Order Details Prepared for WhatsApp (+91 8770636787)
                    </div>
                    <p className="text-emerald-900">
                      {whatsappRedirected
                        ? 'We opened WhatsApp with your formatted order ID, items, and delivery address. If it did not open automatically, click below to send your order message.'
                        : 'Send your formatted order details to our WhatsApp desk to complete COD confirmation.'}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="font-semibold">
                      Payment Verified — Finalize Your Order via WhatsApp
                    </div>
                    <p className="text-emerald-900">
                      Click <strong>Finish Order Process</strong> below to send your verified order ID,
                      items, payment reference, and delivery details directly to our WhatsApp desk
                      (+91 8770636787).
                    </p>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {completedOrder.paymentMethod !== 'Cash on Delivery' ? (
                <button
                  type="button"
                  onClick={() => {
                    redirectToWhatsAppOrder(completedOrder);
                    setWhatsappRedirected(true);
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Finish Order Process</span>
                </button>
              ) : (
                <a
                  href={buildOrderWhatsAppUrl(completedOrder)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Send COD Order on WhatsApp</span>
                </a>
              )}
              {whatsappRedirected && completedOrder.paymentMethod !== 'Cash on Delivery' && (
                <a
                  href={buildOrderWhatsAppUrl(completedOrder)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-[#15803D] underline hover:text-[#166534]"
                >
                  Open WhatsApp Link Directly
                </a>
              )}
            </div>
          </div>

          <div className="p-4 bg-[#FAFAF9] border border-[#E4E4E7] rounded-md flex items-start gap-3 text-xs text-[#52525B]">
            <Mail className="w-4 h-4 text-[#1E3A8A] shrink-0 mt-0.5" />
            <div>
              Order <span className="font-mono font-semibold text-[#18181B]">{completedOrder.orderNumber}</span>{' '}
              is saved to your <strong className="text-[#18181B]">My Orders</strong> history in this
              browser so you can track delivery or re-download your GST invoice anytime.
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => downloadOrderInvoiceHtml(completedOrder)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>Download GST Invoice</span>
            </button>
            {onViewOrders && (
              <button
                type="button"
                onClick={onViewOrders}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-[#18181B] border border-[#D4D4D8] hover:border-[#18181B] rounded-md transition-colors"
              >
                <Package className="w-4 h-4" />
                <span>View My Orders</span>
              </button>
            )}
            <button
              type="button"
              onClick={onBackToShop}
              className="px-4 py-2.5 text-xs font-semibold text-[#52525B] hover:text-[#18181B]"
            >
              Continue Shopping
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <h1 className="font-serif text-3xl font-semibold text-[#18181B]">Your shopping bag is empty</h1>
        <p className="text-sm text-[#52525B] mt-2">
          Add any 2027 Ekagra calendar edition to your bag to start checkout.
        </p>
        <button
          type="button"
          onClick={onBackToShop}
          className="mt-6 px-6 py-3 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors"
        >
          Browse Calendars
        </button>
      </div>
    );
  }

  const pinIsValid = /^[1-9]\d{5}$/.test(pinCode.trim());
  const stepOrder: CheckoutStep[] = ['customer', 'delivery', 'payment'];
  const currentStepIdx = stepOrder.indexOf(step);

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12">
      <button
        type="button"
        onClick={onBackToShop}
        className="inline-flex items-center gap-2 text-xs font-semibold text-[#52525B] hover:text-[#18181B] mb-5"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Return to Store</span>
      </button>

      {/* Checkout Heading & Step-by-Step Progress Bar */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-[#E4E4E7] mb-8">
        <div>
          <EkagraLogo className="h-11 sm:h-12 w-auto mb-2.5" />
          <p className="text-xs font-medium text-[#1E3A8A] mb-1">
            Ekagra Online Checkout · Step {currentStepIdx + 1} of 3
          </p>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B]">
            Complete Your Order
          </h1>
        </div>

        <ol className="grid grid-cols-3 gap-2 sm:gap-3 w-full lg:w-auto" aria-label="Checkout steps">
          {[
            { id: 'customer' as CheckoutStep, num: '1', label: 'Customer Info', icon: User },
            { id: 'delivery' as CheckoutStep, num: '2', label: 'Delivery', icon: Truck },
            { id: 'payment' as CheckoutStep, num: '3', label: 'Payment', icon: CreditCard },
          ].map((item, idx) => {
            const Icon = item.icon;
            const isActive = step === item.id;
            const isDone = idx < currentStepIdx;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => {
                    if (idx < currentStepIdx) {
                      setError('');
                      setStep(item.id);
                    } else if (item.id === 'delivery' && validateCustomerStep()) {
                      setStep('delivery');
                    } else if (
                      item.id === 'payment' &&
                      validateCustomerStep() &&
                      validateDeliveryStep()
                    ) {
                      setStep('payment');
                    }
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-md border text-left flex items-center gap-2.5 transition-colors whitespace-nowrap ${
                    isActive
                      ? 'border-[#18181B] bg-[#18181B] text-white'
                      : isDone
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                        : 'border-[#E4E4E7] bg-white text-[#52525B]'
                  }`}
                >
                  <span className="font-mono text-xs font-bold shrink-0">
                    {isDone ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : item.num}
                  </span>
                  <Icon className="w-3.5 h-3.5 shrink-0 hidden sm:block" />
                  <span className="text-xs font-semibold truncate">{item.label}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* LEFT COLUMN: ACTIVE CHECKOUT STEP */}
        <div className="lg:col-span-7 space-y-6">
          {/* ============================================================== */}
          {/* STEP 1: USER INFORMATION COLLECTION                            */}
          {/* ============================================================== */}
          {step === 'customer' && (
            <div className="bg-white border border-[#E4E4E7] rounded-lg p-6 sm:p-7 space-y-5">
              <div>
                <p className="text-xs font-mono text-[#1E3A8A]">Step 1 · Contact Details</p>
                <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#18181B] mt-0.5">
                  Customer Information
                </h2>
                <p className="text-xs text-[#52525B] mt-1">
                  We use your contact details for courier SMS updates, order tracking, and your GST invoice.
                </p>
              </div>

              {combinedSavedAddresses.length > 0 && (
                <div className="p-4 bg-[#FAFAF9] border border-[#E4E4E7] rounded-md space-y-2.5">
                  <div className="text-xs font-semibold text-[#18181B]">
                    Quick Fill from Saved Details
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {combinedSavedAddresses.slice(0, 4).map((addr) => (
                      <button
                        key={addr.id}
                        type="button"
                        onClick={() => {
                          setCustomerName(addr.fullName);
                          setCustomerPhone(addr.phone);
                          setLine1(addr.line1);
                          setLine2(addr.line2 || '');
                          setCity(addr.city);
                          setStateName(addr.state);
                          setPinCode(addr.pinCode);
                          if (addr.gstin) setCustomerGstin(addr.gstin);
                        }}
                        className="p-3 text-left text-xs bg-white border border-[#E4E4E7] hover:border-[#18181B] rounded-md transition-colors"
                      >
                        <div className="font-semibold text-[#18181B]">
                          {addr.label} · {addr.fullName}
                        </div>
                        <div className="text-[#52525B] mt-0.5 truncate">
                          {addr.line1}, {addr.city} – {addr.pinCode}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    placeholder="e.g. Aarav Sharma"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">
                    Mobile Number (+91) *
                  </label>
                  <input
                    type="tel"
                    required
                    inputMode="numeric"
                    maxLength={10}
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value.replace(/[^0-9]/g, ''))}
                    placeholder="10-digit mobile number"
                    className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    value={customerEmail}
                    onChange={(e) => setCustomerEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">
                    Business GSTIN (Optional)
                  </label>
                  <input
                    type="text"
                    maxLength={15}
                    value={customerGstin}
                    onChange={(e) => setCustomerGstin(e.target.value.toUpperCase())}
                    placeholder="e.g. 23AABCU9603R1ZM"
                    className="w-full px-3.5 py-2.5 text-sm font-mono uppercase border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#52525B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={saveDetails}
                  onChange={(e) => setSaveDetails(e.target.checked)}
                  className="accent-[#1E3A8A]"
                />
                <span>Save my contact &amp; delivery details in this browser for faster checkout</span>
              </label>

              {error && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-md text-xs text-rose-700">
                  {error}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end">
                <button
                  type="button"
                  onClick={() => {
                    if (validateCustomerStep()) {
                      setStep('delivery');
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap"
                >
                  <span>Continue to Delivery</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 2: DELIVERY ADDRESS & SHIPPING OPTIONS                    */}
          {/* ============================================================== */}
          {step === 'delivery' && (
            <div className="space-y-6">
              {/* Compact Completed Customer Summary */}
              <div className="bg-[#FAFAF9] border border-[#E4E4E7] rounded-lg px-5 py-3.5 flex items-center justify-between gap-4 text-xs">
                <div className="min-w-0">
                  <span className="text-[#71717A]">Customer: </span>
                  <span className="font-semibold text-[#18181B]">{customerName}</span>
                  <span className="text-[#52525B]">
                    {' '}
                    · +91 {customerPhone} · {customerEmail}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setStep('customer')}
                  className="font-semibold text-[#1E3A8A] hover:underline shrink-0"
                >
                  Edit
                </button>
              </div>

              <div className="bg-white border border-[#E4E4E7] rounded-lg p-6 sm:p-7 space-y-5">
                <div>
                  <p className="text-xs font-mono text-[#1E3A8A]">Step 2 · Shipping &amp; Dispatch</p>
                  <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#18181B] mt-0.5">
                    Delivery Address &amp; Speed
                  </h2>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">
                    Flat / House No., Building, Street *
                  </label>
                  <input
                    type="text"
                    required
                    value={line1}
                    onChange={(e) => setLine1(e.target.value)}
                    placeholder="e.g. 402 Lotus Residency, Lashkar"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] mb-1">
                      Landmark / Area (Optional)
                    </label>
                    <input
                      type="text"
                      value={line2}
                      onChange={(e) => setLine2(e.target.value)}
                      placeholder="Near temple, park, metro station"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] mb-1">
                      Delivery Note (Optional)
                    </label>
                    <input
                      type="text"
                      value={deliveryInstructions}
                      onChange={(e) => setDeliveryInstructions(e.target.value)}
                      placeholder="Call before delivery / Leave with security"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] mb-1">City *</label>
                    <input
                      type="text"
                      required
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Gwalior"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] mb-1">State *</label>
                    <select
                      value={stateName}
                      onChange={(e) => setStateName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md bg-white focus:outline-none focus:border-[#18181B]"
                    >
                      {INDIAN_STATES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] mb-1">
                      PIN Code *
                    </label>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      maxLength={6}
                      value={pinCode}
                      onChange={(e) => setPinCode(e.target.value.replace(/[^0-9]/g, ''))}
                      placeholder="474001"
                      className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                    />
                  </div>
                </div>

                {/* Live PIN Code Serviceability Banner */}
                {pinIsValid && (
                  <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-md flex items-start gap-2.5 text-xs text-emerald-900">
                    <MapPin className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold">
                        Delivery available to PIN {pinCode} ({summary.shippingZone.name})
                      </span>
                      <p className="text-emerald-800 mt-0.5">
                        Estimated arrival:{' '}
                        <strong>
                          {formatEstimatedDeliveryWindow(
                            summary.selectedShippingMethod.estimatedDaysMin,
                            summary.selectedShippingMethod.estimatedDaysMax,
                          )}
                        </strong>{' '}
                        ({summary.selectedShippingMethod.estimatedDaysMin}–
                        {summary.selectedShippingMethod.estimatedDaysMax} days) · Flat rigid
                        protective mailer · Cash on Delivery available
                      </p>
                    </div>
                  </div>
                )}

                {/* Shipping Method Selection */}
                <div className="pt-3 border-t border-[#F4F4F5] space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#18181B]">Choose Delivery Speed</h3>
                    <span className="text-xs text-[#1E3A8A] font-medium">
                      Zone: {summary.shippingZone.name}
                    </span>
                  </div>

                  <div className="space-y-2.5">
                    {summary.availableShippingMethods.map((m) => {
                      const active = summary.selectedShippingMethod?.id === m.id;
                      const eta = formatEstimatedDeliveryWindow(
                        m.estimatedDaysMin,
                        m.estimatedDaysMax,
                      );
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => setShippingMethodId(m.id)}
                          className={`w-full p-4 text-left rounded-md border flex items-center justify-between gap-4 transition-colors ${
                            active
                              ? 'border-[#1E3A8A] bg-[#1E3A8A]/5'
                              : 'border-[#E4E4E7] hover:border-[#A1A1AA]'
                          }`}
                        >
                          <div>
                            <div className="text-sm font-semibold text-[#18181B]">{m.name}</div>
                            <p className="text-xs text-[#52525B] mt-0.5">{m.description}</p>
                            <p className="text-[11px] font-mono text-[#71717A] mt-1">
                              Est. {eta} ({m.estimatedDaysMin}–{m.estimatedDaysMax} days)
                              {m.freeShippingMinOrder
                                ? ` · Free over ${formatINR(m.freeShippingMinOrder)}`
                                : ''}
                            </p>
                          </div>
                          <div className="font-mono text-sm font-bold shrink-0">
                            {m.effectiveRate === 0 ? (
                              <span className="text-emerald-700">FREE</span>
                            ) : (
                              <span className="text-[#18181B]">{formatINR(m.effectiveRate)}</span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Billing Address Toggle */}
                <div className="pt-3 border-t border-[#F4F4F5] space-y-3">
                  <label className="flex items-center gap-2 text-xs font-medium text-[#18181B] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={sameAsShipping}
                      onChange={(e) => setSameAsShipping(e.target.checked)}
                      className="accent-[#1E3A8A]"
                    />
                    <span>Billing address is the same as delivery address</span>
                  </label>

                  {!sameAsShipping && (
                    <div className="p-4 bg-[#FAFAF9] border border-[#E4E4E7] rounded-md space-y-3">
                      <div className="text-xs font-semibold text-[#18181B]">
                        Separate Billing Address
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="text"
                          value={billingName}
                          onChange={(e) => setBillingName(e.target.value)}
                          placeholder="Billing Name / Company"
                          className="px-3 py-2 text-sm bg-white border border-[#D4D4D8] rounded-md"
                        />
                        <input
                          type="tel"
                          maxLength={10}
                          value={billingPhone}
                          onChange={(e) => setBillingPhone(e.target.value.replace(/[^0-9]/g, ''))}
                          placeholder="Billing Phone"
                          className="px-3 py-2 text-sm font-mono bg-white border border-[#D4D4D8] rounded-md"
                        />
                      </div>
                      <input
                        type="text"
                        value={billingLine1}
                        onChange={(e) => setBillingLine1(e.target.value)}
                        placeholder="Billing Street Address *"
                        className="w-full px-3 py-2 text-sm bg-white border border-[#D4D4D8] rounded-md"
                      />
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <input
                          type="text"
                          value={billingCity}
                          onChange={(e) => setBillingCity(e.target.value)}
                          placeholder="City *"
                          className="px-3 py-2 text-sm bg-white border border-[#D4D4D8] rounded-md"
                        />
                        <select
                          value={billingState}
                          onChange={(e) => setBillingState(e.target.value)}
                          className="px-3 py-2 text-sm bg-white border border-[#D4D4D8] rounded-md"
                        >
                          {INDIAN_STATES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          maxLength={6}
                          value={billingPinCode}
                          onChange={(e) => setBillingPinCode(e.target.value.replace(/[^0-9]/g, ''))}
                          placeholder="PIN Code *"
                          className="px-3 py-2 text-sm font-mono bg-white border border-[#D4D4D8] rounded-md"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {error && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-md text-xs text-rose-700">
                    {error}
                  </div>
                )}

                <div className="pt-2 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setError('');
                      setStep('customer');
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#52525B] hover:text-[#18181B]"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Info</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (validateDeliveryStep()) {
                        setStep('payment');
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }
                    }}
                    className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap"
                  >
                    <span>Continue to Payment Gateway</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* STEP 3: PAYMENT METHOD & GATEWAY LAUNCH                        */}
          {/* ============================================================== */}
          {step === 'payment' && (
            <form onSubmit={handlePaymentAction} className="space-y-6">
              {/* Compact Recap of Customer + Delivery */}
              <div className="bg-[#FAFAF9] border border-[#E4E4E7] rounded-lg divide-y divide-[#E4E4E7] text-xs">
                <div className="px-5 py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <span className="text-[#71717A]">Contact: </span>
                    <span className="font-semibold text-[#18181B]">{customerName}</span>
                    <span className="text-[#52525B]">
                      {' '}
                      · +91 {customerPhone} · {customerEmail}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep('customer')}
                    className="font-semibold text-[#1E3A8A] hover:underline shrink-0"
                  >
                    Edit
                  </button>
                </div>
                <div className="px-5 py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <span className="text-[#71717A]">Deliver to: </span>
                    <span className="font-semibold text-[#18181B]">
                      {line1}, {city}, {stateName} – {pinCode}
                    </span>
                    <span className="text-[#52525B]">
                      {' '}
                      · {summary.selectedShippingMethod.name} (
                      {summary.shippingFee === 0 ? 'Free' : formatINR(summary.shippingFee)})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStep('delivery')}
                    className="font-semibold text-[#1E3A8A] hover:underline shrink-0"
                  >
                    Edit
                  </button>
                </div>
              </div>

              <div className="bg-white border border-[#E4E4E7] rounded-lg p-6 sm:p-7 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-mono text-[#1E3A8A]">Step 3 · Secure Payment</p>
                    <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#18181B] mt-0.5">
                      Choose Payment Gateway Method
                    </h2>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs text-[#52525B]">
                    <Lock className="w-3.5 h-3.5 text-[#1E3A8A]" />
                    256-bit Encrypted Checkout
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {PAYMENT_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setPaymentMethod(opt.id);
                        setPaymentFailedNotice(null);
                      }}
                      className={`p-3.5 text-left rounded-md border transition-colors ${
                        paymentMethod === opt.id
                          ? 'border-[#1E3A8A] bg-[#1E3A8A]/5'
                          : 'border-[#E4E4E7] hover:border-[#A1A1AA]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-semibold text-[#18181B]">{opt.label}</span>
                        {opt.group === 'upi' && <Smartphone className="w-4 h-4 text-[#1E3A8A]" />}
                        {opt.group === 'card' && <CreditCard className="w-4 h-4 text-[#1E3A8A]" />}
                        {opt.group === 'netbanking' && (
                          <Building2 className="w-4 h-4 text-[#1E3A8A]" />
                        )}
                        {opt.group === 'cod' && <Truck className="w-4 h-4 text-[#1E3A8A]" />}
                      </div>
                      <p className="text-[11px] text-[#71717A] mt-1">{opt.sub}</p>
                    </button>
                  ))}
                </div>

                {(paymentMethod === 'UPI' ||
                  paymentMethod === 'Google Pay' ||
                  paymentMethod === 'PhonePe' ||
                  paymentMethod === 'Paytm') && (
                  <div className="p-4 bg-[#FAFAF9] border border-[#E4E4E7] rounded-md space-y-2">
                    <label className="block text-xs font-semibold text-[#18181B]">
                      {paymentMethod === 'UPI'
                        ? 'UPI ID (Optional — or scan QR inside gateway)'
                        : `${paymentMethod} UPI ID (Optional)`}
                    </label>
                    <input
                      type="text"
                      value={upiId}
                      onChange={(e) => setUpiId(e.target.value)}
                      placeholder="yourname@okhdfcbank or mobile@ybl"
                      className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                    />
                    <p className="text-[11px] text-[#71717A]">
                      Clicking Pay opens the secure online payment gateway to complete your UPI QR or app approval.
                    </p>
                  </div>
                )}

                {paymentMethod === 'Card' && (
                  <div className="p-4 bg-[#FAFAF9] border border-[#E4E4E7] rounded-md text-xs text-[#52525B] space-y-1">
                    <p className="font-semibold text-[#18181B]">
                      RuPay · Visa · Mastercard via Secure Online Gateway
                    </p>
                    <p>
                      Click below to open the secure payment gateway and authorize your card.
                    </p>
                  </div>
                )}

                {paymentMethod === 'Net Banking' && (
                  <div className="p-4 bg-[#FAFAF9] border border-[#E4E4E7] rounded-md space-y-2">
                    <label className="block text-xs font-semibold text-[#18181B]">
                      Preferred Bank
                    </label>
                    <select
                      value={selectedBank}
                      onChange={(e) => setSelectedBank(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D4D4D8] rounded-md"
                    >
                      {BANKS.map((bank) => (
                        <option key={bank} value={bank}>
                          {bank}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {paymentMethod === 'Cash on Delivery' && (
                  <div className="p-4 bg-[#FAFAF9] border border-[#E4E4E7] rounded-md text-xs text-[#52525B] space-y-1">
                    <p className="font-semibold text-[#18181B]">
                      Pay {formatINR(summary.totalAmount)} at Delivery (includes{' '}
                      {formatINR(summary.codFee)} COD fee)
                    </p>
                    <p>
                      Available for PIN {pinCode}. Pay cash or scan courier UPI QR when your
                      calendar arrives.
                    </p>
                  </div>
                )}

                {paymentFailedNotice && (
                  <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-md text-xs text-amber-900 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                    <span>{paymentFailedNotice}</span>
                  </div>
                )}

                {error && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-md text-xs text-rose-700">
                    {error}
                  </div>
                )}

                <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    disabled={processingPayment}
                    onClick={() => setStep('delivery')}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#52525B] hover:text-[#18181B] disabled:opacity-50"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back to Delivery</span>
                  </button>
                  <button
                    type="submit"
                    disabled={processingPayment}
                    className="inline-flex items-center justify-center gap-2 px-7 py-3.5 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap disabled:opacity-60"
                  >
                    <Lock className="w-4 h-4" />
                    <span>
                      {processingPayment
                        ? paymentMethod === 'Cash on Delivery'
                          ? 'Confirming COD Order...'
                          : 'Opening Razorpay Checkout...'
                        : paymentMethod === 'Cash on Delivery'
                          ? `Confirm COD Order · ${formatINR(summary.totalAmount)}`
                          : `Pay with Razorpay · ${formatINR(summary.totalAmount)}`}
                    </span>
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>

        {/* RIGHT COLUMN: LIVE CART SUMMARY, COUPONS & GST */}
        <aside className="lg:col-span-5 lg:sticky lg:top-24 bg-white border border-[#E4E4E7] rounded-lg p-6 space-y-5">
          <div className="flex items-baseline justify-between">
            <h2 className="font-serif text-2xl font-semibold text-[#18181B]">Order Summary</h2>
            <span className="text-xs font-mono text-[#71717A] tabular-nums">
              {items.reduce((s, it) => s + it.quantity, 0)} item
              {items.reduce((s, it) => s + it.quantity, 0) === 1 ? '' : 's'}
            </span>
          </div>

          <div className="divide-y divide-[#F4F4F5] max-h-72 overflow-y-auto pr-1">
            {items.map((item) => (
              <div key={item.id} className="py-3 flex gap-3 items-start">
                <div className="w-14 h-16 rounded overflow-hidden bg-[#EFEFF1] shrink-0">
                  <CalendarVisual
                    imageUrl={item.image}
                    artworkVariant={item.artworkVariant}
                    alt={item.name}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-semibold text-[#18181B] line-clamp-2">
                    {item.name}
                  </div>
                  <div className="text-[11px] text-[#71717A] truncate mt-0.5">
                    {item.selectedSize}
                  </div>
                  {onUpdateQty && onRemoveItem ? (
                    <div className="mt-2 flex items-center gap-2">
                      <div className="inline-flex items-center border border-[#D4D4D8] rounded">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.id, -1)}
                          aria-label="Decrease quantity"
                          className="w-6 h-6 inline-flex items-center justify-center hover:bg-[#F4F4F5]"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-6 text-center font-mono text-[11px] font-semibold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.id, 1)}
                          aria-label="Increase quantity"
                          className="w-6 h-6 inline-flex items-center justify-center hover:bg-[#F4F4F5]"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.id)}
                        aria-label={`Remove ${item.name}`}
                        className="p-1 text-[#71717A] hover:text-rose-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <div className="text-[11px] text-[#71717A] mt-0.5">Qty {item.quantity}</div>
                  )}
                </div>
                <div className="font-mono text-xs font-semibold tabular-nums text-[#18181B] shrink-0">
                  {formatINR(item.unitPrice * item.quantity)}
                </div>
              </div>
            ))}
          </div>

          {/* Coupon Section */}
          <div className="pt-4 border-t border-[#E4E4E7] space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#18181B]">
              <Tag className="w-3.5 h-3.5 text-[#1E3A8A]" />
              <span>Apply Discount Coupon</span>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                placeholder="WELCOME15 / EKAGRA50"
                className="flex-1 px-3 py-2 text-xs font-mono uppercase border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
              />
              <button
                type="button"
                onClick={() => applyCouponCode(couponInput)}
                className="px-4 py-2 text-xs font-semibold bg-[#18181B] text-white hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap"
              >
                Apply
              </button>
            </div>
            {appliedCoupon && (
              <div className="flex items-center justify-between text-xs text-emerald-700">
                <span>
                  Applied <strong className="font-mono">{appliedCoupon.code}</strong> (−
                  {formatINR(appliedCoupon.discount)})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setAppliedCoupon(null);
                    setCouponInput('');
                    setCouponError('');
                  }}
                  className="underline text-[#71717A]"
                >
                  Remove
                </button>
              </div>
            )}
            {couponError && <p className="text-xs text-rose-600">{couponError}</p>}

            {!appliedCoupon && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {(coupons && coupons.length > 0 ? coupons : FRONTEND_COUPONS)
                  .filter((c) => c.active)
                  .map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => applyCouponCode(c.code)}
                      title={c.description}
                      className="px-2.5 py-1 text-[11px] font-mono bg-[#F4F4F5] hover:bg-[#E4E4E7] text-[#18181B] rounded transition-colors"
                    >
                      {c.code}
                    </button>
                  ))}
              </div>
            )}
          </div>

          {/* Price & GST Breakdown */}
          <div className="pt-4 border-t border-[#E4E4E7] space-y-2 text-sm">
            <div className="flex justify-between text-[#52525B]">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums text-[#18181B]">
                {formatINR(summary.subtotal)}
              </span>
            </div>
            {summary.discount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Coupon Discount</span>
                <span className="font-mono tabular-nums">−{formatINR(summary.discount)}</span>
              </div>
            )}
            <div className="flex justify-between text-[#52525B]">
              <span>Delivery ({summary.selectedShippingMethod.name.split(' ')[0]})</span>
              <span className="font-mono tabular-nums text-[#18181B]">
                {summary.shippingFee === 0 ? (
                  <span className="text-emerald-700 font-semibold">FREE</span>
                ) : (
                  formatINR(summary.shippingFee)
                )}
              </span>
            </div>
            {summary.codFee > 0 && (
              <div className="flex justify-between text-[#52525B]">
                <span>COD Handling Fee</span>
                <span className="font-mono tabular-nums text-[#18181B]">
                  {formatINR(summary.codFee)}
                </span>
              </div>
            )}

            <div className="pt-2 border-t border-dashed border-[#E4E4E7] space-y-1 text-xs text-[#71717A]">
              <div className="flex justify-between">
                <span>Taxable Value</span>
                <span className="font-mono tabular-nums">
                  {formatINR(summary.gst.taxableAmount)}
                </span>
              </div>
              {summary.gst.gstType === 'CGST+SGST' ? (
                <>
                  <div className="flex justify-between">
                    <span>CGST ({(summary.gst.gstRate / 2).toFixed(1)}% · Intra-state incl.)</span>
                    <span className="font-mono tabular-nums">
                      {formatINR(summary.gst.cgstAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>SGST ({(summary.gst.gstRate / 2).toFixed(1)}% · Intra-state incl.)</span>
                    <span className="font-mono tabular-nums">
                      {formatINR(summary.gst.sgstAmount)}
                    </span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between">
                  <span>IGST ({summary.gst.gstRate.toFixed(1)}% · Inter-state incl.)</span>
                  <span className="font-mono tabular-nums">
                    {formatINR(summary.gst.igstAmount)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex justify-between text-lg font-semibold text-[#18181B] pt-3 border-t border-[#E4E4E7]">
              <span>Total Payable</span>
              <span className="font-mono tabular-nums">{formatINR(summary.totalAmount)}</span>
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}
