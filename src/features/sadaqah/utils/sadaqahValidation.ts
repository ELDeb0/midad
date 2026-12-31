import type {DeceasedGender} from '../../../data/deceasedDuas';
import type {StorageLike} from '../../feedback/utils/feedbackValidation';

export const SADAQAH_NAME_MIN = 5;
export const SADAQAH_NAME_MAX = 80;
export const SADAQAH_SHORT_DUA_MAX = 120;
export const SADAQAH_REVIEW_NOTE_MAX = 300;
export const SADAQAH_RAW_IMAGE_MAX_BYTES = 8 * 1024 * 1024; // 8 MB input ceiling
export const SADAQAH_DATA_URL_TARGET_BYTES = 110 * 1024; // target <= 110 KB binary
export const SADAQAH_DATA_URL_MAX_BYTES = 140 * 1024; // hard binary cap <= 140 KB
export const SADAQAH_DATA_URL_MAX_CHARS = 190_000; // strictly under 200,000 firestore rule cap

export const SADAQAH_MIN_FILL_TIME_MS = 2500;
export const SADAQAH_COOLDOWN_MS = 60_000;
export const SADAQAH_DAILY_WINDOW_MS = 24 * 60 * 60 * 1000;
export const SADAQAH_DAILY_LIMIT = 3;

export const SADAQAH_RATE_STORAGE_KEY = 'midad:sadaqah_rate:v1';
export const SADAQAH_DRAFT_STORAGE_KEY = 'midad:sadaqah_draft:v1';

