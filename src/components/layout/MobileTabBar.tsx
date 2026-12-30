import React from 'react';
import {BookOpen, Home, List, MoreHorizontal} from 'lucide-react';
import type {AppView} from '../../types';
import {getTopLevelNavDestination} from '../../router/midadRouter';

interface MobileTabBarProps {
  activeView: AppView;
  onSelectDestination: (dest: 'home' | 'reader' | 'index' | 'more') => void;
}

const TABS: readonly {
  id: 'home' | 'reader' | 'index' | 'more';
  label: string;
  Icon: React.FC<{size?: number; strokeWidth?: number; className?: string}>;
  isPrimary?: boolean;
}[] = [
  {id: 'home', label: 'الرئيسية', Icon: Home},
  {id: 'reader', label: 'المصحف', Icon: BookOpen, isPrimary: true},
  {id: 'index', label: 'الفهرس', Icon: List},
  {id: 'more', label: 'المزيد', Icon: MoreHorizontal},
];

/**
 * Primary Mobile Bottom Navigation rendered IN FLOW inside <BottomChromeStack />.
 * Zero competing `position: fixed; bottom: 0` declarations.
 * ALWAYS displays crisp icon + short Arabic label and owns safe-area-inset-bottom.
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
      <div className="grid grid-cols-4 h-[64px]">
        {TABS.map(({id, label, Icon, isPrimary}) => {
          const isActive = activeDest === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectDestination(id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex flex-col items-center justify-center gap-1 min-h-[52px] min-w-0 transition-colors cursor-pointer ${
                isActive ? 'text-accent' : isPrimary ? 'text-ink' : 'text-ink-muted'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 -translate-x-1/2 w-8 h-[2px] rounded-b-full bg-[var(--midad-accent)]"
                />
              )}
              <span
                className={`inline-flex items-center justify-center rounded-md transition-colors ${
                  isPrimary
                    ? isActive
                      ? 'px-3 py-1 bg-accent-soft border border-[var(--midad-accent)]/40'
                      : 'px-3 py-1 bg-sheet border border-hairline'
                    : 'px-2 py-0.5'
                }`}
              >
                <Icon size={isPrimary ? 19 : 18} strokeWidth={isActive || isPrimary ? 1.7 : 1.4} />
              </span>
              <span
                className={`text-[11px] leading-none whitespace-nowrap ${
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
