import React from 'react';
import {quranRepository} from '../../../services';
import type {AyahRecord, TajweedMode, TypographySettings} from '../../../types';
import {formatMushafNumber} from '../../../utils';
import {
  AyahEndMarker,
  RubElHizbIcon,
  SurahCartouche,
} from '../../../components/icons/MidadGeometry';
import {getPageMeta} from '../../../data/pageMeta';
import {TajweedText} from './TajweedText';
import {MushafPageSkeleton} from './MushafPageSkeleton';
import {MushafOfflineState} from './MushafOfflineState';
import {PageRibbonNotch} from '../../workspace/components/PageRibbonNotch';
import type {AnchorRect} from '../../workspace/components/FloatingAyahDock';
import {
  PeekMaskedText,
  hasMutashabihat,
  type PeekMaskMode,
  type PeekMaskStyle,
} from '../../hifz';

interface MushafPageSheetProps {
  pageNumber: number;
  ayahs: AyahRecord[];
  loading: boolean;
  isPartialSeed: boolean;
  typography: TypographySettings;
  tajweedMode: TajweedMode;
  selectedAyahKey: string | null;
  selectedKeys?: string[];
  activeRecitingAyahKey: string | null;
  resumePulseAyahKey?: string | null;
  spreadSide?: 'single' | 'right' | 'left';
  maskMode?: PeekMaskMode;
  maskStyle?: PeekMaskStyle;
  revealedTokens?: Set<string>;
  onRevealToken?: (ayahKey: string, tokenIndex: number) => void;
  onOpenMutashabihat?: (ayahKey: string) => void;
  onSelectAyah: (ayahKey: string, rect?: AnchorRect) => void;
  onRequestFullPage: (pageNumber: number) => void;
  onJumpNearestCached?: (fromPage: number) => void;
  retrying?: boolean;
  isNeighborPreview?: boolean;
}

const BASMALAH_TEXT = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ';

/**
 * Pure presentational 15-line Madani Mushaf folio component.
 * Cleanly decoupled from selection drawers, swipe gestures, and audio playback.
 */
