import {db} from '../db/schema';
import {TAFSIR_SOURCES, sanitizeTafsirHtmlToText} from './tafsirRepository';
import {audioRepository, AUDIO_CACHE_NAME} from './audioRepository';
import {reciterCatalog} from './reciterCatalog';
import {getOrFetchPrayerMonth, loadPrayerSettings} from './prayerService';
import {buildAyahKeysForJuz} from '../features/audio/utils/audioMath';
import {SURAH_CATALOG} from '../data/surahCatalog';
import type {AudioBitrate, OfflineManifestRecord, ReciterProfile} from '../types';

export const WIFI_ONLY_PREF_KEY = 'midad:offline:wifiOnly:v1';

export interface StorageBreakdown {
  usageBytes: number;
  quotaBytes: number;
  audioBytes: number;
  persisted: boolean;
}

export interface OfflineTafsirPackInfo {
  id: string;
  labelAr: string;
  subtitleAr: string;
  estimatedMb: number;
  apiSource: 'alquran-cloud-v1' | 'quran-com-v4' | 'bundled';
  apiResourceId?: string;
}

export const OFFLINE_TAFSIR_PACKS: readonly OfflineTafsirPackInfo[] = [
  {
    id: 'muyassar-ar',
    labelAr: 'التفسير الميسر',
    subtitleAr: 'مجمع الملك فهد لطباعة المصحف الشريف',
    estimatedMb: 6.4,
    apiSource: 'alquran-cloud-v1',
    apiResourceId: 'ar.muyassar',
  },
  {
    id: 'sadi-ar',
    labelAr: 'تفسير السعدي',
    subtitleAr: 'تيسير الكريم الرحمن في تفسير كلام المنان',
    estimatedMb: 11.2,
    apiSource: 'quran-com-v4',
    apiResourceId: '91',
  },
  {
    id: 'ibn-kathir-ar',
    labelAr: 'تفسير ابن كثير',
    subtitleAr: 'تفسير القرآن العظيم (المختصر)',
    estimatedMb: 28.5,
    apiSource: 'quran-com-v4',
    apiResourceId: '14',
  },
  {
    id: 'jalalayn-ar',
    labelAr: 'تفسير الجلالين',
    subtitleAr: 'المحلي والسيوطي',
    estimatedMb: 5.8,
    apiSource: 'alquran-cloud-v1',
    apiResourceId: 'ar.jalalayn',
  },
  {
    id: 'word-meanings-ar',
    labelAr: 'معاني الكلمات',
    subtitleAr: 'مدمج داخل التطبيق للعمل الفوري دون اتصال',
    estimatedMb: 0.4,
    apiSource: 'bundled',
  },
];

export function isWifiOnlyEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(WIFI_ONLY_PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function setWifiOnlyEnabled(val: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WIFI_ONLY_PREF_KEY, val ? '1' : '0');
  } catch {
    // Ignore
  }
}

export function isOnMeteredConnection(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as Navigator & {connection?: {type?: string; saveData?: boolean}}).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  return conn.type === 'cellular' || conn.type === 'bluetooth' || conn.type === 'wimax';
}

export async function getStorageBreakdown(): Promise<StorageBreakdown> {
  let usageBytes = 0;
  let quotaBytes = 0;
  let persisted = false;
  let audioBytes = 0;

  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const est = await navigator.storage.estimate();
      usageBytes = est.usage ?? 0;
      quotaBytes = est.quota ?? 0;
    }
    if (typeof navigator !== 'undefined' && navigator.storage?.persisted) {
      persisted = await navigator.storage.persisted();
    }
  } catch {
    // Ignore
  }

  try {
    const stats = await audioRepository.getOfflineStats();
    audioBytes = stats.totalBytes;
  } catch {
    // Ignore
  }

  return {usageBytes, quotaBytes, audioBytes, persisted};
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // Ignore
  }
  return false;
}

export async function clearTemporaryCachesOnly(): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0;
  try {
    const keys = await window.caches.keys();
    const removable = keys.filter(
      (k) => k !== AUDIO_CACHE_NAME && !k.includes('midad-core') && !k.includes('precache')
    );
    await Promise.all(removable.map((k) => window.caches.delete(k)));
    return removable.length;
  } catch {
    return 0;
  }
}

export async function listOfflineManifests(): Promise<OfflineManifestRecord[]> {
  try {
    return await db.offlineManifest.toArray();
  } catch {
    return [];
  }
}

