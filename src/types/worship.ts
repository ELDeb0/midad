export type AdhkarCategoryId =
  | 'morning'
  | 'evening'
  | 'sleep'
  | 'wakeup'
  | 'post-prayer'
  | 'ramadan'
  | 'travel'
  | 'istikhara'
  | 'khatm-quran'
  | 'adhan-mosque'
  | 'home-restroom'
  | 'distress';

export interface DhikrItem {
  id: string;
  categoryId: AdhkarCategoryId;
  textAr: string;
  /** Optional concise Arabic subtitle / header label (e.g., for İstikhara guide steps) */
  titleAr?: string;
  /** Verified repetition count */
  repeatCount: number;
  /** Exact authentic source reference (e.g., صحيح البخاري ٦٣٠٦) */
  sourceAr: string;
  /** Brief calm virtue / benefit note */
  virtueAr?: string;
  /** Optional editorial clarification (e.g., khatm dua scholarly note) */
  noteAr?: string;
}

export interface AdhkarCategory {
  id: AdhkarCategoryId;
  titleAr: string;
  subtitleAr: string;
  group: 'primary' | 'occasion' | 'extra';
  recommendedWindow?: 'morning' | 'evening' | 'post-prayer' | 'sleep' | 'wakeup';
  items: DhikrItem[];
  guideStepsAr?: string[];
  scholarlyNoteAr?: string;
}

export interface AdhkarProgressRecord {
  id: string; // "{dateKey}:{categoryId}"
  dateKey: string; // "YYYY-MM-DD" or "ruqyah:session"
  categoryId: AdhkarCategoryId | 'ruqyah';
  /** Maps dhikrId -> completed count */
  counts: Record<string, number>;
  completed: boolean;
  updatedAt: number;
}

export type DailyWirdKind = 'pages' | 'minutes' | 'surah';

export interface DailyWirdRecord {
  id: 'primary';
  kind: DailyWirdKind;
  targetValue: number; // pages count or minutes count
  targetLabelAr: string; // e.g. "صفحتان يومياً", "سورة الملك", "١٥ دقيقة قراءة"
  linkedSurahNumber?: number;
  linkedPageNumber?: number;
  /** DateKey -> achieved count */
  log: Record<string, number>;
  updatedAt: number;
}

export type PrayerName = 'fajr' | 'sunrise' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
export type FardPrayerName = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';
export type SunnahPrayerName = 'fajr_sunnah' | 'duha' | 'dhuhr_sunnah' | 'maghrib_sunnah' | 'isha_sunnah' | 'witr';
export type PrayerStatus = 'on_time' | 'done' | 'missed';

export type PrayerLocationSource = 'manual' | 'search' | 'gps';

export interface PrayerCityOption {
  id: string;
  countryAr: string;
  countryEn: string;
  cityAr: string;
  cityEn: string;
  lat: number;
  lng: number;
  timezone: string;
  defaultMethodId: number;
  countryCode?: string;
  countryNameAr?: string;
  regionNameAr?: string;
  cityNameAr?: string;
  calculationMethod?: string;
  madhab?: 'shafi' | 'hanafi';
  source?: PrayerLocationSource;
  updatedAt?: number;
}

export interface SavedPrayerLocation extends PrayerCityOption {
  countryCode: string;
  countryNameAr: string;
  regionNameAr: string;
  cityNameAr: string;
  calculationMethod: string;
  madhab?: 'shafi' | 'hanafi';
  source: PrayerLocationSource;
  updatedAt: number;
}

export interface PrayerLocationCacheRecord {
  id: string; // `${countryCode || 'GLOBAL'}:${normalizedQuery}`
  countryCode: string;
  query: string;
  items: SavedPrayerLocation[];
  updatedAt: number;
}

export interface PrayerSettings {
  location: SavedPrayerLocation | null;
  methodId: number; // AlAdhan calculation method (e.g. 5=Egypt, 4=Umm Al-Qura, 3=MWL)
  calculationMethod?: string;
  asrSchool: 0 | 1; // 0=Shafi/Maliki/Hanbali, 1=Hanafi
  madhab?: 'shafi' | 'hanafi';
  hijriOffset: number; // -2..+2
  minuteOffsets: Record<PrayerName, number>;
  postPrayerWindowMinutes: 45 | 90 | 0; // 0 = until next fard prayer
  eveningAdhkarStart: 'asr' | 'maghrib';
  morningAdhkarCutoff: 'dhuhr' | 'asr' | 'maghrib';
  notificationsEnabled: boolean;
  updatedAt: number;
}

export interface PrayerDaySchedule {
  dateKey: string; // "YYYY-MM-DD"
  gregorianLabelAr: string;
  hijriDay: number;
  hijriMonthNumber: number;
  hijriMonthAr: string;
  hijriYear: number;
  weekdayIndex: number; // 0=Sun..6=Sat
  timings: Record<PrayerName, string>; // "HH:MM" 24-hour local
}

export interface PrayerMonthCacheRecord {
  id: string; // "{locationId}:{YYYY}-{MM}:m{methodId}:s{asrSchool}"
  locationId: string;
  year: number;
  month: number;
  methodId: number;
  asrSchool: 0 | 1;
  days: PrayerDaySchedule[];
  fetchedAt: number;
}

export interface PrayerLogRecord {
  id: string; // "YYYY-MM-DD"
  dateKey: string;
  fard: Partial<Record<FardPrayerName, PrayerStatus>>;
  sunnah: Partial<Record<SunnahPrayerName, boolean>>;
  postPrayerTasbihDone: Partial<Record<FardPrayerName, boolean>>;
  updatedAt: number;
}

export type OfflinePackId =
  | 'core-quran'
  | 'adhkar-pack'
  | 'prayer-month'
  | `tafsir:${string}`
  | `audio:${string}`;

export interface OfflineManifestRecord {
  id: string;
  category: 'core' | 'tafsir' | 'adhkar' | 'prayer' | 'audio';
  labelAr: string;
  status: 'idle' | 'downloading' | 'paused' | 'complete' | 'error';
  completedItems: number;
  totalItems: number;
  estimatedBytes: number;
  actualBytes: number;
  /** Last completed item index/key for resumable queue checkpointing */
  checkpointKey?: string;
  updatedAt: number;
}
