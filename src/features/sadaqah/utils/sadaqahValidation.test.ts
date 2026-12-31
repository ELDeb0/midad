import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SADAQAH_COOLDOWN_MS,
  SADAQAH_DAILY_LIMIT,
  SADAQAH_MIN_FILL_TIME_MS,
  checkSadaqahFillTimeGuard,
  clearSadaqahDraft,
  evaluateSadaqahRateLimit,
  getNameInitials,
  loadSadaqahDraft,
  normalizeArabicForSearch,
  recordSadaqahSubmissionTimestamp,
  sanitizeSadaqahSingleLine,
  saveSadaqahDraft,
  validateDeceasedName,
  validatePhotoDataUrl,
  validateShortDua,
} from './sadaqahValidation.ts';
import {
  DECEASED_DUAS,
  getDeceasedDuaText,
  getHonorificAr,
  getPersonalizedDeceasedDuas,
  getPrayActionLabelAr,
} from '../../../data/deceasedDuas.ts';
import type {StorageLike} from '../../feedback/utils/feedbackValidation.ts';

function createMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
}

test('deceasedDuas switches pronouns cleanly between male and female and inserts names respectfully', () => {
  const main = DECEASED_DUAS.find((d) => d.id === 'fp-muslim-main');
  assert.ok(main);
  assert.ok(getDeceasedDuaText(main, 'male').includes('لَهُ وَارْحَمْهُ'));
  assert.ok(getDeceasedDuaText(main, 'female').includes('لَهَا وَارْحَمْهَا'));

  const namedMale = getPersonalizedDeceasedDuas('أحمد عبد الله', 'male');
  assert.equal(namedMale.length, 3);
  assert.ok(namedMale[0].textAr.includes('أحمد عبد الله'));
  assert.ok(namedMale[0].textAr.includes('وَارْحَمْهُ'));

  const namedFemale = getPersonalizedDeceasedDuas('فاطمة محمود', 'female');
  assert.ok(namedFemale[0].textAr.includes('فاطمة محمود'));
  assert.ok(namedFemale[0].textAr.includes('وَارْحَمْهَا'));

  assert.equal(getHonorificAr('male'), 'رحمه الله');
  assert.equal(getHonorificAr('female'), 'رحمها الله');
  assert.equal(getPrayActionLabelAr('male'), 'ادعُ له بالرحمة');
  assert.equal(getPrayActionLabelAr('female'), 'ادعُ لها بالرحمة');

  // Verify zero emojis in all authentic deceased duas
  for (const dua of DECEASED_DUAS) {
    assert.equal(/\p{Extended_Pictographic}/u.test(dua.maleTextAr), false);
    assert.equal(/\p{Extended_Pictographic}/u.test(dua.femaleTextAr), false);
  }
});

test('validateDeceasedName enforces 2+ real words, 5..80 chars, and rejects digits, emojis, URLs, and junk', () => {
  assert.equal(validateDeceasedName('محمد عبد الله').valid, true);
  assert.equal(validateDeceasedName('فاطمة   السيد').normalized, 'فاطمة السيد');
  assert.equal(validateDeceasedName('أبو بكر مِداد').valid, true);
  assert.equal(validateDeceasedName('Omar Hassan').valid, true);

  assert.equal(validateDeceasedName('').valid, false);
  assert.equal(validateDeceasedName('أحمد').valid, false);
  assert.equal(validateDeceasedName('أ ب').valid, false);
  assert.equal(validateDeceasedName('أحمد 123').valid, false);
  assert.equal(validateDeceasedName('أحمد محمد 🤍').valid, false);
  assert.equal(validateDeceasedName('https://spam.com user').valid, false);
  assert.equal(validateDeceasedName('<b>أحمد علي</b>').valid, false);
  assert.equal(validateDeceasedName('أحمد ااااا').valid, false);
  assert.equal(validateDeceasedName('أحمد ' + 'ب'.repeat(80)).valid, false);
});

