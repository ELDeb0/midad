import {audioRepository} from '../../../services/audioRepository';
import {quranRepository} from '../../../services/quranRepository';
import type {AudioBitrate} from '../../../types';

export type DownloadJobStatus = 'idle' | 'downloading' | 'paused' | 'completed' | 'error';

export interface DownloadJobState {
  status: DownloadJobStatus;
  label: string;
  reciterId: string;
  bitrate: AudioBitrate;
  keys: string[];
  currentIndex: number;
  completedCount: number;
  skippedCount: number;
  failedCount: number;
  downloadedBytes: number;
  errorMessage: string | null;
}

export interface StorageBreakdown {
  audioBytes: number;
  tafsirBytes: number;
  mushafBytes: number;
  totalBytes: number;
  cachedTracks: number;
  bySurah: {
    reciterId: string;
    surahNumber: number;
    bitrate: AudioBitrate;
    count: number;
    bytes: number;
  }[];
  byJuz: {
    reciterId: string;
    juzNumber: number;
    bitrate: AudioBitrate;
    count: number;
    bytes: number;
  }[];
}

const JOB_STORAGE_KEY = 'midad-download-job-v1';

const INITIAL_JOB: DownloadJobState = {
  status: 'idle',
  label: '',
  reciterId: 'alafasy',
  bitrate: 128,
  keys: [],
  currentIndex: 0,
  completedCount: 0,
  skippedCount: 0,
  failedCount: 0,
  downloadedBytes: 0,
  errorMessage: null,
};

type Listener = (state: DownloadJobState) => void;

class OfflineDownloadManager {
  private state: DownloadJobState = this.loadPersisted();
  private listeners = new Set<Listener>();
  private controller: AbortController | null = null;
  private running = false;

  private loadPersisted(): DownloadJobState {
    if (typeof localStorage === 'undefined') return {...INITIAL_JOB};
    try {
      const raw = localStorage.getItem(JOB_STORAGE_KEY);
      if (!raw) return {...INITIAL_JOB};
      const parsed = JSON.parse(raw) as DownloadJobState;
      if (parsed && Array.isArray(parsed.keys) && parsed.keys.length > 0) {
        // Any interrupted job resumes safely in paused state
        return {
          ...parsed,
          status: parsed.status === 'downloading' ? 'paused' : parsed.status,
        };
      }
    } catch {
      // Ignore storage errors
    }
    return {...INITIAL_JOB};
  }

  private persist(): void {
    if (typeof localStorage === 'undefined') return;
    try {
      if (this.state.status === 'idle') {
        localStorage.removeItem(JOB_STORAGE_KEY);
      } else {
        localStorage.setItem(JOB_STORAGE_KEY, JSON.stringify(this.state));
      }
    } catch {
      // Ignore storage limits
    }
  }

  private emit(): void {
    const snap = {...this.state};
    for (const l of this.listeners) l(snap);
  }

  private update(partial: Partial<DownloadJobState>): void {
    this.state = {...this.state, ...partial};
    this.persist();
    this.emit();
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener({...this.state});
    return () => {
      this.listeners.delete(listener);
    };
  }

  getState(): DownloadJobState {
    return {...this.state};
  }

  async startDownload(params: {
    label: string;
    reciterId: string;
    bitrate: AudioBitrate;
    keys: string[];
  }): Promise<void> {
    if (params.keys.length === 0) return;
    this.cancelController();
    this.update({
      status: 'downloading',
      label: params.label,
      reciterId: params.reciterId,
      bitrate: params.bitrate,
      keys: [...params.keys],
      currentIndex: 0,
      completedCount: 0,
      skippedCount: 0,
      failedCount: 0,
      downloadedBytes: 0,
      errorMessage: null,
    });
    void this.runLoop();
  }

  pauseDownload(): void {
    if (this.state.status !== 'downloading') return;
    this.cancelController();
    this.update({status: 'paused'});
  }

  resumeDownload(): void {
    if (this.state.status !== 'paused' && this.state.status !== 'error') return;
    if (this.state.currentIndex >= this.state.keys.length) {
      this.update({status: 'completed'});
      return;
    }
    this.update({status: 'downloading', errorMessage: null});
    void this.runLoop();
  }

  cancelDownload(): void {
    this.cancelController();
    this.update({...INITIAL_JOB});
  }

  private cancelController(): void {
    if (this.controller) {
      this.controller.abort();
      this.controller = null;
    }
    this.running = false;
  }

  private async runLoop(): Promise<void> {
    if (this.running) return;
    this.running = true;
    const ctrl = new AbortController();
    this.controller = ctrl;

    try {
      while (this.state.currentIndex < this.state.keys.length) {
        if (ctrl.signal.aborted || this.state.status !== 'downloading') {
          this.running = false;
          return;
        }
        const key = this.state.keys[this.state.currentIndex];
        const [surahStr, ayahStr] = key.split(':');
        const track = audioRepository.resolveAyahTrack(
          Number(surahStr),
          Number(ayahStr),
          this.state.reciterId,
          this.state.bitrate
        );

        const already = await audioRepository.isAyahCached(track.cacheKey);
        if (already) {
          this.update({
            currentIndex: this.state.currentIndex + 1,
            skippedCount: this.state.skippedCount + 1,
            completedCount: this.state.completedCount + 1,
          });
          continue;
        }

        const result = await audioRepository.cacheAyahAudio(track, ctrl.signal);
        if (ctrl.signal.aborted) {
          this.running = false;
          return;
        }

        if (result && result.status === 'cached') {
          this.update({
            currentIndex: this.state.currentIndex + 1,
            completedCount: this.state.completedCount + 1,
            downloadedBytes: this.state.downloadedBytes + result.byteSize,
          });
        } else {
          this.update({
            currentIndex: this.state.currentIndex + 1,
            failedCount: this.state.failedCount + 1,
          });
        }
      }

      const finalStatus: DownloadJobStatus =
        this.state.failedCount > 0 && this.state.completedCount === 0 ? 'error' : 'completed';
      this.update({
        status: finalStatus,
        errorMessage:
          this.state.failedCount > 0
            ? `تعذّر تنزيل ${this.state.failedCount} آية. يمكنك إعادة المحاولة لاحقاً.`
            : null,
      });
    } catch {
      if (!ctrl.signal.aborted) {
        this.update({
          status: 'paused',
          errorMessage: 'توقّف التنزيل مؤقتاً بسبب انقطاع الاتصال.',
        });
      }
    } finally {
      if (this.controller === ctrl) {
        this.controller = null;
      }
      this.running = false;
    }
  }
}

export const downloadManager = new OfflineDownloadManager();

/**
 * Computes an honest granular storage breakdown comparing cached Audio, Tafsir, and Mushaf text/fonts.
 */
export async function getStorageBreakdown(): Promise<StorageBreakdown> {
  const [audioStats, quranStats] = await Promise.all([
    audioRepository.getOfflineStats(),
    quranRepository.getCacheStats(),
  ]);
  const audioBytes = audioStats.totalBytes;
  // Approximate byte footprints for cached IndexedDB rows
  const tafsirBytes = quranStats.cachedTafsirCount * 950;
  const mushafBytes = quranStats.cachedAyahCount * 620 + quranStats.cachedPageCount * 2400;
  return {
    audioBytes,
    tafsirBytes,
    mushafBytes,
    totalBytes: audioBytes + tafsirBytes + mushafBytes,
    cachedTracks: audioStats.cachedTracks,
    bySurah: audioStats.bySurah,
    byJuz: audioStats.byJuz,
  };
}
