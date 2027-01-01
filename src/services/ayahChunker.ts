/**
 * Smart Long-Ayah Quranic Waqf Chunker & Real-Waveform Breath Silence Aligner.
 *
 * Pure text chunking + RMS silence-dip segmentation ensure long ayahs (e.g. Ayah Al-Kursi 2:255)
 * are split naturally at Sheikh Mahmoud Khalil Al-Husary's real breathing pauses — never mid-word!
 */

import {getSharedVoiceAudioContext} from './voiceRecitationEngine';

export const LONG_AYAH_CHUNK_WORD_THRESHOLD = 11;
export const LONG_AYAH_CHUNK_DURATION_SEC = 9;

export type EchoPausePreset = 'comfortable' | 'long';

export interface AyahTextChunk {
  index: number;
  text: string;
  wordCount: number;
  charWeight: number;
}

export interface SegmentedAyahChunk extends AyahTextChunk {
  startSec: number;
  endSec: number;
  durationSec: number;
}

export interface CachedAyahSegmentation {
  ayahKey: string;
  durationSec: number;
  chunks: SegmentedAyahChunk[];
  buffer: AudioBuffer;
  sourceUrl: string;
}

// Authentic Quranic waqf/stop annotation characters
const WAQF_MARK_REGEX = /[\u06D6\u06D7\u06D8\u06D9\u06DA\u06DB\u06DC]/;
// Common natural Arabic clause boundary starters (fallback when waqf marks are far apart)
const CLAUSE_STARTERS = new Set([
  'ومن', 'وما', 'ولا', 'ولم', 'ولكن', 'ولقد', 'ولو', 'وان', 'واذ', 'واذا',
  'فهو', 'فان', 'فاذا', 'فمن', 'فلا', 'يعلم', 'وسع', 'وهو', 'الا', 'انما',
  'ذلك', 'اولئك', 'الذين', 'له', 'لهم', 'لها', 'على', 'حتى', 'اذ', 'اذا',
]);

function normalizeStarterCheck(rawWord: string): string {
  return rawWord
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .trim();
}

function isStandaloneWaqfSymbol(token: string): boolean {
  const stripped = token.replace(/[\u06D6-\u06ED\s\u0640]/g, '');
  return stripped.length === 0;
}

function countActualWords(raw: string): number {
  return raw
    .trim()
    .split(/\s+/)
    .filter((t) => !isStandaloneWaqfSymbol(t) && /[\u0621-\u064A]/.test(t)).length;
}

function computeCharWeight(raw: string): number {
  const cleaned = raw.replace(/[\u064B-\u065F\u06D6-\u06ED\u0640\s]/g, '');
  return Math.max(1, cleaned.length);
}

/**
 * Splits a long ayah into natural ~5–11 word memorization phrases.
 * Priority 1: authentic Quranic waqf/stop marks (ۖ ۗ ۚ ۛ ۙ ۘ ۜ).
 * Priority 2: natural Arabic clause boundaries when a phrase exceeds ~11 words.
 * Never leaves tiny 1–2 word orphan chunks.
 */
