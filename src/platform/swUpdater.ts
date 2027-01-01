/**
 * Atomic, single-shot Service Worker Updater & Stale Chunk Recovery.
 *
 * Strictly guarantees:
 * 1) Shows a pure-DOM framework-free overlay (`#midad-updating-overlay`) IMMEDIATELY
 *    before touching the Service Worker or reloading (never depends on React paints).
 * 2) Awaits an actual double-rAF + 160ms browser paint before posting SKIP_WAITING
 *    or initiating location.replace().
 * 3) Uses a single-shot `isReloading` guard + `{ once: true }` controllerchange listener
 *    + `sessionStorage` loop protection (`midad:updating_ts`).
 * 4) Falls back after 3000ms if controllerchange stalls, clearing ONLY obsolete
 *    app-shell caches (NEVER IndexedDB, localStorage, bookmarks, notes, khatma,
 *    or user-downloaded Quran/Audio/Tafsir caches) and unregistering only if stuck.
 * 5) After 8000ms on the old page (e.g. offline right as the user tapped Update),
 *    transitions the overlay calmly to an offline notice with a working close button.
 * 6) Prevents reload loops on stale chunks via a 30s sessionStorage cooldown.
 */

export const UPDATE_QUERY_PARAM = 'v_upd';
export const UPDATING_FLAG_KEY = 'midad:updating_ts';
export const UPDATING_OVERLAY_ID = 'midad-updating-overlay';
export const CHUNK_RELOAD_COOLDOWN_KEY = 'midad:chunk-reload-ts';
export const CHUNK_RELOAD_COOLDOWN_MS = 30_000;
export const UPDATE_FALLBACK_TIMEOUT_MS = 3000;
export const UPDATE_FAILURE_RECOVERY_MS = 8000;

let isReloading = false;
let recoveryTimerId: number | null = null;

interface ThemeBootPalette {
  bg: string;
  ink: string;
  muted: string;
  accent: string;
  btnBg: string;
  hairline: string;
}

const THEME_PALETTES: Readonly<Record<string, ThemeBootPalette>> = {
  night: {
    bg: '#111312',
    ink: '#EDE6D6',
    muted: '#9F9888',
    accent: '#C6A265',
    btnBg: '#231F17',
    hairline: 'rgba(237,230,214,0.14)',
  },
  parchment: {
    bg: '#F6F1E7',
    ink: '#1E1A16',
    muted: '#6D655B',
    accent: '#8F6B2F',
    btnBg: '#EBE2D0',
    hairline: 'rgba(30,26,22,0.14)',
  },
  dawn: {
    bg: '#EDE3D2',
    ink: '#2B2118',
    muted: '#6D5D4E',
    accent: '#8E622E',
    btnBg: '#E1D4BE',
    hairline: 'rgba(43,33,24,0.15)',
  },
  oled: {
    bg: '#060706',
    ink: '#EDE6D6',
    muted: '#8E887B',
    accent: '#C6A265',
    btnBg: '#191610',
    hairline: 'rgba(237,230,214,0.14)',
  },
};

function getActiveThemePalette(): ThemeBootPalette {
  if (typeof document !== 'undefined') {
    const rawAttr = document.documentElement.getAttribute('data-theme');
    if (rawAttr && rawAttr in THEME_PALETTES) {
      return THEME_PALETTES[rawAttr];
    }
  }
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem('midad-theme-pref');
      const normalized = raw === 'midnight' ? 'night' : raw === 'paper' ? 'parchment' : raw;
      if (normalized && normalized in THEME_PALETTES) {
        return THEME_PALETTES[normalized];
      }
    }
  } catch {
    // Ignore restricted localStorage
  }
  return THEME_PALETTES.night;
}

