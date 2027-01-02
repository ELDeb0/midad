import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  ChevronLeft,
  Clock,
  Headphones,
  Settings2,
  Sparkles,
  X,
} from 'lucide-react';
import {motion} from 'framer-motion';
import {
  formatMushafNumber,
  getDailyContemplationVerse,
  getGentleGreeting,
} from '../../utils';
import {
  formatRelativeArabicTime,
  type LastListenedState,
  type LastReadState,
} from '../../services/readingProgress';
import type {
  AdhkarCategoryId,
  AdhkarProgressRecord,
  DailyWirdKind,
  DailyWirdRecord,
  PrayerDaySchedule,
  PrayerLogRecord,
  PrayerSettings,
  TypographySettings,
} from '../../types';
import {MidadLogo} from '../brand/MidadBrand';
import {HairlineRule, SilkBookmarkRibbon} from '../icons/MidadGeometry';
import {
  PRAYER_LABELS_AR,
  PRAYER_SETTINGS_UPDATED_EVENT,
  adjustHijriDay,
  applyMinuteOffsets,
  computeActivePrayerWindow,
  computeAdhkarWindow,
  computePostPrayerTasbihSlot,
  formatCountdownAr,
  getOrFetchPrayerMonth,
  getPrayerLog,
  loadPrayerSettings,
  markPostPrayerTasbihDone,
} from '../../services/prayerService';
import {resolveLocationInTimezoneNow} from '../../services/prayerLocationService';
import {
  computeCategoryCompletionRatio,
  getAdhkarProgress,
  getLocalDateKey,
} from '../../services/adhkarProgressService';
import {
  DEFAULT_DAILY_WIRD,
  getDailyWird,
  saveDailyWirdConfig,
  toggleDailyWirdToday,
} from '../../services/dailyWirdService';
import {computeWorshipCues, getArabicWeekdayName} from '../../services/worshipCues';
import {SharedPostPrayerTasbih} from '../../features/adhkar';
import {HomeSadaqahSection} from '../../features/sadaqah/components/HomeSadaqahSection';
import {toArabicIndicDigits} from '../../utils/bidi';

interface HomeSanctuaryProps {
  lastRead: LastReadState;
  hasSavedLastRead: boolean;
  lastListened: LastListenedState | null;
  typography: TypographySettings;
  khatmaSummary?: {labelAr: string; progressPercent: number} | null;
  onContinueReading: () => void;
  onContinueListening: (ayahKey: string, pageNumber: number) => void;
  onOpenSurah: (pageNumber: number, ayahKey?: string | null) => void;
  onOpenIndex: () => void;
  onOpenAdhkar: (categoryId?: AdhkarCategoryId | null) => void;
  onOpenPrayer: () => void;
  onOpenKhatma: () => void;
  onOpenDownloads: () => void;
  onOpenSadaqah?: () => void;
  onOpenSadaqahWall?: () => void;
  onOpenSadaqahSubmit?: () => void;
  onOpenSadaqahDuas?: () => void;
  onToast?: (msg: string) => void;
}

/**
 * Calm Home Sanctuary — 6 quiet editorial anchors:
 * 1) Brand header + live Hijri/Next Prayer context line (tappable -> /prayer)
 * 2) Canonical Continue Reading Card (+ whisper-quiet last listened link)
 * 3) Smart Time-Aware Live Slot (Priority 1: Automatic Post-Prayer Tasbih; Priority 2: Morning/Evening Adhkar)
 * 4) Compact side-by-side Khatma + Daily Wird summary strip
 * 5) Single calm worship cue line + quiet contemplation verse
 * 6) Clean quick-jump strip
 */
