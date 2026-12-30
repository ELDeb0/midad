import React, {useEffect, useMemo, useState} from 'react';
import {ArrowLeft, ChevronDown, Headphones, Search, SlidersHorizontal} from 'lucide-react';
import {SURAH_CATALOG} from '../../../data/surahCatalog';
import {audioEngine, quranRepository} from '../../../services';
import type {NoteRecord} from '../../../types';
import {formatMushafNumber} from '../../../utils';
import {
  buildHighlightedSegments,
  parseSearchShortcut,
  type ScoredSearchHit,
  type SearchableDoc,
} from '../utils/searchNormalize';
import {
  CURATED_ROOTS,
  CURATED_TOPICS,
  SEARCH_INDEX_SOURCE_NOTE_AR,
  searchService,
} from '../services/searchService';

type SearchMode = 'text' | 'root' | 'topic' | 'notes';

interface OfflineSearchPanelProps {
  useArabicIndic: boolean;
  initialQuery?: string | null;
  onConsumeInitialQuery?: () => void;
  onOpenPage: (pageNumber: number, ayahKey?: string | null) => void;
}

export const OfflineSearchPanel: React.FC<OfflineSearchPanelProps> = ({
  useArabicIndic,
  initialQuery,
  onConsumeInitialQuery,
  onOpenPage,
}) => {
  const [mode, setMode] = useState<SearchMode>('text');
  const [query, setQuery] = useState('');
  const [indexedCount, setIndexedCount] = useState<number>(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [surahFilter, setSurahFilter] = useState<number | null>(null);
  const [juzFilter, setJuzFilter] = useState<number | null>(null);

  const [hits, setHits] = useState<ScoredSearchHit[]>([]);
  const [activeTopicId, setActiveTopicId] = useState<string>(CURATED_TOPICS[0].id);
  const [activeRootId, setActiveRootId] = useState<string>(CURATED_ROOTS[0].id);
  const [curatedDocs, setCuratedDocs] = useState<SearchableDoc[]>([]);
  const [noteHits, setNoteHits] = useState<NoteRecord[]>([]);
  const [searching, setSearching] = useState(false);

  // Warm the offline index in the dedicated Web Worker on mount
  useEffect(() => {
    let active = true;
    void searchService.ensureIndexLoaded().then((count) => {
      if (active) setIndexedCount(count);
    });
    return () => {
      active = false;
    };
  }, []);

  // Support external search trigger (e.g. clicking a root inside the Study Sheet)
  useEffect(() => {
    if (!initialQuery) return;
    setMode('text');
    setQuery(initialQuery);
    onConsumeInitialQuery?.();
  }, [initialQuery, onConsumeInitialQuery]);

  const shortcut = useMemo(() => (mode === 'text' ? parseSearchShortcut(query) : null), [mode, query]);

  // Execute off-main-thread search smoothly with light debounce
  useEffect(() => {
    let active = true;
    if (mode === 'text') {
      if (query.trim().length < 2) {
        setHits([]);
        setSearching(false);
        return;
      }
      setSearching(true);
      const timer = setTimeout(() => {
        void searchService
          .searchAyahs({
            query,
            surahNumber: surahFilter,
            juzNumber: juzFilter,
            limit: 40,
          })
          .then((res) => {
            if (!active) return;
            setHits(res);
            setSearching(false);
          });
      }, 65);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }

    if (mode === 'topic') {
      const topic = CURATED_TOPICS.find((t) => t.id === activeTopicId) ?? CURATED_TOPICS[0];
      void searchService.getDocsByAyahKeys(topic.ayahKeys).then((docs) => {
        if (active) setCuratedDocs(docs);
      });
      return () => {
        active = false;
      };
    }

    if (mode === 'root') {
      const root = CURATED_ROOTS.find((r) => r.id === activeRootId) ?? CURATED_ROOTS[0];
      void searchService.getDocsByAyahKeys(root.ayahKeys).then((docs) => {
        if (active) setCuratedDocs(docs);
      });
      return () => {
        active = false;
      };
    }

    if (mode === 'notes') {
      void searchService.searchNotes(query).then((rows) => {
        if (active) setNoteHits(rows);
      });
      return () => {
        active = false;
      };
    }
  }, [mode, query, surahFilter, juzFilter, activeTopicId, activeRootId]);

  const renderAyahCard = (doc: SearchableDoc, highlightQuery: string) => {
    const surah = quranRepository.getSurahMeta(doc.surahNumber);
    const segments = highlightQuery
      ? buildHighlightedSegments(doc.textUthmani, highlightQuery)
      : [{text: doc.textUthmani, matched: false}];

    return (
      <li key={doc.ayahKey} className="py-5 space-y-3">
        <p className="font-quran text-2xl text-ink leading-[2.25]">
          {segments.map((seg, i) => (
            <span
              key={i}
              className={
                seg.matched
                  ? 'text-accent underline decoration-[var(--midad-accent)]/60 underline-offset-[6px]'
                  : undefined
              }
            >
              {seg.text}
              {i < segments.length - 1 ? ' ' : ''}
            </span>
          ))}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-ink-muted flex flex-wrap items-center gap-2">
            <span className="text-ink-secondary font-medium">
              {surah ? `سورة ${surah.nameAr}` : doc.ayahKey}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              الآية {formatMushafNumber(doc.ayahNumber, useArabicIndic)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              صفحة {formatMushafNumber(doc.pageNumber, useArabicIndic)}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              الجزء {formatMushafNumber(doc.juzNumber, useArabicIndic)}
            </span>
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void audioEngine.playAyah(doc.ayahKey)}
              className="inline-flex items-center gap-1.5 px-3 min-h-[34px] rounded-md border border-hairline text-xs text-ink-secondary hover:border-[var(--midad-accent)] hover:text-accent transition-colors cursor-pointer"
            >
              <Headphones size={13} strokeWidth={1.5} />
              <span>استماع</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenPage(doc.pageNumber, doc.ayahKey)}
              className="inline-flex items-center gap-1.5 px-3 min-h-[34px] rounded-md border border-hairline text-xs text-accent hover:border-[var(--midad-accent)] hover:bg-accent-soft transition-colors cursor-pointer"
            >
              <span>الانتقال للموضع</span>
              <ArrowLeft size={13} strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </li>
    );
  };

  return (
    <section aria-label="محرّك البحث القرآني المتسامح دون اتصال" className="space-y-5">
      {/* Mode switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="أنماط البحث">
          {(
            [
              ['text', 'بحث نصي'],
              ['root', 'بالجذر'],
              ['topic', 'بالموضوع'],
              ['notes', 'تأمّلاتي'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              onClick={() => setMode(id)}
              className={`px-3 min-h-[36px] text-xs rounded-md border transition-colors cursor-pointer ${
                mode === id
                  ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                  : 'border-hairline text-ink-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === 'text' && (
          <button
            type="button"
            onClick={() => setFiltersOpen((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs rounded-md border transition-colors cursor-pointer ${
              filtersOpen || surahFilter || juzFilter
                ? 'border-[var(--midad-accent)] text-accent bg-accent-soft'
                : 'border-hairline text-ink-muted hover:text-ink'
            }`}
          >
            <SlidersHorizontal size={13} strokeWidth={1.5} />
            <span>تصفية السورة / الجزء</span>
          </button>
        )}
      </div>

      {/* Main Search Input */}
      {(mode === 'text' || mode === 'notes') && (
        <div className="space-y-2.5">
          <div className="relative">
            <Search
              size={16}
              strokeWidth={1.45}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
            />
            <label htmlFor="midad-offline-search" className="sr-only">
              ابحث في القرآن دون اتصال
            </label>
            <input
              id="midad-offline-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                mode === 'notes'
                  ? 'ابحث في تأمّلاتك وملاحظاتك المحفوظة...'
                  : 'ابحث بكلمة، أو اكتب اختصاراً مثل 2:255 أو ص 50 أو جزء 30 أو الكهف 10'
              }
              className="w-full min-h-[48px] bg-sheet border border-hairline focus:border-[var(--midad-accent)] focus:outline-none rounded-md pr-11 pl-4 text-sm text-ink placeholder:text-ink-muted transition-colors"
            />
          </div>

          {shortcut && (
            <button
              type="button"
              onClick={() => onOpenPage(shortcut.pageNumber, shortcut.ayahKey ?? null)}
              className="w-full px-4 min-h-[46px] rounded-md border border-[var(--midad-accent)]/65 bg-accent-soft text-accent text-xs font-medium flex items-center justify-between gap-3 hover:opacity-90 transition-opacity cursor-pointer"
            >
              <span>{shortcut.labelAr}</span>
              <span className="inline-flex items-center gap-1">
                <span>انتقال فوري</span>
                <ArrowLeft size={13} strokeWidth={1.6} />
              </span>
            </button>
          )}
        </div>
      )}

      {/* Surah & Juz Filters */}
      {mode === 'text' && filtersOpen && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-lg bg-sheet border border-hairline">
          <label className="space-y-1 text-xs text-ink-muted">
            <span>تضييق داخل سورة</span>
            <div className="relative">
              <select
                value={surahFilter ?? ''}
                onChange={(e) => setSurahFilter(e.target.value ? Number(e.target.value) : null)}
                className="w-full min-h-[40px] px-3 pl-8 rounded-md bg-canvas border border-hairline text-xs text-ink appearance-none cursor-pointer focus:border-[var(--midad-accent)] focus:outline-none"
              >
                <option value="">كل السور</option>
                {SURAH_CATALOG.map((s) => (
                  <option key={s.number} value={s.number}>
                    {formatMushafNumber(s.number, useArabicIndic)}. سورة {s.nameAr}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={14}
                strokeWidth={1.6}
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted"
              />
            </div>
          </label>

          <label className="space-y-1 text-xs text-ink-muted">
            <span>تضييق داخل جزء</span>
            <div className="relative">
              <select
                value={juzFilter ?? ''}
                onChange={(e) => setJuzFilter(e.target.value ? Number(e.target.value) : null)}
                className="w-full min-h-[40px] px-3 pl-8 rounded-md bg-canvas border border-hairline text-xs text-ink appearance-none cursor-pointer focus:border-[var(--midad-accent)] focus:outline-none"
              >
                <option value="">كل الأجزاء</option>
                {Array.from({length: 30}, (_, idx) => idx + 1).map((j) => (
                  <option key={j} value={j}>
                    الجزء {formatMushafNumber(j, useArabicIndic)}
                  </option>
                ))}
              </select>
              <ChevronDown
                size={14}
                strokeWidth={1.6}
                aria-hidden="true"
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-muted"
              />
            </div>
          </label>
        </div>
      )}

      {/* TEXT MODE RESULTS */}
      {mode === 'text' && (
        <div className="space-y-3">
          {query.trim().length < 2 ? (
            <div className="bg-sheet border border-hairline rounded-lg p-5 space-y-3">
              <p className="text-xs text-ink-secondary leading-relaxed">
                يعمل البحث داخل فهرس جهازك ({formatMushafNumber(indexedCount, useArabicIndic)} آية محفوظة محلياً) عبر خيط معالجة خلفي لتبقى الكتابة سلسة دون أي تقطيع. يُطبّع التشكيل والهمزات والمدود والإملاء العثماني (مثل: الصلاة/الصلوة، الرحمن/الرحمٰن، السماوات/السموت).
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-ink-muted">اختصارات سريعة:</span>
                {['2:255', '٢:٢٥٥', 'ص 50', 'جزء 30', 'الكهف 10', 'الرحمن'].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setQuery(sample)}
                    className="px-2.5 min-h-[30px] rounded border border-hairline text-ink-secondary hover:border-[var(--midad-accent)] hover:text-accent cursor-pointer transition-colors"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          ) : searching ? (
            <p className="text-xs text-ink-muted py-6 text-center">جارٍ البحث بهدوء...</p>
          ) : hits.length === 0 && !shortcut ? (
            <p className="text-sm text-ink-muted py-8 text-center bg-sheet border border-hairline rounded-lg px-4">
              لا توجد نتائج مطابقة داخل الصفحات المحفوظة محلياً حتى الآن.
            </p>
          ) : hits.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs text-ink-muted">
                النتائج: {formatMushafNumber(hits.length, useArabicIndic)}
              </p>
              <ul className="divide-y divide-[var(--midad-hairline)] bg-sheet border border-hairline rounded-lg px-5">
                {hits.map((h) => renderAyahCard(h.doc, query))}
              </ul>
            </div>
          ) : null}
        </div>
      )}

      {/* ROOT MODE */}
      {mode === 'root' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {CURATED_ROOTS.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setActiveRootId(r.id)}
                className={`px-3 min-h-[36px] text-xs rounded-md border cursor-pointer transition-colors ${
                  activeRootId === r.id
                    ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                    : 'border-hairline bg-sheet text-ink-secondary hover:text-ink'
                }`}
              >
                {r.rootAr}
              </button>
            ))}
          </div>
          {(() => {
            const selected = CURATED_ROOTS.find((r) => r.id === activeRootId) ?? CURATED_ROOTS[0];
            return (
              <div className="space-y-3">
                <p className="text-xs text-ink-secondary">{selected.meaningAr}</p>
                {curatedDocs.length === 0 ? (
                  <p className="text-xs text-ink-muted py-6 text-center bg-sheet border border-hairline rounded-lg">
                    افتح الصفحات المرتبطة بهذا الجذر عند الاتصال ليُحفظ نصها محلياً، ثم ستظهر هنا دون اتصال.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--midad-hairline)] bg-sheet border border-hairline rounded-lg px-5">
                    {curatedDocs.map((d) => renderAyahCard(d, ''))}
                  </ul>
                )}
              </div>
            );
          })()}
          <p className="text-[11px] text-ink-muted">{SEARCH_INDEX_SOURCE_NOTE_AR}</p>
        </div>
      )}

      {/* TOPIC MODE */}
      {mode === 'topic' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-1.5">
            {CURATED_TOPICS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTopicId(t.id)}
                className={`px-3 min-h-[36px] text-xs rounded-md border cursor-pointer transition-colors ${
                  activeTopicId === t.id
                    ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                    : 'border-hairline bg-sheet text-ink-secondary hover:text-ink'
                }`}
              >
                {t.labelAr}
              </button>
            ))}
          </div>
          {(() => {
            const selected =
              CURATED_TOPICS.find((t) => t.id === activeTopicId) ?? CURATED_TOPICS[0];
            return (
              <div className="space-y-3">
                <p className="text-xs text-ink-secondary">{selected.summaryAr}</p>
                {curatedDocs.length === 0 ? (
                  <p className="text-xs text-ink-muted py-6 text-center bg-sheet border border-hairline rounded-lg">
                    لا تتوفر آيات هذا الموضوع في الذاكرة المحلية بعد.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--midad-hairline)] bg-sheet border border-hairline rounded-lg px-5">
                    {curatedDocs.map((d) => renderAyahCard(d, ''))}
                  </ul>
                )}
              </div>
            );
          })()}
          <p className="text-[11px] text-ink-muted">{SEARCH_INDEX_SOURCE_NOTE_AR}</p>
        </div>
      )}

      {/* PERSONAL NOTES MODE */}
      {mode === 'notes' && (
        <div>
          {noteHits.length === 0 ? (
            <p className="text-sm text-ink-muted py-8 text-center bg-sheet border border-hairline rounded-lg px-4">
              {query.trim()
                ? 'لا توجد تأمّلات مطابقة لهذا البحث.'
                : 'لا توجد تأمّلات محفوظة بعد. انقر على أي آية داخل المصحف واختر «ملاحظة» لتدوين خاطرتك محلياً.'}
            </p>
          ) : (
            <ul className="divide-y divide-[var(--midad-hairline)] bg-sheet border border-hairline rounded-lg px-5">
              {noteHits.map((n) => {
                const s = quranRepository.getSurahMeta(n.surahNumber);
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => onOpenPage(n.pageNumber, n.ayahKey)}
                      className="w-full text-right py-4 space-y-1.5 hover:opacity-80 transition-opacity cursor-pointer"
                    >
                      <p className="text-sm text-ink leading-[1.9] whitespace-pre-wrap">{n.body}</p>
                      <p className="text-xs text-ink-muted flex flex-wrap items-center gap-2">
                        <span>{s ? `سورة ${s.nameAr}` : n.ayahKey}</span>
                        <span aria-hidden="true">·</span>
                        <span dir="ltr" className="bidi-ltr font-mono-tabular text-[11px]">
                          {n.ayahKey}
                        </span>
                      </p>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};
