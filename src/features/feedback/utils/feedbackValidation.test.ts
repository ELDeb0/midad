import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FEEDBACK_COOLDOWN_MS,
  FEEDBACK_HOURLY_LIMIT,
  MIN_FILL_TIME_MS,
  checkFillTimeGuard,
  clearFeedbackDraft,
  deriveFeedbackSenderIdentity,
  evaluateRateLimit,
  loadFeedbackDraft,
  recordFeedbackSubmissionTimestamp,
  sanitizeContextRef,
  sanitizeFeedbackMultiline,
  sanitizeFeedbackSingleLine,
  saveFeedbackDraft,
  validateFeedbackEmail,
  validateFeedbackMessage,
  validateFeedbackSenderName,
  validateFeedbackSubject,
  type StorageLike,
} from './feedbackValidation.ts';
import {resolveFeedbackContextInfo} from './feedbackContext.ts';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
}

test('sanitizers strip HTML tags, control chars, and BiDi override characters cleanly', () => {
  const rawSingle = '<b>عنوان</b>\u202E تجريبي\u0007   ممتاز';
  assert.equal(sanitizeFeedbackSingleLine(rawSingle), 'عنوان تجريبي ممتاز');

  const rawMulti = '<script>alert(1)</script>السطر الأول\u202A\n\n\n\nالسطر الثاني\u2066';
  assert.equal(sanitizeFeedbackMultiline(rawMulti), 'alert(1)السطر الأول\n\nالسطر الثاني');
});

test('subject and message validation enforce length boundaries cleanly', () => {
  assert.equal(validateFeedbackSubject('abc').valid, false);
  assert.equal(validateFeedbackSubject('<b>ab</b>').valid, false);
  assert.equal(validateFeedbackSubject('اقتراح تحسين البحث').valid, true);
  assert.equal(validateFeedbackSubject('أ'.repeat(101)).valid, false);

  assert.equal(validateFeedbackMessage('قصير جداً').valid, false);
  assert.equal(
    validateFeedbackMessage('هذه رسالة واضحة ومفصلة حول تحسين عرض التفسير.').valid,
    true
  );
  assert.equal(validateFeedbackMessage('ب'.repeat(1501)).valid, false);
});

test('optional senderName allows empty, allows real names, and rejects digits, emojis, URLs, and repeated junk', () => {
  assert.equal(validateFeedbackSenderName('').valid, true);
  assert.equal(validateFeedbackSenderName('   ').valid, true);
  assert.equal(validateFeedbackSenderName('عمر').valid, true);
  assert.equal(validateFeedbackSenderName('عمر   سامح').normalized, 'عمر سامح');
  assert.equal(validateFeedbackSenderName('قارئ مِداد').valid, true);
  assert.equal(validateFeedbackSenderName('Omar Said').valid, true);

  assert.equal(validateFeedbackSenderName('عمر 123').valid, false);
  assert.equal(validateFeedbackSenderName('عمر 👍').valid, false);
  assert.equal(validateFeedbackSenderName('https://spam.com').valid, false);
  assert.equal(validateFeedbackSenderName('ااااا').valid, false);
  assert.equal(validateFeedbackSenderName('aa').valid, false);
  assert.equal(validateFeedbackSenderName('أ').valid, false);
});

test('optional contactEmail allows empty and validates email syntax + max 120 length', () => {
  assert.equal(validateFeedbackEmail('').valid, true);
  assert.equal(validateFeedbackEmail('user@example.com').valid, true);
  assert.equal(validateFeedbackEmail('  USER@Example.COM\u202E ').normalized, 'user@example.com');
  assert.equal(validateFeedbackEmail('bad-email').valid, false);
  assert.equal(validateFeedbackEmail(`${'a'.repeat(112)}@test.com`).valid, false);
});

test('sanitizeContextRef only permits safe local SPA routes', () => {
  assert.equal(sanitizeContextRef('/read/18/10'), '/read/18/10');
  assert.equal(sanitizeContextRef('https://evil.com/phish'), '');
  assert.equal(sanitizeContextRef('//evil.com'), '');
  assert.equal(sanitizeContextRef('javascript:alert(1)'), '');
});

test('fill-time guard blocks instant submissions under 2.5s and allows normal submissions', () => {
  const mountedAt = 1_000_000;
  assert.equal(checkFillTimeGuard(mountedAt, mountedAt + 800).ok, false);
  assert.equal(checkFillTimeGuard(mountedAt, mountedAt + MIN_FILL_TIME_MS).ok, true);
});

