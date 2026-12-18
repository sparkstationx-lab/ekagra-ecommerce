import { Shield, ShoppingBag, User } from 'lucide-react';
import type { UserProfile } from '../types';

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
      <header className="max-w-[1320px] mx-auto px-3 sm:px-6 lg:px-8 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="flex items-center gap-2 sm:gap-2.5 text-[#18181B] whitespace-nowrap shrink-0 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E3A8A] rounded min-h-[40px]"
        >
          <svg
            viewBox="0 0 28 28"
            className="w-5 h-5 sm:w-6 sm:h-6 text-[#1E3A8A] shrink-0"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.75"
            aria-hidden="true"
          >
            <rect x="3" y="5" width="22" height="20" rx="1.5" />
            <line x1="3" y1="11" x2="25" y2="11" />
            <line x1="9" y1="2.5" x2="9" y2="7" />
            <line x1="19" y1="2.5" x2="19" y2="7" />
            <rect x="8.5" y="15" width="4" height="4" fill="currentColor" stroke="none" />
          </svg>
          <span className="font-serif text-xl sm:text-2xl font-semibold tracking-tight leading-none">
            Ekagra
          </span>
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
