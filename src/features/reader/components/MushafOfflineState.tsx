import React from 'react';
import {RotateCw, BookOpen} from 'lucide-react';

interface MushafOfflineStateProps {
  onRetry: () => void;
  onJumpNearestCached: () => void;
  retrying?: boolean;
  nearestCachedAvailable?: boolean;
}

/**
 * Calm, honest uncached/offline view rendered INSIDE the full physical Mushaf frame
 * so a page NEVER appears blank, black, or invisible.
 */
export const MushafOfflineState: React.FC<MushafOfflineStateProps> = ({
  onRetry,
  onJumpNearestCached,
  retrying = false,
  nearestCachedAvailable = true,
}) => {
  return (
    <div className="py-12 px-4 flex flex-col items-center justify-center text-center gap-5 max-w-md mx-auto">
      {/* Thin hairline geometric book + cloud-off SVG icon */}
      <svg
        width={48}
        height={48}
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="text-accent opacity-85"
      >
        <path
          d="M24 35C20.2 32.5 14.5 32 10 33.4V18.8C14.5 17.4 20.2 17.9 24 20.4C27.8 17.9 33.5 17.4 38 18.8V33.4C33.5 32 27.8 32.5 24 35Z"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinejoin="round"
        />
        <path
          d="M24 20.4V35"
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinecap="round"
        />
        <path
          d="M17.5 13C18.6 10.6 21.1 9 24 9C27.3 9 30.1 11.2 30.8 14.2"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinecap="round"
          opacity="0.7"
        />
        <path
          d="M14 15.5L34 8.5"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinecap="round"
          opacity="0.8"
        />
      </svg>

      <div className="space-y-2">
        <h2 className="font-editorial text-xl sm:text-2xl font-bold text-ink leading-snug">
          هذه الصفحة غير محفوظة للعمل بدون نت حالياً
        </h2>
        <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
          أنت الآن غير متصل بالإنترنت، ويمكنك متابعة القراءة من الصفحات المحفوظة مسبقاً.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 w-full sm:w-auto pt-1">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onRetry();
          }}
          disabled={retrying}
          className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-lg bg-[var(--midad-accent)] text-[var(--midad-on-accent)] text-xs font-medium hover:opacity-90 disabled:opacity-55 transition-opacity cursor-pointer"
        >
          <RotateCw size={14} strokeWidth={1.6} className={retrying ? 'animate-spin' : ''} />
          <span>{retrying ? 'جارٍ إعادة المحاولة...' : 'إعادة المحاولة'}</span>
        </button>

        {nearestCachedAvailable && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onJumpNearestCached();
            }}
            className="inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-lg border border-hairline-strong bg-canvas text-ink text-xs font-medium hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
          >
            <BookOpen size={14} strokeWidth={1.5} />
            <span>الانتقال لأقرب صفحة محفوظة</span>
          </button>
        )}
      </div>
    </div>
  );
};
