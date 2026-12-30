import type {KhatmaKind, KhatmaPlanRecord} from '../../../types';

const DAY_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_PAGES_PER_MINUTE = 0.5; // calm ~2 min per page
export const PAGES_PER_HIZB = 10; // ~10 pages per Hizb in 15-line Madani Mushaf

export function getLocalDayKey(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function startOfLocalDay(ts: number): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

export function formatEstimatedMinutes(
  pages: number,
  pagesPerMinute: number = DEFAULT_PAGES_PER_MINUTE
): number {
  const safePace = Number.isFinite(pagesPerMinute) && pagesPerMinute > 0 ? pagesPerMinute : DEFAULT_PAGES_PER_MINUTE;
  return Math.max(1, Math.round(pages / safePace));
}

export function getEffectiveDailyTarget(plan: KhatmaPlanRecord): number {
  if (plan.dailyTargetPages && plan.dailyTargetPages > 0) {
    return plan.dailyTargetPages;
  }
  return Math.max(1, Math.ceil(plan.totalPages / Math.max(1, plan.targetDays)));
}

export interface CreateKhatmaInput {
  id?: string;
  title: string;
  kind: KhatmaKind;
  targetDays: number;
  pagesPerMinute: number;
  startingPage?: number;
  now?: number;
}

export function buildNewKhatmaPlan(input: CreateKhatmaInput): KhatmaPlanRecord {
  const now = input.now ?? Date.now();
  const startDay = startOfLocalDay(now);
  const safeDays = Math.max(1, Math.min(730, Math.round(input.targetDays)));
  const startPage = Math.max(1, Math.min(604, Math.round(input.startingPage ?? 1)));
  const completedPages = Math.max(0, startPage - 1);
  const remaining = Math.max(0, 604 - completedPages);
  const dailyTargetPages = Math.max(1, Math.ceil(remaining / safeDays));

  return {
    id: input.id ?? `khatma-${now}`,
    title: input.title.trim() || 'ختمة هادئة',
    kind: input.kind,
    targetDays: safeDays,
    startPage,
    currentPage: startPage,
    completedPages,
    totalPages: 604,
    pagesPerMinute:
      Number.isFinite(input.pagesPerMinute) && input.pagesPerMinute > 0
        ? input.pagesPerMinute
        : DEFAULT_PAGES_PER_MINUTE,
    dailyTargetPages,
    targetEndDate: startDay + safeDays * DAY_MS,
    dailyLog: {},
    reminderEnabled: false,
    reminderTime: '20:30',
    startedAt: startDay,
    updatedAt: now,
    isActive: true,
  };
}

export interface MissedDaysAssessment {
  daysElapsed: number;
  daysRemaining: number;
  expectedPagesByToday: number;
  behindPages: number;
  estimatedMissedDays: number;
  needsGentleOffer: boolean;
  newDailyPagesIfRedistributed: number;
  extendedEndDateMs: number;
}

/**
 * Gently computes pacing drift without ANY scary red debt badges.
 * Triggers a serene redistribution offer only when >= 1 day of gentle drift accumulates.
 */
export function assessKhatmaPace(
  plan: KhatmaPlanRecord,
  todayTs: number = Date.now()
): MissedDaysAssessment {
  const startDay = startOfLocalDay(plan.startedAt);
  const today = startOfLocalDay(todayTs);
  const daysElapsed = Math.max(0, Math.floor((today - startDay) / DAY_MS));
  const dailyTarget = getEffectiveDailyTarget(plan);
  const remainingPages = Math.max(0, plan.totalPages - plan.completedPages);
  const endDay = plan.targetEndDate
    ? startOfLocalDay(plan.targetEndDate)
    : startDay + plan.targetDays * DAY_MS;
  const daysRemaining = Math.max(1, Math.ceil((endDay - today) / DAY_MS));

  const expectedPagesByToday = Math.min(plan.totalPages, daysElapsed * dailyTarget);
  const behindPages = Math.max(0, expectedPagesByToday - plan.completedPages);
  const estimatedMissedDays = dailyTarget > 0 ? Math.floor(behindPages / dailyTarget) : 0;

  const newDailyPagesIfRedistributed =
    remainingPages === 0 ? 0 : Math.max(1, Math.ceil(remainingPages / daysRemaining));

  const daysNeededAtSamePace =
    remainingPages === 0 ? 0 : Math.max(1, Math.ceil(remainingPages / dailyTarget));
  const extendedEndDateMs = today + daysNeededAtSamePace * DAY_MS;

  return {
    daysElapsed,
    daysRemaining,
    expectedPagesByToday,
    behindPages,
    estimatedMissedDays,
    needsGentleOffer: remainingPages > 0 && estimatedMissedDays >= 1,
    newDailyPagesIfRedistributed,
    extendedEndDateMs,
  };
}

/**
 * Choice 1: Spread remaining pages calmly across the remaining days.
 */
export function redistributePlanGently(
  plan: KhatmaPlanRecord,
  todayTs: number = Date.now()
): KhatmaPlanRecord {
  const assessment = assessKhatmaPace(plan, todayTs);
  const today = startOfLocalDay(todayTs);
  const endDay = plan.targetEndDate
    ? startOfLocalDay(plan.targetEndDate)
    : startOfLocalDay(plan.startedAt) + plan.targetDays * DAY_MS;
  const daysRemaining = Math.max(1, Math.ceil((endDay - today) / DAY_MS));
  const remaining = Math.max(0, plan.totalPages - plan.completedPages);
  const nextDaily = Math.max(1, Math.ceil(remaining / daysRemaining));
  return {
    ...plan,
    dailyTargetPages: nextDaily,
    // Re-anchor startedAt so pace stays peaceful after redistribution
    startedAt: today - Math.floor(plan.completedPages / Math.max(1, nextDaily)) * DAY_MS,
    targetEndDate: today + daysRemaining * DAY_MS,
    updatedAt: assessment.daysRemaining >= 1 ? Date.now() : todayTs,
  };
}

/**
 * Choice 2: Keep daily pace identical and gently shift the finish date forward.
 */
export function extendPlanEndDate(
  plan: KhatmaPlanRecord,
  todayTs: number = Date.now()
): KhatmaPlanRecord {
  const dailyTarget = getEffectiveDailyTarget(plan);
  const remaining = Math.max(0, plan.totalPages - plan.completedPages);
  const daysNeeded = Math.max(1, Math.ceil(remaining / Math.max(1, dailyTarget)));
  const today = startOfLocalDay(todayTs);
  const newStartAnchor = today - Math.floor(plan.completedPages / Math.max(1, dailyTarget)) * DAY_MS;
  return {
    ...plan,
    startedAt: newStartAnchor,
    targetEndDate: today + daysNeeded * DAY_MS,
    targetDays: Math.max(1, Math.ceil(plan.totalPages / Math.max(1, dailyTarget))),
    dailyTargetPages: dailyTarget,
    updatedAt: Date.now(),
  };
}

export interface CalendarCell {
  dayKey: string;
  labelDay: number;
  pagesRead: number;
  fillRatio: number; // 0..1 muted brass intensity (never red X!)
  isToday: boolean;
}

/**
 * Builds an understated hairline progress calendar of the last N days.
 */
export function buildProgressCalendarDays(
  plan: KhatmaPlanRecord,
  daysCount: number = 14,
  todayDate: Date = new Date()
): CalendarCell[] {
  const dailyTarget = getEffectiveDailyTarget(plan);
  const log = plan.dailyLog ?? {};
  const todayKey = getLocalDayKey(todayDate);
  const cells: CalendarCell[] = [];
  for (let i = daysCount - 1; i >= 0; i -= 1) {
    const d = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate() - i);
    const key = getLocalDayKey(d);
    const pagesRead = log[key] ?? 0;
    const fillRatio = dailyTarget > 0 ? Math.min(1, pagesRead / dailyTarget) : 0;
    cells.push({
      dayKey: key,
      labelDay: d.getDate(),
      pagesRead,
      fillRatio,
      isToday: key === todayKey,
    });
  }
  return cells;
}