test('rate limiter enforces 60s cooldown and 5 submissions/hour cap cleanly', () => {
  const now = 10_000_000;
  const justSent = [now - 15_000];
  const cooldownRes = evaluateRateLimit(justSent, now);
  assert.equal(cooldownRes.allowed, false);
  assert.equal(cooldownRes.remainingCooldownSec, 45);
  assert.equal(cooldownRes.hourlyExceeded, false);

  const afterCooldown = evaluateRateLimit([now - FEEDBACK_COOLDOWN_MS - 1000], now);
  assert.equal(afterCooldown.allowed, true);

  const fiveWithinHour = Array.from(
    {length: FEEDBACK_HOURLY_LIMIT},
    (_, idx) => now - (idx + 2) * 120_000
  );
  const capRes = evaluateRateLimit(fiveWithinHour, now);
  assert.equal(capRes.allowed, false);
  assert.equal(capRes.hourlyExceeded, true);
  assert.ok(capRes.remainingHourWaitMin >= 1);

  const storage = createMemoryStorage();
  recordFeedbackSubmissionTimestamp(now, storage);
  const blockedImmediately = evaluateRateLimit(
    JSON.parse(storage.getItem('midad:feedback_rate:v1') ?? '[]') as number[],
    now + 5000
  );
  assert.equal(blockedImmediately.allowed, false);
});

test('offline draft helper saves, loads, and clears cleanly without manual PII fields', () => {
  const storage = createMemoryStorage();
  saveFeedbackDraft(
    {
      type: 'bug',
      subject: 'مشكلة في التلاوة',
      message: 'تتوقف التلاوة عند الانتقال بين الصفحات في الوضع المرن.',
      includeContext: true,
    },
    storage
  );

  const loaded = loadFeedbackDraft(storage);
  assert.ok(loaded);
  assert.equal(loaded?.type, 'bug');
  assert.equal(loaded?.subject, 'مشكلة في التلاوة');
  assert.equal(loaded?.includeContext, true);
  assert.equal('senderName' in (loaded as object), false);
  assert.equal('contactEmail' in (loaded as object), false);

  clearFeedbackDraft(storage);
  assert.equal(loadFeedbackDraft(storage), null);
});

test('deriveFeedbackSenderIdentity resolves Firestore/Auth fallbacks, gender, and 80-char limits cleanly', () => {
  const fromFirestore = deriveFeedbackSenderIdentity({
    firestoreDisplayName: '<b>عمر سامح</b>\u202E',
    authDisplayName: 'اسم بديل',
    tokenEmail: 'Omar.User@example.com',
    rawGender: 'male',
  });
  assert.equal(fromFirestore.senderName, 'عمر سامح');
  assert.equal(fromFirestore.senderGender, 'male');
  assert.equal(fromFirestore.contactEmail, 'Omar.User@example.com');
  assert.equal(fromFirestore.needsProfileName, false);

  const missingDocFallback = deriveFeedbackSenderIdentity({
    firestoreDisplayName: '',
    authDisplayName: 'فاطمة الزهراء',
    tokenEmail: 'fatima@example.com',
    rawGender: undefined,
  });
  assert.equal(missingDocFallback.senderName, 'فاطمة الزهراء');
  assert.equal(missingDocFallback.senderGender, 'unspecified');
  assert.equal(missingDocFallback.needsProfileName, false);

  const emailPrefixFallback = deriveFeedbackSenderIdentity({
    firestoreDisplayName: '',
    authDisplayName: '',
    tokenEmail: 'qari.midad@example.com',
    rawGender: 'female',
  });
  assert.equal(emailPrefixFallback.senderName, 'qari.midad');
  assert.equal(emailPrefixFallback.senderGender, 'female');
  assert.equal(emailPrefixFallback.needsProfileName, false);

  const longTruncated = deriveFeedbackSenderIdentity({
    firestoreDisplayName: 'أ'.repeat(110),
    authDisplayName: '',
    tokenEmail: 'long@example.com',
    rawGender: 'unknown',
  });
  assert.equal(longTruncated.senderName.length, 80);
  assert.equal(longTruncated.senderGender, 'unspecified');

  const missingIdentity = deriveFeedbackSenderIdentity({
    firestoreDisplayName: 'a',
    authDisplayName: '',
    tokenEmail: 'x@y.com',
    rawGender: undefined,
  });
  assert.equal(missingIdentity.needsProfileName, true);
});

test('resolveFeedbackContextInfo returns null when absent and formats safe Arabic context labels when present', () => {
  assert.equal(resolveFeedbackContextInfo(undefined, undefined, true), null);
  assert.equal(resolveFeedbackContextInfo('', undefined, true), null);
  assert.equal(resolveFeedbackContextInfo('https://evil.com', undefined, true), null);

  const kahf = resolveFeedbackContextInfo('/read/18/10', undefined, true);
  assert.ok(kahf);
  assert.equal(kahf?.path, '/read/18/10');
  assert.ok(kahf?.labelAr.includes('الكهف'));

  const reciters = resolveFeedbackContextInfo('/reciters', undefined, true);
  assert.deepEqual(reciters, {path: '/reciters', labelAr: 'الشيوخ والتلاوات'});
});

