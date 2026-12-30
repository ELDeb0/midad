import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAyahKeysForJuz,
  buildAyahKeysForPageRange,
  buildAyahKeysForSurah,
  computeFadeOutGain,
  estimateAudioBytes,
  formatBytesCompact,
  formatSleepCountdown,
} from './audioMath.ts';

test('estimateAudioBytes scales linearly with bitrate and ayah count', () => {
  const b64 = estimateAudioBytes(7, 64);
  const b128 = estimateAudioBytes(7, 128);
  assert.ok(b64 > 0);
  assert.equal(Math.round(b128 / b64), 2);
  assert.equal(estimateAudioBytes(0, 128), 0);
});

test('formatBytesCompact formats KB and MB cleanly', () => {
  assert.equal(formatBytesCompact(500 * 1024), '500 KB');
  assert.equal(formatBytesCompact(1.5 * 1024 * 1024), '1.50 MB');
  assert.equal(formatBytesCompact(24.3 * 1024 * 1024), '24.3 MB');
  assert.equal(formatBytesCompact(312 * 1024 * 1024), '312 MB');
});

test('computeFadeOutGain smoothly tapers from 1 to 0 over the 8-second window', () => {
  assert.equal(computeFadeOutGain(12, 8), 1);
  assert.equal(computeFadeOutGain(8, 8), 1);
  assert.ok(Math.abs(computeFadeOutGain(4, 8) - 0.5) < 1e-12);
  assert.equal(computeFadeOutGain(0, 8), 0);
  assert.equal(computeFadeOutGain(-1, 8), 0);
});

test('formatSleepCountdown formats remaining seconds cleanly', () => {
  assert.equal(formatSleepCountdown(600), '10:00');
  assert.equal(formatSleepCountdown(65), '1:05');
  assert.equal(formatSleepCountdown(0), '0:00');
});

test('buildAyahKeysForSurah, Juz, and PageRange return accurate keys', () => {
  const fatihah = buildAyahKeysForSurah(1);
  assert.equal(fatihah.length, 7);
  assert.equal(fatihah[0], '1:1');
  assert.equal(fatihah[6], '1:7');

  const p1 = buildAyahKeysForPageRange(1, 1);
  assert.ok(p1.includes('1:1') && p1.includes('1:7'));

  const juz30 = buildAyahKeysForJuz(30);
  assert.ok(juz30.includes('112:1') && juz30.includes('114:6'));
});
