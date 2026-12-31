import React, {useEffect, useRef, useState} from 'react';
import {
  Bookmark,
  BookOpenText,
  Copy,
  Headphones,
  Layers,
  PenLine,
  Repeat,
  X,
} from 'lucide-react';
import {AnimatePresence, motion} from 'framer-motion';
import type {StudySheetTab} from '../../../store/useMidadStore';
import {formatAyahRangeCode} from '../utils/ayahSelection';
import {computeFloatingPillPosition} from '../utils/pillPosition';
import {RibbonPopover} from './RibbonPopover';

export interface AnchorRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

interface FloatingAyahDockProps {
  selectedKeys: string[];
  primaryAyah: {
    ayahKey: string;
    surahNumber: number;
    ayahNumber: number;
    pageNumber: number;
  } | null;
  anchorRect: AnchorRect | null;
  rangeMode: boolean;
  isPlayingRange: boolean;
  studySheetOpen?: boolean;
  hiddenForOverlay?: boolean;
  onListen: () => void;
  onOpenStudyTab: (tab: StudySheetTab) => void;
  onStartLoop: (loops: number) => void;
  onStopLoop: () => void;
  onToggleRangeMode: () => void;
  onOpenHifzSheet?: () => void;
  onOpenVoiceEcho?: () => void;
  onOpenShare: () => void;
  onDismiss: () => void;
}

/**
 * Compact Floating Contextual Pill Dock anchored smartly near the selected ayah/range
 * (always outside the ayah's vertical bounds so it never covers the Quranic text).
 */
