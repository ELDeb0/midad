import type {HifzConfidence, HifzSrsRecord, SrsQuality} from '../../../types/study.ts';
import type {HifzLoopConfig} from '../../../types/audio.ts';
import {normalizeArabicForSearch} from '../../../utils/bidi.ts';

export type PeekMaskMode = 'off' | 'all' | 'except-first' | 'last-word';
export type PeekMaskStyle = 'blur' | 'dots';

export interface HifzScheduleStep {
  ayahKey: string;
  ayahIndex: number; // 1-based within original range
  totalAyahs: number;
  ayahRepeat: number;
  ayahRepeatTotal: number; // 0 = infinite
  blockPass: number;
  blockPassTotal: number; // 0 = none, -1 = infinite
  stage: 'ayah' | 'block' | 'cumulative';
}

export interface DiffSegment {
  text: string;
  kind: 'same' | 'diff';
}

export interface MaskedWordToken {
  text: string;
  index: number;
  shouldMask: boolean;
}

export interface QuietRevisionSummary {
  dueNow: HifzSrsRecord[];
  newItems: HifzSrsRecord[];
  reinforcing: HifzSrsRecord[];
  solid: HifzSrsRecord[];
  needsAttention: HifzSrsRecord[];
}

export const ECHO_MULTIPLIERS = [1, 1.25, 1.5, 2] as const;

/**
 * Generates one deterministic pass of a Hifz repeat/link session.
 * Supports:
 * - Repeating each individual ayah N times (1..20 or 0 = infinite)
 * - Optional cumulative linking: 1 -> (1+2) -> (1+2+3) -> ...
 * - Optional combined block passes M times (0..20 or -1 = infinite)
 */
export function buildHifzPlaybackSchedule(config: HifzLoopConfig): HifzScheduleStep[] {
  const {keys, cumulative} = config;
  if (keys.length === 0) return [];

  const totalAyahs = keys.length;
  const eachRepeats = config.eachAyahRepeats === 0 ? 1 : Math.max(1, Math.min(20, Math.round(config.eachAyahRepeats)));
  const blockTotal = config.blockRepeats;
  const finiteBlockPasses = blockTotal < 0 ? 1 : Math.max(0, Math.min(20, Math.round(blockTotal)));

  const steps: HifzScheduleStep[] = [];

  if (cumulative) {
    // Classic cumulative linking: (1) -> (1,2) -> (1,2,3) -> ...
    for (let end = 0; end < totalAyahs; end += 1) {
      for (let r = 1; r <= eachRepeats; r += 1) {
        for (let i = 0; i <= end; i += 1) {
          steps.push({
            ayahKey: keys[i],
            ayahIndex: i + 1,
            totalAyahs,
            ayahRepeat: r,
            ayahRepeatTotal: config.eachAyahRepeats === 0 ? 0 : eachRepeats,
            blockPass: end + 1,
            blockPassTotal: totalAyahs,
            stage: 'cumulative',
          });
        }
      }
    }
  } else {
    // Standard per-ayah repetitions first
    for (let i = 0; i < totalAyahs; i += 1) {
      for (let r = 1; r <= eachRepeats; r += 1) {
        steps.push({
          ayahKey: keys[i],
          ayahIndex: i + 1,
          totalAyahs,
          ayahRepeat: r,
          ayahRepeatTotal: config.eachAyahRepeats === 0 ? 0 : eachRepeats,
          blockPass: 0,
          blockPassTotal: blockTotal,
          stage: 'ayah',
        });
      }
    }
  }

  // Optional combined block passes to lock transitions between ayahs
  if (finiteBlockPasses > 0 && totalAyahs > 1) {
    for (let pass = 1; pass <= finiteBlockPasses; pass += 1) {
      for (let i = 0; i < totalAyahs; i += 1) {
        steps.push({
          ayahKey: keys[i],
          ayahIndex: i + 1,
          totalAyahs,
          ayahRepeat: 1,
          ayahRepeatTotal: 1,
          blockPass: pass,
          blockPassTotal: blockTotal,
          stage: 'block',
        });
      }
    }
  }

  return steps;
}

/**
 * Formats a concise, calm Arabic progress chip for the Mushaf Reader.
 * Example: "آية 3/5 • تكرار 2/3"
 */
export function formatHifzCounterChip(params: {
  stage: 'idle' | 'ayah' | 'block' | 'cumulative';
  ayahIndex: number;
  totalAyahs: number;
  ayahRepeat: number;
  ayahRepeatTotal: number;
  blockPass: number;
  blockPassTotal: number;
}): string {
  if (params.stage === 'idle' || params.totalAyahs <= 0) return '';

  const repText =
    params.ayahRepeatTotal === 0
      ? `${params.ayahRepeat}/∞`
      : `${params.ayahRepeat}/${params.ayahRepeatTotal}`;

  if (params.stage === 'block') {
    const passText =
      params.blockPassTotal < 0
        ? `${params.blockPass}/∞`
        : `${params.blockPass}/${params.blockPassTotal}`;
    return `ربط المقطع ${passText} • آية ${params.ayahIndex}/${params.totalAyahs}`;
  }

  if (params.stage === 'cumulative') {
    return `ربط تراكمي ${params.blockPass}/${params.totalAyahs} • آية ${params.ayahIndex}/${params.totalAyahs}`;
  }

  return `آية ${params.ayahIndex}/${params.totalAyahs} • تكرار ${repText}`;
}

