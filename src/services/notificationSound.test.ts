import {describe, it} from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_NOTIFICATION_SOUND_PRESET,
  DEFAULT_NOTIFICATION_SOUND_VOLUME,
  clampNotificationSoundVolume,
  normalizeNotificationSoundPreset,
  shouldPlayNotificationSound,
} from './notificationSound';

describe('notificationSound', () => {
  it('defaults to calm soft_chime at 35% volume', () => {
    assert.equal(DEFAULT_NOTIFICATION_SOUND_PRESET, 'soft_chime');
    assert.equal(DEFAULT_NOTIFICATION_SOUND_VOLUME, 0.35);
  });

  it('validates preset ids safely', () => {
    assert.equal(normalizeNotificationSoundPreset('soft_chime'), 'soft_chime');
    assert.equal(normalizeNotificationSoundPreset('gentle_pair'), 'gentle_pair');
    assert.equal(normalizeNotificationSoundPreset('silent'), 'silent');
    assert.equal(normalizeNotificationSoundPreset('unknown'), 'soft_chime');
  });

  it('clamps volume strictly to 10%–100%', () => {
    assert.equal(clampNotificationSoundVolume(0.01), 0.1);
    assert.equal(clampNotificationSoundVolume(0.65), 0.65);
    assert.equal(clampNotificationSoundVolume(1.5), 1.0);
    assert.equal(clampNotificationSoundVolume(NaN), 0.35);
  });

  it('suppresses playback when silent OR during Quiet Hours', () => {
    assert.equal(shouldPlayNotificationSound('soft_chime', false), true);
    assert.equal(shouldPlayNotificationSound('gentle_pair', false), true);
    assert.equal(shouldPlayNotificationSound('silent', false), false);
    assert.equal(shouldPlayNotificationSound('soft_chime', true), false);
    assert.equal(shouldPlayNotificationSound('gentle_pair', true), false);
  });
});
