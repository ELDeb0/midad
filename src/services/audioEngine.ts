import {audioRepository} from './audioRepository';
import {ayahTimingService, findAyahAtTimeMs, findSegmentByAyah} from './ayahTimingService';
import {reciterCatalog} from './reciterCatalog';
import {reciterHealth} from './reciterHealth';
import {generateMediaSessionArtwork} from './mediaArtwork';
import {db} from '../db/schema';
import {audioFocusBridge, offlineCacheBridge} from '../platform/nativeBridge';
import {getSurahMeta} from '../data/surahCatalog';
import {getNextAyahKey, getPrevAyahKey} from '../data/madaniPageMap';
import {buildPlaybackCoordinates} from '../features/reader/utils/playbackSyncMath';
import {
  computeFadeOutGain,
  SLEEP_FADE_WINDOW_SEC,
} from '../features/audio/utils/audioMath';
import {
  buildHifzPlaybackSchedule,
  type HifzScheduleStep,
} from '../features/hifz/utils/hifzLogic';
import type {
  AudioBitrate,
  AudioPlayerState,
  AyahTimingSegment,
  HifzLoopConfig,
  HifzSessionSnapshot,
  PersistedAudioResume,
  PersistedAudioResumeEntry,
  PlaybackCoordinates,
  PlaybackEngineMode,
  RepeatMode,
} from '../types';
import {formatCitation, isolateLtr} from '../utils';

type Listener = (state: AudioPlayerState) => void;

const RESUME_STORAGE_KEY = 'midad-audio-resume-v1';
const LOAD_STALL_TIMEOUT_MS = 7000;
export const AUDIO_UNAVAILABLE_MSG =
  'تعذّر تشغيل هذا القارئ حالياً — قد يكون الخادم متوقفاً أو الاتصال ضعيفاً';

const IDLE_HIFZ: HifzSessionSnapshot = {
  active: false,
  stage: 'idle',
  ayahKey: null,
  ayahIndex: 0,
  totalAyahs: 0,
  ayahRepeat: 0,
  ayahRepeatTotal: 0,
  blockPass: 0,
  blockPassTotal: 0,
  cumulative: false,
  echoEnabled: false,
  echoMultiplier: 1.25,
  isInEchoPause: false,
  echoRemainingSec: 0,
  echoTotalSec: 0,
};

const INITIAL_AUDIO_STATE: AudioPlayerState = {
  isPlaying: false,
  isLoading: false,
  isVisible: false, // Never auto-plays or crowds the screen on launch
  reciterId: 'alafasy',
  bitrate: 128,
  currentAyahKey: null,
  currentSurahNumber: null,
  playback: null,
  currentTimeSec: 0,
  durationSec: 0,
  playbackRate: 1,
  repeatMode: 'none',
  normalizeVolume: false,
  sleepTimerMode: 'off',
  sleepTimerRemainingSec: null,
  sleepTimerRemainingAyahs: null,
  isFadingOut: false,
  hifz: {...IDLE_HIFZ},
  engineMode: 'ayah-files',
  errorMessage: null,
};

interface ResolvedAudioSource {
  ayahKey: string;
  cacheKey: string;
  src: string;
  isBlob: boolean;
}

/**
 * Headless Dual-Buffer Gapless Audio Engine completely isolated from React renders.
 * Features:
 * - Dual <audio> buffers (active + preloaded next 1–2 ayahs) for zero dead silence
 * - Optional Web Audio DynamicsCompressor + GainNode volume normalization (CORS-safe fallback)
 * - Persistent exact position resume saved debounced (~2s) & on pause/visibilitychange
 * - Smart Sleep Timer (minutes, end-of-page, end-of-surah, N ayahs) with 8s cosine fade-out
 * - Full MediaSession API integration with dynamically rendered paper-and-brass Canvas artwork
 * - Strictly NEVER auto-plays on initialization
 */
class MidadAudioEngine {
  private buffers: [HTMLAudioElement | null, HTMLAudioElement | null] = [null, null];
  private activeIdx: 0 | 1 = 0;
  private preloadedSources = new Map<string, ResolvedAudioSource>();
  private blobUrls = new Map<string, string>();
  private state: AudioPlayerState = {...INITIAL_AUDIO_STATE};
  private listeners = new Set<Listener>();

  private queue: string[] = [];
  private history: string[] = [];
  private rangeKeys: string[] = [];
  private rangeLoopRemaining = 0; // 0 with repeatMode==='range' means infinite loop
  private pageBoundaryKeys = new Set<string>();

  // Optional Web Audio normalization graph (attached only when user enables & CORS allows)
  private audioCtx: AudioContext | null = null;
  private gainNodes: [GainNode | null, GainNode | null] = [null, null];
  private sourceNodes: [MediaElementAudioSourceNode | null, MediaElementAudioSourceNode | null] = [
    null,
    null,
  ];
  private compressorNode: DynamicsCompressorNode | null = null;
  private webAudioFailed = false;

  // Resume persistence debounce
  private lastResumePersistMs = 0;
  private resumeHydrated = false;

  // Sleep timer & focus ducking state
  private sleepInterval: ReturnType<typeof setInterval> | null = null;
  private sleepDeadlineMs: number | null = null;
  private currentFadeGain = 1;
  private focusDuckGain = 1;
  private pausedByFocus = false;
  private baseVolume = 1;
  private artworkCache = new Map<string, string>();

  // Hifz Repeat/Link & silent Echo Pause state
  private hifzConfig: HifzLoopConfig | null = null;
  private hifzSteps: HifzScheduleStep[] = [];
  private hifzStepIdx = 0;
  private hifzInfiniteRepeatCounter = 0;
  private echoInterval: ReturnType<typeof setInterval> | null = null;
  private echoDeadlineMs: number | null = null;
  private echoTotalSec = 0;
  private lastPlayedDurationSec = 4;

  // Load stall timeout & alternate mirror failover state
  private loadStallTimer: ReturnType<typeof setTimeout> | null = null;
  private activeLoadToken = 0;
  private activeMirrorQueue: string[] = [];
  private activeMirrorCacheKey = '';
  private activeMirrorReciterId = '';
  private activeMirrorStartSec = 0;
  private activeMirrorIsBlob = false;

  // Dedicated non-destructive reciter preview bridge (isolated hook lives in useReciterPreview)
  private previewEl: HTMLAudioElement | null = null;
  private previewTimer: ReturnType<typeof setTimeout> | null = null;
  private previewingReciterId: string | null = null;
  private previewListeners = new Set<(reciterId: string | null) => void>();

  // Segment-synced single-Surah playback state (`surah-timed` mode)
  private activeEngineMode: PlaybackEngineMode = 'ayah-files';
  private activeSurahSegments: AyahTimingSegment[] | null = null;

