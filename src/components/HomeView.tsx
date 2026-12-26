import { ArrowRight, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import type { Product } from '../types';
import { ProductEditionGallery, type ShowcaseEditionItem } from './ProductEditionGallery';
import { SacredInvocationBanner } from './SacredInvocationBanner';
import type { ActivePage } from './Header';
import { EkagraLogo } from './EkagraLogo';

interface HomeViewProps {
  products: Product[];
  onNavigate: (page: ActivePage) => void;
  onSelectProduct: (product: Product) => void;
  onAddEditionToCart: (edition: ShowcaseEditionItem, quantity: number, buyNow?: boolean) => void;
}

const CRAFT_PILLARS = [
  {
    index: '01.',
    title: 'Heavy Archival Paper Stock',
    detail:
      'Thick glossy sheets chosen to hold deep saffron tones and crisp Devanagari dates without glare or curling.',
  },
  {
    index: '02.',
    title: 'In-House Gwalior Print Craft',
    detail:
      'Every calendar is proofed, color-calibrated, and finished directly at our Sikandar Kampoo press.',
  },
  {
    index: '03.',
    title: 'Pan-India Dispatch in 5–10 Days',
    detail:
      'Packed flat in protective rigid mailers with tracked delivery across India and direct WhatsApp help.',
  },
];

export function HomeView({
  products,
  onNavigate,
  onSelectProduct,
  onAddEditionToCart,
}: HomeViewProps) {
  const singleProduct = products[0];

  return (
    <div>
      <SacredInvocationBanner />

      {/* Hero Intro Band */}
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
              Order our signature जनवरी 2027 · Radha Naam Wall &amp; Spiral Desk Calendars crafted
              at our Gwalior studio—simple guest checkout with Razorpay or Cash on Delivery.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  singleProduct ? onSelectProduct(singleProduct) : onNavigate('products')
                }
                className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
              >
                <span>Order Calendar · From ₹199</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-6 lg:gap-8 pt-6 lg:pt-0 border-t lg:border-t-0 border-[#E4E4E7] shrink-0">
            <div>
              <div className="font-mono text-lg font-bold tabular-nums text-[#18181B]">₹199</div>
              <div className="text-xs text-[#52525B] mt-0.5">Wall Calendar</div>
            </div>
            <div>
              <div className="font-mono text-lg font-semibold tabular-nums text-[#18181B]">₹249</div>
              <div className="text-xs text-[#52525B] mt-0.5">Spiral Desk Edition</div>
            </div>
            <div>
              <div className="font-mono text-lg font-semibold tabular-nums text-[#18181B]">
                5–10 Days
              </div>
              <div className="text-xs text-[#52525B] mt-0.5">Pan-India Delivery</div>
            </div>
          </div>
        </div>
      </section>

      {/* Products Showcase */}
      <section
        id="products-column"
        className="border-t border-[#E4E4E7]/80 bg-white/86 backdrop-blur-md py-16 lg:py-20"
      >
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            <div className="lg:col-span-4 space-y-6 lg:sticky lg:top-24">
              <div>
                <p className="text-xs font-medium text-[#1E3A8A] mb-2">
                  Signature Release · Direct Ordering
                </p>
                <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B]">
                  2027 Radha Naam Wall &amp; Desk Editions
                </h2>
                <p className="mt-3 text-sm text-[#52525B] leading-relaxed">
                  नाम ही जीवन है, नाम ही आधार है — explore both our 14-page Wall Calendar and the
                  Spiral-Bound Desk Tent Calendar. No account needed to order.
                </p>
              </div>

              <div className="pt-4 border-t border-[#E4E4E7] space-y-2.5 text-xs text-[#52525B]">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#71717A]">Wall Calendar</span>
                  <span className="font-mono text-sm font-bold text-[#18181B] tabular-nums">
                    ₹199 · 48 × 73 cm
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#71717A]">Spiral Desk Calendar</span>
                  <span className="font-mono text-sm font-bold text-[#18181B] tabular-nums">
                    ₹249 · 24 × 16 cm
                  </span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#71717A]">Payment Options</span>
                  <span className="font-semibold text-[#18181B]">Razorpay · Cash on Delivery</span>
                </div>
                <div className="flex items-center justify-between gap-4">
                  <span className="text-[#71717A]">Order Desk</span>
                  <span className="font-mono font-semibold text-[#18181B] tabular-nums">
                    +91 8770636787
                  </span>
                </div>
              </div>

              <div className="pt-4 border-t border-[#E4E4E7]">
                <button
                  type="button"
                  onClick={() => onNavigate('products')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap min-h-[40px]"
                >
                  <span>View All Editions</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-8">
              <ProductEditionGallery
                products={products}
                onSelectProduct={onSelectProduct}
                onAddEditionToCart={onAddEditionToCart}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Craftsmanship & Direct Studio Contact */}
      <section className="border-t border-[#E4E4E7]/80 bg-[#FFFDF8]/84 backdrop-blur-md">
        <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-16">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
            <div className="lg:col-span-4">
              <p className="text-xs font-medium text-[#1E3A8A] mb-2">Our Press &amp; Standards</p>
              <h2 className="font-serif text-3xl font-semibold text-[#18181B] leading-tight">
                Printed with Devotion in Gwalior
              </h2>
            </div>

            <div className="lg:col-span-8 grid grid-cols-1 md:grid-cols-3 gap-8">
              {CRAFT_PILLARS.map((pillar) => (
                <div key={pillar.index} className="pt-4 border-t border-[#D4D4D8]">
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

        <div className="bg-[#18181B] text-[#FAFAF9] py-12 lg:py-14">
          <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
            <div className="space-y-4">
              <EkagraLogo variant="on-dark" className="h-10 sm:h-11 w-auto" />
              <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-white">
                Questions or Bulk Mandir Orders?
              </h2>
              <div className="space-y-2 text-sm text-zinc-300">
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
            </div>

            <div className="shrink-0">
              <a
                href="https://wa.me/918770636787?text=Hello%20Ekagra%2C%20I%20would%20like%20to%20order%20the%202027%20Radha%20Naam%20Calendar."
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md transition-colors whitespace-nowrap"
              >
                <MessageCircle className="w-4 h-4" />
                <span>WhatsApp +91 8770636787</span>
              </a>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
