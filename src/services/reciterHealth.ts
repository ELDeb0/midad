import type {ReciterProfile} from '../types';

const HEALTH_STORAGE_KEY = 'midad:reciterHealth:v1';
const HEALTH_TTL_MS = 30 * 60 * 1000; // 30 minutes temporary cooldown
const PROBE_TIMEOUT_MS = 5000;

export interface ReciterHealthEntry {
  failedAt: number;
  failCount: number;
  reason?: string;
}

type HealthListener = (unavailableIds: Set<string>) => void;

class ReciterHealthService {
  private map = new Map<string, ReciterHealthEntry>();
  private listeners = new Set<HealthListener>();
  private loaded = false;

  private ensureLoaded(): void {
    if (this.loaded) return;
    this.loaded = true;
    if (typeof localStorage === 'undefined') return;
    try {
      const raw = localStorage.getItem(HEALTH_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, ReciterHealthEntry>;
      const now = Date.now();
      for (const [id, entry] of Object.entries(parsed)) {
        if (entry && typeof entry.failedAt === 'number' && now - entry.failedAt < HEALTH_TTL_MS) {
          this.map.set(id, entry);
        }
      }
    } catch {
      // Ignore storage errors
    }
  }

  private persist(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      const obj: Record<string, ReciterHealthEntry> = {};
      for (const [k, v] of this.map.entries()) {
        obj[k] = v;
      }
      localStorage.setItem(HEALTH_STORAGE_KEY, JSON.stringify(obj));
    } catch {
      // Ignore quota errors
    }
  }

  private pruneExpired(): boolean {
    const now = Date.now();
    let changed = false;
    for (const [id, entry] of this.map.entries()) {
      if (now - entry.failedAt >= HEALTH_TTL_MS) {
        this.map.delete(id);
        changed = true;
      }
    }
    return changed;
  }

  private emit(): void {
    const snapshot = this.getUnavailableSet();
    for (const l of this.listeners) l(snapshot);
  }

  subscribe(listener: HealthListener): () => void {
    this.ensureLoaded();
    this.listeners.add(listener);
    listener(this.getUnavailableSet());
    return () => {
      this.listeners.delete(listener);
    };
  }

  getUnavailableSet(): Set<string> {
    this.ensureLoaded();
    this.pruneExpired();
    return new Set(this.map.keys());
  }

  isTemporarilyUnavailable(reciterId: string): boolean {
    this.ensureLoaded();
    const entry = this.map.get(reciterId);
    if (!entry) return false;
    if (Date.now() - entry.failedAt >= HEALTH_TTL_MS) {
      this.map.delete(reciterId);
      this.persist();
      return false;
    }
    return true;
  }

  markFailed(reciterId: string, reason?: string): void {
    this.ensureLoaded();
    const prev = this.map.get(reciterId);
    this.map.set(reciterId, {
      failedAt: Date.now(),
      failCount: (prev?.failCount ?? 0) + 1,
      reason,
    });
    this.persist();
    this.emit();
  }

  markHealthy(reciterId: string): void {
    this.ensureLoaded();
    if (!this.map.has(reciterId)) return;
    this.map.delete(reciterId);
    this.persist();
    this.emit();
  }

  clearAll(): void {
    this.ensureLoaded();
    if (this.map.size === 0) return;
    this.map.clear();
    this.persist();
    this.emit();
  }

  /**
   * Manually re-checks currently flagged reciters (sequentially to avoid CDN rate limits)
   * and restores any that respond cleanly again.
   */
  async recheckReciters(
    reciters: readonly ReciterProfile[],
    resolveUrl: (r: ReciterProfile) => string | null
  ): Promise<{checked: number; restored: number}> {
    this.ensureLoaded();
    const flaggedIds = Array.from(this.map.keys());
    if (flaggedIds.length === 0) {
      return {checked: 0, restored: 0};
    }

    const targets = flaggedIds
      .map((id) => reciters.find((r) => r.id === id))
      .filter((r): r is ReciterProfile => Boolean(r))
      .slice(0, 8);

    let restored = 0;
    for (const reciter of targets) {
      const url = resolveUrl(reciter);
      if (!url) continue;
      const ok = await this.probeAudioUrl(url);
      if (ok) {
        this.map.delete(reciter.id);
        restored += 1;
      } else {
        this.map.set(reciter.id, {
          failedAt: Date.now(),
          failCount: (this.map.get(reciter.id)?.failCount ?? 0) + 1,
          reason: 'timeout_or_http_error',
        });
      }
    }
    this.persist();
    this.emit();
    return {checked: targets.length, restored};
  }

  private async probeAudioUrl(url: string): Promise<boolean> {
    if (typeof fetch === 'undefined') return false;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), PROBE_TIMEOUT_MS);
    try {
      const res = await fetch(url, {method: 'HEAD', signal: ac.signal});
      return res.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }
}

export const reciterHealth = new ReciterHealthService();
