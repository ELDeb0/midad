import {db} from '../db/schema';
import {getSurahMeta, getJuzForPage} from '../data/surahCatalog';
import {getExactPageForAyah as getPageForAyah} from '../data/madaniPageMap';
import {clampMushafPage, formatMushafNumber} from '../utils/bidi';
import type {ParsedRoute} from '../router/midadRouter';

export const LAST_READ_STORAGE_KEY = 'midad:lastRead:v1';
export const LAST_LISTENED_STORAGE_KEY = 'midad:lastListened:v1';
const APP_META_LAST_READ_KEY = 'lastRead:v1';
const APP_META_LAST_LISTENED_KEY = 'lastListened:v1';

export type LastReadMode = 'page' | 'fluid';

export interface LastReadState {
  surahNumber: number;      // 1..114
  surahNameAr: string;      // e.g., "سورة الكهف"
  ayahNumber: number;       // 1..N
  pageNumber: number;       // 1..604
  juzNumber: number;        // 1..30
  progressPercent: number;  // Math.round((pageNumber / 604) * 100)
  mode: LastReadMode;
  updatedAt: number;
}

export interface LastListenedState {
  surahNumber: number;
  surahNameAr: string;
  ayahNumber: number;
  pageNumber: number;
  reciterName: string;
  updatedAt: number;
}

export const DEFAULT_LAST_READ: LastReadState = {
  surahNumber: 1,
  surahNameAr: 'سورة الفاتحة',
  ayahNumber: 1,
  pageNumber: 1,
  juzNumber: 1,
  progressPercent: 0,
  mode: 'page',
  updatedAt: 0,
};

function formatSurahDisplayName(surahNumber: number): string {
  const meta = getSurahMeta(surahNumber);
  const raw = meta?.nameAr?.trim() ?? 'الفاتحة';
  return raw.startsWith('سورة ') ? raw : `سورة ${raw}`;
}

export function buildLastReadState(input: {
  surahNumber: number;
  ayahNumber: number;
  pageNumber?: number;
  mode?: LastReadMode;
  updatedAt?: number;
}): LastReadState {
  const surahNumber = Math.min(114, Math.max(1, Math.round(input.surahNumber || 1)));
  const ayahNumber = Math.max(1, Math.round(input.ayahNumber || 1));
  const derivedPage = input.pageNumber ?? getPageForAyah(surahNumber, ayahNumber) ?? 1;
  const pageNumber = clampMushafPage(derivedPage);
  const juzNumber = getJuzForPage(pageNumber);
  const progressPercent = Math.min(100, Math.max(0, Math.round((pageNumber / 604) * 100)));
  return {
    surahNumber,
    surahNameAr: formatSurahDisplayName(surahNumber),
    ayahNumber,
    pageNumber,
    juzNumber,
    progressPercent,
    mode: input.mode ?? 'page',
    updatedAt: input.updatedAt ?? Date.now(),
  };
}

export function buildLastListenedState(input: {
  surahNumber: number;
  ayahNumber: number;
  pageNumber?: number;
  reciterName: string;
  updatedAt?: number;
}): LastListenedState {
  const surahNumber = Math.min(114, Math.max(1, Math.round(input.surahNumber || 1)));
  const ayahNumber = Math.max(1, Math.round(input.ayahNumber || 1));
  const pageNumber = clampMushafPage(
    input.pageNumber ?? getPageForAyah(surahNumber, ayahNumber) ?? 1
  );
  return {
    surahNumber,
    surahNameAr: formatSurahDisplayName(surahNumber),
    ayahNumber,
    pageNumber,
    reciterName: input.reciterName.trim() || 'قارئ مِداد',
    updatedAt: input.updatedAt ?? Date.now(),
  };
}

function isValidLastRead(raw: unknown): raw is LastReadState {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Partial<LastReadState>;
  return (
    typeof r.surahNumber === 'number' &&
    r.surahNumber >= 1 &&
    r.surahNumber <= 114 &&
    typeof r.ayahNumber === 'number' &&
    r.ayahNumber >= 1 &&
    typeof r.pageNumber === 'number' &&
    r.pageNumber >= 1 &&
    r.pageNumber <= 604 &&
    typeof r.updatedAt === 'number'
  );
}

