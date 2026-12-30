import {db} from '../db/schema';
import type {AdhkarCategoryId, AdhkarProgressRecord} from '../types';
import {getAdhkarCategoryById} from '../data/adhkarData';

export function getLocalDateKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function makeAdhkarProgressId(dateKey: string, categoryId: AdhkarCategoryId): string {
  return `${dateKey}:${categoryId}`;
}

export async function getAdhkarProgress(
  categoryId: AdhkarCategoryId,
  dateKey: string = getLocalDateKey()
): Promise<AdhkarProgressRecord> {
  const id = makeAdhkarProgressId(dateKey, categoryId);
  try {
    const existing = await db.adhkarProgress.get(id);
    if (existing) return existing;
  } catch {
    // Ignore IDB restrictions
  }
  return {
    id,
    dateKey,
    categoryId,
    counts: {},
    completed: false,
    updatedAt: 0,
  };
}

export async function getTodayAllAdhkarProgress(
  dateKey: string = getLocalDateKey()
): Promise<Record<string, AdhkarProgressRecord>> {
  const out: Record<string, AdhkarProgressRecord> = {};
  try {
    const rows = await db.adhkarProgress.where('dateKey').equals(dateKey).toArray();
    for (const row of rows) {
      out[row.categoryId] = row;
    }
  } catch {
    // Ignore IDB errors
  }
  return out;
}

export async function saveAdhkarCount(
  categoryId: AdhkarCategoryId,
  dhikrId: string,
  count: number,
  dateKey: string = getLocalDateKey()
): Promise<AdhkarProgressRecord> {
  const prev = await getAdhkarProgress(categoryId, dateKey);
  const nextCounts = {...prev.counts, [dhikrId]: Math.max(0, count)};
  const cat = getAdhkarCategoryById(categoryId);
  const completed = cat
    ? cat.items.every((item) => (nextCounts[item.id] ?? 0) >= item.repeatCount)
    : false;
  const record: AdhkarProgressRecord = {
    id: makeAdhkarProgressId(dateKey, categoryId),
    dateKey,
    categoryId,
    counts: nextCounts,
    completed,
    updatedAt: Date.now(),
  };
  try {
    await db.adhkarProgress.put(record);
  } catch {
    // Ignore IDB errors
  }
  return record;
}

export async function resetAdhkarCategory(
  categoryId: AdhkarCategoryId,
  dateKey: string = getLocalDateKey()
): Promise<AdhkarProgressRecord> {
  const record: AdhkarProgressRecord = {
    id: makeAdhkarProgressId(dateKey, categoryId),
    dateKey,
    categoryId,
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

export function computeCategoryCompletionRatio(
  categoryId: AdhkarCategoryId,
  record?: AdhkarProgressRecord
): {doneSteps: number; totalSteps: number; ratio: number} {
  const cat = getAdhkarCategoryById(categoryId);
  if (!cat || cat.items.length === 0) return {doneSteps: 0, totalSteps: 0, ratio: 0};
  const counts = record?.counts ?? {};
  let doneSteps = 0;
  let totalSteps = 0;
  for (const item of cat.items) {
    totalSteps += item.repeatCount;
    doneSteps += Math.min(item.repeatCount, counts[item.id] ?? 0);
  }
  return {
    doneSteps,
    totalSteps,
    ratio: totalSteps > 0 ? Math.min(1, doneSteps / totalSteps) : 0,
  };
}

// ---- Shared Per-Prayer Post-Prayer Tasbih (synced live between `/` and `/prayer`) ----

export type PostPrayerKey = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export const POST_PRAYER_KEYS: readonly PostPrayerKey[] = [
  'fajr',
  'dhuhr',
  'asr',
  'maghrib',
  'isha',
];

export const POST_PRAYER_SYNC_EVENT = 'midad:post-prayer-tasbih-updated';

export function makePostPrayerProgressId(
  dateKey: string,
  prayer: PostPrayerKey
): string {
  return `${dateKey}:post-prayer:${prayer}`;
}

export async function getPostPrayerProgress(
  prayer: PostPrayerKey,
  dateKey: string = getLocalDateKey()
): Promise<AdhkarProgressRecord> {
  const id = makePostPrayerProgressId(dateKey, prayer);
  try {
    const existing = await db.adhkarProgress.get(id);
    if (existing) return existing;
  } catch {
    // Ignore IDB restrictions
  }
  return {
    id,
    dateKey,
    categoryId: 'post-prayer',
    counts: {},
    completed: false,
    updatedAt: 0,
  };
}

export async function getAllPostPrayerProgressToday(
  dateKey: string = getLocalDateKey()
): Promise<Record<PostPrayerKey, AdhkarProgressRecord>> {
  const pairs = await Promise.all(
    POST_PRAYER_KEYS.map(async (p) => [p, await getPostPrayerProgress(p, dateKey)] as const)
  );
  return Object.fromEntries(pairs) as Record<PostPrayerKey, AdhkarProgressRecord>;
}

export async function savePostPrayerTasbihCount(
  prayer: PostPrayerKey,
  stepId: string,
  count: number,
  steps: readonly {id: string; target: number}[],
  dateKey: string = getLocalDateKey()
): Promise<AdhkarProgressRecord> {
  const prev = await getPostPrayerProgress(prayer, dateKey);
  const nextCounts = {...prev.counts, [stepId]: Math.max(0, count)};
  const completed = steps.every((s) => (nextCounts[s.id] ?? 0) >= s.target);
  const record: AdhkarProgressRecord = {
    id: makePostPrayerProgressId(dateKey, prayer),
    dateKey,
    categoryId: 'post-prayer',
    counts: nextCounts,
    completed,
    updatedAt: Date.now(),
  };
  try {
    await db.adhkarProgress.put(record);
  } catch {
    // Ignore IDB errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(POST_PRAYER_SYNC_EVENT, {detail: {prayer, dateKey, record}}));
  }
  return record;
}

export async function resetPostPrayerProgress(
  prayer: PostPrayerKey,
  dateKey: string = getLocalDateKey()
): Promise<AdhkarProgressRecord> {
  const record: AdhkarProgressRecord = {
    id: makePostPrayerProgressId(dateKey, prayer),
    dateKey,
    categoryId: 'post-prayer',
    counts: {},
    completed: false,
    updatedAt: Date.now(),
  };
  try {
    await db.adhkarProgress.put(record);
  } catch {
    // Ignore IDB errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(POST_PRAYER_SYNC_EVENT, {detail: {prayer, dateKey, record}}));
  }
  return record;
}

export function resetDailyAdhkarDateKeyCheck(
  categoryId: AdhkarCategoryId,
  now: Date = new Date()
): string {
  // All daily categories cleanly namespace progress by local YYYY-MM-DD
  // while post-prayer tasbih additionally namespaces by prayer name.
  void categoryId;
  return getLocalDateKey(now);
}
