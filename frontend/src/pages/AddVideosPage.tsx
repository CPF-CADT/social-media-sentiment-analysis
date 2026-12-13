import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Plus,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  apiClient,
  ApiRequestError,
  createIdempotencyKey,
  formatDateTime,
  formatNumber,
  isActiveRunStatus,
  isCompletedRunStatus,
  mapErrorCodeMessage,
  type ImportInitResponse,
  type ImportMapping,
  type ImportMappingResponse,
  type RunBrief,
  type ValidateVideoItem,
} from '../api';
import { AccessibleDialog } from '../components/AccessibleDialog';
import { EmptyState, ErrorState } from '../components/StateBlocks';
import { StatusPill } from '../components/StatusPill';
import { VideoThumbnail } from '../components/VideoThumbnail';
import { usePageVisible } from '../hooks/useEnvironmentStatus';

const SAMPLE_URLS = [
  'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  'https://youtu.be/oHg5SJYRHA0',
  'https://www.youtube.com/shorts/aqz-KE-bpKQ',
].join('\n');

const SAMPLE_CSV_TEMPLATE = [
  'comment_id,text,published_at,like_count',
  'demo-1,"Template example: Clear explanation of the setup steps!",2025-02-15T10:30:00Z,14',
  'demo-2,"Template example: Which lens focal length was used here?",2025-02-15T12:15:00Z,3',
  'demo-3,"Template example: Audio levels dipped slightly in chapter two.",2025-02-16T08:05:00Z,6',
].join('\n');

const MAX_URLS = 25;

