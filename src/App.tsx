import {Suspense, lazy, useCallback, useEffect, useRef, useState} from 'react';
import {MotionConfig} from 'framer-motion';
import {ensureSeedDatabase} from './db/seed';
import {audioEngine, audioRepository, quranRepository, reciterCatalog} from './services';
import {
  PRAYER_SETTINGS_UPDATED_EVENT,
  getOrFetchPrayerMonth,
  loadPrayerSettings,
} from './services/prayerService';
import {resolveLocationInTimezoneNow} from './services/prayerLocationService';
import {
  loadPrayerNotificationSettings,
  reconcileDuePrayerNotifications,
} from './services/prayerNotifications';
import {useMidadStore} from './store/useMidadStore';
import {useNetworkStatus} from './hooks/useNetworkStatus';
import {useDocumentMeta} from './hooks/useDocumentMeta';
import {backButtonBridge} from './platform/nativeBridge';
import {MidadSplash} from './components/brand/MidadSplash';
import {
  getTopLevelNavDestination,
  getViewTitleAr,
  parseRoute,
} from './router/midadRouter';
import {BottomChromeStack} from './components/layout/BottomChromeStack';
import {AccountHeaderCta} from './components/layout/AccountHeaderCta';
import {DesktopRail} from './components/layout/DesktopRail';
import {MobileHeader} from './components/layout/MobileHeader';
import {MobileTabBar} from './components/layout/MobileTabBar';
import {HomeSanctuary} from './components/home/HomeSanctuary';
import {MushafReaderEngine} from './features/reader';
import {NotFoundPage} from './features/notFound';
import {UnifiedStudySheet, stepAyahKey} from './features/workspace';
import {MiniAudioDock, ReciterPickerSheet} from './features/audio';
import {HydrationProgressPill} from './components/pwa/HydrationProgressPill';
import {ServiceWorkerUpdateBanner} from './components/pwa/ServiceWorkerUpdateBanner';
import {MidadErrorBoundary} from './components/common/MidadErrorBoundary';
import {AuthProvider, MergeDataModal, useAuth} from './features/account';

// Code-split heavy & secondary views so initial load stays crisp on 3G / budget phones
const IndexSanctuary = lazy(() =>
  import('./components/index-view/IndexSanctuary').then((m) => ({default: m.IndexSanctuary}))
);
const MoreHubView = lazy(() =>
  import('./components/more/MoreHubView').then((m) => ({default: m.MoreHubView}))
);
const SettingsView = lazy(() =>
  import('./components/settings/SettingsView').then((m) => ({default: m.SettingsView}))
);
const KhatmaPage = lazy(() =>
  import('./components/pages/FeatureSubPages').then((m) => ({default: m.KhatmaPage}))
);
const HifzPage = lazy(() =>
  import('./components/pages/FeatureSubPages').then((m) => ({default: m.HifzPage}))
);
const RecitersPage = lazy(() =>
  import('./components/pages/FeatureSubPages').then((m) => ({default: m.RecitersPage}))
);
const NotesPage = lazy(() =>
  import('./components/pages/FeatureSubPages').then((m) => ({default: m.NotesPage}))
);
const SharePage = lazy(() =>
  import('./components/pages/FeatureSubPages').then((m) => ({default: m.SharePage}))
);
const ListeningSanctuarySheet = lazy(() =>
  import('./features/audio/components/ListeningSanctuarySheet').then((m) => ({
    default: m.ListeningSanctuarySheet,
  }))
);
const AccountPage = lazy(() =>
  import('./features/account/AccountPage').then((m) => ({
    default: m.AccountPage,
  }))
);
const ForgotPasswordPage = lazy(() =>
  import('./features/account/ForgotPasswordPage').then((m) => ({
    default: m.ForgotPasswordPage,
  }))
);
const AuthActionPage = lazy(() =>
  import('./features/account/AuthActionPage').then((m) => ({
    default: m.AuthActionPage,
  }))
);
const AdhkarPage = lazy(() =>
  import('./features/adhkar/AdhkarPage').then((m) => ({
    default: m.AdhkarPage,
  }))
);
const RuqyahPage = lazy(() =>
  import('./features/ruqyah/RuqyahPage').then((m) => ({
    default: m.RuqyahPage,
  }))
);
const DisplayPage = lazy(() =>
  import('./features/display/DisplayPage').then((m) => ({
    default: m.DisplayPage,
  }))
);
const PrayerPage = lazy(() =>
  import('./features/prayer/PrayerPage').then((m) => ({
    default: m.PrayerPage,
  }))
);
const DownloadsVaultPage = lazy(() =>
  import('./features/downloads/DownloadsVaultPage').then((m) => ({
    default: m.DownloadsVaultPage,
  }))
);
const FeedbackPage = lazy(() =>
  import('./features/feedback/FeedbackPage').then((m) => ({
    default: m.FeedbackPage,
  }))
);
const FeedbackInboxPage = lazy(() =>
  import('./features/feedback/FeedbackInboxPage').then((m) => ({
    default: m.FeedbackInboxPage,
  }))
);
const SadaqahPage = lazy(() =>
  import('./features/sadaqah/SadaqahPage').then((m) => ({
    default: m.SadaqahPage,
  }))
);
const SadaqahSubmitPage = lazy(() =>
  import('./features/sadaqah/SadaqahSubmitPage').then((m) => ({
    default: m.SadaqahSubmitPage,
  }))
);
const SadaqahReviewPage = lazy(() =>
  import('./features/sadaqah/SadaqahReviewPage').then((m) => ({
    default: m.SadaqahReviewPage,
  }))
);

function ParchmentViewSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="جارٍ تحميل الصفحة"
      className="max-w-3xl mx-auto px-5 md:px-10 pt-10 space-y-5"
    >
      <div className="h-9 w-40 rounded-md bg-sheet border border-hairline animate-pulse" />
      <div className="h-4 w-72 rounded-md bg-sheet border border-hairline animate-pulse" />
      <div className="h-48 w-full rounded-lg bg-sheet border border-hairline animate-pulse mt-6" />
    </div>
  );
}

function MidadAppShell() {
  const {
    pendingMergeDecision,
    syncing: authSyncing,
    resolveMergeDecision,
    dismissMergeDecision,
  } = useAuth();
  const {
    activeView,
    indexTab,
    settingsSection,
    adhkarCategoryId,
    sadaqahTab,
    sadaqahId,
    hifzMode,
    hifzSurah,
    hifzAyah,
    hifzPage,
    hifzKhatmaLink,
    authTab,
    authRedirect,
    feedbackContext,
    shareTarget,
    railExpanded,
    focusMode,
    currentPage,
    selectedAyahKey,
    inspectorOpen,
    audioSanctuaryOpen,
    studyTab,
    pendingSearchQuery,
    settings,
    lastRead,
    hasSavedLastRead,
    lastListened,
    resumePulseAyahKey,
    resumePulseNonce,
    audio,
    setActiveView,
    navigate,
    applyParsedRoute,
    setIndexTab,
    toggleRailExpanded,
    setFocusMode,
    toggleFocusMode,
    goToPage,
    continueReading,
    recordLastReadPosition,
    clearResumePulse,
    selectAyah,
    setStudyTab,
    setInspectorOpen,
    setAudioSanctuaryOpen,
    openSearchWithQuery,
    clearPendingSearchQuery,
    setTheme,
    setReadingMode,
    setTwoPageSpread,
    setTajweedMode,
    setActiveRiwayah,
    setKeepScreenAwake,
    setEdgeTapNavigation,
    setAutoTurnPage,
    setSwipeDirection,
    setNormalizeVolume,
    setSeniorMode,
    updateTypography,
    setActiveTafsirId,
    setSecondaryTafsirId,
    setCompareTafsirEnabled,
    setFollowAudioInSheet,
    setActiveReciterId,
    hydrateSettings,
    setAudioState,
  } = useMidadStore();

  const {isOnline} = useNetworkStatus();
  const [pageAyahKeys, setPageAyahKeys] = useState<string[]>([]);
  const [hydrationStatus, setHydrationStatus] = useState<'hydrating' | 'ready' | 'idle'>('idle');
  const [splashVisible, setSplashVisible] = useState(true);
  const [splashMounted, setSplashMounted] = useState(true);
  const [readerProgressPct, setReaderProgressPct] = useState<number | null>(null);
  const [returnToPlayback, setReturnToPlayback] = useState<{
    ayahKey: string;
    pageNumber: number;
    label: string;
    onJump: () => void;
  } | null>(null);
  const [isBelowLg, setIsBelowLg] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );
  const [directReciterPickerOpen, setDirectReciterPickerOpen] = useState(false);
  const [forgotPrefillEmail, setForgotPrefillEmail] = useState('');
  const [toastState, setToastState] = useState<{
    message: string;
    action?: {label: string; onAction: () => void};
  } | null>(null);
  const desktopHeaderRef = useRef<HTMLDivElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const isFocusActive = activeView === 'reader' && focusMode;
  const isDisplayView = activeView === 'display';
  const hideChrome = isFocusActive || isDisplayView;

  const showToast = useCallback(
    (msg: string, action?: {label: string; onAction: () => void}) => {
      setToastState({message: msg, action});
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = window.setTimeout(
        () => setToastState(null),
        action ? 5600 : 3600
      );
    },
    []
  );

  const selectedParts = selectedAyahKey ? selectedAyahKey.split(':') : [];
  useDocumentMeta({
    view: activeView,
    page: currentPage,
    surah: selectedParts.length === 2 ? Number(selectedParts[0]) || undefined : undefined,
    ayah: selectedParts.length === 2 ? Number(selectedParts[1]) || undefined : undefined,
    indexTab,
    settingsSection,
  });

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const sync = () => setIsBelowLg(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  // Keep --header-h accurate on desktop (>= 768px) via ResizeObserver
  useEffect(() => {
    const syncDesktopHeaderHeight = () => {
      if (window.innerWidth < 768) return;
      if (isFocusActive || isDisplayView || !desktopHeaderRef.current) {
        document.documentElement.style.setProperty('--header-h', '0px');
        return;
      }
      const h = Math.round(desktopHeaderRef.current.getBoundingClientRect().height);
      document.documentElement.style.setProperty('--header-h', `${h}px`);
    };
    syncDesktopHeaderHeight();
    const el = desktopHeaderRef.current;
    if (typeof ResizeObserver !== 'undefined' && el) {
      const ro = new ResizeObserver(syncDesktopHeaderHeight);
      ro.observe(el);
      window.addEventListener('resize', syncDesktopHeaderHeight);
      return () => {
        ro.disconnect();
        window.removeEventListener('resize', syncDesktopHeaderHeight);
      };
    }
    window.addEventListener('resize', syncDesktopHeaderHeight);
    return () => window.removeEventListener('resize', syncDesktopHeaderHeight);
  }, [isFocusActive, isDisplayView]);

  // Opt-in prayer notification reconciler (NEVER requests permission on load!)
  useEffect(() => {
    let active = true;
    const checkDue = async () => {
      if (!active) return;
      const notifPrefs = loadPrayerNotificationSettings();
      if (!notifPrefs.enabled) return;
      const prayerSettings = loadPrayerSettings();
      if (!prayerSettings.location) return;
      const tzSnap = resolveLocationInTimezoneNow(prayerSettings.location.timezone, new Date());
      const {record} = await getOrFetchPrayerMonth(
        prayerSettings.location,
        tzSnap.year,
        tzSnap.month,
        prayerSettings.methodId,
        prayerSettings.asrSchool,
        false
      );
      if (!active || !record?.days?.length) return;
      await reconcileDuePrayerNotifications(record.days, showToast);
    };

    void checkDue();
    const timer = window.setInterval(() => void checkDue(), 60_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') void checkDue();
    };
    const onPrayerSettingsChange = () => {
      void checkDue();
    };
    window.addEventListener('focus', onVis);
    window.addEventListener(PRAYER_SETTINGS_UPDATED_EVENT, onPrayerSettingsChange);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', onVis);
      window.removeEventListener(PRAYER_SETTINGS_UPDATED_EVENT, onPrayerSettingsChange);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [showToast]);

  // Hydrate DB seed, settings, and last audio position (strictly NO auto-play!)
  useEffect(() => {
    let active = true;
    const isFirstRun = (() => {
      try {
        return !localStorage.getItem('midad-hydrated-once');
      } catch {
        return false;
      }
    })();

    if (isFirstRun) setHydrationStatus('hydrating');

    void reciterCatalog.hydrate();
    void ensureSeedDatabase().then(() => {
      void hydrateSettings().then(() => {
        void audioEngine.hydrateResume();
        if (!active) return;

        // Dismiss boot splash immediately once core shell + local metadata hydrate (zero artificial delay)
        setSplashVisible(false);
        setTimeout(() => {
          if (active) setSplashMounted(false);
        }, 280);

        // If user landed directly on /read/:surah/:ayah, resolve its exact Madani page synchronously!
        const parsed = parseRoute(window.location.pathname, window.location.search);
        if (parsed.view === 'reader' && parsed.surah && parsed.ayah) {
          const ayahKey = `${parsed.surah}:${parsed.ayah}`;
          const exactPage = quranRepository.getPageForAyah(parsed.surah, parsed.ayah);
          if (exactPage) {
            useMidadStore.setState({
              currentPage: exactPage,
              selectedAyahKey: ayahKey,
            });
          } else {
            void quranRepository.getAyahByKey(ayahKey).then((rec) => {
              if (!active || !rec) return;
              useMidadStore.setState({
                currentPage: rec.pageNumber,
                selectedAyahKey: ayahKey,
              });
            });
          }
        } else if (parsed.view === 'reader' && parsed.page) {
          useMidadStore.setState({currentPage: parsed.page});
        }

        if (isFirstRun) {
          try {
            localStorage.setItem('midad-hydrated-once', '1');
          } catch {
            // Ignore
          }
          setHydrationStatus('ready');
          setTimeout(() => {
            if (active) setHydrationStatus('idle');
          }, 5500);
        }
      });
    });

    const unsubscribe = audioEngine.subscribe((nextAudio) => {
      setAudioState(nextAudio);
      if (nextAudio.playback && (nextAudio.isPlaying || nextAudio.isLoading)) {
        const reciterName = audioRepository.getReciter(nextAudio.reciterId).nameAr;
        useMidadStore.getState().recordLastListenedPosition({
          surahNumber: nextAudio.playback.surah,
          ayahNumber: nextAudio.playback.ayah,
          pageNumber: nextAudio.playback.page,
          reciterName,
        });
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [hydrateSettings, setAudioState]);

  // Browser / Android hardware Back button handling:
  // Close open Study / Audio sheets FIRST before navigating route history!
  useEffect(() => {
    return backButtonBridge.subscribe(() => {
      const state = useMidadStore.getState();
      if (state.audioSanctuaryOpen) {
        state.setAudioSanctuaryOpen(false, true);
        return;
      }
      if (state.inspectorOpen) {
        state.setInspectorOpen(false, true);
        return;
      }
      const next = parseRoute(window.location.pathname, window.location.search);
      applyParsedRoute(next);
      if (next.view === 'reader' && next.surah && next.ayah) {
        const key = `${next.surah}:${next.ayah}`;
        const exactPage = quranRepository.getPageForAyah(next.surah, next.ayah);
        if (exactPage) {
          useMidadStore.setState({currentPage: exactPage, selectedAyahKey: key});
        } else {
          void quranRepository.getAyahByKey(key).then((rec) => {
            if (rec) {
              useMidadStore.setState({currentPage: rec.pageNumber, selectedAyahKey: key});
            }
          });
        }
      }
    });
  }, [applyParsedRoute]);

  const handleLoadedAyahKeys = useCallback((keys: string[]) => {
    setPageAyahKeys(keys);
  }, []);

  const handleReturnToPlaybackChange = useCallback(
    (
      next: {
        ayahKey: string;
        pageNumber: number;
        label: string;
        onJump: () => void;
      } | null
    ) => {
      setReturnToPlayback((prev) => {
        if (!prev && !next) return prev;
        if (
          prev &&
          next &&
          prev.ayahKey === next.ayahKey &&
          prev.pageNumber === next.pageNumber &&
          prev.label === next.label
        ) {
          return prev;
        }
        return next;
      });
    },
    []
  );

  const handlePlayContext = () => {
    if (audio.isPlaying) {
      audioEngine.pause();
      return;
    }
    if (activeView === 'reader' && pageAyahKeys.length > 0) {
      const [first, ...rest] = pageAyahKeys;
      void audioEngine.playAyah(first, rest);
    } else if (selectedAyahKey) {
      void audioEngine.playAyah(selectedAyahKey);
    } else {
      void audioEngine.playAyah(`${lastRead.surahNumber}:${lastRead.ayahNumber}`);
    }
  };

  const handleSelectTopDest = (dest: 'home' | 'reader' | 'adhkar' | 'prayer' | 'more') => {
    if (dest === 'reader') {
      navigate({view: 'reader', page: currentPage || lastRead.pageNumber});
    } else if (dest === 'adhkar') {
      navigate({view: 'adhkar'});
    } else if (dest === 'prayer') {
      navigate({view: 'prayer'});
    } else {
      navigate({view: dest});
    }
  };

  const handleBackToMore = () => {
    navigate({view: 'more'});
  };

  // Subtle desktop breadcrumb label for top-level clarity
  const parentDest = getTopLevelNavDestination(activeView);
  const currentTitle = getViewTitleAr(activeView, settingsSection);
  const isSubPage =
    activeView === 'index' ||
    activeView === 'ruqyah' ||
    activeView === 'khatma' ||
    activeView === 'hifz' ||
    activeView === 'reciters' ||
    activeView === 'downloads' ||
    activeView === 'notes' ||
    activeView === 'share' ||
    activeView === 'settings' ||
    activeView === 'account' ||
    activeView === 'forgotPassword' ||
    activeView === 'authAction' ||
    activeView === 'feedback' ||
    activeView === 'feedbackInbox' ||
    activeView === 'sadaqah' ||
    activeView === 'sadaqahSubmit' ||
    activeView === 'sadaqahReview';

  const isMobileStudySheetBlocking = activeView === 'reader' && inspectorOpen && isBelowLg;
  const hideBottomDockForModal =
    hideChrome || audioSanctuaryOpen || isMobileStudySheetBlocking;
  const hideMobileNav =
    hideChrome || audioSanctuaryOpen || isMobileStudySheetBlocking;

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-app-shell overflow-x-clip bg-canvas text-ink flex flex-col md:flex-row relative">
        {splashMounted && <MidadSplash visible={splashVisible} />}
        <div className="paper-grain-overlay" aria-hidden="true" />

        {/* Desktop / Tablet Landscape RTL right rail — EXACT 4 primary destinations */}
        <DesktopRail
          activeView={activeView}
          expanded={railExpanded}
          isPlaying={audio.isPlaying}
          hiddenForFocus={hideChrome}
          onSelectDestination={handleSelectTopDest}
          onToggleExpand={toggleRailExpanded}
          onPlayContext={handlePlayContext}
        />

        {/* Mobile compact top bar */}
        <MobileHeader
          onGoHome={() => navigate({view: 'home'})}
          onPlayContext={handlePlayContext}
          onOpenAccount={(tab) => navigate({view: 'account', authTab: tab})}
          isPlaying={audio.isPlaying}
          hiddenForFocus={hideChrome}
        />

        {/* Main workspace */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Quiet desktop top header bar (breadcrumb + account CTA, hidden in Focus & Display Mode) */}
          {!hideChrome && (
            <div
              ref={desktopHeaderRef}
              className="hidden md:flex items-center justify-between gap-4 px-8 lg:px-10 h-11 border-b border-hairline text-xs text-ink-muted shrink-0"
              style={{backgroundColor: 'var(--midad-surface-bar)'}}
            >
              <div className="flex items-center gap-2 min-w-0">
                {isSubPage ? (
                  <>
                    <button
                      type="button"
                      onClick={handleBackToMore}
                      className="hover:text-ink transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {parentDest === 'more' ? 'المزيد' : getViewTitleAr(parentDest)}
                    </button>
                    <span aria-hidden="true" className="opacity-50">/</span>
                    <span className="text-ink font-medium truncate">{currentTitle}</span>
                  </>
                ) : activeView !== 'reader' && activeView !== 'home' && activeView !== 'notFound' ? (
                  <span className="text-ink font-medium truncate">{currentTitle}</span>
                ) : (
                  <span className="text-ink-muted truncate">
                    {activeView === 'reader' ? 'المصحف الشريف' : 'مِداد — المصحف الرقمي الهادئ'}
                  </span>
                )}
              </div>
              <div className="shrink-0">
                <AccountHeaderCta
                  onOpenAccount={(tab) => navigate({view: 'account', authTab: tab})}
                />
              </div>
            </div>
          )}

          {!hideChrome && (
            <HydrationProgressPill
              status={hydrationStatus}
              onDismiss={() => setHydrationStatus('idle')}
            />
          )}

          {!isOnline && !hideChrome && (
            <div
              role="status"
              aria-live="polite"
              className="bg-sheet border-b border-hairline text-center py-1.5 px-4 text-xs text-ink-secondary"
            >
              وضع عدم الاتصال — الصفحات المحفوظة متاحة
            </div>
          )}

          <main className="flex-1 min-w-0">
            <MidadErrorBoundary>
              {activeView === 'home' && (
                <HomeSanctuary
                  lastRead={lastRead}
                  hasSavedLastRead={hasSavedLastRead}
                  lastListened={lastListened}
                  typography={settings.typography}
                  onContinueReading={continueReading}
                  onContinueListening={(ayahKey) => void audioEngine.playAyah(ayahKey)}
                  onOpenSurah={(page, ayahKey) => goToPage(page, ayahKey ?? null, false)}
                  onOpenIndex={() => navigate({view: 'index', indexTab: 'surahs'})}
                  onOpenAdhkar={(categoryId) =>
                    navigate(categoryId ? {view: 'adhkar', adhkarCategoryId: categoryId} : {view: 'adhkar'})
                  }
                  onOpenPrayer={() => navigate({view: 'prayer'})}
                  onOpenKhatma={() => navigate({view: 'khatma'})}
                  onOpenDownloads={() => navigate({view: 'downloads'})}
                  onOpenSadaqah={() => navigate({view: 'sadaqah'})}
                  onOpenSadaqahWall={() => navigate({view: 'sadaqah', sadaqahTab: 'wall'})}
                  onOpenSadaqahSubmit={() => navigate({view: 'sadaqahSubmit'})}
                  onOpenSadaqahDuas={() => navigate({view: 'sadaqah', sadaqahTab: 'duas'})}
                  onToast={showToast}
                />
              )}

              {activeView === 'reader' && (
                <MushafReaderEngine
                  pageNumber={currentPage}
                  readingMode={settings.readingMode}
                  twoPageSpread={settings.twoPageSpread}
                  tajweedMode={settings.tajweedMode}
                  activeRiwayah={settings.activeRiwayah}
                  activeTafsirId={settings.activeTafsirId}
                  activeTheme={settings.theme}
                  typography={settings.typography}
                  focusMode={focusMode}
                  inspectorOpen={inspectorOpen}
                  followAudioInSheet={settings.followAudioInSheet}
                  autoTurnPage={settings.autoTurnPage}
                  swipeDirection={settings.swipeDirection ?? 'right-for-next'}
                  isPlayingRange={audio.repeatMode === 'range'}
                  keepScreenAwake={settings.keepScreenAwake}
                  edgeTapNavigation={settings.edgeTapNavigation}
                  selectedAyahKey={selectedAyahKey}
                  resumePulseAyahKey={resumePulseAyahKey}
                  resumePulseNonce={resumePulseNonce}
                  activeRecitingAyahKey={
                    audio.isPlaying || audio.isLoading ? audio.currentAyahKey : null
                  }
                  playback={audio.playback}
                  isActivePlayback={audio.isPlaying || audio.isLoading}
                  hifzSession={audio.hifz}
                  onNavigatePage={(page, ayahKey, opts) =>
                    goToPage(
                      page,
                      ayahKey ?? null,
                      opts?.preserveSelection ? false : Boolean(ayahKey),
                      opts
                    )
                  }
                  onRecordLastRead={recordLastReadPosition}
                  onClearResumePulse={clearResumePulse}
                  onSelectAyah={(key, openSheet, tab) => selectAyah(key, openSheet ?? false, tab)}
                  onToggleStudySheet={() => setInspectorOpen(!inspectorOpen)}
                  onChangeReadingMode={setReadingMode}
                  onToggleSpread={() => setTwoPageSpread(!settings.twoPageSpread)}
                  onChangeTajweedMode={setTajweedMode}
                  onChangeRiwayah={setActiveRiwayah}
                  onChangeTheme={setTheme}
                  onChangeQuranScale={(quranFontScale) =>
                    updateTypography({quranFontScale})
                  }
                  onToggleKeepScreenAwake={() => setKeepScreenAwake(!settings.keepScreenAwake)}
                  onToggleAutoTurnPage={() => setAutoTurnPage(!settings.autoTurnPage)}
                  onChangeSwipeDirection={setSwipeDirection}
                  onOpenSearch={() => navigate({view: 'index', indexTab: 'search'})}
                  onToggleFocusMode={toggleFocusMode}
                  onSetFocusMode={setFocusMode}
                  onLoadedAyahKeys={handleLoadedAyahKeys}
                  audioSanctuaryOpen={audioSanctuaryOpen}
                  onReaderProgressChange={setReaderProgressPct}
                  onReturnToPlaybackChange={handleReturnToPlaybackChange}
                  onOpenVoiceEcho={(surah, ayah) =>
                    navigate({view: 'hifz', hifzMode: 'echo', surah, ayah})
                  }
                  onOpenBlankReveal={(page) =>
                    navigate({view: 'hifz', hifzMode: 'reveal', page})
                  }
                />
              )}

              {activeView === 'index' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <IndexSanctuary
                    useArabicIndic={settings.typography.useArabicIndicNumerals}
                    initialTab={indexTab}
                    initialSearchQuery={pendingSearchQuery}
                    onChangeTab={setIndexTab}
                    onConsumeSearchQuery={clearPendingSearchQuery}
                    onOpenPage={(page, ayahKey) => goToPage(page, ayahKey ?? null, false)}
                  />
                </Suspense>
              )}

              {activeView === 'more' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <MoreHubView onNavigate={(route) => navigate(route)} />
                </Suspense>
              )}

              {activeView === 'khatma' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <KhatmaPage
                    lastReadPage={lastRead.pageNumber}
                    useArabicIndic={settings.typography.useArabicIndicNumerals}
                    onOpenPage={(pg) => goToPage(pg, null, false)}
                    onBack={handleBackToMore}
                  />
                </Suspense>
              )}

              {activeView === 'hifz' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <HifzPage
                    useArabicIndic={settings.typography.useArabicIndicNumerals}
                    initialMode={hifzMode}
                    initialSurah={hifzSurah}
                    initialAyah={hifzAyah}
                    initialPage={hifzPage}
                    initialKhatmaLink={hifzKhatmaLink}
                    onChangeMode={(mode) => navigate({view: 'hifz', hifzMode: mode}, true)}
                    onOpenPage={(pg, ayahKey) => goToPage(pg, ayahKey ?? null, false)}
                    onOpenKhatma={() => navigate({view: 'khatma'})}
                    onGoHome={() => navigate({view: 'home'})}
                    onBack={handleBackToMore}
                    onToast={showToast}
                  />
                </Suspense>
              )}

              {activeView === 'reciters' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <RecitersPage
                    activeReciterId={settings.activeReciterId}
                    autoTurnPage={settings.autoTurnPage}
                    normalizeVolume={settings.normalizeVolume}
                    useArabicIndic={settings.typography.useArabicIndicNumerals}
                    onSetReciterId={setActiveReciterId}
                    onToggleAutoTurnPage={() => setAutoTurnPage(!settings.autoTurnPage)}
                    onToggleNormalizeVolume={() => setNormalizeVolume(!settings.normalizeVolume)}
                    onOpenFeedback={() =>
                      navigate({
                        view: 'feedback',
                        feedbackRef: '/reciters',
                        feedbackLabelAr: 'الشيوخ والتلاوات',
                      })
                    }
                    onBack={handleBackToMore}
                  />
                </Suspense>
              )}

              {activeView === 'notes' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <NotesPage
                    typography={settings.typography}
                    onOpenPage={(pg, ayahKey) => goToPage(pg, ayahKey ?? null, false)}
                    onBack={handleBackToMore}
                  />
                </Suspense>
              )}

              {activeView === 'share' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <SharePage
                    activeTafsirId={settings.activeTafsirId}
                    useArabicIndic={settings.typography.useArabicIndicNumerals}
                    shareTarget={shareTarget}
                    lastRead={lastRead}
                    onOpenReader={(pg) => navigate({view: 'reader', page: pg})}
                    onSelectExample={(surah, ayah) => navigate({view: 'share', surah, ayah})}
                    onClearShareTarget={() => navigate({view: 'share'})}
                    onBack={handleBackToMore}
                  />
                </Suspense>
              )}

              {activeView === 'settings' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <SettingsView
                    section={settingsSection}
                    settings={settings}
                    onBack={handleBackToMore}
                    onSetTheme={setTheme}
                    onSetReadingMode={setReadingMode}
                    onSetTwoPageSpread={setTwoPageSpread}
                    onSetKeepScreenAwake={setKeepScreenAwake}
                    onSetEdgeTapNavigation={setEdgeTapNavigation}
                    onSetSeniorMode={setSeniorMode}
                    onUpdateTypography={updateTypography}
                    onReloadSettings={() => void hydrateSettings()}
                    onOpenReader={() => navigate({view: 'reader', page: lastRead.pageNumber})}
                    onOpenAccount={() => navigate({view: 'account'})}
                    onOpenFeedback={() => navigate({view: 'feedback'})}
                    onToast={showToast}
                  />
                </Suspense>
              )}

              {activeView === 'adhkar' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <AdhkarPage
                    initialCategoryId={(adhkarCategoryId as import('./types').AdhkarCategoryId | null) ?? null}
                    onSelectCategory={(categoryId) =>
                      navigate(categoryId ? {view: 'adhkar', adhkarCategoryId: categoryId} : {view: 'adhkar'})
                    }
                    onOpenRuqyah={() => navigate({view: 'ruqyah'})}
                    onOpenSadaqah={() => navigate({view: 'sadaqah'})}
                    onToast={showToast}
                  />
                </Suspense>
              )}

              {activeView === 'ruqyah' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <RuqyahPage
                    onBack={handleBackToMore}
                    onOpenReaderAyah={(surah, ayah) => {
                      const page = quranRepository.getPageForAyah(surah, ayah) ?? 1;
                      goToPage(page, `${surah}:${ayah}`, false);
                    }}
                    onOpenShareStudio={(surah, ayah) =>
                      navigate({view: 'share', surah, ayah})
                    }
                    onToast={showToast}
                  />
                </Suspense>
              )}

              {activeView === 'display' && (
                <Suspense fallback={null}>
                  <DisplayPage
                    onOpenPrayer={() => navigate({view: 'prayer'})}
                    onExitDisplay={() => navigate({view: 'home'})}
                    onToast={showToast}
                  />
                </Suspense>
              )}

              {activeView === 'prayer' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <PrayerPage
                    onOpenSurah={(surahNumber) => {
                      const pageMap: Record<number, number> = {18: 293, 67: 562};
                      goToPage(pageMap[surahNumber] ?? 1, `${surahNumber}:1`, false);
                    }}
                    onOpenPostPrayerAdhkar={() =>
                      navigate({view: 'adhkar', adhkarCategoryId: 'post-prayer'})
                    }
                    onToast={showToast}
                  />
                </Suspense>
              )}

              {activeView === 'downloads' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <DownloadsVaultPage />
                </Suspense>
              )}

              {activeView === 'account' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <AccountPage
                    useArabicIndic={settings.typography.useArabicIndicNumerals}
                    initialTab={authTab}
                    redirectTo={authRedirect}
                    onBack={handleBackToMore}
                    onRedirect={(path) => navigate(parseRoute(path))}
                    onOpenForgotPassword={(prefill) => {
                      setForgotPrefillEmail(prefill ?? '');
                      navigate({view: 'forgotPassword'});
                    }}
                    onContinueReading={() =>
                      navigate({view: 'reader', page: lastRead.pageNumber || 1})
                    }
                    onSettingsSynced={() => void hydrateSettings()}
                  />
                </Suspense>
              )}

              {activeView === 'forgotPassword' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <ForgotPasswordPage
                    useArabicIndic={settings.typography.useArabicIndicNumerals}
                    initialEmail={forgotPrefillEmail}
                    onBackToSignIn={() =>
                      navigate({view: 'account', authTab: 'signin'})
                    }
                  />
                </Suspense>
              )}

              {activeView === 'authAction' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <AuthActionPage
                    useArabicIndic={settings.typography.useArabicIndicNumerals}
                    onContinueToApp={() => navigate({view: 'home'})}
                    onGoToSignIn={() =>
                      navigate({view: 'account', authTab: 'signin'})
                    }
                    onOpenForgotPassword={() =>
                      navigate({view: 'forgotPassword'})
                    }
                  />
                </Suspense>
              )}
              {activeView === 'feedback' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <FeedbackPage
                    contextInfo={feedbackContext}
                    useArabicIndic={settings.typography.useArabicIndicNumerals}
                    onBack={handleBackToMore}
                    onGoHome={() => navigate({view: 'home'})}
                    onNavigateToAccount={(tab, redirect) =>
                      navigate({
                        view: 'account',
                        authTab: tab,
                        ...(redirect ? {redirect} : {}),
                      })
                    }
                  />
                </Suspense>
              )}
              {activeView === 'sadaqah' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <SadaqahPage
                    initialTab={sadaqahTab}
                    initialMemorialId={sadaqahId}
                    useArabicIndic={settings.typography.useArabicIndicNumerals}
                    onChangeTab={(tab) => navigate({view: 'sadaqah', sadaqahTab: tab}, true)}
                    onClearMemorialId={() => navigate({view: 'sadaqah', sadaqahTab: 'wall'}, true)}
                    onOpenSubmit={() => navigate({view: 'sadaqahSubmit'})}
                    onReadQuranPage={() =>
                      navigate({view: 'reader', page: lastRead.pageNumber || 1})
                    }
                    onBack={handleBackToMore}
                    onToast={showToast}
                  />
                </Suspense>
              )}
              {activeView === 'sadaqahSubmit' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <SadaqahSubmitPage
                    useArabicIndic={settings.typography.useArabicIndicNumerals}
                    onBack={() => navigate({view: 'sadaqah', sadaqahTab: 'wall'})}
                    onBackToWall={() => navigate({view: 'sadaqah', sadaqahTab: 'wall'})}
                    onNavigateToAccount={(tab, redirect) =>
                      navigate({
                        view: 'account',
                        authTab: tab,
                        ...(redirect ? {redirect} : {}),
                      })
                    }
                    onToast={showToast}
                  />
                </Suspense>
              )}
              {activeView === 'feedbackInbox' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <FeedbackInboxPage
                    onBack={handleBackToMore}
                    onGoHome={() => navigate({view: 'home'})}
                    onNavigate={navigate}
                    onToast={showToast}
                  />
                </Suspense>
              )}
              {activeView === 'sadaqahReview' && (
                <Suspense fallback={<ParchmentViewSkeleton />}>
                  <SadaqahReviewPage
                    onBack={handleBackToMore}
                    onGoHome={() => navigate({view: 'home'})}
                    onNavigate={navigate}
                    onToast={showToast}
                  />
                </Suspense>
              )}
              {activeView === 'notFound' && (
                <NotFoundPage
                  lastRead={lastRead}
                  hasSavedLastRead={hasSavedLastRead}
                  useArabicIndic={settings.typography.useArabicIndicNumerals}
                  onGoHome={() => navigate({view: 'home'})}
                  onContinueReading={continueReading}
                  onOpenMushaf={() => navigate({view: 'reader', page: lastRead.pageNumber || 1})}
                  onOpenIndex={() => navigate({view: 'index', indexTab: 'surahs'})}
                  onOpenReciters={() => navigate({view: 'reciters'})}
                  onOpenFeedback={() =>
                    navigate({
                      view: 'feedback',
                      feedbackRef: '/404',
                      feedbackLabelAr: 'صفحة غير موجودة',
                    })
                  }
                />
              )}
            </MidadErrorBoundary>
          </main>
        </div>

        {/* Non-intrusive docked Split-Screen Study Drawer / 3-detent Bottom Sheet */}
        {activeView === 'reader' && (
          <UnifiedStudySheet
            open={inspectorOpen}
            ayahKey={selectedAyahKey}
            activeTab={studyTab}
            activeTafsirId={settings.activeTafsirId}
            secondaryTafsirId={settings.secondaryTafsirId}
            compareTafsirEnabled={settings.compareTafsirEnabled}
            followAudioInSheet={settings.followAudioInSheet}
            useArabicIndic={settings.typography.useArabicIndicNumerals}
            tafsirFontScale={settings.typography.tafsirFontScale}
            translationFontScale={settings.typography.translationFontScale}
            onChangeTab={setStudyTab}
            onChangePrimaryTafsir={setActiveTafsirId}
            onChangeSecondaryTafsir={setSecondaryTafsirId}
            onToggleCompare={() => setCompareTafsirEnabled(!settings.compareTafsirEnabled)}
            onChangeTafsirFontScale={(tafsirFontScale) =>
              updateTypography({tafsirFontScale})
            }
            onToggleFollowAudio={() => setFollowAudioInSheet(!settings.followAudioInSheet)}
            onStepAyah={(dir) => {
              if (!selectedAyahKey) return;
              const next = stepAyahKey(selectedAyahKey, dir, pageAyahKeys);
              if (next) selectAyah(next, true);
            }}
            onSearchRoot={openSearchWithQuery}
            onReportAyah={(surahNum, ayahNum) => {
              setInspectorOpen(false, true);
              navigate({
                view: 'feedback',
                feedbackRef: `/read/${surahNum}/${ayahNum}`,
              });
            }}
            onClose={() => setInspectorOpen(false)}
          />
        )}

        {audioSanctuaryOpen && (
          <Suspense fallback={null}>
            <ListeningSanctuarySheet
              open={audioSanctuaryOpen}
              audio={audio}
              autoTurnPage={settings.autoTurnPage}
              normalizeVolume={settings.normalizeVolume}
              onToggleAutoTurnPage={() => setAutoTurnPage(!settings.autoTurnPage)}
              onToggleNormalizeVolume={() => setNormalizeVolume(!settings.normalizeVolume)}
              onSelectReciter={(reciterId, bitrate) => {
                setActiveReciterId(reciterId);
                audioEngine.setBitrate(bitrate);
              }}
              onJumpToTafsir={(ayahKey) => {
                void quranRepository.getAyahByKey(ayahKey).then((rec) => {
                  if (rec) {
                    goToPage(rec.pageNumber, ayahKey, true);
                    setStudyTab('tafsir');
                  } else {
                    selectAyah(ayahKey, true, 'tafsir');
                    setActiveView('reader');
                  }
                });
              }}
              onClose={() => setAudioSanctuaryOpen(false)}
            />
          </Suspense>
        )}

        {!isDisplayView && <ServiceWorkerUpdateBanner />}

        <BottomChromeStack
          desktopRailOffsetClass={
            !hideChrome ? (railExpanded ? 'md:ps-56' : 'md:ps-[88px]') : ''
          }
          progressPct={activeView === 'reader' ? readerProgressPct : null}
          returnToPlaybackNode={
            !hideBottomDockForModal && activeView === 'reader' && returnToPlayback ? (
              <button
                type="button"
                onClick={returnToPlayback.onJump}
                className="px-4 min-h-[40px] rounded-full bg-sheet border border-[var(--midad-accent)] text-xs font-medium text-accent shadow-[0_8px_24px_rgba(0,0,0,0.36)] hover:opacity-90 transition-opacity cursor-pointer"
              >
                {returnToPlayback.label}
              </button>
            ) : null
          }
          audioDockNode={
            audio.isVisible && !hideBottomDockForModal ? (
              <MiniAudioDock
                audio={audio}
                hiddenForFocus={false}
                onExpand={() => setAudioSanctuaryOpen(true)}
                onOpenReciterPicker={() => setDirectReciterPickerOpen(true)}
              />
            ) : null
          }
          bottomNavNode={
            !hideMobileNav ? (
              <MobileTabBar
                activeView={activeView}
                onSelectDestination={handleSelectTopDest}
              />
            ) : null
          }
        />

        <ReciterPickerSheet
          open={directReciterPickerOpen}
          selectedReciterId={audio.reciterId}
          selectedBitrate={audio.bitrate}
          useArabicIndic={settings.typography.useArabicIndicNumerals}
          initialFilter="ayah"
          onSelect={(reciterId, bitrate) => {
            setActiveReciterId(reciterId);
            audioEngine.setBitrate(bitrate);
          }}
          onClose={() => setDirectReciterPickerOpen(false)}
        />

        {pendingMergeDecision && (
          <MergeDataModal
            open={true}
            localSummary={pendingMergeDecision.localSummary}
            cloudCount={pendingMergeDecision.cloudCount}
            useArabicIndic={settings.typography.useArabicIndicNumerals}
            busy={authSyncing}
            onChoose={(mode) => {
              void resolveMergeDecision(mode).then((res) => {
                if (res.ok) void hydrateSettings();
              });
            }}
            onClose={dismissMergeDecision}
          />
        )}
        {toastState && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-24 left-1/2 -translate-x-1/2 z-layer-modal max-w-[92vw] inline-flex items-center gap-3 rounded-full border border-[var(--midad-accent)]/50 bg-sheet px-4 py-2 text-xs text-accent shadow-[0_8px_24px_rgba(0,0,0,0.35)]"
          >
            <span className="text-center">{toastState.message}</span>
            {toastState.action && (
              <button
                type="button"
                onClick={() => {
                  const act = toastState.action;
                  setToastState(null);
                  if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
                  act?.onAction();
                }}
                className="inline-flex min-h-[32px] items-center rounded-full border border-[var(--midad-accent)]/60 bg-accent-soft px-3 text-[11px] font-medium text-accent hover:opacity-90 cursor-pointer shrink-0"
              >
                {toastState.action.label}
              </button>
            )}
          </div>
        )}
      </div>
    </MotionConfig>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <MidadAppShell />
    </AuthProvider>
  );
}
