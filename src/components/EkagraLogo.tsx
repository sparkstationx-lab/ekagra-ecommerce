import type { ImgHTMLAttributes } from 'react';

export const EKAGRA_LOGO_SRC = '/assets/ekagra-logo.jpg';

interface EkagraLogoProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'alt'> {
  variant?: 'default' | 'on-dark';
  alt?: string;
}

export function EkagraLogo({
  variant = 'default',
  alt = 'Ekagra',
  className = 'h-10 w-auto',
  ...rest
}: EkagraLogoProps) {
  if (variant === 'on-dark') {
    return (
      <span className="inline-flex items-center bg-white px-2.5 py-1 rounded-md shadow-xs shrink-0">
        <img
          src={EKAGRA_LOGO_SRC}
          alt={alt}
          decoding="async"
          className={`object-contain select-none ${className}`}
          {...rest}
        />
      </span>
    );
  }

  return (
    <img
      src={EKAGRA_LOGO_SRC}
      alt={alt}
      decoding="async"
      className={`object-contain mix-blend-multiply select-none ${className}`}
      {...rest}
    />
  );
}
