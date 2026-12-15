import { useState } from 'react';
import {
  AlertTriangle,
  Edit3,
  FolderPlus,
  History,
  Image as ImageIcon,
  PackagePlus,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { Category, InventoryLog, Product } from '../../types';
import { apiRequest } from '../../lib/api';
import { formatDateIN, formatINR } from '../../lib/format';
import { CalendarVisual } from '../CalendarVisual';

interface AdminProductsTabProps {
  token: string;
  products: Product[];
  categories: Category[];
  inventoryLogs: InventoryLog[];
  onRefresh: () => Promise<void>;
}

const EMPTY_PRODUCT_FORM = {
  name: '',
  sku: '',
  categorySlug: '',
  shortDescription: '',
  description: '',
  price: '199',
  compareAtPrice: '299',
  dimensions: 'Width 48 cm · Length 73 cm',
  sizes: '48 × 73 cm Wall Edition',
  paperQualities: 'Heavy Glossy Paper (14 Pages Front & Back)',
  pageCount: '14',
  hsnCode: '4910',
  gstRate: '12',
  stock: '100',
  lowStockThreshold: '20',
  status: 'published' as 'published' | 'draft' | 'archived',
  images: [] as string[],
  isFeatured: false,
  isBestSeller: false,
  isNewArrival: true,
  isSeasonalOffer: false,
};

export function AdminProductsTab({
  token,
  products,
  categories,
  inventoryLogs,
  onRefresh,
}: AdminProductsTabProps) {
  const [subView, setSubView] = useState<'products' | 'categories' | 'inventory'>('products');
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(EMPTY_PRODUCT_FORM);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Quick Stock Modal
  const [stockTarget, setStockTarget] = useState<Product | null>(null);
  const [stockValue, setStockValue] = useState('');
  const [stockNote, setStockNote] = useState('');

  // Category Form
  const [catName, setCatName] = useState('');
  const [catTagline, setCatTagline] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catSaving, setCatSaving] = useState(false);
  const [catError, setCatError] = useState('');

  const openNewProduct = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_PRODUCT_FORM,
      categorySlug: categories[0]?.slug || 'devotional-2027',
    });
    setError('');
    setShowForm(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingId(p.id);
    setForm({
      name: p.name,
      sku: p.sku,
      categorySlug: p.categorySlug,
      shortDescription: p.shortDescription,
      description: p.description,
      price: String(p.price),
      compareAtPrice: String(p.compareAtPrice),
      dimensions: p.dimensions,
      sizes: p.sizes.join(', '),
      paperQualities: p.paperQualities.join(', '),
      pageCount: String(p.pageCount),
      hsnCode: p.hsnCode || '4910',
      gstRate: String(p.gstRate ?? 12),
      stock: String(p.stock),
      lowStockThreshold: String(p.lowStockThreshold ?? 15),
      status: p.status || 'published',
      images: [...p.images],
      isFeatured: p.isFeatured,
      isBestSeller: p.isBestSeller,
      isNewArrival: p.isNewArrival,
      isSeasonalOffer: p.isSeasonalOffer,
    });
    setError('');
    setShowForm(true);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Unable to read image file.'));
        reader.readAsDataURL(file);
      });
      const res = await apiRequest<{ url: string }>('/api/admin/upload-image', {
        method: 'POST',
        token,
        body: { dataUrl, fileName: file.name.replace(/\.[^.]+$/, '') },
      });
      setForm((prev) => ({ ...prev, images: [...prev.images, res.url] }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = {
        name: form.name,
        sku: form.sku,
        categorySlug: form.categorySlug,
        shortDescription: form.shortDescription,
        description: form.description,
        price: Number(form.price),
        compareAtPrice: Number(form.compareAtPrice) || 0,
        dimensions: form.dimensions,
        sizes: form.sizes
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        paperQualities: form.paperQualities
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        pageCount: Number(form.pageCount) || 14,
        hsnCode: form.hsnCode,
        gstRate: Number(form.gstRate),
        stock: Number(form.stock) || 0,
        lowStockThreshold: Number(form.lowStockThreshold) || 15,
        status: form.status,
        images: form.images,
        isFeatured: form.isFeatured,
        isBestSeller: form.isBestSeller,
        isNewArrival: form.isNewArrival,
        isSeasonalOffer: form.isSeasonalOffer,
      };
      if (editingId) {
        await apiRequest(`/api/admin/products/${editingId}`, {
          method: 'PUT',
          token,
          body: payload,
        });
      } else {
        await apiRequest('/api/admin/products', {
          method: 'POST',
          token,
          body: payload,
        });
      }
      setShowForm(false);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = async (id: string) => {
    try {
      await apiRequest(`/api/admin/products/${id}`, { method: 'DELETE', token });
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete product.');
    }
  };

  const handleQuickStockSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockTarget) return;
    try {
      await apiRequest(`/api/admin/products/${stockTarget.id}/stock`, {
        method: 'POST',
        token,
        body: {
          setStock: Number(stockValue),
          reason: Number(stockValue) > stockTarget.stock ? 'restock' : 'manual_adjustment',
          note: stockNote || 'Inventory adjusted via Admin Console',
        },
      });
      setStockTarget(null);
      setStockNote('');
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stock update failed.');
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setCatError('');
    setCatSaving(true);
    try {
      await apiRequest('/api/admin/categories', {
        method: 'POST',
        token,
        body: { name: catName, tagline: catTagline, description: catDesc },
      });
      setCatName('');
      setCatTagline('');
      setCatDesc('');
      await onRefresh();
    } catch (err) {
      setCatError(err instanceof Error ? err.message : 'Unable to create category.');
    } finally {
      setCatSaving(false);
    }
  };

  const handleDeleteCategory = async (id: string) => {
    setCatError('');
    try {
      await apiRequest(`/api/admin/categories/${id}`, { method: 'DELETE', token });
      await onRefresh();
    } catch (err) {
      setCatError(err instanceof Error ? err.message : 'Unable to delete category.');
    }
  };

  const filteredProducts = products.filter((p) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.sku.toLowerCase().includes(q) ||
      p.categoryName.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'products' as const, label: `Products (${products.length})` },
            { id: 'categories' as const, label: `Categories (${categories.length})` },
            { id: 'inventory' as const, label: `Inventory Audit (${inventoryLogs.length})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubView(t.id)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors ${
                subView === t.id
                  ? 'bg-[#18181B] text-white'
                  : 'bg-white border border-[#E4E4E7] text-[#52525B] hover:text-[#18181B]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {subView === 'products' && (
          <div className="flex items-center gap-2.5">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU or name..."
              className="px-3 py-2 text-xs border border-[#D4D4D8] rounded-md bg-white w-48 sm:w-56"
            />
            <button
              type="button"
              onClick={openNewProduct}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md whitespace-nowrap"
            >
              <PackagePlus className="w-3.5 h-3.5" />
              <span>Add Product</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="p-3 bg-rose-50 border border-rose-200 rounded-md text-xs text-rose-700">{error}</div>
      )}

      {/* Product Editor Drawer/Form */}
      {showForm && (
        <form
          onSubmit={handleSaveProduct}
          className="bg-white border border-[#18181B] rounded-lg p-6 space-y-5 shadow-sm"
        >
          <div className="flex items-center justify-between pb-3 border-b border-[#E4E4E7]">
            <h3 className="font-serif text-2xl font-semibold text-[#18181B]">
              {editingId ? 'Edit Product' : 'Create New Product'}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="p-1.5 text-[#52525B] hover:text-[#18181B]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-[#52525B] mb-1">Product Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#D4D4D8] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#52525B] mb-1">SKU *</label>
              <input
                type="text"
                required
                value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value.toUpperCase() })}
                placeholder="EKG-2027-010"
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-[#D4D4D8] rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs text-[#52525B] mb-1">Price (₹) *</label>
              <input
                type="number"
                required
                min={0}
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-[#D4D4D8] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs text-[#52525B] mb-1">MRP / Compare (₹)</label>
              <input
                type="number"
                min={0}
                value={form.compareAtPrice}
                onChange={(e) => setForm({ ...form, compareAtPrice: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-[#D4D4D8] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs text-[#52525B] mb-1">Stock Qty *</label>
              <input
                type="number"
                required
                min={0}
                value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-[#D4D4D8] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs text-[#52525B] mb-1">GST Rate (%)</label>
              <input
                type="number"
                min={0}
                max={28}
                step="0.5"
                value={form.gstRate}
                onChange={(e) => setForm({ ...form, gstRate: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-[#D4D4D8] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs text-[#52525B] mb-1">HSN Code</label>
              <input
                type="text"
                value={form.hsnCode}
                onChange={(e) => setForm({ ...form, hsnCode: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-[#D4D4D8] rounded-md"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-[#52525B] mb-1">Category</label>
              <select
                value={form.categorySlug}
                onChange={(e) => setForm({ ...form, categorySlug: e.target.value })}
                className="w-full px-3 py-2 text-sm bg-white border border-[#D4D4D8] rounded-md"
              >
                {categories.map((c) => (
                  <option key={c.id} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs text-[#52525B] mb-1">Dimensions</label>
              <input
                type="text"
                value={form.dimensions}
                onChange={(e) => setForm({ ...form, dimensions: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#D4D4D8] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs text-[#52525B] mb-1">Status</label>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as typeof form.status })}
                className="w-full px-3 py-2 text-sm bg-white border border-[#D4D4D8] rounded-md"
              >
                <option value="published">Published</option>
                <option value="draft">Draft</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs text-[#52525B] mb-1">Short Description</label>
              <input
                type="text"
                value={form.shortDescription}
                onChange={(e) => setForm({ ...form, shortDescription: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#D4D4D8] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs text-[#52525B] mb-1">Paper Qualities (comma-separated)</label>
              <input
                type="text"
                value={form.paperQualities}
                onChange={(e) => setForm({ ...form, paperQualities: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-[#D4D4D8] rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#52525B] mb-1">Full Description</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-[#D4D4D8] rounded-md"
            />
          </div>

          {/* Product Images: Supabase Storage / Local Upload + URL */}
          <div className="space-y-2.5 p-4 bg-[#FAFAF9] border border-[#E4E4E7] rounded-md">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#18181B] inline-flex items-center gap-1.5">
                <ImageIcon className="w-3.5 h-3.5 text-[#1E3A8A]" />
                Product Images (Supabase Storage / URL)
              </span>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-[#D4D4D8] hover:border-[#18181B] rounded cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploading ? 'Uploading...' : 'Upload Image'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleFileUpload}
                  className="hidden"
                />
              </label>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={imageUrlInput}
                onChange={(e) => setImageUrlInput(e.target.value)}
                placeholder="Or paste image URL (/assets/... or https://...)"
                className="flex-1 px-3 py-1.5 text-xs bg-white border border-[#D4D4D8] rounded"
              />
              <button
                type="button"
                onClick={() => {
                  if (imageUrlInput.trim()) {
                    setForm((prev) => ({ ...prev, images: [...prev.images, imageUrlInput.trim()] }));
                    setImageUrlInput('');
                  }
                }}
                className="px-3 py-1.5 text-xs font-semibold bg-[#18181B] text-white rounded"
              >
                Add URL
              </button>
            </div>
            {form.images.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {form.images.map((url, idx) => (
                  <div key={`${url}-${idx}`} className="relative w-16 h-20 rounded border border-[#E4E4E7] overflow-hidden bg-white">
                    <img src={url} alt="" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({ ...prev, images: prev.images.filter((_, i) => i !== idx) }))
                      }
                      className="absolute top-0.5 right-0.5 w-5 h-5 bg-black/75 text-white rounded-full inline-flex items-center justify-center"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-5 text-xs text-[#18181B]">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isFeatured}
                onChange={(e) => setForm({ ...form, isFeatured: e.target.checked })}
              />
              Featured
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isBestSeller}
                onChange={(e) => setForm({ ...form, isBestSeller: e.target.checked })}
              />
              Best Seller
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isNewArrival}
                onChange={(e) => setForm({ ...form, isNewArrival: e.target.checked })}
              />
              New Arrival
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isSeasonalOffer}
                onChange={(e) => setForm({ ...form, isSeasonalOffer: e.target.checked })}
              />
              Seasonal Offer
            </label>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={saving}
              className="px-6 py-2.5 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingId ? 'Save Changes' : 'Publish Product'}
            </button>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2.5 text-xs font-semibold text-[#52525B]"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {/* Products Table */}
      {subView === 'products' && (
        <div className="bg-white border border-[#E4E4E7] rounded-lg overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#FAFAF9] border-b border-[#E4E4E7] text-[#52525B]">
              <tr>
                <th className="py-3 px-4">Product</th>
                <th className="py-3 px-3">SKU</th>
                <th className="py-3 px-3">Category</th>
                <th className="py-3 px-3">Price / GST</th>
                <th className="py-3 px-3">Stock</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F4F4F5]">
              {filteredProducts.map((p) => {
                const isLow = p.stock <= (p.lowStockThreshold ?? 20);
                return (
                  <tr key={p.id} className="hover:bg-[#FAFAF9]">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-12 rounded bg-[#F7F2E8] overflow-hidden shrink-0 border border-[#E4E4E7]">
                          <CalendarVisual imageUrl={p.images[0]} artworkVariant={p.artworkVariant} alt={p.name} />
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-[#18181B] truncate max-w-[220px]">{p.name}</div>
                          <div className="text-[11px] text-[#71717A]">{p.dimensions}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-[#52525B]">{p.sku}</td>
                    <td className="py-3 px-3 text-[#52525B]">{p.categoryName}</td>
                    <td className="py-3 px-3 font-mono">
                      <div className="font-semibold text-[#18181B]">{formatINR(p.price)}</div>
                      <div className="text-[10px] text-[#71717A]">
                        {p.gstRate ?? 12}% GST · HSN {p.hsnCode || '4910'}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <button
                        type="button"
                        onClick={() => {
                          setStockTarget(p);
                          setStockValue(String(p.stock));
                        }}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded font-mono font-semibold ${
                          p.stock === 0
                            ? 'bg-rose-50 text-rose-700'
                            : isLow
                              ? 'bg-amber-50 text-amber-800'
                              : 'bg-emerald-50 text-emerald-700'
                        }`}
                      >
                        {isLow && <AlertTriangle className="w-3 h-3" />}
                        <span>{p.stock}</span>
                      </button>
                    </td>
                    <td className="py-3 px-3">
                      <span className="px-2 py-0.5 rounded bg-[#F4F4F5] text-[#18181B] capitalize">
                        {p.status || 'published'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditProduct(p)}
                        className="p-1.5 text-[#18181B] hover:text-[#1E3A8A]"
                        title="Edit product"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProduct(p.id)}
                        className="p-1.5 text-rose-600 hover:text-rose-800 ml-1"
                        title="Delete product"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Categories CRUD */}
      {subView === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateCategory}
            className="lg:col-span-5 bg-white border border-[#E4E4E7] rounded-lg p-5 space-y-3"
          >
            <h3 className="font-serif text-xl font-semibold text-[#18181B] inline-flex items-center gap-2">
              <FolderPlus className="w-4 h-4 text-[#1E3A8A]" />
              <span>Add Category</span>
            </h3>
            <input
              type="text"
              required
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              placeholder="Category Name *"
              className="w-full px-3 py-2 text-sm border border-[#D4D4D8] rounded-md"
            />
            <input
              type="text"
              value={catTagline}
              onChange={(e) => setCatTagline(e.target.value)}
              placeholder="Short Tagline"
              className="w-full px-3 py-2 text-sm border border-[#D4D4D8] rounded-md"
            />
            <textarea
              rows={2}
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              placeholder="Description"
              className="w-full px-3 py-2 text-sm border border-[#D4D4D8] rounded-md"
            />
            {catError && <p className="text-xs text-rose-600">{catError}</p>}
            <button
              type="submit"
              disabled={catSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{catSaving ? 'Saving...' : 'Create Category'}</span>
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-[#E4E4E7] rounded-lg divide-y divide-[#F4F4F5]">
            {categories.map((cat) => (
              <div key={cat.id} className="p-4 flex items-center justify-between gap-4">
                <div>
                  <div className="text-sm font-semibold text-[#18181B]">{cat.name}</div>
                  <div className="text-[11px] font-mono text-[#71717A]">/{cat.slug}</div>
                  {cat.tagline && <div className="text-xs text-[#52525B] mt-0.5">{cat.tagline}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteCategory(cat.id)}
                  className="p-2 text-rose-600 hover:bg-rose-50 rounded"
                  title="Delete category"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Inventory Audit Log */}
      {subView === 'inventory' && (
        <div className="bg-white border border-[#E4E4E7] rounded-lg overflow-x-auto">
          {inventoryLogs.length === 0 ? (
            <div className="p-10 text-center text-xs text-[#71717A]">
              <History className="w-7 h-7 mx-auto mb-2 text-[#A1A1AA]" />
              No inventory movements logged yet. Stock adjustments, orders, cancellations, and refunds appear here.
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="bg-[#FAFAF9] border-b border-[#E4E4E7] text-[#52525B]">
                <tr>
                  <th className="py-3 px-4">Date</th>
                  <th className="py-3 px-3">SKU / Product</th>
                  <th className="py-3 px-3">Change</th>
                  <th className="py-3 px-3">Stock</th>
                  <th className="py-3 px-3">Reason &amp; Note</th>
                  <th className="py-3 px-4">Actor</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F4F4F5]">
                {inventoryLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 px-4 text-[#71717A] whitespace-nowrap">{formatDateIN(log.createdAt)}</td>
                    <td className="py-2.5 px-3">
                      <span className="font-mono font-semibold text-[#18181B]">{log.sku}</span>
                      <span className="text-[#52525B] ml-2">{log.productName}</span>
                    </td>
                    <td
                      className={`py-2.5 px-3 font-mono font-bold ${
                        log.changeQty >= 0 ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {log.changeQty >= 0 ? `+${log.changeQty}` : log.changeQty}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[#18181B]">
                      {log.previousStock} → {log.newStock}
                    </td>
                    <td className="py-2.5 px-3 text-[#52525B]">
                      <span className="uppercase text-[10px] font-semibold mr-1.5 text-[#1E3A8A]">
                        {log.reason.replace('_', ' ')}
                      </span>
                      {log.note}
                    </td>
                    <td className="py-2.5 px-4 text-[#71717A]">{log.actorEmail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* Quick Stock Adjustment Modal */}
      {stockTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setStockTarget(null)}
        >
          <form
            onSubmit={handleQuickStockSave}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-lg max-w-sm w-full p-6 space-y-4 shadow-xl"
          >
            <h3 className="font-serif text-xl font-semibold text-[#18181B]">Adjust Stock</h3>
            <p className="text-xs text-[#52525B]">
              {stockTarget.name} (<span className="font-mono">{stockTarget.sku}</span>)
            </p>
            <div>
              <label className="block text-xs text-[#52525B] mb-1">New Stock Quantity</label>
              <input
                type="number"
                required
                min={0}
                value={stockValue}
                onChange={(e) => setStockValue(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-[#D4D4D8] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs text-[#52525B] mb-1">Audit Note</label>
              <input
                type="text"
                value={stockNote}
                onChange={(e) => setStockNote(e.target.value)}
                placeholder="e.g. Fresh press batch #12"
                className="w-full px-3 py-2 text-sm border border-[#D4D4D8] rounded-md"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setStockTarget(null)}
                className="px-4 py-2 text-xs text-[#52525B]"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md"
              >
                Update Stock
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
