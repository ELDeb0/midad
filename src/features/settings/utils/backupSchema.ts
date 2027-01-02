import type {
  AdhkarProgressRecord,
  AppSettings,
  BookmarkRecord,
  DailyWirdRecord,
  HifzSrsRecord,
  KhatmaPlanRecord,
  NoteRecord,
  PrayerLogRecord,
  PrayerSettings,
  SilkRibbonDefinition,
} from '../../../types';

export const MIDAD_BACKUP_SCHEMA_VERSION = 2;

export interface MidadBackupPayload {
  app: 'midad';
  schemaVersion: number;
  exportedAt: number;
  data: {
    bookmarks: BookmarkRecord[];
    silkRibbons: SilkRibbonDefinition[];
    notes: NoteRecord[];
    khatmaPlans: KhatmaPlanRecord[];
    hifzSrs: HifzSrsRecord[];
    settings: AppSettings | null;
    adhkarProgress?: AdhkarProgressRecord[];
    dailyWird?: DailyWirdRecord | null;
    prayerLog?: PrayerLogRecord[];
    prayerSettings?: PrayerSettings | null;
    notificationSoundPreset?: 'soft_chime' | 'gentle_pair' | 'silent';
    notificationSoundVolume?: number;
  };
}

export interface BackupValidationResult {
  valid: boolean;
  errorAr?: string;
  payload?: MidadBackupPayload;
  summary?: {
    bookmarks: number;
    notes: number;
    khatmaPlans: number;
    hifzItems: number;
    adhkarEntries?: number;
    prayerDays?: number;
  };
}

export function createBackupFilename(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `midad-backup-${y}${m}${d}-${hh}${mm}.json`;
}

export function validateBackupJson(rawText: string): BackupValidationResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {valid: false, errorAr: 'الملف المختار غير صالح كنسخة احتياطية.'};
  }

  if (!parsed || typeof parsed !== 'object') {
    return {valid: false, errorAr: 'بنية ملف النسخة الاحتياطية غير صالحة.'};
  }

  const obj = parsed as Record<string, unknown>;
  if (obj.app !== 'midad' || typeof obj.schemaVersion !== 'number' || !obj.data || typeof obj.data !== 'object') {
    return {valid: false, errorAr: 'هذا الملف ليس نسخة احتياطية صادرة عن تطبيق مِداد.'};
  }

  if (obj.schemaVersion > MIDAD_BACKUP_SCHEMA_VERSION) {
    return {valid: false, errorAr: 'إصدار النسخة الاحتياطية أحدث من إصدار التطبيق الحالي.'};
  }

  const data = obj.data as Record<string, unknown>;
  const arrays = ['bookmarks', 'silkRibbons', 'notes', 'khatmaPlans', 'hifzSrs'] as const;
  for (const key of arrays) {
    if (!Array.isArray(data[key])) {
      return {valid: false, errorAr: 'بعض أقسام النسخة الاحتياطية غير مكتملة أو تالفة.'};
    }
  }

  const payload = parsed as MidadBackupPayload;
  return {
    valid: true,
    payload,
    summary: {
      bookmarks: payload.data.bookmarks.length,
      notes: payload.data.notes.length,
      khatmaPlans: payload.data.khatmaPlans.length,
      hifzItems: payload.data.hifzSrs.length,
      adhkarEntries: Array.isArray(payload.data.adhkarProgress)
        ? payload.data.adhkarProgress.length
        : 0,
      prayerDays: Array.isArray(payload.data.prayerLog)
        ? payload.data.prayerLog.length
        : 0,
    },
  };
}
