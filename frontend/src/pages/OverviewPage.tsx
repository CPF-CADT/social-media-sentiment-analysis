import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  ChevronRight,
  Clock,
  Info,
  Minus,
  Plus,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  adaptVideoDisplay,
  apiClient,
  ApiRequestError,
  formatDeltaPoints,
  formatNumber,
  formatPercent,
  formatRelativeTime,
  formatShortDate,
  getRoundedShares,
  isActiveRunStatus,
  mapErrorCodeMessage,
  SENTIMENT_DISPLAY_ORDER,
  SENTIMENT_LABELS,
  type DashboardResponse,
  type Sentiment,
} from '../api';
import { ChartTableToggle } from '../components/ChartTableToggle';
import { SentimentBar } from '../components/SentimentBar';
import { EmptyState, ErrorState, SkeletonBlock, SourceBadge } from '../components/StateBlocks';
import { StatusPill } from '../components/StatusPill';
import { VideoThumbnail } from '../components/VideoThumbnail';
import { SENTIMENT_COLORS, SENTIMENT_TEXT_COLORS } from '../constants/sentiment';

function OverviewSkeleton() {
  return (
    <div className="space-y-8" role="status" aria-busy="true" aria-label="Loading overview">
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="ci-card p-6 space-y-3">
            <SkeletonBlock className="h-4 w-28" />
            <SkeletonBlock className="h-9 w-24" />
            <SkeletonBlock className="h-3.5 w-36" />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="ci-card p-6 lg:col-span-5 space-y-5">
          <SkeletonBlock className="h-5 w-40" />
          <div className="flex justify-center py-6">
            <SkeletonBlock className="h-48 w-48 rounded-full" />
          </div>
          <div className="space-y-2.5">
            <SkeletonBlock className="h-4 w-full" />
            <SkeletonBlock className="h-4 w-full" />
            <SkeletonBlock className="h-4 w-full" />
          </div>
        </div>
        <div className="ci-card p-6 lg:col-span-7 space-y-5">
          <SkeletonBlock className="h-5 w-44" />
          <SkeletonBlock className="h-[280px] w-full rounded-xl" />
        </div>
      </div>

      <div className="ci-card p-6 space-y-4">
        <SkeletonBlock className="h-5 w-36" />
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 py-3 border-t border-[#e8eeeb]">
            <SkeletonBlock className="h-16 w-28 rounded-xl shrink-0" />
            <div className="flex-1 space-y-2">
              <SkeletonBlock className="h-4 w-2/3" />
              <SkeletonBlock className="h-3.5 w-1/3" />
            </div>
            <SkeletonBlock className="hidden sm:block h-6 w-48" />
          </div>
        ))}
      </div>
    </div>
  );
}

const RANGE_LABELS: Record<string, string> = {
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  all: 'All time',
};

