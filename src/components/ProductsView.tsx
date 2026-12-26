import type { Product } from '../types';
import { ProductEditionGallery, type ShowcaseEditionItem } from './ProductEditionGallery';

interface ProductsViewProps {
  products: Product[];
  onSelectProduct: (product: Product) => void;
  onAddEditionToCart: (edition: ShowcaseEditionItem, quantity: number, buyNow?: boolean) => void;
}

export function ProductsView({
  products,
  onSelectProduct,
  onAddEditionToCart,
}: ProductsViewProps) {
  return (
    <div className="max-w-[1320px] mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-14">
      <div className="pb-8 border-b border-[#E4E4E7]">
        <p className="text-xs font-medium text-[#1E3A8A] mb-2">
          Ekagra 2027 Collection · Wall &amp; Spiral Desk Editions
        </p>
        <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B]">
          जनवरी 2027 · Radha Naam Calendars
        </h1>
        <p className="mt-2 text-sm text-[#52525B] max-w-xl">
          नाम ही जीवन है, नाम ही आधार है — choose our 14-page Wall Calendar or Spiral Desk Tent
          Calendar with direct guest checkout across India.
        </p>
      </div>

      <div className="pt-8">
        <ProductEditionGallery
          products={products}
          onSelectProduct={onSelectProduct}
          onAddEditionToCart={onAddEditionToCart}
        />
      </div>
    </div>
  );
}
