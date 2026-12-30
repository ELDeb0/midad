import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import type {SwipeDirection} from '../../../types';
import {
  REDUCED_MOTION_FADE_MS,
  TURN_EASING,
  TURN_SETTLE_MS,
  computeTurnFrameValues,
  getTurnDirectionFromDelta,
  normalizeTurnProgress,
  shouldCommitPageTurn,
  shouldLockHorizontalDrag,
  type TurnDirection,
} from '../utils/pageTurnMath';

export interface MushafPageTurnDeckHandle {
  turnTo: (direction: TurnDirection, options?: {animated?: boolean}) => void;
  cancelActiveTurn: () => void;
}

interface MushafPageTurnDeckProps {
  currentKey: string;
  canGoNext: boolean;
  canGoPrev: boolean;
  isSpread?: boolean;
  swipeDirection?: SwipeDirection;
  disabled?: boolean;
  renderCurrent: () => React.ReactNode;
  renderNext: () => React.ReactNode | null;
  renderPrev: () => React.ReactNode | null;
  onCommitNext: () => void;
  onCommitPrev: () => void;
  onDragStateChange?: (dragging: boolean) => void;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Silky 60fps GPU-Composited Physical Cotton-Paper Page-Turn Engine:
 * - Zero third-party flipbook libraries
 * - Windowed 3-page mount: strictly `[prev, current, next]`
 * - Animates ONLY `transform` (`translate3d`, `rotateY`) and `opacity`
 * - Synchronizes 3D hinge, crease shadow, cast shadow, and glint seam with `swipeDirection`
 */
export const MushafPageTurnDeck = forwardRef<MushafPageTurnDeckHandle, MushafPageTurnDeckProps>(
  (
    {
      currentKey,
      canGoNext,
      canGoPrev,
      isSpread = false,
      swipeDirection = 'right-for-next',
      disabled = false,
      renderCurrent,
      renderNext,
      renderPrev,
      onCommitNext,
      onCommitPrev,
      onDragStateChange,
    },
    ref
  ) => {
    const stageRef = useRef<HTMLDivElement>(null);
    const activeSheetRef = useRef<HTMLDivElement>(null);
    const prevSheetRef = useRef<HTMLDivElement>(null);
    const nextSheetRef = useRef<HTMLDivElement>(null);
    const underlayShadowRef = useRef<HTMLDivElement>(null);
    const spineCreaseRef = useRef<HTMLDivElement>(null);
    const edgeGlintRef = useRef<HTMLDivElement>(null);

    const [activeDir, setActiveDir] = useState<TurnDirection | null>(null);
    const activeDirRef = useRef<TurnDirection | null>(null);
    const isAnimatingRef = useRef(false);
    const settleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const rafRef = useRef<number | null>(null);

    const pointerRef = useRef<{
      id: number;
      startX: number;
      startY: number;
      lastX: number;
      lastTime: number;
      velocityX: number;
      locked: boolean;
      width: number;
      dir: TurnDirection | null;
      latestDx: number;
    } | null>(null);

    const onCommitNextRef = useRef(onCommitNext);
    const onCommitPrevRef = useRef(onCommitPrev);
    const onDragStateChangeRef = useRef(onDragStateChange);
    const swipeDirRef = useRef<SwipeDirection>(swipeDirection);
    onCommitNextRef.current = onCommitNext;
    onCommitPrevRef.current = onCommitPrev;
    onDragStateChangeRef.current = onDragStateChange;
    swipeDirRef.current = swipeDirection;

    const isRightForNext = swipeDirection === 'right-for-next';
    const defaultHinge = isRightForNext ? 'left center' : 'right center';

    const resetOverlayStyles = useCallback(() => {
      const sheet = activeSheetRef.current;
      const prevEl = prevSheetRef.current;
      const nextEl = nextSheetRef.current;
      const under = underlayShadowRef.current;
      const crease = spineCreaseRef.current;
      const glint = edgeGlintRef.current;
      const hinge = swipeDirRef.current === 'right-for-next' ? 'left center' : 'right center';

      if (sheet) {
        sheet.style.transition = '';
        sheet.style.transform = '';
        sheet.style.opacity = '1';
        sheet.style.transformOrigin = hinge;
        sheet.style.removeProperty('will-change');
      }
      if (prevEl) {
        prevEl.style.transition = '';
        prevEl.style.transform = '';
        prevEl.style.opacity = '0';
        prevEl.style.transformOrigin = hinge;
        prevEl.style.removeProperty('will-change');
      }
      if (nextEl) {
        nextEl.style.transition = '';
        nextEl.style.transform = '';
        nextEl.style.opacity = '0';
        nextEl.style.removeProperty('will-change');
      }
      if (under) {
        under.style.transition = '';
        under.style.opacity = '0';
        under.style.removeProperty('will-change');
      }
      if (crease) {
        crease.style.transition = '';
        crease.style.opacity = '0';
        crease.style.transform = '';
        crease.style.removeProperty('will-change');
      }
      if (glint) {
        glint.style.transition = '';
        glint.style.opacity = '0';
        glint.style.transform = '';
        glint.style.removeProperty('will-change');
      }
    }, []);

    const cancelActiveTurn = useCallback(() => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (settleTimerRef.current !== null) {
        clearTimeout(settleTimerRef.current);
        settleTimerRef.current = null;
      }
      isAnimatingRef.current = false;
      activeDirRef.current = null;
      pointerRef.current = null;
      setActiveDir(null);
      resetOverlayStyles();
      onDragStateChangeRef.current?.(false);
    }, [resetOverlayStyles]);

    useEffect(() => {
      cancelActiveTurn();
    }, [currentKey, cancelActiveTurn]);

    useEffect(() => {
      return () => {
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        if (settleTimerRef.current !== null) clearTimeout(settleTimerRef.current);
      };
    }, []);

    const applyFrameStyles = useCallback(
      (dir: TurnDirection, progress: number) => {
        const reduced = prefersReducedMotion();
        const mode = swipeDirRef.current;
        const dirSign = mode === 'right-for-next' ? 1 : -1;
        const frame = computeTurnFrameValues(progress, dir, isSpread, mode);
        const sheet = activeSheetRef.current;
        const prevEl = prevSheetRef.current;
        const nextEl = nextSheetRef.current;
        const under = underlayShadowRef.current;
        const crease = spineCreaseRef.current;
        const glint = edgeGlintRef.current;

        if (reduced) {
          if (dir === 'next' && sheet && nextEl) {
            nextEl.style.opacity = '1';
            sheet.style.opacity = String(1 - progress);
          } else if (dir === 'prev' && prevEl) {
            prevEl.style.opacity = String(progress);
          }
          return;
        }

        if (dir === 'next') {
          if (nextEl) {
            nextEl.style.willChange = 'transform, opacity';
            nextEl.style.opacity = '1';
            nextEl.style.transform = `translate3d(${-dirSign * (1 - progress) * 2}%, 0, 0) scale(${
              0.985 + progress * 0.015
            })`;
          }
          if (prevEl) {
            prevEl.style.opacity = '0';
          }
          if (sheet) {
            sheet.style.willChange = 'transform, opacity';
            sheet.style.transformOrigin = frame.transformOrigin;
            sheet.style.transform = `translate3d(${frame.translateXPct}%, 0, 0) rotateY(${frame.rotateYDeg}deg)`;
            sheet.style.opacity = String(Math.max(0.18, 1 - progress * 0.65));
          }
        } else {
          if (prevEl) {
            prevEl.style.willChange = 'transform, opacity';
            prevEl.style.opacity = String(Math.max(0.2, 0.35 + progress * 0.65));
            prevEl.style.transformOrigin = frame.transformOrigin;
            prevEl.style.transform = `translate3d(${frame.translateXPct}%, 0, 0) rotateY(${frame.rotateYDeg}deg)`;
          }
          if (nextEl) {
            nextEl.style.opacity = '0';
          }
          if (sheet) {
            sheet.style.willChange = 'transform, opacity';
            sheet.style.transform = `translate3d(${dirSign * progress * 1.5}%, 0, 0) scale(${
              1 - progress * 0.015
            })`;
            sheet.style.opacity = String(1 - progress * 0.14);
          }
        }

        if (under) {
          under.style.willChange = 'opacity';
          under.style.opacity = String(frame.underlayShadowOpacity);
        }
        if (crease) {
          crease.style.willChange = 'transform, opacity';
          crease.style.opacity = String(frame.spineCreaseOpacity);
          crease.style.transform = `translate3d(${dirSign * progress * 28}%, 0, 0)`;
        }
        if (glint) {
          glint.style.willChange = 'transform, opacity';
          glint.style.opacity = String(frame.edgeGlintOpacity);
          glint.style.transform = `translate3d(${dirSign * progress * 100}%, 0, 0)`;
        }
      },
      [isSpread]
    );

    const animateSettle = useCallback(
      (dir: TurnDirection, commit: boolean, durationOverride?: number) => {
        const reduced = prefersReducedMotion();
        const duration = reduced ? REDUCED_MOTION_FADE_MS : durationOverride ?? TURN_SETTLE_MS;
        const transitionStr = reduced
          ? `opacity ${duration}ms ease-out`
          : `transform ${duration}ms ${TURN_EASING}, opacity ${duration}ms ${TURN_EASING}`;

        isAnimatingRef.current = true;
        activeDirRef.current = dir;
        setActiveDir(dir);

        const sheet = activeSheetRef.current;
        const prevEl = prevSheetRef.current;
        const nextEl = nextSheetRef.current;
        const under = underlayShadowRef.current;
        const crease = spineCreaseRef.current;
        const glint = edgeGlintRef.current;

        if (sheet) sheet.style.transition = transitionStr;
        if (prevEl) prevEl.style.transition = transitionStr;
        if (nextEl) nextEl.style.transition = transitionStr;
        if (under) under.style.transition = `opacity ${duration}ms ${TURN_EASING}`;
        if (crease) crease.style.transition = transitionStr;
        if (glint) glint.style.transition = transitionStr;

        applyFrameStyles(dir, commit ? 1 : 0);

        if (settleTimerRef.current !== null) clearTimeout(settleTimerRef.current);
        settleTimerRef.current = setTimeout(() => {
          settleTimerRef.current = null;
          isAnimatingRef.current = false;
          // Brief tick before clearing drag guard so pointer-end synthetic clicks never toggle Focus Mode
          window.setTimeout(() => {
            onDragStateChangeRef.current?.(false);
          }, 40);
          if (commit) {
            if (dir === 'next') onCommitNextRef.current();
            else onCommitPrevRef.current();
          } else {
            activeDirRef.current = null;
            setActiveDir(null);
            resetOverlayStyles();
          }
        }, duration);
      },
      [applyFrameStyles, resetOverlayStyles]
    );

    const turnTo = useCallback(
      (direction: TurnDirection, options?: {animated?: boolean}) => {
        if (direction === 'next' && !canGoNext) return;
        if (direction === 'prev' && !canGoPrev) return;

        if (isAnimatingRef.current || activeDirRef.current) {
          if (settleTimerRef.current !== null) {
            clearTimeout(settleTimerRef.current);
            settleTimerRef.current = null;
          }
          isAnimatingRef.current = false;
          activeDirRef.current = null;
          resetOverlayStyles();
          if (direction === 'next') onCommitNextRef.current();
          else onCommitPrevRef.current();
          return;
        }

        if (options?.animated === false) {
          if (direction === 'next') onCommitNextRef.current();
          else onCommitPrevRef.current();
          return;
        }

        activeDirRef.current = direction;
        setActiveDir(direction);
        applyFrameStyles(direction, 0);
        if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = null;
          animateSettle(direction, true);
        });
      },
      [canGoNext, canGoPrev, applyFrameStyles, animateSettle, resetOverlayStyles]
    );

    useImperativeHandle(
      ref,
      () => ({
        turnTo,
        cancelActiveTurn,
      }),
      [turnTo, cancelActiveTurn]
    );

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (disabled || e.button !== 0) return;
      if (isAnimatingRef.current) return;
      const width = stageRef.current?.getBoundingClientRect().width ?? 360;
      pointerRef.current = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastTime: performance.now(),
        velocityX: 0,
        locked: false,
        width,
        dir: null,
        latestDx: 0,
      };
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      const p = pointerRef.current;
      if (!p || p.id !== e.pointerId) return;

      const dx = e.clientX - p.startX;
      const dy = e.clientY - p.startY;
      const now = performance.now();
      const dt = Math.max(1, now - p.lastTime);
      p.velocityX = (e.clientX - p.lastX) / dt;
      p.lastX = e.clientX;
      p.lastTime = now;
      p.latestDx = dx;

      if (!p.locked) {
        if (!shouldLockHorizontalDrag(dx, dy)) return;
        const dir = getTurnDirectionFromDelta(dx, swipeDirRef.current);
        if (!dir) return;
        if (dir === 'next' && !canGoNext) {
          pointerRef.current = null;
          return;
        }
        if (dir === 'prev' && !canGoPrev) {
          pointerRef.current = null;
          return;
        }
        p.locked = true;
        p.dir = dir;
        activeDirRef.current = dir;
        setActiveDir(dir);
        onDragStateChangeRef.current?.(true);
      }

      if (!p.dir) return;
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const current = pointerRef.current;
        if (!current || !current.dir) return;
        const progress = normalizeTurnProgress(current.latestDx, current.width);
        applyFrameStyles(current.dir, progress);
      });
    };

    const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
      const p = pointerRef.current;
      if (!p || p.id !== e.pointerId) return;
      pointerRef.current = null;

      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }

      if (!p.locked || !p.dir) return;
      const progress = normalizeTurnProgress(p.latestDx, p.width);
      const commit = shouldCommitPageTurn(progress, p.velocityX, p.dir, swipeDirRef.current);
      animateSettle(p.dir, commit);
    };

    const showPrev = canGoPrev && activeDir === 'prev';
    const showNext = canGoNext && activeDir === 'next';

    const shadowGradientDir = isRightForNext ? 'to right' : 'to left';

    return (
      <div
        ref={stageRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        className="midad-page-turn-stage relative w-full touch-pan-y select-text"
      >
        {showNext && (
          <div
            ref={nextSheetRef}
            aria-hidden="true"
            className="absolute inset-0 z-0 pointer-events-none"
            style={{opacity: 0}}
          >
            {renderNext()}
          </div>
        )}

        {/* Pre-baked Ambient Cast Shadow layer synced to swipe hinge */}
        <div
          ref={underlayShadowRef}
          aria-hidden="true"
          className="absolute inset-0 z-[5] rounded-lg pointer-events-none"
          style={{
            opacity: 0,
            background: `linear-gradient(${shadowGradientDir}, rgba(0, 0, 0, 0.55) 0%, rgba(0, 0, 0, 0.16) 40%, rgba(0, 0, 0, 0) 100%)`,
          }}
        />

        {/* Active CURRENT page sheet */}
        <div
          ref={activeSheetRef}
          className="midad-sheet-backface relative z-10"
          style={{transformOrigin: defaultHinge}}
        >
          {renderCurrent()}

          {/* Pre-baked Spine/Crease Curvature Shadow synced to swipe hinge */}
          <div
            ref={spineCreaseRef}
            aria-hidden="true"
            className="absolute inset-0 rounded-lg pointer-events-none"
            style={{
              opacity: 0,
              background: `linear-gradient(${shadowGradientDir}, rgba(0, 0, 0, 0.34) 0%, rgba(255, 248, 232, 0.06) 14%, rgba(0, 0, 0, 0) 42%)`,
            }}
          />

          {/* Pre-baked Crisp 1.5px Warm Paper-Edge Glint along turning seam */}
          <div
            ref={edgeGlintRef}
            aria-hidden="true"
            className={`absolute inset-y-0 ${isRightForNext ? 'left-0' : 'right-0'} w-[1.5px] pointer-events-none`}
            style={{
              opacity: 0,
              background:
                'linear-gradient(to bottom, transparent 0%, rgba(237, 224, 194, 0.72) 22%, rgba(237, 224, 194, 0.9) 50%, rgba(237, 224, 194, 0.72) 78%, transparent 100%)',
            }}
          />
        </div>

        {showPrev && (
          <div
            ref={prevSheetRef}
            aria-hidden="true"
            className="midad-sheet-backface absolute inset-0 z-20 pointer-events-none"
            style={{opacity: 0, transformOrigin: defaultHinge}}
          >
            {renderPrev()}
          </div>
        )}
      </div>
    );
  }
);

MushafPageTurnDeck.displayName = 'MushafPageTurnDeck';
