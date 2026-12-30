export type AudioBitrate = 32 | 40 | 48 | 64 | 128 | 192;

export type AudioProvider = 'everyayah' | 'alquran-cloud' | 'mp3quran' | 'quran-com' | 'way2quran';

export interface AudioMirror {
  provider: AudioProvider;
  /** Base folder/server URL or AlQuran.cloud edition identifier (e.g. 'ar.husary'). */
  baseUrl: string;
  bitrate?: AudioBitrate;
}

export type ReciterStyleAr = 'مرتل' | 'مجود' | 'معلم';

export type ReciterSyncMode = 'ayah' | 'surah';

export type PlaybackEngineMode = 'ayah-files' | 'surah-timed' | 'surah-only';

export type AyahTimingSource = 'official' | 'calibrated' | 'imported';

export interface AyahTimingSegment {
  ayah: number;
  startMs: number;
  endMs: number;
}

export interface AyahTimingRecord {
  id: string; // "{reciterId}:{surahNumber}"
  reciterId: string;
  surahNumber: number;
  segments: AyahTimingSegment[];
  source: AyahTimingSource;
  updatedAt: number;
}

export type ReciterRiwayahKey = 'hafs' | 'warsh' | 'qaloon' | 'al-duri' | 'other';

export interface ReciterProfile {
  id: string;
  nameAr: string;
  nameEn: string;
  searchAliases?: string[];
  previewSurahNumber?: number;
  styleAr: ReciterStyleAr;
  riwayah: ReciterRiwayahKey;
  riwayahLabelAr?: string;
  provider: AudioProvider;
  providerPath: string; // e.g. "Alafasy_128kbps" or MP3Quran server path
  availableBitrates: AudioBitrate[];
  defaultBitrate: AudioBitrate;
  supportsAyahGapless: boolean;
  syncMode?: ReciterSyncMode;
  surahServerUrl?: string; // e.g. "https://cdn.mp3quran.net/audio/islam-sobhi/r1/"
  surahList?: number[];
  surahTotal?: number;
  baseReciterKey?: string;
  school?: 'egyptian' | 'haramain' | 'modern' | 'other';
  isVerified?: boolean;
  isCoreTier?: boolean;
  alternateMirrors?: AudioMirror[];
  attributionNote: string;
}

export interface ReciterCatalogCacheEntry {
  id: 'primary';
  reciters: ReciterProfile[];
  ayahSyncedCount: number;
  surahOnlyCount: number;
  updatedAt: number;
}

export interface ReciterUserPrefsEntry {
  id: 'primary';
  favoriteIds: string[];
  recentIds: string[];
  updatedAt: number;
}

export interface AudioTrackDescriptor {
  ayahKey: string;
  surahNumber: number;
  ayahNumber: number;
  reciterId: string;
  bitrate: AudioBitrate;
  url: string;
  alternateUrls?: string[];
  cacheKey: string;
  isSurahStream?: boolean;
}

export interface AudioCacheManifestRecord {
  id: string; // "{reciterId}:{bitrate}:{ayahKey}"
  reciterId: string;
  bitrate: AudioBitrate;
  surahNumber: number;
  ayahNumber: number;
  ayahKey: string;
  url: string;
  cacheName: string;
  byteSize: number;
  status: 'queued' | 'downloading' | 'cached' | 'failed';
  cachedAt: number;
}

export interface PersistedAudioResume {
  reciterId: string;
  bitrate: AudioBitrate;
  surah: number;
  ayah: number;
  ayahKey: string;
  currentTimeMs: number;
  playbackRate: number;
  updatedAt: number;
}

export interface PersistedAudioResumeEntry extends PersistedAudioResume {
  id: 'primary';
}

export type RepeatMode = 'none' | 'ayah' | 'range' | 'page';

export type SleepTimerMode = 'off' | 'minutes' | 'page' | 'surah' | 'ayahs';

export type EchoMultiplier = 1 | 1.25 | 1.5 | 2;

export interface HifzLoopConfig {
  keys: string[];
  eachAyahRepeats: number; // 1..20 or 0 for infinite
  blockRepeats: number; // 0..20 or -1 for infinite combined block passes
  cumulative: boolean; // 1 -> 1+2 -> 1+2+3 ...
  echoEnabled: boolean;
  echoMultiplier: EchoMultiplier;
}

export interface HifzSessionSnapshot {
  active: boolean;
  stage: 'idle' | 'ayah' | 'block' | 'cumulative';
  ayahKey: string | null;
  ayahIndex: number; // 1-based within active range
  totalAyahs: number;
  ayahRepeat: number;
  ayahRepeatTotal: number; // 0 = infinite
  blockPass: number;
  blockPassTotal: number; // 0 = none, -1 = infinite
  cumulative: boolean;
  echoEnabled: boolean;
  echoMultiplier: EchoMultiplier;
  isInEchoPause: boolean;
  echoRemainingSec: number;
  echoTotalSec: number;
}

/**
 * Canonical single-source-of-truth playback coordinates emitted directly by the Audio Engine
 * using the authoritative 6,236-ayah KFGQPC Madani 15-line coordinate map.
 */
export interface PlaybackCoordinates {
  surah: number;
  ayah: number;
  ayahKey: string;
  globalAyahIndex: number;
  page: number;
  juz: number;
  hizb: number;
  isAyahSynced: boolean;
}

export interface AudioPlayerState {
  isPlaying: boolean;
  isLoading: boolean;
  isVisible: boolean; // stays hidden until user initiates playback (no autoplay)
  reciterId: string;
  bitrate: AudioBitrate;
  currentAyahKey: string | null;
  currentSurahNumber: number | null;
  playback: PlaybackCoordinates | null;
  currentTimeSec: number;
  durationSec: number;
  playbackRate: number;
  repeatMode: RepeatMode;
  normalizeVolume: boolean;
  sleepTimerMode: SleepTimerMode;
  sleepTimerRemainingSec: number | null;
  sleepTimerRemainingAyahs: number | null;
  isFadingOut: boolean;
  hifz: HifzSessionSnapshot;
  engineMode?: PlaybackEngineMode;
  errorMessage: string | null;
}
