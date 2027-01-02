import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {DEFAULT_PRAYER_SETTINGS} from '../services/prayerService.ts';
import {
  PRAYER_CALC_METHODS,
  getMethodOptionById,
  getRecommendedMethodForCountryCode,
  normalizeArabicLocationText,
} from '../data/prayerCities.ts';
import {
  BUNDLED_COUNTRY_REGIONS,
  WORLD_COUNTRIES,
  WORLD_COUNTRY_BY_CODE,
  getAllBundledLocations,
  getBundledRegionsForCountry,
  getSortedWorldCountries,
} from '../data/worldCountries.ts';
import {
  addDaysToTimezoneDateKey,
  findNearestSavedLocation,
  haversineDistanceKm,
  isValidCoords,
  isValidIanaTimezone,
  mapOpenMeteoResultToSavedLocation,
  matchesNormalizedLocationQuery,
  migrateLegacyPrayerSettings,
  normalizeSavedPrayerLocation,
  resolveLocationInTimezoneNow,
} from './prayerLocationService.ts';

describe('worldCountries & regional completeness', () => {
  it('bundles >= 195 unique ISO-2 countries with valid coords, IANA timezones, and zero emojis', () => {
    assert.ok(
      WORLD_COUNTRIES.length >= 195,
      `Expected >= 195 countries, got ${WORLD_COUNTRIES.length}`
    );
    const seen = new Set<string>();
    const emojiRegex = /[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}]/u;

    for (const c of WORLD_COUNTRIES) {
      assert.match(c.code, /^[A-Z]{2}$/, `Invalid ISO code ${c.code}`);
      assert.ok(!seen.has(c.code), `Duplicate ISO code ${c.code}`);
      seen.add(c.code);
      assert.ok(isValidCoords(c.lat, c.lng), `Invalid coords for ${c.code}`);
      assert.ok(
        isValidIanaTimezone(c.timezone),
        `Invalid IANA timezone for ${c.code}: ${c.timezone}`
      );
      assert.ok(!emojiRegex.test(c.nameAr), `Emoji found in nameAr for ${c.code}`);
      assert.ok(!emojiRegex.test(c.capitalAr), `Emoji found in capitalAr for ${c.code}`);
    }

    const sorted = getSortedWorldCountries();
    assert.equal(sorted.arab.length, 22, 'Expected all 22 Arab League nations prioritized first');
    assert.ok(sorted.arab.some((c) => c.code === 'EG'));
    assert.ok(sorted.arab.some((c) => c.code === 'SA'));
    assert.ok(sorted.arab.some((c) => c.code === 'PS'));
    assert.ok(WORLD_COUNTRY_BY_CODE.JP && WORLD_COUNTRY_BY_CODE.US && WORLD_COUNTRY_BY_CODE.GB);
  });

  it('includes all 27 Egyptian governorates (including Kafr El-Sheikh) and all 13 Saudi regions offline', () => {
    const egRegions = BUNDLED_COUNTRY_REGIONS.EG;
    assert.equal(egRegions.length, 27, `Expected 27 Egyptian governorates, got ${egRegions.length}`);
    const kfs = egRegions.find((r) => r.id === 'eg-kafr-el-sheikh');
    assert.ok(kfs, 'Missing Kafr El-Sheikh governorate');
    assert.ok(kfs.cities.some((c) => c.nameAr === 'كفر الشيخ'));

    const saRegions = BUNDLED_COUNTRY_REGIONS.SA;
    assert.equal(saRegions.length, 13, `Expected 13 Saudi regions, got ${saRegions.length}`);
    const makkah = saRegions.find((r) => r.id === 'sa-makkah');
    assert.ok(makkah && makkah.cities.some((c) => c.nameAr === 'جدة'));
  });
});

