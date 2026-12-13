import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FileDown,
  MessageSquare,
  Sparkles,
} from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  adaptVideoDisplay,
  apiClient,
  ApiRequestError,
  buildSafeYouTubeUrl,
  formatDateTime,
  formatNumber,
  formatPercent,
  formatRelativeTime,
  formatShortDate,
  getRoundedShares,
  isActiveRunStatus,
  isCompletedRunStatus,
  mapErrorCodeMessage,
  SENTIMENT_DISPLAY_ORDER,
  SENTIMENT_LABELS,
  type CommentItem,
  type Recommendation,
  type Sentiment,
  type Topic,
  type TrendGranularity,
} from '../api';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AccessibleDialog } from '../components/AccessibleDialog';
import { ChartTableToggle } from '../components/ChartTableToggle';
import { ReanalyzeMenu } from '../components/ReanalyzeMenu';
import { ReportDialog } from '../components/ReportDialog';
import { SentimentBar } from '../components/SentimentBar';
import { SentimentLabel } from '../components/SentimentLabel';
import {
  ErrorState,
  NotFoundState,
  SkeletonBlock,
  SourceBadge,
} from '../components/StateBlocks';
import { StatusPill } from '../components/StatusPill';
import { VideoThumbnail } from '../components/VideoThumbnail';
import { SENTIMENT_COLORS, SENTIMENT_TEXT_COLORS } from '../constants/sentiment';
import { usePageVisible } from '../hooks/useEnvironmentStatus';

function VideoDetailSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-busy="true" aria-label="Loading video details">
      <div className="ci-card p-6 grid grid-cols-1 gap-6 md:grid-cols-12">
        <SkeletonBlock className="aspect-video w-full md:col-span-5 rounded-xl" />
        <div className="md:col-span-7 space-y-4">
          <SkeletonBlock className="h-7 w-4/5" />
          <SkeletonBlock className="h-4 w-52" />
          <SkeletonBlock className="h-14 w-full rounded-xl" />
        </div>
      </div>
      <SkeletonBlock className="h-72 w-full rounded-2xl" />
    </div>
  );
}

