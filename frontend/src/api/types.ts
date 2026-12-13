/** Projections shared by real API responses and explicit demo fixtures. */
import type * as Wire from './generated';
export type { Sentiment, RunStatus, Progress, PredictionResult, TrendPoint, Topic, Recommendation, Caveat } from './generated';
import type { Sentiment, PredictionResult, TrendPoint } from './generated';
export type SentimentSummary = Omit<Wire.SentimentSummary, 'counts' | 'total' | 'warnings'> & {
  counts: Omit<Wire.Counts, 'errors'> & { errors?: number };
  total?: number;
  warnings?: string[];
};
export type RunBrief = Omit<Wire.RunBrief, 'warnings'> & { warnings?: string[] };
export type VideoSummary = Omit<Wire.VideoSummary, 'latest_completed_run_id' | 'summary' | 'latest_run'> & {
  latest_completed_run_id?: string | null;
  summary: SentimentSummary | null;
  latest_run: RunBrief | null;
};
export interface ApiError {
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>;
    request_id: string;
  };
}

export interface Page<T> {
  items: T[];
  next_cursor: string | null;
  total?: number;
}

export interface CommentItem {
  id: number;
  youtube_comment_id: string | null;
  text: string;
  author_display_name: string | null;
  published_at: string | null;
  like_count: number | null;
  reply_count: number | null;
  is_reply: boolean;
  language: string | null;
  text_repeat_count: number;
  prediction: (PredictionResult & { id: number; model_version: string }) | null;
  feedback: {
    status: 'pending' | 'accepted' | 'rejected';
    suggested_label: Sentiment;
  } | null;
}

export interface TrendResponse {
  run_id: string;
  granularity: 'day' | 'week' | 'month';
  basis: 'comment_published_at';
  points: TrendPoint[];
  coverage: {
    with_timestamp: number;
    total: number;
  };
}

export interface Report {
  id: string;
  kind: 'csv_comments' | 'csv_summary' | 'pdf_summary' | 'pdf_comparison' | string;
  status: 'queued' | 'generating' | 'ready' | 'failed' | 'expired';
  created_at: string;
  expires_at: string | null;
  size_bytes: number | null;
  row_limit: number | null;
  truncated: boolean;
  error_code: string | null;
  /** Provisional display context fields (optional until confirmed in OpenAPI) */
  source_label?: string;
  run_ids?: string[];
  filters?: Record<string, unknown>;
}
