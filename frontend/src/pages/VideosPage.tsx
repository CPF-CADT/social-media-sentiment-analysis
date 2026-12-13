import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Archive, ChevronRight, Clock, Plus, RotateCcw, Search, X } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  adaptVideoDisplay,
  apiClient,
  ApiRequestError,
  formatNumber,
  formatRelativeTime,
  isActiveRunStatus,
  mapErrorCodeMessage,
  type VideoSortOption,
  type VideoStatusFilter,
  type VideoSummary,
} from '../api';
import { AccessibleDialog } from '../components/AccessibleDialog';
import { ReanalyzeMenu } from '../components/ReanalyzeMenu';
import { SentimentBar } from '../components/SentimentBar';
import { EmptyState, ErrorState, SkeletonBlock, SourceBadge } from '../components/StateBlocks';
import { StatusPill } from '../components/StatusPill';
import { VideoThumbnail } from '../components/VideoThumbnail';
import { usePageVisible } from '../hooks/useEnvironmentStatus';

const STATUS_TABS: { value: VideoStatusFilter | 'archived'; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'completed', label: 'Completed' },
  { value: 'active', label: 'In progress' },
  { value: 'attention', label: 'Needs attention' },
  { value: 'archived', label: 'Archived' },
];

export function VideosPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isVisible = usePageVisible();
  const [searchParams, setSearchParams] = useSearchParams();

  const urlQ = searchParams.get('q') ?? '';
  const urlStatus = (searchParams.get('status') ?? 'all') as VideoStatusFilter | 'archived';
  const urlSort = (searchParams.get('sort') ?? 'added_desc') as VideoSortOption;

  const [searchInput, setSearchInput] = useState(urlQ);
  const [items, setItems] = useState<VideoSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState<number | undefined>(undefined);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<VideoSummary | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);

  useEffect(() => {
    setSearchInput(urlQ);
  }, [urlQ]);

  // Debounce search query into URL params (300ms)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (searchInput !== urlQ) {
        const next = new URLSearchParams(searchParams);
        if (searchInput.trim()) next.set('q', searchInput.trim());
        else next.delete('q');
        setSearchParams(next, { replace: true });
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput, urlQ, searchParams, setSearchParams]);

  const isArchivedTab = urlStatus === 'archived';
  const queryStatus: VideoStatusFilter | undefined = isArchivedTab ? undefined : urlStatus;

  const videosQuery = useQuery({
    queryKey: ['videos', { q: urlQ, status: urlStatus, sort: urlSort }],
    queryFn: ({ signal }) =>
      apiClient.getVideos(
        {
          q: urlQ || undefined,
          status: queryStatus,
          sort: urlSort,
          archived: isArchivedTab,
          limit: 25,
          include_total: true,
        },
        { signal }
      ),
  });

  useEffect(() => {
    if (videosQuery.data) {
      setItems(videosQuery.data.items);
      setNextCursor(videosQuery.data.next_cursor);
      setTotalCount(videosQuery.data.total);
      setLoadMoreError(null);
    }
  }, [videosQuery.data]);

  const hasActiveRows = items.some((v) => isActiveRunStatus(v.latest_run?.status));

  // Poll GET /runs?status=active every 5s when any row is active and page is visible
  useEffect(() => {
    if (!hasActiveRows || !isVisible) return;
    const interval = window.setInterval(async () => {
      try {
        const runsPage = await apiClient.getRuns({
          status: 'queued,collecting,analyzing,aggregating,paused_quota',
          limit: 50,
        });
        const runByVideo = new Map(runsPage.items.map((r) => [r.video_id, r]));
        let shouldRefetch = false;
        setItems((prev) =>
          prev.map((video) => {
            const latestActive = runByVideo.get(video.id);
            if (latestActive) {
              return { ...video, latest_run: latestActive };
            }
            if (isActiveRunStatus(video.latest_run?.status)) {
              shouldRefetch = true;
            }
            return video;
          })
        );
        if (shouldRefetch) {
          void videosQuery.refetch();
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 5_000);
    return () => window.clearInterval(interval);
  }, [hasActiveRows, isVisible, videosQuery]);

  const updateUrlParam = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (!value || (key === 'status' && value === 'all') || (key === 'sort' && value === 'added_desc')) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    setSearchParams(next, { replace: true });
  };

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const page = await apiClient.getVideos({
        q: urlQ || undefined,
        status: queryStatus,
        sort: urlSort,
        archived: isArchivedTab,
        limit: 25,
        cursor: nextCursor,
      });
      setItems((prev) => {
        const seen = new Set(prev.map((v) => v.id));
        const appended = page.items.filter((v) => !seen.has(v.id));
        return [...prev, ...appended];
      });
      setNextCursor(page.next_cursor);
    } catch (err) {
      setLoadMoreError(
        err instanceof ApiRequestError
          ? mapErrorCodeMessage(err.code, err.message)
          : 'Could not load more videos.'
      );
    } finally {
      setLoadingMore(false);
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    const targetId = archiveTarget.id;
    setActionBusyId(targetId);
    try {
      await apiClient.archiveVideo(targetId);
      setItems((prev) => prev.filter((v) => v.id !== targetId));
      setActionFeedback(`Archived "${archiveTarget.title ?? targetId}". Runs and history are preserved.`);
      setArchiveTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['videos'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err) {
      setActionFeedback(
        err instanceof ApiRequestError
          ? mapErrorCodeMessage(err.code, err.message)
          : 'Could not archive video.'
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const handleRestore = async (video: VideoSummary) => {
    setActionBusyId(video.id);
    try {
      await apiClient.restoreVideo(video.id);
      setItems((prev) => prev.filter((v) => v.id !== video.id));
      setActionFeedback(`Restored "${video.title ?? video.id}" to your workspace.`);
      void queryClient.invalidateQueries({ queryKey: ['videos'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    } catch (err) {
      setActionFeedback(
        err instanceof ApiRequestError
          ? mapErrorCodeMessage(err.code, err.message)
          : 'Could not restore video.'
      );
    } finally {
      setActionBusyId(null);
    }
  };

  const hasActiveFilters = Boolean(urlQ || urlStatus !== 'all' || urlSort !== 'added_desc');
  const apiErr = videosQuery.error instanceof ApiRequestError ? videosQuery.error : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 tabIndex={-1} className="font-display text-[28px] sm:text-[32px] font-bold tracking-tight text-[#15211d] focus:outline-none">
            My Videos
          </h1>
          <p className="mt-1 text-[15px] text-[#71817b]">
            Search, filter, reanalyze, and manage analyzed YouTube videos and CSV datasets.
          </p>
        </div>

        <Link
          to="/add"
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#1f9d74] px-4 py-2.5 text-[14px] font-medium text-white transition-colors hover:bg-[#198562] whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Add Videos</span>
        </Link>
      </div>

      {/* Filter & Sort Toolbar */}
      <div className="ci-card p-4 space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 lg:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71817b]"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search by title or channel..."
              aria-label="Search videos"
              className="w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] py-2.5 pl-10 pr-9 text-[14px] text-[#15211d] placeholder:text-[#71817b] focus:border-[#1f9d74] focus:bg-white focus:outline-none"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#71817b] hover:text-[#15211d]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div
              role="group"
              aria-label="Filter by status"
              className="inline-flex flex-wrap rounded-xl bg-[#f4f8f5] p-1 border border-[#e8eeeb] self-start"
            >
              {STATUS_TABS.map((tab) => {
                const active = urlStatus === tab.value;
                return (
                  <button
                    key={tab.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateUrlParam('status', tab.value)}
                    className={`rounded-lg px-3 py-1.5 text-[13px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-white text-[#15211d] shadow-[0_1px_2px_rgba(21,33,29,0.06)]'
                        : 'text-[#51605b] hover:text-[#15211d]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <label
                htmlFor="video-sort"
                className="text-[13px] font-medium text-[#71817b] whitespace-nowrap"
              >
                Sort by
              </label>
              <select
                id="video-sort"
                value={urlSort}
                onChange={(e) => updateUrlParam('sort', e.target.value)}
                className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-2 text-[13px] font-medium text-[#15211d] focus:border-[#1f9d74] focus:bg-white focus:outline-none"
              >
                <option value="added_desc">Recently added</option>
                <option value="comments_desc">Most comments</option>
                <option value="positive_desc">Highest positive</option>
                <option value="positive_asc">Lowest positive</option>
              </select>
            </div>
          </div>
        </div>

        {hasActiveRows && (
          <div className="flex items-center gap-2 border-t border-[#e8eeeb] pt-3 text-[13px] text-[#51605b]">
            <Clock className="h-4 w-4 text-[#1f9d74] shrink-0" aria-hidden="true" />
            <span>Active runs refresh automatically every 5 seconds while this tab is open.</span>
          </div>
        )}
      </div>

      {actionFeedback && (
        <div role="status" className="rounded-xl border border-[#1f9d74]/25 bg-[#1f9d74]/8 px-4 py-3 text-[13px] text-[#146c4b]">
          {actionFeedback}
        </div>
      )}

      {videosQuery.isLoading && (
        <div className="ci-card overflow-hidden divide-y divide-[#e8eeeb]" aria-busy="true">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex items-center gap-4 px-6 py-4">
              <SkeletonBlock className="h-16 w-28 rounded-xl shrink-0" />
              <div className="flex-1 space-y-2">
                <SkeletonBlock className="h-4 w-3/4" />
                <SkeletonBlock className="h-3.5 w-32" />
              </div>
              <SkeletonBlock className="hidden md:block h-6 w-48" />
            </div>
          ))}
        </div>
      )}

      {videosQuery.isError && (
        <ErrorState
          title="Could not load videos"
          message={
            apiErr
              ? mapErrorCodeMessage(apiErr.code, apiErr.message, apiErr.retryAfterSeconds)
              : 'Failed to load videos.'
          }
          code={apiErr?.code}
          requestId={apiErr?.requestId}
          onRetry={() => videosQuery.refetch()}
        />
      )}

      {!videosQuery.isLoading && !videosQuery.isError && items.length === 0 && (
        <EmptyState
          title={hasActiveFilters ? 'No videos match' : 'No videos yet'}
          description={
            hasActiveFilters
              ? 'No videos match your current search or filter settings.'
              : 'Paste YouTube links or upload a CSV dataset on Add Videos.'
          }
          action={
            hasActiveFilters ? (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setSearchParams(new URLSearchParams(), { replace: true });
                }}
                className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[14px] font-medium text-[#15211d] hover:bg-[#f4f8f5]"
              >
                Clear filters
              </button>
            ) : (
              <Link
                to="/add"
                className="inline-flex items-center gap-2 rounded-xl bg-[#1f9d74] px-5 py-2.5 text-[14px] font-medium text-white hover:bg-[#198562]"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add Videos</span>
              </Link>
            )
          }
        />
      )}

      {!videosQuery.isLoading && !videosQuery.isError && items.length > 0 && (
        <div className="space-y-4">
          {totalCount !== undefined && (
            <p className="text-[13px] text-[#71817b]">
              Showing <span className="font-num font-semibold text-[#15211d]">{items.length}</span> of{' '}
              <span className="font-num font-semibold text-[#15211d]">{formatNumber(totalCount)}</span>
            </p>
          )}

          <div className="ci-card overflow-hidden">
            <ul className="divide-y divide-[#e8eeeb]">
              {items.map((video) => {
                const display = adaptVideoDisplay(video);
                const detailPath = `/videos/${encodeURIComponent(video.id)}`;
                const activeRun = video.latest_run;

                return (
                  <li
                    key={video.id}
                    className="px-6 py-4 flex flex-col gap-4 lg:flex-row lg:items-center lg:gap-6 hover:bg-[#f4f8f5]/45 transition-colors"
                  >
                    <div className="flex items-start gap-4 flex-1 min-w-0">
                      <Link to={detailPath} className="shrink-0">
                        <VideoThumbnail
                          src={video.thumbnail_url}
                          title={display.title}
                          source={video.source}
                          className="w-28 sm:w-32"
                        />
                      </Link>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            to={detailPath}
                            className="font-display text-[15px] font-semibold text-[#15211d] hover:text-[#1f9d74] line-clamp-2"
                          >
                            {display.title}
                          </Link>
                          <SourceBadge source={video.source} />
                        </div>
                        <p className="text-[12.5px] text-[#71817b]">
                          {display.channelTitle} ·{' '}
                          <span className="font-num">
                            {formatNumber(video.comments_collected)} comments
                          </span>{' '}
                          ·{' '}
                          {activeRun?.finished_at
                            ? `Analyzed ${formatRelativeTime(activeRun.finished_at)}`
                            : `Added ${formatRelativeTime(video.added_at)}`}
                        </p>

                        {display.hasActiveRun && activeRun && (
                          <div className="pt-1 space-y-1 max-w-xs">
                            <p className="text-[12px] text-[#146c4b]">
                              {activeRun.stage ?? activeRun.status} ({formatNumber(activeRun.progress.collected)}
                              {activeRun.progress.reported_total !== null
                                ? ` / ${formatNumber(activeRun.progress.reported_total)}`
                                : ''})
                            </p>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#e8eeeb]">
                              <div
                                className="h-full rounded-full bg-[#1f9d74]"
                                style={{
                                  width: `${Math.min(100, Math.max(8, activeRun.progress.percent ?? 20))}%`,
                                }}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="lg:w-[270px] shrink-0">
                      <SentimentBar
                        positive={display.roundedShares.positive}
                        neutral={display.roundedShares.neutral}
                        negative={display.roundedShares.negative}
                        runStatus={activeRun?.status}
                        isPreviousAnalysis={display.isPreviousAnalysis}
                        compact
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2.5 lg:justify-end shrink-0">
                      {activeRun && <StatusPill status={activeRun.status} compact />}

                      {!isArchivedTab ? (
                        <div className="flex items-center gap-2">
                          <ReanalyzeMenu
                            videoId={video.id}
                            videoTitle={display.title}
                            isCsvDataset={video.source === 'csv_dataset'}
                            compact
                            onRunCreated={(run) => {
                              setItems((prev) =>
                                prev.map((v) =>
                                  v.id === video.id ? { ...v, latest_run: run } : v
                                )
                              );
                              setActionFeedback(`Reanalysis queued for "${display.title}".`);
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => setArchiveTarget(video)}
                            aria-label={`Archive ${display.title}`}
                            className="inline-flex items-center gap-1 rounded-xl border border-[#e8eeeb] bg-white px-2.5 py-1.5 text-[12.5px] font-medium text-[#71817b] hover:text-[#15211d] hover:bg-[#f4f8f5]"
                          >
                            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Archive</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => navigate(detailPath)}
                            aria-label={`View ${display.title}`}
                            className="rounded-xl p-1.5 text-[#71817b] hover:bg-[#f4f8f5] hover:text-[#1f9d74]"
                          >
                            <ChevronRight className="h-5 w-5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={actionBusyId === video.id}
                          onClick={() => handleRestore(video)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-[#e8eeeb] bg-white px-3 py-1.5 text-[12.5px] font-medium text-[#146c4b] hover:bg-[#f4f8f5] disabled:opacity-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Restore</span>
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          {loadMoreError && (
            <div role="alert" className="rounded-xl border border-[#9c2b1e]/25 bg-[#e8893a]/12 p-3 text-[13px] text-[#9c2b1e] flex items-center justify-between">
              <span>{loadMoreError}</span>
              <button
                type="button"
                onClick={handleLoadMore}
                className="font-semibold underline"
              >
                Retry
              </button>
            </div>
          )}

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
        open={archiveTarget !== null}
        onClose={() => setArchiveTarget(null)}
        title="Archive video?"
        description={archiveTarget?.title ?? undefined}
      >
        <div className="space-y-4">
          <p className="text-[14px] text-[#51605b] leading-relaxed">
            Archiving hides this video from your default list while preserving all runs and history.
            You can restore it anytime from the Archived filter.
          </p>
          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setArchiveTarget(null)}
              className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium text-[#15211d]"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={actionBusyId !== null}
              onClick={handleConfirmArchive}
              className="rounded-xl bg-[#1f9d74] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#198562]"
            >
              Archive video
            </button>
          </div>
        </div>
      </AccessibleDialog>
    </div>
  );
}
