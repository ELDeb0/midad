const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/**
 * Converts Western ASCII digits to Eastern Arabic-Indic digits (٠-٩).
 */
export function toArabicIndicDigits(value: number | string): string {
  return String(value).replace(/\d/g, (digit) => ARABIC_INDIC_DIGITS[Number(digit)] ?? digit);
}

/**
 * Formats a verse citation such as "2:255" strictly for LTR BiDi-isolated display.
 */
export function formatCitation(surahNumber: number, ayahNumber: number): string {
  return `${surahNumber}:${ayahNumber}`;
}

/**
 * Formats a number according to user numeral preference.
 */
export function formatMushafNumber(value: number, useArabicIndic: boolean): string {
  return useArabicIndic ? toArabicIndicDigits(value) : String(value);
}

/**
 * Formats audio playback seconds into strictly monotonic MM:SS (or H:MM:SS).
 */
export function formatAudioDuration(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) {
    return '00:00';
  }
  const rounded = Math.floor(totalSeconds);
  const hours = Math.floor(rounded / 3600);
  const minutes = Math.floor((rounded % 3600) / 60);
  const seconds = rounded % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (hours > 0) {
    return `${hours}:${pad(minutes)}:${pad(seconds)}`;
  }
  return `${pad(minutes)}:${pad(seconds)}`;
}

/**
 * Normalizes Arabic text by removing diacritics (tashkeel), tatweel,
 * Quranic pause marks, and unifying alif/ya/ta-marbuta forms for local search.
 */
export function normalizeArabicForSearch(input: string): string {
  return input
    // Remove Quranic annotation marks, harakat, dagger alif, small high letters
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06DC\u06DF-\u06E8\u06EA-\u06ED]/g, '')
    // Remove tatweel
    .replace(/\u0640/g, '')
    // Normalize alif variants (including alif wasla ٱ)
    .replace(/[\u0622\u0623\u0625\u0671]/g, '\u0627')
    // Normalize alif maqsura to ya
    .replace(/\u0649/g, '\u064A')
    // Normalize hamza carriers for forgiving search
    .replace(/[\u0624]/g, '\u0648')
    .replace(/[\u0626]/g, '\u064A')
    // Collapse whitespace
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts unique searchable Arabic word tokens from normalized verse text.
 */
export function tokenizeArabicText(input: string): string[] {
  const normalized = normalizeArabicForSearch(input);
  if (!normalized) return [];
  const parts = normalized.split(' ').filter((token) => token.length >= 2);
  return Array.from(new Set(parts));
}

/**
 * Clamps a Madani 15-line Mushaf page number to the valid range [1, 604].
 */
export function clampMushafPage(page: number): number {
  if (!Number.isFinite(page)) return 1;
  return Math.min(604, Math.max(1, Math.round(page)));
}

/**
 * Safely wraps mixed LTR strings with Unicode Left-to-Right Isolate (LRI..PDI)
 * for non-DOM plain-text contexts (notifications, MediaSession titles, exports).
 */
export function isolateLtr(text: string): string {
  return `\u2066${text}\u2069`;
}
