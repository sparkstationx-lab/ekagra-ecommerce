import { Heart, ShoppingBag, Star } from 'lucide-react';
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
  products,
  wishlist,
  onSelectProduct,
  onQuickAdd,
  onToggleWishlist,
}: CatalogViewProps) {
  if (!products || products.length === 0) {
    return null;
  }

  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14 space-y-8">
      <div className="pb-6 border-b border-[#E4E4E7]">
        <p className="text-xs font-medium text-[#1E3A8A] mb-2">
          Ekagra Store · 2027 Editions
        </p>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B]">
          2027 Radha Naam Calendar Collection
        </h1>
        <p className="mt-2 text-sm text-[#52525B] max-w-2xl">
          Wall &amp; spiral-bound desk tent editions crafted in Gwalior with pan-India delivery.
        </p>
      </div>

      <div className="space-y-8">
        {products.map((product) => {
          const savedPct = getDiscountPercent(product.price, product.compareAtPrice);
          const isWished = wishlist.includes(product.id);

          return (
            <article
              key={product.id}
              className="group bg-white border border-[#E4E4E7] rounded-lg overflow-hidden grid grid-cols-1 md:grid-cols-12"
            >
              <div className="md:col-span-5 relative aspect-[4/3] md:aspect-auto md:min-h-[340px] bg-[#F7F2E8] overflow-hidden">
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

              <div className="md:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-6">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 text-xs text-[#71717A]">
                    <span>
                      {product.categoryName} · {product.dimensions} · {product.pageCount} pages
                    </span>
                    <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#18181B] shrink-0">
                      <Star className="w-3.5 h-3.5 fill-[#926C15] text-[#926C15]" />
                      {product.rating.toFixed(1)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectProduct(product)}
                    className="text-left block w-full"
                  >
                    <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#18181B] group-hover:text-[#1E3A8A] transition-colors">
                      {product.name}
                    </h2>
                  </button>

                  <p className="text-sm text-[#52525B] leading-relaxed">{product.description}</p>
                </div>

                <div className="pt-5 border-t border-[#F4F4F5] flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-baseline gap-2.5 font-mono tabular-nums">
                    <span className="text-2xl font-bold text-[#18181B]">
                      {formatINR(product.price)}
                    </span>
                    {savedPct > 0 && (
                      <>
                        <span className="text-xs text-[#71717A] line-through">
                          {formatINR(product.compareAtPrice)}
                        </span>
                        <span className="text-xs font-medium text-[#1E3A8A]">Save {savedPct}%</span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onSelectProduct(product)}
                      className="px-4 py-2.5 text-xs font-semibold text-[#18181B] border border-[#D4D4D8] hover:border-[#18181B] rounded-md transition-colors whitespace-nowrap"
                    >
                      View Details
                    </button>
                    <button
                      type="button"
                      onClick={() => onQuickAdd(product)}
                      disabled={product.stock === 0}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>{product.stock > 0 ? 'Add to Cart' : 'Sold Out'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
