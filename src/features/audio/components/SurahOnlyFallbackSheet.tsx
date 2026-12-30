import React from 'react';
import {AnimatePresence, motion} from 'framer-motion';
import {Play, Repeat, X} from 'lucide-react';
import {reciterCatalog} from '../../../services/reciterCatalog';
import {getSurahMeta} from '../../../data/surahCatalog';
import type {ReciterProfile} from '../../../types';

interface SurahOnlyFallbackSheetProps {
  open: boolean;
  ayahKey: string | null;
  activeReciter: ReciterProfile;
  reason: 'ayah' | 'hifz';
  onPlayFullSurah: () => void;
  onSwitchAndPlaySynced: (reciterId: string) => void;
  onClose: () => void;
}

/**
 * Calm 1-tap choice sheet shown ONLY when user taps Listen on a specific ayah
 * or tries to start Hifz Repeat/Echo while a Surah-only reciter is selected.
 */
export const SurahOnlyFallbackSheet: React.FC<SurahOnlyFallbackSheetProps> = ({
  open,
  ayahKey,
  activeReciter,
  reason,
  onPlayFullSurah,
  onSwitchAndPlaySynced,
  onClose,
}) => {
  const [surahStr] = (ayahKey ?? '1:1').split(':');
  const surah = getSurahMeta(Number(surahStr) || 1);
  const recommended = reciterCatalog.getRecommendedSyncedReciters().slice(0, 4);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-layer-modal flex items-end md:items-center justify-center p-0 md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="اختيار طريقة التشغيل"
        >
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            transition={{duration: 0.16}}
            onClick={onClose}
            className="absolute inset-0 bg-black/55"
          />

          <motion.div
            initial={{y: 28, opacity: 0}}
            animate={{y: 0, opacity: 1}}
            exit={{y: 20, opacity: 0}}
            transition={{type: 'spring', damping: 32, stiffness: 320}}
            className="relative z-10 w-full md:max-w-md bg-sheet border border-hairline rounded-t-2xl md:rounded-2xl p-5 space-y-4 safe-pb"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-base font-medium text-ink">
                  {reason === 'hifz'
                    ? 'التكرار والترديد يحتاج قارئاً متزامناً بالآية'
                    : 'تلاوة سورة كاملة'}
                </h3>
                <p className="text-xs text-ink-muted leading-relaxed">
                  تسجيل <span className="text-ink font-medium">{activeReciter.nameAr}</span> يعمل
                  بتلاوة السورة كاملة دون فواصل بين الآيات.
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-md text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X size={17} strokeWidth={1.5} />
              </button>
            </div>

            {reason === 'ayah' && (
              <button
                type="button"
                onClick={() => {
                  onPlayFullSurah();
                  onClose();
                }}
                className="w-full px-4 py-3 rounded-lg border border-hairline bg-canvas hover:bg-[var(--midad-hover)] flex items-center gap-3 text-right transition-colors cursor-pointer"
              >
                <span className="w-9 h-9 rounded-full border border-hairline-strong inline-flex items-center justify-center text-ink shrink-0">
                  <Play size={14} strokeWidth={1.6} className="translate-x-[1px]" />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-medium text-ink truncate">
                    تشغيل سورة {surah?.nameAr ?? ''} من البداية بصوت {activeReciter.nameAr}
                  </p>
                  <p className="text-[11px] text-ink-muted mt-0.5">استماع متواصل للسورة كاملة</p>
                </div>
              </button>
            )}

            <div className="space-y-2 pt-1">
              <p className="text-xs text-ink-secondary inline-flex items-center gap-1.5">
                <Repeat size={13} strokeWidth={1.5} className="text-accent" />
                <span>تشغيل الآية المحددة بصوت قارئ متزامن:</span>
              </p>
              <div className="grid grid-cols-2 gap-2">
                {recommended.map((rec) => (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => {
                      onSwitchAndPlaySynced(rec.id);
                      onClose();
                    }}
                    className="px-3 py-2.5 rounded-lg border border-[var(--midad-accent)]/40 bg-accent-soft/50 hover:bg-accent-soft text-right transition-colors cursor-pointer"
                  >
                    <p className="text-xs font-medium text-accent truncate">{rec.nameAr}</p>
                    <p className="text-[10px] text-ink-muted mt-0.5">{rec.styleAr} · بالآية</p>
                  </button>
                ))}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
