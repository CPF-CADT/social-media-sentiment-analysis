import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  Download,
  FlaskConical,
  Info,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import {
  apiClient,
  ApiRequestError,
  buildPlaygroundCsv,
  formatNumber,
  mapErrorCodeMessage,
  SENTIMENT_DISPLAY_ORDER,
  SENTIMENT_LABELS,
  type PredictBatchResponse,
  type PredictionResult,
  type PredictJobResponse,
  type PredictSingleResponse,
} from '../api';
import { SentimentLabel } from '../components/SentimentLabel';
import { EmptyState, ErrorState } from '../components/StateBlocks';
import { StatusPill } from '../components/StatusPill';
import { SENTIMENT_COLORS } from '../constants/sentiment';
import { usePageVisible } from '../hooks/useEnvironmentStatus';

const SINGLE_SOFT_LIMIT = 5_000;
const BATCH_LINE_LIMIT = 100;

const SINGLE_EXAMPLES: { label: string; text: string }[] = [
  {
    label: 'Positive tutorial praise',
    text: 'This breakdown saved me hours of trial and error — easily the clearest audio tutorial on YouTube.',
  },
  {
    label: 'Neutral gear question',
    text: 'Which microphone boom arm and shock mount are you using at 06:45?',
  },
  {
    label: 'Negative audio critique',
    text: 'The background music was way too loud and the sponsor pacing felt really rushed.',
  },
  {
    label: 'Khmer script sample',
    text: 'វីដេអូនេះល្អណាស់ សូមអរគុណសម្រាប់ការចែករំលែក',
  },
  {
    label: 'Emoji & link only',
    text: '🔥🔥🔥 https://youtu.be/dQw4w9WgXcQ 04:12',
  },
];

const BATCH_EXAMPLE_LINES = [
  'Loved the side-by-side raw vs processed comparison!',
  'Could you share the compressor threshold settings?',
  'Honestly disappointed, the background music drowned out your voice.',
  'វីដេអូនេះល្អណាស់',
  '🔥🔥 https://youtu.be/dQw4w9WgXcQ',
];

function nonScoredReason(status: PredictionResult['status']): string {
  switch (status) {
    case 'unscorable_empty':
      return 'There is no text to analyze after removing links, emojis and timestamps.';
    case 'unsupported_language':
      return 'This text appears to use a script the model does not support (for example Khmer). No sentiment is given.';
    case 'error':
      return 'This text could not be scored.';
    default:
      return '';
  }
}

function outcomeStatusLabel(status: PredictionResult['status']): string {
  switch (status) {
    case 'scored':
      return 'Scored';
    case 'unscorable_empty':
      return 'No text to analyze';
    case 'unsupported_language':
      return 'Unsupported language';
    case 'error':
      return 'Error';
  }
}

