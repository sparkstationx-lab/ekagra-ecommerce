import { useState } from 'react';
import {
  CheckCircle2,
  Percent,
  Plus,
  ShieldCheck,
  Tag,
  Trash2,
  Truck,
  Users,
} from 'lucide-react';
import type {
  AdminCustomerSummary,
  ContactMessage,
  Coupon,
  GstSettings,
  NewsletterSubscriber,
  PaymentTransaction,
  ShippingMethod,
  ShippingZone,
  UserRole,
} from '../../types';
import { apiRequest } from '../../lib/api';
import { INDIAN_STATES, formatDateIN, formatINR } from '../../lib/format';

// ============================================================================
// 1. COUPONS TAB
// ============================================================================

export function AdminCouponsTab({
  token,
  coupons,
  onRefresh,
}: {
  token: string;
  coupons: Coupon[];
  onRefresh: () => Promise<void>;
}) {
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<'percent' | 'flat'>('percent');
  const [value, setValue] = useState('15');
  const [minOrderAmount, setMinOrderAmount] = useState('499');
  const [maxDiscount, setMaxDiscount] = useState('400');
  const [usageLimit, setUsageLimit] = useState('200');
  const [expiresAt, setExpiresAt] = useState('2027-12-31');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await apiRequest('/api/admin/coupons', {
        method: 'POST',
        token,
        body: {
          code,
          description,
          type,
          value: Number(value),
          minOrderAmount: Number(minOrderAmount) || 0,
          maxDiscount: Number(maxDiscount) || 0,
          usageLimit: usageLimit ? Number(usageLimit) : null,
          expiresAt,
          active: true,
        },
      });
      setCode('');
      setDescription('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create coupon.');
    } finally {
      setBusy(false);
    }
  };

  const toggleActive = async (c: Coupon) => {
    setError('');
    try {
      await apiRequest(`/api/admin/coupons/${c.id}`, {
        method: 'PUT',
        token,
        body: { active: !c.active },
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update coupon.');
    }
  };

  const deleteCoupon = async (id: string) => {
    setError('');
    try {
      await apiRequest(`/api/admin/coupons/${id}`, { method: 'DELETE', token });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete coupon.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleCreate}
        className="lg:col-span-5 bg-white border border-[#E4E4E7] rounded-lg p-5 space-y-3.5"
      >
        <h3 className="font-serif text-xl font-semibold text-[#18181B] inline-flex items-center gap-2">
          <Tag className="w-4 h-4 text-[#1E3A8A]" />
          <span>Create Discount Coupon</span>
        </h3>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-[#52525B] mb-1">Code *</label>
            <input
              type="text"
              required
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="DIWALI20"
              className="w-full px-3 py-2 text-xs font-mono uppercase border border-[#D4D4D8] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs text-[#52525B] mb-1">Type</label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as 'percent' | 'flat')}
              className="w-full px-3 py-2 text-xs bg-white border border-[#D4D4D8] rounded-md"
            >
              <option value="percent">Percentage (%)</option>
              <option value="flat">Fixed Amount (₹)</option>
            </select>
          </div>
        </div>
        <input
          type="text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Short description shown to shoppers"
          className="w-full px-3 py-2 text-xs border border-[#D4D4D8] rounded-md"
        />
        <div className="grid grid-cols-3 gap-2.5">
          <div>
            <label className="block text-xs text-[#52525B] mb-1">
              {type === 'percent' ? 'Percent %' : 'Flat ₹'}
            </label>
            <input
              type="number"
              required
              min={1}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="w-full px-2.5 py-2 text-xs font-mono border border-[#D4D4D8] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs text-[#52525B] mb-1">Min Order ₹</label>
            <input
              type="number"
              min={0}
              value={minOrderAmount}
              onChange={(e) => setMinOrderAmount(e.target.value)}
              className="w-full px-2.5 py-2 text-xs font-mono border border-[#D4D4D8] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs text-[#52525B] mb-1">Max Cap ₹</label>
            <input
              type="number"
              min={0}
              value={maxDiscount}
              onChange={(e) => setMaxDiscount(e.target.value)}
              className="w-full px-2.5 py-2 text-xs font-mono border border-[#D4D4D8] rounded-md"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-[#52525B] mb-1">Usage Limit (blank = unlimited)</label>
            <input
              type="number"
              min={1}
              value={usageLimit}
              onChange={(e) => setUsageLimit(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-[#D4D4D8] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs text-[#52525B] mb-1">Expiry Date</label>
            <input
              type="date"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-[#D4D4D8] rounded-md"
            />
          </div>
        </div>
        {error && <p className="text-xs text-rose-600">{error}</p>}
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{busy ? 'Creating...' : 'Create Coupon'}</span>
        </button>
      </form>

      <div className="lg:col-span-7 bg-white border border-[#E4E4E7] rounded-lg divide-y divide-[#F4F4F5]">
        {coupons.map((c) => (
          <div key={c.id} className="p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-bold text-[#18181B]">{c.code}</span>
                <span
                  className={`px-2 py-0.5 text-[10px] font-semibold rounded ${
                    c.active ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-zinc-500'
                  }`}
                >
                  {c.active ? 'Active' : 'Paused'}
                </span>
              </div>
              <p className="text-xs text-[#52525B] mt-0.5">{c.description}</p>
              <p className="text-[11px] font-mono text-[#71717A] mt-1">
                {c.type === 'percent' ? `${c.value}% off` : `Flat ${formatINR(c.value)}`} · Min{' '}
                {formatINR(c.minOrderAmount)} · Used {c.usageCount}
                {c.usageLimit ? ` / ${c.usageLimit}` : ''} · Exp {c.expiresAt}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => toggleActive(c)}
                className="px-3 py-1.5 text-xs font-semibold border border-[#D4D4D8] rounded hover:border-[#18181B]"
              >
                {c.active ? 'Pause' : 'Activate'}
              </button>
              <button
                type="button"
                onClick={() => deleteCoupon(c.id)}
                className="p-1.5 text-rose-600 hover:bg-rose-50 rounded"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ============================================================================
// 2. SHIPPING ZONES & METHODS TAB
// ============================================================================

export function AdminShippingTab({
  token,
  zones,
  onRefresh,
}: {
  token: string;
  zones: ShippingZone[];
  onRefresh: () => Promise<void>;
}) {
  const [zoneName, setZoneName] = useState('');
  const [statesCsv, setStatesCsv] = useState('');
  const [pinCsv, setPinCsv] = useState('');
  const [methodName, setMethodName] = useState('Standard Courier');
  const [rate, setRate] = useState('79');
  const [freeMin, setFreeMin] = useState('999');
  const [codFee, setCodFee] = useState('49');
  const [daysMin, setDaysMin] = useState('3');
  const [daysMax, setDaysMax] = useState('6');
  const [error, setError] = useState('');

  const handleCreateZone = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiRequest('/api/admin/shipping-zones', {
        method: 'POST',
        token,
        body: {
          name: zoneName,
          states: statesCsv
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          pinPrefixes: pinCsv
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
          priority: 10,
          active: true,
          methods: [
            {
              name: methodName,
              description: freeMin ? `Free shipping on orders ₹${freeMin}+` : 'Standard courier rate',
              methodType: 'flat_rate',
              rate: Number(rate) || 0,
              freeShippingMinOrder: freeMin ? Number(freeMin) : null,
              codEnabled: true,
              codFee: Number(codFee) || 0,
              estimatedDaysMin: Number(daysMin) || 3,
              estimatedDaysMax: Number(daysMax) || 6,
              active: true,
            },
          ],
        },
      });
      setZoneName('');
      setStatesCsv('');
      setPinCsv('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create zone.');
    }
  };

  const handleUpdateMethodRate = async (
    zone: ShippingZone,
    method: ShippingMethod,
    nextRate: number,
    nextFreeMin: number | null,
  ) => {
    setError('');
    try {
      const updatedMethods = zone.methods.map((m) =>
        m.id === method.id ? { ...m, rate: nextRate, freeShippingMinOrder: nextFreeMin } : m,
      );
      await apiRequest(`/api/admin/shipping-zones/${zone.id}`, {
        method: 'PUT',
        token,
        body: { methods: updatedMethods },
      });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update shipping rate.');
    }
  };

  const handleDeleteZone = async (id: string) => {
    setError('');
    try {
      await apiRequest(`/api/admin/shipping-zones/${id}`, { method: 'DELETE', token });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cannot delete zone.');
    }
  };

  return (
    <div className="space-y-6">
      {error && <p className="text-xs text-rose-600">{error}</p>}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleCreateZone}
          className="lg:col-span-5 bg-white border border-[#E4E4E7] rounded-lg p-5 space-y-3"
        >
          <h3 className="font-serif text-xl font-semibold text-[#18181B] inline-flex items-center gap-2">
            <Truck className="w-4 h-4 text-[#1E3A8A]" />
            <span>Add Shipping Zone</span>
          </h3>
          <input
            type="text"
            required
            value={zoneName}
            onChange={(e) => setZoneName(e.target.value)}
            placeholder="Zone Name (e.g. North India Express) *"
            className="w-full px-3 py-2 text-xs border border-[#D4D4D8] rounded-md"
          />
          <input
            type="text"
            value={statesCsv}
            onChange={(e) => setStatesCsv(e.target.value)}
            placeholder="States (comma-separated, e.g. Uttar Pradesh, Rajasthan)"
            className="w-full px-3 py-2 text-xs border border-[#D4D4D8] rounded-md"
          />
          <input
            type="text"
            value={pinCsv}
            onChange={(e) => setPinCsv(e.target.value)}
            placeholder="PIN Prefixes (optional, e.g. 201, 302)"
            className="w-full px-3 py-2 text-xs font-mono border border-[#D4D4D8] rounded-md"
          />
          <div className="pt-2 border-t border-[#F4F4F5] space-y-2.5">
            <div className="text-xs font-semibold text-[#18181B]">Primary Shipping Method</div>
            <input
              type="text"
              required
              value={methodName}
              onChange={(e) => setMethodName(e.target.value)}
              placeholder="Method Name"
              className="w-full px-3 py-2 text-xs border border-[#D4D4D8] rounded-md"
            />
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[11px] text-[#52525B] mb-1">Rate (₹)</label>
                <input
                  type="number"
                  min={0}
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#D4D4D8] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#52525B] mb-1">Free Above ₹</label>
                <input
                  type="number"
                  min={0}
                  value={freeMin}
                  onChange={(e) => setFreeMin(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#D4D4D8] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#52525B] mb-1">COD Fee ₹</label>
                <input
                  type="number"
                  min={0}
                  value={codFee}
                  onChange={(e) => setCodFee(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#D4D4D8] rounded-md"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-[#52525B] mb-1">Min Days</label>
                <input
                  type="number"
                  min={1}
                  value={daysMin}
                  onChange={(e) => setDaysMin(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#D4D4D8] rounded-md"
                />
              </div>
              <div>
                <label className="block text-[11px] text-[#52525B] mb-1">Max Days</label>
                <input
                  type="number"
                  min={1}
                  value={daysMax}
                  onChange={(e) => setDaysMax(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs font-mono border border-[#D4D4D8] rounded-md"
                />
              </div>
            </div>
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Create Zone</span>
          </button>
        </form>

        <div className="lg:col-span-7 space-y-4">
          {zones.map((z) => (
            <div key={z.id} className="bg-white border border-[#E4E4E7] rounded-lg p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h4 className="text-sm font-semibold text-[#18181B]">{z.name}</h4>
                    {z.isDefault && (
                      <span className="px-2 py-0.5 text-[10px] font-semibold bg-[#1E3A8A]/10 text-[#1E3A8A] rounded">
                        Fallback Zone
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#52525B] mt-0.5">
                    States: {z.states.length > 0 ? z.states.join(', ') : 'All other Indian states'}
                  </p>
                  {z.pinPrefixes.length > 0 && (
                    <p className="text-[11px] font-mono text-[#71717A]">
                      PIN prefixes: {z.pinPrefixes.join(', ')}
                    </p>
                  )}
                </div>
                {!z.isDefault && (
                  <button
                    type="button"
                    onClick={() => handleDeleteZone(z.id)}
                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="divide-y divide-[#F4F4F5] border-t border-[#F4F4F5]">
                {z.methods.map((m) => (
                  <div key={m.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold text-[#18181B]">{m.name}</span>
                      <span className="text-[#71717A] ml-2">
                        ({m.estimatedDaysMin}–{m.estimatedDaysMax}d · COD ₹{m.codFee})
                      </span>
                    </div>
                    <div className="flex items-center gap-2 font-mono">
                      <span className="text-[#18181B] font-semibold">Rate: {formatINR(m.rate)}</span>
                      <span className="text-emerald-700">
                        {m.freeShippingMinOrder ? `Free ≥ ${formatINR(m.freeShippingMinOrder)}` : 'No free tier'}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleUpdateMethodRate(
                            z,
                            m,
                            m.rate === 0 ? 79 : 0,
                            m.rate === 0 ? 999 : 0,
                          )
                        }
                        className="px-2 py-1 text-[11px] font-sans font-semibold border border-[#D4D4D8] rounded hover:border-[#18181B]"
                      >
                        {m.rate === 0 ? 'Set Paid' : 'Make Free'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 3. GST MANAGEMENT TAB (CGST, SGST, IGST)
// ============================================================================

export function AdminGstTab({
  token,
  gstSettings,
  onRefresh,
}: {
  token: string;
  gstSettings: GstSettings;
  onRefresh: () => Promise<void>;
}) {
  const [form, setForm] = useState<GstSettings>(gstSettings);
  const [savedMsg, setSavedMsg] = useState('');
  const [gstError, setGstError] = useState('');
  const [simAmount, setSimAmount] = useState('1000');
  const [simDestState, setSimDestState] = useState(gstSettings.storeState);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg('');
    setGstError('');
    try {
      await apiRequest('/api/admin/gst-settings', {
        method: 'PUT',
        token,
        body: form,
      });
      await onRefresh();
      setSavedMsg('GST rules saved and applied immediately to checkout & invoices.');
    } catch (err) {
      setGstError(err instanceof Error ? err.message : 'Unable to save GST settings.');
    }
  };

  const numAmt = Math.max(0, Number(simAmount) || 0);
  const isIntra = simDestState.trim().toLowerCase() === form.storeState.trim().toLowerCase();
  const simGst = !form.gstEnabled
    ? 0
    : form.pricesIncludeGst
      ? Math.round((numAmt * form.defaultGstRate) / (100 + form.defaultGstRate))
      : Math.round((numAmt * form.defaultGstRate) / 100);
  const simTaxable = form.pricesIncludeGst ? Math.max(0, numAmt - simGst) : numAmt;
  const simTotal = form.pricesIncludeGst ? numAmt : numAmt + simGst;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <form
        onSubmit={handleSave}
        className="lg:col-span-7 bg-white border border-[#E4E4E7] rounded-lg p-6 space-y-4"
      >
        <h3 className="font-serif text-2xl font-semibold text-[#18181B] inline-flex items-center gap-2">
          <Percent className="w-5 h-5 text-[#1E3A8A]" />
          <span>Indian GST Configuration (CGST / SGST / IGST)</span>
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-[#52525B] mb-1">Store Origin State (Supply State)</label>
            <select
              value={form.storeState}
              onChange={(e) => setForm({ ...form, storeState: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-white border border-[#D4D4D8] rounded-md"
            >
              {INDIAN_STATES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#52525B] mb-1">Store GSTIN</label>
            <input
              type="text"
              maxLength={15}
              value={form.storeGstin}
              onChange={(e) => setForm({ ...form, storeGstin: e.target.value.toUpperCase() })}
              placeholder="23XXXXX0000X1Z5"
              className="w-full px-3 py-2 text-sm font-mono uppercase border border-[#D4D4D8] rounded-md"
            />
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs text-[#52525B] mb-1">Legal Entity Name</label>
            <input
              type="text"
              value={form.legalName}
              onChange={(e) => setForm({ ...form, legalName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#D4D4D8] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs text-[#52525B] mb-1">Default GST Rate (%)</label>
            <input
              type="number"
              min={0}
              max={28}
              step="0.5"
              value={form.defaultGstRate}
              onChange={(e) => setForm({ ...form, defaultGstRate: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm font-mono border border-[#D4D4D8] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs text-[#52525B] mb-1">Default HSN Code</label>
            <input
              type="text"
              value={form.defaultHsnCode}
              onChange={(e) => setForm({ ...form, defaultHsnCode: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono border border-[#D4D4D8] rounded-md"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-6 pt-2 text-xs text-[#18181B]">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.gstEnabled}
              onChange={(e) => setForm({ ...form, gstEnabled: e.target.checked })}
            />
            Enable GST Calculation on Orders
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={form.pricesIncludeGst}
              onChange={(e) => setForm({ ...form, pricesIncludeGst: e.target.checked })}
            />
            Catalog Prices Include GST
          </label>
        </div>
        <button
          type="submit"
          className="px-5 py-2.5 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md"
        >
          Save GST Settings
        </button>
        {gstError && <p className="text-xs text-rose-600">{gstError}</p>}
        {savedMsg && (
          <p className="text-xs text-emerald-700 inline-flex items-center gap-1.5 ml-3">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{savedMsg}</span>
          </p>
        )}
      </form>

      {/* Live GST Split Simulator */}
      <div className="lg:col-span-5 bg-white border border-[#E4E4E7] rounded-lg p-6 space-y-4">
        <h4 className="font-serif text-xl font-semibold text-[#18181B]">Live Tax Split Preview</h4>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-[#52525B] mb-1">Order Amount (₹)</label>
            <input
              type="number"
              value={simAmount}
              onChange={(e) => setSimAmount(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono border border-[#D4D4D8] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs text-[#52525B] mb-1">Customer State</label>
            <select
              value={simDestState}
              onChange={(e) => setSimDestState(e.target.value)}
              className="w-full px-3 py-2 text-xs bg-white border border-[#D4D4D8] rounded-md"
            >
              {INDIAN_STATES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="p-4 bg-[#FAFAF9] border border-[#E4E4E7] rounded-md space-y-2 text-xs">
          <div className="flex justify-between">
            <span className="text-[#52525B]">Supply Classification</span>
            <span className="font-semibold text-[#1E3A8A]">
              {!form.gstEnabled ? 'Tax Exempt' : isIntra ? 'Intra-State (CGST + SGST)' : 'Inter-State (IGST)'}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#52525B]">Taxable Value</span>
            <span className="font-mono">{formatINR(simTaxable)}</span>
          </div>
          {isIntra ? (
            <>
              <div className="flex justify-between">
                <span className="text-[#52525B]">CGST ({(form.defaultGstRate / 2).toFixed(1)}%)</span>
                <span className="font-mono">{formatINR(Math.floor(simGst / 2))}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#52525B]">SGST ({(form.defaultGstRate / 2).toFixed(1)}%)</span>
                <span className="font-mono">{formatINR(simGst - Math.floor(simGst / 2))}</span>
              </div>
            </>
          ) : (
            <div className="flex justify-between">
              <span className="text-[#52525B]">IGST ({form.defaultGstRate}%)</span>
              <span className="font-mono">{formatINR(simGst)}</span>
            </div>
          )}
          <div className="flex justify-between pt-2 border-t border-[#E4E4E7] font-semibold text-[#18181B]">
            <span>Final Invoice Total</span>
            <span className="font-mono">{formatINR(simTotal)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// 4. CUSTOMERS, RBAC, TRANSACTIONS & INQUIRIES TAB
// ============================================================================

export function AdminCustomersTab({
  token,
  customers,
  transactions,
  inquiries,
  subscribers,
  onRefresh,
}: {
  token: string;
  customers: AdminCustomerSummary[];
  transactions: PaymentTransaction[];
  inquiries: ContactMessage[];
  subscribers: NewsletterSubscriber[];
  onRefresh: () => Promise<void>;
}) {
  const [sub, setSub] = useState<'customers' | 'transactions' | 'inquiries'>('customers');
  const [actionError, setActionError] = useState('');

  const handleRoleChange = async (customerId: string, role: UserRole) => {
    setActionError('');
    try {
      await apiRequest(`/api/admin/customers/${customerId}/role`, {
        method: 'PATCH',
        token,
        body: { role },
      });
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update user role.');
    }
  };

  const handleResolveInquiry = async (id: string, status: 'new' | 'resolved') => {
    setActionError('');
    try {
      await apiRequest(`/api/admin/inquiries/${id}`, {
        method: 'PATCH',
        token,
        body: { status },
      });
      await onRefresh();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update inquiry status.');
    }
  };

  return (
    <div className="space-y-5">
      {actionError && <p className="text-xs text-rose-600">{actionError}</p>}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'customers' as const, label: `Customers & RBAC (${customers.length})` },
          { id: 'transactions' as const, label: `Payment Transactions (${transactions.length})` },
          { id: 'inquiries' as const, label: `Inquiries (${inquiries.length}) · Dispatch (${subscribers.length})` },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSub(item.id)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md ${
              sub === item.id
                ? 'bg-[#18181B] text-white'
                : 'bg-white border border-[#E4E4E7] text-[#52525B]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {sub === 'customers' && (
        <div className="bg-white border border-[#E4E4E7] rounded-lg overflow-x-auto">
          {customers.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#71717A]">
              <Users className="w-7 h-7 mx-auto mb-2 text-[#A1A1AA]" />
              Registered accounts and guest buyers appear here automatically.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAFAF9] border-b border-[#E4E4E7] text-[#52525B]">
                <tr>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-3">Phone</th>
                  <th className="py-3 px-3">Orders</th>
                  <th className="py-3 px-3">Lifetime Spend</th>
                  <th className="py-3 px-4">Role (RBAC)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F4F5]">
                {customers.map((c) => (
                  <tr key={c.email}>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#18181B]">{c.name}</div>
                      <div className="text-[11px] text-[#71717A]">{c.email}</div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[#52525B]">{c.phone || '—'}</td>
                    <td className="py-3 px-3 font-mono">{c.orderCount}</td>
                    <td className="py-3 px-3 font-mono font-semibold text-[#18181B]">
                      {formatINR(c.totalSpent)}
                    </td>
                    <td className="py-3 px-4">
                      {c.id.startsWith('guest-') ? (
                        <span className="text-[#71717A]">Guest Buyer</span>
                      ) : (
                        <select
                          value={c.role}
                          onChange={(e) => handleRoleChange(c.id, e.target.value as UserRole)}
                          className="px-2.5 py-1 text-xs bg-white border border-[#D4D4D8] rounded"
                        >
                          <option value="customer">Customer</option>
                          <option value="manager">Store Manager</option>
                          <option value="admin">Admin</option>
                        </select>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {sub === 'transactions' && (
        <div className="bg-white border border-[#E4E4E7] rounded-lg overflow-x-auto">
          {transactions.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#71717A]">
              <ShieldCheck className="w-7 h-7 mx-auto mb-2 text-[#A1A1AA]" />
              Online payment transactions, captures, failures, and refunds appear here.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAFAF9] border-b border-[#E4E4E7] text-[#52525B]">
                <tr>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-3">Order</th>
                  <th className="py-3 px-3">Gateway IDs</th>
                  <th className="py-3 px-3">Amount</th>
                  <th className="py-3 px-4">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F4F5]">
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="py-2.5 px-4 text-[#71717A] whitespace-nowrap">{formatDateIN(tx.createdAt)}</td>
                    <td className="py-2.5 px-3 font-mono font-semibold text-[#18181B]">
                      {tx.orderNumber || 'Pending'}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[11px] text-[#52525B]">
                      <div>Ord: {tx.gatewayOrderId || '—'}</div>
                      {tx.gatewayPaymentId && <div>Pay: {tx.gatewayPaymentId}</div>}
                      {tx.refundId && <div className="text-amber-700">Ref: {tx.refundId}</div>}
                    </td>
                    <td className="py-2.5 px-3 font-mono font-semibold">
                      {formatINR(tx.amount)}
                      {tx.refundAmount > 0 && (
                        <div className="text-[11px] text-rose-700">−{formatINR(tx.refundAmount)} refunded</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4">
                      <span className="px-2 py-0.5 rounded bg-[#F4F4F5] text-[#18181B] capitalize">
                        {tx.status.replace('_', ' ')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {sub === 'inquiries' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 bg-white border border-[#E4E4E7] rounded-lg divide-y divide-[#F4F4F5]">
            {inquiries.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#71717A]">No studio inquiries yet.</div>
            ) : (
              inquiries.map((msg) => (
                <div key={msg.id} className="p-4 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#18181B]">
                      {msg.subject} · {msg.name} ({msg.email})
                    </span>
                    <button
                      type="button"
                      onClick={() => handleResolveInquiry(msg.id, msg.status === 'resolved' ? 'new' : 'resolved')}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold ${
                        msg.status === 'resolved'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {msg.status === 'resolved' ? 'Resolved' : 'Mark Resolved'}
                    </button>
                  </div>
                  <p className="text-[#52525B]">{msg.message}</p>
                </div>
              ))
            )}
          </div>
          <div className="lg:col-span-4 bg-white border border-[#E4E4E7] rounded-lg p-5 space-y-3">
            <h4 className="font-serif text-lg font-semibold text-[#18181B]">
              Newsletter Dispatch ({subscribers.length})
            </h4>
            <div className="divide-y divide-[#F4F4F5] max-h-80 overflow-y-auto text-xs">
              {subscribers.map((s) => (
                <div key={s.id} className="py-2 flex justify-between gap-2">
                  <span className="text-[#18181B] truncate">{s.email}</span>
                  <span className="text-[#71717A] shrink-0">{formatDateIN(s.createdAt)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
