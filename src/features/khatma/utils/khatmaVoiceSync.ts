import type {KhatmaPlanRecord} from '../../../types';
import {getEffectiveDailyTarget, getLocalDayKey} from './khatmaMath';

export interface KhatmaDailyPortionRange {
  planId: string;
  planTitle: string;
  fromPage: number;
  toPage: number;
  dailyTargetPages: number;
  readTodayPages: number;
  remainingTodayPages: number;
  portionCompleteToday: boolean;
  resumeAyahKey?: string;
}

/**
 * Pure helper computing today's remaining Khatma page range (1..604)
 * without mutating state or double-counting already completed pages.
 */
export function computeKhatmaDailyPortion(
  plan: KhatmaPlanRecord,
  todayKey: string = getLocalDayKey()
): KhatmaDailyPortionRange {
  const dailyTargetPages = getEffectiveDailyTarget(plan);
  const readTodayPages = Math.max(0, plan.dailyLog?.[todayKey] ?? 0);
  const remainingTodayPages = Math.max(0, dailyTargetPages - readTodayPages);
  const remainingInKhatma = Math.max(0, plan.totalPages - plan.completedPages);
  const fromPage = Math.max(1, Math.min(plan.totalPages, plan.currentPage));
  const pagesSpan = remainingTodayPages > 0 ? remainingTodayPages : dailyTargetPages;
  const toPage = Math.max(
    fromPage,
    Math.min(plan.totalPages, fromPage + Math.max(0, Math.min(remainingInKhatma || 1, pagesSpan) - 1))
  );

  return {
    planId: plan.id,
    planTitle: plan.title,
    fromPage,
    toPage,
    dailyTargetPages,
    readTodayPages,
    remainingTodayPages,
    portionCompleteToday: remainingInKhatma === 0 || (dailyTargetPages > 0 && readTodayPages >= dailyTargetPages),
    resumeAyahKey: plan.voiceResumeAyahKey,
  };
}

export interface VoiceKhatmaCompletionResult {
  updatedPlan: KhatmaPlanRecord;
  newlyCountedAyah: boolean;
  newlyCompletedPage: boolean;
  portionCompleteToday: boolean;
}

/**
 * Pure idempotent updater for recording one completed ayah via Voice Echo / Reveal.
 * NEVER double-counts repeated ayahs or already-committed pages!
 */
export function applyVoiceAyahToKhatmaPlan(
  plan: KhatmaPlanRecord,
  input: {
    ayahKey: string;
    pageNumber: number;
    isLastAyahOfPage: boolean;
    nextAyahKey?: string;
    todayKey?: string;
    now?: number;
  }
): VoiceKhatmaCompletionResult {
  const todayKey = input.todayKey ?? getLocalDayKey();
  const now = input.now ?? Date.now();
  const existingAyahs = new Set(plan.voiceCompletedAyahKeys ?? []);
  const existingPages = new Set(plan.voiceCompletedPages ?? []);

  const newlyCountedAyah = !existingAyahs.has(input.ayahKey);
  if (newlyCountedAyah) {
    existingAyahs.add(input.ayahKey);
  }

  let newlyCompletedPage = false;
  let completedPages = plan.completedPages;
  let currentPage = plan.currentPage;
  const nextLog = {...(plan.dailyLog ?? {})};

  const pageInPlanRange = input.pageNumber >= plan.startPage && input.pageNumber <= plan.totalPages;
  if (
    input.isLastAyahOfPage &&
    pageInPlanRange &&
    !existingPages.has(input.pageNumber)
  ) {
    existingPages.add(input.pageNumber);
    newlyCompletedPage = true;
    completedPages = Math.min(plan.totalPages, completedPages + 1);
    currentPage = Math.min(plan.totalPages, Math.max(currentPage, input.pageNumber + 1));
    nextLog[todayKey] = (nextLog[todayKey] ?? 0) + 1;
  }

  const updatedPlan: KhatmaPlanRecord = {
    ...plan,
    completedPages,
    currentPage: completedPages >= plan.totalPages ? plan.totalPages : currentPage,
    dailyLog: nextLog,
    voiceCompletedAyahKeys: Array.from(existingAyahs),
    voiceCompletedPages: Array.from(existingPages),
    voiceResumeAyahKey: input.nextAyahKey ?? input.ayahKey,
    updatedAt: newlyCountedAyah || newlyCompletedPage ? now : plan.updatedAt,
  };

  const dailyTarget = getEffectiveDailyTarget(updatedPlan);
  const readToday = nextLog[todayKey] ?? 0;
  const portionCompleteToday =
    updatedPlan.completedPages >= updatedPlan.totalPages || readToday >= dailyTarget;

  return {
    updatedPlan,
    newlyCountedAyah,
    newlyCompletedPage,
    portionCompleteToday,
  };
}
