import {db} from '../db/schema';
import {getMethodOptionById} from '../data/prayerCities';
import type {
  FardPrayerName,
  PrayerCityOption,
  PrayerDaySchedule,
  PrayerLogRecord,
  PrayerMonthCacheRecord,
  PrayerName,
  PrayerSettings,
  PrayerStatus,
  SavedPrayerLocation,
  SunnahPrayerName,
} from '../types';
import {getLocalDateKey} from './adhkarProgressService';
import {
  isValidIanaTimezone,
  migrateLegacyPrayerSettings,
  normalizeSavedPrayerLocation,
} from './prayerLocationService';

export const PRAYER_SETTINGS_KEY = 'midad:prayer:settings:v1';
export const PRAYER_SETTINGS_UPDATED_EVENT = 'midad:prayer-settings-updated';

export const PRAYER_LABELS_AR: Record<PrayerName, string> = {
  fajr: 'الفجر',
  sunrise: 'الشروق',
  dhuhr: 'الظهر',
  asr: 'العصر',
  maghrib: 'المغرب',
  isha: 'العشاء',
};

export const FARD_PRAYERS: readonly FardPrayerName[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
export const ALL_PRAYER_ROWS: readonly PrayerName[] = ['fajr', 'sunrise', 'dhuhr', 'asr', 'maghrib', 'isha'];

export const SUNNAH_LABELS_AR: Record<SunnahPrayerName, string> = {
  fajr_sunnah: 'سنة الفجر (ركعتان قبل الفجر)',
  duha: 'صلاة الضحى',
  dhuhr_sunnah: 'سنن الظهر الرواتب',
  maghrib_sunnah: 'راتبة المغرب',
  isha_sunnah: 'راتبة العشاء',
  witr: 'صلاة الوتر',
};

export const DEFAULT_PRAYER_SETTINGS: PrayerSettings = {
  location: null,
  methodId: 5,
  calculationMethod: 'egypt',
  asrSchool: 0,
  madhab: 'shafi',
  hijriOffset: 0,
  minuteOffsets: {fajr: 0, sunrise: 0, dhuhr: 0, asr: 0, maghrib: 0, isha: 0},
  postPrayerWindowMinutes: 45,
  eveningAdhkarStart: 'asr',
  morningAdhkarCutoff: 'dhuhr',
  notificationsEnabled: false,
  updatedAt: 0,
};

export function loadPrayerSettings(): PrayerSettings {
  if (typeof window === 'undefined') return DEFAULT_PRAYER_SETTINGS;
  try {
    const raw = window.localStorage.getItem(PRAYER_SETTINGS_KEY);
    if (!raw) return DEFAULT_PRAYER_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PrayerSettings>;
    return migrateLegacyPrayerSettings(parsed, DEFAULT_PRAYER_SETTINGS);
  } catch {
    return DEFAULT_PRAYER_SETTINGS;
  }
}

export function savePrayerSettings(settings: PrayerSettings): PrayerSettings {
  const methodOpt = getMethodOptionById(settings.methodId);
  const asrSchool: 0 | 1 = settings.asrSchool === 1 || settings.madhab === 'hanafi' ? 1 : 0;
  const normalizedLocation = normalizeSavedPrayerLocation(settings.location, asrSchool);
  const next: PrayerSettings = {
    ...DEFAULT_PRAYER_SETTINGS,
    ...settings,
    location: normalizedLocation,
    methodId: methodOpt.id,
    calculationMethod: methodOpt.key,
    asrSchool,
    madhab: asrSchool === 1 ? 'hanafi' : 'shafi',
    updatedAt: Date.now(),
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PRAYER_SETTINGS_KEY, JSON.stringify(next));
      window.dispatchEvent(
        new CustomEvent<PrayerSettings>(PRAYER_SETTINGS_UPDATED_EVENT, {detail: next})
      );
    } catch {
      // Ignore storage restrictions
    }
  }
  return next;
}

/** Extracts "HH:MM" cleanly from AlAdhan strings like "05:14 (EET)" */
export function cleanAlAdhanTime(raw: string): string {
  const match = raw.match(/(\d{1,2}):(\d{2})/);
  if (!match) return '00:00';
  return `${match[1].padStart(2, '0')}:${match[2]}`;
}

