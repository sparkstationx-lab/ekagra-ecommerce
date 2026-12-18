import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Maximize2,
  MessageCircle,
  Minus,
  Phone,
  Plus,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  Truck,
  X,
} from 'lucide-react';
import {
  CALENDAR_DIMENSIONS,
  type ShowcaseEditionItem,
} from './ProductEditionGallery';
import { updateSeoForPage } from '../lib/format';
import type { ActivePage } from './Header';

interface EditionDetailViewProps {
  edition: ShowcaseEditionItem;
  onBack: () => void;
  onSelectEdition: (edition: ShowcaseEditionItem) => void;
  onScanAndPay: (edition: ShowcaseEditionItem, quantity: number) => void;
  onAddEditionToCart?: (edition: ShowcaseEditionItem, quantity: number, buyNow?: boolean) => void;
  onNavigate: (
    page: ActivePage,
    params?: { category?: string; search?: string; infoTab?: string },
  ) => void;
}

export function EditionDetailView({
  edition,
  onBack,
  onScanAndPay,
  onAddEditionToCart,
}: EditionDetailViewProps) {
  const [quantity, setQuantity] = useState(1);
  const [zoomOpen, setZoomOpen] = useState(false);

  const totalAmount = edition.price * quantity;

  useEffect(() => {
    setQuantity(1);
    setZoomOpen(false);
    updateSeoForPage(
      `${edition.title} — Ekagra`,
      `${edition.subtitle}. 14 pages per calendar (front & back), ${CALENDAR_DIMENSIONS}, ₹${edition.price}. Printed in Gwalior with pan-India delivery.`,
    );
  }, [edition]);

  const whatsappText = encodeURIComponent(
    `Hello Ekagra, I would like to order ${quantity} cop${quantity === 1 ? 'y' : 'ies'} of the 2027 Calendar (₹${totalAmount} total) — ${edition.title}.`,
  );

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12">
      {/* Top Back Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-8">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs font-semibold text-[#52525B] hover:text-[#18181B] transition-colors min-h-[36px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Home</span>
        </button>

        <span className="font-mono text-xs text-[#71717A] tabular-nums">
          SKU: EKG-2027-002 · {edition.hindiMonth}
        </span>
      </div>

      {/* Main 2-Column Single-Product Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left: High-Res Calendar Sheet Preview */}
        <div className="lg:col-span-7 space-y-5">
          <div className="relative bg-[#F7F2E8] border border-[#E4E4E7] rounded-lg overflow-hidden shadow-xs">
            <button
              type="button"
              onClick={() => setZoomOpen(true)}
              aria-label={`Zoom ${edition.title}`}
              className="group w-full aspect-[3/4] sm:aspect-[4/4.6] flex items-center justify-center p-4 sm:p-6 block"
            >
              <img
                src={edition.imageUrl}
                alt={edition.title}
                referrerPolicy="no-referrer"
                className="max-h-full w-auto object-contain rounded shadow-sm transition-transform duration-300 group-hover:scale-[1.015]"
              />
              <span className="absolute top-3 right-3 sm:top-4 sm:right-4 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-black/70 text-white text-xs font-medium">
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Zoom Full Sheet</span>
              </span>
            </button>
          </div>
        </div>

        {/* Right: Sticky Product Details & Ordering Panel */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 bg-white/95 backdrop-blur-md border border-[#E4E4E7] rounded-lg p-6 sm:p-8 space-y-6 shadow-xs">
          <div>
            <p className="text-xs font-semibold text-[#1E3A8A]">
              {edition.code} · {edition.hindiMonth}
            </p>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#18181B] mt-2 leading-tight">
              {edition.title}
            </h1>
            <p className="mt-2 text-sm text-[#52525B] leading-relaxed">{edition.subtitle}</p>

            <div className="mt-5 pt-5 border-t border-[#F4F4F5] flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-mono text-3xl font-bold text-[#18181B] tabular-nums">
                ₹{edition.price}
              </span>
              <span className="text-sm font-mono text-[#71717A] line-through">₹299</span>
              <span className="text-xs sm:text-sm font-bold text-[#18181B]">
                14 pages per calendar (front &amp; back)
              </span>
            </div>
          </div>

          {/* Print Specifications */}
          <dl className="grid grid-cols-2 gap-4 py-5 border-y border-[#E4E4E7] text-xs">
            <div>
              <dt className="text-[#71717A]">Calendar Size</dt>
              <dd className="font-mono font-semibold text-[#18181B] mt-1 tabular-nums">
                {CALENDAR_DIMENSIONS}
              </dd>
            </div>
            <div>
              <dt className="text-[#71717A]">Total Pages</dt>
              <dd className="font-semibold text-[#18181B] mt-1">
                14 pages (front &amp; back)
              </dd>
            </div>
            <div>
              <dt className="text-[#71717A]">Paper Stock</dt>
              <dd className="font-semibold text-[#18181B] mt-1">Heavy glossy paper</dd>
            </div>
            <div>
              <dt className="text-[#71717A]">Print Studio</dt>
              <dd className="font-semibold text-[#18181B] mt-1">Ekagra, Gwalior</dd>
            </div>
          </dl>

          {/* Quantity & Direct Order Actions */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-semibold text-[#18181B]">Quantity</span>
              <div className="inline-flex items-center border border-[#D4D4D8] rounded-md bg-white">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="w-10 h-10 inline-flex items-center justify-center text-[#18181B] hover:bg-[#F4F4F5]"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-10 text-center font-mono text-sm font-semibold tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(100, q + 1))}
                  aria-label="Increase quantity"
                  className="w-10 h-10 inline-flex items-center justify-center text-[#18181B] hover:bg-[#F4F4F5]"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {onAddEditionToCart && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onAddEditionToCart(edition, quantity, false)}
                  className="h-12 inline-flex items-center justify-center gap-2 px-5 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>Add to Bag · ₹{totalAmount}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAddEditionToCart(edition, quantity, true)}
                  className="h-12 inline-flex items-center justify-center gap-2 px-5 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#18181B] rounded-md transition-colors"
                >
                  <span>Buy Now</span>
                </button>
              </div>
            )}

            <a
              href={`https://wa.me/918770636787?text=${whatsappText}`}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full h-12 inline-flex items-center justify-center gap-2 px-5 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Order on WhatsApp · ₹{totalAmount}</span>
            </a>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onScanAndPay(edition, quantity)}
                className="h-11 inline-flex items-center justify-center gap-2 px-4 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>Scan &amp; Pay QR</span>
              </button>
              <a
                href="tel:+918770636787"
                className="h-11 inline-flex items-center justify-center gap-2 px-4 text-xs font-semibold text-[#18181B] bg-white border border-[#D4D4D8] hover:border-[#18181B] rounded-md transition-colors"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Call +91 8770636787</span>
              </a>
            </div>
          </div>

          {/* Delivery & Studio Assurances */}
          <div className="pt-4 border-t border-[#E4E4E7] space-y-2.5 text-xs text-[#52525B]">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#1E3A8A] shrink-0" />
              <span>Pan-India tracked courier dispatch in 5–10 days · Free delivery over ₹499</span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#1E3A8A] shrink-0" />
              <span>Packed flat in protective mailers · Direct studio support</span>
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen Zoom Modal */}
      {zoomOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4"
          onClick={() => setZoomOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label={edition.title}
        >
          <div
            className="bg-white rounded-lg max-w-3xl w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 border-b border-[#E4E4E7] shrink-0">
              <div className="min-w-0">
                <p className="text-[11px] sm:text-xs font-mono text-[#71717A] tabular-nums">
                  {edition.code} · {edition.hindiMonth} · {CALENDAR_DIMENSIONS} · ₹{edition.price}
                </p>
                <h3 className="font-serif text-lg sm:text-2xl font-semibold text-[#18181B] truncate">
                  {edition.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                aria-label="Close zoom preview"
                className="w-10 h-10 rounded-md text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#18181B] inline-flex items-center justify-center shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-auto bg-[#F7F2E8] p-3 sm:p-4 flex items-center justify-center min-h-0">
              <img
                src={edition.imageUrl}
                alt={edition.title}
                referrerPolicy="no-referrer"
                className="max-h-[74dvh] w-auto object-contain rounded shadow-sm"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