  /**
   * Reloads local timing metadata for the currently playing reciter & Surah
   * right after user calibration/import/deletion.
   */
  async refreshActiveTiming(reciterId?: string, surahNumber?: number): Promise<void> {
    const rId = reciterId ?? this.state.reciterId;
    const sNum = surahNumber ?? this.state.currentSurahNumber;
    if (!rId || !sNum) return;
    if (rId !== this.state.reciterId || sNum !== this.state.currentSurahNumber) return;

    const reciter = audioRepository.getReciter(rId);
    if (reciter.supportsAyahGapless) {
      this.activeEngineMode = 'ayah-files';
      this.activeSurahSegments = null;
      this.updateState({engineMode: 'ayah-files'});
      return;
    }

    const timing = await ayahTimingService.getSurahTiming(rId, sNum);
    if (timing && timing.segments.length > 0) {
      this.activeEngineMode = 'surah-timed';
      this.activeSurahSegments = timing.segments;
      const active = this.getActiveElement();
      const seg = findAyahAtTimeMs(timing.segments, (active?.currentTime || 0) * 1000);
      const ayahNum = seg?.ayah ?? 1;
      const coords = buildPlaybackCoordinates(sNum, ayahNum, true);
      this.updateState({
        engineMode: 'surah-timed',
        currentAyahKey: `${sNum}:${ayahNum}`,
        playback: coords,
      });
    } else {
      this.activeEngineMode = 'surah-only';
      this.activeSurahSegments = null;
      const coords = buildPlaybackCoordinates(sNum, 1, false);
      this.updateState({
        engineMode: 'surah-only',
        playback: coords,
      });
    }
  }

  private syncTimedSegmentAtSec(timeSec: number): void {
    if (
      this.activeEngineMode !== 'surah-timed' ||
      !this.activeSurahSegments ||
      !this.state.currentSurahNumber
    ) {
      return;
    }
    const timeMs = timeSec * 1000;
    const seg = findAyahAtTimeMs(this.activeSurahSegments, timeMs);
    if (!seg) return;

    const active = this.getActiveElement();
    // Ayah loop inside a single Surah MP3 when segment timestamps exist
    if (
      this.state.repeatMode === 'ayah' &&
      this.state.currentAyahKey === `${this.state.currentSurahNumber}:${seg.ayah}`
    ) {
      if (timeMs >= seg.endMs - 80 && active) {
        active.currentTime = Math.max(0, seg.startMs / 1000);
        return;
      }
    }

    const nextKey = `${this.state.currentSurahNumber}:${seg.ayah}`;
    if (nextKey !== this.state.currentAyahKey) {
      const coords = buildPlaybackCoordinates(this.state.currentSurahNumber, seg.ayah, true);
      this.updateState({
        currentAyahKey: nextKey,
        playback: coords,
      });
      this.updateMediaSessionMetadata(this.state.currentSurahNumber, seg.ayah);
    }
  }

  private clearLoadStallTimer(): void {
    if (this.loadStallTimer !== null) {
      clearTimeout(this.loadStallTimer);
      this.loadStallTimer = null;
    }
  }

  private armLoadStallTimer(token: number): void {
    this.clearLoadStallTimer();
    this.loadStallTimer = setTimeout(() => {
      this.loadStallTimer = null;
      if (token !== this.activeLoadToken) return;
      void this.tryNextMirrorOrFail(token, 'stall_timeout');
    }, LOAD_STALL_TIMEOUT_MS);
  }

  private async tryNextMirrorOrFail(token: number, reason: string): Promise<void> {
    if (token !== this.activeLoadToken) return;
    this.clearLoadStallTimer();
    const activeEl = this.getActiveElement();
    const nextUrl = this.activeMirrorQueue.shift();

    if (nextUrl && activeEl) {
      try {
        activeEl.pause();
        if (this.state.normalizeVolume && !this.webAudioFailed) {
          activeEl.crossOrigin = 'anonymous';
        } else {
          activeEl.removeAttribute('crossorigin');
        }
        activeEl.src = nextUrl;
        activeEl.dataset.cacheKey = `${this.activeMirrorCacheKey}:mirror`;
        activeEl.playbackRate = this.state.playbackRate;
        this.applyEffectiveGain(this.currentFadeGain);
        if (this.activeMirrorStartSec > 0) {
          try {
            activeEl.currentTime = this.activeMirrorStartSec;
          } catch {
            // Seek deferred on loadedmetadata
          }
        }
        this.updateState({isLoading: true, errorMessage: null});
        this.armLoadStallTimer(token);
        await activeEl.play();
        if (token !== this.activeLoadToken) return;
        this.clearLoadStallTimer();
        reciterHealth.markHealthy(this.activeMirrorReciterId);
        this.updateState({isPlaying: true, isLoading: false, errorMessage: null});
        this.persistResumeNow();
        void this.preloadUpcoming();
        return;
      } catch {
        if (token !== this.activeLoadToken) return;
        await this.tryNextMirrorOrFail(token, 'mirror_failed');
        return;
      }
    }

    if (this.activeMirrorReciterId && !this.activeMirrorIsBlob) {
      reciterHealth.markFailed(this.activeMirrorReciterId, reason);
    }
    this.updateState({
      isPlaying: false,
      isLoading: false,
      errorMessage: AUDIO_UNAVAILABLE_MSG,
    });
  }

  async retryCurrent(): Promise<void> {
    const key = this.state.currentAyahKey;
    if (!key) return;
    reciterHealth.markHealthy(this.state.reciterId);
    await this.playAyah(key, this.queue, this.state.repeatMode === 'range', this.state.currentTimeSec, false);
  }

  async switchToFallbackReciter(): Promise<void> {
    const unavailable = reciterHealth.getUnavailableSet();
    const candidates = reciterCatalog.getRecommendedSyncedReciters(this.state.reciterId, unavailable);
    const fallback = candidates[0] ?? reciterCatalog.getById('alafasy');
    this.clearPreloadedSources();
    this.updateState({
      reciterId: fallback.id,
      bitrate: fallback.defaultBitrate,
      errorMessage: null,
    });
    void reciterCatalog.recordRecent(fallback.id);
    if (this.state.currentAyahKey) {
      await this.playAyah(
        this.state.currentAyahKey,
        this.queue,
        this.state.repeatMode === 'range',
        0,
        false
      );
    }
  }

  subscribePreview(listener: (reciterId: string | null) => void): () => void {
    this.previewListeners.add(listener);
    listener(this.previewingReciterId);
    return () => {
      this.previewListeners.delete(listener);
    };
  }

  private emitPreview(id: string | null): void {
    this.previewingReciterId = id;
    for (const l of this.previewListeners) l(id);
  }

  stopPreview(): void {
    if (this.previewTimer !== null) {
      clearTimeout(this.previewTimer);
      this.previewTimer = null;
    }
    if (this.previewEl) {
      this.previewEl.pause();
      this.previewEl.currentTime = 0;
    }
    if (this.previewingReciterId !== null) {
      this.emitPreview(null);
    }
  }

  async previewReciter(reciterId: string): Promise<boolean> {
    if (this.previewingReciterId === reciterId) {
      this.stopPreview();
      return false;
    }
    this.stopPreview();
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;

    const reciter = reciterCatalog.getById(reciterId);
    const previewSurah =
      reciter.previewSurahNumber &&
      (!reciter.surahList || reciter.surahList.includes(reciter.previewSurahNumber))
        ? reciter.previewSurahNumber
        : reciter.surahList && reciter.surahList.length > 0 && !reciter.surahList.includes(1)
        ? reciter.surahList[0]
        : 1;
    const track = audioRepository.resolveAyahTrack(previewSurah, 1, reciter.id, reciter.defaultBitrate);
    if (!track.url) return false;

    // Quietly pause main recitation during the 5-sec sample without losing position
    if (this.state.isPlaying) {
      this.pause();
    }

    if (!this.previewEl) {
      this.previewEl = new Audio();
      this.previewEl.preload = 'none';
      this.previewEl.addEventListener('ended', () => this.stopPreview());
      this.previewEl.addEventListener('error', () => this.stopPreview());
    }

    this.previewEl.src = track.url;
    this.previewEl.volume = 0.9;
    this.emitPreview(reciter.id);
    try {
      await this.previewEl.play();
      this.previewTimer = setTimeout(() => {
        this.stopPreview();
      }, 5200);
      return true;
    } catch {
      this.stopPreview();
      return false;
    }
  }

