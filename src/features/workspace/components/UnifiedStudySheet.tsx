import React, {useEffect, useRef, useState} from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Headphones,
  MessageSquare,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'framer-motion';
import {quranRepository, tafsirRepository, getTranslationErrorMessageAr} from '../../../services';
import type {StudySheetTab} from '../../../store/useMidadStore';
import type {
  AsbabAlNuzulRecord,
  AyahRecord,
  IrabEntryRecord,
  TafsirEntryRecord,
  WordMeaningRecord,
} from '../../../types';
import {formatMushafNumber} from '../../../utils';
import {WordMeaningsTab} from './tabs/WordMeaningsTab';
import {TafsirStudyTab} from './tabs/TafsirStudyTab';
import {AyahSciencesTab} from './tabs/AyahSciencesTab';
import {ReflectionsTab} from './tabs/ReflectionsTab';

type SheetDetent = 'collapsed' | 'half' | 'full';

interface UnifiedStudySheetProps {
  open: boolean;
  ayahKey: string | null;
  activeTab: StudySheetTab;
  activeTafsirId: string;
  secondaryTafsirId: string;
  compareTafsirEnabled: boolean;
  followAudioInSheet: boolean;
  useArabicIndic: boolean;
  tafsirFontScale: number;
  translationFontScale: number;
  onChangeTab: (tab: StudySheetTab) => void;
  onChangePrimaryTafsir: (id: string) => void;
  onChangeSecondaryTafsir: (id: string) => void;
  onToggleCompare: () => void;
  onChangeTafsirFontScale: (scale: number) => void;
  onToggleFollowAudio: () => void;
  onStepAyah: (direction: -1 | 1) => void;
  onSearchRoot: (query: string) => void;
  onReportAyah?: (surah: number, ayah: number) => void;
  onClose: () => void;
}

const SHEET_TABS: readonly {id: StudySheetTab; label: string}[] = [
  {id: 'words', label: 'المعاني'},
  {id: 'tafsir', label: 'التفسير'},
  {id: 'sciences', label: 'علوم الآية'},
  {id: 'notes', label: 'تأمّلاتي'},
];

/**
 * Integrated Non-Intrusive Unified Study Sheet:
 * - Desktop / Tablet Landscape (lg+): docked left-side drawer beside the Mushaf
 *   (no dark backdrop blocking the Quran text — true split-screen Reading + Study).
 * - Mobile (<lg): smooth spring-animated draggable bottom sheet with 3 crisp detents
 *   (collapsed bar / 45% half split / 90% full study). Horizontal swipe on header steps
 *   cleanly to Previous / Next Ayah in lockstep with the Mushaf behind it.
 */
