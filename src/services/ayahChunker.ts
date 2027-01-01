/**
 * Verified Waqf-Safe Ayah Chunking Engine for Sheikh Mahmoud Khalil Al-Husary (Al-Mu'allim).
 *
 * STRICT GOLDEN RULE:
 * Partial text display and sliced audio [startMs, endMs] are ONLY permitted when mapped
 * 1:1 to exact [startWordIndex, endWordIndex] from:
 *   1) Verified word-level timestamps from Quran.com API v4
 *      (`https://api.quran.com/api/v4/chapter_recitations/12/{chapter}?segments=true`), OR
 *   2) User-calibrated manual Waqf anchors saved in IndexedDB (`waqfAnchors`).
 *
 * Zero proportional character math. Zero blind ±20% RMS waveform slicing.
 * Whenever word segments are missing, offline, or have mismatched word counts
 * (e.g., 2:282 has 141 QDC segments vs 128 Uthmani tokens), we safely fall back to
 * FULL-AYAH authentic playback with complete text visible on screen.
 */

import {db, type WaqfAnchorPoint, type WaqfAnchorRecord} from '../db/schema';

export const LONG_AYAH_CALIBRATE_WORD_THRESHOLD = 15;
export const MIN_CHUNK_WORDS = 3;
export const FORBIDDEN_LA_WAQF_MARK = '\u06D9'; // ۙ (لا وقف)
export const PERMISSIBLE_WAQF_MARKS_REGEX = /[\u06D6\u06D7\u06D8\u06DA\u06DB]/; // ۖ ۗ ۘ ۚ ۛ
export const HUSARY_QDC_RECITATION_ID = 12;

export type EchoPausePreset = 'comfortable' | 'long';
export type AyahChunkSource = 'verified_qdc' | 'manual_anchor';

/** `[wordPosition1Based, startMs, endMs]` from Quran.com v4 chapter_recitations segments */
export type QdcWordSegmentTuple = readonly [number, number, number];

export interface QdcAyahTiming {
  verseKey: string;
  timestampFromMs: number;
  timestampToMs: number;
  segments: QdcWordSegmentTuple[];
}

export interface QdcChapterTimingsCache {
  surahNumber: number;
  audioUrl: string;
  ayahs: Record<string, QdcAyahTiming>;
  fetchedAt: number;
}

export interface WaqfSafeChunk {
  index: number;
  startWordIndex: number;
  endWordIndex: number;
  startMs: number;
  endMs: number;
  durationSec: number;
  text: string;
  wordCount: number;
  source: AyahChunkSource;
  audioUrl: string;
}

export interface AyahChunkPlan {
  ayahKey: string;
  audioUrl: string;
  chunks: WaqfSafeChunk[];
  source: AyahChunkSource;
}

/**
 * Splits display Uthmanic ayah text into authentic word tokens while keeping
 * standalone Waqf annotation symbols attached to the preceding word so
 * `ayahWords.slice(startWordIndex, endWordIndex + 1)` matches 100% visually & structurally.
 */
export function splitAyahDisplayWords(textUthmani: string): string[] {
  const rawTokens = textUthmani.trim().split(/\s+/).filter(Boolean);
  const words: string[] = [];

  for (const tok of rawTokens) {
    const stripped = tok.replace(/[\u06D6-\u06ED\u06DD\u06DE\u06E9\u0640\s]/g, '');
    const isStandaloneMark = stripped.length === 0 || !/[\u0621-\u064A]/.test(stripped);
    if (isStandaloneMark) {
      if (words.length > 0) {
        words[words.length - 1] = `${words[words.length - 1]} ${tok}`;
      }
      continue;
    }
    words.push(tok);
  }
  return words;
}

/** Returns true strictly if this word token ends with a permissible Quranic Waqf mark (NEVER ۙ). */
export function hasPermissibleWaqfMark(wordToken: string): boolean {
  if (!wordToken) return false;
  if (wordToken.includes(FORBIDDEN_LA_WAQF_MARK)) return false;
  return PERMISSIBLE_WAQF_MARKS_REGEX.test(wordToken);
}