export const ALLOWED_SADAQAH_IMAGE_TYPES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const CONTROL_SINGLE_LINE_REGEX = /[\u0000-\u001F\u007F]/g;
const BIDI_OVERRIDE_REGEX = /[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const HTML_TAG_REGEX = /<[^>]*>/g;
const URL_LIKE_REGEX = /(https?:\/\/|www\.|\.[a-z]{2,}\/)/i;
const DIGIT_REGEX = /[0-9\u0660-\u0669\u06F0-\u06F9]/;
const NAME_WORD_REGEX = /^[\p{L}][\p{L}\p{Mn}'-]*$/u;
const LETTER_REGEX = /\p{L}/gu;
const REPEATED_CHAR_RUN_REGEX = /(.)\1{2,}/u;
const DATA_URL_IMAGE_REGEX = /^data:image\/(webp|jpeg);base64,[A-Za-z0-9+/=]+$/;

export interface SadaqahValidationResult {
  valid: boolean;
  normalized: string;
  errorAr: string | null;
}

export interface SadaqahDraft {
  deceasedName: string;
  deceasedGender: DeceasedGender;
  shortDua: string;
  consentConfirmed: boolean;
  savedAt: number;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Restricted storage environment
  }
  return null;
}

export function sanitizeSadaqahSingleLine(raw: string): string {
  return String(raw ?? '')
    .replace(CONTROL_SINGLE_LINE_REGEX, ' ')
    .replace(BIDI_OVERRIDE_REGEX, '')
    .replace(HTML_TAG_REGEX, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeArabicForSearch(raw: string): string {
  return sanitizeSadaqahSingleLine(raw)
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي');
}

/**
 * Validates full deceased name: 2+ real Arabic/Latin words, 5..80 chars,
 * strictly rejecting digits, emojis, URLs, symbols, HTML tags, and junk repetition.
 */
export function validateDeceasedName(raw: string): SadaqahValidationResult {
  const stripped = String(raw ?? '')
    .replace(CONTROL_SINGLE_LINE_REGEX, ' ')
    .replace(BIDI_OVERRIDE_REGEX, '');

  if (!stripped.trim()) {
    return {
      valid: false,
      normalized: '',
      errorAr: 'يرجى إدخال اسم المتوفى كاملاً.',
    };
  }

  if (HTML_TAG_REGEX.test(stripped) || URL_LIKE_REGEX.test(stripped)) {
    return {
      valid: false,
      normalized: sanitizeSadaqahSingleLine(stripped),
      errorAr: 'يرجى كتابة اسم حقيقي بدون روابط أو وسوم.',
    };
  }

  const normalized = stripped.replace(/\s+/g, ' ').trim();
  if (normalized.length < SADAQAH_NAME_MIN) {
    return {
      valid: false,
      normalized,
      errorAr: 'يرجى كتابة الاسم كاملاً (٥ أحرف على الأقل وكلمتين).',
    };
  }
  if (normalized.length > SADAQAH_NAME_MAX) {
    return {
      valid: false,
      normalized: normalized.slice(0, SADAQAH_NAME_MAX),
      errorAr: 'الاسم أطول من الحد المسموح (٨٠ حرفاً).',
    };
  }
  if (DIGIT_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      errorAr: 'الاسم يجب أن يحتوي على حروف فقط بدون أرقام.',
    };
  }

  const words = normalized.split(' ').filter(Boolean);
  if (words.length < 2) {
    return {
      valid: false,
      normalized,
      errorAr: 'يرجى كتابة الاسم الثنائي على الأقل (مثل: محمد عبد الله).',
    };
  }

  for (const word of words) {
    if (!NAME_WORD_REGEX.test(word)) {
      return {
        valid: false,
        normalized,
        errorAr: 'يرجى استخدام حروف عربية أو إنجليزية فقط دون رموز أو إيموجي.',
      };
    }
    if (/['-]$/.test(word) || /['-]{2,}/.test(word)) {
      return {
        valid: false,
        normalized,
        errorAr: 'يرجى مراجعة صيغة الاسم وإزالة العلامات غير الضرورية.',
      };
    }
    const letters = word.match(LETTER_REGEX) ?? [];
    const uniqueLetters = new Set(letters.map((c) => c.toLowerCase()));
    if (
      REPEATED_CHAR_RUN_REGEX.test(word) ||
      (letters.length >= 2 && uniqueLetters.size < 2)
    ) {
      return {
        valid: false,
        normalized,
        errorAr: 'يرجى إدخال اسم واضح غير مكوّن من حروف مكررة.',
      };
    }
  }

  return {valid: true, normalized, errorAr: null};
}

/**
 * Validates optional passing date or brief respectful dua note (<= 120 chars).
 */
export function validateShortDua(raw: string): SadaqahValidationResult {
  const source = String(raw ?? '')
    .replace(CONTROL_SINGLE_LINE_REGEX, ' ')
    .replace(BIDI_OVERRIDE_REGEX, '');

  if (!source.trim()) {
    return {valid: true, normalized: '', errorAr: null};
  }

  if (HTML_TAG_REGEX.test(source) || URL_LIKE_REGEX.test(source)) {
    return {
      valid: false,
      normalized: sanitizeSadaqahSingleLine(source),
      errorAr: 'يُمنع إدراج روابط أو وسوم في عبارة الدعاء المختصرة.',
    };
  }

  const normalized = source.replace(/\s+/g, ' ').trim();
  if (normalized.length > SADAQAH_SHORT_DUA_MAX) {
    return {
      valid: false,
      normalized: normalized.slice(0, SADAQAH_SHORT_DUA_MAX),
      errorAr: 'العبارة أطول من الحد المسموح (١٢٠ حرفاً).',
    };
  }

  return {valid: true, normalized, errorAr: null};
}

export function validatePhotoDataUrl(raw: string): boolean {
  if (!raw || typeof raw !== 'string') return false;
  if (raw.length > SADAQAH_DATA_URL_MAX_CHARS) return false;
  return DATA_URL_IMAGE_REGEX.test(raw);
}

export function getNameInitials(name: string): string {
  const words = sanitizeSadaqahSingleLine(name).split(' ').filter(Boolean);
  if (words.length === 0) return 'م';
  if (words.length === 1) return words[0].slice(0, 1);
  return `${words[0].slice(0, 1)} ${words[1].slice(0, 1)}`;
}

export function checkSadaqahFillTimeGuard(
  mountedAt: number,
  now = Date.now()
): {ok: boolean; remainingMs: number} {
  const elapsed = now - mountedAt;
  if (elapsed >= SADAQAH_MIN_FILL_TIME_MS) {
    return {ok: true, remainingMs: 0};
  }
  return {ok: false, remainingMs: Math.max(0, SADAQAH_MIN_FILL_TIME_MS - elapsed)};
}

export interface SadaqahRateLimitDecision {
  allowed: boolean;
  remainingCooldownSec: number;
  dailyExceeded: boolean;
  remainingWaitHours: number;
  recentTimestamps: number[];
}

export function evaluateSadaqahRateLimit(
  rawTimestamps: readonly number[],
  now = Date.now()
): SadaqahRateLimitDecision {
  const cutoff = now - SADAQAH_DAILY_WINDOW_MS;
  const recent = rawTimestamps
    .filter((ts) => typeof ts === 'number' && Number.isFinite(ts) && ts > cutoff && ts <= now + 5000)
    .sort((a, b) => a - b);

  if (recent.length > 0) {
    const latest = recent[recent.length - 1];
    const elapsed = now - latest;
    if (elapsed < SADAQAH_COOLDOWN_MS) {
      return {
        allowed: false,
        remainingCooldownSec: Math.max(1, Math.ceil((SADAQAH_COOLDOWN_MS - elapsed) / 1000)),
        dailyExceeded: false,
        remainingWaitHours: 0,
        recentTimestamps: recent,
      };
    }
  }

  if (recent.length >= SADAQAH_DAILY_LIMIT) {
    const oldest = recent[recent.length - SADAQAH_DAILY_LIMIT];
    const msLeft = Math.max(60_000, oldest + SADAQAH_DAILY_WINDOW_MS - now);
    return {
      allowed: false,
      remainingCooldownSec: 0,
      dailyExceeded: true,
      remainingWaitHours: Math.max(1, Math.ceil(msLeft / (60 * 60 * 1000))),
      recentTimestamps: recent,
    };
  }

  return {
    allowed: true,
    remainingCooldownSec: 0,
    dailyExceeded: false,
    remainingWaitHours: 0,
    recentTimestamps: recent,
  };
}

export function readSadaqahRateTimestamps(
  uid: string,
  storage: StorageLike | null = getDefaultStorage()
): number[] {
  if (!storage || !uid) return [];
  try {
    const raw = storage.getItem(`${SADAQAH_RATE_STORAGE_KEY}:${uid}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  } catch {
    return [];
  }
}

export function recordSadaqahSubmissionTimestamp(
  uid: string,
  now = Date.now(),
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage || !uid) return;
  try {
    const {recentTimestamps} = evaluateSadaqahRateLimit(
      readSadaqahRateTimestamps(uid, storage),
      now
    );
    const updated = [...recentTimestamps, now].slice(-SADAQAH_DAILY_LIMIT);
    storage.setItem(`${SADAQAH_RATE_STORAGE_KEY}:${uid}`, JSON.stringify(updated));
  } catch {
    // Ignore storage errors
  }
}

export function saveSadaqahDraft(
  draft: Omit<SadaqahDraft, 'savedAt'>,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    const payload: SadaqahDraft = {
      deceasedName: String(draft.deceasedName ?? '').slice(0, SADAQAH_NAME_MAX),
      deceasedGender: draft.deceasedGender === 'female' ? 'female' : 'male',
      shortDua: String(draft.shortDua ?? '').slice(0, SADAQAH_SHORT_DUA_MAX),
      consentConfirmed: Boolean(draft.consentConfirmed),
      savedAt: Date.now(),
    };
    storage.setItem(SADAQAH_DRAFT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore
  }
}

export function loadSadaqahDraft(
  storage: StorageLike | null = getDefaultStorage()
): SadaqahDraft | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(SADAQAH_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SadaqahDraft>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      deceasedName: typeof parsed.deceasedName === 'string' ? parsed.deceasedName : '',
      deceasedGender: parsed.deceasedGender === 'female' ? 'female' : 'male',
      shortDua: typeof parsed.shortDua === 'string' ? parsed.shortDua : '',
      consentConfirmed: Boolean(parsed.consentConfirmed),
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function clearSadaqahDraft(
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(SADAQAH_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
