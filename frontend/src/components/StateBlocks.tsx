import { Component, type ErrorInfo, type ReactNode } from 'react';
import {
  AlertCircle,
  FileQuestion,
  FileSpreadsheet,
  Inbox,
  RefreshCw,
  ServerCrash,
  ShieldAlert,
} from 'lucide-react';
import { Link } from 'react-router-dom';

type ErrorStateProps = {
  title?: string;
  message: string;
  requestId?: string | null;
  code?: string | null;
  onRetry?: () => void;
  retryLabel?: string;
};

export function ErrorState({
  title = 'Unable to load data',
  message,
  requestId,
  code,
  onRetry,
  retryLabel = 'Retry',
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="ci-card p-8 sm:p-10 flex flex-col items-center text-center max-w-xl mx-auto"
    >
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e8893a]/12 text-[#9c4c11] mb-4">
        <AlertCircle className="h-6 w-6" aria-hidden="true" />
      </div>
      <h2 className="font-display text-[19px] font-semibold text-[#15211d]">{title}</h2>
      <p className="mt-2 text-[14px] leading-relaxed text-[#71817b] max-w-md">{message}</p>
      {(requestId || code) && (
        <p className="mt-2 font-mono text-[12px] text-[#71817b]">
          {code ? `Code: ${code}` : ''}
          {code && requestId ? ' · ' : ''}
          {requestId ? `Request ID: ${requestId}` : ''}
        </p>
      )}
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#1f9d74] px-5 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-[#198562] whitespace-nowrap"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>{retryLabel}</span>
        </button>
      )}
    </div>
  );
}

type EmptyStateProps = {
  title: string;
  description: string;
  action?: ReactNode;
};

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="ci-card p-8 sm:p-12 flex flex-col items-center text-center">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f4f8f5] border border-[#e8eeeb] text-[#71817b] mb-4">
        <Inbox className="h-6 w-6" aria-hidden="true" />
      </div>
      <h2 className="font-display text-[19px] font-semibold text-[#15211d]">{title}</h2>
      <p className="mt-2 text-[14px] leading-relaxed text-[#71817b] max-w-md">{description}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function SkeletonBlock({ className = '' }: { className?: string }) {
  return <div className={`animate-pulse rounded-lg bg-[#eaf0ed] ${className}`} aria-hidden="true" />;
}

export function SourceBadge({ source }: { source: 'youtube' | 'csv_dataset' }) {
  if (source !== 'csv_dataset') return null;
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-[#e8eeeb] bg-[#f4f8f5] px-2 py-0.5 text-[11.5px] font-medium text-[#51605b] whitespace-nowrap">
      <FileSpreadsheet className="h-3.5 w-3.5 text-[#1f9d74]" aria-hidden="true" />
      <span>CSV import</span>
    </span>
  );
}

export function ServerUnreachableState({
  message = 'Cannot reach the server. Check that the backend API is running and accessible.',
  requestId,
  onRetry,
}: {
  message?: string;
  requestId?: string | null;
  onRetry: () => void;
}) {
  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-12">
      <div
        role="alert"
        className="ci-card p-8 sm:p-10 max-w-lg w-full text-center flex flex-col items-center"
      >
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e8893a]/14 text-[#9c4c11] mb-4">
          <ServerCrash className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="font-display text-[22px] font-bold text-[#15211d]">
          Cannot reach the server
        </h1>
        <p className="mt-2 text-[14px] leading-relaxed text-[#71817b]">{message}</p>
        {requestId && (
          <p className="mt-2 font-mono text-[12px] text-[#71817b]">Request ID: {requestId}</p>
        )}
        <button
          type="button"
          onClick={onRetry}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#1f9d74] px-5 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-[#198562]"
        >
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          <span>Retry connection</span>
        </button>
      </div>
    </div>
  );
}

export function ForbiddenState({
  message = 'You do not have permission to access this area.',
}: {
  message?: string;
}) {
  return (
    <div className="ci-card p-8 sm:p-12 flex flex-col items-center text-center max-w-xl mx-auto">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#e8893a]/14 text-[#9c4c11] mb-4">
        <ShieldAlert className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="font-display text-[22px] font-bold text-[#15211d]">
        Access restricted (403)
      </h1>
      <p className="mt-2 text-[14px] leading-relaxed text-[#71817b] max-w-md">{message}</p>
      <Link
        to="/"
        className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#1f9d74] px-5 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-[#198562]"
      >
        Return to Overview
      </Link>
    </div>
  );
}

export function NotFoundState({
  title = 'Page not found (404)',
  message = 'The page or resource you requested could not be found.',
  backTo = '/',
  backLabel = 'Return to Overview',
}: {
  title?: string;
  message?: string;
  backTo?: string;
  backLabel?: string;
}) {
  return (
    <div className="ci-card p-8 sm:p-12 flex flex-col items-center text-center max-w-xl mx-auto">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#f4f8f5] border border-[#e8eeeb] text-[#71817b] mb-4">
        <FileQuestion className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="font-display text-[22px] font-bold text-[#15211d]">{title}</h1>
      <p className="mt-2 text-[14px] leading-relaxed text-[#71817b] max-w-md">{message}</p>
      <Link
        to={backTo}
        className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#1f9d74] px-5 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-[#198562]"
      >
        {backLabel}
      </Link>
    </div>
  );
}

type BoundaryProps = {
  children: ReactNode;
};

type BoundaryState = {
  hasError: boolean;
  message: string;
};

export class RouteErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected rendering error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (import.meta.env.DEV) {
      console.error('RouteErrorBoundary caught error:', error, info);
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <ErrorState
          title="Something went wrong on this page"
          message={this.state.message}
          onRetry={() => this.setState({ hasError: false, message: '' })}
          retryLabel="Reload section"
        />
      );
    }
    return this.props.children;
  }
}
