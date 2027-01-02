import React, {useRef, useState} from 'react';
import {
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  List,
  RotateCcw,
  Square,
  Volume2,
} from 'lucide-react';
import {
  RUQYAH_SEQUENCE,
  computeRuqyahCompletionRatio,
  type RuqyahQuranPassageRef,
  type RuqyahSequenceItem,
} from '../../../data/ruqyahData';
import {toArabicIndicDigits} from '../../../utils/bidi';
import type {LoadedPassageState} from '../utils/ruqyahQuranLoader';
import {RuqyahActionBar} from './RuqyahActionBar';
import {RuqyahQuranPassageCard} from './RuqyahQuranPassageCard';

export type RuqyahViewMode = 'card' | 'list';

interface RuqyahSequentialTabProps {
  counts: Record<string, number>;
  passagesMap: Record<string, LoadedPassageState>;
  viewMode: RuqyahViewMode;
  fontSize: number;
  activeAudioAyahKey: string | null;
  audioPlayingOrLoading: boolean;
  onChangeViewMode: (mode: RuqyahViewMode) => void;
  onChangeFontSize: (next: number) => void;
  onStepTap: (item: RuqyahSequenceItem, isSingleCard: boolean) => void;
  onCopyItem: (item: RuqyahSequenceItem) => void;
  onShareItem: (item: RuqyahSequenceItem) => void;
  onResetSingleItem: (item: RuqyahSequenceItem) => void;
  onRequestResetAll: () => void;
  onRetryPassages: () => void;
  onToggleAudioPassage: (item: RuqyahQuranPassageRef) => void;
  onOpenReaderAyah: (surah: number, ayah: number) => void;
  onGoToSakinaTab: () => void;
}

function isAudioInsidePassage(
  passage: RuqyahQuranPassageRef,
  activeAyahKey: string | null,
  isPlayingOrLoading: boolean
): boolean {
  if (!isPlayingOrLoading || !activeAyahKey) return false;
  const parts = activeAyahKey.split(':');
  if (parts.length !== 2) return false;
  const s = Number(parts[0]);
  const a = Number(parts[1]);
  return s === passage.surah && a >= passage.fromAyah && a <= passage.toAyah;
}

