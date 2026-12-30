import React, {useState} from 'react';
import {X} from 'lucide-react';

const STORAGE_KEY = 'midad-reader-tips-dismissed';

const TIPS = [
  'اضغط على أي آية للاستماع أو التفسير',
  'اسحب يميناً أو يساراً لتقليب الصفحات',
  'اضغط في مساحة فارغة لقراءة بدون شرائط',
] as const;

/**
 * Gentle, non-blocking 3-chip micro-orientation shown ONLY on first visit
 * inside the Reader. Dismissed permanently via localStorage.
 */
export const FirstVisitOrientation: React.FC = () => {
  const [visible, setVisible] = useState<boolean>(() => {
    try {
      return !localStorage.getItem(STORAGE_KEY);
    } catch {
      return false;
    }
  });

  if (!visible) return null;

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Ignore storage restrictions
    }
  };

  return (
    <aside
      aria-label="إرشادات سريعة للقراءة"
      className="mt-3 p-3 rounded-lg bg-sheet border border-hairline flex items-start justify-between gap-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        {TIPS.map((tip) => (
          <span
            key={tip}
            className="text-[11px] text-ink-secondary bg-canvas border border-hairline rounded-md px-2.5 py-1.5 leading-snug"
          >
            {tip}
          </span>
        ))}
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label="إخفاء الإرشادات"
        className="w-8 h-8 inline-flex items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] shrink-0 cursor-pointer"
      >
        <X size={14} strokeWidth={1.6} />
      </button>
    </aside>
  );
};
