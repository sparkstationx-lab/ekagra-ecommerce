import { Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import type { ActivePage } from './Header';
import { EkagraLogo } from './EkagraLogo';

interface FooterProps {
  onNavigate: (page: ActivePage) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="bg-[#FFFDF8]/85 backdrop-blur-md border-t border-[#E4E4E7]/80 text-[#52525B] no-print">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 sm:py-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          {/* Brand & Address */}
          <div className="md:col-span-5 space-y-3">
            <EkagraLogo className="h-12 sm:h-14 w-auto" />
            <p className="text-sm leading-relaxed max-w-sm">
              Independent Indian calendar publishing house crafting archival devotional calendars in
              Gwalior.
            </p>
            <div className="space-y-1.5 text-xs pt-1">
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-[#1E3A8A] shrink-0 mt-0.5" />
                <span>SIKANDAR KAMPOO, INDUSTRIAL AREA NEAR SAI VIHAR COLONY, GWALIOR</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                <a href="tel:+918770636787" className="hover:text-[#18181B]">
                  +91 8770636787 (Mon–Sat, 10 AM – 7 PM IST)
                </a>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                <a href="mailto:ekagra530@gmail.com" className="hover:text-[#18181B]">
                  ekagra530@gmail.com
                </a>
              </div>
            </div>
          </div>

          {/* Simple Navigation */}
          <div className="md:col-span-4">
            <h3 className="text-xs font-semibold text-[#18181B] mb-3">Quick Links</h3>
            <ul className="space-y-2 text-sm">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('home')}
                  className="hover:text-[#18181B] transition-colors"
                >
                  Home
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('products')}
                  className="hover:text-[#18181B] transition-colors font-medium text-[#18181B]"
                >
                  2027 Radha Naam Calendars
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('checkout')}
                  className="hover:text-[#18181B] transition-colors"
                >
                  Checkout
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('track')}
                  className="hover:text-[#18181B] transition-colors"
                >
                  Track Order
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="hover:text-[#1E3A8A] transition-colors text-[#71717A] text-xs"
                >
                  Admin Orders
                </button>
              </li>
            </ul>
          </div>

          {/* Direct Support */}
          <div className="md:col-span-3 space-y-3">
            <h3 className="text-xs font-semibold text-[#18181B]">Need Help Ordering?</h3>
            <a
              href="https://wa.me/918770636787?text=Hello%20Ekagra%2C%20I%20would%20like%20help%20with%20my%202027%20calendar%20order."
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              <span>WhatsApp Support</span>
            </a>
          </div>
        </div>

        <div className="mt-10 pt-5 border-t border-[#E4E4E7] flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#71717A]">
          <p>© {new Date().getFullYear()} Ekagra Print &amp; Publishing. All rights reserved.</p>
          <p>Razorpay (UPI, Cards, Net Banking) · Cash on Delivery</p>
        </div>
      </div>
    </footer>
  );
}
