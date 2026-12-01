import { Component, type ReactNode } from 'react';
import { AlertTriangle, Home, RefreshCw } from 'lucide-react';

const CHUNK_RELOAD_STORAGE_KEY = 'agzstay_chunk_reload_ts';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

export function isChunkLoadError(error: unknown): boolean {
  const message =
    error instanceof Error
      ? `${error.name} ${error.message}`
      : typeof error === 'string'
      ? error
      : '';
  return /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i.test(
    message
  );
}

export function attemptSingleChunkReload(): boolean {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return false;
    const raw = window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY);
    const lastTs = raw ? Number(raw) : 0;
    const now = Date.now();
    if (Number.isFinite(lastTs) && lastTs > 0 && now - lastTs < CHUNK_RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || '',
    };
  }

  componentDidCatch(error: Error): void {
    if (isChunkLoadError(error)) {
      attemptSingleChunkReload();
    }
  }

  private handleReload = () => {
    try {
      window.location.reload();
    } catch {
      this.setState({ hasError: false, errorMessage: '' });
    }
  };

  private handleGoHome = () => {
    try {
      window.location.assign('/');
    } catch {
      this.setState({ hasError: false, errorMessage: '' });
    }
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const isEn =
      typeof document !== 'undefined' &&
      (document.documentElement.lang === 'en' || document.documentElement.dir === 'ltr');

    return (
      <div
        dir={isEn ? 'ltr' : 'rtl'}
        className="flex min-h-screen items-center justify-center bg-[#FAF9F6] px-4 py-12 text-[#1F2937]"
      >
        <div
          role="alert"
          className="w-full max-w-md rounded-3xl border border-stone-200/80 bg-white p-8 text-center shadow-sm"
        >
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FAF6F0] text-[#0B3954]">
            <AlertTriangle className="h-7 w-7 text-[#D4A373]" />
          </div>

          <h1 className="mt-4 text-xl font-bold text-[#0B3954]">
            {isEn ? 'Something unexpected happened' : 'حدث خطأ غير متوقع'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-[#6B7280]">
            {isEn
              ? 'We hit a temporary display issue. Reload the page to restore your session cleanly.'
              : 'واجهنا مشكلة مؤقتة أثناء عرض هذه الصفحة. أعد تحميل الصفحة لاستعادة الجلسة بشكل سليم.'}
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              data-testid="error-boundary-reload"
              onClick={this.handleReload}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[#0B3954] px-5 py-2.5 text-sm font-bold text-white shadow-xs transition hover:bg-[#082B40]"
            >
              <RefreshCw className="h-4 w-4" />
              <span>{isEn ? 'Reload Page' : 'إعادة تحميل الصفحة'}</span>
            </button>

            <button
              type="button"
              data-testid="error-boundary-home"
              onClick={this.handleGoHome}
              className="inline-flex min-h-[46px] items-center gap-2 rounded-xl border border-stone-200 bg-white px-5 py-2.5 text-sm font-bold text-[#0B3954] transition hover:border-[#D4A373]"
            >
              <Home className="h-4 w-4 text-[#D4A373]" />
              <span>{isEn ? 'Back to Home' : 'العودة للرئيسية'}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
