import { Fragment, useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronRight, Copy, Check } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  apiClient,
  ApiRequestError,
  formatDateTime,
  formatDuration,
  formatNumber,
  formatRunKind,
  isActiveRunStatus,
  isCompletedRunStatus,
  mapErrorCodeMessage,
  type RunBrief,
} from '../api';
import { AccessibleDialog } from '../components/AccessibleDialog';
import { EmptyState, ErrorState, SkeletonBlock } from '../components/StateBlocks';
import { StatusPill } from '../components/StatusPill';
import { usePageVisible } from '../hooks/useEnvironmentStatus';

export function HistoryPage() {
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState('');
  const isVisible = usePageVisible();
  const [statusFilter, setStatusFilter] = useState('');
  const [kindFilter, setKindFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [runs, setRuns] = useState<RunBrief[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const [expandedRunId, setExpandedRunId] = useState<string | null>(null);
  const [copiedRunId, setCopiedRunId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    type: 'cancel' | 'retry';
    run: RunBrief;
  } | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const videosQuery = useQuery({
    queryKey: ['videos', 'for-history-names'],
    queryFn: () => apiClient.getVideos({ limit: 50 }),
    staleTime: 60_000,
  });

  const videoTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const v of videosQuery.data?.items ?? []) {
      map.set(v.id, v.title ?? v.id);
    }
    return map;
  }, [videosQuery.data?.items]);

  const runsQuery = useQuery({
    queryKey: ['history-runs', { statusFilter, kindFilter, fromDate, toDate }],
    queryFn: ({ signal }) =>
      apiClient.getRuns(
        {
          status: statusFilter || undefined,
          kind: kindFilter || undefined,
          from: fromDate || undefined,
          to: toDate ? toDate + 'T23:59:59.999999Z' : undefined,
          limit: 25,
          include_total: true,
        },
        { signal }
      ),
    refetchInterval: (query) => {
      if (!isVisible) return false;
      const hasActive = (query.state.data?.items ?? []).some((r) => isActiveRunStatus(r.status));
      return hasActive ? 5_000 : false;
    },
  });

  useEffect(() => {
    if (runsQuery.data) {
      setRuns(runsQuery.data.items);
      setNextCursor(runsQuery.data.next_cursor);
    }
  }, [runsQuery.data]);

  // Detect model-version changes between consecutive runs of the same video
  const modelChangedIds = useMemo(() => {
    const changed = new Set<string>();
    const byVideo = new Map<string, RunBrief[]>();
    for (const r of runs) {
      const list = byVideo.get(r.video_id) ?? [];
      list.push(r);
      byVideo.set(r.video_id, list);
    }
    for (const list of byVideo.values()) {
      for (let i = 0; i < list.length - 1; i += 1) {
        const curr = list[i]!;
        const prev = list[i + 1]!;
        if (
          curr.model_version &&
          prev.model_version &&
          curr.model_version !== prev.model_version
        ) {
          changed.add(curr.id);
        }
      }
    }
    return changed;
  }, [runs]);

  const previousRunMap = useMemo(() => {
    const map = new Map<string, string>();
    const byVideo = new Map<string, RunBrief[]>();
    for (const r of runs) {
      if (!isCompletedRunStatus(r.status)) continue;
      const list = byVideo.get(r.video_id) ?? [];
      list.push(r);
      byVideo.set(r.video_id, list);
    }
    for (const list of byVideo.values()) {
      for (let i = 0; i < list.length - 1; i += 1) {
        map.set(list[i]!.id, list[i + 1]!.id);
      }
    }
    return map;
  }, [runs]);

  const eventsQuery = useQuery({
    queryKey: ['run-events', expandedRunId],
    queryFn: ({ signal }) => apiClient.getRunEvents(expandedRunId!, { signal }),
    enabled: Boolean(expandedRunId),
  });

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setActionError('');
    setLoadingMore(true);
    try {
      const page = await apiClient.getRuns({
        status: statusFilter || undefined,
        kind: kindFilter || undefined,
        from: fromDate || undefined,
        to: toDate ? toDate + 'T23:59:59.999999Z' : undefined,
        limit: 25,
        cursor: nextCursor,
      });
      setRuns((prev) => {
        const seen = new Set(prev.map((r) => r.id));
        return [...prev, ...page.items.filter((r) => !seen.has(r.id))];
      });
      setNextCursor(page.next_cursor);
    } catch {
      setActionError('Could not load more runs. Try again.');
    } finally {
      setLoadingMore(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!confirmAction || actionBusy) return;
    setActionError('');
    setActionBusy(true);
    try {
      const updated =
        confirmAction.type === 'cancel'
          ? await apiClient.cancelRun(confirmAction.run.id)
          : await apiClient.retryRun(confirmAction.run.id);
      setRuns((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setConfirmAction(null);
      for (const key of ['dashboard', 'videos', 'history-runs', 'run-events']) {
        void queryClient.invalidateQueries({queryKey: [key]});
      }
    } catch (error) {
      setConfirmAction(null);
      setActionError(error instanceof ApiRequestError
        ? mapErrorCodeMessage(error.code, error.message, error.retryAfterSeconds)
        : 'The job could not be updated. Refresh to check its status.');
      void runsQuery.refetch();
    } finally {
      setActionBusy(false);
    }
  };

  const handleCopyDetails = async (run: RunBrief) => {
    const reqIds = (eventsQuery.data?.items ?? [])
      .map((e) => e.request_id)
      .filter(Boolean)
      .join(', ');
    const payload = [
      `Run ID: ${run.id}`,
      `Status: ${run.status}`,
      `Error code: ${run.error_code ?? 'none'}`,
      `Request IDs: ${reqIds || 'none'}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(payload);
      setCopiedRunId(run.id);
      window.setTimeout(() => setCopiedRunId(null), 2000);
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 tabIndex={-1} className="font-display text-[28px] sm:text-[32px] font-bold tracking-tight text-[#15211d] focus:outline-none">
          Analysis History
        </h1>
        <p className="mt-1 text-[15px] text-[#71817b]">
          Inspect job timelines, model versions, cancellations, retries, and run comparisons.
        </p>
      </div>

      {/* Filters */}
      <div className="ci-card p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label htmlFor="hist-status" className="block text-[12px] font-medium text-[#71817b]">
            Status
          </label>
          <select
            id="hist-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-2 text-[13px]"
          >
            <option value="">All statuses</option>
            <option value="queued,collecting,analyzing,aggregating">Active</option>
            <option value="completed,completed_with_warnings">Completed</option>
            <option value="paused_quota">Paused for quota</option>
            <option value="failed">Failed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>

        <div>
          <label htmlFor="hist-kind" className="block text-[12px] font-medium text-[#71817b]">
            Type
          </label>
          <select
            id="hist-kind"
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-2 text-[13px]"
          >
            <option value="">All types</option>
            <option value="initial">Initial</option>
            <option value="incremental">Incremental</option>
            <option value="full">Full</option>
            <option value="rescore_with_active_model">Re-score</option>
            <option value="import">Import</option>
          </select>
        </div>

        <div>
          <label htmlFor="hist-from" className="block text-[12px] font-medium text-[#71817b]">
            From date
          </label>
          <input
            id="hist-from"
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-2 text-[13px]"
          />
        </div>

        <div>
          <label htmlFor="hist-to" className="block text-[12px] font-medium text-[#71817b]">
            To date
          </label>
          <input
            id="hist-to"
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-2 text-[13px]"
          />
        </div>
      </div>

      {runsQuery.isLoading && <SkeletonBlock className="h-64 w-full rounded-2xl" />}

      {actionError && <p role="alert" className="ci-card p-4 text-[#9c2b1e]">{actionError}</p>}
      {runsQuery.isError && (
        <ErrorState
          title="Could not load history"
          message={
            runsQuery.error instanceof ApiRequestError
              ? mapErrorCodeMessage(runsQuery.error.code, runsQuery.error.message)
              : 'Failed to load runs.'
          }
          onRetry={() => runsQuery.refetch()}
        />
      )}

      {!runsQuery.isLoading && !runsQuery.isError && runs.length === 0 && (
        <EmptyState
          title="No analyses yet"
          description="Submitted YouTube videos and CSV imports will appear here with full execution timelines."
        />
      )}

      {!runsQuery.isLoading && !runsQuery.isError && runs.length > 0 && (
        <div className="space-y-4">
          <div className="ci-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-[13.5px]">
                <thead>
                  <tr className="border-b border-[#e8eeeb] bg-[#f4f8f5] text-[12px] font-medium text-[#71817b]">
                    <th scope="col" className="py-3 pl-5 pr-3">Video</th>
                    <th scope="col" className="py-3 px-3">Type</th>
                    <th scope="col" className="py-3 px-3">Status</th>
                    <th scope="col" className="py-3 px-3">Model</th>
                    <th scope="col" className="py-3 px-3 text-right">Scored / Collected</th>
                    <th scope="col" className="py-3 px-3">Duration</th>
                    <th scope="col" className="py-3 px-3">Requested</th>
                    <th scope="col" className="py-3 pl-3 pr-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e8eeeb]">
                  {runs.map((run) => {
                    const isExpanded = expandedRunId === run.id;
                    const prevCompletedRunId = previousRunMap.get(run.id);
                    const modelChanged = modelChangedIds.has(run.id);
                    return (
                      <Fragment key={run.id}>
                        <tr className="hover:bg-[#f4f8f5]/45">
                          <td className="py-3.5 pl-5 pr-3">
                            <div className="flex items-start gap-2">
                              <button
                                type="button"
                                aria-expanded={isExpanded}
                                aria-label={`Toggle timeline for run ${run.id}`}
                                onClick={() =>
                                  setExpandedRunId((curr) => (curr === run.id ? null : run.id))
                                }
                                className="mt-0.5 rounded p-0.5 text-[#71817b] hover:bg-[#eaf0ed] hover:text-[#15211d]"
                              >
                                {isExpanded ? (
                                  <ChevronDown className="h-4 w-4" aria-hidden="true" />
                                ) : (
                                  <ChevronRight className="h-4 w-4" aria-hidden="true" />
                                )}
                              </button>
                              <div>
                                <p className="font-medium text-[#15211d]">
                                  {videoTitleMap.get(run.video_id) ?? run.video_id}
                                </p>
                                <p className="font-mono text-[11.5px] text-[#71817b]">{run.id}</p>
                              </div>
                            </div>
                          </td>
                          <td className="py-3.5 px-3 whitespace-nowrap">{formatRunKind(run.kind)}</td>
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <StatusPill status={run.status} compact />
                          </td>
                          <td className="py-3.5 px-3 whitespace-nowrap">
                            <span className="font-mono text-[12px] text-[#15211d]">
                              {run.model_version ?? '—'}
                            </span>
                            {modelChanged && (
                              <span className="ml-2 inline-block rounded bg-[#e8893a]/14 px-1.5 py-0.5 text-[11px] font-medium text-[#9c4c11]">
                                Model changed
                              </span>
                            )}
                          </td>
                          <td className="py-3.5 px-3 text-right font-num whitespace-nowrap">
                            {formatNumber(run.progress.scored)} / {formatNumber(run.progress.collected)}
                          </td>
                          <td className="py-3.5 px-3 font-num whitespace-nowrap">
                            {formatDuration(run.started_at, run.finished_at)}
                          </td>
                          <td className="py-3.5 px-3 text-[12.5px] text-[#71817b] whitespace-nowrap">
                            {formatDateTime(run.requested_at)}
                          </td>
                          <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              {isCompletedRunStatus(run.status) && (
                                <Link
                                  to={`/videos/${encodeURIComponent(run.video_id)}?run=${encodeURIComponent(run.id)}`}
                                  className="text-[12.5px] font-medium text-[#1f9d74] hover:underline"
                                >
                                  View results
                                </Link>
                              )}
                              {prevCompletedRunId && (
                                <Link
                                  to={`/compare?runs=${encodeURIComponent(`${run.id},${prevCompletedRunId}`)}`}
                                  className="text-[12.5px] font-medium text-[#51605b] hover:text-[#15211d]"
                                >
                                  Compare with previous
                                </Link>
                              )}
                              {(run.status === 'failed' || run.status === 'paused_quota') && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmAction({ type: 'retry', run })}
                                  className="text-[12.5px] font-medium text-[#1f9d74] hover:underline"
                                >
                                  Retry
                                </button>
                              )}
                              {isActiveRunStatus(run.status) && (
                                <button
                                  type="button"
                                  onClick={() => setConfirmAction({ type: 'cancel', run })}
                                  className="text-[12.5px] font-medium text-[#9c2b1e] hover:underline"
                                >
                                  Cancel
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>

                        {isExpanded && (
                          <tr>
                            <td colSpan={8} className="bg-[#fbfcfb] px-8 py-4 border-t border-[#e8eeeb]">
                              <div className="space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <p className="font-display text-[14px] font-semibold text-[#15211d]">
                                    Execution timeline
                                  </p>
                                  <button
                                    type="button"
                                    onClick={() => handleCopyDetails(run)}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#e8eeeb] bg-white px-3 py-1 text-[12px] font-medium text-[#15211d] hover:bg-[#f4f8f5]"
                                  >
                                    {copiedRunId === run.id ? (
                                      <>
                                        <Check className="h-3.5 w-3.5 text-[#146c4b]" aria-hidden="true" />
                                        <span>Copied details</span>
                                      </>
                                    ) : (
                                      <>
                                        <Copy className="h-3.5 w-3.5 text-[#71817b]" aria-hidden="true" />
                                        <span>Copy details</span>
                                      </>
                                    )}
                                  </button>
                                </div>

                                {run.error_code && (
                                  <p className="text-[13px] font-medium text-[#9c2b1e]">
                                    {run.error_code}:{' '}
                                    {mapErrorCodeMessage(
                                      run.error_code,
                                      undefined,
                                      null,
                                      run.resume_after
                                    )}
                                  </p>
                                )}

                                {eventsQuery.isLoading ? (
                                  <SkeletonBlock className="h-16 w-full" />
                                ) : eventsQuery.isError ? (
                                  <p className="text-[13px] text-[#9c2b1e]">
                                    Could not load run events.
                                  </p>
                                ) : (
                                  <ul className="space-y-2">
                                    {(eventsQuery.data?.items ?? []).map((ev, idx) => (
                                      <li
                                        key={`${ev.ts}-${idx}`}
                                        className="flex flex-wrap items-baseline gap-2.5 text-[13px]"
                                      >
                                        <span className="font-mono text-[11.5px] text-[#71817b]">
                                          {formatDateTime(ev.ts)}
                                        </span>
                                        <span className="font-semibold uppercase text-[11px] text-[#51605b]">
                                          [{ev.level}] {ev.stage}
                                        </span>
                                        {ev.code && (
                                          <span className="font-mono text-[11.5px] text-[#9c4c11]">
                                            {ev.code}
                                          </span>
                                        )}
                                        <span className="text-[#15211d]">{ev.message}</span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {nextCursor && (
            <div className="flex justify-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={handleLoadMore}
                className="rounded-xl border border-[#e8eeeb] bg-white px-5 py-2.5 text-[13.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5] disabled:opacity-50"
              >
                {loadingMore ? 'Loading more...' : 'Load more'}
              </button>
            </div>
          )}
        </div>
      )}

      <AccessibleDialog
        open={confirmAction !== null}
        onClose={() => setConfirmAction(null)}
        title={
          confirmAction?.type === 'cancel' ? 'Cancel analysis run?' : 'Retry analysis run?'
        }
        description={confirmAction ? `Run ID: ${confirmAction.run.id}` : undefined}
      >
        <div className="space-y-4">
          <p className="text-[14px] text-[#51605b]">
            {confirmAction?.type === 'cancel'
              ? 'Request cooperative cancellation for this active run?'
              : 'Re-queue this run to continue processing?'}
          </p>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setConfirmAction(null)}
              className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium"
            >
              Close
            </button>
            <button
              type="button"
              disabled={actionBusy}
              onClick={handleConfirmAction}
              className="rounded-xl bg-[#1f9d74] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#198562] disabled:opacity-50"
            >
              {actionBusy ? 'Working...' : 'Confirm'}
            </button>
          </div>
        </div>
      </AccessibleDialog>
    </div>
  );
}
