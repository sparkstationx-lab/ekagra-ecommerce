import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Heart,
  Minus,
  Plus,
  ShieldCheck,
  Star,
  Truck,
} from 'lucide-react';
import type { Product, Review } from '../types';
import { formatDateIN, formatINR, getDiscountPercent, updateSeoForPage } from '../lib/format';
import { apiRequest } from '../lib/api';
import { CalendarVisual } from './CalendarVisual';

interface ProductDetailViewProps {
  product: Product;
  relatedProducts: Product[];
  isWished: boolean;
  userName?: string;
  authToken?: string | null;
  onBack: () => void;
  onSelectProduct: (p: Product) => void;
  onAddToCart: (opts: {
    product: Product;
    quantity: number;
    selectedSize: string;
    selectedPaper: string;
    selectedDesign: string;
  }) => void;
  onBuyNow: (opts: {
    product: Product;
    quantity: number;
    selectedSize: string;
    selectedPaper: string;
    selectedDesign: string;
  }) => void;
  onToggleWishlist: (productId: string) => void;
  onProductUpdated: (updated: Product) => void;
}

export function ProductDetailView({
  product,
  relatedProducts,
  isWished,
  userName,
  authToken,
  onBack,
  onSelectProduct,
  onAddToCart,
  onBuyNow,
  onToggleWishlist,
  onProductUpdated,
}: ProductDetailViewProps) {
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [selectedSize, setSelectedSize] = useState(product.sizes[0] || product.dimensions);
  const [selectedPaper, setSelectedPaper] = useState(product.paperQualities[0] || '300 GSM Archival Matte');
  const [selectedDesign, setSelectedDesign] = useState(product.designs[0]?.name || 'Standard');
  const [quantity, setQuantity] = useState(1);

  const [pinCode, setPinCode] = useState('');
  const [pinEstimate, setPinEstimate] = useState<{
    estimatedRange: string;
    zone: string;
    codAvailable: boolean;
  } | null>(null);
  const [pinError, setPinError] = useState('');

  const [reviews, setReviews] = useState<Review[]>([]);
  const [loadingReviews, setLoadingReviews] = useState(true);
  const [revName, setRevName] = useState(userName || '');
  const [revCity, setRevCity] = useState('');
  const [revRating, setRevRating] = useState(5);
  const [revTitle, setRevTitle] = useState('');
  const [revComment, setRevComment] = useState('');
  const [revSubmitting, setRevSubmitting] = useState(false);
  const [revMessage, setRevMessage] = useState<string | null>(null);

  useEffect(() => {
    setSelectedImageIdx(0);
    setSelectedSize(product.sizes[0] || product.dimensions);
    setSelectedPaper(product.paperQualities[0] || '300 GSM Archival Matte');
    setSelectedDesign(product.designs[0]?.name || 'Standard');
    setQuantity(1);
    updateSeoForPage(
      `${product.name} — Ekagra`,
      `${product.shortDescription} Buy online in India for ${formatINR(product.price)}.`,
      product,
    );

    let active = true;
    setLoadingReviews(true);
    apiRequest<{ product: Product; reviews: Review[] }>(`/api/products/${product.id}`)
      .then((data) => {
        if (active) setReviews(data.reviews);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingReviews(false);
      });
    return () => {
      active = false;
    };
  }, [product]);

  const savedPct = getDiscountPercent(product.price, product.compareAtPrice);
  const defaultDeliveryDate = (() => {
    const d1 = new Date(Date.now() + product.deliveryDaysMin * 86400000);
    const d2 = new Date(Date.now() + product.deliveryDaysMax * 86400000);
    const fmt = (d: Date) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    return `${fmt(d1)} – ${fmt(d2)}`;
  })();

  const handleCheckPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError('');
    setPinEstimate(null);
    try {
      const res = await apiRequest<{ estimatedRange: string; zone: string; codAvailable: boolean }>(
        `/api/shipping/estimate?pin=${encodeURIComponent(pinCode.trim())}`,
      );
      setPinEstimate(res);
    } catch (err) {
      setPinError(err instanceof Error ? err.message : 'Unable to check PIN code.');
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRevMessage(null);
    setRevSubmitting(true);
    try {
      const res = await apiRequest<{ review: Review; product: Product }>(
        `/api/products/${product.id}/reviews`,
        {
          method: 'POST',
          token: authToken,
          body: {
            userName: revName,
            userCity: revCity,
            rating: revRating,
            title: revTitle,
            comment: revComment,
          },
        },
      );
      setReviews((prev) => [res.review, ...prev]);
      onProductUpdated(res.product);
      setRevTitle('');
      setRevComment('');
      setRevMessage('Thank you! Your review has been published.');
    } catch (err) {
      setRevMessage(err instanceof Error ? err.message : 'Unable to submit review.');
    } finally {
      setRevSubmitting(false);
    }
  };

  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-xs font-semibold text-[#52525B] hover:text-[#18181B] mb-8 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to Collections</span>
      </button>

      {/* Contiguous 2-Column Product Detail Module */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
        {/* Left: High-res Gallery & Specifications */}
        <div className="lg:col-span-7 space-y-5">
          <div className="aspect-[4/3] rounded-lg overflow-hidden bg-[#EFEFF1] border border-[#E4E4E7]">
            <CalendarVisual
              imageUrl={product.images[selectedImageIdx]}
              artworkVariant={product.artworkVariant}
              alt={product.name}
            />
          </div>

          {product.images.length > 1 && (
            <div className="flex gap-3">
              {product.images.map((img, idx) => (
                <button
                  key={img + idx}
                  type="button"
                  onClick={() => setSelectedImageIdx(idx)}
                  className={`w-24 aspect-[4/3] rounded-md overflow-hidden border-2 transition-colors ${
                    selectedImageIdx === idx ? 'border-[#18181B]' : 'border-transparent opacity-75 hover:opacity-100'
                  }`}
                >
                  <CalendarVisual imageUrl={img} alt={`${product.name} view ${idx + 1}`} />
                </button>
              ))}
            </div>
          )}

          {/* Print Specifications Table */}
          <div className="bg-white border border-[#E4E4E7] rounded-lg p-6">
            <h2 className="font-serif text-2xl font-semibold text-[#18181B] mb-4">
              Edition Specifications
            </h2>
            <p className="text-sm text-[#52525B] leading-relaxed mb-6">{product.description}</p>

            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-5 border-t border-[#E4E4E7] text-xs">
              <div>
                <dt className="text-[#71717A]">Dimensions</dt>
                <dd className="font-semibold text-[#18181B] mt-1">{product.dimensions}</dd>
              </div>
              <div>
                <dt className="text-[#71717A]">Pages</dt>
                <dd className="font-mono font-semibold text-[#18181B] mt-1">{product.pageCount} Leaves</dd>
              </div>
              <div>
                <dt className="text-[#71717A]">SKU</dt>
                <dd className="font-mono font-semibold text-[#18181B] mt-1">{product.sku}</dd>
              </div>
              <div>
                <dt className="text-[#71717A]">Availability</dt>
                <dd className="font-semibold text-[#18181B] mt-1">
                  {product.stock > 0 ? `In Stock (${product.stock})` : 'Out of Stock'}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* Right: Sticky Purchase Module */}
        <div className="lg:col-span-5 lg:sticky lg:top-24 bg-white border border-[#E4E4E7] rounded-lg p-6 sm:p-7 space-y-6">
          <div>
            <div className="flex items-center justify-between gap-2 text-xs text-[#71717A]">
              <span>{product.categoryName}</span>
              <span className="inline-flex items-center gap-1 font-mono text-[#18181B]">
                <Star className="w-3.5 h-3.5 fill-[#926C15] text-[#926C15]" />
                {product.rating.toFixed(1)} ({product.reviewCount} reviews)
              </span>
            </div>
            <h1 className="font-serif text-3xl font-semibold text-[#18181B] mt-2 leading-tight">
              {product.name}
            </h1>

            <div className="mt-4 flex items-baseline gap-3 font-mono tabular-nums">
              <span className="text-2xl font-semibold text-[#18181B]">{formatINR(product.price)}</span>
              {savedPct > 0 && (
                <>
                  <span className="text-sm text-[#71717A] line-through">
                    {formatINR(product.compareAtPrice)}
                  </span>
                  <span className="text-xs font-semibold text-[#1E3A8A]">Save {savedPct}%</span>
                </>
              )}
            </div>
            <p className="text-xs text-[#71717A] mt-1">Inclusive of 12% GST · Free shipping above ₹999</p>
          </div>

          {/* Size Selector */}
          <div>
            <div className="text-xs font-semibold text-[#18181B] mb-2">Calendar Size</div>
            <div className="flex flex-wrap gap-2">
              {product.sizes.map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setSelectedSize(sz)}
                  className={`px-3 py-2 text-xs font-medium rounded-md border transition-colors ${
                    selectedSize === sz
                      ? 'border-[#18181B] bg-[#18181B] text-white'
                      : 'border-[#D4D4D8] bg-white text-[#18181B] hover:border-[#18181B]'
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          {/* Paper Quality Selector */}
          <div>
            <div className="text-xs font-semibold text-[#18181B] mb-2">Paper Quality</div>
            <div className="flex flex-wrap gap-2">
              {product.paperQualities.map((pq) => (
                <button
                  key={pq}
                  type="button"
                  onClick={() => setSelectedPaper(pq)}
                  className={`px-3 py-2 text-xs font-medium rounded-md border transition-colors ${
                    selectedPaper === pq
                      ? 'border-[#1E3A8A] bg-[#1E3A8A]/5 text-[#1E3A8A]'
                      : 'border-[#D4D4D8] bg-white text-[#52525B] hover:border-[#18181B]'
                  }`}
                >
                  {pq}
                </button>
              ))}
            </div>
          </div>

          {/* Design & Color Swatches */}
          <div>
            <div className="text-xs font-semibold text-[#18181B] mb-2">
              Design Finish: <span className="font-normal text-[#52525B]">{selectedDesign}</span>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {product.designs.map((d) => (
                <button
                  key={d.name}
                  type="button"
                  onClick={() => setSelectedDesign(d.name)}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs rounded-md border transition-colors ${
                    selectedDesign === d.name
                      ? 'border-[#18181B] text-[#18181B] font-semibold'
                      : 'border-[#E4E4E7] text-[#52525B] hover:border-[#A1A1AA]'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                    style={{ backgroundColor: d.hex }}
                  />
                  <span>{d.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Quantity & Actions */}
          <div className="pt-2 space-y-3">
            <div className="flex items-center gap-3">
              <div className="inline-flex items-center border border-[#D4D4D8] rounded-md">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="w-10 h-11 inline-flex items-center justify-center text-[#18181B] hover:bg-[#F4F4F5]"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="w-10 text-center font-mono text-sm font-semibold tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(product.stock || 20, q + 1))}
                  aria-label="Increase quantity"
                  className="w-10 h-11 inline-flex items-center justify-center text-[#18181B] hover:bg-[#F4F4F5]"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                disabled={product.stock === 0}
                onClick={() =>
                  onAddToCart({ product, quantity, selectedSize, selectedPaper, selectedDesign })
                }
                className="flex-1 h-11 px-5 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors disabled:opacity-50"
              >
                {product.stock > 0 ? 'Add to Cart' : 'Out of Stock'}
              </button>

              <button
                type="button"
                onClick={() => onToggleWishlist(product.id)}
                aria-label={isWished ? 'Remove from wishlist' : 'Save to wishlist'}
                className="w-11 h-11 inline-flex items-center justify-center border border-[#D4D4D8] hover:border-[#18181B] rounded-md transition-colors"
              >
                <Heart className={`w-4 h-4 ${isWished ? 'fill-[#1E3A8A] text-[#1E3A8A]' : 'text-[#18181B]'}`} />
              </button>
            </div>

            <button
              type="button"
              disabled={product.stock === 0}
              onClick={() =>
                onBuyNow({ product, quantity, selectedSize, selectedPaper, selectedDesign })
              }
              className="w-full h-11 text-sm font-semibold text-[#1E3A8A] bg-[#1E3A8A]/8 hover:bg-[#1E3A8A] hover:text-white border border-[#1E3A8A]/25 rounded-md transition-colors disabled:opacity-50"
            >
              Buy Now
            </button>
          </div>

          {/* PIN Code Delivery Estimator */}
          <div className="pt-5 border-t border-[#E4E4E7] space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#18181B]">
              <Truck className="w-4 h-4 text-[#1E3A8A]" />
              <span>Estimated Delivery: {pinEstimate ? pinEstimate.estimatedRange : defaultDeliveryDate}</span>
            </div>
            <form onSubmit={handleCheckPin} className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value.replace(/[^0-9]/g, ''))}
                placeholder="Enter 6-digit Indian PIN code"
                className="flex-1 px-3 py-2 text-xs border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B] font-mono"
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold bg-[#F4F4F5] hover:bg-[#18181B] hover:text-white text-[#18181B] rounded-md transition-colors"
              >
                Check
              </button>
            </form>
            {pinEstimate && (
              <p className="text-xs text-emerald-700 flex items-center gap-1.5">
                <Check className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {pinEstimate.zone} · Delivery by {pinEstimate.estimatedRange} · COD Available
                </span>
              </p>
            )}
            {pinError && <p className="text-xs text-rose-600">{pinError}</p>}

            <div className="flex items-center gap-2 text-xs text-[#52525B] pt-1">
              <ShieldCheck className="w-4 h-4 text-[#52525B] shrink-0" />
              <span>Ships in crush-proof archival flat mailers · 7-day damage replacement guarantee</span>
            </div>
          </div>
        </div>
      </div>

      {/* Customer Ratings & Reviews */}
      <section className="mt-16 pt-12 border-t border-[#E4E4E7]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-7 space-y-5">
            <div>
              <h2 className="font-serif text-3xl font-semibold text-[#18181B]">
                Customer Ratings & Reviews
              </h2>
              <p className="text-sm text-[#52525B] mt-1 font-mono tabular-nums">
                {product.rating.toFixed(1)} out of 5 · {reviews.length} published review{reviews.length === 1 ? '' : 's'}
              </p>
            </div>

            {loadingReviews ? (
              <p className="text-sm text-[#71717A]">Loading reviews...</p>
            ) : reviews.length === 0 ? (
              <div className="p-6 bg-white border border-[#E4E4E7] rounded-lg text-sm text-[#52525B]">
                No reviews yet for this edition. Be the first to share your impression.
              </div>
            ) : (
              <div className="space-y-4">
                {reviews.map((rev) => (
                  <div key={rev.id} className="p-5 bg-white border border-[#E4E4E7] rounded-lg">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        {Array.from({ length: rev.rating }).map((_, idx) => (
                          <Star key={idx} className="w-3.5 h-3.5 fill-[#926C15] text-[#926C15]" />
                        ))}
                      </div>
                      <span className="text-xs text-[#71717A]">{formatDateIN(rev.createdAt)}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-[#18181B] mt-2">{rev.title}</h3>
                    <p className="text-sm text-[#52525B] mt-1.5 leading-relaxed">{rev.comment}</p>
                    <p className="text-xs text-[#71717A] mt-3">
                      {rev.userName}
                      {rev.userCity ? ` · ${rev.userCity}` : ''}
                      {rev.verifiedPurchase ? ' · Verified Purchase' : ''}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Write a Review Form */}
          <div className="lg:col-span-5">
            <form
              onSubmit={handleReviewSubmit}
              className="bg-white border border-[#E4E4E7] rounded-lg p-6 space-y-4"
            >
              <h3 className="font-serif text-2xl font-semibold text-[#18181B]">Write a Review</h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">Your Name *</label>
                  <input
                    type="text"
                    required
                    value={revName}
                    onChange={(e) => setRevName(e.target.value)}
                    placeholder="e.g., Aarav Sharma"
                    className="w-full px-3 py-2 text-sm border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#52525B] mb-1">City</label>
                  <input
                    type="text"
                    value={revCity}
                    onChange={(e) => setRevCity(e.target.value)}
                    placeholder="e.g., Bengaluru"
                    className="w-full px-3 py-2 text-sm border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1.5">Rating</label>
                <div className="flex items-center gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setRevRating(star)}
                      className="p-1"
                      aria-label={`Rate ${star} star${star > 1 ? 's' : ''}`}
                    >
                      <Star
                        className={`w-5 h-5 ${
                          star <= revRating ? 'fill-[#926C15] text-[#926C15]' : 'text-[#D4D4D8]'
                        }`}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">Headline</label>
                <input
                  type="text"
                  value={revTitle}
                  onChange={(e) => setRevTitle(e.target.value)}
                  placeholder="Summary of your experience"
                  className="w-full px-3 py-2 text-sm border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#52525B] mb-1">Review *</label>
                <textarea
                  rows={3}
                  required
                  value={revComment}
                  onChange={(e) => setRevComment(e.target.value)}
                  placeholder="How is the paper stock, print sharpness, and binding?"
                  className="w-full px-3 py-2 text-sm border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                />
              </div>

              <button
                type="submit"
                disabled={revSubmitting}
                className="w-full py-2.5 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors disabled:opacity-60"
              >
                {revSubmitting ? 'Submitting...' : 'Publish Review'}
              </button>
              {revMessage && <p className="text-xs text-[#1E3A8A]">{revMessage}</p>}
            </form>
          </div>
        </div>
      </section>

      {/* Related Calendars */}
      {relatedProducts.length > 0 && (
        <section className="mt-16 pt-12 border-t border-[#E4E4E7]">
          <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[#18181B] mb-6">
            You May Also Appreciate
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            {relatedProducts.slice(0, 4).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectProduct(item)}
                className="group text-left bg-white border border-[#E4E4E7] rounded-lg overflow-hidden hover:border-[#18181B] transition-colors"
              >
                <div className="aspect-[4/3] bg-[#EFEFF1] overflow-hidden">
                  <CalendarVisual
                    imageUrl={item.images[0]}
                    artworkVariant={item.artworkVariant}
                    alt={item.name}
                    className="transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                </div>
                <div className="p-4">
                  <div className="text-xs text-[#71717A] truncate">{item.categoryName}</div>
                  <div className="text-sm font-semibold text-[#18181B] mt-1 line-clamp-1 group-hover:text-[#1E3A8A]">
                    {item.name}
                  </div>
                  <div className="font-mono text-sm font-semibold text-[#18181B] mt-2 tabular-nums">
                    {formatINR(item.price)}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
