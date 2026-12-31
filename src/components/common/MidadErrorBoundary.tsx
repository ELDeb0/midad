import React from 'react';
import {RotateCcw} from 'lucide-react';
import {RubElHizbIcon} from '../icons/MidadGeometry';

interface MidadErrorBoundaryState {
  hasError: boolean;
}

/**
 * Defensive React Error Boundary ensuring users never see a blank white screen
 * or raw technical stack traces. Calm Arabic recovery action restores flow gently.
 */
export class MidadErrorBoundary extends React.Component<
  {children: React.ReactNode},
  MidadErrorBoundaryState
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {hasError: false};
  }

  static getDerivedStateFromError(): MidadErrorBoundaryState {
    return {hasError: true};
  }

  componentDidCatch(): void {
    // Intentionally silent in production — zero remote telemetry or tracking.
  }

  handleRecover = () => {
    this.setState({hasError: false});
  };

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="min-h-dvh bg-canvas text-ink flex items-center justify-center p-6"
      >
        <div className="max-w-md w-full bg-sheet border border-hairline rounded-xl p-8 text-center space-y-5">
          <RubElHizbIcon size={22} className="mx-auto text-accent opacity-80" />
          <div className="space-y-2">
            <h1 className="font-editorial text-2xl font-bold text-ink">
              حدث عارضٌ بسيط أثناء العرض
            </h1>
            <p className="text-sm text-ink-muted leading-relaxed">
              تلاوتك وفواصلك وملاحظاتك محفوظة بأمان تام على جهازك. يمكنك المحاولة مجدداً أو إعادة فتح الصفحة بهدوء.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={this.handleRecover}
              className="inline-flex items-center gap-2 px-5 min-h-[46px] rounded-md border border-[var(--midad-accent)] bg-accent-soft text-xs font-medium text-accent hover:opacity-90 cursor-pointer"
            >
              <RotateCcw size={14} strokeWidth={1.6} />
              <span>إعادة المحاولة</span>
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="px-5 min-h-[46px] rounded-md border border-hairline-strong text-xs font-medium text-ink hover:bg-[var(--midad-hover)] cursor-pointer"
            >
              إعادة تحميل التطبيق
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
