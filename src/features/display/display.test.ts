import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DISPLAY_SETTINGS,
  applyDisplayPreset,
  clampBrightnessPct,
  clampIqamahMinutes,
  cycleDisplayTheme,
  normalizeDisplaySettings,
  sanitizeCustomTitle,
} from './utils/displaySettings.ts';
import {
  computeDimScrimOpacity,
  computeOledMicroShift,
  formatClockDisplay,
  formatCountdownHMS,
  formatCountdownMS,
  formatPrayerHeadingAr,
  formatPrayerSlotTime,
  resolveDisplayPrayerState,
} from './utils/displayTiming.ts';
import type {PrayerDaySchedule} from '../../types';

const SAMPLE_TODAY: PrayerDaySchedule = {
  dateKey: '2027-03-10',
  gregorianLabelAr: '١٠ مارس ٢٠٢٧',
  weekdayIndex: 3,
  hijriDay: 2,
  hijriMonthAr: 'شوال',
  hijriMonthNumber: 10,
  hijriYear: 1448,
  timings: {
    fajr: '04:45',
    sunrise: '06:10',
    dhuhr: '12:05',
    asr: '15:25',
    maghrib: '18:00',
    isha: '19:18',
  },
};

const SAMPLE_TOMORROW: PrayerDaySchedule = {
  ...SAMPLE_TODAY,
  dateKey: '2027-03-11',
  gregorianLabelAr: '١١ مارس ٢٠٢٧',
  timings: {
    ...SAMPLE_TODAY.timings,
    fajr: '04:44',
  },
};

const ZERO_OFFSETS = {
  fajr: 0,
  sunrise: 0,
  dhuhr: 0,
  asr: 0,
  maghrib: 0,
  isha: 0,
};

describe('displaySettings', () => {
  it('sanitizes custom titles and clamps iqamah/brightness bounds safely', () => {
    assert.equal(sanitizeCustomTitle('  مسجد <النور>\n  '), 'مسجد النور ');
    assert.equal(clampIqamahMinutes(0, 15), 1);
    assert.equal(clampIqamahMinutes(99, 15), 60);
    assert.equal(clampIqamahMinutes(20, 15), 20);
    assert.equal(clampBrightnessPct(15), 40);
    assert.equal(clampBrightnessPct(150), 100);
    assert.equal(clampBrightnessPct(75), 75);
  });

  it('applies home and mosque presets and cycles display themes cleanly', () => {
    const mosque = applyDisplayPreset(DEFAULT_DISPLAY_SETTINGS, 'mosque');
    assert.equal(mosque.preset, 'mosque');
    assert.equal(mosque.muted, true);
    assert.equal(mosque.showRowEtiquetteReminder, true);

    const home = applyDisplayPreset({...mosque, lowerMode: 'clock_only'}, 'home');
    assert.equal(home.preset, 'home');
    assert.equal(home.muted, false);
    assert.equal(home.lowerMode, 'ayah_tafsir');

    assert.equal(cycleDisplayTheme('night'), 'oled');
    assert.equal(cycleDisplayTheme('oled'), 'parchment');
    assert.equal(cycleDisplayTheme('parchment'), 'night');

    const normalized = normalizeDisplaySettings({
      preset: 'mosque',
      customTitle: '  مسجد الرحمة  ',
      brightnessPct: 10,
      rotateIntervalSec: 180,
    });
    assert.equal(normalized.customTitle, 'مسجد الرحمة');
    assert.equal(normalized.brightnessPct, 40);
    assert.equal(normalized.rotateIntervalSec, 180);
  });
});

