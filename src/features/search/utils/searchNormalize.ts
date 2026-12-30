import {SURAH_CATALOG} from '../../../data/surahCatalog.ts';

/**
 * Common Uthmanic <-> Imla'ei word spellings mapped to one canonical searchable form.
 * Uses exact per-word Map lookup (JS \b only matches ASCII word chars, not Arabic!).
 */
const UTHMANI_IMLAEI_WORD_MAP: Readonly<Record<string, string>> = {
  الصلوه: 'الصلاه',
  الصلوة: 'الصلاه',
  الصلاه: 'الصلاه',
  الصلاة: 'الصلاه',
  صلوه: 'صلاه',
  صلوة: 'صلاه',
  صلاه: 'صلاه',
  صلاة: 'صلاه',
  الصلوت: 'الصلوات',
  الصلوات: 'الصلوات',
  الزكوه: 'الزكاه',
  الزكوة: 'الزكاه',
  الزكاه: 'الزكاه',
  الزكاة: 'الزكاه',
  زكوه: 'زكاه',
  زكوة: 'زكاه',
  زكاه: 'زكاه',
  زكاة: 'زكاه',
  الحيوه: 'الحياه',
  الحيوة: 'الحياه',
  الحياه: 'الحياه',
  الحياة: 'الحياه',
  حيوه: 'حياه',
  حيوة: 'حياه',
  حياه: 'حياه',
  حياة: 'حياه',
  الربوا: 'الربا',
  الربو: 'الربا',
  الربا: 'الربا',
  السموت: 'السماوات',
  السماوات: 'السماوات',
  السموات: 'السماوات',
  سموت: 'سماوات',
  سماوات: 'سماوات',
  سموات: 'سماوات',
  الرحمن: 'الرحمن',
  الرحمان: 'الرحمن',
  ابرهيم: 'ابراهيم',
  ابراهيم: 'ابراهيم',
  اسمعيل: 'اسماعيل',
  اسماعيل: 'اسماعيل',
  اسحق: 'اسحاق',
  اسحاق: 'اسحاق',
  هرون: 'هارون',
  هارون: 'هارون',
  سليمن: 'سليمان',
  سليمان: 'سليمان',
  ملئكه: 'ملائكه',
  ملائكه: 'ملائكه',
  ملايكه: 'ملائكه',
  المومنون: 'المومنون',
  المؤمنون: 'المومنون',
  المومنين: 'المومنين',
  المؤمنين: 'المومنين',
  الكتب: 'الكتاب',
  الكتاب: 'الكتاب',
  الشيطن: 'الشيطان',
  الشيطان: 'الشيطان',
  الصلحين: 'الصالحين',
  الصالحين: 'الصالحين',
  الظلمين: 'الظالمين',
  الظالمين: 'الظالمين',
  العلمين: 'العالمين',
  العالمين: 'العالمين',
  القيمه: 'القيامه',
  القيامه: 'القيامه',
  اصحب: 'اصحاب',
  اصحاب: 'اصحاب',
  جنات: 'جنات',
  جنت: 'جنات',
  ايت: 'ايات',
  ايات: 'ايات',
  الايت: 'الايات',
  الايات: 'الايات',
};

