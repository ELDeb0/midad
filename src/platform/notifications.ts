/**
 * Midad Notification Bridge (Web-first, Capacitor LocalNotifications ready).
 *
 * Strictly opt-in: this module NEVER calls requestPermission() automatically.
 * Permission is requested only inside explicit user-initiated actions.
 */

export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';

export interface LocalNotificationPayload {
  title: string;
  body: string;
  tag: string;
  url?: string;
  silent?: boolean;
}

export function getNotificationPermission(): NotificationPermissionState {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function requestNotificationPermissionExplicit(): Promise<NotificationPermissionState> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') return 'granted';
  try {
    const result = await Notification.requestPermission();
    return result;
  } catch {
    return 'denied';
  }
}

export async function showSystemNotification(
  payload: LocalNotificationPayload
): Promise<'sw' | 'window' | 'unavailable'> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unavailable';
  }
  if (Notification.permission !== 'granted') {
    return 'unavailable';
  }

  const options: NotificationOptions = {
    body: payload.body,
    tag: payload.tag,
    dir: 'rtl',
    lang: 'ar',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    silent: payload.silent ?? true,
    data: {url: payload.url ?? '/prayer'},
  };

  // Prefer Service Worker registration so click routing works reliably across tabs & mobile PWAs
  if ('serviceWorker' in navigator) {
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration && typeof registration.showNotification === 'function') {
        await registration.showNotification(payload.title, options);
        return 'sw';
      }
    } catch {
      // Fallback below
    }
  }

  try {
    const n = new Notification(payload.title, options);
    n.onclick = () => {
      try {
        window.focus();
        if (payload.url && window.location.pathname !== payload.url) {
          window.history.pushState(null, '', payload.url);
          window.dispatchEvent(new PopStateEvent('popstate'));
        }
        n.close();
      } catch {
        // Ignore navigation errors
      }
    };
    return 'window';
  } catch {
    return 'unavailable';
  }
}

/**
 * Plays a very soft, brief brass-bell harmonic chime using Web Audio API.
 * Only invoked when the user explicitly turns on soft chime AND page is foregrounded.
 */
export function playSoftChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as {webkitAudioContext?: typeof AudioContext}).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(528, now);
    osc.frequency.exponentialRampToValueAtTime(396, now + 0.9);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.06, now + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 1.2);
    osc.onended = () => {
      void ctx.close().catch(() => {});
    };
  } catch {
    // Ignore autoplay or Web Audio restrictions
  }
}
