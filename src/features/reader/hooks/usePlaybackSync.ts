import {useCallback, useEffect, useRef, useState} from 'react';
import type {PlaybackCoordinates, ReadingMode} from '../../../types';
import {
  isPageVisibleInReader,
  resolvePlaybackSyncAction,
} from '../utils/playbackSyncMath';

interface UsePlaybackSyncParams {
  playback: PlaybackCoordinates | null;
  isActivePlayback: boolean;
  autoTurnPage: boolean;
  readingMode: ReadingMode;
  currentPage: number;
  effectiveSpread: boolean;
  inspectorOpen: boolean;
  followAudioInSheet: boolean;
  selectedAyahKey: string | null;
  onImperativeGoToPage: (
    pageNumber: number,
    options: {animated: boolean; programmatic: boolean}
  ) => void;
  onSyncStudySheetAyah: (ayahKey: string) => void;
}

interface UsePlaybackSyncResult {
  isFollowingPlayback: boolean;
  isOffPlaybackPage: boolean;
  notifyManualPageChange: (nextPage: number) => void;
  returnToPlayback: () => void;
  reEngageFollow: () => void;
}

/**
 * Single Source of Truth Auto-Turn & Auto-Scroll Controller.
 *
 * Guarantees:
 * - Reacts strictly to canonical `PlaybackCoordinates` emitted by `audioEngine`
 * - Uses `programmaticFlipTargetRef` guard so auto-turns NEVER falsely trigger
 *   "user manually flipped away"
 * - Respects Desktop Two-Page Spread pairs (flips only when leaving the visible pair)
 * - Smoothly auto-scrolls the active ayah into center view in Fluid Reflow Mode
 * - Simultaneously follows inside the open Tafsir sheet without flashing/closing it
 * - Reconciles page & scroll immediately on tab/screen wake (`visibilitychange`)
 */