describe('calculation method mapping & migration', () => {
  it('maps country codes cleanly to official calculation methods with global MWL fallback', () => {
    assert.equal(getRecommendedMethodForCountryCode('EG').id, 5);
    assert.equal(getRecommendedMethodForCountryCode('SA').id, 4);
    assert.equal(getRecommendedMethodForCountryCode('AE').id, 16);
    assert.equal(getRecommendedMethodForCountryCode('KW').id, 9);
    assert.equal(getRecommendedMethodForCountryCode('QA').id, 10);
    assert.equal(getRecommendedMethodForCountryCode('TR').id, 13);
    assert.equal(getRecommendedMethodForCountryCode('US').id, 2);
    assert.equal(getRecommendedMethodForCountryCode('CA').id, 2);
    assert.equal(getRecommendedMethodForCountryCode('PK').id, 1);
    assert.equal(getRecommendedMethodForCountryCode('SG').id, 11);
    assert.equal(getRecommendedMethodForCountryCode('MY').id, 17);
    assert.equal(getRecommendedMethodForCountryCode('ID').id, 20);
    assert.equal(getRecommendedMethodForCountryCode('JP').id, 3);
    assert.equal(getRecommendedMethodForCountryCode('GB').id, 3);
    assert.ok(PRAYER_CALC_METHODS.length >= 15);
    assert.equal(getMethodOptionById(999).id, 3);
  });

  it('migrates legacy PrayerCityOption settings without wiping user preferences', () => {
    const legacyParsed = {
      location: {
        id: 'eg-cairo',
        countryAr: 'مصر',
        countryEn: 'Egypt',
        cityAr: 'القاهرة',
        cityEn: 'Cairo',
        lat: 30.0444,
        lng: 31.2357,
        timezone: 'Africa/Cairo',
        defaultMethodId: 5,
      },
      methodId: 3, // User explicitly overrode method
      asrSchool: 1 as const,
      hijriOffset: -1,
      minuteOffsets: {fajr: 2, sunrise: 0, dhuhr: -1, asr: 0, maghrib: 3, isha: 0},
      notificationsEnabled: true,
    };

    const migrated = migrateLegacyPrayerSettings(legacyParsed, DEFAULT_PRAYER_SETTINGS);
    assert.equal(migrated.methodId, 3);
    assert.equal(migrated.calculationMethod, 'mwl');
    assert.equal(migrated.asrSchool, 1);
    assert.equal(migrated.madhab, 'hanafi');
    assert.equal(migrated.hijriOffset, -1);
    assert.deepEqual(migrated.minuteOffsets, legacyParsed.minuteOffsets);
    assert.equal(migrated.location?.countryCode, 'EG');
    assert.equal(migrated.location?.cityNameAr, 'القاهرة');
    assert.equal(migrated.location?.source, 'manual');
  });

  it('maps Open-Meteo geocoding result into valid SavedPrayerLocation', () => {
    const mapped = mapOpenMeteoResultToSavedLocation({
      id: 354502,
      name: 'كفر الشيخ',
      latitude: 31.11174,
      longitude: 30.93991,
      country_code: 'EG',
      country: 'مصر',
      admin1: 'محافظة كفر الشيخ',
      timezone: 'Africa/Cairo',
    });
    assert.ok(mapped);
    assert.equal(mapped.countryCode, 'EG');
    assert.equal(mapped.regionNameAr, 'محافظة كفر الشيخ');
    assert.equal(mapped.cityNameAr, 'كفر الشيخ');
    assert.equal(mapped.timezone, 'Africa/Cairo');
    assert.equal(mapped.defaultMethodId, 5);
    assert.equal(mapped.source, 'search');
  });
});

describe('IANA timezone conversion & search normalization', () => {
  it('computes accurate clock & date rollover in distant IANA timezones (Cairo vs Tokyo vs New York)', () => {
    // 2027-03-10 21:30:00 UTC ->
    // Cairo (UTC+2): 2027-03-10 23:30
    // Tokyo (UTC+9): 2027-03-11 06:30 (next calendar day!)
    // New York (EDT UTC-4 in March 2nd Sunday? March 14 is DST in 2027, so March 10 is EST UTC-5): 16:30
    const instant = new Date('2027-03-10T21:30:00Z');
    const cairo = resolveLocationInTimezoneNow('Africa/Cairo', instant);
    const tokyo = resolveLocationInTimezoneNow('Asia/Tokyo', instant);
    const ny = resolveLocationInTimezoneNow('America/New_York', instant);

    assert.equal(cairo.dateKey, '2027-03-10');
    assert.equal(cairo.hours, 23);
    assert.equal(cairo.minutes, 30);

    assert.equal(tokyo.dateKey, '2027-03-11');
    assert.equal(tokyo.hours, 6);
    assert.equal(tokyo.minutes, 30);

    assert.equal(ny.dateKey, '2027-03-10');
    assert.equal(ny.hours, 16);
    assert.equal(ny.minutes, 30);

    const tmrwTokyo = addDaysToTimezoneDateKey('Asia/Tokyo', 1, instant);
    assert.equal(tmrwTokyo.dateKey, '2027-03-12');
  });

  it('normalizes Arabic hamzas, ta marbuta, alif maqsura, and optional ال prefix cleanly', () => {
    assert.equal(normalizeArabicLocationText('الإسكندرية'), 'الاسكندريه');
    assert.ok(matchesNormalizedLocationQuery(['محافظة الإسكندرية'], 'اسكندرية'));
    assert.ok(matchesNormalizedLocationQuery(['محافظة كفر الشيخ'], 'كفر الشيخ'));
    assert.ok(matchesNormalizedLocationQuery(['طوكيو', 'Tokyo'], 'tokyo'));
    assert.equal(normalizeSavedPrayerLocation(null), null);
  });

  it('finds closest bundled location via Haversine distance', () => {
    const all = getAllBundledLocations();
    const nearKfs = findNearestSavedLocation(31.11, 30.94, all);
    assert.ok(nearKfs);
    assert.equal(nearKfs.location.countryCode, 'EG');
    assert.ok(haversineDistanceKm(31.1117, 30.9399, 30.0444, 31.2357) > 90);
    assert.ok(getBundledRegionsForCountry('JP').length >= 3);
  });
});