export const RuqyahSequentialTab: React.FC<RuqyahSequentialTabProps> = ({
  counts,
  passagesMap,
  viewMode,
  fontSize,
  activeAudioAyahKey,
  audioPlayingOrLoading,
  onChangeViewMode,
  onChangeFontSize,
  onStepTap,
  onCopyItem,
  onShareItem,
  onResetSingleItem,
  onRequestResetAll,
  onRetryPassages,
  onToggleAudioPassage,
  onOpenReaderAyah,
  onGoToSakinaTab,
}) => {
  const [cardIndex, setCardIndex] = useState(0);
  const [pulseRing, setPulseRing] = useState(false);
  const swipeStartRef = useRef<{x: number; y: number} | null>(null);

  const items = RUQYAH_SEQUENCE;
  const safeCardIndex = Math.min(items.length - 1, Math.max(0, cardIndex));
  const currentItem = items[safeCardIndex];

  const completion = computeRuqyahCompletionRatio(counts);
  const isAllComplete =
    completion.totalSteps > 0 && completion.doneSteps >= completion.totalSteps;

  const handleCardRingTap = (item: RuqyahSequenceItem) => {
    setPulseRing(true);
    window.setTimeout(() => setPulseRing(false), 150);

    const prevCount = counts[item.id] ?? 0;
    const willFinishCard =
      prevCount + 1 >= item.repeatCount && safeCardIndex < items.length - 1;
    onStepTap(item, true);

    if (willFinishCard) {
      window.setTimeout(() => {
        setCardIndex((prev) => Math.min(items.length - 1, prev + 1));
      }, 260);
    }
  };

  const currentCount = currentItem ? (counts[currentItem.id] ?? 0) : 0;
  const currentDone = currentItem ? currentCount >= currentItem.repeatCount : false;

  const ringSize = 118;
  const ringStroke = 5;
  const ringR = (ringSize - ringStroke) / 2;
  const ringCirc = 2 * Math.PI * ringR;
  const ringRatio =
    currentItem && currentItem.repeatCount > 0
      ? Math.min(1, currentCount / currentItem.repeatCount)
      : 0;
  const ringOffset = ringCirc * (1 - ringRatio);

  const renderQuranExtraControls = (item: RuqyahQuranPassageRef) => {
    const isPlayingHere = isAudioInsidePassage(
      item,
      activeAudioAyahKey,
      audioPlayingOrLoading
    );
    return (
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => onToggleAudioPassage(item)}
          className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-4 text-[12px] font-medium transition-colors cursor-pointer ${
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
          <span>{isPlayingHere ? 'إيقاف الاستماع' : 'استماع'}</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenReaderAyah(item.surah, item.fromAyah)}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-hairline bg-canvas/70 px-4 text-[12px] font-medium text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink cursor-pointer"
        >
          <BookOpen className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span>فتح في المصحف</span>
        </button>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      {/* Slim overall progress bar + step telemetry */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3 text-[12px] text-ink-muted">
          <span>
            الإنجاز:{' '}
            <span className="font-mono-tabular text-accent">
              {toArabicIndicDigits(completion.doneSteps)} /{' '}
              {toArabicIndicDigits(completion.totalSteps)}
            </span>
          </span>
          {viewMode === 'card' && (
            <span className="font-mono-tabular text-ink-muted">
              {toArabicIndicDigits(safeCardIndex + 1)} من {toArabicIndicDigits(items.length)}
            </span>
          )}
        </div>
        <div className="h-[3px] w-full overflow-hidden rounded-full bg-sheet border border-hairline">
          <div
            className="h-full bg-[var(--midad-accent)] transition-[width] duration-300"
            style={{width: `${Math.round(completion.ratio * 100)}%`}}
          />
        </div>
      </div>

      {/* Mode Switcher + Subtle Font-Size A- / A+ */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="نمط عرض الرقية"
          className="inline-flex rounded-full border border-hairline bg-sheet p-1"
        >
          <button
            type="button"
            onClick={() => onChangeViewMode('card')}
            className={`min-h-[44px] rounded-full px-3.5 text-[12px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'card'
                ? 'bg-accent-soft text-accent'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            بطاقة متسلسلة
          </button>
          <button
            type="button"
            onClick={() => onChangeViewMode('list')}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full px-3.5 text-[12px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'list'
                ? 'bg-accent-soft text-accent'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <List className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>قائمة كاملة</span>
          </button>
        </div>

        <div className="inline-flex items-center rounded-full border border-hairline bg-sheet px-1.5 py-0.5">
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

      {isAllComplete && viewMode === 'card' ? (
        <section className="rounded-3xl border border-[var(--midad-accent)]/45 bg-sheet px-6 py-10 text-center space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[var(--midad-accent)]/50 bg-accent-soft text-accent">
            <Check className="h-7 w-7" strokeWidth={1.6} aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h2 className="font-editorial text-[26px] font-medium text-ink">
              كتب الله لك الشفاء والطمأنينة
            </h2>
            <p className="text-[13px] leading-relaxed text-ink-secondary max-w-md mx-auto">
              أتممت تلاوة آيات الرقية الشرعية والأدعية النبوية المأثورة كاملة. يمكنك الانتقال إلى آيات السكينة أو إعادة القراءة بهدوء.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onRequestResetAll}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-hairline-strong bg-canvas px-5 text-[13px] font-medium text-ink hover:border-[var(--midad-accent)] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>إعادة القراءة</span>
            </button>
            <button
              type="button"
              onClick={onGoToSakinaTab}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-[var(--midad-accent)] px-6 text-[13px] font-medium text-[var(--midad-on-accent)] hover:opacity-90 cursor-pointer"
            >
              <span>آيات السكينة</span>
            </button>
          </div>
        </section>
      ) : viewMode === 'card' && currentItem ? (
        <article
          onPointerDown={(e) => {
            swipeStartRef.current = {x: e.clientX, y: e.clientY};
          }}
          onPointerUp={(e) => {
            if (!swipeStartRef.current) return;
            const dx = e.clientX - swipeStartRef.current.x;
            const dy = e.clientY - swipeStartRef.current.y;
            swipeStartRef.current = null;
            if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
              if (dx < 0 && safeCardIndex < items.length - 1) {
                setCardIndex((i) => Math.min(items.length - 1, i + 1));
              } else if (dx > 0 && safeCardIndex > 0) {
                setCardIndex((i) => Math.max(0, i - 1));
              }
            }
          }}
          className="rounded-3xl border border-hairline bg-sheet p-5 sm:p-8 space-y-6 touch-pan-y"
        >
          <div className="flex items-center justify-between gap-2 text-[12px]">
            <span className="font-medium text-accent">{currentItem.titleAr}</span>
            <span className="text-ink-muted tabular-nums">
              التكرار: {toArabicIndicDigits(currentItem.repeatCount)}
            </span>
          </div>

          {currentItem.kind === 'quran' ? (
            <div className="space-y-4">
              <RuqyahQuranPassageCard
                titleAr={currentItem.titleAr}
                surah={currentItem.surah}
                fromAyah={currentItem.fromAyah}
                toAyah={currentItem.toAyah}
                passage={passagesMap[currentItem.id]}
                fontSize={fontSize}
                align="center"
                onRetryLoad={onRetryPassages}
                onOpenReaderAyah={onOpenReaderAyah}
              />
              {renderQuranExtraControls(currentItem)}
            </div>
          ) : (
            <p
              dir="rtl"
              className="whitespace-pre-line text-center font-editorial leading-[2.15] text-ink"
              style={{fontSize: `${fontSize}px`}}
            >
              {currentItem.textAr}
            </p>
          )}

          {currentItem.noteAr && (
            <p className="rounded-xl border border-hairline bg-canvas/55 px-4 py-2.5 text-center text-[12px] leading-relaxed text-ink-secondary">
              {currentItem.noteAr}
            </p>
          )}

          {/* Giant Thumb-Tap Animated SVG Ring */}
          <div className="flex flex-col items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => handleCardRingTap(currentItem)}
              aria-label={`اضغط للعد، ${toArabicIndicDigits(currentCount)} من ${toArabicIndicDigits(currentItem.repeatCount)}`}
              style={{width: ringSize, height: ringSize, touchAction: 'manipulation'}}
              className={`relative flex items-center justify-center rounded-full select-none transition-transform duration-150 cursor-pointer ${
                pulseRing ? 'scale-[0.95]' : 'scale-100 hover:scale-[1.02]'
              }`}
            >
              <svg
                width={ringSize}
                height={ringSize}
                viewBox={`0 0 ${ringSize} ${ringSize}`}
                className="absolute inset-0"
                aria-hidden="true"
              >
                <circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={ringR}
                  fill="none"
                  stroke="var(--midad-hairline-strong)"
                  strokeWidth={ringStroke}
                  opacity={0.45}
                />
                <circle
                  cx={ringSize / 2}
                  cy={ringSize / 2}
                  r={ringR}
                  fill="none"
                  stroke="var(--midad-accent)"
                  strokeWidth={ringStroke}
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringOffset}
                  transform={`rotate(-90 ${ringSize / 2} ${ringSize / 2})`}
                  style={{transition: 'stroke-dashoffset 220ms cubic-bezier(0.22, 1, 0.36, 1)'}}
                />
              </svg>

              <span className="relative z-10 flex flex-col items-center justify-center">
                {currentDone ? (
                  <>
                    <Check className="h-7 w-7 text-accent" strokeWidth={1.7} aria-hidden="true" />
                    <span className="mt-0.5 text-[11px] font-medium text-accent">تم</span>
                  </>
                ) : (
                  <>
                    <span className="font-mono-tabular text-[32px] font-medium leading-none text-ink">
                      {toArabicIndicDigits(currentCount)}
                    </span>
                    <span className="mt-1 font-mono-tabular text-[11px] text-ink-muted">
                      من {toArabicIndicDigits(currentItem.repeatCount)}
                    </span>
                  </>
                )}
              </span>
            </button>
            <span className="text-[11px] text-ink-muted">
              {currentDone
                ? safeCardIndex < items.length - 1
                  ? 'اكتمل هذا الموضع — انتقل للتالي'
                  : 'اكتمل الموضع الأخير في الرقية'
                : 'اضغط داخل الحلقة للعدّ'}
            </span>
          </div>

          {/* Source & Virtue */}
          <div className="rounded-xl border border-hairline bg-canvas/70 px-4 py-3 text-[12px] leading-relaxed text-ink-secondary space-y-1">
            <p className="font-medium text-ink">{currentItem.sourceAr}</p>
            {currentItem.virtueAr && <p className="text-ink-muted">{currentItem.virtueAr}</p>}
          </div>

          {/* Unified Action Bar + Prev / Next */}
          <div className="pt-3 border-t border-hairline space-y-3">
            <RuqyahActionBar
              count={currentCount}
              onCopy={() => onCopyItem(currentItem)}
              onShare={() => onShareItem(currentItem)}
              onReset={() => onResetSingleItem(currentItem)}
            />

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={safeCardIndex <= 0}
                onClick={() => setCardIndex((i) => Math.max(0, i - 1))}
                className="inline-flex min-h-[48px] sm:min-h-[44px] items-center gap-1 rounded-full border border-hairline px-4 text-[12px] text-ink-secondary hover:text-ink disabled:opacity-35 cursor-pointer"
              >
                <ChevronRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                <span>السابق</span>
              </button>

              <button
                type="button"
                disabled={safeCardIndex >= items.length - 1}
                onClick={() => setCardIndex((i) => Math.min(items.length - 1, i + 1))}
                className="inline-flex min-h-[48px] sm:min-h-[44px] items-center gap-1 rounded-full border border-[var(--midad-accent)]/50 bg-accent-soft px-4 text-[12px] font-medium text-accent disabled:opacity-35 cursor-pointer"
              >
                <span>التالي</span>
                <ChevronLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>
          </div>
        </article>
      ) : (
        /* Mode B: Full Ordered List Mode */
        <div className="space-y-4">
          {items.map((item, idx) => {
            const count = counts[item.id] ?? 0;
            const done = count >= item.repeatCount;
            return (
              <article
                key={item.id}
                className={`rounded-2xl border p-5 space-y-4 transition-colors ${
                  done
                    ? 'border-[var(--midad-accent)]/40 bg-accent-soft/20'
                    : 'border-hairline bg-sheet'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-hairline text-[11px] font-mono-tabular text-accent">
                      {toArabicIndicDigits(idx + 1)}
                    </span>
                    <span className="text-[14px] font-medium text-accent truncate">
                      {item.titleAr}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onStepTap(item, false)}
                    aria-label={`اضغط للعد ${item.titleAr}، ${count} من ${item.repeatCount}`}
                    style={{touchAction: 'manipulation'}}
                    className={`inline-flex min-h-[48px] min-w-[96px] items-center justify-center gap-2 rounded-full border px-4 text-[13px] font-medium transition-colors cursor-pointer shrink-0 ${
                      done
                        ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                        : 'border-hairline-strong bg-canvas text-ink hover:border-[var(--midad-accent)]'
                    }`}
                  >
                    {done && <Check className="h-4 w-4" strokeWidth={1.7} aria-hidden="true" />}
                    <span className="font-mono-tabular">
                      {toArabicIndicDigits(count)} / {toArabicIndicDigits(item.repeatCount)}
                    </span>
                  </button>
                </div>

                {item.kind === 'quran' ? (
                  <div className="space-y-3">
                    <RuqyahQuranPassageCard
                      titleAr={item.titleAr}
                      surah={item.surah}
                      fromAyah={item.fromAyah}
                      toAyah={item.toAyah}
                      passage={passagesMap[item.id]}
                      fontSize={fontSize}
                      align="right"
                      onRetryLoad={onRetryPassages}
                      onOpenReaderAyah={onOpenReaderAyah}
                    />
                    <div className="flex flex-wrap items-center justify-start gap-2">
                      {renderQuranExtraControls(item)}
                    </div>
                  </div>
                ) : (
                  <p
                    dir="rtl"
                    className="whitespace-pre-line font-editorial leading-[2.15] text-ink"
                    style={{fontSize: `${fontSize}px`}}
                  >
                    {item.textAr}
                  </p>
                )}

                {item.noteAr && (
                  <p className="rounded-xl border border-hairline bg-canvas/55 px-3.5 py-2.5 text-[12px] leading-relaxed text-ink-secondary">
                    {item.noteAr}
                  </p>
                )}

                <div className="rounded-xl border border-hairline bg-canvas/65 px-3.5 py-2.5 text-[12px] leading-relaxed text-ink-secondary space-y-0.5">
                  <p className="font-medium text-ink">{item.sourceAr}</p>
                  {item.virtueAr && <p className="text-ink-muted">{item.virtueAr}</p>}
                </div>

                <RuqyahActionBar
                  count={count}
                  onCopy={() => onCopyItem(item)}
                  onShare={() => onShareItem(item)}
                  onReset={() => onResetSingleItem(item)}
                />
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
