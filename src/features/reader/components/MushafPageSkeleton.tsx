import React from 'react';
import {getPageMeta} from '../../../data/pageMeta';
import {formatMushafNumber} from '../../../utils';
import {RubElHizbIcon} from '../../../components/icons/MidadGeometry';

interface MushafPageSkeletonProps {
  pageNumber: number;
  useArabicIndic: boolean;
  spreadSide?: 'single' | 'right' | 'left';
}

// Subtle varied widths mimicking natural centered 15-line Madani Mushaf typography
const LINE_WIDTHS = [
  '92%', '96%', '94%', '95%', '93%',
  '97%', '91%', '95%', '94%', '96%',
  '93%', '95%', '92%', '94%', '66%',
] as const;

/**
 * Zero-CLS 15-Line Authentic Mushaf Page Skeleton:
 * - Instant real header (Surah, Juz, Hizb, Rub') & footer page number via static `pageMeta`
 * - Same exact dimensions, paper grain, and double hairline frame as real pages
 * - Optional Surah cartouche stub when `startsNewSurah` is true
 * - Calm GPU-only `opacity` shimmer (`0.30 -> 0.58`), honoring `prefers-reduced-motion`
 */
export const MushafPageSkeleton: React.FC<MushafPageSkeletonProps> = ({
  pageNumber,
  useArabicIndic,
  spreadSide = 'single',
}) => {
  const meta = getPageMeta(pageNumber);

  const spineClass =
    spreadSide === 'right'
      ? 'book-spine-left rounded-l-none rounded-r-lg border-l-0'
      : spreadSide === 'left'
        ? 'book-spine-right rounded-r-none rounded-l-lg'
        : 'rounded-lg';

  const lines = meta.startsNewSurah ? LINE_WIDTHS.slice(0, 12) : LINE_WIDTHS;

  return (
    <article
      aria-busy="true"
      aria-label={`جارٍ تهيئة الصفحة ${pageNumber}`}
      className={`mushaf-page-frame relative bg-sheet border border-hairline ${spineClass} px-5 sm:px-8 ${
        spreadSide === 'single' ? 'md:px-14 py-8 md:py-12' : 'lg:px-10 py-7 lg:py-9'
      } flex flex-col justify-between min-h-[520px] lg:min-h-[560px] overflow-hidden`}
    >
      {/* Double hairline archival inner frame */}
      <div
        aria-hidden="true"
        className={`mushaf-inner-double-frame absolute inset-2.5 sm:inset-3.5 ${
          spreadSide === 'single' ? 'rounded-[6px]' : 'rounded-[4px]'
        }`}
      />

      {/* Instant real page header metadata */}
      <div className="relative z-10 flex items-center justify-between gap-3 pb-4 mb-5 border-b border-hairline text-[11px] text-ink-muted">
        <span className="truncate font-medium text-ink-secondary">
          سورة {meta.primarySurahNameAr}
        </span>
        <span className="inline-flex items-center gap-1.5 shrink-0">
          <RubElHizbIcon size={12} className="text-ornament opacity-80" />
          <span>الجزء {formatMushafNumber(meta.juz, useArabicIndic)}</span>
          <span aria-hidden="true">·</span>
          <span>حزب {formatMushafNumber(meta.hizb, useArabicIndic)}</span>
          <span aria-hidden="true">·</span>
          <span>ربع {formatMushafNumber(meta.rubInHizb, useArabicIndic)}</span>
        </span>
      </div>

      {/* 15 evenly balanced parchment line bars (GPU opacity shimmer only) */}
      <div className="relative z-10 flex-1 flex flex-col justify-center gap-3.5 sm:gap-4 py-2 mx-auto w-full max-w-[66ch]">
        {meta.startsNewSurah && (
          <div
            aria-hidden="true"
            className="mx-auto w-[86%] max-w-md h-12 rounded-md border border-hairline mushaf-skeleton-bar mb-2"
          />
        )}
        {lines.map((width, i) => (
          <div
            key={i}
            aria-hidden="true"
            className="mushaf-skeleton-bar h-3 sm:h-3.5 rounded-full mx-auto"
            style={{
              width,
              animationDelay: `${(i % 5) * 140}ms`,
            }}
          />
        ))}
      </div>

      {/* Instant real manuscript footer */}
      <footer className="relative z-10 pt-5 mt-6 border-t border-hairline flex items-center justify-between text-[11px] text-ink-muted">
        <span>حفص عن عاصم · الرسم العثماني</span>
        <span>
          صفحة {formatMushafNumber(pageNumber, useArabicIndic)} من{' '}
          {formatMushafNumber(604, useArabicIndic)}
        </span>
      </footer>
    </article>
  );
};
