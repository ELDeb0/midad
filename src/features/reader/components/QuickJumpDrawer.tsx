import React, {useEffect, useMemo, useRef, useState} from 'react';
import {CornerDownLeft, Search, X} from 'lucide-react';
import {AnimatePresence, motion} from 'framer-motion';
import {SURAH_CATALOG} from '../../../data/surahCatalog';
import {
  getExactPageForHizb,
  getExactPageForJuz,
  getExactPageForAyah,
} from '../../../data/madaniPageMap';
import {formatMushafNumber, normalizeArabicForSearch} from '../../../utils';
import {
  formatScrubberPreview,
  parseQuickJumpQuery,
  type QuickJumpTarget,
} from '../utils/readerMath';

export type QuickJumpTabId = 'page' | 'surah' | 'juz' | 'direct';

interface QuickJumpDrawerProps {
  open: boolean;
  currentPage: number;
  useArabicIndic: boolean;
  onJump: (target: QuickJumpTarget) => void;
  onClose: () => void;
}

const TABS: ReadonlyArray<{id: QuickJumpTabId; label: string}> = [
  {id: 'page', label: 'صفحة'},
  {id: 'surah', label: 'سورة'},
  {id: 'juz', label: 'جزء / حزب'},
  {id: 'direct', label: 'آية مباشرة'},
];

function normalizeDigits(input: string): string {
  return input
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/[٠-٩]/g, (ch) => String(ch.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (ch) => String(ch.charCodeAt(0) - 0x06f0));
}

/**
 * Canonical 4-Tab Quick Navigation Drawer (`التنقل السريع`):
 * - Tab 1: Smooth 1–604 RTL scrubber + direct page number input
 * - Tab 2: Searchable full 114-Surah picker with exact Madani starting pages
 * - Tab 3: Exact 30-Juz grid + 60-Hizb quick selector
 * - Tab 4: Smart direct query ("2:255", "٢:٢٥٥", "255 2", "الكهف 10", "ص 50", "جزء 30", "حزب 5")
 */
