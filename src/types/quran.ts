export type RiwayahId = 'hafs' | 'warsh' | 'qaloon' | 'al-duri';

export type RevelationPlace = 'makkah' | 'madinah';

export type SajdahType = 'recommended' | 'obligatory';

export type QuranSourceProvider =
  | 'seed-kfgqpc'
  | 'tanzil'
  | 'quran-com-v4'
  | 'alquran-cloud-v1';

export interface SourceAttribution {
  provider: QuranSourceProvider;
  labelAr: string;
  labelEn: string;
  editionId: string;
  licenseNote: string;
  verificationNote: string;
  sourceUrl?: string;
}

export interface QuranEdition {
  id: string;
  riwayah: RiwayahId;
  nameAr: string;
  nameEn: string;
  scriptStyle: 'uthmani' | 'indopak' | 'imlaei';
  isDefault: boolean;
  isAvailableOffline: boolean;
  totalPages: number;
  source: SourceAttribution;
  checksumSha256?: string;
  lastVerifiedAt?: number;
}

export interface SurahMeta {
  number: number; // 1..114
  nameAr: string;
  nameSimple: string; // e.g., Al-Fatihah
  nameTranslatedEn: string;
  revelationPlace: RevelationPlace;
  revelationOrder: number;
  ayahCount: number;
  bismillahPre: boolean;
  pages: [number, number]; // Madani 15-line start..end (1..604)
  juzStart: number; // 1..30
}

export interface WordToken {
  position: number;
  ayahKey: string; // "surah:ayah", e.g., "2:255"
  textUthmani: string;
  textImlaei?: string;
  charType: 'word' | 'end' | 'pause';
  lineNumber: number; // 1..15 in Madani Mushaf
  pageNumber: number; // 1..604
  transliterationEn?: string;
  translationEn?: string;
  meaningAr?: string;
  root?: string;
}

export interface SajdahMarker {
  id: number;
  type: SajdahType;
}

export interface AyahRecord {
  id: string; // "{editionId}:{surah}:{ayah}"
  editionId: string;
  ayahKey: string; // "{surah}:{ayah}", e.g., "1:1"
  surahNumber: number;
  ayahNumber: number;
  globalAyahNumber: number; // 1..6236
  textUthmani: string;
  textNormalized: string; // diacritic-stripped for local Arabic search
  pageNumber: number; // 1..604
  juzNumber: number; // 1..30
  hizbNumber: number; // 1..60
  rubElHizbNumber: number; // 1..240
  manzilNumber: number; // 1..7
  rukuNumber: number;
  sajdah: SajdahMarker | null;
  words?: WordToken[];
  source: QuranSourceProvider;
  checksumSha256: string;
  cachedAt: number;
}

export interface MushafPageRecord {
  id: string; // "{editionId}:p{pageNumber}"
  editionId: string;
  pageNumber: number; // 1..604
  juzNumber: number;
  hizbNumber: number;
  rubElHizbNumber: number;
  surahNumbers: number[];
  ayahKeys: string[];
  linesPerPage: 15;
  checksumSha256: string;
  source: QuranSourceProvider;
  cachedAt: number;
}

export interface IntegrityReport {
  scope: 'seed' | 'page' | 'edition' | 'surah';
  targetId: string;
  totalAyahsChecked: number;
  validCount: number;
  mismatchedKeys: string[];
  digestSha256: string;
  verifiedAt: number;
  status: 'verified' | 'mismatch' | 'empty';
  surahsCount?: number;
  expectedSurahsCount?: number;
  expectedTotalAyahs?: number;
  pagesCount?: number;
  expectedPagesCount?: number;
  incompleteSurahs?: Array<{surah: number; cached: number; expected: number}>;
}
