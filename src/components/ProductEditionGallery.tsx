import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, MessageCircle, ShoppingBag, X } from 'lucide-react';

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
    id: 'cover-2027',
    code: 'Cover Plate',
    title: 'Shri Radha Krishna & Sant Shri Hit Premanand Ji',
    hindiMonth: '2027 Cover',
    subtitle: 'Ornamental Floral Gold Frame Edition',
    price: CALENDAR_EDITION_PRICE,
    imageUrl: '/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.30_2a33055b.jpeg',
  },
  {
    id: 'jan-2027',
    code: 'January 2027',
    title: 'जनवरी 2027 · Radha Naam Edition',
    hindiMonth: 'विक्रम संवत् 2083',
    subtitle: 'नाम ही जीवन है, नाम ही आधार है',
    price: CALENDAR_EDITION_PRICE,
    imageUrl: '/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.32__1__7397d802.jpeg',
  },
  {
    id: 'feb-2027',
    code: 'February 2027',
    title: 'फरवरी 2027 · Shri Vrindavan Dham',
    hindiMonth: 'विक्रम संवत् 2083',
    subtitle: 'श्री वृन्दावन धाम प्रवेश द्वार · बाँके बिहारी जी',
    price: CALENDAR_EDITION_PRICE,
    imageUrl: '/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.31__1__045c76a7.jpeg',
  },
  {
    id: 'mar-2027',
    code: 'March 2027',
    title: 'मार्च 2027 · Shri Radha Rani, Barsana',
    hindiMonth: 'विक्रम संवत् 2083',
    subtitle: 'बरसाना धाम · होली एवं प्रमुख व्रत-त्यौहार',
    price: CALENDAR_EDITION_PRICE,
    imageUrl: '/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.31_d549da08.jpeg',
  },
  {
    id: 'apr-2027',
    code: 'April 2027',
    title: 'अप्रैल 2027 · Shri Radha Vallabh Mandir',
    hindiMonth: 'विक्रम संवत् 2083–84',
    subtitle: 'श्री राधा वल्लभ मंदिर · पंचांग व राशिफल',
    price: CALENDAR_EDITION_PRICE,
    imageUrl: '/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.32_beea687a.jpeg',
  },
  {
    id: 'aug-2027',
    code: 'August 2027',
    title: 'अगस्त 2027 · Shri Banke Bihari Ji Mandir',
    hindiMonth: 'विक्रम संवत् 2084',
    subtitle: 'श्री बाँके बिहारी जी मंदिर, वृन्दावन',
    price: CALENDAR_EDITION_PRICE,
    imageUrl: '/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.31__2__d389405a.jpeg',
  },
];

interface ProductEditionGalleryProps {
  columns?: 2 | 3;
  onSelectEdition?: (edition: ShowcaseEditionItem) => void;
  onAddEditionToCart?: (edition: ShowcaseEditionItem, quantity: number, buyNow?: boolean) => void;
}

