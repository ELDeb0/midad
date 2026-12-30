import React, {useState} from 'react';
import {Download, X} from 'lucide-react';
import {usePWAInstall} from '../../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const {isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return (
      <span className="text-xs text-ink-muted">
        التطبيق مثبّت حالياً على جهازك ويعمل دون اتصال.
      </span>
    );
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md border border-hairline-strong text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer min-h-[40px]"
      >
        <Download size={14} strokeWidth={1.4} />
        <span>تثبيت مِداد كتطبيق على الجهاز</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-md border border-hairline-strong text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer min-h-[40px]"
        >
          <Download size={14} strokeWidth={1.4} />
          <span>طريقة التثبيت على iPhone و iPad</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label="تثبيت مِداد على أجهزة iOS"
            className="fixed inset-0 z-layer-modal flex items-center justify-center bg-black/45 p-4"
          >
            <div className="w-full max-w-sm rounded-lg border border-hairline bg-sheet p-6">
              <div className="flex items-center justify-between gap-4 mb-4">
                <h3 className="text-base font-medium text-ink">التثبيت على iOS</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="w-9 h-9 flex items-center justify-center rounded-md text-ink-muted hover:text-ink cursor-pointer"
                  aria-label="إغلاق"
                >
                  <X size={16} strokeWidth={1.4} />
                </button>
              </div>
              <ol className="space-y-2.5 text-sm text-ink-secondary leading-relaxed list-decimal list-inside">
                <li>اضغط على زر المشاركة في متصفح Safari.</li>
                <li>اختر إضافة إلى الشاشة الرئيسية.</li>
                <li>سيعمل مِداد كنافذة مستقلة دون شريط المتصفح ودون اتصال.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-6 w-full py-2.5 text-xs font-medium rounded-md border border-hairline-strong text-ink hover:bg-[var(--midad-hover)] transition-colors cursor-pointer"
              >
                حسناً
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <span className="text-xs text-ink-muted leading-relaxed">
      جاهز للتثبيت كتطبيق ويب تقدمي (PWA) عبر قائمة المتصفح، ومهيأ للتغليف عبر Capacitor.
    </span>
  );
};
