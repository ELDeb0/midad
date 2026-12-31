import {validateEmail, type ValidationResult} from '../../account/utils/accountValidation';

export type FeedbackType =
  | 'complaint'
  | 'suggestion'
  | 'bug'
  | 'content_correction';

export interface FeedbackTypeOption {
  id: FeedbackType;
  labelAr: string;
}

export const FEEDBACK_TYPE_OPTIONS: readonly FeedbackTypeOption[] = [
  {id: 'complaint', labelAr: 'شكوى'},
  {id: 'suggestion', labelAr: 'اقتراح'},
  {id: 'bug', labelAr: 'خطأ تقني'},
  {id: 'content_correction', labelAr: 'تصحيح نص أو تفسير'},
] as const;

export const FEEDBACK_SUBJECT_MIN = 4;
export const FEEDBACK_SUBJECT_MAX = 100;
export const FEEDBACK_MESSAGE_MIN = 15;
export const FEEDBACK_MESSAGE_MAX = 1500;
export const FEEDBACK_NAME_MIN = 2;
export const FEEDBACK_NAME_MAX = 80;
export const FEEDBACK_EMAIL_MAX = 120;
export const FEEDBACK_CONTEXT_MAX = 120;

export const MIN_FILL_TIME_MS = 2500;
export const FEEDBACK_COOLDOWN_MS = 60_000;
export const FEEDBACK_HOURLY_WINDOW_MS = 3_600_000;
export const FEEDBACK_HOURLY_LIMIT = 5;

export const FEEDBACK_RATE_STORAGE_KEY = 'midad:feedback_rate:v1';
export const FEEDBACK_DRAFT_STORAGE_KEY = 'midad:feedback_draft:v1';

