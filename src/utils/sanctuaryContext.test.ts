import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeKhatmaPercent,
  getContextualQuickJumps,
  getDailyContemplationVerse,
  getGentleGreeting,
  resolveDayPeriod,
} from './sanctuaryContext';

test('resolveDayPeriod maps hours to calm periods accurately', () => {
  assert.equal(resolveDayPeriod(5), 'dawn');
  assert.equal(resolveDayPeriod(9), 'morning');
  assert.equal(resolveDayPeriod(14), 'afternoon');
  assert.equal(resolveDayPeriod(18), 'evening');
  assert.equal(resolveDayPeriod(23), 'night');
  assert.equal(resolveDayPeriod(2), 'night');
});

test('getGentleGreeting highlights Friday peacefully', () => {
  // 2026-12-25 is a Friday
  const friday = new Date(2026, 11, 25, 10, 0, 0);
  const greeting = getGentleGreeting(friday);
  assert.ok(greeting.greetingAr.includes('جمعة'));

  const jumps = getContextualQuickJumps(1, '1:1', friday);
  const kahf = jumps.find((j) => j.id === 'al-kahf');
  assert.equal(kahf?.isContextualHighlight, true);
  assert.equal(kahf?.pageNumber, 293);
});

test('getContextualQuickJumps prioritizes Al-Mulk at night on non-Friday', () => {
  // 2026-12-27 is Sunday night
  const night = new Date(2026, 11, 27, 22, 0, 0);
  const jumps = getContextualQuickJumps(42, '2:255', night);
  assert.equal(jumps[0].id, 'last-read');
  assert.equal(jumps[1].id, 'al-mulk');
  assert.equal(jumps[1].isContextualHighlight, true);
});

test('daily contemplation verse is deterministic and Khatma percent clamps cleanly', () => {
  const d = new Date(2026, 11, 27, 12, 0, 0);
  const v1 = getDailyContemplationVerse(d);
  const v2 = getDailyContemplationVerse(d);
  assert.equal(v1.ayahKey, v2.ayahKey);

  assert.equal(computeKhatmaPercent(0, 604), 0);
  assert.equal(computeKhatmaPercent(302, 604), 50);
  assert.equal(computeKhatmaPercent(999, 604), 100);
});
