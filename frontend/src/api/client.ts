import { getTransport } from './mode';
import type {
  LoginRequest,
  RegisterRequest,
  UpdateProfileRequest,
} from './auth-types';
import type {
  AnalyticsTrendParams,
  CommentsQueryParams,
  CreateReportRequest,
  FeedbackRequest,
  ImportMapping,
  ReanalyzeMode,
  RunsQueryParams,
  TrendGranularity,
  UpdateSettingsRequest,
  VideosQueryParams,
} from './settings-types';
import type { RequestOptions } from './transport';

export const apiClient = {
  getHealth: async (opts?: RequestOptions) => (await getTransport()).getHealth(opts),
  getReadiness: async (opts?: RequestOptions) => (await getTransport()).getReadiness(opts),
  getModel: async (opts?: RequestOptions) => (await getTransport()).getModel(opts),

  register: async (payload: RegisterRequest, opts?: RequestOptions) =>
    (await getTransport()).register(payload, opts),
  login: async (payload: LoginRequest, opts?: RequestOptions) =>
    (await getTransport()).login(payload, opts),
  refresh: async (opts?: RequestOptions) => (await getTransport()).refresh(opts),
  logout: async (opts?: RequestOptions) => (await getTransport()).logout(opts),
  getMe: async (opts?: RequestOptions) => (await getTransport()).getMe(opts),
  updateMe: async (payload: UpdateProfileRequest, opts?: RequestOptions) =>
    (await getTransport()).updateMe(payload, opts),
  deleteMe: async (email: string, opts?: RequestOptions) => (await getTransport()).deleteMe(email, opts),

  getSettings: async (opts?: RequestOptions) => (await getTransport()).getSettings(opts),
  updateSettings: async (payload: UpdateSettingsRequest, opts?: RequestOptions) =>
    (await getTransport()).updateSettings(payload, opts),

  getDashboard: async (range: string, opts?: RequestOptions) =>
    (await getTransport()).getDashboard(range, opts),
  validateVideos: async (urls: string[], opts?: RequestOptions) =>
    (await getTransport()).validateVideos(urls, opts),
  addVideos: async (urls: string[], analyze = true, opts?: RequestOptions) =>
    (await getTransport()).addVideos(urls, analyze, opts),
  getVideos: async (params?: VideosQueryParams, opts?: RequestOptions) =>
    (await getTransport()).getVideos(params, opts),
  getVideoById: async (id: string, opts?: RequestOptions) =>
    (await getTransport()).getVideoById(id, opts),
  archiveVideo: async (id: string, opts?: RequestOptions) =>
    (await getTransport()).archiveVideo(id, opts),
  restoreVideo: async (id: string, opts?: RequestOptions) =>
    (await getTransport()).restoreVideo(id, opts),
  createVideoRun: async (id: string, mode: ReanalyzeMode, opts?: RequestOptions) =>
    (await getTransport()).createVideoRun(id, mode, opts),

  getVideoComments: async (
    videoId: string,
    params?: CommentsQueryParams,
    opts?: RequestOptions
  ) => (await getTransport()).getVideoComments(videoId, params, opts),
  submitFeedback: async (
    predictionId: number,
    payload: FeedbackRequest,
    opts?: RequestOptions
  ) => (await getTransport()).submitFeedback(predictionId, payload, opts),
  withdrawFeedback: async (predictionId: number, opts?: RequestOptions) =>
    (await getTransport()).withdrawFeedback(predictionId, opts),

  getRunSummary: async (runId: string, opts?: RequestOptions) =>
    (await getTransport()).getRunSummary(runId, opts),
  getRunTrend: async (
    runId: string,
    granularity: TrendGranularity,
    opts?: RequestOptions
  ) => (await getTransport()).getRunTrend(runId, granularity, opts),
  getRunTopics: async (runId: string, opts?: RequestOptions) =>
    (await getTransport()).getRunTopics(runId, opts),
  generateRunTopics: async (runId: string, opts?: RequestOptions) =>
    (await getTransport()).generateRunTopics(runId, opts),
  getRunRecommendations: async (runId: string, opts?: RequestOptions) =>
    (await getTransport()).getRunRecommendations(runId, opts),

  getAnalyticsTrend: async (params: AnalyticsTrendParams, opts?: RequestOptions) =>
    (await getTransport()).getAnalyticsTrend(params, opts),
  compareRuns: async (runIds: string[], opts?: RequestOptions) =>
    (await getTransport()).compareRuns(runIds, opts),

  getRuns: async (params?: RunsQueryParams, opts?: RequestOptions) =>
    (await getTransport()).getRuns(params, opts),
  getRunById: async (runId: string, opts?: RequestOptions) =>
    (await getTransport()).getRunById(runId, opts),
  getRunEvents: async (runId: string, opts?: RequestOptions) =>
    (await getTransport()).getRunEvents(runId, opts),
  cancelRun: async (runId: string, opts?: RequestOptions) =>
    (await getTransport()).cancelRun(runId, opts),
  retryRun: async (runId: string, opts?: RequestOptions) =>
    (await getTransport()).retryRun(runId, opts),

  createImport: async (
    file: File,
    destination: { videoId?: string; title?: string },
    opts?: RequestOptions
  ) => (await getTransport()).createImport(file, destination, opts),
  updateImportMapping: async (
    importId: string,
    mapping: ImportMapping,
    opts?: RequestOptions
  ) => (await getTransport()).updateImportMapping(importId, mapping, opts),
  commitImport: async (importId: string, opts?: RequestOptions) =>
    (await getTransport()).commitImport(importId, opts),

  predictSingle: async (text: string, opts?: RequestOptions) =>
    (await getTransport()).predictSingle(text, opts),
  predictBatch: async (texts: string[], opts?: RequestOptions) =>
    (await getTransport()).predictBatch(texts, opts),
  createPredictJob: async (texts: string[], opts?: RequestOptions) =>
    (await getTransport()).createPredictJob(texts, opts),
  getPredictJob: async (jobId: string, opts?: RequestOptions) =>
    (await getTransport()).getPredictJob(jobId, opts),

  createReport: async (payload: CreateReportRequest, opts?: RequestOptions) =>
    (await getTransport()).createReport(payload, opts),
  getReports: async (kind?: string, opts?: RequestOptions, cursor?: string) =>
    (await getTransport()).getReports(kind, opts, cursor),
  getReportById: async (id: string, opts?: RequestOptions) =>
    (await getTransport()).getReportById(id, opts),
  getReportDownload: async (id: string, opts?: RequestOptions) =>
    (await getTransport()).getReportDownload(id, opts),

  getAdminOverview: async (opts?: RequestOptions) =>
    (await getTransport()).getAdminOverview(opts),
  getAdminRuns: async (params?: RunsQueryParams, opts?: RequestOptions) =>
    (await getTransport()).getAdminRuns(params, opts),
  requeueAdminRun: async (runId: string, opts?: RequestOptions) =>
    (await getTransport()).requeueAdminRun(runId, opts),
  getAdminUsers: async (
    params?: { q?: string; cursor?: string | null; limit?: number },
    opts?: RequestOptions
  ) => (await getTransport()).getAdminUsers(params, opts),
  updateAdminUser: async (
    userId: string,
    payload: { status?: 'active' | 'disabled'; role?: 'user' | 'admin' },
    opts?: RequestOptions
  ) => (await getTransport()).updateAdminUser(userId, payload, opts),
  getAdminFeedback: async (
    params?: { status?: string; cursor?: string | null; limit?: number },
    opts?: RequestOptions
  ) => (await getTransport()).getAdminFeedback(params, opts),
  reviewAdminFeedback: async (
    feedbackId: number,
    status: 'accepted' | 'rejected',
    opts?: RequestOptions
  ) => (await getTransport()).reviewAdminFeedback(feedbackId, status, opts),
  getAdminModels: async (opts?: RequestOptions) =>
    (await getTransport()).getAdminModels(opts),
  activateAdminModel: async (
    modelId: string,
    overrideReason?: string,
    opts?: RequestOptions
  ) => (await getTransport()).activateAdminModel(modelId, overrideReason, opts),
};
