import React from 'react';
import {
  ChevronLeft,
  ChevronRight,
  LogOut,
  Maximize2,
  Minimize2,
  Moon,
  SlidersHorizontal,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {DisplayLowerMode, DisplayThemeMode} from '../utils/displaySettings';

interface DisplayControlBarProps {
  visible: boolean;
  isFullscreen: boolean;
  fullscreenSupported: boolean;
  theme: DisplayThemeMode;
  muted: boolean;
  lowerMode: DisplayLowerMode;
  canStepItems: boolean;
  onToggleFullscreen: () => void;
  onPrevItem: () => void;
  onNextItem: () => void;
  onCycleTheme: () => void;
  onToggleMute: () => void;
  onOpenSettings: () => void;
  onExit: () => void;
  onInteraction: () => void;
  onFocusChange: (focused: boolean) => void;
}

const THEME_SHORT_LABEL: Record<DisplayThemeMode, string> = {
  night: 'حبر الليل',
  oled: 'OLED',
  parchment: 'ورق المصحف',
};

const ICON_BUTTON_CLS =
  'inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[40px] sm:min-w-[44px] px-1.5 sm:px-3 rounded-full text-xs font-medium text-ink-secondary hover:text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[var(--midad-accent)] focus-visible:outline-offset-2';

export const DisplayControlBar: React.FC<DisplayControlBarProps> = ({
  visible,
  isFullscreen,
  fullscreenSupported,
  theme,
  muted,
  lowerMode,
  canStepItems,
  onToggleFullscreen,
  onPrevItem,
  onNextItem,
  onCycleTheme,
  onToggleMute,
  onOpenSettings,
  onExit,
  onInteraction,
  onFocusChange,
}) => {
  const showCarouselButtons = lowerMode !== 'clock_only' && canStepItems;

  return (
    <nav
      aria-label="أدوات الشاشة الثابتة"
      onMouseEnter={onInteraction}
      onFocusCapture={() => {
        onFocusChange(true);
        onInteraction();
      }}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
          onFocusChange(false);
        }
      }}
      className={`fixed top-14 sm:top-16 left-1/2 -translate-x-1/2 z-30 max-w-[calc(100vw-1.5rem)] transition-opacity duration-300 motion-reduce:transition-none ${
        visible
          ? 'opacity-100 pointer-events-auto'
          : 'opacity-0 pointer-events-none'
      }`}
    >
      <div
        className="flex flex-nowrap items-center justify-center gap-0.5 sm:gap-1 rounded-full border border-[var(--midad-hairline-strong)] bg-sheet/95 backdrop-blur-md px-1.5 sm:px-2 py-1 shadow-[0_12px_32px_rgba(0,0,0,0.38)] overflow-x-auto max-w-full"
      >
        {fullscreenSupported && (
          <button
            type="button"
            onClick={() => {
              onInteraction();
              onToggleFullscreen();
            }}
            aria-label={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
            title="ملء الشاشة (F)"
            className={ICON_BUTTON_CLS}
          >
            {isFullscreen ? (
              <Minimize2 size={16} strokeWidth={1.45} aria-hidden="true" />
            ) : (
              <Maximize2 size={16} strokeWidth={1.45} aria-hidden="true" />
            )}
            <span className="hidden lg:inline">
              {isFullscreen ? 'تصغير' : 'ملء الشاشة'}
            </span>
          </button>
        )}

        {showCarouselButtons && (
          <>
            <button
              type="button"
              onClick={() => {
                onInteraction();
                onPrevItem();
              }}
              aria-label="المحتوى السابق"
              title="السابق"
              className={ICON_BUTTON_CLS}
            >
              <ChevronRight size={16} strokeWidth={1.45} aria-hidden="true" />
              <span className="hidden xl:inline">السابق</span>
            </button>

            <button
              type="button"
              onClick={() => {
                onInteraction();
                onNextItem();
              }}
              aria-label="المحتوى التالي"
              title="التالي"
              className={ICON_BUTTON_CLS}
            >
              <ChevronLeft size={16} strokeWidth={1.45} aria-hidden="true" />
              <span className="hidden xl:inline">التالي</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => {
            onInteraction();
            onCycleTheme();
          }}
          aria-label={`تبديل المظهر (الحالي: ${THEME_SHORT_LABEL[theme]})`}
          title="تبديل الثيم (T)"
          className={ICON_BUTTON_CLS}
        >
          {theme === 'parchment' ? (
            <Sun size={16} strokeWidth={1.45} aria-hidden="true" />
          ) : (
            <Moon size={16} strokeWidth={1.45} aria-hidden="true" />
          )}
          <span className="hidden md:inline">{THEME_SHORT_LABEL[theme]}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onInteraction();
            onToggleMute();
          }}
          aria-label={muted ? 'تفعيل صوت التنبيه' : 'كتم الصوت'}
          aria-pressed={muted}
          title="الصوت (M)"
          className={ICON_BUTTON_CLS}
        >
          {muted ? (
            <VolumeX size={16} strokeWidth={1.45} aria-hidden="true" />
          ) : (
            <Volume2 size={16} strokeWidth={1.45} aria-hidden="true" />
          )}
          <span className="hidden lg:inline">{muted ? 'صامت' : 'الصوت'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onInteraction();
            onOpenSettings();
          }}
          aria-label="إعدادات الشاشة الثابتة"
          title="الإعدادات (S)"
          className={ICON_BUTTON_CLS}
        >
          <SlidersHorizontal size={16} strokeWidth={1.45} aria-hidden="true" />
          <span className="hidden sm:inline">الإعدادات</span>
        </button>

        <span
          aria-hidden="true"
          className="w-px h-5 bg-[var(--midad-hairline-strong)] mx-0.5"
        />

        <button
          type="button"
          onClick={onExit}
          aria-label="خروج من وضع الشاشة الثابتة"
          title="خروج"
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] min-w-[44px] px-3 rounded-full text-xs font-medium text-accent hover:bg-accent-soft transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[var(--midad-accent)] focus-visible:outline-offset-2"
        >
          <LogOut size={15} strokeWidth={1.45} aria-hidden="true" />
          <span>خروج</span>
        </button>
      </div>
    </nav>
  );
};
