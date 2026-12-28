import { useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Loader2,
  MapPin,
  Package,
  Search,
  Truck,
} from 'lucide-react';
import { ApiError, apiRequest } from '../lib/api';
import { formatDateIN, formatINR } from '../lib/format';

interface TrackingActivity {
  date: string;
  status: string;
  activity: string;
  location: string;
}

interface OrderTrackingResponse {
  tracking: {
    orderNumber: string;
    status: string;
    paymentMethod: string;
    paymentStatus: string;
    totalAmount: number;
    estimatedDelivery: string;
    itemSummary: {
      name: string;
      quantity: number;
      selectedSize: string;
      selectedDesign: string;
    }[];
    shipment: {
      awbCode: string | null;
      courierName: string | null;
      shipmentStatus: string | null;
      trackingUrl: string | null;
      activities: TrackingActivity[];
    };
    timeline: {
      status: string;
      timestamp: string;
      note: string;
    }[];
    createdAt: string;
  };
}

interface TrackOrderViewProps {
  initialOrderNumber?: string;
  initialPhone?: string;
  onContinueShopping: () => void;
}

export function TrackOrderView({
  initialOrderNumber = '',
  initialPhone = '',
  onContinueShopping,
}: TrackOrderViewProps) {
  const [orderNumber, setOrderNumber] = useState(initialOrderNumber);
  const [phone, setPhone] = useState(initialPhone);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<OrderTrackingResponse['tracking'] | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResult(null);

    const cleanOrderNo = orderNumber.trim().toUpperCase();
    const cleanPhone = phone.replace(/\D/g, '').slice(-10);

    if (cleanOrderNo.length < 4) {
      setError('Please enter your Order ID (for example: EKG-2027-1001).');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setError('Please enter the 10-digit mobile number used during checkout.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<OrderTrackingResponse>('/api/orders/track', {
        method: 'POST',
        body: { orderNumber: cleanOrderNo, phone: cleanPhone },
      });
      setResult(res.tracking);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Unable to fetch tracking details right now. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 lg:py-14 space-y-6">
      <div className="text-center space-y-2">
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B]">
          Track Your Order
        </h1>
        <p className="text-sm text-[#52525B]">
          Enter your Order ID and mobile number to check live shipping and delivery status.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white border border-[#E4E4E7] rounded-xl p-6 space-y-4 shadow-xs"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="track-order-id"
              className="block text-xs font-medium text-[#18181B] mb-1.5"
            >
              Order ID *
            </label>
            <input
              id="track-order-id"
              type="text"
              required
              value={orderNumber}
              onChange={(e) => setOrderNumber(e.target.value.toUpperCase())}
              placeholder="EKG-2027-1001"
              className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>
          <div>
            <label
              htmlFor="track-phone"
              className="block text-xs font-medium text-[#18181B] mb-1.5"
            >
              Mobile Number *
            </label>
            <input
              id="track-phone"
              type="tel"
              required
              inputMode="numeric"
              maxLength={10}
              value={phone}
              onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="10-digit mobile number"
              className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#1E3A8A]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-3 px-5 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors disabled:opacity-60 min-h-[44px]"
        >
          {loading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Checking Status...</span>
            </>
          ) : (
            <>
              <Search className="w-4 h-4" />
              <span>Track Order</span>
            </>
          )}
        </button>

        {error && (
          <div className="flex items-start gap-2.5 p-3.5 rounded-md bg-rose-50 border border-rose-200 text-xs text-rose-800">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </form>

      {result && (
        <div className="bg-white border border-[#E4E4E7] rounded-xl p-6 space-y-6 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#E4E4E7]">
            <div className="space-y-1">
              <div className="font-mono text-base font-bold text-[#18181B]">
                {result.orderNumber}
              </div>
              <div className="text-xs text-[#71717A]">Placed on {formatDateIN(result.createdAt)}</div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs px-2.5 py-1 rounded bg-[#F4F4F5] text-[#18181B] font-semibold">
                {result.status}
              </span>
              <span className="text-xs px-2.5 py-1 rounded bg-blue-50 text-[#1E3A8A] font-medium">
                {result.paymentMethod} · {result.paymentStatus}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="p-3.5 rounded-lg bg-[#FAFAF9] border border-[#E4E4E7] space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-[#18181B]">
                <Truck className="w-4 h-4 text-[#1E3A8A]" />
                <span>Shipment Details</span>
              </div>
              <p className="text-[#52525B]">
                Status:{' '}
                <span className="font-medium text-[#18181B]">
                  {result.shipment.shipmentStatus || result.status}
                </span>
              </p>
              {result.shipment.courierName && (
                <p className="text-[#52525B]">
                  Courier: <span className="font-medium text-[#18181B]">{result.shipment.courierName}</span>
                </p>
              )}
              {result.shipment.awbCode && (
                <p className="text-[#52525B]">
                  AWB: <span className="font-mono font-medium text-[#18181B]">{result.shipment.awbCode}</span>
                </p>
              )}
              <p className="text-[#52525B]">Est. Delivery: {result.estimatedDelivery}</p>
              {result.shipment.trackingUrl && (
                <a
                  href={result.shipment.trackingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#1E3A8A] font-semibold hover:underline pt-1"
                >
                  <span>Open Live Courier Tracking</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>

            <div className="p-3.5 rounded-lg bg-[#FAFAF9] border border-[#E4E4E7] space-y-1.5">
              <div className="flex items-center gap-1.5 font-semibold text-[#18181B]">
                <Package className="w-4 h-4 text-[#1E3A8A]" />
                <span>Items</span>
              </div>
              <ul className="space-y-1 text-[#52525B]">
                {result.itemSummary.map((item, idx) => (
                  <li key={`${item.name}-${idx}`}>
                    {item.quantity}× {item.name}
                  </li>
                ))}
              </ul>
              <p className="pt-1 font-semibold text-[#18181B] font-mono">
                Total: {formatINR(result.totalAmount)}
              </p>
            </div>
          </div>

          {result.shipment.activities.length > 0 && (
            <div className="space-y-3 pt-2">
              <h2 className="text-xs font-semibold text-[#18181B] uppercase tracking-wider">
                Courier Scans
              </h2>
              <div className="space-y-2.5 border-l-2 border-[#E4E4E7] pl-4">
                {result.shipment.activities.map((act, idx) => (
                  <div key={`${act.date}-${idx}`} className="text-xs space-y-0.5">
                    <div className="font-semibold text-[#18181B]">
                      {act.activity || act.status}
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-[#71717A]">
                      {act.date && <span>{act.date}</span>}
                      {act.location && (
                        <span className="inline-flex items-center gap-0.5">
                          <MapPin className="w-3 h-3" />
                          {act.location}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {result.timeline.length > 0 && (
            <div className="space-y-3 pt-2 border-t border-[#F4F4F5]">
              <h2 className="text-xs font-semibold text-[#18181B] uppercase tracking-wider pt-2">
                Order Timeline
              </h2>
              <ul className="space-y-2 text-xs">
                {[...result.timeline].reverse().map((ev, idx) => (
                  <li key={`${ev.timestamp}-${idx}`} className="flex flex-col sm:flex-row sm:justify-between gap-1">
                    <span className="text-[#18181B]">
                      <span className="font-semibold">{ev.status}</span> — {ev.note}
                    </span>
                    <span className="text-[#71717A] shrink-0">{formatDateIN(ev.timestamp)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="pt-2 text-center">
            <button
              type="button"
              onClick={onContinueShopping}
              className="text-xs font-semibold text-[#1E3A8A] hover:underline"
            >
              Continue Shopping
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
