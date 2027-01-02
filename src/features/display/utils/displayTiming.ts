import type {FardPrayerName, PrayerDaySchedule, PrayerName} from '../../../types';
import {
  ALL_PRAYER_ROWS,
  FARD_PRAYERS,
  PRAYER_LABELS_AR,
  adjustHijriDay,
  applyMinuteOffsets,
  parseHHMMToMinutes,
} from '../../../services/prayerService';
import {resolveLocationInTimezoneNow} from '../../../services/prayerLocationService';
import {isWithinQuietHours} from '../../../services/prayerNotifications';
import type {
  DisplayClockFormat,
  DisplayPreset,
  DisplaySettings,
} from './displaySettings';

const ARABIC_WEEKDAYS = [
  'الأحد',
  'الاثنين',
  'الثلاثاء',
  'الأربعاء',
  'الخميس',
  'الجمعة',
  'السبت',
] as const;

const GREGORIAN_MONTHS_AR = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
] as const;

export interface FormattedClockParts {
  mainTime: string;
  seconds: string;
  periodAr: 'ص' | 'م' | null;
}

export function formatClockDisplay(
  now: Date,
  format: DisplayClockFormat,
  timezone?: string | null
): FormattedClockParts {
  const snap = timezone ? resolveLocationInTimezoneNow(timezone, now) : null;
  const h24 = snap ? snap.hours : now.getHours();
  const m = snap ? snap.minutes : now.getMinutes();
  const s = snap ? snap.seconds : now.getSeconds();
  const pad = (n: number) => String(n).padStart(2, '0');

  if (format === '24h') {
    return {
      mainTime: `${pad(h24)}:${pad(m)}`,
      seconds: pad(s),
      periodAr: null,
    };
  }
  const periodAr: 'ص' | 'م' = h24 >= 12 ? 'م' : 'ص';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return {
    mainTime: `${pad(h12)}:${pad(m)}`,
    seconds: pad(s),
    periodAr,
  };
}

export function formatPrayerSlotTime(hhmm: string, format: DisplayClockFormat): string {
  const mins = parseHHMMToMinutes(hhmm);
  const h24 = Math.floor(mins / 60);
  const m = mins % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (format === '24h') {
    return `${pad(h24)}:${pad(m)}`;
  }
  const period = h24 >= 12 ? 'م' : 'ص';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${pad(h12)}:${pad(m)} ${period}`;
}

export function formatCountdownHMS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}`;
}

