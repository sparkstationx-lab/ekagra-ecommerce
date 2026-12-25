import { useEffect, useState } from 'react';
import {
  Download,
  MessageSquarePlus,
  RotateCcw,
  Search,
  Truck,
  XCircle,
} from 'lucide-react';
import type { Order, OrderStatus } from '../../types';
import { apiRequest } from '../../lib/api';
import { downloadOrderInvoiceHtml, formatDateIN, formatINR } from '../../lib/format';

interface AdminOrdersTabProps {
  token: string;
  orders: Order[];
  onRefresh: () => Promise<void>;
}

const ORDER_STATUSES: OrderStatus[] = [
  'Pending Payment',
  'Confirmed',
  'In Production',
  'Quality Check',
  'Shipped',
  'Out for Delivery',
  'Delivered',
  'Cancelled',
  'Refunded',
];

export function AdminOrdersTab({ token, orders, onRefresh }: AdminOrdersTabProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(orders[0]?.id || null);

  const [nextStatus, setNextStatus] = useState<OrderStatus>('Confirmed');
  const [trackingInput, setTrackingInput] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const [noteText, setNoteText] = useState('');
  const [noteCustomerVisible, setNoteCustomerVisible] = useState(false);

  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionMessage, setActionMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const filtered = orders.filter((o) => {
    if (statusFilter !== 'all' && o.status !== statusFilter) return false;
    if (search.trim()) {
      const q = search.toLowerCase();
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.customerEmail.toLowerCase().includes(q) ||
        o.customerPhone.includes(q)
      );
    }
    return true;
  });

  const selected = orders.find((o) => o.id === selectedOrderId) || filtered[0] || null;

  useEffect(() => {
    if (!selected) return;
    setNextStatus(selected.status);
    setTrackingInput(selected.trackingNumber || '');
    setRefundAmount(String(Math.max(0, selected.totalAmount - (selected.refundAmount || 0))));
  }, [selected?.id, selected?.status, selected?.trackingNumber, selected?.refundAmount, selected?.totalAmount]);

  const selectOrder = (o: Order) => {
    setSelectedOrderId(o.id);
    setNextStatus(o.status);
    setTrackingInput(o.trackingNumber);
    setRefundAmount(String(Math.max(0, o.totalAmount - (o.refundAmount || 0))));
    setActionMessage(null);
  };

  const handleUpdateStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setActionBusy(true);
    setActionMessage(null);
    try {
      await apiRequest(`/api/admin/orders/${selected.id}/status`, {
        method: 'PATCH',
        token,
        body: {
          status: nextStatus,
          trackingNumber: trackingInput,
          note: statusNote,
        },
      });
      setStatusNote('');
      setActionMessage({ type: 'ok', text: `Order ${selected.orderNumber} updated to ${nextStatus}.` });
      await onRefresh();
    } catch (err) {
      setActionMessage({ type: 'err', text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !noteText.trim()) return;
    setActionBusy(true);
    setActionMessage(null);
    try {
      await apiRequest(`/api/admin/orders/${selected.id}/notes`, {
        method: 'POST',
        token,
        body: { note: noteText, isCustomerVisible: noteCustomerVisible },
      });
      setNoteText('');
      setActionMessage({ type: 'ok', text: 'Order note saved.' });
      await onRefresh();
    } catch (err) {
      setActionMessage({ type: 'err', text: err instanceof Error ? err.message : 'Unable to save note.' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!selected) return;
    setActionBusy(true);
    setActionMessage(null);
    try {
      await apiRequest(`/api/admin/orders/${selected.id}/cancel`, {
        method: 'POST',
        token,
        body: { reason: 'Cancelled from Admin Console' },
      });
      setActionMessage({ type: 'ok', text: 'Order cancelled and inventory restored.' });
      await onRefresh();
    } catch (err) {
      setActionMessage({ type: 'err', text: err instanceof Error ? err.message : 'Cancellation failed.' });
    } finally {
      setActionBusy(false);
    }
  };

  const handleProcessRefund = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setActionBusy(true);
    setActionMessage(null);
    try {
      await apiRequest(`/api/admin/orders/${selected.id}/refund`, {
        method: 'POST',
        token,
        body: {
          amount: Number(refundAmount),
          reason: refundReason || 'Admin processed refund',
          restockItems: true,
        },
      });
      setRefundReason('');
      setActionMessage({ type: 'ok', text: 'Refund processed and synchronized with order status.' });
      await onRefresh();
    } catch (err) {
      setActionMessage({ type: 'err', text: err instanceof Error ? err.message : 'Refund failed.' });
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search order #, customer, phone..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#D4D4D8] rounded-md"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-xs bg-white border border-[#D4D4D8] rounded-md"
        >
          <option value="all">All Statuses ({orders.length})</option>
          {ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      {orders.length === 0 ? (
        <div className="bg-white border border-[#E4E4E7] rounded-lg p-12 text-center text-sm text-[#52525B]">
          No orders recorded yet. Orders placed via Checkout appear here immediately with payment verification and GST details.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Orders List */}
          <div className="lg:col-span-5 bg-white border border-[#E4E4E7] rounded-lg divide-y divide-[#F4F4F5] max-h-[760px] overflow-y-auto">
            {filtered.map((o) => {
              const active = selected?.id === o.id;
              return (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => selectOrder(o)}
                  className={`w-full p-4 text-left transition-colors ${
                    active ? 'bg-[#1E3A8A]/5 border-l-2 border-l-[#1E3A8A]' : 'hover:bg-[#FAFAF9]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#18181B]">{o.orderNumber}</span>
                    <span className="font-mono text-xs font-bold text-[#18181B]">{formatINR(o.totalAmount)}</span>
                  </div>
                  <div className="text-xs text-[#18181B] mt-1">{o.customerName}</div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mt-1.5 text-[11px] text-[#71717A]">
                    <span>{formatDateIN(o.createdAt)}</span>
                    <div className="flex items-center gap-1.5">
                      <span className="px-1.5 py-0.5 bg-[#F4F4F5] text-[#18181B] rounded font-medium">
                        {o.status}
                      </span>
                      <span className="px-1.5 py-0.5 bg-[#1E3A8A]/10 text-[#1E3A8A] rounded font-medium">
                        {o.paymentStatus}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right: Order Detail Inspector */}
          {selected && (
            <div className="lg:col-span-7 bg-white border border-[#E4E4E7] rounded-lg p-6 space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#E4E4E7]">
                <div>
                  <div className="font-mono text-xs font-semibold text-[#1E3A8A]">
                    {selected.orderNumber} · {selected.status}
                  </div>
                  <h3 className="font-serif text-2xl font-semibold text-[#18181B] mt-0.5">
                    {selected.customerName}
                  </h3>
                  <p className="text-xs text-[#52525B]">
                    {selected.customerEmail} · +91 {selected.customerPhone}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => downloadOrderInvoiceHtml(selected)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#18181B] border border-[#D4D4D8] hover:border-[#18181B] rounded-md"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>GST Invoice</span>
                </button>
              </div>

              {actionMessage && (
                <div
                  className={`p-3 rounded-md text-xs border ${
                    actionMessage.type === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                >
                  {actionMessage.text}
                </div>
              )}

              {/* Addresses & Tax Summary */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs bg-[#FAFAF9] p-4 rounded-md border border-[#E4E4E7]">
                <div className="space-y-1">
                  <div className="font-semibold text-[#18181B]">Shipping Address</div>
                  <p className="text-[#52525B]">{selected.shippingAddress.line1}</p>
                  {selected.shippingAddress.line2 && <p className="text-[#52525B]">{selected.shippingAddress.line2}</p>}
                  <p className="text-[#52525B]">
                    {selected.shippingAddress.city}, {selected.shippingAddress.state} – {selected.shippingAddress.pinCode}
                  </p>
                  {selected.shippingMethodName && (
                    <p className="text-[#1E3A8A] font-medium pt-1">
                      {selected.shippingMethodName} ({selected.shippingZoneName})
                    </p>
                  )}
                </div>
                <div className="space-y-1 sm:text-right">
                  <div className="font-semibold text-[#18181B]">Payment &amp; GST ({selected.gstType || 'GST'})</div>
                  <p className="text-[#52525B]">
                    {selected.paymentMethod} · <strong>{selected.paymentStatus}</strong>
                  </p>
                  <p className="font-mono text-[#71717A]">Ref: {selected.paymentReference}</p>
                  {selected.gstType === 'CGST+SGST' ? (
                    <p className="text-[#52525B]">
                      CGST {formatINR(selected.cgstAmount || 0)} + SGST {formatINR(selected.sgstAmount || 0)}
                    </p>
                  ) : (
                    <p className="text-[#52525B]">IGST {formatINR(selected.igstAmount || selected.gstAmount)}</p>
                  )}
                  {selected.customerGstin && (
                    <p className="font-mono text-[#18181B]">Customer GSTIN: {selected.customerGstin}</p>
                  )}
                  <p className="font-mono text-sm font-bold text-[#18181B] pt-1">
                    Total: {formatINR(selected.totalAmount)}
                    {selected.refundAmount ? ` (Refunded ${formatINR(selected.refundAmount)})` : ''}
                  </p>
                </div>
              </div>

              {/* Line Items */}
              <div className="space-y-2 text-xs">
                <div className="font-semibold text-[#18181B]">Items ({selected.items.length})</div>
                {selected.items.map((it) => (
                  <div key={it.id} className="flex justify-between py-1.5 border-b border-[#F4F4F5]">
                    <div>
                      <span className="font-medium text-[#18181B]">{it.name}</span>
                      <span className="text-[#71717A] ml-1.5">× {it.quantity}</span>
                    </div>
                    <span className="font-mono">{formatINR(it.unitPrice * it.quantity)}</span>
                  </div>
                ))}
              </div>

              {/* Lifecycle & Tracking Update */}
              <form onSubmit={handleUpdateStatus} className="p-4 border border-[#E4E4E7] rounded-md space-y-3">
                <div className="text-xs font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5 text-[#1E3A8A]" />
                  <span>Update Status &amp; Tracking</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={nextStatus}
                    onChange={(e) => setNextStatus(e.target.value as OrderStatus)}
                    className="px-3 py-2 text-xs bg-white border border-[#D4D4D8] rounded-md"
                  >
                    {ORDER_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={trackingInput}
                    onChange={(e) => setTrackingInput(e.target.value)}
                    placeholder="Courier Tracking #"
                    className="px-3 py-2 text-xs font-mono border border-[#D4D4D8] rounded-md"
                  />
                </div>
                <input
                  type="text"
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder="Optional timeline update note..."
                  className="w-full px-3 py-2 text-xs border border-[#D4D4D8] rounded-md"
                />
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md"
                  >
                    Save Status
                  </button>
                  {selected.status !== 'Cancelled' && selected.status !== 'Refunded' && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={handleCancelOrder}
                      className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-rose-700 border border-rose-200 hover:bg-rose-50 rounded-md"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      <span>Cancel &amp; Restock</span>
                    </button>
                  )}
                </div>
              </form>

              {/* Payment Refund Processing */}
              {(selected.paymentStatus === 'Paid' || selected.paymentStatus === 'Partially Refunded') && (
                <form
                  onSubmit={handleProcessRefund}
                  className="p-4 border border-amber-200 bg-amber-50/40 rounded-md space-y-3"
                >
                  <div className="text-xs font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                    <RotateCcw className="w-3.5 h-3.5 text-amber-700" />
                    <span>Process Order Refund</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, selected.totalAmount - (selected.refundAmount || 0))}
                      required
                      value={refundAmount}
                      onChange={(e) => setRefundAmount(e.target.value)}
                      placeholder="Amount (₹)"
                      className="px-3 py-2 text-xs font-mono bg-white border border-[#D4D4D8] rounded-md"
                    />
                    <input
                      type="text"
                      value={refundReason}
                      onChange={(e) => setRefundReason(e.target.value)}
                      placeholder="Refund reason (e.g. Damaged transit)"
                      className="sm:col-span-2 px-3 py-2 text-xs bg-white border border-[#D4D4D8] rounded-md"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="px-4 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-md"
                  >
                    Issue Refund ({formatINR(Number(refundAmount) || 0)})
                  </button>
                </form>
              )}

              {/* Order Notes (Internal + Customer Visible) */}
              <div className="space-y-3 pt-2 border-t border-[#E4E4E7]">
                <div className="text-xs font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                  <MessageSquarePlus className="w-3.5 h-3.5 text-[#1E3A8A]" />
                  <span>Order Notes ({selected.notes?.length || 0})</span>
                </div>
                <form onSubmit={handleAddNote} className="space-y-2">
                  <textarea
                    rows={2}
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Add internal studio note or customer-facing message..."
                    className="w-full px-3 py-2 text-xs border border-[#D4D4D8] rounded-md"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs text-[#52525B] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={noteCustomerVisible}
                        onChange={(e) => setNoteCustomerVisible(e.target.checked)}
                      />
                      Visible to customer on Account &amp; Order Tracker
                    </label>
                    <button
                      type="submit"
                      disabled={actionBusy}
                      className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md"
                    >
                      Add Note
                    </button>
                  </div>
                </form>
                {selected.notes && selected.notes.length > 0 && (
                  <div className="space-y-2">
                    {selected.notes.map((n) => (
                      <div key={n.id} className="p-3 bg-[#FAFAF9] border border-[#E4E4E7] rounded text-xs">
                        <div className="flex items-center justify-between text-[11px] text-[#71717A] mb-1">
                          <span>
                            <strong>{n.authorName}</strong> ·{' '}
                            {n.isCustomerVisible ? 'Customer Visible' : 'Internal Only'}
                          </span>
                          <span>{formatDateIN(n.createdAt)}</span>
                        </div>
                        <p className="text-[#18181B]">{n.note}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
