import {SURAH_CATALOG} from '../../../data/surahCatalog';
import {
  getExactPageForAyah,
  getExactPageForHizb,
  getExactPageForJuz,
  getExactPageForRub,
} from '../../../data/madaniPageMap';
import {getPageMeta} from '../../../data/pageMeta';
import {clampMushafPage, normalizeArabicForSearch, toArabicIndicDigits} from '../../../utils';

/**
 * Returns the authentic RTL open-book spread pair for a given Madani page:
 * Odd page sits on the RIGHT (start in RTL), Even page sits on the LEFT.
 */
export function getSpreadPages(pageNumber: number): {
  rightOddPage: number;
  leftEvenPage: number;
} {
  const clamped = clampMushafPage(pageNumber);
  if (clamped % 2 === 1) {
    return {
      rightOddPage: clamped,
      leftEvenPage: Math.min(604, clamped + 1),
    };
  }
  return {
    rightOddPage: Math.max(1, clamped - 1),
    leftEvenPage: clamped,
  };
}

/**
 * Returns exact authoritative Madani metadata for any page (1..604) synchronously
 * using the offline `PAGE_META_MAP` lookup (never approximates).
 */
export function estimatePageNavigationMeta(pageNumber: number): {
  pageNumber: number;
  juzNumber: number;
  hizbNumber: number;
  rubInHizb: number; // 1..4
  surahNameAr: string;
} {
  const meta = getPageMeta(clampMushafPage(pageNumber));
  return {
    pageNumber: meta.pageNumber,
    juzNumber: meta.juz,
    hizbNumber: meta.hizb,
    rubInHizb: meta.rubInHizb,
    surahNameAr: meta.primarySurahNameAr,
  };
}

export function formatScrubberPreview(
  pageNumber: number,
  useArabicIndic: boolean
): string {
  const meta = estimatePageNavigationMeta(pageNumber);
  const fmt = (n: number) => (useArabicIndic ? toArabicIndicDigits(n) : String(n));
  return `الصفحة ${fmt(meta.pageNumber)} · سورة ${meta.surahNameAr} · الجزء ${fmt(meta.juzNumber)} · الحزب ${fmt(meta.hizbNumber)} · الربع ${fmt(meta.rubInHizb)}`;
}

export interface QuickJumpTarget {
  type: 'page' | 'surah' | 'juz' | 'hizb' | 'rub';
  pageNumber: number;
  surahNumber?: number;
  ayahNumber?: number;
  ayahKey?: string;
  labelAr: string;
}

function normalizeQuickJumpInput(input: string): string {
  return input
    // Strip invisible BiDi / zero-width / word-joiner marks
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    // Normalize Arabic-Indic digits (٠-٩) and Extended Arabic-Indic (۰-۹)
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0))
    .trim();
}

function findSurahByQuery(rawName: string) {
  const stripped = rawName
    .replace(/^(?:سورة|سوره|surah|surat)\s+/i, '')
    .trim();
  if (!stripped) return undefined;
  const norm = normalizeArabicForSearch(stripped);
  const lower = stripped.toLowerCase();

  // Exact match first (prevents e.g. "ن" matching wrong surah before exact)
  const exact = SURAH_CATALOG.find(
    (s) =>
      normalizeArabicForSearch(s.nameAr) === norm ||
      s.nameSimple.toLowerCase() === lower ||
      s.nameTranslatedEn.toLowerCase() === lower
  );
  if (exact) return exact;

  return SURAH_CATALOG.find(
    (s) =>
      (norm.length > 0 && normalizeArabicForSearch(s.nameAr).includes(norm)) ||
      s.nameSimple.toLowerCase().includes(lower) ||
      s.nameTranslatedEn.toLowerCase().includes(lower)
  );
}

