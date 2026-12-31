/**
 * Atomic, single-shot Service Worker Updater & Stale Chunk Recovery.
 *
 * Strictly guarantees:
 * 1) Never calls window.location.reload() synchronously after SKIP_WAITING.
 * 2) Uses a single-shot `isReloading` guard + `{ once: true }` controllerchange listener.
 * 3) Falls back after 2500ms if controllerchange stalls, clearing ONLY obsolete
 *    app-shell caches (NEVER IndexedDB, localStorage, bookmarks, notes, khatma,
 *    or user-downloaded Quran/Audio/Tafsir caches).
 * 4) Prevents reload loops on stale chunks via a 30s sessionStorage cooldown.
 */

export const UPDATE_QUERY_PARAM = 'v_upd';
export const CHUNK_RELOAD_COOLDOWN_KEY = 'midad:chunk-reload-ts';
export const CHUNK_RELOAD_COOLDOWN_MS = 30_000;
export const UPDATE_FALLBACK_TIMEOUT_MS = 2500;

let isReloading = false;

/**
 * Pure predicate identifying ONLY obsolete app-shell caches safe to purge on update recovery.
 * NEVER matches user-downloaded Quran, Tafsir, Audio, Translation, or Font caches.
 */
export function isAppShellCacheName(cacheName: string): boolean {
  const lower = cacheName.toLowerCase();
  // Hard protection for worship/content caches
  if (
    lower.includes('quran') ||
    lower.includes('tafsir') ||
    lower.includes('audio') ||
    lower.includes('translation') ||
    lower.includes('font') ||
    lower.includes('offline')
  ) {
    return false;
  }
  return (
    lower.includes('workbox-precache') ||
    lower.includes('midad-app-shell') ||
    lower.includes('midad-static-assets')
  );
}

/**
 * Pure helper detecting dynamic import / stale chunk failures across Chromium & Safari/Firefox.
 */
export function isChunkLoadError(err: unknown): boolean {
  const text =
    err instanceof Error
      ? `${err.name} ${err.message}`
      : typeof err === 'string'
        ? err
        : err && typeof err === 'object' && 'message' in err
          ? String((err as {message?: unknown}).message ?? '')
          : '';
  return (
    /ChunkLoadError/i.test(text) ||
    /Failed to fetch dynamically imported module/i.test(text) ||
    /Importing a module script failed/i.test(text) ||
    /error loading dynamically imported module/i.test(text) ||
    /Unable to preload CSS/i.test(text)
  );
}

/**
 * Appends a one-shot cache-busting query param while preserving pathname and hash.
 */
export function buildCleanUpdateUrl(currentHref: string, nowTs: number = Date.now()): string {
  try {
    const url = new URL(currentHref);
    url.searchParams.set(UPDATE_QUERY_PARAM, String(nowTs));
    return url.toString();
  } catch {
    return currentHref;
  }
}

/**
 * Removes `?v_upd=<ts>` cleanly on boot without triggering a navigation or reload.
 */
export function stripUpdateParamFromUrl(): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return;
  try {
    const url = new URL(window.location.href);
    if (!url.searchParams.has(UPDATE_QUERY_PARAM)) return;
    url.searchParams.delete(UPDATE_QUERY_PARAM);
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // Ignore restricted history contexts
  }
}

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function canAttemptChunkReload(
  storage?: StorageLike | null,
  nowTs: number = Date.now()
): boolean {
  if (!storage) return true;
  try {
    const raw = storage.getItem(CHUNK_RELOAD_COOLDOWN_KEY);
    if (!raw) return true;
    const prevTs = Number(raw);
    if (!Number.isFinite(prevTs)) return true;
    return nowTs - prevTs >= CHUNK_RELOAD_COOLDOWN_MS;
  } catch {
    return true;
  }
}

function recordChunkReloadAttempt(storage?: StorageLike | null, nowTs: number = Date.now()): void {
  if (!storage) return;
  try {
    storage.setItem(CHUNK_RELOAD_COOLDOWN_KEY, String(nowTs));
  } catch {
    // Ignore restricted storage contexts
  }
}

export async function clearObsoleteAppShellCaches(): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0;
  let deleted = 0;
  try {
    const names = await window.caches.keys();
    for (const name of names) {
      if (isAppShellCacheName(name)) {
        const ok = await window.caches.delete(name);
        if (ok) deleted += 1;
      }
    }
  } catch {
    // Ignore cache access failures
  }
  return deleted;
}

function executeForcedCleanReload(): void {
  if (typeof window === 'undefined') return;
  const target = buildCleanUpdateUrl(window.location.href);
  window.location.replace(target);
}

/**
 * Recovers from a missing/stale lazy JS chunk (e.g., right after deployment).
 * Returns true if a guarded reload was triggered, false if blocked by the 30s cooldown.
 */
export function recoverFromStaleChunk(forceIgnoreCooldown = false): boolean {
  if (typeof window === 'undefined') return false;
  if (isReloading) return true;

  const storage = (() => {
    try {
      return window.sessionStorage;
    } catch {
      return null;
    }
  })();

  if (!forceIgnoreCooldown && !canAttemptChunkReload(storage)) {
    return false;
  }

  isReloading = true;
  recordChunkReloadAttempt(storage);
  void clearObsoleteAppShellCaches().finally(() => {
    executeForcedCleanReload();
  });
  return true;
}

/**
 * Applies a waiting Service Worker update atomically without ever freezing on a black screen.
 */
export function applyServiceWorkerUpdate(waitingWorker: ServiceWorker | null): void {
  if (typeof window === 'undefined' || isReloading) return;
  isReloading = true;

  let finished = false;
  let fallbackTimer: number | null = null;

  const finishReload = () => {
    if (finished) return;
    finished = true;
    if (fallbackTimer !== null) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    executeForcedCleanReload();
  };

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', finishReload, {once: true});
  }

  // Safety fallback after 2500ms if controllerchange never fires (e.g., multi-tab or stuck SW)
  fallbackTimer = window.setTimeout(() => {
    void clearObsoleteAppShellCaches().finally(() => {
      finishReload();
    });
  }, UPDATE_FALLBACK_TIMEOUT_MS);

  try {
    if (waitingWorker) {
      waitingWorker.postMessage({type: 'SKIP_WAITING'});
    } else {
      void clearObsoleteAppShellCaches().finally(() => {
        finishReload();
      });
    }
  } catch {
    void clearObsoleteAppShellCaches().finally(() => {
      finishReload();
    });
  }
}

export function __resetSwUpdaterForTests(): void {
  isReloading = false;
}
