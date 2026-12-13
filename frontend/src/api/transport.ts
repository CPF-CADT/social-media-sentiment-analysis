import type {
  AuthResponse,
  AuthUser,
  LoginRequest,
  RegisterRequest,
  UpdateProfileRequest,
} from './auth-types';
import type {
  ActivateModelResponse,
  AddVideosResponse,
  AdminFeedbackItem,
  AdminModelItem,
  AdminOverview,
  AdminRunItem,
  AdminUserItem,
  AnalyticsTrendParams,
  AnalyticsTrendResponse,
  CommentsQueryParams,
  CompareResponse,
  CreateReportRequest,
  DashboardResponse,
  FeedbackRequest,
  HealthResponse,
  ImportInitResponse,
  ImportMapping,
  ImportMappingResponse,
  ModelInfo,
  PredictBatchResponse,
  PredictJobResponse,
  PredictSingleResponse,
  ReadinessResponse,
  ReanalyzeMode,
  RecommendationsResponse,
  ReportDownloadResponse,
  RunEventsResponse,
  RunsQueryParams,
  TopicsResponse,
  TrendGranularity,
  UpdateSettingsRequest,
  UserSettings,
  ValidateVideosResponse,
  VideoDetailResponse,
  VideosQueryParams,
} from './settings-types';
import type {
  CommentItem,
  Page,
  Report,
  RunBrief,
  SentimentSummary,
  TrendResponse,
  VideoSummary,
} from './types';

export class ApiRequestError extends Error {
  code: string;
  status: number;
  requestId: string | null;
  details?: Record<string, unknown>;
  retryAfterSeconds?: number | null;

  constructor(options: {
    code: string;
    message: string;
    status: number;
    requestId?: string | null;
    details?: Record<string, unknown>;
    retryAfterSeconds?: number | null;
  }) {
    super(options.message);
    this.name = 'ApiRequestError';
    this.code = options.code;
    this.status = options.status;
    this.requestId = options.requestId ?? null;
    this.details = options.details;
    this.retryAfterSeconds = options.retryAfterSeconds ?? null;
  }

  get isNotFound(): boolean {
    return this.status === 404 || this.code === 'NOT_FOUND';
  }

  get isUnauthorized(): boolean {
    return this.status === 401 || this.code === 'UNAUTHENTICATED';
  }

  get isForbidden(): boolean {
    return this.status === 403 || this.code === 'FORBIDDEN';
  }
}

export type MockScenario =
  | 'normal'
  | 'empty'
  | 'in_progress_only'
  | 'network_error'
  | 'paused_quota'
  | 'failed'
  | 'warnings'
  | 'no_model'
  | 'unauthorized'
  | 'verified_model';

export interface RequestOptions {
  cursor?: string;
  signal?: AbortSignal;
  idempotencyKey?: string;
}

export interface ApiTransport {
  // Health & Model
  getHealth(opts?: RequestOptions): Promise<HealthResponse>;
  getReadiness(opts?: RequestOptions): Promise<ReadinessResponse>;
  getModel(opts?: RequestOptions): Promise<ModelInfo>;

  // Auth & Profile
  register(payload: RegisterRequest, opts?: RequestOptions): Promise<AuthResponse>;
  login(payload: LoginRequest, opts?: RequestOptions): Promise<AuthResponse>;
  refresh(opts?: RequestOptions): Promise<AuthResponse>;
  logout(opts?: RequestOptions): Promise<void>;
  getMe(opts?: RequestOptions): Promise<AuthUser>;
  updateMe(payload: UpdateProfileRequest, opts?: RequestOptions): Promise<AuthUser>;
  deleteMe(email: string, opts?: RequestOptions): Promise<void>;

  // Settings
  getSettings(opts?: RequestOptions): Promise<UserSettings>;
  updateSettings(payload: UpdateSettingsRequest, opts?: RequestOptions): Promise<UserSettings>;

  // Dashboard & Videos
  getDashboard(range: string, opts?: RequestOptions): Promise<DashboardResponse>;
  validateVideos(urls: string[], opts?: RequestOptions): Promise<ValidateVideosResponse>;
  addVideos(
    urls: string[],
    analyze: boolean,
    opts?: RequestOptions
  ): Promise<AddVideosResponse>;
  getVideos(params?: VideosQueryParams, opts?: RequestOptions): Promise<Page<VideoSummary>>;
  getVideoById(id: string, opts?: RequestOptions): Promise<VideoDetailResponse>;
  archiveVideo(id: string, opts?: RequestOptions): Promise<void>;
  restoreVideo(id: string, opts?: RequestOptions): Promise<VideoSummary>;
  createVideoRun(id: string, mode: ReanalyzeMode, opts?: RequestOptions): Promise<RunBrief>;

