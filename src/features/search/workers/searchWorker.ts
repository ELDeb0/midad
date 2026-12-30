import {
  normalizeArabicDeep,
  runForgivingSearch,
  type ScoredSearchHit,
  type SearchFilterOptions,
  type SearchableDoc,
} from '../utils/searchNormalize';

export type SearchWorkerRequest =
  | {
      type: 'loadIndex';
      docs: Array<{
        ayahKey: string;
        surahNumber: number;
        ayahNumber: number;
        pageNumber: number;
        juzNumber: number;
        textUthmani: string;
      }>;
    }
  | {
      type: 'search';
      requestId: number;
      options: SearchFilterOptions;
    };

export type SearchWorkerResponse =
  | {type: 'indexReady'; count: number}
  | {type: 'results'; requestId: number; hits: ScoredSearchHit[]};

let indexedDocs: SearchableDoc[] = [];

self.addEventListener('message', (event: MessageEvent<SearchWorkerRequest>) => {
  const msg = event.data;
  if (msg.type === 'loadIndex') {
    indexedDocs = msg.docs.map((d) => ({
      ...d,
      textNormalizedDeep: normalizeArabicDeep(d.textUthmani),
    }));
    const reply: SearchWorkerResponse = {type: 'indexReady', count: indexedDocs.length};
    self.postMessage(reply);
    return;
  }

  if (msg.type === 'search') {
    const hits = runForgivingSearch(indexedDocs, msg.options);
    const reply: SearchWorkerResponse = {type: 'results', requestId: msg.requestId, hits};
    self.postMessage(reply);
  }
});
