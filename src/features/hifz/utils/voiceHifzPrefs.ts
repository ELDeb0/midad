import {audioRepository, quranRepository, reciterCatalog} from '../../../services';
import {DEFAULT_EDITION_ID} from '../../../db/seed';
import type {AyahRecord, ReciterProfile} from '../../../types';
import type {MatchSensitivity} from '../../../services/arabicMatcher';
import type {SpeechLocale} from '../../../services/voiceRecitationEngine';
import {isReciterAyahSynced} from '../../audio/utils/reciterSearch';
import {buildHifzPlaybackSchedule} from './hifzLogic';

export type HifzHubTabId = 'echo' | 'reveal' | 'revision' | 'mutashabihat';
export type HifzRangeKind = 'single' | 'custom' | 'page';
export type BlankRevealStyle = 'blank' | 'guides';

export interface VoiceHifzPreferences {
  lastTab: HifzHubTabId;
  rangeKind: HifzRangeKind;
  surahNumber: number;
  fromAyah: number;
  toAyah: number;
  pageNumber: number;
  reciterId: string;
  sensitivity: MatchSensitivity;
  locale: SpeechLocale;
  playbackRate: 0.75 | 0.85 | 1.0 | 1.15;
  eachAyahRepeats: number;
  blockRepeats: number;
  cumulative: boolean;
  listenBeforeRepeat: 1 | 2 | 3;
  echoBufferMs: number;
  chimesEnabled: boolean;
  voiceGuidanceEnabled: boolean;
  highContrastMode: boolean;
  hideTextFocus: boolean;
  revealStyle: BlankRevealStyle;
  showAyahNumbers: boolean;
  showFirstWordStarter: boolean;
  autoRepeatOnTwoHelps: boolean;
  /** Strictly opt-in Khatma sync (default OFF). */
  khatmaLinkEnabled: boolean;
  linkedKhatmaPlanId: string | null;
}

export interface EchoSessionCheckpoint {
  surahNumber: number;
  ayahNumber: number;
  pageNumber: number;
  rangeKind: HifzRangeKind;
  fromAyah: number;
  toAyah: number;
  khatmaPlanId?: string | null;
  updatedAt: number;
}

const PREFS_KEY = 'midad:hifz:voice-prefs:v1';
const CHECKPOINT_KEY = 'midad:hifz:echo-checkpoint:v1';

export const DEFAULT_VOICE_HIFZ_PREFS: VoiceHifzPreferences = {
  lastTab: 'echo',
  rangeKind: 'custom',
  surahNumber: 112,
  fromAyah: 1,
  toAyah: 4,
  pageNumber: 604,
  reciterId: 'husary-muallim',
  sensitivity: 'balanced',
  locale: 'ar-SA',
  playbackRate: 1.0,
  eachAyahRepeats: 1,
  blockRepeats: 1,
  cumulative: false,
  listenBeforeRepeat: 1,
  echoBufferMs: 350,
  chimesEnabled: true,
  voiceGuidanceEnabled: false,
  highContrastMode: false,
  hideTextFocus: false,
  revealStyle: 'guides',
  showAyahNumbers: true,
  showFirstWordStarter: false,
  autoRepeatOnTwoHelps: false,
  khatmaLinkEnabled: false,
  linkedKhatmaPlanId: null,
};

export function loadVoiceHifzPrefs(): VoiceHifzPreferences {
  if (typeof window === 'undefined') return DEFAULT_VOICE_HIFZ_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_VOICE_HIFZ_PREFS;
    const parsed = JSON.parse(raw) as Partial<VoiceHifzPreferences>;
    return {
      ...DEFAULT_VOICE_HIFZ_PREFS,
      ...parsed,
      surahNumber: Math.max(1, Math.min(114, Number(parsed.surahNumber) || 112)),
      fromAyah: Math.max(1, Number(parsed.fromAyah) || 1),
      toAyah: Math.max(1, Number(parsed.toAyah) || 4),
      pageNumber: Math.max(1, Math.min(604, Number(parsed.pageNumber) || 604)),
      eachAyahRepeats: Math.max(1, Math.min(10, Number(parsed.eachAyahRepeats) || 1)),
      blockRepeats: Math.max(1, Math.min(10, Number(parsed.blockRepeats) || 1)),
      echoBufferMs: Math.max(250, Math.min(600, Number(parsed.echoBufferMs) || 350)),
    };
  } catch {
    return DEFAULT_VOICE_HIFZ_PREFS;
  }
}

