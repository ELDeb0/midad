import React, {useEffect, useMemo, useState} from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {Check, Heart, Play, RefreshCw, Search, X} from 'lucide-react';
import {audioRepository} from '../../services/audioRepository';
import {reciterCatalog} from '../../services/reciterCatalog';
import {reciterHealth} from '../../services/reciterHealth';
import {useReciterPreview} from './hooks/useReciterPreview';
import {
  extractReciterInitial,
  filterReciters,
  getReciterStylePillLabel,
  groupRecitersByBaseName,
  isReciterAyahSynced,
  isReciterComplete114,
  type ReciterFilterId,
} from './utils/reciterSearch';
import type {AudioBitrate, ReciterProfile} from '../../types';
import {formatMushafNumber} from '../../utils';

interface ReciterPickerSheetProps {
  open: boolean;
  selectedReciterId: string;
  selectedBitrate: AudioBitrate;
  useArabicIndic?: boolean;
  initialFilter?: ReciterFilterId;
  onSelect: (reciterId: string, bitrate: AudioBitrate) => void;
  onClose: () => void;
}

const FILTER_CHIPS: readonly {id: ReciterFilterId; label: string}[] = [
  {id: 'all', label: 'الكل'},
  {id: 'core', label: 'الأكثر ثباتاً'},
  {id: 'ayah', label: 'متزامن بالآية'},
  {id: 'favorites', label: 'المفضلة'},
  {id: 'murattal', label: 'مرتل'},
  {id: 'mujawwad', label: 'مجود'},
  {id: 'muallim', label: 'معلم'},
  {id: 'other-riwayah', label: 'روايات أخرى'},
  {id: 'complete-114', label: 'كامل ١١٤ سورة'},
  {id: 'offline', label: 'محمّل أوفلاين'},
];

const SCHOOL_RING: Record<NonNullable<ReciterProfile['school']>, string> = {
  egyptian: 'border-[var(--midad-accent)]/50 text-accent bg-accent-soft/70',
  haramain: 'border-hairline-strong text-ink bg-canvas',
  modern: 'border-[#5DA396]/40 text-[#5DA396] bg-[#5DA396]/10',
  other: 'border-hairline text-ink-secondary bg-canvas',
};

const RING_RADIUS = 16;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