export const FloatingAyahDock: React.FC<FloatingAyahDockProps> = ({
  selectedKeys,
  primaryAyah,
  anchorRect,
  rangeMode,
  isPlayingRange,
  studySheetOpen = false,
  hiddenForOverlay = false,
  onListen,
  onOpenStudyTab,
  onStartLoop,
  onStopLoop,
  onToggleRangeMode,
  onOpenHifzSheet,
  onOpenVoiceEcho,
  onOpenShare,
  onDismiss,
}) => {
  const [subMenu, setSubMenu] = useState<'none' | 'loop' | 'ribbon'>('none');
  const [toast, setToast] = useState<string | null>(null);
  const [, setLayoutTick] = useState(0);
  const [measuredPill, setMeasuredPill] = useState<{width: number; height: number}>({
    width: 340,
    height: 52,
  });
  const dockRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSubMenu('none');
  }, [primaryAyah?.ayahKey]);

  // Recompute clamped pill coords whenever viewport resizes, page scrolls, or --bottom-stack-h / --header-h updates
  useEffect(() => {
    if (typeof window === 'undefined') return;
    let raf = 0;
    const bump = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        setLayoutTick((t) => t + 1);
      });
    };
    window.addEventListener('resize', bump, {passive: true});
    window.addEventListener('scroll', bump, {passive: true});
    let mo: MutationObserver | null = null;
    if (typeof MutationObserver !== 'undefined') {
      mo = new MutationObserver(bump);
      mo.observe(document.documentElement, {attributes: true, attributeFilter: ['style']});
    }
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', bump);
      window.removeEventListener('scroll', bump);
      mo?.disconnect();
    };
  }, []);

  useEffect(() => {
    const el = dockRef.current;
    if (!el) return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setMeasuredPill({width: Math.round(r.width), height: Math.round(r.height)});
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, [primaryAyah?.ayahKey, subMenu]);

  // Hide automatically whenever the Tafsir / Study Sheet, any overlay, or no ayah is active
  if (!primaryAyah || selectedKeys.length === 0 || studySheetOpen || hiddenForOverlay) return null;

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  };

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 844;
  const rootStyles =
    typeof window !== 'undefined' ? getComputedStyle(document.documentElement) : null;
  const headerH = rootStyles ? parseFloat(rootStyles.getPropertyValue('--header-h')) || 0 : 0;
  const bottomStackH = rootStyles
    ? parseFloat(rootStyles.getPropertyValue('--bottom-stack-h')) || (vw < 768 ? 64 : 0)
    : vw < 768
      ? 64
      : 0;
  const railEl =
    typeof document !== 'undefined'
      ? document.querySelector<HTMLElement>('aside[aria-label="شريط التنقل الجانبي"]')
      : null;
  const railInsetRight = vw >= 768 && railEl ? Math.round(railEl.getBoundingClientRect().width) : 0;

  const liveEl =
    typeof document !== 'undefined' && primaryAyah
      ? document.querySelector<HTMLElement>(`[data-ayah-key="${primaryAyah.ayahKey}"]`)
      : null;
  const liveRect = liveEl ? liveEl.getBoundingClientRect() : null;
  const fallbackAnchor: AnchorRect =
    liveRect && liveRect.height > 0
      ? {
          top: liveRect.top,
          bottom: liveRect.bottom,
          left: liveRect.left,
          right: liveRect.right,
          width: liveRect.width,
          height: liveRect.height,
        }
      : (anchorRect ?? {
          top: Math.round(vh * 0.55),
          bottom: Math.round(vh * 0.62),
          left: 24,
          right: vw - railInsetRight - 24,
          width: Math.max(120, vw - railInsetRight - 48),
          height: 48,
        });

  const pos = computeFloatingPillPosition({
    anchorRect: fallbackAnchor,
    viewportWidth: vw,
    viewportHeight: vh,
    headerHeight: headerH,
    bottomStackHeight: bottomStackH,
    pillWidth: measuredPill.width,
    pillHeight: measuredPill.height,
    screenPadding: 12,
    gap: 10,
    railInsetRight,
  });

  const rangeLabel = formatAyahRangeCode(selectedKeys);

  return (
    <AnimatePresence>
      <div
        key="floating-ayah-dock-wrap"
        style={{
          top: `${pos.top}px`,
          left: `${pos.left}px`,
          maxWidth: `${pos.maxWidth}px`,
        }}
        className="fixed z-layer-ayah-pill pointer-events-none"
      >
        <motion.div
          ref={dockRef}
          role="toolbar"
          aria-label="أدوات الآية المحددة"
          initial={{opacity: 0, y: pos.placement === 'above' ? 6 : -6}}
          animate={{opacity: 1, y: 0}}
          exit={{opacity: 0, y: pos.placement === 'above' ? 6 : -6}}
          transition={{duration: 0.16, ease: [0.16, 1, 0.3, 1]}}
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-auto flex flex-col items-center gap-2 max-w-full"
        >
        {/* Contextual feedback whisper */}
        {toast && (
          <div
            role="status"
            className="px-3 py-1 rounded-full bg-sheet border border-hairline text-[11px] text-accent shadow-md"
          >
            {toast}
          </div>
        )}

        {/* Sub-popovers (Ribbon Picker / Loop & Echo) */}
        {subMenu === 'ribbon' && (
          <RibbonPopover
            ayahKey={primaryAyah.ayahKey}
            surahNumber={primaryAyah.surahNumber}
            ayahNumber={primaryAyah.ayahNumber}
            pageNumber={primaryAyah.pageNumber}
            onClose={() => setSubMenu('none')}
            onFeedback={showToast}
          />
        )}

        {subMenu === 'loop' && (
          <div
            role="dialog"
            aria-label="حفظ وتكرار"
            className="w-64 rounded-lg bg-sheet border border-hairline-strong shadow-xl p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-medium text-ink">
                تكرار الحفظ{' '}
                <span dir="ltr" className="bidi-ltr font-mono-tabular text-accent">
                  ({rangeLabel})
                </span>
              </span>
              <button
                type="button"
                onClick={() => setSubMenu('none')}
                aria-label="إغلاق"
                className="w-6 h-6 flex items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer"
              >
                <X size={13} strokeWidth={1.5} />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  [3, '٣×'],
                  [5, '٥×'],
                  [7, '٧×'],
                  [0, '∞'],
                ] as const
              ).map(([count, label]) => (
                <button
                  key={count}
                  type="button"
                  onClick={() => {
                    onStartLoop(count);
                    setSubMenu('none');
                    showToast(count === 0 ? 'بدأ التكرار المستمر' : `بدأ التكرار (${label})`);
                  }}
                  className="min-h-[38px] rounded-md border border-hairline bg-canvas hover:bg-accent-soft hover:text-accent hover:border-[var(--midad-accent)] text-xs font-medium text-ink transition-colors cursor-pointer"
                >
                  {label}
                </button>
              ))}
            </div>
            {onOpenHifzSheet && (
              <button
                type="button"
                onClick={() => {
                  setSubMenu('none');
                  onOpenHifzSheet();
                }}
                className="w-full min-h-[36px] text-xs rounded-md border border-[var(--midad-accent)]/40 text-accent hover:bg-accent-soft cursor-pointer transition-colors"
              >
                إعدادات الربط والترديد والإخفاء...
              </button>
            )}
            {onOpenVoiceEcho && (
              <button
                type="button"
                onClick={() => {
                  setSubMenu('none');
                  onOpenVoiceEcho();
                }}
                className="w-full min-h-[38px] text-xs rounded-md border border-hairline bg-canvas text-ink hover:border-[var(--midad-accent)]/50 hover:text-accent cursor-pointer transition-colors"
              >
                التلقين الصوتي من هذه الآية
              </button>
            )}
            {isPlayingRange && (
              <button
                type="button"
                onClick={() => {
                  onStopLoop();
                  setSubMenu('none');
                }}
                className="w-full min-h-[36px] text-xs rounded-md border border-hairline text-ink-muted hover:text-ink cursor-pointer"
              >
                إيقاف حلقة التكرار
              </button>
            )}
          </div>
        )}

        {/* Main refined pill dock */}
        <div className="flex items-center gap-0.5 px-1.5 py-1 rounded-full bg-sheet border border-[var(--midad-accent)]/35 shadow-[0_12px_32px_rgba(0,0,0,0.48)] overflow-x-auto max-w-full">
          <span
            dir="ltr"
            className="bidi-ltr font-mono-tabular text-[11px] text-accent px-2 shrink-0 hidden sm:inline"
          >
            {rangeLabel}
          </span>
          <span aria-hidden="true" className="h-4 w-px bg-[var(--midad-hairline)] hidden sm:inline" />

          <DockAction
            label="استماع"
            Icon={Headphones}
            onClick={() => onListen()}
          />
          <DockAction
            label="التفسير"
            Icon={BookOpenText}
            onClick={() => onOpenStudyTab('tafsir')}
          />
          <DockAction
            label="تكرار"
            Icon={Repeat}
            active={subMenu === 'loop' || isPlayingRange}
            onClick={() => setSubMenu((m) => (m === 'loop' ? 'none' : 'loop'))}
          />
          <DockAction
            label="فاصل"
            Icon={Bookmark}
            active={subMenu === 'ribbon'}
            onClick={() => setSubMenu((m) => (m === 'ribbon' ? 'none' : 'ribbon'))}
          />
          <DockAction
            label="ملاحظة"
            Icon={PenLine}
            onClick={() => onOpenStudyTab('notes')}
          />
          <DockAction
            label="نسخ / كارت"
            Icon={Copy}
            onClick={() => onOpenShare()}
          />

          <span aria-hidden="true" className="h-4 w-px bg-[var(--midad-hairline)]" />

          <DockAction
            label={rangeMode ? 'إنهاء النطاق' : 'نطاق'}
            Icon={Layers}
            active={rangeMode}
            onClick={onToggleRangeMode}
          />

          <button
            type="button"
            onClick={onDismiss}
            aria-label="إلغاء تحديد الآية"
            className="w-9 h-11 flex items-center justify-center rounded-full text-ink-muted hover:text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer shrink-0"
          >
            <X size={13} strokeWidth={1.5} />
          </button>
        </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

interface DockActionProps {
  label: string;
  Icon: React.FC<{size?: number; strokeWidth?: number; className?: string}>;
  active?: boolean;
  onClick: () => void;
}

const DockAction: React.FC<DockActionProps> = ({label, Icon, active, onClick}) => (
  <button
    type="button"
    onClick={onClick}
    title={label}
    aria-label={label}
    className={`inline-flex items-center gap-1 px-2.5 min-h-[44px] rounded-full text-[11px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
      active
        ? 'bg-accent-soft text-accent font-medium'
        : 'text-ink-secondary hover:text-ink hover:bg-[var(--midad-hover)]'
    }`}
  >
    <Icon size={14} strokeWidth={1.45} />
    <span className="hidden md:inline">{label}</span>
  </button>
);
