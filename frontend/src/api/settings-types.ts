import type {
  Caveat,
  CommentItem,
  Page,
  PredictionResult,
  Recommendation,
  Report,
  RunBrief,
  RunStatus,
  Sentiment,
  SentimentSummary,
  Topic,
  TrendPoint,
  TrendResponse,
  VideoSummary,
} from './types';
import type { UserRole } from './auth-types';

/**
 * Extended endpoint contract types (Settings, Model, Health, Dashboard, Videos,
 * Imports, Playground, Analytics, Compare, History, Reports, Admin).
 * Screen projections of generated.ts, including optional demo display fields.
 */

export type DateRangePreset = '7d' | '30d' | '90d' | 'all';
export type TrendGranularity = 'day' | 'week' | 'month';
export type VideoSortOption = 'added_desc' | 'comments_desc' | 'positive_desc' | 'positive_asc';
export type VideoStatusFilter = 'all' | 'completed' | 'active' | 'attention';
export type ReanalyzeMode = 'incremental' | 'full' | 'rescore_with_active_model';
export type CommentSortOption = 'newest' | 'oldest' | 'likes' | 'confidence_desc' | 'confidence_asc';
export type CommentOutcomeFilter = 'scored' | 'unsupported_language' | 'unscorable_empty';

export interface UserSettings {
  include_neutral: boolean;
  default_date_range: DateRangePreset;
  confidence_threshold: number;
  exclude_repeated_text: boolean;
  timezone: string;
  /** Provisional server calibration note when supplied */
  calibration_note?: string | null;
}

export type UpdateSettingsRequest = Partial<Omit<UserSettings, 'calibration_note'>>;

export interface PerClassEvaluation {
  precision: number;
  recall: number;
  f1: number;
}

export interface ModelEvaluation {
  label_source: string;
  n: number;
  accuracy: number;
  accuracy_ci_low: number;
  accuracy_ci_high: number;
  macro_f1: number;
  per_class: Record<Sentiment, PerClassEvaluation>;
  confusion: number[][];
  ece: number | null;
  evaluated_at: string;
}

export interface ModelInfo {
  training_date?: string | null;
  name: string | null;
  version: string | null;
  activated_at: string | null;
  languages: string[];
  target_verified: boolean;
  target_note: string | null;
  evaluation: ModelEvaluation | null;
}

export interface HealthResponse {
  checks?: Record<string, string>;
  workers?: Record<string, string>;
  model_state?: string;
  analysis_ready?: boolean;
  status: 'ok' | 'degraded' | 'unavailable';
  mode: 'production' | 'demo';
  model_loaded: boolean;
  model_version: string | null;
}

export interface ReadinessResponse {
  status: 'ready' | 'degraded' | 'unavailable';
  checks: {
    database: 'ok' | 'error';
    redis: 'ok' | 'error';
    inference: 'ok' | 'error';
  };
}

export interface DashboardResponse {
  videos_analyzed: number;
  comments_analyzed: number;
  summary: SentimentSummary | null;
  change: {
    metric: string;
    delta_points: number | null;
    window: string;
  };
  trend: {
    granularity: TrendGranularity;
    basis: 'comment_published_at';
    points: TrendPoint[];
    coverage: {
      with_timestamp: number;
      total: number;
    };
  };
  top_videos: VideoSummary[];
  recent_runs: RunBrief[];
}

export type UrlValidationStatus =
  | 'valid'
  | 'invalid_format'
  | 'duplicate_in_request'
  | 'already_added'
  | 'unavailable'
  | 'comments_disabled';

export interface ValidateVideoItem {
  input: string;
  canonical_video_id: string | null;
  status: UrlValidationStatus;
  reason_code?: string | null;
  title: string | null;
  thumbnail_url: string | null;
  existing_video_id?: string | null;
}

export interface ValidateVideosResponse {
  results: ValidateVideoItem[];
}

export interface AddVideoOutcome {
  input: string;
  outcome: 'queued' | 'already_added' | 'rejected' | 'added';
  video_id: string | null;
  run_id: string | null;
  reason_code: string | null;
}

export interface AddVideosResponse {
  results: AddVideoOutcome[];
}

export interface VideoDetailResponse extends VideoSummary {
  runs: RunBrief[];
}

export interface VideosQueryParams {
  q?: string;
  status?: VideoStatusFilter;
  sort?: VideoSortOption;
  archived?: boolean;
  limit?: number;
  cursor?: string | null;
  include_total?: boolean;
}

export interface CommentsQueryParams {
  run_id?: string;
  sentiment?: Sentiment[];
  min_confidence?: number;
  max_confidence?: number;
  q?: string;
  published_from?: string;
  published_to?: string;
  min_likes?: number;
  is_reply?: boolean;
  language?: string;
  has_feedback?: boolean;
  status?: CommentOutcomeFilter;
  sort?: CommentSortOption;
  limit?: number;
  cursor?: string | null;
  include_total?: boolean;
  ids?: number[];
}

