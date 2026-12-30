import type {
  AppSettings,
  BookmarkRecord,
  HifzSrsRecord,
  KhatmaPlanRecord,
  NoteRecord,
  SilkRibbonDefinition,
} from '../types';

export interface MidadSyncSnapshot {
  exportedAt: number;
  bookmarks: BookmarkRecord[];
  silkRibbons: SilkRibbonDefinition[];
  notes: NoteRecord[];
  khatmaPlans: KhatmaPlanRecord[];
  hifzSrs: HifzSrsRecord[];
  settings: AppSettings | null;
}

export interface SyncAdapterStatus {
  providerName: string;
  connected: boolean;
  requiresAccount: boolean;
  lastSyncedAt: number | null;
}

/**
 * Clean decoupled cloud-sync contract so Midad can optionally plug into
 * Firebase / Supabase / WebDAV in the future WITHOUT forcing accounts today.
 */
export interface SyncAdapter {
  readonly id: string;
  getStatus(): SyncAdapterStatus;
  push(snapshot: MidadSyncSnapshot): Promise<{ok: boolean; syncedAt: number}>;
  pull(): Promise<MidadSyncSnapshot | null>;
}

/**
 * Default strictly local-only adapter: zero network calls, zero accounts, zero tracking.
 */
export class LocalOnlySyncAdapter implements SyncAdapter {
  readonly id = 'local-only';

  getStatus(): SyncAdapterStatus {
    return {
      providerName: 'التخزين المحلي على جهازك فقط',
      connected: true,
      requiresAccount: false,
      lastSyncedAt: null,
    };
  }

  async push(_snapshot: MidadSyncSnapshot): Promise<{ok: boolean; syncedAt: number}> {
    return {ok: true, syncedAt: Date.now()};
  }

  async pull(): Promise<MidadSyncSnapshot | null> {
    return null;
  }
}

export const activeSyncAdapter: SyncAdapter = new LocalOnlySyncAdapter();