export function TryModelPage() {
  const isVisible = usePageVisible();
  const [mode, setMode] = useState<'single' | 'batch'>('single');
  const [singleText, setSingleText] = useState('');
  const [batchText, setBatchText] = useState('');
  const [singleResult, setSingleResult] = useState<PredictSingleResponse | null>(null);
  const [batchResult, setBatchResult] = useState<{
    texts: string[];
    response: PredictBatchResponse;
  } | null>(null);
  const [expandedRows, setExpandedRows] = useState<Record<number, boolean>>({});
  const [retryCountdown, setRetryCountdown] = useState(0);
  const [asyncJobId, setAsyncJobId] = useState<string | null>(null);
  const [jobPages, setJobPages] = useState<string[]>(['0']);

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: () => apiClient.getHealth(),
    staleTime: 30_000,
  });

  useEffect(() => {
    if (retryCountdown <= 0) return;
    const timer = window.setInterval(() => {
      setRetryCountdown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryCountdown]);

  const singleMutation = useMutation({
    mutationFn: (text: string) => apiClient.predictSingle(text),
    onSuccess: (data) => {
      setSingleResult(data);
    },
    onError: (err) => {
      if (err instanceof ApiRequestError && err.status === 429) {
        setRetryCountdown(err.retryAfterSeconds ?? 10);
      }
    },
  });

  const batchMutation = useMutation({
    mutationFn: (texts: string[]) => apiClient.predictBatch(texts),
    onSuccess: (data, variables) => {
      setBatchResult({ texts: variables, response: data });
      setExpandedRows({});
    },
    onError: (err) => {
      if (err instanceof ApiRequestError && err.status === 429) {
        setRetryCountdown(err.retryAfterSeconds ?? 10);
      }
    },
  });

  const jobMutation = useMutation({
    mutationFn: (texts: string[]) => apiClient.createPredictJob(texts),
    onSuccess: (job) => {
      setJobPages(['0']);
      setBatchResult(null);
      setAsyncJobId(job.id);
    },
  });

  const jobPollQuery = useQuery<PredictJobResponse>({
    queryKey: ['predict-job', asyncJobId, jobPages.at(-1)],
    queryFn: ({signal}) => apiClient.getPredictJob(asyncJobId!, {signal, cursor: jobPages.at(-1)}),
    gcTime: 0,
    enabled: Boolean(asyncJobId),
    refetchInterval: (query) => {
      if (!isVisible || query.state.error) return false;
      const status = query.state.data?.status;
      return status === 'completed' || status === 'failed' || status === 'cancelled'
        ? false
        : 2_500;
    },
  });

  const batchLines = useMemo(
    () =>
      batchText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean),
    [batchText]
  );

  const isBatchOverLimit = batchLines.length > BATCH_LINE_LIMIT;
  const isSingleOverSoftLimit = singleText.length > SINGLE_SOFT_LIMIT;

  const activeError =
    mode === 'single' ? singleMutation.error : batchMutation.error ?? jobMutation.error ?? jobPollQuery.error;

  const handleSingleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (singleMutation.isPending || retryCountdown > 0) return;
    singleMutation.mutate(singleText);
  };

  const handleBatchSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (
      batchLines.length === 0 ||
      isBatchOverLimit ||
      batchMutation.isPending ||
      retryCountdown > 0
    ) {
      return;
    }
    setAsyncJobId(null);
    batchMutation.mutate(batchLines);
  };

  const batchSummary = useMemo(() => {
    if (!batchResult) return null;
    const counts = {
      positive: 0,
      neutral: 0,
      negative: 0,
      unsupported_language: 0,
      unscorable_empty: 0,
      error: 0,
    };
    for (const item of batchResult.response.items) {
      if (item.status === 'scored' && item.label) {
        counts[item.label] += 1;
      } else if (item.status === 'unsupported_language') {
        counts.unsupported_language += 1;
      } else if (item.status === 'unscorable_empty') {
        counts.unscorable_empty += 1;
      } else {
        counts.error += 1;
      }
    }
    return counts;
  }, [batchResult]);

  const handleDownloadCsv = () => {
    if (!batchResult) return;
    const rows = batchResult.texts.map((text, idx) => {
      const item = batchResult.response.items[idx] ?? {
        status: 'error' as const,
        label: null,
        confidence: null,
        probabilities: null,
        low_confidence: false,
      };
      return {
        text,
        label: item.status === 'scored' && item.label ? SENTIMENT_LABELS[item.label] : '',
        confidence:
          item.status === 'scored' && item.confidence !== null
            ? `${(item.confidence * 100).toFixed(1)}%`
            : '',
        status: outcomeStatusLabel(item.status),
      };
    });
    const csv = buildPlaygroundCsv(rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'playground-predictions.csv';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  const renderErrorBanner = () => {
    if (!activeError) return null;
    const apiErr = activeError instanceof ApiRequestError ? activeError : null;
    const msg =
      retryCountdown > 0
        ? `Too many requests. Try again in ${retryCountdown} seconds.`
        : apiErr
          ? mapErrorCodeMessage(apiErr.code, apiErr.message, apiErr.retryAfterSeconds)
          : 'Prediction failed.';
    return (
      <ErrorState
        title={apiErr?.code === 'MODEL_UNAVAILABLE' ? 'Model service unavailable' : 'Prediction error'}
        message={msg}
        code={apiErr?.code}
        requestId={apiErr?.requestId}
        onRetry={
          retryCountdown > 0
            ? undefined
            : () => {
                if (mode === 'single') handleSingleSubmit();
                else handleBatchSubmit();
              }
        }
      />
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1
            tabIndex={-1}
            className="font-display text-[28px] sm:text-[32px] font-bold tracking-tight text-[#15211d] focus:outline-none"
          >
            Try the Model
          </h1>
          <p className="mt-1 text-[15px] text-[#71817b] max-w-2xl">
            Test the live sentiment classifier on single comments or batches up to 100 lines.
          </p>
        </div>

        {healthQuery.data && (
          <div className="rounded-xl border border-[#e8eeeb] bg-white px-3.5 py-2 text-[12.5px] text-[#51605b] whitespace-nowrap">
            {healthQuery.data.model_loaded ? (
              <>
                Active model:{' '}
                <span className="font-mono font-semibold text-[#15211d]">
                  {healthQuery.data.model_version}
                </span>
              </>
            ) : (
              <span className="font-semibold text-[#9c4c11]">Model currently unavailable</span>
            )}
          </div>
        )}
      </div>

      {healthQuery.data && !healthQuery.data.model_loaded && (
        <div
          role="alert"
          className="rounded-xl border border-[#e8893a]/35 bg-[#e8893a]/10 px-4 py-3 text-[13.5px] text-[#9c4c11]"
        >
          The analysis service is not available right now. Prediction requests may return 503 until
          a model loads.
        </div>
      )}

      {/* Mode Tabs */}
      <div
        role="tablist"
        aria-label="Prediction mode"
        className="inline-flex rounded-xl border border-[#e8eeeb] bg-[#f4f8f5] p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'single'}
          onClick={() => {
            setMode('single');
            setRetryCountdown(0);
          }}
          className={`rounded-lg px-4 py-1.5 text-[13.5px] font-medium transition-colors ${
            mode === 'single'
              ? 'bg-white text-[#15211d] shadow-xs'
              : 'text-[#51605b] hover:text-[#15211d]'
          }`}
        >
          Single comment
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'batch'}
          onClick={() => {
            setMode('batch');
            setRetryCountdown(0);
          }}
          className={`rounded-lg px-4 py-1.5 text-[13.5px] font-medium transition-colors ${
            mode === 'batch'
              ? 'bg-white text-[#15211d] shadow-xs'
              : 'text-[#51605b] hover:text-[#15211d]'
          }`}
        >
          Batch (up to 100)
        </button>
      </div>

      {mode === 'single' ? (
        <div className="space-y-6">
          <form onSubmit={handleSingleSubmit} className="ci-card p-6 space-y-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[13px] font-medium text-[#71817b]">Examples</span>
                {singleText.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSingleText('');
                      setSingleResult(null);
                      singleMutation.reset();
                    }}
                    className="inline-flex items-center gap-1 text-[13px] font-medium text-[#71817b] hover:text-[#15211d]"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                {SINGLE_EXAMPLES.map((ex) => (
                  <button
                    key={ex.label}
                    type="button"
                    onClick={() => {
                      setSingleText(ex.text);
                      singleMutation.reset();
                    }}
                    className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-1.5 text-[12.5px] font-medium text-[#15211d] hover:border-[#1f9d74]/50 hover:bg-[#f4f8f5]"
                  >
                    {ex.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="single-comment-input"
                  className="font-display text-[15px] font-semibold text-[#15211d]"
                >
                  Comment text
                </label>
                <span
                  className={`font-num text-[12.5px] font-medium ${
                    isSingleOverSoftLimit ? 'text-[#9c4c11]' : 'text-[#71817b]'
                  }`}
                >
                  {formatNumber(singleText.length)} / {formatNumber(SINGLE_SOFT_LIMIT)} characters
                </span>
              </div>
              <textarea
                id="single-comment-input"
                rows={4}
                value={singleText}
                disabled={singleMutation.isPending}
                onChange={(e) => setSingleText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    handleSingleSubmit();
                  }
                }}
                placeholder="Paste a comment to classify (Ctrl+Enter or Cmd+Enter to analyze)..."
                className="w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-4 text-[14px] text-[#15211d] placeholder:text-[#9aa8a2] focus:border-[#1f9d74] focus:bg-white focus:outline-none disabled:opacity-60"
              />
              {isSingleOverSoftLimit && (
                <p className="text-[12.5px] text-[#9c4c11]">
                  Soft limit of 5,000 characters exceeded — very long inputs may be rejected by the
                  server.
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[12.5px] text-[#71817b]">
                Ctrl+Enter / Cmd+Enter submits. English comments supported; other scripts reported
                honestly.
              </p>
              <button
                type="submit"
                disabled={singleMutation.isPending || retryCountdown > 0}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1f9d74] px-5 py-2.5 text-[14px] font-medium text-white hover:bg-[#198562] disabled:opacity-50"
              >
                {singleMutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    <span>Analyzing...</span>
                  </>
                ) : retryCountdown > 0 ? (
                  <span>Retry in {retryCountdown}s</span>
                ) : (
                  <>
                    <FlaskConical className="h-4 w-4" aria-hidden="true" />
                    <span>Analyze</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {renderErrorBanner()}

          {!singleResult && !singleMutation.isPending && !activeError && (
            <EmptyState
              title="Ready to test"
              description="Choose one of the examples above or type your own comment and click Analyze."
            />
          )}

          {singleResult && !singleMutation.isPending && (
            <section aria-label="Single prediction result" className="ci-card p-6 space-y-5">
              {singleResult.illustrative_demo && (
                <div className="flex items-start gap-2.5 rounded-xl border border-[#1f9d74]/25 bg-[#1f9d74]/8 px-4 py-3 text-[13px] text-[#146c4b]">
                  <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Illustrative demo response — real sentiment classification is computed on the
                    Python backend.
                  </span>
                </div>
              )}

              {singleResult.prediction.status === 'scored' && singleResult.prediction.label ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <SentimentLabel sentiment={singleResult.prediction.label} />
                      {singleResult.prediction.low_confidence && (
                        <span className="rounded-md border border-[#e8893a]/35 bg-[#e8893a]/12 px-2 py-0.5 text-[12px] font-medium text-[#9c4c11]">
                          Low confidence
                        </span>
                      )}
                    </div>
                    <div className="text-right">
                      <span className="text-[12.5px] text-[#71817b] mr-2">Model confidence</span>
                      <span className="font-num text-[22px] font-bold text-[#15211d]">
                        {singleResult.prediction.confidence !== null
                          ? `${(singleResult.prediction.confidence * 100).toFixed(1)}%`
                          : '—'}
                      </span>
                    </div>
                  </div>

                  {singleResult.prediction.probabilities && (
                    <div className="space-y-2.5 border-t border-[#e8eeeb] pt-4">
                      <p className="text-[12.5px] font-semibold text-[#51605b]">
                        Class probabilities (raw model output)
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {SENTIMENT_DISPLAY_ORDER.map((key) => {
                          const raw = singleResult.prediction.probabilities?.[key] ?? 0;
                          const pct = raw * 100;
                          return (
                            <div
                              key={key}
                              className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-3 space-y-1.5"
                            >
                              <div className="flex items-center justify-between text-[13px]">
                                <span className="font-medium text-[#15211d]">
                                  {SENTIMENT_LABELS[key]}
                                </span>
                                <span className="font-num font-semibold text-[#15211d]">
                                  {pct.toFixed(1)}%
                                </span>
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded-full bg-[#e8eeeb]">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.min(100, Math.max(0, pct))}%`,
                                    backgroundColor: SENTIMENT_COLORS[key],
                                  }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-4 space-y-1">
                  <p className="text-[14px] font-semibold text-[#15211d]">
                    {outcomeStatusLabel(singleResult.prediction.status)}
                  </p>
                  <p className="text-[13.5px] text-[#51605b]">
                    {nonScoredReason(singleResult.prediction.status)}
                  </p>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e8eeeb] pt-3 text-[12px] text-[#71817b]">
                <span>Not saved. Playground results are not stored in your analyses.</span>
                <span className="font-mono">Model: {singleResult.model_version}</span>
              </div>
            </section>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <form onSubmit={handleBatchSubmit} className="ci-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  setBatchText(BATCH_EXAMPLE_LINES.join('\n'));
                  batchMutation.reset();
                }}
                className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-1.5 text-[12.5px] font-medium text-[#15211d] hover:border-[#1f9d74]/50 hover:bg-[#f4f8f5]"
              >
                Load mixed examples (5 lines)
              </button>
              {batchText.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setBatchText('');
                    setBatchResult(null);
                    batchMutation.reset();
                  }}
                  className="inline-flex items-center gap-1 text-[13px] font-medium text-[#71817b] hover:text-[#15211d]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="batch-comments-input"
                  className="font-display text-[15px] font-semibold text-[#15211d]"
                >
                  Comments (one per line)
                </label>
                <span
                  className={`font-num text-[13px] font-medium ${
                    isBatchOverLimit ? 'text-[#9c4c11]' : 'text-[#71817b]'
                  }`}
                >
                  {batchLines.length} / {BATCH_LINE_LIMIT}
                </span>
              </div>
              <textarea
                id="batch-comments-input"
                rows={7}
                value={batchText}
                disabled={batchMutation.isPending}
                onChange={(e) => setBatchText(e.target.value)}
                onKeyDown={(e) => {
                  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                    e.preventDefault();
                    handleBatchSubmit();
                  }
                }}
                placeholder="Paste one comment per line (up to 100 lines for instant batch scoring)..."
                className="w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-4 text-[14px] text-[#15211d] placeholder:text-[#9aa8a2] focus:border-[#1f9d74] focus:bg-white focus:outline-none disabled:opacity-60"
              />
              {isBatchOverLimit && (
                <p
                  role="alert"
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#9c4c11]"
                >
                  <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>
                    Please enter at most {BATCH_LINE_LIMIT} comments for synchronous batch analysis
                    (or start an async prediction job).
                  </span>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-[12.5px] text-[#71817b]">
                Not saved. Playground results are not stored in your analyses.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {isBatchOverLimit && (
                  <button
                    type="button"
                    disabled={jobMutation.isPending || batchLines.length > 5000 || batchLines.some(line => line.length > 5000)}
                    onClick={() => jobMutation.mutate(batchLines)}
                    className="rounded-xl border border-[#1f9d74] bg-white px-4 py-2 text-[13.5px] font-medium text-[#146c4b] hover:bg-[#f4f8f5] disabled:opacity-50"
                  >
                    {jobMutation.isPending ? 'Starting job...' : 'Run as async job'}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={
                    batchLines.length === 0 ||
                    isBatchOverLimit ||
                    batchMutation.isPending ||
                    retryCountdown > 0
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-[#1f9d74] px-5 py-2.5 text-[14px] font-medium text-white hover:bg-[#198562] disabled:opacity-50"
                >
                  {batchMutation.isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Analyzing...</span>
                    </>
                  ) : retryCountdown > 0 ? (
                    <span>Retry in {retryCountdown}s</span>
                  ) : (
                    <>
                      <FlaskConical className="h-4 w-4" aria-hidden="true" />
                      <span>Analyze batch ({batchLines.length})</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </form>

          {renderErrorBanner()}

          {jobPollQuery.data && (
            <div className="ci-card p-5 space-y-3" aria-live="polite">
              <div className="flex items-center justify-between gap-3">
                <p className="font-display text-[15px] font-semibold text-[#15211d]">
                  Async prediction job <code className="font-mono text-[13px]">{jobPollQuery.data.id}</code>
                </p>
                <StatusPill status={jobPollQuery.data.status} compact />
              </div>
              <p className="text-[13px] text-[#51605b]">
                Scored {formatNumber(jobPollQuery.data.scored)} of {formatNumber(jobPollQuery.data.total)} rows
              </p>
              <p className="text-xs text-[#51605b]">Async results expire after one hour.</p>
              {jobPollQuery.data.status === 'completed' && jobPollQuery.data.items && (
                <>
                  <ol className="divide-y divide-[#e8eeeb]">
                    {jobPollQuery.data.items.items.map(row => (
                      <li key={row.index} className="py-2 text-sm break-words">
                        <strong>{row.index + 1}. {row.label ?? outcomeStatusLabel(row.status)}</strong>
                        {row.confidence !== null && <span> ({(100 * row.confidence).toFixed(1)}%)</span>}
                        <p>{row.text}</p>
                      </li>
                    ))}
                  </ol>
                  <div className="flex gap-4 text-sm">
                    <button disabled={jobPages.length === 1} onClick={() => setJobPages(p => p.slice(0,-1))}>Previous page</button>
                    <span>Page {jobPages.length}</span>
                    <button disabled={!jobPollQuery.data.items.next_cursor} onClick={() => {
                      const next = jobPollQuery.data?.items?.next_cursor;
                      if (next) setJobPages(p => [...p, next]);
                    }}>Next page</button>
                  </div>
                </>
              )}
            </div>
          )}

          {batchResult && batchSummary && (
            <section aria-label="Batch prediction results" className="space-y-4">
              {batchResult.response.illustrative_demo && (
                <div className="flex items-start gap-2.5 rounded-xl border border-[#1f9d74]/25 bg-[#1f9d74]/8 px-4 py-3 text-[13px] text-[#146c4b]">
                  <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Illustrative demo response — real sentiment classification is computed on the
                    Python backend.
                  </span>
                </div>
              )}

              <div className="ci-card p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-4 text-[13px]">
                  <span>
                    Positive: <strong className="font-num">{batchSummary.positive}</strong>
                  </span>
                  <span>
                    Neutral: <strong className="font-num">{batchSummary.neutral}</strong>
                  </span>
                  <span>
                    Negative: <strong className="font-num">{batchSummary.negative}</strong>
                  </span>
                  <span>
                    Unsupported: <strong className="font-num">{batchSummary.unsupported_language}</strong>
                  </span>
                  <span>
                    No text: <strong className="font-num">{batchSummary.unscorable_empty}</strong>
                  </span>
                  <span>
                    Error: <strong className="font-num">{batchSummary.error}</strong>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="inline-flex items-center gap-2 rounded-xl border border-[#e8eeeb] bg-white px-3.5 py-2 text-[13px] font-medium text-[#15211d] hover:bg-[#f4f8f5]"
                >
                  <Download className="h-4 w-4 text-[#1f9d74]" aria-hidden="true" />
                  <span>Download CSV</span>
                </button>
              </div>

              <div className="ci-card overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[13.5px]">
                    <thead>
                      <tr className="border-b border-[#e8eeeb] bg-[#f4f8f5] text-[12px] font-medium text-[#71817b]">
                        <th scope="col" className="py-3 pl-5 pr-3">#</th>
                        <th scope="col" className="py-3 px-3">Text</th>
                        <th scope="col" className="py-3 px-3">Label</th>
                        <th scope="col" className="py-3 px-3 text-right">Model confidence</th>
                        <th scope="col" className="py-3 pl-3 pr-5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e8eeeb]">
                      {batchResult.texts.map((text, idx) => {
                        const pred = batchResult.response.items[idx];
                        const isLong = text.length > 90;
                        const expanded = Boolean(expandedRows[idx]);
                        const shownText =
                          isLong && !expanded ? `${text.slice(0, 90)}…` : text;
                        return (
                          <tr key={idx} className="align-top hover:bg-[#f4f8f5]/45">
                            <td className="py-3 pl-5 pr-3 font-num text-[#71817b]">{idx + 1}</td>
                            <td className="py-3 px-3 max-w-md text-[#15211d]">
                              <span>{shownText}</span>
                              {isLong && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedRows((prev) => ({ ...prev, [idx]: !expanded }))
                                  }
                                  className="ml-2 text-[12px] font-medium text-[#1f9d74] hover:underline"
                                >
                                  {expanded ? 'Show less' : 'Show more'}
                                </button>
                              )}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              {pred?.status === 'scored' && pred.label ? (
                                <div className="flex items-center gap-2">
                                  <SentimentLabel sentiment={pred.label} />
                                  {pred.low_confidence && (
                                    <span className="rounded bg-[#e8893a]/12 px-1.5 py-0.5 text-[11px] font-medium text-[#9c4c11]">
                                      Low
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-[#71817b]">—</span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right font-num whitespace-nowrap">
                              {pred?.status === 'scored' && pred.confidence !== null
                                ? `${(pred.confidence * 100).toFixed(1)}%`
                                : '—'}
                            </td>
                            <td className="py-3 pl-3 pr-5 whitespace-nowrap text-[#51605b]">
                              {pred ? outcomeStatusLabel(pred.status) : 'Error'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div className="border-t border-[#e8eeeb] px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#71817b]">
                  <span>Not saved. Playground results are not stored in your analyses.</span>
                  <span className="font-mono">Model: {batchResult.response.model_version}</span>
                </div>
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  );
}