export const QuickJumpDrawer: React.FC<QuickJumpDrawerProps> = ({
  open,
  currentPage,
  useArabicIndic,
  onJump,
  onClose,
}) => {
  const [tab, setTab] = useState<QuickJumpTabId>('page');
  const [scrubPage, setScrubPage] = useState(currentPage);
  const [pageInput, setPageInput] = useState(String(currentPage));
  const [pageError, setPageError] = useState<string | null>(null);
  const [surahQuery, setSurahQuery] = useState('');
  const [directQuery, setDirectQuery] = useState('');
  const [directError, setDirectError] = useState<string | null>(null);
  const [juzSubView, setJuzSubView] = useState<'juz' | 'hizb'>('juz');
  const [directSurahNum, setDirectSurahNum] = useState(2);
  const [directAyahInput, setDirectAyahInput] = useState('255');
  const [ayahError, setAyahError] = useState<string | null>(null);
  const directInputRef = useRef<HTMLInputElement | null>(null);
  const surahInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setScrubPage(currentPage);
      setPageInput(String(currentPage));
      setPageError(null);
      setSurahQuery('');
      setDirectQuery('');
      setDirectError(null);
      setAyahError(null);
    }
  }, [open, currentPage]);

  // Escape key dismissal without colliding with Reader shortcuts
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const id = window.setTimeout(() => {
      if (tab === 'surah') surahInputRef.current?.focus();
      else if (tab === 'direct') directInputRef.current?.focus();
    }, 80);
    return () => window.clearTimeout(id);
  }, [open, tab]);

  const parsedDirect = useMemo(
    () => (directQuery.trim() ? parseQuickJumpQuery(directQuery) : null),
    [directQuery]
  );

  const filteredSurahs = useMemo(() => {
    const raw = normalizeDigits(surahQuery).trim();
    if (!raw) return SURAH_CATALOG;
    const norm = normalizeArabicForSearch(raw);
    const lower = raw.toLowerCase();
    return SURAH_CATALOG.filter(
      (s) =>
        String(s.number) === raw ||
        normalizeArabicForSearch(s.nameAr).includes(norm) ||
        s.nameSimple.toLowerCase().includes(lower) ||
        s.nameTranslatedEn.toLowerCase().includes(lower)
    );
  }, [surahQuery]);

  const directSurahMeta = useMemo(
    () => SURAH_CATALOG.find((s) => s.number === directSurahNum) ?? SURAH_CATALOG[0],
    [directSurahNum]
  );

  const handlePageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeDigits(pageInput).trim();
    const pg = Number(cleaned);
    if (!cleaned || !Number.isInteger(pg) || pg < 1 || pg > 604) {
      setPageError('أدخل رقم صفحة صحيحاً بين ١ و ٦٠٤.');
      return;
    }
    onJump({
      type: 'page',
      pageNumber: pg,
      labelAr: `الصفحة ${pg}`,
    });
  };

  const handleDirectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = directQuery.trim();
    if (!raw) {
      setDirectError('اكتب رقم صفحة، أو آية مثل ٢:٢٥٥، أو اسم سورة، أو جزء/حزب.');
      return;
    }
    const target = parseQuickJumpQuery(raw);
    if (!target) {
      setDirectError(
        'تعذّر التعرّف على الوجهة. جرّب: 293، أو 2:255، أو الكهف 10، أو ص 50، أو جزء 30، أو حزب 5.'
      );
      return;
    }
    onJump(target);
  };

  const handleSurahAyahSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeDigits(directAyahInput).trim();
    const ayahNum = Number(cleaned);
    const maxAyah = directSurahMeta.ayahCount;
    if (!cleaned || !Number.isInteger(ayahNum) || ayahNum < 1 || ayahNum > maxAyah) {
      setAyahError(
        `رقم الآية يجب أن يكون بين ١ و ${formatMushafNumber(maxAyah, useArabicIndic)}.`
      );
      return;
    }
    const pg = getExactPageForAyah(directSurahMeta.number, ayahNum);
    if (pg === null) {
      setAyahError('تعذّر تحديد صفحة الآية.');
      return;
    }
    onJump({
      type: 'surah',
      pageNumber: pg,
      surahNumber: directSurahMeta.number,
      ayahNumber: ayahNum,
      ayahKey: `${directSurahMeta.number}:${ayahNum}`,
      labelAr: `سورة ${directSurahMeta.nameAr} (${directSurahMeta.number}:${ayahNum})`,
    });
  };

  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="qj-backdrop"
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            transition={{duration: 0.18}}
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="fixed inset-0 z-layer-backdrop bg-black/45 backdrop-blur-[1px]"
            aria-hidden="true"
          />
          <motion.div
            key="qj-panel"
            role="dialog"
            aria-modal="true"
            aria-label="التنقل السريع داخل المصحف"
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onTouchMove={(e) => e.stopPropagation()}
            initial={{opacity: 0, y: 28}}
            animate={{opacity: 1, y: 0}}
            exit={{opacity: 0, y: 28}}
            transition={{duration: 0.22, ease: [0.16, 1, 0.3, 1]}}
            className="fixed inset-x-2.5 bottom-2.5 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:bottom-6 sm:w-full sm:max-w-xl z-layer-sheet bg-sheet border border-hairline rounded-2xl p-4 sm:p-5 space-y-4 safe-pb max-h-[min(86dvh,680px)] flex flex-col shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-4 shrink-0">
              <h2 className="text-sm font-medium text-ink">التنقل السريع</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق التنقل السريع"
                className="w-11 h-11 flex items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
              >
                <X size={18} strokeWidth={1.5} />
              </button>
            </div>

            {/* 4-Tab Bar */}
            <div
              role="tablist"
              aria-label="أقسام التنقل السريع"
              className="grid grid-cols-4 gap-1 rounded-xl border border-hairline bg-canvas p-1 shrink-0"
            >
              {TABS.map((t) => {
                const active = tab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setTab(t.id)}
                    className={`min-h-[44px] rounded-lg text-xs font-medium transition-colors cursor-pointer px-1 whitespace-nowrap ${
                      active
                        ? 'bg-accent-soft text-accent border border-[var(--midad-accent)]/45'
                        : 'text-ink-secondary hover:text-ink border border-transparent'
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Tab Content (scrollable inside 100dvh safe area) */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y pe-0.5 space-y-4">
              {tab === 'page' && (
                <div className="space-y-4">
                  {/* Live exact preview badge */}
                  <div className="bg-canvas border border-hairline rounded-xl px-4 py-3 text-center text-xs text-ink">
                    {formatScrubberPreview(scrubPage, useArabicIndic)}
                  </div>

                  {/* Draggable 1..604 page timeline (RTL native) */}
                  <div
                    className="space-y-2 py-2 touch-none"
                    onPointerDown={(e) => e.stopPropagation()}
                    onPointerMove={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                    onTouchMove={(e) => e.stopPropagation()}
                  >
                    <label htmlFor="mushaf-scrubber" className="sr-only">
                      تمرير سريع بين الصفحات من 1 إلى 604
                    </label>
                    <input
                      id="mushaf-scrubber"
                      type="range"
                      dir="rtl"
                      min={1}
                      max={604}
                      step={1}
                      value={scrubPage}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setScrubPage(v);
                        setPageInput(String(v));
                        setPageError(null);
                      }}
                      className="midad-slider w-full cursor-pointer"
                    />
                    <div
                      dir="rtl"
                      className="flex items-center justify-between text-[11px] text-ink-muted font-mono-tabular"
                    >
                      <span>{formatMushafNumber(1, useArabicIndic)}</span>
                      <span>{formatMushafNumber(302, useArabicIndic)}</span>
                      <span>{formatMushafNumber(604, useArabicIndic)}</span>
                    </div>
                  </div>

                  <form onSubmit={handlePageSubmit} className="space-y-2">
                    <div className="flex items-center gap-2">
                      <label htmlFor="qj-page-number-input" className="sr-only">
                        رقم الصفحة
                      </label>
                      <input
                        id="qj-page-number-input"
                        type="text"
                        inputMode="numeric"
                        value={pageInput}
                        onChange={(e) => {
                          setPageInput(e.target.value);
                          setPageError(null);
                          const cleaned = normalizeDigits(e.target.value).trim();
                          const n = Number(cleaned);
                          if (cleaned && Number.isInteger(n) && n >= 1 && n <= 604) {
                            setScrubPage(n);
                          }
                        }}
                        placeholder="أدخل رقم الصفحة (١–٦٠٤)"
                        className="flex-1 min-h-[48px] bg-canvas border border-hairline rounded-xl px-4 text-[16px] text-ink placeholder:text-ink-muted tabular-nums focus:border-[var(--midad-accent)] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="min-h-[48px] px-5 rounded-xl bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer shrink-0"
                      >
                        <span>انتقال</span>
                        <CornerDownLeft size={15} strokeWidth={1.6} />
                      </button>
                    </div>
                    {pageError && (
                      <p role="alert" className="text-xs text-[var(--tw-madd)]">
                        {pageError}
                      </p>
                    )}
                  </form>
                </div>
              )}

              {tab === 'surah' && (
                <div className="space-y-3">
                  <div className="relative">
                    <Search
                      size={16}
                      strokeWidth={1.5}
                      className="absolute start-3.5 top-1/2 -translate-y-1/2 text-ink-muted pointer-events-none"
                    />
                    <label htmlFor="qj-surah-search" className="sr-only">
                      ابحث باسم السورة أو رقمها
                    </label>
                    <input
                      ref={surahInputRef}
                      id="qj-surah-search"
                      type="search"
                      value={surahQuery}
                      onChange={(e) => setSurahQuery(e.target.value)}
                      placeholder="ابحث في السور (١١٤ سورة)..."
                      className="w-full min-h-[48px] bg-canvas border border-hairline rounded-xl ps-10 pe-4 text-[16px] text-ink placeholder:text-ink-muted focus:border-[var(--midad-accent)] focus:outline-none"
                    />
                  </div>

                  {filteredSurahs.length === 0 ? (
                    <p className="py-6 text-center text-xs text-ink-muted">
                      لا توجد سورة مطابقة للبحث.
                    </p>
                  ) : (
                    <ul className="divide-y divide-[var(--midad-hairline)] border border-hairline rounded-xl bg-canvas max-h-[300px] overflow-y-auto overscroll-contain">
                      {filteredSurahs.map((s) => (
                        <li key={s.number}>
                          <button
                            type="button"
                            onClick={() =>
                              onJump({
                                type: 'surah',
                                pageNumber: s.pages[0],
                                surahNumber: s.number,
                                ayahNumber: 1,
                                ayahKey: `${s.number}:1`,
                                labelAr: `سورة ${s.nameAr}`,
                              })
                            }
                            className="w-full min-h-[52px] px-4 py-2.5 flex items-center justify-between gap-3 text-right hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="w-7 text-center text-xs text-ink-muted tabular-nums shrink-0">
                                {formatMushafNumber(s.number, useArabicIndic)}
                              </span>
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-ink truncate">
                                  سورة {s.nameAr}
                                </p>
                                <p className="text-[11px] text-ink-muted">
                                  {s.revelationPlace === 'makkah' ? 'مكية' : 'مدنية'} ·{' '}
                                  {formatMushafNumber(s.ayahCount, useArabicIndic)} آية
                                </p>
                              </div>
                            </div>
                            <span className="text-xs text-accent tabular-nums shrink-0">
                              ص {formatMushafNumber(s.pages[0], useArabicIndic)}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {tab === 'juz' && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-hairline bg-canvas p-1">
                    <button
                      type="button"
                      onClick={() => setJuzSubView('juz')}
                      className={`min-h-[42px] rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                        juzSubView === 'juz'
                          ? 'bg-accent-soft text-accent border border-[var(--midad-accent)]/40'
                          : 'text-ink-secondary hover:text-ink border border-transparent'
                      }`}
                    >
                      الأجزاء ({formatMushafNumber(30, useArabicIndic)})
                    </button>
                    <button
                      type="button"
                      onClick={() => setJuzSubView('hizb')}
                      className={`min-h-[42px] rounded-lg text-xs font-medium cursor-pointer transition-colors ${
                        juzSubView === 'hizb'
                          ? 'bg-accent-soft text-accent border border-[var(--midad-accent)]/40'
                          : 'text-ink-secondary hover:text-ink border border-transparent'
                      }`}
                    >
                      الأحزاب ({formatMushafNumber(60, useArabicIndic)})
                    </button>
                  </div>

                  {juzSubView === 'juz' ? (
                    <div className="grid grid-cols-5 sm:grid-cols-6 gap-2">
                      {Array.from({length: 30}, (_, idx) => {
                        const juz = idx + 1;
                        const pg = getExactPageForJuz(juz);
                        return (
                          <button
                            key={juz}
                            type="button"
                            onClick={() =>
                              onJump({
                                type: 'juz',
                                pageNumber: pg,
                                labelAr: `الجزء ${juz}`,
                              })
                            }
                            aria-label={`الجزء ${juz} — صفحة ${pg}`}
                            className="min-h-[52px] rounded-xl border border-hairline bg-canvas hover:border-[var(--midad-accent)] hover:bg-accent-soft/40 transition-colors cursor-pointer flex flex-col items-center justify-center p-1"
                          >
                            <span className="text-sm font-medium text-ink tabular-nums">
                              {formatMushafNumber(juz, useArabicIndic)}
                            </span>
                            <span className="text-[10px] text-ink-muted tabular-nums">
                              ص {formatMushafNumber(pg, useArabicIndic)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="grid grid-cols-5 sm:grid-cols-6 gap-2 max-h-[280px] overflow-y-auto overscroll-contain pe-0.5">
                      {Array.from({length: 60}, (_, idx) => {
                        const hizb = idx + 1;
                        const pg = getExactPageForHizb(hizb);
                        return (
                          <button
                            key={hizb}
                            type="button"
                            onClick={() =>
                              onJump({
                                type: 'hizb',
                                pageNumber: pg,
                                labelAr: `الحزب ${hizb}`,
                              })
                            }
                            aria-label={`الحزب ${hizb} — صفحة ${pg}`}
                            className="min-h-[48px] rounded-xl border border-hairline bg-canvas hover:border-[var(--midad-accent)] hover:bg-accent-soft/40 transition-colors cursor-pointer flex flex-col items-center justify-center p-1"
                          >
                            <span className="text-xs font-medium text-ink tabular-nums">
                              ح {formatMushafNumber(hizb, useArabicIndic)}
                            </span>
                            <span className="text-[10px] text-ink-muted tabular-nums">
                              ص {formatMushafNumber(pg, useArabicIndic)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {tab === 'direct' && (
                <div className="space-y-4">
                  {/* Smart free-text parser */}
                  <form onSubmit={handleDirectSubmit} className="space-y-2">
                    <label htmlFor="quick-jump-input" className="text-xs text-ink-secondary block">
                      بحث ذكي (مثال: ٢٩٣، ٢:٢٥٥، 255 2، الكهف 10، ص 50، جزء 30، حزب 5)
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        ref={directInputRef}
                        id="quick-jump-input"
                        type="text"
                        value={directQuery}
                        onChange={(e) => {
                          setDirectQuery(e.target.value);
                          setDirectError(null);
                        }}
                        placeholder="مثال: 2:255 أو الكهف 10 أو جزء 30"
                        className="flex-1 min-h-[48px] bg-canvas border border-hairline rounded-xl px-4 text-[16px] text-ink placeholder:text-ink-muted focus:border-[var(--midad-accent)] focus:outline-none"
                      />
                      <button
                        type="submit"
                        className="min-h-[48px] px-5 rounded-xl bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer shrink-0"
                      >
                        <span>انتقال</span>
                        <CornerDownLeft size={15} strokeWidth={1.6} />
                      </button>
                    </div>
                    {parsedDirect && !directError && (
                      <p className="text-xs text-accent">
                        الوجهة: {parsedDirect.labelAr} — صفحة{' '}
                        {formatMushafNumber(parsedDirect.pageNumber, useArabicIndic)}
                      </p>
                    )}
                    {directError && (
                      <p role="alert" className="text-xs text-[var(--tw-madd)]">
                        {directError}
                      </p>
                    )}
                  </form>

                  {/* Structured Surah + Ayah picker */}
                  <form
                    onSubmit={handleSurahAyahSubmit}
                    className="pt-3 border-t border-hairline space-y-2.5"
                  >
                    <p className="text-xs text-ink-secondary">أو اختر السورة ورقم الآية مباشرة:</p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <select
                        aria-label="اختيار السورة"
                        value={directSurahNum}
                        onChange={(e) => {
                          const next = Number(e.target.value) || 1;
                          setDirectSurahNum(next);
                          setDirectAyahInput('1');
                          setAyahError(null);
                        }}
                        className="min-h-[48px] sm:col-span-2 rounded-xl border border-hairline bg-canvas px-3 text-[16px] sm:text-sm text-ink focus:border-[var(--midad-accent)] focus:outline-none cursor-pointer"
                      >
                        {SURAH_CATALOG.map((s) => (
                          <option key={s.number} value={s.number}>
                            {formatMushafNumber(s.number, useArabicIndic)}. {s.nameAr} (
                            {formatMushafNumber(s.ayahCount, useArabicIndic)})
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label="رقم الآية"
                        value={directAyahInput}
                        onChange={(e) => {
                          setDirectAyahInput(e.target.value);
                          setAyahError(null);
                        }}
                        placeholder={`١–${formatMushafNumber(directSurahMeta.ayahCount, useArabicIndic)}`}
                        className="min-h-[48px] rounded-xl border border-hairline bg-canvas px-3 text-center text-[16px] text-ink tabular-nums focus:border-[var(--midad-accent)] focus:outline-none"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full min-h-[48px] rounded-xl border border-[var(--midad-accent)]/55 bg-accent-soft text-accent text-sm font-medium hover:opacity-90 transition-opacity cursor-pointer"
                    >
                      انتقال إلى الآية
                    </button>
                    {ayahError && (
                      <p role="alert" className="text-xs text-[var(--tw-madd)]">
                        {ayahError}
                      </p>
                    )}
                  </form>
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};