export interface TopicsResponse {
  status: 'not_generated' | 'generating' | 'ready' | 'insufficient_data' | 'failed';
  topics: Topic[];
}

export interface RecommendationsResponse {
  items: Recommendation[];
}

export interface AnalyticsTrendSeries {
  video_id: string;
  title: string;
  points: TrendPoint[];
}

export interface AnalyticsTrendResponse {
  granularity: TrendGranularity;
  basis: 'comment_published_at';
  points: TrendPoint[];
  coverage: {
    with_timestamp: number;
    total: number;
  };
  per_video?: AnalyticsTrendSeries[];
}

export interface AnalyticsTrendParams {
  from?: string;
  to?: string;
  granularity: TrendGranularity;
  video_ids?: string[];
}

export interface CompareItem {
  run?: RunBrief;
  video: VideoSummary;
  run_id: string;
  summary: SentimentSummary;
  trend: TrendResponse;
  topics: TopicsResponse;
}

export interface CompareResponse {
  recommendations?: Recommendation[];
  items: CompareItem[];
  caveats: Caveat[];
}

export interface RunsQueryParams {
  status?: string; // comma-separated RunStatus values
  video_id?: string;
  kind?: string;
  from?: string;
  to?: string;
  limit?: number;
  cursor?: string | null;
  include_total?: boolean;
}

export interface RunEvent {
  ts: string;
  level: 'info' | 'warning' | 'error';
  stage: string;
  code: string | null;
  message: string;
  request_id?: string | null;
}

export interface RunEventsResponse {
  items: RunEvent[];
}

export interface ImportErrorRow {
  row_number: number;
  code: string;
  message: string;
}

export interface ImportMapping {
  text: string;
  comment_id?: string | null;
  published_at?: string | null;
  like_count?: string | null;
}

export interface ImportInitResponse {
  id: string;
  detected_columns: string[];
  suggested_mapping: Partial<ImportMapping>;
  preview_rows: Record<string, string>[];
  row_count: number;
  errors_preview: ImportErrorRow[];
}

export interface ImportMappingResponse {
  valid_rows: number;
  invalid_rows: number;
  duplicate_rows: number;
  errors: ImportErrorRow[];
  warnings: string[];
}

export interface PredictSingleResponse {
  prediction: PredictionResult;
  model_version: string;
  illustrative_demo?: boolean;
}

export interface PredictBatchResponse {
  items: PredictionResult[];
  model_version: string;
  illustrative_demo?: boolean;
}

export interface PredictJobResponse {
  id: string;
  status: RunStatus;
  total: number;
  scored: number;
  model_version: string | null;
  items?: Page<PredictionResult & { index: number; text: string }>;
}

export interface FeedbackRequest {
  suggested_label: Sentiment;
  note?: string;
}

export interface CreateReportRequest {
  kind: 'csv_comments' | 'csv_summary' | 'pdf_summary' | 'pdf_comparison';
  run_ids: string[];
  filters?: Record<string, unknown>;
}

export interface ReportDownloadResponse {
  url: string;
  expires_at: string;
}

export interface AdminOverview {
  queues: {
    name: string;
    depth: number;
    oldest_age_seconds: number | null;
  }[];
  runs_by_status: Partial<Record<RunStatus, number>>;
  failures_24h: {
    total: number;
    top_error_codes: { code: string; count: number }[];
  };
  youtube_quota: {
    used_today: number;
    daily_limit: number;
    resets_at: string; // Midnight Pacific ISO timestamp
  };
  inference_latency_ms: {
    p50: number | null;
    p95: number | null;
  };
  inference_ready: boolean;
}

export interface AdminRunItem extends RunBrief {
  video_title: string | null;
  user_email: string;
}

export interface AdminUserItem {
  id: string;
  email: string;
  display_name: string;
  role: UserRole;
  status: 'active' | 'disabled';
  created_at: string;
  last_active_at: string | null;
}

export interface AdminFeedbackItem {
  id: number;
  prediction_id: number;
  video_id: string;
  video_title: string | null;
  comment_text: string;
  model_label: Sentiment;
  suggested_label: Sentiment;
  note: string | null;
  status: 'pending' | 'accepted' | 'rejected';
  user_email: string;
  created_at: string;
}

export interface AdminModelItem {
  id: string;
  name: string;
  version: string;
  status: 'candidate' | 'active' | 'retired';
  label_source: string | null;
  accuracy: number | null;
  macro_f1: number | null;
  target_verified: boolean;
  override_allowed: boolean;
  gate_message: string | null;
  evaluated_at: string | null;
  activated_at: string | null;
}

export interface ActivateModelResponse {
  activated: boolean;
  model: AdminModelItem;
  override_allowed?: boolean;
  gate_message?: string | null;
}
