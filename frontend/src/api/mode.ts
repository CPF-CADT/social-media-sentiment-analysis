import type { ApiTransport } from './transport';
import { httpTransport } from './httpTransport';

export type DataMode = 'api' | 'mock';

export const DATA_MODE: DataMode =
  __ALLOW_MOCK__ && import.meta.env.VITE_DATA_MODE === 'mock' ? 'mock' : 'api';

/**
 * Normalizes VITE_API_BASE_URL to avoid trailing slashes or duplicate /api/v1.
 */
export function normalizeApiBaseUrl(raw?: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed) return '/api/v1';

  const withoutTrailing = trimmed.replace(/\/+$/, '');
  if (!withoutTrailing) return '/api/v1';

  // Collapse duplicate /api/v1/api/v1 if accidentally configured
  const collapsed = withoutTrailing.replace(/(\/api\/v1)+$/i, '/api/v1');
  if (collapsed === '/api') return '/api/v1';
  return collapsed;
}

export const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

let cachedMockTransportPromise: Promise<ApiTransport> | null = null;

/**
 * Returns the active transport. In 'api' mode, mockTransport is never imported.
 * In production builds (__ALLOW_MOCK__ === false), the dynamic import branch is
 * stripped at compile time.
 */
export async function getTransport(): Promise<ApiTransport> {
  if (__ALLOW_MOCK__ && DATA_MODE === 'mock') {
    if (!cachedMockTransportPromise) {
      cachedMockTransportPromise = import('./mockTransport').then((m) => m.mockTransport);
    }
    return cachedMockTransportPromise;
  }
  return httpTransport;
}
