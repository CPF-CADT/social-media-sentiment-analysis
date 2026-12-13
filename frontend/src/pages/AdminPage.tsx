import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import {
  apiClient,
  ApiRequestError,
  formatDateTime,
  formatDuration,
  formatNumber,
  formatPercent,
  formatRunKind,
  mapErrorCodeMessage,
  SENTIMENT_LABELS,
  type AdminModelItem,
  type AdminRunItem,
  type AdminUserItem,
  type RunStatus,
} from '../api';
import { AccessibleDialog } from '../components/AccessibleDialog';
import { useAuthState } from '../components/AuthGuard';
import { EmptyState, ErrorState, SkeletonBlock } from '../components/StateBlocks';
import { StatusPill } from '../components/StatusPill';

type AdminTab = 'overview' | 'runs' | 'users' | 'feedback' | 'models';

export function AdminPage() {
  const { user: currentUser } = useAuthState();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<AdminTab>('overview');
  const [actionError, setActionError] = useState('');
  const [announcement, setAnnouncement] = useState('');

  // Overview
  const overviewQuery = useQuery({
    queryKey: ['admin-overview'],
    queryFn: ({ signal }) => apiClient.getAdminOverview({ signal }),
    enabled: tab === 'overview',
  });

  // Runs
  const [runStatusFilter, setRunStatusFilter] = useState('');
  const [adminRuns, setAdminRuns] = useState<AdminRunItem[]>([]);
  const [runsCursor, setRunsCursor] = useState<string | null>(null);
  const [requeueTarget, setRequeueTarget] = useState<AdminRunItem | null>(null);

  const runsQuery = useQuery({
    queryKey: ['admin-runs', runStatusFilter],
    queryFn: ({ signal }) =>
      apiClient.getAdminRuns(
        { status: runStatusFilter || undefined, limit: 25, include_total: true },
        { signal }
      ),
    enabled: tab === 'runs',
  });

  useEffect(() => {
    if (runsQuery.data) {
      setAdminRuns(runsQuery.data.items);
      setRunsCursor(runsQuery.data.next_cursor);
    }
  }, [runsQuery.data]);

  // Users
  const [userSearchInput, setUserSearchInput] = useState('');
  const [debouncedUserSearch, setDebouncedUserSearch] = useState('');
  const [userActionConfirm, setUserActionConfirm] = useState<{
    user: AdminUserItem;
    payload: { status?: 'active' | 'disabled'; role?: 'user' | 'admin' };
    title: string;
    description: string;
  } | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedUserSearch(userSearchInput.trim()), 300);
    return () => window.clearTimeout(t);
  }, [userSearchInput]);

  const usersQuery = useQuery({
    queryKey: ['admin-users', debouncedUserSearch],
    queryFn: ({ signal }) =>
      apiClient.getAdminUsers({ q: debouncedUserSearch || undefined, limit: 25 }, { signal }),
    enabled: tab === 'users',
  });

  // Feedback (explicitly NO copy or export controls)
  const [feedbackStatusFilter, setFeedbackStatusFilter] = useState('pending');
  const feedbackQuery = useQuery({
    queryKey: ['admin-feedback', feedbackStatusFilter],
    queryFn: ({ signal }) =>
      apiClient.getAdminFeedback(
        { status: feedbackStatusFilter, limit: 25 },
        { signal }
      ),
    enabled: tab === 'feedback',
  });

  // Models & Gate Override
  const modelsQuery = useQuery({
    queryKey: ['admin-models'],
    queryFn: ({ signal }) => apiClient.getAdminModels({ signal }),
    enabled: tab === 'models',
  });

  const [gateRefusal, setGateRefusal] = useState<{
    model: AdminModelItem;
    message: string;
    overrideAllowed: boolean;
  } | null>(null);
  const [overrideStep, setOverrideStep] = useState<'closed' | 'reason' | 'confirm'>('closed');
  const [overrideTarget, setOverrideTarget] = useState<AdminModelItem | null>(null);
  const [overrideReason, setOverrideReason] = useState('');
  const [busyAction, setBusyAction] = useState(false);

  const handleRefreshTab = () => {
    setAnnouncement('Refreshing admin data.');
    if (tab === 'overview') void overviewQuery.refetch();
    if (tab === 'runs') void runsQuery.refetch();
    if (tab === 'users') void usersQuery.refetch();
    if (tab === 'feedback') void feedbackQuery.refetch();
    if (tab === 'models') void modelsQuery.refetch();
  };

  const handleConfirmRequeue = async () => {
    if (!requeueTarget || busyAction) return;
    setActionError('');
    setBusyAction(true);
    try {
      const updated = await apiClient.requeueAdminRun(requeueTarget.id);
      setAdminRuns((prev) => prev.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)));
      setAnnouncement(`Requeued run ${requeueTarget.id}.`);
      setRequeueTarget(null);
    } catch (error) {
      const err = error instanceof ApiRequestError ? error : null;
      const message = err ? mapErrorCodeMessage(err.code, err.message, err.retryAfterSeconds)
        : 'The request failed. Refresh the page and check the current state.';
      setActionError(message);
      setRequeueTarget(null);
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmUserUpdate = async () => {
    if (!userActionConfirm || busyAction) return;
    setActionError('');
    setBusyAction(true);
    try {
      await apiClient.updateAdminUser(userActionConfirm.user.id, userActionConfirm.payload);
      await queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      setAnnouncement(`Updated account ${userActionConfirm.user.email}.`);
      setUserActionConfirm(null);
    } catch (error) {
      const err = error instanceof ApiRequestError ? error : null;
      const message = err ? mapErrorCodeMessage(err.code, err.message, err.retryAfterSeconds)
        : 'The request failed. Refresh the page and check the current state.';
      setActionError(message);
      setUserActionConfirm(null);
    } finally {
      setBusyAction(false);
    }
  };

  const handleReviewFeedback = async (id: number, status: 'accepted' | 'rejected') => {
    if (busyAction) return;
    setActionError('');
    setBusyAction(true);
    try {
      await apiClient.reviewAdminFeedback(id, status);
      await queryClient.invalidateQueries({ queryKey: ['admin-feedback'] });
      setAnnouncement(`Feedback #${id} marked ${status}.`);
    } catch (error) {
      const err = error instanceof ApiRequestError ? error : null;
      const message = err ? mapErrorCodeMessage(err.code, err.message, err.retryAfterSeconds)
        : 'The request failed. Refresh the page and check the current state.';
      setActionError(message);
    } finally {
      setBusyAction(false);
    }
  };

  const handleActivateModel = async (model: AdminModelItem) => {
    if (busyAction) return;
    setActionError('');
    setBusyAction(true);
    setGateRefusal(null);
    try {
      const res = await apiClient.activateAdminModel(model.id);
      if (res.activated) {
        setAnnouncement(`Model ${model.version} activated.`);
        await queryClient.invalidateQueries({ queryKey: ['admin-models'] });
        await queryClient.invalidateQueries({ queryKey: ['model-info'] });
        await queryClient.invalidateQueries({ queryKey: ['health'] });
      } else {
        setGateRefusal({
          model,
          message:
            res.gate_message ??
            'Evaluation gate prevented automatic activation of this model.',
          overrideAllowed: Boolean(res.override_allowed),
        });
      }
    } catch (error) {
      const err = error instanceof ApiRequestError ? error : null;
      const message = err ? mapErrorCodeMessage(err.code, err.message, err.retryAfterSeconds)
        : 'The request failed. Refresh the page and check the current state.';
      if (err?.code === 'MODEL_GATE_FAILED') {
        setGateRefusal({ model, message: String(err.details?.gate_message ?? message),
          overrideAllowed: err.details?.override_allowed === true });
      } else {
        setActionError(message);
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmOverrideActivate = async () => {
    if (!overrideTarget || overrideReason.trim().length < 20 || busyAction) return;
    setActionError('');
    setBusyAction(true);
    try {
      const res = await apiClient.activateAdminModel(overrideTarget.id, overrideReason.trim());
      if (res.activated) {
        setAnnouncement(`Activated unverified model ${overrideTarget.version} via audited override.`);
        setOverrideStep('closed');
        setOverrideTarget(null);
        setOverrideReason('');
        setGateRefusal(null);
        await queryClient.invalidateQueries({ queryKey: ['admin-models'] });
        await queryClient.invalidateQueries({ queryKey: ['model-info'] });
        await queryClient.invalidateQueries({ queryKey: ['health'] });
      }
    } catch (error) {
      const err = error instanceof ApiRequestError ? error : null;
      const message = err ? mapErrorCodeMessage(err.code, err.message, err.retryAfterSeconds)
        : 'The request failed. Refresh the page and check the current state.';
      setActionError(message);
      setOverrideStep('closed');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <div className="space-y-6">
      {actionError && <p role="alert" className="ci-card p-4 text-[#9c2b1e]">{actionError}</p>}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1
            tabIndex={-1}
            className="font-display text-[28px] sm:text-[32px] font-bold tracking-tight text-[#15211d] focus:outline-none"
          >
            Administration
          </h1>
          <p className="mt-1 text-[15px] text-[#71817b]">
            System queues, cross-user runs, user access controls, feedback review, and model
            releases.
          </p>
        </div>

        <button
          type="button"
          onClick={handleRefreshTab}
          className="inline-flex items-center gap-2 rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5] self-start sm:self-auto"
        >
          <RefreshCw className="h-4 w-4 text-[#1f9d74]" aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      <div aria-live="polite" className="sr-only">
        {announcement}
      </div>

      {/* Sub-tabs */}
      <div
        role="tablist"
        aria-label="Admin sections"
        className="flex flex-wrap gap-1.5 rounded-xl border border-[#e8eeeb] bg-[#f4f8f5] p-1"
      >
        {(
          [
            { key: 'overview', label: 'Overview' },
            { key: 'runs', label: 'Runs' },
            { key: 'users', label: 'Users' },
            { key: 'feedback', label: 'Feedback' },
            { key: 'models', label: 'Models' },
          ] as const
        ).map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`rounded-lg px-4 py-1.5 text-[13.5px] font-medium transition-colors ${
              tab === t.key
                ? 'bg-white text-[#15211d] shadow-xs'
                : 'text-[#51605b] hover:text-[#15211d]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Overview Tab */}
      {tab === 'overview' && (
        <div className="space-y-6">
          {overviewQuery.isLoading && <SkeletonBlock className="h-72 w-full rounded-2xl" />}
          {overviewQuery.isError && (
            <ErrorState
              title="Could not load admin overview"
              message={
                overviewQuery.error instanceof ApiRequestError
                  ? mapErrorCodeMessage(overviewQuery.error.code, overviewQuery.error.message)
                  : 'Failed to load monitoring metrics.'
              }
              onRetry={() => overviewQuery.refetch()}
            />
          )}
          {overviewQuery.data && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {/* Queues */}
                <div className="ci-card p-5 space-y-3">
                  <h2 className="font-display text-[16px] font-semibold text-[#15211d]">
                    Worker queues
                  </h2>
                  <ul className="space-y-2 text-[13.5px]">
                    {overviewQuery.data.queues.map((q) => (
                      <li key={q.name} className="flex items-center justify-between">
                        <span className="capitalize text-[#51605b]">{q.name}</span>
                        <span className="font-num font-semibold text-[#15211d]">
                          {q.depth} queued
                          {q.oldest_age_seconds !== null ? ` · ${q.oldest_age_seconds}s oldest` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* YouTube Quota */}
                <div className="ci-card p-5 space-y-3">
                  <h2 className="font-display text-[16px] font-semibold text-[#15211d]">
                    YouTube API quota
                  </h2>
                  <p className="font-num text-[24px] font-bold text-[#15211d]">
                    {formatNumber(overviewQuery.data.youtube_quota.used_today)}{' '}
                    <span className="text-[14px] font-normal text-[#71817b]">
                      / {formatNumber(overviewQuery.data.youtube_quota.daily_limit)}
                    </span>
                  </p>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-[#e8eeeb]">
                    <div
                      className="h-full rounded-full bg-[#1f9d74]"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (overviewQuery.data.youtube_quota.used_today /
                              Math.max(1, overviewQuery.data.youtube_quota.daily_limit)) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                  <p className="text-[12.5px] text-[#71817b]">
                    Resets at{' '}
                    <span className="font-medium text-[#15211d]">
                      {formatDateTime(overviewQuery.data.youtube_quota.resets_at)}
                    </span>{' '}
                    (your local time)
                  </p>
                </div>

                {/* Inference Latency & Readiness */}
                <div className="ci-card p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-[16px] font-semibold text-[#15211d]">
                      Inference service
                    </h2>
                    <span
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-0.5 text-[12px] font-medium ${
                        overviewQuery.data.inference_ready
                          ? 'bg-[#3dbb87]/12 text-[#146c4b]'
                          : 'bg-[#e8893a]/16 text-[#9c2b1e]'
                      }`}
                    >
                      {overviewQuery.data.inference_ready ? (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{overviewQuery.data.inference_ready ? 'Ready' : 'Not ready'}</span>
                    </span>
                  </div>
                  <dl className="space-y-1.5 text-[13.5px]">
                    <div className="flex justify-between">
                      <dt className="text-[#71817b]">Latency p50</dt>
                      <dd className="font-num font-semibold text-[#15211d]">
                        {overviewQuery.data.inference_latency_ms.p50 !== null
                          ? `${overviewQuery.data.inference_latency_ms.p50} ms`
                          : '—'}
                      </dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-[#71817b]">Latency p95</dt>
                      <dd className="font-num font-semibold text-[#15211d]">
                        {overviewQuery.data.inference_latency_ms.p95 !== null
                          ? `${overviewQuery.data.inference_latency_ms.p95} ms`
                          : '—'}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="ci-card p-5 space-y-3">
                  <h2 className="font-display text-[16px] font-semibold text-[#15211d]">
                    Runs by status
                  </h2>
                  <div className="grid grid-cols-2 gap-2.5 text-[13px]">
                    {Object.entries(overviewQuery.data.runs_by_status).map(([st, count]) => (
                      <div
                        key={st}
                        className="flex items-center justify-between rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-2"
                      >
                        <StatusPill status={st as RunStatus} compact />
                        <span className="font-num font-semibold text-[#15211d]">{count ?? 0}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="ci-card p-5 space-y-3">
                  <h2 className="font-display text-[16px] font-semibold text-[#15211d]">
                    Failures (last 24h)
                  </h2>
                  <p className="font-num text-[26px] font-bold text-[#15211d]">
                    {formatNumber(overviewQuery.data.failures_24h.total)}
                  </p>
                  {overviewQuery.data.failures_24h.top_error_codes.length > 0 ? (
                    <ul className="space-y-1.5 text-[13px]">
                      {overviewQuery.data.failures_24h.top_error_codes.map((item) => (
                        <li key={item.code} className="flex justify-between">
                          <code className="font-mono text-[12px] text-[#9c4c11]">{item.code}</code>
                          <span className="font-num font-semibold text-[#15211d]">{item.count}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-[13px] text-[#71817b]">No failures recorded in 24h.</p>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Runs Tab */}
      {tab === 'runs' && (
        <div className="space-y-4">
          <div className="ci-card p-4 flex items-center justify-between gap-3">
            <label htmlFor="admin-run-status" className="text-[13px] font-medium text-[#71817b]">
              Filter runs by status
            </label>
            <select
              id="admin-run-status"
              value={runStatusFilter}
              onChange={(e) => setRunStatusFilter(e.target.value)}
              className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3.5 py-2 text-[13px]"
            >
              <option value="">All statuses</option>
              <option value="queued,collecting,analyzing,aggregating">Active</option>
              <option value="paused_quota">Paused for quota</option>
              <option value="failed">Failed</option>
              <option value="completed,completed_with_warnings">Completed</option>
            </select>
          </div>

          {runsQuery.isLoading && <SkeletonBlock className="h-64 w-full rounded-2xl" />}
          {runsQuery.isError && (
            <ErrorState
              title="Could not load admin runs"
              message="Failed to query cross-user runs."
              onRetry={() => runsQuery.refetch()}
            />
          )}
          {!runsQuery.isLoading && !runsQuery.isError && adminRuns.length === 0 && (
            <EmptyState title="No runs found" description="No runs match the selected filter." />
          )}
          {!runsQuery.isLoading && !runsQuery.isError && adminRuns.length > 0 && (
            <div className="space-y-4">
              <div className="ci-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[13.5px]">
                    <thead>
                      <tr className="border-b border-[#e8eeeb] bg-[#f4f8f5] text-[12px] font-medium text-[#71817b]">
                        <th scope="col" className="py-3 pl-5 pr-3">Video / Run</th>
                        <th scope="col" className="py-3 px-3">User</th>
                        <th scope="col" className="py-3 px-3">Type</th>
                        <th scope="col" className="py-3 px-3">Status</th>
                        <th scope="col" className="py-3 px-3">Duration</th>
                        <th scope="col" className="py-3 pl-3 pr-5 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e8eeeb]">
                      {adminRuns.map((run) => (
                        <tr key={run.id} className="hover:bg-[#f4f8f5]/45">
                          <td className="py-3.5 pl-5 pr-3">
                            <p className="font-medium text-[#15211d]">
                              {run.video_title ?? run.video_id}
                            </p>
                            <p className="font-mono text-[11.5px] text-[#71817b]">{run.id}</p>
                          </td>
                          <td className="py-3.5 px-3 text-[13px] text-[#51605b]">
                            {run.user_email}
                          </td>
                          <td className="py-3.5 px-3">{formatRunKind(run.kind)}</td>
                          <td className="py-3.5 px-3">
                            <StatusPill status={run.status} compact />
                          </td>
                          <td className="py-3.5 px-3 font-num">
                            {formatDuration(run.started_at, run.finished_at)}
                          </td>
                          <td className="py-3.5 pl-3 pr-5 text-right">
                            <button
                              type="button"
                              onClick={() => setRequeueTarget(run)}
                              className="rounded-xl border border-[#e8eeeb] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5]"
                            >
                              Requeue
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {runsCursor && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={async () => {
                      if (busyAction) return;
                      setBusyAction(true);
                      setActionError('');
                      try {
                        const next = await apiClient.getAdminRuns({
                          status: runStatusFilter || undefined,
                          limit: 25,
                          cursor: runsCursor,
                        });
                        setAdminRuns((prev) => [...prev, ...next.items]);
                        setRunsCursor(next.next_cursor);
                      } catch {
                        setActionError('Could not load more jobs. Try again.');
                      } finally {
                        setBusyAction(false);
                      }
                    }}
                    className="rounded-xl border border-[#e8eeeb] bg-white px-5 py-2 text-[13.5px] font-medium"
                  >
                    Load more
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Users Tab */}
      {tab === 'users' && (
        <div className="space-y-4">
          <div className="ci-card p-4">
            <label htmlFor="admin-user-search" className="block text-[12px] font-medium text-[#71817b]">
              Search users by email or display name
            </label>
            <input
              id="admin-user-search"
              type="search"
              value={userSearchInput}
              onChange={(e) => setUserSearchInput(e.target.value)}
              placeholder="Search email or name..."
              className="mt-1 w-full sm:w-80 rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3.5 py-2 text-[13.5px]"
            />
          </div>

          {usersQuery.isLoading && <SkeletonBlock className="h-56 w-full rounded-2xl" />}
          {usersQuery.isError && (
            <ErrorState
              title="Could not load users"
              message="Failed to query user list."
              onRetry={() => usersQuery.refetch()}
            />
          )}
          {!usersQuery.isLoading && !usersQuery.isError && (usersQuery.data?.items.length ?? 0) === 0 && (
            <EmptyState title="No users match" description="Try clearing the search query." />
          )}
          {!usersQuery.isLoading && !usersQuery.isError && (usersQuery.data?.items.length ?? 0) > 0 && (
            <div className="ci-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#e8eeeb] bg-[#f4f8f5] text-[12px] font-medium text-[#71817b]">
                      <th scope="col" className="py-3 pl-5 pr-3">User</th>
                      <th scope="col" className="py-3 px-3">Role</th>
                      <th scope="col" className="py-3 px-3">Status</th>
                      <th scope="col" className="py-3 px-3">Last active</th>
                      <th scope="col" className="py-3 pl-3 pr-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e8eeeb]">
                    {(usersQuery.data?.items ?? []).map((u) => {
                      const isSelf = currentUser?.id === u.id;
                      const nextRole = u.role === 'admin' ? 'user' : 'admin';
                      const nextStatus = u.status === 'active' ? 'disabled' : 'active';
                      return (
                        <tr key={u.id} className="hover:bg-[#f4f8f5]/45">
                          <td className="py-3.5 pl-5 pr-3">
                            <p className="font-medium text-[#15211d]">{u.display_name}</p>
                            <p className="text-[12.5px] text-[#71817b]">{u.email}</p>
                          </td>
                          <td className="py-3.5 px-3 capitalize font-medium text-[#15211d]">
                            {u.role}
                          </td>
                          <td className="py-3.5 px-3">
                            <span
                              className={`inline-block rounded-lg px-2 py-0.5 text-[12px] font-medium ${
                                u.status === 'active'
                                  ? 'bg-[#3dbb87]/12 text-[#146c4b]'
                                  : 'bg-[#e8893a]/16 text-[#9c2b1e]'
                              }`}
                            >
                              {u.status === 'active' ? 'Active' : 'Disabled'}
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-[12.5px] text-[#71817b]">
                            {u.last_active_at ? formatDateTime(u.last_active_at) : '—'}
                          </td>
                          <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap space-x-2">
                            <button
                              type="button"
                              onClick={() =>
                                setUserActionConfirm({
                                  user: u,
                                  payload: { role: nextRole },
                                  title: `Change role for ${u.email}?`,
                                  description: `Switch role from "${u.role}" to "${nextRole}".`,
                                })
                              }
                              className="rounded-xl border border-[#e8eeeb] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5]"
                            >
                              {u.role === 'admin' ? 'Set user' : 'Make admin'}
                            </button>
                            <button
                              type="button"
                              disabled={isSelf && u.status === 'active'}
                              title={
                                isSelf && u.status === 'active'
                                  ? 'You cannot disable your own account'
                                  : undefined
                              }
                              onClick={() =>
                                setUserActionConfirm({
                                  user: u,
                                  payload: { status: nextStatus },
                                  title:
                                    nextStatus === 'disabled'
                                      ? `Disable account ${u.email}?`
                                      : `Enable account ${u.email}?`,
                                  description:
                                    nextStatus === 'disabled'
                                      ? 'Disabled users cannot sign in or submit jobs until re-enabled.'
                                      : 'Restores sign-in access for this user.',
                                })
                              }
                              className="rounded-xl border border-[#e8eeeb] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#9c2b1e] hover:bg-[#f4f8f5] disabled:opacity-45 disabled:cursor-not-allowed"
                            >
                              {isSelf && u.status === 'active'
                                ? 'Current session'
                                : u.status === 'active'
                                  ? 'Disable'
                                  : 'Enable'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Feedback Queue Tab (NO copy or export buttons!) */}
      {tab === 'feedback' && (
        <div className="space-y-4">
          <div className="ci-card p-4 flex items-center justify-between gap-3">
            <label htmlFor="admin-fb-status" className="text-[13px] font-medium text-[#71817b]">
              Feedback status
            </label>
            <select
              id="admin-fb-status"
              value={feedbackStatusFilter}
              onChange={(e) => setFeedbackStatusFilter(e.target.value)}
              className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3.5 py-2 text-[13px]"
            >
              <option value="pending">Pending review</option>
              <option value="accepted">Accepted</option>
              <option value="rejected">Rejected</option>
              <option value="all">All feedback</option>
            </select>
          </div>

          {feedbackQuery.isLoading && <SkeletonBlock className="h-56 w-full rounded-2xl" />}
          {feedbackQuery.isError && (
            <ErrorState
              title="Could not load feedback queue"
              message="Failed to fetch user feedback."
              onRetry={() => feedbackQuery.refetch()}
            />
          )}
          {!feedbackQuery.isLoading &&
            !feedbackQuery.isError &&
            (feedbackQuery.data?.items.length ?? 0) === 0 && (
              <EmptyState
                title="No pending feedback"
                description="All submitted label suggestions matching this filter have been reviewed."
              />
            )}

          {!feedbackQuery.isLoading &&
            !feedbackQuery.isError &&
            (feedbackQuery.data?.items.length ?? 0) > 0 && (
              <div className="space-y-3">
                {(feedbackQuery.data?.items ?? []).map((item) => (
                  <div key={item.id} className="ci-card p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-[#71817b]">
                      <span>
                        {item.video_title ?? item.video_id} · Submitted by {item.user_email}
                      </span>
                      <span className="capitalize font-medium text-[#15211d]">{item.status}</span>
                    </div>
                    <p className="text-[14px] leading-relaxed text-[#15211d]">{item.comment_text}</p>
                    <div className="flex flex-wrap items-center gap-4 text-[13px]">
                      <span>
                        Model: <strong>{SENTIMENT_LABELS[item.model_label]}</strong>
                      </span>
                      <span>
                        Suggested: <strong className="text-[#146c4b]">{SENTIMENT_LABELS[item.suggested_label]}</strong>
                      </span>
                      {item.note && <span className="text-[#51605b]">Note: {item.note}</span>}
                    </div>
                    {item.status === 'pending' && (
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handleReviewFeedback(item.id, 'accepted')}
                          className="rounded-xl bg-[#1f9d74] px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-[#198562] disabled:opacity-50"
                        >
                          Accept
                        </button>
                        <button
                          type="button"
                          disabled={busyAction}
                          onClick={() => handleReviewFeedback(item.id, 'rejected')}
                          className="rounded-xl border border-[#e8eeeb] bg-white px-3.5 py-1.5 text-[12.5px] font-medium text-[#9c2b1e] hover:bg-[#f4f8f5] disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
        </div>
      )}

      {/* Models Tab */}
      {tab === 'models' && (
        <div className="space-y-4">
          {gateRefusal && (
            <div
              role="alert"
              className="ci-card p-5 border-[#e8893a]/40 bg-[#e8893a]/10 space-y-3"
            >
              <div className="flex items-start gap-2.5 text-[#9c4c11]">
                <ShieldAlert className="h-5 w-5 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-[14px]">
                    Activation blocked for {gateRefusal.model.version}
                  </p>
                  <p className="mt-1 text-[13.5px]">{gateRefusal.message}</p>
                </div>
              </div>
              {gateRefusal.overrideAllowed && (
                <div>
                  <button
                    type="button"
                    onClick={() => {
                      setOverrideTarget(gateRefusal.model);
                      setOverrideReason('');
                      setOverrideStep('reason');
                    }}
                    className="rounded-xl border border-[#9c4c11]/40 bg-white px-4 py-2 text-[13px] font-semibold text-[#9c4c11] hover:bg-[#fbfcfb]"
                  >
                    Activate as unverified
                  </button>
                </div>
              )}
            </div>
          )}

          {modelsQuery.isLoading && <SkeletonBlock className="h-56 w-full rounded-2xl" />}
          {modelsQuery.isError && (
            <ErrorState
              title="Could not load models"
              message="Failed to query registered model artifacts."
              onRetry={() => modelsQuery.refetch()}
            />
          )}
          {!modelsQuery.isLoading && !modelsQuery.isError && (modelsQuery.data?.items.length ?? 0) > 0 && (
            <div className="ci-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-[13.5px]">
                  <thead>
                    <tr className="border-b border-[#e8eeeb] bg-[#f4f8f5] text-[12px] font-medium text-[#71817b]">
                      <th scope="col" className="py-3 pl-5 pr-3">Model / Version</th>
                      <th scope="col" className="py-3 px-3">Status</th>
                      <th scope="col" className="py-3 px-3">Label source</th>
                      <th scope="col" className="py-3 px-3 text-right">Accuracy</th>
                      <th scope="col" className="py-3 px-3 text-right">Macro F1</th>
                      <th scope="col" className="py-3 px-3">Verification</th>
                      <th scope="col" className="py-3 pl-3 pr-5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#e8eeeb]">
                    {(modelsQuery.data?.items ?? []).map((m) => (
                      <tr key={m.id} className="hover:bg-[#f4f8f5]/45">
                        <td className="py-3.5 pl-5 pr-3">
                          <p className="font-medium text-[#15211d]">{m.name}</p>
                          <p className="font-mono text-[12px] text-[#71817b]">{m.version}</p>
                        </td>
                        <td className="py-3.5 px-3 capitalize font-medium text-[#15211d]">
                          {m.status}
                        </td>
                        <td className="py-3.5 px-3 text-[#51605b]">{m.label_source ?? 'Awaiting evaluation'}</td>
                        <td className="py-3.5 px-3 text-right font-num">
                          {formatPercent(m.accuracy, 1)}
                        </td>
                        <td className="py-3.5 px-3 text-right font-num">
                          {m.macro_f1 !== null ? m.macro_f1.toFixed(3) : '—'}
                        </td>
                        <td className="py-3.5 px-3 whitespace-nowrap">
                          {m.target_verified ? (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-[#3dbb87]/12 px-2 py-0.5 text-[12px] font-medium text-[#146c4b]">
                              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Verified</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-lg bg-[#e8893a]/14 px-2 py-0.5 text-[12px] font-medium text-[#9c4c11]">
                              Unverified
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 pl-3 pr-5 text-right whitespace-nowrap">
                          {m.status === 'active' ? (
                            <span className="text-[12.5px] font-medium text-[#146c4b]">
                              Currently active
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={busyAction}
                              onClick={() => handleActivateModel(m)}
                              className="rounded-xl bg-[#1f9d74] px-3.5 py-1.5 text-[12.5px] font-medium text-white hover:bg-[#198562] disabled:opacity-50"
                            >
                              Activate
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Requeue Confirm Dialog */}
      <AccessibleDialog
        open={requeueTarget !== null}
        onClose={() => setRequeueTarget(null)}
        title={`Requeue run ${requeueTarget?.id ?? ''}?`}
        description={requeueTarget ? `Video: ${requeueTarget.video_title ?? requeueTarget.video_id}` : undefined}
      >
        <div className="space-y-4">
          <p className="text-[14px] text-[#51605b]">
            Re-enqueue this run to resume collection or scoring on the worker queue?
          </p>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setRequeueTarget(null)}
              className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={handleConfirmRequeue}
              className="rounded-xl bg-[#1f9d74] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#198562]"
            >
              Confirm requeue
            </button>
          </div>
        </div>
      </AccessibleDialog>

      {/* User Update Confirm Dialog */}
      <AccessibleDialog
        open={userActionConfirm !== null}
        onClose={() => setUserActionConfirm(null)}
        title={userActionConfirm?.title ?? ''}
        description={userActionConfirm?.description}
      >
        <div className="flex justify-end gap-3">
          <button
            type="button"
            onClick={() => setUserActionConfirm(null)}
            className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busyAction}
            onClick={handleConfirmUserUpdate}
            className="rounded-xl bg-[#1f9d74] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#198562]"
          >
            Confirm
          </button>
        </div>
      </AccessibleDialog>

      {/* Unverified Override Step 1: Written Audit Reason */}
      <AccessibleDialog
        open={overrideStep === 'reason'}
        onClose={() => setOverrideStep('closed')}
        title={`Override activation gate for ${overrideTarget?.version ?? ''}`}
        description="Provide a written audit reason (at least 20 characters). This action is logged."
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (overrideReason.trim().length < 20) return;
            setOverrideStep('confirm');
          }}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="override-reason-input"
              className="block text-[13px] font-medium text-[#15211d]"
            >
              Audit reason ({overrideReason.trim().length} / 20 minimum characters)
            </label>
            <textarea
              id="override-reason-input"
              rows={3}
              value={overrideReason}
              onChange={(e) => setOverrideReason(e.target.value)}
              placeholder="Explain why activating this unverified model is approved..."
              className="mt-1.5 w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-3 text-[13.5px] focus:border-[#1f9d74] focus:bg-white focus:outline-none"
            />
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setOverrideStep('closed')}
              className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={overrideReason.trim().length < 20}
              className="rounded-xl bg-[#9c4c11] px-4 py-2 text-[13.5px] font-medium text-white disabled:opacity-50"
            >
              Continue to confirmation
            </button>
          </div>
        </form>
      </AccessibleDialog>

      {/* Unverified Override Step 2: Second Confirmation */}
      <AccessibleDialog
        open={overrideStep === 'confirm'}
        onClose={() => setOverrideStep('closed')}
        title="Confirm unverified model activation"
        description={`You are about to activate unverified model ${overrideTarget?.version ?? ''} across the service.`}
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-3.5 text-[13px] text-[#51605b]">
            <p className="font-semibold text-[#15211d]">Recorded audit reason:</p>
            <p className="mt-1">{overrideReason.trim()}</p>
          </div>
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setOverrideStep('reason')}
              className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium"
            >
              Back
            </button>
            <button
              type="button"
              disabled={busyAction}
              onClick={handleConfirmOverrideActivate}
              className="rounded-xl bg-[#9c2b1e] px-4 py-2 text-[13.5px] font-medium text-white disabled:opacity-50"
            >
              {busyAction ? 'Activating...' : 'Activate as unverified'}
            </button>
          </div>
        </div>
      </AccessibleDialog>
    </div>
  );
}
