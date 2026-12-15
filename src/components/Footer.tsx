import { Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import type { Category } from '../types';
import type { ActivePage } from './Header';

interface FooterProps {
  categories: Category[];
  onNavigate: (page: ActivePage, params?: { category?: string; infoTab?: string }) => void;
}

export function Footer({ categories, onNavigate }: FooterProps) {
  return (
    <footer className="bg-[#FFFDF8]/82 backdrop-blur-md border-t border-[#E4E4E7]/80 text-[#52525B] no-print">
      <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-24 sm:py-14">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-10">
          {/* Brand & Address */}
          <div className="lg:col-span-4 space-y-4">
            <div className="font-serif text-2xl font-semibold text-[#18181B]">Ekagra</div>
            <p className="text-sm leading-relaxed max-w-sm">
              Independent Indian calendar publishing house crafting archival custom print editions
              in Gwalior.
            </p>
            <div className="space-y-2 text-xs pt-2">
              <div className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-[#1E3A8A] shrink-0 mt-0.5" />
                <span>SIKANDAR KAMPOO, INDUSTRIAL AREA NEAR SAI VIHAR COLONY, GWALIOR</span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                <span>+91 8770636787 (Mon–Sat, 10 AM – 7 PM IST)</span>
              </div>
              <div className="flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#1E3A8A] shrink-0" />
                <span>ekagra530@gmail.com</span>
              </div>
            </div>
          </div>

          {/* Shop Links */}
          <div className="lg:col-span-3">
            <h3 className="text-xs font-semibold text-[#18181B] mb-4">Products & Store</h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('products')}
                  className="hover:text-[#18181B] transition-colors font-medium text-[#18181B]"
                >
                  All Products
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('qr')}
                  className="hover:text-[#18181B] transition-colors"
                >
                  Catalog QR Code
                </button>
              </li>
              {categories.length > 0 ? (
                categories.slice(0, 5).map((cat) => (
                  <li key={cat.id}>
                    <button
                      type="button"
                      onClick={() => onNavigate('catalog', { category: cat.slug })}
                      className="hover:text-[#18181B] transition-colors"
                    >
                      {cat.name}
                    </button>
                  </li>
                ))
              ) : (
                <>
                  <li>
                    <button
                      type="button"
                      onClick={() => onNavigate('catalog', { category: 'all' })}
                      className="hover:text-[#18181B] transition-colors"
                    >
                      Collections
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => onNavigate('home')}
                      className="hover:text-[#18181B] transition-colors"
                    >
                      Home
                    </button>
                  </li>
                </>
              )}
            </ul>
          </div>

          {/* Customer Care */}
          <div className="lg:col-span-3">
            <h3 className="text-xs font-semibold text-[#18181B] mb-4">Customer Care & Policies</h3>
            <ul className="space-y-2.5 text-sm">
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('account')}
                  className="hover:text-[#18181B] transition-colors font-medium text-[#18181B]"
                >
                  My Account & Track Orders
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('info', { infoTab: 'faq' })}
                  className="hover:text-[#18181B] transition-colors"
                >
                  Frequently Asked Questions
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('info', { infoTab: 'shipping' })}
                  className="hover:text-[#18181B] transition-colors"
                >
                  Shipping & Return Policy
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('info', { infoTab: 'privacy' })}
                  className="hover:text-[#18181B] transition-colors"
                >
                  Privacy Policy & Terms
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('info', { infoTab: 'contact' })}
                  className="hover:text-[#18181B] transition-colors"
                >
                  Contact Studio
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => onNavigate('admin')}
                  className="hover:text-[#1E3A8A] transition-colors text-[#71717A]"
                >
                  Store Admin Console
                </button>
              </li>
            </ul>
          </div>

          {/* WhatsApp Support & Social */}
          <div className="lg:col-span-2 space-y-4">
            <h3 className="text-xs font-semibold text-[#18181B]">Direct Assistance</h3>
            <a
              href="https://wa.me/918770636787?text=Hello%20Ekagra%2C%20I%20would%20like%20help%20choosing%20a%20calendar."
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md transition-colors whitespace-nowrap"
            >
              <MessageCircle className="w-4 h-4" />
              <span>WhatsApp Support</span>
            </a>

            <div className="pt-2">
              <div className="text-xs font-semibold text-[#18181B] mb-2">Follow Ekagra</div>
              <div className="flex flex-wrap gap-3 text-xs">
                <a href="https://instagram.com" target="_blank" rel="noopener noreferrer" className="hover:text-[#18181B] underline-offset-4 hover:underline">
                  Instagram
                </a>
                <a href="https://pinterest.com" target="_blank" rel="noopener noreferrer" className="hover:text-[#18181B] underline-offset-4 hover:underline">
                  Pinterest
                </a>
                <a href="https://linkedin.com" target="_blank" rel="noopener noreferrer" className="hover:text-[#18181B] underline-offset-4 hover:underline">
                  LinkedIn
                </a>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-[#E4E4E7] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#71717A]">
          <p>© {new Date().getFullYear()} Ekagra Print & Publishing. All rights reserved.</p>
          <p>UPI · Google Pay · PhonePe · Paytm · RuPay / Visa / Mastercard · Net Banking · COD</p>
        </div>
      </div>
    </footer>
  );
}
