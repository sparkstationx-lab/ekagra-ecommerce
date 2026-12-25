import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, MessageCircle, Minus, Plus } from 'lucide-react';
import type { ShowcaseEditionItem } from './ProductEditionGallery';
import { EkagraLogo } from './EkagraLogo';
import { apiRequest } from '../lib/api';

const WHATSAPP_NUMBER = '918770636787';

interface PurchaseFormPageProps {
  edition: ShowcaseEditionItem | null;
  quantity: number;
  onBack: () => void;
}

export function PurchaseFormPage({ edition, quantity, onBack }: PurchaseFormPageProps) {
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');
  const [orderQuantity, setOrderQuantity] = useState<string>(String(Math.max(1, quantity)));
  const [error, setError] = useState<string | null>(null);
  const [submittedUrl, setSubmittedUrl] = useState<string | null>(null);

  useEffect(() => {
    setOrderQuantity(String(Math.max(1, quantity)));
  }, [quantity]);

  const parsedQuantity = Math.max(1, Math.min(500, Math.floor(Number(orderQuantity) || 1)));
  const productTitle = edition?.title ?? 'जनवरी 2027 · Radha Naam Edition';
  const unitPrice = edition?.price ?? 199;
  const totalAmount = unitPrice * parsedQuantity;

  const buildWhatsAppUrl = () => {
    const lines = [
      'Hello Ekagra, I have scanned the QR and would like to complete my purchase:',
      `Product: ${productTitle}`,
      `Quantity: ${parsedQuantity}`,
      `Total Amount: ₹${totalAmount}`,
      `Name: ${name.trim()}`,
      `Phone: ${phone.trim()}`,
      `Address: ${address.trim()}`,
    ];
    return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const qtyNum = Number(orderQuantity);
    if (!Number.isFinite(qtyNum) || qtyNum < 1) {
      setError('Please enter a valid quantity (at least 1).');
      return;
    }
    if (!name.trim()) {
      setError('Please enter your full name.');
      return;
    }
    if (!address.trim()) {
      setError('Please enter your delivery address.');
      return;
    }
    const cleanPhone = phone.replace(/[^0-9+]/g, '');
    if (cleanPhone.length < 10) {
      setError('Please enter a valid 10-digit phone number.');
      return;
    }

    // Record QR purchase inquiry server-side so Admin desk has full visibility
    apiRequest('/api/contact', {
      method: 'POST',
      body: {
        name: name.trim(),
        email: 'qr-order@ekagra.in',
        phone: cleanPhone,
        subject: 'QR Scan Purchase Request',
        message: `Product: ${productTitle} | Qty: ${parsedQuantity} | Total: ₹${totalAmount} | Address: ${address.trim()}`,
      },
    }).catch(() => {});

    const waUrl = buildWhatsAppUrl();
    setSubmittedUrl(waUrl);

    const link = document.createElement('a');
    link.href = waUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="max-w-[760px] mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-16">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-xs font-semibold text-[#52525B] hover:text-[#18181B] mb-8 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back to QR Code</span>
      </button>

      <div className="bg-white/95 backdrop-blur-md border border-[#E4E4E7] rounded-xl p-6 sm:p-10 shadow-xs">
        <div className="pb-6 border-b border-[#E4E4E7]">
          <EkagraLogo className="h-11 w-auto mb-3" />
          <p className="text-xs font-semibold text-[#1E3A8A] mb-1.5">Order Details</p>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[#18181B]">
            Delivery &amp; Contact Information
          </h1>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-[#52525B] bg-[#FAFAF9] border border-[#E4E4E7] rounded-md px-3.5 py-2.5">
            <span className="font-medium text-[#18181B] truncate">{productTitle}</span>
            <span className="font-mono font-bold text-[#18181B] tabular-nums shrink-0">
              Qty {parsedQuantity} · ₹{totalAmount}
            </span>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div>
            <label htmlFor="purchase-name" className="block text-xs font-semibold text-[#18181B] mb-1.5">
              Full Name *
            </label>
            <input
              id="purchase-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Enter your full name"
              className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-white border border-[#D4D4D8] rounded-md text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-[#18181B] min-h-[44px]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="purchase-phone" className="block text-xs font-semibold text-[#18181B] mb-1.5">
                Phone Number *
              </label>
              <input
                id="purchase-phone"
                type="tel"
                inputMode="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="e.g., 9876543210"
                className="w-full px-3.5 py-2.5 text-base sm:text-sm font-mono bg-white border border-[#D4D4D8] rounded-md text-[#18181B] placeholder:text-[#71717A] placeholder:font-sans focus:outline-none focus:border-[#18181B] min-h-[44px]"
              />
            </div>

            <div>
              <label htmlFor="purchase-quantity" className="block text-xs font-semibold text-[#18181B] mb-1.5">
                Quantity to Order *
              </label>
              <div className="flex items-center border border-[#D4D4D8] rounded-md bg-white overflow-hidden min-h-[44px]">
                <button
                  type="button"
                  onClick={() => setOrderQuantity(String(Math.max(1, parsedQuantity - 1)))}
                  aria-label="Decrease order quantity"
                  className="w-11 h-11 inline-flex items-center justify-center text-[#18181B] hover:bg-[#F4F4F5] shrink-0"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <input
                  id="purchase-quantity"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={500}
                  required
                  value={orderQuantity}
                  onChange={(e) => setOrderQuantity(e.target.value)}
                  className="w-full text-center text-base sm:text-sm font-mono font-semibold text-[#18181B] bg-transparent focus:outline-none tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => setOrderQuantity(String(Math.min(500, parsedQuantity + 1)))}
                  aria-label="Increase order quantity"
                  className="w-11 h-11 inline-flex items-center justify-center text-[#18181B] hover:bg-[#F4F4F5] shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="purchase-address" className="block text-xs font-semibold text-[#18181B] mb-1.5">
              Delivery Address *
            </label>
            <textarea
              id="purchase-address"
              rows={3}
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="House / Street, Landmark, City, State & PIN Code"
              className="w-full px-3.5 py-2.5 text-base sm:text-sm bg-white border border-[#D4D4D8] rounded-md text-[#18181B] placeholder:text-[#71717A] focus:outline-none focus:border-[#18181B]"
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            className="w-full h-12 inline-flex items-center justify-center gap-2 px-6 text-sm font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md transition-colors"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Continue purchase</span>
          </button>
        </form>

        {submittedUrl && (
          <div className="mt-6 p-4 rounded-lg bg-emerald-50 border border-emerald-200 space-y-3">
            <div className="flex items-start gap-2.5 text-xs text-emerald-900">
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
              <span>
                Your order details are ready for WhatsApp (+91 8770636787). If WhatsApp did not
                open automatically, tap the button below to send your details.
              </span>
            </div>
            <a
              href={submittedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full h-11 inline-flex items-center justify-center gap-2 px-4 text-xs font-semibold text-white bg-[#15803D] hover:bg-[#166534] rounded-md transition-colors"
            >
              <MessageCircle className="w-4 h-4" />
              <span>Send Order Details on WhatsApp</span>
            </a>
          </div>
        )}
      </div>
    </div>
  );
}
