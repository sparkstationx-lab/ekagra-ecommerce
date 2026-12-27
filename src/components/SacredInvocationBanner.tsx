import { EkagraLogo } from './EkagraLogo';

export function SacredInvocationBanner() {
  return (
    <section
      aria-label="Sacred Opening Invocation"
      className="w-full min-h-[300px] sm:min-h-[430px] lg:min-h-[520px] flex items-center justify-center bg-[#FFF4E2] text-[#2B170E] border-b border-[#D8B46E]/60 relative overflow-hidden"
    >
      {/* Warm golden temple radiance */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,rgba(245,197,94,0.30)_0%,rgba(255,244,226,0.38)_54%,rgba(236,204,148,0.24)_100%)]"
      />

      {/* Uploaded Radhe Radhe Sacred Mandala Background — smooth continuous rotation on mobile & desktop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
      >
        <div className="relative w-[min(94vw,430px)] sm:w-[680px] lg:w-[840px] aspect-square rounded-full overflow-hidden mix-blend-multiply opacity-95 animate-[spin_36s_linear_infinite] will-change-transform">
          <img
            src="/assets/aistudio/lord-krishnas-radhe-name-written-260nw-2420973113_a4304922.webp"
            alt=""
            referrerPolicy="no-referrer"
            className="absolute top-0 left-0 w-full h-auto max-w-none select-none contrast-[1.45] saturate-[1.9] brightness-[0.95]"
          />
        </div>
        {/* Soft luminous center cushion only right behind the central text, leaving every Radhe ring vivid */}
        <div className="absolute w-[min(90vw,420px)] sm:w-[620px] lg:w-[760px] h-[180px] sm:h-[270px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(255,244,226,0.72)_0%,rgba(255,244,226,0.36)_56%,transparent_82%)]" />
      </div>

      <div className="relative w-full max-w-[1440px] mx-auto px-4 sm:px-8 lg:px-12 py-12 sm:py-24 lg:py-28 text-center">
        <div className="w-full mx-auto flex flex-col items-center">
          <EkagraLogo className="h-14 sm:h-20 w-auto mb-3 sm:mb-4 drop-shadow-[0_2px_10px_rgba(255,244,226,0.9)]" />
          <p className="text-[11px] sm:text-sm font-semibold tracking-[0.2em] sm:tracking-[0.22em] text-[#8C5A1B] mb-3 sm:mb-5 drop-shadow-[0_0_10px_rgba(255,244,226,1)]">
            मंगलाचरण · श्री वृन्दावन धाम
          </p>

          {/* Opening Sacred Invocation */}
          <h2 className="font-devanagari text-[clamp(2rem,6.6vw,5.4rem)] leading-[1.22] font-extrabold text-[#6E1A11] tracking-[0.02em] sm:tracking-[0.05em] [text-shadow:0_0_24px_rgba(255,244,226,1),0_0_10px_rgba(255,244,226,0.98)]">
            ॥ श्री राधा वल्लभ श्री हरिवंश ॥
          </h2>
        </div>
      </div>
    </section>
  );
}