/** Returns true strictly if this word token contains the forbidden `لا وقف` mark (`ۙ`). */
export function hasForbiddenWaqfMark(wordToken: string): boolean {
  return Boolean(wordToken && wordToken.includes(FORBIDDEN_LA_WAQF_MARK));
}

/**
 * Generates generous non-zero breathing repetition silence duration (in ms) scaled to audio length.
 */
export function computeBreathingPauseMs(
  audioDurationSec: number,
  preset: EchoPausePreset = 'comfortable',
  isChunk = false
): number {
  const safeDur =
    Number.isFinite(audioDurationSec) && audioDurationSec > 0 ? audioDurationSec : 3.5;
  if (preset === 'long') {
    return Math.round(Math.max(6, safeDur * 2.2 + 3.5) * 1000);
  }
  if (isChunk) {
    return Math.round(Math.max(4.5, safeDur * 1.65) * 1000);
  }
  return Math.round(Math.max(4, safeDur * 1.6 + 2) * 1000);
}

/**
 * Normalizes and validates QDC word segments for a single ayah.
 * Enforces strict 1:1 word-count equality AND strictly ordered millisecond ranges.
 * Returns `null` if ANY anomaly/mismatch exists (e.g., 2:282's 141 vs 128).
 */
export function validateQdcWordSegments(
  ayahWords: readonly string[],
  rawSegments: readonly QdcWordSegmentTuple[]
): Array<{startMs: number; endMs: number}> | null {
  if (!Array.isArray(ayahWords) || ayahWords.length === 0) return null;
  if (!Array.isArray(rawSegments) || rawSegments.length !== ayahWords.length) {
    return null;
  }

  const normalized: Array<{startMs: number; endMs: number}> = [];
  for (let i = 0; i < rawSegments.length; i += 1) {
    const tuple = rawSegments[i];
    if (!Array.isArray(tuple) || tuple.length < 3) return null;
    const [wordPos, startMs, endMs] = tuple;
    if (
      !Number.isFinite(wordPos) ||
      !Number.isFinite(startMs) ||
      !Number.isFinite(endMs)
    ) {
      return null;
    }
    if (startMs < 0 || endMs <= startMs) return null;
    normalized.push({startMs, endMs});
  }

  return normalized;
}

/**
 * Builds verified Waqf-safe chunks from Quran.com v4 word-level timestamps.
 *
 * Hard rules enforced:
 * - Strict 1:1 match: `segments.length === ayahWords.length` (otherwise returns `null`).
 * - NEVER breaks at `ۙ` (`\u06D9`, لا وقف).
 * - ONLY breaks at permissible Waqf marks (`ۖ ۗ ۘ ۚ ۛ`).
 * - Minimum 3 words per chunk.
 * - Never leaves final 1–2 words orphaned.
 * - Screen text is strictly `ayahWords.slice(startWordIndex, endWordIndex + 1).join(' ')`.
 */
export function buildWaqfSafeChunks(
  ayahWords: readonly string[],
  rawSegments: readonly QdcWordSegmentTuple[],
  audioUrl: string,
  baseOffsetMs = 0
): WaqfSafeChunk[] | null {
  const validSegs = validateQdcWordSegments(ayahWords, rawSegments);
  if (!validSegs || !audioUrl) return null;

  const total = ayahWords.length;
  if (total < MIN_CHUNK_WORDS * 2) {
    return null; // Short ayah — keep complete
  }

  // Identify valid endWordIndex cut points strictly at permissible Waqf marks
  const cutEnds: number[] = [];
  let chunkStart = 0;

  for (let i = 0; i < total - 1; i += 1) {
    const word = ayahWords[i];
    if (hasForbiddenWaqfMark(word)) continue;
    if (!hasPermissibleWaqfMark(word)) continue;

    const wordsInChunk = i - chunkStart + 1;
    const remainingWords = total - 1 - i;

    if (wordsInChunk >= MIN_CHUNK_WORDS && remainingWords >= MIN_CHUNK_WORDS) {
      cutEnds.push(i);
      chunkStart = i + 1;
    }
  }

  if (cutEnds.length === 0) {
    return null; // No permissible internal Waqf cuts -> play full ayah safely
  }

  const chunks: WaqfSafeChunk[] = [];
  let startIdx = 0;
  const allEnds = [...cutEnds, total - 1];

  for (let c = 0; c < allEnds.length; c += 1) {
    const endIdx = allEnds[c];
    const startMs = Math.max(0, Math.round(validSegs[startIdx].startMs + baseOffsetMs));
    const endMs = Math.max(startMs + 150, Math.round(validSegs[endIdx].endMs + baseOffsetMs));
    const text = ayahWords.slice(startIdx, endIdx + 1).join(' ').trim();
    chunks.push({
      index: c,
      startWordIndex: startIdx,
      endWordIndex: endIdx,
      startMs,
      endMs,
      durationSec: Number(((endMs - startMs) / 1000).toFixed(3)),
      text,
      wordCount: endIdx - startIdx + 1,
      source: 'verified_qdc',
      audioUrl,
    });
    startIdx = endIdx + 1;
  }

  return chunks.length > 1 ? chunks : null;
}

