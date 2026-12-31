/**
 * Forgiving Arabic Quranic Normalization & Sequential Dynamic Alignment Engine.
 * Pure, DOM-free module shared by Voice-Guided Echo Mode and Blank-Page Reveal Mode.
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
}

export interface AyahMatchContext {
  surahNumber?: number;
  ayahNumber?: number;
}

export const LONG_AYAH_WORD_THRESHOLD = 22;

const BASMALA_TOKENS = ['بسم', 'الله', 'الرحمن', 'الرحيم'] as const;

/**
 * High-risk Quranic word pairs that differ by only 1 letter (Levenshtein = 1)
 * yet carry distinct meanings/inflections. NEVER fuzzy-match these unless exact.
 */
const HIGH_RISK_DISTINCT_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ['رحمن', 'رحيم'],
  ['عالمين', 'عالمون'],
  ['مومنون', 'مومنين'],
  ['مسلمون', 'مسلمين'],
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
 * At the start of a Surah (except Al-Fatihah 1:1 and At-Tawbah 9:1), learners may
 * optionally recite Basmala right before Ayah 1. Strip it from the spoken stream
 * only if words remain after it so both styles match cleanly.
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

export interface RevealAdvanceResult {
  nextCursor: number;
  newlyMatchedIndices: number[];
  skippedIndices: number[];
  completed: boolean;
}

/**
 * Common Uthmanic orthography -> spoken Imla'ei canonical replacements
 * applied BEFORE stripping remaining diacritics so dagger alifs (ٰ) and
 * special spellings align cleanly with Arabic SpeechRecognition transcripts.
 */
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
  [/هؤلاء|هٰؤلاء/g, 'هؤلاء'],
  [/أنلزمكموها/g, 'انلزمكموها'],
];

const CANONICAL_WORD_MAP: Readonly<Record<string, string>> = {
  الصلوه: 'الصلاه',
  صلوه: 'صلاه',
  والصلوه: 'والصلاه',
  بالصلوه: 'بالصلاه',
  فالصلوه: 'فالصلاه',
  للصلوه: 'للصلاه',
  الصلوت: 'الصلوات',
  صلوت: 'صلوات',
  الزكوه: 'الزكاه',
  زكوه: 'زكاه',
  والزكوه: 'والزكاه',
  الحيوه: 'الحياه',
  حيوه: 'حياه',
  والحيوه: 'والحياه',
  الغدوه: 'الغداه',
  مشكوه: 'مشكاه',
  منوه: 'منات',
  نجوه: 'نجاه',
  ربوه: 'ربا',
  الربوا: 'الربا',
  ربوا: 'ربا',
  سموت: 'سماوات',
  السموت: 'السماوات',
  والسموت: 'والسماوات',
  بالسموت: 'بالسماوات',
  ابرهيم: 'ابراهيم',
  اسمعيل: 'اسماعيل',
  اسحق: 'اسحاق',
  سليمن: 'سليمان',
  الرحمن: 'الرحمن',
  رحمن: 'رحمن',
  العلين: 'العالمين',
  العلمين: 'العالمين',
  علمين: 'عالمين',
  ملك: 'مالك',
  الكتٰب: 'الكتاب',
  الكتب: 'الكتاب',
  كتب: 'كتاب',
  ايت: 'ايات',
  الايت: 'الايات',
  بايت: 'بايات',
  بايتنا: 'باياتنا',
  صلحت: 'صالحات',
  الصلحت: 'الصالحات',
  والصلحت: 'والصالحات',
  خالدين: 'خالدين',
  خلدين: 'خالدين',
  ظلمين: 'ظالمين',
  الظلمين: 'الظالمين',
  كفرين: 'كافرين',
  الكفرين: 'الكافرين',
  صبرين: 'صابرين',
  الصبرين: 'الصابرين',
  صدقين: 'صادقين',
  الصدقين: 'الصادقين',
  عالمين: 'عالمين',
  اولئك: 'اولئك',
  اولائك: 'اولئك',
  اوليك: 'اولئك',
  واولئك: 'اولئك',
  فاولئك: 'فاولئك',
  هذا: 'هذا',
  هٰذا: 'هذا',
  ذلك: 'ذلك',
  ذٰلك: 'ذلك',
  لكن: 'لكن',
  لٰكن: 'لكن',
  اله: 'اله',
  الٰه: 'اله',
  والهكم: 'والهكم',
  شيئا: 'شيا',
  شيا: 'شيا',
  شيء: 'شي',
  شي: 'شي',
  مائه: 'ميه',
  مئه: 'ميه',
  انا: 'انا',
  ان: 'ان',
  بما: 'بما',
  عما: 'عما',
  مما: 'مما',
  فيما: 'فيما',
  لا: 'لا',
  الله: 'الله',
  لله: 'لله',
};

