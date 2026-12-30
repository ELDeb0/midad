import type {HifzSrsRecord, SrsQuality} from '../types';

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MIN_EASE_FACTOR = 1.3;
const DEFAULT_EASE_FACTOR = 2.5;

/**
 * Creates a fresh Hifz spaced-repetition record for an ayah.
 */
export function createInitialHifzRecord(
  ayahKey: string,
  surahNumber: number,
  ayahNumber: number,
  now: number = Date.now()
): HifzSrsRecord {
  return {
    id: `hifz:${ayahKey}`,
    ayahKey,
    surahNumber,
    ayahNumber,
    easeFactor: DEFAULT_EASE_FACTOR,
    intervalDays: 0,
    repetitions: 0,
    lapses: 0,
    dueAt: now,
    lastReviewedAt: null,
    status: 'new',
  };
}

/**
 * Pure SM-2 spaced repetition scheduler for calm, non-guilting Hifz revision.
 */
export function scheduleNextHifzReview(
  current: HifzSrsRecord,
  quality: SrsQuality,
  now: number = Date.now()
): HifzSrsRecord {
  const clampedQ = Math.max(0, Math.min(5, Math.round(quality))) as SrsQuality;
  let {easeFactor, intervalDays, repetitions, lapses} = current;

  if (clampedQ < 3) {
    repetitions = 0;
    lapses += 1;
    intervalDays = 1;
  } else {
    if (repetitions === 0) {
      intervalDays = 1;
    } else if (repetitions === 1) {
      intervalDays = 6;
    } else {
      intervalDays = Math.max(1, Math.round(intervalDays * easeFactor));
    }
    repetitions += 1;
  }

  // Standard SM-2 ease update clamped at minimum 1.3
  const nextEase =
    easeFactor + (0.1 - (5 - clampedQ) * (0.08 + (5 - clampedQ) * 0.02));
  easeFactor = Math.max(MIN_EASE_FACTOR, Math.round(nextEase * 100) / 100);

  let status: HifzSrsRecord['status'];
  if (repetitions === 0) {
    status = 'learning';
  } else if (intervalDays >= 21) {
    status = 'mature';
  } else {
    status = 'review';
  }

  return {
    ...current,
    easeFactor,
    intervalDays,
    repetitions,
    lapses,
    status,
    lastReviewedAt: now,
    dueAt: now + intervalDays * MS_PER_DAY,
  };
}