/**
 * Builds exact manual-anchor chunks from user-calibrated `{ endWordIndex, endMs }` points.
 * Hard-excludes `ۙ` (`\u06D9`, لا وقف), enforces min 3 words, never leaves final 1–2 words orphaned.
 */
export function buildManualAnchorChunks(
  ayahWords: readonly string[],
  anchors: readonly WaqfAnchorPoint[],
  audioUrl: string,
  durationMs: number
): WaqfSafeChunk[] | null {
  const total = ayahWords.length;
  if (!audioUrl || total < MIN_CHUNK_WORDS * 2 || !Array.isArray(anchors) || anchors.length === 0) {
    return null;
  }

  const safeDurMs = Number.isFinite(durationMs) && durationMs > 500 ? durationMs : 0;
  const sorted = [...anchors]
    .filter(
      (a) =>
        Number.isInteger(a.endWordIndex) &&
        a.endWordIndex >= MIN_CHUNK_WORDS - 1 &&
        a.endWordIndex <= total - MIN_CHUNK_WORDS - 1 &&
        Number.isFinite(a.endMs) &&
        a.endMs > 200 &&
        (!safeDurMs || a.endMs < safeDurMs - 200) &&
        !hasForbiddenWaqfMark(ayahWords[a.endWordIndex])
    )
    .sort((a, b) => a.endWordIndex - b.endWordIndex);

  // Deduplicate & ensure strictly increasing word index and ms timestamp
  const cleanAnchors: WaqfAnchorPoint[] = [];
  for (const a of sorted) {
    const prev = cleanAnchors[cleanAnchors.length - 1];
    if (prev) {
      if (a.endWordIndex - prev.endWordIndex < MIN_CHUNK_WORDS) continue;
      if (a.endMs <= prev.endMs + 200) continue;
    }
    cleanAnchors.push(a);
  }

  if (cleanAnchors.length === 0) return null;

  const chunks: WaqfSafeChunk[] = [];
  let startIdx = 0;
  let startMs = 0;

  for (let c = 0; c < cleanAnchors.length; c += 1) {
    const anchor = cleanAnchors[c];
    const endIdx = anchor.endWordIndex;
    const endMs = Math.round(anchor.endMs);
    chunks.push({
      index: c,
      startWordIndex: startIdx,
      endWordIndex: endIdx,
      startMs,
      endMs,
      durationSec: Number(((endMs - startMs) / 1000).toFixed(3)),
      text: ayahWords.slice(startIdx, endIdx + 1).join(' ').trim(),
      wordCount: endIdx - startIdx + 1,
      source: 'manual_anchor',
      audioUrl,
    });
    startIdx = endIdx + 1;
    startMs = endMs;
  }

  const finalEndMs = safeDurMs > startMs + 200 ? Math.round(safeDurMs) : startMs + 4000;
  chunks.push({
    index: chunks.length,
    startWordIndex: startIdx,
    endWordIndex: total - 1,
    startMs,
    endMs: finalEndMs,
    durationSec: Number(((finalEndMs - startMs) / 1000).toFixed(3)),
    text: ayahWords.slice(startIdx, total).join(' ').trim(),
    wordCount: total - startIdx,
    source: 'manual_anchor',
    audioUrl,
  });

  return chunks.length > 1 ? chunks : null;
}

