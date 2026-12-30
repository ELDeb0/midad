import React, {useEffect, useMemo, useState} from 'react';
import {useLiveQuery} from 'dexie-react-hooks';
import {db} from '../../db/schema';
import {quranRepository} from '../../services';
import type {TypographySettings} from '../../types';
import {HifzRevisionPanel, MutashabihatModal} from '../../features/hifz';
import {
  KhatmaPlannerPanel,
  OfflineSearchPanel,
  ShareCardStudio,
} from '../../features/tools';

interface ToolsSanctuaryProps {
  lastReadPage: number;
  activeTafsirId: string;
  typography: TypographySettings;
  pendingSearchQuery?: string | null;
  onConsumePendingSearch?: () => void;
  onOpenPage: (pageNumber: number, ayahKey?: string | null) => void;
}

type ToolsTab = 'search' | 'notes' | 'khatma' | 'hifz' | 'share';

/**
 * Calm editorial Tools Sanctuary ("الأدوات"):
 * Houses the Forgiving Offline Search Engine, Compassionate Elastic Khatma Planner,
 * Studio-Grade Ayah Share Card Designer, searchable Tadabbur Reflections, and Hifz Revision Queue.
 */
export const ToolsSanctuary: React.FC<ToolsSanctuaryProps> = ({
  lastReadPage,
  activeTafsirId,
  typography,
  pendingSearchQuery,
  onConsumePendingSearch,
  onOpenPage,
}) => {
  const [activeTab, setActiveTab] = useState<ToolsTab>('search');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [mutashabihatKey, setMutashabihatKey] = useState<string | null>(null);

  const allNotes = useLiveQuery(() => db.notes.orderBy('updatedAt').reverse().toArray(), []) ?? [];

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    for (const n of allNotes) {
      for (const t of n.tags ?? []) set.add(t);
    }
    return Array.from(set);
  }, [allNotes]);

  useEffect(() => {
    if (!pendingSearchQuery) return;
    setActiveTab('search');
  }, [pendingSearchQuery]);

  return (
    <div
      className={`mx-auto px-5 md:px-10 pt-8 md:pt-14 pb-32 md:pb-20 space-y-8 ${
        activeTab === 'share' ? 'max-w-5xl' : 'max-w-3xl'
      }`}
    >
      <header className="space-y-2">
        <h1 className="font-editorial text-3xl md:text-4xl font-bold text-ink">
          الأدوات
        </h1>
        <p className="text-sm text-ink-muted">
          البحث القرآني دون اتصال، ومخطّط الختمة المرن، واستوديو بطاقة الآية، والتأمّلات، والحفظ.
        </p>
      </header>

      {/* Clean segmented tab bar */}
      <div
        role="tablist"
        aria-label="أقسام الأدوات"
        className="flex items-center gap-1 border-b border-hairline overflow-x-auto"
      >
        {(
          [
            ['search', 'البحث المحلي'],
            ['khatma', 'الختمة'],
            ['share', 'بطاقة آية'],
            ['hifz', 'الحفظ'],
            ['notes', 'التأمّلات'],
          ] as const
        ).map(([id, label]) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(id)}
              className={`relative px-4 min-h-[48px] text-sm whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active ? 'text-accent font-medium' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 inset-x-2 h-[1.5px] bg-[var(--midad-accent)]"
                />
              )}
            </button>
          );
        })}
      </div>

      {activeTab === 'search' && (
        <OfflineSearchPanel
          useArabicIndic={typography.useArabicIndicNumerals}
          initialQuery={pendingSearchQuery}
          onConsumeInitialQuery={onConsumePendingSearch}
          onOpenPage={onOpenPage}
        />
      )}

      {activeTab === 'khatma' && (
        <KhatmaPlannerPanel
          lastReadPage={lastReadPage}
          useArabicIndic={typography.useArabicIndicNumerals}
          onOpenPage={(pg) => onOpenPage(pg)}
        />
      )}

      {activeTab === 'share' && (
        <ShareCardStudio
          activeTafsirId={activeTafsirId}
          useArabicIndic={typography.useArabicIndicNumerals}
        />
      )}

      {activeTab === 'hifz' && (
        <HifzRevisionPanel
          useArabicIndic={typography.useArabicIndicNumerals}
          onOpenPage={onOpenPage}
          onOpenMutashabihat={setMutashabihatKey}
        />
      )}

      {activeTab === 'notes' && (
        <section aria-label="سجل التأمّلات والخواطر" className="space-y-4">
          {availableTags.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setActiveTag(null)}
                className={`px-3 min-h-[32px] text-xs rounded-md border cursor-pointer ${
                  activeTag === null
                    ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                    : 'border-hairline text-ink-muted hover:text-ink'
                }`}
              >
                الكل
              </button>
              {availableTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setActiveTag(activeTag === tag ? null : tag)}
                  className={`px-3 min-h-[32px] text-xs rounded-md border cursor-pointer ${
                    activeTag === tag
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                      : 'border-hairline text-ink-muted hover:text-ink'
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          )}

          {allNotes.length === 0 ? (
            <p className="text-sm text-ink-muted py-10 text-center bg-sheet border border-hairline rounded-lg px-4">
              لا توجد تأمّلات محفوظة بعد. انقر على أي آية داخل المصحف واختر «ملاحظة» لتدوين خاطرتك محلياً.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--midad-hairline)] bg-sheet border border-hairline rounded-lg px-5">
              {allNotes
                .filter((n) => !activeTag || (n.tags ?? []).includes(activeTag))
                .map((n) => {
                  const s = quranRepository.getSurahMeta(n.surahNumber);
                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => onOpenPage(n.pageNumber, n.ayahKey)}
                        className="w-full text-right py-4 space-y-1.5 hover:opacity-80 transition-opacity cursor-pointer"
                      >
                        <p className="text-sm text-ink leading-[1.9] whitespace-pre-wrap">
                          {n.body}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                          <span>{s ? `سورة ${s.nameAr}` : n.ayahKey}</span>
                          <span aria-hidden="true">·</span>
                          <span dir="ltr" className="bidi-ltr font-mono-tabular text-[11px]">
                            {n.ayahKey}
                          </span>
                          {n.tags?.map((t) => (
                            <span key={t} className="text-accent text-[11px]">
                              {t}
                            </span>
                          ))}
                        </div>
                      </button>
                    </li>
                  );
                })}
            </ul>
          )}
        </section>
      )}

      <MutashabihatModal
        ayahKey={mutashabihatKey}
        useArabicIndic={typography.useArabicIndicNumerals}
        onJumpToPage={(pg, key) => onOpenPage(pg, key)}
        onClose={() => setMutashabihatKey(null)}
      />
    </div>
  );
};
