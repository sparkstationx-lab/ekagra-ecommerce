import { ArrowRight, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import type { CartItem, ShippingZone } from '../types';
import { formatINR } from '../lib/format';
import { CalendarVisual } from './CalendarVisual';
import { EkagraLogo } from './EkagraLogo';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  shippingZones?: ShippingZone[];
  onClose: () => void;
  onUpdateQty: (itemId: string, delta: number) => void;
  onRemoveItem: (itemId: string) => void;
  onCheckout: () => void;
  onBrowseCatalog: () => void;
}

export function CartDrawer({
  open,
  items,
  shippingZones,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onCheckout,
  onBrowseCatalog,
}: CartDrawerProps) {
  if (!open) return null;

  const primaryZone = shippingZones?.find((z) => z.active) || shippingZones?.[0];
  const primaryMethod = primaryZone?.methods?.find((m) => m.active) || primaryZone?.methods?.[0];
  const freeThreshold =
    typeof primaryMethod?.freeShippingMinOrder === 'number' && primaryMethod.freeShippingMinOrder > 0
      ? primaryMethod.freeShippingMinOrder
      : 499;
  const baseShippingRate = typeof primaryMethod?.rate === 'number' ? primaryMethod.rate : 49;

  const subtotal = items.reduce((acc, it) => acc + it.unitPrice * it.quantity, 0);
  const totalQty = items.reduce((acc, i) => acc + i.quantity, 0);
  const freeShippingRemaining = Math.max(0, freeThreshold - subtotal);
  const shippingFee = subtotal === 0 || subtotal >= freeThreshold ? 0 : baseShippingRate;

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print" role="dialog" aria-modal="true" aria-label="Shopping Bag">
      <div className="fixed inset-0 bg-black/45 backdrop-blur-[2px]" onClick={onClose} />

      <div className="relative z-10 w-full max-w-md bg-white h-full flex flex-col shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#E4E4E7] flex items-center justify-between">
          <div>
            <EkagraLogo className="h-8 w-auto mb-1" />
            <h2 className="font-serif text-2xl font-semibold text-[#18181B]">Your Bag</h2>
            <p className="text-xs text-[#71717A] font-mono tabular-nums mt-0.5">
              {totalQty} item{totalQty === 1 ? '' : 's'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shopping bag"
            className="w-9 h-9 inline-flex items-center justify-center rounded-md text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#18181B]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Free Shipping Indicator */}
        {items.length > 0 && (
          <div className="px-6 py-3 bg-[#FAFAF9] border-b border-[#E4E4E7] text-xs">
            {freeShippingRemaining === 0 ? (
              <p className="text-emerald-700 font-medium">
                You have unlocked Free Standard Delivery.
              </p>
            ) : (
              <div>
                <p className="text-[#52525B]">
                  Add <span className="font-mono font-semibold text-[#18181B]">{formatINR(freeShippingRemaining)}</span> more for Free Delivery.
                </p>
                <div className="mt-2 h-1.5 w-full bg-[#E4E4E7] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#1E3A8A] transition-all"
                    style={{ width: `${Math.min(100, (subtotal / freeThreshold) * 100)}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Items */}
        <div className="flex-1 overflow-y-auto px-6 py-4 divide-y divide-[#F4F4F5]">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <ShoppingBag className="w-10 h-10 text-[#A1A1AA] mb-3" />
              <h3 className="font-serif text-xl font-semibold text-[#18181B]">Your bag is empty</h3>
              <p className="text-xs text-[#52525B] mt-1 max-w-xs">
                Add our January 2027 · Radha Naam Wall Calendar Edition (₹199) to start your order.
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onBrowseCatalog();
                }}
                className="mt-5 px-5 py-2.5 text-xs font-semibold bg-[#18181B] text-white hover:bg-[#1E3A8A] rounded-md transition-colors"
              >
                View Calendar
              </button>
            </div>
          ) : (
            items.map((item) => (
              <div key={item.id} className="py-4 flex gap-4">
                <div className="w-20 h-20 rounded-md overflow-hidden bg-[#EFEFF1] border border-[#E4E4E7] shrink-0">
                  <CalendarVisual
                    imageUrl={item.image}
                    artworkVariant={item.artworkVariant}
                    alt={item.name}
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-semibold text-[#18181B] leading-snug line-clamp-2">
                      {item.name}
                    </h4>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.id)}
                      aria-label={`Remove ${item.name}`}
                      className="p-1 text-[#71717A] hover:text-rose-600 shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-[11px] text-[#71717A] mt-1 truncate">
                    {item.selectedSize} · {item.selectedPaper}
                  </p>
                  <p className="text-[11px] text-[#71717A] truncate">{item.selectedDesign}</p>

                  <div className="mt-3 flex items-center justify-between">
                    <div className="inline-flex items-center border border-[#D4D4D8] rounded">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.id, -1)}
                        aria-label="Decrease quantity"
                        className="w-7 h-7 inline-flex items-center justify-center hover:bg-[#F4F4F5]"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-7 text-center font-mono text-xs font-semibold tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.id, 1)}
                        aria-label="Increase quantity"
                        className="w-7 h-7 inline-flex items-center justify-center hover:bg-[#F4F4F5]"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                    <span className="font-mono text-sm font-semibold tabular-nums text-[#18181B]">
                      {formatINR(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer Summary */}
        {items.length > 0 && (
          <div className="px-6 py-5 border-t border-[#E4E4E7] bg-[#FAFAF9] space-y-3">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-[#52525B]">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums text-[#18181B]">{formatINR(subtotal)}</span>
              </div>
              <div className="flex justify-between text-[#52525B]">
                <span>Shipping</span>
                <span className="font-mono tabular-nums text-[#18181B]">
                  {shippingFee === 0 ? 'Free' : formatINR(shippingFee)}
                </span>
              </div>
              <div className="flex justify-between text-sm font-semibold text-[#18181B] pt-2 border-t border-[#E4E4E7]">
                <span>Estimated Total</span>
                <span className="font-mono tabular-nums">{formatINR(subtotal + shippingFee)}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onClose();
                onCheckout();
              }}
              className="w-full py-3 px-4 inline-flex items-center justify-center gap-2 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors"
            >
              <span>Proceed to Checkout</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <p className="text-[11px] text-center text-[#71717A]">
              Apply discount coupons (e.g. WELCOME15) & choose UPI, Card, or COD at checkout.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
