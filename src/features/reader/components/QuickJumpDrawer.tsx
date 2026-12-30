import React, {useEffect, useState} from 'react';
import {CornerDownLeft, X} from 'lucide-react';
import {AnimatePresence, motion} from 'framer-motion';
import {formatScrubberPreview, parseQuickJumpQuery} from '../utils/readerMath';

interface QuickJumpDrawerProps {
  open: boolean;
  currentPage: number;
  useArabicIndic: boolean;
  onJump: (pageNumber: number, ayahKey?: string | null) => void;
  onClose: () => void;
}

/**
 * Ultra-fast Scrubber / Quick Jump Drawer:
 * - Smooth 1..604 horizontal scrubber with live floating preview badge
 * - Direct input supporting Page, Surah:Ayah (2:255), Juz, Hizb, Rub', or Surah name
 */
export const QuickJumpDrawer: React.FC<QuickJumpDrawerProps> = ({
  open,
  currentPage,
  useArabicIndic,
  onJump,
  onClose,
}) => {
  const [scrubPage, setScrubPage] = useState(currentPage);
  const [query, setQuery] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setScrubPage(currentPage);
      setQuery('');
      setErrorMsg(null);
    }
  }, [open, currentPage]);

  const parsedTarget = query.trim() ? parseQuickJumpQuery(query) : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (query.trim()) {
      const target = parseQuickJumpQuery(query);
      if (!target) {
        setErrorMsg('أدخل رقم صفحة (1–604)، أو آية مثل 2:255، أو جزء/حزب/ربع، أو اسم سورة.');
        return;
      }
      onJump(target.pageNumber, target.ayahKey ?? null);
      onClose();
      return;
    }
    onJump(scrubPage);
    onClose();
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
            onClick={onClose}
            className="fixed inset-0 z-layer-backdrop bg-black/40 backdrop-blur-[1px]"
            aria-hidden="true"
          />
          <motion.div
            key="qj-panel"
            role="dialog"
            aria-modal="true"
            aria-label="الانتقال السريع إلى صفحة أو آية"
            initial={{opacity: 0, y: 28}}
            animate={{opacity: 1, y: 0}}
            exit={{opacity: 0, y: 28}}
            transition={{duration: 0.22, ease: [0.16, 1, 0.3, 1]}}
            className="fixed inset-x-3 bottom-3 sm:inset-x-auto sm:left-1/2 sm:-translate-x-1/2 sm:bottom-8 sm:w-full sm:max-w-xl z-layer-sheet bg-sheet border border-hairline rounded-lg p-5 space-y-5 safe-pb"
          >
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-sm font-medium text-ink">الانتقال السريع</h2>
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق الانتقال السريع"
                className="w-9 h-9 flex items-center justify-center rounded-md text-ink-muted hover:text-ink cursor-pointer"
              >
                <X size={16} strokeWidth={1.4} />
              </button>
            </div>

            {/* Live crisp preview badge */}
            <div className="bg-canvas border border-hairline rounded-md px-4 py-3 text-center text-xs text-ink">
              {formatScrubberPreview(scrubPage, useArabicIndic)}
            </div>

            {/* Draggable 1..604 page timeline (RTL native) */}
            <div className="space-y-2">
              <label htmlFor="mushaf-scrubber" className="sr-only">
                تمرير سريع بين الصفحات من 1 إلى 604
              </label>
              <input
                id="mushaf-scrubber"
                type="range"
                min={1}
                max={604}
                step={1}
                value={scrubPage}
                onChange={(e) => {
                  setScrubPage(Number(e.target.value));
                  setErrorMsg(null);
                }}
                className="midad-slider w-full cursor-pointer"
              />
              <div className="flex items-center justify-between text-[11px] text-ink-muted font-mono-tabular bidi-ltr">
                <span>604</span>
                <span>302</span>
                <span>1</span>
              </div>
            </div>

            {/* Direct query input */}
            <form onSubmit={handleSubmit} className="space-y-2.5">
              <div className="flex items-center gap-2">
                <label htmlFor="quick-jump-input" className="sr-only">
                  اكتب رقم صفحة أو سورة:آية أو جزء أو حزب أو ربع
                </label>
                <input
                  id="quick-jump-input"
                  type="text"
                  value={query}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setErrorMsg(null);
                  }}
                  placeholder="مثال: 142 أو 2:255 أو جزء 8 أو حزب 5 أو الكهف"
                  className="flex-1 min-h-[48px] bg-canvas border border-hairline rounded-md px-4 text-sm text-ink placeholder:text-ink-muted"
                />
                <button
                  type="submit"
                  className="min-h-[48px] px-5 rounded-md bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-sm font-medium inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity cursor-pointer shrink-0"
                >
                  <span>انتقال</span>
                  <CornerDownLeft size={14} strokeWidth={1.6} />
                </button>
              </div>
              {parsedTarget && !errorMsg && (
                <p className="text-xs text-accent">
                  الوجهة: {parsedTarget.labelAr} — صفحة {parsedTarget.pageNumber}
                </p>
              )}
              {errorMsg && (
                <p role="alert" className="text-xs text-[var(--tw-madd)]">
                  {errorMsg}
                </p>
              )}
            </form>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
};
