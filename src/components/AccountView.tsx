import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Download,
  Heart,
  KeyRound,
  LogOut,
  MapPin,
  Package,
  Plus,
  Search,
  Shield,
  ShoppingBag,
  Trash2,
  Truck,
  User,
  XCircle,
} from 'lucide-react';
import type { Address, Order, OrderStatus, Product, UserProfile } from '../types';
import { ApiError, apiRequest } from '../lib/api';
import { getSupabaseBrowserClient, isSupabaseBrowserConfigured } from '../lib/supabase';
import { INDIAN_STATES, downloadOrderInvoiceHtml, formatDateIN, formatINR } from '../lib/format';
import { loadFrontendOrders, updateFrontendOrder } from '../lib/frontendStore';
import { CalendarVisual } from './CalendarVisual';
import { EkagraLogo } from './EkagraLogo';

interface AccountViewProps {
  user: UserProfile | null;
  authToken: string | null;
  products: Product[];
  wishlist: string[];
  onAuthSuccess: (token: string, user: UserProfile) => void;
  onUserUpdated: (user: UserProfile) => void;
  onLogout: () => void;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
  onOpenAdmin: () => void;
}

type AuthMode = 'login' | 'signup' | 'reset';
type DashboardTab = 'orders' | 'addresses' | 'profile' | 'wishlist' | 'track';

