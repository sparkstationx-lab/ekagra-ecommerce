import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2, X } from 'lucide-react';

export interface CalendarSlide {
  id: string;
  label: string;
  shortLabel: string;
  imageUrl: string;
}

export const CALENDAR_SLIDER_PAGES: CalendarSlide[] = [
  {
    id: 'jan-2027',
    label: 'जनवरी 2027 · January',
    shortLabel: 'Jan',
    imageUrl: '/assets/aistudio/1_b5246635.jpg',
  },
  {
    id: 'feb-2027',
    label: 'फरवरी 2027 · February',
    shortLabel: 'Feb',
    imageUrl: '/assets/aistudio/3_d4de1b04.jpg',
  },
  {
    id: 'mar-2027',
    label: 'मार्च 2027 · March',
    shortLabel: 'Mar',
    imageUrl: '/assets/aistudio/5_38eb2ff3.jpg',
  },
  {
    id: 'apr-2027',
    label: 'अप्रैल 2027 · April',
    shortLabel: 'Apr',
    imageUrl: '/assets/aistudio/7_9fc0e2d7.jpg',
  },
  {
    id: 'may-2027',
    label: 'मई 2027 · May',
    shortLabel: 'May',
    imageUrl: '/assets/aistudio/9_1f23a0ef.jpg',
  },
  {
    id: 'jun-2027',
    label: 'जून 2027 · June',
    shortLabel: 'Jun',
    imageUrl: '/assets/aistudio/11_2fecae5b.jpg',
  },
  {
    id: 'jul-2027',
    label: 'जुलाई 2027 · July',
    shortLabel: 'Jul',
    imageUrl: '/assets/aistudio/14_a3914a2c.jpg',
  },
  {
    id: 'aug-2027',
    label: 'अगस्त 2027 · August',
    shortLabel: 'Aug',
    imageUrl: '/assets/aistudio/10_49d608e9.jpg',
  },
  {
    id: 'sep-2027',
    label: 'सितंबर 2027 · September',
    shortLabel: 'Sep',
    imageUrl: '/assets/aistudio/8_7661a297.jpg',
  },
  {
    id: 'oct-2027',
    label: 'अक्टूबर 2027 · October',
    shortLabel: 'Oct',
    imageUrl: '/assets/aistudio/6_04012f58.jpg',
  },
  {
    id: 'nov-2027',
    label: 'नवंबर 2027 · November',
    shortLabel: 'Nov',
    imageUrl: '/assets/aistudio/4_71290f09.jpg',
  },
  {
    id: 'dec-2027',
    label: 'दिसंबर 2027 · December',
    shortLabel: 'Dec',
    imageUrl: '/assets/aistudio/2_037da0c2.jpg',
  },
  {
    id: 'darshan-poster',
    label: 'श्री राधा-कृष्ण दर्शन · Poster',
    shortLabel: 'Darshan',
    imageUrl: '/assets/aistudio/12_f5d4f65a.jpg',
  },
  {
    id: 'jeevan-parichay',
    label: 'जीवन परिचय · Biography',
    shortLabel: 'Bio',
    imageUrl: '/assets/aistudio/13_3217500e.jpg',
  },
];

export const DESK_SLIDER_PAGES: CalendarSlide[] = [
  {
    id: 'desk-front',
    label: 'Front Desk View · जनवरी 2027',
    shortLabel: 'Front',
    imageUrl: '/assets/aistudio/Products_ekagra_p1_0559c041.jpg',
  },
  {
    id: 'desk-angle',
    label: '3/4 Tabletop Angle',
    shortLabel: 'Angle',
    imageUrl: '/assets/aistudio/Products_ekagra_p2_38c2e806.jpg',
  },
  {
    id: 'desk-side',
    label: 'Sturdy White A-Frame Stand',
    shortLabel: 'Side',
    imageUrl: '/assets/aistudio/Products_ekagra_p3_04e430b8.jpg',
  },
  {
    id: 'desk-spiral',
    label: 'Twin-Loop Wire-O Spiral Detail',
    shortLabel: 'Spiral',
    imageUrl: '/assets/aistudio/Products_ekagra_p4_439fa0e8.jpg',
  },
  {
    id: 'desk-overview',
    label: '4-Angle Showcase',
    shortLabel: 'Overview',
    imageUrl: '/assets/aistudio/Products_ekagra_p5_9a341e1f.jpg',
  },
];

const LEGACY_PLACEHOLDER_IMAGE = '/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.32__1__7397d802.jpeg';