// ============================================================
// IndexedDB & Memory Caching for QDC Verified Word Segments
// ============================================================

const memoryChapterCache = new Map<number, QdcChapterTimingsCache>();
const inFlightChapterFetches = new Map<number, Promise<QdcChapterTimingsCache | null>>();
const QDC_META_PREFIX = 'husary-muallim-qdc:v1:';

function parseQdcChapterResponse(
  surahNumber: number,
  rawJson: unknown
): QdcChapterTimingsCache | null {
  const audioFile = (rawJson as {audio_file?: Record<string, unknown>})?.audio_file;
  if (!audioFile || typeof audioFile !== 'object') return null;

  const audioUrl = typeof audioFile.audio_url === 'string' ? audioFile.audio_url.trim() : '';
  const timestamps = audioFile.timestamps;
  if (!audioUrl || !Array.isArray(timestamps) || timestamps.length === 0) return null;

  const ayahs: Record<string, QdcAyahTiming> = {};
  for (const item of timestamps) {
    if (!item || typeof item !== 'object') continue;
    const row = item as {
      verse_key?: unknown;
      timestamp_from?: unknown;
      timestamp_to?: unknown;
      segments?: unknown;
    };
    const verseKey = typeof row.verse_key === 'string' ? row.verse_key : '';
    if (!verseKey || !Array.isArray(row.segments)) continue;
    const segments: QdcWordSegmentTuple[] = [];
    let valid = true;
    for (const seg of row.segments) {
      if (
        !Array.isArray(seg) ||
        seg.length < 3 ||
        typeof seg[0] !== 'number' ||
        typeof seg[1] !== 'number' ||
        typeof seg[2] !== 'number'
      ) {
        valid = false;
        break;
      }
      segments.push([seg[0], seg[1], seg[2]]);
    }
    if (!valid || segments.length === 0) continue;
    ayahs[verseKey] = {
      verseKey,
      timestampFromMs: typeof row.timestamp_from === 'number' ? row.timestamp_from : segments[0][1],
      timestampToMs:
        typeof row.timestamp_to === 'number'
          ? row.timestamp_to
          : segments[segments.length - 1][2],
      segments,
    };
  }

  if (Object.keys(ayahs).length === 0) return null;
  return {
    surahNumber,
    audioUrl,
    ayahs,
    fetchedAt: Date.now(),
  };
}

export async function fetchHusaryChapterTimings(
  surahNumber: number,
  signal?: AbortSignal
): Promise<QdcChapterTimingsCache | null> {
  if (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > 114) {
    return null;
  }

  const mem = memoryChapterCache.get(surahNumber);
  if (mem) return mem;

  // Try IndexedDB offline cache first
  try {
    const cached = await db.appMeta.get(`${QDC_META_PREFIX}${surahNumber}`);
    if (cached && cached.value && typeof cached.value === 'object') {
      const val = cached.value as QdcChapterTimingsCache;
      if (val.audioUrl && val.ayahs && Object.keys(val.ayahs).length > 0) {
        memoryChapterCache.set(surahNumber, val);
        return val;
      }
    }
  } catch {
    // IndexedDB unavailable in SSR/tests — proceed to fetch
  }

  if (inFlightChapterFetches.has(surahNumber)) {
    return inFlightChapterFetches.get(surahNumber) ?? null;
  }

  const promise = (async (): Promise<QdcChapterTimingsCache | null> => {
    const endpoint = `https://api.quran.com/api/v4/chapter_recitations/${HUSARY_QDC_RECITATION_ID}/${surahNumber}?segments=true`;
    try {
      const res = await fetch(endpoint, {signal, mode: 'cors'});
      if (!res.ok) return null;
      const json: unknown = await res.json();
      const parsed = parseQdcChapterResponse(surahNumber, json);
      if (!parsed) return null;

      memoryChapterCache.set(surahNumber, parsed);
      try {
        await db.appMeta.put({
          key: `${QDC_META_PREFIX}${surahNumber}`,
          value: parsed,
          updatedAt: parsed.fetchedAt,
        });
      } catch {
        // Safe cache quota ignore
      }
      return parsed;
    } catch {
      return null;
    } finally {
      inFlightChapterFetches.delete(surahNumber);
    }
  })();

  inFlightChapterFetches.set(surahNumber, promise);
  return promise;
}

