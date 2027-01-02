import type {FardPrayerName} from '../../../types';
import {
  normalizeNotificationSoundPreset,
  type NotificationSoundPreset,
} from '../../../services/notificationSound';

export const DISPLAY_SETTINGS_STORAGE_KEY = 'midad:display_settings:v1';

export type DisplayPreset = 'home' | 'mosque';
export type DisplayThemeMode = 'night' | 'oled' | 'parchment';
export type DisplayClockFormat = '12h' | '24h';
export type DisplayLowerMode = 'ayah_tafsir' | 'adhkar' | 'clock_only';
export type DisplayRotateIntervalSec = 45 | 90 | 180;

export interface DisplaySettings {
  preset: DisplayPreset;
  customTitle: string;
  theme: DisplayThemeMode;
  clockFormat: DisplayClockFormat;
  lowerMode: DisplayLowerMode;
  rotateIntervalSec: DisplayRotateIntervalSec;
  iqamahMinutes: Record<FardPrayerName, number>;
  showRowEtiquetteReminder: boolean;
  soundPreset: NotificationSoundPreset;
  muted: boolean;
  nightDimEnabled: boolean;
  nightDimStart: string;
  nightDimEnd: string;
  brightnessPct: number;
  oledShiftEnabled: boolean;
}

export const DEFAULT_IQAMAH_MINUTES: Record<FardPrayerName, number> = {
  fajr: 20,
  dhuhr: 15,
  asr: 15,
  maghrib: 10,
  isha: 15,
};

export const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  preset: 'home',
  customTitle: '',
  theme: 'night',
  clockFormat: '12h',
  lowerMode: 'ayah_tafsir',
  rotateIntervalSec: 90,
  iqamahMinutes: {...DEFAULT_IQAMAH_MINUTES},
  showRowEtiquetteReminder: true,
  soundPreset: 'soft_chime',
  muted: false,
  nightDimEnabled: false,
  nightDimStart: '23:00',
  nightDimEnd: '04:00',
  brightnessPct: 100,
  oledShiftEnabled: true,
};

export function sanitizeCustomTitle(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F<>]/g, '')
    .replace(/\s+/g, ' ')
    .trimStart()
    .slice(0, 48);
}

export function clampIqamahMinutes(raw: unknown, fallback: number): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(1, Math.min(60, Math.round(num)));
}

export function clampBrightnessPct(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 100;
  return Math.max(40, Math.min(100, Math.round(num)));
}

function normalizeHHMM(raw: unknown, fallback: string): string {
  if (typeof raw === 'string' && /^\d{2}:\d{2}$/.test(raw)) {
    const [h, m] = raw.split(':').map(Number);
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) return raw;
  }
  return fallback;
}

export function normalizeDisplaySettings(raw: Partial<DisplaySettings> | null | undefined): DisplaySettings {
  const p = raw ?? {};
  const preset: DisplayPreset = p.preset === 'mosque' ? 'mosque' : 'home';
  const theme: DisplayThemeMode =
    p.theme === 'oled' || p.theme === 'parchment' ? p.theme : 'night';
  const clockFormat: DisplayClockFormat = p.clockFormat === '24h' ? '24h' : '12h';
  const lowerMode: DisplayLowerMode =
    p.lowerMode === 'adhkar' || p.lowerMode === 'clock_only' ? p.lowerMode : 'ayah_tafsir';
  const rotateIntervalSec: DisplayRotateIntervalSec =
    p.rotateIntervalSec === 45 || p.rotateIntervalSec === 180 ? p.rotateIntervalSec : 90;

  return {
    preset,
    customTitle: sanitizeCustomTitle(p.customTitle).trim(),
    theme,
    clockFormat,
    lowerMode,
    rotateIntervalSec,
    iqamahMinutes: {
      fajr: clampIqamahMinutes(p.iqamahMinutes?.fajr, DEFAULT_IQAMAH_MINUTES.fajr),
      dhuhr: clampIqamahMinutes(p.iqamahMinutes?.dhuhr, DEFAULT_IQAMAH_MINUTES.dhuhr),
      asr: clampIqamahMinutes(p.iqamahMinutes?.asr, DEFAULT_IQAMAH_MINUTES.asr),
      maghrib: clampIqamahMinutes(p.iqamahMinutes?.maghrib, DEFAULT_IQAMAH_MINUTES.maghrib),
      isha: clampIqamahMinutes(p.iqamahMinutes?.isha, DEFAULT_IQAMAH_MINUTES.isha),
    },
    showRowEtiquetteReminder:
      typeof p.showRowEtiquetteReminder === 'boolean' ? p.showRowEtiquetteReminder : true,
    soundPreset: normalizeNotificationSoundPreset(p.soundPreset),
    muted: typeof p.muted === 'boolean' ? p.muted : preset === 'mosque',
    nightDimEnabled: Boolean(p.nightDimEnabled),
    nightDimStart: normalizeHHMM(p.nightDimStart, '23:00'),
    nightDimEnd: normalizeHHMM(p.nightDimEnd, '04:00'),
    brightnessPct: clampBrightnessPct(p.brightnessPct),
    oledShiftEnabled:
      typeof p.oledShiftEnabled === 'boolean'
        ? p.oledShiftEnabled
        : theme !== 'parchment',
  };
}

export function applyDisplayPreset(
  current: DisplaySettings,
  nextPreset: DisplayPreset
): DisplaySettings {
  if (nextPreset === current.preset) return current;
  if (nextPreset === 'mosque') {
    return {
      ...current,
      preset: 'mosque',
      showRowEtiquetteReminder: true,
      muted: true,
    };
  }
  return {
    ...current,
    preset: 'home',
    muted: false,
    lowerMode: current.lowerMode === 'clock_only' ? 'ayah_tafsir' : current.lowerMode,
  };
}

export function cycleDisplayTheme(theme: DisplayThemeMode): DisplayThemeMode {
  if (theme === 'night') return 'oled';
  if (theme === 'oled') return 'parchment';
  return 'night';
}

export function loadDisplaySettings(): DisplaySettings {
  if (typeof window === 'undefined') return {...DEFAULT_DISPLAY_SETTINGS};
  try {
    const raw = window.localStorage.getItem(DISPLAY_SETTINGS_STORAGE_KEY);
    if (!raw) return {...DEFAULT_DISPLAY_SETTINGS};
    return normalizeDisplaySettings(JSON.parse(raw) as Partial<DisplaySettings>);
  } catch {
    return {...DEFAULT_DISPLAY_SETTINGS};
  }
}

export function saveDisplaySettings(next: DisplaySettings): DisplaySettings {
  const sanitized = normalizeDisplaySettings(next);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(DISPLAY_SETTINGS_STORAGE_KEY, JSON.stringify(sanitized));
    } catch {
      // Ignore storage quota restrictions
    }
  }
  return sanitized;
}
