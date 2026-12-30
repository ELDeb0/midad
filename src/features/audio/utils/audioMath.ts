import {JUZ_START_PAGES, SURAH_CATALOG} from '../../../data/surahCatalog.ts';
import type {AudioBitrate} from '../../../types/audio.ts';

export const PLAYBACK_SPEEDS: readonly number[] = [0.75, 0.9, 1.0, 1.15, 1.25, 1.5, 1.75];

export const SLEEP_MINUTE_PRESETS: readonly number[] = [10, 15, 30, 45, 60];

export const SLEEP_FADE_WINDOW_SEC = 8;

/**
 * Average ayah duration in seconds (~8.2s for murattal) used for honest live MB estimates
 * before starting any offline download.
 */
const AVG_AYAH_DURATION_SEC = 8.2;

export function estimateAudioBytes(ayahCount: number, bitrate: AudioBitrate): number {
  if (ayahCount <= 0) return 0;
  const bytesPerSec = (bitrate * 1000) / 8;
  return Math.round(ayahCount * AVG_AYAH_DURATION_SEC * bytesPerSec);
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 100) return `${Math.round(mb)} MB`;
  if (mb >= 10) return `${mb.toFixed(1)} MB`;
  if (mb >= 1) return `${mb.toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function formatSleepCountdown(remainingSec: number | null): string {
  if (remainingSec === null || remainingSec <= 0) return '0:00';
  const total = Math.ceil(remainingSec);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Smooth cosine fade-out curve for the final N seconds of a Sleep Timer
 * so falling asleep is never startled by an abrupt audio cut.
 */
export function computeFadeOutGain(
  remainingSec: number,
  fadeWindowSec: number = SLEEP_FADE_WINDOW_SEC
): number {
  if (remainingSec >= fadeWindowSec) return 1;
  if (remainingSec <= 0) return 0;
  const ratio = remainingSec / fadeWindowSec;
  return Math.max(0, Math.min(1, 0.5 - 0.5 * Math.cos(Math.PI * ratio)));
}

export function buildAyahKeysForSurah(surahNumber: number): string[] {
  const surah = SURAH_CATALOG.find((s) => s.number === surahNumber);
  if (!surah) return [];
  const keys: string[] = [];
  for (let a = 1; a <= surah.ayahCount; a += 1) {
    keys.push(`${surahNumber}:${a}`);
  }
  return keys;
}

export function buildAyahKeysForJuz(juzNumber: number): string[] {
  const clamped = Math.max(1, Math.min(30, Math.floor(juzNumber)));
  const startPage = JUZ_START_PAGES[clamped - 1];
  const endPage = clamped < 30 ? JUZ_START_PAGES[clamped] - 1 : 604;
  return buildAyahKeysForPageRange(startPage, endPage);
}

/**
 * Resolves surah ayahs whose starting page falls within [startPage, endPage].
 * Exact enough for download size estimation and resumable offline batch queueing.
 */
export function buildAyahKeysForPageRange(startPage: number, endPage: number): string[] {
  const from = Math.max(1, Math.min(604, Math.floor(Math.min(startPage, endPage))));
  const to = Math.max(1, Math.min(604, Math.floor(Math.max(startPage, endPage))));
  const keys: string[] = [];
  for (const s of SURAH_CATALOG) {
    const [pStart, pEnd] = s.pages;
    if (pStart <= to && pEnd >= from) {
      for (let a = 1; a <= s.ayahCount; a += 1) {
        const approxPage =
          pEnd === pStart
            ? pStart
            : pStart + Math.floor(((a - 1) / s.ayahCount) * (pEnd - pStart + 1));
        if (approxPage >= from && approxPage <= to) {
          keys.push(`${s.number}:${a}`);
        }
      }
    }
  }
  return keys;
}
