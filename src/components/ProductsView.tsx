import { ArrowRight } from 'lucide-react';
import type { Product } from '../types';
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
  onNavigate,
  onSelectProduct,
  onSelectEdition,
  onAddEditionToCart,
}: ProductsViewProps) {
  const singleProduct = products[0];

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
      {/* Collection Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[#E4E4E7]">
        <div>
          <p className="text-xs font-medium text-[#1E3A8A] mb-2">
            Ekagra 2027 Collection · Wall &amp; Spiral Desk Editions
          </p>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B]">
            जनवरी 2027 · Radha Naam Calendars
          </h1>
          <p className="mt-2 text-sm text-[#52525B] max-w-xl">
            नाम ही जीवन है, नाम ही आधार है — Choose between our 14-page archival Wall Calendar or the
            Spiral-Bound Desk Tent Calendar crafted in Gwalior with pan-India delivery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          {singleProduct && (
            <button
              type="button"
              onClick={() => onSelectProduct(singleProduct)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap"
            >
              <span>Full Specifications &amp; Reviews</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('info', { infoTab: 'contact' })}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#18181B] bg-white border border-[#D4D4D8] hover:border-[#18181B] rounded-md transition-colors whitespace-nowrap"
          >
            <span>Bulk / Mandir Inquiry</span>
          </button>
        </div>
      </div>

      {/* Multi-Edition Presentation */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-8 items-start">
        <aside className="lg:col-span-3 space-y-5 lg:sticky lg:top-24">
          <div className="bg-white/92 backdrop-blur-md border border-[#E4E4E7] rounded-lg p-5 space-y-4">
            <div className="text-xs font-semibold text-[#18181B]">Available 2027 Editions</div>
            <div className="pt-3 border-t border-[#F4F4F5] space-y-3 text-xs">
              {products.map((prod) => (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => onSelectProduct(prod)}
                  className="w-full text-left p-2.5 rounded-md border border-[#E4E4E7] hover:border-[#18181B] bg-[#FAFAF9] transition-colors space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#18181B] truncate">{prod.sku}</span>
                    <span className="font-mono font-bold text-[#1E3A8A] tabular-nums">₹{prod.price}</span>
                  </div>
                  <div className="text-[11px] text-[#52525B] line-clamp-2">{prod.name}</div>
                  <div className="text-[11px] font-mono text-[#71717A]">{prod.dimensions}</div>
                </button>
              ))}

              <div className="pt-2 border-t border-[#F4F4F5] space-y-2">
                <div className="flex items-center justify-between text-[#52525B]">
                  <span>Pages</span>
                  <span className="font-semibold text-[#18181B]">14 (Front &amp; Back)</span>
                </div>
                <div className="flex items-center justify-between text-[#52525B]">
                  <span>Delivery</span>
                  <span className="font-mono font-semibold text-[#18181B]">
                    {singleProduct?.deliveryDaysMin ?? 5}–{singleProduct?.deliveryDaysMax ?? 10} Days
                  </span>
                </div>
                <div className="flex items-center justify-between text-[#52525B]">
                  <span>Availability</span>
                  <span
                    className={`font-semibold ${
                      products.some((p) => p.stock > 0) ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {products.some((p) => p.stock > 0) ? 'In Stock' : 'Out of Stock'}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </aside>

        <section className="lg:col-span-9" aria-label="Featured Products">
          <ProductEditionGallery
            products={products}
            onSelectProduct={onSelectProduct}
            onSelectEdition={onSelectEdition}
            onAddEditionToCart={onAddEditionToCart}
          />
        </section>
      </div>
    </div>
  );
}
