import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {MapPin, Settings} from 'lucide-react';
import {MidadLogo} from '../../components/brand/MidadBrand';
import {DISPLAY_MOSQUE_ADHKAR} from '../../data/displayContentData';
import {wakeLockBridge} from '../../platform/nativeBridge';
import {
  playNotificationSound,
  unlockNotificationAudio,
} from '../../services/notificationSound';
import {
  ALL_PRAYER_ROWS,
  PRAYER_LABELS_AR,
  PRAYER_SETTINGS_UPDATED_EVENT,
  getOrFetchPrayerMonth,
  loadPrayerSettings,
} from '../../services/prayerService';
import {
  addDaysToTimezoneDateKey,
  resolveLocationInTimezoneNow,
} from '../../services/prayerLocationService';
import type {PrayerDaySchedule, PrayerSettings} from '../../types';
import {toArabicIndicDigits} from '../../utils/bidi';
import {DisplayControlBar} from './components/DisplayControlBar';
import {DisplaySettingsDrawer} from './components/DisplaySettingsDrawer';
import {
  cycleDisplayTheme,
  loadDisplaySettings,
  saveDisplaySettings,
  type DisplaySettings,
} from './utils/displaySettings';
import {
  computeDimScrimOpacity,
  computeOledMicroShift,
  formatClockDisplay,
  formatCountdownHMS,
  formatCountdownMS,
  formatDisplayDatesAr,
  formatPrayerSlotTime,
  resolveDisplayPrayerState,
} from './utils/displayTiming';
import {
  loadAvailableDisplayVerses,
  type LoadedDisplayVerse,
} from './utils/displayVerseLoader';

interface DisplayPageProps {
  onOpenPrayer: () => void;
  onExitDisplay: () => void;
  onToast?: (msg: string) => void;
}

function toTzDateKey(d: Date, timezone?: string | null): string {
  return resolveLocationInTimezoneNow(timezone, d).dateKey;
}