export function resolveCalendarSlides(productImages?: string[], productId?: string): CalendarSlide[] {
  const isDeskProduct =
    productId === 'desk-2027' ||
    Boolean(productImages?.some((u) => u.includes('Products_ekagra_')));

  if (isDeskProduct) {
    const knownDeskByUrl = new Map(DESK_SLIDER_PAGES.map((s) => [s.imageUrl, s]));
    const clean = (productImages || []).filter(Boolean);
    if (clean.length === 0) return DESK_SLIDER_PAGES;
    const extra = clean
      .filter((url) => !knownDeskByUrl.has(url))
      .map((url, idx) => ({
        id: `desk-custom-${idx + 1}`,
        label: `View ${idx + 1}`,
        shortLabel: `+${idx + 1}`,
        imageUrl: url,
      }));
    return [...DESK_SLIDER_PAGES, ...extra];
  }

  const isWallFlagship = !productId || productId === 'jan-2027';
  const nonLegacy = (productImages || []).filter((url) => url && url !== LEGACY_PLACEHOLDER_IMAGE);

  if (!isWallFlagship) {
    if (nonLegacy.length === 0) return CALENDAR_SLIDER_PAGES;
    return nonLegacy.map((url, idx) => ({
      id: `${productId || 'prod'}-${idx + 1}`,
      label: `View ${idx + 1}`,
      shortLabel: `${idx + 1}`,
      imageUrl: url,
    }));
  }

  if (nonLegacy.length === 0) {
    return CALENDAR_SLIDER_PAGES;
  }
  const knownByUrl = new Map(CALENDAR_SLIDER_PAGES.map((s) => [s.imageUrl, s]));
  if (nonLegacy.length >= CALENDAR_SLIDER_PAGES.length) {
    return nonLegacy.map((url, idx) => {
      const known = knownByUrl.get(url);
      if (known) return known;
      return {
        id: `slide-${idx + 1}`,
        label: `Page ${idx + 1}`,
        shortLabel: `${idx + 1}`,
        imageUrl: url,
      };
    });
  }
  const extraSlides = nonLegacy
    .filter((url) => !knownByUrl.has(url))
    .map((url, idx) => ({
      id: `custom-${idx + 1}`,
      label: `Sheet ${idx + 1}`,
      shortLabel: `+${idx + 1}`,
      imageUrl: url,
    }));
  return [...CALENDAR_SLIDER_PAGES, ...extraSlides];
}

interface CalendarSliderProps {
  title: string;
  subtitle?: string;
  slides?: CalendarSlide[];
  aspectClassName?: string;
  thumbStripClassName?: string;
}

