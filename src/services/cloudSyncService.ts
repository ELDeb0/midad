import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  writeBatch,
  type Firestore,
} from 'firebase/firestore';
import {getFirebaseRuntime} from '../config/firebase';
import {db as localDb} from '../db/schema';
import {
  OperationType,
  handleFirestoreError,
} from './firestoreErrorHandler';
import type {
  AdhkarProgressRecord,
  AppSettings,
  BookmarkRecord,
  DailyWirdRecord,
  HifzSrsRecord,
  KhatmaPlanRecord,
  NoteRecord,
  PrayerLogRecord,
} from '../types';
import {sanitizePlainText} from '../features/account/utils/accountValidation';

const SYNC_COLLECTIONS = [
  'bookmarks',
  'notes',
  'khatma',
  'hifz',
  'preferences',
  'adhkar',
  'wird',
  'prayers',
] as const;

export type SyncMergeMode = 'merge' | 'cloud-only';

export interface LocalDataSummary {
  bookmarks: number;
  notes: number;
  khatma: number;
  hifz: number;
  total: number;
}

export interface SyncResult {
  ok: boolean;
  offline?: boolean;
  syncedAt?: number;
  mergedCount?: number;
  messageAr: string;
}

/**
 * Deterministically converts any local Dexie ID (which may include colons)
 * into a Firestore-safe document ID strictly matching /^[a-zA-Z0-9_-]{1,128}$/.
 */
