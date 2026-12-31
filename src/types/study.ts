export type BookmarkTone =
  | 'brass'
  | 'teal'
  | 'terracotta'
  | 'indigo'
  | 'ink'
  | 'gold'
  | 'olive'
  | 'slate';

export interface SilkRibbonDefinition {
  id: string;
  labelAr: string;
  colorHex: string;
  isPreset: boolean;
  order: number;
  createdAt: number;
}

export interface BookmarkRecord {
  id: string; // "bm:{ribbonId}:{ayahKey}" or legacy "bm:{ayahKey}"
  ayahKey: string;
  surahNumber: number;
  ayahNumber: number;
  pageNumber: number;
  label: string;
  tone: BookmarkTone;
  ribbonId?: string;
  colorHex?: string;
  createdAt: number;
  updatedAt: number;
}

export interface NoteRecord {
  id: string; // uuid or "note:{ayahKey}:{ts}"
  ayahKey: string;
  surahNumber: number;
  ayahNumber: number;
  pageNumber: number;
  title?: string;
  body: string;
  tags?: string[];
  createdAt: number;
  updatedAt: number;
}

export type KhatmaKind = 'reading' | 'tadabbur' | 'ramadan' | 'custom';

export interface KhatmaPlanRecord {
  id: string;
  title: string;
  kind?: KhatmaKind;
  targetDays: number;
  startPage: number;
  currentPage: number;
  completedPages: number;
  totalPages: number; // 604
  pagesPerMinute?: number; // editable reading pace (default 0.5 => 2 min/page)
  dailyTargetPages?: number;
  targetEndDate?: number;
  dailyLog?: Record<string, number>; // "YYYY-MM-DD" => pages read
  voiceCompletedAyahKeys?: string[]; // ayahs already counted via Voice Echo/Reveal (no double-count)
  voiceCompletedPages?: number[]; // pages already committed via Voice Echo/Reveal (no double-count)
  voiceResumeAyahKey?: string; // last voice checkpoint inside this Khatma
  reminderEnabled?: boolean;
  reminderTime?: string; // "HH:MM"
  startedAt: number;
  updatedAt: number;
  isActive: boolean;
}

export type SrsQuality = 0 | 1 | 2 | 3 | 4 | 5;

export type HifzConfidence = 'easy' | 'medium' | 'hard';

export interface HifzSrsRecord {
  id: string; // "hifz:{ayahKey}"
  ayahKey: string;
  surahNumber: number;
  ayahNumber: number;
  easeFactor: number; // SM-2 default 2.5, min 1.3
  intervalDays: number;
  repetitions: number;
  lapses: number;
  dueAt: number;
  lastReviewedAt: number | null;
  status: 'new' | 'learning' | 'review' | 'mature';
  peekCount?: number;
  needsReinforcement?: boolean;
}

export interface SearchIndexRecord {
  id: string; // "{editionId}:{ayahKey}"
  editionId: string;
  ayahKey: string;
  surahNumber: number;
  ayahNumber: number;
  pageNumber: number;
  textNormalized: string; // stripped diacritics for instant offline search
  tokens: string[];
}
