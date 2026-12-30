import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildHighlightedSegments,
  normalizeArabicDeep,
  parseSearchShortcut,
  runForgivingSearch,
  type SearchableDoc,
} from './searchNormalize.ts';

test('normalizeArabicDeep strips tashkeel, tatweel, dagger alifs, and unifies hamzas/ta-marbuta/ya', () => {
  assert.equal(normalizeArabicDeep('بِسۡمِ ٱللَّهِ ٱلرَّحۡمَـٰنِ'), 'بسم الله الرحمن');
  assert.equal(normalizeArabicDeep('إِبْرَاهِيمُ'), normalizeArabicDeep('ابراهيم'));
  assert.equal(normalizeArabicDeep('أَصْحَٰبُ ٱلْجَنَّةِ'), normalizeArabicDeep('اصحاب الجنه'));
  assert.equal(normalizeArabicDeep('الصلوة'), normalizeArabicDeep('الصلاة'));
  assert.equal(normalizeArabicDeep('الزكوة'), normalizeArabicDeep('الزكاة'));
  assert.equal(normalizeArabicDeep('السموت'), normalizeArabicDeep('السماوات'));
});

test('parseSearchShortcut resolves 2:255, Arabic-Indic digits, page, juz, and surah+ayah', () => {
  assert.equal(parseSearchShortcut('2:255')?.ayahKey, '2:255');
  assert.equal(parseSearchShortcut('٢:٢٥٥')?.ayahKey, '2:255');
  assert.equal(parseSearchShortcut('ص 50')?.pageNumber, 50);
  assert.equal(parseSearchShortcut('صفحة 42')?.pageNumber, 42);
  assert.equal(parseSearchShortcut('جزء 30')?.pageNumber, 582);
  assert.equal(parseSearchShortcut('الكهف 10')?.ayahKey, '18:10');
});

test('buildHighlightedSegments highlights matching Arabic words softly despite tashkeel', () => {
  const segs = buildHighlightedSegments('إِنَّ مَعَ ٱلْعُسْرِ يُسْرًا', 'يسرا');
  const matched = segs.filter((s) => s.matched);
  assert.equal(matched.length, 1);
  assert.equal(matched[0].text, 'يُسْرًا');
});

test('runForgivingSearch filters accurately by Surah and Juz and ranks phrase matches highest', () => {
  const docs: SearchableDoc[] = [
    {
      ayahKey: '1:1',
      surahNumber: 1,
      ayahNumber: 1,
      pageNumber: 1,
      juzNumber: 1,
      textUthmani: 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَـٰنِ ٱلرَّحِيمِ',
      textNormalizedDeep: normalizeArabicDeep('بِسۡمِ ٱللَّهِ ٱلرَّحۡمَـٰنِ ٱلرَّحِيمِ'),
    },
    {
      ayahKey: '94:6',
      surahNumber: 94,
      ayahNumber: 6,
      pageNumber: 596,
      juzNumber: 30,
      textUthmani: 'إِنَّ مَعَ ٱلْعُسْرِ يُسْرًا',
      textNormalizedDeep: normalizeArabicDeep('إِنَّ مَعَ ٱلْعُسْرِ يُسْرًا'),
    },
  ];
  const r1 = runForgivingSearch(docs, {query: 'الرحمن', surahNumber: 1});
  assert.equal(r1.length, 1);
  assert.equal(r1[0].doc.ayahKey, '1:1');

  const r2 = runForgivingSearch(docs, {query: 'يسرا', juzNumber: 30});
  assert.equal(r2.length, 1);
  assert.equal(r2[0].doc.ayahKey, '94:6');
});