export async function fetchHusaryWordSegments(
  surahNumber: number,
  ayahNumber: number,
  signal?: AbortSignal
): Promise<{
  audioUrl: string;
  timestampFromMs: number;
  timestampToMs: number;
  segments: QdcWordSegmentTuple[];
} | null> {
  const chapter = await fetchHusaryChapterTimings(surahNumber, signal);
  if (!chapter) return null;
  const entry = chapter.ayahs[`${surahNumber}:${ayahNumber}`];
  if (!entry) return null;
  return {
    audioUrl: chapter.audioUrl,
    timestampFromMs: entry.timestampFromMs,
    timestampToMs: entry.timestampToMs,
    segments: entry.segments,
  };
}

// ============================================================
// Manual Waqf Anchors IndexedDB Helpers (`waqfAnchors` table)
// ============================================================

export async function loadWaqfAnchors(ayahKey: string): Promise<WaqfAnchorRecord | null> {
  try {
    const rec = await db.waqfAnchors.get(ayahKey);
    return rec ?? null;
  } catch {
    return null;
  }
}

export async function saveWaqfAnchors(
  ayahKey: string,
  audioUrl: string,
  durationMs: number,
  anchors: WaqfAnchorPoint[]
): Promise<void> {
  const record: WaqfAnchorRecord = {
    ayahKey,
    audioUrl,
    durationMs: Math.round(durationMs),
    anchors: anchors
      .map((a) => ({endWordIndex: a.endWordIndex, endMs: Math.round(a.endMs)}))
      .sort((a, b) => a.endWordIndex - b.endWordIndex),
    updatedAt: Date.now(),
  };
  await db.waqfAnchors.put(record);
}

export async function clearWaqfAnchors(ayahKey: string): Promise<void> {
  try {
    await db.waqfAnchors.delete(ayahKey);
  } catch {
    // Safe no-op
  }
}

/**
 * Resolves the safest possible playback chunk plan for an ayah:
 *   1) Manual user-calibrated Waqf anchors (if saved locally in IndexedDB)
 *   2) Verified Quran.com v4 Al-Husary Al-Mu'allim word-level segments (strict 1:1 count match)
 *   3) `null` -> caller MUST play the full uncut Al-Husary ayah with complete text visible!
 */
export async function resolveVerifiedAyahChunkPlan(
  surahNumber: number,
  ayahNumber: number,
  textUthmani: string,
  signal?: AbortSignal
): Promise<AyahChunkPlan | null> {
  const ayahKey = `${surahNumber}:${ayahNumber}`;
  const ayahWords = splitAyahDisplayWords(textUthmani);
  if (ayahWords.length < MIN_CHUNK_WORDS * 2) {
    return null;
  }

  // Priority 1: User-calibrated manual anchors (explicitly set for this exact ayah)
  const manual = await loadWaqfAnchors(ayahKey);
  if (manual && manual.anchors.length > 0 && manual.audioUrl) {
    const manualChunks = buildManualAnchorChunks(
      ayahWords,
      manual.anchors,
      manual.audioUrl,
      manual.durationMs
    );
    if (manualChunks && manualChunks.length > 1) {
      return {
        ayahKey,
        audioUrl: manual.audioUrl,
        chunks: manualChunks,
        source: 'manual_anchor',
      };
    }
  }

  // Priority 2: Verified QDC word-level segments (strict 1:1 word-count equality!)
  const qdc = await fetchHusaryWordSegments(surahNumber, ayahNumber, signal);
  if (signal?.aborted || !qdc) return null;

  // Note: QDC chapter_recitations segments already hold absolute chapter milliseconds
  const qdcChunks = buildWaqfSafeChunks(ayahWords, qdc.segments, qdc.audioUrl, 0);
  if (!qdcChunks || qdcChunks.length <= 1) {
    return null;
  }

  return {
    ayahKey,
    audioUrl: qdc.audioUrl,
    chunks: qdcChunks,
    source: 'verified_qdc',
  };
}

export function clearAyahChunkCache(): void {
  memoryChapterCache.clear();
  inFlightChapterFetches.clear();
}
