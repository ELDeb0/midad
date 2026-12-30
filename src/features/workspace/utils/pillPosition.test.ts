import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {computeFloatingPillPosition} from './pillPosition.ts';

describe('computeFloatingPillPosition', () => {
  it('opens BELOW when ayah sits near top header and stays clear of header', () => {
    const res = computeFloatingPillPosition({
      anchorRect: {top: 70, bottom: 110, left: 60, right: 320, width: 260, height: 40},
      viewportWidth: 390,
      viewportHeight: 844,
      headerHeight: 48,
      bottomStackHeight: 128,
      pillWidth: 330,
      pillHeight: 48,
    });
    assert.equal(res.placement, 'below');
    assert.ok(res.top >= 110, 'pill should sit below ayah');
    assert.ok(res.left >= 12 && res.left + 330 <= 390 - 12, 'pill clamped within 12px horizontally');
  });

  it('opens ABOVE when ayah sits in the lower 45% of visible safe area', () => {
    const res = computeFloatingPillPosition({
      anchorRect: {top: 560, bottom: 610, left: 40, right: 350, width: 310, height: 50},
      viewportWidth: 390,
      viewportHeight: 844,
      headerHeight: 48,
      bottomStackHeight: 128,
      pillWidth: 320,
      pillHeight: 48,
    });
    assert.equal(res.placement, 'above');
    assert.ok(res.top + 48 <= 560, 'pill should clear top of ayah');
    assert.ok(res.top >= 56, 'pill stays below header');
  });

  it('clamps horizontally inside narrow 360px screen and respects desktop RTL rail inset', () => {
    const mobile = computeFloatingPillPosition({
      anchorRect: {top: 200, bottom: 240, left: -20, right: 40, width: 60, height: 40},
      viewportWidth: 360,
      viewportHeight: 800,
      headerHeight: 48,
      bottomStackHeight: 64,
      pillWidth: 360,
      pillHeight: 48,
    });
    assert.equal(mobile.left, 12);
    assert.equal(mobile.maxWidth, 336);

    const desktop = computeFloatingPillPosition({
      anchorRect: {top: 300, bottom: 350, left: 1180, right: 1360, width: 180, height: 50},
      viewportWidth: 1440,
      viewportHeight: 900,
      headerHeight: 0,
      bottomStackHeight: 68,
      pillWidth: 420,
      pillHeight: 48,
      railInsetRight: 88,
    });
    assert.ok(desktop.left + 420 <= 1440 - 88 - 12, 'must stay clear of right RTL desktop rail');
  });
});
