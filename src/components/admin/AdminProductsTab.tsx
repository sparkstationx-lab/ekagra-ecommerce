import { useState } from 'react';
import { Loader2, Save } from 'lucide-react';
import type { Product } from '../../types';
import { apiRequest } from '../../lib/api';

interface AdminProductsTabProps {
  token: string;
  products: Product[];
  onRefresh: () => void;
}

interface DraftState {
  price: string;
  compareAtPrice: string;
  stock: string;
  status: 'published' | 'draft' | 'archived';
}

export function AdminProductsTab({
  token,
  products,
  onRefresh,
}: AdminProductsTabProps) {
  const [drafts, setDrafts] = useState<Record<string, DraftState>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const getDraft = (p: Product): DraftState =>
    drafts[p.id] || {
      price: String(p.price),
      compareAtPrice: String(p.compareAtPrice),
      stock: String(p.stock),
      status: p.status || 'published',
    };

  const setField = (p: Product, field: keyof DraftState, value: string) => {
    const current = getDraft(p);
    setDrafts((prev) => ({
      ...prev,
      [p.id]: { ...current, [field]: value } as DraftState,
    }));
  };

  const saveProduct = async (p: Product) => {
    const d = getDraft(p);
    setBusyId(p.id);
    setFeedback(null);
    try {
      await apiRequest(`/api/admin/products/${p.id}`, {
        method: 'PATCH',
        token,
        body: {
          price: Number(d.price),
          compareAtPrice: Number(d.compareAtPrice),
          stock: Number(d.stock),
          status: d.status,
        },
      });
      setFeedback({ type: 'ok', text: `Saved changes for ${p.sku}.` });
      onRefresh();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to save product.',
      });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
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

      {products.map((product) => {
        const d = getDraft(product);
        const isBusy = busyId === product.id;

        return (
          <div
            key={product.id}
            className="bg-white border border-[#E4E4E7] rounded-xl p-5 flex flex-col lg:flex-row lg:items-end gap-4 justify-between"
          >
            <div className="flex items-start gap-4 flex-1 min-w-0">
              {product.images[0] && (
                <img
                  src={product.images[0]}
                  alt={product.name}
                  className="w-16 h-16 rounded-md object-cover border border-[#E4E4E7] shrink-0"
                />
              )}
              <div className="min-w-0">
                <div className="text-xs font-mono text-[#71717A]">{product.sku}</div>
                <h3 className="text-sm font-semibold text-[#18181B] mt-0.5 truncate">
                  {product.name}
                </h3>
                <p className="text-xs text-[#52525B] mt-0.5">{product.dimensions}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
              <div>
                <label className="block text-[11px] font-medium text-[#71717A] mb-1">
                  Price (₹)
                </label>
                <input
                  type="number"
                  min={1}
                  value={d.price}
                  onChange={(e) => setField(product, 'price', e.target.value)}
                  className="w-24 px-2.5 py-1.5 text-sm font-mono border border-[#D4D4D8] rounded-md"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#71717A] mb-1">
                  MRP (₹)
                </label>
                <input
                  type="number"
                  min={0}
                  value={d.compareAtPrice}
                  onChange={(e) => setField(product, 'compareAtPrice', e.target.value)}
                  className="w-24 px-2.5 py-1.5 text-sm font-mono border border-[#D4D4D8] rounded-md"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#71717A] mb-1">
                  Stock
                </label>
                <input
                  type="number"
                  min={0}
                  value={d.stock}
                  onChange={(e) => setField(product, 'stock', e.target.value)}
                  className="w-24 px-2.5 py-1.5 text-sm font-mono border border-[#D4D4D8] rounded-md"
                />
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#71717A] mb-1">
                  Status
                </label>
                <select
                  value={d.status}
                  onChange={(e) => setField(product, 'status', e.target.value)}
                  className="w-28 px-2 py-1.5 text-xs border border-[#D4D4D8] rounded-md bg-white h-[34px]"
                >
                  <option value="published">Published</option>
                  <option value="draft">Draft</option>
                  <option value="archived">Archived</option>
                </select>
              </div>
            </div>

            <button
              type="button"
              disabled={isBusy}
              onClick={() => void saveProduct(product)}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md disabled:opacity-50 shrink-0 h-[36px]"
            >
              {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Save</span>
            </button>
          </div>
        );
      })}
    </div>
  );
}