export function chunkLongAyahText(textUthmani: string): AyahTextChunk[] {
  const rawTokens = textUthmani.trim().split(/\s+/).filter(Boolean);
  const totalWords = countActualWords(textUthmani);
  if (totalWords <= LONG_AYAH_CHUNK_WORD_THRESHOLD) {
    return [
      {
        index: 0,
        text: textUthmani.trim(),
        wordCount: totalWords,
        charWeight: computeCharWeight(textUthmani),
      },
    ];
  }

  // Group standalone waqf symbols onto the preceding word token so marks stay attached
  const tokens: Array<{text: string; hasWaqfAfter: boolean; isWord: boolean}> = [];
  for (const tok of rawTokens) {
    if (isStandaloneWaqfSymbol(tok)) {
      if (tokens.length > 0) {
        tokens[tokens.length - 1].text = `${tokens[tokens.length - 1].text} ${tok}`;
        if (WAQF_MARK_REGEX.test(tok)) {
          tokens[tokens.length - 1].hasWaqfAfter = true;
        }
      }
      continue;
    }
    tokens.push({
      text: tok,
      hasWaqfAfter: WAQF_MARK_REGEX.test(tok),
      isWord: /[\u0621-\u064A]/.test(tok),
    });
  }

  // Pass 1: split cleanly at authentic Waqf marks (merging ultra-short < 4 word runs smoothly)
  const phrases: string[][] = [];
  let current: string[] = [];
  let currentWords = 0;

  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i];
    current.push(t.text);
    if (t.isWord) currentWords += 1;

    const remainingWords = tokens
      .slice(i + 1)
      .filter((x) => x.isWord).length;

    const atWaqf = t.hasWaqfAfter && currentWords >= 4 && remainingWords >= 3;
    if (atWaqf) {
      phrases.push(current);
      current = [];
      currentWords = 0;
    }
  }
  if (current.length > 0) phrases.push(current);

  // Pass 2: subdivide any phrase still longer than 11 words at natural Arabic clause boundaries
  const balanced: string[][] = [];
  for (const ph of phrases) {
    if (ph.length <= LONG_AYAH_CHUNK_WORD_THRESHOLD) {
      balanced.push(ph);
      continue;
    }
    let sliceStart = 0;
    while (sliceStart < ph.length) {
      const rem = ph.length - sliceStart;
      if (rem <= LONG_AYAH_CHUNK_WORD_THRESHOLD) {
        balanced.push(ph.slice(sliceStart));
        break;
      }
      // Search natural boundary in window [sliceStart + 5, sliceStart + 11]
      const minCut = sliceStart + 5;
      const maxCut = Math.min(ph.length - 3, sliceStart + LONG_AYAH_CHUNK_WORD_THRESHOLD);
      let chosenCut = -1;
      // Prefer a clause starter right after the cut
      for (let c = maxCut; c >= minCut; c -= 1) {
        const nextWordNorm = normalizeStarterCheck(ph[c]);
        if (CLAUSE_STARTERS.has(nextWordNorm)) {
          chosenCut = c;
          break;
        }
      }
      if (chosenCut < 0) {
        // Fallback near midpoint to keep balanced 5–11 word phrases
        chosenCut = Math.min(maxCut, Math.max(minCut, sliceStart + Math.min(8, Math.round(rem / 2))));
      }
      balanced.push(ph.slice(sliceStart, chosenCut));
      sliceStart = chosenCut;
    }
  }

  // Pass 3: eliminate any tiny 1–2 word orphan tail by merging into previous phrase
  const merged: string[][] = [];
  for (const ph of balanced) {
    const wc = ph.filter((x) => /[\u0621-\u064A]/.test(x)).length;
    if (merged.length > 0 && wc <= 2) {
      merged[merged.length - 1] = [...merged[merged.length - 1], ...ph];
    } else {
      merged.push(ph);
    }
  }

  return merged.map((words, index) => {
    const text = words.join(' ').trim();
    return {
      index,
      text,
      wordCount: countActualWords(text),
      charWeight: computeCharWeight(text),
    };
  });
}

/**
 * Computes generous breathing repetition silence duration (in ms) scaled to phrase/ayah length.
 * Never returns back-to-back 0ms jumps.
 */
export function computeBreathingPauseMs(
  audioDurationSec: number,
  preset: EchoPausePreset = 'comfortable',
  isChunk = false
): number {
  const safeDur = Number.isFinite(audioDurationSec) && audioDurationSec > 0 ? audioDurationSec : 3.5;
  if (preset === 'long') {
    return Math.round(Math.max(6, safeDur * 2.2 + 3.5) * 1000);
  }
  if (isChunk) {
    return Math.round(Math.max(4.5, safeDur * 1.65) * 1000);
  }
  return Math.round(Math.max(4, safeDur * 1.6 + 2) * 1000);
}

/**
 * Scans mono RMS energy windows (30ms step) around each estimated proportional boundary (±20%)
 * and snaps the cut cleanly onto Al-Husary's real breath silence trough (>= 160ms).
 *
 * Pure, DOM-free DSP function — 100% unit-testable with synthetic PCM waveforms.
 */