describe('displayTiming', () => {
  it('formats 12h/24h clocks and tabular countdowns accurately', () => {
    const afternoon = new Date(2027, 2, 10, 15, 4, 9);
    assert.deepEqual(formatClockDisplay(afternoon, '12h'), {
      mainTime: '03:04',
      seconds: '09',
      periodAr: 'م',
    });
    assert.deepEqual(formatClockDisplay(afternoon, '24h'), {
      mainTime: '15:04',
      seconds: '09',
      periodAr: null,
    });
    assert.equal(formatPrayerSlotTime('04:45', '12h'), '04:45 ص');
    assert.equal(formatPrayerSlotTime('15:25', '24h'), '15:25');
    assert.equal(formatCountdownHMS(3725), '01:02:05');
    assert.equal(formatCountdownMS(185), '03:05');
    assert.equal(formatPrayerHeadingAr('sunrise'), 'الشروق');
    assert.equal(formatPrayerHeadingAr('asr'), 'صلاة العصر');
  });

  it('transitions into Adhan->Iqamah window only in Mosque mode with etiquette reminder in final 5 min', () => {
    const dhuhrPlusTwoMin = new Date(2027, 2, 10, 12, 7, 0);

    // Home preset keeps upcoming countdown to Asr even 2 minutes after Dhuhr
    const homeState = resolveDisplayPrayerState({
      todaySchedule: SAMPLE_TODAY,
      tomorrowSchedule: SAMPLE_TOMORROW,
      minuteOffsets: ZERO_OFFSETS,
      preset: 'home',
      iqamahMinutes: DEFAULT_DISPLAY_SETTINGS.iqamahMinutes,
      showRowEtiquetteReminder: true,
      nowDate: dhuhrPlusTwoMin,
    });
    assert.equal(homeState.kind, 'upcoming');
    assert.equal(homeState.nextPrayer, 'asr');

    // Mosque preset enters Dhuhr Iqamah countdown (15m total -> 13m remaining, etiquette still false)
    const mosqueEarly = resolveDisplayPrayerState({
      todaySchedule: SAMPLE_TODAY,
      tomorrowSchedule: SAMPLE_TOMORROW,
      minuteOffsets: ZERO_OFFSETS,
      preset: 'mosque',
      iqamahMinutes: DEFAULT_DISPLAY_SETTINGS.iqamahMinutes,
      showRowEtiquetteReminder: true,
      nowDate: dhuhrPlusTwoMin,
    });
    assert.equal(mosqueEarly.kind, 'iqamah');
    if (mosqueEarly.kind === 'iqamah') {
      assert.equal(mosqueEarly.prayer, 'dhuhr');
      assert.equal(mosqueEarly.secondsUntilIqamah, 13 * 60);
      assert.equal(mosqueEarly.showEtiquetteStrip, false);
    }

    // 12 minutes after Dhuhr Adhan -> 3 minutes left -> etiquette strip ON
    const dhuhrPlusTwelve = new Date(2027, 2, 10, 12, 17, 0);
    const mosqueFinalMinutes = resolveDisplayPrayerState({
      todaySchedule: SAMPLE_TODAY,
      tomorrowSchedule: SAMPLE_TOMORROW,
      minuteOffsets: ZERO_OFFSETS,
      preset: 'mosque',
      iqamahMinutes: DEFAULT_DISPLAY_SETTINGS.iqamahMinutes,
      showRowEtiquetteReminder: true,
      nowDate: dhuhrPlusTwelve,
    });
    assert.equal(mosqueFinalMinutes.kind, 'iqamah');
    if (mosqueFinalMinutes.kind === 'iqamah') {
      assert.equal(mosqueFinalMinutes.secondsUntilIqamah, 180);
      assert.equal(mosqueFinalMinutes.showEtiquetteStrip, true);
    }
  });

  it('triggers single Adhan key on arrival and resolves tomorrow Fajr after Isha', () => {
    const exactAsr = new Date(2027, 2, 10, 15, 25, 4);
    const asrState = resolveDisplayPrayerState({
      todaySchedule: SAMPLE_TODAY,
      tomorrowSchedule: SAMPLE_TOMORROW,
      minuteOffsets: ZERO_OFFSETS,
      preset: 'home',
      iqamahMinutes: DEFAULT_DISPLAY_SETTINGS.iqamahMinutes,
      showRowEtiquetteReminder: true,
      nowDate: exactAsr,
    });
    assert.equal(asrState.justEnteredAdhanKey, '2027-03-10:asr');

    const lateNight = new Date(2027, 2, 10, 23, 0, 0);
    const nextFajrState = resolveDisplayPrayerState({
      todaySchedule: SAMPLE_TODAY,
      tomorrowSchedule: SAMPLE_TOMORROW,
      minuteOffsets: ZERO_OFFSETS,
      preset: 'home',
      iqamahMinutes: DEFAULT_DISPLAY_SETTINGS.iqamahMinutes,
      showRowEtiquetteReminder: true,
      nowDate: lateNight,
    });
    assert.equal(nextFajrState.kind, 'upcoming');
    if (nextFajrState.kind === 'upcoming') {
      assert.equal(nextFajrState.nextPrayer, 'fajr');
      assert.equal(nextFajrState.nextPrayerHHMM, '04:44');
      assert.equal(nextFajrState.secondsUntilNext, (5 * 60 + 44) * 60);
    }
  });

  it('computes OLED micro-shift within +-2px and night dim scrim opacity cleanly', () => {
    for (let t = 0; t < 16; t += 1) {
      const s = computeOledMicroShift(t, true);
      assert.ok(Math.abs(s.x) <= 2 && Math.abs(s.y) <= 2);
    }
    assert.deepEqual(computeOledMicroShift(5, false), {x: 0, y: 0});

    const dimmed = computeDimScrimOpacity(
      {
        ...DEFAULT_DISPLAY_SETTINGS,
        brightnessPct: 100,
        nightDimEnabled: true,
        nightDimStart: '23:00',
        nightDimEnd: '04:00',
      },
      new Date(2027, 2, 10, 23, 30, 0)
    );
    assert.ok(dimmed >= 0.35 && dimmed <= 0.6);
  });

  it('computes clock, date, and upcoming prayer in distant IANA timezones accurately', () => {
    // 2027-03-10 02:30:00 UTC -> 11:30 AM in Asia/Tokyo (before 12:05 Dhuhr)
    const utcMorning = new Date('2027-03-10T02:30:00Z');
    const tokyoClock = formatClockDisplay(utcMorning, '24h', 'Asia/Tokyo');
    assert.deepEqual(tokyoClock, {
      mainTime: '11:30',
      seconds: '00',
      periodAr: null,
    });
    const nyClock = formatClockDisplay(utcMorning, '24h', 'America/New_York');
    // 02:30 UTC on March 10 2027 (EST UTC-5) -> 21:30 previous evening
    assert.equal(nyClock.mainTime, '21:30');

    const tokyoPrayer = resolveDisplayPrayerState({
      todaySchedule: SAMPLE_TODAY,
      tomorrowSchedule: SAMPLE_TOMORROW,
      minuteOffsets: ZERO_OFFSETS,
      preset: 'home',
      iqamahMinutes: DEFAULT_DISPLAY_SETTINGS.iqamahMinutes,
      showRowEtiquetteReminder: true,
      nowDate: utcMorning,
      timezone: 'Asia/Tokyo',
    });
    assert.equal(tokyoPrayer.kind, 'upcoming');
    if (tokyoPrayer.kind === 'upcoming') {
      assert.equal(tokyoPrayer.nextPrayer, 'dhuhr');
      assert.equal(tokyoPrayer.secondsUntilNext, 35 * 60);
    }
  });
});
