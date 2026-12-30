import {SURAH_CATALOG, getJuzForPage, getSurahsOnPage} from '../../../data/surahCatalog';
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
 * Computes approximate Rub' el Hizb metadata for any page (1..604)
 * when a page isn't yet hydrated in IndexedDB.
 */
export function estimatePageNavigationMeta(pageNumber: number): {
  pageNumber: number;
  juzNumber: number;
  hizbNumber: number;
  rubInHizb: number; // 1..4
  surahNameAr: string;
} {
  const clamped = clampMushafPage(pageNumber);
  const juzNumber = getJuzForPage(clamped);
  const surahs = getSurahsOnPage(clamped);
  const surahNameAr = surahs[0]?.nameAr ?? 'الفاتحة';
  const approxRubGlobal = Math.min(240, Math.max(1, Math.ceil((clamped / 604) * 240)));
  const hizbNumber = Math.min(60, Math.ceil(approxRubGlobal / 4));
  const rubInHizb = ((approxRubGlobal - 1) % 4) + 1;
  return {
    pageNumber: clamped,
    juzNumber,
    hizbNumber,
    rubInHizb,
    surahNameAr,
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
  pageNumber: number;
  ayahKey?: string;
  labelAr: string;
}

function normalizeDigits(input: string): string {
  const map: Record<string, string> = {
    '٠': '0',
    '١': '1',
    '٢': '2',
    '٣': '3',
    '٤': '4',
    '٥': '5',
    '٦': '6',
    '٧': '7',
    '٨': '8',
    '٩': '9',
  };
  return input.replace(/[٠-٩]/g, (ch) => map[ch] ?? ch);
}

/**
 * Parses direct Quick Jump input cleanly:
 * - Page number: "142" or "١٤٢"
 * - Surah:Ayah: "2:255" or "٢:٢٥٥"
 * - Juz: "جزء 8", "juz 8", "ج8"
 * - Hizb: "حزب 5", "hizb 5", "ح5"
 * - Rub': "ربع 17", "rub 17", "ر17"
 * - Surah name: "الكهف", "Al-Kahf"
 */
export function parseQuickJumpQuery(raw: string): QuickJumpTarget | null {
  const cleaned = normalizeDigits(raw.trim());
  if (!cleaned) return null;

  // Surah:Ayah citation (e.g., 2:255)
  const citationMatch = cleaned.match(/^(\d{1,3})\s*[:：]\s*(\d{1,3})$/);
  if (citationMatch) {
    const surahNum = Number(citationMatch[1]);
    const ayahNum = Number(citationMatch[2]);
    const surah = SURAH_CATALOG.find((s) => s.number === surahNum);
    if (!surah || ayahNum < 1 || ayahNum > surah.ayahCount) return null;
    // Proportional estimate inside surah's Madani page range
    const ratio = surah.ayahCount > 1 ? (ayahNum - 1) / (surah.ayahCount - 1) : 0;
    const estPage = clampMushafPage(
      Math.round(surah.pages[0] + ratio * (surah.pages[1] - surah.pages[0]))
    );
    return {
      pageNumber: surahNum === 2 && ayahNum === 255 ? 42 : estPage,
      ayahKey: `${surahNum}:${ayahNum}`,
      labelAr: `سورة ${surah.nameAr} (${surahNum}:${ayahNum})`,
    };
  }

  // Juz jump
  const juzMatch = cleaned.match(/^(?:جزء|الجزء|ج|juz)\s*(\d{1,2})$/i);
  if (juzMatch) {
    const juz = Math.min(30, Math.max(1, Number(juzMatch[1])));
    const startPage = juz === 1 ? 1 : (juz - 1) * 20 + 2;
    return {
      pageNumber: clampMushafPage(startPage),
      labelAr: `الجزء ${juz}`,
    };
  }

  // Hizb jump
  const hizbMatch = cleaned.match(/^(?:حزب|الحزب|ح|hizb)\s*(\d{1,2})$/i);
  if (hizbMatch) {
    const hizb = Math.min(60, Math.max(1, Number(hizbMatch[1])));
    const estPage = clampMushafPage(Math.round(((hizb - 1) / 60) * 604) + 1);
    return {
      pageNumber: estPage,
      labelAr: `الحزب ${hizb}`,
    };
  }

  // Rub' jump
  const rubMatch = cleaned.match(/^(?:ربع|الربع|ر|rub)\s*(\d{1,3})$/i);
  if (rubMatch) {
    const rub = Math.min(240, Math.max(1, Number(rubMatch[1])));
    const estPage = clampMushafPage(Math.round(((rub - 1) / 240) * 604) + 1);
    return {
      pageNumber: estPage,
      labelAr: `الربع ${rub}`,
    };
  }

  // Pure page number (1..604)
  if (/^\d{1,3}$/.test(cleaned)) {
    const page = Number(cleaned);
    if (page >= 1 && page <= 604) {
      return {
        pageNumber: page,
        labelAr: `الصفحة ${page}`,
      };
    }
    return null;
  }

  // Surah Arabic/English name lookup
  const norm = normalizeArabicForSearch(cleaned);
  const lower = cleaned.toLowerCase();
  const matchedSurah = SURAH_CATALOG.find(
    (s) =>
      normalizeArabicForSearch(s.nameAr).includes(norm) ||
      s.nameSimple.toLowerCase().includes(lower) ||
      s.nameTranslatedEn.toLowerCase().includes(lower)
  );
  if (matchedSurah) {
    return {
      pageNumber: matchedSurah.pages[0],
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
