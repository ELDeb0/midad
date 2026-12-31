import React, {useEffect, useState} from 'react';
import {RefreshCw, X} from 'lucide-react';
import {applyServiceWorkerUpdate} from '../../platform/swUpdater';
import {UpdatingOverlay} from './UpdatingOverlay';

/**
 * Calm Service Worker update banner.
 * Only displays when a genuine waiting worker is present on an existing installation
 * (never on first install), and shows a theme-matched overlay during atomic handover.
 */
export const ServiceWorkerUpdateBanner: React.FC = () => {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

    let mounted = true;
    const attach = async () => {
      try {
        const reg = await navigator.serviceWorker.getRegistration();
        if (!reg || !mounted) return;
        // Only surface waiting updates when an active controller already exists (never first install)
        if (reg.waiting && navigator.serviceWorker.controller) {
          setWaitingWorker(reg.waiting);
        }
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller && mounted) {
              setWaitingWorker(installing);
              setDismissed(false);
            }
          });
        });
      } catch {
        // Ignore in restricted dev/preview contexts
      }
    };
    void attach();

    return () => {
      mounted = false;
    };
  }, []);

  if (updating) {
    return <UpdatingOverlay />;
  }

  if (!waitingWorker || dismissed) return null;

  const handleApplyUpdate = () => {
    setUpdating(true);
    applyServiceWorkerUpdate(waitingWorker);
  };

  return (
    <div
      style={{bottom: 'calc(var(--bottom-stack-h, 64px) + 12px)'}}
      className="fixed inset-x-0 z-layer-toast pointer-events-none flex justify-center px-4"
    >
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-auto inline-flex items-center gap-3 px-4 py-2.5 rounded-lg bg-sheet border border-[var(--midad-accent)]/60 shadow-lg text-xs text-ink max-w-md"
      >
        <span>تحديث هادئ متاح — أعد التحميل عند فراغك</span>
        <button
          type="button"
          onClick={handleApplyUpdate}
          className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-md bg-accent-soft border border-[var(--midad-accent)] text-accent font-medium hover:opacity-90 cursor-pointer shrink-0"
        >
          <RefreshCw size={12} strokeWidth={1.6} />
          <span>تحديث</span>
        </button>
        <button
          type="button"
          aria-label="تأجيل التحديث"
          onClick={() => setDismissed(true)}
          className="w-8 h-8 inline-flex items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer shrink-0"
        >
          <X size={13} strokeWidth={1.5} />
        </button>
      </div>
    </div>
  );
};
