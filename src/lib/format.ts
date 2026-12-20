import type { Order, Product } from '../types';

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

export function updateSeoForPage(title: string, description: string, product?: Product | null): void {
  document.title = title;
  const descEl = document.querySelector('meta[name="description"]');
  if (descEl) descEl.setAttribute('content', description);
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
      description: product.description,
      brand: { '@type': 'Brand', name: 'Ekagra' },
      offers: {
        '@type': 'Offer',
        priceCurrency: 'INR',
        price: product.price,
        availability: product.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      },
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: product.rating,
        reviewCount: Math.max(1, product.reviewCount),
      },
    });
  } else {
    ldScript.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'Store',
      name: 'Ekagra',
      logo: '/assets/ekagra-logo.jpg',
      image: '/assets/ekagra-logo.jpg',
      description,
      currenciesAccepted: 'INR',
      priceRange: '₹199',
    });
  }
}

export function downloadOrderInvoiceHtml(order: Order): void {
  const escapeHtml = (s: string) =>
    s
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const rows = order.items
    .map(
      (item, idx) => `
      <tr>
        <td style="padding:10px 8px;border-bottom:1px solid #e4e4e7;">${idx + 1}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e4e4e7;">
          <strong>${escapeHtml(item.name)}</strong><br/>
          <span style="color:#52525b;font-size:12px;">${escapeHtml(item.selectedSize)} · ${escapeHtml(item.selectedPaper)} · ${escapeHtml(item.selectedDesign)}</span>
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #e4e4e7;text-align:center;">${item.quantity}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e4e4e7;text-align:right;">${formatINR(item.unitPrice)}</td>
        <td style="padding:10px 8px;border-bottom:1px solid #e4e4e7;text-align:right;">${formatINR(item.unitPrice * item.quantity)}</td>
      </tr>`,
    )
    .join('');

  const billing = order.billingAddress || order.shippingAddress;
  const gstRows =
    order.gstType === 'CGST+SGST'
      ? `
        <div style="display:flex;justify-content:space-between;padding:4px 0;color:#52525b;"><span>Taxable Value</span><span>${formatINR(order.taxableAmount ?? order.subtotal - order.discount)}</span></div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;color:#52525b;"><span>CGST (${((order.gstRate ?? 12) / 2).toFixed(1)}%)</span><span>${formatINR(order.cgstAmount ?? Math.floor(order.gstAmount / 2))}</span></div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;color:#52525b;"><span>SGST (${((order.gstRate ?? 12) / 2).toFixed(1)}%)</span><span>${formatINR(order.sgstAmount ?? order.gstAmount - Math.floor(order.gstAmount / 2))}</span></div>
      `
      : order.gstType === 'EXEMPT'
        ? `<div style="display:flex;justify-content:space-between;padding:4px 0;color:#52525b;"><span>GST</span><span>Exempt (0%)</span></div>`
        : `
          <div style="display:flex;justify-content:space-between;padding:4px 0;color:#52525b;"><span>Taxable Value</span><span>${formatINR(order.taxableAmount ?? order.subtotal - order.discount)}</span></div>
          <div style="display:flex;justify-content:space-between;padding:4px 0;color:#52525b;"><span>IGST (${(order.gstRate ?? 12).toFixed(1)}%)</span><span>${formatINR(order.igstAmount ?? order.gstAmount)}</span></div>
        `;

  const logoSrc = `${typeof window !== 'undefined' ? window.location.origin : ''}/assets/ekagra-logo.jpg`;
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Tax Invoice ${escapeHtml(order.orderNumber)} — Ekagra</title>
</head>
<body style="font-family:system-ui,-apple-system,sans-serif;color:#18181b;max-width:780px;margin:32px auto;padding:24px;border:1px solid #e4e4e7;">
  <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #18181b;padding-bottom:16px;margin-bottom:20px;">
    <div>
      <img src="${escapeHtml(logoSrc)}" alt="Ekagra" style="height:56px;width:auto;max-width:200px;object-fit:contain;display:block;margin-bottom:6px;" />
      <p style="margin:4px 0 0;font-size:12px;color:#52525b;">SIKANDAR KAMPOO, INDUSTRIAL AREA NEAR SAI VIHAR COLONY, GWALIOR, MADHYA PRADESH</p>
      <p style="margin:2px 0 0;font-size:12px;color:#52525b;">Phone: +91 8770636787 · ekagra530@gmail.com</p>
    </div>
    <div style="text-align:right;">
      <div style="font-size:18px;font-weight:700;">TAX INVOICE</div>
      <div style="font-size:13px;color:#52525b;margin-top:4px;">Order: ${escapeHtml(order.orderNumber)}</div>
      <div style="font-size:13px;color:#52525b;">Date: ${escapeHtml(formatDateIN(order.createdAt))}</div>
    </div>
  </div>
  <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;margin-bottom:24px;font-size:12px;">
    <div>
      <div style="font-weight:600;margin-bottom:4px;">Shipped To</div>
      <div>${escapeHtml(order.shippingAddress.fullName || order.customerName)}</div>
      <div>${escapeHtml(order.shippingAddress.line1)}${order.shippingAddress.line2 ? `, ${escapeHtml(order.shippingAddress.line2)}` : ''}</div>
      <div>${escapeHtml(order.shippingAddress.city)}, ${escapeHtml(order.shippingAddress.state)} – ${escapeHtml(order.shippingAddress.pinCode)}</div>
      <div>Phone: +91 ${escapeHtml(order.customerPhone)}</div>
    </div>
    <div>
      <div style="font-weight:600;margin-bottom:4px;">Billed To</div>
      <div>${escapeHtml(billing.fullName || order.customerName)}</div>
      <div>${escapeHtml(billing.line1)}${billing.line2 ? `, ${escapeHtml(billing.line2)}` : ''}</div>
      <div>${escapeHtml(billing.city)}, ${escapeHtml(billing.state)} – ${escapeHtml(billing.pinCode)}</div>
      ${order.customerGstin ? `<div>GSTIN: ${escapeHtml(order.customerGstin)}</div>` : ''}
    </div>
    <div style="text-align:right;">
      <div style="font-weight:600;margin-bottom:4px;">Payment & Dispatch</div>
      <div>Method: ${escapeHtml(order.paymentMethod)}</div>
      <div>Status: ${escapeHtml(order.paymentStatus)}</div>
      <div>Ref: ${escapeHtml(order.paymentReference)}</div>
      ${order.shippingMethodName ? `<div>Shipping: ${escapeHtml(order.shippingMethodName)}</div>` : ''}
    </div>
  </div>
  <table style="width:100%;border-collapse:collapse;font-size:13px;margin-bottom:20px;">
    <thead>
      <tr style="background:#f4f4f5;text-align:left;">
        <th style="padding:10px 8px;">#</th>
        <th style="padding:10px 8px;">Item Description (HSN 4910)</th>
        <th style="padding:10px 8px;text-align:center;">Qty</th>
        <th style="padding:10px 8px;text-align:right;">Rate</th>
        <th style="padding:10px 8px;text-align:right;">Amount</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>
  <div style="margin-left:auto;width:320px;font-size:13px;">
    <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Subtotal</span><span>${formatINR(order.subtotal)}</span></div>
    ${order.discount > 0 ? `<div style="display:flex;justify-content:space-between;padding:4px 0;color:#15803d;"><span>Discount (${escapeHtml(order.couponCode || '')})</span><span>−${formatINR(order.discount)}</span></div>` : ''}
    ${gstRows}
    <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Shipping${order.shippingZoneName ? ` (${escapeHtml(order.shippingZoneName)})` : ''}</span><span>${order.shippingFee === 0 ? 'Free' : formatINR(order.shippingFee)}</span></div>
    ${order.codFee > 0 ? `<div style="display:flex;justify-content:space-between;padding:4px 0;"><span>COD Convenience Fee</span><span>${formatINR(order.codFee)}</span></div>` : ''}
    ${order.refundAmount && order.refundAmount > 0 ? `<div style="display:flex;justify-content:space-between;padding:4px 0;color:#b91c1c;"><span>Refunded</span><span>−${formatINR(order.refundAmount)}</span></div>` : ''}
    <div style="display:flex;justify-content:space-between;padding:10px 0;margin-top:6px;border-top:2px solid #18181b;font-weight:700;font-size:16px;"><span>Total Payable</span><span>${formatINR(order.totalAmount)}</span></div>
  </div>
  <p style="margin-top:28px;font-size:11px;color:#71717a;border-top:1px solid #e4e4e7;padding-top:12px;">Computer-generated GST tax invoice. Thank you for choosing Ekagra.</p>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Ekagra-Invoice-${order.orderNumber}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
