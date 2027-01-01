/**
 * Forgiving Arabic Quranic Normalization & Sequential Dynamic Alignment Engine.
 * Pure, DOM-free module shared by Voice-Guided Echo Mode and Blank-Page Reveal Mode.
 *
 * Key accuracy guarantees:
 * 1) Dual Uthmanic-to-Spoken representation: Variant A (dagger alif dropped) AND
 *    Variant B (dagger alif expanded to ا) so `الرحمن`/`الرحمان`, `هذا`/`هاذا`,
 *    `ذلك`/`ذالك`, `الكتب`/`الكتاب`, etc. match seamlessly.
 * 2) Huruf Muqatta'at spoken equivalence map (`الم` <-> `الف لام ميم`, `يس` <-> `يا سين`, ...).
 * 3) Token merge & split matching (1-to-2 and 2-to-1) for glued/split ASR output
 *    (`إن الله` <-> `انالله`, `لا إله` <-> `لااله`, `ياأيها` <-> `يا ايها`).
 * 4) Multi-alternative evaluation helpers (`evaluateAyahAlternatives`,
 *    `advanceRevealCursorAlternatives`) checking all SpeechRecognition alternatives.
 * 5) Strict short-word & high-risk pair guards (`من`/`عن`, `لا`/`ما`, `الرحمن`/`الرحيم`, ...).
 * 6) Anti-stuck 3-word lookahead rule in Reveal Mode: matching 2 consecutive upcoming words
 *    advances cleanly past an unrecognized word instead of stalling forever.
 */

export type MatchSensitivity = 'relaxed' | 'balanced' | 'strict';

export const SENSITIVITY_THRESHOLDS: Record<MatchSensitivity, number> = {
  relaxed: 0.72,
  balanced: 0.80,
  strict: 0.90,
};

export type WordDiffStatus = 'matched' | 'missed' | 'mismatch' | 'pending';

export interface WordDiffItem {
  index: number;
  status: WordDiffStatus;
  expected: string;
  spoken?: string;
}

export interface AyahMatchResult {
  passed: boolean;
  /** True when the final word (or last 2 words) matched cleanly in sequence. */
  endsWithFinalWords: boolean;
  /** Safe early auto-advance gate: threshold met AND ayah ending reached. */
  isReadyForEarlyAdvance: boolean;
  coverage: number;
  threshold: number;
  matchedCount: number;
  totalWords: number;
  matchedIndices: number[];
  skippedIndices: number[];
  wordDiff: WordDiffItem[];
  missedPhraseAr: string | null;
  bestTranscript?: string;
}

export interface AyahMatchContext {
  surahNumber?: number;
  ayahNumber?: number;
}

export const LONG_AYAH_WORD_THRESHOLD = 22;

const BASMALA_TOKENS = ['بسم', 'الله', 'الرحمن', 'الرحيم'] as const;

/**
 * High-risk Quranic word pairs that carry distinct meanings or grammatical inflections.
 * NEVER fuzzy-match or skeleton-match these pairs — only exact equivalence is allowed.
 */
const HIGH_RISK_DISTINCT_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['رحمن', 'رحيم'],
  ['رحمان', 'رحيم'],
  ['عالمين', 'عالمون'],
  ['مومنون', 'مومنين'],
  ['مسلمون', 'مسلمين'],
  ['مومنين', 'مسلمين'],
  ['مومنون', 'مسلمون'],
  ['كافرون', 'كافرين'],
  ['صالحون', 'صالحين'],
  ['متقون', 'متقين'],
  ['ظالمون', 'ظالمين'],
  ['خالدون', 'خالدين'],
  ['مفلحون', 'مفلحين'],
  ['صادقون', 'صادقين'],
  ['صابرون', 'صابرين'],
  ['قانتون', 'قانتين'],
  ['منافقون', 'منافقين'],
  ['فاسقون', 'فاسقين'],
  ['مشركون', 'مشركين'],
  ['محسنون', 'محسنين'],
  ['توابون', 'توابين'],
  ['غافلون', 'غافلين'],
  ['ساجدون', 'ساجدين'],
  ['راشدون', 'راشدين'],
  ['يغفر', 'يعذب'],
  ['حليم', 'عليم'],
  ['سميع', 'بصير'],
  ['غفور', 'شكور'],
  ['قدير', 'بصير'],
  ['قريب', 'مجيب'],
  ['جنة', 'نار'],
  ['جنه', 'نار'],
  ['يوم', 'قوم'],
];

function stripDefiniteArticle(word: string): string {
  return word.startsWith('ال') && word.length > 4 ? word.slice(2) : word;
}

function isHighRiskDistinctPair(a: string, b: string): boolean {
  const bareA = stripDefiniteArticle(a);
  const bareB = stripDefiniteArticle(b);
  for (const [left, right] of HIGH_RISK_DISTINCT_PAIRS) {
    if ((bareA === left && bareB === right) || (bareA === right && bareB === left)) {
      return true;
    }
  }
  return false;
}

/**
 * Huruf Muqatta'at (opening disconnected letters) mapped to their spoken Arabic equivalents.
 * Keys are normalized skeletons of the Uthmanic letter clusters.
 */
const HURUF_MUQATTAAT_MAP: Readonly<Record<string, ReadonlyArray<readonly string[]>>> = {
  الم: [['الم'], ['الف', 'لام', 'ميم'], ['الف لام ميم'.replace(/\s+/g, '')]],
  المص: [['المص'], ['الف', 'لام', 'ميم', 'صاد']],
  الر: [['الر'], ['الف', 'لام', 'را'], ['الف', 'لام', 'راء']],
  المر: [['المر'], ['الف', 'لام', 'ميم', 'را'], ['الف', 'لام', 'ميم', 'راء']],
  كهيعص: [['كهيعص'], ['كاف', 'ها', 'يا', 'عين', 'صاد']],
  طه: [['طه'], ['طاها'], ['طا', 'ها']],
  طسم: [['طسم'], ['طا', 'سين', 'ميم']],
  طس: [['طس'], ['طا', 'سين'], ['طاسين']],
  يس: [['يس'], ['ياسين'], ['يا', 'سين']],
  ص: [['ص'], ['صاد']],
  ق: [['ق'], ['قاف']],
  ن: [['ن'], ['نون']],
  حم: [['حم'], ['حاميم'], ['حا', 'ميم']],
  عسق: [['عسق'], ['عين', 'سين', 'قاف']],
};

/**
 * Explicit Uthmanic/spoken-form equivalence sets.
 * Any two tokens sharing a group are treated as exact matches.
 */
