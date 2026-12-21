import { Component, type ErrorInfo, type ReactNode } from 'react';
import { getDictionary } from '../../core/i18n';
import { logger } from '../../core/logger/logger';
import { loadPreferences } from '../../core/preferences/storage';
import { Button } from '../ui/Button';
import { Surface } from '../ui/Surface';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: null,
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Unknown error',
    };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    logger.error('error-boundary', 'Unhandled render exception captured', {
      message: error.message,
      name: error.name,
      componentStack: info.componentStack?.slice(0, 400),
    });
  }

  private handleReset = (): void => {
    this.setState({ hasError: false, errorMessage: null });
  };

  public render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const locale = loadPreferences().locale;
    const t = getDictionary(locale);

    return (
      <div className="flex min-h-dvh items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
        <Surface className="w-full max-w-lg space-y-5">
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-50">
              {t.errors.boundaryTitle}
            </h1>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {t.errors.boundaryDescription}
            </p>
          </div>

          {this.state.errorMessage ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {t.errors.boundaryDetailsLabel}
              </p>
              <p className="mt-1 font-mono-tabular text-xs text-slate-800 dark:text-slate-200">
                {this.state.errorMessage}
              </p>
            </div>
          ) : null}

          <div className="flex justify-end">
            <Button onClick={this.handleReset}>{t.errors.boundaryRetry}</Button>
          </div>
        </Surface>
      </div>
    );
  }
}
