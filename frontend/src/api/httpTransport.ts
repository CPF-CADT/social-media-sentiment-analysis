import { API_BASE_URL } from './mode';
import {
  clearAuthSession,
  getAccessToken,
  setAuthSession,
  setServerDemoMode,
} from './authStore';
import type { AuthResponse } from './auth-types';
import type { ApiTransport, RequestOptions } from './transport';
import { ApiRequestError } from './transport';

let singleFlightRefresh: Promise<AuthResponse | null> | null = null;

function buildUrl(path: string, query?: Record<string, string | number | boolean | string[] | number[] | undefined | null>): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const base = API_BASE_URL;
  const fullPath = `${base}${normalizedPath}`;

  if (!query) return fullPath;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      if (value.length === 0) continue;
      if (key === 'ids' || key === 'run_ids' || key === 'video_ids') {
        params.set(key, value.join(','));
      } else {
        for (const item of value) {
          params.append(key, String(item));
        }
      }
    } else {
      params.set(key, String(value));
    }
  }
  const qs = params.toString();
  return qs ? `${fullPath}?${qs}` : fullPath;
}

function parseRetryAfter(headerValue: string | null): number | null {
  if (!headerValue) return null;
  const numeric = Number(headerValue);
  if (!Number.isNaN(numeric) && numeric >= 0) {
    return Math.ceil(numeric);
  }
  const dateMs = Date.parse(headerValue);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, Math.ceil((dateMs - Date.now()) / 1000));
  }
  return null;
}

async function performRefresh(): Promise<AuthResponse | null> {
  if (!singleFlightRefresh) {
    singleFlightRefresh = (async () => {
      try {
        const res = await fetch(buildUrl('/auth/refresh'), {
          method: 'POST',
          signal: AbortSignal.timeout(15000),
          credentials: 'include',
          headers: { Accept: 'application/json', 'X-CSRF': '1' },
        });
        const dataMode = res.headers.get('X-Data-Mode');
        if (dataMode === 'demo') setServerDemoMode(true);
        if (!res.ok) {
          return null;
        }
        const data = (await res.json()) as AuthResponse;
        setAuthSession(data.user, data.access_token);
        return data;
      } catch {
        return null;
      } finally {
        singleFlightRefresh = null;
      }
    })();
  }
  return singleFlightRefresh;
}

