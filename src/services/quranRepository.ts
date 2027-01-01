import {db} from '../db/schema';
import {DEFAULT_EDITION_ID, QURAN_EDITIONS, ensureSeedDatabase} from '../db/seed';
import {SURAH_CATALOG, getJuzForPage, getSurahMeta, getSurahsOnPage} from '../data/surahCatalog';
import {
  TOTAL_MUSHAF_PAGES,
  TOTAL_QURAN_AYAHS,
  getExactPageForAyah,
  getExpectedAyahCountForPage,
  getMadaniCoordsForAyah,
  type MadaniAyahCoords,
} from '../data/madaniPageMap';
import {getPagesForJuz} from '../data/pageMeta';
import {networkMonitor} from './networkMonitor';
import type {
  AyahRecord,
  IntegrityReport,
  MushafPageRecord,
  QuranEdition,
  QuranSourceProvider,
  SearchIndexRecord,
  SurahMeta,
} from '../types';
import {
  clampMushafPage,
  computeAyahChecksum,
  normalizeArabicForSearch,
  sha256Hex,
  tokenizeArabicText,
  verifyAyahIntegrity,
} from '../utils';

interface QuranComVersePayload {
  id: number;
  verse_key: string;
  verse_number: number;
  text_uthmani: string;
  page_number: number;
  juz_number: number;
  hizb_number: number;
  rub_el_hizb_number: number;
  manzil_number?: number;
  ruku_number?: number;
  sajdah_number?: number | null;
  sajdah_type?: string | null;
}

interface AlQuranCloudAyahPayload {
  number: number;
  text: string;
  surah: {number: number};
  numberInSurah: number;
  juz: number;
  manzil: number;
  page: number;
  ruku: number;
  hizbQuarter: number;
  sajda: boolean | {id: number; recommended?: boolean; obligatory?: boolean};
}

const QURAN_COM_BASE = 'https://api.quran.com/api/v4';
const ALQURAN_CLOUD_BASE = 'https://api.alquran.cloud/v1';

/**
 * Modular Quran Data Repository.
 * Abstracts Hafs (default) plus extensible Warsh, Qaloon, and Al-Duri editions,
 * 15-line Madani page mapping (1–604), Juz/Hizb/Rub' metadata, Sajdah markers,
 * and automatic IndexedDB caching with SHA-256 integrity checksums.
 */
