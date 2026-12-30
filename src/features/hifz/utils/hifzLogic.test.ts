import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHifzPlaybackSchedule,
  buildQuietRevisionSummary,
  diffWordsArabic,
  formatHifzCounterChip,
  mapConfidenceToQuality,
  splitAyahForMask,
} from './hifzLogic.ts';
import type {HifzSrsRecord} from '../../../types/study.ts';

test('buildHifzPlaybackSchedule builds per-ayah repeats followed by block link passes', () => {
  const steps = buildHifzPlaybackSchedule({
    keys: ['1:1', '1:2'],
    eachAyahRepeats: 2,
    blockRepeats: 1,
    cumulative: false,
    echoEnabled: false,
    echoMultiplier: 1,
  });
  assert.deepEqual(
    steps.map((s) => `${s.stage}:${s.ayahKey}`),
    ['ayah:1:1', 'ayah:1:1', 'ayah:1:2', 'ayah:1:2', 'block:1:1', 'block:1:2']
  );
});

test('buildHifzPlaybackSchedule supports classic Cumulative Linking (1 -> 1+2 -> 1+2+3)', () => {
  const steps = buildHifzPlaybackSchedule({
    keys: ['1:1', '1:2', '1:3'],
    eachAyahRepeats: 1,
    blockRepeats: 0,
    cumulative: true,
    echoEnabled: false,
    echoMultiplier: 1,
  });
  assert.deepEqual(
    steps.map((s) => s.ayahKey),
    ['1:1', '1:1', '1:2', '1:1', '1:2', '1:3']
  );
});

test('formatHifzCounterChip formats calm Arabic live progress labels', () => {
  assert.equal(
    formatHifzCounterChip({
      stage: 'ayah',
      ayahIndex: 3,
      totalAyahs: 5,
      ayahRepeat: 2,
      ayahRepeatTotal: 3,
      blockPass: 0,
      blockPassTotal: 0,
    }),
    'آية 3/5 • تكرار 2/3'
  );
  assert.equal(
    formatHifzCounterChip({
      stage: 'cumulative',
      ayahIndex: 1,
      totalAyahs: 4,
      ayahRepeat: 1,
      ayahRepeatTotal: 1,
      blockPass: 2,
      blockPassTotal: 4,
    }),
    'ربط تراكمي 2/4 • آية 1/4'
  );
});

test('diffWordsArabic preserves Uthmani text and highlights only differing words', () => {
  const {base, compare} = diffWordsArabic(
    'قُلْ أَعُوذُ بِرَبِّ ٱلْفَلَقِ',
    'قُلْ أَعُوذُ بِرَبِّ ٱلنَّاسِ'
  );
  assert.deepEqual(
    base.map((s) => s.kind),
    ['same', 'same', 'same', 'diff']
  );
  assert.deepEqual(
    compare.map((s) => s.kind),
    ['same', 'same', 'same', 'diff']
  );
  assert.equal(base[3].text, 'ٱلْفَلَقِ');
  assert.equal(compare[3].text, 'ٱلنَّاسِ');
});

test('splitAyahForMask supports all, except-first, and last-word modes cleanly', () => {
  const text = 'ٱلْحَمْدُ لِلَّهِ رَبِّ ٱلْعَـٰلَمِينَ';
  assert.deepEqual(
    splitAyahForMask(text, 'all').map((t) => t.shouldMask),
    [true, true, true, true]
  );
  assert.deepEqual(
    splitAyahForMask(text, 'except-first').map((t) => t.shouldMask),
    [false, true, true, true]
  );
  assert.deepEqual(
    splitAyahForMask(text, 'last-word').map((t) => t.shouldMask),
    [false, false, false, true]
  );
});

test('buildQuietRevisionSummary groups records gently and maps confidence to SM-2 quality', () => {
  assert.equal(mapConfidenceToQuality('easy'), 5);
  assert.equal(mapConfidenceToQuality('medium'), 3);
  assert.equal(mapConfidenceToQuality('hard'), 1);

  const now = 1_000_000;
  const recs: HifzSrsRecord[] = [
    {
      id: 'hifz:1:1',
      ayahKey: '1:1',
      surahNumber: 1,
      ayahNumber: 1,
      easeFactor: 2.5,
      intervalDays: 0,
      repetitions: 0,
      lapses: 0,
      dueAt: now - 1000,
      lastReviewedAt: null,
      status: 'new',
      peekCount: 2,
      needsReinforcement: true,
    },
    {
      id: 'hifz:1:2',
      ayahKey: '1:2',
      surahNumber: 1,
      ayahNumber: 2,
      easeFactor: 2.5,
      intervalDays: 30,
      repetitions: 5,
      lapses: 0,
      dueAt: now + 100_000,
      lastReviewedAt: now - 5000,
      status: 'mature',
    },
  ];
  const summary = buildQuietRevisionSummary(recs, now);
  assert.equal(summary.dueNow.length, 1);
  assert.equal(summary.newItems.length, 1);
  assert.equal(summary.solid.length, 1);
  assert.equal(summary.needsAttention.length, 1);
});
