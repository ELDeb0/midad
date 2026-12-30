import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyMinuteOffsets,
  cleanAlAdhanTime,
  computeActivePrayerWindow,
  computeAdhkarWindow,
  computePostPrayerTasbihSlot,
  formatCountdownAr,
  formatHHMMArabic12,
  parseHHMMToMinutes,
} from './prayerService';

const SAMPLE_TIMINGS = {
  fajr: '05:00',
  sunrise: '06:20',
  dhuhr: '12:00',
  asr: '15:15',
  maghrib: '17:50',
  isha: '19:10',
};

test('cleanAlAdhanTime and parseHHMMToMinutes parse timezone suffixes cleanly', () => {
  assert.equal(cleanAlAdhanTime('05:14 (EET)'), '05:14');
  assert.equal(parseHHMMToMinutes('15:30'), 930);
  assert.equal(formatHHMMArabic12('05:05'), '05:05 ص');
  assert.equal(formatHHMMArabic12('17:50'), '05:50 م');
});

test('applyMinuteOffsets adjusts prayers accurately including midnight wrap', () => {
  const shifted = applyMinuteOffsets(SAMPLE_TIMINGS, {
    fajr: -5,
    sunrise: 0,
    dhuhr: 2,
    asr: 0,
    maghrib: 3,
    isha: 0,
  });
  assert.equal(shifted.fajr, '04:55');
  assert.equal(shifted.dhuhr, '12:02');
  assert.equal(shifted.maghrib, '17:53');
});

test('computeActivePrayerWindow tracks current fard and countdown across the full day', () => {
  const afterDhuhr = computeActivePrayerWindow(SAMPLE_TIMINGS, 12 * 60 + 20);
  assert.equal(afterDhuhr.currentPrayer, 'dhuhr');
  assert.equal(afterDhuhr.currentFard, 'dhuhr');
  assert.equal(afterDhuhr.nextPrayer, 'asr');
  assert.equal(afterDhuhr.nextMinutesUntil, 175);
  assert.equal(afterDhuhr.minutesSinceCurrentFard, 20);

  const preFajr = computeActivePrayerWindow(SAMPLE_TIMINGS, 4 * 60 + 30);
  assert.equal(preFajr.currentPrayer, 'isha');
  assert.equal(preFajr.nextPrayer, 'fajr');
  assert.equal(preFajr.nextMinutesUntil, 30);

  assert.equal(formatCountdownAr(85), 'بعد 1 س 25 د');
  assert.equal(formatCountdownAr(0), 'الآن');
});

test('computePostPrayerTasbihSlot prioritizes active window and dismisses when completed', () => {
  const active = computePostPrayerTasbihSlot(SAMPLE_TIMINGS, 12 * 60 + 18, 45, {});
  assert.ok(active?.active);
  assert.equal(active.prayer, 'dhuhr');
  assert.equal(active.expiresInMinutes, 27);

  const done = computePostPrayerTasbihSlot(SAMPLE_TIMINGS, 12 * 60 + 18, 45, {dhuhr: true});
  assert.equal(done, null);

  const expired = computePostPrayerTasbihSlot(SAMPLE_TIMINGS, 12 * 60 + 50, 45, {});
  assert.equal(expired, null);

  const untilNext = computePostPrayerTasbihSlot(SAMPLE_TIMINGS, 13 * 60 + 50, 0, {});
  assert.ok(untilNext?.active);
  assert.equal(untilNext.expiresInMinutes, null);
});

test('computeAdhkarWindow respects morning cutoff and evening start settings', () => {
  assert.equal(computeAdhkarWindow(SAMPLE_TIMINGS, 7 * 60, 'dhuhr', 'asr'), 'morning');
  assert.equal(computeAdhkarWindow(SAMPLE_TIMINGS, 15 * 60 + 30, 'dhuhr', 'asr'), 'evening');
  assert.equal(computeAdhkarWindow(SAMPLE_TIMINGS, 16 * 60, 'dhuhr', 'maghrib'), 'morning');
  assert.equal(computeAdhkarWindow(SAMPLE_TIMINGS, 18 * 60, 'dhuhr', 'maghrib'), 'evening');
  assert.equal(computeAdhkarWindow(SAMPLE_TIMINGS, 23 * 60, 'dhuhr', 'asr'), 'evening');
});
