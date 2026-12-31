import React, {useState} from 'react';
import {BookOpen, ChevronDown, ChevronUp} from 'lucide-react';
import {quranRepository, tafsirRepository} from '../../../services';
import type {AyahRecord, TajweedMode, TypographySettings} from '../../../types';
import {formatMushafNumber} from '../../../utils';
import {AyahEndMarker, SurahCartouche} from '../../../components/icons/MidadGeometry';
import {TajweedText} from './TajweedText';
import type {AnchorRect} from '../../workspace/components/FloatingAyahDock';
import {PageRibbonNotch} from '../../workspace/components/PageRibbonNotch';
import {
  PeekMaskedText,
  hasMutashabihat,
  type PeekMaskMode,
  type PeekMaskStyle,
} from '../../hifz';

interface FluidReflowViewProps {
  pageNumber: number;
  ayahs: AyahRecord[];
  translations: Record<string, string>;
  loading: boolean;
  typography: TypographySettings;
  tajweedMode: TajweedMode;
  activeTafsirId: string;
  selectedAyahKey: string | null;
  selectedKeys?: string[];
  activeRecitingAyahKey: string | null;
  resumePulseAyahKey?: string | null;
  maskMode?: PeekMaskMode;
  maskStyle?: PeekMaskStyle;
  revealedTokens?: Set<string>;
  onRevealToken?: (ayahKey: string, tokenIndex: number) => void;
  onOpenMutashabihat?: (ayahKey: string) => void;
  onSelectAyah: (ayahKey: string, rect?: AnchorRect) => void;
  onChangeQuranScale: (nextScale: number) => void;
}

const BASMALAH_TEXT = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ';

/**
 * Fluid Reflow Mode ("وضع القراءة المرن"):
 * Spacious continuous vertical verse-by-verse layout with inline font slider,
 * optional interleaved Lora translation, and per-ayah quick inline tafsir toggle.
 */
