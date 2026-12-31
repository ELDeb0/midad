/**
 * Offline Web Audio Notification Sound Engine for Midad.
 *
 * Pure sine-harmonic synthesis (zero external MP3 files, zero network requests):
 * - Smooth 20ms linear fade-in & 450–700ms exponential decay (zero clicks/pops).
 * - Safe AudioContext unlock on first user gesture; zero console errors if blocked.
 * - Presets:
 *    - `soft_chime` (`نغمة هادئة`) — default
 *    - `gentle_pair` (`نبضة لطيفة`)
 *    - `silent` (`صامت`)
 */

export type NotificationSoundPreset = 'soft_chime' | 'gentle_pair' | 'silent';

export const DEFAULT_NOTIFICATION_SOUND_PRESET: NotificationSoundPreset = 'soft_chime';
export const DEFAULT_NOTIFICATION_SOUND_VOLUME = 0.35;
export const MIN_NOTIFICATION_SOUND_VOLUME = 0.1;
export const MAX_NOTIFICATION_SOUND_VOLUME = 1.0;

export const NOTIFICATION_SOUND_PRESETS: ReadonlyArray<{
  id: NotificationSoundPreset;
  labelAr: string;
}> = [
  {id: 'soft_chime', labelAr: 'نغمة هادئة'},
  {id: 'gentle_pair', labelAr: 'نبضة لطيفة'},
  {id: 'silent', labelAr: 'صامت'},
];

export function normalizeNotificationSoundPreset(raw: unknown): NotificationSoundPreset {
  if (raw === 'soft_chime' || raw === 'gentle_pair' || raw === 'silent') {
    return raw;
  }
  return DEFAULT_NOTIFICATION_SOUND_PRESET;
}

export function clampNotificationSoundVolume(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return DEFAULT_NOTIFICATION_SOUND_VOLUME;
  return Math.max(
    MIN_NOTIFICATION_SOUND_VOLUME,
    Math.min(MAX_NOTIFICATION_SOUND_VOLUME, Math.round(num * 100) / 100)
  );
}

export function shouldPlayNotificationSound(
  preset: NotificationSoundPreset,
  quietHoursActive: boolean
): boolean {
  if (preset === 'silent') return false;
  if (quietHoursActive) return false;
  return true;
}

let sharedCtx: AudioContext | null = null;
let unlockRegistered = false;

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedCtx) {
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume().catch(() => {});
    }
    return sharedCtx;
  }
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = w.AudioContext || w.webkitAudioContext;
  if (!Ctor) return null;
  try {
    sharedCtx = new Ctor();
    return sharedCtx;
  } catch {
    return null;
  }
}

export function unlockNotificationAudio(): void {
  const ctx = getOrCreateAudioContext();
  if (ctx && ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
}

export function registerNotificationAudioUnlock(): void {
  if (typeof window === 'undefined' || unlockRegistered) return;
  unlockRegistered = true;
  const handler = () => {
    unlockNotificationAudio();
    window.removeEventListener('pointerdown', handler);
    window.removeEventListener('keydown', handler);
  };
  window.addEventListener('pointerdown', handler, {passive: true, once: true});
  window.addEventListener('keydown', handler, {passive: true, once: true});
}

function scheduleSineHarmonic(
  ctx: AudioContext,
  freqHz: number,
  startTime: number,
  decaySeconds: number,
  peakGain: number
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(freqHz, startTime);

  // Smooth 20ms fade-in prevents clicks; exponential decay feels calm & warm
  const safePeak = Math.max(0.0005, Math.min(0.22, peakGain));
  gain.gain.setValueAtTime(0.0001, startTime);
  gain.gain.linearRampToValueAtTime(safePeak, startTime + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.02 + decaySeconds);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(startTime);
  osc.stop(startTime + 0.04 + decaySeconds);
}

/**
 * Plays the selected offline notification chime safely.
 * Returns true if audio playback was scheduled, false if silent or unavailable.
 */
export function playNotificationSound(
  preset: NotificationSoundPreset = DEFAULT_NOTIFICATION_SOUND_PRESET,
  volume: number = DEFAULT_NOTIFICATION_SOUND_VOLUME,
  opts?: {quietHoursActive?: boolean}
): boolean {
  if (!shouldPlayNotificationSound(preset, Boolean(opts?.quietHoursActive))) {
    return false;
  }
  const ctx = getOrCreateAudioContext();
  if (!ctx) return false;

  try {
    const safeVol = clampNotificationSoundVolume(volume);
    const baseGain = 0.14 * safeVol;
    const now = ctx.currentTime + 0.01;

    if (preset === 'soft_chime') {
      // Warm single harmonic chime (528Hz fundamental + gentle 792Hz fifth overtone, 620ms decay)
      scheduleSineHarmonic(ctx, 528, now, 0.62, baseGain);
      scheduleSineHarmonic(ctx, 792, now, 0.48, baseGain * 0.25);
      return true;
    }

    if (preset === 'gentle_pair') {
      // Two calm spaced soft pulses (440Hz -> 554.37Hz), each 460ms decay
      scheduleSineHarmonic(ctx, 440, now, 0.46, baseGain * 0.9);
      scheduleSineHarmonic(ctx, 554.37, now + 0.19, 0.52, baseGain * 0.8);
      return true;
    }

    return false;
  } catch {
    return false;
  }
}
