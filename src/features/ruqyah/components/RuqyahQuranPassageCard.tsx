import React from 'react';
import {BookOpen, RefreshCw} from 'lucide-react';
import {toArabicIndicDigits} from '../../../utils/bidi';
import type {LoadedPassageState} from '../utils/ruqyahQuranLoader';

interface RuqyahQuranPassageCardProps {
  titleAr: string;
  surah: number;
  fromAyah: number;
  toAyah: number;
  passage: LoadedPassageState | undefined;
  fontSize: number;
  align?: 'center' | 'right';
  onRetryLoad: () => void;
  onOpenReaderAyah: (surah: number, ayah: number) => void;
}

export function formatLoadedPassagePlainText(
  passage: LoadedPassageState | undefined,
  sourceAr: string
): string {
  if (!passage || passage.status !== 'loaded' || passage.ayahs.length === 0) {
    return sourceAr;
  }
  return passage.ayahs
    .map((a) => `${a.textUthmani} ﴿${toArabicIndicDigits(a.ayahNumber)}﴾`)
    .join(' ');
}

export const RuqyahQuranPassageCard: React.FC<RuqyahQuranPassageCardProps> = ({
  titleAr,
  surah,
  fromAyah,
  toAyah,
  passage,
  fontSize,
  align = 'center',
  onRetryLoad,
  onOpenReaderAyah,
}) => {
  const status = passage?.status ?? 'loading';

  if (status === 'loading') {
    return (
      <div
        aria-busy="true"
        aria-label={`جارٍ تحميل ${titleAr}`}
        className="space-y-3 py-4"
      >
        <div className="mx-auto h-5 w-3/4 rounded bg-[var(--midad-hover)] animate-pulse" />
        <div className="mx-auto h-5 w-11/12 rounded bg-[var(--midad-hover)] animate-pulse" />
        <div className="mx-auto h-5 w-2/3 rounded bg-[var(--midad-hover)] animate-pulse" />
      </div>
    );
  }

  if (status === 'offline-uncached' || !passage || passage.ayahs.length === 0) {
    const rangeAr =
      fromAyah === toAyah
        ? `الآية ${toArabicIndicDigits(fromAyah)}`
        : `الآيات ${toArabicIndicDigits(fromAyah)}–${toArabicIndicDigits(toAyah)}`;
    return (
      <div className="rounded-2xl border border-hairline bg-canvas/70 px-4 py-5 text-center space-y-3">
        <p className="text-[13px] font-medium text-ink">
          {titleAr} ({rangeAr})
        </p>
        <p className="text-[12px] leading-relaxed text-ink-secondary">
          هذا المقطع القرآني غير محفوظ محلياً على جهازك أثناء عدم الاتصال. يمكنك تحميل المصحف من مركز التحميلات أو المحاولة مجدداً عند توفر الشبكة.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          <button
            type="button"
            onClick={onRetryLoad}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-hairline-strong bg-sheet px-4 text-[12px] font-medium text-ink hover:border-[var(--midad-accent)] cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>إعادة المحاولة</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenReaderAyah(surah, fromAyah)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--midad-accent)]/45 bg-accent-soft px-4 text-[12px] font-medium text-accent hover:opacity-90 cursor-pointer"
          >
            <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>فتح في المصحف</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <p
      dir="rtl"
      className={`font-quran leading-[2.25] text-ink ${
        align === 'center' ? 'text-center' : 'text-right'
      }`}
      style={{fontSize: `${fontSize}px`}}
    >
      {passage.ayahs.map((rec, idx) => (
        <React.Fragment key={rec.ayahKey}>
          {idx > 0 ? ' ' : null}
          <span>{rec.textUthmani}</span>{' '}
          <span
            aria-label={`الآية ${toArabicIndicDigits(rec.ayahNumber)}`}
            className="inline-block text-[0.78em] text-accent px-0.5 select-none"
          >
            ﴿{toArabicIndicDigits(rec.ayahNumber)}﴾
          </span>
        </React.Fragment>
      ))}
    </p>
  );
};
