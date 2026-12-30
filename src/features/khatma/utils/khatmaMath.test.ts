import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assessKhatmaPace,
  buildNewKhatmaPlan,
  buildProgressCalendarDays,
  extendPlanEndDate,
  formatEstimatedMinutes,
  redistributePlanGently,
} from './khatmaMath.ts';

const DAY = 24 * 60 * 60 * 1000;

test('buildNewKhatmaPlan creates realistic daily target and pace estimate', () => {
  const start = new Date(2026, 5, 1, 9, 0, 0).getTime();
  const plan = buildNewKhatmaPlan({
    title: 'ختمة القراءة',
    kind: 'reading',
    targetDays: 30,
    pagesPerMinute: 0.5,
    now: start,
  });
  assert.equal(plan.dailyTargetPages, 21); // ceil(604/30)
  assert.equal(formatEstimatedMinutes(21, 0.5), 42);
});

test('assessKhatmaPace detects missed days gently and offers two serene options', () => {
  const start = new Date(2026, 5, 1, 9, 0, 0).getTime();
  const plan = buildNewKhatmaPlan({
    title: 'ختمة تدبّر',
    kind: 'tadabbur',
    targetDays: 30,
    pagesPerMinute: 0.5,
    now: start,
  });
  const after4Days = start + 4 * DAY;
  const assess = assessKhatmaPace(plan, after4Days);
  assert.equal(assess.needsGentleOffer, true);
  assert.ok(assess.estimatedMissedDays >= 3);

  // Choice 1: spread calmly across remaining days
  const redistributed = redistributePlanGently(plan, after4Days);
  assert.ok((redistributed.dailyTargetPages ?? 0) > (plan.dailyTargetPages ?? 0));

  // Choice 2: keep daily pace identical & shift finish date forward
  const extended = extendPlanEndDate(plan, after4Days);
  assert.equal(extended.dailyTargetPages, plan.dailyTargetPages);
  assert.ok((extended.targetEndDate ?? 0) > (plan.targetEndDate ?? 0));
});

test('buildProgressCalendarDays renders muted brass ratios without negative values', () => {
  const today = new Date(2026, 5, 10);
  const plan = buildNewKhatmaPlan({
    title: 'رمضان',
    kind: 'ramadan',
    targetDays: 30,
    pagesPerMinute: 0.5,
    now: today.getTime(),
  });
  plan.dailyLog = {'2026-06-10': 10};
  const cells = buildProgressCalendarDays(plan, 14, today);
  assert.equal(cells.length, 14);
  const last = cells[cells.length - 1];
  assert.equal(last.isToday, true);
  assert.ok(last.fillRatio > 0 && last.fillRatio <= 1);
});
