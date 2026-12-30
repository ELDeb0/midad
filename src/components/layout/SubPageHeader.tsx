import React from 'react';
import {ArrowRight} from 'lucide-react';

interface SubPageHeaderProps {
  title: string;
  subtitle?: string;
  backLabel?: string;
  onBack: () => void;
  rightSlot?: React.ReactNode;
}

/**
 * Slim, unmistakable RTL sub-page header with right-pointing Back arrow (→)
 * so users always know where they are and how to return in one tap.
 */
export const SubPageHeader: React.FC<SubPageHeaderProps> = ({
  title,
  subtitle,
  backLabel = 'رجوع',
  onBack,
  rightSlot,
}) => {
  return (
    <header className="sticky top-[var(--header-h,48px)] md:top-0 z-layer-header -mx-4 sm:-mx-6 md:-mx-10 px-4 sm:px-6 md:px-10 py-3 bg-canvas/95 backdrop-blur-sm border-b border-hairline flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onBack}
          aria-label={backLabel}
          className="inline-flex items-center gap-1.5 px-2.5 min-h-[44px] -me-2 rounded-md text-sm text-ink-secondary hover:text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer shrink-0"
        >
          <ArrowRight size={18} strokeWidth={1.6} aria-hidden="true" />
          <span className="text-xs font-medium">{backLabel}</span>
        </button>

        <span aria-hidden="true" className="h-4 w-px bg-[var(--midad-hairline-strong)] shrink-0" />

        <div className="min-w-0">
          <h1 className="font-editorial text-lg md:text-xl font-bold text-ink leading-tight truncate">
            {title}
          </h1>
          {subtitle && (
            <p className="text-[11px] text-ink-muted truncate hidden sm:block">{subtitle}</p>
          )}
        </div>
      </div>

      {rightSlot && <div className="shrink-0">{rightSlot}</div>}
    </header>
  );
};