export const FluidReflowView: React.FC<FluidReflowViewProps> = ({
  pageNumber,
  ayahs,
  translations,
  loading,
  typography,
  tajweedMode,
  activeTafsirId,
  selectedAyahKey,
  selectedKeys = [],
  activeRecitingAyahKey,
  resumePulseAyahKey = null,
  maskMode = 'off',
  maskStyle = 'blur',
  revealedTokens,
  onRevealToken,
  onOpenMutashabihat,
  onSelectAyah,
  onChangeQuranScale,
}) => {
  const selectedSet = new Set(
    selectedKeys.length > 0 ? selectedKeys : selectedAyahKey ? [selectedAyahKey] : []
  );
  const [openTafsirKey, setOpenTafsirKey] = useState<string | null>(null);
  const [tafsirCache, setTafsirCache] = useState<Record<string, {text: string; attribution: string}>>({});
  const [loadingKey, setLoadingKey] = useState<string | null>(null);

  const toggleInlineTafsir = async (ayahKey: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (openTafsirKey === ayahKey) {
      setOpenTafsirKey(null);
      return;
    }
    setOpenTafsirKey(ayahKey);
    const cacheId = `${activeTafsirId}:${ayahKey}`;
    if (!tafsirCache[cacheId]) {
      setLoadingKey(ayahKey);
      const entry = await tafsirRepository.getEntry(ayahKey, activeTafsirId);
      setLoadingKey(null);
      if (entry) {
        setTafsirCache((prev) => ({
          ...prev,
          [cacheId]: {text: entry.text, attribution: entry.attribution},
        }));
      }
    }
  };

  const baseFontRem = 1.72 * typography.quranFontScale;

  if (loading) {
    return (
      <div className="bg-sheet border border-hairline rounded-lg py-20 text-center text-sm text-ink-muted">
        جارٍ تهيئة الآيات للوضع المرن...
      </div>
    );
  }

  if (ayahs.length === 0) {
    return (
      <div className="bg-sheet border border-hairline rounded-lg py-16 px-6 text-center space-y-2">
        <p className="text-sm text-ink">
          الصفحة {formatMushafNumber(pageNumber, typography.useArabicIndicNumerals)} غير مخزّنة محلياً بعد.
        </p>
        <p className="text-xs text-ink-muted">
          اتصل بالإنترنت لجلب الصفحة وحفظها، أو انتقل إلى الفاتحة أو آية الكرسي أو المعوذات.
        </p>
      </div>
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

  return (
    <div className="relative bg-sheet border border-hairline rounded-lg px-5 sm:px-10 md:px-14 py-8 md:py-12 space-y-8">
      <PageRibbonNotch
        pageNumber={pageNumber}
        useArabicIndic={typography.useArabicIndicNumerals}
        onJumpToAyah={(key) => onSelectAyah(key)}
      />
      {/* Compact independent font slider for large-print senior reading */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-hairline">
        <span className="text-xs text-ink-muted">
          وضع القراءة المرن · صفحة {formatMushafNumber(pageNumber, typography.useArabicIndicNumerals)}
        </span>
        <div className="flex items-center gap-3 min-w-[200px]">
          <label htmlFor="fluid-quran-scale" className="text-xs text-ink-muted whitespace-nowrap">
            حجم الخط
          </label>
          <input
            id="fluid-quran-scale"
            type="range"
            min={0.9}
            max={1.55}
            step={0.05}
            value={typography.quranFontScale}
            onChange={(e) => onChangeQuranScale(Number(e.target.value))}
            className="midad-slider w-28 cursor-pointer"
          />
          <span dir="ltr" className="bidi-ltr font-mono-tabular text-[11px] text-accent w-9 text-left">
            {Math.round(typography.quranFontScale * 100)}%
          </span>
        </div>
      </div>

      <div className="space-y-10">
        {surahGroups.map((group) => {
          const surah = quranRepository.getSurahMeta(group.surahNumber);
          const startsHere = group.items[0]?.ayahNumber === 1;
          const showBasmalah = startsHere && surah?.bismillahPre;

          return (
            <section key={`fluid-s-${group.surahNumber}`} className="space-y-6">
              {surah && (
                <SurahCartouche
                  titleAr={surah.nameAr}
                  metaText={
                    <>
                      <span>{surah.revelationPlace === 'makkah' ? 'مكية' : 'مدنية'}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {formatMushafNumber(surah.ayahCount, typography.useArabicIndicNumerals)} آيات
                      </span>
                    </>
                  }
                />
              )}

              {showBasmalah && (
                <p
                  className="font-quran text-center text-ink"
                  style={{fontSize: `${baseFontRem * 0.94}rem`, lineHeight: 2.15}}
                >
                  {BASMALAH_TEXT}
                </p>
              )}

              <div className="divide-y divide-[var(--midad-hairline)]">
                {group.items.map((ayah) => {
                  const isSelected = selectedSet.has(ayah.ayahKey);
                  const isReciting = activeRecitingAyahKey === ayah.ayahKey;
                  const isResumePulse = resumePulseAyahKey === ayah.ayahKey;
                  const transText = translations[ayah.ayahKey];
                  const isTafsirOpen = openTafsirKey === ayah.ayahKey;
                  const cachedTafsir = tafsirCache[`${activeTafsirId}:${ayah.ayahKey}`];

                  return (
                    <div
                      key={ayah.id}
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
                      className={`ayah-scroll-target py-7 px-3 -mx-3 rounded-md transition-colors cursor-pointer space-y-3.5 ${
                        isResumePulse
                          ? 'ayah-resume-pulse'
                          : isReciting
                            ? 'bg-accent-soft'
                            : isSelected
                              ? 'bg-accent-soft ring-1 ring-[var(--midad-accent)]/25'
                              : 'hover:bg-[var(--midad-hover)]'
                      }`}
                    >
                      {/* Top subtle metadata & quick inline tafsir toggle */}
                      <div className="flex items-center justify-between gap-4">
                        <div className="inline-flex items-center gap-2">
                          <span dir="ltr" className="bidi-ltr font-mono-tabular text-[11px] text-ink-muted">
                            {ayah.ayahKey}
                          </span>
                          {hasMutashabihat(ayah.ayahKey) && onOpenMutashabihat && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onOpenMutashabihat(ayah.ayahKey);
                              }}
                              aria-label={`عرض المتشابهات للآية ${ayah.ayahNumber}`}
                              className="inline-flex items-center gap-1.5 text-[11px] text-[#5DA396] hover:underline cursor-pointer"
                            >
                              <span
                                className="w-2 h-2 rounded-full bg-[#5DA396]"
                                aria-hidden="true"
                              />
                              <span>متشابهات</span>
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={(e) => void toggleInlineTafsir(ayah.ayahKey, e)}
                          aria-expanded={isTafsirOpen}
                          className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-accent transition-colors min-h-[36px] px-2 cursor-pointer"
                        >
                          <BookOpen size={13} strokeWidth={1.4} />
                          <span>{isTafsirOpen ? 'إخفاء التفسير' : 'تفسير موجز'}</span>
                          {isTafsirOpen ? (
                            <ChevronUp size={13} strokeWidth={1.4} />
                          ) : (
                            <ChevronDown size={13} strokeWidth={1.4} />
                          )}
                        </button>
                      </div>

                      {/* Quranic verse text */}
                      <p
                        className="font-quran text-ink leading-[2.3]"
                        style={{fontSize: `${baseFontRem}rem`}}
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
                        <AyahEndMarker
                          ayahNumber={ayah.ayahNumber}
                          useArabicIndic={typography.useArabicIndicNumerals}
                          isSelected={isSelected || isReciting}
                        />
                      </p>

                      {/* Optional interleaved Lora English translation */}
                      {typography.showTranslation && transText && (
                        <div dir="ltr" className="bidi-ltr text-left space-y-1">
                          <p
                            className="font-translation leading-relaxed text-ink-secondary"
                            style={{fontSize: `${0.96 * typography.translationFontScale}rem`}}
                          >
                            {transText}
                          </p>
                          <p className="text-[11px] text-ink-muted">Saheeh International</p>
                        </div>
                      )}

                      {/* Inline quick tafsir drawer */}
                      {isTafsirOpen && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="mt-3 p-4 rounded-md bg-canvas border border-hairline space-y-1.5"
                        >
                          {loadingKey === ayah.ayahKey ? (
                            <p className="text-xs text-ink-muted">جارٍ تحميل التفسير...</p>
                          ) : cachedTafsir ? (
                            <>
                              <p
                                className="leading-[1.9] text-ink-secondary"
                                style={{fontSize: `${0.92 * typography.tafsirFontScale}rem`}}
                              >
                                {cachedTafsir.text}
                              </p>
                              <p className="text-[11px] text-ink-muted">
                                {cachedTafsir.attribution}
                              </p>
                            </>
                          ) : (
                            <p className="text-xs text-ink-muted">
                              التفسير غير محفوظ محلياً لهذه الآية بعد.
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
};