export function OverviewPage() {
  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiClient.getSettings(),
    staleTime: 60_000,
    retry: 1,
  });

  const range = settingsQuery.data?.default_date_range ?? '30d';

  const { data, dataUpdatedAt, isLoading, isError, error, refetch } = useQuery<DashboardResponse>({
    queryKey: ['dashboard', range],
    refetchInterval: query => query.state.data?.recent_runs.some(r => isActiveRunStatus(r.status)) ? 5000 : false,
    queryFn: ({ signal }) => apiClient.getDashboard(range, { signal }),
  });

  const running = data?.recent_runs.some(r => isActiveRunStatus(r.status));
  const apiErr = error instanceof ApiRequestError ? error : null;

  return (
    <div className="space-y-8">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 tabIndex={-1} className="font-display text-[28px] sm:text-[32px] font-bold tracking-tight text-[#15211d] focus:outline-none">
            Overview
          </h1>
          <p className="mt-1 text-[15px] text-[#71817b]">
            Audience sentiment across analyzed comments · {RANGE_LABELS[range] ?? 'Last 30 days'}.
          </p>
          {!!dataUpdatedAt && !isError && <p className="text-xs text-[#51605b]">
            Last fetched {new Date(dataUpdatedAt).toLocaleTimeString()} · Latest completed runs
          </p>}
        </div>

        <Link
          to="/add"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1f9d74] px-4 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-[#198562] whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add Videos</span>
        </Link>
      </div>

      {isLoading && <OverviewSkeleton />}

      {isError && (
        <ErrorState
          title="Could not load overview"
          message={
            apiErr
              ? mapErrorCodeMessage(apiErr.code, apiErr.message, apiErr.retryAfterSeconds)
              : 'Something went wrong while fetching dashboard analytics.'
          }
          code={apiErr?.code}
          requestId={apiErr?.requestId}
          onRetry={() => refetch()}
        />
      )}

      {!isLoading &&
        !isError &&
        data &&
        data.videos_analyzed === 0 &&
        data.recent_runs.length === 0 && (
          <EmptyState
            title="No analysis yet"
            description="Add your first YouTube video links or import a CSV dataset to start tracking Positive, Neutral, and Negative audience sentiment."
            action={
              <Link
                to="/add"
                className="inline-flex items-center gap-2 rounded-xl bg-[#1f9d74] px-5 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-[#198562] whitespace-nowrap"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add Videos</span>
              </Link>
            }
          />
        )}

      {!isLoading &&
        !isError &&
        data &&
        data.summary === null &&
        data.recent_runs.length > 0 && (
          <div className="space-y-6">
            <div className="ci-card p-6 sm:p-8 space-y-3">
              <div className="flex items-center gap-2.5">
                <Clock className="h-5 w-5 text-[#1f9d74]" aria-hidden="true" />
                <h2 className="font-display text-[19px] font-semibold text-[#15211d]">
                  {running ? (data.videos_analyzed ? 'Analysis in progress' : 'Your first analysis is running') : 'No results for this date range'}
                </h2>
              </div>
              <p className="text-[14px] text-[#71817b]">
                {running ? 'Results appear after scoring completes.' : data.videos_analyzed
                  ? 'Choose All time in Settings to include undated CSV comments and older results.'
                  : 'Check History for failed or cancelled jobs. Retry failed jobs when the model is ready.'}
              </p>
            </div>

            <div className="ci-card overflow-hidden">
              <div className="px-6 py-4 border-b border-[#e8eeeb]">
                <h3 className="font-display text-[16px] font-semibold text-[#15211d]">
                  Recent runs ({data.recent_runs.length})
                </h3>
              </div>
              <ul className="divide-y divide-[#e8eeeb]">
                {data.recent_runs.map((run) => (
                  <li key={run.id} className="px-6 py-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <Link
                        to={`/videos/${encodeURIComponent(run.video_id)}`}
                        className="text-[14px] font-semibold text-[#15211d] hover:text-[#1f9d74]"
                      >
                        Run {run.id}
                      </Link>
                      <p className="text-[12.5px] text-[#71817b]">
                        {run.stage ?? 'Queued'} · Collected {formatNumber(run.progress.collected)}
                        {run.progress.reported_total !== null
                          ? ` of ${formatNumber(run.progress.reported_total)}`
                          : ''}
                      </p>
                    </div>
                    <StatusPill status={run.status} />
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

      {!isLoading && !isError && data && data.summary !== null && (
        <OverviewContent data={data} rangeLabel={RANGE_LABELS[range] ?? 'Last 30 days'} />
      )}
    </div>
  );
}

function OverviewContent({
  data,
  rangeLabel,
}: {
  data: DashboardResponse;
  rangeLabel: string;
}) {
  const summary = data.summary!;
  const roundedShares = useMemo(() => getRoundedShares(summary), [summary]);

  const donutData = useMemo(
    () =>
      SENTIMENT_DISPLAY_ORDER.map((sentiment: Sentiment) => ({
        key: sentiment,
        name: SENTIMENT_LABELS[sentiment],
        value: summary.counts[sentiment],
        percent: roundedShares[sentiment] ?? 0,
        color: SENTIMENT_COLORS[sentiment],
      })),
    [summary, roundedShares]
  );

  const nonScoredCount =
    summary.counts.unscorable + summary.counts.unsupported_language;
  const totalEvaluated = summary.scored + nonScoredCount;

  const trendRows = useMemo(
    () =>
      data.trend.points.map((pt) => {
        const rounded = getRoundedShares({
          scored: pt.scored,
          counts: { ...pt.counts, unscorable: 0, unsupported_language: 0 },
          shares: pt.shares,
          mean_confidence: null,
          low_confidence_count: 0,
          confidence_threshold: summary.confidence_threshold,
        });
        const isSmall = pt.scored < 20;
        return {
          bucket_start: pt.bucket_start,
          label: formatShortDate(pt.bucket_start),
          scored: pt.scored,
          isSmall,
          positive: rounded.positive,
          neutral: rounded.neutral,
          negative: rounded.negative,
          positiveRegular: isSmall ? null : rounded.positive,
          neutralRegular: isSmall ? null : rounded.neutral,
          negativeRegular: isSmall ? null : rounded.negative,
          positiveSmall: isSmall ? rounded.positive : null,
          neutralSmall: isSmall ? rounded.neutral : null,
          negativeSmall: isSmall ? rounded.negative : null,
        };
      }),
    [data.trend.points, summary.confidence_threshold]
  );

  const hasSmallBuckets = trendRows.some((r) => r.isSmall);

  // Quick insight rule: show only if top_videos has an entry with summary.scored >= 50
  const qualifiedInsightVideo = useMemo(() => {
    const eligible = data.top_videos.filter(
      (v) => v.summary && v.summary.scored >= 50 && v.summary.shares.positive !== null
    );
    if (eligible.length === 0) return null;
    return eligible.sort(
      (a, b) => (b.summary?.shares.positive ?? 0) - (a.summary?.shares.positive ?? 0)
    )[0]!;
  }, [data.top_videos]);

  const deltaPoints = data.change.delta_points;
  const changePositive = deltaPoints !== null && deltaPoints > 0;
  const changeNegative = deltaPoints !== null && deltaPoints < 0;

  return (
    <div className="space-y-8">
      {/* 4 Stat Cards */}
      <section
        aria-label="Key sentiment metrics"
        className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="ci-card p-6">
          <p className="text-[13px] font-medium text-[#71817b]">Videos analyzed</p>
          <p className="mt-2 font-num text-[34px] font-bold leading-none tracking-tight text-[#15211d]">
            {formatNumber(data.videos_analyzed)}
          </p>
          <p className="mt-3 text-[13px] text-[#71817b]">{rangeLabel}</p>
        </div>

        <div className="ci-card p-6">
          <p className="text-[13px] font-medium text-[#71817b]">Comments analyzed</p>
          <p className="mt-2 font-num text-[34px] font-bold leading-none tracking-tight text-[#15211d]">
            {formatNumber(data.comments_analyzed)}
          </p>
          <p className="mt-3 text-[13px] text-[#71817b]">
            {formatNumber(summary.scored)} scored · {rangeLabel}
          </p>
        </div>

        <div className="ci-card p-6">
          <p className="text-[13px] font-medium text-[#71817b]">Positive sentiment</p>
          <p className="mt-2 font-num text-[34px] font-bold leading-none tracking-tight text-[#15211d]">
            {formatPercent(summary.shares.positive, 1)}
          </p>
          <div className="mt-3 inline-flex items-center gap-1.5 text-[13px]">
            <span
              className="h-2.5 w-2.5 rounded-[3px] shrink-0"
              style={{ backgroundColor: SENTIMENT_COLORS.positive }}
              aria-hidden="true"
            />
            <span style={{ color: SENTIMENT_TEXT_COLORS.positive }} className="font-medium">
              Of scored comments
            </span>
          </div>
        </div>

        <div className="ci-card p-6">
          <p className="text-[13px] font-medium text-[#71817b]">Positive change</p>
          <p
            className="mt-2 font-num text-[34px] font-bold leading-none tracking-tight text-[#15211d]"
            title={deltaPoints === null ? 'Needs two comparable periods' : undefined}
          >
            {formatDeltaPoints(deltaPoints)}
          </p>
          <div className="mt-3 inline-flex items-center gap-1.5 text-[13px]">
            {deltaPoints === null ? (
              <span
                className="text-[#71817b]"
                title="Needs two comparable periods"
              >
                Needs two comparable periods
              </span>
            ) : changePositive ? (
              <>
                <TrendingUp className="h-4 w-4 text-[#146c4b] shrink-0" aria-hidden="true" />
                <span className="font-medium text-[#146c4b]">Up from prior period</span>
              </>
            ) : changeNegative ? (
              <>
                <TrendingDown className="h-4 w-4 text-[#9c4c11] shrink-0" aria-hidden="true" />
                <span className="font-medium text-[#9c4c11]">Down from prior period</span>
              </>
            ) : (
              <>
                <Minus className="h-4 w-4 text-[#51605b] shrink-0" aria-hidden="true" />
                <span className="font-medium text-[#51605b]">Unchanged this period</span>
              </>
            )}
          </div>
        </div>
      </section>

      {/* Qualified Quick Insight Panel */}
      {qualifiedInsightVideo && qualifiedInsightVideo.summary && (
        <div className="ci-card px-5 py-4 flex items-start gap-3 bg-[#f4f8f5]">
          <Info className="h-5 w-5 text-[#1f9d74] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-[14px] text-[#15211d]">
            Highest positive share:{' '}
            <Link
              to={`/videos/${encodeURIComponent(qualifiedInsightVideo.id)}`}
              className="font-semibold text-[#146c4b] hover:underline"
            >
              {qualifiedInsightVideo.title ?? qualifiedInsightVideo.id}
            </Link>{' '}
            (
            <span className="font-num font-semibold">
              {getRoundedShares(qualifiedInsightVideo.summary).positive}%
            </span>{' '}
            of{' '}
            <span className="font-num">
              {formatNumber(qualifiedInsightVideo.summary.scored)}
            </span>{' '}
            scored comments).
          </p>
        </div>
      )}

      {/* Distribution Donut & Trend Line Charts */}
      <section aria-label="Sentiment charts" className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Donut Chart */}
        <div className="ci-card p-6 lg:col-span-5 flex flex-col justify-between">
          <ChartTableToggle
            title="Sentiment distribution"
            subtitle={`Share of ${formatNumber(summary.scored)} scored comments (${rangeLabel})`}
            summaryText={`Positive ${roundedShares.positive ?? 0}%, Neutral ${roundedShares.neutral ?? 0}%, Negative ${roundedShares.negative ?? 0}% across ${summary.scored} scored comments.`}
            rows={donutData}
            rowKey={(r) => r.key}
            columns={[
              { key: 'name', header: 'Sentiment', render: (r) => r.name },
              { key: 'value', header: 'Comments', align: 'right', render: (r) => formatNumber(r.value) },
              { key: 'percent', header: 'Share', align: 'right', render: (r) => `${r.percent}%` },
            ]}
          >
            {summary.scored === 0 ? (
              <div className="flex flex-1 items-center justify-center py-12 text-[14px] text-[#71817b]">
                No scored comments yet.
              </div>
            ) : (
              <>
                <div className="relative h-[220px] w-full my-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={donutData}
                        dataKey="value"
                        nameKey="name"
                        cx="50%"
                        cy="50%"
                        innerRadius="64%"
                        outerRadius="88%"
                        paddingAngle={2}
                        stroke="#ffffff"
                        strokeWidth={2}
                      >
                        {donutData.map((entry) => (
                          <Cell key={entry.key} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(value, name) => [
                          `${formatNumber(Number(value))} comments`,
                          String(name),
                        ]}
                        contentStyle={{
                          backgroundColor: '#ffffff',
                          borderColor: '#e8eeeb',
                          borderRadius: '12px',
                          boxShadow: '0 6px 20px rgba(21, 33, 29, 0.08)',
                          fontSize: '13px',
                          color: '#15211d',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>

                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                    <span className="font-num text-[26px] font-bold text-[#15211d] leading-none">
                      {formatNumber(summary.scored)}
                    </span>
                    <span className="mt-1 text-[12px] text-[#71817b]">Scored</span>
                  </div>
                </div>

                <div className="space-y-2.5 border-t border-[#e8eeeb] pt-4">
                  {donutData.map((item) => (
                    <div key={item.key} className="flex items-center justify-between text-[13px]">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-[3px] shrink-0"
                          style={{ backgroundColor: item.color }}
                          aria-hidden="true"
                        />
                        <span
                          style={{ color: SENTIMENT_TEXT_COLORS[item.key] }}
                          className="font-medium"
                        >
                          {item.name}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 font-num">
                        <span className="text-[#71817b]">{formatNumber(item.value)}</span>
                        <span className="w-10 text-right font-semibold text-[#15211d]">
                          {item.percent}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </ChartTableToggle>

          {nonScoredCount > 0 && (
            <p className="mt-4 border-t border-[#e8eeeb] pt-3 text-[12.5px] text-[#71817b]">
              {formatNumber(nonScoredCount)} of {formatNumber(totalEvaluated)} comments were not
              scored (unsupported language or no text).
            </p>
          )}
        </div>

        {/* Trend Line Chart */}
        <div className="ci-card p-6 lg:col-span-7 flex flex-col justify-between">
          <ChartTableToggle
            title="Sentiment trend"
            subtitle={`Share of scored comments by ${data.trend.granularity} (${rangeLabel})`}
            summaryText={`${trendRows.length} time buckets plotted for Positive, Neutral, and Negative shares.`}
            rows={trendRows}
            rowKey={(r) => r.bucket_start}
            columns={[
              { key: 'date', header: 'Date', render: (r) => r.bucket_start },
              {
                key: 'scored',
                header: 'Scored',
                align: 'right',
                render: (r) => (r.isSmall ? `${r.scored} (small sample)` : r.scored),
              },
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
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
                {SENTIMENT_DISPLAY_ORDER.map((sentiment) => (
                  <span key={sentiment} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span
                      className="h-2.5 w-2.5 rounded-[3px] shrink-0"
                      style={{ backgroundColor: SENTIMENT_COLORS[sentiment] }}
                      aria-hidden="true"
                    />
                    <span style={{ color: SENTIMENT_TEXT_COLORS[sentiment] }} className="font-medium">
                      {SENTIMENT_LABELS[sentiment]}
                    </span>
                  </span>
                ))}
              </div>
            }
          >
            {trendRows.length === 0 ? (
              <div className="flex flex-1 items-center justify-center py-12 text-[14px] text-[#71817b]">
                Not enough trend history yet.
              </div>
            ) : (
              <div className="space-y-2">
                <div className="h-[280px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={trendRows}
                      margin={{ top: 10, right: 12, left: -12, bottom: 4 }}
                    >
                      <CartesianGrid stroke="#e8eeeb" strokeDasharray="3 3" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fill: '#71817b', fontSize: 12 }}
                        axisLine={{ stroke: '#e8eeeb' }}
                        tickLine={false}
                        dy={6}
                      />
                      <YAxis
                        domain={[0, 100]}
                        tickFormatter={(v) => `${v}%`}
                        tick={{ fill: '#71817b', fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        formatter={(value, name, item) => {
                          const row = item?.payload as (typeof trendRows)[number] | undefined;
                          const sampleNote = row?.isSmall ? ` · Small sample (${row.scored})` : '';
                          return [`${value}%${sampleNote}`, String(name)];
                        }}
                        contentStyle={{
                          backgroundColor: '#ffffff',
                          borderColor: '#e8eeeb',
                          borderRadius: '12px',
                          boxShadow: '0 6px 20px rgba(21, 33, 29, 0.08)',
                          fontSize: '13px',
                          color: '#15211d',
                        }}
                      />
                      <Line
                        type="monotone"
                        dataKey="positive"
                        name="Positive"
                        stroke={SENTIMENT_COLORS.positive}
                        strokeWidth={2.5}
                        dot={(props) => {
                          const { cx, cy, payload } = props;
                          if (cx === undefined || cy === undefined) return <g />;
                          return (
                            <circle
                              key={`pos-${payload.bucket_start}`}
                              cx={cx}
                              cy={cy}
                              r={payload.isSmall ? 4.5 : 3.5}
                              fill={payload.isSmall ? '#fbfcfb' : '#ffffff'}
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
                        strokeWidth={2.2}
                        strokeDasharray="6 3"
                        dot={{ r: 3.5, fill: '#ffffff', strokeWidth: 2 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="negative"
                        name="Negative"
                        stroke={SENTIMENT_COLORS.negative}
                        strokeWidth={2.2}
                        strokeDasharray="2 3"
                        dot={{ r: 3.5, fill: '#ffffff', strokeWidth: 2 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>

                {hasSmallBuckets && (
                  <p className="text-[12px] text-[#71817b]">
                    Dashed markers indicate small-sample buckets (&lt; 20 scored comments).
                  </p>
                )}
              </div>
            )}
          </ChartTableToggle>
        </div>
      </section>

      {/* Top / Recent Analyzed Videos */}
      <section aria-label="Video performance" className="ci-card overflow-hidden">
        <div className="flex items-center justify-between gap-4 px-6 py-5 border-b border-[#e8eeeb]">
          <div>
            <h2 className="font-display text-[18px] font-semibold text-[#15211d]">
              Video performance
            </h2>
            <p className="mt-0.5 text-[13px] text-[#71817b]">
              Recent analyzed videos and CSV datasets
            </p>
          </div>
          <Link
            to="/videos"
            className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[#1f9d74] hover:text-[#198562] transition-colors whitespace-nowrap shrink-0"
          >
            <span>All videos</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        {data.top_videos.length === 0 ? (
          <div className="px-6 py-10 text-center text-[14px] text-[#71817b]">
            No completed videos in this period yet.
          </div>
        ) : (
          <ul className="divide-y divide-[#e8eeeb]">
            {data.top_videos.map((video) => {
              const display = adaptVideoDisplay(video);
              return (
                <li key={video.id}>
                  <Link
                    to={`/videos/${encodeURIComponent(video.id)}`}
                    className="group flex flex-col gap-4 px-6 py-4 transition-colors hover:bg-[#f4f8f5]/60 md:flex-row md:items-center md:gap-6"
                  >
                    <div className="flex items-start gap-4 md:flex-1 min-w-0">
                      <VideoThumbnail
                        src={video.thumbnail_url}
                        title={display.title}
                        source={video.source}
                        className="w-28 sm:w-32 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-display text-[15px] font-semibold text-[#15211d] group-hover:text-[#1f9d74] transition-colors line-clamp-2">
                            {display.title}
                          </h3>
                          <SourceBadge source={video.source} />
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-[#71817b]">
                          <span>
                            {video.latest_run?.finished_at
                              ? formatRelativeTime(video.latest_run.finished_at)
                              : formatRelativeTime(video.added_at)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-num">
                            {formatNumber(video.comments_collected)} comments
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="md:w-[300px] lg:w-[330px] shrink-0">
                      <SentimentBar
                        positive={display.roundedShares.positive}
                        neutral={display.roundedShares.neutral}
                        negative={display.roundedShares.negative}
                        runStatus={video.latest_run?.status}
                        isPreviousAnalysis={display.isPreviousAnalysis}
                        compact
                      />
                    </div>

                    <div className="hidden md:flex items-center justify-end shrink-0 text-[#71817b] group-hover:text-[#1f9d74] transition-colors">
                      <ChevronRight className="h-5 w-5" aria-hidden="true" />
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
