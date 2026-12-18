import { ArrowLeft, ArrowRight, MessageCircle } from 'lucide-react';
import { ProductQrCard } from './ProductQrCard';
import type { ActivePage } from './Header';

interface QrCatalogPageProps {
  onNavigate: (page: ActivePage, params?: { category?: string; search?: string; infoTab?: string }) => void;
}

export function QrCatalogPage({ onNavigate }: QrCatalogPageProps) {
  return (
    <div className="max-w-[1100px] mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
      <button
        type="button"
        onClick={() => onNavigate('home')}
        className="inline-flex items-center gap-2 text-xs font-semibold text-[#52525B] hover:text-[#18181B] mb-6 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Home</span>
      </button>

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-[#E4E4E7]">
        <div>
          <p className="text-xs font-medium text-[#1E3A8A] mb-2">
            Ekagra · Direct QR Ordering
          </p>
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B]">
            Scan Order QR Code
          </h1>
          <p className="mt-2 text-sm text-[#52525B] max-w-xl">
            Scan our official Ekagra QR code with your phone camera for the जनवरी 2027 · Radha Naam
            Calendar details, ₹199 pricing, and direct ordering across India.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('products')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors whitespace-nowrap min-h-[40px]"
          >
            <span>View 2027 Calendar</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <a
            href="https://wa.me/918770636787?text=Hello%20Ekagra%2C%20I%20would%20like%20to%20order%20your%202027%20calendar."
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md transition-colors whitespace-nowrap min-h-[40px]"
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>WhatsApp Order</span>
          </a>
        </div>
      </div>

      <div className="pt-8">
        <ProductQrCard showPaymentLogos />
      </div>
    </div>
  );
}