function isValidLastListened(raw: unknown): raw is LastListenedState {
  if (!raw || typeof raw !== 'object') return false;
  const r = raw as Partial<LastListenedState>;
  return (
    typeof r.surahNumber === 'number' &&
    r.surahNumber >= 1 &&
    r.surahNumber <= 114 &&
    typeof r.ayahNumber === 'number' &&
    r.ayahNumber >= 1 &&
    typeof r.pageNumber === 'number' &&
    r.pageNumber >= 1 &&
    r.pageNumber <= 604 &&
    typeof r.reciterName === 'string' &&
    typeof r.updatedAt === 'number'
  );
}

/**
 * Synchronous zero-flash read from localStorage on boot/refresh.
 * Returns null if this is the user's first-ever visit.
 */
export function readLastReadSync(): LastReadState | null {
  try {
    const raw = globalThis.localStorage?.getItem(LAST_READ_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isValidLastRead(parsed)) return null;
    return buildLastReadState({
      surahNumber: parsed.surahNumber,
      ayahNumber: parsed.ayahNumber,
      pageNumber: parsed.pageNumber,
      mode: parsed.mode === 'fluid' ? 'fluid' : 'page',
      updatedAt: parsed.updatedAt,
    });
  } catch {
    return null;
  }
}

export function readLastListenedSync(): LastListenedState | null {
  try {
    const raw = globalThis.localStorage?.getItem(LAST_LISTENED_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!isValidLastListened(parsed)) return null;
    return buildLastListenedState({
      surahNumber: parsed.surahNumber,
      ayahNumber: parsed.ayahNumber,
      pageNumber: parsed.pageNumber,
      reciterName: parsed.reciterName,
      updatedAt: parsed.updatedAt,
    });
  } catch {
    return null;
  }
}

function writeLocalStorage(key: string, value: unknown): void {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore restricted storage quotas
  }
}

async function mirrorAppMeta(key: string, value: unknown, updatedAt: number): Promise<void> {
  try {
    await db.appMeta.put({key, value, updatedAt});
  } catch {
    // Ignore unavailable IDB
  }
}

export function getContinueReadingRoute(state: LastReadState): ParsedRoute {
  if (state.mode === 'fluid') {
    return {
      view: 'reader',
      surah: state.surahNumber,
      ayah: state.ayahNumber,
      page: state.pageNumber,
    };
  }
  return {
    view: 'reader',
    page: state.pageNumber,
  };
}

/**
 * Calm humanized relative Arabic timestamp (zero jargon, zero harsh seconds ticking).
 */
export function formatRelativeArabicTime(
  updatedAt: number,
  useArabicIndic: boolean = true,
  nowMs: number = Date.now()
): string {
  if (!updatedAt || updatedAt <= 0) return '';
  const diffMs = Math.max(0, nowMs - updatedAt);
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'الآن';
  if (diffMin === 1) return 'منذ دقيقة';
  if (diffMin === 2) return 'منذ دقيقتين';
  if (diffMin <= 10) return `منذ ${formatMushafNumber(diffMin, useArabicIndic)} دقائق`;
  if (diffMin < 60) return `منذ ${formatMushafNumber(diffMin, useArabicIndic)} دقيقة`;

  const nowDate = new Date(nowMs);
  const thenDate = new Date(updatedAt);
  const sameDay =
    nowDate.getFullYear() === thenDate.getFullYear() &&
    nowDate.getMonth() === thenDate.getMonth() &&
    nowDate.getDate() === thenDate.getDate();
  if (sameDay) return 'اليوم';

  const yesterday = new Date(nowDate);
  yesterday.setDate(nowDate.getDate() - 1);
  const isYesterday =
    yesterday.getFullYear() === thenDate.getFullYear() &&
    yesterday.getMonth() === thenDate.getMonth() &&
    yesterday.getDate() === thenDate.getDate();
  if (isYesterday) return 'أمس';

  const diffDays = Math.floor(diffMs / (24 * 60 * 60 * 1000));
  if (diffDays === 2) return 'منذ يومين';
  if (diffDays <= 10) return `منذ ${formatMushafNumber(diffDays, useArabicIndic)} أيام`;
  return `منذ ${formatMushafNumber(diffDays, useArabicIndic)} يوماً`;
}

