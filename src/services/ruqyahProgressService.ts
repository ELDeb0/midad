import {db} from '../db/schema';
import type {AdhkarProgressRecord} from '../types';
import {RUQYAH_SEQUENCE} from '../data/ruqyahData';

export const RUQYAH_PROGRESS_ID = 'ruqyah:sequential';
export const RUQYAH_DATE_KEY = 'ruqyah:session';
export const RUQYAH_CATEGORY_KEY = 'ruqyah' as const;

export function emptyRuqyahProgress(): AdhkarProgressRecord {
  return {
    id: RUQYAH_PROGRESS_ID,
    dateKey: RUQYAH_DATE_KEY,
    categoryId: RUQYAH_CATEGORY_KEY,
    counts: {},
    completed: false,
    updatedAt: 0,
  };
}

export function isRuqyahSequenceComplete(counts: Record<string, number>): boolean {
  return RUQYAH_SEQUENCE.every((item) => (counts[item.id] ?? 0) >= item.repeatCount);
}

export async function getRuqyahProgress(): Promise<AdhkarProgressRecord> {
  try {
    const existing = await db.adhkarProgress.get(RUQYAH_PROGRESS_ID);
    if (existing) return existing;
  } catch {
    // Ignore IDB restrictions
  }
  return emptyRuqyahProgress();
}

export async function saveRuqyahCount(
  itemId: string,
  count: number
): Promise<AdhkarProgressRecord> {
  const prev = await getRuqyahProgress();
  const nextCounts = {...prev.counts, [itemId]: Math.max(0, count)};
  const record: AdhkarProgressRecord = {
    id: RUQYAH_PROGRESS_ID,
    dateKey: RUQYAH_DATE_KEY,
    categoryId: RUQYAH_CATEGORY_KEY,
    counts: nextCounts,
    completed: isRuqyahSequenceComplete(nextCounts),
    updatedAt: Date.now(),
  };
  try {
    await db.adhkarProgress.put(record);
  } catch {
    // Ignore IDB errors
  }
  return record;
}

export async function resetRuqyahProgress(): Promise<AdhkarProgressRecord> {
  const record: AdhkarProgressRecord = {
    id: RUQYAH_PROGRESS_ID,
    dateKey: RUQYAH_DATE_KEY,
    categoryId: RUQYAH_CATEGORY_KEY,
    counts: {},
    completed: false,
    updatedAt: Date.now(),
  };
  try {
    await db.adhkarProgress.put(record);
  } catch {
    // Ignore IDB errors
  }
  return record;
}
