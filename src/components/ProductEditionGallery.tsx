import { useState } from 'react';
import { Maximize2, MessageCircle, ShoppingBag, X } from 'lucide-react';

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
    code: 'January 2027',
    title: 'जनवरी 2027 · Radha Naam Edition',
    hindiMonth: 'विक्रम संवत् 2083',
    subtitle: 'नाम ही जीवन है, नाम ही आधार है',
    price: CALENDAR_EDITION_PRICE,
    imageUrl: '/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.32__1__7397d802.jpeg',
  },
];

interface ProductEditionGalleryProps {
  columns?: 2 | 3;
  onSelectEdition?: (edition: ShowcaseEditionItem) => void;
  onAddEditionToCart?: (edition: ShowcaseEditionItem, quantity: number, buyNow?: boolean) => void;
}

export function ProductEditionGallery({
  onSelectEdition,
  onAddEditionToCart,
}: ProductEditionGalleryProps) {
  const [zoomOpen, setZoomOpen] = useState(false);
  const item = PRODUCT_SHOWCASE_EDITIONS[0];

  return (
    <>
      <div className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 pb-3 border-b border-[#E4E4E7]">
          <div>
            <p className="text-xs font-medium text-[#1E3A8A]">
              Flagship 2027 Release · Single Exclusive Edition
            </p>
            <h3 className="font-serif text-xl sm:text-2xl font-semibold text-[#18181B] mt-0.5">
              {item.title}
            </h3>
          </div>

          <span className="text-xs sm:text-sm font-sans font-bold text-[#18181B]">
            14 pages per calendar (front &amp; back)
          </span>

          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <div className="flex items-baseline gap-2 font-mono tabular-nums">
              <span className="text-2xl sm:text-3xl font-bold text-[#18181B]">
                ₹{item.price}
              </span>
              <span className="text-sm text-[#71717A] line-through">₹299</span>
            </div>
          </div>
        </div>

        {/* Dedicated Flagship Single-Product Card */}
        <article className="group bg-white/95 border border-[#E4E4E7] hover:border-[#18181B] rounded-lg overflow-hidden grid grid-cols-1 md:grid-cols-12 shadow-xs transition-colors">
          <div
            onClick={() => (onSelectEdition ? onSelectEdition(item) : setZoomOpen(true))}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                if (onSelectEdition) onSelectEdition(item);
                else setZoomOpen(true);
              }
            }}
            aria-label={onSelectEdition ? `Open ${item.title} page` : `View ${item.title} full size`}
            className="md:col-span-5 relative aspect-[3/4] md:aspect-auto md:min-h-[380px] bg-[#F7F2E8] overflow-hidden block text-left cursor-pointer"
          >
            <img
              src={item.imageUrl}
              alt={item.title}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain p-3 transition-transform duration-300 group-hover:scale-[1.02]"
            />
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setZoomOpen(true);
              }}
              aria-label={`Zoom ${item.title}`}
              className="absolute top-3 right-3 w-8 h-8 rounded-md bg-black/65 hover:bg-black/85 text-white inline-flex items-center justify-center transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="md:col-span-7 p-6 sm:p-7 flex flex-col justify-between gap-5 bg-white">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-[#71717A] tabular-nums">
                <span>{item.code} · {item.hindiMonth}</span>
                <span className="text-emerald-700 font-sans font-semibold">In Stock · Ships in 5–10 Days</span>
              </div>

              <button
                type="button"
                onClick={() => (onSelectEdition ? onSelectEdition(item) : setZoomOpen(true))}
                className="text-left block w-full"
              >
                <h4 className="font-serif text-2xl sm:text-3xl font-semibold text-[#18181B] group-hover:text-[#1E3A8A] transition-colors leading-snug">
                  {item.title}
                </h4>
              </button>

              <p className="text-sm text-[#52525B] leading-relaxed">
                {item.subtitle} — Complete 14-page (front &amp; back) devotional wall calendar crafted
                for homes, mandirs, and thoughtful gifting across India.
              </p>

              <dl className="grid grid-cols-2 gap-4 pt-4 border-t border-[#F4F4F5] text-xs">
                <div>
                  <dt className="text-[#71717A]">Calendar Size</dt>
                  <dd className="font-mono font-semibold text-[#18181B] mt-0.5 tabular-nums">
                    {CALENDAR_DIMENSIONS}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#71717A]">Paper &amp; Finish</dt>
                  <dd className="font-semibold text-[#18181B] mt-0.5">
                    300 GSM Heavy Glossy Stock
                  </dd>
                </div>
              </dl>
            </div>

            <div className="pt-4 border-t border-[#E4E4E7] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-baseline gap-2 font-mono tabular-nums">
                <span className="text-2xl font-bold text-[#18181B]">₹{item.price}</span>
                <span className="text-xs text-[#71717A] line-through">₹299</span>
                <span className="text-xs font-sans font-medium text-[#1E3A8A]">Incl. 12% GST</span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                {onAddEditionToCart ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onAddEditionToCart(item, 1, false)}
                      className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap min-h-[42px]"
                    >
                      <ShoppingBag className="w-4 h-4 shrink-0" />
                      <span>Add to Cart</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onAddEditionToCart(item, 1, true)}
                      className="flex-1 sm:flex-initial px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#18181B] rounded-md transition-colors whitespace-nowrap min-h-[42px]"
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

                {onSelectEdition && (
                  <button
                    type="button"
                    onClick={() => onSelectEdition(item)}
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

      {/* Full-Size Sheet Lightbox */}
      {zoomOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
          onClick={() => setZoomOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={item.title}
        >
          <div
            className="bg-white rounded-lg max-w-2xl w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[#E4E4E7] shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-mono text-[#71717A] tabular-nums">
                  {item.code} · {item.hindiMonth} · {CALENDAR_DIMENSIONS} · ₹{item.price}
                </p>
                <h3 className="font-serif text-lg sm:text-2xl font-semibold text-[#18181B] truncate">
                  {item.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                aria-label="Close sheet preview"
                className="w-10 h-10 rounded-md text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#18181B] inline-flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-auto bg-[#F7F2E8] p-3 sm:p-4 flex items-center justify-center min-h-0">
              <img
                src={item.imageUrl}
                alt={item.title}
                referrerPolicy="no-referrer"
                className="max-h-[64dvh] sm:max-h-[68vh] w-auto object-contain rounded shadow-sm"
              />
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-[#E4E4E7] bg-[#FAFAF9] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="font-mono text-base sm:text-lg font-bold text-[#18181B] tabular-nums shrink-0">
                  ₹{item.price}
                </span>
                <p className="text-xs text-[#52525B] truncate">{item.subtitle}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                {onSelectEdition && (
                  <button
                    type="button"
                    onClick={() => {
                      setZoomOpen(false);
                      onSelectEdition(item);
                    }}
                    className="px-3.5 py-2.5 text-xs font-semibold text-[#18181B] bg-white border border-[#D4D4D8] hover:border-[#18181B] rounded-md transition-colors whitespace-nowrap min-h-[40px]"
                  >
                    View Details
                  </button>
                )}
                {onAddEditionToCart ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setZoomOpen(false);
                        onAddEditionToCart(item, 1, false);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap min-h-[40px]"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>Add to Cart · ₹{item.price}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setZoomOpen(false);
                        onAddEditionToCart(item, 1, true);
                      }}
                      className="px-3.5 py-2.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#18181B] rounded-md transition-colors whitespace-nowrap min-h-[40px]"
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
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md transition-colors whitespace-nowrap min-h-[40px]"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Order · ₹{item.price}</span>
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
