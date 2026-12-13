import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  FileDown,
  Filter,
  Flag,
  Search,
  X,
} from 'lucide-react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  apiClient,
  ApiRequestError,
  formatDateTime,
  formatNumber,
  formatPercent,
  isCompletedRunStatus,
  mapErrorCodeMessage,
  SENTIMENT_DISPLAY_ORDER,
  SENTIMENT_LABELS,
  type CommentItem,
  type CommentOutcomeFilter,
  type CommentSortOption,
  type Sentiment,
} from '../api';
import { AccessibleDialog } from '../components/AccessibleDialog';
import { ReportDialog } from '../components/ReportDialog';
import { SentimentLabel } from '../components/SentimentLabel';
import { EmptyState, ErrorState, SkeletonBlock } from '../components/StateBlocks';

const RENDERED_CAP = 1000;

/**
 * Highlights search query matches safely using React text nodes (zero HTML injection).
 */
function renderHighlightedText(text: string, query: string): ReactNode {
  const needle = query.trim();
  if (!needle) return text;
  const lowerText = text.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  const parts: ReactNode[] = [];
  let cursor = 0;
  let matchIdx = lowerText.indexOf(lowerNeedle, cursor);
  let keyCounter = 0;

  while (matchIdx !== -1) {
    if (matchIdx > cursor) {
      parts.push(text.slice(cursor, matchIdx));
    }
    parts.push(
      <mark key={keyCounter++} className="rounded bg-[#1f9d74]/20 px-0.5 text-[#15211d]">
        {text.slice(matchIdx, matchIdx + needle.length)}
      </mark>
    );
    cursor = matchIdx + needle.length;
    matchIdx = lowerText.indexOf(lowerNeedle, cursor);
  }
  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }
  return parts;
}

