import {db} from '../db/schema';
import type {DailyWirdKind, DailyWirdRecord} from '../types';
import {getLocalDateKey} from './adhkarProgressService';

export const DEFAULT_DAILY_WIRD: DailyWirdRecord = {
  id: 'primary',
  kind: 'pages',
  targetValue: 2,
  targetLabelAr: 'صفحتان يومياً',
  log: {},
  updatedAt: 0,
};

export function formatWirdTargetLabel(kind: DailyWirdKind, value: number, surahNameAr?: string): string {
  if (kind === 'surah' && surahNameAr) return surahNameAr;
  if (kind === 'minutes') return `${value} دقيقة يومياً`;
  if (value === 1) return 'صفحة يومياً';
  if (value === 2) return 'صفحتان يومياً';
  return `${value} صفحات يومياً`;
}

export async function getDailyWird(): Promise<DailyWirdRecord> {
  try {
    const rec = await db.dailyWird.get('primary');
    if (rec) return rec;
  } catch {
    // Ignore IDB restrictions
  }
  return DEFAULT_DAILY_WIRD;
}

export async function saveDailyWirdConfig(
  kind: DailyWirdKind,
  targetValue: number,
  options?: {linkedSurahNumber?: number; linkedPageNumber?: number; surahNameAr?: string}
): Promise<DailyWirdRecord> {
  const prev = await getDailyWird();
  const safeVal = Math.max(1, Math.round(targetValue));
  const next: DailyWirdRecord = {
    ...prev,
    id: 'primary',
    kind,
    targetValue: kind === 'surah' ? 1 : safeVal,
    targetLabelAr: formatWirdTargetLabel(kind, safeVal, options?.surahNameAr),
    linkedSurahNumber: options?.linkedSurahNumber,
    linkedPageNumber: options?.linkedPageNumber,
    updatedAt: Date.now(),
  };
  try {
    await db.dailyWird.put(next);
  } catch {
    // Ignore
  }
  return next;
}

export async function toggleDailyWirdToday(
  dateKey: string = getLocalDateKey()
): Promise<DailyWirdRecord> {
  const prev = await getDailyWird();
  const current = prev.log[dateKey] ?? 0;
  const done = current >= prev.targetValue;
  const nextLog = {...prev.log, [dateKey]: done ? 0 : prev.targetValue};
  const next: DailyWirdRecord = {
    ...prev,
    id: 'primary',
    log: nextLog,
    updatedAt: Date.now(),
  };
  try {
    await db.dailyWird.put(next);
  } catch {
    // Ignore
  }
  return next;
}