export function formatCountdownMS(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(m)}:${pad(s)}`;
}

export function formatPrayerHeadingAr(prayer: PrayerName): string {
  if (prayer === 'sunrise') return 'الشروق';
  return `صلاة ${PRAYER_LABELS_AR[prayer]}`;
}

export type DisplayPrayerState =
  | {
      kind: 'iqamah';
      prayer: FardPrayerName;
      prayerLabelAr: string;
      prayerHeadingAr: string;
      adhanHHMM: string;
      secondsUntilIqamah: number;
      showEtiquetteStrip: boolean;
      highlightedSlot: PrayerName;
      adjustedTimings: Record<PrayerName, string>;
      justEnteredAdhanKey: string | null;
    }
  | {
      kind: 'upcoming';
      nextPrayer: PrayerName;
      prayerLabelAr: string;
      prayerHeadingAr: string;
      nextPrayerHHMM: string;
      secondsUntilNext: number;
      highlightedSlot: PrayerName;
      adjustedTimings: Record<PrayerName, string>;
      justEnteredAdhanKey: string | null;
    };

export interface ResolveDisplayPrayerInput {
  todaySchedule: PrayerDaySchedule;
  tomorrowSchedule?: PrayerDaySchedule | null;
  minuteOffsets: Record<PrayerName, number>;
  preset: DisplayPreset;
  iqamahMinutes: Record<FardPrayerName, number>;
  showRowEtiquetteReminder: boolean;
  nowDate: Date;
  timezone?: string | null;
}

export function resolveDisplayPrayerState(
  input: ResolveDisplayPrayerInput
): DisplayPrayerState {
  const {
    todaySchedule,
    tomorrowSchedule,
    minuteOffsets,
    preset,
    iqamahMinutes,
    showRowEtiquetteReminder,
    nowDate,
    timezone,
  } = input;

  const adjustedToday = applyMinuteOffsets(todaySchedule.timings, minuteOffsets);
  const adjustedTomorrow = tomorrowSchedule
    ? applyMinuteOffsets(tomorrowSchedule.timings, minuteOffsets)
    : adjustedToday;

  const snap = timezone ? resolveLocationInTimezoneNow(timezone, nowDate) : null;
  const nowSec = snap
    ? snap.nowSeconds
    : nowDate.getHours() * 3600 + nowDate.getMinutes() * 60 + nowDate.getSeconds();

  // Detect fresh Adhan arrival within first 10 seconds for single-chime guard
  let justEnteredAdhanKey: string | null = null;
  for (const fard of FARD_PRAYERS) {
    const fardSec = parseHHMMToMinutes(adjustedToday[fard]) * 60;
    const diff = nowSec - fardSec;
    if (diff >= 0 && diff <= 10) {
      justEnteredAdhanKey = `${todaySchedule.dateKey}:${fard}`;
      break;
    }
  }

  // Mosque Preset: Adhan -> Iqamah Countdown Window
  if (preset === 'mosque') {
    for (const fard of FARD_PRAYERS) {
      const adhanSec = parseHHMMToMinutes(adjustedToday[fard]) * 60;
      const offsetMin = Math.max(1, Math.min(60, iqamahMinutes[fard] ?? 15));
      const iqamahSec = adhanSec + offsetMin * 60;

      if (nowSec >= adhanSec && nowSec < iqamahSec) {
        const remainingSec = iqamahSec - nowSec;
        const etiquetteThresholdSec = Math.min(300, offsetMin * 60);
        return {
          kind: 'iqamah',
          prayer: fard,
          prayerLabelAr: PRAYER_LABELS_AR[fard],
          prayerHeadingAr: formatPrayerHeadingAr(fard),
          adhanHHMM: adjustedToday[fard],
          secondsUntilIqamah: remainingSec,
          showEtiquetteStrip:
            showRowEtiquetteReminder && remainingSec <= etiquetteThresholdSec,
          highlightedSlot: fard,
          adjustedTimings: adjustedToday,
          justEnteredAdhanKey,
        };
      }
    }
  }

  // Normal Window: Upcoming prayer across today's 6 slots or tomorrow's Fajr
  for (const slot of ALL_PRAYER_ROWS) {
    const slotSec = parseHHMMToMinutes(adjustedToday[slot]) * 60;
    if (slotSec > nowSec) {
      return {
        kind: 'upcoming',
        nextPrayer: slot,
        prayerLabelAr: PRAYER_LABELS_AR[slot],
        prayerHeadingAr: formatPrayerHeadingAr(slot),
        nextPrayerHHMM: adjustedToday[slot],
        secondsUntilNext: slotSec - nowSec,
        highlightedSlot: slot,
        adjustedTimings: adjustedToday,
        justEnteredAdhanKey,
      };
    }
  }

  const tomorrowFajrSec = parseHHMMToMinutes(adjustedTomorrow.fajr) * 60;
  return {
    kind: 'upcoming',
    nextPrayer: 'fajr',
    prayerLabelAr: PRAYER_LABELS_AR.fajr,
    prayerHeadingAr: formatPrayerHeadingAr('fajr'),
    nextPrayerHHMM: adjustedTomorrow.fajr,
    secondsUntilNext: 86400 - nowSec + tomorrowFajrSec,
    highlightedSlot: 'fajr',
    adjustedTimings: adjustedToday,
    justEnteredAdhanKey,
  };
}

export function formatDisplayDatesAr(
  nowDate: Date,
  todaySchedule: PrayerDaySchedule | null,
  hijriOffset: number,
  timezone?: string | null
): {weekdayAr: string; hijriAr: string; gregorianAr: string} {
  const snap = timezone ? resolveLocationInTimezoneNow(timezone, nowDate) : null;
  const weekdayIdx = snap ? snap.weekdayIndex : nowDate.getDay();
  const weekdayAr = ARABIC_WEEKDAYS[weekdayIdx] ?? '';
  const gregorianAr = todaySchedule
    ? todaySchedule.gregorianLabelAr
    : snap
      ? `${snap.day} ${GREGORIAN_MONTHS_AR[snap.month - 1] ?? ''} ${snap.year}`
      : `${nowDate.getDate()} ${GREGORIAN_MONTHS_AR[nowDate.getMonth()] ?? ''} ${nowDate.getFullYear()}`;

  if (todaySchedule) {
    const h = adjustHijriDay(todaySchedule, hijriOffset);
    return {
      weekdayAr,
      hijriAr: `${h.day} ${h.monthAr} ${h.year} هـ`,
      gregorianAr,
    };
  }

  try {
    const hijriFmt = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', {
      timeZone: timezone || undefined,
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    return {
      weekdayAr,
      hijriAr: hijriFmt.format(nowDate),
      gregorianAr,
    };
  } catch {
    return {
      weekdayAr,
      hijriAr: '',
      gregorianAr,
    };
  }
}

export function computeOledMicroShift(
  minuteTick: number,
  enabled: boolean
): {x: number; y: number} {
  if (!enabled) return {x: 0, y: 0};
  const step = Math.abs(Math.floor(minuteTick)) % 8;
  const pattern: readonly [number, number][] = [
    [0, 0],
    [2, 0],
    [2, 2],
    [0, 2],
    [-2, 2],
    [-2, 0],
    [-2, -2],
    [0, -2],
  ];
  const [x, y] = pattern[step] ?? [0, 0];
  return {x, y};
}

export function computeDimScrimOpacity(
  settings: DisplaySettings,
  nowDate: Date,
  timezone?: string | null
): number {
  const manualReduction = Math.max(0, Math.min(0.6, (100 - settings.brightnessPct) / 100));
  const nowMinutes = timezone
    ? resolveLocationInTimezoneNow(timezone, nowDate).nowMinutes
    : nowDate.getHours() * 60 + nowDate.getMinutes();
  const nightActive =
    settings.nightDimEnabled &&
    isWithinQuietHours(nowMinutes, settings.nightDimStart, settings.nightDimEnd);
  if (!nightActive) return manualReduction;
  return Math.max(manualReduction, 0.38);
}