export function saveVoiceHifzPrefs(prefs: VoiceHifzPreferences): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadEchoCheckpoint(): EchoSessionCheckpoint | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(CHECKPOINT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<EchoSessionCheckpoint>;
    if (
      !Number.isInteger(parsed.surahNumber) ||
      !Number.isInteger(parsed.ayahNumber) ||
      !Number.isInteger(parsed.pageNumber)
    ) {
      return null;
    }
    return {
      surahNumber: Math.max(1, Math.min(114, parsed.surahNumber!)),
      ayahNumber: Math.max(1, parsed.ayahNumber!),
      pageNumber: Math.max(1, Math.min(604, parsed.pageNumber!)),
      rangeKind: parsed.rangeKind === 'single' || parsed.rangeKind === 'page' ? parsed.rangeKind : 'custom',
      fromAyah: Math.max(1, Number(parsed.fromAyah) || parsed.ayahNumber!),
      toAyah: Math.max(1, Number(parsed.toAyah) || parsed.ayahNumber!),
      khatmaPlanId: typeof parsed.khatmaPlanId === 'string' ? parsed.khatmaPlanId : null,
      updatedAt: Number(parsed.updatedAt) || Date.now(),
    };
  } catch {
    return null;
  }
}

export function saveEchoCheckpoint(checkpoint: EchoSessionCheckpoint): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CHECKPOINT_KEY, JSON.stringify(checkpoint));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearEchoCheckpoint(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(CHECKPOINT_KEY);
  } catch {
    // Ignore
  }
}

/**
 * Returns verified ayah-synced reciters suitable for Hifz Echo & Reveal modes,
 * prioritizing Mu'allim (teacher) and clear Murattal voices.
 * NEVER returns Surah-only streams without per-ayah timing!
 */
export function getSyncedHifzReciters(): ReciterProfile[] {
  const preferredOrder = [
    'husary-muallim',
    'minshawi-teacher',
    'husary',
    'minshawi',
    'alafasy',
    'abdulbasit-murattal',
    'maher',
    'shatri',
  ];
  const all = reciterCatalog.list();
  const byId = new Map(all.map((r) => [r.id, r]));
  const picked: ReciterProfile[] = [];
  const seen = new Set<string>();

  for (const id of preferredOrder) {
    const r = byId.get(id);
    if (r && isReciterAyahSynced(r)) {
      picked.push(r);
      seen.add(r.id);
    }
  }
  for (const r of all) {
    if (!seen.has(r.id) && isReciterAyahSynced(r)) {
      picked.push(r);
    }
  }
  return picked;
}

export function resolveSafeHifzReciterId(requestedId: string): string {
  const synced = getSyncedHifzReciters();
  if (synced.some((r) => r.id === requestedId)) return requestedId;
  return synced[0]?.id ?? 'husary';
}

export function resolveAyahAudioUrls(
  surahNumber: number,
  ayahNumber: number,
  reciterId: string
): string[] {
  const safeId = resolveSafeHifzReciterId(reciterId);
  const track = audioRepository.resolveAyahTrack(surahNumber, ayahNumber, safeId);
  const urls: string[] = [];
  if (track.url) urls.push(track.url);
  if (track.alternateUrls?.length) urls.push(...track.alternateUrls);
  return urls;
}

/**
 * Loads AyahRecord[] offline-first for a custom Surah range OR full Madani page (1–604).
 */