export const quranRepository = {
  async listEditions(): Promise<QuranEdition[]> {
    await ensureSeedDatabase();
    const stored = await db.editions.toArray();
    return stored.length > 0 ? stored : QURAN_EDITIONS;
  },

  listSurahCatalog(): readonly SurahMeta[] {
    return SURAH_CATALOG;
  },

  getSurahMeta(surahNumber: number): SurahMeta | undefined {
    return getSurahMeta(surahNumber);
  },

  getSurahsOnPage(pageNumber: number): SurahMeta[] {
    return getSurahsOnPage(pageNumber);
  },

  getJuzForPage(pageNumber: number): number {
    return getJuzForPage(pageNumber);
  },

  /**
   * Authoritative 15-line Madani page lookup (1–604) across all 6,236 ayahs.
   * Synchronous & 100% offline — never approximates or returns undefined for uncached pages.
   */
  getPageForAyah(surahNumber: number, ayahNumber: number): number | null {
    return getExactPageForAyah(surahNumber, ayahNumber);
  },

  /**
   * Authoritative full Madani coordinate lookup ({ globalAyahIndex, page, juz, hizb }).
   */
  getCoordsForAyah(surahNumber: number, ayahNumber: number): MadaniAyahCoords | null {
    return getMadaniCoordsForAyah(surahNumber, ayahNumber);
  },

  /**
   * Loads a 15-line Madani Mushaf page offline-first from Dexie.
   * For partial seed pages (e.g., Page 42 containing seeded 2:255) it returns local
   * records immediately and can optionally hydrate the full page when online.
   */
  async getPage(
    rawPageNumber: number,
    editionId: string = DEFAULT_EDITION_ID,
    options: {allowNetwork?: boolean; requireCompletePage?: boolean} = {}
  ): Promise<{
    page: MushafPageRecord | null;
    ayahs: AyahRecord[];
    source: 'cache' | 'network';
    isPartialSeed: boolean;
  }> {
    await ensureSeedDatabase();
    const pageNumber = clampMushafPage(rawPageNumber);
    const {allowNetwork = true, requireCompletePage = false} = options;

    const cachedAyahs = await db.ayahs
      .where('[editionId+pageNumber]')
      .equals([editionId, pageNumber])
      .sortBy('globalAyahNumber');

    const cachedPage = await db.pages.get(`${editionId}:p${pageNumber}`);
    const expectedCount = getExpectedAyahCountForPage(pageNumber);
    const uniqueKeys = new Set(cachedAyahs.map((a) => a.ayahKey));
    const hasSeedOnlyPartial =
      pageNumber === 42 && cachedAyahs.length === 1 && cachedAyahs[0].ayahKey === '2:255';
    const isPoisonedOrTruncated =
      cachedAyahs.length > 0 && uniqueKeys.size < expectedCount;

    if (
      cachedAyahs.length > 0 &&
      !isPoisonedOrTruncated &&
      !(requireCompletePage && hasSeedOnlyPartial)
    ) {
      return {
        page: cachedPage ?? null,
        ayahs: cachedAyahs,
        source: 'cache',
        isPartialSeed: false,
      };
    }

    // If online and the cached page is incomplete/poisoned, refresh it from the API
    if (cachedAyahs.length > 0 && (!allowNetwork || (typeof navigator !== 'undefined' && !navigator.onLine))) {
      return {
        page: cachedPage ?? null,
        ayahs: cachedAyahs,
        source: 'cache',
        isPartialSeed: hasSeedOnlyPartial || isPoisonedOrTruncated,
      };
    }

    if (!allowNetwork || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return {
        page: cachedPage ?? null,
        ayahs: cachedAyahs,
        source: 'cache',
        isPartialSeed: hasSeedOnlyPartial,
      };
    }

    try {
      const fetched = await fetchPageFromPublicApis(pageNumber, editionId);
      if (fetched.ayahs.length > 0) {
        networkMonitor.reportFetchSuccess();
        await persistAyahBatch(editionId, pageNumber, fetched.ayahs, fetched.provider);
        const storedAyahs = await db.ayahs
          .where('[editionId+pageNumber]')
          .equals([editionId, pageNumber])
          .sortBy('globalAyahNumber');
        const storedPage = await db.pages.get(`${editionId}:p${pageNumber}`);
        return {
          page: storedPage ?? null,
          ayahs: storedAyahs,
          source: 'network',
          isPartialSeed: false,
        };
      }
    } catch {
      networkMonitor.reportFetchFailure();
      // Offline, timed-out, or captive Wi-Fi: fall back cleanly to whatever is in IndexedDB
    }

    return {
      page: cachedPage ?? null,
      ayahs: cachedAyahs,
      source: 'cache',
      isPartialSeed: hasSeedOnlyPartial,
    };
  },

  /**
   * Finds the nearest cached Mushaf page inside IndexedDB so uncached offline pages
   * always offer a working one-tap jump to readable scripture.
   */
  async findNearestCachedPage(
    targetPage: number,
    editionId: string = DEFAULT_EDITION_ID
  ): Promise<number | null> {
    await ensureSeedDatabase();
    const clamped = clampMushafPage(targetPage);
    const cachedPages = await db.pages.where('editionId').equals(editionId).toArray();
    if (cachedPages.length === 0) return null;

    let best: number | null = null;
    let bestDist = Infinity;
    for (const p of cachedPages) {
      if (p.pageNumber === clamped || p.ayahKeys.length === 0) continue;
      const dist = Math.abs(p.pageNumber - clamped);
      if (dist < bestDist) {
        bestDist = dist;
        best = p.pageNumber;
      }
    }
    return best;
  },

  /**
   * Checks whether every page of a given Juz (1..30) is already stored offline.
   */
  async isJuzFullyCached(
    juzNumber: number,
    editionId: string = DEFAULT_EDITION_ID
  ): Promise<boolean> {
    await ensureSeedDatabase();
    const targetPages = getPagesForJuz(juzNumber);
    const cachedPages = await db.pages.where('editionId').equals(editionId).toArray();
    const cachedSet = new Set(cachedPages.map((p) => p.pageNumber));
    return targetPages.every((p) => cachedSet.has(p));
  },

  /**
   * Gently caches a batch of Mushaf pages sequentially into IndexedDB (used for
   * silent idle prefetching & explicit "حفظ هذا الجزء أوفلاين").
   */
  async cachePagesBatch(
    pageNumbers: number[],
    editionId: string = DEFAULT_EDITION_ID,
    options?: {
      signal?: AbortSignal;
      onProgress?: (completed: number, total: number) => void;
    }
  ): Promise<{cached: number; total: number}> {
    await ensureSeedDatabase();
    const unique = Array.from(new Set(pageNumbers.map(clampMushafPage)));
    const total = unique.length;
    if (total === 0) return {cached: 0, total: 0};

    const existing = await db.pages.where('editionId').equals(editionId).toArray();
    const existingSet = new Set(existing.map((p) => p.pageNumber));
    let completed = 0;

    for (const pg of unique) {
      if (options?.signal?.aborted) break;
      if (typeof navigator !== 'undefined' && !navigator.onLine) break;
      if (existingSet.has(pg)) {
        completed += 1;
        options?.onProgress?.(completed, total);
        continue;
      }
      const res = await this.getPage(pg, editionId, {allowNetwork: true});
      if (res.ayahs.length > 0) {
        existingSet.add(pg);
        completed += 1;
        options?.onProgress?.(completed, total);
      } else if (!networkMonitor.getSnapshot().isOnline) {
        break;
      }
    }
    return {cached: completed, total};
  },

  async getSurahAyahs(
    surahNumber: number,
    editionId: string = DEFAULT_EDITION_ID,
    options: {allowNetwork?: boolean} = {}
  ): Promise<AyahRecord[]> {
    await ensureSeedDatabase();
    const safeSurah = Math.max(1, Math.min(114, Math.round(surahNumber)));
    const meta = getSurahMeta(safeSurah);
    const cached = await db.ayahs
      .where('[editionId+surahNumber]')
      .equals([editionId, safeSurah])
      .sortBy('ayahNumber');

    const expectedCount = meta?.ayahCount ?? cached.length;
    const uniqueCached = new Set(cached.map((a) => a.ayahNumber));
    const allowNetwork = options.allowNetwork ?? true;

    if (
      meta &&
      uniqueCached.size < expectedCount &&
      allowNetwork &&
      (typeof navigator === 'undefined' || navigator.onLine)
    ) {
      for (let pg = meta.pages[0]; pg <= meta.pages[1]; pg += 1) {
        await this.getPage(pg, editionId, {allowNetwork: true, requireCompletePage: true});
      }
      const refreshed = await db.ayahs
        .where('[editionId+surahNumber]')
        .equals([editionId, safeSurah])
        .sortBy('ayahNumber');
      return refreshed;
    }

    return cached;
  },

  async getAyahByKey(
    ayahKey: string,
    editionId: string = DEFAULT_EDITION_ID
  ): Promise<AyahRecord | undefined> {
    await ensureSeedDatabase();
    return db.ayahs.get(`${editionId}:${ayahKey}`);
  },

  async searchOffline(
    query: string,
    editionId: string = DEFAULT_EDITION_ID,
    limit: number = 30
  ): Promise<AyahRecord[]> {
    await ensureSeedDatabase();
    const normalized = normalizeArabicForSearch(query);
    if (!normalized) return [];

    const allIndex = await db.searchIndex
      .where('editionId')
      .equals(editionId)
      .toArray();

    const matchedIds = allIndex
      .filter((entry) => entry.textNormalized.includes(normalized))
      .slice(0, limit)
      .map((entry) => `${editionId}:${entry.ayahKey}`);

    if (matchedIds.length === 0) return [];
    const records = await db.ayahs.bulkGet(matchedIds);
    return records.filter((item): item is AyahRecord => Boolean(item));
  },

  async getCacheStats(editionId: string = DEFAULT_EDITION_ID): Promise<{
    cachedAyahCount: number;
    cachedPageCount: number;
    cachedTafsirCount: number;
    totalPages: number;
  }> {
    await ensureSeedDatabase();
    const [cachedAyahCount, cachedPageCount, cachedTafsirCount] = await Promise.all([
      db.ayahs.where('editionId').equals(editionId).count(),
      db.pages.where('editionId').equals(editionId).count(),
      db.tafsirEntries.count(),
    ]);
    return {
      cachedAyahCount,
      cachedPageCount,
      cachedTafsirCount,
      totalPages: 604,
    };
  },

  async verifyLocalIntegrity(
    editionId: string = DEFAULT_EDITION_ID
  ): Promise<IntegrityReport> {
    await ensureSeedDatabase();
    const records = await db.ayahs.where('editionId').equals(editionId).toArray();
    const base = await verifyAyahIntegrity(records, 'edition', editionId);
    const bySurah = new Map<number, Set<number>>();
    const pagesSet = new Set<number>();
    for (const r of records) {
      pagesSet.add(r.pageNumber);
      let s = bySurah.get(r.surahNumber);
      if (!s) {
        s = new Set<number>();
        bySurah.set(r.surahNumber, s);
      }
      s.add(r.ayahNumber);
    }
    const incompleteSurahs: Array<{surah: number; cached: number; expected: number}> = [];
    for (const meta of SURAH_CATALOG) {
      const cachedCount = bySurah.get(meta.number)?.size ?? 0;
      if (cachedCount > 0 && cachedCount < meta.ayahCount) {
        incompleteSurahs.push({surah: meta.number, cached: cachedCount, expected: meta.ayahCount});
      }
    }
    return {
      ...base,
      surahsCount: bySurah.size,
      expectedSurahsCount: SURAH_CATALOG.length,
      expectedTotalAyahs: TOTAL_QURAN_AYAHS,
      pagesCount: pagesSet.size,
      expectedPagesCount: TOTAL_MUSHAF_PAGES,
      incompleteSurahs,
    };
  },
};

