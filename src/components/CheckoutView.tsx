import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  CheckCircle2,
  CreditCard,
  Loader2,
  MessageCircle,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
} from 'lucide-react';
import type { CartItem, Order, PaymentMethod } from '../types';
import { ApiError, apiRequest } from '../lib/api';
import { formatINR, INDIAN_STATES } from '../lib/format';
import { calculateSimpleTotals } from '../lib/frontendStore';
import { loadRazorpayCheckoutScript } from '../lib/razorpayClient';
import { CalendarVisual } from './CalendarVisual';

interface CheckoutViewProps {
  items: CartItem[];
  onUpdateQty: (itemId: string, delta: number) => void;
  onRemoveItem: (itemId: string) => void;
  onOrderComplete: () => void;
  onContinueShopping: () => void;
  onTrackOrder?: (orderNumber: string, phone: string) => void;
}

interface PaymentConfigResponse {
  configured: boolean;
  webhookConfigured: boolean;
  keyId: string | null;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ekg-${crypto.randomUUID()}`;
  }
  return `ekg-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function CheckoutView({
  items,
  onUpdateQty,
  onRemoveItem,
  onOrderComplete,
  onContinueShopping,
  onTrackOrder,
}: CheckoutViewProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [line1, setLine1] = useState('');
  const [line2, setLine2] = useState('');
  const [city, setCity] = useState('');
  const [stateName, setStateName] = useState('Madhya Pradesh');
  const [pinCode, setPinCode] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Razorpay');

  const [paymentConfig, setPaymentConfig] = useState<PaymentConfigResponse | null>(null);
  const [serviceability, setServiceability] = useState<{
    checking: boolean;
    pin: string;
    serviceable: boolean | null;
    etd: string | null;
  } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<Order | null>(null);

  // Keep a stable idempotency key per cart + payment method to prevent duplicate orders
  const cartSignature = useMemo(
    () => `${paymentMethod}|${items.map((i) => `${i.productId}:${i.quantity}`).join(',')}`,
    [items, paymentMethod],
  );
  const idempotencyRef = useRef<{ sig: string; key: string }>({
    sig: cartSignature,
    key: generateIdempotencyKey(),
  });
  if (idempotencyRef.current.sig !== cartSignature) {
    idempotencyRef.current = {
      sig: cartSignature,
      key: generateIdempotencyKey(),
    };
  }

  useEffect(() => {
    let active = true;
    apiRequest<PaymentConfigResponse>('/api/payments/config')
      .then((cfg) => {
        if (active) setPaymentConfig(cfg);
      })
      .catch(() => {
        if (active) setPaymentConfig({ configured: false, webhookConfigured: false, keyId: null });
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const cleanPin = pinCode.replace(/\D/g, '');
    if (!/^[1-9]\d{5}$/.test(cleanPin)) {
      setServiceability(null);
      return;
    }
    let active = true;
    const isCod = paymentMethod === 'Cash on Delivery';
    setServiceability({ checking: true, pin: cleanPin, serviceable: null, etd: null });
    const timer = window.setTimeout(() => {
      apiRequest<{
        configured: boolean;
        serviceable: boolean | null;
        couriers?: { etd?: string; estimatedDeliveryDays?: string }[];
      }>(`/api/shipping/serviceability?pincode=${encodeURIComponent(cleanPin)}&cod=${isCod ? '1' : '0'}`)
        .then((res) => {
          if (!active) return;
          if (!res.configured) {
            setServiceability(null);
            return;
          }
          const first = res.couriers?.[0];
          const etd = first?.etd || (first?.estimatedDeliveryDays ? `${first.estimatedDeliveryDays} days` : null);
          setServiceability({
            checking: false,
            pin: cleanPin,
            serviceable: res.serviceable,
            etd,
          });
        })
        .catch(() => {
          if (active) setServiceability(null);
        });
    }, 350);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [pinCode, paymentMethod]);

  const { subtotal, shippingFee, totalAmount } = calculateSimpleTotals(items);

  const validateForm = (): string | null => {
    if (customerName.trim().length < 2) return 'Please enter your full name.';
    const phoneDigits = customerPhone.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(phoneDigits)) {
      return 'Please enter a valid 10-digit Indian mobile number.';
    }
    if (line1.trim().length < 4) return 'Please enter your full delivery address.';
    if (city.trim().length < 2) return 'Please enter your city.';
    if (stateName.trim().length < 2) return 'Please select your state.';
    if (!/^[1-9]\d{5}$/.test(pinCode.replace(/\D/g, ''))) {
      return 'Please enter a valid 6-digit PIN code.';
    }
    if (items.length === 0) return 'Your cart is empty.';
    return null;
  };

  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const validationError = validateForm();
    if (validationError) {
      setError(validationError);
      return;
    }

    if (paymentMethod === 'Razorpay' && paymentConfig && !paymentConfig.configured) {
      setError(
        'Online payment via Razorpay is temporarily unavailable. Please select Cash on Delivery or try again later.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const cleanPhone = customerPhone.replace(/\D/g, '').slice(-10);
      const cleanPin = pinCode.replace(/\D/g, '');

      // Step 1: Create authoritative order on the backend (never fake offline!)
      const { order } = await apiRequest<{ order: Order }>('/api/orders', {
        method: 'POST',
        body: {
          customerName: customerName.trim(),
          customerPhone: cleanPhone,
          shippingAddress: {
            fullName: customerName.trim(),
            phone: cleanPhone,
            line1: line1.trim(),
            line2: line2.trim() || undefined,
            city: city.trim(),
            state: stateName.trim(),
            pinCode: cleanPin,
          },
          items: items.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            selectedSize: item.selectedSize,
            selectedPaper: item.selectedPaper,
            selectedDesign: item.selectedDesign,
          })),
          paymentMethod,
          idempotencyKey: idempotencyRef.current.key,
        },
      });

      // Step 2: Cash on Delivery — already saved & confirmed by backend
      if (paymentMethod === 'Cash on Delivery') {
        setConfirmedOrder(order);
        onOrderComplete();
        return;
      }

      // Step 3: Razorpay online payment — create gateway order using server-side total
      const gwOrder = await apiRequest<{
        order_id: string;
        amount: number;
        currency: string;
        key_id: string | null;
      }>('/api/create-order', {
        method: 'POST',
        body: { internal_order_id: order.id },
      });

      if (!gwOrder.key_id || !gwOrder.order_id) {
        throw new ApiError('Razorpay checkout could not be initialized. Please try Cash on Delivery.');
      }

      const loaded = await loadRazorpayCheckoutScript();
      if (!loaded || !window.Razorpay) {
        throw new ApiError('Unable to load Razorpay Checkout. Please check your internet connection and retry.');
      }

      await new Promise<void>((resolve, reject) => {
        const rzp = new window.Razorpay!({
          key: gwOrder.key_id!,
          amount: gwOrder.amount,
          currency: gwOrder.currency || 'INR',
          name: 'Ekagra',
          description: `Order ${order.orderNumber}`,
          order_id: gwOrder.order_id,
          prefill: {
            name: customerName.trim(),
            contact: cleanPhone,
          },
          notes: {
            internal_order_id: order.id,
            order_number: order.orderNumber,
          },
          theme: { color: '#1E3A8A' },
          handler: async (resp) => {
            try {
              const verification = await apiRequest<{ verified: boolean; order: Order }>(
                '/api/verify-payment',
                {
                  method: 'POST',
                  body: {
                    internal_order_id: order.id,
                    razorpay_order_id: resp.razorpay_order_id,
                    razorpay_payment_id: resp.razorpay_payment_id,
                    razorpay_signature: resp.razorpay_signature,
                  },
                },
              );
              if (!verification.verified || !verification.order) {
                throw new ApiError('Payment verification failed.');
              }
              setConfirmedOrder(verification.order);
              onOrderComplete();
              resolve();
            } catch (verifyErr) {
              reject(verifyErr);
            }
          },
          modal: {
            ondismiss: () => {
              void apiRequest('/api/payments/failed', {
                method: 'POST',
                body: {
                  internal_order_id: order.id,
                  razorpay_order_id: gwOrder.order_id,
                  reason: 'Checkout window closed before payment',
                },
              }).catch(() => {});
              reject(new ApiError('Payment was cancelled. You can retry or switch to Cash on Delivery.'));
            },
          },
        });

        rzp.on('payment.failed', (failResp) => {
          const reason = failResp.error?.description || 'Payment failed at gateway';
          void apiRequest('/api/payments/failed', {
            method: 'POST',
            body: {
              internal_order_id: order.id,
              razorpay_order_id: gwOrder.order_id,
              reason,
            },
          }).catch(() => {});
          reject(new ApiError(reason));
        });

        rzp.open();
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Unable to complete your order right now. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // =========================================================================
  // ORDER CONFIRMATION VIEW
  // =========================================================================

  if (confirmedOrder) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-12 lg:py-16">
        <div className="bg-white border border-[#E4E4E7] rounded-xl p-6 sm:p-10 shadow-xs space-y-6">
          <div className="flex flex-col items-center text-center space-y-3">
            <div className="w-14 h-14 rounded-full bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B]">
              Order Confirmed
            </h1>
            <p className="text-sm text-[#52525B] max-w-md">
              Thank you, <span className="font-semibold text-[#18181B]">{confirmedOrder.customerName}</span>.
              Your order has been saved and will be dispatched from our Gwalior studio.
            </p>
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-[#FAFAF9] border border-[#E4E4E7] text-sm">
              <span className="text-[#71717A]">Order ID:</span>
              <span className="font-mono font-bold text-[#18181B]">{confirmedOrder.orderNumber}</span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-5 border-t border-[#E4E4E7] text-xs">
            <div className="space-y-1">
              <div className="font-semibold text-[#18181B]">Delivery Address</div>
              <p className="text-[#52525B] leading-relaxed">
                {confirmedOrder.customerName}
                <br />
                {confirmedOrder.shippingAddress.line1}
                {confirmedOrder.shippingAddress.line2 ? `, ${confirmedOrder.shippingAddress.line2}` : ''}
                <br />
                {confirmedOrder.shippingAddress.city}, {confirmedOrder.shippingAddress.state} –{' '}
                {confirmedOrder.shippingAddress.pinCode}
                <br />
                Phone: +91 {confirmedOrder.customerPhone}
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-semibold text-[#18181B]">Payment &amp; Delivery</div>
              <p className="text-[#52525B]">Method: {confirmedOrder.paymentMethod}</p>
              <p className="text-[#52525B]">Payment Status: {confirmedOrder.paymentStatus}</p>
              {confirmedOrder.gatewayPaymentId && (
                <p className="text-[#52525B] font-mono">Ref: {confirmedOrder.gatewayPaymentId}</p>
              )}
              <p className="text-[#52525B]">Estimated Delivery: {confirmedOrder.estimatedDelivery}</p>
            </div>
          </div>

          <div className="pt-5 border-t border-[#E4E4E7] space-y-2.5 text-sm">
            {confirmedOrder.items.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="font-medium text-[#18181B] truncate">{item.name}</div>
                  <div className="text-xs text-[#71717A]">Qty: {item.quantity}</div>
                </div>
                <div className="font-mono font-semibold text-[#18181B] tabular-nums shrink-0">
                  {formatINR(item.unitPrice * item.quantity)}
                </div>
              </div>
            ))}
            <div className="pt-3 border-t border-[#F4F4F5] space-y-1 text-xs">
              <div className="flex justify-between text-[#52525B]">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatINR(confirmedOrder.subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#52525B]">
                <span>Shipping</span>
                <span className="font-mono tabular-nums">
                  {confirmedOrder.shippingFee === 0 ? 'Free' : formatINR(confirmedOrder.shippingFee)}
                </span>
              </div>
              <div className="flex justify-between text-sm font-bold text-[#18181B] pt-1">
                <span>Total</span>
                <span className="font-mono tabular-nums">{formatINR(confirmedOrder.totalAmount)}</span>
              </div>
            </div>
          </div>

          <div className="pt-4 flex flex-wrap items-center justify-center gap-3">
            {onTrackOrder && (
              <button
                type="button"
                onClick={() => onTrackOrder(confirmedOrder.orderNumber, confirmedOrder.customerPhone)}
                className="px-6 py-3 text-sm font-semibold text-[#18181B] bg-white border border-[#D4D4D8] hover:border-[#1E3A8A] hover:text-[#1E3A8A] rounded-md transition-colors"
              >
                Track Order
              </button>
            )}
            <button
              type="button"
              onClick={onContinueShopping}
              className="px-6 py-3 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors"
            >
              Continue Shopping
            </button>
            <a
              href={`https://wa.me/918770636787?text=${encodeURIComponent(
                `Hello Ekagra, my order ID is ${confirmedOrder.orderNumber}.`,
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>WhatsApp Help</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // EMPTY CART VIEW
  // =========================================================================

  if (items.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center space-y-4">
        <ShoppingBag className="w-12 h-12 text-[#A1A1AA] mx-auto" />
        <h1 className="font-serif text-3xl font-semibold text-[#18181B]">Your cart is empty</h1>
        <p className="text-sm text-[#52525B]">
          Add a 2027 Radha Naam Wall or Spiral Desk Calendar to place your order.
        </p>
        <button
          type="button"
          onClick={onContinueShopping}
          className="px-6 py-3 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors"
        >
          View Products
        </button>
      </div>
    );
  }

  // =========================================================================
  // SINGLE-PAGE GUEST CHECKOUT FORM
  // =========================================================================

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12">
      <button
        type="button"
        onClick={onContinueShopping}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52525B] hover:text-[#18181B] mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Store</span>
      </button>

      <div className="mb-8">
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B]">
          Checkout
        </h1>
        <p className="text-sm text-[#52525B] mt-1">
          No account or login required. Enter your delivery details and choose how to pay.
        </p>
      </div>

      <form onSubmit={handlePlaceOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left: Customer Details & Payment Method */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-[#E4E4E7] rounded-xl p-6 space-y-4">
            <h2 className="font-serif text-xl font-semibold text-[#18181B]">
              1. Delivery Details
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#18181B] mb-1.5">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#18181B] mb-1.5">
                  Mobile Number *
                </label>
                <input
                  type="tel"
                  required
                  inputMode="numeric"
                  maxLength={10}
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  placeholder="10-digit mobile number"
                  className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#18181B] mb-1.5">
                Full Delivery Address *
              </label>
              <input
                type="text"
                required
                value={line1}
                onChange={(e) => setLine1(e.target.value)}
                placeholder="House/Flat No., Street, Area"
                className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#1E3A8A]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#18181B] mb-1.5">
                Landmark (Optional)
              </label>
              <input
                type="text"
                value={line2}
                onChange={(e) => setLine2(e.target.value)}
                placeholder="Nearby temple, colony, or landmark"
                className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#1E3A8A]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#18181B] mb-1.5">
                  City *
                </label>
                <input
                  type="text"
                  required
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="City"
                  className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#1E3A8A]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#18181B] mb-1.5">
                  State *
                </label>
                <select
                  required
                  value={stateName}
                  onChange={(e) => setStateName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md bg-white focus:outline-none focus:border-[#1E3A8A]"
                >
                  {INDIAN_STATES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#18181B] mb-1.5">
                  PIN Code *
                </label>
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  maxLength={6}
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="6-digit PIN"
                  className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#1E3A8A]"
                />
                {serviceability && serviceability.pin === pinCode && (
                  <p
                    className={`mt-1 text-[11px] ${
                      serviceability.checking
                        ? 'text-[#71717A]'
                        : serviceability.serviceable
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                    }`}
                  >
                    {serviceability.checking
                      ? 'Checking delivery availability...'
                      : serviceability.serviceable
                        ? `Delivery available${serviceability.etd ? ` · Est. ${serviceability.etd}` : ''}`
                        : 'Limited courier coverage for this PIN — our team will confirm after ordering.'}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="bg-white border border-[#E4E4E7] rounded-xl p-6 space-y-4">
            <h2 className="font-serif text-xl font-semibold text-[#18181B]">
              2. Payment Method
            </h2>

            <div className="space-y-3">
              <label
                className={`flex items-start gap-3 p-4 rounded-lg border cursor-pointer transition-colors ${
                  paymentMethod === 'Razorpay'
                    ? 'border-[#1E3A8A] bg-[#EFF6FF]'
                    : 'border-[#E4E4E7] hover:border-[#A1A1AA]'
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value="Razorpay"
                  checked={paymentMethod === 'Razorpay'}
                  onChange={() => setPaymentMethod('Razorpay')}
                  className="mt-1 accent-[#1E3A8A]"
                />
                <CreditCard className="w-5 h-5 text-[#1E3A8A] shrink-0 mt-0.5" />
                <div className="flex-1">
                  <div className="text-sm font-semibold text-[#18181B]">
                    Razorpay Online Payment
                  </div>
                  <div className="text-xs text-[#52525B] mt-0.5">
                    Pay securely via UPI, Debit/Credit Card, or Net Banking. Verified on our server.
                  </div>
                  {paymentConfig && !paymentConfig.configured && (
                    <div className="text-xs text-amber-800 mt-1.5 font-medium">
                      Online payment is currently unavailable — please choose Cash on Delivery.
                    </div>
                  )}
                </div>
              </label>

              <label
                className={`flex items-start gap-3 p-4 rounded-lg border cursor-pointer transition-colors ${
                  paymentMethod === 'Cash on Delivery'
                    ? 'border-[#1E3A8A] bg-[#EFF6FF]'
                    : 'border-[#E4E4E7] hover:border-[#A1A1AA]'
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  value="Cash on Delivery"
                  checked={paymentMethod === 'Cash on Delivery'}
                  onChange={() => setPaymentMethod('Cash on Delivery')}
                  className="mt-1 accent-[#1E3A8A]"
                />
                <Banknote className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="flex-1">
                  <div className="text-sm font-semibold text-[#18181B]">Cash on Delivery (COD)</div>
                  <div className="text-xs text-[#52525B] mt-0.5">
                    Pay cash when your calendar is delivered. No extra COD fee.
                  </div>
                </div>
              </label>
            </div>
          </div>

          {error && (
            <div className="flex items-start gap-2.5 p-4 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Right: Order Summary */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 bg-white border border-[#E4E4E7] rounded-xl p-6 space-y-5">
          <h2 className="font-serif text-xl font-semibold text-[#18181B]">Order Summary</h2>

          <div className="divide-y divide-[#F4F4F5]">
            {items.map((item) => (
              <div key={item.id} className="py-3 flex gap-3">
                <div className="w-16 h-16 rounded-md overflow-hidden bg-[#EFEFF1] border border-[#E4E4E7] shrink-0">
                  <CalendarVisual
                    imageUrl={item.image}
                    artworkVariant={item.artworkVariant}
                    alt={item.name}
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-xs font-semibold text-[#18181B] line-clamp-2">
                      {item.name}
                    </h3>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.id)}
                      aria-label={`Remove ${item.name}`}
                      className="text-[#71717A] hover:text-rose-600 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="mt-2 flex items-center justify-between">
                    <div className="inline-flex items-center border border-[#D4D4D8] rounded">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.id, -1)}
                        aria-label="Decrease quantity"
                        className="w-6 h-6 inline-flex items-center justify-center hover:bg-[#F4F4F5]"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-6 text-center font-mono text-xs font-semibold tabular-nums">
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
                    <span className="font-mono text-xs font-semibold tabular-nums text-[#18181B]">
                      {formatINR(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-4 border-t border-[#E4E4E7] space-y-2 text-sm">
            <div className="flex justify-between text-[#52525B]">
              <span>Subtotal</span>
              <span className="font-mono tabular-nums text-[#18181B]">{formatINR(subtotal)}</span>
            </div>
            <div className="flex justify-between text-[#52525B]">
              <span>Shipping</span>
              <span className="font-mono tabular-nums text-[#18181B]">
                {shippingFee === 0 ? 'Free' : formatINR(shippingFee)}
              </span>
            </div>
            <div className="flex justify-between text-base font-bold text-[#18181B] pt-3 border-t border-[#E4E4E7]">
              <span>Total Payable</span>
              <span className="font-mono tabular-nums">{formatINR(totalAmount)}</span>
            </div>
            <p className="text-[11px] text-[#71717A]">Inclusive of all taxes (12% GST).</p>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-3.5 px-5 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors disabled:opacity-60 min-h-[48px]"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {paymentMethod === 'Razorpay' ? 'Processing Payment...' : 'Placing Order...'}
                </span>
              </>
            ) : (
              <span>
                {paymentMethod === 'Razorpay'
                  ? `Pay ${formatINR(totalAmount)} with Razorpay`
                  : `Place COD Order · ${formatINR(totalAmount)}`}
              </span>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}
