import React from 'react';
import {formatMushafNumber} from '../../utils';

interface RubElHizbProps {
  className?: string;
  size?: number;
}

/**
 * Razor-thin geometric Rub el Hizb emblem (two rotated squares + center ring).
 */
export const RubElHizbIcon: React.FC<RubElHizbProps> = ({className = '', size = 18}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.2"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    <rect x="6" y="6" width="12" height="12" rx="0.5" />
    <rect x="6" y="6" width="12" height="12" rx="0.5" transform="rotate(45 12 12)" />
    <circle cx="12" cy="12" r="2.2" />
  </svg>
);

interface AyahMarkerProps {
  ayahNumber: number;
  useArabicIndic: boolean;
  isSelected?: boolean;
  className?: string;
}

/**
 * Delicate custom Ayah End Ornament medallion holding Arabic-Indic digits
 * cleanly centered with tabular spacing.
 */
export const AyahEndMarker: React.FC<AyahMarkerProps> = ({
  ayahNumber,
  useArabicIndic,
  isSelected = false,
  className = '',
}) => {
  const label = formatMushafNumber(ayahNumber, useArabicIndic);
  return (
    <span
      className={`inline-flex items-center justify-center align-middle mx-1.5 select-none ${
        isSelected ? 'text-accent' : 'text-ornament'
      } ${className}`}
      aria-label={`آية ${ayahNumber}`}
    >
      <span className="relative inline-flex items-center justify-center w-[34px] h-[34px]">
        <svg
          viewBox="0 0 36 36"
          className="w-[34px] h-[34px]"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.1"
          aria-hidden="true"
        >
          <circle cx="18" cy="18" r="13.5" strokeOpacity={isSelected ? 0.95 : 0.65} />
          <circle cx="18" cy="18" r="10.2" strokeOpacity={isSelected ? 0.65 : 0.35} />
          {/* Cardinal delicate notches inspired by Mamluk medallions */}
          <path d="M18 1.5L19.8 4.2L16.2 4.2Z" strokeWidth="0.9" strokeOpacity="0.65" />
          <path d="M18 34.5L19.8 31.8L16.2 31.8Z" strokeWidth="0.9" strokeOpacity="0.65" />
          <circle cx="3.2" cy="18" r="0.9" fill="currentColor" stroke="none" opacity="0.55" />
          <circle cx="32.8" cy="18" r="0.9" fill="currentColor" stroke="none" opacity="0.55" />
        </svg>
        <span
          className={`absolute inset-0 flex items-center justify-center leading-none tabular-nums ${
            useArabicIndic
              ? 'font-editorial text-[11.5px] pt-[1px]'
              : 'font-mono-tabular bidi-ltr text-[10px]'
          } text-ink`}
        >
          {label}
        </span>
      </span>
    </span>
  );
};

interface SurahCartoucheProps {
  titleAr: string;
  metaText: React.ReactNode;
  className?: string;
}

/**
 * Understated hairline Surah title cartouche inspired by minimalist Mamluk
 * geometric framing: crisp thin double-lines and delicate corner notches at low opacity.
 */
export const SurahCartouche: React.FC<SurahCartoucheProps> = ({
  titleAr,
  metaText,
  className = '',
}) => (
  <header
    className={`relative mx-auto max-w-xl px-8 py-5 text-center ${className}`}
  >
    {/* Outer hairline frame */}
    <div
      className="pointer-events-none absolute inset-0 border border-[var(--midad-ornament)] opacity-30"
      aria-hidden="true"
    />
    {/* Inner recessed hairline frame */}
    <div
      className="pointer-events-none absolute inset-[5px] border border-[var(--midad-ornament)] opacity-20"
      aria-hidden="true"
    />
    {/* Minimal Mamluk corner notches */}
    <svg
      viewBox="0 0 12 12"
      className="pointer-events-none absolute top-[-1px] right-[-1px] w-3 h-3 text-ornament opacity-55"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      aria-hidden="true"
    >
      <path d="M12 1H4V4H1V12" />
    </svg>
    <svg
      viewBox="0 0 12 12"
      className="pointer-events-none absolute top-[-1px] left-[-1px] w-3 h-3 text-ornament opacity-55 -scale-x-100"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      aria-hidden="true"
    >
      <path d="M12 1H4V4H1V12" />
    </svg>
    <svg
      viewBox="0 0 12 12"
      className="pointer-events-none absolute bottom-[-1px] right-[-1px] w-3 h-3 text-ornament opacity-55 -scale-y-100"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      aria-hidden="true"
    >
      <path d="M12 1H4V4H1V12" />
    </svg>
    <svg
      viewBox="0 0 12 12"
      className="pointer-events-none absolute bottom-[-1px] left-[-1px] w-3 h-3 text-ornament opacity-55 -scale-x-100 -scale-y-100"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      aria-hidden="true"
    >
      <path d="M12 1H4V4H1V12" />
    </svg>

    <div className="relative space-y-1.5">
      <h1 className="font-editorial text-3xl md:text-[34px] font-bold text-ink tracking-normal leading-snug">
        سورة {titleAr}
      </h1>
      <div className="text-xs text-ink-muted flex items-center justify-center gap-2">
        {metaText}
      </div>
    </div>
  </header>
);

/**
 * Quiet silk bookmark ribbon SVG for the Home Sanctuary focal card.
 */
export const SilkBookmarkRibbon: React.FC<{className?: string}> = ({className = ''}) => (
  <svg
    width="18"
    height="44"
    viewBox="0 0 18 44"
    fill="none"
    aria-hidden="true"
    className={className}
  >
    <path
      d="M1 0H17V42L9 35L1 42V0Z"
      fill="currentColor"
      fillOpacity="0.18"
      stroke="currentColor"
      strokeWidth="1"
      strokeOpacity="0.7"
    />
    <path d="M9 6V29" stroke="currentColor" strokeWidth="0.6" strokeOpacity="0.45" />
  </svg>
);

interface HairlineRuleProps {
  withEmblem?: boolean;
  className?: string;
}

/**
 * Quiet archival horizontal hairline divider with optional center Rub el Hizb motif.
 */
export const HairlineRule: React.FC<HairlineRuleProps> = ({
  withEmblem = false,
  className = '',
}) => {
  if (!withEmblem) {
    return <hr className={`border-0 border-t border-hairline ${className}`} />;
  }
  return (
    <div className={`flex items-center gap-4 ${className}`} aria-hidden="true">
      <div className="flex-1 h-px bg-[var(--midad-hairline)]" />
      <RubElHizbIcon size={14} className="text-ornament shrink-0 opacity-75" />
      <div className="flex-1 h-px bg-[var(--midad-hairline)]" />
    </div>
  );
};
