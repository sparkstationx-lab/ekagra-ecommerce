import type { Product } from '../types';

export function formatINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function getDiscountPercent(price: number, compareAt: number): number {
  if (!compareAt || compareAt <= price) return 0;
  return Math.round(((compareAt - price) / compareAt) * 100);
}

export function formatDateIN(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export const INDIAN_STATES = [
  'Andhra Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Tamil Nadu',
  'Telangana',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

export const CANONICAL_SITE_URL = 'https://www.ekagra.shop';

export function updateSeoForPage(title: string, description: string, product?: Product | null): void {
  document.title = title;
  const pagePath =
    typeof window !== 'undefined' && window.location.pathname && window.location.pathname !== '/'
      ? window.location.pathname
      : '/';
  const canonicalUrl = `${CANONICAL_SITE_URL}${pagePath}`;

  const canonicalEl = document.querySelector('link[rel="canonical"]');
  if (canonicalEl) canonicalEl.setAttribute('href', canonicalUrl);
  const descEl = document.querySelector('meta[name="description"]');
  if (descEl) descEl.setAttribute('content', description);
  const ogUrl = document.querySelector('meta[property="og:url"]');
  if (ogUrl) ogUrl.setAttribute('content', canonicalUrl);
  const ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) ogTitle.setAttribute('content', title);
  const ogDesc = document.querySelector('meta[property="og:description"]');
  if (ogDesc) ogDesc.setAttribute('content', description);

  const ldScript = document.getElementById('kalendaria-ld-json');
  if (!ldScript) return;

  if (product) {
    ldScript.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      sku: product.sku,
      url: canonicalUrl,
      image: product.images[0] ? `${CANONICAL_SITE_URL}${product.images[0]}` : `${CANONICAL_SITE_URL}/assets/ekagra-logo.jpg`,
      description: product.description,
      brand: { '@type': 'Brand', name: 'Ekagra' },
      offers: {
        '@type': 'Offer',
        url: canonicalUrl,
        priceCurrency: 'INR',
        price: product.price,
        availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      },
    });
  } else {
    ldScript.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Store',
      name: 'Ekagra',
      url: `${CANONICAL_SITE_URL}/`,
      logo: `${CANONICAL_SITE_URL}/assets/ekagra-logo.jpg`,
      image: `${CANONICAL_SITE_URL}/assets/ekagra-logo.jpg`,
      description,
      currenciesAccepted: 'INR',
      paymentAccepted: 'Razorpay, Cash on Delivery',
      priceRange: '₹199–₹249',
    });
  }
}
