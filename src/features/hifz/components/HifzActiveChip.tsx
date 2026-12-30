import React from 'react';
import {SkipForward, X} from 'lucide-react';
import type {HifzSessionSnapshot} from '../../../types';
import {audioEngine} from '../../../services/audioEngine';
import {formatHifzCounterChip} from '../utils/hifzLogic';

interface HifzActiveChipProps {
  hifz: HifzSessionSnapshot;
}

/**
 * Unobtrusive floating Hifz progress chip showing live ayah/repeat count
 * and a calm SVG ring countdown during silent Echo Pause (zero loud beep).
 */
export const HifzActiveChip: React.FC<HifzActiveChipProps> = ({hifz}) => {
  if (!hifz.active) return null;

  const label = formatHifzCounterChip(hifz);
  const progress =
    hifz.isInEchoPause && hifz.echoTotalSec > 0
      ? Math.max(0, Math.min(1, hifz.echoRemainingSec / hifz.echoTotalSec))
      : 0;
  const r = 8;
  const c = 2 * Math.PI * r;
  const dashOffset = c * (1 - progress);

  return (
    <div
      style={{top: 'calc(var(--header-h, 0px) + 12px)'}}
      className="fixed inset-x-0 z-layer-ayah-pill pointer-events-none flex justify-center px-4"
    >
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-auto inline-flex items-center gap-2.5 px-3.5 min-h-[38px] rounded-full bg-sheet/95 backdrop-blur-md border border-[var(--midad-accent)]/60 text-xs text-ink shadow-sm"
      >
        {hifz.isInEchoPause && (
          <div className="inline-flex items-center gap-1.5 text-accent">
            <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" className="-rotate-90">
              <circle
                cx="10"
                cy="10"
                r={r}
                fill="none"
                stroke="var(--midad-hairline)"
                strokeWidth="1.6"
              />
              <circle
                cx="10"
                cy="10"
                r={r}
                fill="none"
                stroke="var(--midad-accent)"
                strokeWidth="1.6"
                strokeDasharray={c}
                strokeDashoffset={dashOffset}
                strokeLinecap="round"
                className="transition-[stroke-dashoffset] duration-100 ease-linear"
              />
            </svg>
            <span className="font-medium">دورك للترديد</span>
            <span dir="ltr" className="bidi-ltr font-mono-tabular text-[11px]">
              {Math.ceil(hifz.echoRemainingSec)}s
            </span>
          </div>
        )}

        <span className={hifz.isInEchoPause ? 'text-ink-muted' : 'text-ink font-medium'}>
          {label}
        </span>

        {hifz.isInEchoPause && (
          <button
            type="button"
            onClick={() => audioEngine.skipEchoPause()}
            aria-label="تخطي مهلة الترديد"
            className="w-6 h-6 inline-flex items-center justify-center rounded-full text-ink-muted hover:text-accent hover:bg-[var(--midad-hover)] cursor-pointer"
          >
            <SkipForward size={12} strokeWidth={1.6} />
          </button>
        )}

        <button
          type="button"
          onClick={() => audioEngine.stopHifzSession()}
          aria-label="إنهاء جلسة التكرار"
          className="w-6 h-6 inline-flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] cursor-pointer"
        >
          <X size={12} strokeWidth={1.6} />
        </button>
      </div>
    </div>
  );
};
