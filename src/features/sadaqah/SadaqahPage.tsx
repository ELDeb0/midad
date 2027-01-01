import React, {useCallback, useEffect, useMemo, useState} from 'react';
import {AlertCircle, Plus, Search, Shuffle, X} from 'lucide-react';
import {SubPageHeader} from '../../components/layout/SubPageHeader';
import {formatMushafNumber} from '../../utils';
import {fairShuffle} from '../../utils/fairShuffle';
import {DeceasedDuasSection} from './components/DeceasedDuasSection';
import {MemorialCard} from './components/MemorialCard';
import {MemorialDuaModal} from './components/MemorialDuaModal';
import {
  SadaqahServiceError,
  fetchPublicMemorialById,
  fetchPublicMemorialPool,
  type SadaqahPublicMemorial,
} from './services/sadaqahService';
import {normalizeArabicForSearch} from './utils/sadaqahValidation';

const WALL_PAGE_SIZE = 12;

export interface SadaqahPageProps {
  initialTab?: 'duas' | 'wall';
  initialMemorialId?: string | null;
  useArabicIndic: boolean;
  onChangeTab: (tab: 'duas' | 'wall') => void;
  onClearMemorialId?: () => void;
  onOpenSubmit: () => void;
  onReadQuranPage: () => void;
  onBack: () => void;
  onToast?: (msg: string) => void;
}

