import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  Lock,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import type { PaymentMethod } from '../types';
import { formatINR } from '../lib/format';
import { EkagraLogo } from './EkagraLogo';

interface PaymentGatewayModalProps {
  open: boolean;
  amount: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  initialMethod: PaymentMethod;
  initialUpiId?: string;
  initialBank?: string;
  onSuccess: (result: {
    paymentId: string;
    method: PaymentMethod;
    channelLabel: string;
  }) => void;
  onFailed: (reason: string) => void;
  onClose: () => void;
}

type GatewayTab = 'upi' | 'card' | 'netbanking';
type GatewayStage = 'select' | 'authorize' | 'processing' | 'success';

const BANKS = [
  'HDFC Bank',
  'ICICI Bank',
  'State Bank of India',
  'Axis Bank',
  'Kotak Mahindra Bank',
  'Punjab National Bank',
];

const UPI_APPS: { id: PaymentMethod; label: string; handle: string }[] = [
  { id: 'Google Pay', label: 'Google Pay', handle: '@okicici' },
  { id: 'PhonePe', label: 'PhonePe', handle: '@ybl' },
  { id: 'Paytm', label: 'Paytm UPI', handle: '@paytm' },
  { id: 'UPI', label: 'BHIM / Any UPI', handle: '@upi' },
];

function detectCardNetwork(digits: string): 'Visa' | 'Mastercard' | 'RuPay' | 'Card' {
  if (digits.startsWith('4')) return 'Visa';
  if (/^(5[1-5]|2[2-7])/.test(digits)) return 'Mastercard';
  if (/^(60|65|81|82|508)/.test(digits)) return 'RuPay';
  return 'Card';
}

function formatCardNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(.{4})/g, '$1 ').trim();
}

