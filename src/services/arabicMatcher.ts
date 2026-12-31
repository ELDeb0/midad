/**
 * Forgiving Arabic Quranic Normalization & Matching Engine.
 * Pure, DOM-free module shared by Voice-Guided Echo Mode and Blank-Page Reveal Mode.
 */

export type MatchSensitivity = 'relaxed' | 'balanced' | 'strict';

export const SENSITIVITY_THRESHOLDS: Record<MatchSensitivity, number> = {
  relaxed: 0.72,
  balanced: 0.80,
  strict: 0.90,
};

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
}

export interface AyahMatchContext {
  surahNumber?: number;
  ayahNumber?: number;
}

export const LONG_AYAH_WORD_THRESHOLD = 22;

const BASMALA_TOKENS = ['بسم', 'الله', 'الرحمن', 'الرحيم'] as const;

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

// Specific short words that MUST NEVER fuzzy-match each other
const STRICT_SHORT_MAX_LEN = 4;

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

  // Remove waqf, tatweel, harakat, dagger alifs
  s = s.replace(ORNAMENTAL_OR_WAQF_REGEX, '');
  s = s.replace(HARAKAT_REGEX, '');

  // Unify Hamza / Alef / Teh Marbuta / Alef Maqsura / Persian glyphs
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

  // Strip standalone ayah markers or empty fragments
  if (!s) return '';

  // Canonical lookup (exact or normalized)
  const mapped = CANONICAL_WORD_MAP[s];
  if (mapped) return mapped;

  // Handle common Uthmanic 'ال...وات' / 'وٰ' remaining spellings
  if (s.endsWith('وٰه')) return `${s.slice(0, -3)}اه`;

  // Normalize Uthmanic vowel-dropped long alif inside common plural endings (only >= 5 chars)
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

  // Remove waqf/ornamental marks before phrase splits so regexes match cleanly
  prepared = prepared.replace(ORNAMENTAL_OR_WAQF_REGEX, '');
  // Strip regular harakat (keeping dagger alif for splits) and unify alef
  prepared = prepared.replace(/[\u064B-\u065F]/g, '').replace(/[أإآٱ]/g, 'ا');

  // Now expand joined Uthmanic vocatives regardless of dagger-alif / maddah order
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
  /** Expanded spoken sub-tokens (usually length 1, or 2 for joined vocatives like `ياأيها`). */
  spokenParts: string[];
}

export function buildDisplayWordTokens(uthmaniText: string): DisplayWordToken[] {
  const rawWords = uthmaniText
    .trim()
    .split(/\s+/)
    .filter((w) => {
      // Drop pure waqf symbols / standalone ayah marker glyphs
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

/**
 * Standard bounded Levenshtein distance.
 */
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
    return word.slice(1); // keeps 'ال...'
  }
  if (word.length >= 4 && (word[0] === 'و' || word[0] === 'ف' || word[0] === 'ب' || word[0] === 'ل')) {
    return word.slice(1);
  }
  return word;
}

/**
 * Compares one expected normalized Quranic word against one spoken normalized token.
 * Strict guard: NEVER fuzzy-matches short 2–4 char distinct words (`من`/`عن`, `لا`/`ما`).
 */
export function wordsMatch(expectedRaw: string, spokenRaw: string): boolean {
  const expected = normalizeQuranWord(expectedRaw);
  const spoken = normalizeQuranWord(spokenRaw);
  if (!expected || !spoken) return false;
  if (expected === spoken) return true;

  // Handle canonical equivalences between Uthmanic and modern Arabic
  const expCanon = CANONICAL_WORD_MAP[expected] ?? expected;
  const spkCanon = CANONICAL_WORD_MAP[spoken] ?? spoken;
  if (expCanon === spkCanon) return true;

  // Handle optional Arabic definite-article prefix joined/split edge cases (length >= 5)
  if (expCanon.length >= 5 && spkCanon.length >= 5) {
    if (stripLeadingConnector(expCanon) === spkCanon || expCanon === stripLeadingConnector(spkCanon)) {
      return true;
    }
  }

  // Handle Quranic `ياايها` merged vs split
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

  // Strict guard: never fuzzy-match short words (<= 4 chars)
  const minLen = Math.min(expCanon.length, spkCanon.length);
  if (minLen <= STRICT_SHORT_MAX_LEN) {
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

  // 1) Direct single-token match (handles `ياأيها` == `ياايها` or normal words)
  if (wordsMatch(displayToken.normalized, sp)) return 1;

  // 2) Multi-part Uthmanic token matched against 2 spoken words (`ياأيها` <-> `['يا', 'ايها']`)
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
    // Also tolerate joined concatenation of spoken pair
    if (spokenIdx + 1 < spokenTokens.length) {
      const merged = `${spokenTokens[spokenIdx]}${spokenTokens[spokenIdx + 1]}`;
      if (wordsMatch(displayToken.normalized, merged)) return 2;
    }
  }

  // 3) Speech recognizer split a connector prefix (`و` + `العصر` -> expected `والعصر`)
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
 * Ayah-level evaluation for Voice-Guided Echo Mode.
 * Uses sequential alignment with small lookahead so skipped or misheard words
 * don't cascade and break the rest of the ayah.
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
    };
  }

  const rawSpoken = tokenizeQuranText(transcript);
  const spoken = stripOptionalLeadingBasmala(rawSpoken, context);
  if (spoken.length === 0) {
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
    };
  }

  const matchedIndices: number[] = [];
  const skippedIndices: number[] = [];
  const matchedPositions = new Set<number>();
  let sIdx = 0;

  for (let eIdx = 0; eIdx < expectedWords.length; eIdx += 1) {
    const target = expectedWords[eIdx];
    let foundAt = -1;
    let consumed = 0;
    const maxLookahead = Math.min(spoken.length, sIdx + 4);

    for (let probe = sIdx; probe < maxLookahead; probe += 1) {
      const c = matchDisplayTokenAt(target, spoken, probe);
      if (c > 0) {
        foundAt = probe;
        consumed = c;
        break;
      }
    }

    if (foundAt >= 0) {
      matchedIndices.push(target.index);
      matchedPositions.add(eIdx);
      sIdx = foundAt + consumed;
    } else {
      skippedIndices.push(target.index);
    }
  }

  const coverage = matchedIndices.length / totalWords;
  const passed = coverage >= threshold;

  // Guard premature auto-advance: require final word OR (for >= 3 words) penultimate word + last spoken tail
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
  };
}

/**
 * Streaming word-pointer matcher for Blank-Page Voice Reveal Mode.
 * Scans rolling interim + final transcripts using a 2-word lookahead window so
 * a single recognizer hiccup never stalls the page permanently.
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
    // 1) Try matching exact current cursor word
    const directConsumed = matchDisplayTokenAt(expectedWords[cursor], spoken, sIdx);
    if (directConsumed > 0) {
      newlyMatchedIndices.push(expectedWords[cursor].index);
      cursor += 1;
      sIdx += directConsumed;
      continue;
    }

    // 2) 2-word lookahead window: if user / recognizer skipped 1 or 2 words cleanly
    let jumped = false;
    const lookLimit = Math.min(totalWords, cursor + 3);
    for (let ahead = cursor + 1; ahead < lookLimit; ahead += 1) {
      const aheadConsumed = matchDisplayTokenAt(expectedWords[ahead], spoken, sIdx);
      if (aheadConsumed > 0) {
        // Record skipped intervening words gently without losing the page flow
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
      // Unmatched noise token (e.g., breathing or repeated syllable); skip gently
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
