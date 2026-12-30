import React, {useEffect, useRef} from 'react';

interface BottomChromeStackProps {
  /** Optional 2px reading progress thread when inside Mushaf Reader */
  progressPct?: number | null;
  /** Optional quiet "العودة للآية الحالية" pill when audio plays on another page */
  returnToPlaybackNode?: React.ReactNode;
  /** Optional Mini Audio Dock node (rendered in flex flow, zero competing bottom offsets) */
  audioDockNode?: React.ReactNode;
  /** Optional Primary Mobile Bottom Navigation node */
  bottomNavNode?: React.ReactNode;
  /** Logical padding-inline-start class matching DesktopRail width so centered dock clears the RTL rail */
  desktopRailOffsetClass?: string;
}

/**
 * SINGLE Unified Bottom Chrome Stack for the entire app.
 * Uses vertical flexbox (gap: 0) with live ResizeObserver measuring `--bottom-stack-h`
 * so NO two fixed bottom bars can ever collide or obscure the last line of Quran text.
 */
export const BottomChromeStack: React.FC<BottomChromeStackProps> = ({
  progressPct,
  returnToPlaybackNode,
  audioDockNode,
  bottomNavNode,
  desktopRailOffsetClass = '',
}) => {
  const stackRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = stackRef.current;
    if (!el || typeof window === 'undefined') return;

    const updateVar = () => {
      const h = Math.round(el.getBoundingClientRect().height);
      document.documentElement.style.setProperty('--bottom-stack-h', `${h}px`);
    };

    updateVar();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateVar);
      ro.observe(el);
      return () => {
        ro.disconnect();
      };
    }

    window.addEventListener('resize', updateVar);
    return () => window.removeEventListener('resize', updateVar);
  }, []);

  const hasContent =
    Boolean(returnToPlaybackNode) ||
    Boolean(audioDockNode) ||
    Boolean(bottomNavNode) ||
    (progressPct !== undefined && progressPct !== null);

  return (
    <div
      ref={stackRef}
      data-chrome-stack="bottom"
      className={`fixed bottom-0 inset-x-0 z-layer-bottom-stack flex flex-col gap-0 pointer-events-none transition-opacity duration-[240ms] ${desktopRailOffsetClass} ${
        hasContent ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {/* 1. Return-to-Playback Pill (only when user scrolled away while audio plays) */}
      {returnToPlaybackNode && (
        <div className="flex justify-center px-4 pb-2 pointer-events-none">
          <div className="pointer-events-auto">{returnToPlaybackNode}</div>
        </div>
      )}

      {/* 2. Mini Audio Dock (hidden automatically when expanded player or mobile Tafsir sheet is open) */}
      {audioDockNode && (
        <div className="px-3 md:px-6 pb-2 md:pb-3 flex justify-center pointer-events-none">
          {audioDockNode}
        </div>
      )}

      {/* 3. Razor-thin 2px reading progress thread pinned cleanly above Mobile Tab Bar */}
      {progressPct !== undefined && progressPct !== null && (
        <div
          aria-hidden="true"
          className="h-[2px] w-full bg-[var(--midad-hairline)] pointer-events-none"
        >
          <div
            className="h-full bg-[var(--midad-accent)] origin-right transition-transform duration-300"
            style={{width: '100%', transform: `scaleX(${Math.max(0.005, progressPct / 100)})`}}
          />
        </div>
      )}

      {/* 4. Primary Mobile Bottom Navigation (in flow — owns safe-area-inset-bottom!) */}
      {bottomNavNode && <div className="pointer-events-auto">{bottomNavNode}</div>}
    </div>
  );
};