export function alignChunkBoundariesWithRms(
  samples: Float32Array,
  sampleRate: number,
  durationSec: number,
  chunks: AyahTextChunk[]
): SegmentedAyahChunk[] {
  if (chunks.length <= 1 || samples.length === 0 || sampleRate <= 0 || durationSec <= 0.2) {
    return chunks.map((c, idx) => ({
      ...c,
      startSec: idx === 0 ? 0 : durationSec,
      endSec: durationSec,
      durationSec: idx === 0 ? durationSec : 0,
    }));
  }

  const windowSec = 0.03; // 30ms step
  const windowSamples = Math.max(1, Math.floor(sampleRate * windowSec));
  const numWindows = Math.max(1, Math.floor(samples.length / windowSamples));
  const rms = new Float32Array(numWindows);
  let maxRms = 0;

  for (let w = 0; w < numWindows; w += 1) {
    const start = w * windowSamples;
    const end = Math.min(samples.length, start + windowSamples);
    let sumSq = 0;
    for (let s = start; s < end; s += 1) {
      const v = samples[s];
      sumSq += v * v;
    }
    const val = Math.sqrt(sumSq / Math.max(1, end - start));
    rms[w] = val;
    if (val > maxRms) maxRms = val;
  }

  const silenceThreshold = Math.max(0.008, maxRms * 0.085);
  const minPauseWindows = Math.max(3, Math.round(0.16 / windowSec)); // >= 160ms (~5-6 windows)

  const totalWeight = chunks.reduce((acc, c) => acc + c.charWeight, 0) || 1;
  const searchRadiusSec = Math.max(1.2, durationSec * 0.2);

  const cutPoints: number[] = [0];
  let cumulativeWeight = 0;

  for (let i = 0; i < chunks.length - 1; i += 1) {
    cumulativeWeight += chunks[i].charWeight;
    const estSec = (cumulativeWeight / totalWeight) * durationSec;
    const prevCut = cutPoints[cutPoints.length - 1];

    const loSec = Math.max(prevCut + 1.0, estSec - searchRadiusSec);
    const hiSec = Math.min(durationSec - (chunks.length - 1 - i) * 0.8, estSec + searchRadiusSec);
    const loW = Math.max(0, Math.floor(loSec / windowSec));
    const hiW = Math.min(numWindows - 1, Math.ceil(hiSec / windowSec));

    if (hiW <= loW) {
      cutPoints.push(Math.max(prevCut + 0.5, Math.min(durationSec - 0.5, estSec)));
      continue;
    }

    // Collect contiguous silence troughs >= minPauseWindows inside the search window
    let bestMidSec: number | null = null;
    let bestScore = Infinity;

    let runStart = -1;
    for (let w = loW; w <= hiW + 1; w += 1) {
      const isQuiet = w <= hiW && rms[w] <= silenceThreshold;
      if (isQuiet && runStart < 0) {
        runStart = w;
      } else if (!isQuiet && runStart >= 0) {
        const runLen = w - runStart;
        if (runLen >= minPauseWindows) {
          const midW = (runStart + w - 1) / 2;
          const midSec = midW * windowSec;
          const distPenalty = Math.abs(midSec - estSec) / searchRadiusSec;
          // Prefer real long pauses close to the proportional Waqf estimate
          const score = distPenalty - Math.min(0.6, runLen * 0.04);
          if (score < bestScore) {
            bestScore = score;
            bestMidSec = midSec;
          }
        }
        runStart = -1;
      }
    }

    if (bestMidSec !== null) {
      cutPoints.push(Number(bestMidSec.toFixed(3)));
    } else {
      // Fallback: pick smoothed lowest-energy dip inside search range
      let minDipVal = Infinity;
      let minDipW = Math.round(estSec / windowSec);
      const smoothRadius = 2;
      for (let w = loW; w <= hiW; w += 1) {
        let sum = 0;
        let cnt = 0;
        for (let k = Math.max(0, w - smoothRadius); k <= Math.min(numWindows - 1, w + smoothRadius); k += 1) {
          sum += rms[k];
          cnt += 1;
        }
        const avg = sum / cnt;
        if (avg < minDipVal) {
          minDipVal = avg;
          minDipW = w;
        }
      }
      cutPoints.push(Number(Math.max(prevCut + 0.5, Math.min(durationSec - 0.5, minDipW * windowSec)).toFixed(3)));
    }
  }

  cutPoints.push(Number(durationSec.toFixed(3)));

  return chunks.map((chunk, i) => {
    const startSec = cutPoints[i];
    const endSec = Math.max(startSec + 0.1, cutPoints[i + 1]);
    return {
      ...chunk,
      startSec,
      endSec,
      durationSec: Number((endSec - startSec).toFixed(3)),
    };
  });
}

