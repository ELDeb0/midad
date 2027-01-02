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
 * Primary 5 calm balanced navigation destinations:
 * - home: الرئيسية (Home Sanctuary)
 * - reader: المصحف (Mushaf reading canvas)
 * - adhkar: الأذكار (Adhkar & Duas Sanctuary + Animated Tasbih)
 * - prayer: الصلاة (Prayer Times & Daily/Weekly Tracker)
 * - more: المزيد (Grouped editorial list hub including الفهرس والبحث)
 *
 * Dedicated sub-pages reached cleanly with RTL → Back header:
 * - index, khatma, hifz, reciters, downloads, notes, share, settings, account
 * - notFound: dignified theme-matched 404 screen
 */
export type AppView =
  | 'home'
  | 'reader'
  | 'index'
  | 'adhkar'
  | 'ruqyah'
  | 'display'
  | 'prayer'
  | 'downloads'
  | 'more'
  | 'khatma'
  | 'hifz'
  | 'reciters'
  | 'notes'
  | 'share'
  | 'settings'
  | 'account'
  | 'forgotPassword'
  | 'authAction'
  | 'feedback'
  | 'feedbackInbox'
  | 'sadaqah'
  | 'sadaqahSubmit'
  | 'sadaqahReview'
  | 'notFound';
