import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PRAYER_NOTIFICATION_SETTINGS,
  findDuePrayerNotifications,
  generateMonthlyPrayerIcs,
  isWithinQuietHours,
} from './prayerNotifications.ts';
import type {PrayerDaySchedule} from '../types/index.ts';

const SAMPLE_DAY: PrayerDaySchedule = {
  dateKey: '2026-12-30',
  gregorianLabelAr: '30 ديسمبر 2026',
  weekdayIndex: 3,
  hijriDay: 20,
  hijriMonthAr: 'جمادى الآخرة',
  hijriMonthNumber: 6,
  hijriYear: 1448,
  timings: {
    fajr: '05:10',
    sunrise: '06:42',
    dhuhr: '12:00',
    asr: '14:45',
    maghrib: '17:05',
    isha: '18:30',
  },
};

describe('prayerNotifications', () => {
  it('defaults to OFF so notifications are strictly opt-in', () => {
    assert.equal(DEFAULT_PRAYER_NOTIFICATION_SETTINGS.enabled, false);
    assert.equal(DEFAULT_PRAYER_NOTIFICATION_SETTINGS.softChimeEnabled, false);
  });

  it('handles quiet hours wrapping past midnight correctly', () => {
    assert.equal(isWithinQuietHours(23 * 60 + 30, '23:00', '04:30'), true);
    assert.equal(isWithinQuietHours(2 * 60, '23:00', '04:30'), true);
    assert.equal(isWithinQuietHours(12 * 60, '23:00', '04:30'), false);
    assert.equal(isWithinQuietHours(5 * 60, '23:00', '04:30'), false);
  });

  it('fires within 5-min grace window and deduplicates sent tags', () => {
    const prefs = {
      ...DEFAULT_PRAYER_NOTIFICATION_SETTINGS,
      enabled: true,
      preAdhanMinutes: 5 as const,
      postPrayerReminderMinutes: 10 as const,
    };
    const now = new Date('2026-12-30T11:57:00');
    const due = findDuePrayerNotifications(SAMPLE_DAY, {}, prefs, now, {});
    assert.equal(due.length, 1);
    assert.equal(due[0].prayer, 'dhuhr');
    assert.equal(due[0].kind, 'pre-adhan');

    const dedup = findDuePrayerNotifications(SAMPLE_DAY, {}, prefs, now, {[due[0].tag]: Date.now()});
    assert.equal(dedup.length, 0);
  });

  it('generates valid RFC-5545 .ics calendar export with VALARM blocks', () => {
    const prefs = {
      ...DEFAULT_PRAYER_NOTIFICATION_SETTINGS,
      enabled: true,
      preAdhanMinutes: 10 as const,
    };
    const ics = generateMonthlyPrayerIcs([SAMPLE_DAY], 'القاهرة', {}, prefs);
    assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\n'));
    assert.ok(ics.includes('END:VCALENDAR'));
    assert.ok(ics.includes('BEGIN:VEVENT'));
    assert.ok(ics.includes('BEGIN:VALARM'));
    assert.ok(ics.includes('TRIGGER:-PT10M'));
    assert.ok(ics.includes('DTSTART:20261230T051000'));
    assert.ok(ics.includes('SUMMARY:صلاة الفجر'));
  });
});