// Tiny bounded in-memory LRU cache (max 6 decoded buffers to keep mobile Safari/Chrome memory lean)
const MAX_BUFFER_CACHE = 6;
const bufferCache = new Map<string, CachedAyahSegmentation>();
const TIMESTAMP_STORAGE_PREFIX = 'midad:hifz:chunks:v1:';

function readCachedTimestamps(ayahKey: string): Array<{startSec: number; endSec: number}> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${TIMESTAMP_STORAGE_PREFIX}${ayahKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Array<{startSec: number; endSec: number}>;
    if (!Array.isArray(parsed) || parsed.length < 2) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveCachedTimestamps(ayahKey: string, chunks: SegmentedAyahChunk[]): void {
  if (typeof window === 'undefined') return;
  try {
    const compact = chunks.map((c) => ({startSec: c.startSec, endSec: c.endSec}));
    window.localStorage.setItem(`${TIMESTAMP_STORAGE_PREFIX}${ayahKey}`, JSON.stringify(compact));
  } catch {
    // Safe storage quota ignore
  }
}

export function clearAyahChunkCache(): void {
  bufferCache.clear();
}

/**
 * Fetches & decodes a long ayah MP3 (trying verified primary + mirror HTTPS URLs),
 * snaps chunk cuts onto Al-Husary's real breath pauses, and caches both timestamps & buffer.
 * Returns `null` gracefully on network/CORS/decode failure so playback never chops mid-word.
 */
export async function loadAndSegmentAyahAudio(
  ayahKey: string,
  textUthmani: string,
  urls: string[],
  signal?: AbortSignal
): Promise<CachedAyahSegmentation | null> {
  const textChunks = chunkLongAyahText(textUthmani);
  if (textChunks.length <= 1) return null;

  const existing = bufferCache.get(ayahKey);
  if (existing && existing.chunks.length === textChunks.length) {
    // Refresh LRU position
    bufferCache.delete(ayahKey);
    bufferCache.set(ayahKey, existing);
    return existing;
  }

  const ctx = getSharedVoiceAudioContext();
  if (!ctx) return null;

  for (const url of urls) {
    if (!url) continue;
    try {
      const res = await fetch(url, {signal, mode: 'cors'});
      if (!res.ok) continue;
      const arr = await res.arrayBuffer();
      if (signal?.aborted) return null;

      const decoded = await ctx.decodeAudioData(arr.slice(0));
      if (signal?.aborted) return null;

      // Re-use saved timestamps if chunk count & duration still match cleanly
      const savedTs = readCachedTimestamps(ayahKey);
      let segmented: SegmentedAyahChunk[];
      if (
        savedTs &&
        savedTs.length === textChunks.length &&
        Math.abs(savedTs[savedTs.length - 1].endSec - decoded.duration) < 0.6
      ) {
        segmented = textChunks.map((c, idx) => ({
          ...c,
          startSec: savedTs[idx].startSec,
          endSec: Math.min(decoded.duration, savedTs[idx].endSec),
          durationSec: Math.max(0.1, savedTs[idx].endSec - savedTs[idx].startSec),
        }));
      } else {
        const mono = decoded.getChannelData(0);
        segmented = alignChunkBoundariesWithRms(mono, decoded.sampleRate, decoded.duration, textChunks);
        saveCachedTimestamps(ayahKey, segmented);
      }

      const entry: CachedAyahSegmentation = {
        ayahKey,
        durationSec: decoded.duration,
        chunks: segmented,
        buffer: decoded,
        sourceUrl: url,
      };

      if (bufferCache.size >= MAX_BUFFER_CACHE) {
        const oldestKey = bufferCache.keys().next().value;
        if (oldestKey) bufferCache.delete(oldestKey);
      }
      bufferCache.set(ayahKey, entry);
      return entry;
    } catch {
      if (signal?.aborted) return null;
      // Try next verified mirror URL gracefully
    }
  }

  return null;
}