export const DisplayPage: React.FC<DisplayPageProps> = ({
  onOpenPrayer,
  onExitDisplay,
  onToast,
}) => {
  const displayRootRef = useRef<HTMLDivElement | null>(null);
  const [settings, setSettings] = useState<DisplaySettings>(() => loadDisplaySettings());
  const [prayerSettings, setPrayerSettings] = useState<PrayerSettings>(() =>
    loadPrayerSettings()
  );

  const [now, setNow] = useState<Date>(() => new Date());
  const [todaySchedule, setTodaySchedule] = useState<PrayerDaySchedule | null>(null);
  const [tomorrowSchedule, setTomorrowSchedule] = useState<PrayerDaySchedule | null>(null);
  const [scheduleLoading, setScheduleLoading] = useState<boolean>(false);

  const [verses, setVerses] = useState<LoadedDisplayVerse[]>([]);
  const [itemIndex, setItemIndex] = useState<number>(0);
  const [itemFading, setItemFading] = useState<boolean>(false);

  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [controlsVisible, setControlsVisible] = useState<boolean>(true);
  const [barFocused, setBarFocused] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const lastChimeKeyRef = useRef<string | null>(null);
  const lastDateKeyRef = useRef<string>(
    toTzDateKey(new Date(), prayerSettings.location?.timezone)
  );
  const hideControlsTimerRef = useRef<number | null>(null);
  const fadeSwapTimerRef = useRef<number | null>(null);
  const rotateElapsedSecRef = useRef<number>(0);

  const fullscreenSupported =
    typeof document !== 'undefined' &&
    typeof document.documentElement?.requestFullscreen === 'function';

  const updateSettings = useCallback((next: DisplaySettings) => {
    const saved = saveDisplaySettings(next);
    setSettings(saved);
  }, []);

  const revealControls = useCallback(() => {
    setControlsVisible(true);
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
    }
    hideControlsTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 5000);
  }, []);

  // Load prayer month(s) for today & tomorrow in saved location's IANA timezone
  const loadSchedules = useCallback(
    async (ps: PrayerSettings, targetDate: Date) => {
      if (!ps.location) {
        setTodaySchedule(null);
        setTomorrowSchedule(null);
        return;
      }
      setScheduleLoading(true);
      try {
        const tz = ps.location.timezone;
        const todaySnap = resolveLocationInTimezoneNow(tz, targetDate);
        const tmrwSnap = addDaysToTimezoneDateKey(tz, 1, targetDate);

        const curRes = await getOrFetchPrayerMonth(
          ps.location,
          todaySnap.year,
          todaySnap.month,
          ps.methodId,
          ps.asrSchool
        );
        const nextMonthSame =
          todaySnap.year === tmrwSnap.year && todaySnap.month === tmrwSnap.month;
        const nextRes = nextMonthSame
          ? curRes
          : await getOrFetchPrayerMonth(
              ps.location,
              tmrwSnap.year,
              tmrwSnap.month,
              ps.methodId,
              ps.asrSchool
            );

        setTodaySchedule(
          curRes.record?.days.find((d) => d.dateKey === todaySnap.dateKey) ?? null
        );
        setTomorrowSchedule(
          nextRes.record?.days.find((d) => d.dateKey === tmrwSnap.dateKey) ?? null
        );
      } finally {
        setScheduleLoading(false);
      }
    },
    []
  );

  // Initial prayer schedule + verse load + Wake Lock + Fullscreen lifecycle
  useEffect(() => {
    const freshPrayerSettings = loadPrayerSettings();
    setPrayerSettings(freshPrayerSettings);
    void loadSchedules(freshPrayerSettings, new Date());

    let cancelled = false;
    void loadAvailableDisplayVerses((progressive) => {
      if (!cancelled) {
        setVerses(progressive);
      }
    }).then((loaded) => {
      if (!cancelled) {
        setVerses(loaded);
      }
    });

    void wakeLockBridge.request();
    revealControls();

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void wakeLockBridge.request();
        const ps = loadPrayerSettings();
        setPrayerSettings(ps);
        void loadSchedules(ps, new Date());
      }
    };
    const onFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    const onOnline = () => {
      void loadAvailableDisplayVerses((progressive) => {
        if (!cancelled) setVerses(progressive);
      }).then((loaded) => {
        if (!cancelled) setVerses(loaded);
      });
      const ps = loadPrayerSettings();
      void loadSchedules(ps, new Date());
    };

    const onPrayerSettingsChange = () => {
      const ps = loadPrayerSettings();
      setPrayerSettings(ps);
      lastDateKeyRef.current = toTzDateKey(new Date(), ps.location?.timezone);
      void loadSchedules(ps, new Date());
    };

    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('online', onOnline);
    window.addEventListener(PRAYER_SETTINGS_UPDATED_EVENT, onPrayerSettingsChange);
    window.addEventListener('storage', onPrayerSettingsChange);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('online', onOnline);
      window.removeEventListener(PRAYER_SETTINGS_UPDATED_EVENT, onPrayerSettingsChange);
      window.removeEventListener('storage', onPrayerSettingsChange);
      if (hideControlsTimerRef.current) {
        window.clearTimeout(hideControlsTimerRef.current);
      }
      if (fadeSwapTimerRef.current) {
        window.clearTimeout(fadeSwapTimerRef.current);
      }
      void wakeLockBridge.release();
      if (
        typeof document !== 'undefined' &&
        document.fullscreenElement &&
        typeof document.exitFullscreen === 'function'
      ) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, [loadSchedules, revealControls]);

  const activeItemsCount =
    settings.lowerMode === 'ayah_tafsir'
      ? verses.length
      : settings.lowerMode === 'adhkar'
        ? DISPLAY_MOSQUE_ADHKAR.length
        : 0;

  const stepLowerItem = useCallback(
    (delta: number) => {
      if (activeItemsCount <= 1) return;
      if (fadeSwapTimerRef.current) {
        window.clearTimeout(fadeSwapTimerRef.current);
      }
      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if (prefersReduced) {
        rotateElapsedSecRef.current = 0;
        setItemIndex((prev) => (prev + delta + activeItemsCount) % activeItemsCount);
        return;
      }
      setItemFading(true);
      fadeSwapTimerRef.current = window.setTimeout(() => {
        rotateElapsedSecRef.current = 0;
        setItemIndex((prev) => (prev + delta + activeItemsCount) % activeItemsCount);
        setItemFading(false);
      }, 280);
    },
    [activeItemsCount]
  );

  // Keep itemIndex bounded when switching lowerMode
  useEffect(() => {
    rotateElapsedSecRef.current = 0;
    setItemIndex(0);
    setItemFading(false);
  }, [settings.lowerMode, settings.rotateIntervalSec]);

  // Single 1000ms wall-clock timer: clock, midnight rollover & content rotation
  useEffect(() => {
    const id = window.setInterval(() => {
      const current = new Date();
      setNow(current);

      const dateKey = toTzDateKey(current, prayerSettings.location?.timezone);
      if (dateKey !== lastDateKeyRef.current) {
        lastDateKeyRef.current = dateKey;
        const ps = loadPrayerSettings();
        setPrayerSettings(ps);
        void loadSchedules(ps, current);
      }

      if (settings.lowerMode !== 'clock_only' && activeItemsCount > 1) {
        rotateElapsedSecRef.current += 1;
        if (rotateElapsedSecRef.current >= settings.rotateIntervalSec) {
          rotateElapsedSecRef.current = 0;
          stepLowerItem(1);
        }
      }
    }, 1000);

    return () => window.clearInterval(id);
  }, [
    activeItemsCount,
    loadSchedules,
    prayerSettings.location?.timezone,
    settings.lowerMode,
    settings.rotateIntervalSec,
    stepLowerItem,
  ]);

  const activeTimezone = prayerSettings.location?.timezone;

  const clockParts = useMemo(
    () => formatClockDisplay(now, settings.clockFormat, activeTimezone),
    [now, settings.clockFormat, activeTimezone]
  );

  const dateLabels = useMemo(
    () => formatDisplayDatesAr(now, todaySchedule, prayerSettings.hijriOffset, activeTimezone),
    [now, todaySchedule, prayerSettings.hijriOffset, activeTimezone]
  );

  const prayerState = useMemo(() => {
    if (!todaySchedule) return null;
    return resolveDisplayPrayerState({
      todaySchedule,
      tomorrowSchedule,
      minuteOffsets: prayerSettings.minuteOffsets,
      preset: settings.preset,
      iqamahMinutes: settings.iqamahMinutes,
      showRowEtiquetteReminder: settings.showRowEtiquetteReminder,
      nowDate: now,
      timezone: activeTimezone,
    });
  }, [
    todaySchedule,
    tomorrowSchedule,
    prayerSettings.minuteOffsets,
    settings.preset,
    settings.iqamahMinutes,
    settings.showRowEtiquetteReminder,
    now,
    activeTimezone,
  ]);

  const dimScrimOpacity = useMemo(
    () => computeDimScrimOpacity(settings, now, activeTimezone),
    [settings, now, activeTimezone]
  );

  const minuteTick = Math.floor(now.getTime() / 60000);
  const oledShift = useMemo(
    () =>
      computeOledMicroShift(
        minuteTick,
        settings.oledShiftEnabled && settings.theme !== 'parchment'
      ),
    [minuteTick, settings.oledShiftEnabled, settings.theme]
  );

  // Adhan single-fire chime guard
  useEffect(() => {
    const adhanKey = prayerState?.justEnteredAdhanKey;
    if (!adhanKey) return;
    if (lastChimeKeyRef.current === adhanKey) return;
    lastChimeKeyRef.current = adhanKey;
    if (settings.muted || settings.soundPreset === 'silent') return;
    const isNightDimmed = dimScrimOpacity >= 0.35 && settings.nightDimEnabled;
    playNotificationSound(settings.soundPreset, 0.35, {
      quietHoursActive: isNightDimmed,
    });
  }, [
    prayerState?.justEnteredAdhanKey,
    settings.muted,
    settings.soundPreset,
    settings.nightDimEnabled,
    dimScrimOpacity,
  ]);

  const toggleFullscreen = useCallback(async () => {
    if (!fullscreenSupported) {
      onToast?.('وضع ملء الشاشة غير مدعوم على هذا المتصفح');
      return;
    }
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (displayRootRef.current?.requestFullscreen) {
        await displayRootRef.current.requestFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      onToast?.('تعذّر تفعيل ملء الشاشة تلقائياً');
    }
  }, [fullscreenSupported, onToast]);

  // Keyboard & TV remote shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName ?? '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
        if (e.key === 'Escape' && drawerOpen) {
          setDrawerOpen(false);
        }
        return;
      }

      revealControls();

      if (e.key === 'Escape') {
        if (drawerOpen) {
          e.preventDefault();
          setDrawerOpen(false);
        } else if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
          void document.exitFullscreen().catch(() => {});
        }
        return;
      }

      if (drawerOpen) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepLowerItem(-1);
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepLowerItem(1);
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      if (e.code === 'KeyF') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.code === 'KeyS') {
        e.preventDefault();
        setDrawerOpen(true);
      } else if (e.code === 'KeyT') {
        e.preventDefault();
        updateSettings({...settings, theme: cycleDisplayTheme(settings.theme)});
      } else if (e.code === 'KeyM') {
        e.preventDefault();
        updateSettings({...settings, muted: !settings.muted});
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    drawerOpen,
    revealControls,
    settings,
    stepLowerItem,
    toggleFullscreen,
    updateSettings,
  ]);

  const activeVerse =
    settings.lowerMode === 'ayah_tafsir' && verses.length > 0
      ? verses[itemIndex % verses.length]
      : null;

  const activeDhikr =
    settings.lowerMode === 'adhkar' && DISPLAY_MOSQUE_ADHKAR.length > 0
      ? DISPLAY_MOSQUE_ADHKAR[itemIndex % DISPLAY_MOSQUE_ADHKAR.length]
      : null;

  const isMosque = settings.preset === 'mosque';
  const showLowerBand =
    settings.lowerMode !== 'clock_only' && Boolean(activeVerse || activeDhikr);

  const handleRootInteraction = () => {
    unlockNotificationAudio();
    revealControls();
  };

  return (
    <div
      ref={displayRootRef}
      data-theme={settings.theme}
      dir="rtl"
      onPointerMove={revealControls}
      onPointerDown={handleRootInteraction}
      className="fixed inset-0 z-40 h-dvh w-full overflow-hidden bg-canvas text-ink select-none"
    >
      {/* Subtle Screen Dimming Scrim */}
      {dimScrimOpacity > 0 && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-20 bg-black transition-opacity duration-700 motion-reduce:transition-none"
          style={{opacity: dimScrimOpacity}}
        />
      )}

      {/* Auto-hiding Corner Control Capsule */}
      <DisplayControlBar
        visible={controlsVisible || drawerOpen || barFocused}
        isFullscreen={isFullscreen}
        fullscreenSupported={fullscreenSupported}
        theme={settings.theme}
        muted={settings.muted}
        lowerMode={settings.lowerMode}
        canStepItems={activeItemsCount > 1}
        onToggleFullscreen={() => void toggleFullscreen()}
        onPrevItem={() => stepLowerItem(-1)}
        onNextItem={() => stepLowerItem(1)}
        onCycleTheme={() =>
          updateSettings({...settings, theme: cycleDisplayTheme(settings.theme)})
        }
        onToggleMute={() => updateSettings({...settings, muted: !settings.muted})}
        onOpenSettings={() => setDrawerOpen(true)}
        onExit={onExitDisplay}
        onInteraction={revealControls}
        onFocusChange={setBarFocused}
      />

      {/* Main 4-Zone Viewport Grid with OLED Micro-Shift */}
      <div
        className="relative z-10 h-full w-full max-w-[1600px] mx-auto grid grid-rows-[auto_minmax(0,1fr)_auto_auto] gap-y-2 sm:gap-y-3 lg:gap-y-4 [@media(max-height:480px)]:gap-y-1 px-4 sm:px-8 lg:px-12 py-3 sm:py-5 lg:py-6 [@media(max-height:480px)]:py-2 transition-transform duration-1000 motion-reduce:transition-none"
        style={{
          transform: `translate3d(${oledShift.x}px, ${oledShift.y}px, 0)`,
        }}
      >
        {/* ZONE 1: Calm Top Bar */}
        <header className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-4 border-b border-hairline pb-2 sm:pb-3 [@media(max-height:480px)]:pb-1.5 min-w-0">
          {/* Start (Right in RTL): Identity + Optional User Title */}
          <div className="flex items-center gap-2.5 min-w-0">
            <MidadLogo variant="mark" size={26} />
            <span className="font-editorial text-lg sm:text-xl font-bold text-ink leading-none shrink-0">
              مِداد
            </span>
            {settings.customTitle && (
              <>
                <span aria-hidden="true" className="text-ink-muted/40">
                  ·
                </span>
                <span className="text-xs sm:text-sm lg:text-base font-medium text-accent truncate">
                  {settings.customTitle}
                </span>
              </>
            )}
          </div>

          {/* Center: Hijri Date + Gregorian Date + Saved City */}
          <div className="hidden sm:flex flex-col items-center justify-center text-center min-w-0 px-2">
            <p className="text-xs md:text-sm font-medium text-ink truncate">
              {dateLabels.weekdayAr} {dateLabels.hijriAr && `· ${dateLabels.hijriAr}`}
            </p>
            <div className="flex items-center gap-2 text-[11px] md:text-xs text-ink-muted mt-0.5">
              <span>{dateLabels.gregorianAr}</span>
              {prayerSettings.location ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-ink-secondary">
                    {prayerSettings.location.cityNameAr}
                    {prayerSettings.location.countryNameAr ? `، ${prayerSettings.location.countryNameAr}` : ''}
                  </span>
                </>
              ) : (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={onOpenPrayer}
                    className="inline-flex items-center gap-1 text-accent hover:underline cursor-pointer"
                  >
                    <MapPin size={12} strokeWidth={1.5} aria-hidden="true" />
                    <span>تحديد المدينة</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* End (Left in RTL): Live Clock (tabular-nums, bidi-ltr) */}
          <div className="flex items-baseline justify-end gap-1.5 min-w-0">
            <time
              dateTime={now.toISOString()}
              dir="ltr"
              className="bidi-ltr font-mono-tabular font-semibold tracking-tight text-ink leading-none"
              style={{fontSize: 'clamp(1.35rem, 2.6vw, 2.35rem)'}}
            >
              <span>{clockParts.mainTime}</span>
              <span className="text-ink-muted/85 font-normal text-[0.55em]">
                :{clockParts.seconds}
              </span>
            </time>
            {clockParts.periodAr && (
              <span className="text-xs sm:text-sm font-medium text-ink-muted">
                {clockParts.periodAr}
              </span>
            )}
          </div>
        </header>

        {/* ZONE 2: Hero Centerpiece */}
        <section
          aria-live="polite"
          className="min-h-0 flex flex-col items-center justify-center text-center px-2 py-1"
        >
          {/* Compact Date row on narrow portrait screens */}
          <p className="sm:hidden text-[11px] text-ink-muted mb-1 truncate max-w-full">
            {dateLabels.weekdayAr}
            {dateLabels.hijriAr ? ` · ${dateLabels.hijriAr}` : ''}
            {prayerSettings.location ? ` · ${prayerSettings.location.cityNameAr}` : ''}
          </p>

          {!prayerSettings.location ? (
            <div className="max-w-md space-y-3 py-2">
              <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
                اختر مدينتك لعرض مواقيت الصلاة والعدّاد الحي على هذه الشاشة.
              </p>
              <button
                type="button"
                onClick={onOpenPrayer}
                className="inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 rounded-xl border border-[var(--midad-accent)] bg-accent-soft text-sm font-medium text-accent hover:opacity-90 cursor-pointer"
              >
                <MapPin size={16} strokeWidth={1.5} aria-hidden="true" />
                <span>تحديد المدينة والمواقيت</span>
              </button>
            </div>
          ) : !prayerState ? (
            <div className="space-y-2">
              <p className="text-sm sm:text-base text-ink-muted">
                {scheduleLoading
                  ? 'جارٍ تحضير جدول المواقيت المحفوظ…'
                  : 'تعذّر تحميل مواقيت هذا الشهر في وضع عدم الاتصال.'}
              </p>
              {!scheduleLoading && (
                <button
                  type="button"
                  onClick={onOpenPrayer}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-hairline text-xs text-accent hover:bg-accent-soft cursor-pointer"
                >
                  <Settings size={14} strokeWidth={1.5} aria-hidden="true" />
                  <span>فتح صفحة المواقيت</span>
                </button>
              )}
            </div>
          ) : prayerState.kind === 'iqamah' ? (
            <div className="flex flex-col items-center justify-center gap-1.5 sm:gap-2.5 max-w-3xl">
              <span className="inline-flex items-center rounded-full border border-[var(--midad-accent)]/55 bg-accent-soft px-4 py-1 text-xs sm:text-sm font-semibold text-accent">
                حان وقت أذان {prayerState.prayerLabelAr}
              </span>

              <h1
                className="font-editorial font-bold text-ink leading-tight"
                style={{
                  fontSize: 'clamp(1.65rem, 4.2vw, 3.35rem)',
                }}
              >
                متبقي على الإقامة
              </h1>

              <div
                dir="ltr"
                className="bidi-ltr font-mono-tabular font-bold text-accent leading-none tracking-tight"
                style={{
                  fontSize: 'clamp(2.75rem, 8.5vw, 6.25rem)',
                }}
              >
                {formatCountdownMS(prayerState.secondsUntilIqamah)}
              </div>

              {prayerState.showEtiquetteStrip && (
                <p className="mt-1 rounded-xl border border-hairline bg-sheet/80 px-4 py-1.5 text-xs sm:text-sm font-medium text-ink-secondary">
                  يُرجى تسوية الصفوف وإغلاق الهواتف أو تحويلها إلى الصامت
                </p>
              )}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center gap-1 sm:gap-2">
              <span className="text-[11px] sm:text-xs tracking-wide text-ink-muted font-medium">
                الصلاة القادمة
              </span>

              <h1
                className="font-editorial font-bold text-ink leading-tight"
                style={{
                  fontSize: isMosque
                    ? 'clamp(1.75rem, 4.5vw, 3.5rem)'
                    : 'clamp(1.5rem, 3.6vw, 2.85rem)',
                }}
              >
                {prayerState.prayerHeadingAr}
              </h1>

              <div
                dir="ltr"
                className="bidi-ltr font-mono-tabular font-semibold text-accent leading-none tracking-tight my-0.5"
                style={{
                  fontSize: isMosque
                    ? 'clamp(2.65rem, 7.6vw, 5.75rem)'
                    : 'clamp(2.25rem, 6.2vw, 4.75rem)',
                }}
              >
                {formatCountdownHMS(prayerState.secondsUntilNext)}
              </div>

              <p className="text-xs sm:text-sm lg:text-base text-ink-secondary font-mono-tabular">
                موعد الأذان:{' '}
                <span className="text-ink font-medium">
                  {formatPrayerSlotTime(prayerState.nextPrayerHHMM, settings.clockFormat)}
                </span>
              </p>
            </div>
          )}
        </section>

        {/* ZONE 3: Balanced Rotating Knowledge Band */}
        {showLowerBand ? (
          <section
            aria-label={
              activeVerse ? 'آية وتفسير متجدد' : 'أذكار المسجد والسكينة'
            }
            className={`max-w-4xl w-full mx-auto rounded-2xl border border-hairline bg-sheet/75 px-4 sm:px-6 py-2.5 sm:py-3.5 [@media(max-height:480px)]:py-1.5 transition-opacity duration-500 motion-reduce:transition-none ${
              itemFading ? 'opacity-0' : 'opacity-100'
            }`}
          >
            {activeVerse ? (
              <div className="space-y-1.5 [@media(max-height:480px)]:space-y-0.5 text-center">
                <p
                  className="font-quran text-ink leading-[1.85] [@media(max-height:480px)]:leading-[1.55] line-clamp-3 sm:line-clamp-3 [@media(max-height:480px)]:line-clamp-1"
                  style={{fontSize: 'clamp(1rem, 1.9vw, 1.42rem)'}}
                >
                  {activeVerse.textUthmani}{' '}
                  <span className="text-accent text-[0.75em] font-mono-tabular whitespace-nowrap">
                    ﴿{toArabicIndicDigits(activeVerse.ayah)}﴾
                  </span>
                </p>
                {activeVerse.tafsirText && (
                  <p className="text-[11px] sm:text-xs lg:text-sm text-ink-secondary leading-relaxed line-clamp-2 [@media(max-height:480px)]:hidden max-w-3xl mx-auto">
                    {activeVerse.tafsirText}
                  </p>
                )}
                <p className="text-[10px] sm:text-[11px] text-ink-muted">
                  سورة {activeVerse.surahNameAr} · {activeVerse.tafsirAttribution}
                </p>
              </div>
            ) : activeDhikr ? (
              <div className="space-y-1.5 [@media(max-height:480px)]:space-y-0.5 text-center">
                <p className="text-[11px] sm:text-xs font-medium text-accent">
                  {activeDhikr.titleAr}
                </p>
                <p
                  className="font-editorial text-ink leading-[1.7] line-clamp-2 [@media(max-height:480px)]:line-clamp-1"
                  style={{fontSize: 'clamp(0.95rem, 1.8vw, 1.35rem)'}}
                >
                  {activeDhikr.textAr}
                </p>
                <p className="text-[10px] sm:text-[11px] text-ink-muted [@media(max-height:480px)]:hidden">
                  {activeDhikr.sourceAr}
                </p>
              </div>
            ) : null}
          </section>
        ) : (
          <div aria-hidden="true" />
        )}

        {/* ZONE 4: Bottom Prayer Times Strip (6 Slots) */}
        <footer aria-label="مواقيت اليوم">
          <div className="grid grid-cols-2 sm:grid-cols-3 [@media(orientation:landscape)]:grid-cols-6 gap-2 sm:gap-2.5 lg:gap-3">
            {ALL_PRAYER_ROWS.map((slot) => {
              const isHighlighted = prayerState?.highlightedSlot === slot;
              const hhmm = prayerState?.adjustedTimings[slot];
              return (
                <div
                  key={slot}
                  className={`rounded-xl border px-3 py-2 sm:py-2.5 lg:py-3 flex sm:flex-col items-center justify-between sm:justify-center gap-1 text-center transition-colors ${
                    isHighlighted
                      ? 'border-[var(--midad-accent)] bg-accent-soft/80 shadow-[0_6px_20px_rgba(0,0,0,0.22)]'
                      : 'border-hairline bg-sheet/70'
                  }`}
                >
                  <span
                    className={`text-xs sm:text-sm font-medium ${
                      isHighlighted ? 'text-accent' : 'text-ink-secondary'
                    }`}
                  >
                    {PRAYER_LABELS_AR[slot]}
                  </span>
                  <span
                    className={`font-mono-tabular font-semibold tracking-tight ${
                      isHighlighted ? 'text-ink' : 'text-ink'
                    }`}
                    style={{
                      fontSize: isMosque
                        ? 'clamp(0.95rem, 1.65vw, 1.35rem)'
                        : 'clamp(0.875rem, 1.45vw, 1.15rem)',
                    }}
                  >
                    {hhmm ? formatPrayerSlotTime(hhmm, settings.clockFormat) : '--:--'}
                  </span>
                </div>
              );
            })}
          </div>
        </footer>
      </div>

      {/* Settings Drawer */}
      <DisplaySettingsDrawer
        open={drawerOpen}
        settings={settings}
        prayerSettings={prayerSettings}
        onUpdateSettings={updateSettings}
        onOpenPrayerSettings={() => {
          setDrawerOpen(false);
          onOpenPrayer();
        }}
        onClose={() => setDrawerOpen(false)}
      />
    </div>
  );
};