export async function getCorePackStatus(): Promise<{
  surahsCount: number;
  ayahsCount: number;
  fontsReady: boolean;
}> {
  let surahsCount = SURAH_CATALOG.length;
  let ayahsCount = 0;
  try {
    ayahsCount = await db.ayahs.count();
  } catch {
    // Ignore
  }
  const fontsReady =
    typeof document !== 'undefined' && document.fonts
      ? Array.from(document.fonts).some((f) => f.status === 'loaded')
      : true;
  return {surahsCount, ayahsCount, fontsReady};
}

/**
 * Estimates audio pack size in MB based on bitrate & item scope.
 */
export function estimateAudioPackMb(
  reciter: ReciterProfile,
  bitrate: AudioBitrate,
  scope: 'surah' | 'juz' | 'full',
  surahNumber: number = 1
): number {
  const bytesPerSec = (bitrate * 1000) / 8;
  // Rough Quran total duration ≈ 19 hours (≈ 68,400 sec) at normal Murattal pace
  const TOTAL_QURAN_SEC = 68_400;
  if (scope === 'full') {
    const ratio = reciter.surahList ? reciter.surahList.length / 114 : 1;
    return Number(((bytesPerSec * TOTAL_QURAN_SEC * ratio) / (1024 * 1024)).toFixed(1));
  }
  if (scope === 'juz') {
    return Number(((bytesPerSec * (TOTAL_QURAN_SEC / 30)) / (1024 * 1024)).toFixed(1));
  }
  const meta = SURAH_CATALOG.find((s) => s.number === surahNumber);
  const ayahRatio = (meta?.ayahCount ?? 20) / 6236;
  return Math.max(0.2, Number(((bytesPerSec * TOTAL_QURAN_SEC * ayahRatio) / (1024 * 1024)).toFixed(1)));
}

/**
 * Downloads a full Tafsir pack into IndexedDB (resumable per-surah checkpointing).
 */
