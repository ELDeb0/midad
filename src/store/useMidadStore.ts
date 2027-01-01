import {create} from 'zustand';
import {db} from '../db/schema';
import {DEFAULT_EDITION_ID} from '../db/seed';
import {THEME_TOKENS} from '../theme/tokens';
import type {
  AppSettings,
  AppView,
  AudioPlayerState,
  ReadingMode,
  RiwayahId,
  SwipeDirection,
  TajweedMode,
  ThemeMode,
} from '../types';
import {clampMushafPage} from '../utils';
import {audioEngine} from '../services/audioEngine';
import {
  DEFAULT_LAST_READ,
  buildLastListenedState,
  buildLastReadState,
  getContinueReadingRoute,
  hydrateReadingProgressFromDb,
  persistLastListened,
  persistLastRead,
  readLastListenedSync,
  readLastReadSync,
  type LastListenedState,
  type LastReadMode,
  type LastReadState,
} from '../services/readingProgress';
import {getExactPageForAyah as getPageForAyah} from '../data/madaniPageMap';
import {
  navigateToRoute,
  parseRoute,
  popOverlayHistoryIfActive,
  pushOverlayHistory,
  type AccountTabId,
  type IndexTabId,
  type ParsedRoute,
  type SettingsSectionId,
} from '../router/midadRouter';
import {
  resolveFeedbackContextInfo,
  type FeedbackContextInfo,
} from '../features/feedback/utils/feedbackContext';

const THEME_STORAGE_KEY = 'midad-theme-pref';

function migrateThemeId(raw: unknown): ThemeMode {
  if (raw === 'night' || raw === 'parchment' || raw === 'dawn' || raw === 'oled') {
    return raw;
  }
  // Gracefully map legacy Step 0 theme keys
  if (raw === 'midnight') return 'night';
  if (raw === 'paper') return 'parchment';
  return 'night';
}

const DEFAULT_SETTINGS: AppSettings = {
  id: 'primary',
  theme: 'night',
  readingMode: 'page',
  twoPageSpread: false,
  tajweedMode: 'off',
  activeEditionId: DEFAULT_EDITION_ID,
  activeRiwayah: 'hafs',
  activeTafsirId: 'muyassar-ar',
  secondaryTafsirId: 'sadi-ar',
  compareTafsirEnabled: false,
  followAudioInSheet: true,
  activeTranslationId: 'sahih-en',
  activeReciterId: 'alafasy',
  lastReadPage: 1,
  lastReadAyahKey: '1:1',
  typography: {
    quranFontScale: 1.0,
    tafsirFontScale: 1.0,
    translationFontScale: 1.0,
    lineHeightMultiplier: 2.3,
    showTranslation: false,
    showWordMeaningsOnTap: true,
    useArabicIndicNumerals: true,
  },
  keepScreenAwake: true,
  edgeTapNavigation: true,
  autoTurnPage: true,
  swipeDirection: 'right-for-next',
  normalizeVolume: false,
  seniorMode: false,
  updatedAt: Date.now(),
};

function applyThemeToDom(theme: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const spec = THEME_TOKENS[theme];
  const root = document.documentElement;
  root.setAttribute('data-theme', theme);
  root.classList.toggle('dark', spec.isDark);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', spec.metaThemeColor);
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Ignore restricted storage contexts
  }
}

function applySeniorModeToDom(enabled: boolean): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-senior', enabled ? 'true' : 'false');
}

function readInitialTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved) return migrateThemeId(saved);
  } catch {
    // Ignore
  }
  return 'night';
}

function readInitialRoute(): ParsedRoute {
  if (typeof window !== 'undefined') {
    return parseRoute(window.location.pathname, window.location.search);
  }
  return {view: 'home'};
}

export type StudySheetTab = 'words' | 'tafsir' | 'sciences' | 'notes';

