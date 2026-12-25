import { useState } from 'react';
import type { ArtworkVariant } from '../types';

interface CalendarVisualProps {
  imageUrl?: string;
  artworkVariant?: ArtworkVariant;
  alt: string;
  className?: string;
}

const MINI_DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function BespokeCalendarArt({ variant }: { variant: ArtworkVariant }) {
  if (variant === 'festival-heritage' || variant === 'festival-miniature') {
    const isMiniature = variant === 'festival-miniature';
    return (
      <div className="w-full h-full bg-[#EFECE6] flex items-center justify-center p-5 select-none">
        <div className="w-[74%] aspect-[3/4] bg-[#FCFBF8] shadow-md border border-[#D8D0C0] p-4 flex flex-col justify-between relative">
          <div className="flex justify-center gap-1.5 -mt-2 mb-1">
            {Array.from({ length: 9 }).map((_, i) => (
              <span key={i} className="w-1 h-2.5 rounded-full bg-[#926C15]/70" />
            ))}
          </div>
          <div
            className="flex-1 border border-[#926C15]/30 p-3 flex flex-col items-center justify-center text-center"
            style={{ backgroundColor: isMiniature ? '#F8F1E7' : '#F4F1EA' }}
          >
            <svg viewBox="0 0 80 48" className="w-16 h-10 mb-1.5 text-[#926C15]" fill="none" stroke="currentColor" strokeWidth="1.2">
              <path d="M40 6 C32 16, 22 22, 12 24 C22 26, 32 32, 40 42 C48 32, 58 26, 68 24 C58 22, 48 16, 40 6 Z" />
              <circle cx="40" cy="24" r="6" />
              <line x1="8" y1="42" x2="72" y2="42" strokeOpacity="0.45" />
            </svg>
            <div className="font-serif text-[13px] font-semibold tracking-wide text-[#18181B]">
              {isMiniature ? 'Kartik · 2027' : 'Panchang · 2027'}
            </div>
            <div className="text-[9px] text-[#71717A] mt-0.5">
              {isMiniature ? 'Deepavali · Sharad Purnima' : 'Ekadashi · Purnima · Tithi'}
            </div>
          </div>
          <div className="pt-2.5">
            <div className="grid grid-cols-7 gap-0.5 text-[7px] font-mono text-center text-[#71717A] mb-1">
              {MINI_DAYS.map((d, i) => (
                <span key={i}>{d}</span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-0.5 text-[7.5px] font-mono text-center text-[#18181B]">
              {Array.from({ length: 28 }).map((_, i) => (
                <span
                  key={i}
                  className={i === 10 || i === 24 ? 'text-[#926C15] font-semibold' : ''}
                >
                  {i + 1}
                </span>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'yearly-chart' || variant === 'yearly-linear') {
    const isLinear = variant === 'yearly-linear';
    return (
      <div className="w-full h-full bg-[#ECEEEF] flex items-center justify-center p-5 select-none">
        <div className="w-[86%] aspect-[4/3] bg-white shadow-md border border-[#D4D4D8] p-4 flex flex-col justify-between">
          <div className="flex items-baseline justify-between border-b border-[#E4E4E7] pb-2">
            <span className="font-serif text-lg font-semibold tracking-tight text-[#18181B]">2027</span>
            <span className="font-mono text-[8px] tracking-widest text-[#1E3A8A]">
              {isLinear ? 'LINEAR MILESTONE EDITION' : 'ARCHITECTURAL WALL CHART · A1'}
            </span>
          </div>
          {isLinear ? (
            <div className="space-y-1.5 my-2">
              {['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG'].map((m, idx) => (
                <div key={m} className="flex items-center gap-2">
                  <span className="font-mono text-[6.5px] w-5 text-[#71717A]">{m}</span>
                  <div className="flex-1 h-2 bg-[#F4F4F5] flex items-center gap-0.5 px-0.5">
                    {Array.from({ length: 14 }).map((_, d) => (
                      <span
                        key={d}
                        className={`flex-1 h-1 ${
                          (idx + d) % 7 === 0 ? 'bg-[#1E3A8A]/70' : 'bg-[#D4D4D8]/80'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-4 gap-2 my-2 flex-1">
              {['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'].map((m) => (
                <div key={m} className="border-t border-[#E4E4E7] pt-1">
                  <div className="font-mono text-[6.5px] font-semibold text-[#1E3A8A] mb-0.5">{m}</div>
                  <div className="grid grid-cols-7 gap-[1.5px]">
                    {Array.from({ length: 21 }).map((_, d) => (
                      <span
                        key={d}
                        className={`h-[3px] ${d % 7 === 6 ? 'bg-[#1E3A8A]/45' : 'bg-[#D4D4D8]'}`}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-between text-[7px] font-mono text-[#71717A]">
            <span>EKAGRA PRESS · GWALIOR</span>
            <span>365 DAYS</span>
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'motivational-stoic' || variant === 'motivational-type') {
    const isPoster = variant === 'motivational-type';
    return (
      <div className="w-full h-full bg-[#EAECEF] flex items-center justify-center p-5 select-none">
        <div
          className={`w-[72%] aspect-[3/4] shadow-md border p-5 flex flex-col justify-between ${
            isPoster
              ? 'bg-[#172554] text-white border-[#1E3A8A]'
              : 'bg-[#FFFFFF] text-[#18181B] border-[#E4E4E7]'
          }`}
        >
          <div className={`text-[8px] font-mono tracking-widest ${isPoster ? 'text-blue-200' : 'text-[#71717A]'}`}>
            {isPoster ? 'OCTOBER 2027' : 'NO. 04 · APRIL 2027'}
          </div>
          <div className="my-2">
            <div className="font-serif text-[17px] leading-snug font-semibold">
              {isPoster ? 'Do less, with deeper care.' : '“How we spend our days is how we spend our lives.”'}
            </div>
            <div className={`text-[8px] mt-1.5 ${isPoster ? 'text-blue-200/80' : 'text-[#71717A]'}`}>
              {isPoster ? 'Quiet Ambition Edition' : '— Daily Reflection Series'}
            </div>
          </div>
          <div className={`border-t pt-2.5 ${isPoster ? 'border-white/20' : 'border-[#E4E4E7]'}`}>
            <div className="grid grid-cols-7 gap-0.5 text-[7px] font-mono text-center opacity-75">
              {Array.from({ length: 21 }).map((_, i) => (
                <span key={i}>{i + 1}</span>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'business-slate' || variant === 'desk-minimal') {
    const isSlate = variant === 'business-slate';
    return (
      <div className="w-full h-full bg-[#E9ECEF] flex items-center justify-center p-5 select-none">
        <div
          className={`w-[80%] aspect-[4/3] shadow-md border flex flex-col justify-between p-4 ${
            isSlate ? 'bg-[#1E293B] text-white border-[#334155]' : 'bg-[#FFFFFF] text-[#18181B] border-[#D4D4D8]'
          }`}
        >
          <div className="flex items-center justify-between">
            <div>
              <div className={`font-mono text-[8px] ${isSlate ? 'text-slate-300' : 'text-[#1E3A8A]'}`}>
                {isSlate ? 'Q1 · Q2 · Q3 ROLLING VIEW' : 'STUDIO DESK EDITION'}
              </div>
              <div className="font-serif text-base font-semibold mt-0.5">
                {isSlate ? 'Boardroom Slate 2027' : 'January 2027'}
              </div>
            </div>
            <span className={`font-mono text-[10px] px-2 py-0.5 border ${isSlate ? 'border-slate-500 text-slate-200' : 'border-[#E4E4E7] text-[#52525B]'}`}>
              FY 27–28
            </span>
          </div>
          <div className="grid grid-cols-7 gap-1 text-[8px] font-mono text-center my-2">
            {MINI_DAYS.map((d, i) => (
              <span key={i} className="opacity-60">{d}</span>
            ))}
            {Array.from({ length: 28 }).map((_, i) => (
              <span
                key={i}
                className={`py-0.5 ${
                  i === 14
                    ? isSlate
                      ? 'bg-[#926C15] text-white font-semibold'
                      : 'bg-[#1E3A8A] text-white font-semibold'
                    : ''
                }`}
              >
                {i + 1}
              </span>
            ))}
          </div>
          <div className="text-[7px] font-mono opacity-60 flex justify-between">
            <span>INDIAN BANK HOLIDAYS</span>
            <span>300 GSM MATTE</span>
          </div>
        </div>
      </div>
    );
  }

  // monthly-swiss / monthly-pad
  const isPad = variant === 'monthly-pad';
  return (
    <div className="w-full h-full bg-[#EFEFF1] flex items-center justify-center p-5 select-none">
      <div className={`bg-white shadow-md border border-[#D4D4D8] p-4 flex flex-col justify-between ${isPad ? 'w-[88%] aspect-[16/10]' : 'w-[74%] aspect-[3/4]'}`}>
        <div className="flex items-baseline justify-between border-b-2 border-[#18181B] pb-1.5">
          <span className="font-sans text-sm font-bold tracking-tight text-[#18181B]">
            {isPad ? 'MARCH 2027' : '03 / MARCH'}
          </span>
          <span className="font-mono text-[8px] text-[#1E3A8A]">SWISS GRID</span>
        </div>
        <div className="grid grid-cols-7 border-l border-t border-[#E4E4E7] flex-1 my-2">
          {Array.from({ length: isPad ? 21 : 28 }).map((_, i) => (
            <div key={i} className="border-r border-b border-[#E4E4E7] p-1 flex flex-col justify-between">
              <span className={`font-mono text-[7px] ${i % 7 === 6 ? 'text-[#1E3A8A] font-semibold' : 'text-[#52525B]'}`}>
                {i + 1}
              </span>
              {i === 6 && <span className="h-0.5 w-3 bg-[#1E3A8A]/60" />}
            </div>
          ))}
        </div>
        <div className="flex justify-between text-[7px] font-mono text-[#71717A]">
          <span>{isPad ? '18-MONTH DESK BLOTTER' : '220 GSM FOUNTAIN-PEN STOCK'}</span>
          <span>2027</span>
        </div>
      </div>
    </div>
  );
}

export function CalendarVisual({
  imageUrl,
  artworkVariant = 'monthly-swiss',
  alt,
  className = '',
}: CalendarVisualProps) {
  const [imgError, setImgError] = useState(false);

  if (imageUrl && !imgError) {
    const isLegacyWhatsAppSheet =
      imageUrl === '/assets/aistudio/WhatsApp_Image_2026-12-11_at_22.46.32__1__7397d802.jpeg';
    return (
      <img
        src={imageUrl}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setImgError(true)}
        className={
          isLegacyWhatsAppSheet
            ? `w-full h-full object-cover scale-[2.25] ${className}`
            : `w-full h-full object-contain bg-[#F7F2E8] ${className}`
        }
        style={
          isLegacyWhatsAppSheet
            ? { objectPosition: '49.5% 58%', transformOrigin: '49.5% 58%' }
            : undefined
        }
      />
    );
  }

  return (
    <div className={`w-full h-full overflow-hidden ${className}`} role="img" aria-label={alt}>
      <BespokeCalendarArt variant={artworkVariant} />
    </div>
  );
}
