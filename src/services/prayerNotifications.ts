import type {FardPrayerName, PrayerDaySchedule} from '../types';
import {
  FARD_PRAYERS,
  PRAYER_LABELS_AR,
  applyMinuteOffsets,
  loadPrayerSettings,
  parseHHMMToMinutes,
} from './prayerService';
import {resolveLocationInTimezoneNow} from './prayerLocationService';
import {
  getNotificationPermission,
  showSystemNotification,
} from '../platform/notifications';
import {
  DEFAULT_NOTIFICATION_SOUND_PRESET,
  DEFAULT_NOTIFICATION_SOUND_VOLUME,
  clampNotificationSoundVolume,
  normalizeNotificationSoundPreset,
  playNotificationSound,
  type NotificationSoundPreset,
} from './notificationSound';

export const PRAYER_NOTIF_STORAGE_KEY = 'midad:prayer:notifications:v1';
const SENT_LOG_STORAGE_KEY = 'midad:prayer:notifications:sent:v1';
const GRACE_WINDOW_MINUTES = 5;

export type PreAdhanOffset = 0 | 5 | 10;
export type PostPrayerReminderOffset = 0 | 10 | 15;

export interface PrayerNotificationSettings {
  enabled: boolean;
  perPrayer: Record<FardPrayerName, boolean>;
  preAdhanMinutes: PreAdhanOffset;
  postPrayerReminderMinutes: PostPrayerReminderOffset;
  quietHoursEnabled: boolean;
  quietHoursStart: string; // HH:MM
  quietHoursEnd: string;   // HH:MM
  softChimeEnabled: boolean;
  notificationSoundPreset: NotificationSoundPreset;
  notificationSoundVolume: number;
}

export const DEFAULT_PRAYER_NOTIFICATION_SETTINGS: PrayerNotificationSettings = {
  enabled: false,
  perPrayer: {
    fajr: true,
    dhuhr: true,
    asr: true,
    maghrib: true,
    isha: true,
  },
  preAdhanMinutes: 0,
  postPrayerReminderMinutes: 0,
  quietHoursEnabled: false,
  quietHoursStart: '23:00',
  quietHoursEnd: '04:30',
  softChimeEnabled: false,
  notificationSoundPreset: DEFAULT_NOTIFICATION_SOUND_PRESET,
  notificationSoundVolume: DEFAULT_NOTIFICATION_SOUND_VOLUME,
};

export function loadPrayerNotificationSettings(): PrayerNotificationSettings {
  if (typeof window === 'undefined') return {...DEFAULT_PRAYER_NOTIFICATION_SETTINGS};
  try {
    const raw = localStorage.getItem(PRAYER_NOTIF_STORAGE_KEY);
    if (!raw) return {...DEFAULT_PRAYER_NOTIFICATION_SETTINGS};
    const parsed = JSON.parse(raw) as Partial<PrayerNotificationSettings>;
    return {
      ...DEFAULT_PRAYER_NOTIFICATION_SETTINGS,
      ...parsed,
      perPrayer: {
        ...DEFAULT_PRAYER_NOTIFICATION_SETTINGS.perPrayer,
        ...(parsed.perPrayer ?? {}),
      },
      preAdhanMinutes:
        parsed.preAdhanMinutes === 5 || parsed.preAdhanMinutes === 10
          ? parsed.preAdhanMinutes
          : 0,
      postPrayerReminderMinutes:
        parsed.postPrayerReminderMinutes === 10 || parsed.postPrayerReminderMinutes === 15
          ? parsed.postPrayerReminderMinutes
          : 0,
      softChimeEnabled: Boolean(parsed.softChimeEnabled),
      notificationSoundPreset: normalizeNotificationSoundPreset(
        parsed.notificationSoundPreset ?? (parsed.softChimeEnabled === false ? undefined : 'soft_chime')
      ),
      notificationSoundVolume: clampNotificationSoundVolume(parsed.notificationSoundVolume),
      quietHoursEnabled: Boolean(parsed.quietHoursEnabled),
      quietHoursStart:
        typeof parsed.quietHoursStart === 'string' && /^\d{2}:\d{2}$/.test(parsed.quietHoursStart)
          ? parsed.quietHoursStart
          : '23:00',
      quietHoursEnd:
        typeof parsed.quietHoursEnd === 'string' && /^\d{2}:\d{2}$/.test(parsed.quietHoursEnd)
          ? parsed.quietHoursEnd
          : '04:30',
    };
  } catch {
    return {...DEFAULT_PRAYER_NOTIFICATION_SETTINGS};
  }
}

