import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeTurnFrameValues,
  getTurnDirectionFromDelta,
  normalizeTurnProgress,
  shouldCommitPageTurn,
  shouldLockHorizontalDrag,
} from './pageTurnMath.ts';

test('shouldLockHorizontalDrag rejects taps and vertical scrolls', () => {
  assert.equal(shouldLockHorizontalDrag(4, 0), false);
  assert.equal(shouldLockHorizontalDrag(14, 15), false);
  assert.equal(shouldLockHorizontalDrag(20, 12), true);
  assert.equal(shouldLockHorizontalDrag(-32, 6), true);
});

test('getTurnDirectionFromDelta defaults to right-for-next and supports left-for-next', () => {
  // Default: swipe RIGHT (dx > 0) = NEXT page (1 -> 2)
  assert.equal(getTurnDirectionFromDelta(40), 'next');
  assert.equal(getTurnDirectionFromDelta(-40), 'prev');
  assert.equal(getTurnDirectionFromDelta(0), null);

  // Classic printed Mushaf toggle: swipe LEFT (dx < 0) = NEXT page
  assert.equal(getTurnDirectionFromDelta(-40, 'left-for-next'), 'next');
  assert.equal(getTurnDirectionFromDelta(40, 'left-for-next'), 'prev');
});

test('normalizeTurnProgress clamps cleanly between 0 and 1', () => {
  assert.equal(normalizeTurnProgress(0, 400), 0);
  assert.equal(normalizeTurnProgress(100, 400), 0.25);
  assert.equal(normalizeTurnProgress(-800, 400), 1);
});

test('shouldCommitPageTurn commits on >28% distance or matching flick velocity', () => {
  // Default right-for-next
  assert.equal(shouldCommitPageTurn(0.29, 0, 'next'), true);
  assert.equal(shouldCommitPageTurn(0.12, 0.5, 'next'), true);
  assert.equal(shouldCommitPageTurn(0.12, -0.5, 'prev'), true);
  assert.equal(shouldCommitPageTurn(0.12, 0.1, 'next'), false);

  // Classic left-for-next
  assert.equal(shouldCommitPageTurn(0.12, -0.5, 'next', 'left-for-next'), true);
  assert.equal(shouldCommitPageTurn(0.12, 0.5, 'prev', 'left-for-next'), true);
});

test('computeTurnFrameValues syncs hinge edge and arc with swipeDirection', () => {
  const defaultMid = computeTurnFrameValues(0.5, 'next');
  assert.equal(defaultMid.transformOrigin, 'left center');
  assert.ok(defaultMid.translateXPct > 0);
  assert.ok(defaultMid.edgeGlintOpacity > 0.5);

  const classicMid = computeTurnFrameValues(0.5, 'next', false, 'left-for-next');
  assert.equal(classicMid.transformOrigin, 'right center');
  assert.ok(classicMid.translateXPct < 0);

  const start = computeTurnFrameValues(0, 'next');
  const end = computeTurnFrameValues(1, 'next');
  assert.equal(start.rotateYDeg, 0);
  assert.ok(Math.abs(start.underlayShadowOpacity - 0.28) < 0.001);
  assert.equal(end.underlayShadowOpacity, 0);
});
