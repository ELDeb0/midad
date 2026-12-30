import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildContiguousRange,
  formatAyahRangeCode,
  parseAyahKey,
  stepAyahKey,
} from './ayahSelection.ts';

test('parseAyahKey parses valid keys and rejects malformed strings', () => {
  assert.deepEqual(parseAyahKey('2:255'), {surah: 2, ayah: 255});
  assert.equal(parseAyahKey('bad'), null);
  assert.equal(parseAyahKey('0:1'), null);
  assert.equal(parseAyahKey('2:0'), null);
});

test('buildContiguousRange returns ordered contiguous ayahs regardless of selection order', () => {
  const keys = ['1:1', '1:2', '1:3', '1:4', '1:5'];
  assert.deepEqual(buildContiguousRange('1:2', '1:4', keys), ['1:2', '1:3', '1:4']);
  assert.deepEqual(buildContiguousRange('1:4', '1:2', keys), ['1:2', '1:3', '1:4']);
  assert.deepEqual(buildContiguousRange('1:3', '1:3', keys), ['1:3']);
});

test('stepAyahKey moves smoothly forward and backward within bounds', () => {
  const keys = ['1:1', '1:2', '1:3'];
  assert.equal(stepAyahKey('1:1', 1, keys), '1:2');
  assert.equal(stepAyahKey('1:2', -1, keys), '1:1');
  assert.equal(stepAyahKey('1:1', -1, keys), null);
  assert.equal(stepAyahKey('1:3', 1, keys), null);
});

test('formatAyahRangeCode formats single, same-surah, and cross-surah ranges cleanly', () => {
  assert.equal(formatAyahRangeCode(['2:255']), '2:255');
  assert.equal(formatAyahRangeCode(['18:1', '18:2', '18:10']), '18:1–10');
  assert.equal(formatAyahRangeCode(['112:4', '113:1']), '112:4–113:1');
});
