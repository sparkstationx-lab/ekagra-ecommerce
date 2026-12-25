import { MessageCircle, ShoppingBag } from 'lucide-react';
import type { Product } from '../types';
import { CalendarSlider, resolveCalendarSlides } from './CalendarSlider';

export const CALENDAR_EDITION_PRICE = 199;
export const CALENDAR_DIMENSIONS = 'Width 48 cm · Length 73 cm';

export interface ShowcaseEditionItem {
  id: string;
  code: string;
  title: string;
  hindiMonth: string;
  subtitle: string;
  price: number;
  imageUrl: string;
}

export const PRODUCT_SHOWCASE_EDITIONS: ShowcaseEditionItem[] = [
  {
    id: 'jan-2027',
    code: 'Wall Edition · 2027',
    title: 'जनवरी 2027 · Radha Naam Wall Calendar Edition',
    hindiMonth: 'विक्रम संवत् 2083',
    subtitle: 'नाम ही जीवन है, नाम ही आधार है',
    price: CALENDAR_EDITION_PRICE,
    imageUrl: '/assets/aistudio/1_b5246635.jpg',
  },
  {
    id: 'desk-2027',
    code: 'Spiral Desk Edition · 2027',
    title: 'जनवरी 2027 · Radha Naam Spiral Desk Calendar',
    hindiMonth: 'विक्रम संवत् 2083',
    subtitle: 'Twin-loop wire-O spiral tabletop tent calendar with rigid white stand',
    price: 249,
    imageUrl: '/assets/aistudio/Products_ekagra_p1_0559c041.jpg',
  },
];

interface ProductEditionGalleryProps {
  columns?: 2 | 3;
  product?: Product;
  products?: Product[];
  onSelectProduct?: (product: Product) => void;
  onSelectEdition?: (edition: ShowcaseEditionItem) => void;
  onAddEditionToCart?: (edition: ShowcaseEditionItem, quantity: number, buyNow?: boolean) => void;
}

