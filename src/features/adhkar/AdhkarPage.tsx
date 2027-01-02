import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowRight,
  BookOpenCheck,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  HeartHandshake,
  Home,
  List,
  Moon,
  Plane,
  RotateCcw,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Sun,
  Sunrise,
  X,
} from 'lucide-react';
import {
  ADHKAR_CATEGORIES,
  getAdhkarCategoryById,
  searchAdhkar,
} from '../../data/adhkarData';
import type {AdhkarCategory, AdhkarCategoryId, AdhkarProgressRecord, DhikrItem} from '../../types';
import {
  computeCategoryCompletionRatio,
  getAdhkarProgress,
  getTodayAllAdhkarProgress,
  resetAdhkarCategory,
  saveAdhkarCount,
} from '../../services/adhkarProgressService';
import {clipboardBridge, shareBridge} from '../../platform/nativeBridge';
import {toArabicIndicDigits} from '../../utils/bidi';
import {SharedPostPrayerTasbih} from './components/SharedPostPrayerTasbih';

export interface AdhkarToastAction {
  label: string;
  onAction: () => void;
}

export interface AdhkarPageProps {
  initialCategoryId?: AdhkarCategoryId | null;
  recommendedCategoryId?: AdhkarCategoryId | null;
  onSelectCategory: (categoryId: AdhkarCategoryId | null) => void;
  onOpenRuqyah?: () => void;
  onOpenSadaqah?: () => void;
  onToast?: (msg: string, action?: AdhkarToastAction) => void;
}

type ReadingViewMode = 'card' | 'list';

const FONT_SIZE_KEY = 'midad:adhkar:fontSize:v1';
const HAPTIC_PREF_KEY = 'midad:adhkar:haptic:v1';
const MODE_PREF_KEY = 'midad:adhkar:viewMode:v1';

const QURANIC_ITEM_IDS: ReadonlySet<string> = new Set([
  'am-kursi',
  'am-ikhlas',
  'am-falaq',
  'am-nas',
  'pm-kursi',
  'pm-ikhlas',
  'pm-falaq',
  'pm-nas',
  'pp-kursi',
  'pp-muawwidhat',
  'sl-kursi',
  'sl-baqarah',
  'kh-q1',
  'kh-q2',
  'ds-yunus',
]);

function isQuranicDhikr(item: DhikrItem): boolean {
  if (QURANIC_ITEM_IDS.has(item.id)) return true;
  if (item.textAr.includes('﴿')) return true;
  if (item.sourceAr.startsWith('سورة ')) return true;
  return false;
}

function formatDhikrText(item: DhikrItem): string {
  const txt = item.textAr.trim();
  if (!isQuranicDhikr(item)) return txt;
  if (txt.startsWith('﴿') && txt.endsWith('﴾')) return txt;
  return `﴿ ${txt} ﴾`;
}

function readStoredFontSize(): number {
  if (typeof window === 'undefined') return 22;
  try {
    const val = Number(window.localStorage.getItem(FONT_SIZE_KEY));
    if (Number.isFinite(val) && val >= 18 && val <= 32) return val;
  } catch {
    // Ignore
  }
  return 22;
}

function readStoredHaptic(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const val = window.localStorage.getItem(HAPTIC_PREF_KEY);
    return val === null ? true : val === '1';
  } catch {
    return true;
  }
}

function readDefaultViewMode(): ReadingViewMode {
  if (typeof window === 'undefined') return 'card';
  try {
    const stored = window.localStorage.getItem(MODE_PREF_KEY);
    if (stored === 'card' || stored === 'list') return stored;
    return window.innerWidth < 768 ? 'card' : 'list';
  } catch {
    return 'card';
  }
}

function getCategoryIcon(id: AdhkarCategoryId) {
  switch (id) {
    case 'morning':
      return Sun;
    case 'evening':
    case 'sleep':
      return Moon;
    case 'wakeup':
      return Sunrise;
    case 'post-prayer':
      return Sparkles;
    case 'istikhara':
      return Compass;
    case 'khatm-quran':
      return BookOpenCheck;
    case 'travel':
      return Plane;
    case 'home-restroom':
      return Home;
    default:
      return HeartHandshake;
  }
}

