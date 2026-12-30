import {db} from '../db/schema';
import {getBundledSurahTiming} from '../data/reciterTimings';
import type {AyahTimingRecord, AyahTimingSegment, AyahTimingSource} from '../types';

export function makeAyahTimingId(reciterId: string, surahNumber: number): string {
  return `${reciterId}:${surahNumber}`;
}

/**
 * Pure binary search returning the ayah number whose segment contains `timeMs`.
 * Returns null if segments are empty. Clamps to first/last segment at boundaries.
 */
export function findAyahAtTimeMs(
  segments: readonly AyahTimingSegment[],
  timeMs: number
): AyahTimingSegment | null {
  if (!segments || segments.length === 0 || !Number.isFinite(timeMs)) return null;
  if (timeMs < segments[0].startMs) return segments[0];
  const last = segments[segments.length - 1];
  if (timeMs >= last.endMs) return last;

  let lo = 0;
  let hi = segments.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const seg = segments[mid];
    if (timeMs < seg.startMs) {
      hi = mid - 1;
    } else if (timeMs >= seg.endMs) {
      lo = mid + 1;
    } else {
      return seg;
    }
  }
  return segments[Math.max(0, Math.min(segments.length - 1, hi))];
}

/**
 * Finds the segment matching a specific ayah number.
 */
export function findSegmentByAyah(
  segments: readonly AyahTimingSegment[],
  ayahNumber: number
): AyahTimingSegment | null {
  return segments.find((s) => s.ayah === ayahNumber) ?? null;
}

/**
 * Builds clean monotonic segments from ordered ayah-start marks in milliseconds.
 */
export function buildTimingSegmentsFromMarks(
  ayahNumbers: readonly number[],
  startMarksMs: readonly number[],
  totalDurationMs: number
): AyahTimingSegment[] {
  const count = Math.min(ayahNumbers.length, startMarksMs.length);
  const segments: AyahTimingSegment[] = [];
  for (let i = 0; i < count; i += 1) {
    const startMs = Math.max(0, Math.round(startMarksMs[i]));
    const rawEnd =
      i + 1 < count ? Math.round(startMarksMs[i + 1]) : Math.max(startMs + 250, Math.round(totalDurationMs));
    const endMs = Math.max(startMs + 100, rawEnd);
    segments.push({
      ayah: ayahNumbers[i],
      startMs,
      endMs,
    });
  }
  return segments;
}

export interface TimingValidationSuccess {
  ok: true;
  reciterId: string;
  surahNumber: number;
  source: AyahTimingSource;
  segments: AyahTimingSegment[];
}

export interface TimingValidationFailure {
  ok: false;
  errorAr: string;
}

/**
 * Strict validator for user-imported timing JSON files.
 */
export function validateTimingJson(
  raw: unknown,
  fallbackReciterId?: string,
  fallbackSurahNumber?: number
): TimingValidationSuccess | TimingValidationFailure {
  if (!raw || typeof raw !== 'object') {
    return {ok: false, errorAr: 'ملف التوقيتات غير صالح (يجب أن يكون كائن JSON).'};
  }
  const obj = raw as Record<string, unknown>;
  const reciterId =
    typeof obj.reciterId === 'string' && obj.reciterId.trim()
      ? obj.reciterId.trim()
      : fallbackReciterId ?? '';
  const surahNumber = Number.isInteger(obj.surahNumber)
    ? Number(obj.surahNumber)
    : fallbackSurahNumber ?? 0;

  if (!reciterId) {
    return {ok: false, errorAr: 'معرّف القارئ مفقود في ملف التوقيتات.'};
  }
  if (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > 114) {
    return {ok: false, errorAr: 'رقم السورة غير صالح (يجب أن يكون بين ١ و ١١٤).'};
  }
  if (!Array.isArray(obj.segments) || obj.segments.length === 0) {
    return {ok: false, errorAr: 'قائمة مقاطع الآيات (segments) فارغة أو مفقودة.'};
  }

  const parsed: AyahTimingSegment[] = [];
  for (let i = 0; i < obj.segments.length; i += 1) {
    const item = obj.segments[i];
    if (!item || typeof item !== 'object') {
      return {ok: false, errorAr: `المقطع رقم ${i + 1} غير صالح.`};
    }
    const seg = item as Record<string, unknown>;
    const ayah = Number(seg.ayah);
    const startMs = Number(seg.startMs);
    const endMs = Number(seg.endMs);
    if (!Number.isInteger(ayah) || ayah < 1) {
      return {ok: false, errorAr: `رقم الآية غير صالح في المقطع ${i + 1}.`};
    }
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs < 0 || endMs <= startMs) {
      return {ok: false, errorAr: `الطابع الزمني غير متناسق عند الآية ${ayah}.`};
    }
    parsed.push({
      ayah,
      startMs: Math.round(startMs),
      endMs: Math.round(endMs),
    });
  }

  parsed.sort((a, b) => a.startMs - b.startMs);
  for (let i = 1; i < parsed.length; i += 1) {
    if (parsed[i].startMs < parsed[i - 1].startMs) {
      return {ok: false, errorAr: 'التوقيتات غير مرتّبة زمنياً.'};
    }
  }

  const source: AyahTimingSource =
    obj.source === 'official' || obj.source === 'calibrated' || obj.source === 'imported'
      ? obj.source
      : 'imported';

  return {
    ok: true,
    reciterId,
    surahNumber,
    source,
    segments: parsed,
  };
}

export const ayahTimingService = {
  async getSurahTiming(reciterId: string, surahNumber: number): Promise<AyahTimingRecord | null> {
    const id = makeAyahTimingId(reciterId, surahNumber);
    try {
      const local = await db.ayahTimings.get(id);
      if (local && local.segments.length > 0) return local;
    } catch {
      // Ignore IDB restrictions
    }
    const bundled = getBundledSurahTiming(reciterId, surahNumber);
    if (bundled && bundled.segments.length > 0) {
      return {
        id,
        reciterId,
        surahNumber,
        segments: bundled.segments,
        source: bundled.source,
        updatedAt: 0,
      };
    }
    return null;
  },

  async saveSurahTiming(input: {
    reciterId: string;
    surahNumber: number;
    segments: AyahTimingSegment[];
    source: AyahTimingSource;
  }): Promise<AyahTimingRecord> {
    const record: AyahTimingRecord = {
      id: makeAyahTimingId(input.reciterId, input.surahNumber),
      reciterId: input.reciterId,
      surahNumber: input.surahNumber,
      segments: [...input.segments].sort((a, b) => a.startMs - b.startMs),
      source: input.source,
      updatedAt: Date.now(),
    };
    await db.ayahTimings.put(record);
    return record;
  },

  async deleteSurahTiming(reciterId: string, surahNumber: number): Promise<void> {
    await db.ayahTimings.delete(makeAyahTimingId(reciterId, surahNumber));
  },

  async listTimedSurahsForReciter(reciterId: string): Promise<Map<number, AyahTimingRecord>> {
    const map = new Map<number, AyahTimingRecord>();
    try {
      const rows = await db.ayahTimings.where('reciterId').equals(reciterId).toArray();
      for (const row of rows) {
        if (row.segments.length > 0) map.set(row.surahNumber, row);
      }
    } catch {
      // Ignore IDB errors
    }
    return map;
  },

  exportTimingJson(record: AyahTimingRecord): string {
    return JSON.stringify(
      {
        schema: 'midad-ayah-timings-v1',
        reciterId: record.reciterId,
        surahNumber: record.surahNumber,
        source: record.source,
        updatedAt: record.updatedAt,
        segments: record.segments,
      },
      null,
      2
    );
  },
};