async function requestJson<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    isMultipart?: boolean;
    query?: Record<string, string | number | boolean | string[] | number[] | undefined | null>;
    isAuthEndpoint?: boolean;
    skipRefreshRetry?: boolean;
    reqOpts?: RequestOptions;
  } = {}
): Promise<T> {
  const {
    method = 'GET',
    body,
    isMultipart = false,
    query,
    isAuthEndpoint = false,
    skipRefreshRetry = false,
    reqOpts,
  } = options;

  const url = buildUrl(path, query);
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (path === '/auth/refresh' || path === '/auth/logout') headers['X-CSRF'] = '1';

  if (body !== undefined && !isMultipart) {
    headers['Content-Type'] = 'application/json';
  }
  if (reqOpts?.idempotencyKey) {
    headers['Idempotency-Key'] = reqOpts.idempotencyKey;
  }

  const token = getAccessToken();
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  let response: Response;
  try {
    const timeout = AbortSignal.timeout(path.startsWith('/health') ? 15000 : 135000);
    response = await fetch(url, {
      method,
      headers,
      body: isMultipart
        ? (body as FormData)
        : body !== undefined
          ? JSON.stringify(body)
          : undefined,
      credentials: isAuthEndpoint ? 'include' : 'same-origin',
      signal: reqOpts?.signal ? AbortSignal.any([reqOpts.signal, timeout]) : timeout,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw error;
    }
    if (error instanceof DOMException && error.name === 'TimeoutError') {
      throw new ApiRequestError({ code: 'TIMEOUT', message: 'Request timed out. Check History before resubmitting.', status: 0 });
    }
    throw new ApiRequestError({
      code: 'NETWORK_ERROR',
      message: 'Cannot reach the server. Check your connection or backend availability.',
      status: 0,
    });
  }

  const dataModeHeader = response.headers.get('X-Data-Mode');
  if (dataModeHeader === 'demo') {
    setServerDemoMode(true);
  }

  const headerRequestId = response.headers.get('X-Request-ID');
  const retryAfterSeconds = parseRetryAfter(response.headers.get('Retry-After'));

  let payload: unknown = null;
  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.includes('application/json')) {
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
  }

  if (response.status === 401 && !skipRefreshRetry && !isAuthEndpoint) {
    const refreshed = getAccessToken() && token !== getAccessToken() ? true : await performRefresh();
    if (refreshed) {
      return requestJson<T>(path, { ...options, skipRefreshRetry: true });
    }
    clearAuthSession();
    if (typeof window !== 'undefined') {
      const currentHash = window.location.hash.replace(/^#/, '') || '/';
      if (!currentHash.startsWith('/login') && !currentHash.startsWith('/register')) {
        window.location.hash = `#/login?next=${encodeURIComponent(currentHash)}`;
      }
    }
  }

  if (!response.ok) {
    const errObj =
      payload && typeof payload === 'object' && 'error' in payload
        ? (payload as {
            error?: {
              code?: string;
              message?: string;
              details?: Record<string, unknown>;
              request_id?: string;
            };
          }).error
        : undefined;

    const legacyDetail =
      payload && typeof payload === 'object' && 'detail' in payload && typeof (payload as { detail?: unknown }).detail === 'string'
        ? (payload as { detail: string }).detail
        : undefined;

    const code =
      errObj?.code ??
      (response.status === 401
        ? 'UNAUTHENTICATED'
        : response.status === 403
          ? 'FORBIDDEN'
          : response.status === 404
            ? 'NOT_FOUND'
            : response.status === 429
              ? 'RATE_LIMITED'
              : response.status === 503
                ? 'SERVICE_UNAVAILABLE'
                : 'HTTP_ERROR');

    throw new ApiRequestError({
      code,
      message: errObj?.message ?? legacyDetail ?? `Request failed with status ${response.status}.`,
      status: response.status,
      requestId: errObj?.request_id ?? headerRequestId,
      details: errObj?.details,
      retryAfterSeconds,
    });
  }

  if (response.status !== 204 && payload === null) {
    throw new ApiRequestError({ code: 'INVALID_RESPONSE', status: response.status,
      message: 'Expected JSON from the API. Check the API proxy configuration.', requestId: headerRequestId });
  }
  return payload as T;
}

export const httpTransport: ApiTransport = {
  getHealth: (opts) => requestJson('/health', { reqOpts: opts }),
  getReadiness: (opts) => requestJson('/health/ready', { reqOpts: opts }),
  getModel: (opts) => requestJson('/model', { reqOpts: opts }),

  register: async (payload, opts) => {
    const res = await requestJson<AuthResponse>('/auth/register', {
      method: 'POST',
      body: payload,
      isAuthEndpoint: true,
      skipRefreshRetry: true,
      reqOpts: opts,
    });
    setAuthSession(res.user, res.access_token);
    return res;
  },
  login: async (payload, opts) => {
    const res = await requestJson<AuthResponse>('/auth/login', {
      method: 'POST',
      body: payload,
      isAuthEndpoint: true,
      skipRefreshRetry: true,
      reqOpts: opts,
    });
    setAuthSession(res.user, res.access_token);
    return res;
  },
  refresh: async (opts) => {
    const res = await requestJson<AuthResponse>('/auth/refresh', {
      method: 'POST',
      isAuthEndpoint: true,
      skipRefreshRetry: true,
      reqOpts: opts,
    });
    setAuthSession(res.user, res.access_token);
    return res;
  },
  logout: async (opts) => {
    try {
      await requestJson<void>('/auth/logout', {
        method: 'POST',
        isAuthEndpoint: true,
        skipRefreshRetry: true,
        reqOpts: opts,
      });
    } catch (error) {
      if (!(error instanceof ApiRequestError && error.status === 401)) throw error;
    }
    clearAuthSession();
  },
  getMe: (opts) => requestJson('/me', { reqOpts: opts }),
  updateMe: (payload, opts) => requestJson('/me', { method: 'PATCH', body: payload, reqOpts: opts }),
  deleteMe: (email, opts) => requestJson('/me', { method: 'DELETE', body: { email }, reqOpts: opts }),

  getSettings: (opts) => requestJson('/me/settings', { reqOpts: opts }),
  updateSettings: (payload, opts) =>
    requestJson('/me/settings', { method: 'PATCH', body: payload, reqOpts: opts }),

  getDashboard: (range, opts) =>
    requestJson('/dashboard', { query: { range }, reqOpts: opts }),

  validateVideos: (urls, opts) =>
    requestJson('/videos/validate', { method: 'POST', body: { urls }, reqOpts: opts }),
  addVideos: (urls, analyze, opts) =>
    requestJson('/videos', { method: 'POST', body: { urls, analyze }, reqOpts: opts }),
  getVideos: (params, opts) =>
    requestJson('/videos', {
      query: {
        q: params?.q,
        status: params?.status,
        sort: params?.sort,
        archived: params?.archived,
        limit: params?.limit,
        cursor: params?.cursor,
        include_total: params?.include_total,
      },
      reqOpts: opts,
    }),
  getVideoById: (id, opts) =>
    requestJson(`/videos/${encodeURIComponent(id)}`, { reqOpts: opts }),
  archiveVideo: (id, opts) =>
    requestJson(`/videos/${encodeURIComponent(id)}`, { method: 'DELETE', reqOpts: opts }),
  restoreVideo: (id, opts) =>
    requestJson(`/videos/${encodeURIComponent(id)}/restore`, { method: 'POST', reqOpts: opts }),
  createVideoRun: (id, mode, opts) =>
    requestJson(`/videos/${encodeURIComponent(id)}/runs`, {
      method: 'POST',
      body: { mode },
      reqOpts: opts,
    }),

  getVideoComments: (videoId, params, opts) =>
    requestJson(`/videos/${encodeURIComponent(videoId)}/comments`, {
      query: {
        run_id: params?.run_id,
        sentiment: params?.sentiment,
        min_confidence: params?.min_confidence,
        max_confidence: params?.max_confidence,
        q: params?.q,
        published_from: params?.published_from,
        published_to: params?.published_to,
        min_likes: params?.min_likes,
        is_reply: params?.is_reply,
        language: params?.language,
        has_feedback: params?.has_feedback,
        status: params?.status,
        sort: params?.sort,
        limit: params?.limit,
        cursor: params?.cursor,
        include_total: params?.include_total,
        ids: params?.ids,
      },
      reqOpts: opts,
    }),
  submitFeedback: (predictionId, payload, opts) =>
    requestJson(`/predictions/${predictionId}/feedback`, {
      method: 'POST',
      body: payload,
      reqOpts: opts,
    }),
  withdrawFeedback: (predictionId, opts) =>
    requestJson(`/predictions/${predictionId}/feedback`, {
      method: 'DELETE',
      reqOpts: opts,
    }),

  getRunSummary: (runId, opts) =>
    requestJson(`/runs/${encodeURIComponent(runId)}/summary`, { reqOpts: opts }),
  getRunTrend: (runId, granularity, opts) =>
    requestJson(`/runs/${encodeURIComponent(runId)}/trend`, {
      query: { granularity },
      reqOpts: opts,
    }),
  getRunTopics: (runId, opts) =>
    requestJson(`/runs/${encodeURIComponent(runId)}/topics`, { reqOpts: opts }),
  generateRunTopics: (runId, opts) =>
    requestJson(`/runs/${encodeURIComponent(runId)}/topics`, { method: 'POST', reqOpts: opts }),
  getRunRecommendations: (runId, opts) =>
    requestJson(`/runs/${encodeURIComponent(runId)}/recommendations`, { reqOpts: opts }),

  getAnalyticsTrend: (params, opts) =>
    requestJson('/analytics/trend', {
      query: {
        from: params.from,
        to: params.to,
        granularity: params.granularity,
        video_ids: params.video_ids,
      },
      reqOpts: opts,
    }),
  compareRuns: (runIds, opts) =>
    requestJson('/compare', { query: { run_ids: runIds }, reqOpts: opts }),

  getRuns: (params, opts) =>
    requestJson('/runs', {
      query: {
        status: params?.status,
        video_id: params?.video_id,
        kind: params?.kind,
        from: params?.from,
        to: params?.to,
        limit: params?.limit,
        cursor: params?.cursor,
        include_total: params?.include_total,
      },
      reqOpts: opts,
    }),
  getRunById: (runId, opts) =>
    requestJson(`/runs/${encodeURIComponent(runId)}`, { reqOpts: opts }),
  getRunEvents: (runId, opts) =>
    requestJson(`/runs/${encodeURIComponent(runId)}/events`, { reqOpts: opts }),
  cancelRun: (runId, opts) =>
    requestJson(`/runs/${encodeURIComponent(runId)}/cancel`, { method: 'POST', reqOpts: opts }),
  retryRun: (runId, opts) =>
    requestJson(`/runs/${encodeURIComponent(runId)}/retry`, { method: 'POST', reqOpts: opts }),

  createImport: (file, destination, opts) => {
    const formData = new FormData();
    formData.append('file', file);
    if (destination.videoId) formData.append('video_id', destination.videoId);
    if (destination.title) formData.append('title', destination.title);
    return requestJson('/imports', {
      method: 'POST',
      body: formData,
      isMultipart: true,
      reqOpts: opts,
    });
  },
  updateImportMapping: (importId, mapping, opts) =>
    requestJson(`/imports/${encodeURIComponent(importId)}/mapping`, {
      method: 'PATCH',
      body: mapping,
      reqOpts: opts,
    }),
  commitImport: (importId, opts) =>
    requestJson(`/imports/${encodeURIComponent(importId)}/commit`, {
      method: 'POST',
      reqOpts: opts,
    }),

  predictSingle: (text, opts) =>
    requestJson('/predict', { method: 'POST', body: { text }, reqOpts: opts }),
  predictBatch: (texts, opts) =>
    requestJson('/predict/batch', { method: 'POST', body: { texts }, reqOpts: opts }),
  createPredictJob: (texts, opts) =>
    requestJson('/predict/jobs', { method: 'POST', body: { texts }, reqOpts: opts }),
  getPredictJob: (jobId, opts) =>
    requestJson(`/predict/jobs/${encodeURIComponent(jobId)}`, { query: { cursor: opts?.cursor }, reqOpts: opts }),

  createReport: (payload, opts) =>
    requestJson('/reports', { method: 'POST', body: payload, reqOpts: opts }),
  getReports: (kind, opts, cursor) =>
    requestJson('/reports', { query: { kind, cursor }, reqOpts: opts }),
  getReportById: (id, opts) =>
    requestJson(`/reports/${encodeURIComponent(id)}`, { reqOpts: opts }),
  getReportDownload: (id, opts) =>
    requestJson(`/reports/${encodeURIComponent(id)}/download`, { reqOpts: opts }),

  getAdminOverview: (opts) => requestJson('/admin/overview', { reqOpts: opts }),
  getAdminRuns: (params, opts) =>
    requestJson('/admin/runs', {
      query: {
        status: params?.status,
        video_id: params?.video_id,
        kind: params?.kind,
        limit: params?.limit,
        cursor: params?.cursor,
        include_total: params?.include_total,
      },
      reqOpts: opts,
    }),
  requeueAdminRun: (runId, opts) =>
    requestJson(`/admin/runs/${encodeURIComponent(runId)}/requeue`, {
      method: 'POST',
      reqOpts: opts,
    }),
  getAdminUsers: (params, opts) =>
    requestJson('/admin/users', {
      query: { q: params?.q, cursor: params?.cursor, limit: params?.limit },
      reqOpts: opts,
    }),
  updateAdminUser: (userId, payload, opts) =>
    requestJson(`/admin/users/${encodeURIComponent(userId)}`, {
      method: 'PATCH',
      body: payload,
      reqOpts: opts,
    }),
  getAdminFeedback: (params, opts) =>
    requestJson('/admin/feedback', {
      query: { status: params?.status, cursor: params?.cursor, limit: params?.limit },
      reqOpts: opts,
    }),
  reviewAdminFeedback: (feedbackId, status, opts) =>
    requestJson(`/admin/feedback/${feedbackId}`, {
      method: 'PATCH',
      body: { status },
      reqOpts: opts,
    }),
  getAdminModels: (opts) => requestJson('/admin/models', { reqOpts: opts }),
  activateAdminModel: (modelId, overrideReason, opts) =>
    requestJson(`/admin/models/${encodeURIComponent(modelId)}/activate`, {
      method: 'POST',
      body: overrideReason ? { override_reason: overrideReason } : {},
      reqOpts: opts,
    }),
};
