import React from 'react';

interface MidadSplashProps {
  visible: boolean;
}

/**
 * Instant, theme-matched boot splash for "مِداد | Midad":
 * - Uses bespoke open-book + reed-pen nib + floating brass ink-drop geometry
 * - Draws strokes gently via `stroke-dashoffset` (~600ms)
 * - Fades in `مِداد` wordmark + ONE quiet line (`جاري تهيئة المصحف...`)
 * - Dismisses via calm 260ms opacity fade with ZERO artificial delay
 * - Fully honors `prefers-reduced-motion: reduce`
 */
export const MidadSplash: React.FC<MidadSplashProps> = ({visible}) => {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="جاري تهيئة المصحف"
      className={`fixed inset-0 z-[120] bg-canvas flex flex-col items-center justify-center gap-4 px-6 select-none transition-opacity duration-[260ms] ease-out ${
        visible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
    >
      <svg
        width={68}
        height={68}
        viewBox="0 0 40 40"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="text-ink shrink-0"
      >
        {/* Subtle corner arcs */}
        <path
          d="M5 12V7.5C5 6.12 6.12 5 7.5 5H12"
          pathLength={1}
          stroke="currentColor"
          strokeWidth="1"
          strokeLinecap="round"
          opacity="0.22"
          className="midad-splash-stroke"
        />
        <path
          d="M35 12V7.5C35 6.12 33.88 5 32.5 5H28"
          pathLength={1}
          stroke="currentColor"
          strokeWidth="1"
          strokeLinecap="round"
          opacity="0.22"
          className="midad-splash-stroke"
        />
        <path
          d="M5 28V32.5C5 33.88 6.12 35 7.5 35H12"
          pathLength={1}
          stroke="currentColor"
          strokeWidth="1"
          strokeLinecap="round"
          opacity="0.22"
          className="midad-splash-stroke"
        />
        <path
          d="M35 28V32.5C35 33.88 33.88 35 32.5 35H28"
          pathLength={1}
          stroke="currentColor"
          strokeWidth="1"
          strokeLinecap="round"
          opacity="0.22"
          className="midad-splash-stroke"
        />

        {/* Symmetrical open-book leaves */}
        <path
          d="M20 31.8C16.6 29.4 11.4 28.9 7.2 30.2V25.2C11.4 23.9 16.6 24.4 20 26.8C23.4 24.4 28.6 23.9 32.8 25.2V30.2C28.6 28.9 23.4 29.4 20 31.8Z"
          pathLength={1}
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinejoin="round"
          className="midad-splash-stroke"
        />
        <path
          d="M20 26.8V31.8"
          pathLength={1}
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinecap="round"
          className="midad-splash-stroke-delay"
        />

        {/* Sleek geometric reed-pen nib */}
        <path
          d="M20 11.2L24.2 19.6L20 26.4L15.8 19.6L20 11.2Z"
          pathLength={1}
          stroke="currentColor"
          strokeWidth="1.35"
          strokeLinejoin="round"
          className="midad-splash-stroke"
        />
        <path
          d="M20 11.6V20.6"
          pathLength={1}
          stroke="currentColor"
          strokeWidth="1.1"
          strokeLinecap="round"
          className="midad-splash-stroke-delay"
        />

        {/* Floating burnished brass ink drop */}
        <circle
          cx="20"
          cy="6.8"
          r="1.9"
          fill="var(--midad-accent)"
          stroke="none"
          className="midad-splash-drop"
        />
      </svg>

      <div className="flex flex-col items-center gap-1.5 midad-splash-wordmark">
        <span
          className="font-editorial font-semibold text-4xl text-ink leading-[1.55] overflow-visible"
          style={{fontWeight: 600}}
        >
          مِداد
        </span>
        <p className="text-xs text-ink-muted tracking-wide">جاري تهيئة المصحف...</p>
      </div>
    </div>
  );
};