export const UnifiedStudySheet: React.FC<UnifiedStudySheetProps> = ({
  open,
  ayahKey,
  activeTab,
  activeTafsirId,
  secondaryTafsirId,
  compareTafsirEnabled,
  followAudioInSheet,
  useArabicIndic,
  tafsirFontScale,
  translationFontScale,
  onChangeTab,
  onChangePrimaryTafsir,
  onChangeSecondaryTafsir,
  onToggleCompare,
  onChangeTafsirFontScale,
  onToggleFollowAudio,
  onStepAyah,
  onSearchRoot,
  onReportAyah,
  onClose,
}) => {
  const [ayah, setAyah] = useState<AyahRecord | null>(null);
  const [wordMeanings, setWordMeanings] = useState<WordMeaningRecord[]>([]);
  const [asbab, setAsbab] = useState<AsbabAlNuzulRecord[]>([]);
  const [irab, setIrab] = useState<IrabEntryRecord[]>([]);
  const [translation, setTranslation] = useState<TafsirEntryRecord | null>(null);
  const [loadingTrans, setLoadingTrans] = useState(false);
  const [translationError, setTranslationError] = useState<string | null>(null);
  const [detent, setDetent] = useState<SheetDetent>('half');
  const [isDesktopWide, setIsDesktopWide] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );

  const swipeStartRef = useRef<{x: number; y: number} | null>(null);
  const transAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const update = () => setIsDesktopWide(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (open) setDetent('half');
  }, [open]);

  useEffect(() => {
    if (!open || !ayahKey) return;
    let active = true;
    const controller = new AbortController();
    transAbortRef.current?.abort();
    transAbortRef.current = controller;

    setTranslation(null);
    setTranslationError(null);
    setLoadingTrans(true);

    const load = async () => {
      const [ayahRec, wm, ab, ir, trRes] = await Promise.all([
        quranRepository.getAyahByKey(ayahKey),
        tafsirRepository.getWordMeanings(ayahKey),
        tafsirRepository.getAsbabAlNuzul(ayahKey),
        tafsirRepository.getIrab(ayahKey),
        tafsirRepository.getEntryWithStatus(ayahKey, 'sahih-en', {
          allowNetwork: true,
          signal: controller.signal,
        }),
      ]);
      if (!active || controller.signal.aborted) return;
      setAyah(ayahRec ?? null);
      setWordMeanings(wm);
      setAsbab(ab);
      setIrab(ir);
      setTranslation(trRes.entry);
      setTranslationError(
        !trRes.entry && trRes.errorKind && trRes.errorKind !== 'aborted'
          ? getTranslationErrorMessageAr(trRes.errorKind)
          : null
      );
      setLoadingTrans(false);
    };
    void load();
    return () => {
      active = false;
      controller.abort();
    };
  }, [open, ayahKey]);

  const handleFetchTranslation = async () => {
    if (!ayahKey) return;
    transAbortRef.current?.abort();
    const controller = new AbortController();
    transAbortRef.current = controller;
    setLoadingTrans(true);
    setTranslationError(null);
    const trRes = await tafsirRepository.getEntryWithStatus(ayahKey, 'sahih-en', {
      allowNetwork: true,
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    setTranslation(trRes.entry);
    setTranslationError(
      !trRes.entry && trRes.errorKind !== 'aborted'
        ? getTranslationErrorMessageAr(trRes.errorKind)
        : null
    );
    setLoadingTrans(false);
  };

  // Header touch gestures: horizontal swipe steps Previous/Next Ayah; vertical drag cycles detent on mobile
  const handleHeaderPointerDown = (e: React.PointerEvent) => {
    swipeStartRef.current = {x: e.clientX, y: e.clientY};
  };

  const handleHeaderPointerUp = (e: React.PointerEvent) => {
    if (!swipeStartRef.current) return;
    const dx = e.clientX - swipeStartRef.current.x;
    const dy = e.clientY - swipeStartRef.current.y;
    swipeStartRef.current = null;

    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      // RTL: swipe left (negative dx) => next ayah; swipe right => prev ayah
      onStepAyah(dx < 0 ? 1 : -1);
      return;
    }

    if (!isDesktopWide && Math.abs(dy) > 36) {
      if (dy < 0) {
        setDetent((d) => (d === 'collapsed' ? 'half' : 'full'));
      } else {
        setDetent((d) => (d === 'full' ? 'half' : 'collapsed'));
      }
    }
  };

  const surahMeta = ayah ? quranRepository.getSurahMeta(ayah.surahNumber) : undefined;
  const mobileHeightClass =
    detent === 'collapsed' ? 'h-[76px]' : detent === 'half' ? 'h-[48dvh]' : 'h-[88dvh]';

  const sheetBody = (
    <div className="flex flex-col h-full bg-sheet">
      {/* Header / Drag Handle */}
      <div
        onPointerDown={handleHeaderPointerDown}
        onPointerUp={handleHeaderPointerUp}
        className="shrink-0 px-5 pt-2.5 pb-3 border-b border-hairline select-none touch-none"
      >
        {!isDesktopWide && (
          <button
            type="button"
            onClick={() =>
              setDetent((d) => (d === 'collapsed' ? 'half' : d === 'half' ? 'full' : 'half'))
            }
            aria-label="تغيير ارتفاع لوحة التدبر"
            className="w-full flex justify-center py-1 mb-1.5 cursor-pointer"
          >
            <span className="w-10 h-1 rounded-full bg-[var(--midad-hairline-strong)]" />
          </button>
        )}

        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-medium text-ink truncate">
                {surahMeta ? `سورة ${surahMeta.nameAr}` : 'لوحة التدبر'}
              </h2>
              {ayahKey && (
                <span dir="ltr" className="bidi-ltr font-mono-tabular text-[11px] text-accent">
                  {ayahKey}
                </span>
              )}
            </div>
            {ayah && (
              <p className="text-[11px] text-ink-muted">
                صفحة {formatMushafNumber(ayah.pageNumber, useArabicIndic)} · الجزء{' '}
                {formatMushafNumber(ayah.juzNumber, useArabicIndic)}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => onStepAyah(-1)}
              aria-label="الآية السابقة"
              className="w-8 h-8 flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] cursor-pointer"
            >
              <ChevronRight size={15} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={() => onStepAyah(1)}
              aria-label="الآية التالية"
              className="w-8 h-8 flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] cursor-pointer"
            >
              <ChevronLeft size={15} strokeWidth={1.5} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق لوحة التدبر"
              className="w-8 h-8 flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] cursor-pointer"
            >
              <X size={16} strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </div>

      {/* Tabs + Follow Audio toggle */}
      {!(detent === 'collapsed' && !isDesktopWide) && (
        <>
          <div className="shrink-0 px-4 border-b border-hairline flex items-center justify-between gap-2 overflow-x-auto">
            <div role="tablist" aria-label="أقسام دراسة الآية" className="flex items-center gap-0.5">
              {SHEET_TABS.map(({id, label}) => {
                const active = activeTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onChangeTab(id)}
                    className={`relative px-3 min-h-[42px] text-xs whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active ? 'text-accent font-medium' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {label}
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0 inset-x-1.5 h-[1.5px] bg-[var(--midad-accent)]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onToggleFollowAudio}
              aria-pressed={followAudioInSheet}
              title="متابعة الآية مع القارئ"
              className={`inline-flex items-center gap-1 px-2 min-h-[28px] rounded text-[11px] shrink-0 cursor-pointer transition-colors ${
                followAudioInSheet
                  ? 'text-accent bg-accent-soft'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Headphones size={12} strokeWidth={1.5} />
              <span className="hidden sm:inline">متابعة القارئ</span>
            </button>
          </div>

          {/* Active tab content */}
          <div className="flex-1 overflow-y-auto overscroll-contain touch-pan-y px-5 py-4 space-y-5">
            {ayah && (
              <>
                {activeTab !== 'words' && (
                  <p className="font-quran text-xl text-ink leading-[2.2] text-center pb-3 border-b border-hairline">
                    {ayah.textUthmani}
                  </p>
                )}

                {activeTab === 'words' && (
                  <WordMeaningsTab
                    ayah={ayah}
                    wordMeanings={wordMeanings}
                    onSearchRoot={onSearchRoot}
                  />
                )}

                {activeTab === 'tafsir' && (
                  <TafsirStudyTab
                    ayahKey={ayah.ayahKey}
                    primarySourceId={activeTafsirId}
                    secondarySourceId={secondaryTafsirId}
                    compareEnabled={compareTafsirEnabled}
                    tafsirFontScale={tafsirFontScale}
                    onChangePrimarySource={onChangePrimaryTafsir}
                    onChangeSecondarySource={onChangeSecondaryTafsir}
                    onToggleCompare={onToggleCompare}
                    onChangeFontScale={onChangeTafsirFontScale}
                  />
                )}

                {activeTab === 'sciences' && (
                  <AyahSciencesTab
                    ayahKey={ayah.ayahKey}
                    asbab={asbab}
                    irab={irab}
                    translation={translation}
                    translationFontScale={translationFontScale}
                    loadingTranslation={loadingTrans}
                    translationError={translationError}
                    onFetchTranslation={() => void handleFetchTranslation()}
                  />
                )}

                {activeTab === 'notes' && <ReflectionsTab ayah={ayah} />}

                {onReportAyah && (
                  <div className="pt-3 border-t border-hairline flex justify-center">
                    <button
                      type="button"
                      onClick={() => onReportAyah(ayah.surahNumber, ayah.ayahNumber)}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3 text-xs text-ink-muted hover:text-accent transition-colors cursor-pointer"
                    >
                      <MessageSquare size={13} strokeWidth={1.5} />
                      <span>إرسال ملاحظة أو تصحيح حول هذه الآية</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}
    </div>
  );

  return (
    <AnimatePresence>
      {open && ayahKey && (
        isDesktopWide ? (
          <motion.aside
            key="study-docked-desktop"
            role="complementary"
            aria-label="مساحة تدبر الآية"
            initial={{width: 0, opacity: 0}}
            animate={{width: compareTafsirEnabled ? 620 : 420, opacity: 1}}
            exit={{width: 0, opacity: 0}}
            transition={{duration: 0.24, ease: [0.16, 1, 0.3, 1]}}
            className="hidden lg:block shrink-0 sticky top-0 h-dvh border-e border-hairline overflow-hidden z-layer-header"
          >
            {sheetBody}
          </motion.aside>
        ) : (
          <motion.aside
            key="study-bottom-mobile"
            role="dialog"
            aria-label="مساحة تدبر الآية"
            initial={{y: '100%'}}
            animate={{y: 0}}
            exit={{y: '100%'}}
            transition={{type: 'spring', stiffness: 360, damping: 34}}
            className={`lg:hidden fixed bottom-0 inset-x-0 z-layer-sheet rounded-t-2xl border-t border-hairline-strong shadow-2xl overflow-hidden safe-pb transition-[height] duration-200 ${mobileHeightClass}`}
          >
            {sheetBody}
          </motion.aside>
        )
      )}
    </AnimatePresence>
  );
};
