export type GenderOption = 'male' | 'female';

export type PasswordStrengthLevel = 'weak' | 'fair' | 'strong' | 'excellent';

export interface ValidationResult {
  valid: boolean;
  normalized: string;
  errorAr: string | null;
}

export interface PasswordRuleStatus {
  minLength: boolean;
  hasUpperAndLower: boolean;
  hasDigit: boolean;
  hasSpecial: boolean;
  notSpacesOnly: boolean;
  notContainingEmail: boolean;
  recommendedLength: boolean;
}

export interface PasswordEvaluation {
  valid: boolean;
  rules: PasswordRuleStatus;
  score: 0 | 1 | 2 | 3 | 4;
  level: PasswordStrengthLevel;
  labelAr: string;
  errorAr: string | null;
}

const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/g;
const BIDI_INVISIBLE_REGEX = /[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const HTML_TAG_REGEX = /<[^>]*>/g;
const URL_LIKE_REGEX = /(https?:\/\/|www\.|\.[a-z]{2,}\/)/i;
const DIGIT_REGEX = /[0-9\u0660-\u0669\u06F0-\u06F9]/;
const WORD_REGEX = /^[\p{L}][\p{L}'-]*$/u;
const LETTER_REGEX = /\p{L}/gu;
const REPEATED_CHAR_RUN_REGEX = /(.)\1{2,}/u;
const EMAIL_REGEX = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;
const SPECIAL_CHAR_REGEX = /[!@#$%^&*()_+\-=[\]{}|;:',.<>?/\\`~]/;

/**
 * Strips HTML tags and control characters and collapses extraneous spaces.
 */
export function sanitizePlainText(input: string, maxLen = 160): string {
  return String(input ?? '')
    .replace(CONTROL_CHAR_REGEX, '')
    .replace(BIDI_INVISIBLE_REGEX, '')
    .replace(HTML_TAG_REGEX, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Validates a real full name (at least 2 Unicode Arabic/Latin words, no digits, symbols, emojis, URLs, HTML, or repeated junk).
 */
export function validateDisplayName(raw: string): ValidationResult {
  const input = String(raw ?? '')
    .replace(CONTROL_CHAR_REGEX, '')
    .replace(BIDI_INVISIBLE_REGEX, '');
  if (!input.trim()) {
    return {
      valid: false,
      normalized: '',
      errorAr: 'يرجى إدخال الاسم الكامل (الاسم الأول واسم العائلة).',
    };
  }

  if (HTML_TAG_REGEX.test(input) || URL_LIKE_REGEX.test(input)) {
    return {
      valid: false,
      normalized: input.trim(),
      errorAr: 'يرجى كتابة اسم حقيقي بدون روابط أو وسوم.',
    };
  }

  const normalized = input.replace(/\s+/g, ' ').trim();
  if (normalized.length > 80) {
    return {
      valid: false,
      normalized,
      errorAr: 'الاسم طويل جداً؛ الحد الأقصى ٨٠ حرفاً.',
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
      errorAr: 'يرجى إدخال كلمتين على الأقل (مثال: عمر سعيد أو Omar Said).',
    };
  }

  for (const word of words) {
    if (!WORD_REGEX.test(word)) {
      return {
        valid: false,
        normalized,
        errorAr: 'يرجى استخدام حروف عربية أو إنجليزية فقط دون رموز أو إيموجي.',
      };
    }

    const letters = word.match(LETTER_REGEX) ?? [];
    if (letters.length < 2) {
      return {
        valid: false,
        normalized,
        errorAr: 'كل جزء من الاسم يجب أن يتكون من حرفين على الأقل.',
      };
    }

    // Reject trailing punctuation or doubled internal punctuation
    if (/['-]$/.test(word) || /['-]{2,}/.test(word)) {
      return {
        valid: false,
        normalized,
        errorAr: 'يرجى مراجعة صيغة الاسم وإزالة العلامات غير الضرورية.',
      };
    }

    // Reject degenerate repeated characters (e.g. "ااا", "aaa", "بب")
    const uniqueLetters = new Set(letters.map((ch) => ch.toLowerCase()));
    if (REPEATED_CHAR_RUN_REGEX.test(word) || uniqueLetters.size < 2) {
      return {
        valid: false,
        normalized,
        errorAr: 'يرجى إدخال اسم حقيقي واضح غير مكوّن من حروف مكررة.',
      };
    }
  }

  if (normalized.length < 5) {
    return {
      valid: false,
      normalized,
      errorAr: 'الاسم قصير جداً؛ يرجى إدخال الاسم الكامل.',
    };
  }

  return {valid: true, normalized, errorAr: null};
}

/**
 * Validates and normalizes an email address (trimmed, lowercase, invisible BiDi marks stripped).
 */
export function validateEmail(raw: string): ValidationResult {
  const cleaned = String(raw ?? '')
    .replace(CONTROL_CHAR_REGEX, '')
    .replace(BIDI_INVISIBLE_REGEX, '')
    .trim()
    .toLowerCase();
  if (!cleaned) {
    return {
      valid: false,
      normalized: '',
      errorAr: 'يرجى إدخال البريد الإلكتروني.',
    };
  }
  if (cleaned.length > 160 || /\s/.test(cleaned) || !EMAIL_REGEX.test(cleaned)) {
    return {
      valid: false,
      normalized: cleaned,
      errorAr: 'صيغة البريد الإلكتروني غير صحيحة؛ يرجى التأكد من كتابته مثل name@example.com.',
    };
  }
  return {valid: true, normalized: cleaned, errorAr: null};
}

/**
 * Evaluates password strength and strict complexity rules.
 */
export function evaluatePassword(password: string, email = ''): PasswordEvaluation {
  const raw = String(password ?? '');
  const notSpacesOnly = raw.trim().length > 0;
  const minLength = raw.length >= 8;
  const recommendedLength = raw.length >= 10;
  const hasUpper = /[A-Z]/.test(raw);
  const hasLower = /[a-z]/.test(raw);
  const hasUpperAndLower = hasUpper && hasLower;
  const hasDigit = /[0-9]/.test(raw);
  const hasSpecial = SPECIAL_CHAR_REGEX.test(raw);

  const emailUser = email.split('@')[0]?.trim().toLowerCase() ?? '';
  const notContainingEmail =
    emailUser.length < 3 || !raw.toLowerCase().includes(emailUser);

  const rules: PasswordRuleStatus = {
    minLength,
    recommendedLength,
    hasUpperAndLower,
    hasDigit,
    hasSpecial,
    notSpacesOnly,
    notContainingEmail,
  };

  let passedCount = 0;
  if (minLength) passedCount += 1;
  if (hasUpperAndLower) passedCount += 1;
  if (hasDigit) passedCount += 1;
  if (hasSpecial) passedCount += 1;

  let score: 0 | 1 | 2 | 3 | 4 = 0;
  let level: PasswordStrengthLevel = 'weak';
  let labelAr = 'ضعيفة';

  if (passedCount <= 1 || !notSpacesOnly || !notContainingEmail) {
    score = raw.length > 0 ? 1 : 0;
    level = 'weak';
    labelAr = 'ضعيفة';
  } else if (passedCount === 2 || passedCount === 3) {
    score = passedCount === 2 ? 2 : 3;
    level = passedCount === 2 ? 'fair' : 'strong';
    labelAr = passedCount === 2 ? 'متوسطة' : 'قوية';
  } else {
    score = 4;
    level = recommendedLength ? 'excellent' : 'strong';
    labelAr = recommendedLength ? 'ممتازة' : 'قوية';
  }

  const valid =
    notSpacesOnly &&
    minLength &&
    hasUpperAndLower &&
    hasDigit &&
    hasSpecial &&
    notContainingEmail;

  let errorAr: string | null = null;
  if (!raw) {
    errorAr = 'يرجى إدخال كلمة المرور.';
  } else if (!notSpacesOnly) {
    errorAr = 'كلمة المرور لا يمكن أن تكون مسافات فقط.';
  } else if (!minLength) {
    errorAr = 'كلمة المرور يجب أن تتكون من ٨ أحرف على الأقل.';
  } else if (!hasUpperAndLower) {
    errorAr = 'أضف حرفاً إنجليزياً كبيراً (A-Z) وحرفاً صغيراً (a-z).';
  } else if (!hasDigit) {
    errorAr = 'أضف رقماً واحداً على الأقل (0-9).';
  } else if (!hasSpecial) {
    errorAr = 'أضف رمزاً خاصاً واحداً على الأقل مثل ! @ # $ % *';
  } else if (!notContainingEmail) {
    errorAr = 'تجنّب تضمين اسم بريدك الإلكتروني داخل كلمة المرور.';
  }

  return {
    valid,
    rules,
    score,
    level,
    labelAr,
    errorAr,
  };
}

export function validatePasswordConfirm(
  password: string,
  confirmPassword: string
): string | null {
  if (!confirmPassword) {
    return 'يرجى إعادة كتابة كلمة المرور للتأكيد.';
  }
  if (password !== confirmPassword) {
    return 'كلمتا المرور غير متطابقتين.';
  }
  return null;
}

export function isValidGender(value: unknown): value is GenderOption {
  return value === 'male' || value === 'female';
}

/**
 * Exponential client cooldown backoff after 5 consecutive failed attempts.
 */
export function getCooldownSeconds(failedAttempts: number): number {
  if (failedAttempts < 5) return 0;
  const step = failedAttempts - 5;
  return Math.min(300, 15 * 2 ** step);
}