const ORNAMENTAL_OR_WAQF_REGEX = /[\u06D6-\u06ED\u06DD\u06DE\u06E9\u0600-\u0605\u0610-\u061A\u0640\u200C-\u200F\u202A-\u202E\uFEFF]/g;
const HARAKAT_REGEX = /[\u064B-\u065F\u0670]/g;
const NON_ARABIC_WORD_REGEX = /[^\u0621-\u064A\s]+/g;

// Strict guard: words <= 3 chars NEVER fuzzy-match; Levenshtein <= 1 allowed ONLY for >= 5 chars.
const FUZZY_MIN_LEN = 5;

/**
 * Strips Uthmanic marks and normalizes a single word to a comparable Arabic skeleton.
 */
export function normalizeQuranWord(raw: string): string {
  if (!raw) return '';
  let s = raw.normalize('NFC');

  // Preserve known dagger-alif expansions before stripping \u0670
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
    .replace(/الص\u0651?ل\u0670وٰ?ة|الصلوة|الصَّلَوٰةِ|الصَّلَوٰةَ|الصَّلَوٰةُ/g, 'الصلاه')
    .replace(/الز\u0651?ك\u0670وٰ?ة|الزكوة|الزَّكَوٰةِ|الزَّكَوٰةَ|الزَّكَوٰةُ/g, 'الزكاه')
    .replace(/الْحَي\u0670وٰ?ة|الحيوة|الْحَيَوٰةِ|الْحَيَوٰةَ|الْحَيَوٰةُ/g, 'الحياه')
    .replace(/لَوٰة/g, 'لاه')
    .replace(/كَوٰة/g, 'كاه')
    .replace(/يَوٰة/g, 'ياه');

  s = s.replace(ORNAMENTAL_OR_WAQF_REGEX, '');
  s = s.replace(HARAKAT_REGEX, '');

  s = s
    .replace(/[أإآٱٲٳ]/g, 'ا')
    .replace(/[ؤ]/g, 'و')
    .replace(/[ئ]/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ی/g, 'ي')
    .replace(/ک/g, 'ك')
    .replace(/ء/g, '');

  s = s.replace(NON_ARABIC_WORD_REGEX, '').trim();
  if (!s) return '';

  const mapped = CANONICAL_WORD_MAP[s];
  if (mapped) return mapped;

  if (s.endsWith('وٰه')) return `${s.slice(0, -3)}اه`;

  if (s.startsWith('واوليك')) return 'واوليك';
  if (s === 'اوليك' || s === 'اولءك' || s === 'اولايك') return 'اولئك';
  if (s === 'الصله' || s === 'الصلوه') return 'الصلاه';
  if (s === 'الزكه' || s === 'الزكوه') return 'الزكاه';
  if (s === 'الحيه' || s === 'الحيوه') return 'الحياه';
  if (s === 'مالك' || s === 'ملك') return 'مالك';

  return s;
}

/**
 * Splits a raw Quranic ayah or SpeechRecognition transcript into normalized spoken tokens,
 * splitting common Uthmanic joined vocatives such as `ياأيها` -> `['يا', 'ايها']`.
 */