  private getActiveElement(): HTMLAudioElement | null {
    return this.buffers[this.activeIdx];
  }

  private getStandbyElement(): HTMLAudioElement | null {
    return this.buffers[this.activeIdx === 0 ? 1 : 0];
  }

  private ensureBuffers(): [HTMLAudioElement, HTMLAudioElement] | null {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') {
      return null;
    }
    if (!this.buffers[0] || !this.buffers[1]) {
      const a = new Audio();
      const b = new Audio();
      a.preload = 'auto';
      b.preload = 'auto';
      this.buffers = [a, b];
      this.bindElementEvents(a, 0);
      this.bindElementEvents(b, 1);
      this.bindMediaSession();
      this.bindLifecycleHandlers();
    }
    return [this.buffers[0]!, this.buffers[1]!];
  }

  private emit(): void {
    const snapshot = {...this.state};
    for (const listener of this.listeners) {
      listener(snapshot);
    }
  }

  private updateState(partial: Partial<AudioPlayerState>): void {
    this.state = {...this.state, ...partial};
    this.emit();
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener({...this.state});
    return () => {
      this.listeners.delete(listener);
    };
  }

  getState(): AudioPlayerState {
    return {...this.state};
  }

  /**
   * Informs the engine which ayah keys belong to the currently viewed page
   * so the "نهاية الصفحة" sleep timer stops smoothly on the page edge.
   */
  setPageAyahBoundary(keys: string[]): void {
    this.pageBoundaryKeys = new Set(keys);
  }

  setReciter(reciterId: string, bitrate?: AudioBitrate): void {
    const reciter = audioRepository.getReciter(reciterId);
    const nextBitrate =
      bitrate && reciter.availableBitrates.includes(bitrate)
        ? bitrate
        : reciter.defaultBitrate;
    const changed = reciter.id !== this.state.reciterId || nextBitrate !== this.state.bitrate;
    const nextPlayback: PlaybackCoordinates | null = this.state.currentAyahKey
      ? (() => {
          const [sStr, aStr] = this.state.currentAyahKey!.split(':');
          return buildPlaybackCoordinates(
            Number(sStr),
            Number(aStr),
            reciter.supportsAyahGapless
          );
        })()
      : null;
    this.updateState({reciterId: reciter.id, bitrate: nextBitrate, playback: nextPlayback});

    if (changed) {
      this.clearPreloadedSources();
      void reciterCatalog.recordRecent(reciter.id);
      if (this.state.currentAyahKey && this.state.isPlaying) {
        void this.playAyah(this.state.currentAyahKey, this.queue, this.state.repeatMode === 'range');
      } else if (this.state.currentAyahKey) {
        this.persistResumeNow();
      }
    }
  }

  setBitrate(bitrate: AudioBitrate): void {
    this.setReciter(this.state.reciterId, bitrate);
  }

  setRepeatMode(mode: RepeatMode): void {
    this.updateState({repeatMode: mode});
  }

  setPlaybackRate(rate: number): void {
    const clamped = Math.max(0.75, Math.min(1.75, Number(rate.toFixed(2))));
    for (const buf of this.buffers) {
      if (buf) buf.playbackRate = clamped;
    }
    this.updateState({playbackRate: clamped});
    this.persistResumeNow();
  }

  setNormalizeVolume(enabled: boolean): void {
    this.updateState({normalizeVolume: enabled});
    if (enabled && !this.webAudioFailed) {
      this.tryAttachNormalizationGraph();
    } else {
      this.applyEffectiveGain(this.currentFadeGain);
    }
  }

  // ---- Smart Sleep Timer with 8s cosine fade-out ----

  setSleepTimerMinutes(minutes: number): void {
    this.clearSleepInterval();
    const clamped = Math.max(1, Math.round(minutes));
    this.sleepDeadlineMs = Date.now() + clamped * 60_000;
    this.currentFadeGain = 1;
    this.applyEffectiveGain(1);
    this.updateState({
      sleepTimerMode: 'minutes',
      sleepTimerRemainingSec: clamped * 60,
      sleepTimerRemainingAyahs: null,
      isFadingOut: false,
    });
    this.sleepInterval = setInterval(() => this.tickSleepTimer(), 250);
  }

  setSleepTimerEndOfPage(): void {
    this.clearSleepInterval();
    this.sleepDeadlineMs = null;
    this.currentFadeGain = 1;
    this.applyEffectiveGain(1);
    this.updateState({
      sleepTimerMode: 'page',
      sleepTimerRemainingSec: null,
      sleepTimerRemainingAyahs: null,
      isFadingOut: false,
    });
  }

  setSleepTimerEndOfSurah(): void {
    this.clearSleepInterval();
    this.sleepDeadlineMs = null;
    this.currentFadeGain = 1;
    this.applyEffectiveGain(1);
    this.updateState({
      sleepTimerMode: 'surah',
      sleepTimerRemainingSec: null,
      sleepTimerRemainingAyahs: null,
      isFadingOut: false,
    });
  }

  setSleepTimerAfterAyahs(count: number): void {
    this.clearSleepInterval();
    this.sleepDeadlineMs = null;
    this.currentFadeGain = 1;
    this.applyEffectiveGain(1);
    const clamped = Math.max(1, Math.round(count));
    this.updateState({
      sleepTimerMode: 'ayahs',
      sleepTimerRemainingSec: null,
      sleepTimerRemainingAyahs: clamped,
      isFadingOut: false,
    });
  }

  cancelSleepTimer(): void {
    this.clearSleepInterval();
    this.sleepDeadlineMs = null;
    this.currentFadeGain = 1;
    this.applyEffectiveGain(1);
    this.updateState({
      sleepTimerMode: 'off',
      sleepTimerRemainingSec: null,
      sleepTimerRemainingAyahs: null,
      isFadingOut: false,
    });
  }

  private clearSleepInterval(): void {
    if (this.sleepInterval !== null) {
      clearInterval(this.sleepInterval);
      this.sleepInterval = null;
    }
  }

  private tickSleepTimer(): void {
    if (this.state.sleepTimerMode !== 'minutes' || this.sleepDeadlineMs === null) {
      this.clearSleepInterval();
      return;
    }
    const remainingSec = Math.max(0, (this.sleepDeadlineMs - Date.now()) / 1000);
    if (remainingSec <= 0) {
      this.finishSleepTimer();
      return;
    }
    const isFadingOut = remainingSec <= SLEEP_FADE_WINDOW_SEC;
    const gain = isFadingOut ? computeFadeOutGain(remainingSec, SLEEP_FADE_WINDOW_SEC) : 1;
    this.currentFadeGain = gain;
    this.applyEffectiveGain(gain);

    this.updateState({
      sleepTimerRemainingSec: remainingSec,
      isFadingOut,
    });
  }

  private finishSleepTimer(): void {
    this.clearSleepInterval();
    this.sleepDeadlineMs = null;
    this.pause();
    this.currentFadeGain = 1;
    this.applyEffectiveGain(1);
    this.updateState({
      sleepTimerMode: 'off',
      sleepTimerRemainingSec: null,
      sleepTimerRemainingAyahs: null,
      isFadingOut: false,
    });
  }

  // ---- Persistent Exact Position Resume via IndexedDB (no auto-play!) ----

  async hydrateResume(): Promise<PersistedAudioResume | null> {
    if (this.resumeHydrated) return null;
    this.resumeHydrated = true;

    let parsed: PersistedAudioResume | null = null;
    try {
      const fromIdb = await db.audioResume.get('primary');
      if (fromIdb?.ayahKey) {
        parsed = fromIdb;
      }
    } catch {
      // Fallback below if IndexedDB unavailable
    }

    if (!parsed && typeof localStorage !== 'undefined') {
      try {
        const raw = localStorage.getItem(RESUME_STORAGE_KEY);
        if (raw) {
          parsed = JSON.parse(raw) as PersistedAudioResume;
          if (parsed?.ayahKey) {
            void db.audioResume.put({id: 'primary', ...parsed}).catch(() => {});
          }
        }
      } catch {
        // Ignore storage errors
      }
    }

    if (!parsed?.ayahKey || !Number.isFinite(parsed.surah) || !Number.isFinite(parsed.ayah)) {
      return null;
    }

    const reciter = audioRepository.getReciter(parsed.reciterId);
    const bitrate = reciter.availableBitrates.includes(parsed.bitrate)
      ? parsed.bitrate
      : reciter.defaultBitrate;
    const rate = Math.max(0.75, Math.min(1.75, parsed.playbackRate || 1));

    // Hydrate UI metadata silently so user can resume with a single tap — never auto-plays!
    const coords = buildPlaybackCoordinates(
      parsed.surah,
      parsed.ayah,
      reciter.supportsAyahGapless
    );
    this.updateState({
      reciterId: reciter.id,
      bitrate,
      currentAyahKey: parsed.ayahKey,
      currentSurahNumber: parsed.surah,
      playback: coords,
      currentTimeSec: Math.max(0, (parsed.currentTimeMs || 0) / 1000),
      playbackRate: rate,
      isPlaying: false,
      isVisible: false,
    });
    return parsed;
  }

  async resumeSavedPosition(): Promise<void> {
    if (!this.state.currentAyahKey) return;
    const seekSec = this.state.currentTimeSec;
    await this.playAyah(this.state.currentAyahKey, this.queue, false, seekSec);
  }

  private persistResumeDebounced(): void {
    const now = Date.now();
    if (now - this.lastResumePersistMs < 2000) return;
    this.lastResumePersistMs = now;
    this.persistResumeNow();
  }

  private persistResumeNow(): void {
    if (!this.state.currentAyahKey) return;
    const [surahStr, ayahStr] = this.state.currentAyahKey.split(':');
    const surah = Number(surahStr);
    const ayah = Number(ayahStr);
    if (!Number.isFinite(surah) || !Number.isFinite(ayah)) return;

    const entry: PersistedAudioResumeEntry = {
      id: 'primary',
      reciterId: this.state.reciterId,
      bitrate: this.state.bitrate,
      surah,
      ayah,
      ayahKey: this.state.currentAyahKey,
      currentTimeMs: Math.round((this.state.currentTimeSec || 0) * 1000),
      playbackRate: this.state.playbackRate,
      updatedAt: Date.now(),
    };

    // Primary persistence: IndexedDB
    void db.audioResume.put(entry).catch(() => {});

    // Synchronous crash/pagehide backup mirror
    if (typeof localStorage !== 'undefined') {
      try {
        localStorage.setItem(RESUME_STORAGE_KEY, JSON.stringify(entry));
      } catch {
        // Ignore quota or restricted storage errors
      }
    }
  }

  // ---- Queue / Range Playback ----

  async playRange(keys: string[], totalLoops = 3): Promise<void> {
    if (keys.length === 0) return;
    this.rangeKeys = [...keys];
    this.rangeLoopRemaining = totalLoops <= 0 ? 0 : totalLoops;
    this.updateState({repeatMode: 'range'});
    const [first, ...rest] = keys;
    await this.playAyah(first, rest, true);
  }

  stopRangeLoop(): void {
    this.stopHifzSession();
    this.rangeKeys = [];
    this.rangeLoopRemaining = 0;
    this.updateState({repeatMode: 'none'});
  }

  // ---- Hifz Repeat & Link Engine + Silent Echo Pause Mode ----

  async startHifzSession(config: HifzLoopConfig): Promise<void> {
    if (config.keys.length === 0) return;
    this.clearEchoTimer();
    this.hifzConfig = {...config, keys: [...config.keys]};
    this.hifzSteps = buildHifzPlaybackSchedule(this.hifzConfig);
    this.hifzStepIdx = 0;
    this.hifzInfiniteRepeatCounter = 1;

    if (this.hifzSteps.length === 0) return;
    await this.playCurrentHifzStep();
  }

  stopHifzSession(): void {
    this.clearEchoTimer();
    this.hifzConfig = null;
    this.hifzSteps = [];
    this.hifzStepIdx = 0;
    this.hifzInfiniteRepeatCounter = 0;
    if (this.state.hifz.active) {
      this.updateState({
        hifz: {...IDLE_HIFZ},
        repeatMode: this.state.repeatMode === 'range' ? 'none' : this.state.repeatMode,
      });
    }
  }

  skipEchoPause(): void {
    if (!this.state.hifz.isInEchoPause) return;
    this.clearEchoTimer();
    void this.advanceHifzAfterStep();
  }

  private clearEchoTimer(): void {
    if (this.echoInterval !== null) {
      clearInterval(this.echoInterval);
      this.echoInterval = null;
    }
    this.echoDeadlineMs = null;
  }

  private async playCurrentHifzStep(): Promise<void> {
    const step = this.hifzSteps[this.hifzStepIdx];
    if (!step || !this.hifzConfig) {
      this.stopHifzSession();
      this.updateState({isPlaying: false, currentTimeSec: 0});
      return;
    }

    const displayRepeat =
      this.hifzConfig.eachAyahRepeats === 0 && step.stage === 'ayah'
        ? this.hifzInfiniteRepeatCounter
        : step.ayahRepeat;

    this.updateState({
      repeatMode: 'range',
      hifz: {
        active: true,
        stage: step.stage,
        ayahKey: step.ayahKey,
        ayahIndex: step.ayahIndex,
        totalAyahs: step.totalAyahs,
        ayahRepeat: displayRepeat,
        ayahRepeatTotal: step.ayahRepeatTotal,
        blockPass: step.blockPass,
        blockPassTotal: step.blockPassTotal,
        cumulative: this.hifzConfig.cumulative,
        echoEnabled: this.hifzConfig.echoEnabled,
        echoMultiplier: this.hifzConfig.echoMultiplier,
        isInEchoPause: false,
        echoRemainingSec: 0,
        echoTotalSec: 0,
      },
    });

    await this.playAyah(step.ayahKey, [], true, 0, false);
  }

  private beginEchoPause(): void {
    if (!this.hifzConfig) return;
    const rawDuration = Math.max(2, this.lastPlayedDurationSec || this.state.durationSec || 4);
    const totalSec = Math.min(45, Number((rawDuration * this.hifzConfig.echoMultiplier).toFixed(1)));
    this.echoTotalSec = totalSec;
    this.echoDeadlineMs = Date.now() + totalSec * 1000;

    this.updateState({
      isPlaying: false,
      hifz: {
        ...this.state.hifz,
        isInEchoPause: true,
        echoRemainingSec: totalSec,
        echoTotalSec: totalSec,
      },
    });

    this.echoInterval = setInterval(() => {
      if (this.echoDeadlineMs === null) {
        this.clearEchoTimer();
        return;
      }
      const rem = Math.max(0, (this.echoDeadlineMs - Date.now()) / 1000);
      if (rem <= 0) {
        this.clearEchoTimer();
        void this.advanceHifzAfterStep();
        return;
      }
      this.updateState({
        hifz: {
          ...this.state.hifz,
          isInEchoPause: true,
          echoRemainingSec: rem,
          echoTotalSec: this.echoTotalSec,
        },
      });
    }, 100);
  }

  private async advanceHifzAfterStep(): Promise<void> {
    if (!this.hifzConfig || this.hifzSteps.length === 0) {
      this.stopHifzSession();
      return;
    }

    const currentStep = this.hifzSteps[this.hifzStepIdx];
    // Handle infinite single-ayah repetition cleanly
    if (this.hifzConfig.eachAyahRepeats === 0 && currentStep?.stage === 'ayah') {
      this.hifzInfiniteRepeatCounter += 1;
      await this.playCurrentHifzStep();
      return;
    }

    const nextIdx = this.hifzStepIdx + 1;
    if (nextIdx < this.hifzSteps.length) {
      this.hifzStepIdx = nextIdx;
      await this.playCurrentHifzStep();
      return;
    }

    // Handle infinite combined block looping cleanly
    if (this.hifzConfig.blockRepeats < 0) {
      const firstBlockIdx = this.hifzSteps.findIndex((s) => s.stage === 'block');
      if (firstBlockIdx >= 0) {
        this.hifzStepIdx = firstBlockIdx;
        await this.playCurrentHifzStep();
        return;
      }
      this.hifzStepIdx = 0;
      await this.playCurrentHifzStep();
      return;
    }

    // Completed finite Hifz session gracefully!
    this.stopHifzSession();
    this.updateState({isPlaying: false, currentTimeSec: 0});
  }

  async playAyah(
    ayahKey: string,
    nextQueue: string[] = [],
    preserveRangeLoop = false,
    startAtSec = 0,
    pushHistory = true
  ): Promise<void> {
    const buffers = this.ensureBuffers();
    if (!buffers) return;

    if (!preserveRangeLoop) {
      this.rangeKeys = [];
      this.rangeLoopRemaining = 0;
      if (this.state.repeatMode === 'range') {
        this.updateState({repeatMode: 'none'});
      }
    }

    const [surahStr, ayahStr] = ayahKey.split(':');
    const surahNumber = Number(surahStr);
    const ayahNumber = Number(ayahStr);
    if (!Number.isFinite(surahNumber) || !Number.isFinite(ayahNumber)) return;

    if (
      pushHistory &&
      this.state.currentAyahKey &&
      this.state.currentAyahKey !== ayahKey
    ) {
      this.history.push(this.state.currentAyahKey);
      if (this.history.length > 60) this.history.shift();
    }

    this.queue = nextQueue;

    const currentEl = this.getActiveElement();
    if (currentEl && !currentEl.paused) {
      currentEl.pause();
    }

    this.stopPreview();
    const track = audioRepository.resolveAyahTrack(
      surahNumber,
      ayahNumber,
      this.state.reciterId,
      this.state.bitrate
    );

    const reciter = audioRepository.getReciter(this.state.reciterId);

    // Strictly enforce MP3Quran / Way2Quran surah_list availability so partial reciters never hit 404
    if (track.isSurahStream && !track.url) {
      this.updateState({
        isVisible: true,
        isPlaying: false,
        isLoading: false,
        currentSurahNumber: surahNumber,
        engineMode: 'surah-only',
        errorMessage: `هذه السورة غير متوفرة في تسجيل ${reciter.nameAr} (${reciter.surahTotal ?? 0} سورة). اختر سورة أخرى أو قارئاً كاملاً.`,
      });
      return;
    }

    // Resolve explicit 3-mode playback engine: 'ayah-files' | 'surah-timed' | 'surah-only'
    let engineMode: PlaybackEngineMode = 'ayah-files';
    let surahSegments: AyahTimingSegment[] | null = null;
    if (track.isSurahStream) {
      const timing = await ayahTimingService.getSurahTiming(reciter.id, surahNumber);
      if (timing && timing.segments.length > 0) {
        engineMode = 'surah-timed';
        surahSegments = timing.segments;
      } else {
        engineMode = 'surah-only';
      }
    }
    this.activeEngineMode = engineMode;
    this.activeSurahSegments = surahSegments;

    // If `surah-timed` and same Surah MP3 is already loaded, seek instantaneously without reloading!
    const currentActiveEl = this.getActiveElement();
    if (
      engineMode === 'surah-timed' &&
      surahSegments &&
      currentActiveEl &&
      currentActiveEl.dataset.cacheKey === track.cacheKey &&
      currentActiveEl.src
    ) {
      const targetSeg = findSegmentByAyah(surahSegments, ayahNumber);
      const seekSec = targetSeg ? targetSeg.startMs / 1000 : startAtSec;
      currentActiveEl.currentTime = Math.max(0, seekSec);
      const coords = buildPlaybackCoordinates(surahNumber, ayahNumber, true);
      this.updateState({
        isVisible: true,
        isLoading: false,
        isPlaying: true,
        engineMode: 'surah-timed',
        currentAyahKey: `${surahNumber}:${ayahNumber}`,
        currentSurahNumber: surahNumber,
        playback: coords,
        currentTimeSec: seekSec,
        errorMessage: null,
      });
      try {
        await currentActiveEl.play();
      } catch {
        // Ignore autoplay restrictions
      }
      this.updateMediaSessionMetadata(surahNumber, ayahNumber);
      this.persistResumeNow();
      return;
    }

    const effectiveStartSec =
      engineMode === 'surah-timed' && surahSegments && startAtSec <= 0
        ? (findSegmentByAyah(surahSegments, ayahNumber)?.startMs ?? 0) / 1000
        : startAtSec;

    // Check if next track was already preloaded onto standby buffer (gapless swap!)
    const standby = this.getStandbyElement();
    const preloaded = this.preloadedSources.get(track.cacheKey);
    const canGaplessSwap =
      !track.isSurahStream &&
      Boolean(
        standby && preloaded && standby.dataset.cacheKey === track.cacheKey && effectiveStartSec <= 0
      );

    if (canGaplessSwap && standby) {
      this.activeIdx = this.activeIdx === 0 ? 1 : 0;
    }

    const activeEl = this.getActiveElement()!;
    const effectiveAyah =
      engineMode === 'surah-only' ? 1 : ayahNumber;
    const coords = buildPlaybackCoordinates(
      surahNumber,
      effectiveAyah,
      engineMode !== 'surah-only'
    );

    const loadToken = ++this.activeLoadToken;
    this.clearLoadStallTimer();
    this.activeMirrorQueue = [...(track.alternateUrls ?? [])];
    this.activeMirrorCacheKey = track.cacheKey;
    this.activeMirrorReciterId = reciter.id;
    this.activeMirrorStartSec = effectiveStartSec;
    this.activeMirrorIsBlob = false;

    this.updateState({
      isVisible: true,
      isLoading: !canGaplessSwap,
      engineMode,
      currentAyahKey: `${surahNumber}:${effectiveAyah}`,
      currentSurahNumber: surahNumber,
      playback: coords,
      currentTimeSec: effectiveStartSec,
      durationSec: canGaplessSwap && Number.isFinite(activeEl.duration) ? activeEl.duration : 0,
      errorMessage: null,
    });
    startAtSec = effectiveStartSec;
    void reciterCatalog.recordRecent(reciter.id);

    this.updateMediaSessionMetadata(surahNumber, ayahNumber);

    try {
      if (!canGaplessSwap) {
        const resolved = await this.resolveTrackSource(track.ayahKey, track.cacheKey, track.url);
        if (loadToken !== this.activeLoadToken) return;
        this.activeMirrorIsBlob = resolved.isBlob;
        if (this.state.normalizeVolume && !this.webAudioFailed) {
          activeEl.crossOrigin = 'anonymous';
        } else {
          activeEl.removeAttribute('crossorigin');
        }
        activeEl.src = resolved.src;
        activeEl.dataset.cacheKey = track.cacheKey;
      }

      if (startAtSec > 0) {
        try {
          activeEl.currentTime = startAtSec;
        } catch {
          activeEl.addEventListener(
            'loadedmetadata',
            () => {
              try {
                activeEl.currentTime = Math.min(startAtSec, activeEl.duration || startAtSec);
              } catch {
                // Ignore
              }
            },
            {once: true}
          );
        }
      } else if (canGaplessSwap) {
        activeEl.currentTime = 0;
      }

      activeEl.playbackRate = this.state.playbackRate;
      this.applyEffectiveGain(this.currentFadeGain);
      if (this.audioCtx?.state === 'suspended') {
        void this.audioCtx.resume();
      }
      if (!canGaplessSwap) {
        this.armLoadStallTimer(loadToken);
      }
      await activeEl.play();
      if (loadToken !== this.activeLoadToken) return;
      this.clearLoadStallTimer();
      reciterHealth.markHealthy(reciter.id);
      this.updateState({isPlaying: true, isLoading: false, errorMessage: null});
      this.persistResumeNow();

      // Preload next 1–2 ayahs onto standby buffer & HTTP cache for gapless transitions
      void this.preloadUpcoming();
    } catch {
      if (loadToken !== this.activeLoadToken) return;
      await this.tryNextMirrorOrFail(loadToken, 'play_error');
    }
  }

  async nextAyah(): Promise<void> {
    if (
      this.activeEngineMode === 'surah-timed' &&
      this.activeSurahSegments &&
      this.state.currentSurahNumber &&
      this.state.currentAyahKey
    ) {
      const curAyah = Number(this.state.currentAyahKey.split(':')[1] || 1);
      const nextSeg = this.activeSurahSegments.find((s) => s.ayah > curAyah);
      if (nextSeg) {
        await this.playAyah(`${this.state.currentSurahNumber}:${nextSeg.ayah}`, []);
        return;
      }
    }
    const reciter = audioRepository.getReciter(this.state.reciterId);
    if (!reciter.supportsAyahGapless && this.state.currentSurahNumber) {
      const nextSurah = this.findAdjacentSurah(reciter, this.state.currentSurahNumber, 1);
      if (nextSurah) {
        await this.playAyah(`${nextSurah}:1`, []);
      }
      return;
    }
    if (this.queue.length > 0) {
      const [next, ...rest] = this.queue;
      await this.playAyah(next, rest, this.state.repeatMode === 'range');
      return;
    }
    if (this.state.currentAyahKey) {
      const [sStr, aStr] = this.state.currentAyahKey.split(':');
      const nextKey = getNextAyahKey(Number(sStr), Number(aStr));
      if (nextKey) {
        await this.playAyah(nextKey, []);
      }
    }
  }

  private findAdjacentSurah(
    reciter: ReturnType<typeof audioRepository.getReciter>,
    currentSurah: number,
    dir: 1 | -1
  ): number | null {
    const available = reciter.surahList && reciter.surahList.length > 0
      ? [...reciter.surahList].sort((a, b) => a - b)
      : Array.from({length: 114}, (_, i) => i + 1);
    const idx = available.indexOf(currentSurah);
    if (idx === -1) {
      return dir === 1
        ? available.find((s) => s > currentSurah) ?? null
        : [...available].reverse().find((s) => s < currentSurah) ?? null;
    }
    return available[idx + dir] ?? null;
  }

  async prevAyah(): Promise<void> {
    const active = this.getActiveElement();
    if (
      this.activeEngineMode === 'surah-timed' &&
      this.activeSurahSegments &&
      this.state.currentSurahNumber &&
      this.state.currentAyahKey
    ) {
      const curAyah = Number(this.state.currentAyahKey.split(':')[1] || 1);
      const curSeg = findSegmentByAyah(this.activeSurahSegments, curAyah);
      const curMs = (active?.currentTime ?? 0) * 1000;
      if (curSeg && curMs - curSeg.startMs > 2800) {
        this.seek(curSeg.startMs / 1000);
        return;
      }
      const prevSeg = [...this.activeSurahSegments].reverse().find((s) => s.ayah < curAyah);
      if (prevSeg) {
        await this.playAyah(`${this.state.currentSurahNumber}:${prevSeg.ayah}`, [], false, 0, false);
        return;
      }
    } else if (active && active.currentTime > 3) {
      // If more than 3 seconds in, restart current ayah cleanly (classic audio UX)
      this.seek(0);
      return;
    }
    const reciter = audioRepository.getReciter(this.state.reciterId);
    if (!reciter.supportsAyahGapless && this.state.currentSurahNumber) {
      const prevSurah = this.findAdjacentSurah(reciter, this.state.currentSurahNumber, -1);
      if (prevSurah) {
        await this.playAyah(`${prevSurah}:1`, [], false, 0, false);
      }
      return;
    }
    if (this.history.length > 0) {
      const prev = this.history.pop()!;
      const nextQueue = this.state.currentAyahKey
        ? [this.state.currentAyahKey, ...this.queue]
        : this.queue;
      await this.playAyah(prev, nextQueue, false, 0, false);
      return;
    }
    if (this.state.currentAyahKey) {
      const [sStr, aStr] = this.state.currentAyahKey.split(':');
      const prevKey = getPrevAyahKey(Number(sStr), Number(aStr));
      if (prevKey) {
        const nextQueue = [this.state.currentAyahKey, ...this.queue];
        await this.playAyah(prevKey, nextQueue, false, 0, false);
      }
    }
  }

  pause(): void {
    this.clearLoadStallTimer();
    const active = this.getActiveElement();
    active?.pause();
    this.updateState({isPlaying: false, isLoading: false});
    this.persistResumeNow();
  }

  async togglePlayPause(): Promise<void> {
    const buffers = this.ensureBuffers();
    if (!buffers) return;

    if (this.state.isPlaying) {
      this.pause();
      return;
    }

    const active = this.getActiveElement();
    if (this.state.currentAyahKey && active?.src) {
      const token = ++this.activeLoadToken;
      try {
        if (this.audioCtx?.state === 'suspended') {
          void this.audioCtx.resume();
        }
        this.armLoadStallTimer(token);
        await active.play();
        if (token !== this.activeLoadToken) return;
        this.clearLoadStallTimer();
        reciterHealth.markHealthy(this.state.reciterId);
        this.updateState({isPlaying: true, isLoading: false, errorMessage: null});
        void this.preloadUpcoming();
      } catch {
        if (token !== this.activeLoadToken) return;
        await this.tryNextMirrorOrFail(token, 'resume_error');
      }
    } else if (this.state.currentAyahKey) {
      await this.resumeSavedPosition();
    }
  }

  seek(timeSec: number): void {
    const active = this.getActiveElement();
    if (!active || !Number.isFinite(timeSec)) return;
    const clamped = Math.max(0, Math.min(active.duration || timeSec, timeSec));
    active.currentTime = clamped;
    this.updateState({currentTimeSec: clamped});
    this.persistResumeNow();
  }

  stopAndHide(): void {
    this.activeLoadToken += 1;
    this.clearLoadStallTimer();
    this.cancelSleepTimer();
    this.stopHifzSession();
    for (const buf of this.buffers) {
      if (buf) {
        buf.pause();
        buf.currentTime = 0;
      }
    }
    this.queue = [];
    this.updateState({
      isPlaying: false,
      isLoading: false,
      isVisible: false,
      currentTimeSec: 0,
      errorMessage: null,
    });
    this.persistResumeNow();
  }

  // ---- Dual-Buffer Preloading Pipeline ----

  private async resolveTrackSource(
    ayahKey: string,
    cacheKey: string,
    url: string
  ): Promise<ResolvedAudioSource> {
    const existing = this.preloadedSources.get(cacheKey);
    if (existing) return existing;

    let src = url;
    let isBlob = false;
    if (offlineCacheBridge.hasApi()) {
      try {
        const cached = await offlineCacheBridge.match(url);
        if (cached) {
          const prevBlob = this.blobUrls.get(cacheKey);
          if (prevBlob) {
            src = prevBlob;
          } else {
            const blob = await cached.blob();
            src = URL.createObjectURL(blob);
            this.blobUrls.set(cacheKey, src);
          }
          isBlob = true;
        }
      } catch {
        // Fallback smoothly to streaming URL
      }
    }

    const resolved: ResolvedAudioSource = {ayahKey, cacheKey, src, isBlob};
    this.preloadedSources.set(cacheKey, resolved);
    return resolved;
  }

  private async preloadUpcoming(): Promise<void> {
    const reciter = audioRepository.getReciter(this.state.reciterId);
    if (!reciter.supportsAyahGapless) return;
    const nextCandidates: string[] = [];
    if (this.queue.length > 0) {
      nextCandidates.push(...this.queue.slice(0, 2));
    } else if (this.state.repeatMode === 'range' && this.rangeKeys.length > 0) {
      nextCandidates.push(this.rangeKeys[0]);
    } else if (this.state.currentAyahKey) {
      const [sStr, aStr] = this.state.currentAyahKey.split(':');
      const next1 = getNextAyahKey(Number(sStr), Number(aStr));
      if (next1) {
        nextCandidates.push(next1);
        const [ns, na] = next1.split(':');
        const next2 = getNextAyahKey(Number(ns), Number(na));
        if (next2) nextCandidates.push(next2);
      }
    }

    const standby = this.getStandbyElement();
    for (let i = 0; i < nextCandidates.length; i += 1) {
      const key = nextCandidates[i];
      const [sStr, aStr] = key.split(':');
      const track = audioRepository.resolveAyahTrack(
        Number(sStr),
        Number(aStr),
        this.state.reciterId,
        this.state.bitrate
      );
      const resolved = await this.resolveTrackSource(track.ayahKey, track.cacheKey, track.url);
      if (i === 0 && standby && standby.dataset.cacheKey !== track.cacheKey) {
        if (this.state.normalizeVolume && !this.webAudioFailed) {
          standby.crossOrigin = 'anonymous';
        } else {
          standby.removeAttribute('crossorigin');
        }
        standby.src = resolved.src;
        standby.dataset.cacheKey = track.cacheKey;
        standby.load();
      }
    }
  }

  private clearPreloadedSources(): void {
    this.preloadedSources.clear();
    for (const url of this.blobUrls.values()) {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore
      }
    }
    this.blobUrls.clear();
    const standby = this.getStandbyElement();
    if (standby) {
      standby.dataset.cacheKey = '';
    }
  }

  // ---- Optional Web Audio Normalization (Safe CORS Fallback) ----

  private tryAttachNormalizationGraph(): void {
    if (this.webAudioFailed || typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) {
      this.webAudioFailed = true;
      return;
    }
    const buffers = this.ensureBuffers();
    if (!buffers) return;

    try {
      if (!this.audioCtx) {
        this.audioCtx = new AudioCtx();
        this.compressorNode = this.audioCtx.createDynamicsCompressor();
        this.compressorNode.threshold.value = -22;
        this.compressorNode.knee.value = 18;
        this.compressorNode.ratio.value = 3;
        this.compressorNode.attack.value = 0.015;
        this.compressorNode.release.value = 0.25;
        this.compressorNode.connect(this.audioCtx.destination);
      }
      for (const idx of [0, 1] as const) {
        const el = buffers[idx];
        if (!this.sourceNodes[idx]) {
          // Only attach if same-origin blob or anonymous CORS configured
          el.crossOrigin = 'anonymous';
          const srcNode = this.audioCtx.createMediaElementSource(el);
          const gainNode = this.audioCtx.createGain();
          gainNode.gain.value = this.currentFadeGain;
          srcNode.connect(gainNode);
          gainNode.connect(this.compressorNode!);
          this.sourceNodes[idx] = srcNode;
          this.gainNodes[idx] = gainNode;
        }
      }
    } catch {
      this.webAudioFailed = true;
      this.applyEffectiveGain(this.currentFadeGain);
    }
  }

  private applyEffectiveGain(gain: number): void {
    const safeGain = Math.max(0, Math.min(1, gain)) * this.focusDuckGain * this.baseVolume;
    const activeGainNode = this.gainNodes[this.activeIdx];
    if (activeGainNode && this.state.normalizeVolume && !this.webAudioFailed) {
      activeGainNode.gain.value = safeGain;
    } else {
      const active = this.getActiveElement();
      if (active) active.volume = safeGain;
    }
  }

  // ---- End-of-Ayah & Sleep Timer Checks ----

  private handleEnded(idx: 0 | 1): void {
    if (idx !== this.activeIdx) return;

    // Sleep timer: "بعد X آيات"
    if (this.state.sleepTimerMode === 'ayahs' && this.state.sleepTimerRemainingAyahs !== null) {
      const left = this.state.sleepTimerRemainingAyahs - 1;
      if (left <= 0) {
        this.finishSleepTimer();
        return;
      }
      this.updateState({sleepTimerRemainingAyahs: left});
    }

    // Compute next sequential ayah across Surah boundaries (used by sleep timers & continuous play)
    const resolveNextSequentialKey = (): string | null => {
      if (this.queue.length > 0) return this.queue[0];
      if (!this.state.currentAyahKey) return null;
      const [sStr, aStr] = this.state.currentAyahKey.split(':');
      return getNextAyahKey(Number(sStr), Number(aStr));
    };

    // Sleep timer: "نهاية الصفحة"
    if (this.state.sleepTimerMode === 'page' && this.state.currentAyahKey) {
      const nextKey = resolveNextSequentialKey();
      if (!nextKey) {
        this.finishSleepTimer();
        return;
      }
      const [ns, na] = nextKey.split(':');
      const nextCoords = buildPlaybackCoordinates(Number(ns), Number(na), true);
      const curPage = this.state.playback?.page;
      if (
        (this.pageBoundaryKeys.size > 0 && !this.pageBoundaryKeys.has(nextKey)) ||
        (curPage !== undefined && nextCoords && nextCoords.page !== curPage)
      ) {
        this.finishSleepTimer();
        return;
      }
    }

    // Sleep timer: "نهاية السورة"
    if (this.state.sleepTimerMode === 'surah' && this.state.currentAyahKey) {
      const nextKey = resolveNextSequentialKey();
      const curSurah = Number(this.state.currentAyahKey.split(':')[0]);
      if (!nextKey) {
        this.finishSleepTimer();
        return;
      }
      const nextSurah = Number(nextKey.split(':')[0]);
      if (nextSurah !== curSurah) {
        this.finishSleepTimer();
        return;
      }
    }

    // Hifz Repeat & Link session handles exact ayah repetitions, cumulative linking & silent echo silence
    if (this.hifzConfig && this.state.hifz.active) {
      if (this.state.durationSec > 0) {
        this.lastPlayedDurationSec = this.state.durationSec;
      }
      if (this.hifzConfig.echoEnabled) {
        this.beginEchoPause();
        return;
      }
      void this.advanceHifzAfterStep();
      return;
    }

    if (this.state.repeatMode === 'ayah' && this.state.currentAyahKey) {
      void this.playAyah(this.state.currentAyahKey, this.queue, true, 0, false);
      return;
    }

    if (this.queue.length > 0) {
      const [nextAyah, ...rest] = this.queue;
      void this.playAyah(nextAyah, rest, this.state.repeatMode === 'range');
      return;
    }

    if (this.state.repeatMode === 'range' && this.rangeKeys.length > 0) {
      if (this.rangeLoopRemaining === 0) {
        const [first, ...rest] = this.rangeKeys;
        void this.playAyah(first, rest, true);
        return;
      }
      if (this.rangeLoopRemaining > 1) {
        this.rangeLoopRemaining -= 1;
        const [first, ...rest] = this.rangeKeys;
        void this.playAyah(first, rest, true);
        return;
      }
      this.stopRangeLoop();
      return;
    }

    // Continuous seamless cross-Surah recitation: advance across page & Surah boundaries!
    const activeReciter = audioRepository.getReciter(this.state.reciterId);
    if (!activeReciter.supportsAyahGapless && this.state.currentSurahNumber) {
      const nextSurah = this.findAdjacentSurah(activeReciter, this.state.currentSurahNumber, 1);
      if (nextSurah) {
        void this.playAyah(`${nextSurah}:1`, []);
        return;
      }
    } else if (this.state.currentAyahKey) {
      const [sStr, aStr] = this.state.currentAyahKey.split(':');
      const nextKey = getNextAyahKey(Number(sStr), Number(aStr));
      if (nextKey) {
        void this.playAyah(nextKey, []);
        return;
      }
    }

    this.updateState({isPlaying: false, currentTimeSec: 0});
    this.persistResumeNow();
  }

  private bindElementEvents(el: HTMLAudioElement, idx: 0 | 1): void {
    el.addEventListener('timeupdate', () => {
      if (idx !== this.activeIdx) return;
      const curSec = el.currentTime || 0;
      this.updateState({
        currentTimeSec: curSec,
        durationSec: Number.isFinite(el.duration) ? el.duration : 0,
      });
      this.syncTimedSegmentAtSec(curSec);
      this.persistResumeDebounced();
    });
    el.addEventListener('loadedmetadata', () => {
      if (idx !== this.activeIdx) return;
      this.updateState({
        durationSec: Number.isFinite(el.duration) ? el.duration : 0,
      });
    });
    el.addEventListener('canplay', () => {
      if (idx !== this.activeIdx) return;
      this.clearLoadStallTimer();
      reciterHealth.markHealthy(this.activeMirrorReciterId || this.state.reciterId);
      if (this.state.isLoading) {
        this.updateState({isLoading: false});
      }
    });
    el.addEventListener('playing', () => {
      if (idx !== this.activeIdx) return;
      this.clearLoadStallTimer();
      reciterHealth.markHealthy(this.activeMirrorReciterId || this.state.reciterId);
      this.updateState({isPlaying: true, isLoading: false, errorMessage: null});
    });
    el.addEventListener('play', () => {
      if (idx !== this.activeIdx) return;
      this.updateState({isPlaying: true});
    });
    el.addEventListener('pause', () => {
      if (idx !== this.activeIdx) return;
      // Browser fires 'pause' right before 'ended'; let handleEnded manage transition cleanly
      if (el.ended) return;
      this.clearLoadStallTimer();
      this.updateState({isPlaying: false});
      this.persistResumeNow();
    });
    el.addEventListener('ended', () => {
      this.clearLoadStallTimer();
      this.handleEnded(idx);
    });
    el.addEventListener('error', () => {
      if (idx !== this.activeIdx) return;
      // Ignore empty src clears
      if (!el.getAttribute('src')) return;
      void this.tryNextMirrorOrFail(this.activeLoadToken, 'media_error');
    });
  }

  private bindLifecycleHandlers(): void {
    if (this.lifecycleBound || typeof document === 'undefined') return;
    this.lifecycleBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        this.persistResumeNow();
      }
    });
    window.addEventListener('pagehide', () => {
      this.persistResumeNow();
    });
    // Graceful Audio Focus & Interruption Bridge (phone calls / short notification ducking)
    audioFocusBridge.subscribe((action) => {
      if (action === 'pause') {
        if (this.state.isPlaying) {
          this.pausedByFocus = true;
          this.pause();
        }
      } else if (action === 'resume') {
        if (this.pausedByFocus) {
          this.pausedByFocus = false;
          void this.togglePlayPause();
        }
      } else if (action === 'duck') {
        this.focusDuckGain = 0.25;
        this.applyEffectiveGain(this.currentFadeGain);
      } else if (action === 'unduck') {
        this.focusDuckGain = 1;
        this.applyEffectiveGain(this.currentFadeGain);
      }
    });
  }

  private lifecycleBound = false;

  private bindMediaSession(): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    const ms = navigator.mediaSession;
    const safeBind = (action: MediaSessionAction, handler: MediaSessionActionHandler) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Older browsers may reject unsupported actions
      }
    };

    safeBind('play', () => void this.togglePlayPause());
    safeBind('pause', () => this.pause());
    safeBind('stop', () => this.stopAndHide());
    safeBind('nexttrack', () => void this.nextAyah());
    safeBind('previoustrack', () => void this.prevAyah());
    safeBind('seekbackward', (details) => {
      const offset = details.seekOffset ?? 5;
      this.seek((this.state.currentTimeSec || 0) - offset);
    });
    safeBind('seekforward', (details) => {
      const offset = details.seekOffset ?? 5;
      this.seek((this.state.currentTimeSec || 0) + offset);
    });
    safeBind('seekto', (details) => {
      if (typeof details.seekTime === 'number') {
        this.seek(details.seekTime);
      }
    });
  }

  private updateMediaSessionMetadata(surahNumber: number, ayahNumber: number): void {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }
    if (typeof MediaMetadata === 'undefined') return;
    const surah = getSurahMeta(surahNumber);
    const reciter = audioRepository.getReciter(this.state.reciterId);
    const citation = isolateLtr(formatCitation(surahNumber, ayahNumber));
    const artKey = `${surahNumber}:${reciter.id}`;
    let artUrl = this.artworkCache.get(artKey) ?? null;
    if (!artUrl) {
      artUrl = generateMediaSessionArtwork(surahNumber, reciter.nameAr);
      if (artUrl) this.artworkCache.set(artKey, artUrl);
    }

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: `${surah ? `سورة ${surah.nameAr}` : 'القرآن الكريم'} — ${citation}`,
        artist: reciter.nameAr,
        album: 'مِداد | Midad',
        artwork: artUrl
          ? [{src: artUrl, sizes: '512x512', type: 'image/png'}]
          : [],
      });
    } catch {
      // Ignore metadata failures gracefully
    }
  }
}

export const audioEngine = new MidadAudioEngine();