interface MidadStoreState {
  activeView: AppView;
  indexTab: IndexTabId;
  settingsSection: SettingsSectionId;
  adhkarCategoryId: string | null;
  authTab: AccountTabId | undefined;
  authRedirect: string | undefined;
  sadaqahTab: 'duas' | 'wall';
  sadaqahId: string | null;
  hifzMode: 'echo' | 'reveal' | 'revision' | 'mutashabihat' | undefined;
  hifzSurah: number | undefined;
  hifzAyah: number | undefined;
  hifzPage: number | undefined;
  hifzKhatmaLink: boolean;
  feedbackContext: FeedbackContextInfo | null;
  shareTarget: {surah: number; ayah: number} | null;
  railExpanded: boolean;
  focusMode: boolean;
  currentPage: number;
  selectedAyahKey: string | null;
  inspectorOpen: boolean;
  audioSanctuaryOpen: boolean;
  studyTab: StudySheetTab;
  pendingSearchQuery: string | null;
  settings: AppSettings;
  settingsHydrated: boolean;
  lastRead: LastReadState;
  hasSavedLastRead: boolean;
  lastListened: LastListenedState | null;
  resumePulseAyahKey: string | null;
  resumePulseNonce: number;
  audio: AudioPlayerState;
  setActiveView: (view: AppView, opts?: {replace?: boolean}) => void;
  navigate: (route: ParsedRoute, replace?: boolean) => void;
  applyParsedRoute: (route: ParsedRoute) => void;
  setIndexTab: (tab: IndexTabId) => void;
  toggleRailExpanded: () => void;
  setFocusMode: (focus: boolean) => void;
  toggleFocusMode: () => void;
  goToPage: (
    page: number,
    ayahKey?: string | null,
    openSheet?: boolean,
    opts?: {replace?: boolean; preserveSelection?: boolean; skipLastRead?: boolean}
  ) => void;
  continueReading: () => void;
  recordLastReadPosition: (input: {
    surahNumber: number;
    ayahNumber: number;
    pageNumber?: number;
    mode?: LastReadMode;
    immediate?: boolean;
  }) => void;
  recordLastListenedPosition: (input: {
    surahNumber: number;
    ayahNumber: number;
    pageNumber?: number;
    reciterName: string;
  }) => void;
  clearResumePulse: () => void;
  selectAyah: (ayahKey: string | null, openInspector?: boolean, tab?: StudySheetTab) => void;
  setStudyTab: (tab: StudySheetTab) => void;
  setInspectorOpen: (open: boolean, skipHistory?: boolean) => void;
  setAudioSanctuaryOpen: (open: boolean, skipHistory?: boolean) => void;
  openSearchWithQuery: (query: string) => void;
  clearPendingSearchQuery: () => void;
  setTheme: (theme: ThemeMode) => void;
  setReadingMode: (mode: ReadingMode) => void;
  setTwoPageSpread: (enabled: boolean) => void;
  setTajweedMode: (mode: TajweedMode) => void;
  setActiveRiwayah: (riwayah: RiwayahId) => void;
  setKeepScreenAwake: (enabled: boolean) => void;
  setEdgeTapNavigation: (enabled: boolean) => void;
  setAutoTurnPage: (enabled: boolean) => void;
  setSwipeDirection: (direction: SwipeDirection) => void;
  setNormalizeVolume: (enabled: boolean) => void;
  setSeniorMode: (enabled: boolean) => void;
  updateTypography: (partial: Partial<AppSettings['typography']>) => void;
  setActiveTafsirId: (sourceId: string) => void;
  setSecondaryTafsirId: (sourceId: string) => void;
  setCompareTafsirEnabled: (enabled: boolean) => void;
  setFollowAudioInSheet: (enabled: boolean) => void;
  setActiveReciterId: (reciterId: string) => void;
  hydrateSettings: () => Promise<void>;
  setAudioState: (audio: AudioPlayerState) => void;
}

const initialTheme = readInitialTheme();
applyThemeToDom(initialTheme);
const initialRoute = readInitialRoute();
const initialLastReadSync = readLastReadSync();
const initialLastRead = initialLastReadSync ?? DEFAULT_LAST_READ;
const initialLastListened = readLastListenedSync();
const initialDeepLinkPage =
  initialRoute.page ??
  (initialRoute.surah && initialRoute.ayah
    ? getPageForAyah(initialRoute.surah, initialRoute.ayah) ?? undefined
    : undefined);

