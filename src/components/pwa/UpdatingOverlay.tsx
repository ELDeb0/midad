import React from 'react';
import {MidadLogo} from '../brand/MidadBrand';

/**
 * Full-screen theme-matched transition overlay shown immediately when applying an update.
 * Prevents any perception of a black or frozen screen during Service Worker handover.
 */
export const UpdatingOverlay: React.FC = () => {
  return (
    <div
      role="alertdialog"
      aria-live="assertive"
      aria-label="جاري تطبيق التحديث"
      dir="rtl"
      className="fixed inset-0 z-[9999] bg-canvas text-ink flex flex-col items-center justify-center px-6 text-center gap-6"
    >
      <MidadLogo size={48} variant="splash" />
      <div className="space-y-2.5 flex flex-col items-center">
        <span
          aria-hidden="true"
          className="h-7 w-7 rounded-full border-2 border-hairline-strong border-t-[var(--midad-accent)] animate-spin"
        />
        <p className="text-base font-medium text-ink">جاري تطبيق التحديث...</p>
        <p className="text-xs text-ink-muted max-w-xs leading-relaxed">
          تبقى فواصلك وملاحظاتك وختماتك والمصحف المحمّل محفوظة بأمان تام على جهازك.
        </p>
      </div>
    </div>
  );
};