export function usePlaybackSync({
  playback,
  isActivePlayback,
  autoTurnPage,
  readingMode,
  currentPage,
  effectiveSpread,
  inspectorOpen,
  followAudioInSheet,
  selectedAyahKey,
  onImperativeGoToPage,
  onSyncStudySheetAyah,
}: UsePlaybackSyncParams): UsePlaybackSyncResult {
  const [isFollowingPlayback, setIsFollowingPlayback] = useState(true);
  const programmaticFlipTargetRef = useRef<number | null>(null);
  const clearGuardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastScrolledAyahKeyRef = useRef<string | null>(null);
  const onImperativeGoToPageRef = useRef(onImperativeGoToPage);
  const onSyncStudySheetAyahRef = useRef(onSyncStudySheetAyah);
  onImperativeGoToPageRef.current = onImperativeGoToPage;
  onSyncStudySheetAyahRef.current = onSyncStudySheetAyah;

  const clearGuard = useCallback(() => {
    programmaticFlipTargetRef.current = null;
    if (clearGuardTimerRef.current !== null) {
      clearTimeout(clearGuardTimerRef.current);
      clearGuardTimerRef.current = null;
    }
  }, []);

  const performProgrammaticFlip = useCallback(
    (targetPage: number, animated = true) => {
      programmaticFlipTargetRef.current = targetPage;
      if (clearGuardTimerRef.current !== null) {
        clearTimeout(clearGuardTimerRef.current);
      }
      // Safety fallback so guard never locks permanently if a flip is aborted
      clearGuardTimerRef.current = setTimeout(() => {
        programmaticFlipTargetRef.current = null;
        clearGuardTimerRef.current = null;
      }, 900);
      onImperativeGoToPageRef.current(targetPage, {animated, programmatic: true});
    },
    []
  );

  // Clear programmatic guard cleanly once `currentPage` reaches the target
  useEffect(() => {
    const target = programmaticFlipTargetRef.current;
    if (target !== null && isPageVisibleInReader(target, currentPage, effectiveSpread)) {
      clearGuard();
    }
  }, [currentPage, effectiveSpread, clearGuard]);

  useEffect(() => {
    return () => clearGuard();
  }, [clearGuard]);

  // Reset following only when playback is fully stopped/cleared
  useEffect(() => {
    if (!isActivePlayback && !playback) {
      setIsFollowingPlayback(true);
      lastScrolledAyahKeyRef.current = null;
      clearGuard();
    }
  }, [isActivePlayback, playback, clearGuard]);

  // Smooth scroll helper for Fluid Reflow Mode
  const scrollToActiveAyah = useCallback((ayahKey: string, behavior: ScrollBehavior = 'smooth') => {
    if (typeof document === 'undefined') return;
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`[data-ayah-key="${ayahKey}"]`);
      if (el) {
        el.scrollIntoView({behavior, block: 'center'});
        lastScrolledAyahKeyRef.current = ayahKey;
      }
    });
  }, []);

  // Main Single-Source-of-Truth synchronization effect
  useEffect(() => {
    const action = resolvePlaybackSyncAction({
      playback,
      isActivePlayback,
      autoTurnPage,
      isFollowingPlayback,
      readingMode,
      currentPage,
      effectiveSpread,
    });

    if (action.type === 'flip-page') {
      if (programmaticFlipTargetRef.current !== action.targetPage) {
        performProgrammaticFlip(action.targetPage, true);
      }
    } else if (action.type === 'scroll-ayah') {
      if (lastScrolledAyahKeyRef.current !== action.ayahKey) {
        scrollToActiveAyah(action.ayahKey, 'smooth');
      }
    }

    // Simultaneously keep open Tafsir / Study Sheet synced without closing or flashing
    if (
      isActivePlayback &&
      playback?.isAyahSynced &&
      inspectorOpen &&
      followAudioInSheet &&
      isFollowingPlayback &&
      playback.ayahKey !== selectedAyahKey
    ) {
      onSyncStudySheetAyahRef.current(playback.ayahKey);
    }
  }, [
    playback,
    isActivePlayback,
    autoTurnPage,
    isFollowingPlayback,
    readingMode,
    currentPage,
    effectiveSpread,
    inspectorOpen,
    followAudioInSheet,
    selectedAyahKey,
    performProgrammaticFlip,
    scrollToActiveAyah,
  ]);

  // Reconcile page & scroll immediately when returning from a background/locked tab
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (!isActivePlayback || !playback?.isAyahSynced || !autoTurnPage || !isFollowingPlayback) {
        return;
      }
      if (!isPageVisibleInReader(playback.page, currentPage, effectiveSpread)) {
        performProgrammaticFlip(playback.page, false);
      } else if (readingMode === 'verse') {
        scrollToActiveAyah(playback.ayahKey, 'smooth');
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [
    isActivePlayback,
    playback,
    autoTurnPage,
    isFollowingPlayback,
    currentPage,
    effectiveSpread,
    readingMode,
    performProgrammaticFlip,
    scrollToActiveAyah,
  ]);

  // Called ONLY on genuine user-initiated page navigation (drag/swipe/scrubber/jump/prev/next)
  const notifyManualPageChange = useCallback(
    (nextPage: number) => {
      if (programmaticFlipTargetRef.current === nextPage) {
        return;
      }
      clearGuard();
      if (isActivePlayback && playback?.isAyahSynced) {
        const stillVisible = isPageVisibleInReader(playback.page, nextPage, effectiveSpread);
        if (!stillVisible) {
          setIsFollowingPlayback(false);
        }
      }
    },
    [isActivePlayback, playback, effectiveSpread, clearGuard]
  );

  const reEngageFollow = useCallback(() => {
    setIsFollowingPlayback(true);
  }, []);

  const returnToPlayback = useCallback(() => {
    if (!playback?.isAyahSynced) return;
    setIsFollowingPlayback(true);
    lastScrolledAyahKeyRef.current = null;
    if (!isPageVisibleInReader(playback.page, currentPage, effectiveSpread)) {
      performProgrammaticFlip(playback.page, true);
    } else if (readingMode === 'verse') {
      scrollToActiveAyah(playback.ayahKey, 'smooth');
    }
    if (inspectorOpen && followAudioInSheet && playback.ayahKey !== selectedAyahKey) {
      onSyncStudySheetAyahRef.current(playback.ayahKey);
    }
  }, [
    playback,
    currentPage,
    effectiveSpread,
    readingMode,
    inspectorOpen,
    followAudioInSheet,
    selectedAyahKey,
    performProgrammaticFlip,
    scrollToActiveAyah,
  ]);

  const isOffPlaybackPage = Boolean(
    isActivePlayback &&
      playback?.isAyahSynced &&
      !isPageVisibleInReader(playback.page, currentPage, effectiveSpread)
  );

  return {
    isFollowingPlayback,
    isOffPlaybackPage,
    notifyManualPageChange,
    returnToPlayback,
    reEngageFollow,
  };
}