export function CalendarSlider({
  title,
  subtitle,
  slides = CALENDAR_SLIDER_PAGES,
  aspectClassName = 'aspect-[3/4]',
  thumbStripClassName = '',
}: CalendarSliderProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const thumbRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const safeIndex = activeIndex >= slides.length ? 0 : activeIndex;
  const currentSlide = slides[safeIndex];

  const goPrev = useCallback(() => {
    setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  }, [slides.length]);

  const goNext = useCallback(() => {
    setActiveIndex((prev) => (prev + 1) % slides.length);
  }, [slides.length]);

  useEffect(() => {
    const activeThumb = thumbRefs.current[safeIndex];
    if (activeThumb) {
      activeThumb.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
        inline: 'center',
      });
    }
  }, [safeIndex]);

  useEffect(() => {
    if (!zoomOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        setZoomOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomOpen, goPrev, goNext]);

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const endX = e.changedTouches[0]?.clientX ?? touchStartX.current;
    const diff = endX - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(diff) > 40) {
      if (diff > 0) goPrev();
      else goNext();
    }
  };

  return (
    <>
      <div className="flex flex-col bg-[#F7F2E8]">
        {/* Main Slide Viewport */}
        <div
          className={`relative w-full ${aspectClassName} overflow-hidden select-none group`}
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <button
            type="button"
            onClick={() => setZoomOpen(true)}
            aria-label={`Zoom ${currentSlide.label}`}
            className="w-full h-full flex items-center justify-center p-2.5 sm:p-3.5 cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1E3A8A]"
          >
            <img
              key={currentSlide.imageUrl}
              src={currentSlide.imageUrl}
              alt={`${title} — ${currentSlide.label}`}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain rounded-sm shadow-xs transition-transform duration-300 group-hover:scale-[1.015]"
            />
          </button>

          {/* Top Bar: Counter + Page Title + Zoom Button */}
          <div className="pointer-events-none absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-2">
            <span className="pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/70 text-white text-[11px] font-medium backdrop-blur-xs">
              <span className="font-mono tabular-nums font-semibold">
                {safeIndex + 1}/{slides.length}
              </span>
              <span className="opacity-70">·</span>
              <span className="truncate max-w-[160px] sm:max-w-[220px]">
                {currentSlide.label}
              </span>
            </span>

            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              aria-label={`Enlarge ${currentSlide.label}`}
              className="pointer-events-auto w-8 h-8 rounded-md bg-black/65 hover:bg-black/85 text-white inline-flex items-center justify-center transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Left / Right Slider Controls */}
          {slides.length > 1 && (
            <>
              <button
                type="button"
                onClick={goPrev}
                aria-label="Previous calendar page"
                className="absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/92 hover:bg-white text-[#18181B] border border-[#E4E4E7] shadow-sm inline-flex items-center justify-center transition-all hover:scale-105"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={goNext}
                aria-label="Next calendar page"
                className="absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/92 hover:bg-white text-[#18181B] border border-[#E4E4E7] shadow-sm inline-flex items-center justify-center transition-all hover:scale-105"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </>
          )}
        </div>

        {/* Interactive 14-Page Thumbnail Strip */}
        {slides.length > 1 && (
          <div className={`border-t border-[#E4E4E7] bg-[#FAF6EE] px-2.5 py-2 ${thumbStripClassName}`}>
            <div
              className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
              role="tablist"
              aria-label="Calendar pages"
            >
              {slides.map((slide, idx) => {
                const isActive = idx === safeIndex;
                return (
                  <button
                    key={slide.id}
                    ref={(el) => {
                      thumbRefs.current[idx] = el;
                    }}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    aria-label={slide.label}
                    onClick={() => setActiveIndex(idx)}
                    className={`shrink-0 flex flex-col items-center rounded border p-0.5 transition-all ${
                      isActive
                        ? 'border-[#1E3A8A] bg-white ring-1 ring-[#1E3A8A] shadow-xs'
                        : 'border-[#E4E4E7] bg-white/75 opacity-75 hover:opacity-100 hover:border-[#A1A1AA]'
                    }`}
                  >
                    <img
                      src={slide.imageUrl}
                      alt={slide.shortLabel}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-10 h-[52px] object-cover rounded-[2px]"
                    />
                    <span
                      className={`mt-0.5 text-[9px] font-medium leading-tight px-1 ${
                        isActive ? 'text-[#1E3A8A] font-semibold' : 'text-[#52525B]'
                      }`}
                    >
                      {slide.shortLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Fullscreen Zoom Slider Lightbox */}
      {zoomOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
          onClick={() => setZoomOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={`${title} — ${currentSlide.label}`}
        >
          <div
            className="bg-white rounded-lg max-w-3xl w-full max-h-[94dvh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[#E4E4E7] shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-mono text-[#71717A] tabular-nums">
                  Page {safeIndex + 1} of {slides.length} · {currentSlide.label}
                  {subtitle ? ` · ${subtitle}` : ''}
                </p>
                <h3 className="font-serif text-lg sm:text-xl font-semibold text-[#18181B] truncate">
                  {title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                aria-label="Close preview"
                className="w-10 h-10 rounded-md text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#18181B] inline-flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div
              className="relative flex-1 overflow-auto bg-[#F7F2E8] p-3 sm:p-5 flex items-center justify-center min-h-0"
              onTouchStart={handleTouchStart}
              onTouchEnd={handleTouchEnd}
            >
              <img
                src={currentSlide.imageUrl}
                alt={`${title} — ${currentSlide.label}`}
                referrerPolicy="no-referrer"
                className="max-h-[68dvh] w-auto object-contain rounded shadow-sm"
              />

              {slides.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={goPrev}
                    aria-label="Previous calendar page"
                    className="absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 hover:bg-white text-[#18181B] border border-[#E4E4E7] shadow-md inline-flex items-center justify-center"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={goNext}
                    aria-label="Next calendar page"
                    className="absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 hover:bg-white text-[#18181B] border border-[#E4E4E7] shadow-md inline-flex items-center justify-center"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            {slides.length > 1 && (
              <div className="border-t border-[#E4E4E7] bg-[#FAFAF9] px-3 py-2 shrink-0 overflow-x-auto">
                <div className="flex items-center gap-1.5 min-w-max mx-auto justify-start sm:justify-center">
                  {slides.map((slide, idx) => (
                    <button
                      key={slide.id}
                      type="button"
                      onClick={() => setActiveIndex(idx)}
                      className={`px-2.5 py-1.5 text-[11px] font-medium rounded border transition-colors whitespace-nowrap ${
                        idx === safeIndex
                          ? 'bg-[#18181B] text-white border-[#18181B]'
                          : 'bg-white text-[#52525B] border-[#E4E4E7] hover:border-[#18181B] hover:text-[#18181B]'
                      }`}
                    >
                      {slide.shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
