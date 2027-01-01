import {createRoot} from 'react-dom/client';
import {MidadErrorBoundary} from './components/common/MidadErrorBoundary';
import {
  clearObsoleteAppShellCaches,
  recoverFromStaleChunk,
  stripUpdateParamFromUrl,
} from './platform/swUpdater';
import {registerNotificationAudioUnlock} from './services/notificationSound';
import App from './App.tsx';
import './index.css';

// Clean one-shot ?v_upd=<ts> query param immediately on boot
stripUpdateParamFromUrl();
// Lazily unlock offline Web Audio notification engine on first user gesture
registerNotificationAudioUnlock();

// Recover gracefully from stale lazy chunks after new deployments (30s cooldown guard)
if (typeof window !== 'undefined') {
  window.addEventListener('vite:preloadError', (event) => {
    event.preventDefault();
    recoverFromStaleChunk();
  });
}

declare global {
  interface Window {
    __MIDAD_MOUNTED__?: boolean;
  }
}

const rootEl = document.getElementById('root');
if (rootEl) {
  try {
    createRoot(rootEl).render(
      <MidadErrorBoundary>
        <App />
      </MidadErrorBoundary>
    );
    window.__MIDAD_MOUNTED__ = true;
  } catch {
    rootEl.innerHTML =
      '<div dir="rtl" style="min-height:100dvh;display:flex;align-items:center;justify-content:center;padding:24px;background:#111312;color:#EDE6D6;font-family:sans-serif;text-align:center;">' +
      '<div style="max-width:360px;">' +
      '<h1 style="font-size:20px;margin:0 0 12px;">تحديث جديد متاح — اضغط لإعادة الفتح</h1>' +
      '<p style="font-size:13px;opacity:0.78;line-height:1.7;margin:0 0 20px;">تبقى فواصلك وملاحظاتك وختماتك محفوظة بأمان على جهازك.</p>' +
      '<button id="midad-boot-recover" type="button" style="min-height:48px;padding:0 24px;border-radius:10px;border:1px solid #C6A265;background:#231F17;color:#C6A265;font-size:14px;cursor:pointer;">إعادة الفتح</button>' +
      '</div></div>';
    document.getElementById('midad-boot-recover')?.addEventListener('click', () => {
      void clearObsoleteAppShellCaches().finally(() => {
        window.location.replace(window.location.pathname || '/');
      });
    });
  }
}