const CONTROL_SINGLE_LINE_REGEX = /[\u0000-\u001F\u007F]/g;
const CONTROL_MULTI_LINE_REGEX = /[\u0000-\u0009\u000B-\u001F\u007F]/g;
const BIDI_OVERRIDE_REGEX = /[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const HTML_TAG_REGEX = /<[^>]*>/g;
const URL_LIKE_REGEX = /(https?:\/\/|www\.|\.[a-z]{2,}\/)/i;
const DIGIT_REGEX = /[0-9\u0660-\u0669\u06F0-\u06F9]/;
const NAME_WORD_REGEX = /^[\p{L}][\p{L}\p{Mn}'-]*$/u;
const LETTER_REGEX = /\p{L}/gu;
const REPEATED_CHAR_RUN_REGEX = /(.)\1{2,}/u;
const RULE_EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export type FeedbackSenderGender = 'male' | 'female' | 'unspecified';

export interface AuthoritativeFeedbackIdentity {
  senderName: string;
  senderGender: FeedbackSenderGender;
  contactEmail: string;
  needsProfileName: boolean;
}

export interface FeedbackDraft {
  type: FeedbackType;
  subject: string;
  message: string;
  includeContext: boolean;
  savedAt: number;
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Restricted storage context
  }
  return null;
}

export function isValidFeedbackType(value: unknown): value is FeedbackType {
  return (
    value === 'complaint' ||
    value === 'suggestion' ||
    value === 'bug' ||
    value === 'content_correction'
  );
}

/**
 * Strips HTML tags, control chars, and BiDi override marks from single-line text.
 */
export function sanitizeFeedbackSingleLine(raw: string): string {
  return String(raw ?? '')
    .replace(CONTROL_SINGLE_LINE_REGEX, ' ')
    .replace(BIDI_OVERRIDE_REGEX, '')
    .replace(HTML_TAG_REGEX, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Strips HTML tags, control chars, and BiDi override marks while keeping clean paragraph breaks.
 */
export function sanitizeFeedbackMultiline(raw: string): string {
  return String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_MULTI_LINE_REGEX, '')
    .replace(BIDI_OVERRIDE_REGEX, '')
    .replace(HTML_TAG_REGEX, '')
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Resolves the authoritative signed-in user identity attached to a feedback submission.
 * Preserves the exact token email string so `contactEmail == request.auth.token.email` passes rules.
 */
export function deriveFeedbackSenderIdentity(input: {
  firestoreDisplayName?: string | null;
  authDisplayName?: string | null;
  tokenEmail?: string | null;
  rawGender?: unknown;
}): AuthoritativeFeedbackIdentity {
  const contactEmail = String(input.tokenEmail ?? '')
    .replace(CONTROL_SINGLE_LINE_REGEX, '')
    .replace(BIDI_OVERRIDE_REGEX, '')
    .trim()
    .slice(0, FEEDBACK_EMAIL_MAX);

  const firestoreName = sanitizeFeedbackSingleLine(input.firestoreDisplayName ?? '');
  const authName = sanitizeFeedbackSingleLine(input.authDisplayName ?? '');
  const emailLocalPart = contactEmail.includes('@')
    ? sanitizeFeedbackSingleLine(contactEmail.split('@')[0] ?? '')
    : '';

  const chosenRaw =
    firestoreName.length >= FEEDBACK_NAME_MIN
      ? firestoreName
      : authName.length >= FEEDBACK_NAME_MIN
        ? authName
        : emailLocalPart;

  const senderName = chosenRaw.slice(0, FEEDBACK_NAME_MAX).trim();
  const senderGender: FeedbackSenderGender =
    input.rawGender === 'male'
      ? 'male'
      : input.rawGender === 'female'
        ? 'female'
        : 'unspecified';

  return {
    senderName,
    senderGender,
    contactEmail,
    needsProfileName: senderName.length < FEEDBACK_NAME_MIN || contactEmail.length < 3,
  };
}

export function validateFeedbackSubject(raw: string): ValidationResult {
  const normalized = sanitizeFeedbackSingleLine(raw);
  if (!normalized) {
    return {
      valid: false,
      normalized: '',
      errorAr: 'يرجى كتابة عنوان مختصر يوضح موضوع الرسالة.',
    };
  }
  if (normalized.length < FEEDBACK_SUBJECT_MIN) {
    return {
      valid: false,
      normalized,
      errorAr: 'العنوان قصير جداً؛ يرجى كتابة ٤ أحرف على الأقل.',
    };
  }
  if (normalized.length > FEEDBACK_SUBJECT_MAX) {
    return {
      valid: false,
      normalized: normalized.slice(0, FEEDBACK_SUBJECT_MAX),
      errorAr: 'العنوان أطول من الحد المسموح (١٠٠ حرف كحد أقصى).',
    };
  }
  return {valid: true, normalized, errorAr: null};
}

export function validateFeedbackMessage(raw: string): ValidationResult {
  const normalized = sanitizeFeedbackMultiline(raw);
  if (!normalized) {
    return {
      valid: false,
      normalized: '',
      errorAr: 'يرجى كتابة تفاصيل الشكوى أو الاقتراح.',
    };
  }
  if (normalized.length < FEEDBACK_MESSAGE_MIN) {
    return {
      valid: false,
      normalized,
      errorAr: 'يرجى كتابة ١٥ حرفاً على الأقل لتصل الفكرة بوضوح.',
    };
  }
  if (normalized.length > FEEDBACK_MESSAGE_MAX) {
    return {
      valid: false,
      normalized: normalized.slice(0, FEEDBACK_MESSAGE_MAX),
      errorAr: 'نص الرسالة تجاوز الحد الأقصى المسموح (١٥٠٠ حرف).',
    };
  }
  return {valid: true, normalized, errorAr: null};
}

/**
 * Validates optional sender name: empty is valid; otherwise 2..60 real Arabic/Latin letters only
 * (no digits, emojis, symbols, URLs, HTML tags, or degenerate repeated characters).
 */
export function validateFeedbackSenderName(raw: string): ValidationResult {
  const stripped = String(raw ?? '')
    .replace(CONTROL_SINGLE_LINE_REGEX, ' ')
    .replace(BIDI_OVERRIDE_REGEX, '');

  if (!stripped.trim()) {
    return {valid: true, normalized: '', errorAr: null};
  }

  if (HTML_TAG_REGEX.test(stripped) || URL_LIKE_REGEX.test(stripped)) {
    return {
      valid: false,
      normalized: stripped.trim(),
      errorAr: 'يرجى كتابة اسم حقيقي بدون روابط أو وسوم.',
    };
  }

  const normalized = stripped.replace(/\s+/g, ' ').trim();
  if (normalized.length < FEEDBACK_NAME_MIN) {
    return {
      valid: false,
      normalized,
      errorAr: 'إذا أدخلت الاسم، يرجى أن يكون حرفين على الأقل.',
    };
  }
  if (normalized.length > FEEDBACK_NAME_MAX) {
    return {
      valid: false,
      normalized,
      errorAr: 'الاسم طويل جداً؛ الحد الأقصى ٦٠ حرفاً.',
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
  for (const word of words) {
    if (!NAME_WORD_REGEX.test(word)) {
      return {
        valid: false,
        normalized,
        errorAr: 'يرجى استخدام حروف عربية أو إنجليزية فقط دون رموز أو إيموجي.',
      };
    }
    const letters = word.match(LETTER_REGEX) ?? [];
    if (/['-]$/.test(word) || /['-]{2,}/.test(word)) {
      return {
        valid: false,
        normalized,
        errorAr: 'يرجى مراجعة صيغة الاسم وإزالة العلامات غير الضرورية.',
      };
    }
    const uniqueLetters = new Set(letters.map((ch) => ch.toLowerCase()));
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
 * Validates optional contact email (empty is valid; otherwise strict email <= 120 chars).
 */
export function validateFeedbackEmail(raw: string): ValidationResult {
  const cleaned = String(raw ?? '')
    .replace(CONTROL_SINGLE_LINE_REGEX, '')
    .replace(BIDI_OVERRIDE_REGEX, '')
    .trim();

  if (!cleaned) {
    return {valid: true, normalized: '', errorAr: null};
  }

  const res = validateEmail(cleaned);
  if (!res.valid) {
    return res;
  }
  if (res.normalized.length > FEEDBACK_EMAIL_MAX || !RULE_EMAIL_REGEX.test(res.normalized)) {
    return {
      valid: false,
      normalized: res.normalized,
      errorAr: 'البريد الإلكتروني طويل جداً أو صيغته غير صحيحة.',
    };
  }
  return res;
}

/**
 * Sanitizes an optional local route context string (e.g. '/read/18/10').
 * Rejects external URLs, protocol schemes, and HTML/BiDi characters.
 */
export function sanitizeContextRef(raw: string | null | undefined): string {
  const cleaned = sanitizeFeedbackSingleLine(raw ?? '');
  if (!cleaned || !cleaned.startsWith('/') || cleaned.startsWith('//')) {
    return '';
  }
  if (/[:\\<>]/.test(cleaned)) {
    return '';
  }
  return cleaned.slice(0, FEEDBACK_CONTEXT_MAX);
}

/**
 * Blocks automated instant submissions sent faster than MIN_FILL_TIME_MS after mount.
 */
export function checkFillTimeGuard(
  mountedAt: number,
  now = Date.now()
): {ok: boolean; remainingMs: number} {
  const elapsed = now - mountedAt;
  if (elapsed >= MIN_FILL_TIME_MS) {
    return {ok: true, remainingMs: 0};
  }
  return {ok: false, remainingMs: Math.max(0, MIN_FILL_TIME_MS - elapsed)};
}

export interface RateLimitDecision {
  allowed: boolean;
  remainingCooldownSec: number;
  hourlyExceeded: boolean;
  remainingHourWaitMin: number;
  recentTimestamps: number[];
}

/**
 * Pure rate-limiter: enforces 60s cooldown between submissions and 5 submissions/hour cap.
 */
export function evaluateRateLimit(
  rawTimestamps: readonly number[],
  now = Date.now()
): RateLimitDecision {
  const cutoff = now - FEEDBACK_HOURLY_WINDOW_MS;
  const recent = rawTimestamps
    .filter((ts) => typeof ts === 'number' && Number.isFinite(ts) && ts > cutoff && ts <= now + 5000)
    .sort((a, b) => a - b);

  if (recent.length > 0) {
    const latest = recent[recent.length - 1];
    const elapsedSinceLatest = now - latest;
    if (elapsedSinceLatest < FEEDBACK_COOLDOWN_MS) {
      const remainingCooldownSec = Math.max(
        1,
        Math.ceil((FEEDBACK_COOLDOWN_MS - elapsedSinceLatest) / 1000)
      );
      return {
        allowed: false,
        remainingCooldownSec,
        hourlyExceeded: false,
        remainingHourWaitMin: 0,
        recentTimestamps: recent,
      };
    }
  }

  if (recent.length >= FEEDBACK_HOURLY_LIMIT) {
    const oldestInWindow = recent[recent.length - FEEDBACK_HOURLY_LIMIT];
    const msUntilFree = Math.max(1000, oldestInWindow + FEEDBACK_HOURLY_WINDOW_MS - now);
    return {
      allowed: false,
      remainingCooldownSec: 0,
      hourlyExceeded: true,
      remainingHourWaitMin: Math.max(1, Math.ceil(msUntilFree / 60_000)),
      recentTimestamps: recent,
    };
  }

  return {
    allowed: true,
    remainingCooldownSec: 0,
    hourlyExceeded: false,
    remainingHourWaitMin: 0,
    recentTimestamps: recent,
  };
}

export function readFeedbackRateTimestamps(
  storage: StorageLike | null = getDefaultStorage()
): number[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(FEEDBACK_RATE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  } catch {
    return [];
  }
}

export function recordFeedbackSubmissionTimestamp(
  now = Date.now(),
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    const {recentTimestamps} = evaluateRateLimit(readFeedbackRateTimestamps(storage), now);
    const updated = [...recentTimestamps, now].slice(-FEEDBACK_HOURLY_LIMIT);
    storage.setItem(FEEDBACK_RATE_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // Ignore restricted storage contexts
  }
}

export function saveFeedbackDraft(
  draft: Omit<FeedbackDraft, 'savedAt'>,
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    const payload: FeedbackDraft = {
      type: isValidFeedbackType(draft.type) ? draft.type : 'suggestion',
      subject: String(draft.subject ?? '').slice(0, FEEDBACK_SUBJECT_MAX),
      message: String(draft.message ?? '').slice(0, FEEDBACK_MESSAGE_MAX),
      includeContext: Boolean(draft.includeContext),
      savedAt: Date.now(),
    };
    storage.setItem(FEEDBACK_DRAFT_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadFeedbackDraft(
  storage: StorageLike | null = getDefaultStorage()
): FeedbackDraft | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(FEEDBACK_DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FeedbackDraft>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      type: isValidFeedbackType(parsed.type) ? parsed.type : 'suggestion',
      subject: typeof parsed.subject === 'string' ? parsed.subject : '',
      message: typeof parsed.message === 'string' ? parsed.message : '',
      includeContext: Boolean(parsed.includeContext),
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : Date.now(),
    };
  } catch {
    return null;
  }
}

export function clearFeedbackDraft(
  storage: StorageLike | null = getDefaultStorage()
): void {
  if (!storage) return;
  try {
    storage.removeItem(FEEDBACK_DRAFT_STORAGE_KEY);
  } catch {
    // Ignore
  }
}