export function VideoDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const isVisible = usePageVisible();

  const [granularity, setGranularity] = useState<TrendGranularity>('week');
  const [selectedTopic, setSelectedTopic] = useState<Topic | null>(null);
  const [expandedRecIds, setExpandedRecIds] = useState<Record<string, boolean>>({});
  const [reportOpen, setReportOpen] = useState(false);
  const [actionError, setActionError] = useState('');
  const [requestingTopics, setRequestingTopics] = useState(false);
  const [retryingRun, setRetryingRun] = useState(false);

  const videoQuery = useQuery({
    queryKey: ['video', id],
    queryFn: ({ signal }) => apiClient.getVideoById(id ?? '', { signal }),
    enabled: Boolean(id),
    retry: (failureCount, err) => {
      if (err instanceof ApiRequestError && err.isNotFound) return false;
      return failureCount < 1;
    },
    refetchInterval: (query) => {
      if (!isVisible) return false;
      const latest = query.state.data?.latest_run;
      return latest && isActiveRunStatus(latest.status) ? 5_000 : false;
    },
  });

  const video = videoQuery.data;
  const completedRuns = useMemo(
    () => (video?.runs ?? []).filter((r) => isCompletedRunStatus(r.status)),
    [video?.runs]
  );

  const urlRunId = searchParams.get('run');
  const selectedRun = useMemo(() => {
    if (completedRuns.length === 0) return null;
    if (urlRunId) {
      const match = completedRuns.find((r) => r.id === urlRunId);
      if (match) return match;
    }
    return completedRuns[0]!;
  }, [completedRuns, urlRunId]);

  const activeRunId = selectedRun?.id;

  const summaryQuery = useQuery({
    queryKey: ['run-summary', activeRunId],
    queryFn: ({ signal }) => apiClient.getRunSummary(activeRunId!, { signal }),
    enabled: Boolean(activeRunId),
  });

  const trendQuery = useQuery({
    queryKey: ['run-trend', activeRunId, granularity],
    queryFn: ({ signal }) => apiClient.getRunTrend(activeRunId!, granularity, { signal }),
    enabled: Boolean(activeRunId),
  });

  const topicsQuery = useQuery({
    queryKey: ['run-topics', activeRunId],
    queryFn: ({ signal }) => apiClient.getRunTopics(activeRunId!, { signal }),
    enabled: Boolean(activeRunId),
    refetchInterval: (query) =>
      isVisible && query.state.data?.status === 'generating' ? 3_000 : false,
  });

  useEffect(() => {
    if (topicsQuery.data?.status === 'ready') {
      void queryClient.invalidateQueries({queryKey: ['run-recs', activeRunId]});
    }
  }, [activeRunId, topicsQuery.data?.status, queryClient]);

  const recsQuery = useQuery({
    queryKey: ['run-recs', activeRunId],
    queryFn: ({ signal }) => apiClient.getRunRecommendations(activeRunId!, { signal }),
    enabled: Boolean(activeRunId),
  });

  const examplesQuery = useQuery({
    queryKey: ['run-examples', id, activeRunId],
    enabled: Boolean(id && activeRunId),
    queryFn: async ({ signal }) => {
      const [pos, neu, neg] = await Promise.all([
        apiClient.getVideoComments(
          id!,
          { run_id: activeRunId, sentiment: ['positive'], sort: 'confidence_desc', limit: 3 },
          { signal }
        ),
        apiClient.getVideoComments(
          id!,
          { run_id: activeRunId, sentiment: ['neutral'], sort: 'confidence_desc', limit: 3 },
          { signal }
        ),
        apiClient.getVideoComments(
          id!,
          { run_id: activeRunId, sentiment: ['negative'], sort: 'confidence_desc', limit: 3 },
          { signal }
        ),
      ]);
      return { positive: pos.items, neutral: neu.items, negative: neg.items };
    },
  });

  const topicEvidenceQuery = useQuery({
    queryKey: ['topic-evidence', id, activeRunId, selectedTopic?.id],
    enabled: Boolean(id && activeRunId && selectedTopic && selectedTopic.evidence_comment_ids.length > 0),
    queryFn: ({ signal }) =>
      apiClient.getVideoComments(
        id!,
        {
          run_id: activeRunId,
          ids: selectedTopic!.evidence_comment_ids.slice(0, 20),
        },
        { signal }
      ),
  });

  const handleSelectRun = (runId: string) => {
    const next = new URLSearchParams(searchParams);
    next.set('run', runId);
    setSearchParams(next, { replace: true });
  };

  const handleGenerateTopics = async () => {
    if (!activeRunId || requestingTopics) return;
    setActionError('');
    setRequestingTopics(true);
    try {
      await apiClient.generateRunTopics(activeRunId);
      void queryClient.invalidateQueries({ queryKey: ['run-topics', activeRunId] });
    } catch (error) {
      setActionError(error instanceof ApiRequestError ? mapErrorCodeMessage(error.code, error.message) : 'Could not start topic extraction.');
    } finally {
      setRequestingTopics(false);
    }
  };

  const handleRetryLatestRun = async () => {
    if (!video?.latest_run || retryingRun) return;
    setRetryingRun(true);
    try {
      setActionError('');
      await apiClient.retryRun(video.latest_run.id);
      void videoQuery.refetch();
      for (const key of ['dashboard', 'videos', 'history-runs']) {
        void queryClient.invalidateQueries({queryKey: [key]});
      }
    } catch (error) {
      setActionError(error instanceof ApiRequestError ? mapErrorCodeMessage(error.code, error.message) : 'Could not retry this analysis.');
    } finally {
      setRetryingRun(false);
    }
  };

  if (videoQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Link
          to="/videos"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[#51605b] hover:text-[#1f9d74]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to My Videos</span>
        </Link>
        <VideoDetailSkeleton />
      </div>
    );
  }

  if (videoQuery.isError) {
    const apiErr = videoQuery.error instanceof ApiRequestError ? videoQuery.error : null;
    if (apiErr?.isNotFound) {
      return (
        <div className="space-y-6">
          <Link
            to="/videos"
            className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[#51605b] hover:text-[#1f9d74]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to My Videos</span>
          </Link>
          <NotFoundState
            title="Video not found"
            message="This video was not found or is not in your account."
            backTo="/videos"
            backLabel="Return to My Videos"
          />
        </div>
      );
    }
    return (
      <ErrorState
        title="Could not load video details"
        message={
          apiErr
            ? mapErrorCodeMessage(apiErr.code, apiErr.message, apiErr.retryAfterSeconds)
            : 'Failed to load video details.'
        }
        code={apiErr?.code}
        requestId={apiErr?.requestId}
        onRetry={() => videoQuery.refetch()}
      />
    );
  }

  if (!video) return null;

  const display = adaptVideoDisplay(video);
  const safeYoutubeUrl = buildSafeYouTubeUrl(video.youtube_video_id);
  const latestRun = video.latest_run;
  const hasNewerActiveRun = Boolean(latestRun && isActiveRunStatus(latestRun.status));

  const summary = summaryQuery.data ?? null;
  const rounded = getRoundedShares(summary);
  const totalUnscored = summary
    ? summary.counts.unscorable + summary.counts.unsupported_language
    : 0;
  const totalCommentsInRun = summary ? summary.scored + totalUnscored : video.comments_collected;

  const trendRows = (trendQuery.data?.points ?? []).map((pt) => {
    const r = getRoundedShares({
      scored: pt.scored,
      counts: { ...pt.counts, unscorable: 0, unsupported_language: 0 },
      shares: pt.shares,
      mean_confidence: null,
      low_confidence_count: 0,
      confidence_threshold: 0.65,
    });
    return {
      bucket_start: pt.bucket_start,
      label: formatShortDate(pt.bucket_start),
      scored: pt.scored,
      isSmall: pt.scored < 20,
      positive: r.positive,
      neutral: r.neutral,
      negative: r.negative,
    };
  });

  return (
    <div className="space-y-6">
      {actionError && <p role="alert" className="ci-card p-4 text-[#9c2b1e]">{actionError}</p>}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          to="/videos"
          className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[#51605b] hover:text-[#1f9d74]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to My Videos</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2.5">
          {selectedRun && (
            <Link
              to={`/videos/${encodeURIComponent(video.id)}/comments?run_id=${encodeURIComponent(selectedRun.id)}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#e8eeeb] bg-white px-3.5 py-2 text-[13.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5]"
            >
              <MessageSquare className="h-4 w-4 text-[#1f9d74]" aria-hidden="true" />
              <span>Open in Comment Explorer</span>
            </Link>
          )}
          {selectedRun && (
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#e8eeeb] bg-white px-3.5 py-2 text-[13.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5]"
            >
              <FileDown className="h-4 w-4 text-[#1f9d74]" aria-hidden="true" />
              <span>Create report</span>
            </button>
          )}
          <ReanalyzeMenu
            videoId={video.id}
            videoTitle={display.title}
            isCsvDataset={video.source === 'csv_dataset'}
            onRunCreated={() => {
              void videoQuery.refetch();
            }}
          />
        </div>
      </div>

      {/* Active / Failed / Paused status banners */}
      {hasNewerActiveRun && latestRun && (
        <div
          role="status"
          className="ci-card px-5 py-4 border-[#1f9d74]/25 bg-[#f4f8f5] space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <Clock className="h-4 w-4 text-[#1f9d74]" aria-hidden="true" />
              <span className="text-[14px] font-semibold text-[#15211d]">
                {selectedRun
                  ? 'Showing the previous analysis while a new one runs.'
                  : 'Analysis in progress'}
              </span>
            </div>
            <StatusPill status={latestRun.status} compact />
          </div>
          {latestRun.status === 'paused_quota' ? (
            <p className="text-[13px] text-[#9c4c11]">
              {mapErrorCodeMessage(
                'YOUTUBE_QUOTA_EXHAUSTED',
                undefined,
                null,
                latestRun.resume_after
              )}
            </p>
          ) : (
            <p className="text-[13px] text-[#51605b]">
              {latestRun.stage ?? 'Processing'} · Collected{' '}
              <span className="font-num font-medium">{formatNumber(latestRun.progress.collected)}</span>
              {latestRun.progress.reported_total !== null
                ? ` of ${formatNumber(latestRun.progress.reported_total)}`
                : ''}
            </p>
          )}
        </div>
      )}

      {latestRun && latestRun.status === 'failed' && (
        <div
          role="alert"
          className="ci-card px-5 py-4 border-[#9c2b1e]/25 bg-[#e8893a]/10 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-[14px] font-semibold text-[#9c2b1e]">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Latest run failed: {mapErrorCodeMessage(latestRun.error_code)}</span>
            </div>
            <p className="font-mono text-[12px] text-[#71817b]">
              Run ID: {latestRun.id} {latestRun.error_code ? `· ${latestRun.error_code}` : ''}
            </p>
          </div>
          <button
            type="button"
            disabled={retryingRun}
            onClick={handleRetryLatestRun}
            className="rounded-xl bg-[#1f9d74] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#198562] disabled:opacity-50"
          >
            {retryingRun ? 'Retrying...' : 'Retry'}
          </button>
        </div>
      )}

      {/* Video Header Card */}
      <section className="ci-card p-6 sm:p-7">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          <div className="lg:col-span-5">
            <VideoThumbnail
              src={video.thumbnail_url}
              title={display.title}
              source={video.source}
              className="w-full"
            />
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center gap-2.5 text-[13px] text-[#71817b]">
              {selectedRun && <StatusPill status={selectedRun.status} compact />}
              <SourceBadge source={video.source} />
              {video.published_at && (
                <span>Published {formatDateTime(video.published_at)}</span>
              )}
            </div>

            <h1 tabIndex={-1} className="font-display text-[22px] sm:text-[26px] font-bold leading-snug tracking-tight text-[#15211d] focus:outline-none">
              {display.title}
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13.5px] text-[#51605b]">
              <span>{display.channelTitle}</span>
              {safeYoutubeUrl && (
                <a
                  href={safeYoutubeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 font-medium text-[#1f9d74] hover:text-[#198562]"
                >
                  <span>Open video on YouTube</span>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                </a>
              )}
            </div>

            {completedRuns.length > 0 && selectedRun && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-[#e8eeeb] pt-4">
                <div className="text-[13px] text-[#51605b] space-y-0.5">
                  <p>
                    Analyzed{' '}
                    <span className="font-medium text-[#15211d]">
                      {formatRelativeTime(selectedRun.finished_at ?? selectedRun.requested_at)}
                    </span>{' '}
                    with model{' '}
                    <code className="font-mono text-[12px] text-[#15211d]">
                      {selectedRun.model_version ?? 'unknown'}
                    </code>
                  </p>
                  {summary && (
                    <p
                      title="Unscored comments are empty/emoji-only or in unsupported scripts and are excluded from sentiment shares."
                      className="text-[12.5px] text-[#71817b]"
                    >
                      <span className="font-num font-medium text-[#15211d]">
                        {formatNumber(summary.scored)}
                      </span>{' '}
                      of{' '}
                      <span className="font-num font-medium text-[#15211d]">
                        {formatNumber(totalCommentsInRun)}
                      </span>{' '}
                      comments scored
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="run-selector" className="block text-[11.5px] font-medium text-[#71817b]">
                    Selected analysis run
                  </label>
                  <select
                    id="run-selector"
                    value={selectedRun.id}
                    onChange={(e) => handleSelectRun(e.target.value)}
                    className="mt-1 rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-1.5 text-[13px] font-medium text-[#15211d]"
                  >
                    {completedRuns.map((r) => (
                      <option key={r.id} value={r.id}>
                        {formatShortDate(r.finished_at ?? r.requested_at)} ·{' '}
                        {r.model_version ?? 'unknown'} · {formatNumber(r.progress.scored)} scored
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {!selectedRun ? (
        <div className="ci-card p-8 text-center text-[14px] text-[#71817b]">
          No completed analysis run is available for this video yet.
        </div>
      ) : (
        <>
          {/* Summary + Trend */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <section className="ci-card p-6 lg:col-span-5 space-y-4">
              <h2 className="font-display text-[17px] font-semibold text-[#15211d]">
                Sentiment summary
              </h2>

              {summaryQuery.isLoading && <SkeletonBlock className="h-44 w-full" />}
              {summaryQuery.isError && (
                <ErrorState
                  title="Summary unavailable"
                  message="Could not load summary for this run."
                  onRetry={() => summaryQuery.refetch()}
                />
              )}
              {summary && (
                <div className="space-y-4">
                  <SentimentBar
                    positive={rounded.positive}
                    neutral={rounded.neutral}
                    negative={rounded.negative}
                    runStatus={selectedRun.status}
                  />
                  <p className="text-[13.5px] leading-relaxed text-[#15211d]">
                    Positive {rounded.positive ?? 0}%, Neutral {rounded.neutral ?? 0}%, Negative{' '}
                    {rounded.negative ?? 0}% of {formatNumber(summary.scored)} scored comments.
                  </p>
                  <div className="grid grid-cols-3 gap-2.5">
                    {SENTIMENT_DISPLAY_ORDER.map((s: Sentiment) => (
                      <div key={s} className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-3">
                        <span
                          className="text-[12px] font-medium"
                          style={{ color: SENTIMENT_TEXT_COLORS[s] }}
                        >
                          {SENTIMENT_LABELS[s]}
                        </span>
                        <p className="mt-1 font-num text-[20px] font-bold text-[#15211d]">
                          {rounded[s] === null ? '—' : `${rounded[s]}%`}
                        </p>
                        <p className="font-num text-[11.5px] text-[#71817b]">
                          {formatNumber(summary.counts[s])}
                        </p>
                      </div>
                    ))}
                  </div>
                  <div className="border-t border-[#e8eeeb] pt-3 flex flex-wrap justify-between gap-2 text-[12.5px] text-[#71817b]">
                    <span>
                      Mean model confidence:{' '}
                      <strong className="font-num text-[#15211d]">
                        {formatPercent(summary.mean_confidence, 1)}
                      </strong>
                    </span>
                    <span>
                      Low confidence (&lt; {summary.confidence_threshold.toFixed(2)}):{' '}
                      <strong className="font-num text-[#15211d]">
                        {formatNumber(summary.low_confidence_count)}
                      </strong>
                    </span>
                  </div>
                </div>
              )}
            </section>

            <section className="ci-card p-6 lg:col-span-7">
              {trendQuery.isLoading && <SkeletonBlock className="h-64 w-full" />}
              {trendQuery.isError && (
                <ErrorState
                  title="Trend unavailable"
                  message="Could not load sentiment trend for this run."
                  onRetry={() => trendQuery.refetch()}
                />
              )}
              {trendQuery.data && (
                <ChartTableToggle
                  title="Sentiment over time"
                  subtitle={`Based on comment published dates (${granularity})`}
                  summaryText={`${trendRows.length} buckets plotted for run ${selectedRun.id}.`}
                  rows={trendRows}
                  rowKey={(r) => r.bucket_start}
                  columns={[
                    { key: 'date', header: 'Date', render: (r) => r.bucket_start },
                    { key: 'scored', header: 'Scored', align: 'right', render: (r) => r.scored },
                    {
                      key: 'pos',
                      header: 'Positive',
                      align: 'right',
                      render: (r) => (r.positive === null ? '—' : `${r.positive}%`),
                    },
                    {
                      key: 'neu',
                      header: 'Neutral',
                      align: 'right',
                      render: (r) => (r.neutral === null ? '—' : `${r.neutral}%`),
                    },
                    {
                      key: 'neg',
                      header: 'Negative',
                      align: 'right',
                      render: (r) => (r.negative === null ? '—' : `${r.negative}%`),
                    },
                  ]}
                  headerExtra={
                    <div className="inline-flex rounded-lg bg-[#f4f8f5] p-0.5 border border-[#e8eeeb]">
                      {(['day', 'week', 'month'] as TrendGranularity[]).map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => setGranularity(g)}
                          className={`rounded-md px-2.5 py-1 text-[12px] font-medium capitalize ${
                            granularity === g
                              ? 'bg-white text-[#15211d] shadow-xs'
                              : 'text-[#51605b]'
                          }`}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  }
                >
                  {trendRows.length === 0 ? (
                    <p className="py-12 text-center text-[13.5px] text-[#71817b]">
                      No timestamped comments available for a trend chart.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <div className="h-[240px] w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <LineChart data={trendRows}>
                            <CartesianGrid stroke="#e8eeeb" strokeDasharray="3 3" vertical={false} />
                            <XAxis dataKey="label" tick={{ fill: '#71817b', fontSize: 12 }} />
                            <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fill: '#71817b', fontSize: 12 }} />
                            <Tooltip
                              formatter={(value, name, item) => {
                                const row = item?.payload as (typeof trendRows)[number] | undefined;
                                return [
                                  `${value}%${row?.isSmall ? ` · Small sample (${row.scored})` : ''}`,
                                  String(name),
                                ];
                              }}
                            />
                            <Line
                              type="monotone"
                              dataKey="positive"
                              name="Positive"
                              stroke={SENTIMENT_COLORS.positive}
                              strokeWidth={2.4}
                              dot={(props) => {
                                const { cx, cy, payload } = props;
                                if (cx === undefined || cy === undefined) return <g />;
                                return (
                                  <circle
                                    key={payload.bucket_start}
                                    cx={cx}
                                    cy={cy}
                                    r={payload.isSmall ? 4.5 : 3}
                                    fill="#fff"
                                    stroke={SENTIMENT_COLORS.positive}
                                    strokeWidth={2}
                                    strokeDasharray={payload.isSmall ? '2 2' : undefined}
                                  />
                                );
                              }}
                            />
                            <Line
                              type="monotone"
                              dataKey="neutral"
                              name="Neutral"
                              stroke={SENTIMENT_COLORS.neutral}
                              strokeWidth={2}
                              strokeDasharray="6 3"
                            />
                            <Line
                              type="monotone"
                              dataKey="negative"
                              name="Negative"
                              stroke={SENTIMENT_COLORS.negative}
                              strokeWidth={2}
                              strokeDasharray="2 3"
                            />
                          </LineChart>
                        </ResponsiveContainer>
                      </div>
                      {trendQuery.data.coverage.with_timestamp < trendQuery.data.coverage.total && (
                        <p className="text-[12.5px] text-[#71817b]">
                          Trend uses {formatNumber(trendQuery.data.coverage.with_timestamp)} of{' '}
                          {formatNumber(trendQuery.data.coverage.total)} comments that have a timestamp.
                        </p>
                      )}
                    </div>
                  )}
                </ChartTableToggle>
              )}
            </section>
          </div>

          {/* Topics */}
          <section className="ci-card p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-[17px] font-semibold text-[#15211d]">
                  Discussion topics
                </h2>
                <p className="text-[13px] text-[#71817b]">
                  Select a topic to inspect its underlying evidence comments.
                </p>
              </div>
              {(topicsQuery.data?.status === 'not_generated' || topicsQuery.data?.status === 'failed') && (
                <button
                  type="button"
                  disabled={requestingTopics}
                  onClick={handleGenerateTopics}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#1f9d74] px-4 py-2 text-[13px] font-medium text-white hover:bg-[#198562]"
                >
                  <Sparkles className="h-4 w-4" aria-hidden="true" />
                  <span>Generate topics</span>
                </button>
              )}
            </div>

            {topicsQuery.isLoading && <SkeletonBlock className="h-24 w-full" />}
            {topicsQuery.isError && (
              <ErrorState
                title="Could not load topics"
                message="Topic extraction failed to load."
                onRetry={() => topicsQuery.refetch()}
              />
            )}
            {topicsQuery.data?.status === 'generating' && (
              <p className="text-[13.5px] text-[#51605b]">
                Generating topic clusters for this run... polling automatically.
              </p>
            )}
            {topicsQuery.data?.status === 'failed' && (
              <p role="alert">Topic generation failed. Retry when the inference service is ready.</p>
            )}
            {topicsQuery.data?.status === 'insufficient_data' && (
              <p className="text-[13.5px] text-[#71817b]">
                Not enough comments to find reliable topics.
              </p>
            )}
            {topicsQuery.data?.status === 'not_generated' && (
              <p className="text-[13.5px] text-[#71817b]">
                Topics have not been generated for this run yet.
              </p>
            )}
            {topicsQuery.data?.status === 'ready' && topicsQuery.data.topics.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {topicsQuery.data.topics.map((topic) => {
                  const total =
                    topic.sentiment_counts.positive +
                    topic.sentiment_counts.neutral +
                    topic.sentiment_counts.negative;
                  const posPct = total > 0 ? (topic.sentiment_counts.positive / total) * 100 : 0;
                  const neuPct = total > 0 ? (topic.sentiment_counts.neutral / total) * 100 : 0;
                  const negPct = total > 0 ? (topic.sentiment_counts.negative / total) * 100 : 0;
                  return (
                    <button
                      key={topic.id}
                      type="button"
                      onClick={() => setSelectedTopic(topic)}
                      className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-4 text-left hover:border-[#1f9d74]/50 hover:bg-[#f4f8f5] transition-colors space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-display text-[14.5px] font-semibold text-[#15211d]">
                          {topic.label}
                        </span>
                        <span className="font-num text-[12px] font-medium text-[#51605b] shrink-0">
                          {formatNumber(topic.size)} comments
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-[#e8eeeb] flex">
                        <div style={{ width: `${posPct}%`, backgroundColor: SENTIMENT_COLORS.positive }} />
                        <div style={{ width: `${neuPct}%`, backgroundColor: SENTIMENT_COLORS.neutral }} />
                        <div style={{ width: `${negPct}%`, backgroundColor: SENTIMENT_COLORS.negative }} />
                      </div>
                      <p className="text-[12px] text-[#71817b]">
                        Keywords: {topic.keywords.join(', ')}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Evidence-Backed Recommendations (hidden when empty) */}
          {recsQuery.data && recsQuery.data.items.length > 0 && (
            <section className="ci-card p-6 space-y-4">
              <h2 className="font-display text-[17px] font-semibold text-[#15211d]">
                Evidence-based recommendations
              </h2>
              <ul className="space-y-3">
                {recsQuery.data.items.map((rec: Recommendation) => {
                  const isOpen = Boolean(expandedRecIds[rec.id]);
                  return (
                    <li
                      key={rec.id}
                      className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-4 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="space-y-1">
                          <span className="inline-block font-mono text-[11px] font-semibold uppercase text-[#146c4b]">
                            Rule {rec.rule_id} · {rec.severity}
                          </span>
                          <p className="text-[14px] leading-relaxed text-[#15211d]">{rec.text}</p>
                        </div>
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() =>
                            setExpandedRecIds((prev) => ({ ...prev, [rec.id]: !prev[rec.id] }))
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-[#e8eeeb] bg-white px-2.5 py-1 text-[12px] font-medium text-[#15211d] shrink-0"
                        >
                          <span>Why</span>
                          {isOpen ? (
                            <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                      {isOpen && (
                        <div className="border-t border-[#e8eeeb] pt-2.5 text-[12.5px] text-[#51605b] space-y-1">
                          <p>
                            Metrics:{' '}
                            {Object.entries(rec.evidence.metrics)
                              .map(([k, v]) => `${k}: ${v}`)
                              .join(' · ')}
                          </p>
                          {rec.evidence.comment_ids.length > 0 && (
                            <p>
                              Supporting comment IDs:{' '}
                              <span className="font-mono">
                                {rec.evidence.comment_ids.join(', ')}
                              </span>
                            </p>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* Highest-confidence example comments */}
          <section className="ci-card p-6 space-y-5">
            <div>
              <h2 className="font-display text-[17px] font-semibold text-[#15211d]">
                Highest-confidence examples. These are not a random sample.
              </h2>
              <p className="text-[13px] text-[#71817b]">
                Top 3 highest-confidence scored comments per class for run {selectedRun.id}.
              </p>
            </div>

            {examplesQuery.isLoading && <SkeletonBlock className="h-40 w-full" />}
            {examplesQuery.isError && (
              <ErrorState
                title="Could not load example comments"
                message="Failed to fetch example comments."
                onRetry={() => examplesQuery.refetch()}
              />
            )}
            {examplesQuery.data && (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {SENTIMENT_DISPLAY_ORDER.map((sent) => {
                  const group = examplesQuery.data[sent] ?? [];
                  return (
                    <div key={sent} className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-4 space-y-3">
                      <SentimentLabel sentiment={sent} />
                      {group.length === 0 ? (
                        <p className="text-[13px] text-[#71817b]">No scored examples in this class.</p>
                      ) : (
                        <ul className="space-y-3 divide-y divide-[#e8eeeb]">
                          {group.map((c: CommentItem) => (
                            <li key={c.id} className="pt-2.5 first:pt-0 space-y-1">
                              <p className="text-[13.5px] leading-relaxed text-[#15211d]">
                                {c.text}
                              </p>
                              <p className="font-num text-[11.5px] text-[#71817b]">
                                Model confidence: {formatPercent(c.prediction?.confidence, 1)}
                              </p>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}

      {/* Topic Evidence Drawer/Dialog */}
      <AccessibleDialog
        open={selectedTopic !== null}
        onClose={() => setSelectedTopic(null)}
        title={selectedTopic?.label ?? 'Topic evidence'}
        description={
          selectedTopic
            ? `${formatNumber(selectedTopic.size)} comments · Keywords: ${selectedTopic.keywords.join(', ')}`
            : undefined
        }
        maxWidthClass="max-w-2xl"
      >
        {topicEvidenceQuery.isLoading && <SkeletonBlock className="h-32 w-full" />}
        {topicEvidenceQuery.isError && (
          <ErrorState
            title="Could not load topic evidence"
            message="Failed to load supporting comments."
            onRetry={() => topicEvidenceQuery.refetch()}
          />
        )}
        {topicEvidenceQuery.data && (
          <ul className="divide-y divide-[#e8eeeb]">
            {topicEvidenceQuery.data.items.map((c) => (
              <li key={c.id} className="py-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  {c.prediction?.label ? (
                    <SentimentLabel sentiment={c.prediction.label} />
                  ) : (
                    <span className="text-[12px] text-[#71817b]">Unscored</span>
                  )}
                  <span className="font-num text-[12px] text-[#71817b]">
                    Confidence: {formatPercent(c.prediction?.confidence, 0)}
                  </span>
                </div>
                <p className="text-[14px] leading-relaxed text-[#15211d]">{c.text}</p>
              </li>
            ))}
          </ul>
        )}
      </AccessibleDialog>

      {selectedRun && (
        <ReportDialog
          open={reportOpen}
          onClose={() => setReportOpen(false)}
          allowedKinds={['pdf_summary', 'csv_summary']}
          runIds={[selectedRun.id]}
          runLabel={display.title}
          modelVersion={selectedRun.model_version}
          runDateIso={selectedRun.finished_at ?? selectedRun.requested_at}
          coverageText={
            summary
              ? `${formatNumber(summary.scored)} of ${formatNumber(totalCommentsInRun)} comments scored`
              : null
          }
        />
      )}
    </div>
  );
}