export function savePrayerNotificationSettings(
  next: PrayerNotificationSettings
): PrayerNotificationSettings {
  try {
    localStorage.setItem(PRAYER_NOTIF_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function isWithinQuietHours(
  nowMinutes: number,
  startHHMM: string,
  endHHMM: string
): boolean {
  const start = parseHHMMToMinutes(startHHMM);
  const end = parseHHMMToMinutes(endHHMM);
  if (Number.isNaN(start) || Number.isNaN(end) || start === end) return false;
  if (start < end) {
    return nowMinutes >= start && nowMinutes < end;
  }
  // Wraps past midnight (e.g., 23:00 -> 04:30)
  return nowMinutes >= start || nowMinutes < end;
}

function readSentTags(): Record<string, number> {
  try {
    const raw = localStorage.getItem(SENT_LOG_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, number>;
    const cutoff = Date.now() - 3 * 24 * 60 * 60 * 1000;
    const cleaned: Record<string, number> = {};
    for (const [k, ts] of Object.entries(parsed)) {
      if (typeof ts === 'number' && ts >= cutoff) cleaned[k] = ts;
    }
    return cleaned;
  } catch {
    return {};
  }
}

function markTagSent(tag: string): void {
  const log = readSentTags();
  log[tag] = Date.now();
  try {
    localStorage.setItem(SENT_LOG_STORAGE_KEY, JSON.stringify(log));
  } catch {
    // Ignore storage errors
  }
}

export interface DuePrayerEvent {
  tag: string;
  prayer: FardPrayerName;
  kind: 'pre-adhan' | 'adhan' | 'post-prayer';
  title: string;
  body: string;
  url: string;
}

export function findDuePrayerNotifications(
  schedule: PrayerDaySchedule,
  minuteOffsets: Record<string, number>,
  prefs: PrayerNotificationSettings,
  nowDate: Date = new Date(),
  alreadySent: Record<string, number> = {},
  timezone?: string | null
): DuePrayerEvent[] {
  if (!prefs.enabled) return [];
  const nowMinutes = timezone
    ? resolveLocationInTimezoneNow(timezone, nowDate).nowMinutes
    : nowDate.getHours() * 60 + nowDate.getMinutes();

  if (
    prefs.quietHoursEnabled &&
    isWithinQuietHours(nowMinutes, prefs.quietHoursStart, prefs.quietHoursEnd)
  ) {
    return [];
  }

  const adjusted = applyMinuteOffsets(schedule.timings, minuteOffsets as never);
  const due: DuePrayerEvent[] = [];

  for (const prayer of FARD_PRAYERS) {
    if (!prefs.perPrayer[prayer]) continue;
    const prayerMinutes = parseHHMMToMinutes(adjusted[prayer]);
    const label = PRAYER_LABELS_AR[prayer];

    // 1. Pre-adhan / Adhan reminder
    const triggerMin = prayerMinutes - prefs.preAdhanMinutes;
    const diff = nowMinutes - triggerMin;
    if (diff >= 0 && diff <= GRACE_WINDOW_MINUTES) {
      const tag = `prayer-${schedule.dateKey}-${prayer}${prefs.preAdhanMinutes > 0 ? `-pre${prefs.preAdhanMinutes}` : ''}`;
      if (!alreadySent[tag]) {
        due.push({
          tag,
          prayer,
          kind: prefs.preAdhanMinutes > 0 ? 'pre-adhan' : 'adhan',
          title:
            prefs.preAdhanMinutes > 0
              ? `اقتربت صلاة ${label}`
              : `حان الآن وقت صلاة ${label}`,
          body:
            prefs.preAdhanMinutes > 0
              ? `يتبقّى ${prefs.preAdhanMinutes} دقائق على أذان ${label}.`
              : `افتح صفحة الصلاة لتسجيلها ومتابعة تسبيحات ما بعد الصلاة.`,
          url: '/prayer',
        });
      }
    }

    // 2. Optional post-prayer adhkar reminder
    if (prefs.postPrayerReminderMinutes > 0) {
      const postTrigger = prayerMinutes + prefs.postPrayerReminderMinutes;
      const postDiff = nowMinutes - postTrigger;
      if (postDiff >= 0 && postDiff <= GRACE_WINDOW_MINUTES) {
        const tag = `prayer-${schedule.dateKey}-${prayer}-post${prefs.postPrayerReminderMinutes}`;
        if (!alreadySent[tag]) {
          due.push({
            tag,
            prayer,
            kind: 'post-prayer',
            title: `أذكار ما بعد صلاة ${label}`,
            body: 'لا تنسَ تسبيحات ما بعد الصلاة وآية الكرسي والمعوذات.',
            url: '/prayer',
          });
        }
      }
    }
  }

  return due;
}

export async function reconcileDuePrayerNotifications(
  monthDays: PrayerDaySchedule[],
  onForegroundToast?: (message: string) => void
): Promise<number> {
  const prefs = loadPrayerNotificationSettings();
  if (!prefs.enabled || monthDays.length === 0) return 0;

  const prayerSettings = loadPrayerSettings();
  const tz = prayerSettings.location?.timezone;
  const tzNow = resolveLocationInTimezoneNow(tz, new Date());
  const todayKey = tzNow.dateKey;
  const todaySchedule = monthDays.find((d) => d.dateKey === todayKey);
  if (!todaySchedule) return 0;

  const sent = readSentTags();
  const due = findDuePrayerNotifications(
    todaySchedule,
    prayerSettings.minuteOffsets,
    prefs,
    new Date(),
    sent,
    tz
  );
  if (due.length === 0) return 0;

  let fired = 0;
  const perm = getNotificationPermission();
  const isSilent = prefs.notificationSoundPreset === 'silent';
  const nowMinutes = tzNow.nowMinutes;
  const quietNow =
    prefs.quietHoursEnabled &&
    isWithinQuietHours(nowMinutes, prefs.quietHoursStart, prefs.quietHoursEnd);
  for (const item of due) {
    markTagSent(item.tag);
    fired += 1;

    if (perm === 'granted') {
      await showSystemNotification({
        title: item.title,
        body: item.body,
        tag: item.tag,
        url: item.url,
        silent: isSilent || quietNow,
      });
    }
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      playNotificationSound(prefs.notificationSoundPreset, prefs.notificationSoundVolume, {
        quietHoursActive: quietNow,
      });
    }
    onForegroundToast?.(`${item.title} — ${item.body}`);
  }
  return fired;
}

export async function sendTestPrayerNotification(
  prefs: PrayerNotificationSettings,
  onToast?: (msg: string) => void
): Promise<void> {
  const perm = getNotificationPermission();
  const isSilent = prefs.notificationSoundPreset === 'silent';
  const nowMinutes = new Date().getHours() * 60 + new Date().getMinutes();
  const quietNow =
    prefs.quietHoursEnabled &&
    isWithinQuietHours(nowMinutes, prefs.quietHoursStart, prefs.quietHoursEnd);

  if (perm === 'granted') {
    const mode = await showSystemNotification({
      title: 'تنبيه تجريبي من مِداد',
      body: 'تنبيهات الصلاة الهادئة تعمل بشكل صحيح على هذا الجهاز.',
      tag: `prayer-test-${Date.now()}`,
      url: '/prayer',
      silent: isSilent || quietNow,
    });
    playNotificationSound(prefs.notificationSoundPreset, prefs.notificationSoundVolume, {
      quietHoursActive: quietNow,
    });
    if (mode !== 'unavailable') {
      onToast?.(
        quietNow
          ? 'أُرسل إشعار تجريبي صامت (ساعات الهدوء مفعّلة حالياً)'
          : 'أُرسل إشعار تجريبي هادئ الآن'
      );
      return;
    }
  }
  playNotificationSound(prefs.notificationSoundPreset, prefs.notificationSoundVolume, {
    quietHoursActive: quietNow,
  });
  onToast?.(
    quietNow
      ? 'معاينة داخلية صامتة (ساعات الهدوء مفعّلة حالياً)'
      : 'معاينة داخلية: تنبيه تجريبي من مِداد (فعّل إذن الإشعارات لاستقبالها خارج التبويب)'
  );
}

function escapeIcsText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}

function formatIcsLocalDateTime(dateKey: string, hhmm: string): string {
  // dateKey: YYYY-MM-DD, hhmm: HH:MM
  const d = dateKey.replace(/-/g, '');
  const [h, m] = hhmm.split(':');
  return `${d}T${String(h ?? '00').padStart(2, '0')}${String(m ?? '00').padStart(2, '0')}00`;
}

function addMinutesToDateTimeKey(dateKey: string, hhmm: string, deltaMinutes: number): string {
  const [y, mo, da] = dateKey.split('-').map(Number);
  const [h, m] = hhmm.split(':').map(Number);
  const dt = new Date(y, (mo || 1) - 1, da || 1, h || 0, (m || 0) + deltaMinutes, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}T${pad(dt.getHours())}${pad(dt.getMinutes())}00`;
}

/**
 * Generates a valid RFC-5545 .ics calendar file containing the month's fard prayers
 * with VALARM reminders so mobile/desktop OS calendars notify reliably even offline
 * or when browser tabs are closed.
 */
export function generateMonthlyPrayerIcs(
  days: PrayerDaySchedule[],
  cityAr: string,
  minuteOffsets: Record<string, number>,
  prefs: PrayerNotificationSettings
): string {
  const dtStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Midad Quran Sanctuary//Prayer Schedule//AR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`مواقيت الصلاة — ${cityAr} (مِداد)`)}`,
  ];

  const alarmMinutes = prefs.preAdhanMinutes > 0 ? prefs.preAdhanMinutes : 0;

  for (const day of days) {
    const adjusted = applyMinuteOffsets(day.timings, minuteOffsets as never);
    for (const prayer of FARD_PRAYERS) {
      if (!prefs.perPrayer[prayer]) continue;
      const startTime = adjusted[prayer];
      const dtStart = formatIcsLocalDateTime(day.dateKey, startTime);
      const dtEnd = addMinutesToDateTimeKey(day.dateKey, startTime, 15);
      const label = PRAYER_LABELS_AR[prayer];
      const uid = `midad-${day.dateKey}-${prayer}@midad.app`;

      lines.push(
        'BEGIN:VEVENT',
        `UID:${uid}`,
        `DTSTAMP:${dtStamp}`,
        `DTSTART:${dtStart}`,
        `DTEND:${dtEnd}`,
        `SUMMARY:${escapeIcsText(`صلاة ${label}`)}`,
        `DESCRIPTION:${escapeIcsText(`مواقيت الصلاة من تطبيق مِداد — ${cityAr}`)}`,
        'BEGIN:VALARM',
        'ACTION:DISPLAY',
        `DESCRIPTION:${escapeIcsText(alarmMinutes > 0 ? `اقتربت صلاة ${label}` : `حان وقت صلاة ${label}`)}`,
        `TRIGGER:${alarmMinutes > 0 ? `-PT${alarmMinutes}M` : 'PT0S'}`,
        'END:VALARM',
        'END:VEVENT'
      );
    }
  }

  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}

export function downloadPrayerIcs(icsContent: string, citySlug: string): void {
  const safeSlug = citySlug.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'city';
  const now = new Date();
  const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const blob = new Blob([icsContent], {type: 'text/calendar;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `midad-prayer-times-${safeSlug}-${ym}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