export const ReciterPickerSheet: React.FC<ReciterPickerSheetProps> = ({
  open,
  selectedReciterId,
  selectedBitrate,
  useArabicIndic = true,
  initialFilter = 'all',
  onSelect,
  onClose,
}) => {
  const [catalog, setCatalog] = useState<readonly ReciterProfile[]>(() => reciterCatalog.list());
  const [unavailableIds, setUnavailableIds] = useState<Set<string>>(() =>
    reciterHealth.getUnavailableSet()
  );
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ReciterFilterId>(initialFilter);
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(new Set());
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [cachedIds, setCachedIds] = useState<Set<string>>(new Set());
  const [refreshing, setRefreshing] = useState(false);
  const [recheckingHealth, setRecheckingHealth] = useState(false);

  // Strictly isolated ~10-second preview controller (never modifies lastRead/lastListened/dock!)
  const preview = useReciterPreview(open);

  useEffect(() => {
    setFilter(initialFilter);
  }, [initialFilter, open]);

  useEffect(() => {
    const unsubCatalog = reciterCatalog.subscribe(setCatalog);
    const unsubHealth = reciterHealth.subscribe(setUnavailableIds);
    return () => {
      unsubCatalog();
      unsubHealth();
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void reciterCatalog.hydrate();
    void reciterCatalog.getPrefs().then((prefs) => {
      if (!active) return;
      setFavoriteIds(new Set(prefs.favoriteIds));
      setRecentIds(prefs.recentIds);
    });
    void audioRepository.getCachedReciterIds().then((ids) => {
      if (active) setCachedIds(ids);
    });
    return () => {
      active = false;
    };
  }, [open]);

  const counts = useMemo(() => {
    let ayahSynced = 0;
    let surahOnly = 0;
    for (const r of catalog) {
      if (isReciterAyahSynced(r)) ayahSynced += 1;
      else surahOnly += 1;
    }
    return {ayahSynced, surahOnly, total: catalog.length};
  }, [catalog]);

  const pinnedReciters = useMemo(() => {
    const orderedIds = Array.from(new Set([...recentIds, ...Array.from(favoriteIds)]));
    return orderedIds
      .map((id) => catalog.find((r) => r.id === id))
      .filter((r): r is ReciterProfile => Boolean(r) && !unavailableIds.has(r!.id))
      .slice(0, 10);
  }, [catalog, recentIds, favoriteIds, unavailableIds]);

  const grouped = useMemo(() => {
    const filtered = filterReciters(catalog, {query, filter, favoriteIds, cachedIds});
    return groupRecitersByBaseName(filtered, favoriteIds, cachedIds, unavailableIds);
  }, [catalog, query, filter, favoriteIds, cachedIds, unavailableIds]);

  const handleToggleFavorite = async (reciterId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = await reciterCatalog.toggleFavorite(reciterId);
    setFavoriteIds(new Set(next));
  };

  const handlePreviewClick = (reciterId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    preview.togglePreview(reciterId);
  };

  const handleSelectVariant = (reciter: ReciterProfile, requestedBr?: AudioBitrate) => {
    preview.stopPreview();
    const bitrate =
      requestedBr && reciter.availableBitrates.includes(requestedBr)
        ? requestedBr
        : reciter.availableBitrates.includes(selectedBitrate)
          ? selectedBitrate
          : reciter.defaultBitrate;
    onSelect(reciter.id, bitrate);
    onClose();
  };

  const handleManualRefresh = async () => {
    setRefreshing(true);
    await reciterCatalog.refreshFromRemote();
    setRefreshing(false);
  };

  const handleRecheckHealth = async () => {
    setRecheckingHealth(true);
    if (unavailableIds.size > 0) {
      await reciterHealth.recheckReciters(catalog, (r) => {
        const previewSurah =
          r.surahList && r.surahList.length > 0 && !r.surahList.includes(1) ? r.surahList[0] : 1;
        const t = audioRepository.resolveAyahTrack(previewSurah, 1, r.id, r.defaultBitrate);
        return t.url || null;
      });
    } else {
      reciterHealth.clearAll();
    }
    setRecheckingHealth(false);
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-layer-modal flex items-end md:items-center justify-center p-0 md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="مكتبة القُرّاء"
        >
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            transition={{duration: 0.18}}
            onClick={onClose}
            className="absolute inset-0 bg-black/60"
          />

          <motion.div
            initial={{opacity: 0, y: 28}}
            animate={{opacity: 1, y: 0}}
            exit={{opacity: 0, y: 24}}
            transition={{type: 'spring', damping: 32, stiffness: 320}}
            className="relative z-10 w-full md:max-w-2xl max-h-[88dvh] bg-sheet border border-hairline rounded-t-2xl md:rounded-2xl flex flex-col overflow-hidden safe-pb"
          >
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b border-hairline shrink-0">
              <div className="min-w-0">
                <h2 className="font-editorial text-lg font-bold text-ink">مكتبة القُرّاء</h2>
                <p className="text-[11px] text-ink-muted mt-0.5 truncate">
                  {formatMushafNumber(counts.ayahSynced, useArabicIndic)} متزامن بالآية
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  {formatMushafNumber(counts.surahOnly, useArabicIndic)} تلاوة سورة كاملة
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleManualRefresh()}
                  aria-label="تحديث قائمة القراء"
                  title="تحديث القائمة"
                  className="w-10 h-10 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
                >
                  <RefreshCw
                    size={16}
                    strokeWidth={1.5}
                    className={refreshing ? 'animate-spin text-accent' : ''}
                  />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="إغلاق مكتبة القراء"
                  className="w-10 h-10 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
                >
                  <X size={18} strokeWidth={1.5} />
                </button>
              </div>
            </div>

            {/* Search & Scrollable Filter Chips */}
            <div className="px-5 pt-3.5 pb-3 space-y-3 border-b border-hairline shrink-0">
              <div className="relative">
                <Search
                  size={15}
                  strokeWidth={1.5}
                  aria-hidden="true"
                  className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-ink-muted"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="ابحث باسم القارئ أو الرواية..."
                  aria-label="ابحث باسم القارئ أو الرواية"
                  className="w-full min-h-[42px] ps-9 pe-3 text-base sm:text-sm bg-canvas text-ink placeholder:text-ink-muted border border-hairline rounded-lg focus:outline-none focus:border-[var(--midad-accent)]"
                />
              </div>

              <div
                className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1 no-scrollbar"
                role="group"
                aria-label="تصفية القراء"
              >
                {FILTER_CHIPS.map((chip) => {
                  const active = filter === chip.id;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setFilter(chip.id)}
                      aria-pressed={active}
                      className={`px-3 min-h-[34px] text-xs rounded-md border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                          : 'border-hairline bg-canvas text-ink-muted hover:text-ink'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              {/* Quiet health recheck strip when any reciter failed recently */}
              {unavailableIds.size > 0 && (
                <div className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-ink-muted">
                  <span>
                    {formatMushafNumber(unavailableIds.size, useArabicIndic)} قارئ غير متاح مؤقتاً
                  </span>
                  <button
                    type="button"
                    disabled={recheckingHealth}
                    onClick={() => void handleRecheckHealth()}
                    className="inline-flex items-center gap-1 text-accent hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw
                      size={11}
                      strokeWidth={1.6}
                      className={recheckingHealth ? 'animate-spin' : ''}
                    />
                    <span>إعادة فحص المتاح</span>
                  </button>
                </div>
              )}

              {/* Quiet "استكمال التلاوة" action when a preview paused active recitation */}
              {preview.canResumeMain && !preview.activeReciterId && (
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-hairline bg-canvas text-xs">
                  <span className="text-ink-secondary">تم إيقاف التلاوة مؤقتاً أثناء المعاينة</span>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={preview.resumeMain}
                      className="text-accent font-medium hover:underline cursor-pointer"
                    >
                      استكمال التلاوة
                    </button>
                    <button
                      type="button"
                      onClick={preview.dismissResumeMain}
                      aria-label="إخفاء"
                      className="text-ink-muted hover:text-ink cursor-pointer"
                    >
                      <X size={13} strokeWidth={1.5} />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Pinned Recent & Favorites Strip */}
            {!query.trim() && filter === 'all' && pinnedReciters.length > 0 && (
              <div className="px-5 py-3 border-b border-hairline bg-canvas/50 shrink-0">
                <p className="text-[11px] text-ink-muted mb-2">الأخيرة والمفضلة</p>
                <div className="flex items-center gap-2 overflow-x-auto pb-0.5 no-scrollbar">
                  {pinnedReciters.map((rec) => {
                    const selected = rec.id === selectedReciterId;
                    const synced = isReciterAyahSynced(rec);
                    return (
                      <button
                        key={`pin-${rec.id}`}
                        type="button"
                        onClick={() => handleSelectVariant(rec)}
                        className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg border shrink-0 transition-colors cursor-pointer ${
                          selected
                            ? 'border-[var(--midad-accent)] bg-accent-soft text-accent'
                            : 'border-hairline bg-sheet text-ink hover:bg-[var(--midad-hover)]'
                        }`}
                      >
                        <span
                          className={`w-6 h-6 rounded-full border inline-flex items-center justify-center text-[11px] font-editorial font-bold ${
                            SCHOOL_RING[rec.school ?? 'other']
                          }`}
                        >
                          {extractReciterInitial(rec.nameAr)}
                        </span>
                        <span className="text-xs font-medium whitespace-nowrap">
                          {rec.nameAr.replace(/\s*\(.*?\)\s*/g, '').trim()}
                        </span>
                        <span className={`text-[10px] ${synced ? 'text-accent' : 'text-ink-muted'}`}>
                          {synced ? 'بالآية' : 'سورة'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Grouped Reciters List */}
            <ul className="overflow-y-auto divide-y divide-[var(--midad-hairline)] flex-1">
              {grouped.length === 0 ? (
                <li className="px-5 py-12 text-center space-y-2">
                  <p className="text-sm text-ink-secondary">لا توجد نتائج مطابقة للبحث.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setFilter('all');
                    }}
                    className="text-xs text-accent hover:underline cursor-pointer"
                  >
                    عرض جميع القراء
                  </button>
                </li>
              ) : (
                grouped.map((group) => {
                  const activeVariantInGroup = group.variants.find((v) => v.id === selectedReciterId);
                  const currentVariant = activeVariantInGroup ?? group.primaryVariant;
                  const isPreviewLoading =
                    preview.activeReciterId === currentVariant.id && preview.status === 'loading';
                  const isPreviewPlaying =
                    preview.activeReciterId === currentVariant.id && preview.status === 'playing';
                  const hasPreviewRowError = preview.errorReciterId === currentVariant.id;
                  const isRowUnavailable = unavailableIds.has(currentVariant.id);

                  const isFav = favoriteIds.has(currentVariant.id) || group.isFavorite;
                  const isSynced = isReciterAyahSynced(currentVariant);
                  const isPartial = !isReciterComplete114(currentVariant);
                  const singleRiwayahLabel =
                    currentVariant.riwayahLabelAr ??
                    (currentVariant.riwayah === 'hafs' ? 'حفص عن عاصم' : 'ورش عن نافع');

                  const dashOffset = RING_CIRCUMFERENCE * (1 - preview.progress);

                  return (
                    <li
                      key={group.groupKey}
                      className={`px-5 py-3.5 space-y-2 hover:bg-[var(--midad-hover)]/45 transition-colors ${
                        isRowUnavailable ? 'opacity-75' : ''
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        {/* Calligraphic Initial Circle */}
                        <button
                          type="button"
                          onClick={() => handleSelectVariant(currentVariant)}
                          className={`w-10 h-10 rounded-full border shrink-0 inline-flex items-center justify-center font-editorial text-base font-bold cursor-pointer ${
                            SCHOOL_RING[group.school ?? 'other']
                          }`}
                          aria-label={`اختيار ${group.displayNameAr}`}
                        >
                          {group.initial}
                        </button>

                        {/* Name & micro-subtitle */}
                        <button
                          type="button"
                          onClick={() => handleSelectVariant(currentVariant)}
                          className="flex-1 min-w-0 text-right cursor-pointer"
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-medium text-ink truncate">
                              {group.displayNameAr}
                            </span>
                            {group.hasOffline && (
                              <span
                                title="محفوظ محلياً دون إنترنت"
                                className="w-1.5 h-1.5 rounded-full bg-[var(--midad-accent)] shrink-0"
                                aria-label="محمّل أوفلاين"
                              />
                            )}
                            {activeVariantInGroup && (
                              <Check size={14} strokeWidth={1.8} className="text-accent shrink-0" />
                            )}
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 text-[11px] text-ink-muted flex-wrap">
                            <span>{currentVariant.styleAr}</span>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{singleRiwayahLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span className={isSynced ? 'text-accent font-medium' : 'text-ink-muted'}>
                              {isSynced ? 'بالآية' : 'سورة'}
                            </span>
                            {isPartial && currentVariant.surahTotal && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>
                                  {formatMushafNumber(currentVariant.surahTotal, useArabicIndic)} سورة
                                </span>
                              </>
                            )}
                            {isRowUnavailable && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-ink-muted italic">غير متاح مؤقتاً</span>
                              </>
                            )}
                          </div>
                        </button>

                        {/* Isolated 10-second preview button (idle / loading / playing ring+pulse) */}
                        <button
                          type="button"
                          onClick={(e) => handlePreviewClick(currentVariant.id, e)}
                          aria-label={
                            isPreviewPlaying || isPreviewLoading
                              ? 'إيقاف المعاينة'
                              : `معاينة صوت ${group.displayNameAr}`
                          }
                          title={isPreviewPlaying || isPreviewLoading ? 'إيقاف المعاينة' : 'معاينة ١٠ ثوانٍ'}
                          className={`relative w-9 h-9 rounded-full border shrink-0 inline-flex items-center justify-center transition-colors cursor-pointer ${
                            isPreviewPlaying || isPreviewLoading
                              ? 'border-transparent bg-accent-soft text-accent'
                              : 'border-hairline bg-canvas text-ink-secondary hover:text-accent hover:border-[var(--midad-accent)]/60'
                          }`}
                        >
                          {isPreviewLoading && (
                            <svg
                              viewBox="0 0 36 36"
                              className="w-9 h-9 absolute inset-0 animate-spin"
                              aria-hidden="true"
                            >
                              <circle
                                cx="18"
                                cy="18"
                                r={RING_RADIUS}
                                fill="none"
                                stroke="var(--midad-hairline)"
                                strokeWidth="1.5"
                              />
                              <circle
                                cx="18"
                                cy="18"
                                r={RING_RADIUS}
                                fill="none"
                                stroke="var(--midad-accent)"
                                strokeWidth="1.6"
                                strokeLinecap="round"
                                strokeDasharray={`${RING_CIRCUMFERENCE * 0.28} ${RING_CIRCUMFERENCE}`}
                              />
                            </svg>
                          )}

                          {isPreviewPlaying && (
                            <>
                              <svg
                                viewBox="0 0 36 36"
                                className="w-9 h-9 absolute inset-0 -rotate-90"
                                aria-hidden="true"
                              >
                                <circle
                                  cx="18"
                                  cy="18"
                                  r={RING_RADIUS}
                                  fill="none"
                                  stroke="var(--midad-hairline)"
                                  strokeWidth="1.5"
                                />
                                <circle
                                  cx="18"
                                  cy="18"
                                  r={RING_RADIUS}
                                  fill="none"
                                  stroke="var(--midad-accent)"
                                  strokeWidth="1.75"
                                  strokeLinecap="round"
                                  strokeDasharray={RING_CIRCUMFERENCE}
                                  strokeDashoffset={dashOffset}
                                />
                              </svg>
                              <span className="inline-flex items-end gap-[2px] h-[11px]" aria-hidden="true">
                                <span className="midad-pulse-bar" style={{animationDelay: '0ms'}} />
                                <span className="midad-pulse-bar" style={{animationDelay: '210ms'}} />
                                <span className="midad-pulse-bar" style={{animationDelay: '105ms'}} />
                              </span>
                            </>
                          )}

                          {!isPreviewLoading && !isPreviewPlaying && (
                            <Play size={12} strokeWidth={1.7} className="translate-x-[1px]" />
                          )}
                        </button>

                        {/* Favorite Heart */}
                        <button
                          type="button"
                          onClick={(e) => void handleToggleFavorite(currentVariant.id, e)}
                          aria-label={isFav ? 'إزالة من المفضلة' : 'إضافة للمفضلة'}
                          aria-pressed={isFav}
                          className={`w-9 h-9 rounded-full shrink-0 inline-flex items-center justify-center transition-colors cursor-pointer ${
                            isFav ? 'text-accent' : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          <Heart
                            size={16}
                            strokeWidth={1.5}
                            fill={isFav ? 'currentColor' : 'none'}
                          />
                        </button>
                      </div>

                      {/* Quiet inline row error note instead of silent preview failure */}
                      {hasPreviewRowError && (
                        <p role="alert" className="ps-[52px] text-[11px] text-accent">
                          تعذّرت المعاينة — جرّب قارئاً آخر
                        </p>
                      )}

                      {/* Expandable style/riwayah pills when a Qari has multiple recordings */}
                      {group.variants.length > 1 && (
                        <div className="flex items-center gap-1.5 flex-wrap ps-[52px]">
                          {group.variants.map((variant) => {
                            const selected = variant.id === selectedReciterId;
                            const vSynced = isReciterAyahSynced(variant);
                            const vPartial = !isReciterComplete114(variant);
                            const vUnavailable = unavailableIds.has(variant.id);
                            return (
                              <button
                                key={variant.id}
                                type="button"
                                onClick={() => handleSelectVariant(variant)}
                                className={`inline-flex items-center gap-1.5 px-2.5 min-h-[28px] text-[11px] rounded-md border transition-colors cursor-pointer ${
                                  selected
                                    ? 'border-[var(--midad-accent)] bg-accent-soft text-accent font-medium'
                                    : vUnavailable
                                      ? 'border-hairline bg-canvas text-ink-muted opacity-65'
                                      : 'border-hairline bg-canvas text-ink-secondary hover:text-ink hover:border-hairline-strong'
                                }`}
                              >
                                <span>{getReciterStylePillLabel(variant)}</span>
                                <span
                                  className={`text-[10px] ${
                                    vSynced ? 'text-accent' : 'text-ink-muted'
                                  }`}
                                >
                                  {vSynced
                                    ? 'بالآية'
                                    : vPartial
                                      ? `${formatMushafNumber(variant.surahTotal ?? 0, useArabicIndic)} س`
                                      : 'سورة'}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </li>
                  );
                })
              )}
            </ul>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
