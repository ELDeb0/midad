import React, {useState} from 'react';
import {HeartHandshake} from 'lucide-react';
import {
  getHonorificAr,
  getPrayActionLabelAr,
  type DeceasedGender,
} from '../../../data/deceasedDuas';
import {getNameInitials} from '../utils/sadaqahValidation';

export interface MemorialCardProps {
  deceasedName: string;
  deceasedGender: DeceasedGender;
  shortDua?: string;
  photoSrc?: string;
  /** Preview-only vertical focus (`0` = top .. `1` = bottom) for live crop alignment. */
  objectPositionY?: number;
  isPreview?: boolean;
  compact?: boolean;
  onPray?: () => void;
}

/**
 * Dignified, zero-gamification memorial card reused verbatim on BOTH
 * the public Sadaqah Jariyah wall, Home preview strip, and submission preview.
 */
export const MemorialCard: React.FC<MemorialCardProps> = ({
  deceasedName,
  deceasedGender,
  shortDua,
  photoSrc,
  objectPositionY,
  isPreview = false,
  compact = false,
  onPray,
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  const trimmedName = deceasedName.trim();
  const displayName = trimmedName || 'اسم المتوفى الكريم';
  const honorific = getHonorificAr(deceasedGender);
  const actionLabel = getPrayActionLabelAr(deceasedGender);
  const hasPhoto = Boolean(photoSrc && !imgFailed);
  const initials = getNameInitials(displayName);

  const posStyle =
    typeof objectPositionY === 'number'
      ? {objectPosition: `50% ${Math.round(Math.max(0, Math.min(1, objectPositionY)) * 100)}%`}
      : undefined;

  return (
    <article
      className={`group relative flex flex-col justify-between rounded-2xl border border-hairline bg-sheet transition-colors hover:border-hairline-strong ${
        compact ? 'p-3.5 sm:p-4' : 'p-5 sm:p-6'
      }`}
    >
      {isPreview && (
        <div className="mb-4 flex items-center justify-center">
          <span className="inline-flex items-center rounded-md border border-[var(--midad-accent)]/40 bg-accent-soft/65 px-3 py-1 text-[11px] font-medium text-accent text-center">
            معاينة — لن تظهر للعامة إلا بعد المراجعة والموافقة
          </span>
        </div>
      )}

      <div className={`flex flex-col items-center text-center ${compact ? 'space-y-2.5' : 'space-y-4'}`}>
        {/* Softly framed vertical-arch portrait harmonious across all 4 themes */}
        <div
          className={`relative overflow-hidden rounded-t-[48px] rounded-b-xl border border-[var(--midad-accent)]/35 bg-canvas ${
            compact ? 'h-20 w-16' : 'h-28 w-24 sm:h-32 sm:w-28'
          }`}
        >
          {hasPhoto ? (
            <>
              <img
                src={photoSrc}
                alt={displayName}
                onError={() => setImgFailed(true)}
                style={posStyle}
                className="h-full w-full object-cover object-top grayscale-[28%] contrast-[0.98] opacity-[0.94] transition-opacity duration-200 group-hover:opacity-100"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent"
              />
            </>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1 text-ink-muted select-none">
              <svg
                width={compact ? 24 : 34}
                height={compact ? 24 : 34}
                viewBox="0 0 40 40"
                fill="none"
                aria-hidden="true"
                className="opacity-35 text-[var(--midad-accent)]"
              >
                <path
                  d="M20 4L34 12V28L20 36L6 28V12L20 4Z"
                  stroke="currentColor"
                  strokeWidth="1.25"
                />
                <circle cx="20" cy="20" r="9" stroke="currentColor" strokeWidth="1" />
              </svg>
              <span
                className={`font-editorial font-medium text-ink-secondary ${
                  compact ? 'text-sm' : 'text-lg'
                }`}
              >
                {initials}
              </span>
            </div>
          )}
        </div>

        <div className={`${compact ? 'space-y-0.5' : 'space-y-1.5'} min-w-0 w-full`}>
          <h3
            className={`font-editorial font-bold text-ink leading-snug break-words ${
              compact ? 'text-[15px] line-clamp-1' : 'text-xl sm:text-[22px]'
            }`}
          >
            {displayName}
          </h3>
          <p className={`${compact ? 'text-[11px]' : 'text-xs'} font-medium text-accent tracking-wide`}>
            {honorific}
          </p>
          {!compact && shortDua && shortDua.trim() ? (
            <p className="pt-1 text-xs sm:text-[13px] text-ink-secondary leading-relaxed max-w-xs mx-auto break-words">
              {shortDua.trim()}
            </p>
          ) : !compact && isPreview ? (
            <p className="pt-1 text-xs text-ink-muted/70 leading-relaxed max-w-xs mx-auto">
              تاريخ الوفاة أو عبارة دعاء مختصرة (اختياري)
            </p>
          ) : null}
        </div>
      </div>

      <div className={compact ? 'mt-3 pt-2.5 border-t border-hairline' : 'mt-5 pt-4 border-t border-hairline'}>
        <button
          type="button"
          onClick={onPray}
          disabled={isPreview && !onPray}
          className={`w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--midad-accent)]/45 bg-accent-soft/55 font-medium text-accent hover:bg-accent-soft transition-colors disabled:opacity-75 disabled:cursor-default cursor-pointer ${
            compact ? 'min-h-[40px] px-2.5 text-xs' : 'min-h-[48px] px-4 text-sm gap-2'
          }`}
        >
          <HeartHandshake size={compact ? 14 : 16} strokeWidth={1.45} className="shrink-0" />
          <span>{actionLabel}</span>
        </button>
      </div>
    </article>
  );
};
