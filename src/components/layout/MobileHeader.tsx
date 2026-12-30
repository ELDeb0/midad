import React, {useEffect, useRef} from 'react';
import {Headphones} from 'lucide-react';
import {MidadLogo} from '../brand/MidadBrand';
import {AccountHeaderCta} from './AccountHeaderCta';

interface MobileHeaderProps {
  onGoHome: () => void;
  onPlayContext: () => void;
  onOpenAccount: (tab?: 'signin' | 'signup') => void;
  isPlaying: boolean;
  hiddenForFocus?: boolean;
}

/**
 * Compact mobile top header (h-12). Uses ResizeObserver to publish live `--header-h`
 * so sticky sub-headers, tooltips, and the Ayah pill never collide beneath it.
 */
export const MobileHeader: React.FC<MobileHeaderProps> = ({
  onGoHome,
  onPlayContext,
  onOpenAccount,
  isPlaying,
  hiddenForFocus = false,
}) => {
  const headerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const el = headerRef.current;
    if (!el || typeof window === 'undefined') return;

    const update = () => {
      const h = hiddenForFocus ? 0 : Math.round(el.getBoundingClientRect().height);
      document.documentElement.style.setProperty('--header-h', `${h}px`);
    };

    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [hiddenForFocus]);

  return (
    <header
      ref={headerRef}
      aria-hidden={hiddenForFocus}
      className={`md:hidden sticky top-0 z-layer-header h-12 border-b border-hairline backdrop-blur-md transition-opacity duration-[260ms] ${
        hiddenForFocus ? 'opacity-0 pointer-events-none h-0 overflow-hidden border-b-0' : 'opacity-100'
      }`}
      style={{backgroundColor: 'var(--midad-surface-bar)'}}
    >
      <div className="h-full px-3 min-[390px]:px-4 flex items-center justify-between gap-2 min-w-0">
        <button
          type="button"
          onClick={onGoHome}
          className="inline-flex items-center min-h-[44px] whitespace-nowrap shrink-0 cursor-pointer overflow-visible"
          aria-label="مِداد — الرئيسية"
        >
          <MidadLogo size={24} variant="lockup" showLatinOnDesktop={false} />
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <AccountHeaderCta onOpenAccount={onOpenAccount} compactMobile />
          <button
            type="button"
            onClick={onPlayContext}
            aria-label={isPlaying ? 'إيقاف التلاوة مؤقتاً' : 'تلاوة الصفحة الحالية'}
            className={`min-w-[40px] min-h-[44px] inline-flex items-center justify-center rounded-md transition-colors cursor-pointer shrink-0 ${
              isPlaying ? 'text-accent' : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Headphones size={18} strokeWidth={1.4} />
          </button>
        </div>
      </div>
    </header>
  );
};
