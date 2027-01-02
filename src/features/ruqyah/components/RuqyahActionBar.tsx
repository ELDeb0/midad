import React from 'react';
import {Copy, RotateCcw, Share2} from 'lucide-react';

interface RuqyahActionBarProps {
  ariaLabel?: string;
  count: number;
  onCopy: () => void;
  onShare: () => void;
  onReset: () => void;
}

export const RuqyahActionBar: React.FC<RuqyahActionBarProps> = ({
  ariaLabel = 'إجراءات الذكر والرقية',
  count,
  onCopy,
  onShare,
  onReset,
}) => {
  return (
    <div role="group" aria-label={ariaLabel} className="grid grid-cols-3 gap-2">
      <button
        type="button"
        onClick={onCopy}
        className="inline-flex min-h-[48px] sm:min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-hairline bg-canvas/65 px-2.5 text-[12px] font-medium text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink cursor-pointer"
      >
        <Copy className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        <span>نسخ</span>
      </button>
      <button
        type="button"
        onClick={onShare}
        className="inline-flex min-h-[48px] sm:min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-hairline bg-canvas/65 px-2.5 text-[12px] font-medium text-ink-secondary transition-colors hover:border-hairline-strong hover:text-ink cursor-pointer"
      >
        <Share2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        <span>مشاركة</span>
      </button>
      <button
        type="button"
        disabled={count <= 0}
        onClick={onReset}
        className="inline-flex min-h-[48px] sm:min-h-[44px] w-full items-center justify-center gap-1.5 rounded-full border border-hairline bg-canvas/65 px-2.5 text-[12px] font-medium text-ink-secondary transition-colors hover:border-[var(--midad-accent)] hover:text-accent disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
      >
        <RotateCcw className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
        <span>تصفير</span>
      </button>
    </div>
  );
};
