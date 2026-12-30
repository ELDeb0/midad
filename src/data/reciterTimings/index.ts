import type {AyahTimingSegment} from '../../types';

export interface BundledTimingPack {
  reciterId: string;
  surahNumber: number;
  source: 'official';
  attributionNote: string;
  segments: AyahTimingSegment[];
}

/**
 * Registry of verified official ayah-timing packs bundled offline.
 *
 * Verified API audit (2026-12-30) for Sheikh Abdulrahman Mossad (عبد الرحمن مسعد):
 * - mp3quran.net/api/v3/reciters & ayat_timing/reads: 0 matches
 * - api.quran.com/api/v4/resources/recitations: 0 matches
 * - api.alquran.cloud/v1/edition/format/audio: 0 matches
 * - way2quran.com/api/reciters/reciter-profile/abdul-rahman-musaad: 20 full Surahs, ZERO timestamps
 *
 * Midad strictly never fabricates or guesses timestamps. Users can optionally
 * calibrate or import real JSON timing segments per Surah via the calibration tool.
 */
export const BUNDLED_RECITER_TIMINGS: readonly BundledTimingPack[] = [];

export function getBundledSurahTiming(
  reciterId: string,
  surahNumber: number
): BundledTimingPack | undefined {
  return BUNDLED_RECITER_TIMINGS.find(
    (pack) => pack.reciterId === reciterId && pack.surahNumber === surahNumber
  );
}
