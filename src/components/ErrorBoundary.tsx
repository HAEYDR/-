import React from 'react';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';
import type { AppLang } from '../i18n/translations';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  lang?: AppLang;
  resetKey?: string;
  onReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
  componentStack: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      componentStack: '',
    };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('React ErrorBoundary caught runtime crash:', error, info);
    this.setState({
      error,
      componentStack: info.componentStack || '',
    });
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, error: null, componentStack: '' });
    }
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, error: null, componentStack: '' });
    this.props.onReset?.();
  };

  private handleReload = (): void => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const detectedLang: AppLang =
      this.props.lang ||
      (typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'ar');
    const isAr = detectedLang === 'ar';
    const message =
      this.state.error?.message ||
      (isAr ? 'حدث خطأ غير متوقع أثناء عرض الصفحة.' : 'An unexpected error occurred while rendering.');
    const stackDetails = [this.state.error?.stack, this.state.componentStack]
      .filter(Boolean)
      .join('\n')
      .trim();

    return (
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        className="min-h-[60vh] w-full flex items-center justify-center p-4 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
      >
        <div className="w-full max-w-lg rounded-2xl border border-rose-500/40 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-500/15 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <h2 className="text-base font-bold">
                {isAr ? 'حدث خطأ في تشغيل التطبيق' : 'Application Runtime Error'}
              </h2>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {isAr
                  ? 'تم رصد خطأ أثناء العرض لمنع توقف الشاشة. يمكنك إعادة المحاولة أو إرسال تفاصيل الخطأ للدعم.'
                  : 'A rendering error was caught to prevent a blank screen. You can retry or review the error details below.'}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-mono text-rose-700 dark:text-rose-300 break-words">
            {message}
          </div>

          {stackDetails && (
            <details className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3">
              <summary className="cursor-pointer text-xs font-semibold text-slate-600 dark:text-slate-400">
                {isAr ? 'تفاصيل الخطأ التقنية' : 'Technical Error Details'}
              </summary>
              <pre
                dir="ltr"
                className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-all text-[11px] font-mono text-slate-600 dark:text-slate-300"
              >
                {stackDetails}
              </pre>
            </details>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{isAr ? 'إعادة المحاولة' : 'Try Again'}</span>
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{isAr ? 'إعادة تشغيل التطبيق' : 'Reload App'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
