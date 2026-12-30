import {
  HIZB_START_GLOBALS,
  JUZ_START_GLOBALS,
  PAGE_START_GLOBALS,
  SURAH_START_GLOBALS,
  TOTAL_MUSHAF_PAGES,
  getSurahAyahFromGlobal,
} from './madaniPageMap';
import {getSurahMeta} from './surahCatalog';

export interface MushafPageMeta {
  pageNumber: number;
  primarySurahNumber: number;
  primarySurahNameAr: string;
  juz: number;
  hizb: number;
  rubInHizb: number; // 1..4
  startsNewSurah: boolean;
}

function binaryFloorIndex(sortedStarts: readonly number[], value: number): number {
  let lo = 0;
  let hi = sortedStarts.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (sortedStarts[mid] <= value) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans + 1;
}

// Track exact pages where any Surah starts (ayah 1 sits on that page)
const SURAH_START_PAGES = new Set<number>();
for (let s = 0; s < SURAH_START_GLOBALS.length; s += 1) {
  const startGlobal = SURAH_START_GLOBALS[s];
  SURAH_START_PAGES.add(binaryFloorIndex(PAGE_START_GLOBALS, startGlobal));
}

function buildAllPageMeta(): MushafPageMeta[] {
  const result: MushafPageMeta[] = [];
  for (let p = 1; p <= TOTAL_MUSHAF_PAGES; p += 1) {
    const firstGlobal = PAGE_START_GLOBALS[p - 1];
    const startPair = getSurahAyahFromGlobal(firstGlobal) ?? {surah: 1, ayah: 1};
    const surahMeta = getSurahMeta(startPair.surah);
    const juz = binaryFloorIndex(JUZ_START_GLOBALS, firstGlobal);
    const hizb = binaryFloorIndex(HIZB_START_GLOBALS, firstGlobal);
    const hizbStartGlobal = HIZB_START_GLOBALS[hizb - 1];
    const nextHizbStartGlobal =
      hizb < HIZB_START_GLOBALS.length ? HIZB_START_GLOBALS[hizb] : 6237;
    const hizbSpan = Math.max(1, nextHizbStartGlobal - hizbStartGlobal);
    const rubInHizb = Math.min(
      4,
      Math.max(1, Math.floor(((firstGlobal - hizbStartGlobal) / hizbSpan) * 4) + 1)
    );

    result.push({
      pageNumber: p,
      primarySurahNumber: startPair.surah,
      primarySurahNameAr: surahMeta?.nameAr ?? 'الفاتحة',
      juz,
      hizb,
      rubInHizb,
      startsNewSurah: SURAH_START_PAGES.has(p),
    });
  }
  return result;
}

/**
 * Compact static authoritative lookup for all 604 Madani Mushaf pages.
 * Computed synchronously in <0.1ms from `madaniPageMap` with zero network dependency.
 */
export const PAGE_META_MAP: readonly MushafPageMeta[] = buildAllPageMeta();

/** Instant O(1) lookup for any Madani page (1..604). */
export function getPageMeta(pageNumber: number): MushafPageMeta {
  const clamped = Math.min(TOTAL_MUSHAF_PAGES, Math.max(1, Math.round(pageNumber || 1)));
  return PAGE_META_MAP[clamped - 1];
}

/** Exact list of Madani page numbers belonging to a given Juz (1..30). */
export function getPagesForJuz(juzNumber: number): number[] {
  const clamped = Math.min(30, Math.max(1, Math.round(juzNumber || 1)));
  const startGlobal = JUZ_START_GLOBALS[clamped - 1];
  const nextStartGlobal = clamped < 30 ? JUZ_START_GLOBALS[clamped] : 6237;
  const startPage = binaryFloorIndex(PAGE_START_GLOBALS, startGlobal);
  const endPage = binaryFloorIndex(PAGE_START_GLOBALS, nextStartGlobal - 1);
  const pages: number[] = [];
  for (let p = startPage; p <= endPage; p += 1) {
    pages.push(p);
  }
  return pages;
}

/** Exact list of Madani page numbers spanning a given Surah (1..114). */
export function getPagesForSurah(surahNumber: number): number[] {
  const meta = getSurahMeta(surahNumber);
  if (!meta) return [];
  const pages: number[] = [];
  for (let p = meta.pages[0]; p <= meta.pages[1]; p += 1) {
    pages.push(p);
  }
  return pages;
}