/**
 * Computes word-level diff between two Arabic Quranic verses using normalized Arabic
 * matching while strictly preserving original Uthmani glyphs and diacritics.
 */
export function diffWordsArabic(
  baseText: string,
  compareText: string
): {base: DiffSegment[]; compare: DiffSegment[]} {
  const baseWords = baseText.trim().split(/\s+/).filter(Boolean);
  const compWords = compareText.trim().split(/\s+/).filter(Boolean);

  const baseNorm = baseWords.map((w) => normalizeArabicForSearch(w));
  const compNorm = compWords.map((w) => normalizeArabicForSearch(w));

  const compSet = new Set(compNorm);
  const baseSet = new Set(baseNorm);

  // Use LCS for clean sequence-preserving diff
  const m = baseNorm.length;
  const n = compNorm.length;
  const dp: number[][] = Array.from({length: m + 1}, () => Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i -= 1) {
    for (let j = n - 1; j >= 0; j -= 1) {
      if (baseNorm[i] === compNorm[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const baseMatched = new Array<boolean>(m).fill(false);
  const compMatched = new Array<boolean>(n).fill(false);
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (baseNorm[i] === compNorm[j]) {
      baseMatched[i] = true;
      compMatched[j] = true;
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      i += 1;
    } else {
      j += 1;
    }
  }

  const base: DiffSegment[] = baseWords.map((text, idx) => ({
    text,
    kind: baseMatched[idx] && compSet.has(baseNorm[idx]) ? 'same' : 'diff',
  }));
  const compare: DiffSegment[] = compWords.map((text, idx) => ({
    text,
    kind: compMatched[idx] && baseSet.has(compNorm[idx]) ? 'same' : 'diff',
  }));

  return {base, compare};
}

/**
 * Splits an ayah into tokens marked for masking based on selected Peek-to-Recite mode.
 */
export function splitAyahForMask(textUthmani: string, mode: PeekMaskMode): MaskedWordToken[] {
  const rawTokens = textUthmani.trim().split(/\s+/).filter(Boolean);
  if (rawTokens.length === 0) return [];

  // Identify real word indices (exclude standalone pause marks like ۚ ۖ ۗ ۚ)
  const wordIndices: number[] = [];
  rawTokens.forEach((tok, idx) => {
    const cleaned = normalizeArabicForSearch(tok);
    if (cleaned.length > 0) wordIndices.push(idx);
  });

  const firstWordIdx = wordIndices[0] ?? 0;
  const lastWordIdx = wordIndices[wordIndices.length - 1] ?? rawTokens.length - 1;

  return rawTokens.map((text, index) => {
    const isRealWord = normalizeArabicForSearch(text).length > 0;
    let shouldMask = false;
    if (mode === 'all') {
      shouldMask = isRealWord;
    } else if (mode === 'except-first') {
      shouldMask = isRealWord && index !== firstWordIdx;
    } else if (mode === 'last-word') {
      shouldMask = isRealWord && index === lastWordIdx;
    }
    return {text, index, shouldMask};
  });
}

export function mapConfidenceToQuality(confidence: HifzConfidence): SrsQuality {
  if (confidence === 'easy') return 5;
  if (confidence === 'medium') return 3;
  return 1;
}

/**
 * Groups local Hifz SM-2 records into calm, guilt-free revision categories:
 * جديد (new) -> تثبيت (learning/review) -> راسخ (mature)
 */
export function buildQuietRevisionSummary(
  records: HifzSrsRecord[],
  now: number = Date.now()
): QuietRevisionSummary {
  const dueNow: HifzSrsRecord[] = [];
  const newItems: HifzSrsRecord[] = [];
  const reinforcing: HifzSrsRecord[] = [];
  const solid: HifzSrsRecord[] = [];
  const needsAttention: HifzSrsRecord[] = [];

  const sorted = [...records].sort((a, b) => a.dueAt - b.dueAt);
  for (const rec of sorted) {
    if (rec.needsReinforcement || (rec.peekCount ?? 0) > 0) {
      needsAttention.push(rec);
    }
    if (rec.dueAt <= now) {
      dueNow.push(rec);
    }
    if (rec.status === 'new') {
      newItems.push(rec);
    } else if (rec.status === 'mature') {
      solid.push(rec);
    } else {
      reinforcing.push(rec);
    }
  }

  return {dueNow, newItems, reinforcing, solid, needsAttention};
}
