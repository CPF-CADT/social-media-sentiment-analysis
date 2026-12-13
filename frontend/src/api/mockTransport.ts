import type {
  AuthResponse,
  AuthUser,
  LoginRequest,
  RegisterRequest,
  UpdateProfileRequest,
} from './auth-types';
import {
  clearAuthSession,
  setAuthSession,
  updateAuthUser,
} from './authStore';
import { isCompletedRunStatus } from './adapters';
import type {
  ActivateModelResponse,
  AddVideoOutcome,
  AddVideosResponse,
  AdminFeedbackItem,
  AdminModelItem,
  AdminOverview,
  AdminRunItem,
  AdminUserItem,
  AnalyticsTrendParams,
  AnalyticsTrendResponse,
  CommentsQueryParams,
  CompareItem,
  CompareResponse,
  CreateReportRequest,
  DashboardResponse,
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
  RunEvent,
  RunEventsResponse,
  RunsQueryParams,
  TopicsResponse,
  TrendGranularity,
  UpdateSettingsRequest,
  UserSettings,
  ValidateVideoItem,
  ValidateVideosResponse,
  VideoDetailResponse,
  VideosQueryParams,
} from './settings-types';
import { createThumbnailSvg } from './thumbnails';
import {
  ApiRequestError,
  type ApiTransport,
  type MockScenario,
  type RequestOptions,
} from './transport';
import type {
  Caveat,
  CommentItem,
  Page,
  PredictionResult,
  Recommendation,
  Report,
  RunBrief,
  Sentiment,
  SentimentSummary,
  Topic,
  TrendPoint,
  TrendResponse,
  VideoSummary,
} from './types';

let currentScenario: MockScenario = 'normal';
let demoSignedIn = false;
let demoUserRole: 'user' | 'admin' = 'user';
const scenarioListeners = new Set<() => void>();

export function subscribeMockScenario(listener: () => void): () => void {
  scenarioListeners.add(listener);
  return () => {
    scenarioListeners.delete(listener);
  };
}

export function getMockScenario(): MockScenario {
  return currentScenario;
}

export function setMockScenario(scenario: MockScenario): void {
  currentScenario = scenario;
  if (scenario === 'unauthorized') {
    demoSignedIn = false;
    clearAuthSession({ broadcast: false });
  } else if (!demoSignedIn && scenario !== 'network_error') {
    demoSignedIn = true;
    setAuthSession(activeDemoUser(), DEMO_TOKEN);
  }
  scenarioListeners.forEach((fn) => fn());
}

export function setDemoRole(role: 'user' | 'admin'): void {
  demoUserRole = role;
  demoSignedIn = true;
  setAuthSession(activeDemoUser(), DEMO_TOKEN);
  scenarioListeners.forEach((fn) => fn());
}

const DEMO_TOKEN = 'demo-memory-only-session-marker';

const DEMO_USERS: Record<'user' | 'admin', AuthUser> = {
  user: {
    id: 'usr-creator-01',
    email: 'maya@creatorstudio.demo',
    display_name: 'Maya Lin',
    role: 'user',
    onboarding_completed: true,
  },
  admin: {
    id: 'usr-admin-01',
    email: 'alex.ops@creatorinsights.demo',
    display_name: 'Alex Rivera (Admin)',
    role: 'admin',
    onboarding_completed: true,
  },
};

let customRegisteredUsers: Map<string, AuthUser> = new Map();
let activeUserOverride: AuthUser | null = null;

function activeDemoUser(): AuthUser {
  if (activeUserOverride && activeUserOverride.role === demoUserRole) {
    return activeUserOverride;
  }
  return DEMO_USERS[demoUserRole];
}

let userSettings: UserSettings = {
  include_neutral: true,
  default_date_range: '30d',
  confidence_threshold: 0.65,
  exclude_repeated_text: false,
  timezone: 'America/Los_Angeles',
  calibration_note:
    'Uncalibrated provisional threshold — final gold-set calibration is pending backend evaluation.',
};

const THUMB_MAP = {
  mic: createThumbnailSvg({
    bgFrom: '#162722',
    bgTo: '#24453a',
    accent: '#3dbb87',
    kicker: 'AUDIO TEST',
    headline: 'Studio Mic Guide',
    duration: '14:22',
    motif: 'mic',
  }),
  broll: createThumbnailSvg({
    bgFrom: '#172329',
    bgTo: '#233b45',
    accent: '#3dbb87',
    kicker: 'FILMMAKING',
    headline: 'Budget B-Roll',
    duration: '11:08',
    motif: 'lens',
  }),
  editing: createThumbnailSvg({
    bgFrom: '#1d2420',
    bgTo: '#2f3e36',
    accent: '#e8893a',
    kicker: 'WORKFLOW',
    headline: 'Resolve vs Premiere',
    duration: '18:45',
    motif: 'timeline',
  }),
  live: createThumbnailSvg({
    bgFrom: '#231f28',
    bgTo: '#392d3d',
    accent: '#e8893a',
    kicker: 'CREATOR Q&A',
    headline: 'Sponsorships 2025',
    duration: '32:10',
    motif: 'wave',
  }),
  roadmap: createThumbnailSvg({
    bgFrom: '#1b2723',
    bgTo: '#2b4039',
    accent: '#3dbb87',
    kicker: 'CHANNEL UPDATE',
    headline: '2025 Roadmap',
    duration: '08:19',
    motif: 'chart',
  }),
  gear: createThumbnailSvg({
    bgFrom: '#202624',
    bgTo: '#343f3c',
    accent: '#9aa8a2',
    kicker: 'ARCHIVE',
    headline: '2024 Gear Clear-Out',
    duration: '21:04',
    motif: 'desk',
  }),
};

function makeSummary(
  pos: number,
  neu: number,
  neg: number,
  unscorable = 14,
  unsupported = 9,
  meanConfidence = 0.83,
  lowConf = 18
): SentimentSummary {
  const scored = pos + neu + neg;
  return {
    scored,
    counts: {
      negative: neg,
      neutral: neu,
      positive: pos,
      unscorable,
      unsupported_language: unsupported,
    },
    shares:
      scored > 0
        ? {
            negative: neg / scored,
            neutral: neu / scored,
            positive: pos / scored,
          }
        : { negative: null, neutral: null, positive: null },
    mean_confidence: scored > 0 ? meanConfidence : null,
    low_confidence_count: lowConf,
    confidence_threshold: userSettings.confidence_threshold,
  };
}

function daysAgoIso(days: number, hoursOffset = 0): string {
  const ms = Date.now() - days * 86_400_000 - hoursOffset * 3_600_000;
  return new Date(ms).toISOString();
}

function hoursFromNowIso(hours: number): string {
  return new Date(Date.now() + hours * 3_600_000).toISOString();
}

function createInitialVideos(): {
  videos: VideoSummary[];
  runsByVideo: Record<string, RunBrief[]>;
} {
  const run1a: RunBrief = {
    id: 'run-1a',
    video_id: 'vid-1',
    status: 'completed',
    stage: 'done',
    kind: 'initial',
    progress: { collected: 920, reported_total: 920, scored: 896, percent: 100 },
    model_version: 'ci-xlmr-v1.1',
    requested_at: daysAgoIso(21, 3),
    started_at: daysAgoIso(21, 3),
    finished_at: daysAgoIso(21, 2),
    error_code: null,
    resume_after: null,
  };
  const run1b: RunBrief = {
    id: 'run-1b',
    video_id: 'vid-1',
    status: 'completed',
    stage: 'done',
    kind: 'incremental',
    progress: { collected: 1280, reported_total: 1280, scored: 1240, percent: 100 },
    model_version: 'ci-xlmr-v1.3',
    requested_at: daysAgoIso(2, 5),
    started_at: daysAgoIso(2, 5),
    finished_at: daysAgoIso(2, 4),
    error_code: null,
    resume_after: null,
  };

  const run2: RunBrief = {
    id: 'run-2',
    video_id: 'vid-2',
    status: 'completed',
    stage: 'done',
    kind: 'initial',
    progress: { collected: 860, reported_total: 860, scored: 825, percent: 100 },
    model_version: 'ci-xlmr-v1.3',
    requested_at: daysAgoIso(5, 6),
    started_at: daysAgoIso(5, 6),
    finished_at: daysAgoIso(5, 5),
    error_code: null,
    resume_after: null,
  };

  const run3a: RunBrief = {
    id: 'run-3a',
    video_id: 'vid-3',
    status: 'completed',
    stage: 'done',
    kind: 'initial',
    progress: { collected: 640, reported_total: 640, scored: 615, percent: 100 },
    model_version: 'ci-xlmr-v1.1',
    requested_at: daysAgoIso(12, 4),
    started_at: daysAgoIso(12, 4),
    finished_at: daysAgoIso(12, 3),
    error_code: null,
    resume_after: null,
  };
  const run3b: RunBrief = {
    id: 'run-3b',
    video_id: 'vid-3',
    status: 'analyzing',
    stage: 'Scoring comments (batch 14 of 22)',
    kind: 'full',
    progress: { collected: 1120, reported_total: 1120, scored: 740, percent: 66 },
    model_version: 'ci-xlmr-v1.3',
    requested_at: daysAgoIso(0, 0.2),
    started_at: daysAgoIso(0, 0.15),
    finished_at: null,
    error_code: null,
    resume_after: null,
  };

  const run4: RunBrief = {
    id: 'run-4',
    video_id: 'vid-4',
    status: 'completed_with_warnings',
    stage: 'done',
    kind: 'import',
    progress: { collected: 430, reported_total: 430, scored: 392, percent: 100 },
    model_version: 'ci-xlmr-v1.3',
    requested_at: daysAgoIso(7, 2),
    started_at: daysAgoIso(7, 2),
    finished_at: daysAgoIso(7, 1),
    error_code: null,
    resume_after: null,
  };

  const run5: RunBrief = {
    id: 'run-5',
    video_id: 'vid-5',
    status: 'failed',
    stage: 'collecting',
    kind: 'initial',
    progress: { collected: 0, reported_total: null, scored: 0, percent: null },
    model_version: 'ci-xlmr-v1.3',
    requested_at: daysAgoIso(1, 3),
    started_at: daysAgoIso(1, 3),
    finished_at: daysAgoIso(1, 2.9),
    error_code: 'YOUTUBE_COMMENTS_DISABLED',
    resume_after: null,
  };

  const run6: RunBrief = {
    id: 'run-6',
    video_id: 'vid-6',
    status: 'paused_quota',
    stage: 'collecting',
    kind: 'initial',
    progress: { collected: 320, reported_total: 980, scored: 0, percent: 33 },
    model_version: 'ci-xlmr-v1.3',
    requested_at: daysAgoIso(0, 3),
    started_at: daysAgoIso(0, 2.9),
    finished_at: null,
    error_code: 'YOUTUBE_QUOTA_EXHAUSTED',
    resume_after: hoursFromNowIso(6),
  };

  const run7: RunBrief = {
    id: 'run-7',
    video_id: 'vid-7',
    status: 'completed',
    stage: 'done',
    kind: 'initial',
    progress: { collected: 510, reported_total: 510, scored: 488, percent: 100 },
    model_version: 'ci-xlmr-v1.1',
    requested_at: daysAgoIso(45, 5),
    started_at: daysAgoIso(45, 5),
    finished_at: daysAgoIso(45, 4),
    error_code: null,
    resume_after: null,
  };

  const videos: VideoSummary[] = [
    {
      id: 'vid-1',
      source: 'youtube',
      youtube_video_id: 'kJQP7kiw5Fk',
      url: 'https://www.youtube.com/watch?v=kJQP7kiw5Fk',
      title: 'Creator Studio Audio Setup & Mic Test (2025)',
      channel_title: 'Maya Lin Studio',
      thumbnail_url: THUMB_MAP.mic,
      published_at: daysAgoIso(24),
      comments_collected: 1280,
      archived: false,
      added_at: daysAgoIso(21),
      latest_run: run1b,
      summary: makeSummary(818, 260, 162, 24, 16, 0.85, 32),
    },
    {
      id: 'vid-2',
      source: 'youtube',
      youtube_video_id: '3JZ_D3ELwOQ',
      url: 'https://www.youtube.com/watch?v=3JZ_D3ELwOQ',
      title: 'How We Film Cinematic B-Roll on a Budget',
      channel_title: 'Maya Lin Studio',
      thumbnail_url: THUMB_MAP.broll,
      published_at: daysAgoIso(14),
      comments_collected: 860,
      archived: false,
      added_at: daysAgoIso(5),
      latest_run: run2,
      summary: makeSummary(594, 157, 74, 21, 14, 0.86, 19),
    },
    {
      id: 'vid-3',
      source: 'youtube',
      youtube_video_id: 'aqz-KE-bpKQ',
      url: 'https://www.youtube.com/watch?v=aqz-KE-bpKQ',
      title: 'Editing Workflow: DaVinci Resolve vs Premiere Pro',
      channel_title: 'Maya Lin Studio',
      thumbnail_url: THUMB_MAP.editing,
      published_at: daysAgoIso(18),
      comments_collected: 640,
      archived: false,
      added_at: daysAgoIso(12),
      latest_run: run3b,
      // Latest COMPLETED run summary (run3a) shown as Previous analysis
      summary: makeSummary(338, 172, 105, 16, 9, 0.79, 28),
    },
    {
      id: 'vid-4',
      source: 'csv_dataset',
      youtube_video_id: null,
      url: null,
      title: 'Q1 Community Survey Comment Export (CSV)',
      channel_title: 'CSV dataset import',
      thumbnail_url: null,
      published_at: null,
      comments_collected: 430,
      archived: false,
      added_at: daysAgoIso(7),
      latest_run: run4,
      summary: makeSummary(204, 118, 70, 22, 16, 0.81, 24),
    },
    {
      id: 'vid-5',
      source: 'youtube',
      youtube_video_id: 'L_jWHffIx5E',
      url: 'https://www.youtube.com/watch?v=L_jWHffIx5E',
      title: 'Live Q&A: Monetization & Sponsorships',
      channel_title: 'Maya Lin Studio',
      thumbnail_url: THUMB_MAP.live,
      published_at: daysAgoIso(3),
      comments_collected: 0,
      archived: false,
      added_at: daysAgoIso(1),
      latest_run: run5,
      summary: null,
    },
    {
      id: 'vid-6',
      source: 'youtube',
      youtube_video_id: 'dQw4w9WgXcQ',
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      title: 'Channel Trailer & 2025 Roadmap',
      channel_title: 'Maya Lin Studio',
      thumbnail_url: THUMB_MAP.roadmap,
      published_at: daysAgoIso(1),
      comments_collected: 320,
      archived: false,
      added_at: daysAgoIso(0, 3),
      latest_run: run6,
      summary: null,
    },
    {
      id: 'vid-7',
      source: 'youtube',
      youtube_video_id: 'M7lc1UVf-VE',
      url: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
      title: '2024 Gear Clear-Out Livestream',
      channel_title: 'Maya Lin Studio',
      thumbnail_url: THUMB_MAP.gear,
      published_at: daysAgoIso(52),
      comments_collected: 510,
      archived: true,
      added_at: daysAgoIso(45),
      latest_run: run7,
      summary: makeSummary(312, 120, 56, 15, 7, 0.82, 16),
    },
  ];

  const runsByVideo: Record<string, RunBrief[]> = {
    'vid-1': [run1b, run1a],
    'vid-2': [run2],
    'vid-3': [run3b, run3a],
    'vid-4': [run4],
    'vid-5': [run5],
    'vid-6': [run6],
    'vid-7': [run7],
  };

  return { videos, runsByVideo };
}