test('validateShortDua sanitizes text, permits empty, and rejects URLs/HTML or >120 chars', () => {
  assert.equal(validateShortDua('').valid, true);
  assert.equal(validateShortDua('توفي في رمضان ١٤٤٦ — نسألكم الدعاء').valid, true);
  assert.equal(validateShortDua('<b>دعاء</b>').valid, false);
  assert.equal(validateShortDua('https://example.com').valid, false);
  assert.equal(validateShortDua('م'.repeat(121)).valid, false);
  assert.equal(sanitizeSadaqahSingleLine('نص\u202E تجريبي\u0007'), 'نص تجريبي');
});

test('validatePhotoDataUrl strictly accepts bounded webp/jpeg base64 data URLs only', () => {
  assert.equal(validatePhotoDataUrl('data:image/webp;base64,UklGRh4AAABXRUJQ'), true);
  assert.equal(validatePhotoDataUrl('data:image/jpeg;base64,/9j/4AAQSkZJRg=='), true);
  assert.equal(validatePhotoDataUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(validatePhotoDataUrl('data:image/png;base64,iVBORw0KGgo='), false);
  assert.equal(validatePhotoDataUrl('javascript:alert(1)'), false);
  assert.equal(validatePhotoDataUrl(`data:image/webp;base64,${'A'.repeat(190_000)}`), false);
});

test('normalizeArabicForSearch and getNameInitials work cleanly', () => {
  assert.equal(normalizeArabicForSearch('إبراهيمُ مُحَمَّد'), 'ابراهيم محمد');
  assert.equal(normalizeArabicForSearch('فاطِمةُ المُنَى'), 'فاطمه المني');
  assert.equal(getNameInitials('عبد الرحمن صالح'), 'ع ا');
});

test('fill-time guard and daily 24h rate limit (60s cooldown + 3/24h cap) work cleanly', () => {
  const mountedAt = 1_000_000;
  assert.equal(checkSadaqahFillTimeGuard(mountedAt, mountedAt + 1200).ok, false);
  assert.equal(checkSadaqahFillTimeGuard(mountedAt, mountedAt + SADAQAH_MIN_FILL_TIME_MS).ok, true);

  const now = 100_000_000;
  const cd = evaluateSadaqahRateLimit([now - 10_000], now);
  assert.equal(cd.allowed, false);
  assert.equal(cd.remainingCooldownSec, 50);

  const ok = evaluateSadaqahRateLimit([now - SADAQAH_COOLDOWN_MS - 1000], now);
  assert.equal(ok.allowed, true);

  const capped = evaluateSadaqahRateLimit(
    Array.from({length: SADAQAH_DAILY_LIMIT}, (_, i) => now - (i + 1) * 3_600_000),
    now
  );
  assert.equal(capped.allowed, false);
  assert.equal(capped.dailyExceeded, true);
  assert.ok(capped.remainingWaitHours >= 1);

  const storage = createMemoryStorage();
  recordSadaqahSubmissionTimestamp('uid-1', now, storage);
  const stored = JSON.parse(storage.getItem('midad:sadaqah_rate:v1:uid-1') ?? '[]') as number[];
  assert.equal(stored.length, 1);
});

test('offline draft helper persists text fields only without storing photos or PII', () => {
  const storage = createMemoryStorage();
  saveSadaqahDraft(
    {
      deceasedName: 'محمد حسن',
      deceasedGender: 'male',
      shortDua: 'نسألكم الدعاء له بالرحمة',
      consentConfirmed: true,
    },
    storage
  );
  const loaded = loadSadaqahDraft(storage);
  assert.ok(loaded);
  assert.equal(loaded?.deceasedName, 'محمد حسن');
  assert.equal(loaded?.deceasedGender, 'male');
  assert.equal(loaded?.consentConfirmed, true);
  assert.equal('photoDataUrl' in (loaded as object), false);
  assert.equal('submittedByEmail' in (loaded as object), false);
  clearSadaqahDraft(storage);
  assert.equal(loadSadaqahDraft(storage), null);
});
