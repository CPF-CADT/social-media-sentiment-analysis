import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Download,
  FileDown,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  apiClient,
  DATA_MODE,
  ApiRequestError,
  createIdempotencyKey,
  formatBytes,
  formatDateTime,
  formatNumber,
  mapErrorCodeMessage,
  type CreateReportRequest,
  type Report,
} from '../api';
import { EmptyState, ErrorState, SkeletonBlock } from '../components/StateBlocks';
import { usePageVisible } from '../hooks/useEnvironmentStatus';

const KIND_LABELS: Record<string, string> = {
  pdf_summary: 'PDF Executive Summary',
  csv_summary: 'CSV Summary',
  csv_comments: 'CSV Comments Export',
  pdf_comparison: 'PDF Comparison',
};

function ReportStatusBadge({ status }: { status: Report['status'] }) {
  switch (status) {
    case 'ready':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#3dbb87]/25 bg-[#3dbb87]/12 px-2.5 py-0.5 text-[12px] font-medium text-[#146c4b] whitespace-nowrap">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Ready</span>
        </span>
      );
    case 'queued':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#1f9d74]/25 bg-[#1f9d74]/10 px-2.5 py-0.5 text-[12px] font-medium text-[#146c4b] whitespace-nowrap">
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Queued</span>
        </span>
      );
    case 'generating':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#1f9d74]/25 bg-[#1f9d74]/10 px-2.5 py-0.5 text-[12px] font-medium text-[#146c4b] whitespace-nowrap">
          <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" aria-hidden="true" />
          <span>Generating</span>
        </span>
      );
    case 'expired':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#e8eeeb] bg-[#f4f8f5] px-2.5 py-0.5 text-[12px] font-medium text-[#51605b] whitespace-nowrap">
          <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Expired</span>
        </span>
      );
    case 'failed':
      return (
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#9c2b1e]/25 bg-[#e8893a]/16 px-2.5 py-0.5 text-[12px] font-medium text-[#9c2b1e] whitespace-nowrap">
          <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Failed</span>
        </span>
      );
  }
}

