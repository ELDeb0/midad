export type TafsirCategory =
  | 'tafsir'
  | 'word-meaning'
  | 'asbab-al-nuzul'
  | 'irab'
  | 'translation';

export interface TafsirSource {
  id: string;
  category: TafsirCategory;
  nameAr: string;
  nameEn: string;
  authorAr: string;
  authorEn: string;
  language: 'ar' | 'en';
  direction: 'rtl' | 'ltr';
  apiSource: 'seed' | 'quran-com-v4' | 'alquran-cloud-v1';
  apiResourceId: string;
  attributionNote: string;
  licenseNote: string;
  isDefault?: boolean;
}

export interface TafsirEntryRecord {
  id: string; // "{sourceId}:{ayahKey}"
  sourceId: string;
  category: TafsirCategory;
  ayahKey: string; // "2:255"
  surahNumber: number;
  ayahNumber: number;
  language: 'ar' | 'en';
  direction: 'rtl' | 'ltr';
  text: string;
  attribution: string;
  cachedAt: number;
}

export interface WordMeaningRecord {
  id: string; // "{ayahKey}:{position}"
  ayahKey: string;
  position: number;
  wordUthmani: string;
  meaningAr: string;
  meaningEn?: string;
  root?: string;
  morphHintAr?: string;
  cachedAt: number;
}

export interface AsbabAlNuzulRecord {
  id: string; // "{sourceId}:{ayahKey}"
  sourceId: string;
  ayahKey: string;
  summaryAr: string;
  attribution: string;
  cachedAt: number;
}

export interface IrabEntryRecord {
  id: string; // "{sourceId}:{ayahKey}"
  sourceId: string;
  ayahKey: string;
  analysisAr: string;
  attribution: string;
  cachedAt: number;
}
