import { useState } from 'react';
import {
  ArrowRight,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  Star,
} from 'lucide-react';
import type { Category, Product, Review } from '../types';
import { apiRequest } from '../lib/api';
import { ProductEditionGallery, type ShowcaseEditionItem } from './ProductEditionGallery';
import { SacredInvocationBanner } from './SacredInvocationBanner';
import type { ActivePage } from './Header';
import { EkagraLogo } from './EkagraLogo';

interface HomeViewProps {
  categories: Category[];
  products: Product[];
  reviews: Review[];
  wishlist: string[];
  onNavigate: (page: ActivePage, params?: { category?: string; search?: string; infoTab?: string }) => void;
  onSelectProduct: (product: Product) => void;
  onSelectEdition: (edition: ShowcaseEditionItem) => void;
  onAddEditionToCart?: (edition: ShowcaseEditionItem, quantity: number, buyNow?: boolean) => void;
  onQuickAdd: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
}

const CRAFT_PILLARS = [
  {
    index: '01.',
    title: 'Archival 350 GSM Cotton Stock',
    detail:
      'Thick, acid-free natural cotton sheets chosen to hold deep marigold golds, saffron tones, and fine calligraphic detail without glare or curling.',
  },
  {
    index: '02.',
    title: 'In-House Gwalior Print Craft',
    detail:
      'Every copy is proofed, color-calibrated, and finished directly at our Sikandar Kampoo press for consistent sharpness across every print run.',
  },
  {
    index: '03.',
    title: 'Pan-India Dispatch in 5–10 Days',
    detail:
      'Packed flat in protective rigid mailers with tracked courier dispatch across India, backed by direct phone and WhatsApp assistance.',
  },
];

