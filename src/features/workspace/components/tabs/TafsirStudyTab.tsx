import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ChevronDown, Columns2, CloudDownload, RefreshCw} from 'lucide-react';
import {tafsirRepository, type TafsirErrorKind} from '../../../../services/tafsirRepository';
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

interface ColumnState {
  entry: TafsirEntryRecord | null;
  loading: boolean;
  errorKind: TafsirErrorKind | null;
}

function getErrorCopy(kind: TafsirErrorKind | null): string {
  switch (kind) {
    case 'offline':
      return 'لا يوجد اتصال بالإنترنت حالياً وهذا التفسير غير محفوظ لهذه الآية بعد.';
    case 'timeout':
      return 'استغرق جلب التفسير وقتاً أطول من المعتاد. تحقّق من الاتصال وأعد المحاولة.';
    case 'http':
      return 'تعذّر الوصول إلى مصدر التفسير في هذه اللحظة. يمكنك إعادة المحاولة بعد قليل.';
    case 'empty':
      return 'لم يتوفّر نص تفسير منفصل لهذه الآية في المصدر المختار.';
    default:
      return 'هذا التفسير غير محفوظ محلياً لهذه الآية بعد. يمكنك جلبه وحفظه دائماً على جهازك عند الاتصال.';
  }
}

/**
 * Tafsir tab ("التفسير") with scholarly attribution header, independent font slider,
 * AbortController race cancellation, clean paragraph rendering (zero raw HTML),
 * and Side-by-Side Comparison Mode.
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
  const [primary, setPrimary] = useState<ColumnState>({entry: null, loading: false, errorKind: null});
  const [secondary, setSecondary] = useState<ColumnState>({entry: null, loading: false, errorKind: null});

  const primaryAbortRef = useRef<AbortController | null>(null);
  const secondaryAbortRef = useRef<AbortController | null>(null);

  const runFetch = useCallback(
    async (
      sourceId: string,
      allowNetwork: boolean,
      abortRef: React.MutableRefObject<AbortController | null>,
      setter: React.Dispatch<React.SetStateAction<ColumnState>>
    ) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setter((prev) => ({entry: prev.entry?.ayahKey === ayahKey && prev.entry?.sourceId === sourceId ? prev.entry : null, loading: true, errorKind: null}));
      const res = await tafsirRepository.getEntryWithStatus(ayahKey, sourceId, {
        allowNetwork,
        signal: controller.signal,
      });

      if (controller.signal.aborted || res.errorKind === 'aborted') return;
      setter({entry: res.entry, loading: false, errorKind: res.errorKind});
    },
    [ayahKey]
  );

  useEffect(() => {
    void runFetch(primarySourceId, true, primaryAbortRef, setPrimary);
    return () => {
      primaryAbortRef.current?.abort();
    };
  }, [ayahKey, primarySourceId, runFetch]);

  useEffect(() => {
    if (!compareEnabled) {
      secondaryAbortRef.current?.abort();
      return;
    }
    void runFetch(secondarySourceId, true, secondaryAbortRef, setSecondary);
    return () => {
      secondaryAbortRef.current?.abort();
    };
  }, [ayahKey, secondarySourceId, compareEnabled, runFetch]);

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
          className={`inline-flex items-center gap-1.5 px-3 min-h-[38px] text-xs rounded-md border transition-colors cursor-pointer ${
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
          authorAr={primaryMeta?.authorAr}
          sources={sources}
          state={primary}
          fontScale={tafsirFontScale}
          onChangeSource={onChangePrimarySource}
          onRetry={() => void runFetch(primarySourceId, true, primaryAbortRef, setPrimary)}
        />

        {compareEnabled && (
          <TafsirColumn
            id="secondary-tafsir-select"
            label="التفسير المقارن"
            sourceId={secondarySourceId}
            authorAr={secondaryMeta?.authorAr}
            sources={sources}
            state={secondary}
            fontScale={tafsirFontScale}
            onChangeSource={onChangeSecondarySource}
            onRetry={() => void runFetch(secondarySourceId, true, secondaryAbortRef, setSecondary)}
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
  authorAr?: string;
  sources: ReturnType<typeof tafsirRepository.listSources>;
  state: ColumnState;
  fontScale: number;
  onChangeSource: (id: string) => void;
  onRetry: () => void;
}

const TafsirColumn: React.FC<TafsirColumnProps> = ({
  id,
  label,
  sourceId,
  authorAr,
  sources,
  state,
  fontScale,
  onChangeSource,
  onRetry,
}) => {
  const {entry, loading, errorKind} = state;
  const paragraphs = entry
    ? entry.text
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
    : [];

  return (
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
            className="appearance-none text-xs font-medium text-ink bg-sheet border border-hairline rounded-md pr-2.5 pl-6 min-h-[38px] cursor-pointer focus:border-[var(--midad-accent)] focus:outline-none"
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

      {loading && !entry ? (
        <div role="status" aria-label="جارٍ تحميل التفسير" className="space-y-2.5 py-2 animate-pulse">
          <div className="h-3.5 w-11/12 rounded bg-[var(--midad-hairline)]" />
          <div className="h-3.5 w-full rounded bg-[var(--midad-hairline)]" />
          <div className="h-3.5 w-5/6 rounded bg-[var(--midad-hairline)]" />
          <div className="h-3.5 w-3/4 rounded bg-[var(--midad-hairline)]" />
          <p className="pt-1 text-[11px] text-ink-muted">جارٍ جلب التفسير وحفظه محلياً...</p>
        </div>
      ) : entry ? (
        <div className="space-y-3">
          <div
            className="space-y-3 text-ink-secondary leading-[2.05]"
            style={{fontSize: `${0.92 * fontScale}rem`}}
          >
            {paragraphs.map((para, idx) => (
              <p key={idx} className="whitespace-pre-line">
                {para}
              </p>
            ))}
          </div>
          <p className="text-[11px] text-ink-muted pt-2 border-t border-hairline">
            {entry.attribution}
          </p>
        </div>
      ) : (
        <div className="py-5 space-y-3 text-center">
          <p className="text-xs text-ink-muted leading-relaxed">{getErrorCopy(errorKind)}</p>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-4 min-h-[44px] text-xs font-medium rounded-full border border-hairline-strong text-ink hover:border-[var(--midad-accent)] hover:text-accent transition-colors cursor-pointer"
          >
            {errorKind ? (
              <RefreshCw size={13} strokeWidth={1.5} />
            ) : (
              <CloudDownload size={13} strokeWidth={1.5} />
            )}
            <span>{errorKind ? 'إعادة المحاولة' : 'جلب وحفظ للقراءة دون اتصال'}</span>
          </button>
        </div>
      )}
    </article>
  );
};
