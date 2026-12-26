import { useMemo, useState } from 'react';
import { Loader2, Search } from 'lucide-react';
import type { Order, OrderStatus } from '../../types';
import { apiRequest } from '../../lib/api';
import { formatDateIN, formatINR } from '../../lib/format';

export interface AdminOrdersSummary {
  total: number;
  paidOnline: number;
  pendingCod: number;
  confirmed: number;
  shipped: number;
  delivered: number;
  cancelled: number;
  revenue: number;
}

interface AdminOrdersTabProps {
  token: string;
  orders: Order[];
  summary: AdminOrdersSummary | null;
  onRefresh: () => void;
}

const ORDER_STATUSES: OrderStatus[] = [
  'Pending Payment',
  'Confirmed',
  'Shipped',
  'Delivered',
  'Cancelled',
  'Refunded',
];

export function AdminOrdersTab({
  token,
  orders,
  summary,
  onRefresh,
}: AdminOrdersTabProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [trackingDrafts, setTrackingDrafts] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerPhone.includes(q) ||
        o.shippingAddress.pinCode.includes(q) ||
        o.shippingAddress.city.toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter]);

  const updateOrder = async (
    orderId: string,
    payload: { status?: OrderStatus; trackingNumber?: string; paymentStatus?: string },
  ) => {
    setBusyId(orderId);
    setFeedback(null);
    try {
      await apiRequest(`/api/admin/orders/${orderId}/status`, {
        method: 'PATCH',
        token,
        body: payload,
      });
      setFeedback({ type: 'ok', text: 'Order updated.' });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to update order.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleRefund = async (order: Order) => {
    const remaining = Math.max(0, order.totalAmount - (order.refundAmount || 0));
    if (remaining <= 0) return;
    setBusyId(order.id);
    setFeedback(null);
    try {
      await apiRequest(`/api/admin/orders/${order.id}/refund`, {
        method: 'POST',
        token,
        body: { amount: remaining, reason: 'Admin full refund', restock: true },
      });
      setFeedback({ type: 'ok', text: `Refund initiated for ${order.orderNumber}.` });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Refund failed.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="p-4 bg-white border border-[#E4E4E7] rounded-lg">
            <div className="text-xs text-[#71717A]">Total Orders</div>
            <div className="font-mono text-2xl font-bold text-[#18181B] mt-1 tabular-nums">
              {summary.total}
            </div>
          </div>
          <div className="p-4 bg-white border border-[#E4E4E7] rounded-lg">
            <div className="text-xs text-[#71717A]">Revenue (Active)</div>
            <div className="font-mono text-2xl font-bold text-[#18181B] mt-1 tabular-nums">
              {formatINR(summary.revenue)}
            </div>
          </div>
          <div className="p-4 bg-white border border-[#E4E4E7] rounded-lg">
            <div className="text-xs text-[#71717A]">Paid Online</div>
            <div className="font-mono text-2xl font-bold text-emerald-700 mt-1 tabular-nums">
              {summary.paidOnline}
            </div>
          </div>
          <div className="p-4 bg-white border border-[#E4E4E7] rounded-lg">
            <div className="text-xs text-[#71717A]">Pending COD</div>
            <div className="font-mono text-2xl font-bold text-amber-700 mt-1 tabular-nums">
              {summary.pendingCod}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by order ID, name, phone, city, or PIN..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#1E3A8A]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#1E3A8A]"
        >
          <option value="all">All Statuses</option>
          {ORDER_STATUSES.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-md text-xs font-medium border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="p-10 text-center bg-white border border-[#E4E4E7] rounded-lg text-sm text-[#71717A]">
          No matching orders found.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((order) => {
            const isBusy = busyId === order.id;
            const trackingValue = trackingDrafts[order.id] ?? order.trackingNumber;
            const canRefund =
              order.paymentMethod === 'Razorpay' &&
              Boolean(order.gatewayPaymentId) &&
              order.paymentStatus !== 'Refunded' &&
              order.totalAmount > (order.refundAmount || 0);

            return (
              <div
                key={order.id}
                className="bg-white border border-[#E4E4E7] rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#F4F4F5]">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-[#18181B]">
                        {order.orderNumber}
                      </span>
                      <span className="text-xs px-2 py-0.5 rounded bg-[#F4F4F5] text-[#18181B] font-medium">
                        {order.status}
                      </span>
                      <span
                        className={`text-xs px-2 py-0.5 rounded font-medium ${
                          order.paymentStatus === 'Paid'
                            ? 'bg-emerald-50 text-emerald-700'
                            : order.paymentStatus === 'Failed' || order.paymentStatus === 'Refunded'
                              ? 'bg-rose-50 text-rose-700'
                              : 'bg-amber-50 text-amber-800'
                        }`}
                      >
                        {order.paymentMethod} · {order.paymentStatus}
                      </span>
                    </div>
                    <p className="text-xs text-[#71717A] mt-1">{formatDateIN(order.createdAt)}</p>
                  </div>
                  <div className="font-mono text-lg font-bold text-[#18181B] tabular-nums">
                    {formatINR(order.totalAmount)}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div className="space-y-1">
                    <div className="font-semibold text-[#18181B]">Customer &amp; Delivery Address</div>
                    <p className="text-[#52525B] leading-relaxed">
                      {order.customerName} · +91 {order.customerPhone}
                      <br />
                      {order.shippingAddress.line1}
                      {order.shippingAddress.line2 ? `, ${order.shippingAddress.line2}` : ''}
                      <br />
                      {order.shippingAddress.city}, {order.shippingAddress.state} –{' '}
                      {order.shippingAddress.pinCode}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="font-semibold text-[#18181B]">Items Ordered</div>
                    <ul className="space-y-0.5 text-[#52525B]">
                      {order.items.map((it) => (
                        <li key={it.id} className="flex justify-between gap-2">
                          <span className="truncate">
                            {it.quantity}× {it.name}
                          </span>
                          <span className="font-mono shrink-0">
                            {formatINR(it.unitPrice * it.quantity)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {order.gatewayPaymentId && (
                      <p className="text-[11px] font-mono text-[#71717A] pt-1">
                        Payment ID: {order.gatewayPaymentId}
                      </p>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-[#F4F4F5] flex flex-wrap items-center gap-2.5">
                  <select
                    disabled={isBusy}
                    value={order.status}
                    onChange={(e) =>
                      void updateOrder(order.id, { status: e.target.value as OrderStatus })
                    }
                    className="px-2.5 py-1.5 text-xs border border-[#D4D4D8] rounded-md bg-white"
                  >
                    {ORDER_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>

                  <input
                    type="text"
                    value={trackingValue}
                    onChange={(e) =>
                      setTrackingDrafts((prev) => ({ ...prev, [order.id]: e.target.value }))
                    }
                    placeholder="Courier tracking no."
                    className="px-2.5 py-1.5 text-xs border border-[#D4D4D8] rounded-md w-44"
                  />
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() =>
                      void updateOrder(order.id, { trackingNumber: trackingValue })
                    }
                    className="px-3 py-1.5 text-xs font-semibold text-[#18181B] bg-[#F4F4F5] hover:bg-[#E4E4E7] rounded-md disabled:opacity-50"
                  >
                    Save Tracking
                  </button>

                  {order.paymentMethod === 'Cash on Delivery' &&
                    order.paymentStatus === 'Pending COD' &&
                    order.status !== 'Cancelled' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void updateOrder(order.id, { paymentStatus: 'Paid' })}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md disabled:opacity-50"
                      >
                        Mark COD Paid
                      </button>
                    )}

                  {canRefund && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleRefund(order)}
                      className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-md disabled:opacity-50"
                    >
                      Refund Online
                    </button>
                  )}

                  {isBusy && <Loader2 className="w-4 h-4 animate-spin text-[#71717A]" />}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