export async function loadHifzRangeAyahs(input: {
  rangeKind: HifzRangeKind;
  surahNumber: number;
  fromAyah: number;
  toAyah: number;
  pageNumber: number;
}): Promise<{ayahs: AyahRecord[]; pageNumber: number}> {
  if (input.rangeKind === 'page') {
    const pageNumber = Math.max(1, Math.min(604, input.pageNumber));
    const res = await quranRepository.getPage(pageNumber, DEFAULT_EDITION_ID, {
      allowNetwork: true,
      requireCompletePage: true,
    });
    return {ayahs: res.ayahs, pageNumber};
  }

  const meta = quranRepository.getSurahMeta(input.surahNumber);
  const maxAyah = meta?.ayahCount ?? 1;
  const from = Math.max(1, Math.min(maxAyah, input.fromAyah));
  const to = input.rangeKind === 'single' ? from : Math.max(from, Math.min(maxAyah, input.toAyah));

  // Derive distinct Madani pages covering [from..to]
  const pageSet = new Set<number>();
  for (let a = from; a <= to; a += 1) {
    const pg = quranRepository.getPageForAyah(input.surahNumber, a);
    if (pg) pageSet.add(pg);
  }
  if (pageSet.size === 0 && meta?.pages?.length) {
    for (let pg = meta.pages[0]; pg <= meta.pages[1]; pg += 1) {
      pageSet.add(pg);
    }
  }

  const collected: AyahRecord[] = [];
  for (const pg of Array.from(pageSet).sort((x, y) => x - y)) {
    const res = await quranRepository.getPage(pg, DEFAULT_EDITION_ID, {
      allowNetwork: true,
      requireCompletePage: true,
    });
    for (const ay of res.ayahs) {
      if (
        ay.surahNumber === input.surahNumber &&
        ay.ayahNumber >= from &&
        ay.ayahNumber <= to
      ) {
        collected.push(ay);
      }
    }
  }

  collected.sort((a, b) => a.ayahNumber - b.ayahNumber);
  return {
    ayahs: collected,
    pageNumber: collected[0]?.pageNumber ?? meta?.pages?.[0] ?? 1,
  };
}

/**
 * Loads contiguous Madani pages (e.g. Khatma daily portion `25..28`),
 * naturally preserving Surah boundaries (`1:7 -> 2:1`).
 */
export async function loadHifzPagesRange(
  fromPage: number,
  toPage: number
): Promise<{ayahs: AyahRecord[]; pageLastAyahKeys: Set<string>; fromPage: number; toPage: number}> {
  const safeFrom = Math.max(1, Math.min(604, Math.round(fromPage)));
  const safeTo = Math.max(safeFrom, Math.min(604, Math.round(toPage)));
  const collected: AyahRecord[] = [];
  const pageLastAyahKeys = new Set<string>();

  for (let pg = safeFrom; pg <= safeTo; pg += 1) {
    const res = await quranRepository.getPage(pg, DEFAULT_EDITION_ID, {
      allowNetwork: true,
      requireCompletePage: true,
    });
    if (res.ayahs.length > 0) {
      for (const ay of res.ayahs) collected.push(ay);
      pageLastAyahKeys.add(res.ayahs[res.ayahs.length - 1].ayahKey);
    }
  }

  return {
    ayahs: collected,
    pageLastAyahKeys,
    fromPage: safeFrom,
    toPage: safeTo,
  };
}

/**
 * Builds the concrete step sequence reusing Midad's existing repeat & cumulative scheduler.
 */
export function buildVoicePracticeQueue(
  ayahKeys: string[],
  eachAyahRepeats: number,
  blockRepeats: number,
  cumulative: boolean
): string[] {
  if (ayahKeys.length === 0) return [];
  const steps = buildHifzPlaybackSchedule({
    keys: ayahKeys,
    eachAyahRepeats: Math.max(1, Math.min(10, eachAyahRepeats)),
    blockRepeats: Math.max(1, Math.min(10, blockRepeats)),
    cumulative,
    echoEnabled: false,
    echoMultiplier: 1,
  });
  return steps.map((s) => s.ayahKey);
}