export function tokenizeQuranText(raw: string): string[] {
  if (!raw) return [];
  let prepared = raw.normalize('NFC');

  prepared = prepared.replace(ORNAMENTAL_OR_WAQF_REGEX, '');
  prepared = prepared.replace(/[\u064B-\u065F]/g, '').replace(/[أإآٱ]/g, 'ا');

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
 * AND providing pre-normalized matching tokens (including split sub-tokens like `ياأيها`).
 */
export interface DisplayWordToken {
  index: number;
  raw: string;
  normalized: string;
  spokenParts: string[];
}

export function buildDisplayWordTokens(uthmaniText: string): DisplayWordToken[] {
  const rawWords = uthmaniText
    .trim()
    .split(/\s+/)
    .filter((w) => {
      const stripped = w.replace(/[\u06D6-\u06ED\u06DD\u06DE\u06E9\u0640\s]/g, '');
      return stripped.length > 0 && /[\u0621-\u064A]/.test(stripped);
    });

  return rawWords.map((raw, index) => {
    const parts = tokenizeQuranText(raw);
    const normalized = parts.join('') || normalizeQuranWord(raw);
    return {
      index,
      raw,
      normalized,
      spokenParts: parts.length > 0 ? parts : [normalized],
    };
  });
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
  if (word.length >= 4 && (word.startsWith('وال') || word.startsWith('فال') || word.startsWith('بال') || word.startsWith('كال'))) {
    return word.slice(1);
  }
  if (word.length >= 4 && (word[0] === 'و' || word[0] === 'ف' || word[0] === 'ب' || word[0] === 'ل')) {
    return word.slice(1);
  }
  return word;
}

/**
 * Compares one expected normalized Quranic word against one spoken normalized token.
 * Strict guards:
 * - Short words (<= 3 chars, and 4-char words) NEVER fuzzy-match.
 * - High-risk semantic/grammatical pairs (`الرحمن`/`الرحيم`, `العالمين`/`العالمون`, `مؤمنون`/`مؤمنين`, ...) NEVER fuzzy-match.
 * - Levenshtein <= 1 allowed strictly when both normalized words are >= 5 chars.
 */
export function wordsMatch(expectedRaw: string, spokenRaw: string): boolean {
  const expected = normalizeQuranWord(expectedRaw);
  const spoken = normalizeQuranWord(spokenRaw);
  if (!expected || !spoken) return false;
  if (expected === spoken) return true;

  const expCanon = CANONICAL_WORD_MAP[expected] ?? expected;
  const spkCanon = CANONICAL_WORD_MAP[spoken] ?? spoken;
  if (expCanon === spkCanon) return true;

  // NEVER fuzzy-match high-risk distinct pairs unless exact
  if (isHighRiskDistinctPair(expCanon, spkCanon)) {
    return false;
  }

  // Handle optional Arabic definite-article prefix joined/split edge cases (length >= 5)
  if (expCanon.length >= 5 && spkCanon.length >= 5) {
    if (stripLeadingConnector(expCanon) === spkCanon || expCanon === stripLeadingConnector(spkCanon)) {
      return true;
    }
  }

  if (
    (expCanon === 'ياايها' && spkCanon === 'ايها') ||
    (expCanon === 'الرحمن' && (spkCanon === 'الرحمان' || spkCanon === 'رحمن')) ||
    (expCanon === 'مالك' && spkCanon === 'ملك') ||
    (expCanon === 'الصراط' && spkCanon === 'السراط') ||
    (expCanon === 'السراط' && spkCanon === 'الصراط') ||
    (expCanon === 'اوليك' && spkCanon === 'اولئك') ||
    (expCanon === 'اولئك' && spkCanon === 'اوليك') ||
    (expCanon === 'العالمين' && spkCanon === 'العلمين') ||
    (expCanon === 'سماوات' && spkCanon === 'سموات') ||
    (expCanon === 'السماوات' && spkCanon === 'السموات')
  ) {
    return true;
  }

  // Strict guard: Levenshtein <= 1 strictly for words >= 5 chars
  const minLen = Math.min(expCanon.length, spkCanon.length);
  if (minLen < FUZZY_MIN_LEN) {
    return false;
  }

  return levenshteinDistance(expCanon, spkCanon) <= 1;
}

/**
 * Checks whether a display token matches a spoken stream starting at `spokenIdx`.
 * Returns how many spoken tokens were consumed (0 if no match, 1 for normal, 2 for joined `يا ايها`).
 */
export function matchDisplayTokenAt(
  displayToken: DisplayWordToken,
  spokenTokens: string[],
  spokenIdx: number
): number {
  const sp = spokenTokens[spokenIdx];
  if (!sp) return 0;

  if (wordsMatch(displayToken.normalized, sp)) return 1;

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

  if (spokenIdx + 1 < spokenTokens.length) {
    const first = spokenTokens[spokenIdx];
    if (first.length <= 2) {
      const merged = `${first}${spokenTokens[spokenIdx + 1]}`;
      if (wordsMatch(displayToken.normalized, merged)) return 2;
    }
  }

  return 0;
}

/**
 * Extracts a calm 1-3 word phrase from the first missed/mismatched slot for gentle UI & spoken cues.
 */
export function buildMissedPhraseCueAr(wordDiff: WordDiffItem[]): string | null {
  const firstIdx = wordDiff.findIndex((d) => d.status === 'missed' || d.status === 'mismatch');
  if (firstIdx < 0) return null;
  const slice = wordDiff.slice(firstIdx, firstIdx + 3).map((d) => d.expected);
  return slice.join(' ').trim() || null;
}

/**
 * Sequential Dynamic Alignment (LCS-based DP) for Voice-Guided Echo Mode.
 * Handles self-correction in the same breath ("الحمد لِـ... لله رب العالمين") cleanly,
 * skips noise/hesitations without cascading failures, and produces structured per-word diff.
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
    };
  }

  const E = totalWords;
  const S = spoken.length;

  // DP table: best match count aligning expectedWords[i..] with spoken[j..]
  const dp: number[][] = Array.from({length: E + 1}, () => new Array<number>(S + 1).fill(0));
  const choice: number[][] = Array.from({length: E + 1}, () => new Array<number>(S + 1).fill(0));
  // choice codes: 1 = match (consumes 1 or 2 spoken tokens), 2 = skip expected, 3 = skip spoken
  const consumedTable: number[][] = Array.from({length: E + 1}, () => new Array<number>(S + 1).fill(0));

  for (let i = E - 1; i >= 0; i -= 1) {
    for (let j = S - 1; j >= 0; j -= 1) {
      // Option A: skip expected word i
      let best = dp[i + 1][j];
      let bestChoice = 2;
      let bestConsumed = 0;

      // Option B: skip spoken word j (tolerates self-correction & hesitations!)
      if (dp[i][j + 1] > best) {
        best = dp[i][j + 1];
        bestChoice = 3;
        bestConsumed = 0;
      }

      // Option C: match expected word i at spoken position j
      const consumed = matchDisplayTokenAt(expectedWords[i], spoken, j);
      if (consumed > 0) {
        const candidate = 1 + dp[i + 1][j + consumed];
        // Prefer match on ties so alignments stay tight & natural
        if (candidate >= best) {
          best = candidate;
          bestChoice = 1;
          bestConsumed = consumed;
        }
      }

      dp[i][j] = best;
      choice[i][j] = bestChoice;
      consumedTable[i][j] = bestConsumed;
    }
  }

  // Backtrack optimal alignment to build accurate word diff + mismatch pairing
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

  // Drain any trailing unmatched spoken words onto the first remaining unmatched expected word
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
  const endsWithFinalWords =
    lastMatched || (secondLastMatched && spoken.length >= totalWords);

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
  };
}

/**
 * Streaming word-pointer matcher for Blank-Page Voice Reveal Mode.
 * Uses a 2–3 word lookahead window so a single recognizer hiccup never stalls the page.
 */
export function advanceRevealCursor(
  expectedWords: DisplayWordToken[],
  transcript: string,
  currentCursor: number,
  consumedSpokenOffset = 0
): RevealAdvanceResult & {nextSpokenOffset: number} {
  const totalWords = expectedWords.length;
  if (currentCursor >= totalWords) {
    return {
      nextCursor: totalWords,
      newlyMatchedIndices: [],
      skippedIndices: [],
      completed: true,
      nextSpokenOffset: consumedSpokenOffset,
    };
  }

  const spoken = tokenizeQuranText(transcript);
  if (spoken.length <= consumedSpokenOffset) {
    return {
      nextCursor: currentCursor,
      newlyMatchedIndices: [],
      skippedIndices: [],
      completed: false,
      nextSpokenOffset: consumedSpokenOffset,
    };
  }

  let cursor = currentCursor;
  let sIdx = consumedSpokenOffset;
  const newlyMatchedIndices: number[] = [];
  const skippedIndices: number[] = [];

  while (sIdx < spoken.length && cursor < totalWords) {
    const directConsumed = matchDisplayTokenAt(expectedWords[cursor], spoken, sIdx);
    if (directConsumed > 0) {
      newlyMatchedIndices.push(expectedWords[cursor].index);
      cursor += 1;
      sIdx += directConsumed;
      continue;
    }

    // 2–3 word lookahead window: tolerate 1–3 skipped/misheard words smoothly
    let jumped = false;
    const lookLimit = Math.min(totalWords, cursor + 4);
    for (let ahead = cursor + 1; ahead < lookLimit; ahead += 1) {
      const aheadConsumed = matchDisplayTokenAt(expectedWords[ahead], spoken, sIdx);
      if (aheadConsumed > 0) {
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
