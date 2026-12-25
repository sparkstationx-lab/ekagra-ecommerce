import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  MessageCircle,
  Minus,
  Phone,
  Plus,
  QrCode,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import {
  CALENDAR_DIMENSIONS,
  type ShowcaseEditionItem,
} from './ProductEditionGallery';
import { CalendarSlider, resolveCalendarSlides } from './CalendarSlider';
import { updateSeoForPage } from '../lib/format';
import type { ActivePage } from './Header';
import type { Product } from '../types';

interface EditionDetailViewProps {
  edition: ShowcaseEditionItem;
  product?: Product;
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
  product,
  onBack,
  onScanAndPay,
  onAddEditionToCart,
}: EditionDetailViewProps) {
  const [quantity, setQuantity] = useState(1);

  const slides = resolveCalendarSlides(product?.images, product?.id || edition.id);
  const isDesk = (product?.id || edition.id) === 'desk-2027' || product?.artworkVariant === 'desk-minimal';
  const livePrice = product?.price ?? edition.price;
  const liveCompareAtPrice = product?.compareAtPrice ?? 299;
  const liveTitle = product?.name || edition.title;
  const liveSubtitle = product?.shortDescription || edition.subtitle;
  const liveSku = product?.sku || 'EKG-2027-002';
  const liveDimensions = product?.dimensions || CALENDAR_DIMENSIONS;
  const livePageCount = product?.pageCount || 14;
  const liveDeliveryMin = product?.deliveryDaysMin ?? 5;
  const liveDeliveryMax = product?.deliveryDaysMax ?? 10;
  const outOfStock = product ? product.stock <= 0 : false;
  const maxQty = product && product.stock > 0 ? Math.min(100, product.stock) : 100;
  const totalAmount = livePrice * quantity;

  useEffect(() => {
    setQuantity(1);
    updateSeoForPage(
      `${liveTitle} — Ekagra`,
      `${liveSubtitle}. ${livePageCount} pages per calendar (front & back), ${liveDimensions}, ₹${livePrice}. Printed in Gwalior with pan-India delivery.`,
    );
  }, [edition, liveTitle, liveSubtitle, livePageCount, liveDimensions, livePrice]);

  const whatsappText = encodeURIComponent(
    `Hello Ekagra, I would like to order ${quantity} cop${quantity === 1 ? 'y' : 'ies'} of the 2027 Calendar (₹${totalAmount} total) — ${liveTitle}.`,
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
          SKU: {liveSku} · {edition.hindiMonth}
        </span>
      </div>

      {/* Main 2-Column Single-Product Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left: Interactive 14-Page Calendar Slider */}
        <div className="lg:col-span-7 space-y-5">
          <div className="bg-[#F7F2E8] border border-[#E4E4E7] rounded-lg overflow-hidden shadow-xs">
            <CalendarSlider
              title={liveTitle}
              subtitle={`${liveDimensions} · ₹${livePrice}`}
              slides={slides}
              aspectClassName={isDesk ? 'aspect-[4/3]' : 'aspect-[3/4] sm:aspect-[4/4.6]'}
            />
          </div>
        </div>

        {/* Right: Sticky Product Details & Ordering Panel */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 bg-white/95 backdrop-blur-md border border-[#E4E4E7] rounded-lg p-6 sm:p-8 space-y-6 shadow-xs">
          <div>
            <p className="text-xs font-semibold text-[#1E3A8A]">
              {edition.code} · {edition.hindiMonth}
            </p>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#18181B] mt-2 leading-tight">
              {liveTitle}
            </h1>
            <p className="mt-2 text-sm text-[#52525B] leading-relaxed">{liveSubtitle}</p>

            <div className="mt-5 pt-5 border-t border-[#F4F4F5] flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="font-mono text-3xl font-bold text-[#18181B] tabular-nums">
                ₹{livePrice}
              </span>
              {liveCompareAtPrice > livePrice && (
                <span className="text-sm font-mono text-[#71717A] line-through">₹{liveCompareAtPrice}</span>
              )}
              <span className="text-xs sm:text-sm font-bold text-[#18181B]">
                {livePageCount} pages per calendar (front &amp; back)
              </span>
            </div>
          </div>

          {/* Print Specifications */}
          <dl className="grid grid-cols-2 gap-4 py-5 border-y border-[#E4E4E7] text-xs">
            <div>
              <dt className="text-[#71717A]">Calendar Size</dt>
              <dd className="font-mono font-semibold text-[#18181B] mt-1 tabular-nums">
                {liveDimensions}
              </dd>
            </div>
            <div>
              <dt className="text-[#71717A]">Total Pages</dt>
              <dd className="font-semibold text-[#18181B] mt-1">
                {livePageCount} pages (front &amp; back)
              </dd>
            </div>
            <div>
              <dt className="text-[#71717A]">Paper Stock</dt>
              <dd className="font-semibold text-[#18181B] mt-1">
                {product?.paperQualities?.[0] || 'Heavy glossy paper'}
              </dd>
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
                  disabled={outOfStock}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="w-10 h-10 inline-flex items-center justify-center text-[#18181B] hover:bg-[#F4F4F5] disabled:opacity-50"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-10 text-center font-mono text-sm font-semibold tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                  aria-label="Increase quantity"
                  className="w-10 h-10 inline-flex items-center justify-center text-[#18181B] hover:bg-[#F4F4F5] disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {onAddEditionToCart && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={() => onAddEditionToCart({ ...edition, price: livePrice, title: liveTitle }, quantity, false)}
                  className="h-12 inline-flex items-center justify-center gap-2 px-5 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] disabled:bg-[#A1A1AA] rounded-md transition-colors"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>{outOfStock ? 'Out of Stock' : `Add to Bag · ₹${totalAmount}`}</span>
                </button>
                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={() => onAddEditionToCart({ ...edition, price: livePrice, title: liveTitle }, quantity, true)}
                  className="h-12 inline-flex items-center justify-center gap-2 px-5 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#18181B] disabled:bg-[#A1A1AA] rounded-md transition-colors"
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
                onClick={() => onScanAndPay({ ...edition, price: livePrice, title: liveTitle }, quantity)}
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
              <span>
                Pan-India tracked courier dispatch in {liveDeliveryMin}–{liveDeliveryMax} days · Free delivery over ₹499
              </span>
            </div>
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#1E3A8A] shrink-0" />
              <span>Packed flat in protective mailers · Direct studio support</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
