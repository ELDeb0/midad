import React from 'react';
import {Check, Loader2} from 'lucide-react';

interface HydrationProgressPillProps {
  status: 'hydrating' | 'ready' | 'idle';
  onDismiss?: () => void;
}

/**
 * Quiet, non-blocking inline hydration indicator shown briefly on first run.
 * Never locks the screen behind a blocking splash overlay.
 */
export const HydrationProgressPill: React.FC<HydrationProgressPillProps> = ({
  status,
  onDismiss,
}) => {
  if (status === 'idle') return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-sheet border-b border-hairline px-4 py-1.5 flex items-center justify-center gap-2 text-xs text-ink-secondary"
    >
      {status === 'hydrating' ? (
        <>
          <Loader2 size={12} strokeWidth={1.6} className="animate-spin text-accent" />
          <span>جارٍ تجهيز النص القرآني والفهرس المحلي للعمل دون اتصال…</span>
        </>
      ) : (
        <>
          <Check size={12} strokeWidth={1.8} className="text-[#5DA396]" />
          <span>النسخة الأساسية جاهزة للعمل دون اتصال (الصوتيات والتفاسير الإضافية اختيارية).</span>
          {onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="text-[11px] text-accent hover:underline ms-2 cursor-pointer"
            >
              إخفاء
            </button>
          )}
        </>
      )}
    </div>
  );
};