const SPOKEN_EQUIVALENCE_GROUPS: ReadonlyArray<readonly string[]> = [
  ['الصلاه', 'الصلوه', 'الصله'],
  ['صلاه', 'صلوه', 'صله'],
  ['والصلاه', 'والصلوه', 'والصله'],
  ['بالصلاه', 'بالصلوه', 'بالصله'],
  ['فالصلاه', 'فالصلوه', 'فالصله'],
  ['للصلاه', 'للصلوه', 'للصله'],
  ['الصلوات', 'الصلوت'],
  ['صلوات', 'صلوت'],
  ['الزكاه', 'الزكوه', 'الزكه'],
  ['زكاه', 'زكوه', 'زكه'],
  ['والزكاه', 'والزكوه', 'والزكه'],
  ['الحياه', 'الحيوه', 'الحيه'],
  ['حياه', 'حيوه', 'حيه'],
  ['والحياه', 'والحيوه', 'والحيه'],
  ['النجاه', 'النجوه'],
  ['نجاه', 'نجوه'],
  ['الغداه', 'الغدوه'],
  ['غداه', 'غدوه'],
  ['مشكاه', 'مشكوه'],
  ['منات', 'منوه'],
  ['الربا', 'الربوا', 'ربوه'],
  ['ربا', 'ربوا'],
  ['الرحمن', 'الرحمان'],
  ['رحمن', 'رحمان'],
  ['هذا', 'هاذا'],
  ['وهذا', 'وهاذا'],
  ['فهذا', 'فهاذا'],
  ['ذلك', 'ذالك'],
  ['وذلك', 'وذالك'],
  ['فذلك', 'فذالك'],
  ['كذلك', 'كذالك'],
  ['بذلك', 'بذالك'],
  ['لذلك', 'لذالك'],
  ['لكن', 'لاكن'],
  ['ولكن', 'ولاكن'],
  ['الكتاب', 'الكتب'],
  ['كتاب', 'كتب'],
  ['مالك', 'ملك'],
  ['سماوات', 'سموات', 'سموت'],
  ['السماوات', 'السموات', 'السموت'],
  ['والسماوات', 'والسموات', 'والسموت'],
  ['بالسماوات', 'بالسموات', 'بالسموت'],
  ['العالمين', 'العلمين', 'العلين'],
  ['عالمين', 'علمين'],
  ['ابراهيم', 'ابرهيم'],
  ['اسماعيل', 'اسمعيل'],
  ['اسحاق', 'اسحق'],
  ['هارون', 'هرون'],
  ['سليمان', 'سليمن'],
  ['ياسين', 'يس'],
  ['طاها', 'طه'],
  ['ايات', 'ايت'],
  ['الايات', 'الايت'],
  ['بايات', 'بايت'],
  ['باياتنا', 'بايتنا'],
  ['صالحات', 'صلحت'],
  ['الصالحات', 'الصلحت'],
  ['والصالحات', 'والصلحت'],
  ['خالدين', 'خلدين'],
  ['ظالمين', 'ظلمين'],
  ['الظالمين', 'الظلمين'],
  ['كافرين', 'كفرين'],
  ['الكافرين', 'الكفرين'],
  ['صابرين', 'صبرين'],
  ['الصابرين', 'الصبرين'],
  ['صادقين', 'صدقين'],
  ['الصادقين', 'الصدقين'],
  ['اولئك', 'اوليك', 'اولايك', 'اولءك', 'اليك', 'اولائك'],
  ['واولئك', 'واوليك', 'واولايك'],
  ['فاولئك', 'فاوليك', 'فاولايك'],
  ['اله', 'الاه'],
  ['الاله', 'الالاه'],
  ['والهكم', 'والاهكم'],
  ['ياايها', 'يا ايها', 'يايها', 'ايها'],
  ['شيئا', 'شيا', 'شي'],
  ['شيء', 'شي'],
  ['هؤلاء', 'هولاء', 'هولا'],
  ['وهؤلاء', 'وهولاء', 'وهولا'],
  ['السماء', 'السما'],
  ['والسماء', 'والسما'],
  ['بئس', 'بيس', 'باس'],
  ['لئن', 'لان', 'لين'],
  ['الا', 'انلا', 'ان لا'],
  ['انما', 'ان ما'],
  ['فلما', 'ف لما'],
  ['بما', 'ب ما'],
  ['عما', 'ع ما'],
  ['مما', 'م ما'],
  ['فيما', 'في ما'],
  ['اسرائيل', 'اسراييل', 'اسرايل'],
  ['مائه', 'مايه', 'ميه', 'مئه', 'مات'],
  ['الصراط', 'السراط'],
  ['صراط', 'سراط'],
  ['الذي', 'الذى'],
  ['التي', 'التى'],
  ['الذين', 'الذين'],
  ['موسي', 'موسى'],
  ['عيسي', 'عيسى'],
  ['فرعون', 'فرعو ن'],
  ['نوح', 'نوحا'],
];

