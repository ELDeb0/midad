import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {ChevronLeft, ChevronRight, SlidersHorizontal} from 'lucide-react';
import {AnimatePresence, motion} from 'framer-motion';
import {
  audioEngine,
  audioRepository,
  flushLastReadPersistence,
  networkMonitor,
  quranRepository,
  tafsirRepository,
} from '../../services';
import {getPageMeta, getPagesForSurah} from '../../data/pageMeta';
import {getFirstAyahKeyOnPage} from '../../data/madaniPageMap';
import {SurahOnlyFallbackSheet} from '../audio';
import {backButtonBridge, wakeLockBridge} from '../../platform/nativeBridge';
import type {StudySheetTab} from '../../store/useMidadStore';
import type {
  AyahRecord,
  HifzSessionSnapshot,
  PlaybackCoordinates,
  ReadingMode,
  RiwayahId,
  SwipeDirection,
  TajweedMode,
  ThemeMode,
  TypographySettings,
} from '../../types';
import {clampMushafPage} from '../../utils';
import {
  formatScrubberPreview,
  getSpreadPages,
  type QuickJumpTarget,
} from './utils/readerMath';
import {formatReturnToPlaybackLabel} from './utils/playbackSyncMath';
import {usePlaybackSync} from './hooks/usePlaybackSync';
import {ReaderToolbar} from './components/ReaderToolbar';
import {ReadingOptionsSheet} from './components/ReadingOptionsSheet';
import {FirstVisitOrientation} from './components/FirstVisitOrientation';
import {MushafPageSheet} from './components/MushafPageSheet';
import {
  MushafPageTurnDeck,
  type MushafPageTurnDeckHandle,
} from './components/MushafPageTurnDeck';
import {FluidReflowView} from './components/FluidReflowView';
import {QuickJumpDrawer} from './components/QuickJumpDrawer';
import {TajweedLegendSheet} from './components/TajweedLegendSheet';
import {navigateToRoute, popOverlayHistoryIfActive, pushOverlayHistory} from '../../router/midadRouter';
import {
  FloatingAyahDock,
  ShareCardModal,
  buildContiguousRange,
  stepAyahKey,
  type AnchorRect,
} from '../workspace';
import {
  HifzActiveChip,
  HifzControlSheet,
  MutashabihatModal,
  hifzRepository,
  type PeekMaskMode,
  type PeekMaskStyle,
} from '../hifz';

interface MushafReaderEngineProps {
  pageNumber: number;
  readingMode: ReadingMode;
  twoPageSpread: boolean;
  tajweedMode: TajweedMode;
  activeRiwayah: RiwayahId;
  activeTafsirId: string;
  activeTheme: ThemeMode;
  typography: TypographySettings;
  focusMode: boolean;
  inspectorOpen: boolean;
  followAudioInSheet: boolean;
  autoTurnPage: boolean;
  swipeDirection?: SwipeDirection;
  isPlayingRange: boolean;
  keepScreenAwake: boolean;
  edgeTapNavigation: boolean;
  selectedAyahKey: string | null;
  resumePulseAyahKey?: string | null;
  resumePulseNonce?: number;
  activeRecitingAyahKey: string | null;
  playback?: PlaybackCoordinates | null;
  isActivePlayback?: boolean;
  hifzSession?: HifzSessionSnapshot;
  onNavigatePage: (
    pageNumber: number,
    ayahKey?: string | null,
    opts?: {replace?: boolean; preserveSelection?: boolean; skipLastRead?: boolean}
  ) => void;
  onRecordLastRead?: (input: {
    surahNumber: number;
    ayahNumber: number;
    pageNumber?: number;
    mode?: 'page' | 'fluid';
    immediate?: boolean;
  }) => void;
  onClearResumePulse?: () => void;
  onSelectAyah: (ayahKey: string | null, openSheet?: boolean, tab?: StudySheetTab) => void;
  onToggleStudySheet: () => void;
  onChangeReadingMode: (mode: ReadingMode) => void;
  onToggleSpread: () => void;
  onChangeTajweedMode: (mode: TajweedMode) => void;
  onChangeRiwayah: (riwayah: RiwayahId) => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeQuranScale: (scale: number) => void;
  onToggleKeepScreenAwake: () => void;
  onToggleAutoTurnPage?: () => void;
  onChangeSwipeDirection?: (direction: SwipeDirection) => void;
  onOpenSearch: () => void;
  onToggleFocusMode: () => void;
  onSetFocusMode: (focus: boolean) => void;
  onLoadedAyahKeys: (keys: string[]) => void;
  audioSanctuaryOpen?: boolean;
  onReaderProgressChange?: (pct: number | null) => void;
  onReturnToPlaybackChange?: (
    payload: {ayahKey: string; pageNumber: number; label: string; onJump: () => void} | null
  ) => void;
  onOpenVoiceEcho?: (surah: number, ayah: number) => void;
  onOpenBlankReveal?: (pageNumber: number) => void;
}

interface PageBundle {
  ayahs: AyahRecord[];
  isPartialSeed: boolean;
}

// First-visit orientation replaces static featured page chips above the Mushaf.

/**
 * Flagship Mushaf Reader Engine:
 * - Dual Modes: 15-line Madani Mushaf Page Mode (default) + Fluid Reflow Mode
 * - Desktop optional Two-Page Open Book Spread (odd right, even left, inset spine shadow)
 * - True RTL horizontal drag/swipe spring physics + keyboard arrows + optional edge taps
 * - Distraction-Free Focus Mode ("خلوة القراءة") fading chrome in 260ms + 2px progress thread
 * - Screen Wake Lock API integration
 * - Adjacent page prefetching (page-1, page+1, page+2) in memory & IndexedDB
 * - Bottom subtle Quick Jump scrubber (1..604) & Smart Dark-Mode / Colorblind-Safe Tajweed
 */
