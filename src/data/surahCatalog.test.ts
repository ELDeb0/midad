import test from 'node:test';
import assert from 'node:assert/strict';
import {
  JUZ_START_PAGES,
  SURAH_CATALOG,
  getJuzForPage,
  getSurahMeta,
  getSurahsOnPage,
} from './surahCatalog';

test('SURAH_CATALOG contains all 114 surahs totaling 6236 ayahs', () => {
  assert.equal(SURAH_CATALOG.length, 114);
  const totalAyahs = SURAH_CATALOG.reduce((sum, s) => sum + s.ayahCount, 0);
  assert.equal(totalAyahs, 6236);
});

test('Madani 15-line Juz and Surah page mappings resolve accurately', () => {
  assert.equal(JUZ_START_PAGES.length, 30);
  assert.equal(getJuzForPage(1), 1);
  assert.equal(getJuzForPage(42), 3);
  assert.equal(getJuzForPage(604), 30);

  const page604Surahs = getSurahsOnPage(604).map((s) => s.number);
  assert.deepEqual(page604Surahs, [112, 113, 114]);

  assert.equal(getSurahMeta(9)?.bismillahPre, false);
  assert.equal(getSurahMeta(1)?.bismillahPre, false);
  assert.equal(getSurahMeta(2)?.bismillahPre, true);
});
