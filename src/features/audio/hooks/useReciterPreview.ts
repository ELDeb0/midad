import {useCallback, useEffect, useRef, useState} from 'react';
import {audioEngine} from '../../../services/audioEngine';
import {audioRepository} from '../../../services/audioRepository';
import {reciterCatalog} from '../../../services/reciterCatalog';
import {reciterHealth} from '../../../services/reciterHealth';
import {isReciterAyahSynced} from '../utils/reciterSearch';

export type ReciterPreviewStatus = 'idle' | 'loading' | 'playing' | 'error';

export const PREVIEW_DURATION_MS = 10_000;
const FADE_IN_MS = 350;
const FADE_OUT_MS = 600;
const LOAD_TIMEOUT_MS = 7_000;
const TARGET_VOLUME = 0.92;

export interface ReciterPreviewState {
  activeReciterId: string | null;
  status: ReciterPreviewStatus;
  /** Progress from 0 to 1 over the ~10-second excerpt */
  progress: number;
  errorReciterId: string | null;
  /** True when a preview gently paused an active main recitation */
  canResumeMain: boolean;
  togglePreview: (reciterId: string) => void;
  stopPreview: () => void;
  resumeMain: () => void;
  dismissResumeMain: () => void;
}

/**
 * Completely isolated instant ~10-second reciter preview player:
 * - Owns its own dedicated lightweight `HTMLAudioElement`
 * - NEVER touches `lastRead`, `lastListened`, active ayah position, or MiniAudioDock state
 * - Smoothly fades in (350ms) and fades out (600ms) automatically at ~10s
 * - Chains Al-Fatihah 1:1 -> 1:2 for ayah-synced reciters; starts 001.mp3 (or first available Surah) for full-surah reciters
 * - Gently pauses main recitation if playing, offering one-tap "استكمال التلاوة" once stopped
 * - Automatic alternate mirror failover + 7s stall timeout + rigorous cleanup on unmount/stop
 */
