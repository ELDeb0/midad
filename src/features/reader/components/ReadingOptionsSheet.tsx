import React, {useEffect, useRef, useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {BookOpen, Check, ChevronDown, Columns2, Download, Mic, Palette, Repeat, Sun, X} from 'lucide-react';
import {THEME_LIST} from '../../../theme/tokens';
import {getPageMeta, getPagesForJuz} from '../../../data/pageMeta';
import {quranRepository} from '../../../services';
import {useNetworkStatus} from '../../../hooks/useNetworkStatus';
import {formatMushafNumber} from '../../../utils';
import type {ReadingMode, RiwayahId, SwipeDirection, TajweedMode, ThemeMode} from '../../../types';

interface ReadingOptionsSheetProps {
  open: boolean;
  readingMode: ReadingMode;
  twoPageSpread: boolean;
  tajweedMode: TajweedMode;
  activeRiwayah: RiwayahId;
  activeTheme: ThemeMode;
  quranFontScale: number;
  keepScreenAwake: boolean;
  autoTurnPage: boolean;
  swipeDirection?: SwipeDirection;
  onChangeReadingMode: (mode: ReadingMode) => void;
  onToggleSpread: () => void;
  onChangeTajweedMode: (mode: TajweedMode) => void;
  onChangeRiwayah: (riwayah: RiwayahId) => void;
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeQuranScale: (scale: number) => void;
  onToggleKeepScreenAwake: () => void;
  onToggleAutoTurnPage: () => void;
  onChangeSwipeDirection?: (dir: SwipeDirection) => void;
  onOpenHifz: () => void;
  onOpenVoiceEcho?: () => void;
  onOpenBlankReveal?: () => void;
  onOpenTajweedLegend: () => void;
  onClose: () => void;
  currentPage?: number;
  useArabicIndic?: boolean;
}

const RIWAYAT_OPTIONS: readonly {id: RiwayahId; label: string}[] = [
  {id: 'hafs', label: 'حفص عن عاصم'},
  {id: 'warsh', label: 'ورش عن نافع'},
  {id: 'qaloon', label: 'قالون عن نافع'},
  {id: 'al-duri', label: 'الدوري عن أبي عمرو'},
];

/**
 * Single clean Reading Options sheet (`Aa`) grouping Font Size, Reading Mode,
 * Theme, Two-Page Spread, Tajweed, Riwayah, Wake Lock, and Hifz mask shortcut.
 */
export const ReadingOptionsSheet: React.FC<ReadingOptionsSheetProps> = ({
  open,
  readingMode,
  twoPageSpread,
  tajweedMode,
  activeRiwayah,
  activeTheme,
  quranFontScale,
  keepScreenAwake,
  autoTurnPage,
  swipeDirection = 'right-for-next',
  onChangeReadingMode,
  onToggleSpread,
  onChangeTajweedMode,
  onChangeRiwayah,
  onChangeTheme,
  onChangeQuranScale,
  onToggleKeepScreenAwake,
  onToggleAutoTurnPage,
  onChangeSwipeDirection,
  onOpenHifz,
  onOpenVoiceEcho,
  onOpenBlankReveal,
  onOpenTajweedLegend,
  onClose,
  currentPage = 1,
  useArabicIndic = true,
}) => {
  const {isOnline} = useNetworkStatus();
  const juzNumber = getPageMeta(currentPage).juz;
  const [juzCached, setJuzCached] = useState(false);
  const [cachingProgress, setCachingProgress] = useState<{done: number; total: number} | null>(
    null
  );
  const cacheAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void quranRepository.isJuzFullyCached(juzNumber).then((cached) => {
      if (active) setJuzCached(cached);
    });
    return () => {
      active = false;
    };
  }, [open, juzNumber]);

  useEffect(() => {
    return () => {
      cacheAbortRef.current?.abort();
    };
  }, []);

  const handleSaveJuzOffline = async () => {
    if (!isOnline || cachingProgress) return;
    const pages = getPagesForJuz(juzNumber);
    const controller = new AbortController();
    cacheAbortRef.current = controller;
    setCachingProgress({done: 0, total: pages.length});
    const res = await quranRepository.cachePagesBatch(pages, undefined, {
      signal: controller.signal,
      onProgress: (done, total) => {
        setCachingProgress({done, total});
      },
    });
    cacheAbortRef.current = null;
    setCachingProgress(null);
    if (res.cached >= res.total) {
      setJuzCached(true);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-layer-sheet flex items-end md:items-center justify-center p-0 md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="خيارات القراءة"
        >
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            transition={{duration: 0.2}}
            onClick={onClose}
            className="absolute inset-0 bg-black/55"
          />

          <motion.div
            initial={{y: '100%', opacity: 0.92}}
            animate={{y: 0, opacity: 1}}
            exit={{y: '100%', opacity: 0.85}}
            transition={{type: 'spring', damping: 32, stiffness: 320}}
            className="relative z-10 w-full md:max-w-lg max-h-[88dvh] bg-sheet border border-hairline rounded-t-2xl md:rounded-2xl flex flex-col overflow-hidden safe-pb"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-hairline shrink-0">
              <h2 className="font-editorial text-lg font-bold text-ink">خيارات القراءة</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق خيارات القراءة"
                className="w-10 h-10 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] cursor-pointer"
              >
                <X size={18} strokeWidth={1.6} />
              </button>
            </div>

            <div className="overflow-y-auto px-5 py-5 space-y-6">
              {/* Font size */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <label htmlFor="ro-quran-scale" className="text-ink font-medium">
                    حجم الخط القرآني
                  </label>
                  <span dir="ltr" className="bidi-ltr font-mono-tabular text-accent">
                    {Math.round(quranFontScale * 100)}%
                  </span>
                </div>
                <input
                  id="ro-quran-scale"
                  type="range"
                  min={0.85}
                  max={1.5}
                  step={0.05}
                  value={quranFontScale}
                  onChange={(e) => onChangeQuranScale(Number(e.target.value))}
                  className="midad-slider w-full cursor-pointer"
                />
              </div>

              {/* Reading Mode */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-ink">نمط القراءة</p>
                <div className="grid grid-cols-2 gap-2 bg-canvas border border-hairline rounded-lg p-1">
                  {(
                    [
                      ['page', 'المصحف الورقي'],
                      ['verse', 'القراءة المرنة'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onChangeReadingMode(mode)}
                      aria-pressed={readingMode === mode}
                      className={`min-h-[42px] text-xs rounded-md transition-colors cursor-pointer ${
                        readingMode === mode
                          ? 'bg-accent-soft text-accent font-medium'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Page-turn swipe direction */}
              {readingMode === 'page' && onChangeSwipeDirection && (
                <div className="space-y-2">
                  <p className="text-xs font-medium text-ink">اتجاه السحب لتقليب الصفحات</p>
                  <div className="grid grid-cols-1 gap-1.5 bg-canvas border border-hairline rounded-lg p-1">
                    {(
                      [
                        ['right-for-next', 'سحب يميناً للتالي (١ ← ٢)'],
                        ['left-for-next', 'سحب يساراً للتالي (اتجاه المصحف الورقي)'],
                      ] as const
                    ).map(([dir, label]) => (
                      <button
                        key={dir}
                        type="button"
                        onClick={() => onChangeSwipeDirection(dir)}
                        aria-pressed={swipeDirection === dir}
                        className={`min-h-[40px] px-3 text-right text-xs rounded-md transition-colors cursor-pointer ${
                          swipeDirection === dir
                            ? 'bg-accent-soft text-accent font-medium'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Theme Swatches */}
              <div className="space-y-2">
                <p className="text-xs font-medium text-ink">المظهر</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {THEME_LIST.map((theme) => {
                    const active = activeTheme === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => onChangeTheme(theme.id)}
                        aria-pressed={active}
                        className={`p-2.5 rounded-lg border text-center space-y-1.5 cursor-pointer transition-colors ${
                          active
                            ? 'border-[var(--midad-accent)] bg-accent-soft'
                            : 'border-hairline bg-canvas hover:bg-[var(--midad-hover)]'
                        }`}
                      >
                        <span
                          className="block w-full h-5 rounded border"
                          style={{backgroundColor: theme.canvasHex, borderColor: theme.hairlineCss}}
                        />
                        <span className="block text-[11px] text-ink truncate">{theme.labelAr}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tajweed */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-ink inline-flex items-center gap-1.5">
                    <Palette size={13} strokeWidth={1.5} className="text-accent" />
                    <span>تلوين التجويد</span>
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenTajweedLegend();
                    }}
                    className="text-[11px] text-accent hover:underline cursor-pointer"
                  >
                    دليل الألوان
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1.5 bg-canvas border border-hairline rounded-lg p-1">
                  {(
                    [
                      ['off', 'إيقاف'],
                      ['color', 'ملوّن'],
                      ['colorblind', 'ميسّر'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onChangeTajweedMode(id)}
                      aria-pressed={tajweedMode === id}
                      className={`min-h-[38px] text-xs rounded-md transition-colors cursor-pointer ${
                        tajweedMode === id
                          ? 'bg-accent-soft text-accent font-medium'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Riwayah */}
              <div className="flex items-center justify-between gap-3 pt-1">
                <label htmlFor="ro-riwayah" className="text-xs font-medium text-ink">
                  الرواية
                </label>
                <div className="relative">
                  <select
                    id="ro-riwayah"
                    value={activeRiwayah}
                    onChange={(e) => onChangeRiwayah(e.target.value as RiwayahId)}
                    className="appearance-none text-xs text-ink bg-canvas border border-hairline rounded-md ps-3 pe-8 min-h-[40px] cursor-pointer"
                  >
                    {RIWAYAT_OPTIONS.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={13}
                    strokeWidth={1.5}
                    aria-hidden="true"
                    className="pointer-events-none absolute end-2.5 top-1/2 -translate-y-1/2 text-ink-muted"
                  />
                </div>
              </div>

              {/* Toggles */}
              <div className="divide-y divide-[var(--midad-hairline)] border-t border-hairline">
                <div className="py-3.5 flex items-center justify-between gap-3">
                  <span className="text-xs text-ink inline-flex items-center gap-2">
                    <BookOpen size={14} strokeWidth={1.5} className="text-accent" />
                    <span>متابعة الآية وقلب الصفحة تلقائياً</span>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={autoTurnPage}
                    onClick={onToggleAutoTurnPage}
                    className={`px-3.5 min-h-[36px] text-xs rounded-md border shrink-0 cursor-pointer ${
                      autoTurnPage
                        ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                        : 'border-hairline text-ink-muted'
                    }`}
                  >
                    {autoTurnPage ? 'مفعّل' : 'متوقف'}
                  </button>
                </div>

                <div className="py-3.5 flex items-center justify-between gap-3">
                  <span className="text-xs text-ink inline-flex items-center gap-2">
                    <Sun size={14} strokeWidth={1.5} className="text-accent" />
                    <span>إبقاء الشاشة مضاءة (Wake Lock)</span>
                  </span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={keepScreenAwake}
                    onClick={onToggleKeepScreenAwake}
                    className={`px-3.5 min-h-[36px] text-xs rounded-md border shrink-0 cursor-pointer ${
                      keepScreenAwake
                        ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                        : 'border-hairline text-ink-muted'
                    }`}
                  >
                    {keepScreenAwake ? 'مفعّل' : 'متوقف'}
                  </button>
                </div>

                {readingMode === 'page' && (
                  <div className="py-3.5 hidden lg:flex items-center justify-between gap-3">
                    <span className="text-xs text-ink inline-flex items-center gap-2">
                      <Columns2 size={14} strokeWidth={1.5} className="text-accent" />
                      <span>عرض صفحتين متقابلتين (مصحف مفتوح)</span>
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={twoPageSpread}
                      onClick={onToggleSpread}
                      className={`px-3.5 min-h-[36px] text-xs rounded-md border cursor-pointer ${
                        twoPageSpread
                          ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                          : 'border-hairline text-ink-muted'
                      }`}
                    >
                      {twoPageSpread ? 'مفعّل' : 'مفردة'}
                    </button>
                  </div>
                )}

                <div className="py-3.5 flex items-center justify-between gap-3">
                  <span className="text-xs text-ink inline-flex items-center gap-2">
                    <Repeat size={14} strokeWidth={1.5} className="text-accent" />
                    <span>أدوات الحفظ والتكرار وإخفاء الكلمات</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenHifz();
                    }}
                    className="px-3.5 min-h-[36px] text-xs rounded-md border border-hairline-strong text-ink hover:bg-[var(--midad-hover)] cursor-pointer"
                  >
                    فتح
                  </button>
                </div>

                {onOpenVoiceEcho && (
                  <div className="py-3.5 flex items-center justify-between gap-3">
                    <span className="text-xs text-ink inline-flex items-center gap-2">
                      <Mic size={14} strokeWidth={1.5} className="text-accent" />
                      <span>بدء التلقين الصوتي لهذه الصفحة</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenVoiceEcho();
                      }}
                      className="px-3.5 min-h-[36px] text-xs rounded-md border border-[var(--midad-accent)]/50 bg-accent-soft text-accent font-medium cursor-pointer"
                    >
                      ابدأ
                    </button>
                  </div>
                )}

                {onOpenBlankReveal && (
                  <div className="py-3.5 flex items-center justify-between gap-3">
                    <span className="text-xs text-ink inline-flex items-center gap-2">
                      <Repeat size={14} strokeWidth={1.5} className="text-accent" />
                      <span>تسميع هذه الصفحة خالية بالصوت</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenBlankReveal();
                      }}
                      className="px-3.5 min-h-[36px] text-xs rounded-md border border-hairline-strong text-ink hover:bg-[var(--midad-hover)] cursor-pointer"
                    >
                      ابدأ
                    </button>
                  </div>
                )}

                {/* Proactive offline caching for current Juz */}
                <div className="py-3.5 flex items-center justify-between gap-3">
                  <div className="text-xs text-ink inline-flex items-center gap-2 min-w-0">
                    {juzCached ? (
                      <Check size={14} strokeWidth={1.7} className="text-accent shrink-0" />
                    ) : (
                      <Download size={14} strokeWidth={1.5} className="text-accent shrink-0" />
                    )}
                    <span className="truncate">
                      {juzCached
                        ? `الجزء ${formatMushafNumber(juzNumber, useArabicIndic)} محفوظ للعمل بدون نت`
                        : cachingProgress
                          ? `جارٍ حفظ الجزء ${formatMushafNumber(juzNumber, useArabicIndic)} (${formatMushafNumber(cachingProgress.done, useArabicIndic)} / ${formatMushafNumber(cachingProgress.total, useArabicIndic)})`
                          : `حفظ الجزء ${formatMushafNumber(juzNumber, useArabicIndic)} أوفلاين`}
                    </span>
                  </div>
                  {!juzCached && (
                    <button
                      type="button"
                      disabled={!isOnline || Boolean(cachingProgress)}
                      onClick={() => void handleSaveJuzOffline()}
                      className="px-3.5 min-h-[36px] text-xs rounded-md border border-[var(--midad-accent)] bg-accent-soft text-accent font-medium disabled:opacity-45 shrink-0 cursor-pointer"
                    >
                      {cachingProgress ? 'جارٍ الحفظ...' : isOnline ? 'حفظ أوفلاين' : 'غير متصل'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
