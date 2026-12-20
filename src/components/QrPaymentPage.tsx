import { ArrowLeft, ArrowRight } from 'lucide-react';
import type { ShowcaseEditionItem } from './ProductEditionGallery';
import { EkagraLogo } from './EkagraLogo';

const QR_IMAGE_SRC = '/assets/aistudio/Screenshot__21__da3170cb.png';

interface QrPaymentPageProps {
  edition: ShowcaseEditionItem | null;
  quantity: number;
  onBack: () => void;
  onContinueToPurchase: () => void;
}

export function QrPaymentPage({
  edition,
  quantity,
  onBack,
  onContinueToPurchase,
}: QrPaymentPageProps) {
  const unitPrice = edition?.price ?? 199;
  const totalAmount = unitPrice * quantity;

  return (
    <div className="max-w-[760px] mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-16">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-xs font-semibold text-[#52525B] hover:text-[#18181B] mb-8 transition-colors"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
      </button>

      <div className="bg-white/95 backdrop-blur-md border border-[#E4E4E7] rounded-xl p-6 sm:p-10 shadow-xs flex flex-col items-center text-center">
        <EkagraLogo className="h-12 sm:h-14 w-auto mb-4" />
        <h1 className="font-serif text-2xl sm:text-4xl font-semibold text-[#18181B]">
          Scan and continue to pay.
        </h1>

        {edition && (
          <div className="mt-3 font-mono text-xs sm:text-sm font-semibold text-[#1E3A8A] tabular-nums">
            {edition.title} · Qty {quantity} · ₹{totalAmount}
          </div>
        )}

        <div className="mt-6 w-full max-w-[300px] p-4 bg-white border border-[#E4E4E7] rounded-lg shadow-xs">
          <div className="relative w-full aspect-[915/848] overflow-hidden bg-white">
            <img
              src={QR_IMAGE_SRC}
              alt="Ekagra Payment QR Code"
              className="absolute max-w-none w-[209.84%] h-[127.36%] -left-[54.97%] -top-[11.32%] select-none pointer-events-none"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={onContinueToPurchase}
          className="mt-7 inline-flex items-center justify-center gap-2 px-7 py-3.5 text-sm font-semibold text-white bg-[#18181B] hover:bg-[#1E3A8A] rounded-md transition-colors min-h-[48px] w-full sm:w-auto"
        >
          <span>Continue to the purchase.</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
