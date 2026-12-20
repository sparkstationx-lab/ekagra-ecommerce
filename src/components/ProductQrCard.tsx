import { useState } from 'react';
import { Maximize2, Phone, QrCode, X } from 'lucide-react';
import logoGpay from '../../1.jpg';
import logoPhonePe from '../../2.jpg';
import logoPaytmUpi from '../../3.jpg';
import logoUpiApp from '../../4.jpg';
import logoPaytm from '../../5.jpg';
import { EkagraLogo } from './EkagraLogo';

const QR_IMAGE_SRC = '/assets/aistudio/Screenshot__21__da3170cb.png';

interface ProductQrCardProps {
  compact?: boolean;
  showPaymentLogos?: boolean;
}

export function ProductQrCard({ compact = false, showPaymentLogos = false }: ProductQrCardProps) {
  const [expanded, setExpanded] = useState(false);

  const paymentLogosStrip = showPaymentLogos ? (
    <div className="w-full max-w-[280px] pt-2 flex flex-col items-center gap-2.5">
      <span className="text-[11px] font-medium uppercase tracking-wider text-[#71717A]">
        Accepted Payment Apps
      </span>
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        <img
          src={logoGpay}
          alt="Google Pay"
          className="h-9 w-9 object-contain rounded-md border border-[#E4E4E7] bg-white p-1"
        />
        <img
          src={logoPhonePe}
          alt="PhonePe"
          className="h-9 w-9 object-contain rounded-md border border-[#E4E4E7] bg-white p-1"
        />
        <img
          src={logoUpiApp}
          alt="UPI App"
          className="h-9 w-9 object-contain rounded-md border border-[#E4E4E7] bg-white p-1"
        />
        <img
          src={logoPaytm}
          alt="Paytm"
          className="h-9 w-9 object-contain rounded-md border border-[#E4E4E7] bg-white p-0.5"
        />
      </div>
      <img
        src={logoPaytmUpi}
        alt="Paytm UPI"
        className="h-6 w-auto max-w-[180px] object-contain"
      />
    </div>
  ) : null;

  return (
    <>
      <div className="bg-white/95 backdrop-blur-md border border-[#E4E4E7] rounded-lg p-6 sm:p-8 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 sm:gap-8 items-center">
          {/* Cropped Scannable QR Code Frame */}
          <div className={compact ? 'md:col-span-5 flex flex-col items-center gap-3' : 'md:col-span-5 flex flex-col items-center gap-3'}>
            <button
              type="button"
              onClick={() => setExpanded(true)}
              aria-label="Enlarge QR Code"
              className="group relative w-full max-w-[260px] p-3.5 bg-white border border-[#E4E4E7] hover:border-[#18181B] rounded-lg shadow-xs transition-colors"
            >
              <div className="relative w-full aspect-[915/848] overflow-hidden bg-white">
                <img
                  src={QR_IMAGE_SRC}
                  alt="Ekagra Product QR Code"
                  className="absolute max-w-none w-[209.84%] h-[127.36%] -left-[54.97%] -top-[11.32%] select-none pointer-events-none"
                />
              </div>
              <span className="mt-2.5 flex items-center justify-center gap-1.5 text-[11px] font-medium text-[#52525B] group-hover:text-[#18181B]">
                <Maximize2 className="w-3 h-3" />
                <span>Click to Enlarge QR</span>
              </span>
            </button>
            {paymentLogosStrip}
          </div>

          {/* Info & Direct Order Details */}
          <div className="md:col-span-7 space-y-4 text-left">
            <EkagraLogo className="h-11 sm:h-12 w-auto" />
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#1E3A8A]">
              <QrCode className="w-4 h-4" />
              <span>Scan to View & Order</span>
            </div>

            <h3 className="font-serif text-2xl sm:text-3xl font-semibold text-[#18181B] leading-tight">
              Ekagra 2027 Calendar · Direct Ordering
            </h3>

            <p className="text-sm text-[#52525B] leading-relaxed">
              Scan this QR code with your phone camera to order the जनवरी 2027 · Radha Naam
              Calendar Edition with pan-India delivery in 5–10 days.
            </p>

            <div className="pt-3 border-t border-[#F4F4F5] grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-[#52525B]">
              <div>
                <div className="text-[#71717A]">2027 Calendar Price</div>
                <div className="font-mono text-sm font-bold text-[#18181B] mt-0.5 tabular-nums">
                  ₹199
                </div>
              </div>
              <div>
                <div className="text-[#71717A]">Direct Contact</div>
                <div className="font-mono font-semibold text-[#18181B] mt-0.5">+91 8770636787</div>
              </div>
              <div>
                <div className="text-[#71717A]">Email</div>
                <div className="font-medium text-[#18181B] mt-0.5 truncate">ekagra530@gmail.com</div>
              </div>
            </div>

            <div className="pt-1 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setExpanded(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors min-h-[42px]"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                <span>Zoom QR Code</span>
              </button>
              <a
                href="tel:+918770636787"
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-[#18181B] bg-white border border-[#D4D4D8] hover:border-[#18181B] rounded-md transition-colors min-h-[42px]"
              >
                <Phone className="w-3.5 h-3.5" />
                <span>Call +91 8770636787</span>
              </a>
            </div>
          </div>
        </div>
      </div>

      {/* Fullscreen Zoom Modal for Easy Scanning */}
      {expanded && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setExpanded(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Ekagra Product QR Code"
        >
          <div
            className="bg-white rounded-xl p-5 sm:p-8 max-w-md w-full max-h-[92dvh] overflow-y-auto shadow-2xl relative"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setExpanded(false)}
              aria-label="Close QR preview"
              className="absolute top-4 right-4 w-9 h-9 rounded-md text-[#52525B] hover:bg-[#F4F4F5] hover:text-[#18181B] inline-flex items-center justify-center"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="text-center mb-4">
              <EkagraLogo className="h-10 w-auto mx-auto mb-2" />
              <p className="text-xs font-semibold text-[#1E3A8A]">Ekagra Products</p>
              <h3 className="font-serif text-2xl font-semibold text-[#18181B] mt-0.5">
                Scan QR Code
              </h3>
            </div>

            <div className="p-4 bg-white border border-[#E4E4E7] rounded-lg mx-auto max-w-[340px]">
              <div className="relative w-full aspect-[915/848] overflow-hidden bg-white">
                <img
                  src={QR_IMAGE_SRC}
                  alt="Ekagra Product QR Code enlarged"
                  className="absolute max-w-none w-[209.84%] h-[127.36%] -left-[54.97%] -top-[11.32%] select-none pointer-events-none"
                />
              </div>
            </div>

            {showPaymentLogos && (
              <div className="mt-4 flex flex-col items-center">
                {paymentLogosStrip}
              </div>
            )}

            <p className="mt-4 text-center text-xs text-[#52525B]">
              +91 8770636787 · ekagra530@gmail.com
            </p>
          </div>
        </div>
      )}
    </>
  );
}