export function ProductEditionGallery({
  product,
  products,
  onSelectProduct,
  onSelectEdition,
  onAddEditionToCart,
}: ProductEditionGalleryProps) {
  const sourceProducts: Product[] =
    Array.isArray(products) && products.length > 0
      ? products
      : product
        ? [product]
        : [];

  const entries =
    sourceProducts.length > 0
      ? sourceProducts.map((p) => {
          const preset = PRODUCT_SHOWCASE_EDITIONS.find((e) => e.id === p.id);
          const slides = resolveCalendarSlides(p.images, p.id);
          const edition: ShowcaseEditionItem = {
            id: p.id,
            code: preset?.code || (p.id === 'desk-2027' ? 'Spiral Desk Edition · 2027' : '2027 Edition'),
            title: p.name || preset?.title || '2027 Calendar',
            hindiMonth: preset?.hindiMonth || 'विक्रम संवत् 2083',
            subtitle: p.shortDescription || preset?.subtitle || '',
            price: p.price,
            imageUrl: slides[0]?.imageUrl || p.images[0] || '',
          };
          return { product: p, edition, slides };
        })
      : PRODUCT_SHOWCASE_EDITIONS.map((edition) => ({
          product: undefined,
          edition,
          slides: resolveCalendarSlides([edition.imageUrl], edition.id),
        }));

  return (
    <div className="space-y-10">
      {entries.map(({ product: prod, edition: item, slides }, index) => {
        const isDesk = item.id === 'desk-2027' || prod?.artworkVariant === 'desk-minimal';
        const compareAtPrice = prod?.compareAtPrice ?? (isDesk ? 349 : 299);
        const dimensions = prod?.dimensions || (isDesk ? 'Width 24 cm · Height 16 cm' : CALENDAR_DIMENSIONS);
        const pageCount = prod?.pageCount ?? 14;
        const stock = prod?.stock ?? 200;
        const isOutOfStock = stock <= 0;
        const daysMin = prod?.deliveryDaysMin ?? 5;
        const daysMax = prod?.deliveryDaysMax ?? 10;
        const gstRate = prod?.gstRate ?? 12;

        return (
          <div key={item.id} className="space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 pb-3 border-b border-[#E4E4E7]">
              <div>
                <p className="text-xs font-medium text-[#1E3A8A]">
                  {index === 0 ? 'Edition 01 · Flagship Wall Print' : `Edition 0${index + 1} · ${isDesk ? 'Spiral Desk Tent' : '2027 Print'}`}
                </p>
                <h3 className="font-serif text-xl sm:text-2xl font-semibold text-[#18181B] mt-0.5">
                  {item.title}
                </h3>
              </div>

              <span className="text-xs sm:text-sm font-sans font-bold text-[#18181B]">
                {isDesk
                  ? `${pageCount} pages · Wire-O spiral + rigid tent stand`
                  : `${pageCount} pages per calendar (front & back)`}
              </span>

              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <div className="flex items-baseline gap-2 font-mono tabular-nums">
                  <span className="text-2xl sm:text-3xl font-bold text-[#18181B]">
                    ₹{item.price}
                  </span>
                  {compareAtPrice > item.price && (
                    <span className="text-sm text-[#71717A] line-through">₹{compareAtPrice}</span>
                  )}
                </div>
              </div>
            </div>

            <article className="group bg-white/95 border border-[#E4E4E7] hover:border-[#18181B] rounded-lg overflow-hidden grid grid-cols-1 md:grid-cols-12 shadow-xs transition-colors">
              <div className="md:col-span-6 border-b md:border-b-0 md:border-r border-[#E4E4E7] bg-[#F7F2E8]">
                <CalendarSlider
                  title={item.title}
                  subtitle={`${dimensions} · ₹${item.price}`}
                  slides={slides}
                  aspectClassName={isDesk ? 'aspect-[4/3]' : 'aspect-[3/4]'}
                />
              </div>

              <div className="md:col-span-6 p-6 sm:p-7 flex flex-col justify-between gap-5 bg-white">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#71717A] tabular-nums">
                    <span>{item.code} · {item.hindiMonth}</span>
                    {isOutOfStock ? (
                      <span className="text-rose-700 font-sans font-semibold">Out of Stock</span>
                    ) : (
                      <span className="text-emerald-700 font-sans font-semibold">
                        In Stock · Ships in {daysMin}–{daysMax} Days
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => (prod && onSelectProduct ? onSelectProduct(prod) : onSelectEdition?.(item))}
                    className="text-left block w-full"
                  >
                    <h4 className="font-serif text-2xl sm:text-3xl font-semibold text-[#18181B] group-hover:text-[#1E3A8A] transition-colors leading-snug">
                      {item.title}
                    </h4>
                  </button>

                  <p className="text-sm text-[#52525B] leading-relaxed">
                    {prod?.description ||
                      `${item.subtitle} — Complete ${pageCount}-page devotional calendar crafted for homes, mandirs, and thoughtful gifting across India.`}
                  </p>

                  <dl className="grid grid-cols-2 gap-4 pt-4 border-t border-[#F4F4F5] text-xs">
                    <div>
                      <dt className="text-[#71717A]">Calendar Size</dt>
                      <dd className="font-mono font-semibold text-[#18181B] mt-0.5 tabular-nums">
                        {dimensions}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[#71717A]">Paper &amp; Finish</dt>
                      <dd className="font-semibold text-[#18181B] mt-0.5">
                        {prod?.paperQualities[0] || '300 GSM Heavy Glossy Stock'}
                      </dd>
                    </div>
                  </dl>
                </div>

                <div className="pt-4 border-t border-[#E4E4E7] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-baseline gap-2 font-mono tabular-nums">
                    <span className="text-2xl font-bold text-[#18181B]">₹{item.price}</span>
                    {compareAtPrice > item.price && (
                      <span className="text-xs text-[#71717A] line-through">₹{compareAtPrice}</span>
                    )}
                    <span className="text-xs font-sans font-medium text-[#1E3A8A]">Incl. {gstRate}% GST</span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                    {onAddEditionToCart ? (
                      <>
                        <button
                          type="button"
                          disabled={isOutOfStock}
                          onClick={() => onAddEditionToCart(item, 1, false)}
                          className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap min-h-[42px] disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          <ShoppingBag className="w-4 h-4 shrink-0" />
                          <span>{isOutOfStock ? 'Out of Stock' : 'Add to Cart'}</span>
                        </button>
                        <button
                          type="button"
                          disabled={isOutOfStock}
                          onClick={() => onAddEditionToCart(item, 1, true)}
                          className="flex-1 sm:flex-initial px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#18181B] rounded-md transition-colors whitespace-nowrap min-h-[42px] disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          Buy Now
                        </button>
                      </>
                    ) : (
                      <a
                        href={`https://wa.me/918770636787?text=${encodeURIComponent(
                          `Hello Ekagra, I would like to order the 2027 Calendar (₹${item.price}) — ${item.title}.`,
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md transition-colors whitespace-nowrap min-h-[42px]"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Order · ₹{item.price}</span>
                      </a>
                    )}

                    {(onSelectEdition || (prod && onSelectProduct)) && (
                      <button
                        type="button"
                        onClick={() => (onSelectEdition ? onSelectEdition(item) : prod && onSelectProduct?.(prod))}
                        className="px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#18181B] bg-white border border-[#D4D4D8] hover:border-[#18181B] rounded-md transition-colors whitespace-nowrap min-h-[42px]"
                      >
                        View Full Details
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </article>
          </div>
        );
      })}
    </div>
  );
}
