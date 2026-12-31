import React from 'react';
import {MidadLogo} from '../../components/brand/MidadBrand';
import type {LastReadState} from '../../services/readingProgress';
import {formatMushafNumber} from '../../utils';

interface NotFoundPageProps {
  lastRead: LastReadState;
  hasSavedLastRead: boolean;
  useArabicIndic: boolean;
  onGoHome: () => void;
  onContinueReading: () => void;
  onOpenMushaf: () => void;
  onOpenIndex: () => void;
  onOpenReciters: () => void;
  onOpenFeedback?: () => void;
}

/**
 * Dignified, theme-matched 404 sanctuary for unknown URLs and out-of-range
 * Mushaf/Surah routes across all 4 Midad themes (Night Ink, Parchment, Dawn, OLED).
 */
export const NotFoundPage: React.FC<NotFoundPageProps> = ({
  lastRead,
  hasSavedLastRead,
  useArabicIndic,
  onGoHome,
  onContinueReading,
  onOpenMushaf,
  onOpenIndex,
  onOpenReciters,
  onOpenFeedback,
}) => {
  const formattedPage = formatMushafNumber(lastRead.pageNumber, useArabicIndic);
  const watermarkText = useArabicIndic ? '٤٠٤' : '404';

  return (
    <section
      aria-labelledby="midad-404-heading"
      className="relative min-h-[74dvh] flex items-center justify-center px-6 py-16 md:py-24 overflow-hidden"
    >
      {/* Oversized faint serif watermark centered serenely behind content */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none absolute inset-0 flex items-center justify-center"
      >
        <span
          className="font-editorial font-bold text-[11rem] sm:text-[15rem] md:text-[19rem] leading-none text-ink"
          style={{opacity: 0.095}}
        >
          {watermarkText}
        </span>
      </div>

      {/* Centered editorial sanctuary card */}
      <div className="relative z-10 w-full max-w-lg text-center space-y-7">
        <div className="flex justify-center">
          <MidadLogo size={26} variant="lockup" />
        </div>

        {/* Hairline open-book & loose brass bookmark SVG illustration */}
        <div className="flex justify-center pt-1" aria-hidden="true">
          <svg
            width="104"
            height="68"
            viewBox="0 0 104 68"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="text-ink-secondary"
          >
            {/* Open book leaves */}
            <path
              d="M52 54C43.5 48.2 28.5 46.8 14 50V17C28.5 13.8 43.5 15.2 52 21C60.5 15.2 75.5 13.8 90 17V50C75.5 46.8 60.5 48.2 52 54Z"
              stroke="currentColor"
              strokeWidth="1.25"
              strokeLinejoin="round"
              opacity="0.72"
            />
            <path
              d="M52 21V54"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeLinecap="round"
              opacity="0.55"
            />
            {/* Faint manuscript text lines */}
            <path
              d="M23 26.5H42M23 33.5H40M23 40.5H37"
              stroke="currentColor"
              strokeWidth="1"
              strokeLinecap="round"
              opacity="0.26"
            />
            <path
              d="M62 26.5H81M64 33.5H81M67 40.5H81"
              stroke="currentColor"
              strokeWidth="1"
              strokeLinecap="round"
              opacity="0.26"
            />
            {/* Loose silk ribbon bookmark curving gracefully in burnished brass */}
            <path
              d="M68 15.5V41.5L72.5 38.2L77 41.5V15.1"
              stroke="var(--midad-accent)"
              strokeWidth="1.35"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="72.5" cy="49.5" r="1.4" fill="var(--midad-accent)" opacity="0.65" />
          </svg>
        </div>

        <div className="space-y-3">
          <h1
            id="midad-404-heading"
            className="font-editorial text-2xl sm:text-3xl font-bold text-ink"
          >
            هذه الصفحة غير موجودة
          </h1>
          <p className="text-sm sm:text-[15px] text-ink-secondary leading-[1.9] max-w-[42ch] mx-auto">
            قد يكون الرابط غير مكتمل أو تغيّر موضع الصفحة، لكن يمكنك العودة مباشرة إلى المصحف.
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={onGoHome}
            className="w-full sm:w-auto px-7 min-h-[46px] rounded-md bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium hover:opacity-90 transition-opacity cursor-pointer"
          >
            العودة إلى الرئيسية
          </button>

          {hasSavedLastRead && (
            <button
              type="button"
              onClick={onContinueReading}
              className="w-full sm:w-auto px-6 min-h-[46px] rounded-md border border-hairline-strong bg-sheet text-sm font-medium text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
            >
              متابعة {lastRead.surahNameAr} • ص {formattedPage}
            </button>
          )}
        </div>

        {/* Quiet navigation links */}
        <nav
          aria-label="روابط سريعة"
          className="pt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-ink-muted"
        >
          <button
            type="button"
            onClick={onOpenMushaf}
            className="hover:text-accent transition-colors cursor-pointer min-h-[36px] px-1"
          >
            فتح المصحف
          </button>
          <span aria-hidden="true" className="opacity-45">
            ·
          </span>
          <button
            type="button"
            onClick={onOpenIndex}
            className="hover:text-accent transition-colors cursor-pointer min-h-[36px] px-1"
          >
            الفهرس والبحث
          </button>
          <span aria-hidden="true" className="opacity-45">
            ·
          </span>
          <button
            type="button"
            onClick={onOpenReciters}
            className="hover:text-accent transition-colors cursor-pointer min-h-[44px] px-1"
          >
            القُرّاء
          </button>
          {onOpenFeedback && (
            <>
              <span aria-hidden="true" className="opacity-45">
                ·
              </span>
              <button
                type="button"
                onClick={onOpenFeedback}
                className="hover:text-accent transition-colors cursor-pointer min-h-[44px] px-1"
              >
                إبلاغ أو اقتراح
              </button>
            </>
          )}
        </nav>
      </div>
    </section>
  );
};
