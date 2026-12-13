import type { RunBrief, RunStatus, Sentiment, SentimentSummary, VideoSummary } from './types';
import { distributeCountsRounded, distributeRounded, formatDateTime } from './format';

export type DisplaySentiment = 'Positive' | 'Neutral' | 'Negative';

export const SENTIMENT_DISPLAY_ORDER: Sentiment[] = ['positive', 'neutral', 'negative'];

export const SENTIMENT_LABELS: Record<Sentiment, DisplaySentiment> = {
  positive: 'Positive',
  neutral: 'Neutral',
  negative: 'Negative',
};

export const SENTIMENT_COLORS_V1: Record<Sentiment, string> = {
  positive: '#3dbb87',
  neutral: '#9aa8a2',
  negative: '#e8893a',
};

export const SENTIMENT_TEXT_COLORS_V1: Record<Sentiment, string> = {
  positive: '#146c4b',
  neutral: '#51605b',
  negative: '#9c4c11',
};

export type StatusMeta = {
  label: string;
  tone: 'success' | 'active' | 'warning' | 'danger' | 'muted';
  isActive: boolean;
  isTerminal: boolean;
};

export const RUN_STATUS_META: Record<RunStatus, StatusMeta> = {
  queued: { label: 'Queued', tone: 'active', isActive: true, isTerminal: false },
  collecting: { label: 'Collecting', tone: 'active', isActive: true, isTerminal: false },
  analyzing: { label: 'Analyzing', tone: 'active', isActive: true, isTerminal: false },
  aggregating: { label: 'Aggregating', tone: 'active', isActive: true, isTerminal: false },
  completed: { label: 'Completed', tone: 'success', isActive: false, isTerminal: true },
  completed_with_warnings: {
    label: 'Completed with warnings',
    tone: 'warning',
    isActive: false,
    isTerminal: true,
  },
  paused_quota: { label: 'Paused for quota', tone: 'warning', isActive: true, isTerminal: false },
  failed: { label: 'Failed', tone: 'danger', isActive: false, isTerminal: true },
  cancelled: { label: 'Cancelled', tone: 'muted', isActive: false, isTerminal: true },
};

export function isActiveRunStatus(status: RunStatus | null | undefined): boolean {
  if (!status) return false;
  return RUN_STATUS_META[status]?.isActive ?? false;
}

export function isCompletedRunStatus(status: RunStatus | null | undefined): boolean {
  return status === 'completed' || status === 'completed_with_warnings';
}

export function formatRunKind(kind: string): string {
  switch (kind) {
    case 'initial':
      return 'Initial';
    case 'incremental':
      return 'Incremental';
    case 'full':
      return 'Full';
    case 'rescore_with_active_model':
    case 'rescore':
      return 'Re-score';
    case 'import':
    case 'csv_import':
      return 'Import';
    default:
      return kind;
  }
}

export function mapErrorCodeMessage(
  code: string | null | undefined,
  fallbackMessage?: string,
  retryAfterSeconds?: number | null,
  resumeAfterIso?: string | null,
  timeZone?: string
): string {
  switch (code) {
    case 'POLICY_REQUIRED':
      return 'YouTube processing is not authorized for this video. Request access or import an authorized CSV.';
    case 'YOUTUBE_RETRY':
      return 'YouTube is temporarily unavailable. Try validation again later.';
    case 'YOUTUBE_ACCESS_DENIED':
      return 'YouTube denied the request. Ask an administrator to check API access.';
    case 'SERVICE_UNAVAILABLE':
      return 'The service is unavailable. Check Model & Health before retrying.';
    case 'DUPLICATE_IMPORT':
      return 'This CSV has already been uploaded. Check History before importing again.';
    case 'NO_NEW_ROWS':
      return 'No new comments remain. Check the comment IDs or choose another file.';
    case 'YOUTUBE_VIDEO_UNAVAILABLE':
      return 'This video is private, deleted or unavailable.';
    case 'YOUTUBE_COMMENTS_DISABLED':
      return 'Comments are turned off on this video.';
    case 'YOUTUBE_QUOTA_EXHAUSTED':
      return resumeAfterIso
        ? `Paused: the daily YouTube limit was reached. It resumes automatically at ${formatDateTime(
            resumeAfterIso,
            timeZone
          )}.`
        : 'Paused: the daily YouTube limit was reached. It will resume automatically after the daily quota resets.';
    case 'MODEL_UNAVAILABLE':
      return 'The analysis service is not available. Retry when Model & Health shows a verified model is ready.';
    case 'INFERENCE_TIMEOUT':
      return 'The analysis request timed out. Please try again.';
    case 'RATE_LIMITED':
      return retryAfterSeconds
        ? `Too many requests. Try again in ${retryAfterSeconds} seconds.`
        : 'Too many requests. Please wait a moment and try again.';
    default:
      return fallbackMessage || 'An unexpected error occurred while processing this request.';
  }
}

