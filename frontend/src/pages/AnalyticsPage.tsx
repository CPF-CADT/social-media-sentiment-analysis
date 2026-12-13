import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  apiClient,
  ApiRequestError,
  formatNumber,
  formatShortDate,
  getRoundedShares,
  mapErrorCodeMessage,
  type DateRangePreset,
  type TrendGranularity,
} from '../api';
import { ChartTableToggle } from '../components/ChartTableToggle';
import { EmptyState, ErrorState, SkeletonBlock } from '../components/StateBlocks';
import { SENTIMENT_COLORS } from '../constants/sentiment';

function rangeToFromIso(range: DateRangePreset): string | undefined {
  if (range === 'all') return undefined;
  const days = range === '7d' ? 7 : range === '90d' ? 90 : 30;
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

export function AnalyticsPage() {
  const settingsQuery = useQuery({
    queryKey: ['settings'],
    queryFn: () => apiClient.getSettings(),
    staleTime: 60_000,
  });

  const [range, setRange] = useState<DateRangePreset>('30d');
  const [rangeInitialized, setRangeInitialized] = useState(false);
  const [granularity, setGranularity] = useState<TrendGranularity>('week');
  const [selectedVideoIds, setSelectedVideoIds] = useState<string[]>([]);

  useEffect(() => {
    if (settingsQuery.data && !rangeInitialized) {
      setRange(settingsQuery.data.default_date_range);
      setRangeInitialized(true);
    }
  }, [settingsQuery.data, rangeInitialized]);

  const videosQuery = useQuery({
    queryKey: ['videos', 'completed-for-analytics'],
    queryFn: () => apiClient.getVideos({ status: 'completed', limit: 50 }),
    staleTime: 60_000,
  });

  const fromIso = rangeToFromIso(range);

  const trendQuery = useQuery({
    queryKey: ['analytics-trend', { fromIso, granularity, selectedVideoIds }],
    queryFn: ({ signal }) =>
      apiClient.getAnalyticsTrend(
        {
          from: fromIso,
          granularity,
          video_ids: selectedVideoIds.length > 0 ? selectedVideoIds : undefined,
        },
        { signal }
      ),
  });

  const chartRows = useMemo(
    () =>
      (trendQuery.data?.points ?? []).map((pt) => {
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
          posCount: pt.counts.positive,
          neuCount: pt.counts.neutral,
          negCount: pt.counts.negative,
          positive: r.positive,
          neutral: r.neutral,
          negative: r.negative,
        };
      }),
    [trendQuery.data?.points]
  );

  const hasSmallBuckets = chartRows.some((r) => r.isSmall);

  const toggleVideoId = (id: string) => {
    setSelectedVideoIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 tabIndex={-1} className="font-display text-[28px] sm:text-[32px] font-bold tracking-tight text-[#15211d] focus:outline-none">
          Analytics
        </h1>
        <p className="mt-1 text-[15px] text-[#71817b]">
          Cross-video sentiment trends computed from each video’s latest completed run.
        </p>
      </div>

      {/* Controls */}
      <div className="ci-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <label htmlFor="an-range" className="block text-[12px] font-medium text-[#71817b]">
                Date range
              </label>
              <select
                id="an-range"
                value={range}
                onChange={(e) => setRange(e.target.value as DateRangePreset)}
                className="mt-1 rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-2 text-[13.5px] font-medium text-[#15211d]"
              >
                <option value="7d">7 days</option>
                <option value="30d">30 days</option>
                <option value="90d">90 days</option>
                <option value="all">All time</option>
              </select>
            </div>

            <div>
              <span className="block text-[12px] font-medium text-[#71817b]">Granularity</span>
              <div className="mt-1 inline-flex rounded-xl bg-[#f4f8f5] p-1 border border-[#e8eeeb]">
                {(['day', 'week', 'month'] as TrendGranularity[]).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGranularity(g)}
                    className={`rounded-lg px-3 py-1.5 text-[13px] font-medium capitalize ${
                      granularity === g
                        ? 'bg-white text-[#15211d] shadow-xs'
                        : 'text-[#51605b]'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {selectedVideoIds.length > 0 && (
            <button
              type="button"
              onClick={() => setSelectedVideoIds([])}
              className="text-[13px] font-medium text-[#1f9d74] hover:underline"
            >
              Reset video filter ({selectedVideoIds.length} selected)
            </button>
          )}
        </div>

        {(videosQuery.data?.items.length ?? 0) > 0 && (
          <div className="border-t border-[#e8eeeb] pt-3 space-y-2">
            <p className="text-[12.5px] font-semibold text-[#15211d]">
              Filter by videos (optional — leave unselected for all completed videos)
            </p>
            <div className="flex flex-wrap gap-2">
              {videosQuery.data!.items.map((v) => {
                const selected = selectedVideoIds.includes(v.id);
                return (
                  <button
                    key={v.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleVideoId(v.id)}
                    className={`rounded-xl border px-3 py-1.5 text-[12.5px] font-medium transition-colors ${
                      selected
                        ? 'border-[#1f9d74] bg-[#1f9d74]/10 text-[#146c4b]'
                        : 'border-[#e8eeeb] bg-[#fbfcfb] text-[#51605b] hover:text-[#15211d]'
                    }`}
                  >
                    {v.title ?? v.id}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {trendQuery.isLoading && <SkeletonBlock className="h-80 w-full rounded-2xl" />}

      {trendQuery.isError && (
        <ErrorState
          title="Could not load analytics"
          message={
            trendQuery.error instanceof ApiRequestError
              ? mapErrorCodeMessage(trendQuery.error.code, trendQuery.error.message)
              : 'Failed to load analytics trend.'
          }
          onRetry={() => trendQuery.refetch()}
        />
      )}

      {!trendQuery.isLoading && !trendQuery.isError && trendQuery.data && chartRows.length === 0 && (
        <EmptyState
          title="No analytics data for this selection"
          description="Analyze at least one video or widen the date range to inspect cross-video trends."
          action={
            <Link
              to="/add"
              className="rounded-xl bg-[#1f9d74] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#198562]"
            >
              Add Videos
            </Link>
          }
        />
      )}

      {!trendQuery.isLoading && !trendQuery.isError && trendQuery.data && chartRows.length > 0 && (
        <section className="ci-card p-6 space-y-5">
          <ChartTableToggle
            title="Cross-video sentiment shares"
            subtitle={`Coverage: ${formatNumber(trendQuery.data.coverage.with_timestamp)} of ${formatNumber(
              trendQuery.data.coverage.total
            )} comments include a timestamp`}
            summaryText={`${chartRows.length} buckets plotted across selected videos.`}
            rows={chartRows}
            rowKey={(r) => r.bucket_start}
            columns={[
              { key: 'date', header: 'Bucket', render: (r) => r.bucket_start },
              {
                key: 'scored',
                header: 'Scored',
                align: 'right',
                render: (r) => (r.isSmall ? `${r.scored} (small sample)` : r.scored),
              },
              { key: 'pos', header: 'Positive', align: 'right', render: (r) => `${r.posCount} (${r.positive ?? 0}%)` },
              { key: 'neu', header: 'Neutral', align: 'right', render: (r) => `${r.neuCount} (${r.neutral ?? 0}%)` },
              { key: 'neg', header: 'Negative', align: 'right', render: (r) => `${r.negCount} (${r.negative ?? 0}%)` },
            ]}
          >
            <div className="space-y-3">
              <div className="h-[320px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartRows}>
                    <CartesianGrid stroke="#e8eeeb" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: '#71817b', fontSize: 12 }} />
                    <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fill: '#71817b', fontSize: 12 }} />
                    <Tooltip
                      formatter={(value, name, item) => {
                        const row = item?.payload as (typeof chartRows)[number] | undefined;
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
                      strokeWidth={2.5}
                      dot={(props) => {
                        const { cx, cy, payload } = props;
                        if (cx === undefined || cy === undefined) return <g />;
                        return (
                          <circle
                            key={payload.bucket_start}
                            cx={cx}
                            cy={cy}
                            r={payload.isSmall ? 4.5 : 3.5}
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
                      strokeWidth={2.2}
                      strokeDasharray="6 3"
                    />
                    <Line
                      type="monotone"
                      dataKey="negative"
                      name="Negative"
                      stroke={SENTIMENT_COLORS.negative}
                      strokeWidth={2.2}
                      strokeDasharray="2 3"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              {hasSmallBuckets && (
                <p className="text-[12.5px] text-[#71817b]">
                  Note: buckets with fewer than 20 scored comments are marked with dashed indicators.
                </p>
              )}
            </div>
          </ChartTableToggle>

          {/* Accessible Bucket Counts Table always visible below */}
          <div className="border-t border-[#e8eeeb] pt-5 space-y-2">
            <h3 className="font-display text-[15px] font-semibold text-[#15211d]">
              Bucket comment counts
            </h3>
            <div className="overflow-x-auto rounded-xl border border-[#e8eeeb]">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="bg-[#f4f8f5] border-b border-[#e8eeeb] text-[#71817b]">
                    <th scope="col" className="px-4 py-2.5 font-medium">Bucket</th>
                    <th scope="col" className="px-4 py-2.5 font-medium text-right">Scored</th>
                    <th scope="col" className="px-4 py-2.5 font-medium text-right">Positive</th>
                    <th scope="col" className="px-4 py-2.5 font-medium text-right">Neutral</th>
                    <th scope="col" className="px-4 py-2.5 font-medium text-right">Negative</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e8eeeb] bg-white">
                  {chartRows.map((row) => (
                    <tr key={row.bucket_start}>
                      <td className="px-4 py-2">{row.bucket_start}</td>
                      <td className="px-4 py-2 text-right font-num">{formatNumber(row.scored)}</td>
                      <td className="px-4 py-2 text-right font-num">{formatNumber(row.posCount)}</td>
                      <td className="px-4 py-2 text-right font-num">{formatNumber(row.neuCount)}</td>
                      <td className="px-4 py-2 text-right font-num">{formatNumber(row.negCount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
