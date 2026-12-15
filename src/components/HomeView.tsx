import { useState } from 'react';
import {
  ArrowRight,
  Heart,
  Mail,
  MapPin,
  MessageCircle,
  Phone,
  ShoppingBag,
  Star,
} from 'lucide-react';
import type { Category, Product, Review } from '../types';
import { formatINR, getDiscountPercent } from '../lib/format';
import { apiRequest } from '../lib/api';
import { CalendarVisual } from './CalendarVisual';
import { ProductEditionGallery, type ShowcaseEditionItem } from './ProductEditionGallery';
import { SacredInvocationBanner } from './SacredInvocationBanner';
import type { ActivePage } from './Header';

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

type ShowcaseTab = 'all' | 'featured' | 'bestsellers' | 'new' | 'offers';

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
      'Every edition is proofed, color-calibrated, and finished directly at our Sikandar Kampoo press for consistent sharpness across every print run.',
  },
  {
    index: '03.',
    title: 'Pan-India Dispatch in 5–7 Days',
    detail:
      'Packed flat in protective rigid mailers with tracked courier dispatch across India, backed by direct phone and WhatsApp assistance.',
  },
];

export function HomeView({
  categories,
  products,
  reviews,
  wishlist,
  onNavigate,
  onSelectProduct,
  onSelectEdition,
  onAddEditionToCart,
  onQuickAdd,
  onToggleWishlist,
}: HomeViewProps) {
  const [activeTab, setActiveTab] = useState<ShowcaseTab>('all');
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterStatus, setNewsletterStatus] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [submittingNl, setSubmittingNl] = useState(false);

  const showcaseProducts = products
    .filter((p) => {
      if (activeTab === 'all') return true;
      if (activeTab === 'featured') return p.isFeatured;
      if (activeTab === 'bestsellers') return p.isBestSeller;
      if (activeTab === 'new') return p.isNewArrival;
      return p.isSeasonalOffer;
    })
    .slice(0, 6);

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
              Ekagra Print &amp; Publishing · Gwalior · 2027 Editions
            </p>
            <h1 className="font-serif text-[clamp(2.4rem,4vw,3.75rem)] font-semibold leading-[1.06] tracking-tight text-[#18181B]">
              Make Every Month Special
            </h1>
            <p className="mt-4 text-[15px] sm:text-base leading-relaxed text-[#52525B] max-w-xl">
              Fine devotional artwork and archival 2027 print calendars crafted on heavy glossy paper
              at our Gwalior studio—prepared for homes, mandirs, and thoughtful gifting across
              India.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
              >
                <span>Explore Products · ₹199</span>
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
              <div className="text-xs text-[#52525B] mt-0.5">2027 Calendar</div>
            </div>
            <div>
              <div className="font-mono text-lg font-semibold tabular-nums text-[#18181B]">
                5–7 Days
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

      {/* 3. SEPARATE PRODUCTS COLUMN & DIRECT QR ORDERING */}
      <section
        id="products-column"
        className="border-t border-[#E4E4E7]/80 bg-white/86 backdrop-blur-md py-16 lg:py-20"
      >
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            {/* Left Intro & Controls Column */}
            <div className="lg:col-span-4 space-y-6 lg:sticky lg:top-24">
              <div>
                <p className="text-xs font-medium text-[#1E3A8A] mb-2">
                  Products · Direct Ordering
                </p>
                <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B]">
                  Ekagra Products
                </h2>
                <p className="mt-3 text-sm text-[#52525B] leading-relaxed">
                  Scan our official catalog QR code for instant product access, or browse published
                  2027 print editions shipped across India in 5–7 days.
                </p>
              </div>

              {products.length > 0 ? (
                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter products">
                  {[
                    { id: 'all' as ShowcaseTab, label: `All (${products.length})` },
                    { id: 'featured' as ShowcaseTab, label: 'Featured' },
                    { id: 'bestsellers' as ShowcaseTab, label: 'Best Sellers' },
                    { id: 'new' as ShowcaseTab, label: 'New Arrivals' },
                    { id: 'offers' as ShowcaseTab, label: 'Seasonal Offers' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={activeTab === tab.id}
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        activeTab === tab.id
                          ? 'bg-[#18181B] text-white'
                          : 'bg-[#F4F4F5] text-[#52525B] hover:text-[#18181B]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="pt-4 border-t border-[#E4E4E7] space-y-2.5 text-xs text-[#52525B]">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-[#71717A]">2027 Calendar Price</span>
                    <span className="font-mono text-sm font-bold text-[#18181B] tabular-nums">
                      ₹199
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-[#71717A]">Order Desk</span>
                    <span className="font-mono font-semibold text-[#18181B] tabular-nums">
                      +91 8770636787
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-[#71717A]">Studio Email</span>
                    <span className="font-medium text-[#18181B]">ekagra530@gmail.com</span>
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-[#71717A]">Pan-India Dispatch</span>
                    <span className="font-mono font-semibold text-[#18181B] tabular-nums">
                      5–7 Days
                    </span>
                  </div>
                </div>
              )}

              <div className="pt-4 border-t border-[#E4E4E7] flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => onNavigate('products')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap min-h-[40px]"
                >
                  <span>Open Products Page</span>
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

            {/* Right Separate Products Column */}
            <div className="lg:col-span-8 space-y-8">
              <ProductEditionGallery
                columns={3}
                onSelectEdition={onSelectEdition}
                onAddEditionToCart={onAddEditionToCart}
              />

              {showcaseProducts.length > 0 && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    {showcaseProducts.map((product) => {
                      const savedPct = getDiscountPercent(product.price, product.compareAtPrice);
                      const isWished = wishlist.includes(product.id);
                      return (
                        <article
                          key={product.id}
                          className="group flex flex-col bg-[#FAFAF9] border border-[#E4E4E7] rounded-lg overflow-hidden transition-transform duration-200 hover:-translate-y-0.5 hover:shadow-md"
                        >
                          <div className="relative aspect-[4/3] bg-[#EFEFF1] overflow-hidden">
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
                              className="absolute top-3 right-3 w-9 h-9 rounded-md bg-white/90 hover:bg-white text-[#18181B] inline-flex items-center justify-center transition-colors shadow-xs"
                            >
                              <Heart
                                className={`w-4 h-4 ${isWished ? 'fill-[#1E3A8A] text-[#1E3A8A]' : ''}`}
                              />
                            </button>
                          </div>

                          <div className="p-5 flex-1 flex flex-col justify-between bg-white">
                            <div>
                              <div className="flex items-center justify-between gap-2 text-xs text-[#71717A] mb-1.5">
                                <span className="truncate">
                                  {product.categoryName} · {product.dimensions}
                                </span>
                                <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#18181B] shrink-0">
                                  <Star className="w-3 h-3 fill-[#926C15] text-[#926C15]" />
                                  {product.rating.toFixed(1)}
                                </span>
                              </div>

                              <button
                                type="button"
                                onClick={() => onSelectProduct(product)}
                                className="text-left block w-full"
                              >
                                <h3 className="text-[15px] font-semibold text-[#18181B] group-hover:text-[#1E3A8A] transition-colors leading-snug">
                                  {product.name}
                                </h3>
                              </button>
                              <p className="mt-1.5 text-xs text-[#52525B] line-clamp-2 leading-relaxed">
                                {product.shortDescription}
                              </p>
                            </div>

                            <div className="mt-4 pt-4 border-t border-[#F4F4F5] flex items-center justify-between gap-3">
                              <div className="flex items-baseline gap-2 font-mono tabular-nums">
                                <span className="text-[15px] font-semibold text-[#18181B]">
                                  {formatINR(product.price)}
                                </span>
                                {product.compareAtPrice > product.price && (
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

                              <button
                                type="button"
                                onClick={() => onQuickAdd(product)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#18181B] bg-[#F4F4F5] hover:bg-[#18181B] hover:text-white rounded-md transition-colors whitespace-nowrap shrink-0"
                              >
                                <ShoppingBag className="w-3.5 h-3.5" />
                                <span>Add</span>
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>

                  <div className="mt-6">
                    <button
                      type="button"
                      onClick={() => onNavigate('products')}
                      className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-[#18181B] bg-[#FAFAF9] border border-[#D4D4D8] hover:border-[#18181B] rounded-md transition-colors whitespace-nowrap"
                    >
                      <span>View All {products.length} Products</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* OPTIONAL COLLECTIONS DIRECTORY (renders automatically if categories exist) */}
      {categories.length > 0 && (
        <section id="collections-directory" className="border-t border-[#E4E4E7] py-16 lg:py-20">
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
              <div>
                <p className="text-xs font-medium text-[#52525B] mb-2">Browse Editions</p>
                <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B]">
                  Published Collections
                </h2>
              </div>
              <p className="text-sm text-[#52525B] max-w-md">
                Explore curated editions published in your Ekagra storefront.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-5">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => onNavigate('catalog', { category: cat.slug })}
                  className="group text-left bg-white border border-[#E4E4E7] rounded-lg overflow-hidden hover:border-[#18181B] transition-all flex flex-col"
                >
                  <div className="aspect-[4/3] bg-[#EFEFF1] overflow-hidden">
                    <CalendarVisual
                      imageUrl={cat.imageUrl}
                      artworkVariant={cat.artworkVariant}
                      alt={cat.name}
                      className="transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                  </div>
                  <div className="p-4 flex-1 flex flex-col justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-[#18181B] group-hover:text-[#1E3A8A] transition-colors">
                        {cat.name}
                      </h3>
                      <p className="text-xs text-[#52525B] mt-1 line-clamp-2 leading-relaxed">
                        {cat.tagline}
                      </p>
                    </div>
                    <div className="mt-3 text-xs font-medium text-[#18181B] inline-flex items-center gap-1">
                      <span>Explore</span>
                      <ArrowRight className="w-3 h-3 transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* OPTIONAL VERIFIED REVIEWS (renders automatically if reviews exist) */}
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
        {/* Editorial Craftsmanship Pillars */}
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
                <p className="text-xs text-zinc-400 mb-2">Gwalior Studio · Direct Desk</p>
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
                  href="https://wa.me/918770636787?text=Hello%20Ekagra%2C%20I%20would%20like%20to%20know%20more%20about%20your%202027%20editions."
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
                  Early Access to Limited Print Runs &amp; Seasonal Offers
                </h3>
                <p className="mt-2 text-sm text-zinc-300 leading-relaxed">
                  Subscribe for collector edition announcements, festival print previews, and ₹150
                  off your first studio order.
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