  // Comments & Feedback
  getVideoComments(
    videoId: string,
    params?: CommentsQueryParams,
    opts?: RequestOptions
  ): Promise<Page<CommentItem>>;
  submitFeedback(
    predictionId: number,
    payload: FeedbackRequest,
    opts?: RequestOptions
  ): Promise<void>;
  withdrawFeedback(predictionId: number, opts?: RequestOptions): Promise<void>;

  // Run Analytics, Topics, Recommendations, Events
  getRunSummary(runId: string, opts?: RequestOptions): Promise<SentimentSummary>;
  getRunTrend(
    runId: string,
    granularity: TrendGranularity,
    opts?: RequestOptions
  ): Promise<TrendResponse>;
  getRunTopics(runId: string, opts?: RequestOptions): Promise<TopicsResponse>;
  generateRunTopics(runId: string, opts?: RequestOptions): Promise<TopicsResponse>;
  getRunRecommendations(runId: string, opts?: RequestOptions): Promise<RecommendationsResponse>;

  // Cross-video Analytics & Compare
  getAnalyticsTrend(
    params: AnalyticsTrendParams,
    opts?: RequestOptions
  ): Promise<AnalyticsTrendResponse>;
  compareRuns(runIds: string[], opts?: RequestOptions): Promise<CompareResponse>;

  // Runs & History
  getRuns(params?: RunsQueryParams, opts?: RequestOptions): Promise<Page<RunBrief>>;
  getRunById(runId: string, opts?: RequestOptions): Promise<RunBrief>;
  getRunEvents(runId: string, opts?: RequestOptions): Promise<RunEventsResponse>;
  cancelRun(runId: string, opts?: RequestOptions): Promise<RunBrief>;
  retryRun(runId: string, opts?: RequestOptions): Promise<RunBrief>;

  // CSV Imports
  createImport(
    file: File,
    destination: { videoId?: string; title?: string },
    opts?: RequestOptions
  ): Promise<ImportInitResponse>;
  updateImportMapping(
    importId: string,
    mapping: ImportMapping,
    opts?: RequestOptions
  ): Promise<ImportMappingResponse>;
  commitImport(importId: string, opts?: RequestOptions): Promise<RunBrief>;

  // Playground
  predictSingle(text: string, opts?: RequestOptions): Promise<PredictSingleResponse>;
  predictBatch(texts: string[], opts?: RequestOptions): Promise<PredictBatchResponse>;
  createPredictJob(texts: string[], opts?: RequestOptions): Promise<PredictJobResponse>;
  getPredictJob(jobId: string, opts?: RequestOptions): Promise<PredictJobResponse>;

  // Reports
  createReport(payload: CreateReportRequest, opts?: RequestOptions): Promise<Report>;
  getReports(kind?: string, opts?: RequestOptions, cursor?: string): Promise<Page<Report>>;
  getReportById(id: string, opts?: RequestOptions): Promise<Report>;
  getReportDownload(id: string, opts?: RequestOptions): Promise<ReportDownloadResponse>;

  // Admin
  getAdminOverview(opts?: RequestOptions): Promise<AdminOverview>;
  getAdminRuns(params?: RunsQueryParams, opts?: RequestOptions): Promise<Page<AdminRunItem>>;
  requeueAdminRun(runId: string, opts?: RequestOptions): Promise<RunBrief>;
  getAdminUsers(
    params?: { q?: string; cursor?: string | null; limit?: number },
    opts?: RequestOptions
  ): Promise<Page<AdminUserItem>>;
  updateAdminUser(
    userId: string,
    payload: { status?: 'active' | 'disabled'; role?: 'user' | 'admin' },
    opts?: RequestOptions
  ): Promise<AdminUserItem>;
  getAdminFeedback(
    params?: { status?: string; cursor?: string | null; limit?: number },
    opts?: RequestOptions
  ): Promise<Page<AdminFeedbackItem>>;
  reviewAdminFeedback(
    feedbackId: number,
    status: 'accepted' | 'rejected',
    opts?: RequestOptions
  ): Promise<AdminFeedbackItem>;
  getAdminModels(opts?: RequestOptions): Promise<Page<AdminModelItem>>;
  activateAdminModel(
    modelId: string,
    overrideReason?: string,
    opts?: RequestOptions
  ): Promise<ActivateModelResponse>;
}
