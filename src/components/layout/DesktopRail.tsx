import React from 'react';
import {
  BookOpen,
  Clock,
  Headphones,
  Home,
  MoreHorizontal,
  PanelRightClose,
  PanelRightOpen,
  Sparkles,
} from 'lucide-react';
import type {AppView} from '../../types';
import {getTopLevelNavDestination} from '../../router/midadRouter';
import {MidadLogo} from '../brand/MidadBrand';
import type {TopLevelNavDest} from './MobileTabBar';

interface DesktopRailProps {
  activeView: AppView;
  expanded: boolean;
  isPlaying: boolean;
  hiddenForFocus?: boolean;
  onSelectDestination: (dest: TopLevelNavDest) => void;
  onToggleExpand: () => void;
  onPlayContext: () => void;
}

const RAIL_ITEMS: readonly {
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
 * Quiet collapsible slim RTL right rail mirroring the EXACT same 5 primary destinations
 * as MobileTabBar, keeping orientation crystal clear across desktop & tablet landscape.
 */
export const DesktopRail: React.FC<DesktopRailProps> = ({
  activeView,
  expanded,
  isPlaying,
  hiddenForFocus = false,
  onSelectDestination,
  onToggleExpand,
  onPlayContext,
}) => {
  const activeDest = getTopLevelNavDestination(activeView);

  return (
    <aside
      aria-label="شريط التنقل الجانبي"
      aria-hidden={hiddenForFocus}
      className={`hidden md:flex flex-col shrink-0 sticky top-0 h-dvh z-layer-header border-e border-hairline bg-sheet/80 backdrop-blur-sm transition-[width,opacity] duration-[260ms] ${
        expanded ? 'w-56' : 'w-[88px]'
      } ${hiddenForFocus ? 'opacity-0 pointer-events-none' : 'opacity-100'}`}
    >
      {/* Top wordmark / emblem */}
      <div
        className={`h-16 flex items-center border-b border-hairline ${
          expanded ? 'px-5 justify-between' : 'justify-center'
        }`}
      >
        <button
          type="button"
          onClick={() => onSelectDestination('home')}
          className="inline-flex items-center justify-center hover:opacity-90 transition-opacity cursor-pointer min-h-[44px] overflow-visible"
          aria-label="مِداد — الرئيسية"
        >
          <MidadLogo
            size={expanded ? 28 : 30}
            variant={expanded ? 'lockup' : 'mark'}
            showLatinOnDesktop={false}
          />
        </button>
      </div>

      {/* Exact 4 calm primary destinations (ALWAYS visibly labeled even when collapsed!) */}
      <nav aria-label="أقسام التطبيق" className="flex-1 py-4 px-2 space-y-1.5">
        {RAIL_ITEMS.map(({id, label, Icon, isPrimary}) => {
          const isActive = activeDest === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectDestination(id)}
              aria-current={isActive ? 'page' : undefined}
              aria-label={label}
              title={label}
              className={`relative w-full rounded-md flex transition-colors cursor-pointer ${
                expanded
                  ? 'min-h-[48px] px-3.5 gap-3 items-center justify-start'
                  : 'min-h-[58px] py-2 px-1 flex-col items-center justify-center gap-1'
              } ${
                isActive
                  ? 'bg-accent-soft text-accent font-medium'
                  : isPrimary
                    ? 'text-ink bg-canvas/50 border border-hairline hover:bg-[var(--midad-hover)]'
                    : 'text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)]'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="w-1 h-4 rounded-full bg-[var(--midad-accent)] absolute start-1 top-1/2 -translate-y-1/2"
                />
              )}
              <Icon size={18} strokeWidth={isActive || isPrimary ? 1.65 : 1.4} className="shrink-0" />
              <span
                className={`whitespace-nowrap leading-none ${
                  expanded ? 'text-sm truncate' : 'text-[11px]'
                }`}
              >
                {label}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Bottom utility: user-triggered recitation & rail expand toggle */}
      <div className="py-3 px-2 border-t border-hairline space-y-1">
        <button
          type="button"
          onClick={onPlayContext}
          title={isPlaying ? 'إيقاف التلاوة مؤقتاً' : 'تلاوة الصفحة الحالية'}
          aria-label={isPlaying ? 'إيقاف التلاوة مؤقتاً' : 'تلاوة الصفحة الحالية'}
          className={`w-full rounded-md flex items-center transition-colors cursor-pointer ${
            expanded
              ? 'min-h-[46px] px-3.5 gap-3 justify-start'
              : 'min-h-[46px] justify-center'
          } ${
            isPlaying
              ? 'text-accent bg-accent-soft'
              : 'text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)]'
          }`}
        >
          <Headphones size={18} strokeWidth={1.4} className="shrink-0" />
          {expanded && (
            <span className="text-xs whitespace-nowrap">
              {isPlaying ? 'إيقاف مؤقت' : 'تلاوة الصفحة'}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={onToggleExpand}
          aria-label={expanded ? 'طي الشريط الجانبي' : 'توسيع الشريط الجانبي'}
          aria-expanded={expanded}
          className={`w-full min-h-[46px] rounded-md flex items-center text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer ${
            expanded ? 'px-3.5 gap-3 justify-start' : 'justify-center'
          }`}
        >
          {expanded ? (
            <PanelRightClose size={17} strokeWidth={1.4} className="shrink-0" />
          ) : (
            <PanelRightOpen size={17} strokeWidth={1.4} className="shrink-0" />
          )}
          {expanded && <span className="text-xs whitespace-nowrap">طي القائمة</span>}
        </button>
      </div>
    </aside>
  );
};