async function fetchWithTimeout(url: string, timeoutMs: number = 7000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {signal: controller.signal});
  } finally {
    clearTimeout(timer);
  }
}

async function fetchPageFromPublicApis(
  pageNumber: number,
  editionId: string
): Promise<{ayahs: Omit<AyahRecord, 'checksumSha256' | 'cachedAt'>[]; provider: QuranSourceProvider}> {
  // Primary: Quran.com API v4 (authoritative KFGQPC Uthmani Hafs with 15-line Madani page map)
  if (editionId === DEFAULT_EDITION_ID) {
    try {
      const allVerses: QuranComVersePayload[] = [];
      let apiPage: number | null = 1;
      let safetySteps = 0;
      while (apiPage !== null && safetySteps < 10) {
        safetySteps += 1;
        const url = `${QURAN_COM_BASE}/verses/by_page/${pageNumber}?language=ar&fields=text_uthmani,chapter_id,page_number,juz_number,hizb_number,rub_el_hizb_number,manzil_number,ruku_number,sajdah_number,sajdah_type&per_page=50&page=${apiPage}`;
        const response = await fetchWithTimeout(url, 7000);
        if (!response.ok) break;
        const data = (await response.json()) as {
          verses?: QuranComVersePayload[];
          pagination?: {next_page?: number | null};
        };
        if (Array.isArray(data.verses) && data.verses.length > 0) {
          allVerses.push(...data.verses);
        }
        apiPage =
          data.pagination &&
          typeof data.pagination.next_page === 'number' &&
          data.pagination.next_page > apiPage
            ? data.pagination.next_page
            : null;
      }

      const expectedOnPage = getExpectedAyahCountForPage(pageNumber);
      const uniqueVerseKeys = new Set(allVerses.map((v) => v.verse_key));
      if (allVerses.length > 0 && uniqueVerseKeys.size >= expectedOnPage) {
        const seen = new Set<string>();
        const ayahs = allVerses
          .filter((v) => {
            if (seen.has(v.verse_key)) return false;
            seen.add(v.verse_key);
            return true;
          })
          .map((v) => {
            const [sStr, aStr] = v.verse_key.split(':');
            const surahNumber = Number(sStr);
            const ayahNumber = Number(aStr);
            return {
              id: `${editionId}:${v.verse_key}`,
              editionId,
              ayahKey: v.verse_key,
              surahNumber,
              ayahNumber,
              globalAyahNumber: v.id,
              textUthmani: v.text_uthmani.trim(),
              textNormalized: normalizeArabicForSearch(v.text_uthmani),
              pageNumber: v.page_number || pageNumber,
              juzNumber: v.juz_number || getJuzForPage(pageNumber),
              hizbNumber: v.hizb_number || 1,
              rubElHizbNumber: v.rub_el_hizb_number || 1,
              manzilNumber: v.manzil_number ?? 1,
              rukuNumber: v.ruku_number ?? 1,
              sajdah: v.sajdah_number
                ? {
                    id: v.sajdah_number,
                    type:
                      v.sajdah_type === 'obligatory'
                        ? ('obligatory' as const)
                        : ('recommended' as const),
                  }
                : null,
              source: 'quran-com-v4' as const,
            };
          });
        return {ayahs, provider: 'quran-com-v4'};
      }
    } catch {
      // Fall through to AlQuran.cloud adapter
    }
  }

  // Secondary: AlQuran.cloud API v1
  const editionMeta = QURAN_EDITIONS.find((e) => e.id === editionId);
  const apiEdition = editionMeta?.source.editionId || 'quran-uthmani';
  const fallbackUrl = `${ALQURAN_CLOUD_BASE}/page/${pageNumber}/${apiEdition}`;
  const response = await fetchWithTimeout(fallbackUrl, 7000);
  if (!response.ok) {
    throw new Error(`Failed to fetch page ${pageNumber}`);
  }
  const json = (await response.json()) as {
    data?: {ayahs?: AlQuranCloudAyahPayload[]};
  };
  const rawList = json.data?.ayahs ?? [];
  const ayahs = rawList.map((a) => {
    const ayahKey = `${a.surah.number}:${a.numberInSurah}`;
    const sajdah =
      typeof a.sajda === 'object' && a.sajda !== null
        ? {
            id: a.sajda.id,
            type: a.sajda.obligatory ? ('obligatory' as const) : ('recommended' as const),
          }
        : null;
    return {
      id: `${editionId}:${ayahKey}`,
      editionId,
      ayahKey,
      surahNumber: a.surah.number,
      ayahNumber: a.numberInSurah,
      globalAyahNumber: a.number,
      textUthmani: a.text.trim(),
      textNormalized: normalizeArabicForSearch(a.text),
      pageNumber: a.page || pageNumber,
      juzNumber: a.juz || getJuzForPage(pageNumber),
      hizbNumber: Math.max(1, Math.ceil(a.hizbQuarter / 4)),
      rubElHizbNumber: a.hizbQuarter || 1,
      manzilNumber: a.manzil || 1,
      rukuNumber: a.ruku || 1,
      sajdah,
      source: 'alquran-cloud-v1' as const,
    };
  });
  return {ayahs, provider: 'alquran-cloud-v1'};
}