let state = createInitialVideos();

const RUN_SUMMARIES: Record<string, SentimentSummary> = {
  'run-1a': makeSummary(546, 215, 135, 14, 10, 0.8, 36),
  'run-1b': makeSummary(818, 260, 162, 24, 16, 0.85, 32),
  'run-2': makeSummary(594, 157, 74, 21, 14, 0.86, 19),
  'run-3a': makeSummary(338, 172, 105, 16, 9, 0.79, 28),
  'run-4': makeSummary(204, 118, 70, 22, 16, 0.81, 24),
  'run-7': makeSummary(312, 120, 56, 15, 7, 0.82, 16),
};

function buildCommentsForVideo(videoId: string): CommentItem[] {
  const baseComments: CommentItem[] = [
    {
      id: 1001,
      youtube_comment_id: `${videoId}-c1`,
      text: 'The gain-staging breakdown at 04:18 completely removed the room hiss from my dynamic mic. Thank you!',
      author_display_name: null,
      published_at: daysAgoIso(2, 1),
      like_count: 412,
      reply_count: 14,
      is_reply: false,
      language: 'en',
      text_repeat_count: 1,
      prediction: {
        id: 5001,
        model_version: 'ci-xlmr-v1.3',
        status: 'scored',
        label: 'positive',
        confidence: 0.96,
        probabilities: { negative: 0.01, neutral: 0.03, positive: 0.96 },
        low_confidence: false,
      },
      feedback: null,
    },
    {
      id: 1002,
      youtube_comment_id: `${videoId}-c2`,
      text: 'What boom arm clamp thickness does the desk mount support? Trying to fit a 2.2-inch studio desk.',
      author_display_name: null,
      published_at: daysAgoIso(2, 3),
      like_count: 48,
      reply_count: 3,
      is_reply: false,
      language: 'en',
      text_repeat_count: 1,
      prediction: {
        id: 5002,
        model_version: 'ci-xlmr-v1.3',
        status: 'scored',
        label: 'neutral',
        confidence: 0.91,
        probabilities: { negative: 0.03, neutral: 0.91, positive: 0.06 },
        low_confidence: false,
      },
      feedback: null,
    },
    {
      id: 1003,
      youtube_comment_id: `${videoId}-c3`,
      text: 'The background music track during the XLR cable section is way louder than your voice on laptop speakers.',
      author_display_name: null,
      published_at: daysAgoIso(3, 2),
      like_count: 129,
      reply_count: 8,
      is_reply: false,
      language: 'en',
      text_repeat_count: 1,
      prediction: {
        id: 5003,
        model_version: 'ci-xlmr-v1.3',
        status: 'scored',
        label: 'negative',
        confidence: 0.93,
        probabilities: { negative: 0.93, neutral: 0.05, positive: 0.02 },
        low_confidence: false,
      },
      feedback: null,
    },
    {
      id: 1004,
      youtube_comment_id: `${videoId}-c4`,
      text: 'សួស្តី! វីដេអូពន្យល់ច្បាស់ល្អណាស់ អរគុណច្រើន។',
      author_display_name: null,
      published_at: daysAgoIso(3, 5),
      like_count: 19,
      reply_count: 0,
      is_reply: false,
      language: 'km',
      text_repeat_count: 1,
      prediction: {
        id: 5004,
        model_version: 'ci-xlmr-v1.3',
        status: 'unsupported_language',
        label: null,
        confidence: null,
        probabilities: null,
        low_confidence: false,
      },
      feedback: null,
    },
    {
      id: 1005,
      youtube_comment_id: `${videoId}-c5`,
      text: '🔥🔥🙌 https://youtu.be/kJQP7kiw5Fk 04:18',
      author_display_name: null,
      published_at: daysAgoIso(4, 1),
      like_count: 4,
      reply_count: 0,
      is_reply: false,
      language: null,
      text_repeat_count: 1,
      prediction: {
        id: 5005,
        model_version: 'ci-xlmr-v1.3',
        status: 'unscorable_empty',
        label: null,
        confidence: null,
        probabilities: null,
        low_confidence: false,
      },
      feedback: null,
    },
    {
      id: 1006,
      youtube_comment_id: `${videoId}-c6`,
      text: 'Check out my channel for free presets — subscribed!',
      author_display_name: null,
      published_at: daysAgoIso(4, 4),
      like_count: 2,
      reply_count: 0,
      is_reply: false,
      language: 'en',
      text_repeat_count: 4,
      prediction: {
        id: 5006,
        model_version: 'ci-xlmr-v1.3',
        status: 'scored',
        label: 'neutral',
        confidence: 0.56,
        probabilities: { negative: 0.14, neutral: 0.56, positive: 0.3 },
        low_confidence: true,
      },
      feedback: null,
    },
    {
      id: 1007,
      youtube_comment_id: `${videoId}-c7`,
      text: '<script>alert("xss")</script> <img src=x onerror=alert(1)> Really practical acoustic treatment tips though!',
      author_display_name: null,
      published_at: daysAgoIso(4, 7),
      like_count: 17,
      reply_count: 1,
      is_reply: true,
      language: 'en',
      text_repeat_count: 1,
      prediction: {
        id: 5007,
        model_version: 'ci-xlmr-v1.3',
        status: 'scored',
        label: 'positive',
        confidence: 0.87,
        probabilities: { negative: 0.04, neutral: 0.09, positive: 0.87 },
        low_confidence: false,
      },
      feedback: {
        status: 'pending',
        suggested_label: 'neutral',
      },
    },
    {
      id: 1008,
      youtube_comment_id: `${videoId}-c8`,
      text: 'I tried the high-pass filter setting and it actually sounded thinner on my voice, might just be my untreated room.',
      author_display_name: null,
      published_at: daysAgoIso(5, 2),
      like_count: 26,
      reply_count: 2,
      is_reply: true,
      language: 'en',
      text_repeat_count: 1,
      prediction: {
        id: 5008,
        model_version: 'ci-xlmr-v1.3',
        status: 'scored',
        label: 'negative',
        confidence: 0.59,
        probabilities: { negative: 0.59, neutral: 0.31, positive: 0.1 },
        low_confidence: true,
      },
      feedback: null,
    },
    {
      id: 1009,
      youtube_comment_id: `${videoId}-c9`,
      text: 'Clear chapters and honest comparison between the $99 USB mic and the $399 XLR rig.',
      author_display_name: null,
      published_at: daysAgoIso(5, 6),
      like_count: 93,
      reply_count: 5,
      is_reply: false,
      language: 'en',
      text_repeat_count: 1,
      prediction: {
        id: 5009,
        model_version: 'ci-xlmr-v1.3',
        status: 'scored',
        label: 'positive',
        confidence: 0.94,
        probabilities: { negative: 0.02, neutral: 0.04, positive: 0.94 },
        low_confidence: false,
      },
      feedback: null,
    },
    {
      id: 1010,
      youtube_comment_id: `${videoId}-c10`,
      text: 'Can you share the OBS compressor ratio and threshold screenshot in the description?',
      author_display_name: null,
      published_at: daysAgoIso(6, 1),
      like_count: 64,
      reply_count: 4,
      is_reply: false,
      language: 'en',
      text_repeat_count: 1,
      prediction: {
        id: 5010,
        model_version: 'ci-xlmr-v1.3',
        status: 'scored',
        label: 'neutral',
        confidence: 0.89,
        probabilities: { negative: 0.04, neutral: 0.89, positive: 0.07 },
        low_confidence: false,
      },
      feedback: null,
    },
    {
      id: 1011,
      youtube_comment_id: `${videoId}-c11`,
      text: 'The sponsored segment in the middle dragged on for three minutes before getting back to the audio test.',
      author_display_name: null,
      published_at: daysAgoIso(6, 4),
      like_count: 71,
      reply_count: 6,
      is_reply: false,
      language: 'en',
      text_repeat_count: 1,
      prediction: {
        id: 5011,
        model_version: 'ci-xlmr-v1.3',
        status: 'scored',
        label: 'negative',
        confidence: 0.88,
        probabilities: { negative: 0.88, neutral: 0.09, positive: 0.03 },
        low_confidence: false,
      },
      feedback: null,
    },
    {
      id: 1012,
      youtube_comment_id: `${videoId}-c12`,
      text: 'Best sound quality comparison I have watched all year — zero fluff and measurable noise floor numbers.',
      author_display_name: null,
      published_at: daysAgoIso(7, 2),
      like_count: 185,
      reply_count: 9,
      is_reply: false,
      language: 'en',
      text_repeat_count: 1,
      prediction: {
        id: 5012,
        model_version: 'ci-xlmr-v1.3',
        status: 'scored',
        label: 'positive',
        confidence: 0.95,
        probabilities: { negative: 0.01, neutral: 0.04, positive: 0.95 },
        low_confidence: false,
      },
      feedback: null,
    },
  ];

  // Expand deterministically to 68 comments for realistic cursor pagination
  const templates: {
    text: string;
    label: Sentiment;
    conf: number;
    isReply: boolean;
    likes: number;
  }[] = [
    {
      text: 'Really appreciated the side-by-side raw vs processed voice samples without extra EQ tricks.',
      label: 'positive',
      conf: 0.91,
      isReply: false,
      likes: 22,
    },
    {
      text: 'Does the interface in this test require an inline preamp booster with the dynamic mic?',
      label: 'neutral',
      conf: 0.86,
      isReply: false,
      likes: 11,
    },
    {
      text: 'Volume jumped sharply right after the intro sting, had to turn down headphones.',
      label: 'negative',
      conf: 0.84,
      isReply: true,
      likes: 15,
    },
    {
      text: 'Clean pacing and super practical checklist for small rooms.',
      label: 'positive',
      conf: 0.9,
      isReply: false,
      likes: 34,
    },
    {
      text: 'Timestamp 08:15 mentions the foam panel density — is 2-inch enough?',
      label: 'neutral',
      conf: 0.82,
      isReply: true,
      likes: 7,
    },
  ];

  for (let i = 0; i < 56; i += 1) {
    const tpl = templates[i % templates.length]!;
    const id = 1100 + i;
    const isLow = i % 9 === 0;
    const conf = isLow ? 0.58 : tpl.conf;
    const remainder = Number((1 - conf).toFixed(2));
    const probs: Record<Sentiment, number> =
      tpl.label === 'positive'
        ? { positive: conf, neutral: Number((remainder * 0.7).toFixed(2)), negative: Number((remainder * 0.3).toFixed(2)) }
        : tpl.label === 'neutral'
          ? { neutral: conf, positive: Number((remainder * 0.6).toFixed(2)), negative: Number((remainder * 0.4).toFixed(2)) }
          : { negative: conf, neutral: Number((remainder * 0.7).toFixed(2)), positive: Number((remainder * 0.3).toFixed(2)) };

    baseComments.push({
      id,
      youtube_comment_id: `${videoId}-c${id}`,
      text: `${tpl.text} (Sample comment #${i + 13})`,
      author_display_name: null,
      published_at: daysAgoIso(8 + Math.floor(i / 4), i % 12),
      like_count: tpl.likes + (i % 7),
      reply_count: i % 3,
      is_reply: tpl.isReply,
      language: 'en',
      text_repeat_count: 1,
      prediction: {
        id: 5100 + i,
        model_version: 'ci-xlmr-v1.3',
        status: 'scored',
        label: tpl.label,
        confidence: conf,
        probabilities: probs,
        low_confidence: isLow,
      },
      feedback: null,
    });
  }

  return baseComments;
}