export function encodeFirestoreDocId(localId: string): string {
  const safe = String(localId ?? '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '_');
  if (safe.length > 0 && safe.length <= 128) {
    return safe;
  }
  // Compact deterministic hash suffix for excessively long IDs
  let hash = 2166136261;
  for (let i = 0; i < localId.length; i += 1) {
    hash ^= localId.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(36);
  const prefix = safe.slice(0, Math.max(1, 120 - suffix.length));
  return `${prefix || 'doc'}_${suffix}`;
}

export async function getLocalGuestDataSummary(): Promise<LocalDataSummary> {
  const [bookmarks, notes, khatma, hifz] = await Promise.all([
    localDb.bookmarks.count(),
    localDb.notes.count(),
    localDb.khatmaPlans.count(),
    localDb.hifzSrs.count(),
  ]);
  return {
    bookmarks,
    notes,
    khatma,
    hifz,
    total: bookmarks + notes + khatma + hifz,
  };
}

export async function getCloudDataCount(uid: string): Promise<number> {
  const runtime = getFirebaseRuntime();
  if (!runtime) return 0;
  let total = 0;
  for (const colName of ['bookmarks', 'notes', 'khatma', 'hifz'] as const) {
    try {
      const snap = await getDocs(collection(runtime.db, 'users', uid, colName));
      total += snap.size;
    } catch {
      return 0;
    }
  }
  return total;
}

function getRecordTimestamp(item: {updatedAt?: number; lastReviewedAt?: number | null}): number {
  if (typeof item.updatedAt === 'number' && Number.isFinite(item.updatedAt)) {
    return item.updatedAt;
  }
  if (typeof item.lastReviewedAt === 'number' && Number.isFinite(item.lastReviewedAt)) {
    return item.lastReviewedAt;
  }
  return 0;
}

async function fetchCollectionDocs<T extends {localId: string; updatedAt: number}>(
  firestore: Firestore,
  uid: string,
  name: (typeof SYNC_COLLECTIONS)[number]
): Promise<Map<string, T>> {
  const map = new Map<string, T>();
  const path = `users/${uid}/${name}`;
  try {
    const snap = await getDocs(collection(firestore, 'users', uid, name));
    snap.forEach((docSnap) => {
      const data = docSnap.data() as Partial<T>;
      if (typeof data.localId === 'string' && data.localId.length > 0) {
        map.set(data.localId, data as T);
      }
    });
    return map;
  } catch (error) {
    const runtime = getFirebaseRuntime();
    handleFirestoreError(error, OperationType.LIST, path, runtime?.auth);
  }
}

function isValidAyahKeyShape(key: string): boolean {
  return /^[0-9]{1,3}:[0-9]{1,3}$/.test(key);
}

/**
 * Bidirectional non-destructive sync bridge between IndexedDB (Dexie) and Firestore.
 * - merge: combines local + cloud records by localId keeping the latest updatedAt
 * - cloud-only: replaces local study tables with the account's cloud records
 */
export async function syncUserData(
  uid: string,
  mode: SyncMergeMode = 'merge'
): Promise<SyncResult> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      ok: false,
      offline: true,
      messageAr: 'غير متصل — ستُحفظ تغييراتك محلياً وتُزامن عند عودة الاتصال',
    };
  }

  const runtime = getFirebaseRuntime();
  if (!runtime) {
    return {
      ok: false,
      offline: true,
      messageAr: 'وضع القراءة المحلي مفعّل حالياً بدون مزامنة سحابية.',
    };
  }

  const {db: firestore, auth} = runtime;
  let mergedCount = 0;

  try {
    // 1. Fetch remote state in parallel
    const [
      remoteBookmarks,
      remoteNotes,
      remoteKhatma,
      remoteHifz,
      remotePrefs,
      remoteAdhkar,
      remoteWird,
      remotePrayers,
    ] = await Promise.all([
      fetchCollectionDocs<Record<string, unknown> & {localId: string; updatedAt: number}>(
        firestore,
        uid,
        'bookmarks'
      ),
      fetchCollectionDocs<Record<string, unknown> & {localId: string; updatedAt: number}>(
        firestore,
        uid,
        'notes'
      ),
      fetchCollectionDocs<Record<string, unknown> & {localId: string; updatedAt: number}>(
        firestore,
        uid,
        'khatma'
      ),
      fetchCollectionDocs<Record<string, unknown> & {localId: string; updatedAt: number}>(
        firestore,
        uid,
        'hifz'
      ),
      fetchCollectionDocs<Record<string, unknown> & {localId: string; updatedAt: number}>(
        firestore,
        uid,
        'preferences'
      ),
      fetchCollectionDocs<Record<string, unknown> & {localId: string; updatedAt: number}>(
        firestore,
        uid,
        'adhkar'
      ),
      fetchCollectionDocs<Record<string, unknown> & {localId: string; updatedAt: number}>(
        firestore,
        uid,
        'wird'
      ),
      fetchCollectionDocs<Record<string, unknown> & {localId: string; updatedAt: number}>(
        firestore,
        uid,
        'prayers'
      ),
    ]);

    const [
      localBookmarks,
      localNotes,
      localKhatma,
      localHifz,
      localSettingsEntry,
      localAdhkar,
      localWird,
      localPrayers,
    ] = await Promise.all([
      localDb.bookmarks.toArray(),
      localDb.notes.toArray(),
      localDb.khatmaPlans.toArray(),
      localDb.hifzSrs.toArray(),
      localDb.settings.get('primary'),
      localDb.adhkarProgress.toArray(),
      localDb.dailyWird.get('primary'),
      localDb.prayerLog.toArray(),
    ]);

    const writeQueue: Array<{
      path: string;
      col: (typeof SYNC_COLLECTIONS)[number];
      docId: string;
      payload: Record<string, unknown>;
    }> = [];

    // --- Bookmarks ---
    const nextBookmarks = new Map<string, BookmarkRecord>();
    if (mode === 'merge') {
      for (const item of localBookmarks) nextBookmarks.set(item.id, item);
    }
    for (const [id, remote] of remoteBookmarks.entries()) {
      if (remote.deleted === true) continue;
      const local = nextBookmarks.get(id);
      if (!local || Number(remote.updatedAt) >= local.updatedAt) {
        const rec: BookmarkRecord = {
          id,
          ayahKey: String(remote.ayahKey ?? ''),
          surahNumber: Number(remote.surahNumber ?? 1),
          ayahNumber: Number(remote.ayahNumber ?? 1),
          pageNumber: Number(remote.pageNumber ?? 1),
          label: sanitizePlainText(String(remote.label ?? ''), 160),
          tone: (String(remote.tone ?? 'brass') as BookmarkRecord['tone']),
          ribbonId: typeof remote.ribbonId === 'string' ? remote.ribbonId.slice(0, 80) : undefined,
          colorHex: typeof remote.colorHex === 'string' ? remote.colorHex.slice(0, 16) : undefined,
          createdAt: Number(remote.createdAt ?? remote.updatedAt ?? Date.now()),
          updatedAt: Number(remote.updatedAt ?? Date.now()),
        };
        if (isValidAyahKeyShape(rec.ayahKey)) {
          nextBookmarks.set(id, rec);
          mergedCount += 1;
        }
      }
    }
    if (mode === 'merge') {
      for (const item of localBookmarks) {
        if (!isValidAyahKeyShape(item.ayahKey)) continue;
        const remote = remoteBookmarks.get(item.id);
        if (!remote || item.updatedAt > Number(remote.updatedAt ?? 0)) {
          const docId = encodeFirestoreDocId(item.id);
          writeQueue.push({
            path: `users/${uid}/bookmarks/${docId}`,
            col: 'bookmarks',
            docId,
            payload: {
              localId: item.id.slice(0, 128),
              ayahKey: item.ayahKey,
              surahNumber: Math.trunc(item.surahNumber),
              ayahNumber: Math.trunc(item.ayahNumber),
              pageNumber: Math.trunc(item.pageNumber),
              label: sanitizePlainText(item.label, 160),
              tone: String(item.tone).slice(0, 32),
              ...(item.ribbonId ? {ribbonId: item.ribbonId.slice(0, 80)} : {}),
              ...(item.colorHex ? {colorHex: item.colorHex.slice(0, 16)} : {}),
              createdAt: Math.trunc(item.createdAt || Date.now()),
              updatedAt: Math.trunc(item.updatedAt || Date.now()),
              syncedAt: serverTimestamp(),
              deleted: false,
            },
          });
        }
      }
    }

    // --- Notes ---
    const nextNotes = new Map<string, NoteRecord>();
    if (mode === 'merge') {
      for (const item of localNotes) nextNotes.set(item.id, item);
    }
    for (const [id, remote] of remoteNotes.entries()) {
      if (remote.deleted === true) continue;
      const local = nextNotes.get(id);
      if (!local || Number(remote.updatedAt) >= local.updatedAt) {
        const rec: NoteRecord = {
          id,
          ayahKey: String(remote.ayahKey ?? ''),
          surahNumber: Number(remote.surahNumber ?? 1),
          ayahNumber: Number(remote.ayahNumber ?? 1),
          pageNumber: Number(remote.pageNumber ?? 1),
          title:
            typeof remote.title === 'string'
              ? sanitizePlainText(remote.title, 160)
              : undefined,
          body: String(remote.body ?? '').slice(0, 8000),
          tags: Array.isArray(remote.tags)
            ? remote.tags
                .filter((t): t is string => typeof t === 'string')
                .map((t) => sanitizePlainText(t, 40))
                .slice(0, 12)
            : undefined,
          createdAt: Number(remote.createdAt ?? remote.updatedAt ?? Date.now()),
          updatedAt: Number(remote.updatedAt ?? Date.now()),
        };
        if (isValidAyahKeyShape(rec.ayahKey)) {
          nextNotes.set(id, rec);
          mergedCount += 1;
        }
      }
    }
    if (mode === 'merge') {
      for (const item of localNotes) {
        if (!isValidAyahKeyShape(item.ayahKey)) continue;
        const remote = remoteNotes.get(item.id);
        if (!remote || item.updatedAt > Number(remote.updatedAt ?? 0)) {
          const docId = encodeFirestoreDocId(item.id);
          const cleanTags = (item.tags ?? [])
            .map((t) => sanitizePlainText(t, 40))
            .filter(Boolean)
            .slice(0, 12);
          writeQueue.push({
            path: `users/${uid}/notes/${docId}`,
            col: 'notes',
            docId,
            payload: {
              localId: item.id.slice(0, 128),
              ayahKey: item.ayahKey,
              surahNumber: Math.trunc(item.surahNumber),
              ayahNumber: Math.trunc(item.ayahNumber),
              pageNumber: Math.trunc(item.pageNumber),
              ...(item.title ? {title: sanitizePlainText(item.title, 160)} : {}),
              body: String(item.body ?? '').slice(0, 8000),
              tags: cleanTags,
              createdAt: Math.trunc(item.createdAt || Date.now()),
              updatedAt: Math.trunc(item.updatedAt || Date.now()),
              syncedAt: serverTimestamp(),
              deleted: false,
            },
          });
        }
      }
    }

    // --- Khatma Plans ---
    const nextKhatma = new Map<string, KhatmaPlanRecord>();
    if (mode === 'merge') {
      for (const item of localKhatma) nextKhatma.set(item.id, item);
    }
    for (const [id, remote] of remoteKhatma.entries()) {
      if (remote.deleted === true) continue;
      const local = nextKhatma.get(id);
      if (!local || Number(remote.updatedAt) >= local.updatedAt) {
        const rec: KhatmaPlanRecord = {
          id,
          title: sanitizePlainText(String(remote.title ?? 'ختمة مِداد'), 120) || 'ختمة مِداد',
          kind: typeof remote.kind === 'string' ? (remote.kind as KhatmaPlanRecord['kind']) : undefined,
          targetDays: Number(remote.targetDays ?? 30),
          startPage: Number(remote.startPage ?? 1),
          currentPage: Number(remote.currentPage ?? 1),
          completedPages: Number(remote.completedPages ?? 0),
          totalPages: Number(remote.totalPages ?? 604),
          pagesPerMinute:
            typeof remote.pagesPerMinute === 'number' ? remote.pagesPerMinute : undefined,
          dailyTargetPages:
            typeof remote.dailyTargetPages === 'number' ? remote.dailyTargetPages : undefined,
          targetEndDate:
            typeof remote.targetEndDate === 'number' ? remote.targetEndDate : undefined,
          reminderEnabled:
            typeof remote.reminderEnabled === 'boolean' ? remote.reminderEnabled : undefined,
          reminderTime:
            typeof remote.reminderTime === 'string' ? remote.reminderTime.slice(0, 16) : undefined,
          startedAt: Number(remote.startedAt ?? Date.now()),
          updatedAt: Number(remote.updatedAt ?? Date.now()),
          isActive: Boolean(remote.isActive ?? true),
        };
        nextKhatma.set(id, rec);
        mergedCount += 1;
      }
    }
    if (mode === 'merge') {
      for (const item of localKhatma) {
        const remote = remoteKhatma.get(item.id);
        if (!remote || item.updatedAt > Number(remote.updatedAt ?? 0)) {
          const docId = encodeFirestoreDocId(item.id);
          writeQueue.push({
            path: `users/${uid}/khatma/${docId}`,
            col: 'khatma',
            docId,
            payload: {
              localId: item.id.slice(0, 128),
              title: sanitizePlainText(item.title, 120) || 'ختمة مِداد',
              ...(item.kind ? {kind: item.kind.slice(0, 32)} : {}),
              targetDays: Math.trunc(item.targetDays),
              startPage: Math.trunc(item.startPage),
              currentPage: Math.trunc(item.currentPage),
              completedPages: Math.trunc(item.completedPages),
              totalPages: Math.trunc(item.totalPages),
              ...(typeof item.pagesPerMinute === 'number'
                ? {pagesPerMinute: item.pagesPerMinute}
                : {}),
              ...(typeof item.dailyTargetPages === 'number'
                ? {dailyTargetPages: item.dailyTargetPages}
                : {}),
              ...(typeof item.targetEndDate === 'number'
                ? {targetEndDate: Math.trunc(item.targetEndDate)}
                : {}),
              ...(typeof item.reminderEnabled === 'boolean'
                ? {reminderEnabled: item.reminderEnabled}
                : {}),
              ...(item.reminderTime ? {reminderTime: item.reminderTime.slice(0, 16)} : {}),
              startedAt: Math.trunc(item.startedAt || Date.now()),
              updatedAt: Math.trunc(item.updatedAt || Date.now()),
              isActive: Boolean(item.isActive),
              syncedAt: serverTimestamp(),
              deleted: false,
            },
          });
        }
      }
    }

    // --- Hifz SRS ---
    const nextHifz = new Map<string, HifzSrsRecord>();
    if (mode === 'merge') {
      for (const item of localHifz) nextHifz.set(item.id, item);
    }
    for (const [id, remote] of remoteHifz.entries()) {
      if (remote.deleted === true) continue;
      const local = nextHifz.get(id);
      const localTs = local ? getRecordTimestamp(local) : -1;
      if (!local || Number(remote.updatedAt) >= localTs) {
        const statusRaw = String(remote.status ?? 'new');
        const status: HifzSrsRecord['status'] =
          statusRaw === 'learning' || statusRaw === 'review' || statusRaw === 'mature'
            ? statusRaw
            : 'new';
        const rec: HifzSrsRecord = {
          id,
          ayahKey: String(remote.ayahKey ?? ''),
          surahNumber: Number(remote.surahNumber ?? 1),
          ayahNumber: Number(remote.ayahNumber ?? 1),
          easeFactor: Number(remote.easeFactor ?? 2.5),
          intervalDays: Number(remote.intervalDays ?? 0),
          repetitions: Number(remote.repetitions ?? 0),
          lapses: Number(remote.lapses ?? 0),
          dueAt: Number(remote.dueAt ?? Date.now()),
          lastReviewedAt:
            typeof remote.lastReviewedAt === 'number' ? remote.lastReviewedAt : null,
          status,
          peekCount: typeof remote.peekCount === 'number' ? remote.peekCount : undefined,
          needsReinforcement:
            typeof remote.needsReinforcement === 'boolean'
              ? remote.needsReinforcement
              : undefined,
        };
        if (isValidAyahKeyShape(rec.ayahKey)) {
          nextHifz.set(id, rec);
          mergedCount += 1;
        }
      }
    }
    if (mode === 'merge') {
      for (const item of localHifz) {
        if (!isValidAyahKeyShape(item.ayahKey)) continue;
        const remote = remoteHifz.get(item.id);
        const itemTs = getRecordTimestamp(item) || Date.now();
        if (!remote || itemTs > Number(remote.updatedAt ?? 0)) {
          const docId = encodeFirestoreDocId(item.id);
          writeQueue.push({
            path: `users/${uid}/hifz/${docId}`,
            col: 'hifz',
            docId,
            payload: {
              localId: item.id.slice(0, 128),
              ayahKey: item.ayahKey,
              surahNumber: Math.trunc(item.surahNumber),
              ayahNumber: Math.trunc(item.ayahNumber),
              easeFactor: Number(item.easeFactor),
              intervalDays: Number(item.intervalDays),
              repetitions: Math.trunc(item.repetitions),
              lapses: Math.trunc(item.lapses),
              dueAt: Math.trunc(item.dueAt),
              lastReviewedAt:
                typeof item.lastReviewedAt === 'number'
                  ? Math.trunc(item.lastReviewedAt)
                  : null,
              status: item.status,
              ...(typeof item.peekCount === 'number'
                ? {peekCount: Math.trunc(item.peekCount)}
                : {}),
              ...(typeof item.needsReinforcement === 'boolean'
                ? {needsReinforcement: item.needsReinforcement}
                : {}),
              updatedAt: Math.trunc(itemTs),
              syncedAt: serverTimestamp(),
              deleted: false,
            },
          });
        }
      }
    }

    // --- Preferences ---
    const localSettings = localSettingsEntry?.value ?? null;
    const remotePrimaryPref = remotePrefs.get('primary');
    if (localSettings && mode === 'merge') {
      const localTs = localSettings.updatedAt || Date.now();
      const remoteTs = Number(remotePrimaryPref?.updatedAt ?? 0);
      if (!remotePrimaryPref || localTs > remoteTs) {
        const payload: Record<string, unknown> = {
          localId: 'primary',
          theme: localSettings.theme,
          readingMode: localSettings.readingMode,
          twoPageSpread: Boolean(localSettings.twoPageSpread),
          tajweedMode: localSettings.tajweedMode,
          activeReciterId: String(localSettings.activeReciterId).slice(0, 128),
          activeTafsirId: String(localSettings.activeTafsirId).slice(0, 128),
          lastReadPage: Math.trunc(localSettings.lastReadPage || 1),
          ...(isValidAyahKeyShape(localSettings.lastReadAyahKey)
            ? {lastReadAyahKey: localSettings.lastReadAyahKey}
            : {}),
          keepScreenAwake: Boolean(localSettings.keepScreenAwake),
          edgeTapNavigation: Boolean(localSettings.edgeTapNavigation),
          autoTurnPage: Boolean(localSettings.autoTurnPage),
          swipeDirection: localSettings.swipeDirection ?? 'right-for-next',
          normalizeVolume: Boolean(localSettings.normalizeVolume),
          seniorMode: Boolean(localSettings.seniorMode),
          quranFontScale: Number(localSettings.typography.quranFontScale),
          tafsirFontScale: Number(localSettings.typography.tafsirFontScale),
          useArabicIndicNumerals: Boolean(localSettings.typography.useArabicIndicNumerals),
          updatedAt: Math.trunc(localTs),
          syncedAt: serverTimestamp(),
        };
        writeQueue.push({
          path: `users/${uid}/preferences/primary`,
          col: 'preferences',
          docId: 'primary',
          payload,
        });
      }
    }

    // --- Adhkar Progress ---
    const nextAdhkar = new Map<string, AdhkarProgressRecord>();
    if (mode === 'merge') {
      for (const item of localAdhkar) nextAdhkar.set(item.id, item);
    }
    for (const [id, remote] of remoteAdhkar.entries()) {
      const local = nextAdhkar.get(id);
      if (!local || Number(remote.updatedAt) >= local.updatedAt) {
        const rec: AdhkarProgressRecord = {
          id,
          dateKey: String(remote.dateKey ?? ''),
          categoryId: String(remote.categoryId ?? 'morning') as AdhkarProgressRecord['categoryId'],
          counts:
            remote.counts && typeof remote.counts === 'object'
              ? (remote.counts as Record<string, number>)
              : {},
          completed: Boolean(remote.completed),
          updatedAt: Number(remote.updatedAt ?? Date.now()),
        };
        if (/^\d{4}-\d{2}-\d{2}$/.test(rec.dateKey)) {
          nextAdhkar.set(id, rec);
          mergedCount += 1;
        }
      }
    }
    if (mode === 'merge') {
      for (const item of localAdhkar) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(item.dateKey)) continue;
        const remote = remoteAdhkar.get(item.id);
        if (!remote || item.updatedAt > Number(remote.updatedAt ?? 0)) {
          const docId = encodeFirestoreDocId(item.id);
          writeQueue.push({
            path: `users/${uid}/adhkar/${docId}`,
            col: 'adhkar',
            docId,
            payload: {
              localId: item.id.slice(0, 128),
              dateKey: item.dateKey,
              categoryId: item.categoryId.slice(0, 40),
              completed: Boolean(item.completed),
              counts: item.counts ?? {},
              updatedAt: Math.trunc(item.updatedAt || Date.now()),
              syncedAt: serverTimestamp(),
            },
          });
        }
      }
    }

    // --- Daily Wird ---
    const remotePrimaryWird = remoteWird.get('primary');
    let nextWird: DailyWirdRecord | null = mode === 'merge' ? localWird ?? null : null;
    if (remotePrimaryWird) {
      const remoteTs = Number(remotePrimaryWird.updatedAt ?? 0);
      if (!nextWird || remoteTs >= nextWird.updatedAt) {
        nextWird = {
          id: 'primary',
          kind:
            remotePrimaryWird.kind === 'minutes' || remotePrimaryWird.kind === 'surah'
              ? remotePrimaryWird.kind
              : 'pages',
          targetValue: Math.max(1, Number(remotePrimaryWird.targetValue ?? 2)),
          targetLabelAr: sanitizePlainText(
            String(remotePrimaryWird.targetLabelAr ?? 'صفحتان يومياً'),
            120
          ),
          ...(typeof remotePrimaryWird.linkedSurahNumber === 'number'
            ? {linkedSurahNumber: remotePrimaryWird.linkedSurahNumber}
            : {}),
          ...(typeof remotePrimaryWird.linkedPageNumber === 'number'
            ? {linkedPageNumber: remotePrimaryWird.linkedPageNumber}
            : {}),
          log:
            remotePrimaryWird.log && typeof remotePrimaryWird.log === 'object'
              ? (remotePrimaryWird.log as Record<string, number>)
              : {},
          updatedAt: remoteTs || Date.now(),
        };
        mergedCount += 1;
      }
    }
    if (localWird && mode === 'merge') {
      const remoteTs = Number(remotePrimaryWird?.updatedAt ?? 0);
      if (!remotePrimaryWird || localWird.updatedAt > remoteTs) {
        writeQueue.push({
          path: `users/${uid}/wird/primary`,
          col: 'wird',
          docId: 'primary',
          payload: {
            localId: 'primary',
            kind: localWird.kind,
            targetValue: Math.trunc(localWird.targetValue),
            targetLabelAr: sanitizePlainText(localWird.targetLabelAr, 120),
            ...(typeof localWird.linkedSurahNumber === 'number'
              ? {linkedSurahNumber: Math.trunc(localWird.linkedSurahNumber)}
              : {}),
            ...(typeof localWird.linkedPageNumber === 'number'
              ? {linkedPageNumber: Math.trunc(localWird.linkedPageNumber)}
              : {}),
            log: localWird.log ?? {},
            updatedAt: Math.trunc(localWird.updatedAt || Date.now()),
            syncedAt: serverTimestamp(),
          },
        });
      }
    }

    // --- Prayer Logs ---
    const nextPrayers = new Map<string, PrayerLogRecord>();
    if (mode === 'merge') {
      for (const item of localPrayers) nextPrayers.set(item.id, item);
    }
    for (const [id, remote] of remotePrayers.entries()) {
      const local = nextPrayers.get(id);
      if (!local || Number(remote.updatedAt) >= local.updatedAt) {
        const dateKey = String(remote.dateKey ?? id);
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
          nextPrayers.set(id, {
            id: dateKey,
            dateKey,
            fard:
              remote.fard && typeof remote.fard === 'object'
                ? (remote.fard as PrayerLogRecord['fard'])
                : {},
            sunnah:
              remote.sunnah && typeof remote.sunnah === 'object'
                ? (remote.sunnah as PrayerLogRecord['sunnah'])
                : {},
            postPrayerTasbihDone:
              remote.postPrayerTasbihDone && typeof remote.postPrayerTasbihDone === 'object'
                ? (remote.postPrayerTasbihDone as PrayerLogRecord['postPrayerTasbihDone'])
                : {},
            updatedAt: Number(remote.updatedAt ?? Date.now()),
          });
          mergedCount += 1;
        }
      }
    }
    if (mode === 'merge') {
      for (const item of localPrayers) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(item.dateKey)) continue;
        const remote = remotePrayers.get(item.id);
        if (!remote || item.updatedAt > Number(remote.updatedAt ?? 0)) {
          const docId = encodeFirestoreDocId(item.id);
          writeQueue.push({
            path: `users/${uid}/prayers/${docId}`,
            col: 'prayers',
            docId,
            payload: {
              localId: item.id.slice(0, 16),
              dateKey: item.dateKey,
              fard: item.fard ?? {},
              sunnah: item.sunnah ?? {},
              postPrayerTasbihDone: item.postPrayerTasbihDone ?? {},
              updatedAt: Math.trunc(item.updatedAt || Date.now()),
              syncedAt: serverTimestamp(),
            },
          });
        }
      }
    }

    // 2. Apply merged records atomically to local Dexie DB
    await localDb.transaction(
      'rw',
      [
        localDb.bookmarks,
        localDb.notes,
        localDb.khatmaPlans,
        localDb.hifzSrs,
        localDb.settings,
        localDb.adhkarProgress,
        localDb.dailyWird,
        localDb.prayerLog,
      ],
      async () => {
        if (mode === 'cloud-only') {
          await Promise.all([
            localDb.bookmarks.clear(),
            localDb.notes.clear(),
            localDb.khatmaPlans.clear(),
            localDb.hifzSrs.clear(),
            localDb.adhkarProgress.clear(),
            localDb.prayerLog.clear(),
          ]);
        }
        const bmList = Array.from(nextBookmarks.values());
        const nList = Array.from(nextNotes.values());
        const kList = Array.from(nextKhatma.values());
        const hList = Array.from(nextHifz.values());
        const aList = Array.from(nextAdhkar.values());
        const pList = Array.from(nextPrayers.values());

        if (bmList.length > 0) await localDb.bookmarks.bulkPut(bmList);
        if (nList.length > 0) await localDb.notes.bulkPut(nList);
        if (kList.length > 0) await localDb.khatmaPlans.bulkPut(kList);
        if (hList.length > 0) await localDb.hifzSrs.bulkPut(hList);
        if (aList.length > 0) await localDb.adhkarProgress.bulkPut(aList);
        if (nextWird) await localDb.dailyWird.put(nextWird);
        if (pList.length > 0) await localDb.prayerLog.bulkPut(pList);

        if (remotePrimaryPref && localSettings) {
          const localTs = localSettings.updatedAt || 0;
          const remoteTs = Number(remotePrimaryPref.updatedAt ?? 0);
          if (mode === 'cloud-only' || remoteTs > localTs) {
            const nextSettings: AppSettings = {
              ...localSettings,
              theme: (String(remotePrimaryPref.theme ?? localSettings.theme) as AppSettings['theme']),
              readingMode: (String(
                remotePrimaryPref.readingMode ?? localSettings.readingMode
              ) as AppSettings['readingMode']),
              twoPageSpread:
                typeof remotePrimaryPref.twoPageSpread === 'boolean'
                  ? remotePrimaryPref.twoPageSpread
                  : localSettings.twoPageSpread,
              tajweedMode: (String(
                remotePrimaryPref.tajweedMode ?? localSettings.tajweedMode
              ) as AppSettings['tajweedMode']),
              activeReciterId:
                typeof remotePrimaryPref.activeReciterId === 'string'
                  ? remotePrimaryPref.activeReciterId
                  : localSettings.activeReciterId,
              activeTafsirId:
                typeof remotePrimaryPref.activeTafsirId === 'string'
                  ? remotePrimaryPref.activeTafsirId
                  : localSettings.activeTafsirId,
              lastReadPage:
                typeof remotePrimaryPref.lastReadPage === 'number'
                  ? remotePrimaryPref.lastReadPage
                  : localSettings.lastReadPage,
              lastReadAyahKey:
                typeof remotePrimaryPref.lastReadAyahKey === 'string'
                  ? remotePrimaryPref.lastReadAyahKey
                  : localSettings.lastReadAyahKey,
              keepScreenAwake:
                typeof remotePrimaryPref.keepScreenAwake === 'boolean'
                  ? remotePrimaryPref.keepScreenAwake
                  : localSettings.keepScreenAwake,
              edgeTapNavigation:
                typeof remotePrimaryPref.edgeTapNavigation === 'boolean'
                  ? remotePrimaryPref.edgeTapNavigation
                  : localSettings.edgeTapNavigation,
              autoTurnPage:
                typeof remotePrimaryPref.autoTurnPage === 'boolean'
                  ? remotePrimaryPref.autoTurnPage
                  : localSettings.autoTurnPage,
              swipeDirection:
                remotePrimaryPref.swipeDirection === 'left-for-next' ||
                remotePrimaryPref.swipeDirection === 'right-for-next'
                  ? remotePrimaryPref.swipeDirection
                  : localSettings.swipeDirection,
              normalizeVolume:
                typeof remotePrimaryPref.normalizeVolume === 'boolean'
                  ? remotePrimaryPref.normalizeVolume
                  : localSettings.normalizeVolume,
              seniorMode:
                typeof remotePrimaryPref.seniorMode === 'boolean'
                  ? remotePrimaryPref.seniorMode
                  : localSettings.seniorMode,
              typography: {
                ...localSettings.typography,
                quranFontScale:
                  typeof remotePrimaryPref.quranFontScale === 'number'
                    ? remotePrimaryPref.quranFontScale
                    : localSettings.typography.quranFontScale,
                tafsirFontScale:
                  typeof remotePrimaryPref.tafsirFontScale === 'number'
                    ? remotePrimaryPref.tafsirFontScale
                    : localSettings.typography.tafsirFontScale,
                useArabicIndicNumerals:
                  typeof remotePrimaryPref.useArabicIndicNumerals === 'boolean'
                    ? remotePrimaryPref.useArabicIndicNumerals
                    : localSettings.typography.useArabicIndicNumerals,
              },
              updatedAt: remoteTs || Date.now(),
            };
            await localDb.settings.put({
              key: 'primary',
              value: nextSettings,
              updatedAt: nextSettings.updatedAt,
            });
          }
        }
      }
    );

    // 3. Flush outgoing writes in chunks of 400 (Firestore batch limit is 500)
    const CHUNK = 400;
    for (let i = 0; i < writeQueue.length; i += CHUNK) {
      const slice = writeQueue.slice(i, i + CHUNK);
      const batch = writeBatch(firestore);
      for (const op of slice) {
        batch.set(doc(firestore, 'users', uid, op.col, op.docId), op.payload);
      }
      await batch.commit();
    }

    const syncedAt = Date.now();
    try {
      localStorage.setItem(`midad:lastSync:${uid}`, String(syncedAt));
    } catch {
      // Ignore storage quota errors
    }

    return {
      ok: true,
      syncedAt,
      mergedCount: mergedCount + writeQueue.length,
      messageAr: 'تمت مزامنة بياناتك السحابية بهدوء وأمان.',
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.includes('the client is offline') || message.includes('unavailable')) {
      return {
        ok: false,
        offline: true,
        messageAr: 'غير متصل — ستُحفظ تغييراتك محلياً وتُزامن عند عودة الاتصال',
      };
    }
    try {
      handleFirestoreError(error, OperationType.WRITE, `users/${uid}`, auth);
    } catch {
      return {
        ok: false,
        messageAr: 'تعذّر إتمام المزامنة حالياً؛ تبقى بياناتك محفوظة محلياً على جهازك.',
      };
    }
  }
}

