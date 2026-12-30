import {db} from '../db/schema';
import {offlineCacheBridge} from '../platform/nativeBridge';
import {buildAyahKeysForJuz} from '../features/audio/utils/audioMath';
import {buildEveryAyahUrl, reciterCatalog, VERIFIED_AYAH_SYNCED_RECITERS} from './reciterCatalog';
import type {
  AudioBitrate,
  AudioCacheManifestRecord,
  AudioTrackDescriptor,
  ReciterProfile,
} from '../types';

export const AUDIO_CACHE_NAME = 'midad-audio-v1';

// Exported for backwards compatibility; dynamically hydrated full catalog lives in reciterCatalog.
export const RECITERS: readonly ReciterProfile[] = VERIFIED_AYAH_SYNCED_RECITERS;

/**
 * Modular audio URL resolver and offline Cache API manifest repository.
 * Supports:
 * - EveryAyah verified ayah-by-ayah streams with exact bitrate preservation & alternate HTTPS mirrors
 * - MP3Quran v3 verified Surah-level continuous streams (strictly checking `surahList`)
 */
export const audioRepository = {
  listReciters(): readonly ReciterProfile[] {
    return reciterCatalog.list();
  },

  getReciter(reciterId: string): ReciterProfile {
    return reciterCatalog.getById(reciterId);
  },

  resolveAyahTrack(
    surahNumber: number,
    ayahNumber: number,
    reciterId: string = 'alafasy',
    requestedBitrate?: AudioBitrate
  ): AudioTrackDescriptor {
    const reciter = this.getReciter(reciterId);
    const ayahKey = `${surahNumber}:${ayahNumber}`;

    if (reciter.provider === 'mp3quran' || reciter.provider === 'way2quran') {
      const surahUrl = reciterCatalog.resolveSurahStreamUrl(reciter, surahNumber) ?? '';
      return {
        ayahKey: `${surahNumber}:1`,
        surahNumber,
        ayahNumber: 1,
        reciterId: reciter.id,
        bitrate: 128,
        url: surahUrl,
        alternateUrls: reciterCatalog.resolveMirrorUrls(reciter, surahNumber, 1),
        cacheKey: `${reciter.id}:surah:${surahNumber}`,
        isSurahStream: true,
      };
    }

    const bitrate: AudioBitrate =
      requestedBitrate && reciter.availableBitrates.includes(requestedBitrate)
        ? requestedBitrate
        : reciter.defaultBitrate;

    // Only swap _Nkbps suffix when multiple verified bitrates exist AND caller picked a non-default bitrate.
    // Never rewrite 32/40/48kbps single-bitrate folders (which caused 404s!).
    const folder =
      reciter.availableBitrates.length > 1 && bitrate !== reciter.defaultBitrate
        ? reciter.providerPath.replace(/_\d+kbps$/, `_${bitrate}kbps`)
        : reciter.providerPath;

    const url = buildEveryAyahUrl(folder, surahNumber, ayahNumber);
    const alternateUrls = reciterCatalog
      .resolveMirrorUrls(reciter, surahNumber, ayahNumber)
      .filter((u) => u !== url);

    return {
      ayahKey,
      surahNumber,
      ayahNumber,
      reciterId: reciter.id,
      bitrate,
      url,
      alternateUrls,
      cacheKey: `${reciter.id}:${bitrate}:${ayahKey}`,
      isSurahStream: false,
    };
  },

  async isAyahCached(cacheKey: string): Promise<boolean> {
    const record = await db.audioManifest.get(cacheKey);
    return record?.status === 'cached';
  },

  async getCachedReciterIds(): Promise<Set<string>> {
    const records = await db.audioManifest.where('status').equals('cached').toArray();
    return new Set(records.map((r) => r.reciterId));
  },

  async cacheAyahAudio(
    track: AudioTrackDescriptor,
    signal?: AbortSignal
  ): Promise<AudioCacheManifestRecord | null> {
    if (!offlineCacheBridge.hasApi()) return null;

    // Skip network if already cleanly cached (instant resumable queue behavior!)
    const existing = await db.audioManifest.get(track.cacheKey);
    if (existing?.status === 'cached') {
      return existing;
    }

    const record: AudioCacheManifestRecord = {
      id: track.cacheKey,
      reciterId: track.reciterId,
      bitrate: track.bitrate,
      surahNumber: track.surahNumber,
      ayahNumber: track.ayahNumber,
      ayahKey: track.ayahKey,
      url: track.url,
      cacheName: AUDIO_CACHE_NAME,
      byteSize: 0,
      status: 'downloading',
      cachedAt: Date.now(),
    };
    await db.audioManifest.put(record);

    try {
      const response = await fetch(track.url, {signal});
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const blob = await response.clone().blob();
      await offlineCacheBridge.put(AUDIO_CACHE_NAME, track.url, response);

      const completed: AudioCacheManifestRecord = {
        ...record,
        byteSize: blob.size,
        status: 'cached',
        cachedAt: Date.now(),
      };
      await db.audioManifest.put(completed);
      return completed;
    } catch {
      const failed: AudioCacheManifestRecord = {
        ...record,
        status: 'failed',
        cachedAt: Date.now(),
      };
      await db.audioManifest.put(failed);
      return null;
    }
  },

  async deleteSurahAudio(reciterId: string, surahNumber: number): Promise<number> {
    const items = await db.audioManifest
      .filter((r) => r.reciterId === reciterId && r.surahNumber === surahNumber)
      .toArray();
    if (items.length === 0) return 0;

    await Promise.all(items.map((it) => offlineCacheBridge.deleteEntry(AUDIO_CACHE_NAME, it.url)));
    await db.audioManifest.bulkDelete(items.map((it) => it.id));
    return items.length;
  },

  async deleteJuzAudio(reciterId: string, juzNumber: number): Promise<number> {
    const keySet = new Set(buildAyahKeysForJuz(juzNumber));
    if (keySet.size === 0) return 0;
    const items = await db.audioManifest
      .filter((r) => r.reciterId === reciterId && keySet.has(r.ayahKey))
      .toArray();
    if (items.length === 0) return 0;

    await Promise.all(items.map((it) => offlineCacheBridge.deleteEntry(AUDIO_CACHE_NAME, it.url)));
    await db.audioManifest.bulkDelete(items.map((it) => it.id));
    return items.length;
  },

  async clearAllAudio(): Promise<void> {
    await offlineCacheBridge.deleteCache(AUDIO_CACHE_NAME);
    await db.audioManifest.clear();
  },

  async getOfflineStats(): Promise<{
    cachedTracks: number;
    totalBytes: number;
    bySurah: {reciterId: string; surahNumber: number; bitrate: AudioBitrate; count: number; bytes: number}[];
    byJuz: {reciterId: string; juzNumber: number; bitrate: AudioBitrate; count: number; bytes: number}[];
  }> {
    const records = await db.audioManifest.where('status').equals('cached').toArray();
    const totalBytes = records.reduce((sum, item) => sum + item.byteSize, 0);

    const surahMap = new Map<
      string,
      {reciterId: string; surahNumber: number; bitrate: AudioBitrate; count: number; bytes: number}
    >();
    // Precompute ayahKey -> juzNumber map lazily only when records exist
    const ayahToJuz = new Map<string, number>();
    if (records.length > 0) {
      for (let j = 1; j <= 30; j += 1) {
        for (const key of buildAyahKeysForJuz(j)) {
          if (!ayahToJuz.has(key)) ayahToJuz.set(key, j);
        }
      }
    }
    const juzMap = new Map<
      string,
      {reciterId: string; juzNumber: number; bitrate: AudioBitrate; count: number; bytes: number}
    >();

    for (const rec of records) {
      const sk = `${rec.reciterId}:${rec.surahNumber}:${rec.bitrate}`;
      const scur = surahMap.get(sk) ?? {
        reciterId: rec.reciterId,
        surahNumber: rec.surahNumber,
        bitrate: rec.bitrate,
        count: 0,
        bytes: 0,
      };
      scur.count += 1;
      scur.bytes += rec.byteSize;
      surahMap.set(sk, scur);

      const juzNumber = ayahToJuz.get(rec.ayahKey);
      if (juzNumber) {
        const jk = `${rec.reciterId}:${juzNumber}:${rec.bitrate}`;
        const jcur = juzMap.get(jk) ?? {
          reciterId: rec.reciterId,
          juzNumber,
          bitrate: rec.bitrate,
          count: 0,
          bytes: 0,
        };
        jcur.count += 1;
        jcur.bytes += rec.byteSize;
        juzMap.set(jk, jcur);
      }
    }

    const bySurah = Array.from(surahMap.values()).sort((a, b) => a.surahNumber - b.surahNumber);
    const byJuz = Array.from(juzMap.values()).sort((a, b) => a.juzNumber - b.juzNumber);
    return {cachedTracks: records.length, totalBytes, bySurah, byJuz};
  },
};
