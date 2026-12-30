import type {RiwayahId} from './quran';

export type ThemeMode = 'night' | 'parchment' | 'dawn' | 'oled';

export type ReadingMode = 'page' | 'verse';

export type TajweedMode = 'off' | 'color' | 'colorblind';

export type SwipeDirection = 'right-for-next' | 'left-for-next';

export interface TypographySettings {
  quranFontScale: number; // 1.0 = default editorial scale (0.85..1.5)
  tafsirFontScale: number; // 1.0 = default tafsir scale (0.85..1.4)
  translationFontScale: number; // 1.0 = default translation scale (0.85..1.4)
  lineHeightMultiplier: number; // 2.1..2.45 for crisp diacritic clearance
  showTranslation: boolean;
  showWordMeaningsOnTap: boolean;
  useArabicIndicNumerals: boolean;
}

export interface AppSettings {
  id: 'primary';
  theme: ThemeMode;
  readingMode: ReadingMode;
  twoPageSpread: boolean;
  tajweedMode: TajweedMode;
  activeEditionId: string;
  activeRiwayah: RiwayahId;
  activeTafsirId: string;
  secondaryTafsirId: string;
  compareTafsirEnabled: boolean;
  followAudioInSheet: boolean;
  activeTranslationId: string;
  activeReciterId: string;
  lastReadPage: number;
  lastReadAyahKey: string;
  typography: TypographySettings;
  keepScreenAwake: boolean;
  edgeTapNavigation: boolean;
  autoTurnPage: boolean;
  swipeDirection?: SwipeDirection;
  normalizeVolume: boolean;
  seniorMode?: boolean;
  updatedAt: number;
}

export interface PersistedSettingEntry {
  key: 'primary';
  value: AppSettings;
  updatedAt: number;
}

/**
 * Primary 4 calm navigation destinations:
 * - home: الرئيسية (Home Sanctuary)
 * - reader: المصحف (Mushaf reading canvas)
 * - index: الفهرس (Unified Discovery Hub: Surahs | Juz | Bookmarks | Search)
 * - more: المزيد (Grouped editorial list hub)
 *
 * Dedicated sub-pages reached cleanly from المزيد (each with RTL → Back header):
 * - khatma, hifz, reciters, notes, share, settings
 * - notFound: dignified theme-matched 404 screen
 */
export type AppView =
  | 'home'
  | 'reader'
  | 'index'
  | 'more'
  | 'khatma'
  | 'hifz'
  | 'reciters'
  | 'notes'
  | 'share'
  | 'settings'
  | 'notFound';
