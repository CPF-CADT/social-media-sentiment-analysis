import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, FileDown } from 'lucide-react';
import { Link, useSearchParams } from 'react-router-dom';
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
  formatDateTime,
  formatNumber,
  formatPercent,
  formatShortDate,
  getRoundedShares,
  isCompletedRunStatus,
  mapErrorCodeMessage,
  type CompareItem,
} from '../api';
import { ChartTableToggle } from '../components/ChartTableToggle';
import { ReanalyzeMenu } from '../components/ReanalyzeMenu';
import { ReportDialog } from '../components/ReportDialog';
import { SentimentBar } from '../components/SentimentBar';
import { EmptyState, ErrorState, SkeletonBlock, SourceBadge } from '../components/StateBlocks';

const LINE_COLORS = ['#1f9d74', '#e8893a', '#35605a', '#64748b'];
const LINE_DASHES = [undefined, '6 3', '2 3', '8 4 2 4'];

export function ComparePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [limitWarning, setLimitWarning] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);

  const selectedRunIds = useMemo(() => {
    const raw = searchParams.get('runs') ?? '';
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }, [searchParams]);

  const videosQuery = useQuery({
    queryKey: ['videos', 'for-compare'],
    queryFn: () => apiClient.getVideos({ limit: 50, status: 'completed' }),
    staleTime: 60_000,
  });

  const allVideos = videosQuery.data?.items ?? [];
  const completedVideos = allVideos.filter((v) => v.summary && v.latest_run);

  const compareQuery = useQuery({
    queryKey: ['compare', selectedRunIds],
    queryFn: ({ signal }) => apiClient.compareRuns(selectedRunIds, { signal }),
    enabled: selectedRunIds.length >= 2,
  });

  // Check if R5 significance recommendation exists on the first compared run
  const firstRunId = selectedRunIds[0];
  const r5Query = useQuery({
    queryKey: ['compare-r5', firstRunId],
    queryFn: ({ signal }) => apiClient.getRunRecommendations(firstRunId!, { signal }),
    enabled: Boolean(firstRunId && selectedRunIds.length === 2),
  });
  const r5Rec = (compareQuery.data?.recommendations ?? r5Query.data?.items)?.find((r) => r.rule_id === 'R5');

  const updateRunSelection = (nextRuns: string[]) => {
    setLimitWarning(null);
    const next = new URLSearchParams(searchParams);
    if (nextRuns.length === 0) next.delete('runs');
    else next.set('runs', nextRuns.join(','));
    setSearchParams(next, { replace: true });
  };

  const toggleVideoSelection = (runId: string) => {
    if (selectedRunIds.includes(runId)) {
      updateRunSelection(selectedRunIds.filter((id) => id !== runId));
      return;
    }
    if (selectedRunIds.length >= 4) {
      setLimitWarning('You can compare up to 4 videos at once. Deselect one to add another.');
      return;
    }
    updateRunSelection([...selectedRunIds, runId]);
  };

  const items: CompareItem[] = compareQuery.data?.items ?? [];
  const caveats = compareQuery.data?.caveats ?? [];

  // Build overlaid calendar-date chart rows of Positive share (%)
  const overlayDates = useMemo(() => {
    const dateSet = new Set<string>();
    items.forEach((item) => {
      item.trend.points.forEach((p) => dateSet.add(p.bucket_start));
    });
    const sortedDates = Array.from(dateSet).sort();
    return sortedDates.map((date) => {
      const row: Record<string, string | number | null> = {
        date,
        label: formatShortDate(date),
      };
      items.forEach((item, idx) => {
        const pt = item.trend.points.find((p) => p.bucket_start === date);
        row[`series_${idx}`] =
          pt && pt.shares.positive !== null ? Math.round(pt.shares.positive * 100) : null;
      });
      return row;
    });
  }, [items]);

  // Positive share difference rule (>= 30 scored on both)
  const diffStats = useMemo(() => {
    if (items.length !== 2) return null;
    const [a, b] = items as [CompareItem, CompareItem];
    if (
      a.summary.shares.positive === null ||
      b.summary.shares.positive === null ||
      a.summary.scored < 30 ||
      b.summary.scored < 30
    ) {
      return null;
    }
    const deltaPts = Number(
      ((a.summary.shares.positive - b.summary.shares.positive) * 100).toFixed(1)
    );
    return {
      aTitle: a.video.title ?? a.video.id,
      bTitle: b.video.title ?? b.video.id,
      deltaPts,
    };
  }, [items]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 tabIndex={-1} className="font-display text-[28px] sm:text-[32px] font-bold tracking-tight text-[#15211d] focus:outline-none">
            Compare
          </h1>
          <p className="mt-1 text-[15px] text-[#71817b]">
            Compare sentiment breakdowns, trends, and topics across 2 to 4 completed runs.
          </p>
        </div>

        {items.length >= 2 && (
          <button
            type="button"
            onClick={() => setReportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5]"
          >
            <FileDown className="h-4 w-4 text-[#1f9d74]" aria-hidden="true" />
            <span>Create report</span>
          </button>
        )}
      </div>

      {/* Picker */}
      <section className="ci-card p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-[16px] font-semibold text-[#15211d]">
            Select 2 to 4 completed videos/runs ({selectedRunIds.length} selected)
          </h2>
          {selectedRunIds.length > 0 && (
            <button
              type="button"
              onClick={() => updateRunSelection([])}
              className="text-[13px] font-medium text-[#71817b] hover:text-[#15211d]"
            >
              Clear selection
            </button>
          )}
        </div>

        {limitWarning && (
          <p role="alert" className="rounded-xl border border-[#e8893a]/35 bg-[#e8893a]/12 px-4 py-2.5 text-[13px] text-[#9c4c11]">
            {limitWarning}
          </p>
        )}

        {videosQuery.isLoading ? (
          <SkeletonBlock className="h-24 w-full" />
        ) : completedVideos.length < 2 ? (
          <EmptyState
            title="Need at least two completed videos"
            description="Add and analyze at least two videos to compare them."
            action={
              <Link
                to="/add"
                className="rounded-xl bg-[#1f9d74] px-4 py-2 text-[13.5px] font-medium text-white"
              >
                Add Videos
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {allVideos.map((v) => {
              const completed = Boolean(v.summary && (v.latest_completed_run_id || (v.latest_run && isCompletedRunStatus(v.latest_run.status))));
              const runId = v.latest_completed_run_id ?? v.latest_run?.id ?? '';
              const checked = Boolean(runId && selectedRunIds.includes(runId));
              return (
                <button
                  key={v.id}
                  type="button"
                  disabled={!completed}
                  onClick={() => toggleVideoSelection(runId)}
                  aria-pressed={checked}
                  className={`flex items-start justify-between gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                    !completed
                      ? 'border-[#e8eeeb] bg-[#fbfcfb] opacity-60 cursor-not-allowed'
                      : checked
                        ? 'border-[#1f9d74] bg-[#1f9d74]/8'
                        : 'border-[#e8eeeb] bg-white hover:bg-[#f4f8f5]'
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-[14px] font-semibold text-[#15211d]">
                        {v.title ?? v.id}
                      </span>
                      <SourceBadge source={v.source} />
                    </div>
                    <p className="text-[12px] text-[#71817b]">
                      {completed
                        ? `${formatNumber(v.summary!.scored)} scored · Model ${v.latest_run?.model_version ?? 'unknown'}`
                        : `Not selectable: latest run is ${v.latest_run?.status ?? 'not run'}`}
                    </p>
                  </div>
                  <span
                    className={`rounded-md px-2 py-0.5 text-[11.5px] font-semibold shrink-0 ${
                      checked ? 'bg-[#1f9d74] text-white' : 'bg-[#f4f8f5] text-[#51605b]'
                    }`}
                  >
                    {checked ? 'Selected' : completed ? 'Select' : 'Unavailable'}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {selectedRunIds.length < 2 && completedVideos.length >= 2 && (
        <EmptyState
          title="Choose at least two runs above"
          description="Select 2 to 4 completed analyses to see side-by-side metrics, caveats, and overlaid positive trends."
        />
      )}

      {compareQuery.isLoading && selectedRunIds.length >= 2 && (
        <SkeletonBlock className="h-72 w-full rounded-2xl" />
      )}

      {compareQuery.isError && (
        <ErrorState
          title="Comparison failed"
          message={
            compareQuery.error instanceof ApiRequestError
              ? mapErrorCodeMessage(compareQuery.error.code, compareQuery.error.message)
              : 'Could not compare selected runs.'
          }
          onRetry={() => compareQuery.refetch()}
        />
      )}

      {items.length >= 2 && (
        <div className="space-y-6">
          {/* Un-dismissible Caveats */}
          {caveats.map((caveat, idx) => (
            <div
              key={`${caveat.code}-${idx}`}
              role="note"
              className="ci-card px-5 py-4 border-[#e8893a]/40 bg-[#e8893a]/10 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5 text-[13.5px] text-[#9c4c11]">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{caveat.message}</span>
              </div>
              {caveat.code === 'DIFFERENT_MODEL_VERSION' && items[0] && (
                <ReanalyzeMenu
                  videoId={items[0].video.id}
                  videoTitle={items[0].video.title ?? items[0].video.id}
                  isCsvDataset={items[0].video.source === 'csv_dataset'}
                  compact
                  defaultLabel="Re-score older run"
                  onRunCreated={() => {
                    void videosQuery.refetch();
                  }}
                />
              )}
            </div>
          ))}

          {/* Positive Share Difference Row (strictly gated >=30 scored) */}
          {diffStats && (
            <div className="ci-card p-5 space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <p className="text-[14px] font-semibold text-[#15211d]">
                  Positive share difference (points):{' '}
                  <span className="font-num text-[18px] text-[#146c4b]">
                    {diffStats.deltaPts > 0 ? `+${diffStats.deltaPts}` : diffStats.deltaPts} pts
                  </span>
                </p>
                <span className="text-[12.5px] font-medium text-[#71817b]">
                  {r5Rec ? 'Significance check available (R5)' : 'Not tested for statistical significance'}
                </span>
              </div>
              {r5Rec && (
                <p className="text-[13px] text-[#51605b]">
                  {r5Rec.text}
                </p>
              )}
            </div>
          )}

          {/* Side-by-side summary cards & 100% stacked bar */}
          <h2 className="text-[17px] font-semibold">Sentiment breakdown comparison</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {items.map((item, idx) => {
              const rounded = getRoundedShares(item.summary);
              return (
                <div key={item.run_id} className="ci-card p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full mr-2"
                        style={{ backgroundColor: LINE_COLORS[idx % LINE_COLORS.length] }}
                        aria-hidden="true"
                      />
                      <span className="font-display text-[16px] font-semibold text-[#15211d]">
                        {item.video.title ?? item.video.id}
                      </span>
                      <p className="mt-1 text-[12px] text-[#71817b]">
                        Run {item.run_id} · {formatDateTime((item.run ?? item.video.latest_run)?.finished_at ?? item.video.added_at)} · Model{' '}
                        <code className="font-mono">{(item.run ?? item.video.latest_run)?.model_version ?? 'unknown'}</code>
                      </p>
                    </div>
                    <span className="font-num text-[13px] font-semibold text-[#15211d] shrink-0">
                      {formatNumber(item.summary.scored)} scored
                    </span>
                  </div>

                  <SentimentBar
                    positive={rounded.positive}
                    neutral={rounded.neutral}
                    negative={rounded.negative}
                  />

                  <div className="flex items-center justify-between text-[12.5px] text-[#71817b] border-t border-[#e8eeeb] pt-2.5">
                    <span>Mean confidence: {formatPercent(item.summary.mean_confidence, 1)}</span>
                    <span>
                      Counts: +{formatNumber(item.summary.counts.positive)} / ={formatNumber(item.summary.counts.neutral)} / −{formatNumber(item.summary.counts.negative)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Overlaid Positive Share Line Chart */}
          <section className="ci-card p-6">
            <ChartTableToggle
              title="Positive share over time (overlaid)"
              subtitle="Distinct line styles and markers distinguish each compared video."
              summaryText={`Comparing positive sentiment shares across ${items.length} runs.`}
              rows={overlayDates}
              rowKey={(r) => String(r.date)}
              columns={[
                { key: 'date', header: 'Date', render: (r) => String(r.date) },
                ...items.map((item, idx) => ({
                  key: `s_${idx}`,
                  header: item.video.title ?? item.run_id,
                  align: 'right' as const,
                  render: (r: Record<string, string | number | null>) =>
                    r[`series_${idx}`] === null ? '—' : `${r[`series_${idx}`]}%`,
                })),
              ]}
            >
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={overlayDates}>
                    <CartesianGrid stroke="#e8eeeb" strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fill: '#71817b', fontSize: 12 }} />
                    <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fill: '#71817b', fontSize: 12 }} />
                    <Tooltip />
                    {items.map((item, idx) => (
                      <Line
                        key={item.run_id}
                        type="monotone"
                        dataKey={`series_${idx}`}
                        name={item.video.title ?? item.run_id}
                        stroke={LINE_COLORS[idx % LINE_COLORS.length]}
                        strokeWidth={2.5}
                        strokeDasharray={LINE_DASHES[idx % LINE_DASHES.length]}
                        connectNulls
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </ChartTableToggle>
          </section>

          {/* Side-by-side Topics */}
          <section className="ci-card p-6 space-y-4">
            <h2 className="font-display text-[17px] font-semibold text-[#15211d]">
              Topics side by side
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {items.map((item) => (
                <div key={item.run_id} className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-4 space-y-2.5">
                  <h3 className="font-display text-[14.5px] font-semibold text-[#15211d]">
                    {item.video.title ?? item.run_id}
                  </h3>
                  {item.topics.status !== 'ready' || item.topics.topics.length === 0 ? (
                    <p className="text-[13px] text-[#71817b]">
                      Topics not ready ({item.topics.status.replace(/_/g, ' ')}).
                    </p>
                  ) : (
                    <ul className="space-y-1.5 text-[13px]">
                      {item.topics.topics.map((t) => (
                        <li key={t.id} className="flex justify-between gap-2">
                          <span className="text-[#15211d]">{t.label}</span>
                          <span className="font-num text-[#71817b] shrink-0">
                            {formatNumber(t.size)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {items.length >= 2 && (
        <ReportDialog
          open={reportOpen}
          onClose={() => setReportOpen(false)}
          allowedKinds={['pdf_comparison']}
          defaultKind="pdf_comparison"
          runIds={selectedRunIds}
          runLabel={items.map((i) => i.video.title ?? i.run_id).join(' vs ')}
          caveats={caveats.map((c) => c.message)}
        />
      )}
    </div>
  );
}
