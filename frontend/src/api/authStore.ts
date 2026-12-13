import type { AuthUser } from './auth-types';

/**
 * In-memory session store. Access tokens NEVER touch localStorage, sessionStorage,
 * cookies set from JavaScript, URLs, or console logs.
 */
let accessToken: string | null = null;
let currentUser: AuthUser | null = null;
let sessionChecked = false;
let serverDemoMode = false;

type AuthListener = () => void;
const listeners = new Set<AuthListener>();

function emit(): void {
  listeners.forEach((fn) => fn());
}

const AUTH_CHANNEL_NAME = 'creator-insights-auth';
let broadcastChannel: BroadcastChannel | null = null;

if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
  try {
    broadcastChannel = new BroadcastChannel(AUTH_CHANNEL_NAME);
    broadcastChannel.onmessage = (event) => {
      if (event.data?.type === 'logout') {
        clearAuthSession({ broadcast: false });
      }
    };
  } catch {
    broadcastChannel = null;
  }
}

export function subscribeAuth(listener: AuthListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function getCurrentUser(): AuthUser | null {
  return currentUser;
}

export function isSessionChecked(): boolean {
  return sessionChecked;
}

export function isServerDemoMode(): boolean {
  return serverDemoMode;
}

export function setServerDemoMode(flag: boolean): void {
  if (serverDemoMode !== flag) {
    serverDemoMode = flag;
    emit();
  }
}

export function setAuthSession(user: AuthUser, token: string): void {
  currentUser = user;
  accessToken = token;
  sessionChecked = true;
  emit();
}

export function updateAuthUser(user: AuthUser): void {
  currentUser = user;
  sessionChecked = true;
  emit();
}

export function markSessionChecked(): void {
  if (!sessionChecked) {
    sessionChecked = true;
    emit();
  }
}

export function clearAuthSession(options?: { broadcast?: boolean }): void {
  accessToken = null;
  currentUser = null;
  sessionChecked = true;
  emit();
  if (options?.broadcast !== false && broadcastChannel) {
    try {
      broadcastChannel.postMessage({ type: 'logout' });
    } catch {
      // Ignore broadcast errors in restricted environments
    }
  }
}

export function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
