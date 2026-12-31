import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {buildNewKhatmaPlan} from './khatmaMath';
import {applyVoiceAyahToKhatmaPlan, computeKhatmaDailyPortion} from './khatmaVoiceSync';

describe('khatmaVoiceSync', () => {
  it('computes daily portion range cleanly from active Khatma', () => {
    const plan = buildNewKhatmaPlan({
      id: 'k1',
      title: 'ختمة رمضان',
      kind: 'ramadan',
      targetDays: 30,
      pagesPerMinute: 0.5,
      startingPage: 25,
      now: Date.now(),
    });
    const portion = computeKhatmaDailyPortion(plan, '2026-12-31');
    assert.equal(portion.fromPage, 25);
    assert.ok(portion.toPage >= portion.fromPage);
    assert.equal(portion.portionCompleteToday, false);
  });

  it('never double-counts repeated ayahs or already-committed pages', () => {
    const base = buildNewKhatmaPlan({
      id: 'k2',
      title: 'ختمة هادئة',
      kind: 'ramadan',
      targetDays: 30,
      pagesPerMinute: 0.5,
      startingPage: 10,
      now: 1000,
    });
    const startCompleted = base.completedPages;

    // First ayah on page 10 (not last of page)
    const r1 = applyVoiceAyahToKhatmaPlan(base, {
      ayahKey: '2:62',
      pageNumber: 10,
      isLastAyahOfPage: false,
      nextAyahKey: '2:63',
      todayKey: '2026-12-31',
      now: 2000,
    });
    assert.equal(r1.newlyCountedAyah, true);
    assert.equal(r1.newlyCompletedPage, false);
    assert.equal(r1.updatedPlan.completedPages, startCompleted);

    // Repeat same ayah -> NO double-count
    const r1Repeat = applyVoiceAyahToKhatmaPlan(r1.updatedPlan, {
      ayahKey: '2:62',
      pageNumber: 10,
      isLastAyahOfPage: false,
      todayKey: '2026-12-31',
      now: 3000,
    });
    assert.equal(r1Repeat.newlyCountedAyah, false);
    assert.equal(r1Repeat.updatedPlan.completedPages, startCompleted);

    // Final ayah on page 10 -> commits page 10 ONCE
    const r2 = applyVoiceAyahToKhatmaPlan(r1Repeat.updatedPlan, {
      ayahKey: '2:69',
      pageNumber: 10,
      isLastAyahOfPage: true,
      nextAyahKey: '2:70',
      todayKey: '2026-12-31',
      now: 4000,
    });
    assert.equal(r2.newlyCompletedPage, true);
    assert.equal(r2.updatedPlan.completedPages, startCompleted + 1);
    assert.equal(r2.updatedPlan.dailyLog?.['2026-12-31'], 1);

    // Repeat final ayah on page 10 -> MUST NOT increment page count again!
    const r2Repeat = applyVoiceAyahToKhatmaPlan(r2.updatedPlan, {
      ayahKey: '2:69',
      pageNumber: 10,
      isLastAyahOfPage: true,
      todayKey: '2026-12-31',
      now: 5000,
    });
    assert.equal(r2Repeat.newlyCompletedPage, false);
    assert.equal(r2Repeat.updatedPlan.completedPages, startCompleted + 1);
    assert.equal(r2Repeat.updatedPlan.dailyLog?.['2026-12-31'], 1);
  });
});
