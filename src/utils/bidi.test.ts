import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampMushafPage,
  formatAudioDuration,
  formatCitation,
  isolateLtr,
  normalizeArabicForSearch,
  toArabicIndicDigits,
  tokenizeArabicText,
} from './bidi';

test('toArabicIndicDigits converts ASCII digits accurately', () => {
  assert.equal(toArabicIndicDigits(255), '٢٥٥');
  assert.equal(toArabicIndicDigits('1:7'), '١:٧');
});

test('formatCitation produces canonical LTR citation string', () => {
  assert.equal(formatCitation(2, 255), '2:255');
  assert.equal(isolateLtr('2:255'), '\u20662:255\u2069');
});

test('formatAudioDuration handles zero, negative, minutes, and hours', () => {
  assert.equal(formatAudioDuration(0), '00:00');
  assert.equal(formatAudioDuration(-5), '00:00');
  assert.equal(formatAudioDuration(65), '01:05');
  assert.equal(formatAudioDuration(3661), '1:01:01');
});

test('normalizeArabicForSearch strips Uthmani diacritics and unifies alif forms', () => {
  const uthmani = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ';
  const normalized = normalizeArabicForSearch(uthmani);
  assert.equal(normalized, 'بسم الله الرحمن الرحيم');
  const tokens = tokenizeArabicText(uthmani);
  assert.deepEqual(tokens, ['بسم', 'الله', 'الرحمن', 'الرحيم']);
});

test('clampMushafPage enforces 1..604 bounds', () => {
  assert.equal(clampMushafPage(0), 1);
  assert.equal(clampMushafPage(-12), 1);
  assert.equal(clampMushafPage(42.4), 42);
  assert.equal(clampMushafPage(999), 604);
});