export async function downloadTafsirPack(
  packId: string,
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal
): Promise<OfflineManifestRecord> {
  const pack = OFFLINE_TAFSIR_PACKS.find((p) => p.id === packId);
  const source = TAFSIR_SOURCES.find((s) => s.id === packId);
  const manifestId = `tafsir:${packId}`;
  const now = Date.now();

  if (!pack || pack.apiSource === 'bundled' || !source) {
    const rec: OfflineManifestRecord = {
      id: manifestId,
      category: 'tafsir',
      labelAr: pack?.labelAr ?? packId,
      status: 'complete',
      completedItems: 1,
      totalItems: 1,
      estimatedBytes: Math.round((pack?.estimatedMb ?? 0.4) * 1024 * 1024),
      actualBytes: Math.round((pack?.estimatedMb ?? 0.4) * 1024 * 1024),
      updatedAt: now,
    };
    await db.offlineManifest.put(rec).catch(() => {});
    return rec;
  }

  let completed = 0;
  const total = 114;

  const baseRecord: OfflineManifestRecord = {
    id: manifestId,
    category: 'tafsir',
    labelAr: pack.labelAr,
    status: 'downloading',
    completedItems: 0,
    totalItems: total,
    estimatedBytes: Math.round(pack.estimatedMb * 1024 * 1024),
    actualBytes: 0,
    updatedAt: now,
  };
  await db.offlineManifest.put(baseRecord).catch(() => {});

  try {
    if (pack.apiSource === 'alquran-cloud-v1' && pack.apiResourceId) {
      for (let s = 1; s <= 114; s += 1) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        const res = await fetch(`https://api.alquran.cloud/v1/surah/${s}/${pack.apiResourceId}`, {signal});
        if (res.ok) {
          const json = (await res.json()) as {
            data?: {ayahs?: Array<{numberInSurah: number; text: string}>};
          };
          const entries = (json.data?.ayahs ?? [])
            .map((a) => ({
              id: `${packId}:${s}:${a.numberInSurah}`,
              sourceId: packId,
              category: source.category,
              ayahKey: `${s}:${a.numberInSurah}`,
              surahNumber: s,
              ayahNumber: a.numberInSurah,
              text: sanitizeTafsirHtmlToText(a.text),
              language: source.language,
              direction: source.direction,
              attribution: source.attributionNote,
              cachedAt: Date.now(),
            }))
            .filter((e) => e.text.length > 0);
          if (entries.length > 0) {
            await db.tafsirEntries.bulkPut(entries).catch(() => {});
          }
        }
        completed = s;
        onProgress?.(completed, total);
        if (s % 6 === 0 || s === 114) {
          await db.offlineManifest
            .put({...baseRecord, completedItems: s, checkpointKey: String(s), updatedAt: Date.now()})
            .catch(() => {});
        }
      }
    } else if (pack.apiSource === 'quran-com-v4' && pack.apiResourceId) {
      for (let s = 1; s <= 114; s += 1) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        const allTafsirs: Array<{verse_key: string; text: string}> = [];
        let pageCursor: number | null = 1;
        let safetyPages = 0;
        while (pageCursor !== null && safetyPages < 20) {
          if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
          safetyPages += 1;
          const res = await fetch(
            `https://api.quran.com/api/v4/tafsirs/${pack.apiResourceId}/by_chapter/${s}?per_page=300&page=${pageCursor}`,
            {signal}
          );
          if (!res.ok) break;
          const json = (await res.json()) as {
            tafsirs?: Array<{verse_key: string; text: string}>;
            pagination?: {next_page?: number | null};
          };
          if (Array.isArray(json.tafsirs) && json.tafsirs.length > 0) {
            allTafsirs.push(...json.tafsirs);
          }
          pageCursor =
            json.pagination && typeof json.pagination.next_page === 'number' && json.pagination.next_page > pageCursor
              ? json.pagination.next_page
              : null;
        }
        const entries = allTafsirs
          .map((t) => {
            const [sNum, aNum] = t.verse_key.split(':').map(Number);
            const cleanText = sanitizeTafsirHtmlToText(t.text);
            return {
              id: `${packId}:${t.verse_key}`,
              sourceId: packId,
              category: source.category,
              ayahKey: t.verse_key,
              surahNumber: sNum || s,
              ayahNumber: aNum || 1,
              text: cleanText,
              language: source.language,
              direction: source.direction,
              attribution: source.attributionNote,
              cachedAt: Date.now(),
            };
          })
          .filter((e) => e.text.length > 0);
        if (entries.length > 0) {
          await db.tafsirEntries.bulkPut(entries).catch(() => {});
        }
        completed = s;
        onProgress?.(completed, total);
        if (s % 6 === 0 || s === 114) {
          await db.offlineManifest
            .put({...baseRecord, completedItems: s, checkpointKey: String(s), updatedAt: Date.now()})
            .catch(() => {});
        }
      }
    }

    const doneRec: OfflineManifestRecord = {
      ...baseRecord,
      status: 'complete',
      completedItems: total,
      actualBytes: baseRecord.estimatedBytes,
      updatedAt: Date.now(),
    };
    await db.offlineManifest.put(doneRec).catch(() => {});
    return doneRec;
  } catch (err) {
    const isAbort = err instanceof DOMException && err.name === 'AbortError';
    const nextRec: OfflineManifestRecord = {
      ...baseRecord,
      status: isAbort ? 'paused' : 'error',
      completedItems: completed,
      updatedAt: Date.now(),
    };
    await db.offlineManifest.put(nextRec).catch(() => {});
    return nextRec;
  }
}

export async function deleteTafsirPack(packId: string): Promise<void> {
  try {
    await db.tafsirEntries.where('sourceId').equals(packId).delete();
    await db.offlineManifest.delete(`tafsir:${packId}`);
  } catch {
    // Ignore
  }
}

export async function cacheCurrentPrayerMonthPack(): Promise<OfflineManifestRecord | null> {
  const settings = loadPrayerSettings();
  if (!settings.location) return null;
  const now = new Date();
  const {record} = await getOrFetchPrayerMonth(
    settings.location,
    now.getFullYear(),
    now.getMonth() + 1,
    settings.methodId,
    settings.asrSchool,
    true
  );
  if (!record) return null;
  const manifest: OfflineManifestRecord = {
    id: 'prayer-month',
    category: 'prayer',
    labelAr: `مواقيت ${settings.location.cityAr}`,
    status: 'complete',
    completedItems: record.days.length,
    totalItems: record.days.length,
    estimatedBytes: 42_000,
    actualBytes: 42_000,
    updatedAt: Date.now(),
  };
  await db.offlineManifest.put(manifest).catch(() => {});
  return manifest;
}