const COMMENTS_BY_VIDEO: Record<string, CommentItem[]> = {
  'vid-1': buildCommentsForVideo('vid-1'),
  'vid-2': buildCommentsForVideo('vid-2'),
  'vid-3': buildCommentsForVideo('vid-3'),
  'vid-4': buildCommentsForVideo('vid-4'),
  'vid-7': buildCommentsForVideo('vid-7'),
};

const TOPICS_BY_RUN: Record<string, TopicsResponse> = {
  'run-1b': {
    status: 'ready',
    topics: [
      {
        id: 'top-1',
        label: 'Gain staging & mic noise floor',
        keywords: ['gain', 'preamp', 'hiss', 'noise floor', 'dynamic'],
        size: 312,
        share_of_scored: 0.25,
        sentiment_counts: { positive: 245, neutral: 48, negative: 19 },
        evidence_comment_ids: [1001, 1009, 1012],
      },
      {
        id: 'top-2',
        label: 'Background music mix levels',
        keywords: ['music', 'loud', 'mix', 'volume', 'speakers'],
        size: 164,
        share_of_scored: 0.13,
        sentiment_counts: { positive: 28, neutral: 41, negative: 95 },
        evidence_comment_ids: [1003, 1008],
      },
      {
        id: 'top-3',
        label: 'Hardware & OBS settings requests',
        keywords: ['boom arm', 'clamp', 'obs', 'compressor', 'threshold'],
        size: 228,
        share_of_scored: 0.18,
        sentiment_counts: { positive: 74, neutral: 140, negative: 14 },
        evidence_comment_ids: [1002, 1010],
      },
      {
        id: 'top-4',
        label: 'Sponsor pacing feedback',
        keywords: ['sponsor', 'segment', 'chapters', 'pacing'],
        size: 118,
        share_of_scored: 0.1,
        sentiment_counts: { positive: 31, neutral: 29, negative: 58 },
        evidence_comment_ids: [1011, 1009],
      },
    ],
  },
  'run-1a': {
    status: 'ready',
    topics: [
      {
        id: 'top-1a',
        label: 'Mic recommendations & budget picks',
        keywords: ['budget', 'usb', 'xlr', 'starter'],
        size: 210,
        share_of_scored: 0.23,
        sentiment_counts: { positive: 148, neutral: 42, negative: 20 },
        evidence_comment_ids: [1009, 1002],
      },
      {
        id: 'top-2a',
        label: 'Audio mix & intro pacing',
        keywords: ['intro', 'music', 'volume'],
        size: 132,
        share_of_scored: 0.15,
        sentiment_counts: { positive: 29, neutral: 35, negative: 68 },
        evidence_comment_ids: [1003, 1011],
      },
    ],
  },
  'run-2': {
    status: 'ready',
    topics: [
      {
        id: 'top-2-1',
        label: 'Color grading & LUT workflow',
        keywords: ['lut', 'color', 'grade', 'exposure'],
        size: 290,
        share_of_scored: 0.35,
        sentiment_counts: { positive: 241, neutral: 38, negative: 11 },
        evidence_comment_ids: [1001, 1009],
      },
      {
        id: 'top-2-2',
        label: 'Camera lens & gimbal questions',
        keywords: ['lens', '24mm', 'gimbal', 'stabilization'],
        size: 185,
        share_of_scored: 0.22,
        sentiment_counts: { positive: 92, neutral: 81, negative: 12 },
        evidence_comment_ids: [1002, 1010],
      },
    ],
  },
  'run-3a': {
    status: 'ready',
    topics: [
      {
        id: 'top-3a-1',
        label: 'Export speed & GPU benchmarks',
        keywords: ['render', 'gpu', 'export', 'timeline'],
        size: 214,
        share_of_scored: 0.35,
        sentiment_counts: { positive: 135, neutral: 54, negative: 25 },
        evidence_comment_ids: [1009, 1010],
      },
    ],
  },
  'run-4': {
    status: 'not_generated',
    topics: [],
  },
  'run-7': {
    status: 'insufficient_data',
    topics: [],
  },
};

const RECS_BY_RUN: Record<string, RecommendationsResponse> = {
  'run-1b': {
    items: [
      {
        id: 'rec-1',
        rule_id: 'R2',
        severity: 'action',
        text: '58% of comments in "Background music mix levels" are negative; review voice-to-music ducking levels in future uploads.',
        evidence: {
          metrics: { topic_size: 164, negative_share: 0.579 },
          topic_ids: ['top-2'],
          comment_ids: [1003, 1008],
        },
      },
      {
        id: 'rec-2',
        rule_id: 'R3',
        severity: 'attention',
        text: '140 neutral questions ask about hardware mount dimensions and OBS compressor settings; pinning a spec summary could address recurring questions.',
        evidence: {
          metrics: { neutral_count: 140, topic_share: 0.18 },
          topic_ids: ['top-3'],
          comment_ids: [1002, 1010],
        },
      },
      {
        id: 'rec-3',
        rule_id: 'R5',
        severity: 'info',
        text: 'Positive sentiment share is 5.1 percentage points higher in run-1b than run-1a (two-proportion z-test p = 0.012 across 1,240 vs 896 scored comments).',
        evidence: {
          metrics: { delta_points: 5.1, p_value: 0.012, n_current: 1240, n_previous: 896 },
          topic_ids: [],
          comment_ids: [1001, 1012],
        },
      },
    ],
  },
  'run-2': {
    items: [
      {
        id: 'rec-2-1',
        rule_id: 'R1',
        severity: 'info',
        text: '72% positive share led by "Color grading & LUT workflow" (241 positive of 290 comments).',
        evidence: {
          metrics: { positive_share: 0.72, topic_size: 290 },
          topic_ids: ['top-2-1'],
          comment_ids: [1001, 1009],
        },
      },
    ],
  },
  'run-4': {
    items: [],
  },
};

function makeTrendPoints(
  granularity: TrendGranularity,
  basePos: number,
  baseNeu: number,
  baseNeg: number
): TrendPoint[] {
  const count = granularity === 'day' ? 14 : granularity === 'week' ? 8 : 6;
  const stepDays = granularity === 'day' ? 1 : granularity === 'week' ? 7 : 30;
  const points: TrendPoint[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const dt = new Date(Date.now() - i * stepDays * 86_400_000);
    const bucket_start = dt.toISOString().slice(0, 10);
    // Include one realistic small-sample bucket (<20 scored) so dashed rendering is clearly visible
    const isSmall = i === 1 && granularity !== 'month';
    const total = isSmall ? 14 : 62 + ((count - i) * 7) % 45;
    const wave = ((i % 3) - 1) * 3;
    const pos = Math.max(1, Math.round((total * (basePos + wave)) / 100));
    const neg = Math.max(1, Math.round((total * Math.max(4, baseNeg - wave)) / 100));
    const neu = Math.max(0, total - pos - neg);
    const scored = pos + neu + neg;
    points.push({
      bucket_start,
      scored,
      counts: { positive: pos, neutral: neu, negative: neg },
      shares: {
        positive: pos / scored,
        neutral: neu / scored,
        negative: neg / scored,
      },
    });
  }
  return points;
}

const RUN_EVENTS: Record<string, RunEvent[]> = {
  'run-1b': [
    {
      ts: daysAgoIso(2, 5),
      level: 'info',
      stage: 'queued',
      code: null,
      message: 'Incremental analysis run queued by Maya Lin.',
      request_id: 'req-demo-1b-01',
    },
    {
      ts: daysAgoIso(2, 4.9),
      level: 'info',
      stage: 'collecting',
      code: null,
      message: 'Collected 360 new comments since run-1a (total 1,280).',
      request_id: 'req-demo-1b-02',
    },
    {
      ts: daysAgoIso(2, 4.4),
      level: 'warning',
      stage: 'analyzing',
      code: 'UNSUPPORTED_LANGUAGE_SKIPPED',
      message: '16 comments in unsupported scripts and 24 empty/emoji-only comments excluded from sentiment shares.',
      request_id: 'req-demo-1b-03',
    },
    {
      ts: daysAgoIso(2, 4),
      level: 'info',
      stage: 'completed',
      code: null,
      message: 'Aggregated 1,240 scored comments under model ci-xlmr-v1.3.',
      request_id: 'req-demo-1b-04',
    },
  ],
  'run-5': [
    {
      ts: daysAgoIso(1, 3),
      level: 'info',
      stage: 'queued',
      code: null,
      message: 'Analysis run queued.',
      request_id: 'req-demo-5-01',
    },
    {
      ts: daysAgoIso(1, 2.95),
      level: 'error',
      stage: 'collecting',
      code: 'YOUTUBE_COMMENTS_DISABLED',
      message: 'Comments are turned off on this video.',
      request_id: 'req-demo-5-02',
    },
  ],
  'run-6': [
    {
      ts: daysAgoIso(0, 3),
      level: 'info',
      stage: 'collecting',
      code: null,
      message: 'Collected 320 of 980 comments before daily quota threshold.',
      request_id: 'req-demo-6-01',
    },
    {
      ts: daysAgoIso(0, 2.85),
      level: 'warning',
      stage: 'paused_quota',
      code: 'YOUTUBE_QUOTA_EXHAUSTED',
      message: 'YouTube API daily quota exhausted. Job scheduled to resume after quota reset.',
      request_id: 'req-demo-6-02',
    },
  ],
};

let reportsStore: Report[] = [
  {
    id: 'rep-101',
    kind: 'pdf_summary',
    status: 'ready',
    created_at: daysAgoIso(1, 4),
    expires_at: hoursFromNowIso(48),
    size_bytes: 284_120,
    row_limit: 100_000,
    truncated: false,
    error_code: null,
    source_label: 'Creator Studio Audio Setup & Mic Test (2025)',
    run_ids: ['run-1b'],
  },
  {
    id: 'rep-102',
    kind: 'csv_comments',
    status: 'ready',
    created_at: daysAgoIso(2, 2),
    expires_at: hoursFromNowIso(24),
    size_bytes: 1_942_300,
    row_limit: 100_000,
    truncated: true,
    error_code: null,
    source_label: 'How We Film Cinematic B-Roll on a Budget (filtered)',
    run_ids: ['run-2'],
    filters: { sentiment: ['positive', 'negative'] },
  },
  {
    id: 'rep-103',
    kind: 'pdf_comparison',
    status: 'expired',
    created_at: daysAgoIso(8, 1),
    expires_at: daysAgoIso(1, 1),
    size_bytes: 341_500,
    row_limit: 100_000,
    truncated: false,
    error_code: null,
    source_label: 'Comparison: Mic Guide vs Budget B-Roll',
    run_ids: ['run-1b', 'run-2'],
  },
  {
    id: 'rep-104',
    kind: 'csv_summary',
    status: 'failed',
    created_at: daysAgoIso(3, 6),
    expires_at: null,
    size_bytes: null,
    row_limit: 100_000,
    truncated: false,
    error_code: 'MODEL_UNAVAILABLE',
    source_label: 'Q1 Community Survey Comment Export (CSV)',
    run_ids: ['run-4'],
  },
];

let adminUsersStore: AdminUserItem[] = [
  {
    id: 'usr-creator-01',
    email: 'maya@creatorstudio.demo',
    display_name: 'Maya Lin',
    role: 'user',
    status: 'active',
    created_at: daysAgoIso(60),
    last_active_at: daysAgoIso(0, 0.2),
  },
  {
    id: 'usr-creator-02',
    email: 'jordan@techedit.demo',
    display_name: 'Jordan Park',
    role: 'user',
    status: 'active',
    created_at: daysAgoIso(41),
    last_active_at: daysAgoIso(1, 5),
  },
  {
    id: 'usr-creator-03',
    email: 'samira@designnotes.demo',
    display_name: 'Samira Patel',
    role: 'user',
    status: 'disabled',
    created_at: daysAgoIso(90),
    last_active_at: daysAgoIso(14),
  },
  {
    id: 'usr-admin-01',
    email: 'alex.ops@creatorinsights.demo',
    display_name: 'Alex Rivera',
    role: 'admin',
    status: 'active',
    created_at: daysAgoIso(120),
    last_active_at: daysAgoIso(0, 0.1),
  },
];

