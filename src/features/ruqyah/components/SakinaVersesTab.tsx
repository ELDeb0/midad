import React from 'react';
import {BookOpen, Copy, Image, Square, Volume2} from 'lucide-react';
import {
  SAKINA_GROUP_REASSURANCE,
  SAKINA_GROUP_SIX,
  type SakinaPassageRef,
} from '../../../data/ruqyahData';
import {toArabicIndicDigits} from '../../../utils/bidi';
import type {LoadedPassageState} from '../utils/ruqyahQuranLoader';
import {RuqyahQuranPassageCard} from './RuqyahQuranPassageCard';

interface SakinaVersesTabProps {
  passagesMap: Record<string, LoadedPassageState>;
  fontSize: number;
  activeAudioAyahKey: string | null;
  audioPlayingOrLoading: boolean;
  onChangeFontSize: (next: number) => void;
  onRetryPassages: () => void;
  onToggleAudioPassage: (item: SakinaPassageRef) => void;
  onOpenReaderAyah: (surah: number, ayah: number) => void;
  onOpenShareStudio: (surah: number, ayah: number) => void;
  onCopySakinaPassage: (item: SakinaPassageRef) => void;
}

function formatCitationLabel(item: SakinaPassageRef): string {
  const ayahLabel =
    item.fromAyah === item.toAyah
      ? `الآية ${toArabicIndicDigits(item.fromAyah)}`
      : `الآيات ${toArabicIndicDigits(item.fromAyah)}–${toArabicIndicDigits(item.toAyah)}`;
  return `سورة ${item.surahNameAr} • ${ayahLabel}`;
}

function isAudioInsideSakina(
  item: SakinaPassageRef,
  activeAyahKey: string | null,
  isPlayingOrLoading: boolean
): boolean {
  if (!isPlayingOrLoading || !activeAyahKey) return false;
  const parts = activeAyahKey.split(':');
  if (parts.length !== 2) return false;
  return (
    Number(parts[0]) === item.surah &&
    Number(parts[1]) >= item.fromAyah &&
    Number(parts[1]) <= item.toAyah
  );
}

export const SakinaVersesTab: React.FC<SakinaVersesTabProps> = ({
  passagesMap,
  fontSize,
  activeAudioAyahKey,
  audioPlayingOrLoading,
  onChangeFontSize,
  onRetryPassages,
  onToggleAudioPassage,
  onOpenReaderAyah,
  onOpenShareStudio,
  onCopySakinaPassage,
}) => {
  const renderCard = (item: SakinaPassageRef) => {
    const isPlayingHere = isAudioInsideSakina(
      item,
      activeAudioAyahKey,
      audioPlayingOrLoading
    );

    return (
      <article
        key={item.id}
        className="rounded-2xl border border-hairline bg-sheet p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[12px] font-medium text-accent">
            {formatCitationLabel(item)}
          </span>
          <span className="text-[12px] text-ink-muted">{item.themeAr}</span>
        </div>

        <RuqyahQuranPassageCard
          titleAr={formatCitationLabel(item)}
          surah={item.surah}
          fromAyah={item.fromAyah}
          toAyah={item.toAyah}
          passage={passagesMap[item.id]}
          fontSize={fontSize}
          align="right"
          onRetryLoad={onRetryPassages}
          onOpenReaderAyah={onOpenReaderAyah}
        />

        <p className="rounded-xl border border-hairline bg-canvas/65 px-4 py-2.5 text-[12px] leading-relaxed text-ink-secondary">
          {item.reflectionAr}
        </p>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => onToggleAudioPassage(item)}
            className={`inline-flex min-h-[48px] sm:min-h-[44px] items-center justify-center gap-1.5 rounded-full border px-4 text-[12px] font-medium transition-colors cursor-pointer ${
              isPlayingHere
                ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                : 'border-hairline bg-canvas/70 text-ink-secondary hover:border-hairline-strong hover:text-ink'
            }`}
          >
            {isPlayingHere ? (
              <Square className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} aria-hidden="true" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            )}
            <span>{isPlayingHere ? 'إيقاف' : 'استماع'}</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenReaderAyah(item.surah, item.fromAyah)}
            className="inline-flex min-h-[48px] sm:min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-hairline bg-canvas/70 px-4 text-[12px] font-medium text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink cursor-pointer"
          >
            <BookOpen className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <span>فتح في المصحف</span>
          </button>

          <button
            type="button"
            onClick={() => onOpenShareStudio(item.surah, item.fromAyah)}
            className="inline-flex min-h-[48px] sm:min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-hairline bg-canvas/70 px-4 text-[12px] font-medium text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink cursor-pointer"
          >
            <Image className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <span>بطاقة مشاركة</span>
          </button>

          <button
            type="button"
            onClick={() => onCopySakinaPassage(item)}
            className="inline-flex min-h-[48px] sm:min-h-[44px] items-center justify-center gap-1.5 rounded-full border border-hairline bg-canvas/70 px-4 text-[12px] font-medium text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <span>نسخ</span>
          </button>
        </div>
      </article>
    );
  };

  return (
    <div className="space-y-8">
      {/* Font size adjustment toolbar */}
      <div className="flex items-center justify-between gap-3">
        <p className="text-[12px] leading-relaxed text-ink-muted">
          آياتٌ جامعة للسكينة والطمأنينة، تُقرأ بهدوء مع إمكانية الاستماع أو فتح موضعها في المصحف.
        </p>
        <div className="inline-flex shrink-0 items-center rounded-full border border-hairline bg-sheet px-1.5 py-0.5">
          <button
            type="button"
            aria-label="تصغير الخط"
            disabled={fontSize <= 18}
            onClick={() => onChangeFontSize(Math.max(18, fontSize - 2))}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[13px] text-ink-secondary hover:text-ink disabled:opacity-40 cursor-pointer"
          >
            A-
          </button>
          <span className="h-4 w-px bg-[var(--midad-hairline)]" aria-hidden="true" />
          <button
            type="button"
            aria-label="تكبير الخط"
            disabled={fontSize >= 32}
            onClick={() => onChangeFontSize(Math.min(32, fontSize + 2))}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-[14px] font-medium text-ink-secondary hover:text-ink disabled:opacity-40 cursor-pointer"
          >
            A+
          </button>
        </div>
      </div>

      <section aria-label="آيات السكينة الست" className="space-y-3.5">
        <div className="space-y-0.5 px-1">
          <h2 className="font-editorial text-xl font-medium text-ink">آيات السكينة الست</h2>
          <p className="text-[12px] text-ink-muted">
            المواضع الستة التي وردت فيها لفظة السكينة في القرآن الكريم لتثبيت القلوب.
          </p>
        </div>
        <div className="space-y-3.5">{SAKINA_GROUP_SIX.map(renderCard)}</div>
      </section>

      <section aria-label="آيات الطمأنينة وجبر الخاطر" className="space-y-3.5">
        <div className="space-y-0.5 px-1">
          <h2 className="font-editorial text-xl font-medium text-ink">
            آيات الطمأنينة وجبر الخاطر
          </h2>
          <p className="text-[12px] text-ink-muted">
            آيات الرجاء والتوكل وكشف الكرب وطمأنينة القلب بذكر الله.
          </p>
        </div>
        <div className="space-y-3.5">{SAKINA_GROUP_REASSURANCE.map(renderCard)}</div>
      </section>
    </div>
  );
};