function formatExpiry(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

export function PaymentGatewayModal({
  open,
  amount,
  customerName,
  customerEmail,
  customerPhone,
  initialMethod,
  initialUpiId = '',
  initialBank = BANKS[0],
  onSuccess,
  onFailed,
  onClose,
}: PaymentGatewayModalProps) {
  const resolveInitialTab = (): GatewayTab => {
    if (initialMethod === 'Card') return 'card';
    if (initialMethod === 'Net Banking') return 'netbanking';
    return 'upi';
  };

  const [tab, setTab] = useState<GatewayTab>(resolveInitialTab);
  const [stage, setStage] = useState<GatewayStage>('select');
  const [selectedUpiApp, setSelectedUpiApp] = useState<PaymentMethod>(
    initialMethod === 'Google Pay' || initialMethod === 'PhonePe' || initialMethod === 'Paytm'
      ? initialMethod
      : 'Google Pay',
  );
  const [upiId, setUpiId] = useState(initialUpiId || `${customerPhone || 'ekagra'}@okhdfcbank`);
  const [cardNumber, setCardNumber] = useState('');
  const [cardName, setCardName] = useState(customerName || '');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [selectedBank, setSelectedBank] = useState(initialBank || BANKS[0]);
  const [otp, setOtp] = useState('');
  const [countdown, setCountdown] = useState(180);
  const [formError, setFormError] = useState('');
  const [generatedPayId, setGeneratedPayId] = useState('');

  useEffect(() => {
    if (!open) return;
    setTab(resolveInitialTab());
    setStage('select');
    setFormError('');
    setOtp('');
    setCountdown(180);
    setCardName(customerName || '');
    if (initialUpiId) setUpiId(initialUpiId);
  }, [open, initialMethod, initialUpiId, customerName]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open || stage !== 'authorize') return;
    const timer = window.setInterval(() => {
      setCountdown((prev) => (prev > 1 ? prev - 1 : 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, stage]);

  if (!open) return null;

  const cardDigits = cardNumber.replace(/\D/g, '');
  const cardNetwork = detectCardNetwork(cardDigits);

  const handleProceedToAuthorize = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (tab === 'upi') {
      if (upiId.trim() && !upiId.includes('@')) {
        setFormError('Enter a valid UPI ID such as yourname@okhdfcbank or mobile@ybl.');
        return;
      }
      setStage('authorize');
      return;
    }

    if (tab === 'card') {
      if (cardDigits.length < 15) {
        setFormError('Please enter a valid 16-digit card number (or use "Fill Demo Card").');
        return;
      }
      if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(cardExpiry)) {
        setFormError('Enter a valid card expiry in MM/YY format.');
        return;
      }
      if (cardCvv.replace(/\D/g, '').length < 3) {
        setFormError('Enter a 3-digit CVV.');
        return;
      }
      if (!cardName.trim()) {
        setFormError('Enter the cardholder name.');
        return;
      }
      setStage('authorize');
      return;
    }

    setStage('authorize');
  };

  const completePayment = () => {
    if (tab !== 'upi' && otp.trim() && otp.trim().length < 6) {
      setFormError('Enter the 6-digit verification OTP (demo OTP: 123456).');
      return;
    }
    setFormError('');
    const paymentId = `pay_ekg_${Date.now().toString(36).toUpperCase()}`;
    setGeneratedPayId(paymentId);
    setStage('processing');

    const method: PaymentMethod =
      tab === 'card' ? 'Card' : tab === 'netbanking' ? 'Net Banking' : selectedUpiApp;
    const channelLabel =
      tab === 'card'
        ? `${cardNetwork} •••• ${cardDigits.slice(-4) || '4242'}`
        : tab === 'netbanking'
          ? `${selectedBank} Net Banking`
          : `${selectedUpiApp} (${upiId.trim() || 'Instant QR'})`;

    window.setTimeout(() => {
      setStage('success');
      window.setTimeout(() => {
        onSuccess({ paymentId, method, channelLabel });
      }, 950);
    }, 900);
  };

  const simulateFailure = () => {
    onFailed('Payment authorization was declined or cancelled at the bank gateway. Your cart is intact — please retry.');
  };

  const formatTimer = (sec: number) =>
    `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-label="Ekagra Payment Gateway"
    >
      <div className="bg-white border border-[#E4E4E7] rounded-xl w-full max-w-lg max-h-[92dvh] flex flex-col overflow-hidden shadow-2xl">
        {/* Gateway Merchant Header */}
        <div className="bg-[#18181B] text-white px-5 py-4 flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] text-zinc-300">
              <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="truncate">Ekagra Secure Checkout Gateway</span>
            </div>
            <div className="flex items-center gap-3 mt-1.5">
              <EkagraLogo variant="on-dark" className="h-8 w-auto" />
              <span className="font-mono text-base font-bold text-amber-300 tabular-nums">
                {formatINR(amount)}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={stage === 'processing' || stage === 'success'}
            aria-label="Close payment gateway"
            className="w-9 h-9 rounded-md text-zinc-300 hover:bg-zinc-800 hover:text-white inline-flex items-center justify-center disabled:opacity-40 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Customer Contact Strip */}
        <div className="px-5 py-2.5 bg-[#FAFAF9] border-b border-[#E4E4E7] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#52525B] shrink-0">
          <span className="truncate">
            <strong className="text-[#18181B]">{customerName}</strong> · +91 {customerPhone}
          </span>
          <span className="font-mono truncate">{customerEmail}</span>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {stage === 'select' && (
            <>
              {/* Payment Method Switcher */}
              <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#F4F4F5] rounded-lg">
                {[
                  { id: 'upi' as GatewayTab, label: 'UPI / QR', icon: Smartphone },
                  { id: 'card' as GatewayTab, label: 'Card', icon: CreditCard },
                  { id: 'netbanking' as GatewayTab, label: 'Net Banking', icon: Building2 },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setTab(item.id);
                        setFormError('');
                      }}
                      className={`py-2 px-2.5 text-xs font-semibold rounded-md inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                        tab === item.id
                          ? 'bg-white text-[#18181B] shadow-xs'
                          : 'text-[#52525B] hover:text-[#18181B]'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 text-[#1E3A8A]" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <form onSubmit={handleProceedToAuthorize} className="space-y-4">
                {tab === 'upi' && (
                  <div className="space-y-4">
                    {/* Scannable Visual UPI QR Block */}
                    <div className="p-4 bg-[#FAFAF9] border border-[#E4E4E7] rounded-lg flex flex-col sm:flex-row items-center gap-4">
                      <div className="w-28 h-28 bg-white p-2 border border-[#D4D4D8] rounded-md shrink-0 flex items-center justify-center">
                        <svg viewBox="0 0 100 100" className="w-full h-full text-[#18181B]" aria-label="UPI QR Code">
                          <rect x="4" y="4" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="5" />
                          <rect x="11" y="11" width="12" height="12" fill="currentColor" />
                          <rect x="70" y="4" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="5" />
                          <rect x="77" y="11" width="12" height="12" fill="currentColor" />
                          <rect x="4" y="70" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="5" />
                          <rect x="11" y="77" width="12" height="12" fill="currentColor" />
                          <rect x="38" y="8" width="8" height="8" fill="currentColor" />
                          <rect x="52" y="8" width="8" height="8" fill="currentColor" />
                          <rect x="44" y="20" width="12" height="8" fill="currentColor" />
                          <rect x="8" y="38" width="12" height="8" fill="currentColor" />
                          <rect x="28" y="40" width="8" height="14" fill="currentColor" />
                          <rect x="42" y="38" width="16" height="16" fill="#1E3A8A" />
                          <rect x="64" y="38" width="10" height="8" fill="currentColor" />
                          <rect x="80" y="40" width="12" height="10" fill="currentColor" />
                          <rect x="12" y="54" width="10" height="8" fill="currentColor" />
                          <rect x="38" y="60" width="12" height="8" fill="currentColor" />
                          <rect x="58" y="56" width="14" height="10" fill="currentColor" />
                          <rect x="78" y="58" width="14" height="8" fill="currentColor" />
                          <rect x="38" y="74" width="8" height="18" fill="currentColor" />
                          <rect x="52" y="74" width="14" height="8" fill="currentColor" />
                          <rect x="72" y="72" width="10" height="10" fill="currentColor" />
                          <rect x="56" y="86" width="18" height="8" fill="currentColor" />
                          <rect x="82" y="82" width="12" height="12" fill="currentColor" />
                        </svg>
                      </div>
                      <div className="space-y-1 text-center sm:text-left">
                        <div className="text-xs font-semibold text-[#18181B]">
                          Scan &amp; Pay {formatINR(amount)} with any UPI App
                        </div>
                        <p className="text-[11px] text-[#52525B] leading-relaxed">
                          Open Google Pay, PhonePe, Paytm, or BHIM to scan — or pick your UPI app
                          below to receive an instant collect request.
                        </p>
                        <div className="text-[11px] font-mono text-[#1E3A8A] pt-0.5">
                          ekagra.publishing@okhdfcbank
                        </div>
                      </div>
                    </div>

                    {/* UPI App Selector */}
                    <div>
                      <div className="text-xs font-semibold text-[#18181B] mb-2">Select UPI App</div>
                      <div className="grid grid-cols-2 gap-2">
                        {UPI_APPS.map((app) => (
                          <button
                            key={app.id}
                            type="button"
                            onClick={() => setSelectedUpiApp(app.id)}
                            className={`px-3 py-2.5 text-xs font-semibold rounded-md border text-left transition-colors ${
                              selectedUpiApp === app.id
                                ? 'border-[#1E3A8A] bg-[#1E3A8A]/5 text-[#18181B]'
                                : 'border-[#E4E4E7] text-[#52525B] hover:border-[#A1A1AA]'
                            }`}
                          >
                            {app.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#52525B] mb-1">
                        UPI ID / VPA
                      </label>
                      <input
                        type="text"
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="yourname@okhdfcbank"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md font-mono focus:outline-none focus:border-[#18181B]"
                      />
                    </div>
                  </div>
                )}

                {tab === 'card' && (
                  <div className="space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#18181B]">
                        Credit / Debit Card Details
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setCardNumber('4111 1111 1111 4242');
                          setCardExpiry('08/29');
                          setCardCvv('789');
                          setCardName(customerName || 'Aarav Sharma');
                          setFormError('');
                        }}
                        className="text-[11px] font-semibold text-[#1E3A8A] hover:underline"
                      >
                        Fill Test Card
                      </button>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#52525B] mb-1">
                        Card Number
                      </label>
                      <div className="relative">
                        <input
                          type="text"
                          inputMode="numeric"
                          value={cardNumber}
                          onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                          placeholder="4111 1111 1111 4242"
                          className="w-full px-3.5 py-2.5 pr-20 text-sm font-mono border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                        />
                        <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[11px] font-mono font-semibold text-[#1E3A8A]">
                          {cardDigits.length > 0 ? cardNetwork : 'RuPay/Visa'}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[#52525B] mb-1">
                          Expiry (MM/YY)
                        </label>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={cardExpiry}
                          onChange={(e) => setCardExpiry(formatExpiry(e.target.value))}
                          placeholder="08/29"
                          className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#52525B] mb-1">CVV</label>
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={4}
                          value={cardCvv}
                          onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, ''))}
                          placeholder="•••"
                          className="w-full px-3.5 py-2.5 text-sm font-mono border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#52525B] mb-1">
                        Name on Card
                      </label>
                      <input
                        type="text"
                        value={cardName}
                        onChange={(e) => setCardName(e.target.value)}
                        placeholder="Cardholder full name"
                        className="w-full px-3.5 py-2.5 text-sm border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                      />
                    </div>

                    <p className="text-[11px] text-[#71717A]">
                      Interactive frontend checkout gateway — test card data stays in your browser
                      and no real charge is made.
                    </p>
                  </div>
                )}

                {tab === 'netbanking' && (
                  <div className="space-y-3">
                    <div className="text-xs font-semibold text-[#18181B]">Choose Your Bank</div>
                    <div className="grid grid-cols-2 gap-2">
                      {BANKS.map((bank) => (
                        <button
                          key={bank}
                          type="button"
                          onClick={() => setSelectedBank(bank)}
                          className={`p-3 text-left text-xs font-semibold rounded-md border transition-colors ${
                            selectedBank === bank
                              ? 'border-[#1E3A8A] bg-[#1E3A8A]/5 text-[#18181B]'
                              : 'border-[#E4E4E7] text-[#52525B] hover:border-[#A1A1AA]'
                          }`}
                        >
                          {bank}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {formError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-md text-xs text-rose-700">
                    {formError}
                  </div>
                )}

                <button
                  type="submit"
                  className="w-full py-3.5 px-5 text-sm font-semibold text-white bg-[#1E3A8A] hover:bg-[#18181B] rounded-md transition-colors"
                >
                  Continue to Pay {formatINR(amount)}
                </button>
              </form>
            </>
          )}

          {stage === 'authorize' && (
            <div className="space-y-5">
              <div className="p-4 bg-[#FAFAF9] border border-[#E4E4E7] rounded-lg space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#18181B]">
                    {tab === 'upi'
                      ? `${selectedUpiApp} Collect Request`
                      : tab === 'card'
                        ? `${cardNetwork} 3D-Secure Bank OTP`
                        : `${selectedBank} Authorization`}
                  </span>
                  <span className="font-mono text-[#1E3A8A] tabular-nums">
                    Expires in {formatTimer(countdown)}
                  </span>
                </div>
                <p className="text-xs text-[#52525B] leading-relaxed">
                  {tab === 'upi'
                    ? `A payment request for ${formatINR(amount)} has been sent to ${upiId || selectedUpiApp}. Approve it below to complete your Ekagra order.`
                    : `Enter the 6-digit one-time password sent to +91 ${customerPhone || '98XXXXXX00'} to authorize ${formatINR(amount)}.`}
                </p>
              </div>

              {tab !== 'upi' && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor="gateway-otp" className="font-medium text-[#52525B]">
                      Enter 6-Digit Bank OTP
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setOtp('123456');
                        setFormError('');
                      }}
                      className="font-mono font-semibold text-[#1E3A8A] hover:underline"
                    >
                      Autofill Demo OTP (123456)
                    </button>
                  </div>
                  <input
                    id="gateway-otp"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otp}
                    onChange={(e) => setOtp(e.target.value.replace(/\D/g, ''))}
                    placeholder="123456"
                    className="w-full px-4 py-3 text-center text-lg tracking-[0.4em] font-mono border border-[#D4D4D8] rounded-md focus:outline-none focus:border-[#18181B]"
                  />
                </div>
              )}

              {formError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-md text-xs text-rose-700">
                  {formError}
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={completePayment}
                  className="w-full py-3.5 px-5 text-sm font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md transition-colors"
                >
                  {tab === 'upi'
                    ? `Approve Payment · ${formatINR(amount)}`
                    : `Verify OTP & Pay ${formatINR(amount)}`}
                </button>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setStage('select')}
                    className="py-2.5 px-3 text-xs font-semibold text-[#18181B] border border-[#D4D4D8] hover:border-[#18181B] rounded-md transition-colors"
                  >
                    Change Method
                  </button>
                  <button
                    type="button"
                    onClick={simulateFailure}
                    className="py-2.5 px-3 text-xs font-semibold text-rose-700 border border-rose-200 hover:bg-rose-50 rounded-md transition-colors inline-flex items-center justify-center gap-1.5"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Simulate Failure</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {stage === 'processing' && (
            <div className="py-12 text-center space-y-4">
              <div className="w-12 h-12 rounded-full border-2 border-[#E4E4E7] border-t-[#1E3A8A] animate-spin mx-auto" />
              <div>
                <h3 className="font-serif text-2xl font-semibold text-[#18181B]">
                  Verifying Payment...
                </h3>
                <p className="text-xs text-[#52525B] mt-1">
                  Confirming {formatINR(amount)} with your payment provider. Please do not close this window.
                </p>
              </div>
            </div>
          )}

          {stage === 'success' && (
            <div className="py-10 text-center space-y-3">
              <CheckCircle2 className="w-12 h-12 text-emerald-700 mx-auto" />
              <h3 className="font-serif text-2xl font-semibold text-[#18181B]">
                Payment Authorized
              </h3>
              <p className="text-xs font-mono text-[#52525B]">
                Ref: {generatedPayId} · {formatINR(amount)}
              </p>
              <p className="text-xs text-[#71717A]">Generating your order confirmation &amp; GST invoice...</p>
            </div>
          )}
        </div>

        {/* Footer Security Strip */}
        <div className="px-5 py-3 bg-[#FAFAF9] border-t border-[#E4E4E7] flex items-center justify-between text-[11px] text-[#71717A] shrink-0">
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#1E3A8A]" />
            256-bit TLS Encrypted Checkout
          </span>
          <span>UPI · RuPay · Visa · Mastercard</span>
        </div>
      </div>
    </div>
  );
}