let adminFeedbackStore: AdminFeedbackItem[] = [
  {
    id: 901,
    prediction_id: 5007,
    video_id: 'vid-1',
    video_title: 'Creator Studio Audio Setup & Mic Test (2025)',
    comment_text:
      '<script>alert("xss")</script> <img src=x onerror=alert(1)> Really practical acoustic treatment tips though!',
    model_label: 'positive',
    suggested_label: 'neutral',
    note: 'Contains mixed praise and technical testing context.',
    status: 'pending',
    user_email: 'maya@creatorstudio.demo',
    created_at: daysAgoIso(0, 4),
  },
  {
    id: 902,
    prediction_id: 5008,
    video_id: 'vid-2',
    video_title: 'How We Film Cinematic B-Roll on a Budget',
    comment_text: 'Not bad at all, honestly surprised how well the kit lens held up.',
    model_label: 'negative',
    suggested_label: 'positive',
    note: '"Not bad" was misread as negative sentiment.',
    status: 'pending',
    user_email: 'jordan@techedit.demo',
    created_at: daysAgoIso(1, 2),
  },
  {
    id: 903,
    prediction_id: 5011,
    video_id: 'vid-1',
    video_title: 'Creator Studio Audio Setup & Mic Test (2025)',
    comment_text: 'The sponsored segment in the middle dragged on for three minutes.',
    model_label: 'negative',
    suggested_label: 'neutral',
    note: 'Descriptive pacing critique.',
    status: 'rejected',
    user_email: 'jordan@techedit.demo',
    created_at: daysAgoIso(3, 1),
  },
];

let adminModelsStore: AdminModelItem[] = [
  {
    id: 'mod-v13',
    name: 'Creator Insights XLM-R Baseline',
    version: 'ci-xlmr-v1.3',
    status: 'active',
    label_source: 'Synthetic + silver YouTube labels (provisional)',
    accuracy: 0.814,
    macro_f1: 0.798,
    target_verified: false,
    override_allowed: false,
    gate_message:
      'Active provisional baseline. 85% human-adjudicated gold-set accuracy gate is not yet verified.',
    evaluated_at: daysAgoIso(10),
    activated_at: daysAgoIso(9),
  },
  {
    id: 'mod-v14-cand',
    name: 'Creator Insights XLM-R Candidate',
    version: 'ci-xlmr-v1.4-rc1',
    status: 'candidate',
    label_source: 'Unseen YouTube comments gold set (adjudicated N = 640)',
    accuracy: 0.836,
    macro_f1: 0.821,
    target_verified: false,
    override_allowed: true,
    gate_message:
      'Evaluation accuracy 83.6% (95% CI 80.5%–86.4%) has not cleared the 85% minimum threshold on unseen gold-set videos.',
    evaluated_at: daysAgoIso(1),
    activated_at: null,
  },
  {
    id: 'mod-v15-pass',
    name: 'Creator Insights XLM-R Candidate (Gold Pass)',
    version: 'ci-xlmr-v1.5-gold',
    status: 'candidate',
    label_source: 'Human-adjudicated unseen creator gold set (N = 1,200)',
    accuracy: 0.872,
    macro_f1: 0.861,
    target_verified: true,
    override_allowed: false,
    gate_message: 'All evaluation gates passed on unseen human-adjudicated gold set.',
    evaluated_at: daysAgoIso(0, 6),
    activated_at: null,
  },
  {
    id: 'mod-v11',
    name: 'Creator Insights XLM-R Legacy',
    version: 'ci-xlmr-v1.1',
    status: 'retired',
    label_source: 'Internal validation split',
    accuracy: 0.782,
    macro_f1: 0.761,
    target_verified: false,
    override_allowed: false,
    gate_message: 'Retired model version.',
    evaluated_at: daysAgoIso(45),
    activated_at: daysAgoIso(44),
  },
];

const importSessions = new Map<
  string,
  {
    id: string;
    destination: { videoId?: string; title?: string };
    detected_columns: string[];
    rows: Record<string, string>[];
    mapping: ImportMapping;
  }
>();

const predictJobs = new Map<string, { texts: string[]; createdAt: number }>();
const idempotencyResults = new Map<string, unknown>();

const activeRunPollCounts = new Map<string, number>();

function delay(ms = 140, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = window.setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    function onAbort() {
      window.clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function guardScenario(opts?: RequestOptions, requireAuth = true): Promise<void> {
  await delay(120, opts?.signal);
  if (currentScenario === 'network_error') {
    throw new ApiRequestError({
      code: 'NETWORK_ERROR',
      message: 'Simulated network failure: cannot reach the server.',
      status: 0,
      requestId: 'req-demo-neterr',
    });
  }
  if (requireAuth && (!demoSignedIn || currentScenario === 'unauthorized')) {
    throw new ApiRequestError({
      code: 'UNAUTHENTICATED',
      message: 'Your session has expired. Please sign in again.',
      status: 401,
      requestId: 'req-demo-401',
    });
  }
}

function advanceMockRun(run: RunBrief): RunBrief {
  const activeStatuses = ['queued', 'collecting', 'analyzing', 'aggregating'];
  if (!activeStatuses.includes(run.status)) return run;

  const polls = (activeRunPollCounts.get(run.id) ?? 0) + 1;
  activeRunPollCounts.set(run.id, polls);

  if (currentScenario === 'paused_quota' && polls >= 2) {
    run.status = 'paused_quota';
    run.stage = 'paused_quota';
    run.error_code = 'YOUTUBE_QUOTA_EXHAUSTED';
    run.resume_after = hoursFromNowIso(5);
    return run;
  }

  if (currentScenario === 'failed' && polls >= 2) {
    run.status = 'failed';
    run.stage = 'analyzing';
    run.error_code = 'MODEL_UNAVAILABLE';
    run.finished_at = new Date().toISOString();
    return run;
  }

  if (polls === 1) {
    run.status = 'collecting';
    run.stage = 'Fetching comment pages from YouTube';
    run.progress = { collected: 280, reported_total: 840, scored: 0, percent: 33 };
  } else if (polls === 2) {
    run.status = 'analyzing';
    run.stage = 'Running sentiment inference';
    run.progress = { collected: 840, reported_total: 840, scored: 540, percent: 64 };
  } else if (polls === 3) {
    run.status = 'aggregating';
    run.stage = 'Building summary & time buckets';
    run.progress = { collected: 840, reported_total: 840, scored: 812, percent: 97 };
  } else {
    run.status =
      currentScenario === 'warnings' ? 'completed_with_warnings' : 'completed';
    run.stage = 'done';
    run.progress = { collected: 840, reported_total: 840, scored: 812, percent: 100 };
    run.finished_at = new Date().toISOString();
    const summary = makeSummary(512, 198, 102, 18, 10, 0.84, 21);
    RUN_SUMMARIES[run.id] = summary;
    const vid = state.videos.find((v) => v.id === run.video_id);
    if (vid) {
      vid.summary = summary;
      vid.comments_collected = 840;
    }
    if (!COMMENTS_BY_VIDEO[run.video_id]) {
      COMMENTS_BY_VIDEO[run.video_id] = buildCommentsForVideo(run.video_id);
    }
    if (!TOPICS_BY_RUN[run.id]) {
      TOPICS_BY_RUN[run.id] = {
        status: 'not_generated',
        topics: [],
      };
    }
  }
  return run;
}

function getAllRunsFlat(): RunBrief[] {
  return Object.values(state.runsByVideo)
    .flat()
    .sort((a, b) => Date.parse(b.requested_at) - Date.parse(a.requested_at));
}

function extractYtIdSimple(raw: string): string | null {
  const trimmed = raw.trim();
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
    const segs = parsed.pathname.split('/').filter(Boolean);
    const re = /^[a-zA-Z0-9_-]{11}$/;
    if (host === 'youtu.be') return segs[0] && re.test(segs[0]) ? segs[0] : null;
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch' || segs[0] === 'watch') {
        const v = parsed.searchParams.get('v');
        return v && re.test(v) ? v : null;
      }
      if ((segs[0] === 'shorts' || segs[0] === 'embed') && segs[1]) {
        return re.test(segs[1]) ? segs[1] : null;
      }
    }
    return null;
  } catch {
    return null;
  }
}

function parseCsvSimple(text: string): { headers: string[]; rows: Record<string, string>[] } {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { headers: [], rows: [] };

  const splitRow = (line: string): string[] => {
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i]!;
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  };

  const headers = splitRow(lines[0]!);
  const rows = lines.slice(1).map((line) => {
    const cells = splitRow(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = cells[idx] ?? '';
    });
    return obj;
  });

  return { headers, rows };
}

/**
 * Deterministic illustrative playground evaluation for mock mode.
 * Does NOT run keyword sentiment guessing over arbitrary user sentences:
 * handles non-scored script/empty boundary cases and returns fixed illustrative
 * demo fixtures for sample presets or generic inputs.
 */
function deterministicDemoPredict(text: string): PredictionResult {
  const cleaned = text
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, '')
    .replace(/[\p{Emoji_Presentation}\p{Extended_Pictographic}]/gu, '')
    .trim();

  if (!cleaned) {
    return {
      status: 'unscorable_empty',
      label: null,
      confidence: null,
      probabilities: null,
      low_confidence: false,
    };
  }

  // Khmer or non-Latin scripts outside English scope
  if (/[\u1780-\u17FF\u0600-\u06FF\u4E00-\u9FFF\u0400-\u04FF]/.test(cleaned)) {
    return {
      status: 'unsupported_language',
      label: null,
      confidence: null,
      probabilities: null,
      low_confidence: false,
    };
  }

  if (cleaned === '__error__') {
    return {
      status: 'error',
      label: null,
      confidence: null,
      probabilities: null,
      low_confidence: false,
    };
  }

  // Exact documented illustrative presets
  const exactFixtures: Record<string, PredictionResult> = {
    'This breakdown saved me hours of trial and error — easily the clearest tutorial on YouTube.': {
      status: 'scored',
      label: 'positive',
      confidence: 0.94,
      probabilities: { negative: 0.02, neutral: 0.04, positive: 0.94 },
      low_confidence: false,
    },
    'Which microphone arm and shock mount are you using at ?': {
      status: 'scored',
      label: 'neutral',
      confidence: 0.89,
      probabilities: { negative: 0.03, neutral: 0.89, positive: 0.08 },
      low_confidence: false,
    },
    'Which microphone arm and shock mount are you using at 06:45?': {
      status: 'scored',
      label: 'neutral',
      confidence: 0.89,
      probabilities: { negative: 0.03, neutral: 0.89, positive: 0.08 },
      low_confidence: false,
    },
    'The background music was way too loud and the editing felt really rushed.': {
      status: 'scored',
      label: 'negative',
      confidence: 0.91,
      probabilities: { negative: 0.91, neutral: 0.06, positive: 0.03 },
      low_confidence: false,
    },
  };

  if (exactFixtures[text.trim()]) return exactFixtures[text.trim()]!;
  if (exactFixtures[cleaned]) return exactFixtures[cleaned]!;

  // Deterministic fixed fixture for arbitrary English text without claiming real inference
  return {
    status: 'scored',
    label: 'neutral',
    confidence: 0.58,
    probabilities: { negative: 0.17, neutral: 0.58, positive: 0.25 },
    low_confidence: true,
  };
}

function activeModelObj(): AdminModelItem {
  return adminModelsStore.find((m) => m.status === 'active') ?? adminModelsStore[0]!;
}

