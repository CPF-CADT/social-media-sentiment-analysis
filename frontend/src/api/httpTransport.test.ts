import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import {
  clearAuthSession,
  getAccessToken,
  isServerDemoMode,
  setAuthSession,
  setServerDemoMode,
} from './authStore';
import { httpTransport } from './httpTransport';
import { ApiRequestError } from './transport';

const server = setupServer();

beforeAll(() => server.listen());
afterEach(() => {
  server.resetHandlers();
  clearAuthSession({ broadcast: false });
  setServerDemoMode(false);
});
afterAll(() => server.close());

describe('httpTransport (/api/v1 client)', () => {
  it('propagates ApiRequestError with code, request_id, Retry-After, and X-Data-Mode demo detection', async () => {
    server.use(
      http.get('/api/v1/health', () =>
        HttpResponse.json(
          {
            error: {
              code: 'RATE_LIMITED',
              message: 'Slow down',
              request_id: 'req-rate-123',
            },
          },
          {
            status: 429,
            headers: {
              'Retry-After': '45',
              'X-Data-Mode': 'demo',
            },
          }
        )
      )
    );

    let caught: unknown;
    try {
      await httpTransport.getHealth();
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ApiRequestError);
    const apiErr = caught as ApiRequestError;
    expect(apiErr.status).toBe(429);
    expect(apiErr.code).toBe('RATE_LIMITED');
    expect(apiErr.requestId).toBe('req-rate-123');
    expect(apiErr.retryAfterSeconds).toBe(45);
    expect(isServerDemoMode()).toBe(true);
  });

  it('performs a single-flight refresh across parallel 401 requests and retries once', async () => {
    setAuthSession(
      {
        id: 'u1',
        email: 'user@example.com',
        display_name: 'Maya',
        role: 'user',
        onboarding_completed: true,
      },
      'expired-token'
    );

    let refreshCount = 0;
    server.use(
      http.post('/api/v1/auth/refresh', ({ request }) => {
        expect(request.headers.get('X-CSRF')).toBe('1');
        refreshCount += 1;
        return HttpResponse.json({
          user: {
            id: 'u1',
            email: 'user@example.com',
            display_name: 'Maya',
            role: 'user',
            onboarding_completed: true,
          },
          access_token: 'fresh-token-abc',
        });
      }),
      http.get('/api/v1/me', ({ request }) => {
        if (request.headers.get('Authorization') !== 'Bearer fresh-token-abc') {
          return HttpResponse.json(
            { error: { code: 'UNAUTHENTICATED', message: 'Expired', request_id: 'req-401-a' } },
            { status: 401 }
          );
        }
        return HttpResponse.json({
          id: 'u1',
          email: 'user@example.com',
          display_name: 'Maya',
          role: 'user',
          onboarding_completed: true,
        });
      }),
      http.get('/api/v1/me/settings', ({ request }) => {
        if (request.headers.get('Authorization') !== 'Bearer fresh-token-abc') {
          return HttpResponse.json(
            { error: { code: 'UNAUTHENTICATED', message: 'Expired', request_id: 'req-401-b' } },
            { status: 401 }
          );
        }
        return HttpResponse.json({
          include_neutral: true,
          default_date_range: '30d',
          confidence_threshold: 0.65,
          exclude_repeated_text: false,
          timezone: 'UTC',
        });
      })
    );

    const [me, settings] = await Promise.all([httpTransport.getMe(), httpTransport.getSettings()]);

    expect(refreshCount).toBe(1);
    expect(me.email).toBe('user@example.com');
    expect(settings.default_date_range).toBe('30d');
    expect(getAccessToken()).toBe('fresh-token-abc');
  });

  it('never writes access tokens to localStorage, sessionStorage, or document.cookie', async () => {
    const lsSpy = vi.spyOn(Storage.prototype, 'setItem');

    server.use(
      http.post('/api/v1/auth/login', () =>
        HttpResponse.json({
          user: {
            id: 'u1',
            email: 'user@example.com',
            display_name: 'Maya',
            role: 'user',
            onboarding_completed: true,
          },
          access_token: 'secret-jwt-token',
        })
      )
    );

    await httpTransport.login({ email: 'user@example.com', password: 'password1234' });
    expect(getAccessToken()).toBe('secret-jwt-token');
    expect(lsSpy).not.toHaveBeenCalled();
    expect(document.cookie).not.toContain('secret-jwt-token');
    lsSpy.mockRestore();
  });

  it('forwards historical report cursors and the selected report type', async () => {
    let query = '';
    server.use(http.get('/api/v1/reports', ({request}) => {
      query = new URL(request.url).search;
      return HttpResponse.json({items: [], next_cursor: null});
    }));
    await httpTransport.getReports('pdf_summary', {}, '50');
    expect(query).toBe('?kind=pdf_summary&cursor=50');
  });

  it('keeps the session available for retry after failed sign-out', async () => {
    server.use(http.post('/api/v1/auth/logout', () => new HttpResponse(null, {status: 503})));
    setAuthSession({id:'a', display_name:'Test', email:'user@example.org', role:'user', onboarding_completed:true}, 'test-token');
    await expect(httpTransport.logout()).rejects.toMatchObject({code:'SERVICE_UNAVAILABLE'});
    expect(getAccessToken()).toBe('test-token');
  });

  it('sends Idempotency-Key header on POST /videos', async () => {
    let seenKey: string | null = null;
    server.use(
      http.post('/api/v1/videos', ({ request }) => {
        seenKey = request.headers.get('Idempotency-Key');
        return HttpResponse.json({ results: [] }, { status: 202 });
      })
    );

    await httpTransport.addVideos(['https://www.youtube.com/watch?v=dQw4w9WgXcQ'], true, {
      idempotencyKey: 'idem-uuid-1234',
    });
    expect(seenKey).toBe('idem-uuid-1234');
  });
});
