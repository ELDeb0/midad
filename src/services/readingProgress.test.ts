import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLastListenedState,
  buildLastReadState,
  formatRelativeArabicTime,
  getContinueReadingRoute,
} from './readingProgress';

test('buildLastReadState derives canonical surahNameAr, juzNumber, and progressPercent', () => {
  const kahf = buildLastReadState({
    surahNumber: 18,
    ayahNumber: 10,
    pageNumber: 294,
    mode: 'page',
    updatedAt: 1000,
  });
  assert.equal(kahf.surahNumber, 18);
  assert.equal(kahf.surahNameAr, 'سورة الكهف');
  assert.equal(kahf.ayahNumber, 10);
  assert.equal(kahf.pageNumber, 294);
  assert.equal(kahf.juzNumber, 15);
  assert.equal(kahf.progressPercent, Math.round((294 / 604) * 100));
  assert.equal(kahf.mode, 'page');
});

test('buildLastReadState clamps out-of-range page and derives page from madaniPageMap when omitted', () => {
  const kursi = buildLastReadState({surahNumber: 2, ayahNumber: 255, mode: 'fluid'});
  assert.equal(kursi.pageNumber, 42);
  assert.equal(kursi.surahNameAr, 'سورة البقرة');
  assert.equal(kursi.mode, 'fluid');
});

test('getContinueReadingRoute returns /read/page/:p for page mode and /read/:s/:a for fluid mode', () => {
  const pageState = buildLastReadState({surahNumber: 18, ayahNumber: 10, pageNumber: 294, mode: 'page'});
  const fluidState = buildLastReadState({surahNumber: 18, ayahNumber: 10, pageNumber: 294, mode: 'fluid'});
  assert.deepEqual(getContinueReadingRoute(pageState), {view: 'reader', page: 294});
  assert.deepEqual(getContinueReadingRoute(fluidState), {
    view: 'reader',
    surah: 18,
    ayah: 10,
    page: 294,
  });
});

test('buildLastListenedState keeps audio progress separate from reading', () => {
  const listened = buildLastListenedState({
    surahNumber: 36,
    ayahNumber: 1,
    pageNumber: 440,
    reciterName: 'مشاري راشد العفاسي',
    updatedAt: 5000,
  });
  assert.equal(listened.surahNumber, 36);
  assert.equal(listened.surahNameAr, 'سورة يس');
  assert.equal(listened.reciterName, 'مشاري راشد العفاسي');
});

test('formatRelativeArabicTime returns calm Arabic labels', () => {
  const now = new Date('2026-12-29T12:00:00Z').getTime();
  assert.equal(formatRelativeArabicTime(now - 20_000, true, now), 'الآن');
  assert.equal(formatRelativeArabicTime(now - 5 * 60_000, true, now), 'منذ ٥ دقائق');
  assert.equal(formatRelativeArabicTime(now - 25 * 60_000, false, now), 'منذ 25 دقيقة');
  assert.equal(formatRelativeArabicTime(now - 3 * 60 * 60_000, true, now), 'اليوم');
  assert.equal(formatRelativeArabicTime(now - 24 * 60 * 60_000, true, now), 'أمس');
  assert.equal(formatRelativeArabicTime(now - 4 * 24 * 60 * 60_000, true, now), 'منذ ٤ أيام');
});