/**
 * Derives rounded sentiment percentages (0..100 summing to 100) from a SentimentSummary.
 * Uses authoritative counts when available, falling back to shares, returning nulls when unscored.
 */
export function getRoundedShares(
  summary: SentimentSummary | null | undefined
): Record<Sentiment, number | null> {
  if (!summary || summary.scored <= 0) {
    return { positive: null, neutral: null, negative: null };
  }
  const countSum =
    summary.counts.positive + summary.counts.neutral + summary.counts.negative;
  if (countSum > 0) {
    return distributeCountsRounded(summary.counts);
  }
  return distributeRounded(summary.shares);
}

/**
 * Adapts a VideoSummary into presentation metadata for video rows/cards.
 */
export function adaptVideoDisplay(video: VideoSummary): {
  id: string;
  title: string;
  channelTitle: string;
  source: 'youtube' | 'csv_dataset';
  youtubeUrl: string | null;
  latestRun: RunBrief | null;
  hasActiveRun: boolean;
  isPreviousAnalysis: boolean;
  roundedShares: Record<Sentiment, number | null>;
} {
  const hasActiveRun = isActiveRunStatus(video.latest_run?.status);
  const isPreviousAnalysis = Boolean(hasActiveRun && video.summary !== null);
  return {
    id: video.id,
    title:
      video.title ||
      (video.youtube_video_id
        ? `YouTube Video (${video.youtube_video_id})`
        : 'Untitled Dataset'),
    channelTitle:
      video.channel_title ||
      (video.source === 'csv_dataset' ? 'CSV dataset import' : 'YouTube channel'),
    source: video.source,
    youtubeUrl:
      video.source === 'youtube' ? buildSafeYouTubeUrl(video.youtube_video_id) : null,
    latestRun: video.latest_run,
    hasActiveRun,
    isPreviousAnalysis,
    roundedShares: getRoundedShares(video.summary),
  };
}

const VALID_YT_ID = /^[a-zA-Z0-9_-]{11}$/;

/**
 * Builds a canonical YouTube watch URL strictly from a validated 11-character ID.
 * Never returns arbitrary user-supplied URLs.
 */
export function buildSafeYouTubeUrl(videoId: string | null | undefined): string | null {
  if (!videoId || !VALID_YT_ID.test(videoId)) return null;
  return `https://www.youtube.com/watch?v=${videoId}`;
}

/**
 * Neutralizes spreadsheet formula injection on CSV cells starting with =, +, -, @, tab, or CR.
 */
export function sanitizeCsvCell(rawValue: string | number | null | undefined): string {
  const str = rawValue === null || rawValue === undefined ? '' : String(rawValue);
  const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(neutralized)) {
    return `"${neutralized.replace(/"/g, '""')}"`;
  }
  return neutralized;
}

export function buildPlaygroundCsv(
  rows: { text: string; label: string; confidence: string; status: string }[]
): string {
  const header = ['Text', 'Label', 'Model confidence', 'Status'].map(sanitizeCsvCell).join(',');
  const body = rows.map((row) =>
    [row.text, row.label, row.confidence, row.status].map(sanitizeCsvCell).join(',')
  );
  return [header, ...body].join('\n');
}
