/**
 * Pure GPU-composited page-turn math (zero DOM dependency).
 *
 * Supports two user-configurable swipe directions:
 * - `'right-for-next'` (DEFAULT):
 *   - Dragging RIGHT (`dx > 0`) turns forward to the NEXT page (`1 -> 2`), hinging on `left center`.
 *   - Dragging LEFT (`dx < 0`) returns to the PREVIOUS page (`2 -> 1`).
 * - `'left-for-next'` (classic printed Mushaf direction):
 *   - Dragging LEFT (`dx < 0`) turns forward to the NEXT page (`1 -> 2`), hinging on `right center`.
 *   - Dragging RIGHT (`dx > 0`) returns to the PREVIOUS page (`2 -> 1`).
 */

import type {SwipeDirection} from '../../../types';

export type TurnDirection = 'next' | 'prev';

export const ANGLE_LOCK_RATIO = 1.25;
export const ANGLE_LOCK_MIN_PX = 10;
export const TURN_DISTANCE_THRESHOLD = 0.28;
export const TURN_VELOCITY_THRESHOLD = 0.35; // px/ms
export const TURN_SETTLE_MS = 400;
export const REDUCED_MOTION_FADE_MS = 200;
export const TURN_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

/**
 * Directional angle lock preventing accidental page turns while tapping ayahs
 * or scrolling vertically. Returns true only when horizontal movement clearly dominates.
 */
export function shouldLockHorizontalDrag(dx: number, dy: number): boolean {
  const absX = Math.abs(dx);
  const absY = Math.abs(dy);
  return absX > ANGLE_LOCK_MIN_PX && absX > absY * ANGLE_LOCK_RATIO;
}

/**
 * Resolves intended turn direction from horizontal drag delta using the configured swipe mode.
 */
export function getTurnDirectionFromDelta(
  dx: number,
  swipeDirection: SwipeDirection = 'right-for-next'
): TurnDirection | null {
  if (dx === 0) return null;
  if (swipeDirection === 'right-for-next') {
    return dx > 0 ? 'next' : 'prev';
  }
  return dx < 0 ? 'next' : 'prev';
}

/**
 * Normalizes raw drag distance into clamped progress `p` in [0, 1].
 */
export function normalizeTurnProgress(dx: number, containerWidth: number): number {
  const safeWidth = Math.max(240, containerWidth);
  const raw = Math.abs(dx) / safeWidth;
  return Math.min(1, Math.max(0, raw));
}

/**
 * Determines whether a released drag should complete the page turn or spring back.
 */
export function shouldCommitPageTurn(
  progress: number,
  velocityPxPerMs: number,
  direction: TurnDirection,
  swipeDirection: SwipeDirection = 'right-for-next'
): boolean {
  if (progress >= TURN_DISTANCE_THRESHOLD) return true;
  if (swipeDirection === 'right-for-next') {
    if (direction === 'next' && velocityPxPerMs >= TURN_VELOCITY_THRESHOLD) return true;
    if (direction === 'prev' && velocityPxPerMs <= -TURN_VELOCITY_THRESHOLD) return true;
    return false;
  }
  if (direction === 'next' && velocityPxPerMs <= -TURN_VELOCITY_THRESHOLD) return true;
  if (direction === 'prev' && velocityPxPerMs >= TURN_VELOCITY_THRESHOLD) return true;
  return false;
}

/**
 * Computes GPU-only transform + pre-baked lighting overlay opacity values
 * synced directly to normalized turn progress `p` (`0 -> 1`).
 */
export function computeTurnFrameValues(
  progress: number,
  direction: TurnDirection,
  isSpread: boolean = false,
  swipeDirection: SwipeDirection = 'right-for-next'
): {
  /** Rotation in degrees for the turning sheet (refined subtle arc, never cartoonish). */
  rotateYDeg: number;
  /** Slight horizontal lift for tactile paper separation. */
  translateXPct: number;
  /** Ambient cast shadow softening over the revealed page underneath: `(1 - p) * 0.28`. */
  underlayShadowOpacity: number;
  /** Spine/crease curvature shadow sweeping across turning sheet. */
  spineCreaseOpacity: number;
  /** Crisp 1.5px warm paper-edge glint along turning seam. */
  edgeGlintOpacity: number;
  /** Transform origin hinge edge. */
  transformOrigin: 'right center' | 'left center';
} {
  const p = Math.min(1, Math.max(0, progress));
  const maxAngle = isSpread ? 112 : 84;
  const isRightForNext = swipeDirection === 'right-for-next';
  const hinge: 'right center' | 'left center' = isRightForNext ? 'left center' : 'right center';
  const dirSign = isRightForNext ? 1 : -1;

  if (direction === 'next') {
    return {
      rotateYDeg: -dirSign * p * maxAngle || 0,
      translateXPct: dirSign * p * 6 || 0,
      underlayShadowOpacity: (1 - p) * 0.28,
      spineCreaseOpacity: Math.sin(p * Math.PI) * 0.36,
      edgeGlintOpacity: Math.sin(p * Math.PI) * 0.65,
      transformOrigin: hinge,
    };
  }
  return {
    rotateYDeg: -dirSign * (1 - p) * maxAngle || 0,
    translateXPct: dirSign * (1 - p) * 6 || 0,
    underlayShadowOpacity: p * 0.28,
    spineCreaseOpacity: Math.sin((1 - p) * Math.PI) * 0.36,
    edgeGlintOpacity: Math.sin((1 - p) * Math.PI) * 0.65,
    transformOrigin: hinge,
  };
}
