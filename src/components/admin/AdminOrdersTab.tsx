import { useMemo, useState } from 'react';
import { ExternalLink, Loader2, Search, Truck } from 'lucide-react';
import type { Order, OrderStatus } from '../../types';
import { apiRequest } from '../../lib/api';
import { formatDateIN, formatINR } from '../../lib/format';

interface CourierOption {
  courierCompanyId: number;
  courierName: string;
  rate: number;
  codCharges: number;
  estimatedDeliveryDays: string;
  etd: string;
  rating: number;
  isSurface: boolean;
}

interface LiveTrackingState {
  currentStatus: string | null;
  etd: string | null;
  activities: { date: string; status: string; activity: string; location: string }[];
}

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
  const [couriersByOrder, setCouriersByOrder] = useState<Record<string, CourierOption[]>>({});
  const [selectedCourierByOrder, setSelectedCourierByOrder] = useState<Record<string, string>>({});
  const [liveTrackByOrder, setLiveTrackByOrder] = useState<Record<string, LiveTrackingState>>({});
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

  const runShiprocketAction = async (
    order: Order,
    action: () => Promise<string>,
  ) => {
    setBusyId(order.id);
    setFeedback(null);
    try {
      const msg = await action();
      setFeedback({ type: 'ok', text: msg });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Shiprocket request failed.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleLoadCouriers = async (order: Order) => {
    setBusyId(order.id);
    setFeedback(null);
    try {
      const res = await apiRequest<{
        couriers: CourierOption[];
        recommendedCourierId: number | null;
      }>(`/api/admin/orders/${order.id}/shiprocket/couriers`, { token });
      setCouriersByOrder((prev) => ({ ...prev, [order.id]: res.couriers || [] }));
      const defaultCourier = res.recommendedCourierId || res.couriers?.[0]?.courierCompanyId;
      if (defaultCourier) {
        setSelectedCourierByOrder((prev) => ({ ...prev, [order.id]: String(defaultCourier) }));
      }
      setFeedback({
        type: 'ok',
        text:
          res.couriers?.length > 0
            ? `Loaded ${res.couriers.length} available courier(s) for ${order.shippingAddress.pinCode}.`
            : `No couriers returned for PIN ${order.shippingAddress.pinCode}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to load couriers.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateShipment = (order: Order) =>
    runShiprocketAction(order, async () => {
      const res = await apiRequest<{ duplicate?: boolean }>(
        `/api/admin/orders/${order.id}/shiprocket/create`,
        { method: 'POST', token },
      );
      return res.duplicate
        ? `Shiprocket shipment already exists for ${order.orderNumber}.`
        : `Shiprocket shipment created for ${order.orderNumber}.`;
    });

  const handleAssignAwb = (order: Order) =>
    runShiprocketAction(order, async () => {
      const courierId = selectedCourierByOrder[order.id] || undefined;
      const res = await apiRequest<{ assigned: { awbCode: string; courierName: string | null } }>(
        `/api/admin/orders/${order.id}/shiprocket/assign-awb`,
        { method: 'POST', token, body: courierId ? { courierId } : {} },
      );
      return `AWB ${res.assigned.awbCode} assigned${res.assigned.courierName ? ` (${res.assigned.courierName})` : ''}.`;
    });

  const handleGenerateLabel = (order: Order) =>
    runShiprocketAction(order, async () => {
      await apiRequest(`/api/admin/orders/${order.id}/shiprocket/label`, {
        method: 'POST',
        token,
      });
      return `Shipping label generated for ${order.orderNumber}.`;
    });

  const handleSchedulePickup = (order: Order) =>
    runShiprocketAction(order, async () => {
      const res = await apiRequest<{ pickup?: { message?: string } }>(
        `/api/admin/orders/${order.id}/shiprocket/pickup`,
        { method: 'POST', token },
      );
      return res.pickup?.message || `Pickup scheduled for ${order.orderNumber}.`;
    });

  const handleTrackShipment = async (order: Order) => {
    setBusyId(order.id);
    setFeedback(null);
    try {
      const res = await apiRequest<{ tracking: LiveTrackingState }>(
        `/api/admin/orders/${order.id}/shiprocket/track`,
        { token },
      );
      setLiveTrackByOrder((prev) => ({ ...prev, [order.id]: res.tracking }));
      setFeedback({
        type: 'ok',
        text: `Live status for ${order.orderNumber}: ${res.tracking.currentStatus || 'Updated'}.`,
      });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to track shipment.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleCancelShipment = (order: Order) =>
    runShiprocketAction(order, async () => {
      const res = await apiRequest<{ message?: string }>(
        `/api/admin/orders/${order.id}/shiprocket/cancel`,
        { method: 'POST', token },
      );
      return res.message || `Shiprocket shipment cancelled for ${order.orderNumber}.`;
    });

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

                {/* Shiprocket Shipping & Fulfillment */}
                {(() => {
                  const canCreateShipment =
                    !order.shiprocketOrderId &&
                    order.status !== 'Cancelled' &&
                    order.status !== 'Refunded' &&
                    (order.paymentMethod === 'Cash on Delivery' || order.paymentStatus === 'Paid');
                  const isCancelledShipment =
                    order.shipmentStatus?.toUpperCase() === 'CANCELLED';
                  const courierOptions = couriersByOrder[order.id] || [];
                  const liveTrack = liveTrackByOrder[order.id];

                  return (
                    <div className="pt-3 border-t border-[#F4F4F5] space-y-2.5 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="inline-flex items-center gap-1.5 font-semibold text-[#18181B]">
                          <Truck className="w-3.5 h-3.5 text-[#1E3A8A]" />
                          <span>Shiprocket</span>
                          {order.shipmentStatus && (
                            <span className="px-2 py-0.5 rounded bg-blue-50 text-[#1E3A8A] font-medium text-[11px]">
                              {order.shipmentStatus}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-[#52525B]">
                          {order.shiprocketOrderId && <span>Order #{order.shiprocketOrderId}</span>}
                          {order.shiprocketShipmentId && <span>Shipment #{order.shiprocketShipmentId}</span>}
                          {order.awbCode && <span>AWB: {order.awbCode}</span>}
                          {order.courierName && <span className="font-sans">{order.courierName}</span>}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {canCreateShipment && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleCreateShipment(order)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#1E40AF] rounded-md disabled:opacity-50"
                          >
                            Create Shipment
                          </button>
                        )}

                        {order.shiprocketShipmentId && !order.awbCode && !isCancelledShipment && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleLoadCouriers(order)}
                              className="px-3 py-1.5 text-xs font-semibold text-[#18181B] bg-[#F4F4F5] hover:bg-[#E4E4E7] rounded-md disabled:opacity-50"
                            >
                              Check Couriers
                            </button>
                            {courierOptions.length > 0 && (
                              <select
                                value={selectedCourierByOrder[order.id] || ''}
                                onChange={(e) =>
                                  setSelectedCourierByOrder((prev) => ({
                                    ...prev,
                                    [order.id]: e.target.value,
                                  }))
                                }
                                className="px-2 py-1.5 text-xs border border-[#D4D4D8] rounded-md bg-white max-w-[240px]"
                              >
                                {courierOptions.map((c) => (
                                  <option key={c.courierCompanyId} value={c.courierCompanyId}>
                                    {c.courierName} · ₹{c.rate}
                                    {c.estimatedDeliveryDays ? ` (${c.estimatedDeliveryDays}d)` : ''}
                                  </option>
                                ))}
                              </select>
                            )}
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleAssignAwb(order)}
                              className="px-3 py-1.5 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md disabled:opacity-50"
                            >
                              Assign AWB
                            </button>
                          </>
                        )}

                        {order.shiprocketShipmentId && order.awbCode && !isCancelledShipment && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleGenerateLabel(order)}
                              className="px-3 py-1.5 text-xs font-semibold text-[#18181B] bg-[#F4F4F5] hover:bg-[#E4E4E7] rounded-md disabled:opacity-50"
                            >
                              {order.labelUrl ? 'Refresh Label' : 'Generate Label'}
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSchedulePickup(order)}
                              className="px-3 py-1.5 text-xs font-semibold text-[#18181B] bg-[#F4F4F5] hover:bg-[#E4E4E7] rounded-md disabled:opacity-50"
                            >
                              Schedule Pickup
                            </button>
                          </>
                        )}

                        {(order.awbCode || order.shiprocketShipmentId) && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleTrackShipment(order)}
                            className="px-3 py-1.5 text-xs font-semibold text-[#1E3A8A] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-md disabled:opacity-50"
                          >
                            Live Track
                          </button>
                        )}

                        {(order.shiprocketOrderId || order.awbCode) && !isCancelledShipment && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleCancelShipment(order)}
                            className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 hover:bg-rose-100 rounded-md disabled:opacity-50"
                          >
                            Cancel Shipment
                          </button>
                        )}

                        {order.labelUrl && (
                          <a
                            href={order.labelUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E3A8A] hover:underline"
                          >
                            <span>Label PDF</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}

                        {order.trackingUrl && (
                          <a
                            href={order.trackingUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1E3A8A] hover:underline"
                          >
                            <span>Track Link</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>

                      {liveTrack && (
                        <div className="p-2.5 rounded-md bg-[#FAFAF9] border border-[#E4E4E7] text-[11px] space-y-1">
                          <div className="font-semibold text-[#18181B]">
                            Latest: {liveTrack.currentStatus || 'Pending scans'}
                            {liveTrack.etd ? ` · ETD ${liveTrack.etd}` : ''}
                          </div>
                          {liveTrack.activities.slice(0, 3).map((act, i) => (
                            <div key={`${act.date}-${i}`} className="text-[#52525B]">
                              {act.date} — {act.activity || act.status}
                              {act.location ? ` (${act.location})` : ''}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
