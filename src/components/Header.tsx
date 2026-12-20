import { Shield, ShoppingBag, User } from 'lucide-react';
import type { UserProfile } from '../types';
import { EkagraLogo } from './EkagraLogo';

export type ActivePage =
  | 'home'
  | 'products'
  | 'edition'
  | 'qr'
  | 'pay-qr'
  | 'purchase-form'
  | 'catalog'
  | 'product'
  | 'checkout'
  | 'account'
  | 'admin'
  | 'info';

interface HeaderProps {
  activePage: ActivePage;
  cartCount: number;
  user: UserProfile | null;
  onOpenCart: () => void;
  onNavigate: (page: ActivePage, params?: { category?: string; search?: string; infoTab?: string }) => void;
}

export function Header({
  activePage,
  cartCount,
  user,
  onOpenCart,
  onNavigate,
}: HeaderProps) {
  const isStaff = user?.role === 'admin' || user?.role === 'manager';

  return (
    <div className="sticky top-0 z-40 bg-[#FFFDF8]/90 backdrop-blur-md border-b border-[#E4E4E7]/80 no-print">
      <header className="max-w-[1320px] mx-auto px-3 sm:px-6 lg:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-2 sm:gap-8">
        {/* Zone 1: Uploaded Ekagra Brand Logo */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          aria-label="Ekagra Home"
          className="flex items-center shrink-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] rounded min-h-[40px] py-1"
        >
          <EkagraLogo className="h-10 sm:h-12 w-auto max-w-[132px] sm:max-w-[168px]" />
        </button>

        {/* Zone 2: Visible single-line navigation links */}
        <nav
          className="flex items-center gap-2.5 sm:gap-7 text-xs sm:text-sm font-medium text-[#52525B]"
          aria-label="Primary"
        >
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className={`whitespace-nowrap shrink-0 py-1.5 transition-colors border-b min-h-[40px] inline-flex items-center ${
              activePage === 'home'
                ? 'text-[#18181B] border-[#18181B] font-semibold'
                : 'border-transparent hover:text-[#18181B]'
            }`}
          >
            Home
          </button>
          <button
            type="button"
            onClick={() => onNavigate('products')}
            className={`whitespace-nowrap shrink-0 py-1.5 transition-colors border-b min-h-[40px] inline-flex items-center ${
              activePage === 'products' ||
              activePage === 'catalog' ||
              activePage === 'product' ||
              activePage === 'edition'
                ? 'text-[#18181B] border-[#18181B] font-semibold'
                : 'border-transparent hover:text-[#18181B]'
            }`}
          >
            Product
          </button>
          <button
            type="button"
            onClick={() => onNavigate('qr')}
            className={`whitespace-nowrap shrink-0 py-1.5 transition-colors border-b min-h-[40px] inline-flex items-center ${
              activePage === 'qr'
                ? 'text-[#18181B] border-[#18181B] font-semibold'
                : 'border-transparent hover:text-[#18181B]'
            }`}
          >
            Scan QR
          </button>
          <button
            type="button"
            onClick={() => onNavigate('info', { infoTab: 'contact' })}
            className={`whitespace-nowrap shrink-0 py-1.5 transition-colors border-b min-h-[40px] inline-flex items-center ${
              activePage === 'info'
                ? 'text-[#18181B] border-[#18181B] font-semibold'
                : 'border-transparent hover:text-[#18181B]'
            }`}
          >
            Contact
          </button>
        </nav>

        {/* Zone 3: Account, Admin (staff), and Shopping Bag */}
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('account')}
            aria-label={user ? `Account (${user.name})` : 'Orders & Account'}
            title={user ? `Account (${user.name})` : 'Orders & Account'}
            className={`relative w-9 h-9 sm:w-10 sm:h-10 inline-flex items-center justify-center rounded-md transition-colors ${
              activePage === 'account'
                ? 'bg-[#18181B] text-white'
                : 'text-[#18181B] hover:bg-[#F4F4F5]'
            }`}
          >
            <User className="w-[18px] h-[18px]" />
          </button>

          {isStaff && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              aria-label="Admin panel"
              title="Admin Console"
              className={`w-9 h-9 sm:w-10 sm:h-10 inline-flex items-center justify-center rounded-md transition-colors ${
                activePage === 'admin'
                  ? 'bg-[#1E3A8A] text-white'
                  : 'text-[#1E3A8A] hover:bg-[#F4F4F5]'
              }`}
            >
              <Shield className="w-[18px] h-[18px]" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCart}
            aria-label={`Shopping bag (${cartCount} item${cartCount === 1 ? '' : 's'})`}
            className="relative w-9 h-9 sm:w-10 sm:h-10 inline-flex items-center justify-center rounded-md text-[#18181B] hover:bg-[#F4F4F5] transition-colors"
          >
            <ShoppingBag className="w-[18px] h-[18px]" />
            {cartCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[#1E3A8A] text-white text-[10px] font-mono font-semibold inline-flex items-center justify-center tabular-nums">
                {cartCount > 99 ? '99+' : cartCount}
              </span>
            )}
          </button>
        </div>
      </header>
    </div>
  );
}