// ---- Debounced canonical writer (~250ms) + immediate flush ----

let pendingLastRead: LastReadState | null = null;
let lastReadTimer: ReturnType<typeof setTimeout> | null = null;
let lifecycleListenersBound = false;

export function flushLastReadPersistence(): void {
  if (lastReadTimer !== null) {
    clearTimeout(lastReadTimer);
    lastReadTimer = null;
  }
  if (!pendingLastRead) return;
  const snapshot = pendingLastRead;
  pendingLastRead = null;
  writeLocalStorage(LAST_READ_STORAGE_KEY, snapshot);
  void mirrorAppMeta(APP_META_LAST_READ_KEY, snapshot, snapshot.updatedAt);
}

function bindFlushListeners(): void {
  if (lifecycleListenersBound || typeof window === 'undefined') return;
  lifecycleListenersBound = true;
  window.addEventListener('pagehide', flushLastReadPersistence);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushLastReadPersistence();
    }
  });
}

export function persistLastRead(
  next: LastReadState,
  options?: {immediate?: boolean}
): void {
  bindFlushListeners();
  pendingLastRead = next;
  if (options?.immediate) {
    flushLastReadPersistence();
    return;
  }
  if (lastReadTimer !== null) {
    clearTimeout(lastReadTimer);
  }
  lastReadTimer = setTimeout(() => {
    flushLastReadPersistence();
  }, 250);
}

export function persistLastListened(next: LastListenedState): void {
  writeLocalStorage(LAST_LISTENED_STORAGE_KEY, next);
  void mirrorAppMeta(APP_META_LAST_LISTENED_KEY, next, next.updatedAt);
}

export async function hydrateReadingProgressFromDb(): Promise<{
  lastRead: LastReadState | null;
  lastListened: LastListenedState | null;
}> {
  let dbLastRead: LastReadState | null = null;
  let dbLastListened: LastListenedState | null = null;
  try {
    const [lr, ll] = await Promise.all([
      db.appMeta.get(APP_META_LAST_READ_KEY),
      db.appMeta.get(APP_META_LAST_LISTENED_KEY),
    ]);
    if (lr && isValidLastRead(lr.value)) {
      dbLastRead = buildLastReadState({
        surahNumber: lr.value.surahNumber,
        ayahNumber: lr.value.ayahNumber,
        pageNumber: lr.value.pageNumber,
        mode: lr.value.mode === 'fluid' ? 'fluid' : 'page',
        updatedAt: lr.value.updatedAt,
      });
    }
    if (ll && isValidLastListened(ll.value)) {
      dbLastListened = buildLastListenedState({
        surahNumber: ll.value.surahNumber,
        ayahNumber: ll.value.ayahNumber,
        pageNumber: ll.value.pageNumber,
        reciterName: ll.value.reciterName,
        updatedAt: ll.value.updatedAt,
      });
    }
  } catch {
    // Ignore IDB errors
  }

  const syncLR = readLastReadSync();
  const syncLL = readLastListenedSync();

  const chosenLR =
    dbLastRead && (!syncLR || dbLastRead.updatedAt > syncLR.updatedAt) ? dbLastRead : syncLR;
  const chosenLL =
    dbLastListened && (!syncLL || dbLastListened.updatedAt > syncLL.updatedAt)
      ? dbLastListened
      : syncLL;

  if (chosenLR && (!syncLR || chosenLR.updatedAt > syncLR.updatedAt)) {
    writeLocalStorage(LAST_READ_STORAGE_KEY, chosenLR);
  }
  if (chosenLL && (!syncLL || chosenLL.updatedAt > syncLL.updatedAt)) {
    writeLocalStorage(LAST_LISTENED_STORAGE_KEY, chosenLL);
  }

  return {lastRead: chosenLR, lastListened: chosenLL};
}