export function parseHHMMToMinutes(hhmm: string): number {
  const [hStr, mStr] = cleanAlAdhanTime(hhmm).split(':');
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return h * 60 + m;
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const wrapped = ((totalMinutes % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function formatHHMMArabic12(hhmm: string): string {
  const mins = parseHHMMToMinutes(hhmm);
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const period = h24 >= 12 ? 'م' : 'ص';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

export function applyMinuteOffsets(
  timings: Record<PrayerName, string>,
  offsets: Record<PrayerName, number>
): Record<PrayerName, string> {
  return {
    fajr: formatMinutesToHHMM(parseHHMMToMinutes(timings.fajr) + (offsets.fajr || 0)),
    sunrise: formatMinutesToHHMM(parseHHMMToMinutes(timings.sunrise) + (offsets.sunrise || 0)),
    dhuhr: formatMinutesToHHMM(parseHHMMToMinutes(timings.dhuhr) + (offsets.dhuhr || 0)),
    asr: formatMinutesToHHMM(parseHHMMToMinutes(timings.asr) + (offsets.asr || 0)),
    maghrib: formatMinutesToHHMM(parseHHMMToMinutes(timings.maghrib) + (offsets.maghrib || 0)),
    isha: formatMinutesToHHMM(parseHHMMToMinutes(timings.isha) + (offsets.isha || 0)),
  };
}

export interface ActivePrayerWindow {
  currentPrayer: PrayerName;
  currentFard: FardPrayerName;
  nextPrayer: PrayerName;
  nextMinutesUntil: number;
  minutesSinceCurrentFard: number;
}

export function computeActivePrayerWindow(
  timings: Record<PrayerName, string>,
  nowMinutes: number
): ActivePrayerWindow {
  const fajr = parseHHMMToMinutes(timings.fajr);
  const sunrise = parseHHMMToMinutes(timings.sunrise);
  const dhuhr = parseHHMMToMinutes(timings.dhuhr);
  const asr = parseHHMMToMinutes(timings.asr);
  const maghrib = parseHHMMToMinutes(timings.maghrib);
  const isha = parseHHMMToMinutes(timings.isha);

  if (nowMinutes < fajr) {
    return {
      currentPrayer: 'isha',
      currentFard: 'isha',
      nextPrayer: 'fajr',
      nextMinutesUntil: fajr - nowMinutes,
      minutesSinceCurrentFard: 1440 - isha + nowMinutes,
    };
  }
  if (nowMinutes < sunrise) {
    return {
      currentPrayer: 'fajr',
      currentFard: 'fajr',
      nextPrayer: 'sunrise',
      nextMinutesUntil: sunrise - nowMinutes,
      minutesSinceCurrentFard: nowMinutes - fajr,
    };
  }
  if (nowMinutes < dhuhr) {
    return {
      currentPrayer: 'sunrise',
      currentFard: 'fajr',
      nextPrayer: 'dhuhr',
      nextMinutesUntil: dhuhr - nowMinutes,
      minutesSinceCurrentFard: nowMinutes - fajr,
    };
  }
  if (nowMinutes < asr) {
    return {
      currentPrayer: 'dhuhr',
      currentFard: 'dhuhr',
      nextPrayer: 'asr',
      nextMinutesUntil: asr - nowMinutes,
      minutesSinceCurrentFard: nowMinutes - dhuhr,
    };
  }
  if (nowMinutes < maghrib) {
    return {
      currentPrayer: 'asr',
      currentFard: 'asr',
      nextPrayer: 'maghrib',
      nextMinutesUntil: maghrib - nowMinutes,
      minutesSinceCurrentFard: nowMinutes - asr,
    };
  }
  if (nowMinutes < isha) {
    return {
      currentPrayer: 'maghrib',
      currentFard: 'maghrib',
      nextPrayer: 'isha',
      nextMinutesUntil: isha - nowMinutes,
      minutesSinceCurrentFard: nowMinutes - maghrib,
    };
  }
  return {
    currentPrayer: 'isha',
    currentFard: 'isha',
    nextPrayer: 'fajr',
    nextMinutesUntil: 1440 - nowMinutes + fajr,
    minutesSinceCurrentFard: nowMinutes - isha,
  };
}

export function formatCountdownAr(minutesUntil: number): string {
  const safe = Math.max(0, Math.round(minutesUntil));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0 && m === 0) return 'الآن';
  if (h === 0) return `بعد ${m} د`;
  if (m === 0) return `بعد ${h} س`;
  return `بعد ${h} س ${m} د`;
}

export function computePostPrayerTasbihSlot(
  timings: Record<PrayerName, string>,
  nowMinutes: number,
  windowMinutes: 45 | 90 | 0,
  completedFard: Partial<Record<FardPrayerName, boolean>>
): {active: boolean; prayer: FardPrayerName; minutesSince: number; expiresInMinutes: number | null} | null {
  const win = computeActivePrayerWindow(timings, nowMinutes);
  const prayer = win.currentFard;
  if (completedFard[prayer]) return null;
  if (windowMinutes === 0) {
    // Active until next fard prayer
    return {
      active: true,
      prayer,
      minutesSince: win.minutesSinceCurrentFard,
      expiresInMinutes: null,
    };
  }
  if (win.minutesSinceCurrentFard >= 0 && win.minutesSinceCurrentFard <= windowMinutes) {
    return {
      active: true,
      prayer,
      minutesSince: win.minutesSinceCurrentFard,
      expiresInMinutes: Math.max(0, windowMinutes - win.minutesSinceCurrentFard),
    };
  }
  return null;
}

export function computeAdhkarWindow(
  timings: Record<PrayerName, string>,
  nowMinutes: number,
  morningCutoff: 'dhuhr' | 'asr' | 'maghrib' = 'dhuhr',
  eveningStart: 'asr' | 'maghrib' = 'asr'
): 'morning' | 'evening' {
  const fajr = parseHHMMToMinutes(timings.fajr);
  const morningEnd = parseHHMMToMinutes(timings[morningCutoff]);
  const eveningBegin = parseHHMMToMinutes(timings[eveningStart]);

  if (nowMinutes >= fajr && nowMinutes < morningEnd) return 'morning';
  if (nowMinutes >= eveningBegin || nowMinutes < fajr) return 'evening';
  // Midday gap defaults gently to morning until evening window opens
  return 'morning';
}

function makeCacheId(locationId: string, year: number, month: number, methodId: number, asrSchool: 0 | 1): string {
  return `${locationId}:${year}-${String(month).padStart(2, '0')}:m${methodId}:s${asrSchool}`;
}

const WEEKDAY_MAP: Record<string, number> = {
  Sunday: 0,
  Monday: 1,
  Tuesday: 2,
  Wednesday: 3,
  Thursday: 4,
  Friday: 5,
  Saturday: 6,
};

interface AlAdhanCalendarDay {
  timings: Record<string, string>;
  date: {
    gregorian: {
      date: string; // "DD-MM-YYYY"
      weekday: {en: string};
      day: string;
      month: {number: number; en: string};
      year: string;
    };
    hijri: {
      day: string;
      month: {number: number; ar: string};
      year: string;
    };
  };
}

const GREGORIAN_MONTHS_AR = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

export async function getOrFetchPrayerMonth(
  location: PrayerCityOption | SavedPrayerLocation,
  year: number,
  month: number,
  methodId: number,
  asrSchool: 0 | 1,
  forceRefresh = false
): Promise<{record: PrayerMonthCacheRecord | null; source: 'network' | 'cache' | 'offline-empty'}> {
  const id = makeCacheId(location.id, year, month, methodId, asrSchool);

  if (!forceRefresh) {
    try {
      const cached = await db.prayerCache.get(id);
      if (cached && cached.days.length >= 28) {
        return {record: cached, source: 'cache'};
      }
    } catch {
      // Ignore IDB restrictions
    }
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    try {
      const fallback = await db.prayerCache.get(id);
      if (fallback) return {record: fallback, source: 'cache'};
    } catch {
      // Ignore
    }
    return {record: null, source: 'offline-empty'};
  }

  try {
    const tzQuery = isValidIanaTimezone(location.timezone)
      ? `&timezonestring=${encodeURIComponent(location.timezone)}`
      : '';
    const url = `https://api.aladhan.com/v1/calendar/${year}/${month}?latitude=${encodeURIComponent(
      String(location.lat)
    )}&longitude=${encodeURIComponent(String(location.lng))}&method=${methodId}&school=${asrSchool}${tzQuery}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as {data?: AlAdhanCalendarDay[]};
    const rawDays = json.data ?? [];
    if (rawDays.length === 0) throw new Error('Empty calendar');

    const days: PrayerDaySchedule[] = rawDays.map((d) => {
      const g = d.date.gregorian;
      const gMonth = Number(g.month.number);
      const dateKey = `${g.year}-${String(gMonth).padStart(2, '0')}-${String(g.day).padStart(2, '0')}`;
      return {
        dateKey,
        gregorianLabelAr: `${Number(g.day)} ${GREGORIAN_MONTHS_AR[gMonth - 1] ?? ''} ${g.year}`,
        hijriDay: Number(d.date.hijri.day),
        hijriMonthNumber: Number(d.date.hijri.month.number),
        hijriMonthAr: d.date.hijri.month.ar,
        hijriYear: Number(d.date.hijri.year),
        weekdayIndex: WEEKDAY_MAP[g.weekday.en] ?? 0,
        timings: {
          fajr: cleanAlAdhanTime(d.timings.Fajr ?? '05:00'),
          sunrise: cleanAlAdhanTime(d.timings.Sunrise ?? '06:15'),
          dhuhr: cleanAlAdhanTime(d.timings.Dhuhr ?? '12:00'),
          asr: cleanAlAdhanTime(d.timings.Asr ?? '15:15'),
          maghrib: cleanAlAdhanTime(d.timings.Maghrib ?? '18:00'),
          isha: cleanAlAdhanTime(d.timings.Isha ?? '19:30'),
        },
      };
    });

    const record: PrayerMonthCacheRecord = {
      id,
      locationId: location.id,
      year,
      month,
      methodId,
      asrSchool,
      days,
      fetchedAt: Date.now(),
    };
    try {
      await db.prayerCache.put(record);
    } catch {
      // Ignore IDB restrictions
    }
    return {record, source: 'network'};
  } catch {
    try {
      const fallback = await db.prayerCache.get(id);
      if (fallback) return {record: fallback, source: 'cache'};
    } catch {
      // Ignore
    }
    return {record: null, source: 'offline-empty'};
  }
}

export function adjustHijriDay(day: PrayerDaySchedule, offset: number): {day: number; monthAr: string; year: number} {
  if (!offset) return {day: day.hijriDay, monthAr: day.hijriMonthAr, year: day.hijriYear};
  const adjusted = day.hijriDay + offset;
  if (adjusted < 1) {
    return {day: 30 + adjusted, monthAr: day.hijriMonthAr, year: day.hijriYear};
  }
  if (adjusted > 30) {
    return {day: adjusted - 30, monthAr: day.hijriMonthAr, year: day.hijriYear};
  }
  return {day: adjusted, monthAr: day.hijriMonthAr, year: day.hijriYear};
}

// ---- Daily Prayer Log (IndexedDB) ----

export async function getPrayerLog(dateKey: string = getLocalDateKey()): Promise<PrayerLogRecord> {
  try {
    const existing = await db.prayerLog.get(dateKey);
    if (existing) return existing;
  } catch {
    // Ignore
  }
  return {
    id: dateKey,
    dateKey,
    fard: {},
    sunnah: {},
    postPrayerTasbihDone: {},
    updatedAt: 0,
  };
}

export async function setFardPrayerStatus(
  prayer: FardPrayerName,
  status: PrayerStatus | null,
  dateKey: string = getLocalDateKey()
): Promise<PrayerLogRecord> {
  const prev = await getPrayerLog(dateKey);
  const fard = {...prev.fard};
  if (status === null) delete fard[prayer];
  else fard[prayer] = status;
  const record: PrayerLogRecord = {...prev, id: dateKey, dateKey, fard, updatedAt: Date.now()};
  try {
    await db.prayerLog.put(record);
  } catch {
    // Ignore
  }
  return record;
}

export async function toggleSunnahPrayer(
  sunnah: SunnahPrayerName,
  dateKey: string = getLocalDateKey()
): Promise<PrayerLogRecord> {
  const prev = await getPrayerLog(dateKey);
  const nextVal = !prev.sunnah[sunnah];
  const record: PrayerLogRecord = {
    ...prev,
    id: dateKey,
    dateKey,
    sunnah: {...prev.sunnah, [sunnah]: nextVal},
    updatedAt: Date.now(),
  };
  try {
    await db.prayerLog.put(record);
  } catch {
    // Ignore
  }
  return record;
}

export async function markPostPrayerTasbihDone(
  prayer: FardPrayerName,
  done = true,
  dateKey: string = getLocalDateKey()
): Promise<PrayerLogRecord> {
  const prev = await getPrayerLog(dateKey);
  const record: PrayerLogRecord = {
    ...prev,
    id: dateKey,
    dateKey,
    postPrayerTasbihDone: {...prev.postPrayerTasbihDone, [prayer]: done},
    updatedAt: Date.now(),
  };
  try {
    await db.prayerLog.put(record);
  } catch {
    // Ignore
  }
  return record;
}

export async function getLast7DaysLogs(endDate: Date = new Date()): Promise<PrayerLogRecord[]> {
  const out: PrayerLogRecord[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(endDate);
    d.setDate(endDate.getDate() - i);
    out.push(await getPrayerLog(getLocalDateKey(d)));
  }
  return out;
}
