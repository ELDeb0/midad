import React, {useCallback, useEffect, useState} from 'react';
import {Check, ChevronLeft, RotateCcw} from 'lucide-react';
import {POST_PRAYER_TASBIH_SEQUENCE} from '../../../data/adhkarData';
import {
  POST_PRAYER_KEYS,
  POST_PRAYER_SYNC_EVENT,
  getAllPostPrayerProgressToday,
  getLocalDateKey,
  resetPostPrayerProgress,
  savePostPrayerTasbihCount,
  type PostPrayerKey,
} from '../../../services/adhkarProgressService';
import {PRAYER_LABELS_AR, markPostPrayerTasbihDone} from '../../../services/prayerService';
import type {AdhkarProgressRecord} from '../../../types';
import {AnimatedTasbih} from './AnimatedTasbih';

export interface SharedPostPrayerTasbihProps {
  /** Default prayer pill to select (typically current or most recently passed fard prayer) */
  defaultPrayer?: PostPrayerKey;
  /** Compact mode when embedded inside Home Sanctuary focal card */
  compact?: boolean;
  /** Optional link to open full post-prayer adhkar list (/adhkar/post-prayer) */
  onOpenFullAdhkar?: () => void;
  /** Called whenever a prayer completes its post-prayer tasbih */
  onPrayerCompleted?: (prayer: PostPrayerKey) => void;
  onToast?: (msg: string) => void;
}

/**
 * Shared Post-Prayer Tasbih card synced live between `/` and `/prayer` via IndexedDB
 * (`${localDate}:post-prayer:${prayer}`) and custom DOM sync events.
 */
export const SharedPostPrayerTasbih: React.FC<SharedPostPrayerTasbihProps> = ({
  defaultPrayer = 'fajr',
  compact = false,
  onOpenFullAdhkar,
  onPrayerCompleted,
  onToast,
}) => {
  const dateKey = getLocalDateKey();
  const [selectedPrayer, setSelectedPrayer] = useState<PostPrayerKey>(defaultPrayer);
  const [progressByPrayer, setProgressByPrayer] = useState<
    Partial<Record<PostPrayerKey, AdhkarProgressRecord>>
  >({});

  useEffect(() => {
    setSelectedPrayer(defaultPrayer);
  }, [defaultPrayer]);

  const hydrate = useCallback(async () => {
    const map = await getAllPostPrayerProgressToday(dateKey);
    setProgressByPrayer(map);
  }, [dateKey]);

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onSync = (ev: Event) => {
      const detail = (ev as CustomEvent<{prayer: PostPrayerKey; dateKey: string; record: AdhkarProgressRecord}>).detail;
      if (!detail || detail.dateKey !== dateKey) return;
      setProgressByPrayer((prev) => ({...prev, [detail.prayer]: detail.record}));
    };
    window.addEventListener(POST_PRAYER_SYNC_EVENT, onSync as EventListener);
    return () => window.removeEventListener(POST_PRAYER_SYNC_EVENT, onSync as EventListener);
  }, [dateKey]);

  const activeRec = progressByPrayer[selectedPrayer];
  const isCompleted = Boolean(activeRec?.completed);
  const prayerLabel = PRAYER_LABELS_AR[selectedPrayer];

  const handleCountChange = (stepId: string, count: number) => {
    void savePostPrayerTasbihCount(
      selectedPrayer,
      stepId,
      count,
      POST_PRAYER_TASBIH_SEQUENCE,
      dateKey
    ).then((next) => {
      setProgressByPrayer((prev) => ({...prev, [selectedPrayer]: next}));
    });
  };

  const handleReset = () => {
    void resetPostPrayerProgress(selectedPrayer, dateKey).then((cleared) => {
      setProgressByPrayer((prev) => ({...prev, [selectedPrayer]: cleared}));
      void markPostPrayerTasbihDone(selectedPrayer, false, dateKey);
      onToast?.(`أُعيد ضبط تسبيحات صلاة ${prayerLabel}`);
    });
  };

  const handleComplete = () => {
    void markPostPrayerTasbihDone(selectedPrayer, true, dateKey);
    onPrayerCompleted?.(selectedPrayer);
    onToast?.(`تقبل الله طاعتك — أتممت تسبيحات ${prayerLabel}`);
  };

  return (
    <div className="space-y-4">
      {/* 5 Hairline Prayer Selector Pills */}
      <div
        role="tablist"
        aria-label="اختيار الصلاة لتسبيحات ما بعد الصلاة"
        className="flex flex-wrap items-center gap-1.5"
      >
        {POST_PRAYER_KEYS.map((prayer) => {
          const active = prayer === selectedPrayer;
          const done = Boolean(progressByPrayer[prayer]?.completed);
          return (
            <button
              key={prayer}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedPrayer(prayer)}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                  : 'border-hairline bg-canvas text-ink-secondary hover:border-hairline-strong hover:text-ink'
              }`}
            >
              <span>{PRAYER_LABELS_AR[prayer]}</span>
              {done && (
                <span
                  aria-label="مكتملة"
                  className="h-1.5 w-1.5 rounded-full bg-[var(--midad-accent)]"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Completion State or Animated Tasbih */}
      {isCompleted ? (
        <div className="rounded-2xl border border-[var(--midad-accent)]/40 bg-accent-soft/35 p-6 text-center space-y-3">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full border border-[var(--midad-accent)]/50 bg-canvas text-accent">
            <Check size={20} strokeWidth={1.7} />
          </div>
          <div className="space-y-1">
            <p className="font-editorial text-[20px] text-ink">
              تقبل الله طاعتك — أتممت تسبيحات {prayerLabel}
            </p>
            <p className="text-[12px] text-ink-secondary">
              محفوظة تلقائياً لهذا اليوم ومشتركة مع الصفحة الرئيسية
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas px-4 text-[12px] text-ink hover:border-[var(--midad-accent)] cursor-pointer"
            >
              <RotateCcw size={13} strokeWidth={1.5} />
              <span>إعادة</span>
            </button>
            {onOpenFullAdhkar && (
              <button
                type="button"
                onClick={onOpenFullAdhkar}
                className="inline-flex min-h-[42px] items-center gap-1 rounded-full border border-[var(--midad-accent)]/45 bg-accent-soft px-4 text-[12px] font-medium text-accent cursor-pointer"
              >
                <span>أذكار ما بعد الصلاة كاملة</span>
                <ChevronLeft size={14} strokeWidth={1.5} />
              </button>
            )}
          </div>
        </div>
      ) : (
        <>
          <AnimatedTasbih
            compact={compact}
            syncKey={`${dateKey}:${selectedPrayer}:${activeRec?.updatedAt ? 'saved' : 'empty'}`}
            steps={POST_PRAYER_TASBIH_SEQUENCE}
            initialCounts={activeRec?.counts}
            onCountChange={handleCountChange}
            onReset={handleReset}
            onSequenceComplete={handleComplete}
          />
          {onOpenFullAdhkar && (
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={onOpenFullAdhkar}
                className="inline-flex items-center gap-1 text-[12px] text-accent hover:underline cursor-pointer min-h-[36px]"
              >
                <span>عرض أذكار ما بعد الصلاة الكاملة</span>
                <ChevronLeft size={14} strokeWidth={1.5} />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
};