const MIDAD_INLINE_LOGO_SVG = (accent: string) =>
  `<svg width="50" height="50" viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" style="display:block;flex-shrink:0;">` +
  `<path d="M5 12V7.5C5 6.12 6.12 5 7.5 5H12" stroke="currentColor" stroke-width="1" stroke-linecap="round" opacity="0.22"/>` +
  `<path d="M35 12V7.5C35 6.12 33.88 5 32.5 5H28" stroke="currentColor" stroke-width="1" stroke-linecap="round" opacity="0.22"/>` +
  `<path d="M5 28V32.5C5 33.88 6.12 35 7.5 35H12" stroke="currentColor" stroke-width="1" stroke-linecap="round" opacity="0.22"/>` +
  `<path d="M35 28V32.5C35 33.88 33.88 35 32.5 35H28" stroke="currentColor" stroke-width="1" stroke-linecap="round" opacity="0.22"/>` +
  `<path d="M20 31.8C16.6 29.4 11.4 28.9 7.2 30.2V25.2C11.4 23.9 16.6 24.4 20 26.8C23.4 24.4 28.6 23.9 32.8 25.2V30.2C28.6 28.9 23.4 29.4 20 31.8Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/>` +
  `<path d="M20 26.8V31.8" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>` +
  `<path d="M20 11.2L24.2 19.6L20 26.4L15.8 19.6L20 11.2Z" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/>` +
  `<path d="M20 11.6V20.6" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/>` +
  `<circle cx="20" cy="6.8" r="1.9" fill="${accent}"/>` +
  `</svg>`;

function ensureUpdatingKeyframesStyle(): void {
  if (typeof document === 'undefined') return;
  const styleId = 'midad-updating-overlay-style';
  if (document.getElementById(styleId)) return;
  const styleEl = document.createElement('style');
  styleEl.id = styleId;
  styleEl.textContent =
    '@keyframes midadUpdateHairline{0%{transform:translateX(-110%);opacity:.45;}50%{opacity:1;}100%{transform:translateX(230%);opacity:.45;}}' +
    '@media (prefers-reduced-motion:reduce){#midad-updating-overlay .mu-bar{animation:none !important;transform:translateX(60%) !important;opacity:.85;}}';
  (document.head || document.documentElement).appendChild(styleEl);
}

/**
 * Removes the framework-free updating overlay cleanly and restores idle updater state.
 */
export function hideNativeUpdatingOverlay(): void {
  if (recoveryTimerId !== null && typeof window !== 'undefined') {
    window.clearTimeout(recoveryTimerId);
    recoveryTimerId = null;
  }
  if (typeof document !== 'undefined') {
    const existing = document.getElementById(UPDATING_OVERLAY_ID);
    if (existing && existing.parentNode) {
      existing.parentNode.removeChild(existing);
    }
  }
  isReloading = false;
}

/**
 * Pure-DOM synchronous full-screen overlay guaranteed to survive React unmounts,
 * chunk errors, and slow Service Worker handovers across all 4 themes.
 */
