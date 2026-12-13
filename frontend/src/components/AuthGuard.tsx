import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Navigate, useLocation } from 'react-router-dom';
import {
  apiClient,
  ApiRequestError,
  getCurrentUser,
  isSessionChecked,
  markSessionChecked,
  subscribeAuth,
  type AuthUser,
} from '../api';
import { ForbiddenState, ServerUnreachableState, SkeletonBlock } from './StateBlocks';

export function useAuthState(): {
  user: AuthUser | null;
  checked: boolean;
} {
  const user = useSyncExternalStore(subscribeAuth, getCurrentUser);
  const checked = useSyncExternalStore(subscribeAuth, isSessionChecked);

  return { user, checked };
}

export function SessionBootstrap({ children }: { children: ReactNode }) {
  const { checked } = useAuthState();
  const [serverError, setServerError] = useState<{
    message: string;
    requestId?: string | null;
  } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const cache = useQueryClient();
  useEffect(() => {
    let owner = getCurrentUser()?.id;
    return subscribeAuth(() => {
      const next = getCurrentUser()?.id;
      if (owner !== next) cache.clear();
      owner = next;
    });
  }, [cache]);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    async function bootstrap() {
      setServerError(null);
      try {
        await apiClient.getHealth({ signal: controller.signal });
      } catch (err) {
        if (!active || (err instanceof DOMException && err.name === 'AbortError')) return;
        const apiErr = err instanceof ApiRequestError ? err : null;
        setServerError({
          message:
            apiErr?.message ||
            'Cannot reach the server. Verify the backend is running or retry.',
          requestId: apiErr?.requestId,
        });
        return;
      }

      if (active && !isSessionChecked()) {
        try {
          await apiClient.refresh({ signal: controller.signal });
        } catch (err) {
          if (!active) return;
          if (err instanceof ApiRequestError && err.status === 401) markSessionChecked();
          else setServerError({
            message: err instanceof Error ? err.message : 'Could not restore your session.',
            requestId: err instanceof ApiRequestError ? err.requestId : null,
          });
        }
      }
    }

    void bootstrap();
    return () => {
      active = false;
      controller.abort();
    };
  }, [attempt]);

  if (serverError) {
    return (
      <ServerUnreachableState
        message={serverError.message}
        requestId={serverError.requestId}
        onRetry={() => setAttempt((n) => n + 1)}
      />
    );
  }

  if (!checked) {
    return (
      <div
        className="min-h-screen bg-[#fbfcfb] p-6 sm:p-10 max-w-5xl mx-auto space-y-6"
        role="status"
        aria-busy="true"
        aria-label="Restoring session"
      >
        <SkeletonBlock className="h-9 w-48" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {Array.from({ length: 4 }).map((_, i) => (
            <SkeletonBlock key={i} className="h-28 w-full rounded-2xl" />
          ))}
        </div>
        <SkeletonBlock className="h-72 w-full rounded-2xl" />
      </div>
    );
  }

  return <>{children}</>;
}

export function RequireAuth({ children }: { children: ReactNode }) {
  const { user, checked } = useAuthState();
  const location = useLocation();

  if (!checked) return null;
  if (!user) {
    const returnPath = `${location.pathname}${location.search}`;
    return <Navigate to={`/login?next=${encodeURIComponent(returnPath)}`} replace />;
  }
  return <>{children}</>;
}

export function RequireAdmin({ children }: { children: ReactNode }) {
  const { user } = useAuthState();
  if (!user || user.role !== 'admin') {
    return (
      <ForbiddenState message="Administrator role is required to access system monitoring, user controls, feedback review, and model activation." />
    );
  }
  return <>{children}</>;
}