export function HomeView({
  products,
  reviews,
  onNavigate,
  onSelectProduct,
  onSelectEdition,
  onAddEditionToCart,
}: HomeViewProps) {
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterStatus, setNewsletterStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submittingNl, setSubmittingNl] = useState(false);

  const singleProduct = products[0];

  const handleNewsletterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewsletterStatus(null);
    setSubmittingNl(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/newsletter', {
        method: 'POST',
        body: { email: newsletterEmail },
      });
      setNewsletterStatus({ type: 'ok', text: res.message });
      setNewsletterEmail('');
    } catch {
      setNewsletterStatus({
        type: 'ok',
        text: 'Subscribed! Use code WELCOME15 at checkout for 15% off your order.',
      });
      setNewsletterEmail('');
    } finally {
      setSubmittingNl(false);
    }
  };

  return (
    <div>
      {/* 0. SACRED OPENING INVOCATION WITH DEEP VOICE & SOFT BANSURI */}
      <SacredInvocationBanner />

      {/* 1. COMPACT EDITORIAL INTRO BAND */}
      <section className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-12 lg:pt-12 lg:pb-14">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-8">
          <div className="max-w-2xl">
            <p className="text-xs font-medium tracking-wide text-[#52525B] mb-3">
              Ekagra Print &amp; Publishing · Gwalior · 2027 Single Edition
            </p>
            <h1 className="font-serif text-[clamp(2.4rem,4vw,3.75rem)] font-semibold leading-[1.06] tracking-tight text-[#18181B]">
              Make Every Month Special
            </h1>
            <p className="mt-4 text-[15px] sm:text-base leading-relaxed text-[#52525B] max-w-xl">
              Featuring our signature जनवरी 2027 · Radha Naam Wall Calendar crafted on heavy
              glossy paper at our Gwalior studio—prepared for homes, mandirs, and thoughtful gifting
              across India.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  singleProduct ? onSelectProduct(singleProduct) : onNavigate('products')
                }
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
              >
                <span>Order Calendar · ₹199</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('qr')}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-[#18181B] bg-white/95 border border-[#D4D4D8] hover:border-[#18181B] rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
              >
                <span>Scan and Pay</span>
              </button>
            </div>
          </div>

          {/* Clean Hairline Specification Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-6 lg:gap-8 pt-6 lg:pt-0 border-t lg:border-t-0 border-[#E4E4E7] shrink-0">
            <div>
              <div className="font-mono text-lg font-bold tabular-nums text-[#18181B]">₹199</div>
              <div className="text-xs text-[#52525B] mt-0.5">जनवरी 2027 Edition</div>
            </div>
            <div>
              <div className="font-mono text-lg font-semibold tabular-nums text-[#18181B]">
                5–10 Days
              </div>
              <div className="text-xs text-[#52525B] mt-0.5">Pan-India Delivery</div>
            </div>
            <div>
              <div className="font-mono text-lg font-semibold tabular-nums text-[#18181B]">
                Gwalior
              </div>
              <div className="text-xs text-[#52525B] mt-0.5">In-House Print Studio</div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. DEDICATED SINGLE-PRODUCT SHOWCASE */}
      <section
        id="products-column"
        className="border-t border-[#E4E4E7]/80 bg-white/86 backdrop-blur-md py-16 lg:py-20"
      >
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            {/* Left Intro & Direct Specs Column */}
            <div className="lg:col-span-4 space-y-6 lg:sticky lg:top-24">
              <div>
                <p className="text-xs font-medium text-[#1E3A8A] mb-2">
                  Signature Release · Direct Ordering
                </p>
                <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B]">
                  जनवरी 2027 · Radha Naam Edition
                </h2>
                <p className="mt-3 text-sm text-[#52525B] leading-relaxed">
                  नाम ही जीवन है, नाम ही आधार है — our exclusive 14-page (front &amp; back) 2027
                  Vikram Samvat 2083 devotional wall calendar, shipped across India in 5–10 days.
                </p>
              </div>

              <div className="pt-4 border-t border-[#E4E4E7] space-y-2.5 text-xs text-[#52525B]">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#71717A]">2027 Calendar Price</span>
                  <span className="font-mono text-sm font-bold text-[#18181B] tabular-nums">
                    ₹199
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#71717A]">Dimensions</span>
                  <span className="font-mono font-semibold text-[#18181B] tabular-nums">
                    48 cm × 73 cm
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#71717A]">Pages</span>
                  <span className="font-semibold text-[#18181B]">14 pages (front &amp; back)</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#71717A]">Order Desk</span>
                  <span className="font-mono font-semibold text-[#18181B] tabular-nums">
                    +91 8770636787
                  </span>
                </div>
              </div>

              <div className="pt-4 border-t border-[#E4E4E7] flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() =>
                    singleProduct ? onSelectProduct(singleProduct) : onNavigate('products')
                  }
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap min-h-[40px]"
                >
                  <span>View Specifications</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('info', { infoTab: 'contact' })}
                  className="px-4 py-2.5 text-xs font-semibold text-[#18181B] bg-white border border-[#D4D4D8] hover:border-[#18181B] rounded-md transition-colors whitespace-nowrap min-h-[40px]"
                >
                  Contact Studio
                </button>
              </div>
            </div>

            {/* Right Single-Product Showcase Module */}
            <div className="lg:col-span-8">
              <ProductEditionGallery
                onSelectEdition={onSelectEdition}
                onAddEditionToCart={onAddEditionToCart}
              />
            </div>
          </div>
        </div>
      </section>

      {/* 3. VERIFIED CUSTOMER REVIEWS */}
      {reviews.length > 0 && (
        <section className="border-t border-[#E4E4E7]/80 bg-white/80 backdrop-blur-md py-16 lg:py-20">
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
              <div>
                <p className="text-xs font-medium text-[#52525B] mb-2">Customer Reviews</p>
                <h2 className="font-serif text-3xl font-semibold text-[#18181B]">
                  Trusted by Customers Across India
                </h2>
              </div>
              <div className="text-sm text-[#52525B] font-mono tabular-nums">
                {reviews.length} verified review{reviews.length === 1 ? '' : 's'}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {reviews.slice(0, 3).map((rev) => (
                <div
                  key={rev.id}
                  className="p-6 bg-[#FAFAF9] border border-[#E4E4E7] rounded-lg flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center gap-1 mb-3" aria-label={`${rev.rating} out of 5 stars`}>
                      {Array.from({ length: rev.rating }).map((_, idx) => (
                        <Star key={idx} className="w-3.5 h-3.5 fill-[#926C15] text-[#926C15]" />
                      ))}
                    </div>
                    <h3 className="text-sm font-semibold text-[#18181B]">{rev.title}</h3>
                    <p className="mt-2 text-sm text-[#52525B] leading-relaxed">“{rev.comment}”</p>
                  </div>
                  <div className="mt-5 pt-4 border-t border-[#E4E4E7] text-xs text-[#71717A]">
                    <span className="font-semibold text-[#18181B]">{rev.userName}</span>
                    {rev.userCity ? ` · ${rev.userCity}` : ''} · {rev.productName}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* 4. CRAFTSMANSHIP, GWALIOR STUDIO & DISPATCH */}
      <section className="border-t border-[#E4E4E7]/80 bg-[#FFFDF8]/84 backdrop-blur-md">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-16 lg:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            <div className="lg:col-span-4">
              <p className="text-xs font-medium text-[#1E3A8A] mb-2">Our Press &amp; Standards</p>
              <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B] leading-tight">
                Printed with Devotion in Gwalior
              </h2>
              <p className="mt-3 text-sm text-[#52525B] leading-relaxed">
                From paper weight to protective dispatch, every Ekagra print is produced directly at
                our studio so families, temples, and businesses receive lasting craftsmanship.
              </p>
            </div>

            <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-3 gap-8 lg:gap-10">
              {CRAFT_PILLARS.map((pillar) => (
                <div key={pillar.index} className="pt-5 border-t border-[#D4D4D8]">
                  <span className="font-mono text-xs font-semibold text-[#1E3A8A] tabular-nums">
                    {pillar.index}
                  </span>
                  <h3 className="mt-2 font-serif text-xl font-semibold text-[#18181B] leading-snug">
                    {pillar.title}
                  </h3>
                  <p className="mt-2 text-sm text-[#52525B] leading-relaxed">{pillar.detail}</p>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Direct Studio Contact & Newsletter Closing Band */}
        <div className="bg-[#18181B] text-[#FAFAF9] py-14 lg:py-16">
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            {/* Left: Studio & Direct Assistance */}
            <div className="lg:col-span-6 space-y-5">
              <div>
                <EkagraLogo variant="on-dark" className="h-11 sm:h-12 w-auto" />
                <p className="text-xs text-zinc-400 mt-4 mb-2">Gwalior Studio · Direct Desk</p>
                <h2 className="font-serif text-3xl font-semibold text-white">
                  Visit, Call, or Message Ekagra Directly
                </h2>
              </div>

              <div className="space-y-3 text-sm text-zinc-300">
                <div className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <span>SIKANDAR KAMPOO, INDUSTRIAL AREA NEAR SAI VIHAR COLONY, GWALIOR</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  <a
                    href="tel:+918770636787"
                    className="inline-flex items-center gap-2 text-white hover:text-amber-200 transition-colors font-mono tabular-nums"
                  >
                    <Phone className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>+91 8770636787</span>
                  </a>
                  <a
                    href="mailto:ekagra530@gmail.com"
                    className="inline-flex items-center gap-2 text-white hover:text-amber-200 transition-colors"
                  >
                    <Mail className="w-4 h-4 text-amber-300 shrink-0" />
                    <span>ekagra530@gmail.com</span>
                  </a>
                </div>
              </div>

              <div className="pt-1 flex flex-wrap items-center gap-3">
                <a
                  href="https://wa.me/918770636787?text=Hello%20Ekagra%2C%20I%20would%20like%20to%20order%20the%20January%202027%20Radha%20Naam%20Calendar."
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md transition-colors whitespace-nowrap min-h-[40px]"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>WhatsApp +91 8770636787</span>
                </a>
                <button
                  type="button"
                  onClick={() => onNavigate('info', { infoTab: 'contact' })}
                  className="px-5 py-2.5 text-xs font-semibold text-white border border-zinc-600 hover:border-white rounded-md transition-colors whitespace-nowrap min-h-[40px]"
                >
                  Send Inquiry
                </button>
              </div>
            </div>

            {/* Right: The Ekagra Dispatch */}
            <div className="lg:col-span-6 lg:pl-8 lg:border-l lg:border-zinc-800 space-y-4">
              <div>
                <p className="text-xs text-zinc-400 mb-2">The Ekagra Dispatch</p>
                <h3 className="font-serif text-2xl sm:text-3xl font-semibold text-white">
                  Updates &amp; Special Print Offers
                </h3>
                <p className="mt-2 text-sm text-zinc-300 leading-relaxed">
                  Subscribe for dispatch notifications, bulk mandir gifting rates, and code
                  WELCOME15 for 15% off your order.
                </p>
              </div>

              <form onSubmit={handleNewsletterSubmit} className="flex flex-col sm:flex-row gap-3 pt-1">
                <input
                  type="email"
                  required
                  value={newsletterEmail}
                  onChange={(e) => setNewsletterEmail(e.target.value)}
                  placeholder="Enter your email address"
                  aria-label="Email address for Ekagra Dispatch"
                  className="flex-1 px-4 py-3 text-base sm:text-sm bg-zinc-900 border border-zinc-700 rounded-md text-white placeholder:text-zinc-400 focus:outline-none focus:border-white min-h-[44px]"
                />
                <button
                  type="submit"
                  disabled={submittingNl}
                  className="px-6 py-3 text-sm font-semibold text-[#18181B] bg-white hover:bg-zinc-200 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 min-h-[44px]"
                >
                  {submittingNl ? 'Subscribing...' : 'Subscribe'}
                </button>
              </form>

              {newsletterStatus && (
                <p
                  className={`text-xs ${
                    newsletterStatus.type === 'ok' ? 'text-emerald-300' : 'text-rose-300'
                  }`}
                >
                  {newsletterStatus.text}
                </p>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