export const SadaqahPage: React.FC<SadaqahPageProps> = ({
  initialTab = 'duas',
  initialMemorialId = null,
  useArabicIndic,
  onChangeTab,
  onClearMemorialId,
  onOpenSubmit,
  onReadQuranPage,
  onBack,
  onToast,
}) => {
  const [activeTab, setActiveTab] = useState<'duas' | 'wall'>(initialTab);
  const [shuffledPool, setShuffledPool] = useState<SadaqahPublicMemorial[]>([]);
  const [visibleCount, setVisibleCount] = useState(WALL_PAGE_SIZE);
  const [loadingWall, setLoadingWall] = useState(false);
  const [wallLoadedOnce, setWallLoadedOnce] = useState(false);
  const [wallError, setWallError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedMemorial, setSelectedMemorial] = useState<SadaqahPublicMemorial | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const loadInitialWall = useCallback(async (forceRefresh = false) => {
    setLoadingWall(true);
    setWallError(null);
    try {
      const res = await fetchPublicMemorialPool({forceRefresh});
      setShuffledPool(fairShuffle(res.items));
      setVisibleCount(WALL_PAGE_SIZE);
      setWallLoadedOnce(true);
    } catch (err) {
      setWallError(
        err instanceof SadaqahServiceError
          ? err.message
          : 'تعذّر تحميل البطاقات المنشورة حالياً. يمكنك تصفح أدعية الميت دون اتصال.'
      );
      setWallLoadedOnce(true);
    } finally {
      setLoadingWall(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'wall' && !wallLoadedOnce && !loadingWall) {
      void loadInitialWall();
    }
  }, [activeTab, wallLoadedOnce, loadingWall, loadInitialWall]);

  useEffect(() => {
    if (!initialMemorialId) return;
    let cancelled = false;
    setActiveTab('wall');
    void (async () => {
      const found = await fetchPublicMemorialById(initialMemorialId);
      if (cancelled) return;
      if (found) {
        setSelectedMemorial(found);
      } else {
        onToast?.('هذه الحالة غير متوفرة حالياً أو تمت إزالتها');
        onClearMemorialId?.();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialMemorialId, onClearMemorialId, onToast]);

  const handleReshuffle = () => {
    if (shuffledPool.length <= 1) return;
    setShuffledPool((prev) => fairShuffle(prev));
    setVisibleCount(WALL_PAGE_SIZE);
    onToast?.('حُدّث الترتيب العشوائي بنجاح');
  };

  const handleLoadMore = () => {
    setVisibleCount((prev) => prev + WALL_PAGE_SIZE);
  };

  const handleSwitchTab = (tab: 'duas' | 'wall') => {
    setActiveTab(tab);
    onChangeTab(tab);
  };

  const filteredPool = useMemo(() => {
    const q = normalizeArabicForSearch(searchQuery);
    if (!q) return shuffledPool;
    return shuffledPool.filter(
      (item) =>
        normalizeArabicForSearch(item.deceasedName).includes(q) ||
        normalizeArabicForSearch(item.shortDua).includes(q)
    );
  }, [shuffledPool, searchQuery]);

  const displayedMemorials = useMemo(
    () => (searchQuery.trim() ? filteredPool : filteredPool.slice(0, visibleCount)),
    [filteredPool, searchQuery, visibleCount]
  );

  const hasMore = !searchQuery.trim() && visibleCount < filteredPool.length;

  return (
    <div
      dir="rtl"
      className="mx-auto w-full max-w-4xl px-4 sm:px-6 md:px-10 pb-bottom-stack space-y-6"
    >
      <SubPageHeader
        title="الصدقة الجارية ودعاء الميت"
        subtitle="واحة هادئة للأدعية المأثورة عن النبي ﷺ والدعاء بالرحمة لمن سبقونا إلى الله."
        onBack={onBack}
      />

      {/* Top Segmented Tabs */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="أقسام الصدقة الجارية"
          className="grid grid-cols-2 gap-1 rounded-xl border border-hairline bg-sheet p-1 w-full sm:w-auto sm:min-w-[320px]"
        >
          {(
            [
              ['duas', 'أدعية الميت'],
              ['wall', 'ادعُ لهم بالرحمة'],
            ] as const
          ).map(([id, label]) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => handleSwitchTab(id)}
                className={`min-h-[46px] rounded-lg px-4 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'border border-[var(--midad-accent)]/50 bg-accent-soft text-accent'
                    : 'border border-transparent text-ink-secondary hover:text-ink'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onOpenSubmit}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--midad-accent)] px-5 text-sm font-medium text-[var(--midad-on-accent)] hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
        >
          <Plus size={16} strokeWidth={1.6} />
          <span>إضافة شخص متوفى</span>
        </button>
      </div>

      {/* Tab 1: Offline Authentic Deceased Duas */}
      {activeTab === 'duas' && <DeceasedDuasSection onToast={onToast} />}

      {/* Tab 2: Approved Public Memorial Wall */}
      {activeTab === 'wall' && (
        <div className="space-y-5">
          {/* Calm Hairline Search Bar */}
          <div className="relative">
            <Search
              size={16}
              strokeWidth={1.45}
              aria-hidden="true"
              className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-ink-muted"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالاسم بين البطاقات المنشورة..."
              aria-label="ابحث في بطاقات الدعاء"
              className="min-h-[48px] w-full rounded-xl border border-hairline bg-sheet pl-11 pr-11 text-base text-ink placeholder:text-ink-muted/70 focus:border-[var(--midad-accent)] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="مسح البحث"
                className="absolute left-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-ink-muted hover:text-ink cursor-pointer"
              >
                <X size={16} strokeWidth={1.5} />
              </button>
            )}
          </div>

          {/* Quiet Fairness Note + Subtle Re-Shuffle Control */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-ink-muted">
            <span>يظهر الترتيب عشوائياً في كل زيارة لتكافؤ الفرص في الدعاء</span>
            <button
              type="button"
              onClick={handleReshuffle}
              disabled={loadingWall || shuffledPool.length <= 1}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-hairline bg-sheet px-3 text-xs text-ink-secondary hover:text-accent hover:border-[var(--midad-accent)]/45 disabled:opacity-45 transition-colors cursor-pointer shrink-0"
            >
              <Shuffle size={13} strokeWidth={1.45} />
              <span>ترتيب عشوائي جديد</span>
            </button>
          </div>

          {wallError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E07A5F]/40 bg-[#E07A5F]/10 px-4 py-3.5 text-sm text-[#E07A5F]"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle size={17} strokeWidth={1.5} className="shrink-0 mt-0.5" />
                <span>{wallError}</span>
              </div>
              <button
                type="button"
                onClick={() => void loadInitialWall(true)}
                className="min-h-[40px] rounded-lg border border-current/35 px-3.5 text-xs font-medium cursor-pointer"
              >
                إعادة المحاولة
              </button>
            </div>
          )}

          {loadingWall ? (
            <div
              role="status"
              aria-busy="true"
              aria-label="جارٍ تحميل البطاقات"
              className="grid grid-cols-1 sm:grid-cols-2 gap-4"
            >
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-72 rounded-2xl border border-hairline bg-sheet animate-pulse"
                />
              ))}
            </div>
          ) : displayedMemorials.length === 0 ? (
            <div className="rounded-2xl border border-hairline bg-sheet p-8 sm:p-10 text-center space-y-4">
              <p className="font-editorial text-xl sm:text-2xl font-bold text-ink">
                {searchQuery.trim()
                  ? 'لم يُعثر على اسم مطابق في البطاقات المحمّلة'
                  : 'لا توجد بطاقات منشورة بعد'}
              </p>
              <p className="text-xs sm:text-sm text-ink-secondary max-w-lg mx-auto leading-relaxed [text-wrap:balance]">
                {searchQuery.trim()
                  ? 'جرّب البحث بجزء أبسط من الاسم أو امسح مربع البحث.'
                  : 'يمكنك إضافة شخص متوفى من عائلتك ليُراجع ويُنشر للدعاء له بالرحمة والمغفرة بإذن الله.'}
              </p>
              {!searchQuery.trim() && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={onOpenSubmit}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl bg-[var(--midad-accent)] px-6 text-sm font-medium text-[var(--midad-on-accent)] hover:opacity-90 transition-opacity cursor-pointer"
                  >
                    <Plus size={16} strokeWidth={1.6} />
                    <span>إضافة شخص متوفى</span>
                  </button>
                </div>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {displayedMemorials.map((item) => (
                  <MemorialCard
                    key={item.id}
                    deceasedName={item.deceasedName}
                    deceasedGender={item.deceasedGender}
                    shortDua={item.shortDua}
                    photoSrc={item.photoUrl || item.photoDataUrl}
                    onPray={() => setSelectedMemorial(item)}
                  />
                ))}
              </div>

              {hasMore && (
                <div className="flex flex-col items-center gap-2 pt-3">
                  <p className="text-xs text-ink-muted">
                    المعروض حالياً: {formatMushafNumber(displayedMemorials.length, useArabicIndic)} من{' '}
                    {formatMushafNumber(filteredPool.length, useArabicIndic)} بطاقة
                  </p>
                  <button
                    type="button"
                    onClick={handleLoadMore}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-xl border border-hairline-strong bg-sheet px-7 text-sm font-medium text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
                  >
                    <span>عرض المزيد</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      <MemorialDuaModal
        memorial={selectedMemorial}
        onClose={() => {
          setSelectedMemorial(null);
          if (initialMemorialId) {
            onClearMemorialId?.();
          }
        }}
        onReadQuranPage={onReadQuranPage}
        onToast={onToast}
      />
    </div>
  );
};
export default SadaqahPage;