/**
 * Resumable granular audio downloader strictly honoring reciter.surahList.
 */
export async function downloadAudioPack(
  opts: {
    reciterId: string;
    bitrate: AudioBitrate;
    scope: 'surah' | 'juz' | 'full';
    surahNumber?: number;
    juzNumber?: number;
  },
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal
): Promise<{completed: number; total: number; paused: boolean}> {
  const reciter = reciterCatalog.getById(opts.reciterId);
  const isSurahOnly = reciter.provider === 'mp3quran' || reciter.provider === 'way2quran';
  const manifestId = `audio:${reciter.id}:${opts.scope}:${opts.surahNumber ?? opts.juzNumber ?? 'all'}`;

  let targets: Array<{surah: number; ayah: number}> = [];

  if (isSurahOnly) {
    const allowed = new Set(reciter.surahList ?? []);
    if (opts.scope === 'surah' && opts.surahNumber) {
      if (allowed.size === 0 || allowed.has(opts.surahNumber)) {
        targets = [{surah: opts.surahNumber, ayah: 1}];
      }
    } else if (opts.scope === 'full') {
      const list = reciter.surahList && reciter.surahList.length > 0
        ? reciter.surahList
        : Array.from({length: 114}, (_, i) => i + 1);
      targets = list.map((s) => ({surah: s, ayah: 1}));
    } else {
      // Juz scope on surah-only reciter: download surahs touching this juz
      const keys = buildAyahKeysForJuz(opts.juzNumber ?? 1);
      const surahSet = new Set(keys.map((k) => Number(k.split(':')[0])));
      targets = Array.from(surahSet)
        .filter((s) => allowed.size === 0 || allowed.has(s))
        .map((s) => ({surah: s, ayah: 1}));
    }
  } else {
    if (opts.scope === 'surah' && opts.surahNumber) {
      const meta = SURAH_CATALOG.find((s) => s.number === opts.surahNumber);
      const count = meta?.ayahCount ?? 7;
      targets = Array.from({length: count}, (_, i) => ({surah: opts.surahNumber!, ayah: i + 1}));
    } else if (opts.scope === 'juz') {
      targets = buildAyahKeysForJuz(opts.juzNumber ?? 1).map((k) => {
        const [s, a] = k.split(':').map(Number);
        return {surah: s, ayah: a};
      });
    } else {
      for (const s of SURAH_CATALOG) {
        for (let a = 1; a <= s.ayahCount; a += 1) {
          targets.push({surah: s.number, ayah: a});
        }
      }
    }
  }

  let done = 0;
  let actualBytes = 0;
  const total = targets.length;
  const estMb = estimateAudioPackMb(reciter, opts.bitrate, opts.scope, opts.surahNumber);

  await db.offlineManifest
    .put({
      id: manifestId,
      category: 'audio',
      labelAr: `${reciter.nameAr}`,
      status: 'downloading',
      completedItems: 0,
      totalItems: total,
      estimatedBytes: Math.round(estMb * 1024 * 1024),
      actualBytes: 0,
      updatedAt: Date.now(),
    })
    .catch(() => {});

  for (const t of targets) {
    if (signal?.aborted) {
      await db.offlineManifest
        .put({
          id: manifestId,
          category: 'audio',
          labelAr: `${reciter.nameAr}`,
          status: 'paused',
          completedItems: done,
          totalItems: total,
          estimatedBytes: Math.round(estMb * 1024 * 1024),
          actualBytes,
          checkpointKey: `${t.surah}:${t.ayah}`,
          updatedAt: Date.now(),
        })
        .catch(() => {});
      return {completed: done, total, paused: true};
    }

    const track = audioRepository.resolveAyahTrack(t.surah, t.ayah, reciter.id, opts.bitrate);
    if (track.url) {
      const rec = await audioRepository.cacheAyahAudio(track, signal);
      if (rec) actualBytes += rec.byteSize;
    }
    done += 1;
    onProgress?.(done, total);
  }

  await db.offlineManifest
    .put({
      id: manifestId,
      category: 'audio',
      labelAr: `${reciter.nameAr}`,
      status: done >= total && total > 0 ? 'complete' : 'error',
      completedItems: done,
      totalItems: total,
      estimatedBytes: Math.round(estMb * 1024 * 1024),
      actualBytes,
      updatedAt: Date.now(),
    })
    .catch(() => {});

  return {completed: done, total, paused: false};
}
