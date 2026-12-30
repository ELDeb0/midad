import {db} from '../../../db/schema';
import {ensureSeedDatabase} from '../../../db/seed';
import {getJuzForPage} from '../../../data/surahCatalog';
import type {NoteRecord} from '../../../types';
import {
  normalizeArabicDeep,
  runForgivingSearch,
  type ScoredSearchHit,
  type SearchFilterOptions,
  type SearchableDoc,
} from '../utils/searchNormalize';
import type {SearchWorkerRequest, SearchWorkerResponse} from '../workers/searchWorker';
import topicsAndRootsData from '../data/topicsAndRoots.json';

export interface TopicEntry {
  id: string;
  labelAr: string;
  summaryAr: string;
  ayahKeys: string[];
}

export interface RootEntry {
  id: string;
  rootAr: string;
  meaningAr: string;
  ayahKeys: string[];
}

export const SEARCH_INDEX_SOURCE_NOTE_AR: string = topicsAndRootsData.sourceNoteAr;
export const CURATED_TOPICS: readonly TopicEntry[] = topicsAndRootsData.topics;
export const CURATED_ROOTS: readonly RootEntry[] = topicsAndRootsData.roots;

let worker: Worker | null = null;
let fallbackDocs: SearchableDoc[] = [];
let loaded = false;
let reqCounter = 0;
const pending = new Map<number, (hits: ScoredSearchHit[]) => void>();

function initWorker(): Worker | null {
  if (typeof Worker === 'undefined') return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL('../workers/searchWorker.ts', import.meta.url), {
      type: 'module',
    });
    worker.addEventListener('message', (event: MessageEvent<SearchWorkerResponse>) => {
      const msg = event.data;
      if (msg.type === 'results') {
        const resolver = pending.get(msg.requestId);
        if (resolver) {
          pending.delete(msg.requestId);
          resolver(msg.hits);
        }
      }
    });
    return worker;
  } catch {
    return null;
  }
}

export const searchService = {
  async ensureIndexLoaded(): Promise<number> {
    await ensureSeedDatabase();
    const ayahs = await db.ayahs.toArray();
    const uniqueByKey = new Map<string, SearchableDoc>();
    for (const a of ayahs) {
      if (!uniqueByKey.has(a.ayahKey)) {
        uniqueByKey.set(a.ayahKey, {
          ayahKey: a.ayahKey,
          surahNumber: a.surahNumber,
          ayahNumber: a.ayahNumber,
          pageNumber: a.pageNumber,
          juzNumber: a.juzNumber || getJuzForPage(a.pageNumber),
          textUthmani: a.textUthmani,
          textNormalizedDeep: normalizeArabicDeep(a.textUthmani),
        });
      }
    }
    fallbackDocs = Array.from(uniqueByKey.values());
    loaded = true;

    const w = initWorker();
    if (w) {
      const payload: SearchWorkerRequest = {
        type: 'loadIndex',
        docs: fallbackDocs.map(({textNormalizedDeep: _ignore, ...rest}) => rest),
      };
      w.postMessage(payload);
    }
    return fallbackDocs.length;
  },

  async searchAyahs(options: SearchFilterOptions): Promise<ScoredSearchHit[]> {
    if (!loaded || fallbackDocs.length === 0) {
      await this.ensureIndexLoaded();
    }
    const w = initWorker();
    if (w) {
      const requestId = ++reqCounter;
      return new Promise<ScoredSearchHit[]>((resolve) => {
        pending.set(requestId, resolve);
        w.postMessage({type: 'search', requestId, options} satisfies SearchWorkerRequest);
        // Safety fallback if worker ever stalls
        setTimeout(() => {
          if (pending.has(requestId)) {
            pending.delete(requestId);
            resolve(runForgivingSearch(fallbackDocs, options));
          }
        }, 400);
      });
    }
    return runForgivingSearch(fallbackDocs, options);
  },

  async getDocsByAyahKeys(keys: readonly string[]): Promise<SearchableDoc[]> {
    if (!loaded || fallbackDocs.length === 0) {
      await this.ensureIndexLoaded();
    }
    const byKey = new Map(fallbackDocs.map((d) => [d.ayahKey, d]));
    const result: SearchableDoc[] = [];
    for (const k of keys) {
      const found = byKey.get(k);
      if (found) result.push(found);
    }
    return result;
  },

  async searchNotes(query: string): Promise<NoteRecord[]> {
    const normQ = normalizeArabicDeep(query);
    const notes = await db.notes.orderBy('updatedAt').reverse().toArray();
    if (!normQ) return notes;
    return notes.filter((n) => {
      const bodyMatch = normalizeArabicDeep(n.body).includes(normQ);
      const titleMatch = n.title ? normalizeArabicDeep(n.title).includes(normQ) : false;
      const tagMatch = (n.tags ?? []).some((t) => normalizeArabicDeep(t).includes(normQ));
      return bodyMatch || titleMatch || tagMatch || n.ayahKey.includes(query.trim());
    });
  },
};