export function showNativeUpdatingOverlay(
  titleText = 'جاري تطبيق التحديث...',
  noteText = 'بياناتك وعلاماتك محفوظة'
): HTMLElement | null {
  if (typeof document === 'undefined' || !document.body) return null;

  ensureUpdatingKeyframesStyle();
  const palette = getActiveThemePalette();

  let overlay = document.getElementById(UPDATING_OVERLAY_ID);
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = UPDATING_OVERLAY_ID;
    overlay.setAttribute('dir', 'rtl');
    overlay.setAttribute('role', 'alertdialog');
    overlay.setAttribute('aria-live', 'assertive');
    overlay.setAttribute('aria-label', titleText);
    document.body.appendChild(overlay);
  }

  overlay.style.cssText =
    `position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;` +
    `align-items:center;justify-content:center;padding:24px;box-sizing:border-box;` +
    `gap:18px;text-align:center;background:${palette.bg};color:${palette.ink};` +
    `font-family:'IBM Plex Sans Arabic',system-ui,-apple-system,sans-serif;`;

  overlay.innerHTML =
    MIDAD_INLINE_LOGO_SVG(palette.accent) +
    `<p style="margin:0;font-family:'Amiri',Georgia,serif;font-size:26px;font-weight:600;line-height:1.45;color:${palette.ink};">مِداد</p>` +
    `<div style="position:relative;width:148px;height:2px;overflow:hidden;border-radius:999px;background:${palette.hairline};" aria-hidden="true">` +
    `<span class="mu-bar" style="position:absolute;inset-block:0;width:45%;border-radius:999px;background:${palette.accent};animation:midadUpdateHairline 1.45s ease-in-out infinite;"></span>` +
    `</div>` +
    `<p id="midad-updating-title" style="margin:0;font-size:15px;font-weight:500;line-height:1.6;color:${palette.ink};"></p>` +
    `<p id="midad-updating-note" style="margin:0;font-size:12px;line-height:1.7;color:${palette.muted};max-width:300px;"></p>` +
    `<div id="midad-updating-actions" style="display:none;margin-top:6px;"></div>`;

  const titleEl = document.getElementById('midad-updating-title');
  const noteEl = document.getElementById('midad-updating-note');
  if (titleEl) titleEl.textContent = titleText;
  if (noteEl) noteEl.textContent = noteText;

  return overlay;
}

function transitionOverlayToOfflineRecovery(): void {
  if (typeof document === 'undefined') return;
  const overlay = document.getElementById(UPDATING_OVERLAY_ID);
  if (!overlay) return;

  const palette = getActiveThemePalette();
  const titleEl = document.getElementById('midad-updating-title');
  const noteEl = document.getElementById('midad-updating-note');
  const actionsEl = document.getElementById('midad-updating-actions');
  const barEl = overlay.querySelector('.mu-bar') as HTMLElement | null;

  if (barEl) {
    barEl.style.animation = 'none';
    barEl.style.width = '100%';
    barEl.style.transform = 'none';
    barEl.style.opacity = '0.3';
  }
  if (titleEl) {
    titleEl.textContent = 'تعذّر إتمام التحديث الآن — تحقق من الاتصال';
  }
  if (noteEl) {
    noteEl.textContent = 'يمكنك متابعة القراءة فوراً دون إنترنت، وتبقى جميع بياناتك محفوظة بأمان.';
  }
  if (actionsEl) {
    actionsEl.style.display = 'flex';
    actionsEl.innerHTML =
      `<button id="midad-updating-close" type="button" style="min-height:48px;padding:0 26px;border-radius:12px;` +
      `border:1px solid ${palette.accent};background:${palette.btnBg};color:${palette.accent};` +
      `font-size:14px;font-weight:600;cursor:pointer;font-family:inherit;">العودة للتطبيق</button>`;
    const closeBtn = document.getElementById('midad-updating-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        try {
          window.sessionStorage.removeItem(UPDATING_FLAG_KEY);
        } catch {
          // Ignore storage errors
        }
        hideNativeUpdatingOverlay();
      });
    }
  }
}

/**
 * Forces the browser to commit at least two frames + a brief settle pause so the
 * native DOM overlay is visibly painted BEFORE calling SKIP_WAITING or reloading.
 */
export function waitForBrowserPaint(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  return new Promise((resolve) => {
    const raf =
      typeof window.requestAnimationFrame === 'function'
        ? window.requestAnimationFrame.bind(window)
        : (cb: FrameRequestCallback) => window.setTimeout(() => cb(Date.now()), 16);
    raf(() => {
      raf(() => {
        window.setTimeout(resolve, 160);
      });
    });
  });
}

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
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(UPDATING_FLAG_KEY);
  } catch {
    // Ignore restricted storage contexts
  }
  if (!window.history?.replaceState) return;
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

function recordStorageTimestamp(
  storage: StorageLike | null,
  key: string,
  nowTs: number = Date.now()
): void {
  if (!storage) return;
  try {
    storage.setItem(key, String(nowTs));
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

async function unregisterStuckServiceWorkers(): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((reg) => reg.unregister().catch(() => false)));
  } catch {
    // Ignore restricted contexts
  }
}