export function useReciterPreview(sheetOpen: boolean): ReciterPreviewState {
  const [activeReciterId, setActiveReciterId] = useState<string | null>(null);
  const [status, setStatus] = useState<ReciterPreviewStatus>('idle');
  const [progress, setProgress] = useState(0);
  const [errorReciterId, setErrorReciterId] = useState<string | null>(null);
  const [canResumeMain, setCanResumeMain] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const sessionTokenRef = useRef(0);
  const loadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fadeRafRef = useRef<number | null>(null);
  const progressRafRef = useRef<number | null>(null);
  const startedPlayingAtRef = useRef<number>(0);
  const isFadingOutRef = useRef(false);
  const mirrorsRef = useRef<string[]>([]);
  const nextAyahUrlRef = useRef<string | null>(null);
  const activeIdRef = useRef<string | null>(null);
  const pausedMainRef = useRef(false);

  const clearTimersAndRafs = useCallback(() => {
    if (loadTimerRef.current !== null) {
      clearTimeout(loadTimerRef.current);
      loadTimerRef.current = null;
    }
    if (stopTimerRef.current !== null) {
      clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    if (fadeRafRef.current !== null) {
      cancelAnimationFrame(fadeRafRef.current);
      fadeRafRef.current = null;
    }
    if (progressRafRef.current !== null) {
      cancelAnimationFrame(progressRafRef.current);
      progressRafRef.current = null;
    }
  }, []);

  const rampVolume = useCallback(
    (el: HTMLAudioElement, from: number, to: number, durationMs: number, onDone?: () => void) => {
      if (fadeRafRef.current !== null) {
        cancelAnimationFrame(fadeRafRef.current);
        fadeRafRef.current = null;
      }
      const start = performance.now();
      el.volume = Math.max(0, Math.min(1, from));

      const step = (now: number) => {
        const t = Math.min(1, (now - start) / Math.max(1, durationMs));
        // Gentle cubic ease-out
        const eased = 1 - Math.pow(1 - t, 3);
        el.volume = Math.max(0, Math.min(1, from + (to - from) * eased));
        if (t < 1) {
          fadeRafRef.current = requestAnimationFrame(step);
        } else {
          fadeRafRef.current = null;
          onDone?.();
        }
      };
      fadeRafRef.current = requestAnimationFrame(step);
    },
    []
  );

  const hardStop = useCallback(
    (preserveErrorId: string | null = null) => {
      sessionTokenRef.current += 1;
      clearTimersAndRafs();
      isFadingOutRef.current = false;
      mirrorsRef.current = [];
      nextAyahUrlRef.current = null;

      const el = audioRef.current;
      if (el) {
        el.pause();
        el.removeAttribute('src');
        el.load();
      }

      activeIdRef.current = null;
      setActiveReciterId(null);
      setProgress(0);
      setStatus(preserveErrorId ? 'error' : 'idle');
      setErrorReciterId(preserveErrorId);
      if (pausedMainRef.current) {
        setCanResumeMain(true);
      }
    },
    [clearTimersAndRafs]
  );

  const fadeOutAndStop = useCallback(
    (durationMs = 260, onFinished?: () => void) => {
      const el = audioRef.current;
      if (!el || el.paused || el.volume <= 0.01) {
        hardStop();
        onFinished?.();
        return;
      }
      const token = sessionTokenRef.current;
      isFadingOutRef.current = true;
      if (stopTimerRef.current !== null) {
        clearTimeout(stopTimerRef.current);
        stopTimerRef.current = null;
      }
      if (progressRafRef.current !== null) {
        cancelAnimationFrame(progressRafRef.current);
        progressRafRef.current = null;
      }
      rampVolume(el, el.volume, 0, durationMs, () => {
        if (token !== sessionTokenRef.current) return;
        hardStop();
        onFinished?.();
      });
    },
    [hardStop, rampVolume]
  );

  const startProgressLoop = useCallback(
    (token: number) => {
      const tick = () => {
        if (token !== sessionTokenRef.current) return;
        const elapsed = performance.now() - startedPlayingAtRef.current;
        const p = Math.min(1, Math.max(0, elapsed / PREVIEW_DURATION_MS));
        setProgress(p);

        // Begin smooth 600ms fade-out cleanly before 10s boundary
        if (
          elapsed >= PREVIEW_DURATION_MS - FADE_OUT_MS &&
          !isFadingOutRef.current &&
          audioRef.current
        ) {
          isFadingOutRef.current = true;
          rampVolume(audioRef.current, audioRef.current.volume, 0, FADE_OUT_MS, () => {
            if (token === sessionTokenRef.current) {
              hardStop();
            }
          });
          return;
        }

        if (elapsed < PREVIEW_DURATION_MS) {
          progressRafRef.current = requestAnimationFrame(tick);
        }
      };
      if (progressRafRef.current !== null) cancelAnimationFrame(progressRafRef.current);
      progressRafRef.current = requestAnimationFrame(tick);
    },
    [hardStop, rampVolume]
  );

  const attemptPlayUrl = useCallback(
    (el: HTMLAudioElement, url: string, reciterId: string, token: number, isChainedAyah = false) => {
      if (token !== sessionTokenRef.current) return;

      if (loadTimerRef.current !== null) {
        clearTimeout(loadTimerRef.current);
        loadTimerRef.current = null;
      }

      loadTimerRef.current = setTimeout(() => {
        loadTimerRef.current = null;
        if (token !== sessionTokenRef.current) return;
        const nextMirror = mirrorsRef.current.shift();
        if (nextMirror) {
          attemptPlayUrl(el, nextMirror, reciterId, token, isChainedAyah);
        } else {
          reciterHealth.markFailed(reciterId, 'preview_timeout');
          hardStop(reciterId);
        }
      }, LOAD_TIMEOUT_MS);

      el.src = url;
      el.currentTime = 0;
      if (!isChainedAyah) {
        el.volume = 0;
      }

      void el.play().catch(() => {
        if (token !== sessionTokenRef.current) return;
        if (loadTimerRef.current !== null) {
          clearTimeout(loadTimerRef.current);
          loadTimerRef.current = null;
        }
        const nextMirror = mirrorsRef.current.shift();
        if (nextMirror) {
          attemptPlayUrl(el, nextMirror, reciterId, token, isChainedAyah);
        } else {
          reciterHealth.markFailed(reciterId, 'preview_play_error');
          hardStop(reciterId);
        }
      });
    },
    [hardStop]
  );

  // Create dedicated lightweight Audio element lazily once
  const ensureAudioEl = useCallback((): HTMLAudioElement => {
    if (audioRef.current) return audioRef.current;
    const el = new Audio();
    el.preload = 'none';

    el.addEventListener('playing', () => {
      const token = sessionTokenRef.current;
      const reciterId = activeIdRef.current;
      if (!reciterId) return;

      if (loadTimerRef.current !== null) {
        clearTimeout(loadTimerRef.current);
        loadTimerRef.current = null;
      }

      reciterHealth.markHealthy(reciterId);

      // Start clock & 350ms fade-in only on the initial start (not chained ayah 1:2)
      if (startedPlayingAtRef.current === 0) {
        startedPlayingAtRef.current = performance.now();
        isFadingOutRef.current = false;
        setStatus('playing');
        rampVolume(el, 0, TARGET_VOLUME, FADE_IN_MS);
        startProgressLoop(token);

        if (stopTimerRef.current !== null) clearTimeout(stopTimerRef.current);
        stopTimerRef.current = setTimeout(() => {
          if (token === sessionTokenRef.current) {
            hardStop();
          }
        }, PREVIEW_DURATION_MS + 120);
      }
    });

    el.addEventListener('ended', () => {
      const token = sessionTokenRef.current;
      const reciterId = activeIdRef.current;
      const elapsed = startedPlayingAtRef.current > 0 ? performance.now() - startedPlayingAtRef.current : 0;

      // Chain Al-Fatihah 1:2 seamlessly when 1:1 finishes early (< 9.2s)
      if (
        reciterId &&
        nextAyahUrlRef.current &&
        elapsed < PREVIEW_DURATION_MS - 800 &&
        !isFadingOutRef.current
      ) {
        const nextUrl = nextAyahUrlRef.current;
        nextAyahUrlRef.current = null;
        attemptPlayUrl(el, nextUrl, reciterId, token, true);
        return;
      }
      hardStop();
    });

    el.addEventListener('error', () => {
      if (!el.getAttribute('src')) return;
      const token = sessionTokenRef.current;
      const reciterId = activeIdRef.current;
      if (!reciterId) return;
      if (loadTimerRef.current !== null) {
        clearTimeout(loadTimerRef.current);
        loadTimerRef.current = null;
      }
      const nextMirror = mirrorsRef.current.shift();
      if (nextMirror) {
        attemptPlayUrl(el, nextMirror, reciterId, token, startedPlayingAtRef.current > 0);
      } else {
        reciterHealth.markFailed(reciterId, 'preview_error');
        hardStop(reciterId);
      }
    });

    audioRef.current = el;
    return el;
  }, [attemptPlayUrl, hardStop, rampVolume, startProgressLoop]);

  const startReciterPreview = useCallback(
    (reciterId: string) => {
      if (typeof window === 'undefined' || typeof Audio === 'undefined') return;
      const reciter = reciterCatalog.getById(reciterId);
      const previewSurah =
        reciter.previewSurahNumber &&
        (!reciter.surahList || reciter.surahList.includes(reciter.previewSurahNumber))
          ? reciter.previewSurahNumber
          : reciter.surahList && reciter.surahList.length > 0 && !reciter.surahList.includes(1)
          ? reciter.surahList[0]
          : 1;

      const track1 = audioRepository.resolveAyahTrack(
        previewSurah,
        1,
        reciter.id,
        reciter.defaultBitrate
      );
      if (!track1.url) {
        reciterHealth.markFailed(reciter.id, 'no_url');
        setErrorReciterId(reciter.id);
        setStatus('error');
        return;
      }

      // Gently pause active main recitation WITHOUT losing exact second or overwriting lastRead/lastListened!
      if (audioEngine.getState().isPlaying) {
        pausedMainRef.current = true;
        setCanResumeMain(false);
        audioEngine.pause();
      }

      const token = ++sessionTokenRef.current;
      clearTimersAndRafs();
      startedPlayingAtRef.current = 0;
      isFadingOutRef.current = false;
      activeIdRef.current = reciter.id;
      mirrorsRef.current = [...(track1.alternateUrls ?? [])];

      if (isReciterAyahSynced(reciter) && previewSurah === 1) {
        const track2 = audioRepository.resolveAyahTrack(1, 2, reciter.id, reciter.defaultBitrate);
        nextAyahUrlRef.current = track2.url || null;
      } else {
        nextAyahUrlRef.current = null;
      }

      setActiveReciterId(reciter.id);
      setErrorReciterId(null);
      setProgress(0);
      setStatus('loading');

      const el = ensureAudioEl();
      attemptPlayUrl(el, track1.url, reciter.id, token, false);
    },
    [attemptPlayUrl, clearTimersAndRafs, ensureAudioEl]
  );

  const togglePreview = useCallback(
    (reciterId: string) => {
      if (activeIdRef.current === reciterId) {
        fadeOutAndStop(220);
        return;
      }
      if (activeIdRef.current) {
        // Smooth quick hand-off from Qari A -> Qari B
        fadeOutAndStop(180, () => startReciterPreview(reciterId));
        return;
      }
      startReciterPreview(reciterId);
    },
    [fadeOutAndStop, startReciterPreview]
  );

  const stopPreview = useCallback(() => {
    fadeOutAndStop(200);
  }, [fadeOutAndStop]);

  const resumeMain = useCallback(() => {
    pausedMainRef.current = false;
    setCanResumeMain(false);
    void audioEngine.togglePlayPause();
  }, []);

  const dismissResumeMain = useCallback(() => {
    pausedMainRef.current = false;
    setCanResumeMain(false);
  }, []);

  // Stop & clean up whenever the sheet closes
  useEffect(() => {
    if (!sheetOpen && (activeIdRef.current || status !== 'idle')) {
      hardStop();
    }
  }, [sheetOpen, status, hardStop]);

  // Strict cleanup on unmount: stop audio, timers, RAF loops
  useEffect(() => {
    return () => {
      sessionTokenRef.current += 1;
      clearTimersAndRafs();
      const el = audioRef.current;
      if (el) {
        el.pause();
        el.removeAttribute('src');
        audioRef.current = null;
      }
    };
  }, [clearTimersAndRafs]);

  return {
    activeReciterId,
    status,
    progress,
    errorReciterId,
    canResumeMain,
    togglePreview,
    stopPreview,
    resumeMain,
    dismissResumeMain,
  };
}
