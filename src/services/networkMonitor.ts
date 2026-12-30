/**
 * Centralized network health tracker combining:
 * 1) Browser `navigator.onLine` + `online`/`offline` events
 * 2) Actual recent fetch failure state (catches captive/dead Wi-Fi where the browser falsely reports online)
 */

export interface NetworkStatusSnapshot {
  browserOnline: boolean;
  hasRecentFetchFailure: boolean;
  isOnline: boolean;
  lastFailureAt: number | null;
}

type Listener = (snapshot: NetworkStatusSnapshot) => void;
type ReconnectListener = () => void;

let browserOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
let hasRecentFetchFailure = false;
let lastFailureAt: number | null = null;
let listenersBound = false;

const listeners = new Set<Listener>();
const reconnectListeners = new Set<ReconnectListener>();

function getSnapshot(): NetworkStatusSnapshot {
  return {
    browserOnline,
    hasRecentFetchFailure,
    isOnline: browserOnline && !hasRecentFetchFailure,
    lastFailureAt,
  };
}

function emit(): void {
  const snap = getSnapshot();
  listeners.forEach((cb) => cb(snap));
}

function bindWindowEvents(): void {
  if (listenersBound || typeof window === 'undefined') return;
  listenersBound = true;

  window.addEventListener('online', () => {
    browserOnline = true;
    hasRecentFetchFailure = false;
    lastFailureAt = null;
    emit();
    reconnectListeners.forEach((cb) => cb());
  });

  window.addEventListener('offline', () => {
    browserOnline = false;
    emit();
  });
}

export const networkMonitor = {
  getSnapshot(): NetworkStatusSnapshot {
    bindWindowEvents();
    return getSnapshot();
  },

  reportFetchSuccess(): void {
    bindWindowEvents();
    if (!hasRecentFetchFailure && browserOnline) return;
    hasRecentFetchFailure = false;
    lastFailureAt = null;
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      browserOnline = true;
    }
    emit();
  },

  reportFetchFailure(): void {
    bindWindowEvents();
    hasRecentFetchFailure = true;
    lastFailureAt = Date.now();
    emit();
  },

  clearFailureOptimistically(): void {
    bindWindowEvents();
    if (!hasRecentFetchFailure) return;
    hasRecentFetchFailure = false;
    emit();
  },

  subscribe(listener: Listener): () => void {
    bindWindowEvents();
    listeners.add(listener);
    listener(getSnapshot());
    return () => {
      listeners.delete(listener);
    };
  },

  onReconnect(listener: ReconnectListener): () => void {
    bindWindowEvents();
    reconnectListeners.add(listener);
    return () => {
      reconnectListeners.delete(listener);
    };
  },
};