const ARABIC_INDIC_DIGIT_MAP: Record<string, string> = {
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

/**
 * Converts Eastern Arabic-Indic digits (٠-٩) to ASCII digits (0-9).
 */
export function normalizeDigitsToAscii(input: string): string {
  return input.replace(/[٠-٩]/g, (d) => ARABIC_INDIC_DIGIT_MAP[d] ?? d);
}

/**
 * Deep forgiving Arabic normalization pipeline:
 * 1. Strips all tashkeel, tatweel, superscript dagger alifs, small waqf/sajdah marks.
 * 2. Unifies Hamza forms (أ إ آ ٱ ؤ ئ -> ا) and Alef Maqsura (ى -> ي) and Ta Marbuta (ة -> ه).
 * 3. Maps common Uthmanic <-> Imla'ei spellings per word to one canonical form.
 */
export function normalizeArabicDeep(input: string): string {
  if (!input) return '';
  const stripped = input
    // Strip harakat, superscript alif, Quranic annotation marks, sajdah/waqf marks
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED\u06DD\u06DE\u08D3-\u08FF]/g, '')
    // Strip tatweel / kashida
    .replace(/\u0640/g, '')
    // Unify all Hamza / Alif carriers to bare Alif (أ إ آ ٱ ؤ ئ -> ا)
    .replace(/[\u0622\u0623\u0624\u0625\u0626\u0671]/g, '\u0627')
    // Unify ة -> ه
    .replace(/\u0629/g, '\u0647')
    // Unify ى -> ي
    .replace(/\u0649/g, '\u064A')
    // Remove punctuation except spaces
    .replace(/[،؛؟.,:;()[\]{}«»﴿﴾"'ـ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!stripped) return '';
  return stripped
    .split(' ')
    .map((word) => UTHMANI_IMLAEI_WORD_MAP[word] ?? word)
    .join(' ');
}

export interface SearchShortcutTarget {
  kind: 'ayah' | 'page' | 'juz' | 'surah-ayah';
  labelAr: string;
  pageNumber: number;
  ayahKey?: string;
  surahNumber?: number;
  juzNumber?: number;
}

const JUZ_PAGES: readonly number[] = [
  1, 22, 42, 62, 82, 102, 121, 142, 162, 182,
  201, 222, 242, 262, 282, 302, 322, 342, 362, 382,
  402, 422, 442, 462, 482, 502, 522, 542, 562, 582,
];

/**
 * Recognizes direct navigation shortcuts inside the search bar:
 * - "2:255" or "٢:٢٥٥"
 * - "ص 50" or "صفحة 50"
 * - "جزء 30" or "ج 30"
 * - "الكهف 10" or "سورة الكهف 10"
 */
export function parseSearchShortcut(rawQuery: string): SearchShortcutTarget | null {
  const cleaned = normalizeDigitsToAscii(rawQuery.trim());
  if (!cleaned) return null;

  // 1. Surah:Ayah ("2:255" or "٢:٢٥٥")
  const colonMatch = cleaned.match(/^(\d{1,3})\s*[:：]\s*(\d{1,3})$/);
  if (colonMatch) {
    const surahNum = Number(colonMatch[1]);
    const ayahNum = Number(colonMatch[2]);
    const meta = SURAH_CATALOG.find((s) => s.number === surahNum);
    if (meta && ayahNum >= 1 && ayahNum <= meta.ayahCount) {
      const approxPage =
        meta.pages[0] +
        Math.floor(((ayahNum - 1) / Math.max(1, meta.ayahCount)) * (meta.pages[1] - meta.pages[0]));
      return {
        kind: 'ayah',
        labelAr: `الانتقال إلى سورة ${meta.nameAr} — الآية ${ayahNum}`,
        pageNumber: Math.min(604, Math.max(1, approxPage)),
        ayahKey: `${surahNum}:${ayahNum}`,
        surahNumber: surahNum,
      };
    }
  }

  // 2. Page ("ص 50", "صفحة 50", "صفحه 50")
  const pageMatch = cleaned.match(/^(?:ص|صفحة|صفحه|page|p)\s*(\d{1,3})$/i);
  if (pageMatch) {
    const pg = Number(pageMatch[1]);
    if (pg >= 1 && pg <= 604) {
      return {
        kind: 'page',
        labelAr: `الانتقال إلى الصفحة ${pg}`,
        pageNumber: pg,
      };
    }
  }

  // 3. Juz ("جزء 30", "الجزء 30", "ج 30")
  const juzMatch = cleaned.match(/^(?:جزء|الجزء|ج|juz)\s*(\d{1,2})$/i);
  if (juzMatch) {
    const juz = Number(juzMatch[1]);
    if (juz >= 1 && juz <= 30) {
      return {
        kind: 'juz',
        labelAr: `الانتقال إلى الجزء ${juz}`,
        pageNumber: JUZ_PAGES[juz - 1] ?? 1,
        juzNumber: juz,
      };
    }
  }

  // 4. Surah name + Ayah ("الكهف 10", "سورة الكهف 10")
  const surahAyahMatch = cleaned.match(/^(?:سورة\s+|سوره\s+)?(.+?)\s+(\d{1,3})$/);
  if (surahAyahMatch) {
    const nameQuery = normalizeArabicDeep(surahAyahMatch[1]);
    const ayahNum = Number(surahAyahMatch[2]);
    if (nameQuery.length >= 2) {
      const meta = SURAH_CATALOG.find(
        (s) =>
          normalizeArabicDeep(s.nameAr) === nameQuery ||
          normalizeArabicDeep(s.nameAr).replace(/^ال/, '') === nameQuery.replace(/^ال/, '')
      );
      if (meta && ayahNum >= 1 && ayahNum <= meta.ayahCount) {
        const approxPage =
          meta.pages[0] +
          Math.floor(((ayahNum - 1) / Math.max(1, meta.ayahCount)) * (meta.pages[1] - meta.pages[0]));
        return {
          kind: 'surah-ayah',
          labelAr: `سورة ${meta.nameAr} — الآية ${ayahNum}`,
          pageNumber: Math.min(604, Math.max(1, approxPage)),
          ayahKey: `${meta.number}:${ayahNum}`,
          surahNumber: meta.number,
        };
      }
    }
  }

  return null;
}

export interface HighlightSegment {
  text: string;
  matched: boolean;
}

/**
 * Splits display Uthmani text into words while highlighting words matching the normalized query.
 */
export function buildHighlightedSegments(textUthmani: string, query: string): HighlightSegment[] {
  const normQuery = normalizeArabicDeep(query);
  if (!normQuery) {
    return [{text: textUthmani, matched: false}];
  }
  const queryTerms = normQuery.split(' ').filter((t) => t.length >= 2);
  if (queryTerms.length === 0) {
    return [{text: textUthmani, matched: false}];
  }

  const words = textUthmani.split(/\s+/).filter(Boolean);
  return words.map((word) => {
    const normWord = normalizeArabicDeep(word);
    const matched = queryTerms.some(
      (term) =>
        normWord === term ||
        normWord.includes(term) ||
        normWord.replace(/^ال/, '').includes(term.replace(/^ال/, ''))
    );
    return {text: word, matched};
  });
}

export interface SearchableDoc {
  ayahKey: string;
  surahNumber: number;
  ayahNumber: number;
  pageNumber: number;
  juzNumber: number;
  textUthmani: string;
  textNormalizedDeep: string;
}

export interface SearchFilterOptions {
  query: string;
  surahNumber?: number | null;
  juzNumber?: number | null;
  limit?: number;
}

export interface ScoredSearchHit {
  doc: SearchableDoc;
  score: number;
}

/**
 * Pure scoring engine executed inside the Web Worker (or fallback in tests/SSR).
 */
export function runForgivingSearch(
  docs: readonly SearchableDoc[],
  options: SearchFilterOptions
): ScoredSearchHit[] {
  const normQuery = normalizeArabicDeep(options.query);
  if (normQuery.length < 2) return [];
  const terms = normQuery.split(' ').filter((t) => t.length >= 1);
  const limit = options.limit ?? 40;

  const hits: ScoredSearchHit[] = [];
  for (const doc of docs) {
    if (options.surahNumber && doc.surahNumber !== options.surahNumber) continue;
    if (options.juzNumber && doc.juzNumber !== options.juzNumber) continue;

    const text = doc.textNormalizedDeep;
    let score = 0;

    if (text.includes(normQuery)) {
      score += 100;
      if (text.startsWith(normQuery)) score += 20;
    } else {
      let matchedCount = 0;
      for (const term of terms) {
        const bareTerm = term.replace(/^ال/, '');
        if (text.includes(term)) {
          matchedCount += 1;
          score += 25;
        } else if (bareTerm.length >= 2 && text.includes(bareTerm)) {
          matchedCount += 1;
          score += 15;
        }
      }
      if (matchedCount === 0 || (terms.length > 1 && matchedCount < terms.length)) {
        continue;
      }
    }

    hits.push({doc, score});
  }

  hits.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (a.doc.surahNumber !== b.doc.surahNumber) return a.doc.surahNumber - b.doc.surahNumber;
    return a.doc.ayahNumber - b.doc.ayahNumber;
  });

  return hits.slice(0, limit);
}
