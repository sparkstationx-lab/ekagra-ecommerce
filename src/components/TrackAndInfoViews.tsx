import { useEffect, useState } from 'react';
import { Send } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { EkagraLogo } from './EkagraLogo';

const FAQS = [
  {
    q: 'What paper quality does Ekagra print on?',
    a: 'All print editions are printed on acid-free 250–350 GSM archival matte, silk satin, or textured cotton stocks sourced from FSC-certified mills so ink never bleeds through.',
  },
  {
    q: 'How long does delivery take across India?',
    a: 'Orders dispatch from our Gwalior studio and arrive across India in 5–10 days.',
  },
  {
    q: 'Which Indian payment methods are accepted?',
    a: 'We accept UPI, Google Pay, PhonePe, Paytm, Visa/Mastercard/RuPay Debit & Credit Cards, Net Banking across 40+ Indian banks, and Cash on Delivery (COD).',
  },
  {
    q: 'What if an order arrives bent or damaged during courier transit?',
    a: 'We ship in rigid double-wall archival mailers, and if transit damage ever occurs, share a photo within 7 days of delivery via WhatsApp or email for a free priority replacement.',
  },
];

export function InfoCenterView({ initialTab = 'faq' }: { initialTab?: string }) {
  const [tab, setTab] = useState(initialTab);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [subject, setSubject] = useState('General Product Inquiry');
  const [message, setMessage] = useState('');
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus(null);
    setSending(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/contact', {
        method: 'POST',
        body: { name, email, phone, subject, message },
      });
      setStatus({ ok: true, text: res.message });
      setName('');
      setEmail('');
      setPhone('');
      setMessage('');
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : 'Unable to send message.' });
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
      <div className="flex flex-wrap gap-2 pb-6 border-b border-[#E4E4E7]">
        {[
          { id: 'faq', label: 'FAQ' },
          { id: 'contact', label: 'Contact Studio' },
          { id: 'shipping', label: 'Shipping & Returns' },
          { id: 'privacy', label: 'Privacy & Terms' },
        ].map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors ${
              tab === item.id
                ? 'bg-[#18181B] text-white'
                : 'bg-white border border-[#E4E4E7] text-[#52525B] hover:text-[#18181B]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === 'faq' && (
        <div className="pt-8 space-y-4">
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#18181B] mb-6">
            Frequently Asked Questions
          </h1>
          {FAQS.map((item) => (
            <div key={item.q} className="bg-white border border-[#E4E4E7] rounded-lg p-6">
              <h2 className="text-sm font-semibold text-[#18181B]">{item.q}</h2>
              <p className="text-sm text-[#52525B] mt-2 leading-relaxed">{item.a}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'contact' && (
        <div className="pt-8 grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-5 space-y-4">
            <EkagraLogo className="h-12 w-auto" />
            <h1 className="font-serif text-3xl font-semibold text-[#18181B]">Contact Our Studio</h1>
            <p className="text-sm text-[#52525B] leading-relaxed">
              Have a question about our 2027 print editions, paper stock, or delivery timeline?
              Write directly to our Gwalior studio team.
            </p>
            <div className="text-xs text-[#52525B] space-y-1.5 pt-2">
              <p><strong className="text-[#18181B]">Address:</strong> SIKANDAR KAMPOO, INDUSTRIAL AREA NEAR SAI VIHAR COLONY, GWALIOR</p>
              <p><strong className="text-[#18181B]">Email:</strong> ekagra530@gmail.com</p>
              <p><strong className="text-[#18181B]">Phone:</strong> +91 8770636787</p>
            </div>
          </div>

          <form
            onSubmit={handleContactSubmit}
            className="md:col-span-7 bg-white border border-[#E4E4E7] rounded-lg p-6 space-y-4"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#52525B] mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3 py-2 text-base sm:text-sm border border-[#D4D4D8] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs text-[#52525B] mb-1">Email *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 text-base sm:text-sm border border-[#D4D4D8] rounded-md"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#52525B] mb-1">Phone</label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91"
                  className="w-full px-3 py-2 text-base sm:text-sm border border-[#D4D4D8] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs text-[#52525B] mb-1">Topic</label>
                <select
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full px-3 py-2 text-base sm:text-sm border border-[#D4D4D8] rounded-md bg-white"
                >
                  <option>General Product Inquiry</option>
                  <option>Order Support</option>
                  <option>Studio & Press Inquiry</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs text-[#52525B] mb-1">Message *</label>
              <textarea
                rows={4}
                required
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Tell us about your order, quantity, or timeline..."
                className="w-full px-3 py-2 text-base sm:text-sm border border-[#D4D4D8] rounded-md"
              />
            </div>
            <button
              type="submit"
              disabled={sending}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md min-h-[44px]"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{sending ? 'Sending...' : 'Send Inquiry'}</span>
            </button>
            {status && (
              <p className={`text-xs ${status.ok ? 'text-emerald-700' : 'text-rose-600'}`}>
                {status.text}
              </p>
            )}
          </form>
        </div>
      )}

      {tab === 'shipping' && (
        <div className="pt-8 bg-white border border-[#E4E4E7] rounded-lg p-7 space-y-5 text-sm text-[#52525B] leading-relaxed">
          <h1 className="font-serif text-3xl font-semibold text-[#18181B]">Shipping & Return Policy</h1>
          <p>
            <strong className="text-[#18181B]">Pan-India Dispatch:</strong> Orders above ₹999 ship free
            via BlueDart Air or Delhivery Express. Orders below ₹999 carry a flat ₹79 shipping fee.
            Cash on Delivery is available across 18,500+ Indian PIN codes for an additional ₹49 carrier
            handling fee.
          </p>
          <p>
            <strong className="text-[#18181B]">7-Day Return & Replacement Guarantee:</strong> Standard
            unopened editions may be returned within 7 days of delivery for a full refund or store
            credit, and any edition affected by printing defects or transit damage is eligible for
            immediate free replacement.
          </p>
        </div>
      )}

      {tab === 'privacy' && (
        <div className="pt-8 bg-white border border-[#E4E4E7] rounded-lg p-7 space-y-5 text-sm text-[#52525B] leading-relaxed">
          <h1 className="font-serif text-3xl font-semibold text-[#18181B]">Privacy Policy & Terms</h1>
          <p>
            <strong className="text-[#18181B]">Customer Data Protection:</strong> Any artwork or
            details shared for your print order are used solely to fulfill your purchase and are
            never shared with third parties.
          </p>
          <p>
            <strong className="text-[#18181B]">Payment Security:</strong> Ekagra never stores debit
            or credit card numbers, CVV codes, or net-banking credentials. Online transactions are
            authorized through PCI-DSS certified payment providers using cryptographic signature
            verification.
          </p>
          <p>
            <strong className="text-[#18181B]">Terms of Sale:</strong> All catalog prices are listed in
            Indian Rupees (INR) inclusive of applicable 12% GST on printed calendar editions (HSN 4910).
          </p>
        </div>
      )}
    </div>
  );
}