export function AddVideosPage() {
  const [activeTab, setActiveTab] = useState<'links' | 'csv'>('links');
  const isVisible = usePageVisible();
  const health = useQuery({queryKey: ['health'], queryFn: () => apiClient.getHealth()});
  const [pollFailed, setPollFailed] = useState(false);
  const queryClient = useQueryClient();

  const [trackedRuns, setTrackedRuns] = useState<RunBrief[]>([]);
  const pollStartedAtRef = useRef<number | null>(null);
  const [cancelTarget, setCancelTarget] = useState<RunBrief | null>(null);
  const [actionBusyRunId, setActionBusyRunId] = useState<string | null>(null);
  const [runActionError, setRunActionError] = useState<string | null>(null);

  // Load any active runs on mount so progress survives refresh
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    apiClient
      .getRuns(
        { status: 'queued,collecting,analyzing,aggregating,paused_quota', limit: 25 },
        { signal: controller.signal }
      )
      .then((res) => {
        if (!active || res.items.length === 0) return;
        setTrackedRuns((prev) => {
          const map = new Map(prev.map((r) => [r.id, r]));
          for (const item of res.items) map.set(item.id, item);
          return Array.from(map.values());
        });
        if (!pollStartedAtRef.current) {
          pollStartedAtRef.current = Date.now();
        }
      })
      .catch(() => {
        if (active) setRunActionError('Could not restore active jobs. Check History or reload this page.');
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, []);

  // Poll active runs: 3s initially, backing off to 10s after 2 minutes, pausing when hidden
  const hasPollableRuns = useMemo(
    () => trackedRuns.some((r) => isActiveRunStatus(r.status)),
    [trackedRuns]
  );

  useEffect(() => {
    if (!hasPollableRuns || !isVisible) return;

    if (!pollStartedAtRef.current) {
      pollStartedAtRef.current = Date.now();
    }

    let timeoutId: number | null = null;
    let cancelled = false;

    const tick = async () => {
      const activeToPoll = trackedRuns.filter((r) => isActiveRunStatus(r.status));
      if (activeToPoll.length === 0 || cancelled) return;

      try {
        const updated = await Promise.all(
          activeToPoll.map((r) => apiClient.getRunById(r.id))
        );
        if (cancelled) return;
        setPollFailed(false);
        const reachedTerminalState = updated.some(r => !isActiveRunStatus(r.status));
        setTrackedRuns((prev) => {
          const map = new Map(prev.map((r) => [r.id, r]));
          for (const item of updated) {
            map.set(item.id, item);
          }
          return Array.from(map.values());
        });
        if (reachedTerminalState) {
          void queryClient.invalidateQueries({queryKey: ['history-runs']});
          void queryClient.invalidateQueries({ queryKey: ['videos'] });
          void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
        }
      } catch {
        if (!cancelled) setPollFailed(true);
      }

      if (!cancelled) {
        const elapsedMs = Date.now() - (pollStartedAtRef.current ?? Date.now());
        const interval = elapsedMs >= 120_000 ? 10_000 : 3_000;
        timeoutId = window.setTimeout(() => void tick(), interval);
      }
    };

    const elapsedMs = Date.now() - (pollStartedAtRef.current ?? Date.now());
    const initialDelay = elapsedMs >= 120_000 ? 10_000 : 3_000;
    timeoutId = window.setTimeout(() => void tick(), initialDelay);

    return () => {
      cancelled = true;
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    };
  }, [hasPollableRuns, isVisible, trackedRuns, queryClient]);

  const handleRunQueued = (runs: RunBrief[]) => {
    pollStartedAtRef.current = Date.now();
    setTrackedRuns((prev) => {
      const map = new Map(prev.map((r) => [r.id, r]));
      for (const r of runs) map.set(r.id, r);
      return Array.from(map.values());
    });
  };

  const handleRetryRun = async (runId: string) => {
    setActionBusyRunId(runId);
    setRunActionError(null);
    try {
      const updated = await apiClient.retryRun(runId);
      pollStartedAtRef.current = Date.now();
      setTrackedRuns((prev) => prev.map((r) => (r.id === runId ? updated : r)));
    } catch (err) {
      setRunActionError(
        err instanceof ApiRequestError
          ? mapErrorCodeMessage(err.code, err.message, err.retryAfterSeconds)
          : 'Could not retry run.'
      );
    } finally {
      setActionBusyRunId(null);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    const runId = cancelTarget.id;
    setActionBusyRunId(runId);
    setRunActionError(null);
    try {
      const updated = await apiClient.cancelRun(runId);
      setTrackedRuns((prev) => prev.map((r) => (r.id === runId ? updated : r)));
      setCancelTarget(null);
      for (const key of ['dashboard', 'history-runs', 'videos']) {
        void queryClient.invalidateQueries({queryKey: [key]});
      }
    } catch (err) {
      setRunActionError(
        err instanceof ApiRequestError
          ? mapErrorCodeMessage(err.code, err.message, err.retryAfterSeconds)
          : 'Could not cancel run.'
      );
    } finally {
      setActionBusyRunId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 tabIndex={-1} className="font-display text-[28px] sm:text-[32px] font-bold tracking-tight text-[#15211d] focus:outline-none">
            Add Videos
          </h1>
          <p className="mt-1 text-[15px] text-[#71817b] max-w-2xl">
            Analyze YouTube comments you are authorized to process, or import a CSV comment export.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Import method"
          className="inline-flex rounded-xl bg-[#f4f8f5] p-1 border border-[#e8eeeb] self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'links'}
            onClick={() => setActiveTab('links')}
            className={`rounded-lg px-4 py-1.5 text-[13.5px] font-medium transition-colors whitespace-nowrap ${
              activeTab === 'links'
                ? 'bg-white text-[#15211d] shadow-[0_1px_2px_rgba(21,33,29,0.06)]'
                : 'text-[#51605b] hover:text-[#15211d]'
            }`}
          >
            Paste links
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'csv'}
            onClick={() => setActiveTab('csv')}
            className={`rounded-lg px-4 py-1.5 text-[13.5px] font-medium transition-colors whitespace-nowrap ${
              activeTab === 'csv'
                ? 'bg-white text-[#15211d] shadow-[0_1px_2px_rgba(21,33,29,0.06)]'
                : 'text-[#51605b] hover:text-[#15211d]'
            }`}
          >
            Import CSV
          </button>
        </div>
      </div>

      {health.isError ? <p role="alert">API unavailable. Analysis status is unknown.</p> :
        health.data?.analysis_ready === false && (
          <p role="status" className="ci-card p-4 text-sm text-[#9c4c11]">
            Analysis unavailable. {health.data.checks?.database !== 'ok' ? 'Database unavailable.' :
              health.data.checks?.redis !== 'ok' ? 'Redis unavailable.' :
              health.data.checks?.reconciler === 'unavailable' ? 'Job dispatcher offline.' :
              health.data.workers?.score !== 'ok' ? 'Scoring worker unavailable.' :
              'Model status: ' + health.data.model_state + '. CSV imports can be saved, but scoring will require a retry.'}
            {' '}<Link className="underline" to="/model">Check Model &amp; Health</Link>
          </p>
        )}
      {runActionError && !trackedRuns.length && <p role="alert">{runActionError}</p>}
      {pollFailed && hasPollableRuns && <p role="alert">Progress may be out of date. Retrying automatically.</p>}
      {activeTab === 'links' ? (
        <PasteLinksPanel onRunsQueued={handleRunQueued} />
      ) : (
        <CsvImportPanel onRunQueued={(run) => handleRunQueued([run])} />
      )}

      {/* Live Analysis Progress Section */}
      {trackedRuns.length > 0 && (
        <section
          aria-label="Analysis progress"
          aria-live="polite"
          className="ci-card overflow-hidden"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-[#e8eeeb]">
            <div>
              <h2 className="font-display text-[17px] font-semibold text-[#15211d]">
                Analysis progress ({trackedRuns.length})
              </h2>
              <p className="text-[13px] text-[#71817b]">
                Updates automatically while jobs run. You can also check History at any time.
              </p>
            </div>
            {trackedRuns.some((r) => isCompletedRunStatus(r.status)) && (
              <button
                type="button"
                onClick={() => setTrackedRuns((prev) => prev.filter((r) => isActiveRunStatus(r.status)))}
                className="text-[13px] font-medium text-[#1f9d74] hover:text-[#198562]"
              >
                Add more videos
              </button>
            )}
          </div>

          {runActionError && (
            <div role="alert" className="mx-6 mt-4 rounded-xl border border-[#9c2b1e]/25 bg-[#e8893a]/12 p-3 text-[13px] text-[#9c2b1e]">
              {runActionError}
            </div>
          )}

          <ul className="divide-y divide-[#e8eeeb]">
            {trackedRuns.map((run) => {
              const totalKnown = run.progress.reported_total !== null && run.progress.reported_total > 0;
              const pct = run.progress.percent ?? (totalKnown && run.status === 'analyzing'
                ? Math.round(100 * run.progress.scored / run.progress.reported_total!) : undefined);
              const isBusy = actionBusyRunId === run.id;
              return (
                <li key={run.id} className="px-6 py-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <StatusPill status={run.status} compact />
                        <span className="font-mono text-[12px] text-[#71817b]">{run.id}</span>
                        {run.stage && (
                          <span className="text-[13px] text-[#51605b]">{run.stage}</span>
                        )}
                      </div>
                      <p className="text-[12.5px] text-[#71817b]">
                        Collected{' '}
                        <span className="font-num font-medium text-[#15211d]">
                          {formatNumber(run.progress.collected)}
                        </span>
                        {totalKnown
                          ? ` of ${formatNumber(run.progress.reported_total)}`
                          : ''}{' '}
                        · Scored{' '}
                        <span className="font-num font-medium text-[#15211d]">
                          {formatNumber(run.progress.scored)}
                        </span>{' '}
                        · Requested {formatDateTime(run.requested_at)}
                      </p>
                    </div>

                    <div className="flex items-center gap-2.5">
                      {isCompletedRunStatus(run.status) && (
                        <Link
                          to={`/videos/${encodeURIComponent(run.video_id)}`}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#1f9d74] px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-[#198562]"
                        >
                          <span>View analysis</span>
                          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                      )}
                      {run.status === 'failed' && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleRetryRun(run.id)}
                          className="rounded-xl border border-[#e8eeeb] bg-white px-3.5 py-1.5 text-[13px] font-medium text-[#15211d] hover:bg-[#f4f8f5] disabled:opacity-50"
                        >
                          Retry
                        </button>
                      )}
                      {isActiveRunStatus(run.status) && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setCancelTarget(run)}
                          className="rounded-xl border border-[#e8eeeb] bg-white px-3.5 py-1.5 text-[13px] font-medium text-[#9c2b1e] hover:bg-[#e8893a]/10 disabled:opacity-50"
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>

                  {isActiveRunStatus(run.status) && run.status !== 'paused_quota' && (
                    <div
                      className="h-2 w-full overflow-hidden rounded-full bg-[#e8eeeb]"
                      role="progressbar"
                      aria-valuenow={pct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Run ${run.id} progress`}
                    >
                      {pct !== undefined ? (
                        <div
                          className="h-full rounded-full bg-[#1f9d74] transition-all"
                          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                        />
                      ) : (
                        <div className="h-full w-1/3 rounded-full bg-[#1f9d74] animate-pulse" />
                      )}
                    </div>
                  )}

                  {run.status === 'paused_quota' && (
                    <p className="rounded-xl border border-[#e8893a]/30 bg-[#e8893a]/10 px-3.5 py-2.5 text-[13px] text-[#9c4c11]">
                      {mapErrorCodeMessage('YOUTUBE_QUOTA_EXHAUSTED', undefined, null, run.resume_after)}
                    </p>
                  )}

                  {run.status === 'failed' && (
                    <p className="rounded-xl border border-[#9c2b1e]/25 bg-[#e8893a]/10 px-3.5 py-2.5 text-[13px] text-[#9c2b1e]">
                      {mapErrorCodeMessage(run.error_code)}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <AccessibleDialog
        open={cancelTarget !== null}
        onClose={() => setCancelTarget(null)}
        title="Cancel analysis run?"
        description="Cancellation is cooperative; comments scored so far remain in history."
      >
        <div className="flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={() => setCancelTarget(null)}
            className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium text-[#15211d]"
          >
            Keep running
          </button>
          <button
            type="button"
            disabled={actionBusyRunId !== null}
            onClick={handleConfirmCancel}
            className="rounded-xl bg-[#9c2b1e] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#822217]"
          >
            Confirm cancel
          </button>
        </div>
      </AccessibleDialog>
    </div>
  );
}

function PasteLinksPanel({
  onRunsQueued,
}: {
  onRunsQueued: (runs: RunBrief[]) => void;
}) {
  const queryClient = useQueryClient();
  const [inputText, setInputText] = useState('');
  const [validating, setValidating] = useState(false);
  const [validateError, setValidateError] = useState<{
    message: string;
    requestId?: string | null;
  } | null>(null);
  const [validationResults, setValidationResults] = useState<ValidateVideoItem[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<{
    message: string;
    requestId?: string | null;
  } | null>(null);
  const [submitOutcomeNote, setSubmitOutcomeNote] = useState<string | null>(null);
  const pendingKeyRef = useRef<string | null>(null);

  const rawLines = useMemo(
    () =>
      inputText
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean),
    [inputText]
  );

  const [validationAttempt, setValidationAttempt] = useState(0);
  const exceedsLimit = rawLines.length > MAX_URLS;

  useEffect(() => {
    setValidateError(null);
    setValidationResults([]);
    pendingKeyRef.current = null;
    if (rawLines.length === 0) {
      setValidationResults([]);
      setValidating(false);
      return;
    }
    if (exceedsLimit) {
      setValidationResults([]);
      setValidating(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setValidating(true);
      try {
        const res = await apiClient.validateVideos(rawLines, { signal: controller.signal });
        if (!controller.signal.aborted) {
          setValidationResults(res.results);
        }
      } catch (err) {
        if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
          return;
        }
        const apiErr = err instanceof ApiRequestError ? err : null;
        setValidateError({
          message: apiErr
            ? mapErrorCodeMessage(apiErr.code, apiErr.message, apiErr.retryAfterSeconds)
            : 'Validation request failed.',
          requestId: apiErr?.requestId,
        });
      } finally {
        if (!controller.signal.aborted) {
          setValidating(false);
        }
      }
    }, 400);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [rawLines, exceedsLimit, validationAttempt]);

  const validServerItems = useMemo(
    () => validationResults.filter((r) => r.status === 'valid'),
    [validationResults]
  );

  const retryValidation = () => setValidationAttempt(n => n + 1);

  const executeSubmit = async (idempotencyKey: string) => {
    const validUrls = validServerItems.map((v) => v.input);
    if (validUrls.length === 0 || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    setSubmitOutcomeNote(null);

    try {
      const res = await apiClient.addVideos(validUrls, true, { idempotencyKey });
      pendingKeyRef.current = null;
      const queuedRunIds = res.results
        .filter((r) => r.outcome === 'queued' && r.run_id)
        .map((r) => r.run_id!);

      if (queuedRunIds.length > 0) {
        const fetchedRuns = await Promise.all(
          queuedRunIds.map((rid) => apiClient.getRunById(rid))
        );
        onRunsQueued(fetchedRuns);
        setSubmitOutcomeNote(`${queuedRunIds.length} analysis job(s) queued.`);
      } else {
        setSubmitOutcomeNote('Submitted links were already added or rejected by the server.');
      }

      const accepted = new Set(res.results.filter(r => r.outcome !== 'rejected').map(r => r.input));
      setInputText(rawLines.filter(line => !accepted.has(line)).join('\n'));
      void queryClient.invalidateQueries({ queryKey: ['videos'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err) {
      const apiErr = err instanceof ApiRequestError ? err : null;
      setSubmitError({
        message: apiErr
          ? mapErrorCodeMessage(apiErr.code, apiErr.message, apiErr.retryAfterSeconds)
          : 'Could not submit video links.',
        requestId: apiErr?.requestId,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (validServerItems.length === 0 || submitting || exceedsLimit) return;
    const key = createIdempotencyKey();
    pendingKeyRef.current = key;
    void executeSubmit(key);
  };

  const handleRetrySubmit = () => {
    const key = pendingKeyRef.current ?? createIdempotencyKey();
    pendingKeyRef.current = key;
    void executeSubmit(key);
  };

  const statusLabelMap: Record<ValidateVideoItem['status'], string> = {
    valid: 'Valid — ready to queue',
    invalid_format: 'Invalid URL format',
    duplicate_in_request: 'Duplicate link in this request',
    already_added: 'Already added to workspace',
    unavailable: 'This video is private, deleted or unavailable.',
    comments_disabled: 'Comments are turned off on this video.',
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
      <form onSubmit={handleSubmit} className="ci-card p-6 lg:col-span-7 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="youtube-urls"
            className="font-display text-[15px] font-semibold text-[#15211d]"
          >
            YouTube video URLs (one per line, max {MAX_URLS})
          </label>
          <div className="flex items-center gap-3 text-[13px]">
            <button
              type="button"
              onClick={() => {
                setInputText(SAMPLE_URLS);
                setSubmitError(null);
              }}
              className="font-medium text-[#1f9d74] hover:text-[#198562]"
            >
              Insert sample links
            </button>
            {inputText.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setInputText('');
                  setValidationResults([]);
                  setSubmitError(null);
                }}
                className="inline-flex items-center gap-1 font-medium text-[#71817b] hover:text-[#15211d]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clear</span>
              </button>
            )}
          </div>
        </div>

        <textarea
          id="youtube-urls"
          rows={8}
          value={inputText}
          onChange={(e) => {
            setInputText(e.target.value);
            pendingKeyRef.current = null;
          }}
          placeholder="https://www.youtube.com/watch?v=..."
          spellCheck={false}
          className="w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-4 font-mono text-[13px] leading-relaxed text-[#15211d] placeholder:text-[#9aa8a2] focus:border-[#1f9d74] focus:bg-white focus:outline-none resize-y"
        />

        {exceedsLimit && (
          <p role="alert" className="text-[13px] font-medium text-[#9c2b1e]">
            Limit {MAX_URLS} URLs per submission (currently {rawLines.length} lines).
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e8eeeb] pt-4">
          <div className="flex items-center gap-2 text-[13.5px] text-[#51605b]">
            {validating && <Loader2 className="h-4 w-4 animate-spin text-[#1f9d74]" aria-hidden="true" />}
            <span>
              <span className="font-num font-semibold text-[#15211d]">{rawLines.length}</span>{' '}
              submitted,{' '}
              <span className="font-num font-semibold text-[#146c4b]">
                {validServerItems.length}
              </span>{' '}
              valid
            </span>
          </div>

          <button
            type="submit"
            disabled={validServerItems.length === 0 || submitting || validating || exceedsLimit}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1f9d74] px-5 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-[#198562] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>Queueing...</span>
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Start analysis</span>
              </>
            )}
          </button>
        </div>

        {submitOutcomeNote && (
          <div role="status" className="rounded-xl border border-[#1f9d74]/25 bg-[#1f9d74]/8 px-4 py-3 text-[13px] text-[#146c4b]">
            {submitOutcomeNote}
          </div>
        )}
      </form>

      <div className="lg:col-span-5 space-y-4">
        {validateError && (
          <ErrorState
            title="Validation failed"
            message={validateError.message}
            requestId={validateError.requestId}
            onRetry={retryValidation}
          />
        )}

        {submitError && (
          <ErrorState
            title="Submission failed"
            message={submitError.message}
            requestId={submitError.requestId}
            onRetry={handleRetrySubmit}
          />
        )}

        {!validateError && validationResults.length > 0 && (
          <div className="ci-card overflow-hidden">
            <div className="px-5 py-4 border-b border-[#e8eeeb]">
              <h2 className="font-display text-[16px] font-semibold text-[#15211d]">
                Server validation ({validationResults.length})
              </h2>
            </div>
            <ul className="divide-y divide-[#e8eeeb] max-h-[420px] overflow-y-auto">
              {validationResults.map((row, idx) => (
                <li key={`${idx}-${row.input}`} className="p-4 flex items-start gap-3">
                  {row.thumbnail_url && (
                    <VideoThumbnail
                      src={row.thumbnail_url}
                      title={row.title ?? row.input}
                      className="w-20 shrink-0"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5 text-[12.5px] font-semibold">
                      {row.status === 'valid' ? (
                        <CheckCircle2 className="h-4 w-4 text-[#146c4b] shrink-0" aria-hidden="true" />
                      ) : (
                        <AlertCircle className="h-4 w-4 text-[#9c4c11] shrink-0" aria-hidden="true" />
                      )}
                      <span
                        className={
                          row.status === 'valid' ? 'text-[#146c4b]' : 'text-[#9c4c11]'
                        }
                      >
                        {row.reason_code ? mapErrorCodeMessage(row.reason_code, statusLabelMap[row.status]) : statusLabelMap[row.status]}
                      </span>
                    </div>
                    <button type="button" className="text-xs underline" disabled={submitting}
                      onClick={() => setInputText(rawLines.filter((_, i) => i !== idx).join('\n'))}>
                      Remove link {idx + 1}
                    </button>
                    {row.title && (
                      <p className="text-[13.5px] font-medium text-[#15211d] line-clamp-1">
                        {row.title}
                      </p>
                    )}
                    <p className="font-mono text-[12px] text-[#71817b] break-all">{row.input}</p>
                    {row.status === 'already_added' && row.existing_video_id && (
                      <Link
                        to={`/videos/${encodeURIComponent(row.existing_video_id)}`}
                        className="inline-block text-[12.5px] font-medium text-[#1f9d74] hover:underline"
                      >
                        Open existing analysis
                      </Link>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {!validateError && validationResults.length === 0 && (
          <EmptyState
            title="No links pasted yet"
            description="Paste YouTube video URLs on the left to check format, duplicates, and comment availability with the server."
          />
        )}
      </div>
    </div>
  );
}

function CsvImportPanel({ onRunQueued }: { onRunQueued: (run: RunBrief) => void }) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [destinationMode, setDestinationMode] = useState<'new' | 'existing'>('new');
  const [datasetTitle, setDatasetTitle] = useState('');
  const [existingVideoId, setExistingVideoId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<{ message: string; requestId?: string | null } | null>(null);

  const [importSession, setImportSession] = useState<ImportInitResponse | null>(null);
  const [mapping, setMapping] = useState<ImportMapping>({
    text: '',
    comment_id: null,
    published_at: null,
    like_count: null,
  });
  const [validatingMap, setValidatingMap] = useState(false);
  const [mappingValidation, setMappingValidation] = useState<ImportMappingResponse | null>(null);
  const [committing, setCommitting] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const commitKeyRef = useRef<string | null>(null);

  const existingVideosQuery = useQuery({
    queryKey: ['videos', 'for-import'],
    queryFn: () => apiClient.getVideos({ limit: 50 }),
    staleTime: 60_000,
  });

  const handleDownloadSample = () => {
    const blob = new Blob([SAMPLE_CSV_TEMPLATE], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'creator-insights-sample-template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleFileChosen = (chosen: File | null) => {
    setUploadError(null);
    if (!chosen) return;
    if (!chosen.name.toLowerCase().endsWith('.csv') && chosen.type !== 'text/csv') {
      setUploadError({ message: 'Please choose a .csv file.' });
      return;
    }
    if (chosen.size > 10 * 1024 * 1024) {
      setUploadError({ message: 'CSV file exceeds the 10 MB size limit.' });
      return;
    }
    setFile(chosen);
  };

  const handleUpload = async () => {
    if (!file || uploading) return;
    if (destinationMode === 'new' && !datasetTitle.trim()) {
      setUploadError({ message: 'Enter a dataset title for this CSV import.' });
      return;
    }
    if (destinationMode === 'existing' && !existingVideoId) {
      setUploadError({ message: 'Select an existing video to attach these comments.' });
      return;
    }

    setUploading(true);
    setUploadError(null);
    try {
      const init = await apiClient.createImport(file, {
        videoId: destinationMode === 'existing' ? existingVideoId : undefined,
        title: destinationMode === 'new' ? datasetTitle.trim() : undefined,
      });
      setImportSession(init);
      setMapping({
        text: init.suggested_mapping.text ?? init.detected_columns[0] ?? '',
        comment_id: init.suggested_mapping.comment_id ?? null,
        published_at: init.suggested_mapping.published_at ?? null,
        like_count: init.suggested_mapping.like_count ?? null,
      });
      setStep(2);
    } catch (err) {
      const apiErr = err instanceof ApiRequestError ? err : null;
      setUploadError({
        message: apiErr
          ? mapErrorCodeMessage(apiErr.code, apiErr.message, apiErr.retryAfterSeconds)
          : 'Could not upload and inspect CSV file.',
        requestId: apiErr?.requestId,
      });
    } finally {
      setUploading(false);
    }
  };

  const handleSaveMapping = async () => {
    if (!importSession || !mapping.text || validatingMap) return;
    setValidatingMap(true);
    setUploadError(null);
    try {
      const res = await apiClient.updateImportMapping(importSession.id, mapping);
      setMappingValidation(res);
      setStep(3);
    } catch (err) {
      const apiErr = err instanceof ApiRequestError ? err : null;
      setUploadError({
        message: apiErr
          ? mapErrorCodeMessage(apiErr.code, apiErr.message)
          : 'Could not validate column mapping.',
        requestId: apiErr?.requestId,
      });
    } finally {
      setValidatingMap(false);
    }
  };

  const handleCommit = async () => {
    if (!importSession || committing || !mappingValidation || mappingValidation.valid_rows === 0) {
      return;
    }
    setCommitting(true);
    setCommitError(null);
    const key = commitKeyRef.current ?? createIdempotencyKey();
    commitKeyRef.current = key;
    try {
      const run = await apiClient.commitImport(importSession.id, { idempotencyKey: key });
      commitKeyRef.current = null;
      onRunQueued(run);
      setStep(4);
      void queryClient.invalidateQueries({ queryKey: ['videos'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err) {
      const apiErr = err instanceof ApiRequestError ? err : null;
      setCommitError(
        apiErr
          ? `${mapErrorCodeMessage(apiErr.code, apiErr.message)}${
              apiErr.requestId ? ` (Request ID: ${apiErr.requestId})` : ''
            }`
          : 'Failed to commit CSV import.'
      );
    } finally {
      setCommitting(false);
    }
  };

  const stepLabels = ['1. Upload CSV', '2. Map columns', '3. Review', '4. Queue run'];

  return (
    <div className="ci-card p-6 space-y-6">
      <nav aria-label="CSV import steps" className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {stepLabels.map((label, idx) => {
          const stepNum = idx + 1;
          const active = step === stepNum;
          const done = step > stepNum;
          return (
            <div
              key={label}
              className={`rounded-xl border px-3 py-2 text-[12.5px] font-medium ${
                active
                  ? 'border-[#1f9d74] bg-[#1f9d74]/8 text-[#146c4b]'
                  : done
                    ? 'border-[#e8eeeb] bg-[#f4f8f5] text-[#15211d]'
                    : 'border-[#e8eeeb] bg-[#fbfcfb] text-[#71817b]'
              }`}
            >
              {label}
            </div>
          );
        })}
      </nav>

      {step === 1 && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[17px] font-semibold text-[#15211d]">
                Upload a CSV comment export
              </h2>
              <p className="text-[13px] text-[#71817b]">
                UTF-8 .csv up to 10 MB and 100,000 rows. Rows without text are skipped.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadSample}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#e8eeeb] bg-white px-3.5 py-2 text-[13px] font-medium text-[#15211d] hover:bg-[#f4f8f5]"
            >
              <Download className="h-4 w-4 text-[#1f9d74]" aria-hidden="true" />
              <span>Download sample template CSV</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-[13px] font-semibold text-[#15211d]">
                Destination
              </label>
              <div className="mt-1.5 flex gap-2">
                <button
                  type="button"
                  onClick={() => setDestinationMode('new')}
                  className={`flex-1 rounded-xl border px-3 py-2 text-[13px] font-medium ${
                    destinationMode === 'new'
                      ? 'border-[#1f9d74] bg-[#1f9d74]/8 text-[#146c4b]'
                      : 'border-[#e8eeeb] bg-[#fbfcfb] text-[#51605b]'
                  }`}
                >
                  New CSV dataset
                </button>
                <button
                  type="button"
                  onClick={() => setDestinationMode('existing')}
                  className={`flex-1 rounded-xl border px-3 py-2 text-[13px] font-medium ${
                    destinationMode === 'existing'
                      ? 'border-[#1f9d74] bg-[#1f9d74]/8 text-[#146c4b]'
                      : 'border-[#e8eeeb] bg-[#fbfcfb] text-[#51605b]'
                  }`}
                >
                  Attach to video
                </button>
              </div>
            </div>

            {destinationMode === 'new' ? (
              <div>
                <label
                  htmlFor="csv-dataset-title"
                  className="block text-[13px] font-semibold text-[#15211d]"
                >
                  Dataset title
                </label>
                <input
                  id="csv-dataset-title"
                  type="text"
                  value={datasetTitle}
                  onChange={(e) => setDatasetTitle(e.target.value)}
                  placeholder="e.g. Q2 Community Survey Export"
                  className="mt-1.5 w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3.5 py-2 text-[14px] text-[#15211d] focus:border-[#1f9d74] focus:bg-white focus:outline-none"
                />
              </div>
            ) : (
              <div>
                <label
                  htmlFor="csv-existing-video"
                  className="block text-[13px] font-semibold text-[#15211d]"
                >
                  Target video
                </label>
                <select
                  id="csv-existing-video"
                  value={existingVideoId}
                  onChange={(e) => setExistingVideoId(e.target.value)}
                  className="mt-1.5 w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3.5 py-2 text-[14px] text-[#15211d]"
                >
                  <option value="">Select a video...</option>
                  {(existingVideosQuery.data?.items ?? []).filter(v => v.source === 'csv_dataset').map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.title ?? v.id}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFileChosen(e.dataTransfer.files[0] ?? null);
            }}
            className="rounded-2xl border-2 border-dashed border-[#d7e2dc] bg-[#fbfcfb] p-8 text-center space-y-3"
          >
            <FileSpreadsheet className="mx-auto h-8 w-8 text-[#1f9d74]" aria-hidden="true" />
            <div>
              <label
                htmlFor="csv-file-input"
                className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5]"
              >
                <Upload className="h-4 w-4 text-[#1f9d74]" aria-hidden="true" />
                <span>{file ? 'Choose another CSV file' : 'Select CSV file'}</span>
              </label>
              <input
                id="csv-file-input"
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => handleFileChosen(e.target.files?.[0] ?? null)}
                className="sr-only"
              />
            </div>
            <p className="text-[13px] text-[#71817b]">
              {file ? `${file.name} (${Math.round(file.size / 1024)} KB)` : 'Or drag and drop a .csv file here'}
            </p>
          </div>

          {uploadError && (
            <div role="alert" className="rounded-xl border border-[#9c2b1e]/25 bg-[#e8893a]/12 p-3.5 text-[13px] text-[#9c2b1e]">
              {uploadError.message}
              {uploadError.requestId && ` (Request ID: ${uploadError.requestId})`}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="button"
              disabled={!file || uploading}
              onClick={handleUpload}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1f9d74] px-5 py-2.5 text-[14px] font-medium text-white hover:bg-[#198562] disabled:opacity-50"
            >
              {uploading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{uploading ? 'Checking file...' : 'Upload & inspect columns'}</span>
            </button>
          </div>
        </div>
      )}

      {step === 2 && importSession && (
        <div className="space-y-5">
          <div>
            <h2 className="font-display text-[17px] font-semibold text-[#15211d]">
              Map CSV columns ({formatNumber(importSession.row_count)} rows detected)
            </h2>
            <p className="text-[13px] text-[#71817b]">
              Choose which column contains comment text. Preview shows the first 5 rows.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label htmlFor="map-text" className="block text-[12.5px] font-semibold text-[#15211d]">
                Comment text (required)
              </label>
              <select
                id="map-text"
                value={mapping.text}
                onChange={(e) => setMapping((prev) => ({ ...prev, text: e.target.value }))}
                className="mt-1 w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-2 text-[13.5px]"
              >
                {importSession.detected_columns.map((col) => (
                  <option key={col} value={col}>
                    {col}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="map-cid" className="block text-[12.5px] font-semibold text-[#15211d]">
                Comment ID (optional)
              </label>
              <select
                id="map-cid"
                value={mapping.comment_id ?? ''}
                onChange={(e) =>
                  setMapping((prev) => ({ ...prev, comment_id: e.target.value || null }))
                }
                className="mt-1 w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-2 text-[13.5px]"
              >
                <option value="">None</option>
                {importSession.detected_columns.map((col) => (
                  <option key={col} value={col}>
                    {col}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="map-date" className="block text-[12.5px] font-semibold text-[#15211d]">
                Published timestamp (optional)
              </label>
              <select
                id="map-date"
                value={mapping.published_at ?? ''}
                onChange={(e) =>
                  setMapping((prev) => ({ ...prev, published_at: e.target.value || null }))
                }
                className="mt-1 w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-2 text-[13.5px]"
              >
                <option value="">None</option>
                {importSession.detected_columns.map((col) => (
                  <option key={col} value={col}>
                    {col}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="map-likes" className="block text-[12.5px] font-semibold text-[#15211d]">
                Likes count (optional)
              </label>
              <select
                id="map-likes"
                value={mapping.like_count ?? ''}
                onChange={(e) =>
                  setMapping((prev) => ({ ...prev, like_count: e.target.value || null }))
                }
                className="mt-1 w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-2 text-[13.5px]"
              >
                <option value="">None</option>
                {importSession.detected_columns.map((col) => (
                  <option key={col} value={col}>
                    {col}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#e8eeeb]">
            <table className="w-full border-collapse text-left text-[12.5px]">
              <thead>
                <tr className="bg-[#f4f8f5] border-b border-[#e8eeeb] text-[#71817b]">
                  {importSession.detected_columns.map((col) => (
                    <th key={col} scope="col" className="px-3.5 py-2 font-medium">
                      {col}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e8eeeb]">
                {importSession.preview_rows.map((row, idx) => (
                  <tr key={idx}>
                    {importSession.detected_columns.map((col) => (
                      <td key={col} className="px-3.5 py-2 text-[#15211d] max-w-[260px] truncate">
                        {row[col] ?? ''}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {uploadError && (
            <div role="alert" className="rounded-xl border border-[#9c2b1e]/25 bg-[#e8893a]/12 p-3 text-[13px] text-[#9c2b1e]">
              {uploadError.message}
            </div>
          )}

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium text-[#15211d]"
            >
              Back
            </button>
            <button
              type="button"
              disabled={!mapping.text || validatingMap}
              onClick={handleSaveMapping}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1f9d74] px-5 py-2 text-[13.5px] font-medium text-white hover:bg-[#198562] disabled:opacity-50"
            >
              {validatingMap && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>Validate mapping</span>
            </button>
          </div>
        </div>
      )}

      {step === 3 && mappingValidation && (
        <div className="space-y-5">
          <div>
            <h2 className="font-display text-[17px] font-semibold text-[#15211d]">
              Review validation summary
            </h2>
            <p className="text-[13px] text-[#71817b]">
              Rows without text are skipped. Duplicates are detected by comment ID when mapped,
              otherwise by identical text, timestamp, and author fields (limit 100,000 rows).
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-4">
              <p className="text-[12px] font-medium text-[#146c4b]">Valid rows</p>
              <p className="mt-1 font-num text-[26px] font-bold text-[#15211d]">
                {formatNumber(mappingValidation.valid_rows)}
              </p>
            </div>
            <div className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-4">
              <p className="text-[12px] font-medium text-[#9c4c11]">Invalid / empty rows</p>
              <p className="mt-1 font-num text-[26px] font-bold text-[#15211d]">
                {formatNumber(mappingValidation.invalid_rows)}
              </p>
            </div>
            <div className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-4">
              <p className="text-[12px] font-medium text-[#51605b]">Duplicate rows skipped</p>
              <p className="mt-1 font-num text-[26px] font-bold text-[#15211d]">
                {formatNumber(mappingValidation.duplicate_rows)}
              </p>
            </div>
          </div>

          {mappingValidation.warnings.map((w, idx) => (
            <p
              key={idx}
              className="rounded-xl border border-[#e8893a]/30 bg-[#e8893a]/10 px-4 py-3 text-[13px] text-[#9c4c11]"
            >
              {w}
            </p>
          ))}

          {mappingValidation.errors.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-[#e8eeeb]">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="bg-[#f4f8f5] border-b border-[#e8eeeb] text-[#71817b]">
                    <th scope="col" className="px-4 py-2 font-medium">Row</th>
                    <th scope="col" className="px-4 py-2 font-medium">Code</th>
                    <th scope="col" className="px-4 py-2 font-medium">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e8eeeb]">
                  {mappingValidation.errors.map((err) => (
                    <tr key={`${err.row_number}-${err.code}`}>
                      <td className="px-4 py-2 font-num">{err.row_number}</td>
                      <td className="px-4 py-2 font-mono text-[12px]">{err.code}</td>
                      <td className="px-4 py-2 text-[#51605b]">{err.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {mappingValidation.valid_rows === 0 && (
            <p role="alert" className="text-[13px] font-semibold text-[#9c2b1e]">
              Zero valid rows remain after validation. Fix your mapping or CSV file before committing.
            </p>
          )}

          {commitError && (
            <div role="alert" className="rounded-xl border border-[#9c2b1e]/25 bg-[#e8893a]/12 p-3 text-[13px] text-[#9c2b1e]">
              {commitError}
            </div>
          )}

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setStep(2)}
              className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium text-[#15211d]"
            >
              Back
            </button>
            <button
              type="button"
              disabled={mappingValidation.valid_rows === 0 || committing}
              onClick={handleCommit}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1f9d74] px-5 py-2 text-[13.5px] font-medium text-white hover:bg-[#198562] disabled:opacity-50"
            >
              {committing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>Commit & start analysis</span>
            </button>
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="space-y-4 py-4">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="h-6 w-6 text-[#1f9d74] shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <h2 className="font-display text-[17px] font-semibold text-[#15211d]">
                CSV import queued
              </h2>
              <p className="mt-1 text-[13.5px] text-[#51605b]">
                Watch the live progress card below or import another CSV dataset.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                setStep(1);
                setFile(null);
                setDatasetTitle('');
                setImportSession(null);
                setMappingValidation(null);
              }}
              className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5]"
            >
              Import another CSV
            </button>
            <Link
              to="/videos"
              className="rounded-xl bg-[#1f9d74] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#198562]"
            >
              Go to My Videos
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