export const mockTransport: ApiTransport = {
  async getHealth(opts) {
    await delay(80, opts?.signal);
    if (currentScenario === 'network_error') {
      throw new ApiRequestError({
        code: 'NETWORK_ERROR',
        message: 'Simulated server unreachable error.',
        status: 0,
        requestId: 'req-demo-health-err',
      });
    }
    if (currentScenario === 'no_model') {
      return {
        status: 'degraded',
        mode: 'demo',
        model_loaded: false,
        model_version: null,
      };
    }
    return {
      status: 'ok',
      mode: 'demo',
      model_loaded: true,
      model_version: activeModelObj().version,
    };
  },

  async getReadiness(opts) {
    await guardScenario(opts, false);
    if (currentScenario === 'no_model') {
      return {
        status: 'degraded',
        checks: { database: 'ok', redis: 'ok', inference: 'error' },
      };
    }
    return {
      status: 'ready',
      checks: { database: 'ok', redis: 'ok', inference: 'ok' },
    };
  },

  async getModel(opts) {
    await guardScenario(opts, true);
    const active = activeModelObj();
    const isVerified = currentScenario === 'verified_model' || active.target_verified;
    return {
      name: active.name,
      version: active.version,
      activated_at: active.activated_at ?? daysAgoIso(9),
      languages: ['English (en)'],
      target_verified: isVerified,
      target_note: isVerified
        ? 'Verified on human-adjudicated unseen YouTube comments gold set.'
        : 'Accuracy target has not yet been verified on an unseen human-adjudicated gold set.',
      evaluation: {
        label_source: isVerified
          ? 'Human-adjudicated unseen creator gold set'
          : active.label_source ?? 'Unspecified',
        n: isVerified ? 1200 : 640,
        accuracy: isVerified ? 0.872 : (active.accuracy ?? 0.814),
        accuracy_ci_low: isVerified ? 0.852 : 0.782,
        accuracy_ci_high: isVerified ? 0.89 : 0.843,
        macro_f1: isVerified ? 0.861 : (active.macro_f1 ?? 0.798),
        per_class: {
          positive: { precision: 0.89, recall: 0.91, f1: 0.9 },
          neutral: { precision: 0.78, recall: 0.75, f1: 0.76 },
          negative: { precision: 0.81, recall: 0.79, f1: 0.8 },
        },
        confusion: [
          [168, 28, 14],
          [22, 149, 25],
          [11, 19, 204],
        ],
        ece: 0.042,
        evaluated_at: active.evaluated_at ?? daysAgoIso(10),
      } satisfies ModelInfo['evaluation'],
    };
  },

  async register(payload: RegisterRequest, opts) {
    await guardScenario(opts, false);
    const emailKey = payload.email.trim().toLowerCase();
    if (
      emailKey === DEMO_USERS.user.email ||
      emailKey === DEMO_USERS.admin.email ||
      customRegisteredUsers.has(emailKey)
    ) {
      throw new ApiRequestError({
        code: 'CONFLICT',
        message: 'An account with this email already exists.',
        status: 409,
        requestId: 'req-demo-reg-409',
      });
    }
    if (payload.password.length < 10) {
      throw new ApiRequestError({
        code: 'VALIDATION_ERROR',
        message: 'Password must be at least 10 characters.',
        status: 422,
        requestId: 'req-demo-reg-422',
        details: { fields: { password: 'Must be at least 10 characters.' } },
      });
    }
    const user: AuthUser = {
      id: `usr-${Date.now()}`,
      email: emailKey,
      display_name: payload.display_name.trim() || 'Creator',
      role: 'user',
      onboarding_completed: false,
    };
    customRegisteredUsers.set(emailKey, user);
    activeUserOverride = user;
    demoUserRole = 'user';
    demoSignedIn = true;
    setAuthSession(user, DEMO_TOKEN);
    scenarioListeners.forEach((fn) => fn());
    return { user, access_token: DEMO_TOKEN } satisfies AuthResponse;
  },

  async login(payload: LoginRequest, opts) {
    await guardScenario(opts, false);
    const emailKey = payload.email.trim().toLowerCase();
    if (payload.password.length < 10) {
      throw new ApiRequestError({
        code: 'UNAUTHENTICATED',
        message: 'Email or password is incorrect.',
        status: 401,
        requestId: 'req-demo-login-401',
      });
    }
    if (emailKey === DEMO_USERS.admin.email) {
      demoUserRole = 'admin';
      activeUserOverride = null;
    } else if (customRegisteredUsers.has(emailKey)) {
      demoUserRole = 'user';
      activeUserOverride = customRegisteredUsers.get(emailKey)!;
    } else if (emailKey === DEMO_USERS.user.email) {
      demoUserRole = 'user';
      activeUserOverride = null;
    } else {
      throw new ApiRequestError({
        code: 'UNAUTHENTICATED',
        message: 'Email or password is incorrect.',
        status: 401,
        requestId: 'req-demo-login-401',
      });
    }
    if (currentScenario === 'unauthorized') currentScenario = 'normal';
    demoSignedIn = true;
    const user = activeDemoUser();
    setAuthSession(user, DEMO_TOKEN);
    scenarioListeners.forEach((fn) => fn());
    return { user, access_token: DEMO_TOKEN };
  },

  async refresh(opts) {
    await guardScenario(opts, false);
    if (!demoSignedIn || currentScenario === 'unauthorized') {
      throw new ApiRequestError({
        code: 'UNAUTHENTICATED',
        message: 'No active demo session.',
        status: 401,
        requestId: 'req-demo-refresh-401',
      });
    }
    const user = activeDemoUser();
    setAuthSession(user, DEMO_TOKEN);
    return { user, access_token: DEMO_TOKEN };
  },

  async logout(opts) {
    await delay(80, opts?.signal);
    demoSignedIn = false;
    clearAuthSession();
    scenarioListeners.forEach((fn) => fn());
  },

  async getMe(opts) {
    await guardScenario(opts, true);
    return activeDemoUser();
  },

  async updateMe(payload: UpdateProfileRequest, opts) {
    await guardScenario(opts, true);
    const current = activeDemoUser();
    const updated: AuthUser = {
      ...current,
      display_name:
        payload.display_name !== undefined
          ? payload.display_name.trim() || current.display_name
          : current.display_name,
      onboarding_completed:
        payload.onboarding_completed !== undefined
          ? payload.onboarding_completed
          : current.onboarding_completed,
    };
    if (activeUserOverride) {
      activeUserOverride = updated;
      customRegisteredUsers.set(updated.email, updated);
    } else {
      DEMO_USERS[demoUserRole] = updated;
    }
    updateAuthUser(updated);
    return updated;
  },

  async deleteMe(email, opts) {
    await guardScenario(opts, true);
    if (email !== activeDemoUser().email) {
      throw new ApiRequestError({ code: 'VALIDATION_ERROR', message: 'Confirm your email.', status: 422 });
    }
    demoSignedIn = false;
    clearAuthSession();
    scenarioListeners.forEach((fn) => fn());
  },

  async getSettings(opts) {
    await guardScenario(opts, true);
    return { ...userSettings };
  },

  async updateSettings(payload: UpdateSettingsRequest, opts) {
    await guardScenario(opts, true);
    if (
      payload.confidence_threshold !== undefined &&
      (payload.confidence_threshold < 0.5 || payload.confidence_threshold > 0.95)
    ) {
      throw new ApiRequestError({
        code: 'VALIDATION_ERROR',
        message: 'Confidence threshold must be between 0.50 and 0.95.',
        status: 422,
        requestId: 'req-demo-settings-422',
      });
    }
    userSettings = {
      ...userSettings,
      ...payload,
    };
    return { ...userSettings };
  },

  async getDashboard(range, opts) {
    await guardScenario(opts, true);
    if (currentScenario === 'empty') {
      return {
        videos_analyzed: 0,
        comments_analyzed: 0,
        summary: null,
        change: { metric: 'positive_share', delta_points: null, window: range },
        trend: {
          granularity: 'day',
          basis: 'comment_published_at',
          points: [],
          coverage: { with_timestamp: 0, total: 0 },
        },
        top_videos: [],
        recent_runs: [],
      } satisfies DashboardResponse;
    }

    if (currentScenario === 'in_progress_only') {
      const activeRun = state.videos.find((v) => v.id === 'vid-3')?.latest_run ?? state.videos[0]!.latest_run!;
      return {
        videos_analyzed: 0,
        comments_analyzed: 0,
        summary: null,
        change: { metric: 'positive_share', delta_points: null, window: range },
        trend: {
          granularity: 'day',
          basis: 'comment_published_at',
          points: [],
          coverage: { with_timestamp: 0, total: 0 },
        },
        top_videos: [],
        recent_runs: [activeRun],
      };
    }

    const activeVideos = state.videos.filter((v) => !v.archived);
    const completedVideos = activeVideos.filter((v) => v.summary !== null);
    const aggPos = completedVideos.reduce((acc, v) => acc + (v.summary?.counts.positive ?? 0), 0);
    const aggNeu = completedVideos.reduce((acc, v) => acc + (v.summary?.counts.neutral ?? 0), 0);
    const aggNeg = completedVideos.reduce((acc, v) => acc + (v.summary?.counts.negative ?? 0), 0);
    const aggUnscorable = completedVideos.reduce((acc, v) => acc + (v.summary?.counts.unscorable ?? 0), 0);
    const aggUnsupported = completedVideos.reduce(
      (acc, v) => acc + (v.summary?.counts.unsupported_language ?? 0),
      0
    );

    const summary = makeSummary(aggPos, aggNeu, aggNeg, aggUnscorable, aggUnsupported, 0.84, 103);
    const totalCollected = summary.scored + aggUnscorable + aggUnsupported;
    const trendPoints = makeTrendPoints('day', 64, 23, 13);

    return {
      videos_analyzed: completedVideos.length,
      comments_analyzed: totalCollected,
      summary,
      change: {
        metric: 'positive_share',
        delta_points: range === 'all' ? null : 3.4,
        window: range,
      },
      trend: {
        granularity: 'day',
        basis: 'comment_published_at',
        points: trendPoints,
        coverage: {
          with_timestamp: Math.round(totalCollected * 0.94),
          total: totalCollected,
        },
      },
      top_videos: completedVideos.slice(0, 4),
      recent_runs: getAllRunsFlat().slice(0, 5),
    };
  },

  async validateVideos(urls, opts) {
    await guardScenario(opts, true);
    if (urls.length > 25) {
      throw new ApiRequestError({
        code: 'VALIDATION_ERROR',
        message: 'You can validate up to 25 URLs per request.',
        status: 422,
        requestId: 'req-demo-val-422',
      });
    }
    const seen = new Set<string>();
    const results: ValidateVideoItem[] = urls.map((input) => {
      const id = extractYtIdSimple(input);
      if (!id) {
        return {
          input,
          canonical_video_id: null,
          status: 'invalid_format',
          title: null,
          thumbnail_url: null,
        };
      }
      if (seen.has(id)) {
        return {
          input,
          canonical_video_id: id,
          status: 'duplicate_in_request',
          title: null,
          thumbnail_url: null,
        };
      }
      seen.add(id);

      if (id === 'unavail0000') {
        return {
          input,
          canonical_video_id: id,
          status: 'unavailable',
          title: null,
          thumbnail_url: null,
        };
      }
      if (id === 'nocomm00000') {
        return {
          input,
          canonical_video_id: id,
          status: 'comments_disabled',
          title: 'Private / Comments Disabled Demo Video',
          thumbnail_url: null,
        };
      }

      const existing = state.videos.find((v) => v.youtube_video_id === id && !v.archived);
      if (existing) {
        return {
          input,
          canonical_video_id: id,
          status: 'already_added',
          title: existing.title,
          thumbnail_url: existing.thumbnail_url,
          existing_video_id: existing.id,
        };
      }

      return {
        input,
        canonical_video_id: id,
        status: 'valid',
        title: `Demo Creator Upload (${id})`,
        thumbnail_url: THUMB_MAP.broll,
      };
    });

    return { results } satisfies ValidateVideosResponse;
  },

  async addVideos(urls, analyze, opts) {
    await guardScenario(opts, true);
    if (opts?.idempotencyKey && idempotencyResults.has(opts.idempotencyKey)) {
      return idempotencyResults.get(opts.idempotencyKey) as AddVideosResponse;
    }

    const seen = new Set<string>();
    const results: AddVideoOutcome[] = [];

    for (const input of urls) {
      const ytId = extractYtIdSimple(input);
      if (!ytId) {
        results.push({
          input,
          outcome: 'rejected',
          video_id: null,
          run_id: null,
          reason_code: 'VALIDATION_ERROR',
        });
        continue;
      }
      if (seen.has(ytId)) {
        results.push({
          input,
          outcome: 'rejected',
          video_id: null,
          run_id: null,
          reason_code: 'DUPLICATE_IN_REQUEST',
        });
        continue;
      }
      seen.add(ytId);

      const existing = state.videos.find((v) => v.youtube_video_id === ytId && !v.archived);
      if (existing) {
        results.push({
          input,
          outcome: 'already_added',
          video_id: existing.id,
          run_id: null,
          reason_code: null,
        });
        continue;
      }

      const newVidId = `vid-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const newRunId = `run-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      const nowIso = new Date().toISOString();
      const newRun: RunBrief = {
        id: newRunId,
        video_id: newVidId,
        status: analyze ? 'queued' : 'cancelled',
        stage: analyze ? 'queued' : null,
        kind: 'initial',
        progress: { collected: 0, reported_total: 840, scored: 0, percent: 0 },
        model_version: activeModelObj().version,
        requested_at: nowIso,
        started_at: analyze ? nowIso : null,
        finished_at: null,
        error_code: null,
        resume_after: null,
      };

      const newVideo: VideoSummary = {
        id: newVidId,
        source: 'youtube',
        youtube_video_id: ytId,
        url: `https://www.youtube.com/watch?v=${ytId}`,
        title: `Demo Creator Upload (${ytId})`,
        channel_title: 'Maya Lin Studio',
        thumbnail_url: THUMB_MAP.roadmap,
        published_at: nowIso,
        comments_collected: 0,
        archived: false,
        added_at: nowIso,
        latest_run: newRun,
        summary: null,
      };

      state.videos.unshift(newVideo);
      state.runsByVideo[newVidId] = [newRun];
      RUN_EVENTS[newRunId] = [
        {
          ts: nowIso,
          level: 'info',
          stage: 'queued',
          code: null,
          message: 'Video submitted and initial comment collection queued.',
          request_id: `req-${newRunId}`,
        },
      ];

      results.push({
        input,
        outcome: 'queued',
        video_id: newVidId,
        run_id: newRunId,
        reason_code: null,
      });
    }

    const response: AddVideosResponse = { results };
    if (opts?.idempotencyKey) {
      idempotencyResults.set(opts.idempotencyKey, response);
    }
    return response;
  },

  async getVideos(params?: VideosQueryParams, opts?: RequestOptions) {
    await guardScenario(opts, true);
    if (currentScenario === 'empty') {
      return { items: [], next_cursor: null, total: params?.include_total ? 0 : undefined };
    }

    const wantArchived = Boolean(params?.archived);
    let list = state.videos.filter((v) => v.archived === wantArchived);

    if (params?.q?.trim()) {
      const q = params.q.trim().toLowerCase();
      list = list.filter(
        (v) =>
          (v.title ?? '').toLowerCase().includes(q) ||
          (v.channel_title ?? '').toLowerCase().includes(q)
      );
    }

    if (params?.status && params.status !== 'all') {
      list = list.filter((v) => {
        const s = v.latest_run?.status;
        if (params.status === 'completed') return isCompletedRunStatus(s);
        if (params.status === 'active') {
          return s === 'queued' || s === 'collecting' || s === 'analyzing' || s === 'aggregating';
        }
        if (params.status === 'attention') return s === 'failed' || s === 'paused_quota';
        return true;
      });
    }

    const sort = params?.sort ?? 'added_desc';
    list = [...list].sort((a, b) => {
      if (sort === 'comments_desc') return b.comments_collected - a.comments_collected;
      if (sort === 'positive_desc') {
        return (b.summary?.shares.positive ?? -1) - (a.summary?.shares.positive ?? -1);
      }
      if (sort === 'positive_asc') {
        return (a.summary?.shares.positive ?? 2) - (b.summary?.shares.positive ?? 2);
      }
      return Date.parse(b.added_at) - Date.parse(a.added_at);
    });

    const offset = params?.cursor ? Number(params.cursor) || 0 : 0;
    const limit = params?.limit ?? 25;
    const slice = list.slice(offset, offset + limit);
    const next_cursor = offset + limit < list.length ? String(offset + limit) : null;

    return {
      items: slice,
      next_cursor,
      total: params?.include_total ? list.length : undefined,
    } satisfies Page<VideoSummary>;
  },

  async getVideoById(id, opts) {
    await guardScenario(opts, true);
    const video = state.videos.find((v) => v.id === id);
    if (!video) {
      throw new ApiRequestError({
        code: 'NOT_FOUND',
        message: 'This video was not found or is not in your account.',
        status: 404,
        requestId: 'req-demo-vid-404',
      });
    }
    return {
      ...video,
      runs: [...(state.runsByVideo[video.id] ?? [])],
    } satisfies VideoDetailResponse;
  },

  async archiveVideo(id, opts) {
    await guardScenario(opts, true);
    const video = state.videos.find((v) => v.id === id);
    if (!video) {
      throw new ApiRequestError({
        code: 'NOT_FOUND',
        message: 'Video not found.',
        status: 404,
        requestId: 'req-demo-arch-404',
      });
    }
    video.archived = true;
  },

  async restoreVideo(id, opts) {
    await guardScenario(opts, true);
    const video = state.videos.find((v) => v.id === id);
    if (!video) {
      throw new ApiRequestError({
        code: 'NOT_FOUND',
        message: 'Video not found.',
        status: 404,
        requestId: 'req-demo-rest-404',
      });
    }
    video.archived = false;
    return { ...video };
  },

  async createVideoRun(id, mode: ReanalyzeMode, opts) {
    await guardScenario(opts, true);
    if (opts?.idempotencyKey && idempotencyResults.has(opts.idempotencyKey)) {
      return idempotencyResults.get(opts.idempotencyKey) as RunBrief;
    }
    const video = state.videos.find((v) => v.id === id);
    if (!video) {
      throw new ApiRequestError({
        code: 'NOT_FOUND',
        message: 'Video not found.',
        status: 404,
        requestId: 'req-demo-run-404',
      });
    }
    const nowIso = new Date().toISOString();
    const run: RunBrief = {
      id: `run-${Date.now()}`,
      video_id: video.id,
      status: 'queued',
      stage: 'queued',
      kind: mode,
      progress: {
        collected: mode === 'rescore_with_active_model' ? video.comments_collected : 0,
        reported_total: video.comments_collected || 840,
        scored: 0,
        percent: 5,
      },
      model_version: activeModelObj().version,
      requested_at: nowIso,
      started_at: nowIso,
      finished_at: null,
      error_code: null,
      resume_after: null,
    };
    video.latest_run = run;
    state.runsByVideo[video.id] = [run, ...(state.runsByVideo[video.id] ?? [])];
    RUN_EVENTS[run.id] = [
      {
        ts: nowIso,
        level: 'info',
        stage: 'queued',
        code: null,
        message: `Reanalysis (${mode}) queued by user.`,
        request_id: `req-${run.id}`,
      },
    ];
    if (opts?.idempotencyKey) {
      idempotencyResults.set(opts.idempotencyKey, run);
    }
    return run;
  },

  async getVideoComments(videoId, params?: CommentsQueryParams, opts?: RequestOptions) {
    await guardScenario(opts, true);
    const all = COMMENTS_BY_VIDEO[videoId] ?? [];
    let filtered = [...all];

    if (params?.ids && params.ids.length > 0) {
      const idSet = new Set(params.ids);
      filtered = filtered.filter((c) => idSet.has(c.id));
    }
    if (params?.sentiment && params.sentiment.length > 0) {
      const sentSet = new Set(params.sentiment);
      filtered = filtered.filter((c) => c.prediction?.label && sentSet.has(c.prediction.label));
    }
    if (params?.status) {
      filtered = filtered.filter((c) => c.prediction?.status === params.status);
    }
    if (params?.min_confidence !== undefined) {
      filtered = filtered.filter(
        (c) => (c.prediction?.confidence ?? -1) >= params.min_confidence!
      );
    }
    if (params?.max_confidence !== undefined) {
      filtered = filtered.filter(
        (c) =>
          c.prediction?.confidence !== null &&
          c.prediction?.confidence !== undefined &&
          c.prediction.confidence <= params.max_confidence!
      );
    }
    if (params?.q?.trim()) {
      const q = params.q.trim().toLowerCase();
      filtered = filtered.filter((c) => c.text.toLowerCase().includes(q));
    }
    if (params?.published_from) {
      const fromMs = Date.parse(params.published_from);
      if (!Number.isNaN(fromMs)) {
        filtered = filtered.filter((c) => c.published_at && Date.parse(c.published_at) >= fromMs);
      }
    }
    if (params?.published_to) {
      const toMs = Date.parse(params.published_to) + 86_400_000;
      if (!Number.isNaN(toMs)) {
        filtered = filtered.filter((c) => c.published_at && Date.parse(c.published_at) <= toMs);
      }
    }
    if (params?.min_likes !== undefined && params.min_likes > 0) {
      filtered = filtered.filter((c) => (c.like_count ?? 0) >= params.min_likes!);
    }
    if (params?.is_reply !== undefined) {
      filtered = filtered.filter((c) => c.is_reply === params.is_reply);
    }
    if (params?.has_feedback !== undefined) {
      filtered = filtered.filter((c) =>
        params.has_feedback ? c.feedback !== null : c.feedback === null
      );
    }
    if (params?.language) {
      filtered = filtered.filter((c) => c.language === params.language);
    }

    const sort = params?.sort ?? 'newest';
    filtered.sort((a, b) => {
      if (sort === 'oldest') {
        return Date.parse(a.published_at ?? '0') - Date.parse(b.published_at ?? '0');
      }
      if (sort === 'likes') return (b.like_count ?? 0) - (a.like_count ?? 0);
      if (sort === 'confidence_desc') {
        return (b.prediction?.confidence ?? -1) - (a.prediction?.confidence ?? -1);
      }
      if (sort === 'confidence_asc') {
        return (a.prediction?.confidence ?? 2) - (b.prediction?.confidence ?? 2);
      }
      return Date.parse(b.published_at ?? '0') - Date.parse(a.published_at ?? '0');
    });

    const offset = params?.cursor ? Number(params.cursor) || 0 : 0;
    const limit = params?.limit ?? 50;
    const items = filtered.slice(offset, offset + limit);
    const next_cursor = offset + limit < filtered.length ? String(offset + limit) : null;

    return {
      items,
      next_cursor,
      total: params?.include_total ? filtered.length : undefined,
    };
  },

  async submitFeedback(predictionId, payload, opts) {
    await guardScenario(opts, true);
    for (const comments of Object.values(COMMENTS_BY_VIDEO)) {
      const target = comments.find((c) => c.prediction?.id === predictionId);
      if (target) {
        target.feedback = {
          status: 'pending',
          suggested_label: payload.suggested_label,
        };
      }
    }
  },

  async withdrawFeedback(predictionId, opts) {
    await guardScenario(opts, true);
    for (const comments of Object.values(COMMENTS_BY_VIDEO)) {
      const target = comments.find((c) => c.prediction?.id === predictionId);
      if (target) {
        target.feedback = null;
      }
    }
  },

  async getRunSummary(runId, opts) {
    await guardScenario(opts, true);
    if (RUN_SUMMARIES[runId]) return RUN_SUMMARIES[runId]!;
    return makeSummary(512, 198, 102, 18, 10, 0.84, 21);
  },

  async getRunTrend(runId, granularity, opts) {
    await guardScenario(opts, true);
    const points =
      runId === 'run-1a'
        ? makeTrendPoints(granularity, 60, 25, 15)
        : runId === 'run-2'
          ? makeTrendPoints(granularity, 72, 19, 9)
          : makeTrendPoints(granularity, 66, 21, 13);
    const total = points.reduce((acc, p) => acc + p.scored, 0);
    return {
      run_id: runId,
      granularity,
      basis: 'comment_published_at',
      points,
      coverage: {
        with_timestamp: runId === 'run-4' ? Math.round(total * 0.68) : total,
        total: runId === 'run-4' ? Math.round(total * 1.47) : total + 12,
      },
    } satisfies TrendResponse;
  },

  async getRunTopics(runId, opts) {
    await guardScenario(opts, true);
    return TOPICS_BY_RUN[runId] ?? { status: 'not_generated', topics: [] };
  },

  async generateRunTopics(runId, opts) {
    await guardScenario(opts, true);
    const res: TopicsResponse = {
      status: 'ready',
      topics: [
        {
          id: `${runId}-top-1`,
          label: 'Viewer clarity & structure praise',
          keywords: ['clear', 'helpful', 'workflow', 'breakdown'],
          size: 142,
          share_of_scored: 0.36,
          sentiment_counts: { positive: 112, neutral: 22, negative: 8 },
          evidence_comment_ids: [1001, 1009, 1012],
        },
        {
          id: `${runId}-top-2`,
          label: 'Audio balance & pacing notes',
          keywords: ['audio', 'music', 'pacing'],
          size: 74,
          share_of_scored: 0.19,
          sentiment_counts: { positive: 18, neutral: 16, negative: 40 },
          evidence_comment_ids: [1003, 1011],
        },
      ],
    };
    TOPICS_BY_RUN[runId] = res;
    return res;
  },

  async getRunRecommendations(runId, opts) {
    await guardScenario(opts, true);
    return RECS_BY_RUN[runId] ?? { items: [] };
  },

  async getAnalyticsTrend(params: AnalyticsTrendParams, opts) {
    await guardScenario(opts, true);
    if (currentScenario === 'empty') {
      return {
        granularity: params.granularity,
        basis: 'comment_published_at',
        points: [],
        coverage: { with_timestamp: 0, total: 0 },
        per_video: [],
      };
    }

    const selectedIds =
      params.video_ids && params.video_ids.length > 0
        ? params.video_ids
        : state.videos.filter((v) => !v.archived && v.summary).map((v) => v.id);

    const points = makeTrendPoints(params.granularity, 65, 22, 13);
    const total = points.reduce((acc, p) => acc + p.scored, 0);

    const per_video = selectedIds.slice(0, 4).map((vidId, idx) => {
      const video = state.videos.find((v) => v.id === vidId);
      return {
        video_id: vidId,
        title: video?.title ?? vidId,
        points: makeTrendPoints(params.granularity, 60 + idx * 4, 24 - idx * 2, 16 - idx * 2),
      };
    });

    return {
      granularity: params.granularity,
      basis: 'comment_published_at',
      points,
      coverage: {
        with_timestamp: Math.round(total * 0.91),
        total,
      },
      per_video,
    } satisfies AnalyticsTrendResponse;
  },

  async compareRuns(runIds, opts) {
    await guardScenario(opts, true);
    const allRuns = getAllRunsFlat();
    const items: CompareItem[] = [];
    const modelVersions = new Set<string>();

    for (const runId of runIds) {
      const run = allRuns.find((r) => r.id === runId);
      if (!run) continue;
      const video = state.videos.find((v) => v.id === run.video_id);
      if (!video) continue;
      const summary = RUN_SUMMARIES[run.id] ?? video.summary ?? makeSummary(18, 8, 3);
      if (run.model_version) modelVersions.add(run.model_version);
      items.push({
        video,
        run_id: run.id,
        summary,
        trend: {
          run_id: run.id,
          granularity: 'week',
          basis: 'comment_published_at',
          points: makeTrendPoints(
            'week',
            Math.round((summary.shares.positive ?? 0.6) * 100),
            Math.round((summary.shares.neutral ?? 0.25) * 100),
            Math.round((summary.shares.negative ?? 0.15) * 100)
          ),
          coverage: { with_timestamp: summary.scored, total: summary.scored },
        },
        topics: TOPICS_BY_RUN[run.id] ?? { status: 'not_generated', topics: [] },
      });
    }

    const caveats: Caveat[] = [];
    if (modelVersions.size > 1) {
      caveats.push({
        code: 'DIFFERENT_MODEL_VERSION',
        message:
          'These analyses used different model versions, so differences may partly reflect the model.',
      });
    }
    if (items.some((i) => i.summary.scored < 30)) {
      caveats.push({
        code: 'SMALL_SAMPLE',
        message: 'One or more compared runs have fewer than 30 scored comments.',
      });
    }
    if (items.some((i) => i.video.source === 'csv_dataset')) {
      caveats.push({
        code: 'LOW_COVERAGE',
        message:
          'CSV dataset timestamps and language distribution differ from live YouTube captures.',
      });
    }

    return { items, caveats } satisfies CompareResponse;
  },

  async getRuns(params?: RunsQueryParams, opts?: RequestOptions) {
    await guardScenario(opts, true);
    if (currentScenario === 'empty') {
      return { items: [], next_cursor: null, total: 0 };
    }

    let runs = getAllRunsFlat().map((r) => advanceMockRun(r));

    if (params?.status) {
      const allowed = new Set(params.status.split(',').map((s) => s.trim()));
      runs = runs.filter((r) => allowed.has(r.status));
    }
    if (params?.video_id) {
      runs = runs.filter((r) => r.video_id === params.video_id);
    }
    if (params?.kind) {
      runs = runs.filter((r) => r.kind === params.kind);
    }
    if (params?.from) {
      const fromMs = Date.parse(params.from);
      if (!Number.isNaN(fromMs)) {
        runs = runs.filter((r) => Date.parse(r.requested_at) >= fromMs);
      }
    }
    if (params?.to) {
      const toMs = Date.parse(params.to) + 86_400_000;
      if (!Number.isNaN(toMs)) {
        runs = runs.filter((r) => Date.parse(r.requested_at) <= toMs);
      }
    }

    const offset = params?.cursor ? Number(params.cursor) || 0 : 0;
    const limit = params?.limit ?? 25;
    const items = runs.slice(offset, offset + limit);
    const next_cursor = offset + limit < runs.length ? String(offset + limit) : null;

    return {
      items,
      next_cursor,
      total: params?.include_total ? runs.length : undefined,
    };
  },

  async getRunById(runId, opts) {
    await guardScenario(opts, true);
    const found = getAllRunsFlat().find((r) => r.id === runId);
    if (!found) {
      throw new ApiRequestError({
        code: 'NOT_FOUND',
        message: 'Analysis run not found.',
        status: 404,
        requestId: 'req-demo-run-404',
      });
    }
    return { ...advanceMockRun(found) };
  },

  async getRunEvents(runId, opts) {
    await guardScenario(opts, true);
    const items = RUN_EVENTS[runId] ?? [
      {
        ts: daysAgoIso(0, 1),
        level: 'info',
        stage: 'queued',
        code: null,
        message: 'Analysis job initialized in demo transport.',
        request_id: `req-${runId}`,
      },
    ];
    return { items } satisfies RunEventsResponse;
  },

  async cancelRun(runId, opts) {
    await guardScenario(opts, true);
    const found = getAllRunsFlat().find((r) => r.id === runId);
    if (!found) {
      throw new ApiRequestError({
        code: 'NOT_FOUND',
        message: 'Run not found.',
        status: 404,
        requestId: 'req-demo-cancel-404',
      });
    }
    found.status = 'cancelled';
    found.stage = 'cancelled';
    found.finished_at = new Date().toISOString();
    RUN_EVENTS[found.id] = [
      ...(RUN_EVENTS[found.id] ?? []),
      {
        ts: found.finished_at,
        level: 'warning',
        stage: 'cancelled',
        code: null,
        message: 'Cancellation requested by user.',
        request_id: `req-cancel-${found.id}`,
      },
    ];
    return { ...found };
  },

  async retryRun(runId, opts) {
    await guardScenario(opts, true);
    const found = getAllRunsFlat().find((r) => r.id === runId);
    if (!found) {
      throw new ApiRequestError({
        code: 'NOT_FOUND',
        message: 'Run not found.',
        status: 404,
        requestId: 'req-demo-retry-404',
      });
    }
    found.status = 'queued';
    found.stage = 'queued';
    found.error_code = null;
    found.resume_after = null;
    found.finished_at = null;
    found.progress = { collected: 0, reported_total: 420, scored: 0, percent: 5 };
    activeRunPollCounts.set(found.id, 0);
    RUN_EVENTS[found.id] = [
      ...(RUN_EVENTS[found.id] ?? []),
      {
        ts: new Date().toISOString(),
        level: 'info',
        stage: 'queued',
        code: null,
        message: 'Retry requested by user.',
        request_id: `req-retry-${found.id}`,
      },
    ];
    return { ...found };
  },

  async createImport(file, destination, opts) {
    await guardScenario(opts, true);
    if (file.size > 10 * 1024 * 1024) {
      throw new ApiRequestError({
        code: 'PAYLOAD_TOO_LARGE',
        message: 'CSV file exceeds the 10 MB limit.',
        status: 413,
        requestId: 'req-demo-imp-413',
      });
    }
    const rawText = await file.text();
    const { headers, rows } = parseCsvSimple(rawText);
    if (headers.length === 0 || rows.length === 0) {
      throw new ApiRequestError({
        code: 'VALIDATION_ERROR',
        message: 'The uploaded CSV file is empty or has no data rows.',
        status: 422,
        requestId: 'req-demo-imp-empty',
      });
    }
    if (rows.length > 100_000) {
      throw new ApiRequestError({
        code: 'PAYLOAD_TOO_LARGE',
        message: 'CSV file exceeds the 100,000 row limit.',
        status: 413,
        requestId: 'req-demo-imp-rows',
      });
    }

    const findCol = (candidates: string[]) =>
      headers.find((h) => candidates.includes(h.toLowerCase())) ?? undefined;

    const suggested: Partial<ImportMapping> = {
      text: findCol(['text', 'comment', 'comment_text', 'body']) ?? headers[0],
      comment_id: findCol(['comment_id', 'id']) ?? null,
      published_at: findCol(['published_at', 'created_at', 'date', 'timestamp']) ?? null,
      like_count: findCol(['like_count', 'likes']) ?? null,
    };

    const importId = `imp-${Date.now()}`;
    importSessions.set(importId, {
      id: importId,
      destination,
      detected_columns: headers,
      rows,
      mapping: {
        text: suggested.text ?? headers[0]!,
        comment_id: suggested.comment_id ?? null,
        published_at: suggested.published_at ?? null,
        like_count: suggested.like_count ?? null,
      },
    });

    return {
      id: importId,
      detected_columns: headers,
      suggested_mapping: suggested,
      preview_rows: rows.slice(0, 5),
      row_count: rows.length,
      errors_preview: [],
    } satisfies ImportInitResponse;
  },

  async updateImportMapping(importId, mapping, opts) {
    await guardScenario(opts, true);
    const session = importSessions.get(importId);
    if (!session) {
      throw new ApiRequestError({
        code: 'NOT_FOUND',
        message: 'Import session expired or not found.',
        status: 404,
        requestId: 'req-demo-imp-404',
      });
    }
    session.mapping = mapping;

    const errors: ImportMappingResponse['errors'] = [];
    const seenKeys = new Set<string>();
    let valid_rows = 0;
    let invalid_rows = 0;
    let duplicate_rows = 0;

    session.rows.forEach((row, idx) => {
      const rowNum = idx + 2;
      const textVal = (row[mapping.text] ?? '').trim();
      if (!textVal) {
        invalid_rows += 1;
        if (errors.length < 20) {
          errors.push({
            row_number: rowNum,
            code: 'EMPTY_TEXT',
            message: `Missing text in column "${mapping.text}".`,
          });
        }
        return;
      }
      const dedupeKey = mapping.comment_id
        ? (row[mapping.comment_id] ?? '').trim() || textVal
        : `${textVal}|${mapping.published_at ? row[mapping.published_at] ?? '' : ''}`;
      if (seenKeys.has(dedupeKey)) {
        duplicate_rows += 1;
        return;
      }
      seenKeys.add(dedupeKey);
      valid_rows += 1;
    });

    const warnings: string[] = [];
    if (!mapping.published_at) {
      warnings.push(
        'No timestamp column mapped: time-series trend coverage will be unavailable for imported rows.'
      );
    }

    return {
      valid_rows,
      invalid_rows,
      duplicate_rows,
      errors,
      warnings,
    };
  },

  async commitImport(importId, opts) {
    await guardScenario(opts, true);
    if (opts?.idempotencyKey && idempotencyResults.has(opts.idempotencyKey)) {
      return idempotencyResults.get(opts.idempotencyKey) as RunBrief;
    }
    const session = importSessions.get(importId);
    if (!session) {
      throw new ApiRequestError({
        code: 'NOT_FOUND',
        message: 'Import session not found.',
        status: 404,
        requestId: 'req-demo-commit-404',
      });
    }
    const nowIso = new Date().toISOString();
    let targetVideo = session.destination.videoId
      ? state.videos.find((v) => v.id === session.destination.videoId)
      : undefined;

    if (!targetVideo) {
      const newVidId = `vid-csv-${Date.now()}`;
      targetVideo = {
        id: newVidId,
        source: 'csv_dataset',
        youtube_video_id: null,
        url: null,
        title: session.destination.title?.trim() || `Imported CSV Dataset (${session.rows.length} rows)`,
        channel_title: 'CSV dataset import',
        thumbnail_url: null,
        published_at: null,
        comments_collected: session.rows.length,
        archived: false,
        added_at: nowIso,
        latest_run: null,
        summary: null,
      };
      state.videos.unshift(targetVideo);
    }

    const run: RunBrief = {
      id: `run-imp-${Date.now()}`,
      video_id: targetVideo.id,
      status: 'queued',
      stage: 'queued',
      kind: 'import',
      progress: {
        collected: session.rows.length,
        reported_total: session.rows.length,
        scored: 0,
        percent: 10,
      },
      model_version: activeModelObj().version,
      requested_at: nowIso,
      started_at: nowIso,
      finished_at: null,
      error_code: null,
      resume_after: null,
    };
    targetVideo.latest_run = run;
    state.runsByVideo[targetVideo.id] = [run, ...(state.runsByVideo[targetVideo.id] ?? [])];
    if (opts?.idempotencyKey) {
      idempotencyResults.set(opts.idempotencyKey, run);
    }
    return run;
  },

  async predictSingle(text, opts) {
    await guardScenario(opts, true);
    if (currentScenario === 'no_model') {
      throw new ApiRequestError({
        code: 'MODEL_UNAVAILABLE',
        message: 'The analysis service is not available. Try again shortly.',
        status: 503,
        requestId: 'req-demo-pred-503',
      });
    }
    if (text.length > 5000) {
      throw new ApiRequestError({
        code: 'VALIDATION_ERROR',
        message: 'Input text must be at most 5,000 characters.',
        status: 422,
        requestId: 'req-demo-pred-422',
      });
    }
    return {
      prediction: deterministicDemoPredict(text),
      model_version: activeModelObj().version,
      illustrative_demo: true,
    } satisfies PredictSingleResponse;
  },

  async predictBatch(texts, opts) {
    await guardScenario(opts, true);
    if (currentScenario === 'no_model') {
      throw new ApiRequestError({
        code: 'MODEL_UNAVAILABLE',
        message: 'The analysis service is not available. Try again shortly.',
        status: 503,
        requestId: 'req-demo-batch-503',
      });
    }
    if (texts.length > 100) {
      throw new ApiRequestError({
        code: 'VALIDATION_ERROR',
        message: 'Synchronous batch limit is 100 comments.',
        status: 422,
        requestId: 'req-demo-batch-422',
      });
    }
    return {
      items: texts.map((t) => deterministicDemoPredict(t)),
      model_version: activeModelObj().version,
      illustrative_demo: true,
    } satisfies PredictBatchResponse;
  },

  async createPredictJob(texts, opts) {
    await guardScenario(opts, true);
    const id = `pjob-${Date.now()}`;
    predictJobs.set(id, { texts, createdAt: Date.now() });
    return {
      id,
      status: 'queued',
      total: texts.length,
      scored: 0,
      model_version: activeModelObj().version,
    } satisfies PredictJobResponse;
  },

  async getPredictJob(jobId, opts) {
    const start = Number(opts?.cursor ?? 0);
    await guardScenario(opts, true);
    const job = predictJobs.get(jobId);
    if (!job) {
      throw new ApiRequestError({
        code: 'NOT_FOUND',
        message: 'Prediction job not found.',
        status: 404,
        requestId: 'req-demo-pjob-404',
      });
    }
    return {
      id: jobId,
      status: 'completed',
      total: job.texts.length,
      scored: job.texts.filter(text => deterministicDemoPredict(text).status === 'scored').length,
      model_version: activeModelObj().version,
      items: {
        items: job.texts.slice(start, start + 50).map((text, index) => ({
          index: start + index,
          text,
          ...deterministicDemoPredict(text),
        })),
        next_cursor: start + 50 < job.texts.length ? String(start + 50) : null,
        total: job.texts.length,
      },
    };
  },

  async createReport(payload: CreateReportRequest, opts) {
    await guardScenario(opts, true);
    if (opts?.idempotencyKey && idempotencyResults.has(opts.idempotencyKey)) {
      return idempotencyResults.get(opts.idempotencyKey) as Report;
    }
    const id = `rep-${Date.now()}`;
    const report: Report = {
      id,
      kind: payload.kind,
      status: 'queued',
      created_at: new Date().toISOString(),
      expires_at: null,
      size_bytes: null,
      row_limit: 100_000,
      truncated: false,
      error_code: null,
      source_label:
        payload.kind === 'pdf_comparison'
          ? `Comparison (${payload.run_ids.length} runs)`
          : state.videos.find((v) => v.latest_run?.id === payload.run_ids[0])?.title ??
            payload.run_ids[0],
      run_ids: payload.run_ids,
      filters: payload.filters,
    };
    reportsStore.unshift(report);
    if (opts?.idempotencyKey) {
      idempotencyResults.set(opts.idempotencyKey, report);
    }
    return { ...report };
  },

  async getReports(kind, opts) {
    await guardScenario(opts, true);
    if (currentScenario === 'empty') {
      return { items: [], next_cursor: null, total: 0 };
    }
    // Advance queued/generating demo reports naturally
    reportsStore = reportsStore.map((r) => {
      if (r.status === 'queued') return { ...r, status: 'generating' };
      if (r.status === 'generating') {
        return {
          ...r,
          status: 'ready',
          size_bytes: r.kind.startsWith('pdf') ? 265_400 : 182_900,
          expires_at: hoursFromNowIso(48),
        };
      }
      return r;
    });
    const items = kind ? reportsStore.filter((r) => r.kind === kind) : reportsStore;
    return { items: [...items], next_cursor: null, total: items.length };
  },

  async getReportById(id, opts) {
    await guardScenario(opts, true);
    const idx = reportsStore.findIndex((r) => r.id === id);
    if (idx === -1) {
      throw new ApiRequestError({
        code: 'NOT_FOUND',
        message: 'Report not found.',
        status: 404,
        requestId: 'req-demo-rep-404',
      });
    }
    const r = reportsStore[idx]!;
    if (r.status === 'queued') {
      reportsStore[idx] = { ...r, status: 'generating' };
    } else if (r.status === 'generating') {
      reportsStore[idx] = {
        ...r,
        status: 'ready',
        size_bytes: r.kind.startsWith('pdf') ? 265_400 : 182_900,
        expires_at: hoursFromNowIso(48),
      };
    }
    return { ...reportsStore[idx]! };
  },

  async getReportDownload(id, opts) {
    await guardScenario(opts, true);
    const r = reportsStore.find((rep) => rep.id === id);
    if (!r || r.status !== 'ready') {
      throw new ApiRequestError({
        code: 'CONFLICT',
        message: 'Report is expired or not ready for download.',
        status: 409,
        requestId: 'req-demo-repdl-409',
      });
    }
    // Build a labeled demo fixture export blob URL (in mock mode only)
    const demoCsvContent =
      'DEMO_NOTICE,Notice: Demo data — not real analysis results\nreport_id,kind,source,model_version\n' +
      `${r.id},${r.kind},"${(r.source_label ?? 'Demo').replace(/"/g, '""')}",${activeModelObj().version}\n`;
    const blob = new Blob([demoCsvContent], {
      type: r.kind.startsWith('pdf') ? 'text/plain;charset=utf-8' : 'text/csv;charset=utf-8',
    });
    const url = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : `#demo-report-${r.id}`;
    return {
      url,
      expires_at: r.expires_at ?? hoursFromNowIso(48),
    } satisfies ReportDownloadResponse;
  },

  async getAdminOverview(opts) {
    await guardScenario(opts, true);
    if (activeDemoUser().role !== 'admin') {
      throw new ApiRequestError({
        code: 'FORBIDDEN',
        message: 'Admin privileges are required to view system monitoring.',
        status: 403,
        requestId: 'req-demo-admin-403',
      });
    }
    return {
      queues: [
        { name: 'collection', depth: 2, oldest_age_seconds: 145 },
        { name: 'inference', depth: 4, oldest_age_seconds: 62 },
        { name: 'reports', depth: 1, oldest_age_seconds: 18 },
      ],
      runs_by_status: {
        queued: 1,
        analyzing: 1,
        completed: 5,
        completed_with_warnings: 1,
        paused_quota: 1,
        failed: 1,
      },
      failures_24h: {
        total: 2,
        top_error_codes: [
          { code: 'YOUTUBE_COMMENTS_DISABLED', count: 1 },
          { code: 'YOUTUBE_QUOTA_EXHAUSTED', count: 1 },
        ],
      },
      youtube_quota: {
        used_today: 8_420,
        daily_limit: 10_000,
        resets_at: new Date(Date.now() + 7 * 3_600_000).toISOString(),
      },
      inference_latency_ms: {
        p50: 48,
        p95: 132,
      },
      inference_ready: currentScenario !== 'no_model',
    } satisfies AdminOverview;
  },

  async getAdminRuns(params, opts) {
    await guardScenario(opts, true);
    if (activeDemoUser().role !== 'admin') {
      throw new ApiRequestError({
        code: 'FORBIDDEN',
        message: 'Admin access required.',
        status: 403,
        requestId: 'req-demo-admin-runs-403',
      });
    }
    const runsPage = await mockTransport.getRuns(params, opts);
    const items: AdminRunItem[] = runsPage.items.map((run) => {
      const video = state.videos.find((v) => v.id === run.video_id);
      return {
        ...run,
        video_title: video?.title ?? run.video_id,
        user_email: 'maya@creatorstudio.demo',
      };
    });
    return {
      items,
      next_cursor: runsPage.next_cursor,
      total: runsPage.total,
    };
  },

  async requeueAdminRun(runId, opts) {
    await guardScenario(opts, true);
    if (activeDemoUser().role !== 'admin') {
      throw new ApiRequestError({
        code: 'FORBIDDEN',
        message: 'Admin access required.',
        status: 403,
        requestId: 'req-demo-admin-req-403',
      });
    }
    const retried = await mockTransport.retryRun(runId, opts);
    const video = state.videos.find((v) => v.id === retried.video_id);
    return {
      ...retried,
      video_title: video?.title ?? retried.video_id,
      user_email: 'maya@creatorstudio.demo',
    };
  },

  async getAdminUsers(params, opts) {
    await guardScenario(opts, true);
    if (activeDemoUser().role !== 'admin') {
      throw new ApiRequestError({
        code: 'FORBIDDEN',
        message: 'Admin access required.',
        status: 403,
        requestId: 'req-demo-admin-users-403',
      });
    }
    let items = [...adminUsersStore];
    if (params?.q?.trim()) {
      const q = params.q.trim().toLowerCase();
      items = items.filter(
        (u) => u.email.toLowerCase().includes(q) || u.display_name.toLowerCase().includes(q)
      );
    }
    return { items, next_cursor: null, total: items.length };
  },

  async updateAdminUser(userId, payload, opts) {
    await guardScenario(opts, true);
    if (activeDemoUser().role !== 'admin') {
      throw new ApiRequestError({
        code: 'FORBIDDEN',
        message: 'Admin access required.',
        status: 403,
        requestId: 'req-demo-admin-uupd-403',
      });
    }
    if (userId === activeDemoUser().id && payload.status === 'disabled') {
      throw new ApiRequestError({
        code: 'VALIDATION_ERROR',
        message: 'Administrators cannot disable their own account.',
        status: 422,
        requestId: 'req-demo-self-disable-422',
      });
    }
    const idx = adminUsersStore.findIndex((u) => u.id === userId);
    if (idx === -1) {
      throw new ApiRequestError({
        code: 'NOT_FOUND',
        message: 'User not found.',
        status: 404,
        requestId: 'req-demo-admin-u404',
      });
    }
    adminUsersStore[idx] = { ...adminUsersStore[idx]!, ...payload };
    return { ...adminUsersStore[idx]! };
  },

  async getAdminFeedback(params, opts) {
    await guardScenario(opts, true);
    if (activeDemoUser().role !== 'admin') {
      throw new ApiRequestError({
        code: 'FORBIDDEN',
        message: 'Admin access required.',
        status: 403,
        requestId: 'req-demo-admin-fb-403',
      });
    }
    let items = [...adminFeedbackStore];
    if (params?.status && params.status !== 'all') {
      items = items.filter((f) => f.status === params.status);
    }
    return { items, next_cursor: null, total: items.length };
  },

  async reviewAdminFeedback(feedbackId, status, opts) {
    await guardScenario(opts, true);
    if (activeDemoUser().role !== 'admin') {
      throw new ApiRequestError({
        code: 'FORBIDDEN',
        message: 'Admin access required.',
        status: 403,
        requestId: 'req-demo-admin-fbrev-403',
      });
    }
    const idx = adminFeedbackStore.findIndex((f) => f.id === feedbackId);
    if (idx === -1) {
      throw new ApiRequestError({
        code: 'NOT_FOUND',
        message: 'Feedback item not found.',
        status: 404,
        requestId: 'req-demo-fb-404',
      });
    }
    adminFeedbackStore[idx] = { ...adminFeedbackStore[idx]!, status };
    return { ...adminFeedbackStore[idx]! };
  },

  async getAdminModels(opts) {
    await guardScenario(opts, true);
    if (activeDemoUser().role !== 'admin') {
      throw new ApiRequestError({
        code: 'FORBIDDEN',
        message: 'Admin access required.',
        status: 403,
        requestId: 'req-demo-admin-mod-403',
      });
    }
    return {
      items: adminModelsStore.map((m) => ({ ...m })),
      next_cursor: null,
      total: adminModelsStore.length,
    };
  },

  async activateAdminModel(modelId, overrideReason, opts) {
    await guardScenario(opts, true);
    if (activeDemoUser().role !== 'admin') {
      throw new ApiRequestError({
        code: 'FORBIDDEN',
        message: 'Admin access required.',
        status: 403,
        requestId: 'req-demo-admin-act-403',
      });
    }
    const target = adminModelsStore.find((m) => m.id === modelId);
    if (!target) {
      throw new ApiRequestError({
        code: 'NOT_FOUND',
        message: 'Model version not found.',
        status: 404,
        requestId: 'req-demo-mod-404',
      });
    }

    if (!target.target_verified) {
      if (!target.override_allowed) {
        return {
          activated: false,
          model: { ...target },
          override_allowed: false,
          gate_message:
            target.gate_message ??
            'Evaluation gate failed and override is not permitted for this model.',
        } satisfies ActivateModelResponse;
      }
      if (!overrideReason || overrideReason.trim().length < 20) {
        return {
          activated: false,
          model: { ...target },
          override_allowed: true,
          gate_message:
            target.gate_message ??
            'Evaluation gate did not pass 85%. Provide a written audit reason (20+ characters) to override.',
        };
      }
    }

    const nowIso = new Date().toISOString();
    adminModelsStore = adminModelsStore.map((m) => {
      if (m.id === modelId) {
        return { ...m, status: 'active', activated_at: nowIso };
      }
      if (m.status === 'active') {
        return { ...m, status: 'retired' };
      }
      return m;
    });

    const updated = adminModelsStore.find((m) => m.id === modelId)!;
    return {
      activated: true,
      model: { ...updated },
    };
  },
};
