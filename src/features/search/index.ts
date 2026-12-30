export {OfflineSearchPanel} from './components/OfflineSearchPanel';
export {
  CURATED_ROOTS,
  CURATED_TOPICS,
  SEARCH_INDEX_SOURCE_NOTE_AR,
  searchService,
  type RootEntry,
  type TopicEntry,
} from './services/searchService';
export {
  buildHighlightedSegments,
  normalizeArabicDeep,
  normalizeDigitsToAscii,
  parseSearchShortcut,
  runForgivingSearch,
  type HighlightSegment,
  type ScoredSearchHit,
  type SearchFilterOptions,
  type SearchShortcutTarget,
  type SearchableDoc,
} from './utils/searchNormalize';