export function ProductEditionGallery({
  columns = 3,
  onSelectEdition,
  onAddEditionToCart,
}: ProductEditionGalleryProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const touchStartX = useRef<number | null>(null);

  const activeItem = activeIndex !== null ? PRODUCT_SHOWCASE_EDITIONS[activeIndex] : null;

  const cycle = (delta: number) => {
    setActiveIndex((prev) => {
      if (prev === null) return 0;
      return (prev + delta + PRODUCT_SHOWCASE_EDITIONS.length) % PRODUCT_SHOWCASE_EDITIONS.length;
    });
  };

  return (
    <>
      <div className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 pb-3 border-b border-[#E4E4E7]">
          <div>
            <p className="text-xs font-medium text-[#1E3A8A]">
              2027 Print Showcase · 6 Editions Available
            </p>
            <h3 className="font-serif text-xl sm:text-2xl font-semibold text-[#18181B] mt-0.5">
              Ekagra 2027 Devotional Calendar
            </h3>
          </div>

          <span className="text-xs sm:text-sm font-sans font-bold text-[#18181B] text-center self-center">
            14 pages per calendar (front &amp; back)
          </span>

          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
              <span className="text-2xl sm:text-3xl font-bold text-[#18181B]">
                ₹{CALENDAR_EDITION_PRICE}
              </span>
            </div>
            <span className="text-xs text-[#71717A] hidden sm:inline">
              · {onSelectEdition ? 'Add to bag or view details' : 'Tap any sheet to zoom'}
            </span>
          </div>
        </div>

        <div
          className={
            columns === 2
              ? 'grid grid-cols-2 gap-3 sm:gap-5'
              : 'grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-5'
          }
        >
          {PRODUCT_SHOWCASE_EDITIONS.map((item, idx) => (
            <article
              key={item.id}
              className="group bg-white/95 border border-[#E4E4E7] hover:border-[#18181B] rounded-lg overflow-hidden flex flex-col transition-transform duration-200 hover:-translate-y-0.5 shadow-xs"
            >
              <div
                onClick={() => (onSelectEdition ? onSelectEdition(item) : setActiveIndex(idx))}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (onSelectEdition) onSelectEdition(item);
                    else setActiveIndex(idx);
                  }
                }}
                aria-label={onSelectEdition ? `Open ${item.title} page` : `View ${item.title} full size`}
                className="relative w-full aspect-[2/3] bg-[#F7F2E8] overflow-hidden block text-left cursor-pointer"
              >
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain transition-transform duration-300 group-hover:scale-[1.02]"
                />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveIndex(idx);
                  }}
                  aria-label={`Zoom ${item.title}`}
                  className="absolute top-2 right-2 sm:top-3 sm:right-3 w-7 h-7 sm:w-8 sm:h-8 rounded-md bg-black/60 hover:bg-black/80 text-white opacity-85 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity inline-flex items-center justify-center"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="p-2.5 sm:p-4 flex-1 flex flex-col justify-between gap-2.5 sm:gap-3 bg-white">
                <div>
                  <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] font-mono text-[#71717A] tabular-nums">
                    <span className="truncate">{item.code}</span>
                    <span className="text-xs sm:text-sm font-bold text-[#18181B] shrink-0">
                      ₹{item.price}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => (onSelectEdition ? onSelectEdition(item) : setActiveIndex(idx))}
                    className="text-left block w-full"
                  >
                    <h4 className="mt-1 font-serif text-sm sm:text-lg font-semibold text-[#18181B] group-hover:text-[#1E3A8A] transition-colors leading-snug line-clamp-2">
                      {item.title}
                    </h4>
                  </button>
                  <p className="mt-1 text-[11px] sm:text-xs text-[#52525B] line-clamp-1">
                    {item.subtitle}
                  </p>
                  <p className="mt-1.5 text-[10px] sm:text-[11px] font-mono text-[#52525B] tabular-nums">
                    Size: {CALENDAR_DIMENSIONS}
                  </p>
                </div>

                <div className="pt-2.5 sm:pt-3 border-t border-[#F4F4F5] flex items-center justify-between gap-2 text-[11px] sm:text-xs">
                  {onAddEditionToCart ? (
                    <>
                      <button
                        type="button"
                        onClick={() => onAddEditionToCart(item, 1, false)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-[11px] sm:text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap"
                      >
                        <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                        <span>Add to Cart</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddEditionToCart(item, 1, true)}
                        className="px-2.5 py-2 text-[11px] sm:text-xs font-semibold text-[#18181B] border border-[#D4D4D8] hover:border-[#18181B] rounded-md transition-colors whitespace-nowrap shrink-0"
                      >
                        Buy
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => (onSelectEdition ? onSelectEdition(item) : setActiveIndex(idx))}
                        className="font-semibold text-[#18181B] hover:text-[#1E3A8A] transition-colors whitespace-nowrap py-1"
                      >
                        {onSelectEdition ? 'View Product' : 'Zoom'}
                      </button>
                      <a
                        href={`https://wa.me/918770636787?text=${encodeURIComponent(
                          `Hello Ekagra, I would like to order the 2027 Calendar (₹${item.price}) — ${item.title}.`,
                        )}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-[#15803D] hover:text-[#166534] transition-colors whitespace-nowrap py-1"
                      >
                        Order · ₹{item.price}
                      </a>
                    </>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>

      {/* Full-Size Sheet Lightbox (Touch-Swipe & Mobile dvh Aware) */}
      {activeItem && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
          onClick={() => setActiveIndex(null)}
          role="dialog"
          aria-modal="true"
          aria-label={activeItem.title}
        >
          <div
            className="bg-white rounded-lg max-w-2xl w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            onTouchStart={(e) => {
              touchStartX.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchStartX.current === null) return;
              const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
              const delta = endX - touchStartX.current;
              touchStartX.current = null;
              if (Math.abs(delta) > 45) {
                cycle(delta < 0 ? 1 : -1);
              }
            }}
          >
            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[#E4E4E7] shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-mono text-[#71717A] tabular-nums">
                  {activeItem.code} · {activeItem.hindiMonth} · {CALENDAR_DIMENSIONS} · ₹{activeItem.price}
                </p>
                <h3 className="font-serif text-lg sm:text-2xl font-semibold text-[#18181B] truncate">
                  {activeItem.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveIndex(null)}
                aria-label="Close sheet preview"
                className="w-10 h-10 rounded-md text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#18181B] inline-flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-auto bg-[#F7F2E8] p-3 sm:p-4 flex items-center justify-center min-h-0">
              <img
                src={activeItem.imageUrl}
                alt={activeItem.title}
                referrerPolicy="no-referrer"
                className="max-h-[64dvh] sm:max-h-[68vh] w-auto object-contain rounded shadow-sm"
              />
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-[#E4E4E7] bg-[#FAFAF9] flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex items-baseline gap-2 min-w-0">
                <span className="font-mono text-base sm:text-lg font-bold text-[#18181B] tabular-nums shrink-0">
                  ₹{activeItem.price}
                </span>
                <p className="text-xs text-[#52525B] truncate">{activeItem.subtitle}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-between sm:justify-end">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => cycle(-1)}
                    aria-label="Previous sheet"
                    className="w-10 h-10 rounded-md border border-[#D4D4D8] bg-white hover:border-[#18181B] inline-flex items-center justify-center text-[#18181B]"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => cycle(1)}
                    aria-label="Next sheet"
                    className="w-10 h-10 rounded-md border border-[#D4D4D8] bg-white hover:border-[#18181B] inline-flex items-center justify-center text-[#18181B]"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
                {onSelectEdition && (
                  <button
                    type="button"
                    onClick={() => {
                      const chosen = activeItem;
                      setActiveIndex(null);
                      onSelectEdition(chosen);
                    }}
                    className="px-3.5 py-2.5 text-xs font-semibold text-[#18181B] bg-white border border-[#D4D4D8] hover:border-[#18181B] rounded-md transition-colors whitespace-nowrap min-h-[40px]"
                  >
                    View Page
                  </button>
                )}
                {onAddEditionToCart ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const chosen = activeItem;
                        setActiveIndex(null);
                        onAddEditionToCart(chosen, 1, false);
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap min-h-[40px]"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>Add to Cart · ₹{activeItem.price}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const chosen = activeItem;
                        setActiveIndex(null);
                        onAddEditionToCart(chosen, 1, true);
                      }}
                      className="px-3.5 py-2.5 text-xs font-semibold text-white bg-[#1E3A8A] hover:bg-[#18181B] rounded-md transition-colors whitespace-nowrap min-h-[40px]"
                    >
                      Buy Now
                    </button>
                  </>
                ) : (
                  <a
                    href={`https://wa.me/918770636787?text=${encodeURIComponent(
                      `Hello Ekagra, I would like to order the 2027 Calendar (₹${activeItem.price}) — ${activeItem.title}.`,
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md transition-colors whitespace-nowrap min-h-[40px]"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Order · ₹{activeItem.price}</span>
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