export function getLastSyncTimestamp(uid: string): number | null {
  try {
    const raw = localStorage.getItem(`midad:lastSync:${uid}`);
    const parsed = raw ? Number(raw) : NaN;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  } catch {
    return null;
  }
}

export async function clearLocalSyncedData(uid?: string): Promise<void> {
  await Promise.all([
    localDb.bookmarks.clear(),
    localDb.notes.clear(),
    localDb.khatmaPlans.clear(),
    localDb.hifzSrs.clear(),
    localDb.adhkarProgress.clear(),
    localDb.dailyWird.clear(),
    localDb.prayerLog.clear(),
  ]);
  if (uid) {
    try {
      localStorage.removeItem(`midad:lastSync:${uid}`);
    } catch {
      // Ignore
    }
  }
}

/**
 * Deletes every subcollection document owned by the user, then removes users/{uid}.
 * Must run BEFORE deleting the Firebase Auth user account.
 */
export async function deleteUserCloudData(uid: string): Promise<void> {
  const runtime = getFirebaseRuntime();
  if (!runtime) return;
  const {db: firestore, auth} = runtime;

  for (const colName of SYNC_COLLECTIONS) {
    const path = `users/${uid}/${colName}`;
    try {
      const snap = await getDocs(collection(firestore, 'users', uid, colName));
      const docs = snap.docs;
      const CHUNK = 400;
      for (let i = 0; i < docs.length; i += CHUNK) {
        const batch = writeBatch(firestore);
        for (const docSnap of docs.slice(i, i + CHUNK)) {
          batch.delete(docSnap.ref);
        }
        await batch.commit();
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path, auth);
    }
  }

  try {
    await deleteDoc(doc(firestore, 'users', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${uid}`, auth);
  }

  try {
    localStorage.removeItem(`midad:lastSync:${uid}`);
  } catch {
    // Ignore
  }
}