export function AccountView({
  user,
  authToken,
  products,
  wishlist,
  onAuthSuccess,
  onUserUpdated,
  onLogout,
  onSelectProduct,
  onQuickAdd,
  onToggleWishlist,
  onOpenAdmin,
}: AccountViewProps) {
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [tab, setTab] = useState<DashboardTab>('orders');

  // Auth form state
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [authMessage, setAuthMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Dashboard state
  const [orders, setOrders] = useState<Order[]>([]);
  const [localOrders, setLocalOrders] = useState<Order[]>(() => loadFrontendOrders());
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [profileName, setProfileName] = useState(user?.name || '');
  const [profilePhone, setProfilePhone] = useState(user?.phone || '');
  const [profileStatus, setProfileStatus] = useState('');

  useEffect(() => {
    setLocalOrders(loadFrontendOrders());
  }, []);

  // Address form
  const [showAddrForm, setShowAddrForm] = useState(false);
  const [addrLabel, setAddrLabel] = useState('Home');
  const [addrType, setAddrType] = useState<'shipping' | 'billing' | 'both'>('both');
  const [addrFullName, setAddrFullName] = useState(user?.name || '');
  const [addrPhone, setAddrPhone] = useState(user?.phone || '');
  const [addrLine1, setAddrLine1] = useState('');
  const [addrLine2, setAddrLine2] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrState, setAddrState] = useState('Madhya Pradesh');
  const [addrPin, setAddrPin] = useState('');
  const [addrGstin, setAddrGstin] = useState('');
  const [addrError, setAddrError] = useState('');
  const [orderActionError, setOrderActionError] = useState('');

  // Public Order Tracker (available for both guests and signed-in users)
  const [trackOrderNo, setTrackOrderNo] = useState('');
  const [trackEmail, setTrackEmail] = useState('');
  const [trackedOrder, setTrackedOrder] = useState<Order | null>(null);
  const [trackError, setTrackError] = useState('');

  const fetchAccountData = useCallback(async () => {
    if (!authToken) return;
    setLoadingOrders(true);
    try {
      const res = await apiRequest<{ user: UserProfile; orders: Order[] }>('/api/account/me', {
        token: authToken,
      });
      onUserUpdated(res.user);
      setOrders(res.orders);
      setProfileName(res.user.name);
      setProfilePhone(res.user.phone);
    } catch {
      // handled gracefully
    } finally {
      setLoadingOrders(false);
    }
  }, [authToken, onUserUpdated]);

  useEffect(() => {
    if (user && authToken) {
      fetchAccountData();
    }
  }, [authToken]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMessage(null);
    setAuthBusy(true);
    try {
      const supa = isSupabaseBrowserConfigured ? getSupabaseBrowserClient() : null;
      if (supa) {
        const { data, error: supaError } = await supa.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (!supaError && data.session?.access_token) {
          const accessToken = data.session.access_token;
          try {
            const me = await apiRequest<{ user: UserProfile; orders: Order[] }>('/api/account/me', {
              token: accessToken,
            });
            setOrders(me.orders);
            onAuthSuccess(accessToken, me.user);
            return;
          } catch {
            const meta = (data.user?.user_metadata || {}) as Record<string, unknown>;
            const appMeta = (data.user?.app_metadata || {}) as Record<string, unknown>;
            const roleRaw = String(appMeta.role || meta.role || 'customer');
            onAuthSuccess(accessToken, {
              id: data.user.id,
              name: String(meta.full_name || meta.name || email.split('@')[0] || 'Customer'),
              email: data.user.email || email.trim(),
              phone: String(meta.phone || ''),
              role: roleRaw === 'admin' || roleRaw === 'manager' ? roleRaw : 'customer',
              addresses: [],
              wishlist: [],
              createdAt: data.user.created_at || new Date().toISOString(),
            });
            return;
          }
        }
        if (supaError && !supaError.message.toLowerCase().includes('invalid login credentials')) {
          throw new Error(supaError.message);
        }
      }

      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      onAuthSuccess(res.token, res.user);
    } catch (err) {
      setAuthMessage({ type: 'err', text: err instanceof Error ? err.message : 'Unable to sign in.' });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMessage(null);
    setAuthBusy(true);
    try {
      const supa = isSupabaseBrowserConfigured ? getSupabaseBrowserClient() : null;
      if (supa) {
        const { data, error: supaError } = await supa.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: {
              full_name: name.trim(),
              name: name.trim(),
              phone: phone.trim(),
            },
          },
        });
        if (supaError) {
          throw new Error(supaError.message);
        }
        if (data.session?.access_token) {
          const accessToken = data.session.access_token;
          try {
            const me = await apiRequest<{ user: UserProfile; orders: Order[] }>('/api/account/me', {
              token: accessToken,
            });
            setOrders(me.orders);
            onAuthSuccess(accessToken, me.user);
          } catch {
            onAuthSuccess(accessToken, {
              id: data.user?.id || `supa-${Date.now()}`,
              name: name.trim(),
              email: email.trim(),
              phone: phone.trim(),
              role: 'customer',
              addresses: [],
              wishlist: [],
              createdAt: new Date().toISOString(),
            });
          }
          return;
        }
        setAuthMessage({
          type: 'ok',
          text: 'Account created. Please check your email inbox to confirm your address before signing in.',
        });
        setAuthMode('login');
        return;
      }

      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/register', {
        method: 'POST',
        body: { name, email, phone, password },
      });
      onAuthSuccess(res.token, res.user);
    } catch (err) {
      setAuthMessage({ type: 'err', text: err instanceof Error ? err.message : 'Unable to create account.' });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRequestPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMessage(null);
    setAuthBusy(true);
    try {
      const supa = isSupabaseBrowserConfigured ? getSupabaseBrowserClient() : null;
      if (supa) {
        const { error: supaError } = await supa.auth.resetPasswordForEmail(email.trim(), {
          redirectTo: `${window.location.origin}/?page=account`,
        });
        if (supaError) {
          throw new Error(supaError.message);
        }
        setAuthMessage({
          type: 'ok',
          text: 'Password reset link sent to your email address.',
        });
        return;
      }

      const res = await apiRequest<{ message: string; previewCode?: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: { email },
      });
      setResetStep('confirm');
      setAuthMessage({
        type: 'ok',
        text: res.previewCode
          ? `${res.message} Verification code: ${res.previewCode}`
          : res.message,
      });
    } catch (err) {
      setAuthMessage({ type: 'err', text: err instanceof Error ? err.message : 'Reset request failed.' });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleConfirmPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthMessage(null);
    setAuthBusy(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: { email, code: resetCode, newPassword },
      });
      setAuthMessage({ type: 'ok', text: res.message });
      setAuthMode('login');
      setResetStep('request');
      setResetCode('');
      setNewPassword('');
    } catch (err) {
      setAuthMessage({ type: 'err', text: err instanceof Error ? err.message : 'Unable to reset password.' });
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setProfileStatus('');
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/account/profile', {
        method: 'PUT',
        token: authToken,
        body: { name: profileName, phone: profilePhone },
      });
      onUserUpdated(res.user);
      setProfileStatus('Profile updated successfully.');
    } catch (err) {
      setProfileStatus(err instanceof Error ? err.message : 'Unable to update profile.');
    }
  };

  const handleAddAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setAddrError('');
    try {
      const res = await apiRequest<{ user: UserProfile; address: Address }>('/api/account/addresses', {
        method: 'POST',
        token: authToken,
        body: {
          label: addrLabel,
          addressType: addrType,
          fullName: addrFullName,
          phone: addrPhone,
          line1: addrLine1,
          line2: addrLine2,
          city: addrCity,
          state: addrState,
          pinCode: addrPin,
          gstin: addrGstin,
        },
      });
      onUserUpdated(res.user);
      setShowAddrForm(false);
      setAddrLine1('');
      setAddrLine2('');
      setAddrCity('');
      setAddrPin('');
      setAddrGstin('');
    } catch (err) {
      setAddrError(err instanceof Error ? err.message : 'Unable to save address.');
    }
  };

  const handleDeleteAddress = async (addressId: string) => {
    if (!authToken) return;
    setAddrError('');
    try {
      const res = await apiRequest<{ user: UserProfile }>(`/api/account/addresses/${addressId}`, {
        method: 'DELETE',
        token: authToken,
      });
      onUserUpdated(res.user);
    } catch (err) {
      setAddrError(err instanceof Error ? err.message : 'Unable to delete address.');
    }
  };

  const handleSetDefaultAddress = async (addressId: string) => {
    if (!authToken) return;
    setAddrError('');
    try {
      const res = await apiRequest<{ user: UserProfile }>(`/api/account/addresses/${addressId}`, {
        method: 'PUT',
        token: authToken,
        body: { isDefault: true },
      });
      onUserUpdated(res.user);
    } catch (err) {
      setAddrError(err instanceof Error ? err.message : 'Unable to set default address.');
    }
  };

  const DELIVERY_STAGES: OrderStatus[] = [
    'Confirmed',
    'In Production',
    'Quality Check',
    'Shipped',
    'Out for Delivery',
    'Delivered',
  ];

  const handleAdvanceLocalDelivery = (order: Order) => {
    const idx = DELIVERY_STAGES.indexOf(order.status);
    if (idx < 0 || idx >= DELIVERY_STAGES.length - 1) return;
    const nextStatus = DELIVERY_STAGES[idx + 1];
    const stageNotes: Record<string, string> = {
      'In Production': 'Order assigned to Gwalior press floor for 350 GSM sheet printing.',
      'Quality Check': 'Artwork alignment, lamination, and flat-pack protection inspected.',
      Shipped: `Dispatched from Gwalior hub via courier (AWB: ${order.trackingNumber}).`,
      'Out for Delivery': `Shipment reached ${order.shippingAddress.city} hub and is out for delivery.`,
      Delivered: `Delivered to ${order.shippingAddress.fullName || order.customerName} at ${order.shippingAddress.city}.`,
    };
    const nowIso = new Date().toISOString();
    const noteText = stageNotes[nextStatus] || `Order moved to ${nextStatus}.`;
    const updated = updateFrontendOrder(order.id, (prev) => ({
      ...prev,
      status: nextStatus,
      paymentStatus:
        nextStatus === 'Delivered' && prev.paymentMethod === 'Cash on Delivery'
          ? 'Paid'
          : prev.paymentStatus,
      timeline: [
        ...(prev.timeline || []),
        {
          status: nextStatus,
          timestamp: nowIso,
          note: noteText,
        },
      ],
      notes: [
        ...(prev.notes || []),
        {
          id: `note-${Date.now()}`,
          orderId: prev.orderNumber,
          authorName: 'Ekagra Fulfillment',
          authorRole: 'admin',
          note: noteText,
          isCustomerVisible: true,
          createdAt: nowIso,
        },
      ],
    }));
    setLocalOrders(loadFrontendOrders());
    if (updated && trackedOrder?.orderNumber === updated.orderNumber) {
      setTrackedOrder(updated);
    }
  };

  const handleCancelLocalOrder = (order: Order) => {
    const nowIso = new Date().toISOString();
    const updated = updateFrontendOrder(order.id, (prev) => ({
      ...prev,
      status: 'Cancelled',
      paymentStatus: prev.paymentStatus === 'Paid' ? 'Refunded' : 'Pending',
      timeline: [
        ...(prev.timeline || []),
        {
          status: 'Cancelled',
          timestamp: nowIso,
          note: 'Order cancelled by customer prior to dispatch.',
        },
      ],
      notes: [
        ...(prev.notes || []),
        {
          id: `note-${Date.now()}`,
          orderId: prev.orderNumber,
          authorName: prev.customerName,
          authorRole: 'customer',
          note: 'Order cancelled by customer prior to dispatch.',
          isCustomerVisible: true,
          createdAt: nowIso,
        },
      ],
    }));
    setLocalOrders(loadFrontendOrders());
    if (updated && trackedOrder?.orderNumber === updated.orderNumber) {
      setTrackedOrder(updated);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setOrderActionError('');
    const foundLocal = localOrders.find((o) => o.id === orderId);
    if (authToken) {
      try {
        const res = await apiRequest<{ order: Order }>(`/api/account/orders/${orderId}/cancel`, {
          method: 'POST',
          token: authToken,
        });
        setOrders((prev) => prev.map((o) => (o.id === orderId ? res.order : o)));
        if (foundLocal) {
          updateFrontendOrder(orderId, () => res.order);
          setLocalOrders(loadFrontendOrders());
        }
        return;
      } catch (err) {
        if (!(err instanceof ApiError && err.isUnreachable)) {
          setOrderActionError(err instanceof Error ? err.message : 'Unable to cancel order.');
          return;
        }
      }
    }
    if (foundLocal) {
      handleCancelLocalOrder(foundLocal);
    }
  };

  const handleTrackOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError('');
    setTrackedOrder(null);
    const needle = trackOrderNo.trim().toUpperCase();
    const localList = loadFrontendOrders();
    const localHit = localList.find(
      (o) =>
        o.orderNumber.toUpperCase() === needle ||
        o.trackingNumber.toUpperCase() === needle,
    );

    try {
      const q = new URLSearchParams({ orderNumber: trackOrderNo.trim() });
      if (trackEmail.trim()) q.set('email', trackEmail.trim());
      const res = await apiRequest<{ order: Order }>(`/api/orders/track?${q.toString()}`);
      setTrackedOrder(res.order);
      if (localHit) {
        updateFrontendOrder(localHit.id, () => res.order);
        setLocalOrders(loadFrontendOrders());
      }
      return;
    } catch (err) {
      if (localHit) {
        setTrackedOrder(localHit);
        return;
      }
      setTrackError(
        err instanceof Error ? err.message : 'Order not found. Check your Order ID or Tracking Number.',
      );
    }
  };

  // Unauthenticated View: Saved Browser Orders + Live Tracking + Customer Portal
  if (!user || !authToken) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-10">
        {localOrders.length > 0 && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#1E3A8A]">Order History &amp; Live Delivery</p>
                <h1 className="font-serif text-3xl font-semibold text-[#18181B] mt-0.5">
                  Your Recent Orders ({localOrders.length})
                </h1>
              </div>
              <p className="text-xs text-[#52525B]">
                Saved in this browser · Track dispatch progress or download GST invoices anytime.
              </p>
            </div>

            <div className="space-y-4">
              {localOrders.map((order) => {
                const stageIdx = DELIVERY_STAGES.indexOf(order.status);
                return (
                  <div
                    key={order.id}
                    className="bg-white/95 backdrop-blur-md border border-[#E4E4E7] rounded-lg p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#F4F4F5]">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-bold text-[#18181B] tabular-nums">
                            {order.orderNumber}
                          </span>
                          <span className="text-xs font-semibold text-[#1E3A8A]">· {order.status}</span>
                          <span className="text-xs text-emerald-700 font-medium">
                            · {order.paymentStatus} ({order.paymentMethod})
                          </span>
                        </div>
                        <p className="text-xs text-[#71717A] mt-1">
                          Placed {formatDateIN(order.createdAt)} · Tracking:{' '}
                          <span className="font-mono text-[#18181B]">{order.trackingNumber}</span> · Est. Delivery:{' '}
                          <strong className="text-[#18181B]">{order.estimatedDelivery}</strong>
                        </p>
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className="text-lg font-bold text-[#18181B]">{formatINR(order.totalAmount)}</div>
                        <div className="text-[11px] text-[#71717A]">
                          {order.gstType === 'CGST+SGST'
                            ? `CGST ${formatINR(order.cgstAmount || 0)} + SGST ${formatINR(order.sgstAmount || 0)}`
                            : `IGST ${formatINR(order.igstAmount || order.gstAmount)}`}
                        </div>
                      </div>
                    </div>

                    {/* Interactive Delivery Progress Bar */}
                    {order.status !== 'Cancelled' && (
                      <div className="bg-[#FAFAF9] border border-[#E4E4E7] rounded-md p-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#18181B]">
                            <Truck className="w-3.5 h-3.5 text-[#1E3A8A]" />
                            <span>Live Delivery Progress</span>
                          </div>
                          {stageIdx >= 0 && stageIdx < DELIVERY_STAGES.length - 1 && (
                            <button
                              type="button"
                              onClick={() => handleAdvanceLocalDelivery(order)}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E3A8A] hover:underline whitespace-nowrap"
                            >
                              <span>Simulate Next Stage ({DELIVERY_STAGES[stageIdx + 1]})</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
                          {DELIVERY_STAGES.map((st, idx) => {
                            const done = stageIdx >= idx;
                            return (
                              <div key={st} className="space-y-1">
                                <div
                                  className={`h-1.5 rounded-full ${
                                    done ? 'bg-emerald-600' : 'bg-[#E4E4E7]'
                                  }`}
                                />
                                <div
                                  className={`text-[11px] flex items-center gap-1 ${
                                    done ? 'font-semibold text-[#18181B]' : 'text-[#71717A]'
                                  }`}
                                >
                                  {done && <Check className="w-3 h-3 text-emerald-600 shrink-0" />}
                                  <span className="truncate">{st}</span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Items & Delivery Address */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                      <div className="space-y-1.5">
                        <div className="font-semibold text-[#18181B]">Ordered Items</div>
                        {order.items.map((it) => (
                          <div key={it.id} className="flex items-center justify-between gap-2">
                            <span className="text-[#52525B] truncate">
                              {it.name} × {it.quantity}
                            </span>
                            <span className="font-mono text-[#18181B] tabular-nums shrink-0">
                              {formatINR(it.unitPrice * it.quantity)}
                            </span>
                          </div>
                        ))}
                      </div>
                      <div className="space-y-1 text-[#52525B]">
                        <div className="font-semibold text-[#18181B]">Deliver To</div>
                        <p>
                          {order.shippingAddress.fullName} · +91 {order.shippingAddress.phone}
                        </p>
                        <p>
                          {order.shippingAddress.line1}
                          {order.shippingAddress.line2 ? `, ${order.shippingAddress.line2}` : ''},{' '}
                          {order.shippingAddress.city}, {order.shippingAddress.state} – {order.shippingAddress.pinCode}
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#F4F4F5] flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs text-[#71717A]">
                        {order.notes && order.notes.length > 0
                          ? order.notes[order.notes.length - 1].note
                          : 'Order confirmed at Ekagra studio.'}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => downloadOrderInvoiceHtml(order)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#18181B] border border-[#D4D4D8] hover:border-[#18181B] rounded-md whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>GST Invoice</span>
                        </button>
                        {['Pending Payment', 'Confirmed', 'In Production'].includes(order.status) && (
                          <button
                            type="button"
                            onClick={() => handleCancelLocalOrder(order)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-700 border border-rose-200 hover:bg-rose-50 rounded-md whitespace-nowrap"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Cancel</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Auth Card */}
          <div className="lg:col-span-7 bg-white/95 backdrop-blur-md border border-[#E4E4E7] rounded-lg p-6 sm:p-8 space-y-6">
            <div>
              <EkagraLogo className="h-11 w-auto mb-2.5" />
              <p className="text-xs font-medium text-[#1E3A8A]">Ekagra Customer Portal</p>
              <h2 className="font-serif text-3xl font-semibold text-[#18181B] mt-1">
                {authMode === 'login'
                  ? 'Sign In to Your Account'
                  : authMode === 'signup'
                    ? 'Create Customer Account'
                    : 'Reset Your Password'}
              </h2>
              <p className="text-xs text-[#52525B] mt-1.5">
                Access saved billing &amp; shipping addresses, GST invoices, persistent cart, and order tracking.
              </p>
            </div>

            <div className="flex gap-2 border-b border-[#E4E4E7] pb-3">
              {[
                { id: 'login' as AuthMode, label: 'Sign In' },
                { id: 'signup' as AuthMode, label: 'Create Account' },
                { id: 'reset' as AuthMode, label: 'Forgot Password' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setAuthMode(m.id);
                    setAuthMessage(null);
                  }}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors ${
                    authMode === m.id
                      ? 'bg-[#18181B] text-white'
                      : 'bg-[#F4F4F5] text-[#52525B] hover:text-[#18181B]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {authMode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">Email Address</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">Password</label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors disabled:opacity-60"
                >
                  {authBusy ? 'Signing In...' : 'Sign In'}
                </button>
              </form>
            )}

            {authMode === 'signup' && (
              <form onSubmit={handleSignup} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#52525B] mb-1">Mobile (+91)</label>
                    <input
                      type="tel"
                      maxLength={10}
                      value={phone}
                      onChange={(e) => setPhone(e.target.value.replace(/[^0-9]/g, ''))}
                      placeholder="10-digit mobile"
                      className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#D4D4D8] rounded-md"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">Email Address *</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">
                    Password (min 6 characters) *
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Choose a strong password"
                    className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors disabled:opacity-60"
                >
                  {authBusy ? 'Creating Account...' : 'Create Account'}
                </button>
              </form>
            )}

            {authMode === 'reset' && (
              <div className="space-y-4">
                {resetStep === 'request' ? (
                  <form onSubmit={handleRequestPasswordReset} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-[#52525B] mb-1">
                        Registered Email Address
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="w-full py-3 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md"
                    >
                      <KeyRound className="w-4 h-4" />
                      <span>{authBusy ? 'Sending...' : 'Request Reset Code'}</span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleConfirmPasswordReset} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-[#52525B] mb-1">6-Digit Reset Code</label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={resetCode}
                        onChange={(e) => setResetCode(e.target.value.replace(/[^0-9]/g, ''))}
                        placeholder="123456"
                        className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#D4D4D8] rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#52525B] mb-1">New Password</label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Min 6 characters"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={authBusy}
                      className="w-full py-3 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md"
                    >
                      {authBusy ? 'Updating...' : 'Update Password'}
                    </button>
                  </form>
                )}
              </div>
            )}

            {authMessage && (
              <div
                className={`p-3 rounded-md text-xs border ${
                  authMessage.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                }`}
              >
                {authMessage.text}
              </div>
            )}
          </div>

          {/* Right: Guest Order Tracking */}
          <div className="lg:col-span-5 bg-white/95 backdrop-blur-md border border-[#E4E4E7] rounded-lg p-6 space-y-5">
            <div>
              <h2 className="font-serif text-2xl font-semibold text-[#18181B]">Track an Order</h2>
              <p className="text-xs text-[#52525B] mt-1">
                Placed an order as a guest? Look up live studio dispatch status anytime.
              </p>
            </div>
            <form onSubmit={handleTrackOrder} className="space-y-3">
              <input
                type="text"
                required
                value={trackOrderNo}
                onChange={(e) => setTrackOrderNo(e.target.value.toUpperCase())}
                placeholder="Order Number (e.g. EKG-2027-1045)"
                className="w-full px-3.5 py-2.5 text-sm font-mono uppercase border border-[#D4D4D8] rounded-md"
              />
              <input
                type="email"
                value={trackEmail}
                onChange={(e) => setTrackEmail(e.target.value)}
                placeholder="Order Email (optional for full details)"
                className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md"
              />
              <button
                type="submit"
                className="w-full py-2.5 inline-flex items-center justify-center gap-2 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md"
              >
                <Search className="w-3.5 h-3.5" />
                <span>Track Order</span>
              </button>
            </form>
            {trackError && <p className="text-xs text-rose-600">{trackError}</p>}
            {trackedOrder && (
              <div className="p-4 bg-[#FAFAF9] border border-[#E4E4E7] rounded-md space-y-2 text-xs">
                <div className="flex items-center justify-between font-semibold text-[#18181B]">
                  <span className="font-mono">{trackedOrder.orderNumber}</span>
                  <span className="text-[#1E3A8A]">{trackedOrder.status}</span>
                </div>
                <p className="text-[#52525B]">
                  Total: <span className="font-mono font-semibold">{formatINR(trackedOrder.totalAmount)}</span> ·{' '}
                  {trackedOrder.paymentStatus}
                </p>
                <p className="text-[#52525B]">Tracking: {trackedOrder.trackingNumber}</p>
                <p className="text-[#52525B]">Est. Delivery: {trackedOrder.estimatedDelivery}</p>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const wishedProducts = products.filter((p) => wishlist.includes(p.id));
  const combinedOrders: Order[] = [
    ...localOrders,
    ...orders.filter((srv) => !localOrders.some((loc) => loc.orderNumber === srv.orderNumber)),
  ];

  // Authenticated Customer Dashboard
  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-[#E4E4E7]">
        <div>
          <EkagraLogo className="h-11 w-auto mb-2.5" />
          <p className="text-xs font-medium text-[#1E3A8A]">Customer Account</p>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B] mt-1">
            Welcome, {user.name}
          </h1>
          <p className="text-xs text-[#52525B] mt-1">
            {user.email} {user.phone ? `· +91 ${user.phone}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {(user.role === 'admin' || user.role === 'manager') && (
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#18181B] rounded-md"
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Admin Panel</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#18181B] bg-white border border-[#D4D4D8] hover:border-[#18181B] rounded-md"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 py-5 border-b border-[#E4E4E7]">
        {[
          { id: 'orders' as DashboardTab, label: `Order History (${combinedOrders.length})`, icon: Package },
          { id: 'addresses' as DashboardTab, label: `Addresses (${user.addresses.length})`, icon: MapPin },
          { id: 'profile' as DashboardTab, label: 'Profile', icon: User },
          { id: 'wishlist' as DashboardTab, label: `Wishlist (${wishedProducts.length})`, icon: Heart },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-md transition-colors ${
                tab === item.id
                  ? 'bg-[#18181B] text-white'
                  : 'bg-white border border-[#E4E4E7] text-[#52525B] hover:text-[#18181B]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Orders */}
      {tab === 'orders' && (
        <div className="pt-8 space-y-5">
          {orderActionError && (
            <div className="p-3 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {orderActionError}
            </div>
          )}
          {loadingOrders && combinedOrders.length === 0 ? (
            <p className="text-sm text-[#52525B]">Loading your orders...</p>
          ) : combinedOrders.length === 0 ? (
            <div className="bg-white border border-[#E4E4E7] rounded-lg p-10 text-center">
              <Package className="w-9 h-9 text-[#A1A1AA] mx-auto mb-3" />
              <h2 className="font-serif text-2xl font-semibold text-[#18181B]">No orders yet</h2>
              <p className="text-xs text-[#52525B] mt-1">
                Orders placed with your account email appear here automatically with GST invoices.
              </p>
            </div>
          ) : (
            combinedOrders.map((order) => (
              <div
                key={order.id}
                className="bg-white border border-[#E4E4E7] rounded-lg p-6 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#F4F4F5]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[#18181B]">
                        {order.orderNumber}
                      </span>
                      <span className="px-2 py-0.5 text-[11px] font-semibold bg-[#F4F4F5] text-[#18181B] rounded">
                        {order.status}
                      </span>
                      <span className="px-2 py-0.5 text-[11px] font-medium bg-[#1E3A8A]/10 text-[#1E3A8A] rounded">
                        {order.paymentStatus}
                      </span>
                    </div>
                    <p className="text-xs text-[#71717A] mt-1">
                      Placed on {formatDateIN(order.createdAt)} · Tracking:{' '}
                      <span className="font-mono">{order.trackingNumber}</span>
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="font-mono text-lg font-bold text-[#18181B]">
                      {formatINR(order.totalAmount)}
                    </div>
                    <div className="text-[11px] text-[#71717A]">
                      {order.gstType === 'CGST+SGST'
                        ? `CGST ${formatINR(order.cgstAmount || 0)} + SGST ${formatINR(order.sgstAmount || 0)}`
                        : `IGST ${formatINR(order.igstAmount || order.gstAmount)}`}
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  {order.items.map((it) => (
                    <div key={it.id} className="flex items-center justify-between text-xs">
                      <span className="text-[#18181B] font-medium">
                        {it.name} <span className="text-[#71717A]">× {it.quantity}</span>
                      </span>
                      <span className="font-mono text-[#18181B]">
                        {formatINR(it.unitPrice * it.quantity)}
                      </span>
                    </div>
                  ))}
                </div>

                {order.notes && order.notes.length > 0 && (
                  <div className="p-3 bg-[#FAFAF9] border border-[#E4E4E7] rounded-md space-y-1.5 text-xs">
                    <div className="font-semibold text-[#18181B]">Studio Notes</div>
                    {order.notes.map((n) => (
                      <p key={n.id} className="text-[#52525B]">
                        {n.note} <span className="text-[#A1A1AA]">· {formatDateIN(n.createdAt)}</span>
                      </p>
                    ))}
                  </div>
                )}

                <div className="pt-3 border-t border-[#F4F4F5] flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-[#52525B]">
                    Est. Delivery: <strong className="text-[#18181B]">{order.estimatedDelivery}</strong>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => downloadOrderInvoiceHtml(order)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#18181B] border border-[#D4D4D8] hover:border-[#18181B] rounded-md"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>GST Invoice</span>
                    </button>
                    {['Pending Payment', 'Confirmed', 'In Production'].includes(order.status) && (
                      <button
                        type="button"
                        onClick={() => handleCancelOrder(order.id)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-700 border border-rose-200 hover:bg-rose-50 rounded-md"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Cancel Order</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Tab 2: Saved Addresses */}
      {tab === 'addresses' && (
        <div className="pt-8 space-y-6">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-2xl font-semibold text-[#18181B]">Saved Addresses</h2>
            <button
              type="button"
              onClick={() => setShowAddrForm((v) => !v)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Address</span>
            </button>
          </div>

          {addrError && !showAddrForm && (
            <p className="text-xs text-rose-600">{addrError}</p>
          )}
          {showAddrForm && (
            <form
              onSubmit={handleAddAddress}
              className="bg-white border border-[#E4E4E7] rounded-lg p-6 space-y-4 max-w-2xl"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  value={addrLabel}
                  onChange={(e) => setAddrLabel(e.target.value)}
                  placeholder="Label (Home / Office)"
                  className="px-3 py-2 text-sm border border-[#D4D4D8] rounded-md"
                />
                <select
                  value={addrType}
                  onChange={(e) => setAddrType(e.target.value as 'shipping' | 'billing' | 'both')}
                  className="px-3 py-2 text-sm bg-white border border-[#D4D4D8] rounded-md"
                >
                  <option value="both">Shipping &amp; Billing</option>
                  <option value="shipping">Shipping Only</option>
                  <option value="billing">Billing Only</option>
                </select>
                <input
                  type="text"
                  maxLength={15}
                  value={addrGstin}
                  onChange={(e) => setAddrGstin(e.target.value.toUpperCase())}
                  placeholder="GSTIN (Optional)"
                  className="px-3 py-2 text-sm font-mono uppercase border border-[#D4D4D8] rounded-md"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={addrFullName}
                  onChange={(e) => setAddrFullName(e.target.value)}
                  placeholder="Recipient Full Name *"
                  className="px-3 py-2 text-sm border border-[#D4D4D8] rounded-md"
                />
                <input
                  type="tel"
                  required
                  maxLength={10}
                  value={addrPhone}
                  onChange={(e) => setAddrPhone(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="10-digit Mobile *"
                  className="px-3 py-2 text-sm font-mono border border-[#D4D4D8] rounded-md"
                />
              </div>
              <input
                type="text"
                required
                value={addrLine1}
                onChange={(e) => setAddrLine1(e.target.value)}
                placeholder="Street, House No., Building *"
                className="w-full px-3 py-2 text-sm border border-[#D4D4D8] rounded-md"
              />
              <input
                type="text"
                value={addrLine2}
                onChange={(e) => setAddrLine2(e.target.value)}
                placeholder="Landmark / Area (Optional)"
                className="w-full px-3 py-2 text-sm border border-[#D4D4D8] rounded-md"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={addrCity}
                  onChange={(e) => setAddrCity(e.target.value)}
                  placeholder="City *"
                  className="px-3 py-2 text-sm border border-[#D4D4D8] rounded-md"
                />
                <select
                  value={addrState}
                  onChange={(e) => setAddrState(e.target.value)}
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
                  required
                  maxLength={6}
                  value={addrPin}
                  onChange={(e) => setAddrPin(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="6-digit PIN *"
                  className="px-3 py-2 text-sm font-mono border border-[#D4D4D8] rounded-md"
                />
              </div>
              {addrError && <p className="text-xs text-rose-600">{addrError}</p>}
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md"
                >
                  Save Address
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddrForm(false)}
                  className="px-4 py-2 text-xs font-semibold text-[#52525B]"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {user.addresses.map((addr) => (
              <div
                key={addr.id}
                className="bg-white border border-[#E4E4E7] rounded-lg p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-1 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-[#18181B]">{addr.label}</span>
                    {addr.isDefault && (
                      <span className="text-[10px] font-semibold text-[#1E3A8A] uppercase">Default</span>
                    )}
                  </div>
                  <p className="font-medium text-[#18181B]">{addr.fullName}</p>
                  <p className="text-[#52525B]">{addr.line1}</p>
                  {addr.line2 && <p className="text-[#52525B]">{addr.line2}</p>}
                  <p className="text-[#52525B]">
                    {addr.city}, {addr.state} – {addr.pinCode}
                  </p>
                  <p className="text-[#52525B]">+91 {addr.phone}</p>
                  {addr.gstin && <p className="font-mono text-[#71717A]">GSTIN: {addr.gstin}</p>}
                </div>
                <div className="pt-3 border-t border-[#F4F4F5] flex items-center justify-between text-xs">
                  {!addr.isDefault ? (
                    <button
                      type="button"
                      onClick={() => handleSetDefaultAddress(addr.id)}
                      className="font-semibold text-[#1E3A8A] hover:underline"
                    >
                      Set Default
                    </button>
                  ) : (
                    <span className="text-[#71717A]">Primary</span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDeleteAddress(addr.id)}
                    className="inline-flex items-center gap-1 text-rose-600 hover:underline"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: Profile */}
      {tab === 'profile' && (
        <form
          onSubmit={handleSaveProfile}
          className="pt-8 max-w-lg space-y-4 bg-white border border-[#E4E4E7] rounded-lg p-6 mt-8"
        >
          <h2 className="font-serif text-2xl font-semibold text-[#18181B]">Account Profile</h2>
          <div>
            <label className="block text-xs text-[#52525B] mb-1">Full Name</label>
            <input
              type="text"
              required
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs text-[#52525B] mb-1">Email</label>
            <input
              type="email"
              disabled
              value={user.email}
              className="w-full px-3.5 py-2.5 text-sm bg-[#F4F4F5] border border-[#E4E4E7] rounded-md text-[#71717A]"
            />
          </div>
          <div>
            <label className="block text-xs text-[#52525B] mb-1">Mobile Number (+91)</label>
            <input
              type="tel"
              maxLength={10}
              value={profilePhone}
              onChange={(e) => setProfilePhone(e.target.value.replace(/[^0-9]/g, ''))}
              className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#D4D4D8] rounded-md"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md"
          >
            Save Profile
          </button>
          {profileStatus && <p className="text-xs text-emerald-700">{profileStatus}</p>}
        </form>
      )}

      {/* Tab 4: Wishlist */}
      {tab === 'wishlist' && (
        <div className="pt-8">
          {wishedProducts.length === 0 ? (
            <div className="bg-white border border-[#E4E4E7] rounded-lg p-10 text-center">
              <Heart className="w-8 h-8 text-[#A1A1AA] mx-auto mb-3" />
              <p className="text-sm text-[#52525B]">Your wishlist is currently empty.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {wishedProducts.map((p) => (
                <div
                  key={p.id}
                  className="bg-white border border-[#E4E4E7] rounded-lg overflow-hidden flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => onSelectProduct(p)}
                    className="aspect-[4/3] bg-[#EFEFF1] overflow-hidden block w-full"
                  >
                    <CalendarVisual imageUrl={p.images[0]} artworkVariant={p.artworkVariant} alt={p.name} />
                  </button>
                  <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-[#18181B]">{p.name}</h3>
                      <p className="font-mono text-sm font-bold text-[#18181B] mt-1">
                        {formatINR(p.price)}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onQuickAdd(p)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>Add to Bag</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleWishlist(p.id)}
                        className="text-xs text-rose-600 hover:underline"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