export function ReportsPage() {
  const queryClient = useQueryClient();
  const isVisible = usePageVisible();
  const [kindFilter, setKindFilter] = useState<string>('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{
    tone: 'info' | 'error';
    text: string;
  } | null>(null);

  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  const reportsQuery = useQuery({
    queryKey: ['reports', kindFilter, cursor],
    queryFn: ({ signal }) => apiClient.getReports(kindFilter || undefined, { signal }, cursor),
    refetchInterval: (query) => {
      if (!isVisible) return false;
      const items = query.state.data?.items ?? [];
      const hasPending = items.some((r) => r.status === 'queued' || r.status === 'generating');
      return hasPending ? 3_000 : false;
    },
  });

  const reports = reportsQuery.data?.items ?? [];

  const handleDownload = async (report: Report) => {
    if (busyId) return;
    setBusyId(report.id);
    setActionMessage(null);
    try {
      const { url } = await apiClient.getReportDownload(report.id);
      const anchor = document.createElement('a');
      const ext = report.kind.startsWith('pdf') ? 'pdf' : 'csv';
      if (DATA_MODE === 'api') {
        const target = new URL(url, window.location.origin);
        if (target.origin !== window.location.origin || target.pathname !== '/api/v1/reports/' + report.id + '/file') {
          throw new Error('Invalid report link');
        }
        const response = await fetch(target, {credentials: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(135000)});
        const expected = ext === 'pdf' ? 'application/pdf' : 'text/csv';
        if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== expected) {
          throw new ApiRequestError({ status: response.status, code: 'REPORT_DOWNLOAD_FAILED',
            message: 'Download failed. Refresh Reports and check the file expiry.',
            requestId: response.headers.get('x-request-id') });
        }
        const blob = await response.blob();
        if (!blob.size) throw new Error('Empty export');
        anchor.href = URL.createObjectURL(blob);
        window.setTimeout(() => URL.revokeObjectURL(anchor.href), 60000);
      } else {
        anchor.href = url;
      }
      anchor.download = `creator-insights-${report.id}.${ext}`;
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setActionMessage({
        tone: 'info',
        text: `Download started for ${KIND_LABELS[report.kind] ?? report.kind}.`,
      });
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setActionMessage({
          tone: 'error',
          text: `${mapErrorCodeMessage(err.code, err.message)}${
            err.requestId ? ` (Request ID: ${err.requestId})` : ''
          }`,
        });
      } else {
        setActionMessage({
          tone: 'error',
          text: 'Could not download the report. Check your connection and try again.',
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleRecreate = async (report: Report) => {
    if (busyId) return;
    setBusyId(report.id);
    setActionMessage(null);
    try {
      const runIds = report.run_ids;
      if (!runIds?.length) {
        setActionMessage({tone: 'error', text: 'This report has no source runs. Select a completed run in History.'});
        return;
      }
      const created = await apiClient.createReport(
        {
          kind: report.kind as CreateReportRequest['kind'],
          run_ids: runIds,
          filters: report.filters,
        },
        { idempotencyKey: createIdempotencyKey() }
      );
      setActionMessage({
        tone: 'info',
        text: `Queued new report ${created.id}.`,
      });
      setCursors([]);
      await queryClient.invalidateQueries({ queryKey: ['reports'] });
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setActionMessage({
          tone: 'error',
          text: mapErrorCodeMessage(err.code, err.message),
        });
      } else {
        setActionMessage({
          tone: 'error',
          text: 'Could not regenerate report.',
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1
            tabIndex={-1}
            className="font-display text-[28px] sm:text-[32px] font-bold tracking-tight text-[#15211d] focus:outline-none"
          >
            Reports
          </h1>
          <p className="mt-1 text-[15px] text-[#71817b]">
            Server-generated CSV and PDF exports with full run provenance and row-limit tracking.
          </p>
        </div>

        <div className="w-full sm:w-56">
          <label htmlFor="report-kind-filter" className="block text-[12px] font-medium text-[#71817b]">
            Filter by format
          </label>
          <select
            id="report-kind-filter"
            value={kindFilter}
            onChange={(e) => { setKindFilter(e.target.value); setCursors([]); }}
            className="mt-1 w-full rounded-xl border border-[#e8eeeb] bg-white px-3.5 py-2 text-[13.5px] text-[#15211d] focus:border-[#1f9d74] focus:outline-none"
          >
            <option value="">All formats</option>
            <option value="pdf_summary">PDF Executive Summary</option>
            <option value="csv_summary">CSV Summary</option>
            <option value="csv_comments">CSV Comments Export</option>
            <option value="pdf_comparison">PDF Comparison</option>
          </select>
        </div>
      </div>

      {actionMessage && (
        <div
          role={actionMessage.tone === 'error' ? 'alert' : 'status'}
          aria-live="polite"
          className={`rounded-xl border px-4 py-3 text-[13.5px] ${
            actionMessage.tone === 'error'
              ? 'border-[#9c2b1e]/25 bg-[#e8893a]/12 text-[#9c2b1e]'
              : 'border-[#1f9d74]/25 bg-[#1f9d74]/8 text-[#146c4b]'
          }`}
        >
          {actionMessage.text}
        </div>
      )}

      {reportsQuery.isLoading && (
        <div className="ci-card p-6 space-y-3" role="status" aria-busy="true" aria-label="Loading reports">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonBlock key={i} className="h-14 w-full" />
          ))}
        </div>
      )}

      {reportsQuery.isError && (
        <ErrorState
          title="Could not load reports"
          message={
            reportsQuery.error instanceof ApiRequestError
              ? mapErrorCodeMessage(reportsQuery.error.code, reportsQuery.error.message)
              : 'Failed to retrieve generated reports.'
          }
          requestId={
            reportsQuery.error instanceof ApiRequestError ? reportsQuery.error.requestId : null
          }
          onRetry={() => reportsQuery.refetch()}
        />
      )}

      {!reportsQuery.isLoading && !reportsQuery.isError && reports.length === 0 && (
        <EmptyState
          title="No reports yet"
          description="Create a PDF summary, CSV comments export, or comparison report from Video Detail, Comment Explorer, or Compare."
          action={
            <Link
              to="/videos"
              className="inline-flex items-center gap-2 rounded-xl bg-[#1f9d74] px-5 py-2.5 text-[14px] font-medium text-white hover:bg-[#198562]"
            >
              <FileDown className="h-4 w-4" aria-hidden="true" />
              <span>Browse My Videos</span>
            </Link>
          }
        />
      )}

      {!reportsQuery.isLoading && !reportsQuery.isError && reports.length > 0 && (
        <div className="ci-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13.5px]">
              <thead>
                <tr className="border-b border-[#e8eeeb] bg-[#f4f8f5] text-[12px] font-medium text-[#71817b]">
                  <th scope="col" className="py-3 pl-5 pr-3">Format</th>
                  <th scope="col" className="py-3 px-3">Source</th>
                  <th scope="col" className="py-3 px-3">Created</th>
                  <th scope="col" className="py-3 px-3">Status</th>
                  <th scope="col" className="py-3 px-3 text-right">Size</th>
                  <th scope="col" className="py-3 px-3">Expires</th>
                  <th scope="col" className="py-3 pl-3 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e8eeeb]">
                {reports.map((report) => {
                  const isBusy = busyId === report.id;
                  return (
                    <tr key={report.id} className="hover:bg-[#f4f8f5]/45 align-top">
                      <td className="py-4 pl-5 pr-3">
                        <p className="font-medium text-[#15211d]">
                          {KIND_LABELS[report.kind] ?? report.kind}
                        </p>
                        <p className="font-mono text-[11.5px] text-[#71817b]">{report.id}</p>
                        {report.truncated && (
                          <p className="mt-1 inline-flex items-center gap-1 text-[11.5px] font-medium text-[#9c4c11]">
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              Truncated at export limit (
                              {report.row_limit
                                ? `up to ${formatNumber(report.row_limit)} rows`
                                : 'row limit reached'}
                              )
                            </span>
                          </p>
                        )}
                        {report.status === 'failed' && report.error_code && (
                          <p className="mt-1 text-[12px] text-[#9c2b1e]">
                            {mapErrorCodeMessage(report.error_code)}
                          </p>
                        )}
                      </td>
                      <td className="py-4 px-3 text-[#15211d]">
                        {report.source_label ?? report.run_ids?.join(', ') ?? '—'}
                      </td>
                      <td className="py-4 px-3 text-[12.5px] text-[#71817b] whitespace-nowrap">
                        {formatDateTime(report.created_at)}
                      </td>
                      <td className="py-4 px-3 whitespace-nowrap">
                        <ReportStatusBadge status={report.status} />
                      </td>
                      <td className="py-4 px-3 text-right font-num text-[#15211d] whitespace-nowrap">
                        {formatBytes(report.size_bytes)}
                      </td>
                      <td className="py-4 px-3 text-[12.5px] text-[#71817b] whitespace-nowrap">
                        {report.expires_at ? formatDateTime(report.expires_at) : '—'}
                      </td>
                      <td className="py-4 pl-3 pr-5 text-right whitespace-nowrap">
                        {report.status === 'ready' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDownload(report)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1f9d74] px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-[#198562] disabled:opacity-50"
                          >
                            {isBusy ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                            ) : (
                              <Download className="h-3.5 w-3.5" aria-hidden="true" />
                            )}
                            <span>Download</span>
                          </button>
                        )}
                        {report.status === 'expired' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRecreate(report)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#e8eeeb] bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5] disabled:opacity-50"
                          >
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Regenerate</span>
                          </button>
                        )}
                        {report.status === 'failed' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleRecreate(report)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-[#e8893a]/40 bg-[#e8893a]/10 px-3.5 py-1.5 text-[12.5px] font-medium text-[#9c4c11] hover:bg-[#e8893a]/18 disabled:opacity-50"
                          >
                            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Retry</span>
                          </button>
                        )}
                        {(report.status === 'queued' || report.status === 'generating') && (
                          <span className="text-[12px] text-[#71817b]">Preparing...</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {(cursor || reportsQuery.data?.next_cursor) && (
        <nav aria-label="Report pages" className="flex justify-between text-sm text-[#146c4b]">
          <button disabled={!cursor} className="disabled:opacity-50" onClick={() => setCursors(c => c.slice(0,-1))}>Newer reports</button>
          <button disabled={!reportsQuery.data?.next_cursor} className="disabled:opacity-50" onClick={() => {
            const next = reportsQuery.data?.next_cursor;
            if (next) setCursors(c => [...c,next]);
          }}>Older reports</button>
        </nav>
      )}
    </div>
  );
}
