import React from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {Headphones, X} from 'lucide-react';
import {audioEngine} from '../../../services/audioEngine';
import {diffWordsArabic} from '../utils/hifzLogic';
import {
  getMutashabihatForAyah,
  MUTASHABIHAT_COVERAGE_NOTE_AR,
} from '../utils/mutashabihatLookup';
import {formatMushafNumber} from '../../../utils';

interface MutashabihatModalProps {
  ayahKey: string | null;
  useArabicIndic: boolean;
  onJumpToPage: (pageNumber: number, ayahKey: string) => void;
  onClose: () => void;
}

/**
 * Sleek Side-by-Side Diff View for Quranic Mutashabihat.
 * Highlights ONLY differing words in Burnished Brass (#C6A265) vs Mineral Teal (#2B5C52),
 * with instant playback to hear each similar ayah in context.
 */
export const MutashabihatModal: React.FC<MutashabihatModalProps> = ({
  ayahKey,
  useArabicIndic,
  onJumpToPage,
  onClose,
}) => {
  const groups = ayahKey ? getMutashabihatForAyah(ayahKey) : [];

  return (
    <AnimatePresence>
      {ayahKey && groups.length > 0 && (
        <div
          className="fixed inset-0 z-layer-modal flex items-end md:items-center justify-center p-0 md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="مختبر المتشابهات اللفظية"
        >
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            transition={{duration: 0.18}}
            onClick={onClose}
            className="absolute inset-0 bg-black/55"
          />

          <motion.div
            initial={{opacity: 0, y: 20}}
            animate={{opacity: 1, y: 0}}
            exit={{opacity: 0, y: 18}}
            transition={{duration: 0.22, ease: [0.16, 1, 0.3, 1]}}
            className="relative z-10 w-full md:max-w-3xl max-h-[86dvh] bg-sheet border border-hairline rounded-t-2xl md:rounded-xl flex flex-col overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-hairline">
              <div>
                <h2 className="text-base font-medium text-ink">مختبر المتشابهات اللفظية</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  تُبرز الكلمات المختلفة فقط: النحاسي للموضع الحالي، والتركوازي المعدني للموضع المقابل.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق مختبر المتشابهات"
                className="w-10 h-10 rounded-md text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] inline-flex items-center justify-center cursor-pointer"
              >
                <X size={18} strokeWidth={1.5} />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-6 flex-1">
              {groups.map((group) => {
                const current =
                  group.ayahs.find((a) => a.ayahKey === ayahKey) ?? group.ayahs[0];
                const others = group.ayahs.filter((a) => a.ayahKey !== current.ayahKey);

                return (
                  <section key={group.id} className="space-y-4">
                    <div className="space-y-1">
                      <h3 className="text-sm font-medium text-accent">{group.titleAr}</h3>
                      <p className="text-xs text-ink-secondary leading-relaxed">{group.noteAr}</p>
                    </div>

                    {others.map((other) => {
                      const diff = diffWordsArabic(current.textUthmani, other.textUthmani);
                      return (
                        <div
                          key={other.ayahKey}
                          className="grid grid-cols-1 md:grid-cols-2 gap-3"
                        >
                          {/* Current Ayah (Burnished Brass diff highlights) */}
                          <div className="p-4 rounded-lg bg-canvas border border-[#C6A265]/40 space-y-3">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-ink">
                                سورة {current.surahNameAr}{' '}
                                <span
                                  dir="ltr"
                                  className="bidi-ltr font-mono-tabular text-[#C6A265] mr-1"
                                >
                                  {current.ayahKey}
                                </span>
                              </span>
                              <button
                                type="button"
                                onClick={() => void audioEngine.playAyah(current.ayahKey)}
                                className="inline-flex items-center gap-1 px-2.5 min-h-[30px] rounded border border-hairline text-[11px] text-ink-secondary hover:text-[#C6A265] hover:border-[#C6A265] transition-colors cursor-pointer"
                              >
                                <Headphones size={12} strokeWidth={1.5} />
                                <span>استماع</span>
                              </button>
                            </div>
                            <p className="font-quran text-xl leading-[2.2] text-ink">
                              {diff.base.map((seg, idx) => (
                                <span
                                  key={idx}
                                  className={
                                    seg.kind === 'diff'
                                      ? 'text-[#C6A265] underline decoration-[#C6A265]/50 underline-offset-[6px]'
                                      : ''
                                  }
                                >
                                  {seg.text}
                                  {idx < diff.base.length - 1 ? ' ' : ''}
                                </span>
                              ))}
                            </p>
                          </div>

                          {/* Similar Ayah (Mineral Teal diff highlights) */}
                          <div className="p-4 rounded-lg bg-canvas border border-[#2B5C52]/55 space-y-3">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <button
                                type="button"
                                onClick={() => {
                                  onJumpToPage(other.pageNumber, other.ayahKey);
                                  onClose();
                                }}
                                className="font-medium text-ink hover:text-[#5DA396] transition-colors cursor-pointer"
                              >
                                سورة {other.surahNameAr}{' '}
                                <span
                                  dir="ltr"
                                  className="bidi-ltr font-mono-tabular text-[#5DA396] mr-1"
                                >
                                  {other.ayahKey}
                                </span>
                                <span className="text-[11px] text-ink-muted mr-1.5">
                                  (ص {formatMushafNumber(other.pageNumber, useArabicIndic)})
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void audioEngine.playAyah(other.ayahKey)}
                                className="inline-flex items-center gap-1 px-2.5 min-h-[30px] rounded border border-hairline text-[11px] text-ink-secondary hover:text-[#5DA396] hover:border-[#2B5C52] transition-colors cursor-pointer"
                              >
                                <Headphones size={12} strokeWidth={1.5} />
                                <span>استماع</span>
                              </button>
                            </div>
                            <p className="font-quran text-xl leading-[2.2] text-ink">
                              {diff.compare.map((seg, idx) => (
                                <span
                                  key={idx}
                                  className={
                                    seg.kind === 'diff'
                                      ? 'text-[#5DA396] underline decoration-[#2B5C52] underline-offset-[6px]'
                                      : ''
                                  }
                                >
                                  {seg.text}
                                  {idx < diff.compare.length - 1 ? ' ' : ''}
                                </span>
                              ))}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </section>
                );
              })}

              <p className="text-[11px] text-ink-muted border-t border-hairline pt-3 leading-relaxed">
                {MUTASHABIHAT_COVERAGE_NOTE_AR}
              </p>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