/**
 * Parses direct Quick Jump input using exact offline Madani coordinates:
 * - Page number: "142", "١٤٢", "ص 50", "صفحة 50", "p 50", "page 50"
 * - Surah:Ayah: "2:255", "٢:٢٥٥", "255 2" (ayah surah? checks valid ranges!)
 * - SurahName + Ayah: "الكهف 10", "سورة الكهف ١٠", "Al-Kahf 10"
 * - Juz: "جزء 30", "الجزء 8", "juz 8", "ج8"
 * - Hizb: "حزب 60", "الحزب 5", "hizb 5", "ح5"
 * - Rub': "ربع 17", "الربع 17", "rub 17", "ر17"
 * - Surah name alone: "الكهف", "Al-Kahf"
 */
export function parseQuickJumpQuery(raw: string): QuickJumpTarget | null {
  const cleaned = normalizeQuickJumpInput(raw);
  if (!cleaned) return null;

  // 1. Explicit page prefix: "ص 50", "صفحة 50", "page 50", "p50"
  const pagePrefixMatch = cleaned.match(/^(?:صفحة|صفحه|ص|page|p)\s*[:：]?\s*(\d{1,3})$/i);
  if (pagePrefixMatch) {
    const page = Number(pagePrefixMatch[1]);
    if (Number.isInteger(page) && page >= 1 && page <= 604) {
      const meta = getPageMeta(page);
      return {
        type: 'page',
        pageNumber: page,
        labelAr: `الصفحة ${page} — سورة ${meta.primarySurahNameAr}`,
      };
    }
    return null;
  }

  // 2. Surah:Ayah citation (e.g., "2:255" or "٢:٢٥٥")
  const citationMatch = cleaned.match(/^(\d{1,3})\s*[:：/]\s*(\d{1,3})$/);
  if (citationMatch) {
    const surahNum = Number(citationMatch[1]);
    const ayahNum = Number(citationMatch[2]);
    const surah = SURAH_CATALOG.find((s) => s.number === surahNum);
    const exactPage = getExactPageForAyah(surahNum, ayahNum);
    if (!surah || exactPage === null) return null;
    return {
      type: 'surah',
      pageNumber: exactPage,
      surahNumber: surahNum,
      ayahNumber: ayahNum,
      ayahKey: `${surahNum}:${ayahNum}`,
      labelAr: `سورة ${surah.nameAr} (${surahNum}:${ayahNum})`,
    };
  }

  // 3. Juz jump ("جزء 30", "ج30", "juz 30")
  const juzMatch = cleaned.match(/^(?:جزء|الجزء|ج|juz)\s*[:：]?\s*(\d{1,2})$/i);
  if (juzMatch) {
    const juz = Number(juzMatch[1]);
    if (!Number.isInteger(juz) || juz < 1 || juz > 30) return null;
    return {
      type: 'juz',
      pageNumber: getExactPageForJuz(juz),
      labelAr: `الجزء ${juz}`,
    };
  }

  // 4. Hizb jump ("حزب 60", "ح5", "hizb 5")
  const hizbMatch = cleaned.match(/^(?:حزب|الحزب|ح|hizb)\s*[:：]?\s*(\d{1,2})$/i);
  if (hizbMatch) {
    const hizb = Number(hizbMatch[1]);
    if (!Number.isInteger(hizb) || hizb < 1 || hizb > 60) return null;
    return {
      type: 'hizb',
      pageNumber: getExactPageForHizb(hizb),
      labelAr: `الحزب ${hizb}`,
    };
  }

  // 5. Rub' jump ("ربع 17", "ر17", "rub 17")
  const rubMatch = cleaned.match(/^(?:ربع|الربع|ر|rub)\s*[:：]?\s*(\d{1,3})$/i);
  if (rubMatch) {
    const rub = Number(rubMatch[1]);
    if (!Number.isInteger(rub) || rub < 1 || rub > 240) return null;
    return {
      type: 'rub',
      pageNumber: getExactPageForRub(rub),
      labelAr: `الربع ${rub}`,
    };
  }

  // 6. Two space-separated numbers: support both "2 255" (surah ayah) and "255 2" (ayah surah)
  const twoNumsMatch = cleaned.match(/^(\d{1,3})\s+(\d{1,3})$/);
  if (twoNumsMatch) {
    const a = Number(twoNumsMatch[1]);
    const b = Number(twoNumsMatch[2]);
    // Try (surah=a, ayah=b) first
    const pgDirect = getExactPageForAyah(a, b);
    const pgReversed = getExactPageForAyah(b, a);
    if (pgDirect !== null) {
      const surah = SURAH_CATALOG.find((s) => s.number === a)!;
      return {
        type: 'surah',
        pageNumber: pgDirect,
        surahNumber: a,
        ayahNumber: b,
        ayahKey: `${a}:${b}`,
        labelAr: `سورة ${surah.nameAr} (${a}:${b})`,
      };
    }
    if (pgReversed !== null) {
      const surah = SURAH_CATALOG.find((s) => s.number === b)!;
      return {
        type: 'surah',
        pageNumber: pgReversed,
        surahNumber: b,
        ayahNumber: a,
        ayahKey: `${b}:${a}`,
        labelAr: `سورة ${surah.nameAr} (${b}:${a})`,
      };
    }
    return null;
  }

  // 7. Pure page number (1..604)
  if (/^\d{1,3}$/.test(cleaned)) {
    const page = Number(cleaned);
    if (page >= 1 && page <= 604) {
      const meta = getPageMeta(page);
      return {
        type: 'page',
        pageNumber: page,
        labelAr: `الصفحة ${page} — سورة ${meta.primarySurahNameAr}`,
      };
    }
    return null;
  }

  // 8. Surah name + ayah number ("الكهف 10", "سورة الكهف ١٠", "Al-Kahf 10")
  const surahAyahNameMatch = cleaned.match(/^(.+?)\s+(\d{1,3})$/);
  if (surahAyahNameMatch) {
    const matchedSurah = findSurahByQuery(surahAyahNameMatch[1]);
    const ayahNum = Number(surahAyahNameMatch[2]);
    if (matchedSurah) {
      const exactPage = getExactPageForAyah(matchedSurah.number, ayahNum);
      if (exactPage === null) return null;
      return {
        type: 'surah',
        pageNumber: exactPage,
        surahNumber: matchedSurah.number,
        ayahNumber: ayahNum,
        ayahKey: `${matchedSurah.number}:${ayahNum}`,
        labelAr: `سورة ${matchedSurah.nameAr} (${matchedSurah.number}:${ayahNum})`,
      };
    }
  }

  // 9. Surah Arabic/English name lookup alone ("الكهف", "Al-Kahf")
  const matchedSurah = findSurahByQuery(cleaned);
  if (matchedSurah) {
    return {
      type: 'surah',
      pageNumber: matchedSurah.pages[0],
      surahNumber: matchedSurah.number,
      ayahNumber: 1,
      ayahKey: `${matchedSurah.number}:1`,
      labelAr: `سورة ${matchedSurah.nameAr}`,
    };
  }

  return null;
}

/**
 * Resolves authentic RTL physical Arabic book horizontal swipe direction:
 * - Dragging LEFT-to-RIGHT (positive deltaX) flips BACK to the PREVIOUS page.
 * - Dragging RIGHT-to-LEFT (negative deltaX) flips FORWARD to the NEXT page.
 * - Rejects gestures dominated by vertical scrolling cleanly.
 */
export function resolveSwipeNavigation(
  deltaX: number,
  deltaY: number,
  thresholdPx: number = 56
): 'next' | 'prev' | 'none' {
  if (Math.abs(deltaX) < thresholdPx) return 'none';
  if (Math.abs(deltaY) > Math.abs(deltaX) * 0.72) return 'none';
  return deltaX < 0 ? 'next' : 'prev';
}
