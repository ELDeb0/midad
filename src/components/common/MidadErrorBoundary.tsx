import React from 'react';
import {RotateCcw} from 'lucide-react';
import {RubElHizbIcon} from '../icons/MidadGeometry';
import {
  clearObsoleteAppShellCaches,
  isChunkLoadError,
  recoverFromStaleChunk,
} from '../../platform/swUpdater';

interface MidadErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
}

/**
 * Defensive React Error Boundary ensuring users never see a blank screen
 * or raw technical stack traces. Automatically recovers once from stale
 * deployment chunks (30s cooldown guard) or offers a calm Arabic recovery card.
 */
export class MidadErrorBoundary extends React.Component<
  {children: React.ReactNode},
  MidadErrorBoundaryState
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false, isChunkError: false};
  }

  static getDerivedStateFromError(error: Error): MidadErrorBoundaryState {
    return {hasError: true, isChunkError: isChunkLoadError(error)};
  }

  componentDidCatch(error: Error): void {
    if (isChunkLoadError(error)) {
      recoverFromStaleChunk();
    }
  }

  handleRecover = () => {
    this.setState({hasError: false, isChunkError: false});
  };

  handleReload = () => {
    if (this.state.isChunkError) {
      void clearObsoleteAppShellCaches().finally(() => {
        window.location.replace(window.location.pathname || '/');
      });
      return;
    }
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        dir="rtl"
        className="min-h-dvh bg-canvas text-ink flex items-center justify-center p-6"
      >
        <div className="max-w-md w-full bg-sheet border border-hairline rounded-xl p-8 text-center space-y-5">
          <RubElHizbIcon size={22} className="mx-auto text-accent opacity-80" />
          <div className="space-y-2">
            <h1 className="font-editorial text-2xl font-bold text-ink">
              {this.state.isChunkError
                ? 'تحديث جديد متاح — اضغط لإعادة الفتح'
                : 'حدث عارضٌ بسيط أثناء العرض'}
            </h1>
            <p className="text-sm text-ink-muted leading-relaxed">
              تلاوتك وفواصلك وملاحظاتك محفوظة بأمان تام على جهازك. يمكنك المحاولة مجدداً أو إعادة فتح الصفحة بهدوء.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            {!this.state.isChunkError && (
              <button
                type="button"
                onClick={this.handleRecover}
                className="inline-flex items-center gap-2 px-5 min-h-[46px] rounded-md border border-[var(--midad-accent)] bg-accent-soft text-xs font-medium text-accent hover:opacity-90 cursor-pointer"
              >
                <RotateCcw size={14} strokeWidth={1.6} />
                <span>إعادة المحاولة</span>
              </button>
            )}
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-2 px-5 min-h-[46px] rounded-md border border-[var(--midad-accent)] bg-accent-soft text-xs font-medium text-accent hover:opacity-90 cursor-pointer"
            >
              <RotateCcw size={14} strokeWidth={1.6} />
              <span>{this.state.isChunkError ? 'إعادة الفتح' : 'إعادة تحميل التطبيق'}</span>
            </button>
          </div>
          <div className="pt-1">
            <a
              href="/feedback?ref=%2Ferror"
              className="inline-flex min-h-[44px] items-center justify-center px-3 text-xs text-ink-muted hover:text-accent transition-colors"
            >
              الإبلاغ عن خطأ تقني في صندوق الملاحظات
            </a>
          </div>
        </div>
      </div>
    );
  }
}
