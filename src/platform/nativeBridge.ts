import {copyUnicodeText} from '../utils/clipboard';

/**
 * Capacitor-ready platform abstraction layer.
 * Keeps browser-only APIs (Wake Lock, Cache API, MediaSession) decoupled
 * from UI components so Android/iOS native plugins can drop in seamlessly.
 */

export type PlatformRuntime = 'web' | 'capacitor-android' | 'capacitor-ios';

interface CapacitorGlobal {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
}

export function detectPlatform(): PlatformRuntime {
  const cap = (globalThis as {Capacitor?: CapacitorGlobal}).Capacitor;
  if (cap?.isNativePlatform?.()) {
    const p = cap.getPlatform?.();
    if (p === 'android') return 'capacitor-android';
    if (p === 'ios') return 'capacitor-ios';
  }
  return 'web';
}

class WakeLockBridge {
  private sentinel: WakeLockSentinel | null = null;

  async request(): Promise<boolean> {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
      return false;
    }
    try {
      this.sentinel = await navigator.wakeLock.request('screen');
      this.sentinel.addEventListener('release', () => {
        this.sentinel = null;
      });
      return true;
    } catch {
      return false;
    }
  }

  async release(): Promise<void> {
    if (!this.sentinel) return;
    try {
      await this.sentinel.release();
    } catch {
      // Ignore already released sentinel
    } finally {
      this.sentinel = null;
    }
  }
}

export const wakeLockBridge = new WakeLockBridge();

export function hasCacheApi(): boolean {
  return typeof globalThis.caches !== 'undefined';
}

export type AudioFocusEvent = 'pause' | 'resume' | 'duck' | 'unduck';

class AudioFocusBridge {
  subscribe(listener: (event: AudioFocusEvent) => void): () => void {
    if (typeof window === 'undefined') {
      return () => {};
    }
    const handleCustom = (ev: Event) => {
      const detail = (ev as CustomEvent<{action?: AudioFocusEvent}>).detail;
      if (
        detail?.action === 'pause' ||
        detail?.action === 'resume' ||
        detail?.action === 'duck' ||
        detail?.action === 'unduck'
      ) {
        listener(detail.action);
      }
    };
    window.addEventListener('midad:audio-focus', handleCustom as EventListener);
    return () => {
      window.removeEventListener('midad:audio-focus', handleCustom as EventListener);
    };
  }

  emit(action: AudioFocusEvent): void {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('midad:audio-focus', {detail: {action}}));
  }
}

export const audioFocusBridge = new AudioFocusBridge();

export async function estimateStorageUsage(): Promise<{
  usageBytes: number;
  quotaBytes: number;
} | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return null;
  }
  try {
    const estimate = await navigator.storage.estimate();
    return {
      usageBytes: estimate.usage ?? 0,
      quotaBytes: estimate.quota ?? 0,
    };
  } catch {
    return null;
  }
}

/**
 * Thin offline file/cache adapter.
 * Uses the Web Cache API today; swap internally for `@capacitor/filesystem` later
 * with zero changes to React components or audio/storage services.
 */
export const offlineCacheBridge = {
  hasApi(): boolean {
    return hasCacheApi();
  },

  async match(url: string): Promise<Response | undefined> {
    if (!hasCacheApi()) return undefined;
    try {
      return await globalThis.caches.match(url);
    } catch {
      return undefined;
    }
  },

  async put(cacheName: string, url: string, response: Response): Promise<boolean> {
    if (!hasCacheApi()) return false;
    try {
      const cache = await globalThis.caches.open(cacheName);
      await cache.put(url, response);
      return true;
    } catch {
      return false;
    }
  },

  async deleteEntry(cacheName: string, url: string): Promise<boolean> {
    if (!hasCacheApi()) return false;
    try {
      const cache = await globalThis.caches.open(cacheName);
      return await cache.delete(url);
    } catch {
      return false;
    }
  },

  async listCacheNames(): Promise<string[]> {
    if (!hasCacheApi()) return [];
    try {
      return await globalThis.caches.keys();
    } catch {
      return [];
    }
  },

  async deleteCache(cacheName: string): Promise<boolean> {
    if (!hasCacheApi()) return false;
    try {
      return await globalThis.caches.delete(cacheName);
    } catch {
      return false;
    }
  },
};

