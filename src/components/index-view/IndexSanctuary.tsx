import React, {useEffect, useMemo, useState} from 'react';
import {Bookmark, Search, Trash2} from 'lucide-react';
import {useLiveQuery} from 'dexie-react-hooks';
import {db} from '../../db/schema';
import {JUZ_START_PAGES, SURAH_CATALOG} from '../../data/surahCatalog';
import {OfflineSearchPanel} from '../../features/tools';
import type {IndexTabId} from '../../router/midadRouter';
import {formatMushafNumber, normalizeArabicForSearch} from '../../utils';

interface IndexSanctuaryProps {
  useArabicIndic: boolean;
  initialTab?: IndexTabId;
  initialSearchQuery?: string | null;
  onChangeTab?: (tab: IndexTabId) => void;
  onConsumeSearchQuery?: () => void;
  onOpenPage: (pageNumber: number, ayahKey?: string | null) => void;
}

type PlaceFilter = 'all' | 'makkah' | 'madinah';

/**
 * Unified Discovery Hub ("الفهرس"):
 * Clean top segmented tabs strictly limited to 4:
 *   السور | الأجزاء | الفواصل | البحث
 */
export const IndexSanctuary: React.FC<IndexSanctuaryProps> = ({
  useArabicIndic,
  initialTab = 'surahs',
  initialSearchQuery,
  onChangeTab,
  onConsumeSearchQuery,
  onOpenPage,
}) => {
  const [tab, setTab] = useState<IndexTabId>(initialTab);
  const [query, setQuery] = useState('');
  const [placeFilter, setPlaceFilter] = useState<PlaceFilter>('all');

  const bookmarks = useLiveQuery(() => db.bookmarks.orderBy('createdAt').reverse().toArray(), []) ?? [];
  const notes = useLiveQuery(() => db.notes.orderBy('updatedAt').reverse().toArray(), []) ?? [];

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (initialSearchQuery) {
      setTab('search');
    }
  }, [initialSearchQuery]);

  const handleSelectTab = (next: IndexTabId) => {
    setTab(next);
    onChangeTab?.(next);
  };

  const filteredSurahs = useMemo(() => {
    const q = normalizeArabicForSearch(query);
    const qLower = query.trim().toLowerCase();
    return SURAH_CATALOG.filter((s) => {
      if (placeFilter !== 'all' && s.revelationPlace !== placeFilter) return false;
      if (!qLower) return true;
      return (
        normalizeArabicForSearch(s.nameAr).includes(q) ||
        s.nameSimple.toLowerCase().includes(qLower) ||
        s.nameTranslatedEn.toLowerCase().includes(qLower) ||
        String(s.number) === qLower
      );
    });
  }, [query, placeFilter]);

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 md:px-10 pt-8 md:pt-12 pb-bottom-stack space-y-7">
      <header className="space-y-1.5">
        <h1 className="font-editorial text-3xl md:text-4xl font-bold text-ink">
          الفهرس
        </h1>
        <p className="text-sm text-ink-muted">
          السور والأجزاء وفق مصحف المدينة، مع فواصلك والبحث القرآني الشامل دون اتصال.
        </p>
      </header>

      {/* Clean 4-tab Discovery Bar */}
      <div
        role="tablist"
        aria-label="أقسام الفهرس"
        className="grid grid-cols-4 border-b border-hairline"
      >
        {(
          [
            ['surahs', 'السور'],
            ['juz', 'الأجزاء'],
            ['bookmarks', 'الفواصل'],
            ['search', 'البحث'],
          ] as const
        ).map(([id, label]) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => handleSelectTab(id)}
              className={`relative px-2 min-h-[48px] text-sm whitespace-nowrap transition-colors cursor-pointer ${
                active ? 'text-accent font-medium' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 inset-x-3 h-[2px] bg-[var(--midad-accent)] rounded-t-full"
                />
              )}
            </button>
          );
        })}
      </div>

      {tab === 'surahs' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="relative flex-1 max-w-md">
              <Search
                size={15}
                strokeWidth={1.4}
                className="absolute start-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
              />
              <label htmlFor="midad-surah-filter" className="sr-only">
                تصفية السور بالاسم أو الرقم
              </label>
              <input
                id="midad-surah-filter"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="ابحث باسم السورة أو رقمها..."
                className="w-full min-h-[48px] bg-sheet border border-hairline rounded-md ps-10 pe-4 text-sm text-ink placeholder:text-ink-muted"
              />
            </div>

            <div className="flex items-center gap-1 bg-sheet border border-hairline rounded-md p-1 self-start">
              {(
                [
                  ['all', 'الكل'],
                  ['makkah', 'مكية'],
                  ['madinah', 'مدنية'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPlaceFilter(id)}
                  className={`px-3.5 min-h-[40px] text-xs rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    placeFilter === id
                      ? 'bg-accent-soft text-accent font-medium'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <section
            aria-label="قائمة السور"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-0 border-t border-hairline"
          >
            {filteredSurahs.map((surah) => (
              <button
                key={surah.number}
                type="button"
                onClick={() => onOpenPage(surah.pages[0])}
                className="flex items-center justify-between gap-4 py-4 border-b border-hairline text-right hover:bg-[var(--midad-hover)] px-2 -mx-2 rounded transition-colors cursor-pointer min-h-[64px]"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <span className="font-mono-tabular bidi-ltr text-xs text-ink-muted w-7 text-center shrink-0">
                    {String(surah.number).padStart(2, '0')}
                  </span>
                  <div className="min-w-0">
                    <div className="font-editorial text-lg font-bold text-ink leading-tight truncate">
                      {surah.nameAr}
                    </div>
                    <div className="text-[11px] text-ink-muted mt-0.5 flex items-center gap-1.5">
                      <span>{surah.revelationPlace === 'makkah' ? 'مكية' : 'مدنية'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatMushafNumber(surah.ayahCount, useArabicIndic)} آية</span>
                    </div>
                  </div>
                </div>
                <div className="text-left shrink-0">
                  <span dir="ltr" className="bidi-ltr font-mono-tabular text-[11px] text-ink-muted block">
                    {surah.nameSimple}
                  </span>
                  <span className="text-[11px] text-accent">
                    ص {formatMushafNumber(surah.pages[0], useArabicIndic)}
                  </span>
                </div>
              </button>
            ))}
          </section>
        </div>
      )}

      {tab === 'juz' && (
        <section aria-label="أجزاء القرآن الكريم" className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-3">
          {JUZ_START_PAGES.map((startPage, idx) => (
            <button
              key={idx + 1}
              type="button"
              onClick={() => onOpenPage(startPage)}
              className="py-4 px-3 border border-hairline rounded-md text-center bg-sheet hover:bg-[var(--midad-hover)] transition-colors cursor-pointer min-h-[68px]"
              aria-label={`الجزء ${idx + 1} — صفحة ${startPage}`}
            >
              <span className="block font-editorial text-lg font-bold text-ink">
                الجزء {formatMushafNumber(idx + 1, useArabicIndic)}
              </span>
              <span className="block text-xs text-ink-muted mt-1">
                صفحة {formatMushafNumber(startPage, useArabicIndic)}
              </span>
            </button>
          ))}
        </section>
      )}

      {tab === 'bookmarks' && (
        <div className="space-y-8">
          <section aria-labelledby="bm-heading" className="space-y-4">
            <h2 id="bm-heading" className="text-base font-medium text-ink">
              الآيات المرجعية والفواصل
            </h2>
            {bookmarks.length === 0 ? (
              <div className="py-12 text-center border border-dashed border-hairline rounded-lg space-y-2">
                <Bookmark size={20} strokeWidth={1.35} className="mx-auto text-ink-muted" />
                <p className="text-sm text-ink-secondary">لا توجد فواصل محفوظة بعد.</p>
                <p className="text-xs text-ink-muted">
                  اضغط على أي آية داخل المصحف واختر «فاصل» للعودة إليها سريعاً.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[var(--midad-hairline)] bg-sheet border border-hairline rounded-lg px-5">
                {bookmarks.map((bm) => (
                  <li key={bm.id} className="py-4 flex items-center justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => onOpenPage(bm.pageNumber, bm.ayahKey)}
                      className="text-right min-w-0 flex-1 cursor-pointer hover:opacity-80 transition-opacity"
                    >
                      <p className="text-sm font-medium text-ink">{bm.label}</p>
                      <p className="text-xs text-ink-muted mt-1 flex items-center gap-2">
                        <span dir="ltr" className="bidi-ltr font-mono-tabular">
                          {bm.ayahKey}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>صفحة {formatMushafNumber(bm.pageNumber, useArabicIndic)}</span>
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void db.bookmarks.delete(bm.id)}
                      className="w-11 h-11 flex items-center justify-center rounded-md text-ink-muted hover:text-ink cursor-pointer shrink-0"
                      aria-label={`إزالة فاصل ${bm.label}`}
                    >
                      <Trash2 size={15} strokeWidth={1.4} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="saved-notes-heading" className="space-y-4">
            <h2 id="saved-notes-heading" className="text-base font-medium text-ink">
              الخواطر والتدبرات
            </h2>
            {notes.length === 0 ? (
              <p className="text-sm text-ink-muted">
                لم تدوّن أي خاطرة بعد. يمكنك إضافتها من شريط الآية داخل المصحف.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--midad-hairline)] bg-sheet border border-hairline rounded-lg px-5">
                {notes.map((n) => (
                  <li key={n.id} className="py-4 flex items-start justify-between gap-4">
                    <button
                      type="button"
                      onClick={() => onOpenPage(n.pageNumber, n.ayahKey)}
                      className="text-right flex-1 min-w-0 space-y-1.5 cursor-pointer hover:opacity-80 transition-opacity"
                    >
                      <p className="text-sm text-ink leading-relaxed whitespace-pre-wrap">{n.body}</p>
                      <p className="text-xs text-ink-muted flex items-center gap-2">
                        <span dir="ltr" className="bidi-ltr font-mono-tabular">
                          {n.ayahKey}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>صفحة {formatMushafNumber(n.pageNumber, useArabicIndic)}</span>
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => void db.notes.delete(n.id)}
                      className="w-11 h-11 flex items-center justify-center rounded-md text-ink-muted hover:text-ink cursor-pointer shrink-0"
                      aria-label="حذف الخاطرة"
                    >
                      <Trash2 size={15} strokeWidth={1.4} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}

      {tab === 'search' && (
        <OfflineSearchPanel
          useArabicIndic={useArabicIndic}
          initialQuery={initialSearchQuery}
          onConsumeInitialQuery={onConsumeSearchQuery}
          onOpenPage={onOpenPage}
        />
      )}
    </div>
  );
};
