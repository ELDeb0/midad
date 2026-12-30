import test from 'node:test';
import assert from 'node:assert/strict';
import {computeWorshipCues, getDailyReflectionQuote} from './worshipCues';
import {ADHKAR_CATEGORIES, searchAdhkar} from '../data/adhkarData';

const EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

test('computeWorshipCues emits Friday Al-Kahf and last-hour cues accurately', () => {
  const fridayAsr = computeWorshipCues({
    weekdayIndex: 5,
    hijriDay: 5,
    hijriMonth: 7,
    currentPrayer: 'asr',
  });
  assert.ok(fridayAsr.some((c) => c.id === 'friday-kahf' && c.linkedSurah === 18));
  assert.ok(fridayAsr.some((c) => c.id === 'friday-last-hour'));
});

test('computeWorshipCues emits Arafah, Ashura, White Days, and Mon/Thu fasting cues', () => {
  const arafah = computeWorshipCues({weekdayIndex: 2, hijriDay: 9, hijriMonth: 12});
  assert.ok(arafah.some((c) => c.id === 'fast-arafah'));

  const ashura = computeWorshipCues({weekdayIndex: 3, hijriDay: 10, hijriMonth: 1});
  assert.ok(ashura.some((c) => c.id === 'fast-ashura'));

  const whiteDay = computeWorshipCues({weekdayIndex: 3, hijriDay: 14, hijriMonth: 7});
  assert.ok(whiteDay.some((c) => c.id === 'fast-white-days'));

  const mon = computeWorshipCues({weekdayIndex: 1, hijriDay: 4, hijriMonth: 8});
  assert.ok(mon.some((c) => c.id === 'fast-mon-thu'));

  // Never emit White Days or Mon/Thu during Ramadan (month 9)
  const ramadanMon = computeWorshipCues({weekdayIndex: 1, hijriDay: 14, hijriMonth: 9});
  assert.equal(ramadanMon.some((c) => c.id === 'fast-white-days'), false);
  assert.equal(ramadanMon.some((c) => c.id === 'fast-mon-thu'), false);
});

test('computeWorshipCues emits Duha and nightly Al-Mulk cues by prayer window', () => {
  const duha = computeWorshipCues({weekdayIndex: 0, hijriDay: 2, hijriMonth: 3, currentPrayer: 'sunrise'});
  assert.ok(duha.some((c) => c.id === 'sunnah-duha'));

  const night = computeWorshipCues({weekdayIndex: 0, hijriDay: 2, hijriMonth: 3, currentPrayer: 'isha'});
  assert.ok(night.some((c) => c.id === 'night-mulk' && c.linkedSurah === 67));
});

test('getDailyReflectionQuote returns authentic sourced quote consistently for a date', () => {
  const q1 = getDailyReflectionQuote(new Date('2026-05-10T10:00:00Z'));
  const q2 = getDailyReflectionQuote(new Date('2026-05-10T22:00:00Z'));
  assert.equal(q1.id, q2.id);
  assert.ok(q1.sourceAr.length > 3);
});

test('ADHKAR_CATEGORIES contains all 9 required categories with verified sources and ZERO emojis', () => {
  const ids = new Set(ADHKAR_CATEGORIES.map((c) => c.id));
  for (const required of [
    'morning',
    'evening',
    'sleep',
    'wakeup',
    'post-prayer',
    'ramadan',
    'travel',
    'istikhara',
    'khatm-quran',
  ]) {
    assert.ok(ids.has(required as never), `Missing required category: ${required}`);
  }

  for (const cat of ADHKAR_CATEGORIES) {
    assert.equal(EMOJI_RE.test(cat.titleAr), false, `Emoji found in ${cat.id}`);
    assert.ok(cat.items.length > 0);
    for (const item of cat.items) {
      assert.equal(EMOJI_RE.test(item.textAr), false, `Emoji found in ${item.id}`);
      assert.ok(item.repeatCount >= 1);
      assert.ok(item.sourceAr.trim().length > 2, `Missing source on ${item.id}`);
    }
  }

  const hits = searchAdhkar('الكرسي');
  assert.ok(hits.length >= 3);
});
