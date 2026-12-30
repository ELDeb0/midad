import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  Clock,
  LocateFixed,
  MapPin,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  CURATED_PRAYER_CITIES,
  PRAYER_CALC_METHODS,
  filterPrayerCities,
} from '../../data/prayerCities';
import {
  ALL_PRAYER_ROWS,
  FARD_PRAYERS,
  PRAYER_LABELS_AR,
  SUNNAH_LABELS_AR,
  adjustHijriDay,
  applyMinuteOffsets,
  computeActivePrayerWindow,
  formatCountdownAr,
  formatHHMMArabic12,
  getLast7DaysLogs,
  getOrFetchPrayerMonth,
  getPrayerLog,
  loadPrayerSettings,
  savePrayerSettings,
  setFardPrayerStatus,
  toggleSunnahPrayer,
} from '../../services/prayerService';
import {getLocalDateKey} from '../../services/adhkarProgressService';
import {loadPrayerNotificationSettings} from '../../services/prayerNotifications';
import {computeWorshipCues, getArabicWeekdayName} from '../../services/worshipCues';
import {SharedPostPrayerTasbih} from '../adhkar/components/SharedPostPrayerTasbih';
import {PrayerNotificationsSheet} from './components/PrayerNotificationsSheet';
import type {
  FardPrayerName,
  PrayerCityOption,
  PrayerDaySchedule,
  PrayerLogRecord,
  PrayerName,
  PrayerSettings,
  PrayerStatus,
  SunnahPrayerName,
} from '../../types';
import {toArabicIndicDigits} from '../../utils/bidi';

export interface PrayerPageProps {
  onSettingsUpdated?: (settings: PrayerSettings) => void;
  onOpenSurah?: (surahNumber: number) => void;
  onOpenPostPrayerAdhkar?: () => void;
  onToast?: (msg: string) => void;
}

const SUNNAH_ORDER: readonly SunnahPrayerName[] = [
  'fajr_sunnah',
  'duha',
  'dhuhr_sunnah',
  'maghrib_sunnah',
  'isha_sunnah',
  'witr',
];

function cycleStatus(current?: PrayerStatus): PrayerStatus | null {
  if (!current) return 'on_time';
  if (current === 'on_time') return 'done';
  if (current === 'done') return 'missed';
  return null;
}

function getStatusLabel(status?: PrayerStatus): string {
  if (status === 'on_time') return 'في وقتها';
  if (status === 'done') return 'تمت';
  if (status === 'missed') return 'غير مسجّلة';
  return 'سجّلها';
}

