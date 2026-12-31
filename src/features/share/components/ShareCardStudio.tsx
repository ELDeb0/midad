import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  AlignCenter,
  AlignJustify,
  Check,
  ChevronDown,
  Copy,
  Download,
  Loader2,
  RotateCcw,
  Share2,
} from 'lucide-react';
import {clipboardBridge, shareBridge} from '../../../platform/nativeBridge';
import {quranRepository, tafsirRepository, getTranslationErrorMessageAr} from '../../../services';
import type {AyahRecord} from '../../../types';
import {CONTEMPLATION_VERSES, formatMushafNumber} from '../../../utils';
import {buildSharePayload} from '../../workspace/utils/shareFormat';
import {
  SHARE_ASPECT_RATIOS,
  SHARE_TEMPLATES,
  buildShareFilename,
  formatArabicCitation,
  getAspectSpec,
  type ShareAspectRatio,
  type ShareTemplateId,
  type ShareTextAlign,
} from '../utils/cardTemplates';
import {canvasToPngBlob, renderShareCardToCanvas} from '../utils/renderShareCanvas';

interface ShareCardStudioProps {
  /** Preloaded ayahs when triggered from the Mushaf Reader; optional in standalone mode. */
  preloadedAyahs?: AyahRecord[];
  activeTafsirId: string;
  useArabicIndic?: boolean;
  defaultTemplateId?: ShareTemplateId;
  /** Compact mode when rendered inside a modal dialog. */
  inModal?: boolean;
  /** Optional callback to open the calm How-to-Share guide. */
  onOpenGuide?: () => void;
}