export const MushafReaderEngine: React.FC<MushafReaderEngineProps> = ({
  pageNumber,
  readingMode,
  twoPageSpread,
  tajweedMode,
  activeRiwayah,
  activeTafsirId,
  activeTheme,
  typography,
  focusMode,
  inspectorOpen,
  followAudioInSheet,
  autoTurnPage,
  swipeDirection = 'right-for-next',
  isPlayingRange,
  keepScreenAwake,
  edgeTapNavigation,
  selectedAyahKey,
  resumePulseAyahKey = null,
  resumePulseNonce = 0,
  activeRecitingAyahKey,
  playback = null,
  isActivePlayback = false,
  hifzSession,
  onNavigatePage,
  onRecordLastRead,
  onClearResumePulse,
  onSelectAyah,
  onToggleStudySheet,
  onChangeReadingMode,
  onToggleSpread,
  onChangeTajweedMode,
  onChangeRiwayah,
  onChangeTheme,
  onChangeQuranScale,
  onToggleKeepScreenAwake,
  onToggleAutoTurnPage,
  onChangeSwipeDirection,
  onOpenSearch,
  onToggleFocusMode,
  onSetFocusMode,
  onLoadedAyahKeys,
  audioSanctuaryOpen = false,
  onReaderProgressChange,
  onReturnToPlaybackChange,
  onOpenVoiceEcho,
  onOpenBlankReveal,
}) => {
  const [bundles, setBundles] = useState<Record<number, PageBundle>>({});
  const [translations, setTranslations] = useState<Record<string, string>>({});
  const [loadingPage, setLoadingPage] = useState(true);
  const [quickJumpOpen, setQuickJumpOpen] = useState(false);
  const [readingOptionsOpen, setReadingOptionsOpen] = useState(false);
  const [tajweedOpen, setTajweedOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [rangeMode, setRangeMode] = useState(false);
  const [rangeKeys, setRangeKeys] = useState<string[]>([]);
  const [anchorRect, setAnchorRect] = useState<AnchorRect | null>(null);
  const [isDesktopWide, setIsDesktopWide] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [hifzSheetOpen, setHifzSheetOpen] = useState(false);
  const [maskMode, setMaskMode] = useState<PeekMaskMode>('off');
  const [maskStyle, setMaskStyle] = useState<PeekMaskStyle>('blur');
  const [revealedTokens, setRevealedTokens] = useState<Set<string>>(() => new Set());
  const [mutashabihatAyahKey, setMutashabihatAyahKey] = useState<string | null>(null);
  const [retryingPage, setRetryingPage] = useState(false);
  const [surahFallback, setSurahFallback] = useState<{
    open: boolean;
    reason: 'ayah' | 'hifz';
    keys: string[];
    loops?: number;
  }>({open: false, reason: 'ayah', keys: []});

  const turnDeckRef = useRef<MushafPageTurnDeckHandle>(null);
  const memoryCacheRef = useRef<Map<number, PageBundle>>(new Map());
  const pendingManualPageRef = useRef<number | null>(null);
  const lastAudioSavedKeyRef = useRef<string | null>(null);
  const isDraggingPageRef = useRef(false);
  const [localPulseAyahKey, setLocalPulseAyahKey] = useState<string | null>(null);
  const localPulseTimerRef = useRef<number | null>(null);
  const effectivePulseKey = localPulseAyahKey ?? resumePulseAyahKey;

  useEffect(() => {
    return () => {
      if (localPulseTimerRef.current !== null) {
        window.clearTimeout(localPulseTimerRef.current);
      }
    };
  }, []);

  // Flush debounced lastRead persistence immediately on Reader unmount
  useEffect(() => {
    return () => {
      flushLastReadPersistence();
    };
  }, []);

  const effectiveSpread = readingMode === 'page' && twoPageSpread && isDesktopWide;
  const spread = getSpreadPages(pageNumber);
  const stepSize = effectiveSpread ? 2 : 1;

  // Responsive viewport listener for safe two-page spread activation
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const update = () => setIsDesktopWide(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  // Smart Mobile/Android Back button: close open reader sheets/modals FIRST
  useEffect(() => {
    return backButtonBridge.subscribe(() => {
      if (mutashabihatAyahKey) {
        setMutashabihatAyahKey(null);
      } else if (shareOpen) {
        setShareOpen(false);
      } else if (hifzSheetOpen) {
        setHifzSheetOpen(false);
      } else if (tajweedOpen) {
        setTajweedOpen(false);
      } else if (readingOptionsOpen) {
        setReadingOptionsOpen(false);
      } else if (quickJumpOpen) {
        setQuickJumpOpen(false);
      }
    });
  }, [mutashabihatAyahKey, shareOpen, hifzSheetOpen, tajweedOpen, readingOptionsOpen, quickJumpOpen]);

  const openOverlay = useCallback((id: string, setter: (v: boolean) => void) => {
    setter(true);
    pushOverlayHistory(id);
  }, []);

  const closeOverlay = useCallback((id: string, setter: (v: boolean) => void) => {
    setter(false);
    popOverlayHistoryIfActive(id);
  }, []);

  // Gentle Screen Wake Lock while on Reader screen
  useEffect(() => {
    if (!keepScreenAwake) {
      void wakeLockBridge.release();
      return;
    }
    void wakeLockBridge.request();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void wakeLockBridge.request();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      void wakeLockBridge.release();
    };
  }, [keepScreenAwake]);

  const loadSinglePage = useCallback(
    async (pg: number, options?: {requireComplete?: boolean}): Promise<PageBundle> => {
      const cached = memoryCacheRef.current.get(pg);
      if (cached && !options?.requireComplete) {
        return cached;
      }
      const res = await quranRepository.getPage(pg, undefined, {
        allowNetwork: true,
        requireCompletePage: options?.requireComplete ?? false,
      });
      const bundle: PageBundle = {ayahs: res.ayahs, isPartialSeed: res.isPartialSeed};
      if (res.ayahs.length > 0 && !res.isPartialSeed) {
        memoryCacheRef.current.set(pg, bundle);
      }
      return bundle;
    },
    []
  );

  // Load current page(s) + prefetch adjacent pages (page - 1, page + 1, page + 2)
  useEffect(() => {
    let active = true;
    const translationAbort = new AbortController();
    const targets = effectiveSpread
      ? [spread.rightOddPage, spread.leftEvenPage]
      : [pageNumber];

    const missingAny = targets.some((t) => !memoryCacheRef.current.has(t));
    if (missingAny) setLoadingPage(true);

    const run = async () => {
      const loadedPairs = await Promise.all(
        targets.map(async (pg) => [pg, await loadSinglePage(pg)] as const)
      );
      if (!active) return;

      const nextBundles: Record<number, PageBundle> = {};
      const allKeys: string[] = [];
      for (const [pg, bundle] of loadedPairs) {
        nextBundles[pg] = bundle;
        for (const a of bundle.ayahs) allKeys.push(a.ayahKey);
      }
      setBundles((prev) => ({...prev, ...nextBundles}));
      setLoadingPage(false);
      onLoadedAyahKeys(allKeys);

      // Load translations for Fluid Reflow if toggled on
      if (typography.showTranslation && readingMode === 'verse') {
        const allAyahs = loadedPairs.flatMap(([, b]) => b.ayahs);
        const entries = await Promise.all(
          allAyahs.map(async (a) => {
            const tr = await tafsirRepository.getEntry(a.ayahKey, 'sahih-en', {
              allowNetwork: true,
              signal: translationAbort.signal,
            });
            return [a.ayahKey, tr?.text ?? ''] as const;
          })
        );
        if (!active || translationAbort.signal.aborted) return;
        const map: Record<string, string> = {};
        for (const [k, v] of entries) {
          if (v) map[k] = v;
        }
        setTranslations((prev) => ({...prev, ...map}));
      }

      // Quietly read adjacent pages (page - 1, page + 1, page + 2) from IDB immediately for instant 3-page turn deck
      const neighborPages = (
        effectiveSpread
          ? [
              spread.rightOddPage - 2,
              spread.rightOddPage - 1,
              spread.leftEvenPage + 1,
              spread.leftEvenPage + 2,
            ]
          : [pageNumber - 1, pageNumber + 1, pageNumber + 2]
      ).filter((p) => p >= 1 && p <= 604 && !memoryCacheRef.current.has(p));

      if (neighborPages.length > 0) {
        void Promise.all(
          neighborPages.map(async (pg) => {
            const res = await quranRepository.getPage(pg, undefined, {allowNetwork: false});
            if (res.ayahs.length > 0 && !res.isPartialSeed) {
              const bundle: PageBundle = {ayahs: res.ayahs, isPartialSeed: false};
              memoryCacheRef.current.set(pg, bundle);
              return [pg, bundle] as const;
            }
            return null;
          })
        ).then((loaded) => {
          if (!active) return;
          const extras: Record<number, PageBundle> = {};
          for (const entry of loaded) {
            if (entry) extras[entry[0]] = entry[1];
          }
          if (Object.keys(extras).length > 0) {
            setBundles((prev) => ({...prev, ...extras}));
          }
        });
      }
    };

    void run();
    return () => {
      active = false;
      translationAbort.abort();
    };
  }, [
    pageNumber,
    effectiveSpread,
    spread.rightOddPage,
    spread.leftEvenPage,
    readingMode,
    typography.showTranslation,
    loadSinglePage,
    onLoadedAyahKeys,
  ]);

  // Silent low-priority background prefetch (requestIdleCallback + setTimeout fallback)
  // Caches P-1, P+1, P+2, and remaining pages of the current Surah while online
  useEffect(() => {
    const abortCtrl = new AbortController();
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let idleId: number | null = null;

    const runPrefetch = () => {
      if (abortCtrl.signal.aborted) return;
      if (!networkMonitor.getSnapshot().isOnline) return;
      const meta = getPageMeta(pageNumber);
      const surahPages = getPagesForSurah(meta.primarySurahNumber);
      const targets = [
        pageNumber + 1,
        pageNumber - 1,
        pageNumber + 2,
        ...surahPages.filter((p) => p !== pageNumber),
      ].filter((p) => p >= 1 && p <= 604 && !memoryCacheRef.current.has(p));

      if (targets.length === 0) return;
      void quranRepository.cachePagesBatch(targets, undefined, {
        signal: abortCtrl.signal,
      });
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: {timeout: number}) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      idleId = win.requestIdleCallback(runPrefetch, {timeout: 2200});
    } else {
      timerId = setTimeout(runPrefetch, 1200);
    }

    return () => {
      abortCtrl.abort();
      if (idleId !== null && typeof win.cancelIdleCallback === 'function') {
        win.cancelIdleCallback(idleId);
      }
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [pageNumber]);

  const handleImperativeGoToPage = useCallback(
    (targetPage: number, options: {animated: boolean; programmatic: boolean}) => {
      const clamped = clampMushafPage(targetPage);
      if (options.animated && readingMode === 'page' && turnDeckRef.current) {
        const expectedNext = effectiveSpread ? spread.leftEvenPage + 1 : pageNumber + stepSize;
        const expectedPrev = effectiveSpread ? spread.rightOddPage - 2 : pageNumber - stepSize;
        if (clamped === expectedNext) {
          turnDeckRef.current.turnTo('next', {animated: true});
          return;
        }
        if (clamped === expectedPrev) {
          turnDeckRef.current.turnTo('prev', {animated: true});
          return;
        }
      }
      onNavigatePage(clamped, null, {
        replace: true,
        preserveSelection: true,
        skipLastRead: true,
      });
    },
    [pageNumber, readingMode, effectiveSpread, spread.leftEvenPage, spread.rightOddPage, stepSize, onNavigatePage]
  );

  const handleSyncStudySheetAyah = useCallback(
    (ayahKey: string) => {
      onSelectAyah(ayahKey, true);
    },
    [onSelectAyah]
  );

  const {
    isFollowingPlayback,
    isOffPlaybackPage,
    notifyManualPageChange,
    returnToPlayback,
    reEngageFollow,
  } = usePlaybackSync({
    playback,
    isActivePlayback,
    autoTurnPage,
    readingMode,
    currentPage: pageNumber,
    effectiveSpread,
    inspectorOpen,
    followAudioInSheet,
    selectedAyahKey,
    onImperativeGoToPage: handleImperativeGoToPage,
    onSyncStudySheetAyah: handleSyncStudySheetAyah,
  });

  const commitNext = useCallback(() => {
    if (pageNumber >= 604) return;
    const next = clampMushafPage(
      effectiveSpread ? spread.leftEvenPage + 1 : pageNumber + stepSize
    );
    pendingManualPageRef.current = next;
    notifyManualPageChange(next);
    onNavigatePage(next, null, {skipLastRead: true});
  }, [pageNumber, effectiveSpread, spread.leftEvenPage, stepSize, onNavigatePage, notifyManualPageChange]);

  const commitPrev = useCallback(() => {
    if (pageNumber <= 1) return;
    const prev = clampMushafPage(
      effectiveSpread ? spread.rightOddPage - 2 : pageNumber - stepSize
    );
    pendingManualPageRef.current = prev;
    notifyManualPageChange(prev);
    onNavigatePage(prev, null, {skipLastRead: true});
  }, [pageNumber, effectiveSpread, spread.rightOddPage, stepSize, onNavigatePage, notifyManualPageChange]);

  const goNext = useCallback(() => {
    if (pageNumber >= 604) return;
    if (readingMode === 'page' && turnDeckRef.current) {
      turnDeckRef.current.turnTo('next', {animated: true});
    } else {
      commitNext();
    }
  }, [pageNumber, readingMode, commitNext]);

  const goPrev = useCallback(() => {
    if (pageNumber <= 1) return;
    if (readingMode === 'page' && turnDeckRef.current) {
      turnDeckRef.current.turnTo('prev', {animated: true});
    } else {
      commitPrev();
    }
  }, [pageNumber, readingMode, commitPrev]);

  const visibleAyahs: AyahRecord[] = effectiveSpread
    ? [
        ...(bundles[spread.rightOddPage]?.ayahs ?? []),
        ...(bundles[spread.leftEvenPage]?.ayahs ?? []),
      ]
    : (bundles[pageNumber]?.ayahs ?? []);
  const visibleOrderedKeys = visibleAyahs.map((a) => a.ayahKey);

  // Inform audio engine of current page boundaries for "نهاية الصفحة" sleep timer
  useEffect(() => {
    audioEngine.setPageAyahBoundary(visibleOrderedKeys);
  }, [visibleOrderedKeys.join('|')]);

  // Persist lastRead for manual page turns once the page's ayahs are loaded
  useEffect(() => {
    const pendingPage = pendingManualPageRef.current;
    if (pendingPage === null || pendingPage !== pageNumber) return;
    const firstAyah = visibleAyahs.find((a) => a.pageNumber === pageNumber) ?? visibleAyahs[0];
    if (!firstAyah || !onRecordLastRead) return;
    pendingManualPageRef.current = null;
    onRecordLastRead({
      surahNumber: firstAyah.surahNumber,
      ayahNumber: firstAyah.ayahNumber,
      pageNumber,
      mode: readingMode === 'verse' ? 'fluid' : 'page',
    });
  }, [pageNumber, visibleAyahs, readingMode, onRecordLastRead]);

  // Persist lastRead on audio ayah advance ONLY while following playback
  useEffect(() => {
    if (
      !isActivePlayback ||
      !isFollowingPlayback ||
      !autoTurnPage ||
      !playback?.isAyahSynced ||
      !onRecordLastRead
    ) {
      return;
    }
    if (lastAudioSavedKeyRef.current === playback.ayahKey) return;
    lastAudioSavedKeyRef.current = playback.ayahKey;
    onRecordLastRead({
      surahNumber: playback.surah,
      ayahNumber: playback.ayah,
      pageNumber: playback.page,
      mode: readingMode === 'verse' ? 'fluid' : 'page',
    });
  }, [isActivePlayback, isFollowingPlayback, autoTurnPage, playback, readingMode, onRecordLastRead]);

  // Smooth scroll to resumed or jumped ayah in BOTH Fluid and Page modes and clear 900ms brass highlight
  useEffect(() => {
    if (!effectivePulseKey) return;
    if (!loadingPage) {
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(`[data-ayah-key="${effectivePulseKey}"]`);
        if (el) {
          el.scrollIntoView({behavior: 'smooth', block: 'center'});
        }
      });
    }
    const timer = window.setTimeout(() => {
      if (localPulseAyahKey) setLocalPulseAyahKey(null);
      else onClearResumePulse?.();
    }, 1050);
    return () => window.clearTimeout(timer);
  }, [effectivePulseKey, localPulseAyahKey, resumePulseNonce, readingMode, loadingPage, onClearResumePulse]);

  // Canonical Quick Navigation Controller — single path for ALL quick-jump entry points
  const jumpToTarget = useCallback(
    (target: QuickJumpTarget) => {
      const clampedPage = clampMushafPage(target.pageNumber);
      const navPage = effectiveSpread ? getSpreadPages(clampedPage).rightOddPage : clampedPage;
      const resolvedKey = target.ayahKey ?? getFirstAyahKeyOnPage(clampedPage);
      const [sStr, aStr] = resolvedKey.split(':');
      const sNum = Number(sStr) || 1;
      const aNum = Number(aStr) || 1;

      // 1. Close sheet state cleanly WITHOUT calling history.back() (avoids racing with pushState!)
      setQuickJumpOpen(false);

      // 2. Abort any active drag/flip animation immediately
      turnDeckRef.current?.cancelActiveTurn();

      // 3. Disengage playback auto-follow so audio never snaps the user back
      notifyManualPageChange(navPage);

      // 4. Persist lastRead immediately (works even when the target page is uncached offline!)
      pendingManualPageRef.current = null;
      onRecordLastRead?.({
        surahNumber: sNum,
        ayahNumber: aNum,
        pageNumber: clampedPage,
        mode: readingMode === 'verse' ? 'fluid' : 'page',
        immediate: true,
      });

      // 5. Trigger calm 900ms brass pulse highlight on the destination ayah
      if (localPulseTimerRef.current !== null) {
        window.clearTimeout(localPulseTimerRef.current);
      }
      setLocalPulseAyahKey(target.ayahKey ? resolvedKey : null);
      if (target.ayahKey) {
        localPulseTimerRef.current = window.setTimeout(() => {
          setLocalPulseAyahKey(null);
          localPulseTimerRef.current = null;
        }, 1050);
      }

      // 6. Update URL + store cleanly (preserveSelection: false clears stale pill, never opens Study Sheet unexpectedly)
      // If we're currently sitting on a quickJump overlay history entry, replace that entry instead of stacking dead history!
      const state = typeof window !== 'undefined' ? (window.history.state as {midadOverlay?: string} | null) : null;
      const shouldReplace = state?.midadOverlay === 'quickJump';
      onNavigatePage(clampedPage, null, {
        replace: shouldReplace,
        preserveSelection: false,
        skipLastRead: true,
      });
      if (target.ayahKey) {
        navigateToRoute(
          {view: 'reader', surah: sNum, ayah: aNum, page: clampedPage},
          true
        );
      }
    },
    [effectiveSpread, notifyManualPageChange, onRecordLastRead, readingMode, onNavigatePage]
  );

  const handleAyahTap = useCallback(
    (key: string, rect?: AnchorRect) => {
      if (isDraggingPageRef.current) return;
      if (rangeMode && selectedAyahKey) {
        if (rect) setAnchorRect(rect);
        const range = buildContiguousRange(selectedAyahKey, key, visibleOrderedKeys);
        setRangeKeys(range.length > 0 ? range : [key]);
        setRangeMode(false);
        return;
      }
      // Case 2: tapping the currently selected ayah again deselects it & hides the pill (never toggles Focus Mode)
      if (selectedAyahKey === key) {
        setRangeMode(false);
        setRangeKeys([]);
        setAnchorRect(null);
        onSelectAyah(null, false);
        return;
      }
      // Cases 1 & 3: unselected ayah A or switching smoothly to ayah B (works identically in Focus Mode ON/OFF)
      if (rect) setAnchorRect(rect);
      setRangeKeys([key]);
      onSelectAyah(key, inspectorOpen);
    },
    [rangeMode, selectedAyahKey, visibleOrderedKeys, inspectorOpen, onSelectAyah]
  );

  const handleRevealToken = useCallback((ayahKey: string, tokenIndex: number) => {
    const tokenKey = `${ayahKey}:${tokenIndex}`;
    setRevealedTokens((prev) => {
      if (prev.has(tokenKey)) return prev;
      const next = new Set(prev);
      next.add(tokenKey);
      return next;
    });
    void hifzRepository.recordPeek(ayahKey);
  }, []);

  const handleChangeMaskMode = useCallback((mode: PeekMaskMode) => {
    setMaskMode(mode);
    setRevealedTokens(new Set());
  }, []);

  const handleResetRevealed = useCallback(() => {
    setRevealedTokens(new Set());
  }, []);

  // Update anchor rect when keyboard stepping changes selectedAyahKey
  useEffect(() => {
    if (!selectedAyahKey) {
      setAnchorRect(null);
      return;
    }
    const el = document.querySelector<HTMLElement>(`[data-ayah-key="${selectedAyahKey}"]`);
    if (el) {
      const r = el.getBoundingClientRect();
      setAnchorRect({
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        width: r.width,
        height: r.height,
      });
    }
  }, [selectedAyahKey, pageNumber]);

  // Delicate keyboard navigation:
  // ArrowLeft/Right = RTL page flip, Space = play/pause, T = toggle study sheet,
  // ArrowDown/Up = step ayah inside open sheet, Escape = dismiss
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'Escape' && readingOptionsOpen) {
        closeOverlay('readingOptions', setReadingOptionsOpen);
        return;
      }
      if (e.key === 'Escape' && (mutashabihatAyahKey || hifzSheetOpen)) {
        if (mutashabihatAyahKey) {
          setMutashabihatAyahKey(null);
          popOverlayHistoryIfActive('mutashabihat');
        } else {
          closeOverlay('hifzSheet', setHifzSheetOpen);
        }
        return;
      }
      if (
        quickJumpOpen ||
        readingOptionsOpen ||
        tajweedOpen ||
        shareOpen ||
        hifzSheetOpen ||
        Boolean(mutashabihatAyahKey)
      ) {
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goPrev();
      } else if (e.key === ' ') {
        e.preventDefault();
        const state = audioEngine.getState();
        if (state.currentAyahKey) {
          void audioEngine.togglePlayPause();
        } else if (selectedAyahKey) {
          void audioEngine.playAyah(selectedAyahKey, visibleOrderedKeys.slice(visibleOrderedKeys.indexOf(selectedAyahKey) + 1));
        } else if (visibleOrderedKeys[0]) {
          void audioEngine.playAyah(visibleOrderedKeys[0], visibleOrderedKeys.slice(1));
        }
      } else if (e.key === 't' || e.key === 'T' || e.key === 'ف') {
        e.preventDefault();
        if (!selectedAyahKey && visibleOrderedKeys[0]) {
          setRangeKeys([visibleOrderedKeys[0]]);
          onSelectAyah(visibleOrderedKeys[0], true, 'tafsir');
        } else {
          onToggleStudySheet();
        }
      } else if (inspectorOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        const dir: -1 | 1 = e.key === 'ArrowDown' ? 1 : -1;
        const baseKey = selectedAyahKey ?? visibleOrderedKeys[0];
        if (!baseKey) return;
        const nextKey = stepAyahKey(baseKey, dir, visibleOrderedKeys);
        if (nextKey) {
          setRangeKeys([nextKey]);
          onSelectAyah(nextKey, true);
        }
      } else if (e.key === 'Escape') {
        if (rangeMode) {
          setRangeMode(false);
        } else if (inspectorOpen) {
          onToggleStudySheet();
        } else if (selectedAyahKey) {
          setRangeKeys([]);
          onSelectAyah(null, false);
        } else if (focusMode) {
          onSetFocusMode(false);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    goNext,
    goPrev,
    focusMode,
    quickJumpOpen,
    tajweedOpen,
    shareOpen,
    hifzSheetOpen,
    mutashabihatAyahKey,
    rangeMode,
    inspectorOpen,
    selectedAyahKey,
    visibleOrderedKeys,
    onSelectAyah,
    onToggleStudySheet,
    onSetFocusMode,
  ]);

  const handleRequestFullPage = useCallback(
    async (pg: number) => {
      setRetryingPage(true);
      networkMonitor.clearFailureOptimistically();
      const bundle = await loadSinglePage(pg, {requireComplete: true});
      setBundles((prev) => ({...prev, [pg]: bundle}));
      setRetryingPage(false);
      if (bundle.ayahs.length > 0) {
        onLoadedAyahKeys(bundle.ayahs.map((a) => a.ayahKey));
      }
    },
    [loadSinglePage, onLoadedAyahKeys]
  );

  const handleJumpNearestCached = useCallback(
    async (fromPage: number) => {
      const nearest = await quranRepository.findNearestCachedPage(fromPage);
      if (nearest !== null) {
        pendingManualPageRef.current = nearest;
        notifyManualPageChange(nearest);
        onNavigatePage(nearest, null, {skipLastRead: true});
      }
    },
    [notifyManualPageChange, onNavigatePage]
  );

  // Auto-retry silently the instant the browser `online` event fires on an uncached page
  useEffect(() => {
    return networkMonitor.onReconnect(() => {
      const current = bundles[pageNumber];
      if (!current || current.ayahs.length === 0 || current.isPartialSeed) {
        void handleRequestFullPage(pageNumber);
      }
    });
  }, [bundles, pageNumber, handleRequestFullPage]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isDraggingPageRef.current) return;
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, select, textarea, [role="dialog"], [role="toolbar"]')) {
      return;
    }
    // Case 4: tap blank space while an ayah is selected -> deselect & hide pill FIRST (do NOT toggle Focus Mode)
    if (selectedAyahKey !== null) {
      setRangeMode(false);
      setRangeKeys([]);
      setAnchorRect(null);
      onSelectAyah(null, false);
      return;
    }
    // Optional gentle edge-tap zones (left edge = next, right edge = prev in RTL)
    if (edgeTapNavigation && readingMode === 'page' && !focusMode) {
      const rect = e.currentTarget.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / rect.width;
      if (relX < 0.14) {
        goNext();
        return;
      }
      if (relX > 0.86) {
        goPrev();
        return;
      }
    }
    // Case 5: tap blank space when no ayah is selected -> toggle Focus Mode ("خلوة القراءة")
    onToggleFocusMode();
  };

  const progressPct = Math.min(100, (pageNumber / 604) * 100);
  const currentBundle = bundles[pageNumber] ?? {ayahs: [], isPartialSeed: false};
  const rightBundle = bundles[spread.rightOddPage] ?? {ayahs: [], isPartialSeed: false};
  const leftBundle = bundles[spread.leftEvenPage] ?? {ayahs: [], isPartialSeed: false};

  const anyReaderOverlayOpen =
    readingOptionsOpen ||
    quickJumpOpen ||
    tajweedOpen ||
    hifzSheetOpen ||
    shareOpen ||
    Boolean(mutashabihatAyahKey) ||
    audioSanctuaryOpen;

  // Publish live reading progress percentage to global <BottomChromeStack />
  useEffect(() => {
    onReaderProgressChange?.(progressPct);
  }, [progressPct, onReaderProgressChange]);

  useEffect(() => {
    return () => {
      onReaderProgressChange?.(null);
      onReturnToPlaybackChange?.(null);
    };
  }, [onReaderProgressChange, onReturnToPlaybackChange]);

  // Publish Return-to-Playback pill payload to global <BottomChromeStack />
  const returnToPlaybackRef = useRef(returnToPlayback);
  returnToPlaybackRef.current = returnToPlayback;
  const onReturnToPlaybackChangeRef = useRef(onReturnToPlaybackChange);
  onReturnToPlaybackChangeRef.current = onReturnToPlaybackChange;

  const offPageAyahKey = isOffPlaybackPage && playback?.isAyahSynced ? playback.ayahKey : null;
  const offPageNumber = isOffPlaybackPage && playback?.isAyahSynced ? playback.page : null;

  useEffect(() => {
    const notify = onReturnToPlaybackChangeRef.current;
    if (!notify) return;
    if (!offPageAyahKey || offPageNumber === null) {
      notify(null);
      return;
    }
    notify({
      ayahKey: offPageAyahKey,
      pageNumber: offPageNumber,
      label: formatReturnToPlaybackLabel(offPageNumber, typography.useArabicIndicNumerals),
      onJump: () => returnToPlaybackRef.current(),
    });
  }, [offPageAyahKey, offPageNumber, typography.useArabicIndicNumerals]);

  const handleOpenPageVoiceEcho = useMemo(() => {
    if (!onOpenVoiceEcho) return undefined;
    return () => {
      const targetKey = selectedAyahKey ?? visibleOrderedKeys[0] ?? currentBundle.ayahs[0]?.ayahKey;
      if (targetKey) {
        const [sStr, aStr] = targetKey.split(':');
        const s = Number(sStr);
        const a = Number(aStr);
        if (s && a) {
          onOpenVoiceEcho(s, a);
          return;
        }
      }
      const pMeta = getPageMeta(pageNumber);
      onOpenVoiceEcho(pMeta.primarySurahNumber, 1);
    };
  }, [onOpenVoiceEcho, selectedAyahKey, visibleOrderedKeys, currentBundle.ayahs, pageNumber]);

  return (
    <div
      className={`mx-auto px-4 md:px-8 transition-all duration-[260ms] ${
        effectiveSpread ? 'max-w-[1380px]' : readingMode === 'verse' ? 'max-w-3xl' : 'max-w-4xl'
      } ${focusMode ? 'pt-6 md:pt-8 pb-12' : 'pt-5 md:pt-8 pb-bottom-stack'}`}
    >
      {/* Calm Reader top bar (fades cleanly in 260ms during Focus Mode) */}
      <ReaderToolbar
        pageNumber={pageNumber}
        activeRiwayah={activeRiwayah}
        useArabicIndic={typography.useArabicIndicNumerals}
        focusMode={focusMode}
        onChangeRiwayah={onChangeRiwayah}
        onOpenQuickJump={() => openOverlay('quickJump', setQuickJumpOpen)}
        onOpenSearch={onOpenSearch}
        onOpenReadingOptions={() => openOverlay('readingOptions', setReadingOptionsOpen)}
        onOpenVoiceEcho={handleOpenPageVoiceEcho}
        onToggleFocusMode={onToggleFocusMode}
      />

      {/* Gentle non-blocking 3-chip tip strip shown ONLY on first visit */}
      {!focusMode && <FirstVisitOrientation />}

      {/* Main interactive Mushaf reading surface */}
      <div
        onClick={handleCanvasClick}
        className="mt-2 select-text"
      >
        {readingMode === 'verse' ? (
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`verse-${pageNumber}`}
              initial={{opacity: 0}}
              animate={{opacity: 1}}
              exit={{opacity: 0}}
              transition={{duration: 0.2, ease: [0.22, 1, 0.36, 1]}}
            >
              <FluidReflowView
                pageNumber={pageNumber}
                ayahs={currentBundle.ayahs}
                translations={translations}
                loading={loadingPage}
                typography={typography}
                tajweedMode={tajweedMode}
                activeTafsirId={activeTafsirId}
                selectedAyahKey={selectedAyahKey}
                selectedKeys={rangeKeys}
                resumePulseAyahKey={effectivePulseKey}
                activeRecitingAyahKey={activeRecitingAyahKey}
                maskMode={maskMode}
                maskStyle={maskStyle}
                revealedTokens={revealedTokens}
                onRevealToken={handleRevealToken}
                onOpenMutashabihat={setMutashabihatAyahKey}
                onSelectAyah={handleAyahTap}
                onChangeQuranScale={onChangeQuranScale}
              />
            </motion.div>
          </AnimatePresence>
        ) : (
          <MushafPageTurnDeck
            ref={turnDeckRef}
            currentKey={
              effectiveSpread ? `spread-${spread.rightOddPage}` : `page-${pageNumber}`
            }
            canGoNext={effectiveSpread ? spread.leftEvenPage < 604 : pageNumber < 604}
            canGoPrev={effectiveSpread ? spread.rightOddPage > 1 : pageNumber > 1}
            isSpread={effectiveSpread}
            swipeDirection={swipeDirection}
            disabled={anyReaderOverlayOpen}
            onDragStateChange={(dragging) => {
              isDraggingPageRef.current = dragging;
            }}
            onCommitNext={commitNext}
            onCommitPrev={commitPrev}
            renderCurrent={() =>
              effectiveSpread ? (
                <div className="grid grid-cols-2 gap-0">
                  <MushafPageSheet
                    pageNumber={spread.rightOddPage}
                    ayahs={rightBundle.ayahs}
                    loading={loadingPage && rightBundle.ayahs.length === 0}
                    isPartialSeed={rightBundle.isPartialSeed}
                    typography={typography}
                    tajweedMode={tajweedMode}
                    selectedAyahKey={selectedAyahKey}
                    selectedKeys={rangeKeys}
                    resumePulseAyahKey={effectivePulseKey}
                    activeRecitingAyahKey={activeRecitingAyahKey}
                    spreadSide="right"
                    maskMode={maskMode}
                    maskStyle={maskStyle}
                    revealedTokens={revealedTokens}
                    retrying={retryingPage}
                    onRevealToken={handleRevealToken}
                    onOpenMutashabihat={setMutashabihatAyahKey}
                    onSelectAyah={handleAyahTap}
                    onRequestFullPage={(pg) => void handleRequestFullPage(pg)}
                    onJumpNearestCached={(pg) => void handleJumpNearestCached(pg)}
                  />
                  <MushafPageSheet
                    pageNumber={spread.leftEvenPage}
                    ayahs={leftBundle.ayahs}
                    loading={loadingPage && leftBundle.ayahs.length === 0}
                    isPartialSeed={leftBundle.isPartialSeed}
                    typography={typography}
                    tajweedMode={tajweedMode}
                    selectedAyahKey={selectedAyahKey}
                    selectedKeys={rangeKeys}
                    resumePulseAyahKey={effectivePulseKey}
                    activeRecitingAyahKey={activeRecitingAyahKey}
                    spreadSide="left"
                    maskMode={maskMode}
                    maskStyle={maskStyle}
                    revealedTokens={revealedTokens}
                    retrying={retryingPage}
                    onRevealToken={handleRevealToken}
                    onOpenMutashabihat={setMutashabihatAyahKey}
                    onSelectAyah={handleAyahTap}
                    onRequestFullPage={(pg) => void handleRequestFullPage(pg)}
                    onJumpNearestCached={(pg) => void handleJumpNearestCached(pg)}
                  />
                </div>
              ) : (
                <MushafPageSheet
                  pageNumber={pageNumber}
                  ayahs={currentBundle.ayahs}
                  loading={loadingPage && currentBundle.ayahs.length === 0}
                  isPartialSeed={currentBundle.isPartialSeed}
                  typography={typography}
                  tajweedMode={tajweedMode}
                  selectedAyahKey={selectedAyahKey}
                  selectedKeys={rangeKeys}
                  resumePulseAyahKey={effectivePulseKey}
                  activeRecitingAyahKey={activeRecitingAyahKey}
                  spreadSide="single"
                  maskMode={maskMode}
                  maskStyle={maskStyle}
                  revealedTokens={revealedTokens}
                  retrying={retryingPage}
                  onRevealToken={handleRevealToken}
                  onOpenMutashabihat={setMutashabihatAyahKey}
                  onSelectAyah={handleAyahTap}
                  onRequestFullPage={(pg) => void handleRequestFullPage(pg)}
                  onJumpNearestCached={(pg) => void handleJumpNearestCached(pg)}
                />
              )
            }
            renderNext={() => {
              if (effectiveSpread) {
                const nextRight = spread.leftEvenPage + 1;
                if (nextRight > 604) return null;
                const nextLeft = Math.min(604, nextRight + 1);
                const nrB = bundles[nextRight] ?? {ayahs: [], isPartialSeed: false};
                const nlB = bundles[nextLeft] ?? {ayahs: [], isPartialSeed: false};
                return (
                  <div className="grid grid-cols-2 gap-0">
                    <MushafPageSheet
                      pageNumber={nextRight}
                      ayahs={nrB.ayahs}
                      loading={nrB.ayahs.length === 0}
                      isPartialSeed={nrB.isPartialSeed}
                      typography={typography}
                      tajweedMode={tajweedMode}
                      selectedAyahKey={null}
                      activeRecitingAyahKey={null}
                      spreadSide="right"
                      isNeighborPreview
                      onSelectAyah={() => {}}
                      onRequestFullPage={() => {}}
                    />
                    <MushafPageSheet
                      pageNumber={nextLeft}
                      ayahs={nlB.ayahs}
                      loading={nlB.ayahs.length === 0}
                      isPartialSeed={nlB.isPartialSeed}
                      typography={typography}
                      tajweedMode={tajweedMode}
                      selectedAyahKey={null}
                      activeRecitingAyahKey={null}
                      spreadSide="left"
                      isNeighborPreview
                      onSelectAyah={() => {}}
                      onRequestFullPage={() => {}}
                    />
                  </div>
                );
              }
              const nextPg = pageNumber + 1;
              if (nextPg > 604) return null;
              const nB = bundles[nextPg] ?? {ayahs: [], isPartialSeed: false};
              return (
                <MushafPageSheet
                  pageNumber={nextPg}
                  ayahs={nB.ayahs}
                  loading={nB.ayahs.length === 0}
                  isPartialSeed={nB.isPartialSeed}
                  typography={typography}
                  tajweedMode={tajweedMode}
                  selectedAyahKey={null}
                  activeRecitingAyahKey={null}
                  spreadSide="single"
                  isNeighborPreview
                  onSelectAyah={() => {}}
                  onRequestFullPage={() => {}}
                />
              );
            }}
            renderPrev={() => {
              if (effectiveSpread) {
                const prevLeft = spread.rightOddPage - 1;
                if (prevLeft < 1) return null;
                const prevRight = Math.max(1, prevLeft - 1);
                const prB = bundles[prevRight] ?? {ayahs: [], isPartialSeed: false};
                const plB = bundles[prevLeft] ?? {ayahs: [], isPartialSeed: false};
                return (
                  <div className="grid grid-cols-2 gap-0">
                    <MushafPageSheet
                      pageNumber={prevRight}
                      ayahs={prB.ayahs}
                      loading={prB.ayahs.length === 0}
                      isPartialSeed={prB.isPartialSeed}
                      typography={typography}
                      tajweedMode={tajweedMode}
                      selectedAyahKey={null}
                      activeRecitingAyahKey={null}
                      spreadSide="right"
                      isNeighborPreview
                      onSelectAyah={() => {}}
                      onRequestFullPage={() => {}}
                    />
                    <MushafPageSheet
                      pageNumber={prevLeft}
                      ayahs={plB.ayahs}
                      loading={plB.ayahs.length === 0}
                      isPartialSeed={plB.isPartialSeed}
                      typography={typography}
                      tajweedMode={tajweedMode}
                      selectedAyahKey={null}
                      activeRecitingAyahKey={null}
                      spreadSide="left"
                      isNeighborPreview
                      onSelectAyah={() => {}}
                      onRequestFullPage={() => {}}
                    />
                  </div>
                );
              }
              const prevPg = pageNumber - 1;
              if (prevPg < 1) return null;
              const pB = bundles[prevPg] ?? {ayahs: [], isPartialSeed: false};
              return (
                <MushafPageSheet
                  pageNumber={prevPg}
                  ayahs={pB.ayahs}
                  loading={pB.ayahs.length === 0}
                  isPartialSeed={pB.isPartialSeed}
                  typography={typography}
                  tajweedMode={tajweedMode}
                  selectedAyahKey={null}
                  activeRecitingAyahKey={null}
                  spreadSide="single"
                  isNeighborPreview
                  onSelectAyah={() => {}}
                  onRequestFullPage={() => {}}
                />
              );
            }}
          />
        )}
      </div>

      {/* Authentic RTL Pagination Bar & Quick Scrubber Trigger */}
      <nav
        aria-label="التنقل بين صفحات المصحف"
        className={`mt-6 flex items-center justify-between gap-4 transition-opacity duration-[260ms] ${
          focusMode ? 'opacity-0 pointer-events-none' : 'opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={goPrev}
          disabled={pageNumber <= 1}
          className="inline-flex items-center gap-2 px-4 min-h-[46px] text-xs font-medium rounded-md border border-hairline bg-sheet text-ink hover:bg-[var(--midad-hover)] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <ChevronRight size={15} strokeWidth={1.4} />
          <span>الصفحة السابقة</span>
        </button>

        <button
          type="button"
          onClick={() => openOverlay('quickJump', setQuickJumpOpen)}
          className="hidden sm:inline-flex items-center gap-2 px-3 min-h-[40px] text-xs text-ink-muted hover:text-ink transition-colors cursor-pointer"
        >
          <SlidersHorizontal size={13} strokeWidth={1.4} />
          <span>{formatScrubberPreview(pageNumber, typography.useArabicIndicNumerals)}</span>
        </button>

        <button
          type="button"
          onClick={goNext}
          disabled={pageNumber >= 604}
          className="inline-flex items-center gap-2 px-4 min-h-[46px] text-xs font-medium rounded-md border border-hairline bg-sheet text-ink hover:bg-[var(--midad-hover)] disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <span>الصفحة التالية</span>
          <ChevronLeft size={15} strokeWidth={1.4} />
        </button>
      </nav>

      {/* Drawers, Floating Contextual Pill Dock (OUTSIDE faded Focus Mode containers!) & Share Card Studio */}
      {selectedAyahKey && !shareOpen && (
        <FloatingAyahDock
          selectedKeys={rangeKeys.length > 0 ? rangeKeys : [selectedAyahKey]}
          primaryAyah={
            visibleAyahs.find((a) => a.ayahKey === selectedAyahKey) ?? null
          }
          anchorRect={anchorRect}
          rangeMode={rangeMode}
          isPlayingRange={isPlayingRange}
          studySheetOpen={inspectorOpen}
          hiddenForOverlay={anyReaderOverlayOpen}
          onListen={() => {
            reEngageFollow();
            const keys = rangeKeys.length > 1 ? rangeKeys : visibleOrderedKeys.slice(visibleOrderedKeys.indexOf(selectedAyahKey));
            if (keys.length === 0) return;
            const activeRec = audioRepository.getReciter(audioEngine.getState().reciterId);
            if (!activeRec.supportsAyahGapless) {
              setSurahFallback({open: true, reason: 'ayah', keys});
              return;
            }
            const [first, ...rest] = keys;
            void audioEngine.playAyah(first, rest);
          }}
          onOpenStudyTab={(tab) => onSelectAyah(selectedAyahKey, true, tab)}
          onStartLoop={(loops) => {
            reEngageFollow();
            const keys = rangeKeys.length > 0 ? rangeKeys : [selectedAyahKey];
            const activeRec = audioRepository.getReciter(audioEngine.getState().reciterId);
            if (!activeRec.supportsAyahGapless) {
              setSurahFallback({open: true, reason: 'hifz', keys, loops});
              return;
            }
            void audioEngine.playRange(keys, loops);
          }}
          onStopLoop={() => audioEngine.stopRangeLoop()}
          onOpenHifzSheet={() => {
            const activeRec = audioRepository.getReciter(audioEngine.getState().reciterId);
            if (!activeRec.supportsAyahGapless) {
              setSurahFallback({
                open: true,
                reason: 'hifz',
                keys: rangeKeys.length > 0 ? rangeKeys : [selectedAyahKey],
              });
              return;
            }
            openOverlay('hifzSheet', setHifzSheetOpen);
          }}
          onOpenVoiceEcho={
            onOpenVoiceEcho
              ? () => {
                  const [sStr, aStr] = selectedAyahKey.split(':');
                  const s = Number(sStr);
                  const a = Number(aStr);
                  if (s && a) onOpenVoiceEcho(s, a);
                }
              : undefined
          }
          onToggleRangeMode={() => setRangeMode((r) => !r)}
          onOpenShare={() => openOverlay('shareCard', setShareOpen)}
          onDismiss={() => {
            setRangeMode(false);
            setRangeKeys([]);
            onSelectAyah(null, false);
          }}
        />
      )}

      {hifzSession && <HifzActiveChip hifz={hifzSession} />}

      {rangeMode && (
        <div
          style={{
            top: hifzSession?.active
              ? 'calc(var(--header-h, 0px) + 58px)'
              : 'calc(var(--header-h, 0px) + 12px)',
          }}
          className="fixed inset-x-0 z-layer-ayah-pill pointer-events-none flex justify-center px-4"
        >
          <div
            role="status"
            className="pointer-events-auto px-4 py-1.5 rounded-full bg-sheet border border-[var(--midad-accent)] text-xs text-accent shadow-lg"
          >
            انقر على آخر آية لإكمال تحديد النطاق
          </div>
        </div>
      )}

      <ShareCardModal
        open={shareOpen}
        ayahs={visibleAyahs.filter((a) =>
          (rangeKeys.length > 0 ? rangeKeys : selectedAyahKey ? [selectedAyahKey] : []).includes(a.ayahKey)
        )}
        activeTafsirId={activeTafsirId}
        defaultTheme={activeTheme}
        onClose={() => closeOverlay('shareCard', setShareOpen)}
      />

      <QuickJumpDrawer
        open={quickJumpOpen}
        currentPage={pageNumber}
        useArabicIndic={typography.useArabicIndicNumerals}
        onJump={jumpToTarget}
        onClose={() => closeOverlay('quickJump', setQuickJumpOpen)}
      />

      <ReadingOptionsSheet
        open={readingOptionsOpen}
        readingMode={readingMode}
        twoPageSpread={twoPageSpread}
        tajweedMode={tajweedMode}
        activeRiwayah={activeRiwayah}
        activeTheme={activeTheme}
        quranFontScale={typography.quranFontScale}
        keepScreenAwake={keepScreenAwake}
        autoTurnPage={autoTurnPage}
        swipeDirection={swipeDirection}
        onChangeReadingMode={onChangeReadingMode}
        onToggleSpread={onToggleSpread}
        onChangeTajweedMode={onChangeTajweedMode}
        onChangeRiwayah={onChangeRiwayah}
        onChangeTheme={onChangeTheme}
        onChangeQuranScale={onChangeQuranScale}
        onToggleKeepScreenAwake={onToggleKeepScreenAwake}
        onToggleAutoTurnPage={() => onToggleAutoTurnPage?.()}
        onChangeSwipeDirection={onChangeSwipeDirection}
        onOpenHifz={() => openOverlay('hifzSheet', setHifzSheetOpen)}
        onOpenVoiceEcho={handleOpenPageVoiceEcho}
        onOpenBlankReveal={onOpenBlankReveal ? () => onOpenBlankReveal(pageNumber) : undefined}
        onOpenTajweedLegend={() => openOverlay('tajweedLegend', setTajweedOpen)}
        onClose={() => closeOverlay('readingOptions', setReadingOptionsOpen)}
        currentPage={pageNumber}
        useArabicIndic={typography.useArabicIndicNumerals}
      />

      <TajweedLegendSheet
        open={tajweedOpen}
        mode={tajweedMode}
        onChangeMode={onChangeTajweedMode}
        onClose={() => closeOverlay('tajweedLegend', setTajweedOpen)}
      />

      <HifzControlSheet
        open={hifzSheetOpen}
        pageKeys={visibleOrderedKeys}
        prefilledKeys={
          rangeKeys.length > 0 ? rangeKeys : selectedAyahKey ? [selectedAyahKey] : []
        }
        useArabicIndic={typography.useArabicIndicNumerals}
        maskMode={maskMode}
        maskStyle={maskStyle}
        onChangeMaskMode={handleChangeMaskMode}
        onChangeMaskStyle={setMaskStyle}
        onResetRevealed={handleResetRevealed}
        onClose={() => closeOverlay('hifzSheet', setHifzSheetOpen)}
      />

      <MutashabihatModal
        ayahKey={mutashabihatAyahKey}
        useArabicIndic={typography.useArabicIndicNumerals}
        onJumpToPage={(pg, key) => {
          if (!key) pendingManualPageRef.current = pg;
          notifyManualPageChange(pg);
          onNavigatePage(pg, key, key ? undefined : {skipLastRead: true});
        }}
        onClose={() => {
          setMutashabihatAyahKey(null);
          popOverlayHistoryIfActive('mutashabihat');
        }}
      />

      <SurahOnlyFallbackSheet
        open={surahFallback.open}
        ayahKey={surahFallback.keys[0] ?? selectedAyahKey}
        activeReciter={audioRepository.getReciter(audioEngine.getState().reciterId)}
        reason={surahFallback.reason}
        onPlayFullSurah={() => {
          const firstKey = surahFallback.keys[0] ?? selectedAyahKey;
          if (!firstKey) return;
          const [surahStr] = firstKey.split(':');
          void audioEngine.playAyah(`${Number(surahStr) || 1}:1`, []);
        }}
        onSwitchAndPlaySynced={(reciterId) => {
          audioEngine.setReciter(reciterId);
          const keys = surahFallback.keys;
          if (surahFallback.reason === 'hifz' && surahFallback.loops !== undefined) {
            void audioEngine.playRange(keys, surahFallback.loops);
          } else if (keys.length > 0) {
            const [first, ...rest] = keys;
            void audioEngine.playAyah(first, rest);
          }
          if (surahFallback.reason === 'hifz' && surahFallback.loops === undefined) {
            openOverlay('hifzSheet', setHifzSheetOpen);
          }
        }}
        onClose={() => setSurahFallback((prev) => ({...prev, open: false}))}
      />
    </div>
  );
};
