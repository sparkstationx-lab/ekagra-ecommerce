import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Truck,
} from 'lucide-react';
import type { Product } from '../types';
import { formatINR, getDiscountPercent } from '../lib/format';
import { CalendarSlider, resolveCalendarSlides } from './CalendarSlider';

interface ProductDetailViewProps {
  product: Product;
  onBack: () => void;
  onAddToCart: (
    product: Product,
    options: { size: string; paper: string; design: string; quantity: number },
    buyNow?: boolean,
  ) => void;
}

export function ProductDetailView({
  product,
  onBack,
  onAddToCart,
}: ProductDetailViewProps) {
  const [selectedSize, setSelectedSize] = useState(product.sizes[0] || '');
  const [selectedPaper, setSelectedPaper] = useState(product.paperQualities[0] || '');
  const [selectedDesign, setSelectedDesign] = useState(product.designs[0]?.name || '');
  const [quantity, setQuantity] = useState(1);
  const [addedFeedback, setAddedFeedback] = useState(false);

  useEffect(() => {
    setSelectedSize(product.sizes[0] || '');
    setSelectedPaper(product.paperQualities[0] || '');
    setSelectedDesign(product.designs[0]?.name || '');
    setQuantity(1);
    setAddedFeedback(false);
  }, [product]);

  const slides = resolveCalendarSlides(product.images, product.id);
  const isDesk = product.id === 'desk-2027' || product.artworkVariant === 'desk-minimal';
  const discountPct = getDiscountPercent(product.price, product.compareAtPrice);
  const isOutOfStock = product.stock <= 0;
  const maxQty = Math.max(1, Math.min(product.stock, 50));

  const handleAdd = (buyNow = false) => {
    if (isOutOfStock) return;
    onAddToCart(
      product,
      {
        size: selectedSize || product.sizes[0] || '',
        paper: selectedPaper || product.paperQualities[0] || '',
        design: selectedDesign || product.designs[0]?.name || '',
        quantity,
      },
      buyNow,
    );
    if (!buyNow) {
      setAddedFeedback(true);
      window.setTimeout(() => setAddedFeedback(false), 1800);
    }
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#52525B] hover:text-[#18181B] mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Products</span>
      </button>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Product Image Slider */}
        <div className="lg:col-span-6 bg-[#F7F2E8] border border-[#E4E4E7] rounded-xl overflow-hidden">
          <CalendarSlider
            title={product.name}
            subtitle={`${product.dimensions} · ${formatINR(product.price)}`}
            slides={slides}
            aspectClassName={isDesk ? 'aspect-[4/3]' : 'aspect-[3/4]'}
          />
        </div>

        {/* Product Info & Purchase Controls */}
        <div className="lg:col-span-6 space-y-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-[#71717A]">
              <span>SKU: {product.sku}</span>
              <span>·</span>
              {isOutOfStock ? (
                <span className="font-sans font-semibold text-rose-700">Out of Stock</span>
              ) : (
                <span className="font-sans font-semibold text-emerald-700">
                  In Stock ({product.stock} left)
                </span>
              )}
            </div>

            <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B] leading-tight">
              {product.name}
            </h1>

            <p className="text-sm sm:text-[15px] text-[#52525B] leading-relaxed">
              {product.description}
            </p>

            <div className="flex flex-wrap items-baseline gap-3 pt-2">
              <span className="font-mono text-3xl font-bold text-[#18181B] tabular-nums">
                {formatINR(product.price)}
              </span>
              {product.compareAtPrice > product.price && (
                <>
                  <span className="font-mono text-base text-[#71717A] line-through tabular-nums">
                    {formatINR(product.compareAtPrice)}
                  </span>
                  {discountPct > 0 && (
                    <span className="text-xs font-semibold text-emerald-700">
                      Save {discountPct}%
                    </span>
                  )}
                </>
              )}
              <span className="text-xs text-[#71717A]">
                Incl. {product.gstRate ?? 12}% GST
              </span>
            </div>
          </div>

          {/* Paper Option Selector (if more than 1 option) */}
          {product.paperQualities.length > 1 && (
            <div className="space-y-2 pt-4 border-t border-[#E4E4E7]">
              <label className="text-xs font-semibold text-[#18181B]">Paper Finish</label>
              <div className="flex flex-wrap gap-2">
                {product.paperQualities.map((paper) => (
                  <button
                    key={paper}
                    type="button"
                    onClick={() => setSelectedPaper(paper)}
                    className={`px-3.5 py-2 text-xs font-medium rounded-md border transition-colors ${
                      selectedPaper === paper
                        ? 'bg-[#18181B] text-white border-[#18181B]'
                        : 'bg-white text-[#18181B] border-[#D4D4D8] hover:border-[#18181B]'
                    }`}
                  >
                    {paper}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Specifications */}
          <dl className="grid grid-cols-2 gap-4 pt-4 border-t border-[#E4E4E7] text-xs">
            <div>
              <dt className="text-[#71717A]">Dimensions</dt>
              <dd className="font-mono font-semibold text-[#18181B] mt-0.5">{product.dimensions}</dd>
            </div>
            <div>
              <dt className="text-[#71717A]">Pages</dt>
              <dd className="font-semibold text-[#18181B] mt-0.5">
                {product.pageCount} pages (front &amp; back)
              </dd>
            </div>
            <div>
              <dt className="text-[#71717A]">Paper Stock</dt>
              <dd className="font-semibold text-[#18181B] mt-0.5">
                {selectedPaper || product.paperQualities[0]}
              </dd>
            </div>
            <div>
              <dt className="text-[#71717A]">Delivery</dt>
              <dd className="font-semibold text-[#18181B] mt-0.5">
                {product.deliveryDaysMin}–{product.deliveryDaysMax} days pan-India
              </dd>
            </div>
          </dl>

          {/* Quantity & Actions */}
          <div className="pt-4 border-t border-[#E4E4E7] space-y-4">
            <div className="flex items-center gap-4">
              <span className="text-xs font-semibold text-[#18181B]">Quantity</span>
              <div className="inline-flex items-center border border-[#D4D4D8] rounded-md bg-white">
                <button
                  type="button"
                  disabled={isOutOfStock || quantity <= 1}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="w-9 h-9 inline-flex items-center justify-center hover:bg-[#F4F4F5] disabled:opacity-40"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-10 text-center font-mono text-sm font-semibold tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  disabled={isOutOfStock || quantity >= maxQty}
                  onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                  aria-label="Increase quantity"
                  className="w-9 h-9 inline-flex items-center justify-center hover:bg-[#F4F4F5] disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
              <span className="font-mono text-sm font-semibold text-[#18181B] tabular-nums">
                Total: {formatINR(product.price * quantity)}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                disabled={isOutOfStock}
                onClick={() => handleAdd(false)}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed min-h-[48px]"
              >
                {addedFeedback ? (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Added to Cart</span>
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-4 h-4" />
                    <span>{isOutOfStock ? 'Out of Stock' : 'Add to Cart'}</span>
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isOutOfStock}
                onClick={() => handleAdd(true)}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#18181B] rounded-md transition-colors disabled:opacity-50 disabled:cursor-not-allowed min-h-[48px]"
              >
                <span>Buy Now</span>
              </button>
            </div>
          </div>

          {/* Simple Assurances */}
          <div className="pt-4 border-t border-[#E4E4E7] grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-[#52525B]">
            <div className="flex items-start gap-2.5">
              <Truck className="w-4 h-4 text-[#1E3A8A] shrink-0 mt-0.5" />
              <span>Free delivery on orders ₹499 and above (₹49 flat below).</span>
            </div>
            <div className="flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#1E3A8A] shrink-0 mt-0.5" />
              <span>Pay via Razorpay (UPI, Cards, Net Banking) or Cash on Delivery.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