export const HomeSanctuary: React.FC<HomeSanctuaryProps> = ({
  lastRead,
  hasSavedLastRead,
  lastListened,
  typography,
  khatmaSummary = null,
  onContinueReading,
  onContinueListening,
  onOpenSurah,
  onOpenIndex,
  onOpenAdhkar,
  onOpenPrayer,
  onOpenKhatma,
  onOpenDownloads,
  onOpenSadaqah,
  onOpenSadaqahWall,
  onOpenSadaqahSubmit,
  onOpenSadaqahDuas,
  onToast,
}) => {
  const greeting = getGentleGreeting();
  const contemplation = getDailyContemplationVerse();
  const useAr = typography.useArabicIndicNumerals;
  const relativeTime = hasSavedLastRead
    ? formatRelativeArabicTime(lastRead.updatedAt, useAr)
    : '';
  const showDifferentListened = Boolean(
    lastListened && lastListened.surahNumber !== lastRead.surahNumber
  );
  const progressRatio = Math.max(0.015, Math.min(1, lastRead.pageNumber / 604));

  // ---- Local worship & prayer snapshot ----
  const [prayerSettings, setPrayerSettings] = useState<PrayerSettings>(() => loadPrayerSettings());
  const [todaySchedule, setTodaySchedule] = useState<PrayerDaySchedule | null>(null);
  const [prayerLog, setPrayerLog] = useState<PrayerLogRecord | null>(null);
  const [adhkarProg, setAdhkarProg] = useState<Record<string, AdhkarProgressRecord>>({});
  const [dailyWird, setDailyWird] = useState<DailyWirdRecord>(DEFAULT_DAILY_WIRD);
  const [slotPeekAdhkar, setSlotPeekAdhkar] = useState(false);
  const [wirdSheetOpen, setWirdSheetOpen] = useState(false);
  const [wirdDraftKind, setWirdDraftKind] = useState<DailyWirdKind>('pages');
  const [wirdDraftVal, setWirdDraftVal] = useState<number>(2);
  const [nowDate, setNowDate] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowDate(new Date());
    }, 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const nowMinutes = useMemo(() => {
    if (!prayerSettings.location?.timezone) {
      return nowDate.getHours() * 60 + nowDate.getMinutes();
    }
    return resolveLocationInTimezoneNow(prayerSettings.location.timezone, nowDate).nowMinutes;
  }, [nowDate, prayerSettings.location?.timezone]);

  const hydrateWorship = useCallback(async () => {
    const settings = loadPrayerSettings();
    setPrayerSettings(settings);
    const tzSnap = settings.location
      ? resolveLocationInTimezoneNow(settings.location.timezone, new Date())
      : null;
    const prayerDateKey = tzSnap?.dateKey ?? getLocalDateKey();
    const [pLog, amProg, pmProg, ppProg, wird] = await Promise.all([
      getPrayerLog(prayerDateKey),
      getAdhkarProgress('morning'),
      getAdhkarProgress('evening'),
      getAdhkarProgress('post-prayer'),
      getDailyWird(),
    ]);
    setPrayerLog(pLog);
    setAdhkarProg({morning: amProg, evening: pmProg, 'post-prayer': ppProg});
    setDailyWird(wird);
    setWirdDraftKind(wird.kind);
    setWirdDraftVal(wird.targetValue);

    if (settings.location && tzSnap) {
      const {record} = await getOrFetchPrayerMonth(
        settings.location,
        tzSnap.year,
        tzSnap.month,
        settings.methodId,
        settings.asrSchool
      );
      const found = record?.days.find((d) => d.dateKey === tzSnap.dateKey) ?? null;
      setTodaySchedule(found);
    } else {
      setTodaySchedule(null);
    }
  }, []);

  useEffect(() => {
    void hydrateWorship();
    const onPrayerChange = () => {
      void hydrateWorship();
    };
    window.addEventListener(PRAYER_SETTINGS_UPDATED_EVENT, onPrayerChange);
    window.addEventListener('storage', onPrayerChange);
    return () => {
      window.removeEventListener(PRAYER_SETTINGS_UPDATED_EVENT, onPrayerChange);
      window.removeEventListener('storage', onPrayerChange);
    };
  }, [hydrateWorship]);

  const adjustedTimings = useMemo(() => {
    if (!todaySchedule) return null;
    return applyMinuteOffsets(todaySchedule.timings, prayerSettings.minuteOffsets);
  }, [prayerSettings.minuteOffsets, todaySchedule]);

  const activeWindow = useMemo(() => {
    if (!adjustedTimings) return null;
    return computeActivePrayerWindow(adjustedTimings, nowMinutes);
  }, [adjustedTimings, nowMinutes]);

  const adjustedHijri = useMemo(() => {
    if (!todaySchedule) return null;
    return adjustHijriDay(todaySchedule, prayerSettings.hijriOffset);
  }, [prayerSettings.hijriOffset, todaySchedule]);

  const postPrayerSlot = useMemo(() => {
    if (!adjustedTimings) return null;
    return computePostPrayerTasbihSlot(
      adjustedTimings,
      nowMinutes,
      prayerSettings.postPrayerWindowMinutes,
      prayerLog?.postPrayerTasbihDone ?? {}
    );
  }, [adjustedTimings, nowMinutes, prayerLog?.postPrayerTasbihDone, prayerSettings.postPrayerWindowMinutes]);

  const recommendedAdhkarId: 'morning' | 'evening' = useMemo(() => {
    if (adjustedTimings) {
      return computeAdhkarWindow(
        adjustedTimings,
        nowMinutes,
        prayerSettings.morningAdhkarCutoff,
        prayerSettings.eveningAdhkarStart
      );
    }
    // Gentle clock-based fallback when city isn't configured yet
    return nowMinutes >= 240 && nowMinutes < 900 ? 'morning' : 'evening';
  }, [adjustedTimings, nowMinutes, prayerSettings.eveningAdhkarStart, prayerSettings.morningAdhkarCutoff]);

  const topCue = useMemo(() => {
    if (!todaySchedule || !adjustedHijri) return null;
    const cues = computeWorshipCues({
      weekdayIndex: todaySchedule.weekdayIndex,
      hijriDay: adjustedHijri.day,
      hijriMonth: todaySchedule.hijriMonthNumber,
      currentPrayer: activeWindow?.currentPrayer ?? null,
    });
    return cues[0] ?? null;
  }, [activeWindow?.currentPrayer, adjustedHijri, todaySchedule]);

  const todayKey = getLocalDateKey();
  const wirdDoneToday = (dailyWird.log[todayKey] ?? 0) >= dailyWird.targetValue;
  const activeAdhkarRatio = computeCategoryCompletionRatio(
    recommendedAdhkarId,
    adhkarProg[recommendedAdhkarId]
  );

  const handleToggleWird = async () => {
    const updated = await toggleDailyWirdToday(todayKey);
    setDailyWird(updated);
    const doneNow = (updated.log[todayKey] ?? 0) >= updated.targetValue;
    onToast?.(doneNow ? 'سُجّل ورد اليوم، تقبّل الله منك' : 'أُلغي تسجيل ورد اليوم');
  };

  const handleSaveWirdConfig = async () => {
    const options =
      wirdDraftKind === 'surah'
        ? {linkedSurahNumber: 67, linkedPageNumber: 562, surahNameAr: 'سورة الملك'}
        : undefined;
    const saved = await saveDailyWirdConfig(wirdDraftKind, wirdDraftVal, options);
    setDailyWird(saved);
    setWirdSheetOpen(false);
    onToast?.(`تم تحديث الورد اليومي: ${saved.targetLabelAr}`);
  };

  const handlePostPrayerComplete = async () => {
    if (!postPrayerSlot) return;
    const updated = await markPostPrayerTasbihDone(postPrayerSlot.prayer, true, todayKey);
    setPrayerLog(updated);
    onToast?.(`تقبّل الله أذكار ما بعد صلاة ${PRAYER_LABELS_AR[postPrayerSlot.prayer]}`);
  };

  const showPostPrayerActive = Boolean(postPrayerSlot && !slotPeekAdhkar);

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 md:px-10 pt-7 md:pt-12 pb-bottom-stack space-y-6 md:space-y-8">
      {/* Anchor 1: Brand Bar + Live Hijri / Next Prayer Context Line */}
      <motion.header
        initial={{opacity: 0, y: 6}}
        animate={{opacity: 1, y: 0}}
        transition={{duration: 0.28, ease: [0.16, 1, 0.3, 1]}}
        className="space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="hidden md:flex items-center">
            <MidadLogo size={32} variant="lockup" showLatinOnDesktop />
          </div>

          <button
            type="button"
            onClick={onOpenPrayer}
            className="inline-flex min-h-[38px] items-center gap-2 rounded-full border border-hairline bg-sheet px-3.5 text-[12px] text-ink-secondary transition-colors hover:border-[var(--midad-accent)]/45 hover:text-ink cursor-pointer"
          >
            <Clock size={13} strokeWidth={1.5} className="text-accent shrink-0" />
            {todaySchedule && adjustedHijri && activeWindow ? (
              <span>
                {getArabicWeekdayName(todaySchedule.weekdayIndex)} {toArabicIndicDigits(adjustedHijri.day)}{' '}
                {adjustedHijri.monthAr}
                <span className="mx-1.5 opacity-50">•</span>
                <span className="text-accent font-medium">
                  {PRAYER_LABELS_AR[activeWindow.nextPrayer]} {formatCountdownAr(activeWindow.nextMinutesUntil)}
                </span>
              </span>
            ) : (
              <span>اضبط مدينتك لمواقيت الصلاة</span>
            )}
          </button>
        </div>

        <div className="space-y-1">
          <h1 className="font-editorial text-2xl sm:text-3xl md:text-[36px] font-bold text-ink leading-[1.35]">
            {greeting.greetingAr}
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed max-w-lg">
            {greeting.subtitleAr}
          </p>
        </div>
      </motion.header>

      {/* Anchor 2: Canonical Continue Reading Card */}
      <motion.section
        aria-labelledby="continue-reading-heading"
        initial={{opacity: 0, y: 8}}
        animate={{opacity: 1, y: 0}}
        transition={{duration: 0.32, delay: 0.04, ease: [0.16, 1, 0.3, 1]}}
        className="space-y-2.5"
      >
        <div
          role="button"
          tabIndex={0}
          onClick={onContinueReading}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onContinueReading();
            }
          }}
          className="group relative w-full text-right bg-sheet border border-hairline rounded-2xl px-6 sm:px-8 pt-6 pb-6 overflow-hidden transition-colors hover:border-[var(--midad-accent)]/45 cursor-pointer"
        >
          <SilkBookmarkRibbon className="absolute top-0 end-6 sm:end-8 text-accent" />

          <div className="space-y-4">
            <div className="space-y-1.5 pe-8">
              <div className="flex items-center gap-2 text-xs text-ink-muted">
                <span>{hasSavedLastRead ? 'موضع التوقف الحالي' : 'بداية القراءة'}</span>
                {relativeTime && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{relativeTime}</span>
                  </>
                )}
              </div>
              <h2
                id="continue-reading-heading"
                className="font-editorial text-3xl md:text-[34px] font-bold text-ink leading-[1.35]"
              >
                {lastRead.surahNameAr}
              </h2>
              <p className="text-xs text-ink-muted flex flex-wrap items-center gap-2">
                <span>آية {formatMushafNumber(lastRead.ayahNumber, useAr)}</span>
                <span aria-hidden="true">•</span>
                <span>صفحة {formatMushafNumber(lastRead.pageNumber, useAr)}</span>
                <span aria-hidden="true">•</span>
                <span>الجزء {formatMushafNumber(lastRead.juzNumber, useAr)}</span>
              </p>
            </div>

            <div className="flex items-center justify-between gap-4 pt-1">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onContinueReading();
                }}
                className="inline-flex items-center justify-center gap-2.5 px-6 min-h-[48px] rounded-full bg-[var(--midad-accent)] text-[var(--midad-on-accent)] font-medium text-sm hover:opacity-90 transition-opacity cursor-pointer"
              >
                <BookOpen size={16} strokeWidth={1.6} />
                <span>{hasSavedLastRead ? 'متابعة القراءة' : 'ابدأ القراءة'}</span>
                <ArrowLeft size={15} strokeWidth={1.6} />
              </button>

              <span className="text-[11px] text-ink-muted bidi-ltr font-mono-tabular">
                {lastRead.progressPercent}%
              </span>
            </div>
          </div>

          <div
            aria-hidden="true"
            className="absolute bottom-0 inset-x-0 h-[2px] bg-[var(--midad-hairline-strong)]"
          >
            <div
              className="h-full bg-[var(--midad-accent)] transition-transform duration-500 origin-right"
              style={{width: '100%', transform: `scaleX(${progressRatio})`}}
            />
          </div>
        </div>

        {showDifferentListened && lastListened && (
          <div className="px-1">
            <button
              type="button"
              onClick={() =>
                onContinueListening(
                  `${lastListened.surahNumber}:${lastListened.ayahNumber}`,
                  lastListened.pageNumber
                )
              }
              className="inline-flex items-center gap-2 text-xs text-ink-muted hover:text-accent transition-colors cursor-pointer min-h-[32px]"
            >
              <Headphones size={13} strokeWidth={1.5} className="text-accent/80" />
              <span>آخر استماع: {lastListened.surahNameAr}</span>
            </button>
          </div>
        )}
      </motion.section>

      {/* Anchor 3: Smart Time-Aware Live Slot (Max 1 active focal card) */}
      <section aria-label="الذكر المقترح الآن">
        {showPostPrayerActive && postPrayerSlot ? (
          <div className="rounded-2xl border border-[var(--midad-accent)]/45 bg-sheet p-5 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles size={15} strokeWidth={1.5} className="text-accent" />
                <h2 className="text-[15px] font-medium text-ink">
                  تسبيح ما بعد صلاة {PRAYER_LABELS_AR[postPrayerSlot.prayer]}
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSlotPeekAdhkar(true)}
                  className="min-h-[34px] rounded-full border border-hairline px-3 text-[11px] text-ink-secondary hover:text-ink"
                >
                  {recommendedAdhkarId === 'morning' ? 'أذكار الصباح' : 'أذكار المساء'}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenAdhkar('post-prayer')}
                  className="text-[11px] text-accent hover:underline"
                >
                  كاملة
                </button>
              </div>
            </div>

            <SharedPostPrayerTasbih
              compact
              defaultPrayer={postPrayerSlot.prayer}
              onOpenFullAdhkar={() => onOpenAdhkar('post-prayer')}
              onPrayerCompleted={() => void handlePostPrayerComplete()}
              onToast={onToast}
            />
          </div>
        ) : (
          <div className="rounded-2xl border border-hairline bg-sheet p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onOpenAdhkar(recommendedAdhkarId)}
                className="flex min-w-0 flex-1 items-center gap-3.5 text-right cursor-pointer"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--midad-accent)]/35 bg-accent-soft text-accent">
                  <Sparkles size={18} strokeWidth={1.45} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-medium text-ink">
                      {recommendedAdhkarId === 'morning' ? 'أذكار الصباح' : 'أذكار المساء'}
                    </span>
                    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">
                      مقترح الآن
                    </span>
                  </div>
                  <p className="mt-0.5 text-[12px] text-ink-muted">
                    {activeAdhkarRatio.ratio >= 1
                      ? 'أتممت أذكار هذا الوقت — تقبّل الله منك'
                      : `${toArabicIndicDigits(activeAdhkarRatio.doneSteps)} من ${toArabicIndicDigits(activeAdhkarRatio.totalSteps)} تسبيحة`}
                  </p>
                  <div className="mt-2 h-[2px] w-full max-w-[200px] overflow-hidden rounded-full bg-[var(--midad-hairline-strong)]/60">
                    <div
                      className="h-full bg-[var(--midad-accent)] transition-[width] duration-300"
                      style={{width: `${Math.round(activeAdhkarRatio.ratio * 100)}%`}}
                    />
                  </div>
                </div>
              </button>

              <div className="flex items-center gap-2">
                {postPrayerSlot && slotPeekAdhkar && (
                  <button
                    type="button"
                    onClick={() => setSlotPeekAdhkar(false)}
                    className="min-h-[38px] rounded-full border border-hairline px-3 text-[11px] text-accent"
                  >
                    تسبيح الصلاة
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenAdhkar(recommendedAdhkarId)}
                  aria-label="فتح الأذكار"
                  className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-hairline text-ink-secondary hover:text-ink"
                >
                  <ChevronLeft size={16} strokeWidth={1.5} />
                </button>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Anchor 4: Side-by-side compact summary strip (Khatma + Daily Wird) */}
      <section aria-label="الختمة والورد اليومي" className="rounded-2xl border border-hairline bg-sheet">
        <div className="grid grid-cols-1 divide-y divide-[var(--midad-hairline)] sm:grid-cols-2 sm:divide-y-0 sm:divide-x sm:divide-x-reverse">
          {/* Khatma */}
          <button
            type="button"
            onClick={onOpenKhatma}
            className="flex min-h-[78px] items-center justify-between gap-3 px-5 py-4 text-right hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <p className="text-[11px] text-ink-muted">الختمة</p>
              <p className="mt-0.5 truncate text-[14px] font-medium text-ink">
                {khatmaSummary?.labelAr ?? 'ابدأ ختمة مرنة'}
              </p>
              <p className="mt-0.5 text-[11px] tabular-nums text-accent">
                {khatmaSummary ? `التقدّم ${toArabicIndicDigits(khatmaSummary.progressPercent)}٪` : 'خطة هادئة دون ضغط'}
              </p>
            </div>
            <ChevronLeft size={16} strokeWidth={1.45} className="shrink-0 text-ink-muted" />
          </button>

          {/* Daily Wird */}
          <div className="flex min-h-[78px] items-center justify-between gap-3 px-5 py-4">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <p className="text-[11px] text-ink-muted">الورد اليومي</p>
                <button
                  type="button"
                  onClick={() => setWirdSheetOpen(true)}
                  aria-label="تعديل الورد اليومي"
                  className="inline-flex h-6 w-6 items-center justify-center rounded-full text-ink-muted hover:text-accent"
                >
                  <Settings2 size={12} strokeWidth={1.5} />
                </button>
              </div>
              <p className="mt-0.5 truncate text-[14px] font-medium text-ink">
                {dailyWird.targetLabelAr}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-muted">
                {wirdDoneToday ? 'تمّ ورد اليوم بحمد الله' : 'اضغط الدائرة عند الإتمام'}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleToggleWird()}
              aria-pressed={wirdDoneToday}
              aria-label={wirdDoneToday ? 'تمّ الورد اليومي' : 'تسجيل إتمام الورد اليومي'}
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full border transition-colors cursor-pointer ${
                wirdDoneToday
                  ? 'border-[var(--midad-accent)] bg-[var(--midad-accent)] text-[var(--midad-on-accent)]'
                  : 'border-hairline-strong text-ink-muted hover:border-[var(--midad-accent)] hover:text-accent'
              }`}
            >
              <Check size={18} strokeWidth={1.9} className={wirdDoneToday ? 'opacity-100' : 'opacity-35'} />
            </button>
          </div>
        </div>
      </section>

      {/* Anchor 5: Single Calm Worship Prompt Line + One Quiet Contemplation Verse */}
      {topCue && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-hairline bg-sheet/60 px-4 py-3 text-[12px]">
          <p className="text-ink-secondary">
            <span className="font-medium text-accent">{topCue.titleAr}</span>
            <span className="mx-1.5 opacity-45">•</span>
            <span>{topCue.subtitleAr}</span>
          </p>
          {topCue.linkedSurah && (
            <button
              type="button"
              onClick={() => onOpenSurah(topCue.linkedSurah === 18 ? 293 : 562, `${topCue.linkedSurah}:1`)}
              className="text-accent hover:underline shrink-0"
            >
              اقرأها
            </button>
          )}
        </div>
      )}

      <HairlineRule withEmblem />

      <section aria-labelledby="contemplation-heading" className="text-center space-y-3 py-1">
        <h2 id="contemplation-heading" className="text-xs text-ink-muted tracking-wide">
          آية للوقوف
        </h2>
        <button
          type="button"
          onClick={() => onOpenSurah(contemplation.pageNumber, contemplation.ayahKey)}
          className="block mx-auto max-w-2xl space-y-2.5 hover:opacity-85 transition-opacity cursor-pointer"
        >
          <p
            className="font-quran text-ink leading-[2.3]"
            style={{fontSize: `${1.58 * typography.quranFontScale}rem`}}
          >
            {contemplation.textUthmani}
          </p>
          <p className="text-xs text-ink-muted">
            سورة {contemplation.surahNameAr} · آية{' '}
            {formatMushafNumber(contemplation.ayahNumber, useAr)}
          </p>
        </button>
      </section>

      {/* Dignified Fair-Shuffled Sadaqah Jariyah Preview */}
      {(onOpenSadaqahWall || onOpenSadaqah) && (
        <HomeSadaqahSection
          onOpenWall={onOpenSadaqahWall ?? onOpenSadaqah!}
          onOpenSubmit={onOpenSadaqahSubmit ?? onOpenSadaqah!}
          onOpenDuas={onOpenSadaqahDuas ?? onOpenSadaqah!}
          onReadQuranPage={onContinueReading}
          onToast={onToast}
        />
      )}

      {/* Anchor 6: Clean Quick-Jump Strip */}
      <section aria-label="انتقالات سريعة">
        <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
          {[
            {label: 'المصحف', onClick: onContinueReading},
            {label: 'الفهرس', onClick: onOpenIndex},
            {label: 'كل الأذكار', onClick: () => onOpenAdhkar(null)},
            {label: 'جدول الصلاة', onClick: onOpenPrayer},
            {label: 'التحميلات أوفلاين', onClick: onOpenDownloads},
          ].map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className="min-h-[44px] px-4 rounded-full bg-sheet border border-hairline text-xs text-ink-secondary hover:text-ink hover:border-hairline-strong transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {/* Inline Daily Wird Configurator Sheet */}
      {wirdSheetOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="تخصيص الورد اليومي"
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
        >
          <div className="w-full max-w-md rounded-t-3xl border border-hairline bg-sheet p-6 sm:rounded-3xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-[16px] font-medium text-ink">تخصيص الورد اليومي</h3>
              <button
                type="button"
                onClick={() => setWirdSheetOpen(false)}
                aria-label="إغلاق"
                className="flex h-10 w-10 items-center justify-center rounded-full border border-hairline text-ink-secondary"
              >
                <X size={16} strokeWidth={1.5} />
              </button>
            </div>

            <div className="mb-4 flex gap-2">
              {[
                {id: 'pages' as const, label: 'صفحات'},
                {id: 'minutes' as const, label: 'دقائق'},
                {id: 'surah' as const, label: 'سورة الملك'},
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setWirdDraftKind(opt.id);
                    setWirdDraftVal(opt.id === 'minutes' ? 15 : opt.id === 'pages' ? 2 : 1);
                  }}
                  className={`min-h-[44px] flex-1 rounded-xl border text-[13px] transition-colors ${
                    wirdDraftKind === opt.id
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                      : 'border-hairline text-ink-secondary'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {wirdDraftKind !== 'surah' && (
              <div className="mb-5 flex items-center justify-between gap-4 rounded-xl border border-hairline bg-canvas px-4 py-3">
                <span className="text-[13px] text-ink-secondary">
                  {wirdDraftKind === 'pages' ? 'عدد الصفحات' : 'عدد الدقائق'}
                </span>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setWirdDraftVal((v) => Math.max(1, v - (wirdDraftKind === 'minutes' ? 5 : 1)))}
                    className="h-9 w-9 rounded-full border border-hairline text-ink"
                  >
                    -
                  </button>
                  <span className="w-8 text-center font-mono-tabular text-[16px] text-ink">
                    {wirdDraftVal}
                  </span>
                  <button
                    type="button"
                    onClick={() => setWirdDraftVal((v) => Math.min(120, v + (wirdDraftKind === 'minutes' ? 5 : 1)))}
                    className="h-9 w-9 rounded-full border border-hairline text-ink"
                  >
                    +
                  </button>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleSaveWirdConfig()}
              className="min-h-[50px] w-full rounded-full bg-[var(--midad-accent)] text-[14px] font-medium text-[var(--midad-on-accent)]"
            >
              حفظ الورد اليومي
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
