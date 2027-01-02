import React from 'react';
import {RotateCcw} from 'lucide-react';

interface RuqyahResetModalProps {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export const RuqyahResetModal: React.FC<RuqyahResetModalProps> = ({
  open,
  onCancel,
  onConfirm,
}) => {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reset-all-ruqyah-title"
      onClick={onCancel}
      className="fixed inset-0 z-layer-modal flex items-center justify-center bg-black/55 backdrop-blur-[2px] p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-hairline-strong bg-sheet p-6 space-y-4 shadow-2xl"
      >
        <div className="space-y-1.5">
          <h2
            id="reset-all-ruqyah-title"
            className="font-editorial text-xl font-medium text-ink"
          >
            تصفير جميع عدّادات الرقية الشرعية
          </h2>
          <p className="text-xs leading-relaxed text-ink-secondary">
            سيتم إعادة ضبط عدّادات جميع آيات وأدعية الرقية الشرعية إلى الصفر. هل تريد المتابعة؟
          </p>
        </div>
        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-hairline bg-canvas px-4 text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full bg-[var(--midad-accent)] px-5 text-xs font-medium text-[var(--midad-on-accent)] hover:opacity-90 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.6} aria-hidden="true" />
            <span>تصفير الكل</span>
          </button>
        </div>
      </div>
    </div>
  );
};
