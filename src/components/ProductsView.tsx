import { useMemo, useState } from 'react';
import { ArrowRight, Heart, Package, Search, ShoppingBag, Star, X } from 'lucide-react';
import type { Product } from '../types';
import { formatINR, getDiscountPercent } from '../lib/format';
import { CalendarVisual } from './CalendarVisual';
import { ProductEditionGallery, type ShowcaseEditionItem } from './ProductEditionGallery';
import type { ActivePage } from './Header';

interface ProductsViewProps {
  products: Product[];
  wishlist: string[];
  onNavigate: (page: ActivePage, params?: { category?: string; search?: string; infoTab?: string }) => void;
  onSelectProduct: (product: Product) => void;
  onSelectEdition: (edition: ShowcaseEditionItem) => void;
  onAddEditionToCart?: (edition: ShowcaseEditionItem, quantity: number, buyNow?: boolean) => void;
  onQuickAdd: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
}

export function ProductsView({
  products,
  wishlist,
  onNavigate,
  onSelectProduct,
  onSelectEdition,
  onAddEditionToCart,
  onQuickAdd,
  onToggleWishlist,
}: ProductsViewProps) {
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'newest' | 'price-asc' | 'price-desc' | 'rating'>('newest');
  const [inStockOnly, setInStockOnly] = useState(false);

  const visibleProducts = useMemo(() => {
    let list = [...products];
    if (search.trim()) {
      const q = search.trim().toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.shortDescription.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.dimensions.toLowerCase().includes(q),
      );
    }
    if (inStockOnly) {
      list = list.filter((p) => p.stock > 0);
    }
    if (sortBy === 'price-asc') list.sort((a, b) => a.price - b.price);
    else if (sortBy === 'price-desc') list.sort((a, b) => b.price - a.price);
    else if (sortBy === 'rating') list.sort((a, b) => b.rating - a.rating);
    else list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return list;
  }, [products, search, sortBy, inStockOnly]);

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
      {/* Page Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[#E4E4E7]">
        <div>
          <p className="text-xs font-medium text-[#1E3A8A] mb-2">
            Ekagra Products · 2027 Calendar · ₹199
          </p>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B]">
            All Products
          </h1>
          <p className="mt-2 text-sm text-[#52525B] max-w-xl">
            Browse every edition currently published in the Ekagra store in one dedicated product column.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-[#52525B]">
            <span>Sort</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="px-3 py-2 text-xs font-medium bg-white border border-[#D4D4D8] rounded-md text-[#18181B] focus:outline-none focus:border-[#18181B]"
            >
              <option value="newest">Newest First</option>
              <option value="price-asc">Price: Low to High</option>
              <option value="price-desc">Price: High to Low</option>
              <option value="rating">Top Rated</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => onNavigate('info', { infoTab: 'contact' })}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap"
          >
            <span>Order Inquiry</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Dedicated Two-Column Layout: Left Controls Column + Right Separate Product Column */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-8 items-start">
        {/* Left Summary & Search Column */}
        <aside className="lg:col-span-3 space-y-5">
          <div className="bg-white/92 backdrop-blur-md border border-[#E4E4E7] rounded-lg p-5 space-y-5">
            <div>
              <label htmlFor="products-search" className="block text-xs font-semibold text-[#18181B] mb-2">
                Find a Product
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-[#71717A] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="products-search"
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Name, SKU, size..."
                  className="w-full pl-9 pr-8 py-2 text-base sm:text-sm border border-[#D4D4D8] rounded-md bg-[#FAFAF9] focus:bg-white focus:outline-none focus:border-[#18181B]"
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

            <div className="pt-4 border-t border-[#F4F4F5] space-y-2.5 text-xs">
              <div className="flex items-center justify-between text-[#52525B]">
                <span>2027 Calendar Price</span>
                <span className="font-mono text-sm font-bold text-[#18181B] tabular-nums">₹199</span>
              </div>
              <div className="flex items-center justify-between text-[#52525B]">
                <span>Total Published</span>
                <span className="font-mono font-semibold text-[#18181B]">{products.length}</span>
              </div>
              <div className="flex items-center justify-between text-[#52525B]">
                <span>In Stock</span>
                <span className="font-mono font-semibold text-[#18181B]">
                  {products.filter((p) => p.stock > 0).length}
                </span>
              </div>
              <div className="flex items-center justify-between text-[#52525B]">
                <span>Delivery</span>
                <span className="font-mono font-semibold text-[#18181B]">5–7 Days</span>
              </div>
            </div>

            <label className="pt-4 border-t border-[#F4F4F5] flex items-center gap-2 text-xs text-[#18181B] cursor-pointer">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                className="accent-[#1E3A8A]"
              />
              <span>Show in-stock products only</span>
            </label>
          </div>
        </aside>

        {/* Right Separate Product Column */}
        <section className="lg:col-span-9 space-y-8" aria-label="Products Column">
          <ProductEditionGallery
            columns={3}
            onSelectEdition={onSelectEdition}
            onAddEditionToCart={onAddEditionToCart}
          />

          {visibleProducts.length === 0 && products.length > 0 ? (
            <div className="bg-white/92 backdrop-blur-md border border-[#E4E4E7] rounded-lg p-10 text-center">
              <div className="w-12 h-12 rounded-lg bg-[#F4F4F5] text-[#18181B] mx-auto inline-flex items-center justify-center mb-4">
                <Package className="w-5 h-5" />
              </div>
              <h2 className="font-serif text-2xl font-semibold text-[#18181B]">
                No Matching Products
              </h2>
              <p className="mt-2 text-sm text-[#52525B] max-w-md mx-auto">
                Try clearing your search term or stock filter to see all published products.
              </p>
              <div className="mt-6 flex justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setInStockOnly(false);
                  }}
                  className="px-5 py-2.5 text-xs font-semibold bg-[#18181B] text-white hover:bg-[#1E3A8A] rounded-md transition-colors"
                >
                  Reset Filters
                </button>
              </div>
            </div>
          ) : visibleProducts.length > 0 ? (
            <div className="space-y-4">
              {visibleProducts.map((product) => {
                const savedPct = getDiscountPercent(product.price, product.compareAtPrice);
                const isWished = wishlist.includes(product.id);
                return (
                  <article
                    key={product.id}
                    className="group bg-white/95 backdrop-blur-md border border-[#E4E4E7] rounded-lg overflow-hidden grid grid-cols-1 sm:grid-cols-12 hover:border-[#18181B] transition-all"
                  >
                    {/* Product Image */}
                    <div className="sm:col-span-4 relative aspect-[4/3] sm:aspect-auto bg-[#EFEFF1] overflow-hidden min-h-[190px]">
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
                        className="absolute top-3 right-3 w-8 h-8 rounded-md bg-white/90 hover:bg-white text-[#18181B] inline-flex items-center justify-center shadow-xs"
                      >
                        <Heart className={`w-4 h-4 ${isWished ? 'fill-[#1E3A8A] text-[#1E3A8A]' : ''}`} />
                      </button>
                    </div>

                    {/* Product Details & Actions */}
                    <div className="sm:col-span-8 p-5 sm:p-6 flex flex-col justify-between gap-4">
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#71717A] mb-1.5">
                          <span>
                            {product.categoryName} · {product.dimensions} · {product.pageCount} pages
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#18181B]">
                            <Star className="w-3.5 h-3.5 fill-[#926C15] text-[#926C15]" />
                            {product.rating.toFixed(1)}
                          </span>
                        </div>

                        <button
                          type="button"
                          onClick={() => onSelectProduct(product)}
                          className="text-left block w-full"
                        >
                          <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#18181B] group-hover:text-[#1E3A8A] transition-colors">
                            {product.name}
                          </h2>
                        </button>

                        <p className="mt-2 text-sm text-[#52525B] line-clamp-2 leading-relaxed">
                          {product.shortDescription}
                        </p>
                      </div>

                      <div className="pt-4 border-t border-[#F4F4F5] flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-baseline gap-2 font-mono tabular-nums">
                          <span className="text-lg font-semibold text-[#18181B]">
                            {formatINR(product.price)}
                          </span>
                          {savedPct > 0 && (
                            <>
                              <span className="text-xs text-[#71717A] line-through">
                                {formatINR(product.compareAtPrice)}
                              </span>
                              <span className="text-xs font-medium text-[#1E3A8A]">
                                Save {savedPct}%
                              </span>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => onSelectProduct(product)}
                            className="px-4 py-2 text-xs font-semibold text-[#18181B] border border-[#D4D4D8] hover:border-[#18181B] rounded-md transition-colors whitespace-nowrap"
                          >
                            View Details
                          </button>
                          <button
                            type="button"
                            onClick={() => onQuickAdd(product)}
                            disabled={product.stock === 0}
                            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
                          >
                            <ShoppingBag className="w-3.5 h-3.5" />
                            <span>{product.stock > 0 ? 'Add to Bag' : 'Sold Out'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : null}
        </section>
      </div>
    </div>
  );
}
