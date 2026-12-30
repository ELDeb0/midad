import React from 'react';

export type MidadLogoVariant = 'mark' | 'lockup' | 'splash';

interface MidadLogoProps {
  size?: number;
  variant?: MidadLogoVariant;
  showLatinOnDesktop?: boolean;
  className?: string;
}

/**
 * Bespoke luxury Arabic-manuscript identity mark for "مِداد | Midad":
 * - Faint hairline corner arcs at 0.22 opacity for quiet editorial balance
 * - Symmetrical open-book leaves meeting at a centered spine (`currentColor`)
 * - Sleek geometric reed-pen nib (`قلم`) split down its middle by a hairline nib slit (`currentColor`)
 * - Single floating circle ink drop (`r="1.9"`) above the nib tip in burnished brass (`--midad-accent`)
 */
export const MidadLogoMark: React.FC<{size?: number; className?: string}> = ({
  size = 28,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 40 40"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
    className={`shrink-0 ${className}`}
  >
    {/* Subtle hairline frame arcs for manuscript balance */}
    <path
      d="M5 12V7.5C5 6.12 6.12 5 7.5 5H12"
      stroke="currentColor"
      strokeWidth="1"
      strokeLinecap="round"
      opacity="0.22"
    />
    <path
      d="M35 12V7.5C35 6.12 33.88 5 32.5 5H28"
      stroke="currentColor"
      strokeWidth="1"
      strokeLinecap="round"
      opacity="0.22"
    />
    <path
      d="M5 28V32.5C5 33.88 6.12 35 7.5 35H12"
      stroke="currentColor"
      strokeWidth="1"
      strokeLinecap="round"
      opacity="0.22"
    />
    <path
      d="M35 28V32.5C35 33.88 33.88 35 32.5 35H28"
      stroke="currentColor"
      strokeWidth="1"
      strokeLinecap="round"
      opacity="0.22"
    />

    {/* Symmetrical open-book leaves meeting at centered spine */}
    <path
      d="M20 31.8C16.6 29.4 11.4 28.9 7.2 30.2V25.2C11.4 23.9 16.6 24.4 20 26.8C23.4 24.4 28.6 23.9 32.8 25.2V30.2C28.6 28.9 23.4 29.4 20 31.8Z"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinejoin="round"
    />
    <path
      d="M20 26.8V31.8"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinecap="round"
    />

    {/* Sleek geometric reed-pen nib rising from the spine */}
    <path
      d="M20 11.2L24.2 19.6L20 26.4L15.8 19.6L20 11.2Z"
      stroke="currentColor"
      strokeWidth="1.35"
      strokeLinejoin="round"
    />
    {/* Hairline negative-space nib slit */}
    <path
      d="M20 11.6V20.6"
      stroke="currentColor"
      strokeWidth="1.1"
      strokeLinecap="round"
    />

    {/* Single floating drop of ink (مِداد) in theme accent */}
    <circle
      cx="20"
      cy="6.8"
      r="1.9"
      fill="var(--midad-accent)"
      stroke="none"
    />
  </svg>
);

export const MidadLogo: React.FC<MidadLogoProps> = ({
  size = 28,
  variant = 'lockup',
  showLatinOnDesktop = true,
  className = '',
}) => {
  if (variant === 'mark') {
    return <MidadLogoMark size={size} className={`text-ink ${className}`} />;
  }

  if (variant === 'splash') {
    return (
      <div className={`inline-flex flex-col items-center gap-3 text-ink select-none ${className}`}>
        <MidadLogoMark size={Math.max(size, 48)} className="text-ink" />
        <div className="flex flex-col items-center">
          <span
            className="font-editorial font-semibold text-3xl text-ink leading-[1.55] overflow-visible"
            style={{fontWeight: 600}}
          >
            مِداد
          </span>
          <span
            dir="ltr"
            className="bidi-ltr text-[9px] text-ink-muted uppercase -mt-1"
            style={{letterSpacing: '0.32em', opacity: 0.55}}
          >
            MIDAD
          </span>
        </div>
      </div>
    );
  }

  return (
    <span
      className={`group inline-flex items-center gap-2.5 text-ink select-none overflow-visible transition-opacity duration-200 md:hover:opacity-90 ${className}`}
    >
      <MidadLogoMark
        size={size}
        className="text-ink transition-transform duration-300 md:group-hover:scale-[1.03]"
      />
      <span
        className="font-editorial text-[21px] sm:text-[23px] font-semibold text-ink leading-[1.5] py-0.5 overflow-visible whitespace-nowrap"
        style={{fontWeight: 600}}
      >
        مِداد
      </span>
      {showLatinOnDesktop && (
        <span className="hidden md:inline-flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="w-px h-4 bg-[var(--midad-accent)] opacity-40"
          />
          <span
            dir="ltr"
            className="bidi-ltr text-[9px] font-medium text-ink-muted uppercase"
            style={{letterSpacing: '0.28em', opacity: 0.55}}
          >
            MIDAD
          </span>
        </span>
      )}
    </span>
  );
};

export const MidadBrand = MidadLogo;