function toLastReadMode(readingMode: ReadingMode): LastReadMode {
  return readingMode === 'verse' ? 'fluid' : 'page';
}

async function persistSettings(settings: AppSettings): Promise<void> {
  try {
    await db.settings.put({
      key: 'primary',
      value: settings,
      updatedAt: settings.updatedAt,
    });
  } catch {
    // IndexedDB unavailable in rare restricted environments
  }
}

export const useMidadStore = create<MidadStoreState>((set, get) => ({
  activeView: initialRoute.view,
  indexTab: initialRoute.indexTab ?? 'surahs',
  settingsSection: initialRoute.settingsSection ?? 'all',
  adhkarCategoryId: initialRoute.adhkarCategoryId ?? null,
  authTab: initialRoute.authTab,
  authRedirect: initialRoute.view === 'account' ? initialRoute.redirect : undefined,
  sadaqahTab: initialRoute.view === 'sadaqah' && initialRoute.sadaqahTab ? initialRoute.sadaqahTab : 'duas',
  sadaqahId: initialRoute.view === 'sadaqah' && initialRoute.sadaqahId ? initialRoute.sadaqahId : null,
  hifzMode: initialRoute.view === 'hifz' ? initialRoute.hifzMode : undefined,
  hifzSurah: initialRoute.view === 'hifz' ? initialRoute.surah : undefined,
  hifzAyah: initialRoute.view === 'hifz' ? initialRoute.ayah : undefined,
  hifzPage: initialRoute.view === 'hifz' ? initialRoute.page : undefined,
  hifzKhatmaLink: initialRoute.view === 'hifz' ? Boolean(initialRoute.hifzKhatmaLink) : false,
  feedbackContext:
    initialRoute.view === 'feedback'
      ? resolveFeedbackContextInfo(
          initialRoute.feedbackRef,
          initialRoute.feedbackLabelAr,
          DEFAULT_SETTINGS.typography.useArabicIndicNumerals
        )
      : null,
  shareTarget:
    initialRoute.view === 'share' && initialRoute.surah && initialRoute.ayah
      ? {surah: initialRoute.surah, ayah: initialRoute.ayah}
      : null,
  railExpanded: false,
  focusMode: false,
  currentPage: clampMushafPage(initialDeepLinkPage ?? initialLastRead.pageNumber),
  selectedAyahKey:
    initialRoute.surah && initialRoute.ayah
      ? `${initialRoute.surah}:${initialRoute.ayah}`
      : null,
  inspectorOpen: false,
  audioSanctuaryOpen: false,
  studyTab: 'tafsir',
  pendingSearchQuery: initialRoute.searchQuery ?? null,
  settings: {
    ...DEFAULT_SETTINGS,
    theme: initialTheme,
    lastReadPage: initialLastRead.pageNumber,
    lastReadAyahKey: `${initialLastRead.surahNumber}:${initialLastRead.ayahNumber}`,
  },
  settingsHydrated: false,
  lastRead: initialLastRead,
  hasSavedLastRead: Boolean(initialLastReadSync),
  lastListened: initialLastListened,
  resumePulseAyahKey: null,
  resumePulseNonce: 0,
  audio: audioEngine.getState(),

  applyParsedRoute: (route) =>
    set((state) => {
      const routePage =
        route.page ??
        (route.surah && route.ayah
          ? getPageForAyah(route.surah, route.ayah) ?? undefined
          : undefined);
      return {
        activeView: route.view,
        indexTab: route.indexTab ?? state.indexTab,
        settingsSection: route.settingsSection ?? (route.view === 'settings' ? 'all' : state.settingsSection),
        adhkarCategoryId: route.view === 'adhkar' ? route.adhkarCategoryId ?? null : state.adhkarCategoryId,
        authTab: route.view === 'account' ? route.authTab : state.authTab,
        authRedirect: route.view === 'account' ? route.redirect : undefined,
        sadaqahTab:
          route.view === 'sadaqah' && route.sadaqahTab
            ? route.sadaqahTab
            : route.view === 'sadaqah'
              ? state.sadaqahTab
              : state.sadaqahTab,
        sadaqahId: route.view === 'sadaqah' ? route.sadaqahId ?? null : null,
        hifzMode: route.view === 'hifz' ? route.hifzMode : state.hifzMode,
        hifzSurah: route.view === 'hifz' ? route.surah : undefined,
        hifzAyah: route.view === 'hifz' ? route.ayah : undefined,
        hifzPage: route.view === 'hifz' ? route.page : undefined,
        hifzKhatmaLink: route.view === 'hifz' ? Boolean(route.hifzKhatmaLink) : false,
        feedbackContext:
          route.view === 'feedback'
            ? resolveFeedbackContextInfo(
                route.feedbackRef,
                route.feedbackLabelAr,
                state.settings.typography.useArabicIndicNumerals
              )
            : null,
        shareTarget:
          route.view === 'share'
            ? route.surah && route.ayah
              ? {surah: route.surah, ayah: route.ayah}
              : null
            : state.shareTarget,
        currentPage: routePage ? clampMushafPage(routePage) : state.currentPage,
        selectedAyahKey:
          route.surah && route.ayah
            ? `${route.surah}:${route.ayah}`
            : route.view === 'reader'
              ? state.selectedAyahKey
              : null,
        pendingSearchQuery: route.searchQuery ?? (route.indexTab === 'search' ? state.pendingSearchQuery : null),
        focusMode: route.view === 'reader' ? state.focusMode : false,
        inspectorOpen: false,
        audioSanctuaryOpen: false,
      };
    }),

  navigate: (route, replace = false) => {
    navigateToRoute(route, replace);
    get().applyParsedRoute(route);
  },

  setActiveView: (view, opts) => {
    const lr = get().lastRead;
    const route: ParsedRoute =
      view === 'reader'
        ? {view: 'reader', page: get().currentPage || lr.pageNumber}
        : view === 'index'
          ? {view: 'index', indexTab: get().indexTab}
          : {view};
    navigateToRoute(route, opts?.replace ?? false);
    set({activeView: view, focusMode: view === 'reader' ? get().focusMode : false});
  },

  setIndexTab: (indexTab) => {
    set({indexTab});
    navigateToRoute({view: 'index', indexTab}, true);
  },

  toggleRailExpanded: () => set((state) => ({railExpanded: !state.railExpanded})),

  setFocusMode: (focusMode) => set({focusMode}),

  toggleFocusMode: () => set((state) => ({focusMode: !state.focusMode})),

  goToPage: (page, ayahKey = null, openSheet, opts) => {
    const clamped = clampMushafPage(page);
    const shouldOpenSheet = openSheet ?? Boolean(ayahKey);
    const [surahStr, ayahStr] = ayahKey ? ayahKey.split(':') : [];
    const surahNum = Number(surahStr);
    const ayahNum = Number(ayahStr);
    const skipLastRead = Boolean(opts?.skipLastRead);

    let nextLastRead = get().lastRead;
    let nextHasSaved = get().hasSavedLastRead;
    if (!skipLastRead && surahNum && ayahNum) {
      nextLastRead = buildLastReadState({
        surahNumber: surahNum,
        ayahNumber: ayahNum,
        pageNumber: clamped,
        mode: toLastReadMode(get().settings.readingMode),
      });
      nextHasSaved = true;
      persistLastRead(nextLastRead);
    }

    const nextSettings: AppSettings = skipLastRead
      ? get().settings
      : {
          ...get().settings,
          lastReadPage: clamped,
          lastReadAyahKey: ayahKey ?? get().settings.lastReadAyahKey,
          updatedAt: Date.now(),
        };

    navigateToRoute(
      surahNum && ayahNum
        ? {view: 'reader', surah: surahNum, ayah: ayahNum, page: clamped}
        : {view: 'reader', page: clamped},
      opts?.replace ?? false
    );
    if (!opts?.preserveSelection && shouldOpenSheet && !get().inspectorOpen) {
      pushOverlayHistory('studySheet');
    }
    set((state) => ({
      activeView: 'reader',
      currentPage: clamped,
      selectedAyahKey: opts?.preserveSelection ? state.selectedAyahKey : ayahKey,
      inspectorOpen: opts?.preserveSelection ? state.inspectorOpen : shouldOpenSheet,
      lastRead: nextLastRead,
      hasSavedLastRead: nextHasSaved,
      settings: nextSettings,
    }));
    if (!skipLastRead) {
      void persistSettings(nextSettings);
    }
  },

  continueReading: () => {
    const lr = get().lastRead;
    const targetKey = `${lr.surahNumber}:${lr.ayahNumber}`;
    const route = getContinueReadingRoute(lr);
    const targetMode: ReadingMode = lr.mode === 'fluid' ? 'verse' : 'page';
    navigateToRoute(route, false);
    set((state) => ({
      activeView: 'reader',
      currentPage: clampMushafPage(lr.pageNumber),
      selectedAyahKey: null,
      inspectorOpen: false,
      audioSanctuaryOpen: false,
      focusMode: false,
      resumePulseAyahKey: targetKey,
      resumePulseNonce: state.resumePulseNonce + 1,
      settings:
        state.settings.readingMode !== targetMode
          ? {...state.settings, readingMode: targetMode}
          : state.settings,
    }));
  },

  recordLastReadPosition: (input) => {
    const next = buildLastReadState({
      surahNumber: input.surahNumber,
      ayahNumber: input.ayahNumber,
      pageNumber: input.pageNumber,
      mode: input.mode ?? toLastReadMode(get().settings.readingMode),
    });
    const prev = get().lastRead;
    const unchanged =
      get().hasSavedLastRead &&
      prev.surahNumber === next.surahNumber &&
      prev.ayahNumber === next.ayahNumber &&
      prev.pageNumber === next.pageNumber &&
      prev.mode === next.mode;
    if (unchanged) return;

    persistLastRead(next, {immediate: input.immediate});
    const nextSettings: AppSettings = {
      ...get().settings,
      lastReadPage: next.pageNumber,
      lastReadAyahKey: `${next.surahNumber}:${next.ayahNumber}`,
      updatedAt: next.updatedAt,
    };
    set({
      lastRead: next,
      hasSavedLastRead: true,
      settings: nextSettings,
    });
    void persistSettings(nextSettings);
  },

  recordLastListenedPosition: (input) => {
    const next = buildLastListenedState(input);
    const prev = get().lastListened;
    if (
      prev &&
      prev.surahNumber === next.surahNumber &&
      prev.ayahNumber === next.ayahNumber &&
      prev.reciterName === next.reciterName
    ) {
      return;
    }
    persistLastListened(next);
    set({lastListened: next});
  },

  clearResumePulse: () => set({resumePulseAyahKey: null}),

  selectAyah: (ayahKey, openInspector = false, tab) => {
    const wasOpen = get().inspectorOpen;
    const willOpen = Boolean(ayahKey && openInspector);
    if (willOpen && !wasOpen) {
      pushOverlayHistory('studySheet');
    } else if (!willOpen && wasOpen) {
      popOverlayHistoryIfActive('studySheet');
    }
    set((state) => ({
      selectedAyahKey: ayahKey,
      inspectorOpen: willOpen,
      studyTab: tab ?? state.studyTab,
    }));
    if (ayahKey) {
      const [sStr, aStr] = ayahKey.split(':');
      const surahNumber = Number(sStr);
      const ayahNumber = Number(aStr);
      if (surahNumber && ayahNumber) {
        get().recordLastReadPosition({
          surahNumber,
          ayahNumber,
          pageNumber: getPageForAyah(surahNumber, ayahNumber) ?? get().currentPage,
        });
      }
    }
  },

  setStudyTab: (studyTab) => set({studyTab}),

  setInspectorOpen: (open, skipHistory = false) => {
    const wasOpen = get().inspectorOpen;
    if (!skipHistory) {
      if (open && !wasOpen) pushOverlayHistory('studySheet');
      else if (!open && wasOpen) popOverlayHistoryIfActive('studySheet');
    }
    set({inspectorOpen: open});
  },

  setAudioSanctuaryOpen: (audioSanctuaryOpen, skipHistory = false) => {
    const wasOpen = get().audioSanctuaryOpen;
    if (!skipHistory) {
      if (audioSanctuaryOpen && !wasOpen) pushOverlayHistory('audioSanctuary');
      else if (!audioSanctuaryOpen && wasOpen) popOverlayHistoryIfActive('audioSanctuary');
    }
    set({audioSanctuaryOpen});
  },

  openSearchWithQuery: (query) => {
    const route: ParsedRoute = {view: 'index', indexTab: 'search', searchQuery: query};
    navigateToRoute(route);
    set({
      activeView: 'index',
      indexTab: 'search',
      pendingSearchQuery: query,
      focusMode: false,
      inspectorOpen: false,
    });
  },

  clearPendingSearchQuery: () => set({pendingSearchQuery: null}),

  setTheme: (theme) => {
    applyThemeToDom(theme);
    const nextSettings: AppSettings = {
      ...get().settings,
      theme,
      updatedAt: Date.now(),
    };
    set({settings: nextSettings});
    void persistSettings(nextSettings);
  },

  setReadingMode: (readingMode) => {
    const nextSettings: AppSettings = {
      ...get().settings,
      readingMode,
      updatedAt: Date.now(),
    };
    set({settings: nextSettings});
    void persistSettings(nextSettings);
  },

  setTwoPageSpread: (twoPageSpread) => {
    const nextSettings: AppSettings = {
      ...get().settings,
      twoPageSpread,
      updatedAt: Date.now(),
    };
    set({settings: nextSettings});
    void persistSettings(nextSettings);
  },

  setTajweedMode: (tajweedMode) => {
    const nextSettings: AppSettings = {
      ...get().settings,
      tajweedMode,
      updatedAt: Date.now(),
    };
    set({settings: nextSettings});
    void persistSettings(nextSettings);
  },

  setActiveRiwayah: (activeRiwayah) => {
    const nextSettings: AppSettings = {
      ...get().settings,
      activeRiwayah,
      updatedAt: Date.now(),
    };
    set({settings: nextSettings});
    void persistSettings(nextSettings);
  },

  setKeepScreenAwake: (keepScreenAwake) => {
    const nextSettings: AppSettings = {
      ...get().settings,
      keepScreenAwake,
      updatedAt: Date.now(),
    };
    set({settings: nextSettings});
    void persistSettings(nextSettings);
  },

  setEdgeTapNavigation: (edgeTapNavigation) => {
    const nextSettings: AppSettings = {
      ...get().settings,
      edgeTapNavigation,
      updatedAt: Date.now(),
    };
    set({settings: nextSettings});
    void persistSettings(nextSettings);
  },

  setAutoTurnPage: (autoTurnPage) => {
    const nextSettings: AppSettings = {
      ...get().settings,
      autoTurnPage,
      updatedAt: Date.now(),
    };
    set({settings: nextSettings});
    void persistSettings(nextSettings);
  },

  setSwipeDirection: (swipeDirection) => {
    const nextSettings: AppSettings = {
      ...get().settings,
      swipeDirection,
      updatedAt: Date.now(),
    };
    set({settings: nextSettings});
    void persistSettings(nextSettings);
  },

  setNormalizeVolume: (normalizeVolume) => {
    audioEngine.setNormalizeVolume(normalizeVolume);
    const nextSettings: AppSettings = {
      ...get().settings,
      normalizeVolume,
      updatedAt: Date.now(),
    };
    set({settings: nextSettings});
    void persistSettings(nextSettings);
  },

  setSeniorMode: (seniorMode) => {
    applySeniorModeToDom(seniorMode);
    const current = get().settings;
    const nextSettings: AppSettings = {
      ...current,
      seniorMode,
      typography: {
        ...current.typography,
        quranFontScale: seniorMode
          ? Math.max(current.typography.quranFontScale, 1.2)
          : current.typography.quranFontScale,
      },
      updatedAt: Date.now(),
    };
    set({settings: nextSettings});
    void persistSettings(nextSettings);
  },

  updateTypography: (partial) => {
    const current = get().settings;
    const nextSettings: AppSettings = {
      ...current,
      typography: {
        ...current.typography,
        ...partial,
      },
      updatedAt: Date.now(),
    };
    set({settings: nextSettings});
    void persistSettings(nextSettings);
  },

  setActiveTafsirId: (activeTafsirId) => {
    const nextSettings: AppSettings = {
      ...get().settings,
      activeTafsirId,
      updatedAt: Date.now(),
    };
    set({settings: nextSettings});
    void persistSettings(nextSettings);
  },

  setSecondaryTafsirId: (secondaryTafsirId) => {
    const nextSettings: AppSettings = {
      ...get().settings,
      secondaryTafsirId,
      updatedAt: Date.now(),
    };
    set({settings: nextSettings});
    void persistSettings(nextSettings);
  },

  setCompareTafsirEnabled: (compareTafsirEnabled) => {
    const nextSettings: AppSettings = {
      ...get().settings,
      compareTafsirEnabled,
      updatedAt: Date.now(),
    };
    set({settings: nextSettings});
    void persistSettings(nextSettings);
  },

  setFollowAudioInSheet: (followAudioInSheet) => {
    const nextSettings: AppSettings = {
      ...get().settings,
      followAudioInSheet,
      updatedAt: Date.now(),
    };
    set({settings: nextSettings});
    void persistSettings(nextSettings);
  },

  setActiveReciterId: (activeReciterId) => {
    audioEngine.setReciter(activeReciterId);
    const nextSettings: AppSettings = {
      ...get().settings,
      activeReciterId,
      updatedAt: Date.now(),
    };
    set({settings: nextSettings});
    void persistSettings(nextSettings);
  },

  hydrateSettings: async () => {
    try {
      const [entry, progress] = await Promise.all([
        db.settings.get('primary'),
        hydrateReadingProgressFromDb(),
      ]);
      const currentRoute = readInitialRoute();
      const hasExplicitDeepLink =
        currentRoute.view === 'reader' && Boolean(currentRoute.page || (currentRoute.surah && currentRoute.ayah));

      const effectiveLR = progress.lastRead;
      if (entry?.value) {
        const migratedTheme = migrateThemeId(entry.value.theme);
        const merged: AppSettings = {
          ...DEFAULT_SETTINGS,
          ...entry.value,
          theme: migratedTheme,
          typography: {
            ...DEFAULT_SETTINGS.typography,
            ...entry.value.typography,
          },
          lastReadPage: effectiveLR?.pageNumber ?? entry.value.lastReadPage,
          lastReadAyahKey: effectiveLR
            ? `${effectiveLR.surahNumber}:${effectiveLR.ayahNumber}`
            : entry.value.lastReadAyahKey,
        };
        applyThemeToDom(merged.theme);
        applySeniorModeToDom(Boolean(merged.seniorMode));
        audioEngine.setReciter(merged.activeReciterId);
        audioEngine.setNormalizeVolume(merged.normalizeVolume);
        set((state) => ({
          settings: merged,
          currentPage: hasExplicitDeepLink
            ? state.currentPage
            : clampMushafPage(effectiveLR?.pageNumber ?? merged.lastReadPage),
          lastRead: effectiveLR ?? state.lastRead,
          hasSavedLastRead: Boolean(effectiveLR) || state.hasSavedLastRead,
          lastListened: progress.lastListened ?? state.lastListened,
          settingsHydrated: true,
        }));
        return;
      }
      if (effectiveLR || progress.lastListened) {
        set((state) => ({
          currentPage: hasExplicitDeepLink
            ? state.currentPage
            : clampMushafPage(effectiveLR?.pageNumber ?? state.currentPage),
          lastRead: effectiveLR ?? state.lastRead,
          hasSavedLastRead: Boolean(effectiveLR) || state.hasSavedLastRead,
          lastListened: progress.lastListened ?? state.lastListened,
          settingsHydrated: true,
        }));
        return;
      }
    } catch {
      // Keep default Night Ink settings cleanly
    }
    set({settingsHydrated: true});
  },

  setAudioState: (audio) => set({audio}),
}));