export const ShareCardStudio: React.FC<ShareCardStudioProps> = ({
  preloadedAyahs,
  activeTafsirId,
  useArabicIndic = true,
  defaultTemplateId = 'night',
  inModal = false,
  onOpenGuide,
}) => {
  const [selectedPresetKey, setSelectedPresetKey] = useState<string>(
    CONTEMPLATION_VERSES[0].ayahKey
  );
  const [templateId, setTemplateId] = useState<ShareTemplateId>(defaultTemplateId);
  const [aspectRatio, setAspectRatio] = useState<ShareAspectRatio>('9:16');
  const [textAlign, setTextAlign] = useState<ShareTextAlign>('center');
  const [textScale, setTextScale] = useState(1);
  const [showTranslation, setShowTranslation] = useState(false);
  const [showTafsir, setShowTafsir] = useState(false);

  const [tafsirState, setTafsirState] = useState<{
    loading: boolean;
    text: string;
    sourceName: string;
    error: string | null;
  }>({
    loading: false,
    text: '',
    sourceName: 'التفسير الميسر',
    error: null,
  });

  const [translationState, setTranslationState] = useState<{
    loading: boolean;
    text: string;
    credit: string;
    error: string | null;
  }>({
    loading: false,
    text: '',
    credit: 'Saheeh International',
    error: null,
  });

  const [copied, setCopied] = useState(false);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const tafsirAbortRef = useRef<AbortController | null>(null);
  const translationAbortRef = useRef<AbortController | null>(null);

  const isPreloaded = Boolean(preloadedAyahs && preloadedAyahs.length > 0);
  const activePreset =
    CONTEMPLATION_VERSES.find((v) => v.ayahKey === selectedPresetKey) ?? CONTEMPLATION_VERSES[0];

  const verseData = useMemo(() => {
    if (isPreloaded && preloadedAyahs) {
      const first = preloadedAyahs[0];
      const last = preloadedAyahs[preloadedAyahs.length - 1];
      const surah = quranRepository.getSurahMeta(first.surahNumber);
      const surahNameAr = surah?.nameAr ?? `${first.surahNumber}`;
      const surahNameSimple = surah?.nameSimple ?? `surah-${first.surahNumber}`;
      const firstNum = formatMushafNumber(first.ayahNumber, useArabicIndic);
      const lastNum = formatMushafNumber(last.ayahNumber, useArabicIndic);
      return {
        ayahKey: first.ayahKey,
        ayahKeys: preloadedAyahs.map((a) => a.ayahKey),
        ayahTexts: preloadedAyahs.map((a) => a.textUthmani),
        verseJoined: preloadedAyahs.map((a) => a.textUthmani).join(' '),
        surahNameAr,
        surahNameSimple,
        firstAyahNumber: first.ayahNumber,
        lastAyahNumber: last.ayahNumber,
        citationText: formatArabicCitation(
          surahNameAr,
          firstNum,
          lastNum,
          first.ayahNumber !== last.ayahNumber
        ),
        fallbackTranslation: '',
      };
    }

    const [sNumStr, aNumStr] = activePreset.ayahKey.split(':');
    const sNum = Number(sNumStr) || 1;
    const aNum = Number(aNumStr) || activePreset.ayahNumber;
    const surah = quranRepository.getSurahMeta(sNum);
    const numAr = formatMushafNumber(aNum, useArabicIndic);
    return {
      ayahKey: activePreset.ayahKey,
      ayahKeys: [activePreset.ayahKey],
      ayahTexts: [activePreset.textUthmani],
      verseJoined: activePreset.textUthmani,
      surahNameAr: activePreset.surahNameAr,
      surahNameSimple: surah?.nameSimple ?? `surah-${sNum}`,
      firstAyahNumber: aNum,
      lastAyahNumber: aNum,
      citationText: formatArabicCitation(activePreset.surahNameAr, numAr, numAr, false),
      fallbackTranslation: activePreset.translationEn,
    };
  }, [isPreloaded, preloadedAyahs, activePreset, useArabicIndic]);

  const ayahKeysSig = verseData.ayahKeys.join(',');

  const loadTafsir = useCallback(async () => {
    tafsirAbortRef.current?.abort();
    const controller = new AbortController();
    tafsirAbortRef.current = controller;

    const sourceName = tafsirRepository.getSource(activeTafsirId)?.nameAr ?? 'التفسير الميسر';
    setTafsirState((prev) => ({
      ...prev,
      loading: true,
      sourceName,
      error: null,
    }));

    const keys = ayahKeysSig ? ayahKeysSig.split(',') : [];
    const results = await Promise.allSettled(
      keys.map((key) =>
        tafsirRepository.getEntryWithStatus(key, activeTafsirId, {
          allowNetwork: true,
          signal: controller.signal,
        })
      )
    );
    if (controller.signal.aborted) return;

    const texts: string[] = [];
    let failed = false;
    for (const r of results) {
      if (r.status === 'fulfilled') {
        if (r.value.errorKind === 'aborted') return;
        const txt = r.value.entry?.text?.trim();
        if (txt) texts.push(txt);
        else failed = true;
      } else {
        failed = true;
      }
    }

    const joined = texts.join(' ');
    setTafsirState({
      loading: false,
      text: joined,
      sourceName,
      error: !joined && failed ? 'تعذّر تحميل التفسير حالياً.' : null,
    });
  }, [ayahKeysSig, activeTafsirId]);

  const loadTranslation = useCallback(async () => {
    translationAbortRef.current?.abort();
    const controller = new AbortController();
    translationAbortRef.current = controller;

    const credit = tafsirRepository.getSource('sahih-en')?.authorEn ?? 'Saheeh International';
    setTranslationState((prev) => ({
      ...prev,
      loading: true,
      credit,
      error: null,
    }));

    const keys = ayahKeysSig ? ayahKeysSig.split(',') : [];
    const results = await Promise.allSettled(
      keys.map((key) =>
        tafsirRepository.getEntryWithStatus(key, 'sahih-en', {
          allowNetwork: true,
          signal: controller.signal,
        })
      )
    );
    if (controller.signal.aborted) return;

    const texts: string[] = [];
    let lastErrKind: import('../../../services/tafsirRepository').TafsirErrorKind | null = null;
    for (const r of results) {
      if (r.status === 'fulfilled') {
        if (r.value.errorKind === 'aborted') return;
        const txt = r.value.entry?.text?.trim();
        if (txt) texts.push(txt);
        else if (r.value.errorKind) lastErrKind = r.value.errorKind;
      } else {
        lastErrKind = 'http';
      }
    }

    const joined = texts.join(' ') || verseData.fallbackTranslation.trim();
    setTranslationState({
      loading: false,
      text: joined,
      credit,
      error: !joined ? getTranslationErrorMessageAr(lastErrKind) : null,
    });
  }, [ayahKeysSig, verseData.fallbackTranslation]);

  // Parallel independent loading keyed to current verse selection via Promise.allSettled
  useEffect(() => {
    void Promise.allSettled([loadTafsir(), loadTranslation()]);
    return () => {
      tafsirAbortRef.current?.abort();
      translationAbortRef.current?.abort();
    };
  }, [loadTafsir, loadTranslation]);

  const buildRenderOptions = useCallback(
    () => ({
      verseText: verseData.verseJoined,
      citationText: verseData.citationText,
      templateId,
      aspectRatio,
      textAlign,
      textScale,
      showTranslation,
      translationText: translationState.text,
      translationCredit: translationState.credit,
      showTafsir,
      tafsirText: tafsirState.text,
      tafsirSourceName: tafsirState.sourceName,
    }),
    [
      verseData.verseJoined,
      verseData.citationText,
      templateId,
      aspectRatio,
      textAlign,
      textScale,
      showTranslation,
      translationState.text,
      translationState.credit,
      showTafsir,
      tafsirState.text,
      tafsirState.sourceName,
    ]
  );

  // Re-render live canvas on every change (exact native pixel dimensions)
  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    let active = true;
    const draw = async () => {
      if (!active) return;
      await renderShareCardToCanvas(canvas, buildRenderOptions());
    };
    void draw();
    return () => {
      active = false;
    };
  }, [buildRenderOptions]);

  const formattedTextPayload = useMemo(
    () =>
      buildSharePayload({
        ayahTexts: verseData.ayahTexts,
        surahNameAr: verseData.surahNameAr,
        firstAyahNumber: verseData.firstAyahNumber,
        lastAyahNumber: verseData.lastAyahNumber,
        includeTafsir: showTafsir,
        tafsirText: tafsirState.text,
        tafsirSource: tafsirState.sourceName,
        includeTranslation: showTranslation,
        translationText: translationState.text,
        translationSource: translationState.credit,
        stripTashkeel: false,
      }),
    [
      verseData,
      showTafsir,
      tafsirState.text,
      tafsirState.sourceName,
      showTranslation,
      translationState.text,
      translationState.credit,
    ]
  );

  const exportFilename = buildShareFilename(
    verseData.surahNameSimple,
    verseData.firstAyahNumber,
    verseData.lastAyahNumber,
    aspectRatio
  );

  const triggerBlobDownload = (blob: Blob | null, canvas: HTMLCanvasElement): boolean => {
    try {
      const url = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png', 1);
      const a = document.createElement('a');
      a.href = url;
      a.download = exportFilename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      if (blob) {
        window.setTimeout(() => URL.revokeObjectURL(url), 4000);
      }
      return true;
    } catch {
      return false;
    }
  };

  const handleDownloadPng = async () => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    setExporting(true);
    try {
      await renderShareCardToCanvas(canvas, buildRenderOptions());
      const blob = await canvasToPngBlob(canvas);
      const ok = triggerBlobDownload(blob, canvas);
      setShareStatus(
        ok ? 'حُفظت البطاقة بدقة عالية.' : 'تعذّر تصدير الصورة على هذا المتصفح — يمكنك نسخ النص.'
      );
      window.setTimeout(() => setShareStatus(null), 3200);
    } catch {
      setShareStatus('تعذّر إنشاء الصورة حالياً — يمكنك إعادة المحاولة أو نسخ النص.');
      window.setTimeout(() => setShareStatus(null), 3200);
    } finally {
      setExporting(false);
    }
  };

  const handleNativeShare = async () => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    setExporting(true);
    try {
      await renderShareCardToCanvas(canvas, buildRenderOptions());
      const blob = await canvasToPngBlob(canvas);
      const file =
        blob && typeof File !== 'undefined'
          ? new File([blob], exportFilename, {type: 'image/png'})
          : null;

      // Guard Web Share Level 2 file sharing explicitly
      const canShareFile =
        Boolean(file) &&
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({files: [file!]});

      if (canShareFile && file) {
        const outcome = await shareBridge.share({
          files: [file],
          title: `مِداد — ${verseData.citationText}`,
          text: formattedTextPayload,
        });
        if (outcome === 'shared') {
          setShareStatus('تمت المشاركة بنجاح.');
          window.setTimeout(() => setShareStatus(null), 2800);
          return;
        }
        if (outcome === 'cancelled') {
          return;
        }
      }

      // Smooth fallback for desktop / unsupported file sharing / NotAllowedError
      const saved = triggerBlobDownload(blob, canvas);
      if (saved) {
        setShareStatus('حُفظت الصورة جاهزةً للمشاركة (المشاركة المباشرة غير مدعومة هنا).');
      } else {
        const copiedOk = await clipboardBridge.copyText(formattedTextPayload);
        setShareStatus(copiedOk ? 'نُسخ النص مع المرجع.' : 'تعذّرت المشاركة في هذا المتصفح.');
      }
      window.setTimeout(() => setShareStatus(null), 3400);
    } catch (err) {
      // User dismissed share sheet silently; fall back for any other failure
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const saved = triggerBlobDownload(null, canvas);
      setShareStatus(
        saved ? 'حُفظت الصورة جاهزةً للمشاركة.' : 'تعذّرت المشاركة المباشرة — يمكنك نسخ النص.'
      );
      window.setTimeout(() => setShareStatus(null), 3400);
    } finally {
      setExporting(false);
    }
  };

  const handleCopyText = async () => {
    const ok = await clipboardBridge.copyText(formattedTextPayload);
    if (ok) {
      setCopied(true);
      setShareStatus('نُسخ نص الآية مع المرجع.');
      window.setTimeout(() => {
        setCopied(false);
        setShareStatus(null);
      }, 2200);
    } else {
      setShareStatus('تعذّر النسخ التلقائي في هذا المتصفح.');
      window.setTimeout(() => setShareStatus(null), 2800);
    }
  };

  const aspectSpec = getAspectSpec(aspectRatio);

  return (
    <div
      className={
        inModal
          ? 'grid grid-cols-1 lg:grid-cols-[1.06fr_0.94fr] gap-6 items-start'
          : 'grid grid-cols-1 lg:grid-cols-[1.08fr_0.92fr] gap-7 items-start'
      }
    >
      {/* Live Exact-Ratio Canvas Preview */}
      <div className="bg-sheet border border-hairline rounded-lg p-5 flex flex-col items-center justify-center gap-3">
        <div
          className="w-full flex items-center justify-center"
          style={{minHeight: inModal ? '300px' : '380px'}}
        >
          <div
            className="rounded-md overflow-hidden border border-hairline bg-canvas shadow-md"
            style={{
              aspectRatio: aspectSpec.cssAspect,
              maxWidth: '100%',
              maxHeight: inModal ? '54dvh' : '480px',
              width: aspectRatio === '16:9' ? '100%' : 'auto',
              height: aspectRatio === '16:9' ? 'auto' : inModal ? '54dvh' : '480px',
            }}
          >
            <canvas
              ref={previewCanvasRef}
              aria-label={`معاينة بطاقة ${verseData.citationText}`}
              className="w-full h-full block"
            />
          </div>
        </div>
        <p className="text-[11px] text-ink-muted text-center">
          معاينة مطابقة للتصدير بدقة{' '}
          <span dir="ltr" className="bidi-ltr font-mono-tabular text-ink-secondary">
            {aspectSpec.width}×{aspectSpec.height}
          </span>{' '}
          بكسل
        </p>
      </div>

      {/* Editorial Studio Controls */}
      <div className="space-y-5">
        {!isPreloaded && (
          <label className="block space-y-1.5 text-xs text-ink-muted">
            <span>اختر آية للتصميم</span>
            <div className="relative">
              <select
                value={selectedPresetKey}
                onChange={(e) => setSelectedPresetKey(e.target.value)}
                className="w-full min-h-[44px] px-3 pl-8 rounded-md bg-sheet border border-hairline text-base sm:text-xs text-ink appearance-none cursor-pointer focus:border-[var(--midad-accent)] focus:outline-none"
              >
                {CONTEMPLATION_VERSES.map((v) => (
                  <option key={v.ayahKey} value={v.ayahKey}>
                    سورة {v.surahNameAr} ({v.ayahKey})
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
        )}

        {/* Aspect Ratio Selector */}
        <div className="space-y-2">
          <span className="block text-xs text-ink-muted">أبعاد البطاقة</span>
          <div className="grid grid-cols-4 gap-1.5">
            {SHARE_ASPECT_RATIOS.map((a) => (
              <button
                key={a.id}
                type="button"
                aria-pressed={aspectRatio === a.id}
                onClick={() => setAspectRatio(a.id)}
                className={`py-2 px-1 rounded-md border text-center cursor-pointer transition-colors ${
                  aspectRatio === a.id
                    ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                    : 'border-hairline bg-sheet text-ink-secondary hover:text-ink'
                }`}
              >
                <span dir="ltr" className="block bidi-ltr font-mono-tabular text-[11px] font-medium">
                  {a.labelEn}
                </span>
                <span className="block text-[10px] opacity-80 mt-0.5">{a.labelAr}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 5 Curated Editorial Themes */}
        <div className="space-y-2">
          <span className="block text-xs text-ink-muted">القالب التحريري</span>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-2">
            {SHARE_TEMPLATES.map((tpl, idx) => {
              const active = templateId === tpl.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTemplateId(tpl.id)}
                  className={`p-2.5 rounded-md border flex items-center gap-2.5 text-right cursor-pointer transition-colors ${
                    idx === SHARE_TEMPLATES.length - 1 ? 'col-span-2 sm:col-span-1 lg:col-span-2' : ''
                  } ${
                    active
                      ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                      : 'border-hairline bg-sheet text-ink-secondary hover:text-ink'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="w-6 h-6 rounded-sm border shrink-0"
                    style={{
                      backgroundColor: tpl.backgroundHex,
                      borderColor: tpl.accentHex,
                    }}
                  />
                  <span className="text-xs font-medium">{tpl.labelAr}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Text Scale & Center/Justify Toggle */}
        <div className="grid grid-cols-[1fr_auto] gap-4 items-end">
          <label className="space-y-1.5 text-xs text-ink-muted">
            <span className="flex items-center justify-between">
              <span>حجم الخط</span>
              <span dir="ltr" className="bidi-ltr font-mono-tabular text-[11px] text-ink-secondary">
                {Math.round(textScale * 100)}%
              </span>
            </span>
            <input
              type="range"
              min={0.8}
              max={1.22}
              step={0.04}
              value={textScale}
              onChange={(e) => setTextScale(Number(e.target.value))}
              className="midad-slider w-full cursor-pointer"
            />
          </label>

          <div className="space-y-1.5">
            <span className="block text-xs text-ink-muted">التنسيق</span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label="توسيط"
                title="توسيط"
                aria-pressed={textAlign === 'center'}
                onClick={() => setTextAlign('center')}
                className={`px-2.5 h-9 rounded-md border inline-flex items-center gap-1.5 text-[11px] cursor-pointer transition-colors ${
                  textAlign === 'center'
                    ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                    : 'border-hairline bg-sheet text-ink-muted hover:text-ink'
                }`}
              >
                <AlignCenter size={14} strokeWidth={1.5} />
                <span>توسيط</span>
              </button>
              <button
                type="button"
                aria-label="ضبط الكتلة"
                title="ضبط الكتلة"
                aria-pressed={textAlign === 'justify'}
                onClick={() => setTextAlign('justify')}
                className={`px-2.5 h-9 rounded-md border inline-flex items-center gap-1.5 text-[11px] cursor-pointer transition-colors ${
                  textAlign === 'justify'
                    ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                    : 'border-hairline bg-sheet text-ink-muted hover:text-ink'
                }`}
              >
                <AlignJustify size={14} strokeWidth={1.5} />
                <span>ضبط الكتلة</span>
              </button>
            </div>
          </div>
        </div>

        {/* Independent Tafsir & Translation Toggles (can run simultaneously) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-md border border-hairline bg-sheet px-3 py-2.5 space-y-1.5">
            <label className="flex items-center justify-between gap-2 min-h-[28px] cursor-pointer">
              <span className="inline-flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={showTafsir}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setShowTafsir(checked);
                    if (checked && !tafsirState.text && !tafsirState.loading) {
                      void loadTafsir();
                    }
                  }}
                  className="accent-[var(--midad-accent)]"
                />
                <span className="text-ink-secondary">إظهار التفسير المختصر</span>
              </span>
              {showTafsir && tafsirState.loading && (
                <Loader2 size={13} strokeWidth={1.6} className="animate-spin text-accent shrink-0" />
              )}
            </label>
            {showTafsir && tafsirState.error && !tafsirState.loading && (
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-hairline text-[11px]">
                <span className="text-ink-muted">{tafsirState.error}</span>
                <button
                  type="button"
                  onClick={() => void loadTafsir()}
                  className="inline-flex items-center gap-1 text-accent hover:underline shrink-0 cursor-pointer"
                >
                  <RotateCcw size={11} strokeWidth={1.5} />
                  <span>إعادة المحاولة</span>
                </button>
              </div>
            )}
          </div>

          <div className="rounded-md border border-hairline bg-sheet px-3 py-2.5 space-y-1.5">
            <label className="flex items-center justify-between gap-2 min-h-[28px] cursor-pointer">
              <span className="inline-flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={showTranslation}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setShowTranslation(checked);
                    if (checked && !translationState.text && !translationState.loading) {
                      void loadTranslation();
                    }
                  }}
                  className="accent-[var(--midad-accent)]"
                />
                <span className="text-ink-secondary">إظهار الترجمة</span>
              </span>
              {showTranslation && translationState.loading && (
                <Loader2 size={13} strokeWidth={1.6} className="animate-spin text-accent shrink-0" />
              )}
            </label>
            {showTranslation && translationState.error && !translationState.loading && (
              <div className="flex items-center justify-between gap-2 pt-1 border-t border-hairline text-[11px]">
                <span className="text-ink-muted">{translationState.error}</span>
                <button
                  type="button"
                  onClick={() => void loadTranslation()}
                  className="inline-flex items-center gap-1 text-accent hover:underline shrink-0 cursor-pointer"
                >
                  <RotateCcw size={11} strokeWidth={1.5} />
                  <span>إعادة المحاولة</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Export & Share Actions */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleDownloadPng()}
            className="flex-1 min-w-[150px] inline-flex items-center justify-center gap-2 px-4 min-h-[46px] rounded-md bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-xs font-medium hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
          >
            <Download size={15} strokeWidth={1.6} />
            <span>حفظ الصورة PNG</span>
          </button>

          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleNativeShare()}
            className="inline-flex items-center justify-center gap-2 px-4 min-h-[46px] rounded-md border border-hairline-strong bg-sheet text-xs font-medium text-ink hover:bg-[var(--midad-hover)] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <Share2 size={14} strokeWidth={1.5} />
            <span>مشاركة مباشرة</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyText()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-md border border-hairline bg-sheet text-xs font-medium text-ink-secondary hover:border-[var(--midad-accent)] hover:text-accent transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check size={14} strokeWidth={1.7} className="text-accent" />
                <span>نُسخ النص</span>
              </>
            ) : (
              <>
                <Copy size={14} strokeWidth={1.5} />
                <span>نسخ النص مع المرجع</span>
              </>
            )}
          </button>
        </div>

        {onOpenGuide && (
          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={onOpenGuide}
              className="text-xs text-ink-muted underline decoration-hairline underline-offset-4 hover:text-accent cursor-pointer"
            >
              طريقة مشاركة أي آية من المصحف
            </button>
          </div>
        )}

        {shareStatus && (
          <p role="status" className="text-xs text-accent text-center">
            {shareStatus}
          </p>
        )}
      </div>
    </div>
  );
};