async function persistAyahBatch(
  editionId: string,
  pageNumber: number,
  rawAyahs: Omit<AyahRecord, 'checksumSha256' | 'cachedAt'>[],
  provider: QuranSourceProvider
): Promise<void> {
  const now = Date.now();
  const records: AyahRecord[] = [];
  const searchRecords: SearchIndexRecord[] = [];

  for (const item of rawAyahs) {
    const checksumSha256 = await computeAyahChecksum(editionId, item.ayahKey, item.textUthmani);
    records.push({
      ...item,
      checksumSha256,
      cachedAt: now,
    });
    searchRecords.push({
      id: `${editionId}:${item.ayahKey}`,
      editionId,
      ayahKey: item.ayahKey,
      surahNumber: item.surahNumber,
      ayahNumber: item.ayahNumber,
      pageNumber: item.pageNumber,
      textNormalized: item.textNormalized,
      tokens: tokenizeArabicText(item.textUthmani),
    });
  }

  const sorted = [...records].sort((a, b) => a.globalAyahNumber - b.globalAyahNumber);
  const digest = await sha256Hex(sorted.map((a) => `${a.ayahKey}:${a.checksumSha256}`).join('\n'));
  const pageRecord: MushafPageRecord = {
    id: `${editionId}:p${pageNumber}`,
    editionId,
    pageNumber,
    juzNumber: sorted[0].juzNumber,
    hizbNumber: sorted[0].hizbNumber,
    rubElHizbNumber: sorted[0].rubElHizbNumber,
    surahNumbers: Array.from(new Set(sorted.map((a) => a.surahNumber))),
    ayahKeys: sorted.map((a) => a.ayahKey),
    linesPerPage: 15,
    checksumSha256: digest,
    source: provider,
    cachedAt: now,
  };

  await db.transaction('rw', [db.ayahs, db.pages, db.searchIndex], async () => {
    await db.ayahs.bulkPut(records);
    await db.pages.put(pageRecord);
    await db.searchIndex.bulkPut(searchRecords);
  });
}