export const PrayerPage: React.FC<PrayerPageProps> = ({
  onSettingsUpdated,
  onOpenSurah,
  onOpenPostPrayerAdhkar,
  onToast,
}) => {
  const [settings, setSettings] = useState<PrayerSettings>(() => loadPrayerSettings());
  const [monthDays, setMonthDays] = useState<PrayerDaySchedule[]>([]);
  const [dataSource, setDataSource] = useState<'network' | 'cache' | 'offline-empty' | 'idle'>('idle');
  const [loading, setLoading] = useState(false);
  const [cityPickerOpen, setCityPickerOpen] = useState(false);
  const [cityQuery, setCityQuery] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [notifSheetOpen, setNotifSheetOpen] = useState(false);
  const [notifEnabled, setNotifEnabled] = useState<boolean>(
    () => loadPrayerNotificationSettings().enabled
  );
  const [sunnahOpen, setSunnahOpen] = useState(false);
  const [geoLoading, setGeoLoading] = useState(false);
  const [todayLog, setTodayLog] = useState<PrayerLogRecord | null>(null);
  const [weekLogs, setWeekLogs] = useState<PrayerLogRecord[]>([]);
  const [nowMinutes, setNowMinutes] = useState<number>(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });

  useEffect(() => {
    const id = window.setInterval(() => {
      const d = new Date();
      setNowMinutes(d.getHours() * 60 + d.getMinutes());
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  const persistSettings = useCallback(
    (next: PrayerSettings) => {
      const saved = savePrayerSettings(next);
      setSettings(saved);
      onSettingsUpdated?.(saved);
    },
    [onSettingsUpdated]
  );

  const loadSchedule = useCallback(
    async (loc: PrayerCityOption, methodId: number, asrSchool: 0 | 1, force = false) => {
      setLoading(true);
      const now = new Date();
      const {record, source} = await getOrFetchPrayerMonth(
        loc,
        now.getFullYear(),
        now.getMonth() + 1,
        methodId,
        asrSchool,
        force
      );
      setMonthDays(record?.days ?? []);
      setDataSource(source);
      setLoading(false);
      if (force && source === 'network') {
        onToast?.('تم تحديث جدول الشهر وحفظه للعمل دون اتصال');
      }
    },
    [onToast]
  );

  const loadLogs = useCallback(async () => {
    const [today, week] = await Promise.all([getPrayerLog(), getLast7DaysLogs()]);
    setTodayLog(today);
    setWeekLogs(week);
  }, []);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  useEffect(() => {
    if (!settings.location) return;
    void loadSchedule(settings.location, settings.methodId, settings.asrSchool);
  }, [loadSchedule, settings.asrSchool, settings.location, settings.methodId]);

  const todayKey = getLocalDateKey();
  const todaySchedule = useMemo(
    () => monthDays.find((d) => d.dateKey === todayKey) ?? monthDays[0] ?? null,
    [monthDays, todayKey]
  );

  const adjustedTimings = useMemo(() => {
    if (!todaySchedule) return null;
    return applyMinuteOffsets(todaySchedule.timings, settings.minuteOffsets);
  }, [settings.minuteOffsets, todaySchedule]);

  const activeWindow = useMemo(() => {
    if (!adjustedTimings) return null;
    return computeActivePrayerWindow(adjustedTimings, nowMinutes);
  }, [adjustedTimings, nowMinutes]);

  const adjustedHijri = useMemo(() => {
    if (!todaySchedule) return null;
    return adjustHijriDay(todaySchedule, settings.hijriOffset);
  }, [settings.hijriOffset, todaySchedule]);

  const worshipCues = useMemo(() => {
    if (!todaySchedule || !adjustedHijri) return [];
    return computeWorshipCues({
      weekdayIndex: todaySchedule.weekdayIndex,
      hijriDay: adjustedHijri.day,
      hijriMonth: todaySchedule.hijriMonthNumber,
      currentPrayer: activeWindow?.currentPrayer ?? null,
    });
  }, [activeWindow?.currentPrayer, adjustedHijri, todaySchedule]);

  const filteredCities = useMemo(() => filterPrayerCities(cityQuery), [cityQuery]);

  const handleSelectCity = (city: PrayerCityOption) => {
    persistSettings({
      ...settings,
      location: city,
      methodId: city.defaultMethodId,
    });
    setCityPickerOpen(false);
    setCityQuery('');
    onToast?.(`تم اختيار مدينة ${city.cityAr}`);
  };

  const handleOptInGeolocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onToast?.('تحديد الموقع غير مدعوم في هذا المتصفح');
      return;
    }
    setGeoLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(4));
        const lng = Number(pos.coords.longitude.toFixed(4));
        const customLoc: PrayerCityOption = {
          id: `geo-${lat}-${lng}`,
          countryAr: 'موقعي الحالي',
          countryEn: 'Current Location',
          cityAr: 'إحداثيات محدّدة',
          cityEn: `${lat}, ${lng}`,
          lat,
          lng,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          defaultMethodId: settings.methodId || 3,
        };
        persistSettings({...settings, location: customLoc});
        setGeoLoading(false);
        setCityPickerOpen(false);
        onToast?.('تم تحديد موقعك وجلب مواقيت الشهر');
      },
      () => {
        setGeoLoading(false);
        onToast?.('تعذّر تحديد الموقع — يمكنك اختيار مدينتك يدوياً');
      },
      {enableHighAccuracy: false, timeout: 10_000}
    );
  };

  const handleToggleFard = async (prayer: FardPrayerName, dateKey: string = todayKey) => {
    const existing =
      dateKey === todayKey
        ? todayLog?.fard[prayer]
        : weekLogs.find((l) => l.dateKey === dateKey)?.fard[prayer];
    const nextStatus = cycleStatus(existing);
    const updated = await setFardPrayerStatus(prayer, nextStatus, dateKey);
    if (dateKey === todayKey) setTodayLog(updated);
    setWeekLogs((prev) => prev.map((l) => (l.dateKey === dateKey ? updated : l)));
  };

  const handleToggleSunnah = async (sunnah: SunnahPrayerName) => {
    const updated = await toggleSunnahPrayer(sunnah, todayKey);
    setTodayLog(updated);
  };

  const handleOpenNotifications = () => {
    setNotifSheetOpen(true);
  };

  const weeklyStats = useMemo(() => {
    let totalOnTime = 0;
    let totalDone = 0;
    for (const day of weekLogs) {
      for (const p of FARD_PRAYERS) {
        if (day.fard[p] === 'on_time') totalOnTime += 1;
        else if (day.fard[p] === 'done') totalDone += 1;
      }
    }
    return {totalOnTime, totalDone, totalRecorded: totalOnTime + totalDone};
  }, [weekLogs]);

  // ---- City Picker Modal ----
  const renderCityPicker = () => (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="اختيار المدينة لمواقيت الصلاة"
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
    >
      <div className="flex max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-hairline bg-sheet sm:rounded-3xl">
        <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
          <h2 className="text-[16px] font-medium text-ink">اختيار المدينة</h2>
          <button
            type="button"
            onClick={() => setCityPickerOpen(false)}
            aria-label="إغلاق"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-hairline text-ink-secondary hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <div className="space-y-3 border-b border-hairline p-4">
          <div className="relative">
            <Search className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" strokeWidth={1.45} />
            <input
              type="search"
              value={cityQuery}
              onChange={(e) => setCityQuery(e.target.value)}
              placeholder="ابحث بالمدينة أو الدولة..."
              className="min-h-[48px] w-full rounded-full border border-hairline bg-canvas pl-4 pr-10 text-[14px] text-ink placeholder:text-ink-muted focus:border-[var(--midad-accent)] focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={handleOptInGeolocation}
            disabled={geoLoading}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-full border border-[var(--midad-accent)]/50 bg-accent-soft px-4 text-[13px] font-medium text-accent transition-opacity disabled:opacity-60"
          >
            <LocateFixed className="h-4 w-4" strokeWidth={1.5} />
            <span>{geoLoading ? 'جاري تحديد الموقع...' : 'تحديد موقعي تلقائياً (اختياري)'}</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {filteredCities.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-ink-muted">لا توجد مدينة مطابقة.</p>
          ) : (
            <div className="space-y-1">
              {filteredCities.map((city) => {
                const selected = settings.location?.id === city.id;
                return (
                  <button
                    key={city.id}
                    type="button"
                    onClick={() => handleSelectCity(city)}
                    className={`flex min-h-[52px] w-full items-center justify-between rounded-xl px-4 text-right transition-colors ${
                      selected ? 'bg-accent-soft text-accent' : 'text-ink hover:bg-[var(--midad-hover)]'
                    }`}
                  >
                    <div>
                      <span className="text-[14px] font-medium">{city.cityAr}</span>
                      <span className="mx-2 text-[12px] text-ink-muted">•</span>
                      <span className="text-[12px] text-ink-secondary">{city.countryAr}</span>
                    </div>
                    {selected && <Check className="h-4 w-4 text-accent" strokeWidth={1.7} />}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  // ---- First-time City Setup Prompt (Zero silent GPS!) ----
  if (!settings.location) {
    return (
      <div className="mx-auto w-full max-w-2xl px-4 pb-28 pt-8 sm:px-6">
        <header className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-hairline bg-sheet text-accent">
            <Clock className="h-6 w-6" strokeWidth={1.4} />
          </div>
          <h1 className="font-editorial text-[28px] font-medium text-ink">مواقيت الصلاة ومتابعة اليوم</h1>
          <p className="mx-auto mt-2 max-w-md text-[13px] leading-relaxed text-ink-muted">
            اختر مدينتك يدوياً أو اسمح بتحديد موقعك مرة واحدة لجلب مواقيت الشهر وحفظها على جهازك للعمل دون اتصال. لا نطلب موقعك تلقائياً.
          </p>
        </header>

        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setCityPickerOpen(true)}
            className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-full bg-[var(--midad-accent)] px-6 text-[14px] font-medium text-[var(--midad-on-accent)]"
          >
            <MapPin className="h-4 w-4" strokeWidth={1.6} />
            <span>اختر الدولة والمدينة</span>
          </button>

          <button
            type="button"
            onClick={handleOptInGeolocation}
            disabled={geoLoading}
            className="flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full border border-hairline bg-sheet px-6 text-[13px] text-ink-secondary hover:border-hairline-strong hover:text-ink"
          >
            <LocateFixed className="h-4 w-4 text-accent" strokeWidth={1.5} />
            <span>{geoLoading ? 'جاري تحديد الموقع...' : 'تحديد موقعي تلقائياً'}</span>
          </button>
        </div>

        <div className="mt-8">
          <p className="mb-3 text-[12px] text-ink-muted">مدن سريعة</p>
          <div className="flex flex-wrap gap-2">
            {CURATED_PRAYER_CITIES.slice(0, 8).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => handleSelectCity(c)}
                className="inline-flex min-h-[44px] items-center rounded-full border border-hairline bg-sheet px-4 text-[13px] text-ink hover:border-[var(--midad-accent)]"
              >
                {c.cityAr}
              </button>
            ))}
          </div>
        </div>

        {cityPickerOpen && renderCityPicker()}
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-28 pt-5 sm:px-6">
      {/* Header Row */}
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={() => setCityPickerOpen(true)}
            className="inline-flex min-h-[44px] items-center gap-1.5 text-[14px] font-medium text-ink hover:text-accent"
          >
            <MapPin className="h-4 w-4 text-accent" strokeWidth={1.5} />
            <span>{settings.location.cityAr}</span>
            <ChevronDown className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.45} />
          </button>
          {todaySchedule && adjustedHijri && (
            <p className="text-[12px] text-ink-muted">
              {getArabicWeekdayName(todaySchedule.weekdayIndex)} {toArabicIndicDigits(adjustedHijri.day)}{' '}
              {adjustedHijri.monthAr} {toArabicIndicDigits(adjustedHijri.year)}
              {' • '}
              {todaySchedule.gregorianLabelAr}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleOpenNotifications}
            aria-label="تنبيهات الصلاة"
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-full border px-3 text-[12px] transition-colors cursor-pointer ${
              notifEnabled
                ? 'border-[var(--midad-accent)]/60 bg-accent-soft text-accent'
                : 'border-hairline bg-sheet text-ink-secondary hover:border-hairline-strong hover:text-ink'
            }`}
          >
            <Bell className="h-3.5 w-3.5" strokeWidth={1.45} />
            <span>التنبيهات</span>
          </button>

          <button
            type="button"
            onClick={() =>
              void loadSchedule(settings.location!, settings.methodId, settings.asrSchool, true)
            }
            aria-label="تحديث جدول الشهر"
            className="flex h-[44px] w-[44px] items-center justify-center rounded-full border border-hairline bg-sheet text-ink-secondary hover:border-hairline-strong hover:text-ink"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-accent' : ''}`} strokeWidth={1.45} />
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen((o) => !o)}
            aria-expanded={settingsOpen}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-hairline bg-sheet px-3.5 text-[12px] text-ink-secondary hover:border-hairline-strong hover:text-ink"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.45} />
            <span>الحساب</span>
          </button>
        </div>
      </header>

      {/* Optional Calculation Settings Drawer */}
      {settingsOpen && (
        <section className="mb-6 space-y-4 rounded-2xl border border-hairline bg-sheet p-5">
          <div>
            <label htmlFor="prayer-method" className="mb-1.5 block text-[12px] text-ink-secondary">
              طريقة الحساب
            </label>
            <select
              id="prayer-method"
              value={settings.methodId}
              onChange={(e) => persistSettings({...settings, methodId: Number(e.target.value)})}
              className="min-h-[46px] w-full rounded-xl border border-hairline bg-canvas px-3 text-[13px] text-ink"
            >
              {PRAYER_CALC_METHODS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.labelAr}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <span className="mb-1.5 block text-[12px] text-ink-secondary">مذهب العصر</span>
              <div className="flex gap-2">
                {[
                  {val: 0 as const, label: 'الجمهور (الشافعي)'},
                  {val: 1 as const, label: 'الحنفي'},
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    onClick={() => persistSettings({...settings, asrSchool: opt.val})}
                    className={`min-h-[44px] flex-1 rounded-xl border px-3 text-[12px] transition-colors ${
                      settings.asrSchool === opt.val
                        ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                        : 'border-hairline text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-[12px] text-ink-secondary">تعديل التاريخ الهجري</span>
              <div className="flex items-center gap-1.5">
                {[-2, -1, 0, 1, 2].map((off) => (
                  <button
                    key={off}
                    type="button"
                    onClick={() => persistSettings({...settings, hijriOffset: off})}
                    className={`min-h-[44px] flex-1 rounded-xl border text-[12px] tabular-nums transition-colors ${
                      settings.hijriOffset === off
                        ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                        : 'border-hairline text-ink-secondary hover:text-ink'
                    }`}
                  >
                    {off > 0 ? `+${off}` : String(off)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <span className="mb-1.5 block text-[12px] text-ink-secondary">تعديل دقائق الأذان (اختياري)</span>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {ALL_PRAYER_ROWS.map((p: PrayerName) => (
                <label key={p} className="flex flex-col gap-1 text-center text-[11px] text-ink-muted">
                  <span>{PRAYER_LABELS_AR[p]}</span>
                  <input
                    type="number"
                    min={-30}
                    max={30}
                    value={settings.minuteOffsets[p] ?? 0}
                    onChange={(e) => {
                      const val = Math.max(-30, Math.min(30, Number(e.target.value) || 0));
                      persistSettings({
                        ...settings,
                        minuteOffsets: {...settings.minuteOffsets, [p]: val},
                      });
                    }}
                    className="min-h-[40px] w-full rounded-lg border border-hairline bg-canvas px-1 text-center text-[12px] tabular-nums text-ink"
                  />
                </label>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-hairline pt-4">
            <div className="flex items-center gap-2 text-[13px] text-ink">
              <Bell className="h-4 w-4 text-accent" strokeWidth={1.45} />
              <span>تنبيهات الصلاة الهادئة</span>
            </div>
            <button
              type="button"
              onClick={handleOpenNotifications}
              className={`min-h-[40px] rounded-full border px-4 text-[12px] transition-colors cursor-pointer ${
                notifEnabled
                  ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                  : 'border-hairline text-ink-muted hover:text-ink'
              }`}
            >
              {notifEnabled ? 'مفعّلة — تعديل' : 'ضبط التنبيهات'}
            </button>
          </div>
        </section>
      )}

      {/* Next Prayer Hero */}
      {activeWindow && adjustedTimings ? (
        <section className="mb-6 rounded-2xl border border-hairline bg-sheet p-5 sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[12px] text-ink-muted">الصلاة القادمة</p>
              <h1 className="mt-1 font-editorial text-[30px] font-medium leading-none text-ink sm:text-[34px]">
                {PRAYER_LABELS_AR[activeWindow.nextPrayer]}
              </h1>
              <p className="mt-2 text-[14px] tabular-nums text-accent">
                {formatCountdownAr(activeWindow.nextMinutesUntil)}
              </p>
            </div>
            <div className="text-left">
              <p className="bidi-ltr font-mono-tabular text-[24px] font-medium text-ink sm:text-[28px]">
                {formatHHMMArabic12(adjustedTimings[activeWindow.nextPrayer])}
              </p>
              <p className="mt-1 text-[11px] text-ink-muted">
                {dataSource === 'cache' ? 'محفوظ للعمل دون اتصال' : 'محدّث لهذا الشهر'}
              </p>
            </div>
          </div>
        </section>
      ) : (
        <div className="mb-6 rounded-2xl border border-hairline bg-sheet p-6 text-center text-[13px] text-ink-muted">
          {loading
            ? 'جاري تحميل مواقيت الشهر...'
            : 'تعذّر جلب المواقيت الآن. اتصل بالإنترنت مرة واحدة لحفظ الشهر كاملًا على جهازك.'}
        </div>
      )}

      {/* 6-Row Schedule */}
      {adjustedTimings && activeWindow && (
        <section className="mb-7 overflow-hidden rounded-2xl border border-hairline bg-sheet">
          {ALL_PRAYER_ROWS.map((p, idx) => {
            const isNext = activeWindow.nextPrayer === p;
            const isCurrent = activeWindow.currentPrayer === p;
            return (
              <div
                key={p}
                className={`flex min-h-[54px] items-center justify-between px-5 ${
                  idx > 0 ? 'border-t border-hairline' : ''
                } ${isNext ? 'bg-accent-soft/55' : ''}`}
              >
                <div className="flex items-center gap-3">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      isNext
                        ? 'bg-[var(--midad-accent)]'
                        : isCurrent
                        ? 'border border-[var(--midad-accent)]'
                        : 'bg-[var(--midad-hairline-strong)]'
                    }`}
                  />
                  <span className={`text-[15px] ${isNext ? 'font-medium text-accent' : 'text-ink'}`}>
                    {PRAYER_LABELS_AR[p]}
                  </span>
                  {isNext && (
                    <span className="text-[11px] text-accent">القادمة</span>
                  )}
                </div>
                <span className={`bidi-ltr font-mono-tabular text-[15px] ${isNext ? 'font-medium text-accent' : 'text-ink-secondary'}`}>
                  {formatHHMMArabic12(adjustedTimings[p])}
                </span>
              </div>
            );
          })}
        </section>
      )}

      {/* Today's Fard Checklist (Gentle — zero red X shame!) */}
      <section className="mb-7 rounded-2xl border border-hairline bg-sheet p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-[15px] font-medium text-ink">متابعة صلوات اليوم</h2>
            <p className="mt-0.5 text-[12px] text-ink-muted">اضغط للتبديل بين: في وقتها • تمت • غير مسجّلة</p>
          </div>
          <span className="text-[12px] tabular-nums text-accent">
            {toArabicIndicDigits(
              FARD_PRAYERS.filter((p) => todayLog?.fard[p] === 'on_time' || todayLog?.fard[p] === 'done').length
            )}{' '}
            / {toArabicIndicDigits(5)}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {FARD_PRAYERS.map((p) => {
            const st = todayLog?.fard[p];
            return (
              <button
                key={p}
                type="button"
                onClick={() => void handleToggleFard(p)}
                className={`flex min-h-[68px] flex-col items-center justify-center rounded-xl border px-2 py-2.5 text-center transition-colors ${
                  st === 'on_time'
                    ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                    : st === 'done'
                    ? 'border-hairline-strong bg-canvas text-ink'
                    : 'border-hairline bg-canvas/50 text-ink-muted hover:border-hairline-strong'
                }`}
              >
                <span className="text-[14px] font-medium">{PRAYER_LABELS_AR[p]}</span>
                <span className="mt-1 text-[11px]">{getStatusLabel(st)}</span>
              </button>
            );
          })}
        </div>

        {/* Collapsible Sunnah / Duha / Witr */}
        <div className="mt-4 border-t border-hairline pt-3">
          <button
            type="button"
            onClick={() => setSunnahOpen((o) => !o)}
            aria-expanded={sunnahOpen}
            className="flex min-h-[44px] w-full items-center justify-between text-[13px] text-ink-secondary hover:text-ink"
          >
            <span>السنن الرواتب والضحى والوتر</span>
            <ChevronDown
              className={`h-4 w-4 transition-transform ${sunnahOpen ? 'rotate-180' : ''}`}
              strokeWidth={1.45}
            />
          </button>

          {sunnahOpen && (
            <div className="mt-2 space-y-1.5">
              {SUNNAH_ORDER.map((s) => {
                const checked = Boolean(todayLog?.sunnah[s]);
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => void handleToggleSunnah(s)}
                    className={`flex min-h-[46px] w-full items-center justify-between rounded-xl border px-4 text-right text-[13px] transition-colors ${
                      checked
                        ? 'border-[var(--midad-accent)]/45 bg-accent-soft/40 text-ink'
                        : 'border-hairline text-ink-secondary hover:border-hairline-strong'
                    }`}
                  >
                    <span>{SUNNAH_LABELS_AR[s]}</span>
                    <span
                      className={`inline-flex h-5 w-5 items-center justify-center rounded-full border ${
                        checked ? 'border-[var(--midad-accent)] bg-[var(--midad-accent)] text-[var(--midad-on-accent)]' : 'border-hairline-strong'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" strokeWidth={2} />}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Shared Post-Prayer Tasbih (Synced Live with Home / and /adhkar/post-prayer) */}
      <section aria-label="تسبيحات ما بعد الصلاة" className="mb-7 rounded-2xl border border-hairline bg-sheet p-5">
        <div className="mb-4">
          <h2 className="text-[15px] font-medium text-ink">تسبيحات ما بعد الصلاة</h2>
          <p className="mt-0.5 text-[12px] text-ink-muted">
            مربوطة مباشرة بالرئيسية وصفحة الأذكار: أستغفر الله ×٣ • سبحان الله ×٣٣ • الحمد لله ×٣٣ • الله أكبر ×٣٣ • تمام المئة • آية الكرسي • المعوذات.
          </p>
        </div>
        <SharedPostPrayerTasbih
          defaultPrayer={
            activeWindow?.currentPrayer && activeWindow.currentPrayer !== 'sunrise'
              ? activeWindow.currentPrayer
              : 'fajr'
          }
          onOpenFullAdhkar={onOpenPostPrayerAdhkar}
          onToast={onToast}
        />
      </section>

      {/* 7-Day Weekly Consistency Matrix */}
      <section className="mb-7 rounded-2xl border border-hairline bg-sheet p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-medium text-ink">ملخص الأسبوع الهادئ</h2>
            <p className="mt-0.5 text-[12px] text-ink-muted">
              {weeklyStats.totalRecorded > 0
                ? `سجّلت ${toArabicIndicDigits(weeklyStats.totalRecorded)} صلاة هذا الأسبوع، منها ${toArabicIndicDigits(weeklyStats.totalOnTime)} في وقتها.`
                : 'سجّل صلواتك لتتابع ثباتك برفق ودون أي ضغط.'}
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[300px] border-collapse text-center text-[12px]">
            <thead>
              <tr className="text-ink-muted">
                <th className="py-2 text-right font-normal">اليوم</th>
                {FARD_PRAYERS.map((p) => (
                  <th key={p} className="py-2 font-normal">
                    {PRAYER_LABELS_AR[p]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weekLogs.map((dayLog) => {
                const dt = new Date(`${dayLog.dateKey}T12:00:00`);
                const label = dayLog.dateKey === todayKey ? 'اليوم' : getArabicWeekdayName(dt.getDay());
                return (
                  <tr key={dayLog.dateKey} className="border-t border-hairline">
                    <td className="py-2 text-right text-ink-secondary">{label}</td>
                    {FARD_PRAYERS.map((p) => {
                      const st = dayLog.fard[p];
                      return (
                        <td key={p} className="py-1.5">
                          <button
                            type="button"
                            onClick={() => void handleToggleFard(p, dayLog.dateKey)}
                            aria-label={`${label} ${PRAYER_LABELS_AR[p]} ${getStatusLabel(st)}`}
                            className="mx-auto flex h-9 w-9 items-center justify-center rounded-full border border-hairline transition-colors hover:border-hairline-strong"
                          >
                            {st === 'on_time' ? (
                              <span className="h-3.5 w-3.5 rounded-full bg-[var(--midad-accent)]" />
                            ) : st === 'done' ? (
                              <span className="h-3.5 w-3.5 rounded-full border-2 border-[var(--midad-accent)]" />
                            ) : (
                              <span className="h-1.5 w-1.5 rounded-full bg-[var(--midad-hairline-strong)]" />
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Calm Worship Cues */}
      {worshipCues.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-[13px] font-medium text-ink-secondary">سنن وفرص اليوم</h2>
          {worshipCues.map((cue) => (
            <div
              key={cue.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-hairline bg-sheet px-5 py-4"
            >
              <div>
                <p className="text-[14px] font-medium text-accent">{cue.titleAr}</p>
                <p className="mt-0.5 text-[12px] leading-relaxed text-ink-secondary">{cue.subtitleAr}</p>
              </div>
              {cue.linkedSurah && onOpenSurah && (
                <button
                  type="button"
                  onClick={() => onOpenSurah(cue.linkedSurah!)}
                  className="inline-flex min-h-[42px] items-center rounded-full border border-[var(--midad-accent)]/45 bg-accent-soft px-4 text-[12px] font-medium text-accent"
                >
                  افتح السورة
                </button>
              )}
            </div>
          ))}
        </section>
      )}

      {cityPickerOpen && renderCityPicker()}
      {notifSheetOpen && (
        <PrayerNotificationsSheet
          monthDays={monthDays}
          cityAr={settings.location.cityAr}
          citySlug={settings.location.id}
          minuteOffsets={settings.minuteOffsets}
          onClose={() => setNotifSheetOpen(false)}
          onToast={onToast}
          onEnabledChange={(enabled) => {
            setNotifEnabled(enabled);
            persistSettings({...settings, notificationsEnabled: enabled});
          }}
        />
      )}
    </div>
  );
};
export default PrayerPage;
