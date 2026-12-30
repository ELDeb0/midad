import React, {useEffect, useState} from 'react';
import {ChevronDown, Columns2, CloudDownload} from 'lucide-react';
import {tafsirRepository} from '../../../../services';
import type {TafsirEntryRecord} from '../../../../types';

interface TafsirStudyTabProps {
  ayahKey: string;
  primarySourceId: string;
  secondarySourceId: string;
  compareEnabled: boolean;
  tafsirFontScale: number;
  onChangePrimarySource: (sourceId: string) => void;
  onChangeSecondarySource: (sourceId: string) => void;
  onToggleCompare: () => void;
  onChangeFontScale: (scale: number) => void;
}

/**
 * Tafsir tab ("التفسير") with scholarly attribution header, independent font slider,
 * and Side-by-Side Comparison Mode (dual-column on wide screens / stacked cleanly on mobile).
 */
export const TafsirStudyTab: React.FC<TafsirStudyTabProps> = ({
  ayahKey,
  primarySourceId,
  secondarySourceId,
  compareEnabled,
  tafsirFontScale,
  onChangePrimarySource,
  onChangeSecondarySource,
  onToggleCompare,
  onChangeFontScale,
}) => {
  const sources = tafsirRepository.listSources('tafsir');
  const [primaryEntry, setPrimaryEntry] = useState<TafsirEntryRecord | null>(null);
  const [secondaryEntry, setSecondaryEntry] = useState<TafsirEntryRecord | null>(null);
  const [loadingPrimary, setLoadingPrimary] = useState(false);
  const [loadingSecondary, setLoadingSecondary] = useState(false);

  const loadSource = async (
    sourceId: string,
    allowNetwork: boolean,
    setEntry: (v: TafsirEntryRecord | null) => void,
    setLoading: (b: boolean) => void
  ) => {
    setLoading(true);
    const rec = await tafsirRepository.getEntry(ayahKey, sourceId, {allowNetwork});
    setEntry(rec);
    setLoading(false);
  };

  useEffect(() => {
    void loadSource(primarySourceId, false, setPrimaryEntry, setLoadingPrimary);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ayahKey, primarySourceId]);

  useEffect(() => {
    if (!compareEnabled) return;
    void loadSource(secondarySourceId, false, setSecondaryEntry, setLoadingSecondary);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ayahKey, secondarySourceId, compareEnabled]);

  const primaryMeta = tafsirRepository.getSource(primarySourceId);
  const secondaryMeta = tafsirRepository.getSource(secondarySourceId);

  return (
    <div className="space-y-4">
      {/* Controls row */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          onClick={onToggleCompare}
          aria-pressed={compareEnabled}
          className={`inline-flex items-center gap-1.5 px-3 min-h-[36px] text-xs rounded-md border transition-colors cursor-pointer ${
            compareEnabled
              ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
              : 'border-hairline bg-canvas text-ink-secondary hover:text-ink'
          }`}
        >
          <Columns2 size={13} strokeWidth={1.45} />
          <span>مقارنة تفسيرين</span>
        </button>

        <div className="flex items-center gap-2">
          <label htmlFor="sheet-tafsir-scale" className="text-[11px] text-ink-muted">
            حجم النص
          </label>
          <input
            id="sheet-tafsir-scale"
            type="range"
            min={0.85}
            max={1.4}
            step={0.05}
            value={tafsirFontScale}
            onChange={(e) => onChangeFontScale(Number(e.target.value))}
            className="midad-slider w-20 cursor-pointer"
          />
        </div>
      </div>

      {/* Single or Side-by-Side Comparison Panels */}
      <div className={compareEnabled ? 'grid grid-cols-1 xl:grid-cols-2 gap-3.5' : 'space-y-3.5'}>
        <TafsirColumn
          id="primary-tafsir-select"
          label="التفسير الأساسي"
          sourceId={primarySourceId}
          sourceName={primaryMeta?.nameAr}
          authorAr={primaryMeta?.authorAr}
          sources={sources}
          entry={primaryEntry}
          loading={loadingPrimary}
          fontScale={tafsirFontScale}
          onChangeSource={onChangePrimarySource}
          onFetchOffline={() =>
            void loadSource(primarySourceId, true, setPrimaryEntry, setLoadingPrimary)
          }
        />

        {compareEnabled && (
          <TafsirColumn
            id="secondary-tafsir-select"
            label="التفسير المقارن"
            sourceId={secondarySourceId}
            sourceName={secondaryMeta?.nameAr}
            authorAr={secondaryMeta?.authorAr}
            sources={sources}
            entry={secondaryEntry}
            loading={loadingSecondary}
            fontScale={tafsirFontScale}
            onChangeSource={onChangeSecondarySource}
            onFetchOffline={() =>
              void loadSource(secondarySourceId, true, setSecondaryEntry, setLoadingSecondary)
            }
          />
        )}
      </div>
    </div>
  );
};

interface TafsirColumnProps {
  id: string;
  label: string;
  sourceId: string;
  sourceName?: string;
  authorAr?: string;
  sources: ReturnType<typeof tafsirRepository.listSources>;
  entry: TafsirEntryRecord | null;
  loading: boolean;
  fontScale: number;
  onChangeSource: (id: string) => void;
  onFetchOffline: () => void;
}

const TafsirColumn: React.FC<TafsirColumnProps> = ({
  id,
  label,
  sourceId,
  authorAr,
  sources,
  entry,
  loading,
  fontScale,
  onChangeSource,
  onFetchOffline,
}) => (
  <article className="p-4 rounded-lg bg-canvas border border-hairline space-y-3">
    <div className="space-y-2 pb-2.5 border-b border-hairline">
      <div className="relative inline-flex items-center">
        <label htmlFor={id} className="sr-only">
          {label}
        </label>
        <select
          id={id}
          value={sourceId}
          onChange={(e) => onChangeSource(e.target.value)}
          className="appearance-none text-xs font-medium text-ink bg-sheet border border-hairline rounded-md pr-2.5 pl-6 min-h-[34px] cursor-pointer"
        >
          {sources.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nameAr}
            </option>
          ))}
        </select>
        <ChevronDown
          size={12}
          strokeWidth={1.5}
          aria-hidden="true"
          className="pointer-events-none absolute left-2 text-ink-muted"
        />
      </div>
      {authorAr && <p className="text-[11px] text-ink-muted leading-snug">{authorAr}</p>}
    </div>

    {loading ? (
      <p className="text-xs text-ink-muted py-4">جارٍ جلب التفسير وحفظه محلياً...</p>
    ) : entry ? (
      <div className="space-y-2">
        <p
          className="text-ink-secondary leading-[2] whitespace-pre-wrap"
          style={{fontSize: `${0.92 * fontScale}rem`}}
        >
          {entry.text}
        </p>
        <p className="text-[11px] text-ink-muted pt-1 border-t border-hairline">
          {entry.attribution}
        </p>
      </div>
    ) : (
      <div className="py-4 space-y-3 text-center">
        <p className="text-xs text-ink-muted leading-relaxed">
          هذا التفسير غير محفوظ محلياً لهذه الآية بعد. يمكنك جلبه وحفظه دائماً على جهازك عند الاتصال.
        </p>
        <button
          type="button"
          onClick={onFetchOffline}
          className="inline-flex items-center gap-1.5 px-3.5 min-h-[38px] text-xs font-medium rounded-md border border-hairline-strong text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
        >
          <CloudDownload size={13} strokeWidth={1.45} />
          <span>جلب وحفظ للقراءة دون اتصال</span>
        </button>
      </div>
    )}
  </article>
);
