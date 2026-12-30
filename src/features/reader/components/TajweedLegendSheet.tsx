import React from 'react';
import {X} from 'lucide-react';
import {AnimatePresence, motion} from 'framer-motion';
import type {TajweedMode} from '../../../types';
import {TAJWEED_RULES} from '../utils/tajweed';

interface TajweedLegendSheetProps {
  open: boolean;
  mode: TajweedMode;
  onChangeMode: (mode: TajweedMode) => void;
  onClose: () => void;
}

/**
 * Compact visual legend explaining theme-tuned Tajweed colors and
 * colorblind-safe underline patterns with clear accessible contrast labels.
 */
export const TajweedLegendSheet: React.FC<TajweedLegendSheetProps> = ({
  open,
  mode,
  onChangeMode,
  onClose,
}) => {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="tw-backdrop"
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            transition={{duration: 0.18}}
            onClick={onClose}
            className="fixed inset-0 z-layer-backdrop bg-black/40 backdrop-blur-[1px]"
            aria-hidden="true"
          />
          <motion.div
            key="tw-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="دليل ألوان وأنماط التجويد"
            initial={{opacity: 0, y: 20}}
            animate={{opacity: 1, y: 0}}
            exit={{opacity: 0, y: 20}}
            transition={{duration: 0.22, ease: [0.16, 1, 0.3, 1]}}
            className="fixed inset-x-4 bottom-4 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:bottom-auto sm:top-1/2 sm:-translate-y-1/2 sm:w-full sm:max-w-md z-layer-sheet bg-sheet border border-hairline rounded-lg overflow-hidden safe-pb"
          >
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between gap-4">
              <h2 className="text-base font-medium text-ink">دليل التجويد البصري</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق دليل التجويد"
                className="w-10 h-10 flex items-center justify-center rounded-md text-ink-muted hover:text-ink cursor-pointer"
              >
                <X size={17} strokeWidth={1.4} />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* Mode selector */}
              <div className="grid grid-cols-3 gap-1 bg-canvas border border-hairline rounded-md p-1">
                {(
                  [
                    ['off', 'بدون تلوين'],
                    ['color', 'تجويد هادئ'],
                    ['colorblind', 'نمط عمى الألوان'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onChangeMode(id)}
                    className={`min-h-[40px] px-2 text-xs rounded transition-colors cursor-pointer whitespace-nowrap ${
                      mode === id
                        ? 'bg-accent-soft text-accent font-medium'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <ul className="divide-y divide-[var(--midad-hairline)]">
                {TAJWEED_RULES.map((rule) => (
                  <li key={rule.id} className="py-3 flex items-start justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <p className="text-sm font-medium text-ink flex items-center gap-2">
                        <span
                          className="inline-block w-3 h-3 rounded-full shrink-0 border border-black/10"
                          style={{backgroundColor: rule.cssVar}}
                          aria-hidden="true"
                        />
                        <span>{rule.nameAr}</span>
                      </p>
                      <p className="text-xs text-ink-muted leading-relaxed">
                        {rule.descriptionAr}
                      </p>
                    </div>
                    <span
                      className={`font-quran text-base shrink-0 pt-0.5 ${
                        mode === 'colorblind' ? rule.colorblindClass : rule.colorClass
                      }`}
                    >
                      {rule.patternLabelAr}
                    </span>
                  </li>
                ))}
              </ul>

              <p className="text-[11px] text-ink-muted leading-relaxed border-t border-hairline pt-3">
                التلوين والأنماط أداة بصرية مساعدة تُكيَّف تلقائياً لكل ثيم، ولا تغني عن التلقّي والمشافهة على متقن.
              </p>
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};