export const AdhkarPage: React.FC<AdhkarPageProps> = ({
  initialCategoryId = null,
  recommendedCategoryId = null,
  onSelectCategory,
  onOpenRuqyah,
  onOpenSadaqah,
  onToast,
}) => {
  const [selectedId, setSelectedId] = useState<AdhkarCategoryId | null>(
    initialCategoryId === ('after-prayer' as AdhkarCategoryId) ? 'post-prayer' : initialCategoryId
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [todayProgress, setTodayProgress] = useState<Record<string, AdhkarProgressRecord>>({});
  const [activeProgress, setActiveProgress] = useState<AdhkarProgressRecord | null>(null);
  const [fontSize, setFontSize] = useState<number>(readStoredFontSize);
  const [hapticEnabled, setHapticEnabled] = useState<boolean>(readStoredHaptic);
  const [viewMode, setViewMode] = useState<ReadingViewMode>(readDefaultViewMode);
  const [showRemainingOnly, setShowRemainingOnly] = useState(false);
  const [openSourceIds, setOpenSourceIds] = useState<Record<string, boolean>>({});
  const [showTasbihMode, setShowTasbihMode] = useState(false);
  const [cardIndex, setCardIndex] = useState(0);
  const [indexDrawerOpen, setIndexDrawerOpen] = useState(false);
  const [confirmResetAllOpen, setConfirmResetAllOpen] = useState(false);
  const [pulseRing, setPulseRing] = useState(false);

  const swipeStartRef = useRef<{x: number; y: number} | null>(null);
  const autoAdvanceTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const normalized =
      initialCategoryId === ('after-prayer' as AdhkarCategoryId) ? 'post-prayer' : initialCategoryId;
    setSelectedId(normalized);
    setShowTasbihMode(false);
    setCardIndex(0);
    setIndexDrawerOpen(false);
    setConfirmResetAllOpen(false);
    setShowRemainingOnly(false);
  }, [initialCategoryId]);

  useEffect(() => {
    if (!confirmResetAllOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmResetAllOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmResetAllOpen]);

  useEffect(() => {
    return () => {
      if (autoAdvanceTimerRef.current !== null) window.clearTimeout(autoAdvanceTimerRef.current);
    };
  }, []);

  const loadAllToday = useCallback(async () => {
    const map = await getTodayAllAdhkarProgress();
    setTodayProgress(map);
  }, []);

  useEffect(() => {
    void loadAllToday();
  }, [loadAllToday]);

  useEffect(() => {
    if (!selectedId) {
      setActiveProgress(null);
      return;
    }
    let alive = true;
    void getAdhkarProgress(selectedId).then((rec) => {
      if (!alive) return;
      setActiveProgress(rec);
      const cat = getAdhkarCategoryById(selectedId);
      if (cat) {
        const firstIncomplete = cat.items.findIndex(
          (item) => (rec.counts[item.id] ?? 0) < item.repeatCount
        );
        setCardIndex(firstIncomplete >= 0 ? firstIncomplete : 0);
      }
    });
    return () => {
      alive = false;
    };
  }, [selectedId]);

  const activeCategory: AdhkarCategory | undefined = useMemo(
    () => getAdhkarCategoryById(selectedId),
    [selectedId]
  );

  const searchResults = useMemo(() => searchAdhkar(searchQuery), [searchQuery]);

  const handleOpenCategory = (id: AdhkarCategoryId | null) => {
    setSelectedId(id);
    setShowTasbihMode(false);
    setIndexDrawerOpen(false);
    setShowRemainingOnly(false);
    onSelectCategory(id);
    if (!id) void loadAllToday();
  };

  const handleFontSizeChange = (val: number) => {
    setFontSize(val);
    try {
      window.localStorage.setItem(FONT_SIZE_KEY, String(val));
    } catch {
      // Ignore
    }
  };

  const handleToggleHaptic = () => {
    setHapticEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(HAPTIC_PREF_KEY, next ? '1' : '0');
      } catch {
        // Ignore
      }
      return next;
    });
  };

  const handleChangeViewMode = (mode: ReadingViewMode) => {
    setViewMode(mode);
    setShowTasbihMode(false);
    try {
      window.localStorage.setItem(MODE_PREF_KEY, mode);
    } catch {
      // Ignore
    }
  };

  const triggerHaptic = useCallback(
    (ms = 12) => {
      if (!hapticEnabled || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
        return;
      }
      try {
        navigator.vibrate(ms);
      } catch {
        // Ignore
      }
    },
    [hapticEnabled]
  );

  const handleStepTap = useCallback(
    async (item: DhikrItem, allowAutoAdvance = false) => {
      if (!activeCategory) return;
      const current = activeProgress?.counts[item.id] ?? 0;
      if (current >= item.repeatCount) return;
      triggerHaptic(12);
      setPulseRing(true);
      window.setTimeout(() => setPulseRing(false), 160);

      const nextCount = current + 1;
      const next = await saveAdhkarCount(activeCategory.id, item.id, nextCount);
      setActiveProgress(next);
      setTodayProgress((prev) => ({...prev, [activeCategory.id]: next}));

      if (allowAutoAdvance && nextCount >= item.repeatCount) {
        triggerHaptic(22);
        const idx = activeCategory.items.findIndex((i) => i.id === item.id);
        if (idx >= 0 && idx < activeCategory.items.length - 1) {
          if (autoAdvanceTimerRef.current !== null) window.clearTimeout(autoAdvanceTimerRef.current);
          autoAdvanceTimerRef.current = window.setTimeout(() => {
            setCardIndex(idx + 1);
          }, 360);
        }
      }
    },
    [activeCategory, activeProgress, triggerHaptic]
  );

  const handleCopyItem = useCallback(
    async (item: DhikrItem) => {
      const payload = `${formatDhikrText(item)}\n\n— ${item.sourceAr}\n\nمِداد`;
      const ok = await clipboardBridge.copyText(payload);
      onToast?.(ok ? 'نُسخ الذكر بنصّه ومصدره' : 'تعذّر النسخ في هذا المتصفح');
    },
    [onToast]
  );

  const handleShareItem = useCallback(
    async (item: DhikrItem) => {
      const payload = `${formatDhikrText(item)}\n\n— ${item.sourceAr}\n\nمِداد`;
      const outcome = await shareBridge.share({
        title: item.titleAr ?? activeCategory?.titleAr ?? 'مِداد — أذكار',
        text: payload,
      });
      if (outcome === 'copied') {
        onToast?.('نُسخ الذكر للمشاركة (المشاركة المباشرة غير متاحة هنا)');
      } else if (outcome === 'shared') {
        onToast?.('تمت المشاركة بنجاح');
      } else if (outcome === 'unsupported') {
        onToast?.('تعذرت المشاركة في هذا المتصفح');
      }
    },
    [activeCategory?.titleAr, onToast]
  );

  const handleResetSingleItem = useCallback(
    async (item: DhikrItem) => {
      if (!activeCategory) return;
      const categoryId = activeCategory.id;
      const prevCount = activeProgress?.counts[item.id] ?? 0;
      if (prevCount <= 0) return;
      if (autoAdvanceTimerRef.current !== null) {
        window.clearTimeout(autoAdvanceTimerRef.current);
      }

      const cleared = await saveAdhkarCount(categoryId, item.id, 0);
      setActiveProgress(cleared);
      setTodayProgress((prev) => ({...prev, [categoryId]: cleared}));

      onToast?.('تم تصفير العداد', {
        label: 'تراجع',
        onAction: () => {
          void saveAdhkarCount(categoryId, item.id, prevCount).then((restored) => {
            setActiveProgress((curr) =>
              curr && curr.categoryId === categoryId ? restored : curr
            );
            setTodayProgress((prev) => ({...prev, [categoryId]: restored}));
          });
        },
      });
    },
    [activeCategory, activeProgress, onToast]
  );

  const handleResetCategory = useCallback(async () => {
    if (!activeCategory) return;
    if (autoAdvanceTimerRef.current !== null) {
      window.clearTimeout(autoAdvanceTimerRef.current);
    }
    const cleared = await resetAdhkarCategory(activeCategory.id);
    setActiveProgress(cleared);
    setTodayProgress((prev) => ({...prev, [activeCategory.id]: cleared}));
    setCardIndex(0);
    setConfirmResetAllOpen(false);
    onToast?.('تم تصفير جميع العدّادات لهذا الباب');
  }, [activeCategory, onToast]);

  // ---- Category Reader View ----
  if (activeCategory) {
    const ratio = computeCategoryCompletionRatio(activeCategory.id, activeProgress ?? undefined);
    const isPostPrayer = activeCategory.id === 'post-prayer';
    const items = activeCategory.items;
    const safeCardIndex = Math.max(0, Math.min(items.length - 1, cardIndex));
    const currentItem = items[safeCardIndex];
    const currentCount = currentItem ? (activeProgress?.counts[currentItem.id] ?? 0) : 0;
    const currentDone = currentItem ? currentCount >= currentItem.repeatCount : false;
    const isAllComplete = ratio.ratio >= 1;
    const visibleListItems = showRemainingOnly
      ? items.filter((item) => (activeProgress?.counts[item.id] ?? 0) < item.repeatCount)
      : items;

    const ringSize = 112;
    const ringStroke = 4.5;
    const ringR = (ringSize - ringStroke * 2) / 2;
    const ringCirc = 2 * Math.PI * ringR;
    const stepRatio = currentItem ? Math.min(1, currentCount / currentItem.repeatCount) : 0;
    const ringOffset = ringCirc * (1 - stepRatio);

    return (
      <div className="mx-auto w-full max-w-2xl px-4 pb-28 pt-5 sm:px-6">
        {/* Top Bar */}
        <header className="mb-4 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleOpenCategory(null)}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-hairline bg-sheet px-3.5 text-[13px] font-medium text-ink transition-colors hover:border-hairline-strong cursor-pointer"
          >
            <ArrowRight className="h-4 w-4 text-accent" strokeWidth={1.5} />
            <span>كل الأذكار</span>
          </button>

          <div className="flex items-center gap-1.5">
            {!showTasbihMode && (
              <>
                <button
                  type="button"
                  onClick={() => setIndexDrawerOpen(true)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-hairline bg-sheet px-3 text-[12px] text-ink-secondary hover:text-ink cursor-pointer"
                >
                  <List className="h-3.5 w-3.5 text-accent" strokeWidth={1.5} />
                  <span>فهرس الأذكار</span>
                </button>

                <button
                  type="button"
                  disabled={ratio.doneSteps === 0}
                  onClick={() => setConfirmResetAllOpen(true)}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-hairline bg-sheet px-3 text-[12px] font-medium text-ink-secondary transition-colors hover:border-[var(--midad-accent)] hover:text-accent disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                  <span>تصفير الكل</span>
                </button>
              </>
            )}
          </div>
        </header>

        {/* Title + Slim Top Progress Thread */}
        <div className="mb-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h1 className="font-editorial text-[26px] font-medium leading-tight text-ink sm:text-[30px]">
              {activeCategory.titleAr}
            </h1>
            <span className="text-[12px] tabular-nums text-accent font-medium">
              {toArabicIndicDigits(safeCardIndex + 1)} من {toArabicIndicDigits(items.length)}
            </span>
          </div>
          <p className="mt-1 text-[13px] text-ink-muted">{activeCategory.subtitleAr}</p>

          <div className="mt-3.5 flex items-center justify-between text-[11px] text-ink-secondary">
            <span>إنجاز اليوم</span>
            <span className="tabular-nums text-accent">
              {toArabicIndicDigits(ratio.doneSteps)} / {toArabicIndicDigits(ratio.totalSteps)}
            </span>
          </div>
          <div className="mt-1.5 h-[2px] w-full overflow-hidden rounded-full bg-[var(--midad-hairline-strong)]/60">
            <div
              className="h-full bg-[var(--midad-accent)] transition-[width] duration-300 ease-out"
              style={{width: `${Math.round(ratio.ratio * 100)}%`}}
            />
          </div>
        </div>

        {/* Reading Mode Switcher: Card (default mobile) / Full List / Interactive Tasbih (post-prayer) */}
        <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
          <div
            role="tablist"
            aria-label="وضع عرض الأذكار"
            className="inline-flex items-center gap-1 rounded-full border border-hairline bg-sheet p-1 flex-1 sm:flex-initial"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!showTasbihMode && viewMode === 'card'}
              onClick={() => handleChangeViewMode('card')}
              className={`min-h-[38px] flex-1 sm:flex-initial px-3.5 rounded-full text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                !showTasbihMode && viewMode === 'card'
                  ? 'bg-accent-soft text-accent'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              بطاقة متسلسلة
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!showTasbihMode && viewMode === 'list'}
              onClick={() => handleChangeViewMode('list')}
              className={`min-h-[38px] flex-1 sm:flex-initial px-3.5 rounded-full text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                !showTasbihMode && viewMode === 'list'
                  ? 'bg-accent-soft text-accent'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              قائمة كاملة
            </button>
            {isPostPrayer && (
              <button
                type="button"
                role="tab"
                aria-selected={showTasbihMode}
                onClick={() => setShowTasbihMode(true)}
                className={`min-h-[38px] flex-1 sm:flex-initial px-3.5 rounded-full text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  showTasbihMode ? 'bg-accent-soft text-accent' : 'text-ink-muted hover:text-ink'
                }`}
              >
                المسبحة التفاعلية
              </button>
            )}
          </div>

          {!showTasbihMode && viewMode === 'list' && (
            <button
              type="button"
              aria-pressed={showRemainingOnly}
              onClick={() => setShowRemainingOnly((v) => !v)}
              className={`min-h-[38px] px-3.5 rounded-full border text-[12px] transition-colors cursor-pointer whitespace-nowrap ${
                showRemainingOnly
                  ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                  : 'border-hairline bg-sheet text-ink-secondary hover:text-ink'
              }`}
            >
              عرض المتبقي فقط
            </button>
          )}
        </div>

        {/* Font Size Slider & Haptic Toggle */}
        {!showTasbihMode && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-hairline bg-sheet px-4 py-2.5">
            <div className="flex flex-1 min-w-[180px] items-center gap-3">
              <span className="text-[12px] text-ink-secondary whitespace-nowrap">Aa الخط</span>
              <input
                type="range"
                min={18}
                max={32}
                step={1}
                value={fontSize}
                onChange={(e) => handleFontSizeChange(Number(e.target.value))}
                aria-label="حجم خط الأذكار"
                className="midad-slider flex-1 cursor-pointer"
              />
              <span className="text-[11px] font-mono-tabular text-ink-muted">{fontSize}</span>
            </div>

            <button
              type="button"
              aria-pressed={hapticEnabled}
              onClick={handleToggleHaptic}
              className={`min-h-[34px] px-3 rounded-full border text-[11px] transition-colors cursor-pointer ${
                hapticEnabled
                  ? 'border-[var(--midad-accent)]/60 bg-accent-soft text-accent'
                  : 'border-hairline text-ink-muted hover:text-ink'
              }`}
            >
              {hapticEnabled ? 'الاهتزاز مفعّل' : 'الاهتزاز متوقف'}
            </button>
          </div>
        )}

        {/* Scholarly Note (Khatm Quran) */}
        {activeCategory.scholarlyNoteAr && (
          <aside className="mb-5 rounded-xl border border-hairline bg-accent-soft/50 p-4 text-[13px] leading-relaxed text-ink-secondary">
            <p className="mb-1 text-[12px] font-medium text-accent">تنبيه علمي</p>
            <p>{activeCategory.scholarlyNoteAr}</p>
          </aside>
        )}

        {/* Istikhara Step-by-Step Guide */}
        {activeCategory.guideStepsAr && activeCategory.guideStepsAr.length > 0 && (
          <section className="mb-5 rounded-xl border border-hairline bg-sheet p-5">
            <h2 className="mb-3 text-[14px] font-medium text-accent">صفة صلاة الاستخارة</h2>
            <ol className="space-y-2.5 text-[13px] leading-relaxed text-ink-secondary">
              {activeCategory.guideStepsAr.map((step, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-hairline-strong text-[11px] tabular-nums text-accent">
                    {toArabicIndicDigits(i + 1)}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </section>
        )}

        {/* Mode A: Shared Interactive Post-Prayer Tasbih */}
        {isPostPrayer && showTasbihMode ? (
          <section className="rounded-2xl border border-hairline bg-sheet px-4 py-5 sm:px-7 sm:py-6">
            <SharedPostPrayerTasbih onToast={onToast} />
          </section>
        ) : isAllComplete && viewMode === 'card' ? (
          /* Dignified Completion Screen */
          <section className="rounded-2xl border border-[var(--midad-accent)]/45 bg-sheet px-6 py-10 text-center space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full border border-[var(--midad-accent)]/50 bg-accent-soft text-accent">
              <Check className="h-7 w-7" strokeWidth={1.6} />
            </div>
            <div className="space-y-1.5">
              <h2 className="font-editorial text-[26px] font-medium text-ink">
                تقبل الله ذكرك وطاعتك
              </h2>
              <p className="text-[13px] text-ink-secondary">
                أتممت {activeCategory.titleAr} كاملة لهذا اليوم وأدام الله عليك السكينة والطمأنينة.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => void handleResetCategory()}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-full border border-hairline-strong bg-canvas px-5 text-[13px] font-medium text-ink hover:border-[var(--midad-accent)] cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" strokeWidth={1.5} />
                <span>إعادة القراءة</span>
              </button>
              <button
                type="button"
                onClick={() => handleOpenCategory(null)}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-full bg-[var(--midad-accent)] px-6 text-[13px] font-medium text-[var(--midad-on-accent)] hover:opacity-90 cursor-pointer"
              >
                <span>العودة للأذكار</span>
              </button>
            </div>
          </section>
        ) : viewMode === 'card' && currentItem ? (
          /* Mode B: Focused Single-Card Mode (default mobile) with Giant Ring Tap + Swipe */
          <article
            onPointerDown={(e) => {
              swipeStartRef.current = {x: e.clientX, y: e.clientY};
            }}
            onPointerUp={(e) => {
              if (!swipeStartRef.current) return;
              const dx = e.clientX - swipeStartRef.current.x;
              const dy = e.clientY - swipeStartRef.current.y;
              swipeStartRef.current = null;
              if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.4) {
                // RTL swipe left => next, right => prev
                if (dx < 0 && safeCardIndex < items.length - 1) {
                  setCardIndex((i) => Math.min(items.length - 1, i + 1));
                } else if (dx > 0 && safeCardIndex > 0) {
                  setCardIndex((i) => Math.max(0, i - 1));
                }
              }
            }}
            className="rounded-3xl border border-hairline bg-sheet p-6 sm:p-8 space-y-6 touch-pan-y"
          >
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="font-medium text-accent">
                {currentItem.titleAr ?? activeCategory.titleAr}
              </span>
              <span className="text-ink-muted tabular-nums">
                التكرار: {toArabicIndicDigits(currentItem.repeatCount)}
              </span>
            </div>

            <p
              className={`whitespace-pre-line text-center leading-[2.2] text-ink ${
                isQuranicDhikr(currentItem) ? 'font-quran' : 'font-editorial'
              }`}
              style={{fontSize: `${fontSize}px`}}
            >
              {formatDhikrText(currentItem)}
            </p>

            {currentItem.noteAr && (
              <p className="text-center text-[12px] leading-relaxed text-ink-muted">
                {currentItem.noteAr}
              </p>
            )}

            {/* Giant Thumb-Tap Animated SVG Ring */}
            <div className="flex flex-col items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => void handleStepTap(currentItem, true)}
                aria-label={`اضغط للعد، ${currentCount} من ${currentItem.repeatCount}`}
                style={{width: ringSize, height: ringSize, touchAction: 'manipulation'}}
                className={`relative flex items-center justify-center rounded-full select-none transition-transform duration-150 cursor-pointer ${
                  pulseRing ? 'scale-[0.95]' : 'scale-100 hover:scale-[1.02]'
                }`}
              >
                <svg
                  width={ringSize}
                  height={ringSize}
                  viewBox={`0 0 ${ringSize} ${ringSize}`}
                  className="absolute inset-0"
                  aria-hidden="true"
                >
                  <circle
                    cx={ringSize / 2}
                    cy={ringSize / 2}
                    r={ringR}
                    fill="none"
                    stroke="var(--midad-hairline-strong)"
                    strokeWidth={ringStroke}
                    opacity={0.45}
                  />
                  <circle
                    cx={ringSize / 2}
                    cy={ringSize / 2}
                    r={ringR}
                    fill="none"
                    stroke="var(--midad-accent)"
                    strokeWidth={ringStroke}
                    strokeLinecap="round"
                    strokeDasharray={ringCirc}
                    strokeDashoffset={ringOffset}
                    transform={`rotate(-90 ${ringSize / 2} ${ringSize / 2})`}
                    style={{transition: 'stroke-dashoffset 220ms cubic-bezier(0.22, 1, 0.36, 1)'}}
                  />
                </svg>

                <span className="relative z-10 flex flex-col items-center justify-center">
                  {currentDone ? (
                    <>
                      <Check className="h-7 w-7 text-accent" strokeWidth={1.7} />
                      <span className="text-[11px] font-medium text-accent mt-0.5">تم</span>
                    </>
                  ) : (
                    <>
                      <span className="font-mono-tabular text-[32px] font-medium leading-none text-ink">
                        {currentCount}
                      </span>
                      <span className="font-mono-tabular text-[11px] text-ink-muted mt-1">
                        من {currentItem.repeatCount}
                      </span>
                    </>
                  )}
                </span>
              </button>
              <span className="text-[11px] text-ink-muted">
                {currentDone ? 'اكتمل هذا الذكر — انتقل للتالي' : 'اضغط داخل الحلقة للعدّ'}
              </span>
            </div>

            {/* Source & Virtue */}
            <div className="rounded-xl border border-hairline bg-canvas/70 px-4 py-3 text-[12px] leading-relaxed text-ink-secondary space-y-1">
              <p className="font-medium text-ink">{currentItem.sourceAr}</p>
              {currentItem.virtueAr && <p className="text-ink-muted">{currentItem.virtueAr}</p>}
            </div>

            {/* Unified Action Bar (Copy / Share / Reset) + Prev / Next */}
            <div className="pt-3 border-t border-hairline space-y-3">
              <div
                role="group"
                aria-label="إجراءات الذكر"
                className="grid grid-cols-3 gap-2"
              >
                <button
                  type="button"
                  onClick={() => void handleCopyItem(currentItem)}
                  className="inline-flex min-h-[46px] sm:min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-hairline bg-canvas/65 px-2.5 text-[12px] font-medium text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                  <span>نسخ</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareItem(currentItem)}
                  className="inline-flex min-h-[46px] sm:min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-hairline bg-canvas/65 px-2.5 text-[12px] font-medium text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink cursor-pointer"
                >
                  <Share2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                  <span>مشاركة</span>
                </button>
                <button
                  type="button"
                  disabled={currentCount <= 0}
                  onClick={() => void handleResetSingleItem(currentItem)}
                  className="inline-flex min-h-[46px] sm:min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-hairline bg-canvas/65 px-2.5 text-[12px] font-medium text-ink-secondary transition-colors hover:border-[var(--midad-accent)] hover:text-accent disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                  <span>تصفير</span>
                </button>
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={safeCardIndex <= 0}
                  onClick={() => setCardIndex((i) => Math.max(0, i - 1))}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-hairline px-4 text-[12px] text-ink-secondary hover:text-ink disabled:opacity-35 cursor-pointer"
                >
                  <ChevronRight className="h-4 w-4" strokeWidth={1.5} />
                  <span>السابق</span>
                </button>

                <button
                  type="button"
                  disabled={safeCardIndex >= items.length - 1}
                  onClick={() => setCardIndex((i) => Math.min(items.length - 1, i + 1))}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-[var(--midad-accent)]/50 bg-accent-soft px-4 text-[12px] font-medium text-accent disabled:opacity-35 cursor-pointer"
                >
                  <span>التالي</span>
                  <ChevronLeft className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>
            </div>
          </article>
        ) : (
          /* Mode C: Continuous Full List Mode with Remaining Filter */
          <div className="space-y-4">
            {visibleListItems.length === 0 ? (
              <div className="rounded-2xl border border-[var(--midad-accent)]/40 bg-sheet p-8 text-center space-y-3">
                <Check className="mx-auto h-7 w-7 text-accent" strokeWidth={1.6} />
                <p className="font-editorial text-[22px] text-ink">تقبل الله ذكرك وطاعتك</p>
                <p className="text-[13px] text-ink-secondary">
                  لا توجد أذكار متبقية في هذا الباب اليوم.
                </p>
                <button
                  type="button"
                  onClick={() => setShowRemainingOnly(false)}
                  className="inline-flex min-h-[42px] items-center rounded-full border border-hairline px-4 text-[12px] text-ink hover:text-accent cursor-pointer"
                >
                  عرض جميع الأذكار
                </button>
              </div>
            ) : (
              visibleListItems.map((item) => {
                const doneCount = activeProgress?.counts[item.id] ?? 0;
                const isDone = doneCount >= item.repeatCount;
                const sourceOpen = Boolean(openSourceIds[item.id]);
                return (
                  <article
                    key={item.id}
                    className={`rounded-2xl border p-5 transition-colors sm:p-6 ${
                      isDone
                        ? 'border-[var(--midad-accent)]/40 bg-accent-soft/25'
                        : 'border-hairline bg-sheet'
                    }`}
                  >
                    {item.titleAr && (
                      <p className="mb-2 text-[12px] font-medium text-accent">{item.titleAr}</p>
                    )}

                    <p
                      className={`whitespace-pre-line leading-[2.15] text-ink ${
                        isQuranicDhikr(item) ? 'font-quran' : 'font-editorial'
                      }`}
                      style={{fontSize: `${fontSize}px`}}
                    >
                      {formatDhikrText(item)}
                    </p>

                    {item.noteAr && (
                      <p className="mt-3 text-[12px] leading-relaxed text-ink-muted">{item.noteAr}</p>
                    )}

                    <div className="mt-5 space-y-3 border-t border-hairline pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => void handleStepTap(item, false)}
                          className={`inline-flex min-h-[44px] items-center gap-2 rounded-full border px-4 text-[13px] font-medium transition-colors cursor-pointer ${
                            isDone
                              ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                              : 'border-hairline-strong bg-canvas text-ink hover:border-[var(--midad-accent)]'
                          }`}
                        >
                          {isDone ? (
                            <>
                              <Check className="h-4 w-4 text-accent" strokeWidth={1.7} />
                              <span>تمّ الذكر</span>
                            </>
                          ) : (
                            <>
                              <span className="font-mono-tabular text-accent">
                                {doneCount}/{item.repeatCount}
                              </span>
                              <span>تسبيح</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setOpenSourceIds((prev) => ({...prev, [item.id]: !prev[item.id]}))
                          }
                          aria-expanded={sourceOpen}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-full border border-hairline px-3.5 text-[12px] text-ink-secondary hover:border-hairline-strong hover:text-ink cursor-pointer"
                        >
                          <span>المصدر</span>
                          <ChevronDown
                            className={`h-3.5 w-3.5 transition-transform ${
                              sourceOpen ? 'rotate-180' : ''
                            }`}
                            strokeWidth={1.45}
                          />
                        </button>
                      </div>

                      <div
                        role="group"
                        aria-label="نسخ ومشاركة وتصفير"
                        className="grid grid-cols-3 gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => void handleCopyItem(item)}
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-hairline bg-canvas/65 px-2.5 text-[12px] font-medium text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink cursor-pointer"
                        >
                          <Copy className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                          <span>نسخ</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => void handleShareItem(item)}
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-hairline bg-canvas/65 px-2.5 text-[12px] font-medium text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink cursor-pointer"
                        >
                          <Share2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                          <span>مشاركة</span>
                        </button>

                        <button
                          type="button"
                          disabled={doneCount <= 0}
                          onClick={() => void handleResetSingleItem(item)}
                          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-hairline bg-canvas/65 px-2.5 text-[12px] font-medium text-ink-secondary transition-colors hover:border-[var(--midad-accent)] hover:text-accent disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                          <span>تصفير</span>
                        </button>
                      </div>
                    </div>

                    {sourceOpen && (
                      <div className="mt-3 rounded-xl border border-hairline bg-canvas/70 px-4 py-3 text-[12px] leading-relaxed text-ink-secondary">
                        <p className="font-medium text-ink">{item.sourceAr}</p>
                        {item.virtueAr && <p className="mt-1 text-ink-muted">{item.virtueAr}</p>}
                      </div>
                    )}
                  </article>
                );
              })
            )}

            {isAllComplete && (
              <div className="mt-6 rounded-2xl border border-[var(--midad-accent)]/40 bg-accent-soft/35 p-6 text-center space-y-3">
                <Check className="mx-auto h-7 w-7 text-accent" strokeWidth={1.6} />
                <p className="font-editorial text-[22px] text-ink">تقبل الله ذكرك وطاعتك</p>
                <p className="text-[13px] text-ink-secondary">
                  أتممت {activeCategory.titleAr} اليوم وأدام الله عليك السكينة والطمأنينة.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => void handleResetCategory()}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-full border border-hairline-strong bg-canvas px-4 text-[12px] text-ink cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>إعادة القراءة</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenCategory(null)}
                    className="inline-flex min-h-[42px] items-center rounded-full bg-[var(--midad-accent)] px-5 text-[12px] font-medium text-[var(--midad-on-accent)] cursor-pointer"
                  >
                    العودة للأذكار
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Compact Jump Index Drawer ("فهرس الأذكار") */}
        {indexDrawerOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="فهرس الأذكار"
            className="fixed inset-0 z-layer-modal flex items-end justify-center bg-black/55 backdrop-blur-[2px] sm:items-center sm:p-4"
          >
            <div className="flex max-h-[82dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-hairline bg-sheet sm:rounded-3xl">
              <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
                <h2 className="text-[15px] font-medium text-ink">فهرس الأذكار</h2>
                <button
                  type="button"
                  onClick={() => setIndexDrawerOpen(false)}
                  aria-label="إغلاق الفهرس"
                  className="flex h-10 w-10 items-center justify-center rounded-full border border-hairline text-ink-secondary hover:text-ink cursor-pointer"
                >
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
              </div>
              <ul className="flex-1 overflow-y-auto divide-y divide-[var(--midad-hairline)] p-2 touch-pan-y overscroll-contain">
                {items.map((item, idx) => {
                  const cnt = activeProgress?.counts[item.id] ?? 0;
                  const done = cnt >= item.repeatCount;
                  const preview = item.titleAr ?? item.textAr.slice(0, 44).trim() + '...';
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setCardIndex(idx);
                          setViewMode('card');
                          setIndexDrawerOpen(false);
                        }}
                        className={`flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl px-3.5 text-right transition-colors cursor-pointer ${
                          idx === safeCardIndex
                            ? 'bg-accent-soft text-accent'
                            : 'text-ink hover:bg-[var(--midad-hover)]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono-tabular text-[11px] text-ink-muted w-5 shrink-0">
                            {idx + 1}
                          </span>
                          <span className="text-[13px] truncate">{preview}</span>
                        </div>
                        <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-mono-tabular text-ink-muted">
                          {done ? (
                            <Check className="h-3.5 w-3.5 text-accent" strokeWidth={1.8} />
                          ) : (
                            `${cnt}/${item.repeatCount}`
                          )}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        )}

        {/* Custom Theme-Matched Reset All Confirmation Modal */}
        {confirmResetAllOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-all-adhkar-title"
            onClick={() => setConfirmResetAllOpen(false)}
            className="fixed inset-0 z-layer-modal flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-2xl border border-hairline-strong bg-sheet p-6 space-y-4 shadow-2xl"
            >
              <div className="space-y-1.5">
                <h2
                  id="reset-all-adhkar-title"
                  className="font-editorial text-xl font-medium text-ink"
                >
                  تصفير جميع عدّادات {activeCategory.titleAr}
                </h2>
                <p className="text-xs leading-relaxed text-ink-secondary">
                  سيتم إعادة ضبط عدّادات جميع الأذكار في هذا الباب لليوم إلى الصفر. هل تريد المتابعة؟
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmResetAllOpen(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-hairline bg-canvas px-4 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={() => void handleResetCategory()}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[var(--midad-accent)] px-5 text-xs font-medium text-[var(--midad-on-accent)] hover:opacity-90 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.6} />
                  <span>تصفير الكل</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ---- Categories Landing View ----
  const primaryCats = ADHKAR_CATEGORIES.filter((c) => c.group === 'primary');
  const occasionCats = ADHKAR_CATEGORIES.filter((c) => c.group === 'occasion');
  const extraCats = ADHKAR_CATEGORIES.filter((c) => c.group === 'extra');

  const renderCategoryCard = (cat: AdhkarCategory) => {
    const Icon = getCategoryIcon(cat.id);
    const prog = computeCategoryCompletionRatio(cat.id, todayProgress[cat.id]);
    const isRecommended = recommendedCategoryId === cat.id;
    return (
      <button
        key={cat.id}
        type="button"
        onClick={() => handleOpenCategory(cat.id)}
        className={`group flex min-h-[76px] w-full items-center justify-between gap-3 rounded-2xl border p-4 text-right transition-colors cursor-pointer ${
          isRecommended
            ? 'border-[var(--midad-accent)]/55 bg-accent-soft/40'
            : 'border-hairline bg-sheet hover:border-hairline-strong'
        }`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-3.5">
          <span
            className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
              isRecommended
                ? 'border-[var(--midad-accent)]/45 bg-canvas text-accent'
                : 'border-hairline bg-canvas/80 text-accent'
            }`}
          >
            <Icon className="h-5 w-5" strokeWidth={1.4} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="truncate text-[15px] font-medium text-ink">{cat.titleAr}</span>
              {isRecommended && (
                <span className="inline-flex items-center rounded-full bg-accent-soft px-2 py-0.5 text-[10px] font-medium text-accent">
                  مقترح الآن
                </span>
              )}
            </div>
            <p className="mt-0.5 truncate text-[12px] text-ink-muted">{cat.subtitleAr}</p>
            {prog.doneSteps > 0 && (
              <div className="mt-2 h-[2px] w-full max-w-[160px] overflow-hidden rounded-full bg-[var(--midad-hairline-strong)]/60">
                <div
                  className="h-full bg-[var(--midad-accent)] transition-[width] duration-300"
                  style={{width: `${Math.round(prog.ratio * 100)}%`}}
                />
              </div>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="text-[11px] tabular-nums text-ink-muted">
            {prog.doneSteps > 0
              ? `${toArabicIndicDigits(Math.round(prog.ratio * 100))}٪`
              : `${toArabicIndicDigits(cat.items.length)}`}
          </span>
          <ChevronLeft
            className="h-4 w-4 text-ink-muted transition-transform group-hover:-translate-x-0.5"
            strokeWidth={1.45}
          />
        </div>
      </button>
    );
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-28 pt-6 sm:px-6">
      <header className="mb-6">
        <p className="text-[12px] font-medium text-accent">محراب الذكر والدعاء</p>
        <h1 className="mt-1 font-editorial text-[28px] font-medium leading-tight text-ink sm:text-[32px]">
          الأذكار والأدعية المأثورة
        </h1>
        <p className="mt-1.5 text-[13px] leading-relaxed text-ink-muted">
          متاحة بالكامل دون اتصال، موثّقة من القرآن الكريم والسنة الصحيحة.
        </p>
      </header>

      <div className="relative mb-7">
        <Search
          className="pointer-events-none absolute right-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted"
          strokeWidth={1.45}
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="ابحث في الأذكار أو الأدعية أو المصادر..."
          aria-label="ابحث في الأذكار"
          className="min-h-[48px] w-full rounded-full border border-hairline bg-sheet pl-11 pr-11 text-[16px] sm:text-[14px] text-ink placeholder:text-ink-muted focus:border-[var(--midad-accent)] focus:outline-none"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="مسح البحث"
            className="absolute left-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted hover:text-ink cursor-pointer"
          >
            <X className="h-4 w-4" strokeWidth={1.45} />
          </button>
        )}
      </div>

      {searchQuery.trim() ? (
        <section className="space-y-3">
          <p className="text-[12px] text-ink-muted">
            نتائج البحث:{' '}
            <span className="tabular-nums text-accent">
              {toArabicIndicDigits(searchResults.length)}
            </span>
          </p>
          {searchResults.length === 0 ? (
            <div className="rounded-2xl border border-hairline bg-sheet p-8 text-center text-[13px] text-ink-muted">
              لا توجد نتائج مطابقة لـ «{searchQuery}». جرّب كلمات أبسط مثل: الكرسي، الاستغفار، السفر.
            </div>
          ) : (
            searchResults.slice(0, 20).map(({category, item}) => (
              <button
                key={`${category.id}:${item.id}`}
                type="button"
                onClick={() => handleOpenCategory(category.id)}
                className="w-full rounded-2xl border border-hairline bg-sheet p-4 text-right transition-colors hover:border-hairline-strong cursor-pointer"
              >
                <p className="mb-1.5 text-[11px] font-medium text-accent">{category.titleAr}</p>
                <p
                  className={`line-clamp-3 text-[18px] leading-relaxed text-ink ${
                    isQuranicDhikr(item) ? 'font-quran' : 'font-editorial'
                  }`}
                >
                  {formatDhikrText(item)}
                </p>
                <p className="mt-2 text-[11px] text-ink-muted">{item.sourceAr}</p>
              </button>
            ))
          )}
        </section>
      ) : (
        <div className="space-y-8">
          {onOpenRuqyah && (
            <section aria-label="الرقية الشرعية وآيات السكينة">
              <button
                type="button"
                onClick={onOpenRuqyah}
                className="flex min-h-[60px] w-full items-center justify-between gap-4 rounded-2xl border border-hairline bg-sheet/80 px-4 py-3.5 text-right transition-colors hover:border-[var(--midad-accent)]/50 hover:bg-sheet cursor-pointer"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-hairline bg-accent-soft/60 text-accent">
                    <ShieldCheck className="h-[18px] w-[18px]" strokeWidth={1.45} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-ink">الرقية الشرعية وآيات السكينة</p>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-ink-muted">
                      الرقية المأثورة من القرآن والسنة، وآيات السكينة، وآداب الرقية بهدوء.
                    </p>
                  </div>
                </div>
                <ChevronLeft
                  className="h-4 w-4 shrink-0 text-ink-muted"
                  strokeWidth={1.45}
                  aria-hidden="true"
                />
              </button>
            </section>
          )}

          <section>
            <h2 className="mb-3 text-[13px] font-medium text-ink-secondary">الأذكار اليومية</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {primaryCats.map(renderCategoryCard)}
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-[13px] font-medium text-ink-secondary">المناسبات والعبادات</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {occasionCats.map(renderCategoryCard)}
            </div>
          </section>

          <section>
            <h2 className="mb-3 text-[13px] font-medium text-ink-secondary">أذكار متفرقة</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {extraCats.map(renderCategoryCard)}
            </div>
          </section>

          {onOpenSadaqah && (
            <section aria-label="الصدقة الجارية ودعاء الميت" className="pt-2">
              <button
                type="button"
                onClick={onOpenSadaqah}
                className="flex min-h-[60px] w-full items-center justify-between gap-4 rounded-2xl border border-hairline bg-sheet/70 px-4 py-3.5 text-right transition-colors hover:border-hairline-strong hover:bg-sheet cursor-pointer"
              >
                <div className="flex min-w-0 items-center gap-3.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft/60 text-accent">
                    <HeartHandshake className="h-[17px] w-[17px]" strokeWidth={1.45} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[14px] font-medium text-ink">الصدقة الجارية ودعاء الميت</p>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-ink-muted">
                      أدعية مأثورة للمتوفى وبطاقات الدعاء بالرحمة المراجَعة.
                    </p>
                  </div>
                </div>
                <ChevronLeft
                  className="h-4 w-4 shrink-0 text-ink-muted"
                  strokeWidth={1.45}
                  aria-hidden="true"
                />
              </button>
            </section>
          )}
        </div>
      )}
    </div>
  );
};
export default AdhkarPage;
