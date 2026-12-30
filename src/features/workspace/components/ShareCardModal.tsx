import React from 'react';
import {X} from 'lucide-react';
import {AnimatePresence, motion} from 'framer-motion';
import type {AyahRecord, ThemeMode} from '../../../types';
import {ShareCardStudio, type ShareTemplateId} from '../../share';

interface ShareCardModalProps {
  open: boolean;
  ayahs: AyahRecord[];
  activeTafsirId: string;
  defaultTheme: ThemeMode;
  onClose: () => void;
}

function mapThemeToTemplate(theme: ThemeMode): ShareTemplateId {
  if (theme === 'parchment') return 'cotton';
  if (theme === 'dawn') return 'dawn';
  return 'night';
}

/**
 * Modal wrapper around the Studio-Grade Ayah Share Card Designer
 * preloaded seamlessly from any selected ayah or range in the Mushaf Reader.
 */
export const ShareCardModal: React.FC<ShareCardModalProps> = ({
  open,
  ayahs,
  activeTafsirId,
  defaultTheme,
  onClose,
}) => {
  return (
    <AnimatePresence>
      {open && ayahs.length > 0 && (
        <div
          className="fixed inset-0 z-layer-modal flex items-end md:items-center justify-center p-0 md:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="استوديو تصميم بطاقة الآية"
        >
          <motion.div
            initial={{opacity: 0}}
            animate={{opacity: 1}}
            exit={{opacity: 0}}
            onClick={onClose}
            className="absolute inset-0 bg-black/55 backdrop-blur-[2px]"
            aria-hidden="true"
          />
          <motion.div
            initial={{opacity: 0, y: 20}}
            animate={{opacity: 1, y: 0}}
            exit={{opacity: 0, y: 16}}
            transition={{duration: 0.2, ease: [0.16, 1, 0.3, 1]}}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 w-full md:max-w-4xl max-h-[90dvh] bg-canvas border border-hairline rounded-t-2xl md:rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          >
            <div className="px-6 py-4 border-b border-hairline flex items-center justify-between gap-4 shrink-0">
              <div>
                <h2 className="text-base font-medium text-ink">استوديو بطاقة الآية</h2>
                <p className="text-xs text-ink-muted mt-0.5">
                  تصدير صور عالية الدقة بتشكيل عثماني سليم، أو نسخ نص Unicode جاهز للمشاركة
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق استوديو المشاركة"
                className="w-9 h-9 flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] cursor-pointer"
              >
                <X size={18} strokeWidth={1.5} />
              </button>
            </div>

            <div className="p-5 sm:p-6 overflow-y-auto flex-1">
              <ShareCardStudio
                preloadedAyahs={ayahs}
                activeTafsirId={activeTafsirId}
                defaultTemplateId={mapThemeToTemplate(defaultTheme)}
                inModal
              />
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