export function CommentExplorerPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const videoQuery = useQuery({
    queryKey: ['video', id],
    queryFn: ({ signal }) => apiClient.getVideoById(id ?? '', { signal }),
    enabled: Boolean(id),
  });

  const completedRuns = useMemo(
    () => (videoQuery.data?.runs ?? []).filter((r) => isCompletedRunStatus(r.status)),
    [videoQuery.data?.runs]
  );

  const selectedRunId = searchParams.get('run_id') || completedRuns[0]?.id || undefined;
  const sentimentParam = searchParams.getAll('sentiment') as Sentiment[];
  const minConf = Number(searchParams.get('min_confidence') ?? '0');
  const maxConf = Number(searchParams.get('max_confidence') ?? '1');
  const urlQ = searchParams.get('q') ?? '';
  const publishedFrom = searchParams.get('published_from') ?? '';
  const publishedTo = searchParams.get('published_to') ?? '';
  const minLikes = searchParams.get('min_likes') ? Number(searchParams.get('min_likes')) : undefined;
  const isReplyParam = searchParams.get('is_reply');
  const statusOutcome = (searchParams.get('status') || '') as CommentOutcomeFilter | '';
  const hasFeedbackParam = searchParams.get('has_feedback');
  const sort = (searchParams.get('sort') || 'newest') as CommentSortOption;

  const [qInput, setQInput] = useState(urlQ);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [items, setItems] = useState<CommentItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [totalCount, setTotalCount] = useState<number | undefined>(undefined);
  const [loadingMore, setLoadingMore] = useState(false);
  const [expandedProbIds, setExpandedProbIds] = useState<Record<number, boolean>>({});
  const [feedbackTarget, setFeedbackTarget] = useState<CommentItem | null>(null);
  const [feedbackLabel, setFeedbackLabel] = useState<Sentiment>('neutral');
  const [feedbackNote, setFeedbackNote] = useState('');
  const [feedbackSaving, setFeedbackSaving] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);

  useEffect(() => {
    setQInput(urlQ);
  }, [urlQ]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (qInput !== urlQ) {
        const next = new URLSearchParams(searchParams);
        if (qInput.trim()) next.set('q', qInput.trim());
        else next.delete('q');
        setSearchParams(next, { replace: true });
      }
    }, 400);
    return () => window.clearTimeout(timer);
  }, [qInput, urlQ, searchParams, setSearchParams]);

  const queryParamsObj = useMemo(
    () => ({
      run_id: selectedRunId,
      sentiment: sentimentParam.length > 0 ? sentimentParam : undefined,
      min_confidence: minConf > 0 ? minConf : undefined,
      max_confidence: maxConf < 1 ? maxConf : undefined,
      q: urlQ || undefined,
      published_from: publishedFrom || undefined,
      published_to: publishedTo && publishedTo.length === 10 ? publishedTo + 'T23:59:59.999999Z' : publishedTo || undefined,
      min_likes: minLikes,
      is_reply:
        isReplyParam === 'false' ? false : isReplyParam === 'true' ? true : undefined,
      status: statusOutcome || undefined,
      has_feedback:
        hasFeedbackParam === 'true'
          ? true
          : hasFeedbackParam === 'false'
            ? false
            : undefined,
      sort,
      limit: 50,
      include_total: true,
    }),
    [
      selectedRunId,
      sentimentParam,
      minConf,
      maxConf,
      urlQ,
      publishedFrom,
      publishedTo,
      minLikes,
      isReplyParam,
      statusOutcome,
      hasFeedbackParam,
      sort,
    ]
  );

  const commentsQuery = useQuery({
    queryKey: ['video-comments', id, queryParamsObj],
    queryFn: ({ signal }) => apiClient.getVideoComments(id ?? '', queryParamsObj, { signal }),
    enabled: Boolean(id),
    placeholderData: (prev) => prev,
  });

  useEffect(() => {
    if (commentsQuery.data) {
      setItems(commentsQuery.data.items.slice(0, RENDERED_CAP));
      setNextCursor(commentsQuery.data.next_cursor);
      setTotalCount(commentsQuery.data.total);
    }
  }, [commentsQuery.data]);

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (!value) next.delete(key);
    else next.set(key, value);
    setSearchParams(next, { replace: true });
  };

  const toggleSentiment = (sent: Sentiment) => {
    const next = new URLSearchParams(searchParams);
    const existing = next.getAll('sentiment');
    next.delete('sentiment');
    if (existing.includes(sent)) {
      for (const item of existing) {
        if (item !== sent) next.append('sentiment', item);
      }
    } else {
      for (const item of existing) next.append('sentiment', item);
      next.append('sentiment', sent);
    }
    setSearchParams(next, { replace: true });
  };

  const clearAllFilters = () => {
    setQInput('');
    const next = new URLSearchParams();
    if (selectedRunId) next.set('run_id', selectedRunId);
    setSearchParams(next, { replace: true });
  };

  const handleLoadMore = async () => {
    if (!id || !nextCursor || loadingMore || items.length >= RENDERED_CAP) return;
    setLoadingMore(true);
    try {
      const page = await apiClient.getVideoComments(id, {
        ...queryParamsObj,
        cursor: nextCursor,
        include_total: false,
      });
      setItems((prev) => {
        const seen = new Set(prev.map((c) => c.id));
        const merged = [...prev, ...page.items.filter((c) => !seen.has(c.id))];
        return merged.slice(0, RENDERED_CAP);
      });
      setNextCursor(page.next_cursor);
    } finally {
      setLoadingMore(false);
    }
  };

  const openFeedbackDialog = (comment: CommentItem) => {
    const currentLabel = comment.prediction?.label;
    const alternatives = SENTIMENT_DISPLAY_ORDER.filter((s) => s !== currentLabel);
    setFeedbackTarget(comment);
    setFeedbackLabel(alternatives[0] ?? 'neutral');
    setFeedbackNote('');
    setFeedbackError(null);
  };

  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackTarget?.prediction || feedbackSaving) return;
    setFeedbackSaving(true);
    setFeedbackError(null);
    try {
      await apiClient.submitFeedback(feedbackTarget.prediction.id, {
        suggested_label: feedbackLabel,
        note: feedbackNote.trim() || undefined,
      });
      setItems((prev) =>
        prev.map((c) =>
          c.id === feedbackTarget.id
            ? { ...c, feedback: { status: 'pending', suggested_label: feedbackLabel } }
            : c
        )
      );
      setFeedbackTarget(null);
      void queryClient.invalidateQueries({ queryKey: ['video-comments', id] });
    } catch (err) {
      setFeedbackError(
        err instanceof ApiRequestError
          ? mapErrorCodeMessage(err.code, err.message)
          : 'Could not submit feedback.'
      );
    } finally {
      setFeedbackSaving(false);
    }
  };

  const handleWithdrawFeedback = async (comment: CommentItem) => {
    if (!comment.prediction) return;
    await apiClient.withdrawFeedback(comment.prediction.id);
    setItems((prev) =>
      prev.map((c) => (c.id === comment.id ? { ...c, feedback: null } : c))
    );
  };

  const activeChips: { label: string; removeLabel: string; onRemove: () => void }[] = [];
  for (const s of sentimentParam) {
    activeChips.push({
      label: `Sentiment: ${SENTIMENT_LABELS[s]}`,
      removeLabel: `Remove filter: ${s}`,
      onRemove: () => toggleSentiment(s),
    });
  }
  if (minConf > 0) {
    activeChips.push({
      label: `Min confidence: ${minConf.toFixed(2)}`,
      removeLabel: 'Remove filter: minimum confidence',
      onRemove: () => setParam('min_confidence', null),
    });
  }
  if (maxConf < 1) {
    activeChips.push({
      label: `Max confidence: ${maxConf.toFixed(2)}`,
      removeLabel: 'Remove filter: maximum confidence',
      onRemove: () => setParam('max_confidence', null),
    });
  }
  if (urlQ) {
    activeChips.push({
      label: `Search: "${urlQ}"`,
      removeLabel: 'Remove filter: search query',
      onRemove: () => {
        setQInput('');
        setParam('q', null);
      },
    });
  }
  if (statusOutcome) {
    activeChips.push({
      label: `Outcome: ${statusOutcome.replace(/_/g, ' ')}`,
      removeLabel: 'Remove filter: outcome',
      onRemove: () => setParam('status', null),
    });
  }
  if (isReplyParam === 'false') {
    activeChips.push({
      label: 'Top-level comments only',
      removeLabel: 'Remove filter: top-level only',
      onRemove: () => setParam('is_reply', null),
    });
  }
  if (minLikes && minLikes > 0) {
    activeChips.push({
      label: `Likes ≥ ${minLikes}`,
      removeLabel: 'Remove filter: minimum likes',
      onRemove: () => setParam('min_likes', null),
    });
  }
  if (hasFeedbackParam === 'true') {
    activeChips.push({
      label: 'Has feedback',
      removeLabel: 'Remove filter: has feedback',
      onRemove: () => setParam('has_feedback', null),
    });
  }

  const filterControls = (
    <div className="space-y-5">
      {completedRuns.length > 0 && (
        <div>
          <label htmlFor="ce-run" className="block text-[12.5px] font-semibold text-[#15211d]">
            Analysis run
          </label>
          <select
            id="ce-run"
            value={selectedRunId ?? ''}
            onChange={(e) => setParam('run_id', e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-2 text-[13px]"
          >
            {completedRuns.map((r) => (
              <option key={r.id} value={r.id}>
                {r.id} ({r.model_version ?? 'unknown'})
              </option>
            ))}
          </select>
        </div>
      )}

      <fieldset className="space-y-2">
        <legend className="text-[12.5px] font-semibold text-[#15211d]">Sentiment</legend>
        <div className="space-y-1.5">
          {SENTIMENT_DISPLAY_ORDER.map((sent) => (
            <label key={sent} className="flex items-center gap-2 text-[13.5px] text-[#15211d]">
              <input
                type="checkbox"
                checked={sentimentParam.includes(sent)}
                onChange={() => toggleSentiment(sent)}
                className="h-4 w-4 rounded border-[#d7e2dc] text-[#1f9d74]"
              />
              <span>{SENTIMENT_LABELS[sent]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-2">
        <span className="block text-[12.5px] font-semibold text-[#15211d]">
          Confidence range (0 to 1)
        </span>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label htmlFor="ce-min-conf" className="text-[11px] text-[#71817b]">
              Min
            </label>
            <input
              id="ce-min-conf"
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={minConf}
              onChange={(e) => setParam('min_confidence', e.target.value)}
              className="w-full rounded-lg border border-[#e8eeeb] bg-[#fbfcfb] px-2.5 py-1.5 font-num text-[13px]"
            />
          </div>
          <div>
            <label htmlFor="ce-max-conf" className="text-[11px] text-[#71817b]">
              Max
            </label>
            <input
              id="ce-max-conf"
              type="number"
              min={0}
              max={1}
              step={0.05}
              value={maxConf}
              onChange={(e) => setParam('max_confidence', e.target.value)}
              className="w-full rounded-lg border border-[#e8eeeb] bg-[#fbfcfb] px-2.5 py-1.5 font-num text-[13px]"
            />
          </div>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={minConf}
          aria-label="Minimum confidence slider"
          onChange={(e) => setParam('min_confidence', e.target.value)}
          className="w-full accent-[#1f9d74]"
        />
      </div>

      <div className="space-y-2">
        <label htmlFor="ce-outcome" className="block text-[12.5px] font-semibold text-[#15211d]">
          Outcome
        </label>
        <select
          id="ce-outcome"
          value={statusOutcome}
          onChange={(e) => setParam('status', e.target.value || null)}
          className="w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-2 text-[13px]"
        >
          <option value="">All outcomes</option>
          <option value="scored">Scored</option>
          <option value="unsupported_language">Unsupported language</option>
          <option value="unscorable_empty">No text to analyze</option>
        </select>
      </div>

      <div className="space-y-2">
        <label htmlFor="ce-replies" className="block text-[12.5px] font-semibold text-[#15211d]">
          Comment thread
        </label>
        <select
          id="ce-replies"
          value={isReplyParam ?? ''}
          onChange={(e) => setParam('is_reply', e.target.value || null)}
          className="w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-2 text-[13px]"
        >
          <option value="">All comments & replies</option>
          <option value="false">Top-level comments only</option>
          <option value="true">Replies only</option>
        </select>
      </div>

      <div className="grid grid-cols-1 gap-2.5">
        <div>
          <label htmlFor="ce-from" className="block text-[12px] font-medium text-[#71817b]">
            From date
          </label>
          <input
            id="ce-from"
            type="date"
            value={publishedFrom}
            onChange={(e) => setParam('published_from', e.target.value || null)}
            className="mt-1 w-full rounded-lg border border-[#e8eeeb] bg-[#fbfcfb] px-2.5 py-1.5 text-[13px]"
          />
        </div>
        <div>
          <label htmlFor="ce-to" className="block text-[12px] font-medium text-[#71817b]">
            To date
          </label>
          <input
            id="ce-to"
            type="date"
            value={publishedTo}
            onChange={(e) => setParam('published_to', e.target.value || null)}
            className="mt-1 w-full rounded-lg border border-[#e8eeeb] bg-[#fbfcfb] px-2.5 py-1.5 text-[13px]"
          />
        </div>
      </div>

      <div>
        <label htmlFor="ce-likes" className="block text-[12.5px] font-semibold text-[#15211d]">
          Minimum likes
        </label>
        <input
          id="ce-likes"
          type="number"
          min={0}
          value={minLikes ?? ''}
          onChange={(e) => setParam('min_likes', e.target.value || null)}
          placeholder="0"
          className="mt-1 w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-2 font-num text-[13px]"
        />
      </div>

      <label className="flex items-center gap-2 text-[13.5px] text-[#15211d]">
        <input
          type="checkbox"
          checked={hasFeedbackParam === 'true'}
          onChange={(e) => setParam('has_feedback', e.target.checked ? 'true' : null)}
          className="h-4 w-4 rounded border-[#d7e2dc] text-[#1f9d74]"
        />
        <span>Only comments with feedback</span>
      </label>
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <Link
            to={`/videos/${encodeURIComponent(id ?? '')}`}
            className="inline-flex items-center gap-1.5 text-[13.5px] font-medium text-[#51605b] hover:text-[#1f9d74]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Video Detail</span>
          </Link>
          <h1 tabIndex={-1} className="font-display text-[26px] sm:text-[30px] font-bold tracking-tight text-[#15211d] focus:outline-none">
            Comment Explorer
          </h1>
          {videoQuery.data?.title && (
            <p className="text-[14px] text-[#71817b]">{videoQuery.data.title}</p>
          )}
        </div>

        {selectedRunId && (
          <button
            type="button"
            onClick={() => setReportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#e8eeeb] bg-white px-3.5 py-2 text-[13.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5]"
          >
            <FileDown className="h-4 w-4 text-[#1f9d74]" aria-hidden="true" />
            <span>Create report</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* Desktop Filter Rail */}
        <aside aria-label="Comment filters" className="hidden lg:block lg:col-span-3 ci-card p-5">
          <div className="flex items-center justify-between pb-4 border-b border-[#e8eeeb] mb-4">
            <h2 className="font-display text-[15px] font-semibold text-[#15211d]">Filters</h2>
            {activeChips.length > 0 && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-[12.5px] font-medium text-[#1f9d74] hover:underline"
              >
                Clear all
              </button>
            )}
          </div>
          {filterControls}
        </aside>

        {/* Results Column */}
        <div className="lg:col-span-9 space-y-4">
          <div className="ci-card p-4 space-y-3">
            <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
              <div className="relative flex-1">
                <Search
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#71817b]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={qInput}
                  onChange={(e) => setQInput(e.target.value)}
                  placeholder="Search comments..."
                  aria-label="Search comments"
                  className="w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] py-2 pl-10 pr-8 text-[14px] text-[#15211d] focus:border-[#1f9d74] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className="lg:hidden inline-flex items-center gap-1.5 rounded-xl border border-[#e8eeeb] bg-white px-3.5 py-2 text-[13px] font-medium text-[#15211d]"
                >
                  <Filter className="h-4 w-4 text-[#1f9d74]" aria-hidden="true" />
                  <span>Filters</span>
                </button>

                <label htmlFor="ce-sort" className="text-[13px] font-medium text-[#71817b] whitespace-nowrap">
                  Sort
                </label>
                <select
                  id="ce-sort"
                  value={sort}
                  onChange={(e) => setParam('sort', e.target.value)}
                  className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-2 text-[13px] font-medium text-[#15211d]"
                >
                  <option value="newest">Newest</option>
                  <option value="oldest">Oldest</option>
                  <option value="likes">Most liked</option>
                  <option value="confidence_desc">Highest confidence</option>
                  <option value="confidence_asc">Lowest confidence</option>
                </select>
              </div>
            </div>

            {activeChips.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-t border-[#e8eeeb] pt-3">
                {activeChips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    aria-label={chip.removeLabel}
                    onClick={chip.onRemove}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#e8eeeb] bg-[#f4f8f5] px-2.5 py-1 text-[12px] font-medium text-[#15211d] hover:bg-[#eaf0ed]"
                  >
                    <span>{chip.label}</span>
                    <X className="h-3 w-3 text-[#71817b]" aria-hidden="true" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="text-[12px] font-medium text-[#1f9d74] hover:underline px-1"
                >
                  Clear all
                </button>
              </div>
            )}
          </div>

          {totalCount !== undefined && (
            <p className="text-[13px] text-[#71817b]">
              Showing <span className="font-num font-semibold text-[#15211d]">{items.length}</span> of{' '}
              <span className="font-num font-semibold text-[#15211d]">{formatNumber(totalCount)}</span>
            </p>
          )}

          {commentsQuery.isLoading && items.length === 0 && (
            <div className="ci-card p-6 space-y-4">
              {Array.from({ length: 5 }).map((_, i) => (
                <SkeletonBlock key={i} className="h-20 w-full" />
              ))}
            </div>
          )}

          {commentsQuery.isError && (
            <ErrorState
              title="Could not load comments"
              message={
                commentsQuery.error instanceof ApiRequestError
                  ? mapErrorCodeMessage(commentsQuery.error.code, commentsQuery.error.message)
                  : 'Failed to load comments.'
              }
              onRetry={() => commentsQuery.refetch()}
            />
          )}

          {!commentsQuery.isLoading && items.length === 0 && !commentsQuery.isError && (
            <EmptyState
              title="No comments match these filters"
              description="Try clearing one or more filters to inspect comments in this run."
              action={
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5]"
                >
                  Clear all
                </button>
              }
            />
          )}

          {items.length > 0 && (
            <div className={`ci-card overflow-hidden transition-opacity ${commentsQuery.isFetching ? 'opacity-70' : ''}`}>
              <ul className="divide-y divide-[#e8eeeb]">
                {items.map((comment) => {
                  const pred = comment.prediction;
                  const probOpen = Boolean(expandedProbIds[comment.id]);
                  return (
                    <li key={comment.id} className="p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {pred?.status === 'scored' && pred.label ? (
                            <SentimentLabel sentiment={pred.label} />
                          ) : pred?.status === 'unsupported_language' ? (
                            <span className="rounded-md border border-[#e8eeeb] bg-[#f4f8f5] px-2 py-0.5 text-[12px] font-medium text-[#51605b]">
                              Unsupported language
                            </span>
                          ) : (
                            <span className="rounded-md border border-[#e8eeeb] bg-[#f4f8f5] px-2 py-0.5 text-[12px] font-medium text-[#51605b]">
                              No text to analyze
                            </span>
                          )}

                          {pred?.status === 'scored' && (
                            <span className="font-num text-[12.5px] text-[#71817b]">
                              Model confidence: {formatPercent(pred.confidence, 0)}
                            </span>
                          )}
                          {pred?.low_confidence && (
                            <span className="rounded-md border border-[#e8893a]/35 bg-[#e8893a]/12 px-2 py-0.5 text-[11.5px] font-medium text-[#9c4c11]">
                              Low confidence
                            </span>
                          )}
                          {comment.text_repeat_count > 1 && (
                            <span className="rounded-md border border-[#e8eeeb] bg-[#fbfcfb] px-2 py-0.5 text-[11.5px] font-medium text-[#51605b]">
                              Posted {comment.text_repeat_count} times
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-3 text-[12px] text-[#71817b]">
                          {comment.published_at && <span>{formatDateTime(comment.published_at)}</span>}
                          <span className="font-num">{formatNumber(comment.like_count ?? 0)} likes</span>
                          {comment.reply_count !== null && (
                            <span className="font-num">{formatNumber(comment.reply_count)} replies</span>
                          )}
                        </div>
                      </div>

                      {/* Untrusted comment text rendered strictly as text nodes (never HTML) */}
                      <p className="text-[14.5px] leading-relaxed text-[#15211d] whitespace-pre-wrap break-words max-w-[80ch]">
                        {renderHighlightedText(comment.text, urlQ)}
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {pred?.status === 'scored' && pred.probabilities && (
                            <button
                              type="button"
                              aria-expanded={probOpen}
                              onClick={() =>
                                setExpandedProbIds((prev) => ({
                                  ...prev,
                                  [comment.id]: !prev[comment.id],
                                }))
                              }
                              className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#51605b] hover:text-[#15211d]"
                            >
                              <span>Probabilities & model</span>
                              {probOpen ? (
                                <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                              ) : (
                                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          )}
                        </div>

                        <div>
                          {comment.feedback ? (
                            <div className="flex items-center gap-2 text-[12.5px]">
                              <span className="text-[#146c4b] font-medium">
                                Feedback sent: {comment.feedback.status} ({SENTIMENT_LABELS[comment.feedback.suggested_label]})
                              </span>
                              {comment.feedback.status === 'pending' && (
                                <button
                                  type="button"
                                  onClick={() => handleWithdrawFeedback(comment)}
                                  className="text-[#9c2b1e] font-medium hover:underline"
                                >
                                  Withdraw
                                </button>
                              )}
                            </div>
                          ) : (
                            pred?.status === 'scored' && (
                              <button
                                type="button"
                                onClick={() => openFeedbackDialog(comment)}
                                className="inline-flex items-center gap-1 text-[12.5px] font-medium text-[#51605b] hover:text-[#1f9d74]"
                              >
                                <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                                <span>Report wrong label</span>
                              </button>
                            )
                          )}
                        </div>
                      </div>

                      {probOpen && pred?.probabilities && (
                        <div className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-3 text-[12.5px] text-[#51605b] flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap gap-4 font-num">
                            {SENTIMENT_DISPLAY_ORDER.map((s) => (
                              <span key={s}>
                                {SENTIMENT_LABELS[s]}: {formatPercent(pred.probabilities![s], 1)}
                              </span>
                            ))}
                          </div>
                          <span className="font-mono text-[11.5px] text-[#71817b]">
                            Model: {pred.model_version}
                          </span>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}

          {items.length >= RENDERED_CAP ? (
            <p className="text-center text-[13.5px] font-medium text-[#9c4c11]">
              Refine your filters to see more (1,000-row display cap reached).
            </p>
          ) : (
            nextCursor && (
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
            )
          )}
        </div>
      </div>

      {/* Mobile Filter Drawer */}
      <AccessibleDialog
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Filter comments"
      >
        <div className="space-y-4">
          {filterControls}
          <div className="flex items-center justify-between pt-3 border-t border-[#e8eeeb]">
            <button
              type="button"
              onClick={clearAllFilters}
              className="text-[13px] font-medium text-[#71817b]"
            >
              Clear all
            </button>
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="rounded-xl bg-[#1f9d74] px-4 py-2 text-[13.5px] font-medium text-white"
            >
              Done
            </button>
          </div>
        </div>
      </AccessibleDialog>

      {/* Report Wrong Label Dialog */}
      <AccessibleDialog
        open={feedbackTarget !== null}
        onClose={() => setFeedbackTarget(null)}
        title="Report wrong label"
        description="Suggest a corrected sentiment label for review. Original predictions remain immutable."
      >
        {feedbackTarget && (
          <form onSubmit={handleSubmitFeedback} className="space-y-4">
            <p className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-3 text-[13px] text-[#51605b] line-clamp-3">
              {feedbackTarget.text}
            </p>

            <fieldset className="space-y-2">
              <legend className="text-[13px] font-semibold text-[#15211d]">
                Suggested sentiment label
              </legend>
              <div className="flex gap-3">
                {SENTIMENT_DISPLAY_ORDER.filter(
                  (s) => s !== feedbackTarget.prediction?.label
                ).map((s) => (
                  <label
                    key={s}
                    className={`flex-1 flex items-center gap-2 rounded-xl border px-3 py-2 text-[13.5px] cursor-pointer ${
                      feedbackLabel === s
                        ? 'border-[#1f9d74] bg-[#1f9d74]/8 text-[#146c4b] font-semibold'
                        : 'border-[#e8eeeb] bg-white text-[#15211d]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="suggested-label"
                      value={s}
                      checked={feedbackLabel === s}
                      onChange={() => setFeedbackLabel(s)}
                      className="accent-[#1f9d74]"
                    />
                    <span>{SENTIMENT_LABELS[s]}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div>
              <label htmlFor="fb-note" className="block text-[13px] font-semibold text-[#15211d]">
                Optional note (max 500 chars)
              </label>
              <textarea
                id="fb-note"
                rows={3}
                maxLength={500}
                value={feedbackNote}
                onChange={(e) => setFeedbackNote(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-3 text-[13.5px]"
              />
            </div>

            {feedbackError && (
              <p role="alert" className="text-[13px] text-[#9c2b1e]">
                {feedbackError}
              </p>
            )}

            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setFeedbackTarget(null)}
                className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={feedbackSaving}
                className="rounded-xl bg-[#1f9d74] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#198562] disabled:opacity-50"
              >
                {feedbackSaving ? 'Submitting...' : 'Submit feedback'}
              </button>
            </div>
          </form>
        )}
      </AccessibleDialog>

      {selectedRunId && (
        <ReportDialog
          open={reportOpen}
          onClose={() => setReportOpen(false)}
          allowedKinds={['csv_comments']}
          defaultKind="csv_comments"
          runIds={[selectedRunId]}
          runLabel={`${videoQuery.data?.title ?? id} (filtered comments)`}
          filters={queryParamsObj}
          filterSummary={
            activeChips.length > 0 ? activeChips.map((c) => c.label).join(', ') : 'All comments in run'
          }
        />
      )}
    </div>
  );
}