export const MushafPageSheet: React.FC<MushafPageSheetProps> = ({
  pageNumber,
  ayahs,
  loading,
  isPartialSeed,
  typography,
  tajweedMode,
  selectedAyahKey,
  selectedKeys = [],
  activeRecitingAyahKey,
  resumePulseAyahKey = null,
  spreadSide = 'single',
  maskMode = 'off',
  maskStyle = 'blur',
  revealedTokens,
  onRevealToken,
  onOpenMutashabihat,
  onSelectAyah,
  onRequestFullPage,
  onJumpNearestCached,
  retrying = false,
  isNeighborPreview = false,
}) => {
  const staticMeta = getPageMeta(pageNumber);
  const selectedSet = new Set(
    selectedKeys.length > 0 ? selectedKeys : selectedAyahKey ? [selectedAyahKey] : []
  );
  const firstAyah = ayahs[0];
  const juzNumber = firstAyah?.juzNumber ?? staticMeta.juz;
  const hizbNumber = firstAyah?.hizbNumber ?? staticMeta.hizb;
  const rubGlobal = firstAyah?.rubElHizbNumber ?? (hizbNumber - 1) * 4 + staticMeta.rubInHizb;
  const rubInHizb = ((rubGlobal - 1) % 4) + 1;

  // Render authentic zero-CLS 15-line skeleton directly while loading initial ayahs
  if (loading && ayahs.length === 0) {
    return (
      <MushafPageSkeleton
        pageNumber={pageNumber}
        useArabicIndic={typography.useArabicIndicNumerals}
        spreadSide={spreadSide}
      />
    );
  }

  const surahGroups = ayahs.reduce<{surahNumber: number; items: AyahRecord[]}[]>(
    (acc, ayah) => {
      const last = acc[acc.length - 1];
      if (!last || last.surahNumber !== ayah.surahNumber) {
        acc.push({surahNumber: ayah.surahNumber, items: [ayah]});
      } else {
        last.items.push(ayah);
      }
      return acc;
    },
    []
  );

  const baseFontRem = (spreadSide === 'single' ? 1.62 : 1.38) * typography.quranFontScale;

  const spineClass =
    spreadSide === 'right'
      ? 'book-spine-left rounded-l-none rounded-r-lg border-l-0'
      : spreadSide === 'left'
        ? 'book-spine-right rounded-r-none rounded-l-lg'
        : 'rounded-lg';

  return (
    <article
      aria-label={`صفحة ${pageNumber} من المصحف الشريف`}
      className={`mushaf-page-frame relative bg-sheet border border-hairline ${spineClass} px-5 sm:px-8 ${
        spreadSide === 'single' ? 'md:px-14 py-8 md:py-12' : 'lg:px-10 py-7 lg:py-9'
      } flex flex-col justify-between min-h-[520px] lg:min-h-[560px] overflow-hidden`}
    >
      {/* Subtle archival double hairline inner frame */}
      <div
        aria-hidden="true"
        className={`mushaf-inner-double-frame absolute inset-2.5 sm:inset-3.5 ${
          spreadSide === 'single' ? 'rounded-[6px]' : 'rounded-[4px]'
        }`}
      />

      {/* Subtle silk ribbon notch pinned softly to bookmarked pages */}
      {!isNeighborPreview && (
        <PageRibbonNotch
          pageNumber={pageNumber}
          useArabicIndic={typography.useArabicIndicNumerals}
          onJumpToAyah={(key) => onSelectAyah(key)}
        />
      )}

      {/* Top quiet page margin header with subtle Rub'/Hizb/Juz medallion */}
      <div className="relative z-10 flex items-center justify-between gap-3 pb-4 mb-5 border-b border-hairline text-[11px] text-ink-muted">
        <span className="truncate font-medium text-ink-secondary">
          سورة {staticMeta.primarySurahNameAr}
        </span>
        <span className="inline-flex items-center gap-1.5 shrink-0">
          <RubElHizbIcon size={12} className="text-ornament opacity-80" />
          <span>
            الجزء {formatMushafNumber(juzNumber, typography.useArabicIndicNumerals)}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            حزب {formatMushafNumber(hizbNumber, typography.useArabicIndicNumerals)}
          </span>
          <span aria-hidden="true">·</span>
          <span>
            ربع {formatMushafNumber(rubInHizb, typography.useArabicIndicNumerals)}
          </span>
        </span>
      </div>

      {/* Center Quranic body (NEVER blank/invisible when uncached or offline) */}
      <div className="relative z-10 flex-1 flex flex-col justify-center">
        {ayahs.length === 0 ? (
          <MushafOfflineState
            retrying={retrying}
            onRetry={() => onRequestFullPage(pageNumber)}
            onJumpNearestCached={() => onJumpNearestCached?.(pageNumber)}
            nearestCachedAvailable={Boolean(onJumpNearestCached)}
          />
        ) : (
          <div className="space-y-8">
            {surahGroups.map((group) => {
              const surah = quranRepository.getSurahMeta(group.surahNumber);
              const startsHere = group.items[0]?.ayahNumber === 1;
              const showBasmalah = startsHere && surah?.bismillahPre;

              return (
                <section
                  key={`pg-${pageNumber}-s-${group.surahNumber}`}
                  aria-label={surah ? `سورة ${surah.nameAr}` : undefined}
                  className="space-y-6"
                >
                  {surah && (startsHere || group.items[0]?.ayahKey === '2:255') && (
                    <SurahCartouche
                      titleAr={surah.nameAr}
                      metaText={
                        <>
                          <span>{surah.revelationPlace === 'makkah' ? 'مكية' : 'مدنية'}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {formatMushafNumber(surah.ayahCount, typography.useArabicIndicNumerals)} آيات
                          </span>
                          <span aria-hidden="true">·</span>
                          <span dir="ltr" className="bidi-ltr font-mono-tabular text-[11px]">
                            {surah.nameSimple}
                          </span>
                        </>
                      }
                    />
                  )}

                  {showBasmalah && (
                    <p
                      className="font-quran text-center text-ink"
                      style={{fontSize: `${baseFontRem * 0.94}rem`, lineHeight: 2.1}}
                    >
                      {BASMALAH_TEXT}
                    </p>
                  )}

                  {/* Balanced 15-line style justified reading flow */}
                  <div
                    className="font-quran text-justify [text-align-last:center] text-ink mx-auto max-w-[66ch]"
                    style={{
                      fontSize: `${baseFontRem}rem`,
                      lineHeight: Math.max(2.1, typography.lineHeightMultiplier),
                    }}
                  >
                    {group.items.map((ayah) => {
                      const isSelected = selectedSet.has(ayah.ayahKey);
                      const isReciting = activeRecitingAyahKey === ayah.ayahKey;
                      const isResumePulse = resumePulseAyahKey === ayah.ayahKey;
                      return (
                        <button
                          key={ayah.id}
                          type="button"
                          data-ayah-key={ayah.ayahKey}
                          onClick={(e) => {
                            e.stopPropagation();
                            const r = e.currentTarget.getBoundingClientRect();
                            onSelectAyah(ayah.ayahKey, {
                              top: r.top,
                              bottom: r.bottom,
                              left: r.left,
                              right: r.right,
                              width: r.width,
                              height: r.height,
                            });
                          }}
                          className={`inline text-inherit rounded px-0.5 py-0.5 transition-colors cursor-pointer ${
                            isResumePulse
                              ? 'ayah-resume-pulse'
                              : isReciting
                                ? 'bg-accent-soft text-accent'
                                : isSelected
                                  ? 'bg-accent-soft ring-1 ring-[var(--midad-accent)]/25'
                                  : 'hover:bg-[var(--midad-hover)]'
                          }`}
                          aria-label={`الآية ${ayah.ayahNumber} من سورة ${surah?.nameAr ?? ayah.surahNumber}`}
                        >
                          {maskMode !== 'off' && revealedTokens && onRevealToken ? (
                            <PeekMaskedText
                              ayahKey={ayah.ayahKey}
                              textUthmani={ayah.textUthmani}
                              mode={maskMode}
                              style={maskStyle}
                              revealedTokens={revealedTokens}
                              onRevealToken={onRevealToken}
                            />
                          ) : (
                            <TajweedText text={ayah.textUthmani} mode={tajweedMode} />
                          )}
                          {ayah.sajdah && (
                            <span
                              className="inline-block mx-1 text-accent font-editorial text-lg align-middle"
                              title={
                                ayah.sajdah.type === 'obligatory'
                                  ? 'موضع سجدة واجبة'
                                  : 'موضع سجدة تلاوة'
                              }
                              aria-label="موضع سجدة"
                            >
                              ۩
                            </span>
                          )}
                          {hasMutashabihat(ayah.ayahKey) && onOpenMutashabihat && (
                            <span
                              role="button"
                              tabIndex={0}
                              title="موضع متشابه لفظياً — انقر للمقارنة"
                              aria-label={`عرض المتشابهات للآية ${ayah.ayahNumber}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenMutashabihat(ayah.ayahKey);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onOpenMutashabihat(ayah.ayahKey);
                                }
                              }}
                              className="inline-block w-2 h-2 rounded-full bg-[#5DA396] mx-1 align-middle opacity-80 hover:opacity-100 hover:scale-125 transition-transform cursor-pointer"
                            />
                          )}
                          <AyahEndMarker
                            ayahNumber={ayah.ayahNumber}
                            useArabicIndic={typography.useArabicIndicNumerals}
                            isSelected={isSelected || isReciting}
                          />
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}

            {isPartialSeed && (
              <div className="pt-3 text-center space-y-1.5 border-t border-hairline">
                <p className="text-[11px] text-ink-muted">
                  تُعرض آية الكرسي المحفوظة مسبقاً للوصول الفوري دون اتصال.
                </p>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRequestFullPage(pageNumber);
                  }}
                  className="text-xs font-medium text-accent hover:underline cursor-pointer"
                >
                  تحميل بقية الصفحة ٤٢ عند الاتصال
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Quiet manuscript page footer */}
      <footer className="relative z-10 pt-5 mt-6 border-t border-hairline flex items-center justify-between text-[11px] text-ink-muted">
        <span>حفص عن عاصم · الرسم العثماني</span>
        <span>
          صفحة {formatMushafNumber(pageNumber, typography.useArabicIndicNumerals)} من{' '}
          {formatMushafNumber(604, typography.useArabicIndicNumerals)}
        </span>
      </footer>
    </article>
  );
};
