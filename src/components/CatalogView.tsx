import { useMemo, useState } from 'react';
import { Heart, Search, ShoppingBag, SlidersHorizontal, Star, X } from 'lucide-react';
import type { Category, Product } from '../types';
import { formatINR, getDiscountPercent } from '../lib/format';
import { CalendarVisual } from './CalendarVisual';

interface CatalogViewProps {
  categories: Category[];
  products: Product[];
  initialCategory: string;
  initialSearch: string;
  wishlist: string[];
  onCategoryChange: (slug: string) => void;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
}

export function CatalogView({
  categories,
  products,
  initialCategory,
  initialSearch,
  wishlist,
  onCategoryChange,
  onSelectProduct,
  onQuickAdd,
  onToggleWishlist,
}: CatalogViewProps) {
  const priceCeiling = useMemo(
    () => Math.max(2000, ...products.map((p) => Math.ceil(p.price / 100) * 100)),
    [products],
  );
  const [search, setSearch] = useState(initialSearch);
  const [maxPrice, setMaxPrice] = useState<number>(priceCeiling);
  const [sizeFilter, setSizeFilter] = useState<string>('all');
  const [designFilter, setDesignFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<string>('featured');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const activeCategoryObj = categories.find((c) => c.slug === initialCategory);

  const filteredProducts = useMemo(() => {
    let list = [...products];

    if (initialCategory && initialCategory !== 'all') {
      list = list.filter((p) => p.categorySlug === initialCategory);
    }

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q) ||
          p.shortDescription.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q),
      );
    }

    list = list.filter((p) => p.price <= maxPrice);

    if (sizeFilter !== 'all') {
      list = list.filter((p) =>
        p.sizes.some((s) => s.toLowerCase().includes(sizeFilter.toLowerCase())) ||
        p.dimensions.toLowerCase().includes(sizeFilter.toLowerCase()),
      );
    }

    if (designFilter !== 'all') {
      list = list.filter((p) =>
        p.designs.some((d) => d.name.toLowerCase().includes(designFilter.toLowerCase())),
      );
    }

    if (sortBy === 'price-asc') list.sort((a, b) => a.price - b.price);
    else if (sortBy === 'price-desc') list.sort((a, b) => b.price - a.price);
    else if (sortBy === 'rating') list.sort((a, b) => b.rating - a.rating);
    else if (sortBy === 'newest') list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return list;
  }, [products, initialCategory, search, maxPrice, sizeFilter, designFilter, sortBy]);

  const resetFilters = () => {
    setSearch('');
    setMaxPrice(priceCeiling);
    setSizeFilter('all');
    setDesignFilter('all');
    setSortBy('featured');
    onCategoryChange('all');
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
      {/* Header Banner */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[#E4E4E7]">
        <div>
          <p className="text-xs font-medium text-[#52525B] mb-2">
            Ekagra Store · {filteredProducts.length} Edition{filteredProducts.length === 1 ? '' : 's'}
          </p>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B]">
            {activeCategoryObj ? activeCategoryObj.name : 'Calendar Store'}
          </h1>
          <p className="mt-2 text-sm text-[#52525B] max-w-2xl">
            {activeCategoryObj
              ? activeCategoryObj.description
              : 'Browse published calendar editions available in our storefront.'}
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setMobileFiltersOpen((v) => !v)}
            className="lg:hidden inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border border-[#D4D4D8] rounded-md bg-white text-[#18181B]"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filters</span>
          </button>

          <label className="flex items-center gap-2 text-xs text-[#52525B]">
            <span className="hidden sm:inline">Sort</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-[#D4D4D8] rounded-md text-[#18181B] focus:outline-none focus:border-[#18181B]"
            >
              <option value="featured">Curated Order</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="rating">Highest Rated</option>
              <option value="newest">New Arrivals</option>
            </select>
          </label>
        </div>
      </div>

      {/* Category Filter Bar (shown when categories exist) */}
      {categories.length > 0 && (
        <div className="py-5 border-b border-[#E4E4E7] flex items-center gap-2 overflow-x-auto">
          <button
            type="button"
            onClick={() => onCategoryChange('all')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
              initialCategory === 'all'
                ? 'bg-[#18181B] text-white'
                : 'bg-white border border-[#E4E4E7] text-[#52525B] hover:text-[#18181B]'
            }`}
          >
            All Categories ({products.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => onCategoryChange(cat.slug)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                initialCategory === cat.slug
                  ? 'bg-[#18181B] text-white'
                  : 'bg-white border border-[#E4E4E7] text-[#52525B] hover:text-[#18181B]'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-8">
        {/* Sidebar Filters */}
        <aside className={`lg:col-span-3 space-y-6 ${mobileFiltersOpen ? 'block' : 'hidden lg:block'}`}>
          <div className="bg-white border border-[#E4E4E7] rounded-lg p-5 space-y-6">
            <div>
              <label htmlFor="catalog-search" className="block text-xs font-semibold text-[#18181B] mb-2">
                Search Catalog
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="catalog-search"
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Title, SKU, theme..."
                  className="w-full pl-9 pr-8 py-2 text-sm border border-[#D4D4D8] rounded-md bg-[#FAFAF9] focus:bg-white focus:outline-none focus:border-[#18181B]"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch('')}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#71717A] hover:text-[#18181B]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-[#F4F4F5]">
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="font-semibold text-[#18181B]">Max Price</span>
                <span className="font-mono tabular-nums text-[#1E3A8A] font-semibold">
                  Up to {formatINR(maxPrice)}
                </span>
              </div>
              <input
                type="range"
                min={100}
                max={priceCeiling}
                step={50}
                value={Math.min(maxPrice, priceCeiling)}
                onChange={(e) => setMaxPrice(Number(e.target.value))}
                className="w-full accent-[#1E3A8A]"
              />
              <div className="flex justify-between text-[11px] font-mono text-[#71717A] mt-1">
                <span>₹100</span>
                <span>{formatINR(priceCeiling)}</span>
              </div>
            </div>

            <div className="pt-4 border-t border-[#F4F4F5]">
              <div className="text-xs font-semibold text-[#18181B] mb-2.5">Format & Size</div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', label: 'All Sizes' },
                  { id: 'A4', label: 'A4' },
                  { id: 'A3', label: 'A3' },
                  { id: 'A1', label: 'A1 / A2' },
                  { id: '15 ×', label: 'Desk' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSizeFilter(opt.id)}
                    className={`px-2.5 py-1.5 text-xs rounded-md transition-colors ${
                      sizeFilter === opt.id
                        ? 'bg-[#18181B] text-white font-medium'
                        : 'bg-[#F4F4F5] text-[#52525B] hover:text-[#18181B]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-[#F4F4F5]">
              <div className="text-xs font-semibold text-[#18181B] mb-2.5">Palette & Finish</div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: 'all', label: 'Any' },
                  { id: 'Indigo', label: 'Indigo / Navy' },
                  { id: 'Chalk', label: 'Chalk / Ivory' },
                  { id: 'Walnut', label: 'Walnut / Oak' },
                  { id: 'Gold', label: 'Brass / Gold' },
                  { id: 'Slate', label: 'Slate / Charcoal' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDesignFilter(opt.id)}
                    className={`px-2.5 py-1.5 text-xs rounded-md transition-colors ${
                      designFilter === opt.id
                        ? 'bg-[#18181B] text-white font-medium'
                        : 'bg-[#F4F4F5] text-[#52525B] hover:text-[#18181B]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={resetFilters}
              className="w-full py-2 text-xs font-semibold text-[#52525B] border border-[#E4E4E7] hover:border-[#18181B] hover:text-[#18181B] rounded-md transition-colors"
            >
              Reset All Filters
            </button>
          </div>
        </aside>

        {/* Product Grid */}
        <div className="lg:col-span-9">
          {filteredProducts.length === 0 ? (
            <div className="bg-white/92 backdrop-blur-md border border-[#E4E4E7] rounded-lg p-12 text-center">
              <h3 className="font-serif text-2xl font-semibold text-[#18181B]">
                {products.length === 0
                  ? 'No calendar products published yet'
                  : 'No calendars match these filters'}
              </h3>
              <p className="mt-2 text-sm text-[#52525B] max-w-md mx-auto">
                {products.length === 0
                  ? 'New Ekagra editions are coming soon. Contact our studio for upcoming releases.'
                  : 'Try broadening your price ceiling or clearing a category/finish filter.'}
              </p>
              {products.length > 0 && (
                <div className="mt-5 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="px-5 py-2.5 text-xs font-semibold bg-[#18181B] text-white rounded-md hover:bg-[#1E3A8A] transition-colors"
                  >
                    Show All Calendars
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
              {filteredProducts.map((product) => {
                const savedPct = getDiscountPercent(product.price, product.compareAtPrice);
                const isWished = wishlist.includes(product.id);
                return (
                  <article
                    key={product.id}
                    className="group bg-white border border-[#E4E4E7] rounded-lg overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-md"
                  >
                    <div className="relative aspect-[4/3] bg-[#EFEFF1] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => onSelectProduct(product)}
                        className="w-full h-full block text-left"
                      >
                        <CalendarVisual
                          imageUrl={product.images[0]}
                          artworkVariant={product.artworkVariant}
                          alt={product.name}
                          className="transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleWishlist(product.id)}
                        aria-label={isWished ? 'Remove from wishlist' : 'Save to wishlist'}
                        className="absolute top-3 right-3 w-9 h-9 rounded-md bg-white/90 hover:bg-white text-[#18181B] inline-flex items-center justify-center shadow-xs"
                      >
                        <Heart className={`w-4 h-4 ${isWished ? 'fill-[#1E3A8A] text-[#1E3A8A]' : ''}`} />
                      </button>
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between gap-2 text-xs text-[#71717A] mb-1.5">
                          <span className="truncate">
                            {product.categoryName} · {product.dimensions || 'Width 48 cm · Length 73 cm'}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#18181B] shrink-0">
                            <Star className="w-3 h-3 fill-[#926C15] text-[#926C15]" />
                            {product.rating.toFixed(1)}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => onSelectProduct(product)}
                          className="text-left block w-full"
                        >
                          <h3 className="text-[15px] font-semibold text-[#18181B] group-hover:text-[#1E3A8A] transition-colors leading-snug">
                            {product.name}
                          </h3>
                        </button>
                        <p className="mt-1.5 text-xs text-[#52525B] line-clamp-2 leading-relaxed">
                          {product.shortDescription}
                        </p>
                      </div>

                      <div className="mt-4 pt-4 border-t border-[#F4F4F5] flex items-center justify-between gap-2">
                        <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                          <span className="text-[15px] font-semibold text-[#18181B]">
                            {formatINR(product.price)}
                          </span>
                          {savedPct > 0 && (
                            <span className="text-xs text-[#71717A] line-through">
                              {formatINR(product.compareAtPrice)}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onQuickAdd(product)}
                          disabled={product.stock === 0}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#18181B] bg-[#F4F4F5] hover:bg-[#18181B] hover:text-white rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          <span>{product.stock > 0 ? 'Add' : 'Sold Out'}</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