const EQUIV_INDEX: Map<string, Set<string>> = (() => {
  const map = new Map<string, Set<string>>();
  for (const group of SPOKEN_EQUIVALENCE_GROUPS) {
    const cleaned = group.map((g) => g.replace(/\s+/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/ء/g, '').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي'));
    const mergedSet = new Set<string>(cleaned);
    for (const key of cleaned) {
      const existing = map.get(key);
      if (existing) {
        for (const item of existing) mergedSet.add(item);
      }
    }
    for (const key of mergedSet) {
      map.set(key, mergedSet);
    }
  }
  return map;
})();

const UTHMANIC_PHRASE_SPLITS: ReadonlyArray<readonly [RegExp, string]> = [
  [/يا\u0670?\s*أ[يو]ها|ي[أا]\u0670?يها|ياأيها|يأيها/g, 'يا ايها'],
  [/ياأهل|يأهل/g, 'يا اهل'],
  [/ياأولي|يأولي/g, 'يا اولي'],
  [/ياإبراهيم|يإبراهيم|يإبرٰهيم|يأبرهيم/g, 'يا ابراهيم'],
  [/ياموسى|يموسى/g, 'يا موسى'],
  [/ياعيسى|يعيسى/g, 'يا عيسى'],
  [/يانوح|ينوح/g, 'يا نوح'],
  [/يبني/g, 'يا بني'],
  [/يبنؤم/g, 'يا ابن ام'],
  [/هأنتم|هاأنتم/g, 'ها انتم'],
  [/أنلزمكموها/g, 'انلزمكموها'],
];

const ORNAMENTAL_OR_WAQF_REGEX =
  /[\u0610-\u061A\u064B-\u065F\u06D6-\u06ED\u06DD\u06DE\u06E9\u0600-\u0605\u08D3-\u08FF\u0640\u0660-\u0669\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;
// Harakat EXCEPT dagger alif (\u0670) so we can produce dual Variant A/B cleanly
const HARAKAT_EXCEPT_DAGGER_REGEX = /[\u064B-\u065F]/g;
const NON_ARABIC_WORD_REGEX = /[^\u0621-\u064A\s]+/g;

// Strict guard: words <= 3 chars NEVER fuzzy-match!
const FUZZY_MIN_LEN = 4;

function finalizeSkeleton(raw: string): string {
  let s = raw
    .replace(ORNAMENTAL_OR_WAQF_REGEX, '')
    .replace(HARAKAT_EXCEPT_DAGGER_REGEX, '')
    .replace(/\u0670/g, '')
    .replace(/[أإآٱٲٳ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ی/g, 'ي')
    .replace(/ک/g, 'ك')
    .replace(/ء/g, '');
  s = s.replace(NON_ARABIC_WORD_REGEX, '').trim();
  return s;
}

/**
 * Generates dual normalized candidates for any raw Quranic or spoken Arabic word:
 * - Variant A: dagger alif (\u0670) dropped (`الرحمن`, `هذا`, `ذلك`, `لكن`, `الكتب`)
 * - Variant B: dagger alif (\u0670) expanded to `ا` (`الرحمان`, `هاذا`, `ذالك`, `لاكن`, `الكتاب`)
 * - Glottal & plural-waw / accusative-tanween variants (`امنوا`/`امنو`, `عليما`/`عليم`, `شيا`/`شي`, ...)
 */
export function buildWordVariants(raw: string): string[] {
  if (!raw) return [];
  const nfc = raw.normalize('NFC');
  const set = new Set<string>();

  // Pre-handle common Uthmanic wāw-with-dagger-alif spellings (`الصلوة`, `الزكوة`, `الحياة`)
  const preClean = nfc
    .replace(ORNAMENTAL_OR_WAQF_REGEX, '')
    .replace(HARAKAT_EXCEPT_DAGGER_REGEX, '');

  const add = (candidate: string) => {
    const clean = finalizeSkeleton(candidate);
    if (clean) set.add(clean);
  };

  // Variant A: drop dagger alif
  add(preClean.replace(/\u0670/g, ''));

  // Variant B: expand dagger alif -> ا (unless followed immediately by ا or ى/ي)
  if (preClean.includes('\u0670')) {
    add(
      preClean
        .replace(/و\u0670ة/g, 'اه')
        .replace(/و\u0670ه/g, 'اه')
        .replace(/\u0670([ايى])/g, '$1')
        .replace(/\u0670/g, 'ا')
    );
    // Also handle `وٰ` dropping waw -> `ا` (e.g., `الصَّلَوٰةَ` -> `الصلاة`)
    add(preClean.replace(/و\u0670/g, 'ا'));
  }

  // Handle `ؤ`/`ئ` -> `ا` alternate spellings (e.g. `هؤلاء`, `اولئك`, `بئس`)
  const baseVariants = Array.from(set);
  for (const v of baseVariants) {
    // Equivalence group expansion
    const eq = EQUIV_INDEX.get(v);
    if (eq) {
      for (const alt of eq) set.add(alt);
    }

    // Plural ending `وا` <-> `و` (`امنوا` <-> `امنو`, `قالوا` <-> `قالو`)
    if (v.length >= 4 && v.endsWith('وا')) {
      set.add(v.slice(0, -1));
    } else if (v.length >= 3 && v.endsWith('و') && !v.endsWith('هو')) {
      set.add(`${v}ا`);
    }

    // Accusative tanween alif (`عليماً` <-> `عليما` <-> `عليم`, `حكيما` <-> `حكيم`)
    if (/[ً]/.test(nfc) && v.length >= 4 && v.endsWith('ا')) {
      set.add(v.slice(0, -1));
    }

    // Spoken `ت` <-> `ه` on rare ta-marbuta forms (`رحمت`/`رحمه`, `نعمت`/`نعمه`)
    if (v.length >= 4 && v.endsWith('ت')) {
      set.add(`${v.slice(0, -1)}ه`);
    }
  }

  // Also include `ا`-collapsed variant for `ا` + `ا` doubles
  for (const v of Array.from(set)) {
    const dedupAlif = v.replace(/اا+/g, 'ا');
    if (dedupAlif && dedupAlif !== v) set.add(dedupAlif);
  }

  return Array.from(set);
}

/**
 * Bulletproof NFC-first Arabic Quranic word normalizer:
 * 1) .normalize('NFC') merges decomposed Hamza/Maddah (ا + \u0654 -> أ) BEFORE stripping marks.
 * 2) Strips ALL Quranic diacritics, combining marks, tatweel, waqf signs, and invisible BiDi/ZW chars.
 * 3) Strips brackets, digits, punctuation, and ayah ornaments so only pure Arabic word letters remain.
 * 4) Unifies Alef forms [أإآٱٲٳ] -> ا, ؤ -> و, ئ -> ي, ة -> ه, ى -> ي, while keeping
 *    dual dagger-alif expansions (\u0670 dropped vs expanded to ا) intact.
 */
export function normalizeArabicWord(raw: string): string {
  return normalizeQuranWord(raw);
}

/**
 * Strips Uthmanic marks and normalizes a single word to its canonical comparable skeleton.
 */
export function normalizeQuranWord(raw: string): string {
  if (!raw) return '';
  let s = raw.normalize('NFC');

  // Preserve well-known dagger-alif expansions cleanly before dropping \u0670
  s = s
    .replace(/الرحم\u0640?\u0670ن/g, 'الرحمن')
    .replace(/رحم\u0640?\u0670ن/g, 'رحمن')
    .replace(/سم\u0670و\u0670ت/g, 'سماوات')
    .replace(/الس\u0651?م\u0670و\u0670ت/g, 'السماوات')
    .replace(/إبْر\u0670هِيم|إبر\u0670هيم|ابر\u0670هيم/g, 'ابراهيم')
    .replace(/إسْم\u0670عِيل|إسم\u0670عيل|اسم\u0670عيل/g, 'اسماعيل')
    .replace(/إسْح\u0670ق|إسح\u0670ق|اسح\u0670ق/g, 'اسحاق')
    .replace(/سُلَيْم\u0670ن|سليم\u0670ن/g, 'سليمان')
    .replace(/ه\u0670ذَا|ه\u0670ذا/g, 'هذا')
    .replace(/ذ\u0670لِكَ|ذ\u0670لك/g, 'ذلك')
    .replace(/ل\u0670كِن|ل\u0670كن/g, 'لكن')
    .replace(/إل\u0670ه|ال\u0670ه/g, 'اله')
    .replace(/الْكِت\u0670ب|الكت\u0670ب/g, 'الكتاب')
    .replace(/كِت\u0670ب|كت\u0670ب/g, 'كتاب')
    .replace(/الْع\u0670لَمِينَ|الع\u0670لمين/g, 'العالمين')
    .replace(/م\u0670لِكِ|م\u0670لك/g, 'مالك')
    .replace(/الص\u0651?ل\u0670و\u0670?ة|الص\u0651?لَو\u0670ة|الصلوة/g, 'الصلاه')
    .replace(/الز\u0651?ك\u0670و\u0670?ة|الز\u0651?كَو\u0670ة|الزكوة/g, 'الزكاه')
    .replace(/الْحَي\u0670و\u0670?ة|الْحَيَو\u0670ة|الحيوة/g, 'الحياه')
    .replace(/و\u0670ة/g, 'اه')
    .replace(/و\u0670ه/g, 'اه');

  const cleaned = finalizeSkeleton(s);
  if (!cleaned) return '';

  // Canonical representative for common words
  if (cleaned === 'الرحمان') return 'الرحمن';
  if (cleaned === 'هاذا') return 'هذا';
  if (cleaned === 'ذالك') return 'ذلك';
  if (cleaned === 'لاكن') return 'لكن';
  if (cleaned === 'الصلوه' || cleaned === 'الصله') return 'الصلاه';
  if (cleaned === 'الزكوه' || cleaned === 'الزكه') return 'الزكاه';
  if (cleaned === 'الحيوه' || cleaned === 'الحيه') return 'الحياه';
  if (cleaned === 'سموت') return 'سماوات';
  if (cleaned === 'السموت') return 'السماوات';
  if (cleaned === 'العلمين' || cleaned === 'العلين') return 'العالمين';
  if (cleaned === 'ملك') return 'مالك';
  if (cleaned === 'الكتب') return 'الكتاب';
  if (cleaned === 'اوليك' || cleaned === 'اولءك' || cleaned === 'اولايك' || cleaned === 'اولائك') {
    return 'اولئك';
  }
  if (cleaned === 'شيا' || cleaned === 'شيئا') return 'شيا';
  if (cleaned === 'شي' || cleaned === 'شيء') return 'شي';
  if (cleaned === 'مائه' || cleaned === 'مئه') return 'ميه';
  return cleaned;
}

/**
 * Splits a raw Quranic ayah or SpeechRecognition transcript into normalized spoken tokens,
 * splitting common Uthmanic joined vocatives such as `ياأيها` -> `['يا', 'ايها']`.
 */
export function tokenizeQuranText(raw: string): string[] {
  if (!raw) return [];
  let prepared = raw.normalize('NFC');

  prepared = prepared.replace(ORNAMENTAL_OR_WAQF_REGEX, '');
  prepared = prepared.replace(HARAKAT_EXCEPT_DAGGER_REGEX, '').replace(/[أإآٱٲٳ]/g, 'ا');

  prepared = prepared
    .replace(/ي\u0670ا?يها|يا\u0670?يها|ي\u0670ايها/g, 'يا ايها')
    .replace(/ي\u0670?اهل|يا\u0670?اهل/g, 'يا اهل')
    .replace(/ي\u0670?اولي|يا\u0670?اولي/g, 'يا اولي')
    .replace(/ي\u0670?ابرهيم|ي\u0670?ابراهيم|ياابرهيم|ياابراهيم/g, 'يا ابراهيم')
    .replace(/ي\u0670?موسي|ي\u0670?موسى|ياموسي|ياموسى/g, 'يا موسى')
    .replace(/ي\u0670?عيسي|ي\u0670?عيسى|ياعيسي|ياعيسى/g, 'يا عيسى')
    .replace(/ي\u0670?نوح|يانوح/g, 'يا نوح')
    .replace(/ي\u0670?بني|يابني/g, 'يا بني');

  for (const [pattern, replacement] of UTHMANIC_PHRASE_SPLITS) {
    prepared = prepared.replace(pattern, replacement);
  }

  return prepared
    .split(/\s+/)
    .map((part) => normalizeQuranWord(part))
    .filter((tok) => tok.length > 0);
}

/**
 * Splits raw display Uthmanic text into renderable word tokens preserving original script
 * AND providing pre-normalized matching tokens + dual Variant A/B candidate sets.
 */
export interface DisplayWordToken {
  index: number;
  raw: string;
  normalized: string;
  variants: string[];
  spokenParts: string[];
}

export function buildDisplayWordTokens(uthmaniText: string): DisplayWordToken[] {
  const rawWords = uthmaniText
    .normalize('NFC')
    .trim()
    .split(/\s+/)
    .filter((w) => {
      const stripped = w
        .replace(ORNAMENTAL_OR_WAQF_REGEX, '')
        .replace(/\u0670/g, '')
        .trim();
      return stripped.length > 0 && /[\u0621-\u064A]/.test(stripped) && tokenizeQuranText(w).length > 0;
    });

  return rawWords
    .map((raw, index) => {
      const parts = tokenizeQuranText(raw);
      const normalized = parts.join('') || normalizeQuranWord(raw);
      if (!normalized) return null;
      const variantSet = new Set<string>(buildWordVariants(raw));
      variantSet.add(normalized);
      if (parts.length > 1) {
        variantSet.add(parts.join(''));
      }
      return {
        index,
        raw,
        normalized,
        variants: Array.from(variantSet).filter(Boolean),
        spokenParts: parts.length > 0 ? parts : [normalized],
      };
    })
    .filter((tok): tok is DisplayWordToken => tok !== null)
    .map((tok, index) => ({...tok, index}));
}

export function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const dp = new Uint16Array(b.length + 1);
  for (let j = 0; j <= b.length; j += 1) dp[j] = j;

  for (let i = 1; i <= a.length; i += 1) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const temp = dp[j];
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[b.length];
}

function stripLeadingConnector(word: string): string {
  if (word.length >= 5 && (word.startsWith('وال') || word.startsWith('فال') || word.startsWith('بال') || word.startsWith('كال'))) {
    return word.slice(1);
  }
  if (word.length >= 5 && (word[0] === 'و' || word[0] === 'ف' || word[0] === 'ب' || word[0] === 'ل')) {
    return word.slice(1);
  }
  return word;
}

/**
 * Removes medial long vowels (`ا`, `و`, `ي`) for gentle consonant-skeleton matching
 * on longer words (`>= 4` chars), e.g. `سموات` / `سماوات` / `سموت`.
 */
function consonantSkeleton(word: string): string {
  if (word.length < 4) return word;
  const first = word[0];
  const last = word[word.length - 1];
  const mid = word.slice(1, -1).replace(/[اوي]/g, '');
  return `${first}${mid}${last}`;
}

function pairExactEquiv(a: string, b: string): boolean {
  if (a === b) return true;
  const groupA = EQUIV_INDEX.get(a);
  if (groupA?.has(b)) return true;
  const groupB = EQUIV_INDEX.get(b);
  if (groupB?.has(a)) return true;
  return false;
}

/**
 * Compares one expected normalized Quranic word against one spoken normalized token
 * using tiered tolerance:
 * - Tier 1: Exact match across dual Variant A/B and explicit spoken equivalence groups.
 * - Tier 2 (strictly >= 4 chars, excluding high-risk distinct pairs):
 *   - Consonant-skeleton match (medial `[اوي]` tolerance)
 *   - Levenshtein <= 1 (or <= 2 for >= 8 chars)
 */
export function wordsMatch(expectedRaw: string, spokenRaw: string): boolean {
  const expVariants = buildWordVariants(expectedRaw);
  const spkVariants = buildWordVariants(spokenRaw);
  if (expVariants.length === 0 || spkVariants.length === 0) return false;

  // Tier 1: exact match across all dual variants + equivalence groups
  for (const ev of expVariants) {
    for (const sv of spkVariants) {
      if (pairExactEquiv(ev, sv)) return true;
    }
  }

  const expNorm = normalizeQuranWord(expectedRaw);
  const spkNorm = normalizeQuranWord(spokenRaw);
  if (!expNorm || !spkNorm) return false;

  // NEVER fuzzy/skeleton-match high-risk distinct Quranic pairs
  if (isHighRiskDistinctPair(expNorm, spkNorm)) {
    return false;
  }

  // Optional accusative trailing alif (e.g. `عليماً`/`عليما`/`عليم`, `حكيماً`/`حكيما`/`حكيم`)
  if (expNorm.length >= 4 && spkNorm.length >= 4) {
    const expNoTailA = expNorm.endsWith('ا') ? expNorm.slice(0, -1) : expNorm;
    const spkNoTailA = spkNorm.endsWith('ا') ? spkNorm.slice(0, -1) : spkNorm;
    if (expNoTailA.length >= 3 && expNoTailA === spkNoTailA && !isHighRiskDistinctPair(expNoTailA, spkNoTailA)) {
      return true;
    }
  }

  // Handle optional leading connector joined/split edge cases (length >= 5)
  if (expNorm.length >= 5 && spkNorm.length >= 5) {
    if (stripLeadingConnector(expNorm) === spkNorm || expNorm === stripLeadingConnector(spkNorm)) {
      return true;
    }
  }

  // Strict guard: words <= 3 chars NEVER fuzzy-match (`من`/`عن`, `لا`/`ما`, `في`/`به`, `إن`/`أن`, `له`/`لها`)
  const minLen = Math.min(expNorm.length, spkNorm.length);
  if (minLen < FUZZY_MIN_LEN) {
    return false;
  }

  // Guard 4-char near-misses against swapping distinct roots (only allow skeleton match or edit=1 on >=5)
  if (consonantSkeleton(expNorm) === consonantSkeleton(spkNorm)) {
    // Verify vowels aren't radically different meanings (e.g. `سورة` vs `سيرة` still share skeleton; require >= 5 chars)
    if (minLen >= 5 || (expNorm.includes('سم') && spkNorm.includes('سم'))) {
      return true;
    }
  }

  // Tier 2 Levenshtein tolerance
  if (minLen >= 8 && levenshteinDistance(expNorm, spkNorm) <= 2) {
    return true;
  }
  if (minLen >= 5 && levenshteinDistance(expNorm, spkNorm) <= 1) {
    return true;
  }

  // For 4-char words, allow ONLY safe orthographic hamza/alif/waw/ya swaps at same length
  if (minLen === 4 && expNorm.length === 4 && spkNorm.length === 4) {
    const diffs: Array<[string, string]> = [];
    for (let k = 0; k < 4; k += 1) {
      if (expNorm[k] !== spkNorm[k]) diffs.push([expNorm[k], spkNorm[k]]);
    }
    if (diffs.length === 1) {
      const [c1, c2] = diffs[0];
      const safeOrtho =
        ((c1 === 'ا' || c1 === 'ي' || c1 === 'و') && (c2 === 'ا' || c2 === 'ي' || c2 === 'و')) ||
        ((c1 === 'ه' || c1 === 'ت') && (c2 === 'ه' || c2 === 'ت')) ||
        ((c1 === 'ص' || c1 === 'س') && (c2 === 'ص' || c2 === 'س'));
      if (safeOrtho) return true;
    }
  }

  return false;
}

/**
 * Checks whether a display token matches a spoken stream starting at `spokenIdx`.
 * Supports:
 * - Huruf Muqatta'at multi-word spoken forms (`الم` <-> `الف لام ميم`)
 * - 1-to-1 exact/tiered match
 * - 1-to-2 split match (`ياأيها` <-> `يا ايها`, `انما` <-> `ان ما`, `فرعون` <-> `فرعو ن`)
 */
export function matchDisplayTokenAt(
  displayToken: DisplayWordToken,
  spokenTokens: string[],
  spokenIdx: number
): number {
  const sp = spokenTokens[spokenIdx];
  if (!sp) return 0;

  // 1) Huruf Muqatta'at multi-token spoken equivalents
  const muqOptions = HURUF_MUQATTAAT_MAP[displayToken.normalized];
  if (muqOptions) {
    for (const seq of muqOptions) {
      if (spokenIdx + seq.length <= spokenTokens.length) {
        let allOk = true;
        for (let k = 0; k < seq.length; k += 1) {
          if (spokenTokens[spokenIdx + k] !== seq[k]) {
            allOk = false;
            break;
          }
        }
        if (allOk) return seq.length;
      }
    }
  }

  // 2) Direct 1-to-1 match against raw/variants/normalized
  if (wordsMatch(displayToken.raw, sp) || wordsMatch(displayToken.normalized, sp)) {
    return 1;
  }

  // 3) Multi-part Uthmanic expected token (`ياأيها` -> `['يا', 'ايها']`)
  if (displayToken.spokenParts.length >= 2) {
    const needed = displayToken.spokenParts.length;
    if (spokenIdx + needed <= spokenTokens.length) {
      let allMatch = true;
      for (let k = 0; k < needed; k += 1) {
        if (!wordsMatch(displayToken.spokenParts[k], spokenTokens[spokenIdx + k])) {
          allMatch = false;
          break;
        }
      }
      if (allMatch) return needed;
    }
    if (spokenIdx + 1 < spokenTokens.length) {
      const merged = `${spokenTokens[spokenIdx]}${spokenTokens[spokenIdx + 1]}`;
      if (wordsMatch(displayToken.normalized, merged)) return 2;
    }
  }

  // 4) General 1-expected split into 2-spoken tokens (`انما` <-> `ان ما`, `فلما` <-> `ف لما`, `فرعون` <-> `فرعو ن`)
  if (spokenIdx + 1 < spokenTokens.length) {
    const merged2 = `${sp}${spokenTokens[spokenIdx + 1]}`;
    if (wordsMatch(displayToken.raw, merged2) || wordsMatch(displayToken.normalized, merged2)) {
      return 2;
    }
  }

  return 0;
}

/**
 * Checks 2-to-1 merged match: two consecutive expected words glued into 1 spoken token
 * (`إن الله` <-> `انالله`, `لا إله` <-> `لااله`, `من ربهم` <-> `منربهم`).
 */
export function matchTwoDisplayTokensToOneSpoken(
  firstExpected: DisplayWordToken,
  secondExpected: DisplayWordToken,
  spokenToken: string
): boolean {
  if (!spokenToken || spokenToken.length < 4) return false;
  const merged = `${firstExpected.normalized}${secondExpected.normalized}`;
  if (merged.length < 4) return false;
  return wordsMatch(merged, spokenToken);
}

/**
 * At the start of a Surah (except Al-Fatihah 1:1 and At-Tawbah 9:1), learners may
 * optionally recite Basmala right before Ayah 1.
 */
export function stripOptionalLeadingBasmala(
  spokenTokens: string[],
  context?: AyahMatchContext
): string[] {
  if (!context || context.ayahNumber !== 1) return spokenTokens;
  if (context.surahNumber === 1 || context.surahNumber === 9) return spokenTokens;
  if (spokenTokens.length <= BASMALA_TOKENS.length) return spokenTokens;

  for (let i = 0; i < BASMALA_TOKENS.length; i += 1) {
    if (!wordsMatch(BASMALA_TOKENS[i], spokenTokens[i])) {
      return spokenTokens;
    }
  }
  return spokenTokens.slice(BASMALA_TOKENS.length);
}

/**
 * Extracts a calm 1–3 word phrase from the first missed/mismatched slot for gentle UI & spoken cues.
 */
export function buildMissedPhraseCueAr(wordDiff: WordDiffItem[]): string | null {
  const firstIdx = wordDiff.findIndex((d) => d.status === 'missed' || d.status === 'mismatch');
  if (firstIdx < 0) return null;
  const slice = wordDiff.slice(firstIdx, firstIdx + 3).map((d) => d.expected);
  return slice.join(' ').trim() || null;
}

/**
 * Sequential Dynamic Alignment (LCS-based DP) for Voice-Guided Echo Mode.
 * Handles self-correction in one breath, Huruf Muqatta'at, 1-to-2 splits, and 2-to-1 merges.
 */
export function evaluateAyahRecitation(
  expectedWords: DisplayWordToken[],
  transcript: string,
  sensitivity: MatchSensitivity = 'balanced',
  context?: AyahMatchContext
): AyahMatchResult {
  const threshold = SENSITIVITY_THRESHOLDS[sensitivity];
  const totalWords = expectedWords.length;
  if (totalWords === 0) {
    return {
      passed: true,
      endsWithFinalWords: true,
      isReadyForEarlyAdvance: true,
      coverage: 1,
      threshold,
      matchedCount: 0,
      totalWords: 0,
      matchedIndices: [],
      skippedIndices: [],
      wordDiff: [],
      missedPhraseAr: null,
      bestTranscript: transcript,
    };
  }

  const rawDisplaySpoken = transcript.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const rawSpoken = tokenizeQuranText(transcript);
  const spoken = stripOptionalLeadingBasmala(rawSpoken, context);
  const displayOffset = Math.max(0, rawDisplaySpoken.length - spoken.length);

  if (spoken.length === 0) {
    const wordDiff: WordDiffItem[] = expectedWords.map((w) => ({
      index: w.index,
      status: 'pending',
      expected: w.raw,
    }));
    return {
      passed: false,
      endsWithFinalWords: false,
      isReadyForEarlyAdvance: false,
      coverage: 0,
      threshold,
      matchedCount: 0,
      totalWords,
      matchedIndices: [],
      skippedIndices: expectedWords.map((w) => w.index),
      wordDiff,
      missedPhraseAr: buildMissedPhraseCueAr(
        expectedWords.map((w) => ({index: w.index, status: 'missed', expected: w.raw}))
      ),
      bestTranscript: transcript,
    };
  }

  const E = totalWords;
  const S = spoken.length;

  const dp: number[][] = Array.from({length: E + 1}, () => new Array<number>(S + 1).fill(0));
  // choice codes: 1 = match (expCons=1, spkCons=consumed), 2 = skip expected, 3 = skip spoken, 4 = merge 2-to-1
  const choice: number[][] = Array.from({length: E + 1}, () => new Array<number>(S + 1).fill(0));
  const consumedTable: number[][] = Array.from({length: E + 1}, () => new Array<number>(S + 1).fill(0));

  for (let i = E - 1; i >= 0; i -= 1) {
    for (let j = S - 1; j >= 0; j -= 1) {
      let best = dp[i + 1][j];
      let bestChoice = 2;
      let bestConsumed = 0;

      if (dp[i][j + 1] > best) {
        best = dp[i][j + 1];
        bestChoice = 3;
        bestConsumed = 0;
      }

      // 1-to-1 or 1-to-N split / Huruf Muqatta'at match
      const consumed = matchDisplayTokenAt(expectedWords[i], spoken, j);
      if (consumed > 0) {
        const candidate = 1 + dp[i + 1][j + consumed];
        if (candidate >= best) {
          best = candidate;
          bestChoice = 1;
          bestConsumed = consumed;
        }
      }

      // 2-to-1 merged spoken match (`إن الله` <-> `انالله`)
      if (i + 1 < E && matchTwoDisplayTokensToOneSpoken(expectedWords[i], expectedWords[i + 1], spoken[j])) {
        const candidate = 2 + dp[i + 2][j + 1];
        if (candidate >= best) {
          best = candidate;
          bestChoice = 4;
          bestConsumed = 1;
        }
      }

      dp[i][j] = best;
      choice[i][j] = bestChoice;
      consumedTable[i][j] = bestConsumed;
    }
  }

  const matchedPositions = new Set<number>();
  const matchedIndices: number[] = [];
  const skippedIndices: number[] = [];
  const unmatchedSpokenByExpGap: Map<number, string[]> = new Map();

  let i = 0;
  let j = 0;
  let lastMatchedExp = -1;
  while (i < E && j < S) {
    const ch = choice[i][j];
    if (ch === 1) {
      const c = consumedTable[i][j];
      matchedPositions.add(i);
      matchedIndices.push(expectedWords[i].index);
      lastMatchedExp = i;
      i += 1;
      j += c;
    } else if (ch === 4) {
      matchedPositions.add(i);
      matchedPositions.add(i + 1);
      matchedIndices.push(expectedWords[i].index, expectedWords[i + 1].index);
      lastMatchedExp = i + 1;
      i += 2;
      j += 1;
    } else if (ch === 2) {
      i += 1;
    } else {
      const spokenWord = rawDisplaySpoken[j + displayOffset] ?? spoken[j];
      const bucket = unmatchedSpokenByExpGap.get(i) ?? [];
      bucket.push(spokenWord);
      unmatchedSpokenByExpGap.set(i, bucket);
      j += 1;
    }
  }

  if (j < S) {
    const trailingTarget = lastMatchedExp + 1 < E ? lastMatchedExp + 1 : E - 1;
    const bucket = unmatchedSpokenByExpGap.get(trailingTarget) ?? [];
    for (; j < S; j += 1) {
      bucket.push(rawDisplaySpoken[j + displayOffset] ?? spoken[j]);
    }
    unmatchedSpokenByExpGap.set(trailingTarget, bucket);
  }

  const wordDiff: WordDiffItem[] = [];
  for (let eIdx = 0; eIdx < E; eIdx += 1) {
    const exp = expectedWords[eIdx];
    if (matchedPositions.has(eIdx)) {
      wordDiff.push({index: exp.index, status: 'matched', expected: exp.raw});
    } else {
      skippedIndices.push(exp.index);
      const wrongSpoken = unmatchedSpokenByExpGap.get(eIdx);
      if (wrongSpoken && wrongSpoken.length > 0) {
        wordDiff.push({
          index: exp.index,
          status: 'mismatch',
          expected: exp.raw,
          spoken: wrongSpoken.join(' '),
        });
      } else {
        wordDiff.push({index: exp.index, status: 'missed', expected: exp.raw});
      }
    }
  }

  const coverage = matchedIndices.length / totalWords;
  const passed = coverage >= threshold;
  const lastMatched = matchedPositions.has(totalWords - 1);
  const secondLastMatched = totalWords >= 3 && matchedPositions.has(totalWords - 2);
  const endsWithFinalWords = lastMatched || (secondLastMatched && spoken.length >= totalWords);

  return {
    passed,
    endsWithFinalWords,
    isReadyForEarlyAdvance: passed && endsWithFinalWords,
    coverage,
    threshold,
    matchedCount: matchedIndices.length,
    totalWords,
    matchedIndices,
    skippedIndices,
    wordDiff,
    missedPhraseAr: passed ? null : buildMissedPhraseCueAr(wordDiff),
    bestTranscript: transcript,
  };
}

/**
 * Evaluates ALL SpeechRecognition alternatives (maxAlternatives = 3) and returns the best match.
 */
export function evaluateAyahAlternatives(
  expectedWords: DisplayWordToken[],
  alternatives: readonly string[],
  sensitivity: MatchSensitivity = 'balanced',
  context?: AyahMatchContext
): AyahMatchResult {
  const candidates = alternatives.filter((a) => typeof a === 'string' && a.trim().length > 0);
  if (candidates.length === 0) {
    return evaluateAyahRecitation(expectedWords, '', sensitivity, context);
  }

  let best = evaluateAyahRecitation(expectedWords, candidates[0], sensitivity, context);
  for (let k = 1; k < candidates.length; k += 1) {
    const res = evaluateAyahRecitation(expectedWords, candidates[k], sensitivity, context);
    const better =
      (res.isReadyForEarlyAdvance && !best.isReadyForEarlyAdvance) ||
      (res.isReadyForEarlyAdvance === best.isReadyForEarlyAdvance && res.passed && !best.passed) ||
      (res.isReadyForEarlyAdvance === best.isReadyForEarlyAdvance &&
        res.passed === best.passed &&
        res.matchedCount > best.matchedCount);
    if (better) best = res;
  }
  return best;
}

export interface RevealAdvanceResult {
  nextCursor: number;
  newlyMatchedIndices: number[];
  skippedIndices: number[];
  completed: boolean;
}

export interface ProgressiveAlignmentResult extends RevealAdvanceResult {
  nextTurnStartCursor: number;
  nextSpokenOffset: number;
  matchedTranscript: string;
  spokenTokens: string[];
}

/**
 * Pure, side-effect-free, idempotent multi-word sequential aligner.
 * Loops through ALL spokenTokens in ONE pass (zero single-word cap, zero premature break).
 * Supports:
 * - Huruf Muqatta'at multi-word spoken forms (`الم` <-> `الف لام ميم`)
 * - 1-to-2 split matches & 2-to-1 merged matches
 * - Strict sequential repeated-word safety (`الناس` in 114:1,2,3,5 never jumps ahead!)
 * - 3-word lookahead anti-stall: gently marks skipped word(s) while revealing every
 *   subsequent matching word cleanly.
 */
export function matchProgressiveWords(
  expectedWords: DisplayWordToken[],
  startCursor: number,
  spokenTokens: readonly string[],
  startSpokenIdx = 0
): RevealAdvanceResult & {nextSpokenOffset: number} {
  const totalWords = expectedWords.length;
  const safeCursor = Math.max(0, Math.min(totalWords, startCursor));
  if (safeCursor >= totalWords) {
    return {
      nextCursor: totalWords,
      newlyMatchedIndices: [],
      skippedIndices: [],
      completed: true,
      nextSpokenOffset: startSpokenIdx,
    };
  }

  if (spokenTokens.length <= startSpokenIdx) {
    return {
      nextCursor: safeCursor,
      newlyMatchedIndices: [],
      skippedIndices: [],
      completed: false,
      nextSpokenOffset: startSpokenIdx,
    };
  }

  // Mutable copy for matchDisplayTokenAt helper compatibility
  const tokens = spokenTokens as string[];
  let cursor = safeCursor;
  let sIdx = Math.max(0, startSpokenIdx);
  const newlyMatchedIndices: number[] = [];
  const skippedIndices: number[] = [];

  while (sIdx < tokens.length && cursor < totalWords) {
    // 1) Direct 1-to-1 / 1-to-N / Huruf Muqatta'at match at cursor
    const directConsumed = matchDisplayTokenAt(expectedWords[cursor], tokens, sIdx);
    if (directConsumed > 0) {
      newlyMatchedIndices.push(expectedWords[cursor].index);
      cursor += 1;
      sIdx += directConsumed;
      continue;
    }

    // 2) Direct 2-to-1 merged match at cursor (`إن الله` <-> `انالله`)
    if (
      cursor + 1 < totalWords &&
      matchTwoDisplayTokensToOneSpoken(expectedWords[cursor], expectedWords[cursor + 1], tokens[sIdx])
    ) {
      newlyMatchedIndices.push(expectedWords[cursor].index, expectedWords[cursor + 1].index);
      cursor += 2;
      sIdx += 1;
      continue;
    }

    // 3) 3-word lookahead anti-stall window:
    // If learner skips/mispronounces 1 word and matches upcoming word(s), skip cleanly
    let jumped = false;
    const lookLimit = Math.min(totalWords, cursor + 4);
    for (let ahead = cursor + 1; ahead < lookLimit; ahead += 1) {
      const aheadConsumed = matchDisplayTokenAt(expectedWords[ahead], tokens, sIdx);
      if (aheadConsumed > 0) {
        const isFinalWord = ahead === totalWords - 1;
        const hasConsecutiveNext =
          ahead + 1 < totalWords &&
          sIdx + aheadConsumed < tokens.length &&
          matchDisplayTokenAt(expectedWords[ahead + 1], tokens, sIdx + aheadConsumed) > 0;
        if (ahead === cursor + 1 || isFinalWord || hasConsecutiveNext) {
          for (let k = cursor; k < ahead; k += 1) {
            skippedIndices.push(expectedWords[k].index);
          }
          newlyMatchedIndices.push(expectedWords[ahead].index);
          cursor = ahead + 1;
          sIdx += aheadConsumed;
          jumped = true;
          break;
        }
      }
    }

    if (!jumped) {
      sIdx += 1;
    }
  }

  return {
    nextCursor: cursor,
    newlyMatchedIndices,
    skippedIndices,
    completed: cursor >= totalWords,
    nextSpokenOffset: sIdx,
  };
}

/**
 * Idempotent streaming transcript aligner for live SpeechRecognition `interimResults`.
 * Avoids burned/stale numeric `consumedSpokenOffset` bugs:
 * - On rolling growing transcripts (`"قل"` -> `"قل عود"` -> `"قل اعوذ برب الناس ملك الناس"`),
 *   re-aligns cleanly from `turnStartCursor` so in-place interim corrections NEVER drop words!
 * - On fresh segment resets (e.g., `"قل"` finalized, then new utterance `"اعوذ"` arrives alone),
 *   detects direct match at `currentCursor` (without matching `turnStartCursor`) and smoothly
 *   re-anchors `nextTurnStartCursor = currentCursor` with zero skipped words!
 * - Guards against a single-word echo re-emit of the just-revealed word (`expected[currentCursor - 1]`,
 *   such as `"الناس"` in 114:1) jumping prematurely to `"الناس"` in 114:2.
 */
export function resolveProgressiveTranscriptAlignment(
  expectedWords: DisplayWordToken[],
  turnStartCursor: number,
  currentCursor: number,
  alternatives: readonly string[]
): ProgressiveAlignmentResult {
  const totalWords = expectedWords.length;
  const safeTurnStart = Math.max(0, Math.min(totalWords, Math.min(turnStartCursor, currentCursor)));
  const safeCurrent = Math.max(safeTurnStart, Math.min(totalWords, currentCursor));

  if (safeCurrent >= totalWords) {
    return {
      nextCursor: totalWords,
      nextTurnStartCursor: totalWords,
      newlyMatchedIndices: [],
      skippedIndices: [],
      completed: true,
      nextSpokenOffset: 0,
      matchedTranscript: '',
      spokenTokens: [],
    };
  }

  const candidates = alternatives.filter((a) => typeof a === 'string' && a.trim().length > 0);
  if (candidates.length === 0) {
    return {
      nextCursor: safeCurrent,
      nextTurnStartCursor: safeTurnStart,
      newlyMatchedIndices: [],
      skippedIndices: [],
      completed: false,
      nextSpokenOffset: 0,
      matchedTranscript: '',
      spokenTokens: [],
    };
  }

  const evaluateCandidate = (transcript: string): ProgressiveAlignmentResult => {
    const spoken = tokenizeQuranText(transcript);
    if (spoken.length === 0) {
      return {
        nextCursor: safeCurrent,
        nextTurnStartCursor: safeTurnStart,
        newlyMatchedIndices: [],
        skippedIndices: [],
        completed: false,
        nextSpokenOffset: 0,
        matchedTranscript: transcript,
        spokenTokens: [],
      };
    }

    // If learner has already progressed beyond turnStartCursor, check whether this transcript
    // is a rolling continuation from turnStartCursor OR a brand-new segment starting at currentCursor.
    if (safeCurrent > safeTurnStart) {
      const startsAtTurnStart = matchDisplayTokenAt(expectedWords[safeTurnStart], spoken, 0) > 0;
      if (!startsAtTurnStart) {
        // Guard against stray single-word re-emit of the previously revealed word (e.g. `الناس` from ayah 1)
        if (
          spoken.length === 1 &&
          safeCurrent > 0 &&
          matchDisplayTokenAt(expectedWords[safeCurrent - 1], spoken, 0) > 0 &&
          matchDisplayTokenAt(expectedWords[safeCurrent], spoken, 0) === 0
        ) {
          return {
            nextCursor: safeCurrent,
            nextTurnStartCursor: safeTurnStart,
            newlyMatchedIndices: [],
            skippedIndices: [],
            completed: false,
            nextSpokenOffset: spoken.length,
            matchedTranscript: transcript,
            spokenTokens: spoken,
          };
        }

        // Fresh segment starting cleanly at currentCursor (direct match, zero skips)
        if (matchDisplayTokenAt(expectedWords[safeCurrent], spoken, 0) > 0) {
          const freshRes = matchProgressiveWords(expectedWords, safeCurrent, spoken, 0);
          return {
            ...freshRes,
            nextTurnStartCursor: safeCurrent,
            matchedTranscript: transcript,
            spokenTokens: spoken,
          };
        }
      }
    }

    // Default: idempotent full-phrase alignment from turnStartCursor
    const res = matchProgressiveWords(expectedWords, safeTurnStart, spoken, 0);
    return {
      ...res,
      nextTurnStartCursor: safeTurnStart,
      matchedTranscript: transcript,
      spokenTokens: spoken,
    };
  };

  let best = evaluateCandidate(candidates[0]);
  for (let k = 1; k < candidates.length; k += 1) {
    const res = evaluateCandidate(candidates[k]);
    const better =
      (res.completed && !best.completed) ||
      (res.completed === best.completed && res.newlyMatchedIndices.length > best.newlyMatchedIndices.length) ||
      (res.completed === best.completed &&
        res.newlyMatchedIndices.length === best.newlyMatchedIndices.length &&
        res.skippedIndices.length < best.skippedIndices.length) ||
      (res.completed === best.completed &&
        res.newlyMatchedIndices.length === best.newlyMatchedIndices.length &&
        res.skippedIndices.length === best.skippedIndices.length &&
        res.nextCursor > best.nextCursor);
    if (better) best = res;
  }

  return best;
}

/**
 * Streaming word-pointer matcher for Blank-Page Voice Reveal Mode.
 * Delegates cleanly to the pure idempotent matchProgressiveWords engine.
 */
export function advanceRevealCursor(
  expectedWords: DisplayWordToken[],
  transcript: string,
  currentCursor: number,
  consumedSpokenOffset = 0
): RevealAdvanceResult & {nextSpokenOffset: number} {
  const spoken = tokenizeQuranText(transcript);
  return matchProgressiveWords(expectedWords, currentCursor, spoken, consumedSpokenOffset);
}

/**
 * Runs advanceRevealCursor across ALL SpeechRecognition alternatives and picks the one
 * yielding the most clean forward word progress.
 */
export function advanceRevealCursorAlternatives(
  expectedWords: DisplayWordToken[],
  alternatives: readonly string[],
  currentCursor: number,
  consumedSpokenOffset = 0
): RevealAdvanceResult & {nextSpokenOffset: number; matchedTranscript: string} {
  const candidates = alternatives.filter((a) => typeof a === 'string' && a.trim().length > 0);
  if (candidates.length === 0) {
    return {
      ...advanceRevealCursor(expectedWords, '', currentCursor, consumedSpokenOffset),
      matchedTranscript: '',
    };
  }

  let best = {
    ...advanceRevealCursor(expectedWords, candidates[0], currentCursor, consumedSpokenOffset),
    matchedTranscript: candidates[0],
  };

  for (let k = 1; k < candidates.length; k += 1) {
    const res = {
      ...advanceRevealCursor(expectedWords, candidates[k], currentCursor, consumedSpokenOffset),
      matchedTranscript: candidates[k],
    };
    const better =
      (res.completed && !best.completed) ||
      res.newlyMatchedIndices.length > best.newlyMatchedIndices.length ||
      (res.newlyMatchedIndices.length === best.newlyMatchedIndices.length &&
        res.nextCursor > best.nextCursor);
    if (better) best = res;
  }
  return best;
}

/**
 * Generates the calm "أول حرف" hint for Blank-Page Reveal Mode:
 * keeps `ال` + first root letter if the word starts with the definite article,
 * otherwise only the first Arabic letter.
 */
export function getFirstLetterHint(rawUthmaniWord: string): string {
  const cleaned = rawUthmaniWord
    .replace(/[\u06D6-\u06ED\u06DD\u06DE\u06E9\u064B-\u065F\u0670\u0640]/g, '')
    .trim();
  if (!cleaned) return 'ـ';
  const chars = Array.from(cleaned);
  if (chars.length >= 3 && (chars[0] === 'ا' || chars[0] === 'ٱ') && chars[1] === 'ل') {
    return `ال${chars[2]}…`;
  }
  return `${chars[0]}…`;
}