/**
 * Thin clipboard adapter.
 * Uses `navigator.clipboard` with hidden `<textarea>` fallback on web;
 * swap for `@capacitor/clipboard` later.
 */
export const clipboardBridge = {
  async copyText(text: string): Promise<boolean> {
    return copyUnicodeText(text);
  },
};

export interface SharePayload {
  title?: string;
  text?: string;
  url?: string;
  files?: File[];
}

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'unsupported';

/**
 * Thin share adapter.
 * Uses Web Share API (falling back cleanly to clipboard on unsupported/NotAllowedError) on web;
 * swap for `@capacitor/share` later without touching UI components.
 */
export const shareBridge = {
  async share(payload: SharePayload): Promise<ShareOutcome> {
    const clipboardFallbackText =
      payload.url && payload.text
        ? `${payload.text}\n${payload.url}`
        : payload.url || payload.text || '';
    try {
      if (
        payload.files &&
        payload.files.length > 0 &&
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function' &&
        navigator.canShare?.({files: payload.files})
      ) {
        await navigator.share({
          files: payload.files,
          title: payload.title,
          text: payload.text,
          ...(payload.url ? {url: payload.url} : {}),
        });
        return 'shared';
      }
      if (
        (!payload.files || payload.files.length === 0) &&
        typeof navigator !== 'undefined' &&
        typeof navigator.share === 'function'
      ) {
        await navigator.share({
          title: payload.title,
          text: payload.text,
          ...(payload.url ? {url: payload.url} : {}),
        });
        return 'shared';
      }
      if (clipboardFallbackText) {
        const copied = await clipboardBridge.copyText(clipboardFallbackText);
        return copied ? 'copied' : 'unsupported';
      }
      return 'unsupported';
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'AbortError') return 'cancelled';
      if (clipboardFallbackText) {
        const copied = await clipboardBridge.copyText(clipboardFallbackText);
        return copied ? 'copied' : 'unsupported';
      }
      return 'unsupported';
    }
  },
};

interface CapacitorAppPluginLike {
  addListener?: (
    event: 'backButton',
    listener: (info: {canGoBack: boolean}) => void
  ) => Promise<{remove: () => Promise<void> | void}> | {remove: () => Promise<void> | void};
}

/**
 * Thin navigation back-button adapter.
 * Handles browser `popstate` on web and Capacitor's native Android hardware `backButton`
 * listener when running inside a native shell.
 */
export const backButtonBridge = {
  subscribe(listener: () => void): () => void {
    if (typeof window === 'undefined') {
      return () => {};
    }
    const onPopState = () => listener();
    window.addEventListener('popstate', onPopState);

    let removed = false;
    let nativeHandle: {remove: () => Promise<void> | void} | null = null;
    const capApp = (
      globalThis as {Capacitor?: {Plugins?: {App?: CapacitorAppPluginLike}}}
    ).Capacitor?.Plugins?.App;

    if (capApp?.addListener) {
      const maybePromise = capApp.addListener('backButton', () => listener());
      if (maybePromise && typeof (maybePromise as Promise<unknown>).then === 'function') {
        void (maybePromise as Promise<{remove: () => Promise<void> | void}>).then((h) => {
          if (removed) void h.remove();
          else nativeHandle = h;
        });
      } else if (maybePromise) {
        nativeHandle = maybePromise as {remove: () => Promise<void> | void};
      }
    }

    return () => {
      removed = true;
      window.removeEventListener('popstate', onPopState);
      if (nativeHandle) {
        void nativeHandle.remove();
      }
    };
  },
};

