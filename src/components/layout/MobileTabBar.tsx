import React from 'react';
import {BookOpen, Clock, Home, MoreHorizontal, Sparkles} from 'lucide-react';
import type {AppView} from '../../types';
import {getTopLevelNavDestination} from '../../router/midadRouter';

export type TopLevelNavDest = 'home' | 'reader' | 'adhkar' | 'prayer' | 'more';

interface MobileTabBarProps {
  activeView: AppView;
  onSelectDestination: (dest: TopLevelNavDest) => void;
}

const TABS: readonly {
  id: TopLevelNavDest;
  label: string;
  Icon: React.FC<{size?: number; strokeWidth?: number; className?: string}>;
  isPrimary?: boolean;
}[] = [
  {id: 'home', label: 'الرئيسية', Icon: Home},
  {id: 'reader', label: 'المصحف', Icon: BookOpen, isPrimary: true},
  {id: 'adhkar', label: 'الأذكار', Icon: Sparkles},
  {id: 'prayer', label: 'الصلاة', Icon: Clock},
  {id: 'more', label: 'المزيد', Icon: MoreHorizontal},
];

/**
 * Primary Mobile Bottom Navigation rendered IN FLOW inside <BottomChromeStack />.
 * Zero competing `position: fixed; bottom: 0` declarations.
 * Balanced 5 destinations cleanly sized for 360px+ viewports with zero wrap/clip.
 */
export const MobileTabBar: React.FC<MobileTabBarProps> = ({
  activeView,
  onSelectDestination,
}) => {
  const activeDest = getTopLevelNavDestination(activeView);

  return (
    <nav
      aria-label="التنقل الرئيسي"
      className="md:hidden w-full border-t border-hairline backdrop-blur-md safe-pb"
      style={{backgroundColor: 'var(--midad-surface-bar)'}}
    >
      <div className="grid grid-cols-5 h-[64px]">
        {TABS.map(({id, label, Icon, isPrimary}) => {
          const isActive = activeDest === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectDestination(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 min-h-[52px] min-w-0 px-0.5 transition-colors cursor-pointer ${
                isActive ? 'text-accent' : isPrimary ? 'text-ink' : 'text-ink-muted'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-7 h-[2px] rounded-b-full bg-[var(--midad-accent)]"
                />
              )}
              <span
                className={`inline-flex items-center justify-center rounded-md transition-colors ${
                  isPrimary
                    ? isActive
                      ? 'px-2.5 py-1 bg-accent-soft border border-[var(--midad-accent)]/40'
                      : 'px-2.5 py-1 bg-sheet border border-hairline'
                    : 'px-1.5 py-0.5'
                }`}
              >
                <Icon size={isPrimary ? 18 : 17} strokeWidth={isActive || isPrimary ? 1.65 : 1.4} />
              </span>
              <span
                className={`text-[10.5px] leading-none whitespace-nowrap ${
                  isActive || isPrimary ? 'font-medium' : 'font-normal'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
