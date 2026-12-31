import React from 'react';
import {BookOpenText, ChevronDown, Eye, Mic, Search} from 'lucide-react';
import type {RiwayahId} from '../../../types';
import {formatMushafNumber} from '../../../utils';
import {estimatePageNavigationMeta} from '../utils/readerMath';

interface ReaderToolbarProps {
  pageNumber: number;
  activeRiwayah: RiwayahId;
  useArabicIndic: boolean;
  focusMode: boolean;
  onChangeRiwayah: (riwayah: RiwayahId) => void;
  onOpenQuickJump: () => void;
  onOpenSearch: () => void;
  onOpenReadingOptions: () => void;
  onOpenVoiceEcho?: () => void;
  onToggleFocusMode: () => void;
}

/**
 * Calm, clutter-free Reader top bar with ONLY 3 purposeful clusters:
 * - Right (RTL start): Surah name + chevron (opens quick jump) + subtle page/juz meta (`ص ٢٥ • ج ٢`)
 * - Left (RTL end): Search icon, Reading Options (`Aa`), and Focus Mode toggle (`Eye`).
 */
export const ReaderToolbar: React.FC<ReaderToolbarProps> = ({
  pageNumber,
  activeRiwayah,
  useArabicIndic,
  focusMode,
  onChangeRiwayah,
  onOpenQuickJump,
  onOpenSearch,
  onOpenReadingOptions,
  onOpenVoiceEcho,
  onToggleFocusMode,
}) => {
  const meta = estimatePageNavigationMeta(pageNumber);

  return (
    <div
      className={`transition-opacity duration-[260ms] ${
        focusMode ? 'opacity-0 pointer-events-none select-none' : 'opacity-100'
      }`}
    >
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-hairline">
        {/* Right (RTL start): Surah name + dropdown chevron + subtle meta (`ص ٢٥ • ج ٢`) */}
        <button
          type="button"
          onClick={onOpenQuickJump}
          aria-label="اختيار السورة أو الانتقال السريع"
          className="inline-flex flex-col items-start text-right min-h-[44px] justify-center rounded-md px-2 -mx-2 hover:bg-[var(--midad-hover)] transition-colors cursor-pointer min-w-0"
        >
          <span className="inline-flex items-center gap-1.5 text-ink font-medium text-sm leading-tight max-w-full">
            <span className="truncate">سورة {meta.surahNameAr}</span>
            <ChevronDown size={14} strokeWidth={1.6} className="text-ink-muted shrink-0" aria-hidden="true" />
          </span>
          <span className="text-[11px] text-ink-muted leading-tight mt-0.5 whitespace-nowrap">
            ص {formatMushafNumber(pageNumber, useArabicIndic)} • ج{' '}
            {formatMushafNumber(meta.juzNumber, useArabicIndic)}
          </span>
        </button>

        {/* Left (RTL end): Calm compact icons — Voice Echo, Search, Aa, Focus */}
        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          {onOpenVoiceEcho && (
            <button
              type="button"
              onClick={onOpenVoiceEcho}
              aria-label="التلقين الصوتي لهذه الصفحة"
              title="التلقين الصوتي"
              className="w-10 h-10 sm:w-11 sm:h-11 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-accent hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
            >
              <Mic size={18} strokeWidth={1.45} />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="البحث في القرآن"
            title="البحث في القرآن"
            className="w-10 h-10 sm:w-11 sm:h-11 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
          >
            <Search size={18} strokeWidth={1.45} />
          </button>

          <button
            type="button"
            onClick={onOpenReadingOptions}
            aria-label="خيارات القراءة والخط والمظهر"
            title="خيارات القراءة"
            className="min-w-[40px] sm:min-w-[44px] h-10 sm:h-11 px-2 sm:px-2.5 inline-flex items-center justify-center rounded-md border border-hairline bg-sheet text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer font-serif text-sm font-semibold tracking-tight"
          >
            <span dir="ltr" className="bidi-ltr">Aa</span>
          </button>

          <button
            type="button"
            onClick={onToggleFocusMode}
            aria-label="قراءة بدون شرائط"
            title="قراءة بدون شرائط"
            className="w-10 h-10 sm:w-11 sm:h-11 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
          >
            <Eye size={18} strokeWidth={1.45} />
          </button>
        </div>
      </div>

      {/* Graceful notice only when a non-Hafs riwayah is selected */}
      {activeRiwayah !== 'hafs' && (
        <div
          role="status"
          className="mt-3 px-4 py-2.5 rounded-md bg-sheet border border-hairline text-xs text-ink-secondary flex items-center justify-between gap-3"
        >
          <span className="inline-flex items-center gap-2">
            <BookOpenText size={14} strokeWidth={1.4} className="text-accent shrink-0" />
            <span>
              تُعرض حالياً رواية حفص المعتمدة محلياً ريثما يكتمل التوثيق المرجعي الكامل لهذه الرواية.
            </span>
          </span>
          <button
            type="button"
            onClick={() => onChangeRiwayah('hafs')}
            className="text-accent font-medium hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            العودة إلى حفص
          </button>
        </div>
      )}
    </div>
  );
};