function executeForcedCleanReload(): void {
  if (typeof window === 'undefined') return;
  const target = buildCleanUpdateUrl(window.location.href);
  window.location.replace(target);
}

/**
 * Recovers from a missing/stale lazy JS chunk (e.g., right after deployment).
 * Shows the pure-DOM overlay, waits for an actual paint, and performs ONE guarded reload.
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
  recordStorageTimestamp(storage, CHUNK_RELOAD_COOLDOWN_KEY);
  recordStorageTimestamp(storage, UPDATING_FLAG_KEY);
  showNativeUpdatingOverlay('جاري تطبيق التحديث...', 'بياناتك وعلاماتك محفوظة');

  if (recoveryTimerId !== null) window.clearTimeout(recoveryTimerId);
  recoveryTimerId = window.setTimeout(
    transitionOverlayToOfflineRecovery,
    UPDATE_FAILURE_RECOVERY_MS
  );

  void (async () => {
    await waitForBrowserPaint();
    await clearObsoleteAppShellCaches();
    executeForcedCleanReload();
  })();
  return true;
}

/**
 * Applies a waiting Service Worker update atomically without ever freezing on a black screen:
 * 1) Mounts pure-DOM overlay immediately
 * 2) Awaits double-rAF + 160ms actual browser paint
 * 3) Marks `midad:updating_ts` in sessionStorage
 * 4) Sends `{ type: 'SKIP_WAITING' }` and waits ONCE for `controllerchange`
 * 5) Falls back after 3000ms (clearing ONLY app-shell caches & unregistering if stuck)
 * 6) Transitions to calm offline recovery notice after 8000ms if still on the old page
 */
export async function applyServiceWorkerUpdate(
  waitingWorker: ServiceWorker | null
): Promise<void> {
  if (typeof window === 'undefined' || isReloading) return;
  isReloading = true;

  const storage = (() => {
    try {
      return window.sessionStorage;
    } catch {
      return null;
    }
  })();

  showNativeUpdatingOverlay('جاري تطبيق التحديث...', 'بياناتك وعلاماتك محفوظة');
  recordStorageTimestamp(storage, UPDATING_FLAG_KEY);

  await waitForBrowserPaint();

  let reloaded = false;
  let fallbackTimer: number | null = null;

  const finishReload = () => {
    if (reloaded) return;
    reloaded = true;
    if (fallbackTimer !== null) {
      window.clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    executeForcedCleanReload();
  };

  // Failure recovery: if still stuck on the old page after 8000ms (e.g. offline),
  // transition smoothly inside the overlay with a working close button.
  if (recoveryTimerId !== null) window.clearTimeout(recoveryTimerId);
  recoveryTimerId = window.setTimeout(
    transitionOverlayToOfflineRecovery,
    UPDATE_FAILURE_RECOVERY_MS
  );

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', finishReload, {once: true});
  }

  // Fallback timer (3000ms): if controllerchange never fires, clear ONLY obsolete
  // app-shell caches, unregister stuck worker only if still stuck, and reload cleanly.
  fallbackTimer = window.setTimeout(() => {
    if (reloaded) return;
    void (async () => {
      await clearObsoleteAppShellCaches();
      if (waitingWorker) {
        await unregisterStuckServiceWorkers();
      }
      finishReload();
    })();
  }, UPDATE_FALLBACK_TIMEOUT_MS);

  try {
    if (waitingWorker) {
      waitingWorker.postMessage({type: 'SKIP_WAITING'});
    } else {
      await clearObsoleteAppShellCaches();
      finishReload();
    }
  } catch {
    await clearObsoleteAppShellCaches();
    finishReload();
  }
}

export function __resetSwUpdaterForTests(): void {
  isReloading = false;
  if (recoveryTimerId !== null && typeof window !== 'undefined') {
    window.clearTimeout(recoveryTimerId);
    recoveryTimerId = null;
  }
}
