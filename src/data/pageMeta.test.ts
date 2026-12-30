import test from 'node:test';
import assert from 'node:assert/strict';
import {PAGE_META_MAP, getPageMeta, getPagesForJuz, getPagesForSurah} from './pageMeta';

test('PAGE_META_MAP covers all 604 Madani pages with monotonic Juz and Hizb', () => {
  assert.equal(PAGE_META_MAP.length, 604);
  for (let i = 0; i < PAGE_META_MAP.length; i += 1) {
    const entry = PAGE_META_MAP[i];
    assert.equal(entry.pageNumber, i + 1);
    assert.ok(entry.primarySurahNumber >= 1 && entry.primarySurahNumber <= 114);
    assert.ok(entry.primarySurahNameAr.length > 0);
    assert.ok(entry.juz >= 1 && entry.juz <= 30);
    assert.ok(entry.hizb >= 1 && entry.hizb <= 60);
    assert.ok(entry.rubInHizb >= 1 && entry.rubInHizb <= 4);
    if (i > 0) {
      assert.ok(entry.juz >= PAGE_META_MAP[i - 1].juz);
      assert.ok(entry.hizb >= PAGE_META_MAP[i - 1].hizb);
    }
  }
});

test('getPageMeta marks exact startsNewSurah pages accurately', () => {
  assert.equal(getPageMeta(1).startsNewSurah, true);
  assert.equal(getPageMeta(2).startsNewSurah, true);
  assert.equal(getPageMeta(293).startsNewSurah, true); // Al-Kahf starts on 293
  assert.equal(getPageMeta(294).startsNewSurah, false);
  assert.equal(getPageMeta(604).startsNewSurah, true); // Al-Ikhlas, Al-Falaq, An-Nas
  assert.equal(getPageMeta(0).pageNumber, 1);
  assert.equal(getPageMeta(999).pageNumber, 604);
});

test('getPagesForJuz and getPagesForSurah return valid contiguous page ranges', () => {
  const juz1 = getPagesForJuz(1);
  assert.equal(juz1[0], 1);
  assert.equal(juz1[juz1.length - 1], 21);

  const juz30 = getPagesForJuz(30);
  assert.equal(juz30[0], 582);
  assert.equal(juz30[juz30.length - 1], 604);

  const kahf = getPagesForSurah(18);
  assert.equal(kahf[0], 293);
  assert.equal(kahf[kahf.length - 1], 304);
});
