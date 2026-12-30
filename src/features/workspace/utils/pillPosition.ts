export interface RectLike {
  top: number;
  bottom: number;
  left: number;
  right: number;
  width: number;
  height: number;
}

export interface PillPositionInput {
  anchorRect: RectLike;
  viewportWidth: number;
  viewportHeight: number;
  headerHeight: number;
  bottomStackHeight: number;
  pillWidth: number;
  pillHeight: number;
  screenPadding?: number;
  gap?: number;
  railInsetRight?: number;
}

export interface PillPositionResult {
  top: number;
  left: number;
  maxWidth: number;
  placement: 'above' | 'below';
}

/**
 * Pure collision-proof coordinate calculator for the Floating Contextual Ayah Pill:
 * - Opens ABOVE the ayah if the ayah sits in the lower 45% of the visible safe area;
 *   otherwise opens BELOW it.
 * - Clamps horizontally within `screenPadding` (12px) on both edges and avoids the RTL desktop rail.
 * - Clamps vertically strictly inside the safe area between header and bottom stack.
 */
export function computeFloatingPillPosition(input: PillPositionInput): PillPositionResult {
  const {
    anchorRect,
    viewportWidth,
    viewportHeight,
    headerHeight,
    bottomStackHeight,
    pillWidth,
    pillHeight,
    screenPadding = 12,
    gap = 10,
    railInsetRight = 0,
  } = input;

  const safeTop = Math.max(screenPadding, headerHeight + 8);
  const safeBottom = Math.max(safeTop + pillHeight + 16, viewportHeight - bottomStackHeight - 10);
  const safeHeight = safeBottom - safeTop;

  const anchorMidY = anchorRect.top + anchorRect.height / 2;
  const thresholdY = safeTop + safeHeight * 0.55; // lower 45% opens ABOVE
  const placement: 'above' | 'below' = anchorMidY >= thresholdY ? 'above' : 'below';

  let rawTop =
    placement === 'above'
      ? anchorRect.top - pillHeight - gap
      : anchorRect.bottom + gap;

  const maxTop = Math.max(safeTop, safeBottom - pillHeight);
  rawTop = Math.min(Math.max(rawTop, safeTop), maxTop);

  const usableRightEdge = Math.max(screenPadding + 120, viewportWidth - railInsetRight - screenPadding);
  const maxWidth = Math.max(200, usableRightEdge - screenPadding);
  const effectivePillWidth = Math.min(pillWidth, maxWidth);

  const anchorCenterX = anchorRect.left + anchorRect.width / 2;
  let rawLeft = anchorCenterX - effectivePillWidth / 2;
  const maxLeft = Math.max(screenPadding, usableRightEdge - effectivePillWidth);
  rawLeft = Math.min(Math.max(rawLeft, screenPadding), maxLeft);

  return {
    top: Math.round(rawTop),
    left: Math.round(rawLeft),
    maxWidth: Math.round(maxWidth),
    placement,
  };
}
