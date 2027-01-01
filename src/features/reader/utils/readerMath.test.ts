import test from 'node:test';
import assert from 'node:assert/strict';
import {
  estimatePageNavigationMeta,
  formatScrubberPreview,
  getSpreadPages,
  parseQuickJumpQuery,
  resolveSwipeNavigation,
} from './readerMath';

test('getSpreadPages returns authentic RTL odd-right / even-left pairs', () => {
  assert.deepEqual(getSpreadPages(1), {rightOddPage: 1, leftEvenPage: 2});
  assert.deepEqual(getSpreadPages(2), {rightOddPage: 1, leftEvenPage: 2});
  assert.deepEqual(getSpreadPages(42), {rightOddPage: 41, leftEvenPage: 42});
  assert.deepEqual(getSpreadPages(604), {rightOddPage: 603, leftEvenPage: 604});
});

test('parseQuickJumpQuery resolves page, Arabic digits, Surah:Ayah, Juz, Hizb, Rub, and surah name', () => {
  assert.equal(parseQuickJumpQuery('142')?.pageNumber, 142);
  assert.equal(parseQuickJumpQuery('١٤٢')?.pageNumber, 142);
  assert.equal(parseQuickJumpQuery('٢٩٣')?.pageNumber, 293);
  assert.equal(parseQuickJumpQuery('ص 50')?.pageNumber, 50);
  assert.equal(parseQuickJumpQuery('صفحة ٥٠')?.pageNumber, 50);

  const kursi = parseQuickJumpQuery('2:255');
  assert.equal(kursi?.pageNumber, 42);
  assert.equal(kursi?.ayahKey, '2:255');

  const kursiAr = parseQuickJumpQuery('٢:٢٥٥');
  assert.equal(kursiAr?.pageNumber, 42);
  assert.equal(kursiAr?.ayahKey, '2:255');

  const reversed = parseQuickJumpQuery('255 2');
  assert.equal(reversed?.pageNumber, 42);
  assert.equal(reversed?.ayahKey, '2:255');

  const kahf10 = parseQuickJumpQuery('الكهف 10');
  assert.equal(kahf10?.pageNumber, 294);
  assert.equal(kahf10?.ayahKey, '18:10');

  assert.equal(parseQuickJumpQuery('جزء 3')?.pageNumber, 42);
  assert.equal(parseQuickJumpQuery('جزء 30')?.pageNumber, 582);
  assert.equal(parseQuickJumpQuery('juz 1')?.pageNumber, 1);
  assert.equal(parseQuickJumpQuery('حزب 5')?.pageNumber, 42);
  assert.equal(parseQuickJumpQuery('حزب 60')?.pageNumber, 591);
  assert.equal(parseQuickJumpQuery('ربع 17')?.pageNumber, 42);
  assert.equal(parseQuickJumpQuery('الكهف')?.pageNumber, 293);
  assert.equal(parseQuickJumpQuery('999'), null);
  assert.equal(parseQuickJumpQuery('جزء 31'), null);
  assert.equal(parseQuickJumpQuery('حزب 61'), null);
});

test('formatScrubberPreview renders crisp Arabic navigation metadata', () => {
  const preview = formatScrubberPreview(142, true);
  assert.ok(preview.includes('الصفحة ١٤٢'));
  assert.ok(preview.includes('سورة الأنعام'));
  assert.equal(estimatePageNavigationMeta(142).juzNumber, 8);
});

test('resolveSwipeNavigation respects physical RTL book direction and rejects vertical scrolls', () => {
  // Dragging right-to-left (negative X) turns to next page
  assert.equal(resolveSwipeNavigation(-90, 12, 56), 'next');
  // Dragging left-to-right (positive X) returns to previous page
  assert.equal(resolveSwipeNavigation(90, 10, 56), 'prev');
  // Short swipe ignored
  assert.equal(resolveSwipeNavigation(-30, 0, 56), 'none');
  // Vertical scroll ignored
  assert.equal(resolveSwipeNavigation(-70, 90, 56), 'none');
});
