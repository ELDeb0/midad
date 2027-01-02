import Dexie, {type Table} from 'dexie';
import type {
  AdhkarProgressRecord,
  AsbabAlNuzulRecord,
  AudioCacheManifestRecord,
  AyahRecord,
  AyahTimingRecord,
  BookmarkRecord,
  DailyWirdRecord,
  HifzSrsRecord,
  IrabEntryRecord,
  KhatmaPlanRecord,
  MushafPageRecord,
  NoteRecord,
  OfflineManifestRecord,
  PersistedAudioResumeEntry,
  PersistedSettingEntry,
  PrayerLocationCacheRecord,
  PrayerLogRecord,
  PrayerMonthCacheRecord,
  QuranEdition,
  ReciterCatalogCacheEntry,
  ReciterUserPrefsEntry,
  SearchIndexRecord,
  SilkRibbonDefinition,
  TafsirEntryRecord,
  WordMeaningRecord,
} from '../types';

export interface AppMetaRecord {
  key: string;
  value: unknown;
  updatedAt: number;
}

export interface WaqfAnchorPoint {
  endWordIndex: number;
  endMs: number;
}

export interface WaqfAnchorRecord {
  ayahKey: string;
  audioUrl: string;
  durationMs: number;
  anchors: WaqfAnchorPoint[];
  updatedAt: number;
}

export const MIDAD_DB_NAME = 'midad_sanctuary_db';
export const MIDAD_DB_VERSION = 9;

/**
 * Offline-first IndexedDB schema for Midad.
 * All worship content, study records, audio manifests, and user preferences
 * live strictly on the user's device — zero telemetry, zero remote tracking.
 */
export class MidadDatabase extends Dexie {
  editions!: Table<QuranEdition, string>;
  ayahs!: Table<AyahRecord, string>;
  pages!: Table<MushafPageRecord, string>;
  tafsirEntries!: Table<TafsirEntryRecord, string>;
  wordMeanings!: Table<WordMeaningRecord, string>;
  asbabAlNuzul!: Table<AsbabAlNuzulRecord, string>;
  irabEntries!: Table<IrabEntryRecord, string>;
  searchIndex!: Table<SearchIndexRecord, string>;
  audioManifest!: Table<AudioCacheManifestRecord, string>;
  bookmarks!: Table<BookmarkRecord, string>;
  silkRibbons!: Table<SilkRibbonDefinition, string>;
  notes!: Table<NoteRecord, string>;
  khatmaPlans!: Table<KhatmaPlanRecord, string>;
  hifzSrs!: Table<HifzSrsRecord, string>;
  audioResume!: Table<PersistedAudioResumeEntry, string>;
  reciterCatalog!: Table<ReciterCatalogCacheEntry, string>;
  reciterPrefs!: Table<ReciterUserPrefsEntry, string>;
  appMeta!: Table<AppMetaRecord, string>;
  settings!: Table<PersistedSettingEntry, string>;
  adhkarProgress!: Table<AdhkarProgressRecord, string>;
  dailyWird!: Table<DailyWirdRecord, string>;
  prayerCache!: Table<PrayerMonthCacheRecord, string>;
  prayerLocationCache!: Table<PrayerLocationCacheRecord, string>;
  prayerLog!: Table<PrayerLogRecord, string>;
  offlineManifest!: Table<OfflineManifestRecord, string>;
  ayahTimings!: Table<AyahTimingRecord, string>;
  waqfAnchors!: Table<WaqfAnchorRecord, string>;

  constructor(dbName: string = MIDAD_DB_NAME) {
    super(dbName);

    this.version(1).stores({
      editions: 'id, riwayah, isDefault, isAvailableOffline',
      ayahs:
        'id, [editionId+pageNumber], [editionId+surahNumber], [editionId+ayahKey], ayahKey, surahNumber, pageNumber, juzNumber, hizbNumber, globalAyahNumber',
      pages: 'id, [editionId+pageNumber], editionId, pageNumber, juzNumber',
      tafsirEntries:
        'id, [sourceId+ayahKey], [sourceId+surahNumber], sourceId, category, ayahKey',
      wordMeanings: 'id, ayahKey, position',
      asbabAlNuzul: 'id, sourceId, ayahKey',
      irabEntries: 'id, sourceId, ayahKey',
      searchIndex: 'id, editionId, ayahKey, surahNumber, pageNumber, *tokens',
      audioManifest:
        'id, [reciterId+bitrate+surahNumber], reciterId, surahNumber, ayahKey, status',
      bookmarks: 'id, ayahKey, surahNumber, pageNumber, tone, createdAt',
      notes: 'id, ayahKey, surahNumber, pageNumber, updatedAt',
      khatmaPlans: 'id, isActive, updatedAt',
      hifzSrs: 'id, ayahKey, surahNumber, status, dueAt',
      settings: 'key, updatedAt',
    });

    this.version(2).stores({
      bookmarks: 'id, ayahKey, ribbonId, surahNumber, pageNumber, tone, createdAt',
      silkRibbons: 'id, order, isPreset',
      notes: 'id, ayahKey, surahNumber, pageNumber, *tags, updatedAt',
    });

    this.version(3).stores({
      audioResume: 'id, updatedAt',
    });

    this.version(4).stores({
      reciterCatalog: 'id, updatedAt',
      reciterPrefs: 'id, updatedAt',
    });

    this.version(5).stores({
      appMeta: 'key, updatedAt',
    });

    this.version(6).stores({
      adhkarProgress: 'id, dateKey, categoryId, completed, updatedAt',
      dailyWird: 'id, updatedAt',
      prayerCache: 'id, locationId, year, month, fetchedAt',
      prayerLog: 'id, dateKey, updatedAt',
      offlineManifest: 'id, category, status, updatedAt',
    });

    this.version(7).stores({
      ayahTimings: 'id, reciterId, surahNumber, source, updatedAt',
    });

    this.version(8).stores({
      waqfAnchors: 'ayahKey, updatedAt',
    });

    this.version(MIDAD_DB_VERSION).stores({
      prayerLocationCache: 'id, countryCode, updatedAt',
    });

    // Multi-tab upgrade safety: yield cleanly so a newer tab/update never hangs
    this.on('versionchange', () => {
      this.close();
    });
  }
}

export const db = new MidadDatabase();
