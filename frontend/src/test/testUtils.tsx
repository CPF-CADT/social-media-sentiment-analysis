import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import axe from 'axe-core';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { vi } from 'vitest';
import { clearAuthSession, setAuthSession, type AuthUser } from '../api';
import { setDemoRole, setMockScenario } from '../api/mockTransport';

export const TEST_CREATOR_USER: AuthUser = {
  id: 'usr-creator-01',
  email: 'maya@creatorstudio.demo',
  display_name: 'Maya Lin',
  role: 'user',
  onboarding_completed: true,
};

export const TEST_ADMIN_USER: AuthUser = {
  id: 'usr-admin-01',
  email: 'alex.ops@creatorinsights.demo',
  display_name: 'Alex Rivera (Admin)',
  role: 'admin',
  onboarding_completed: true,
};

export function createTestQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export function resetDemoTestState(role: 'user' | 'admin' = 'user'): void {
  setMockScenario('normal');
  setDemoRole(role);
  setAuthSession(role === 'admin' ? TEST_ADMIN_USER : TEST_CREATOR_USER, 'test-token');
}

export function resetSignedOutState(): void {
  setMockScenario('normal');
  clearAuthSession({ broadcast: false });
}

export function renderWithProviders(
  ui: ReactNode,
  options: {
    route?: string;
    path?: string;
  } = {}
): RenderResult & { queryClient: QueryClient } {
  const { route = '/', path } = options;
  const queryClient = createTestQueryClient();
  const content = path ? (
    <Routes>
      <Route path={path} element={ui} />
    </Routes>
  ) : (
    ui
  );

  const result = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[route]}>{content}</MemoryRouter>
    </QueryClientProvider>
  );

  return { ...result, queryClient };
}

export async function expectNoCriticalAxeViolations(container: HTMLElement): Promise<void> {
  // jsdom cannot compute full CSS cascade for color-contrast; Playwright specs test color-contrast in Chromium.
  const results = await axe.run(container, {
    rules: {
      'color-contrast': { enabled: false },
    },
  });
  const severe = results.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious'
  );
  if (severe.length > 0) {
    const summary = severe
      .map((v) => `[${v.impact}] ${v.id}: ${v.help} (${v.nodes.length} nodes)`)
      .join('\n');
    throw new Error(`Accessibility violations found:\n${summary}`);
  }
}

export function mockClipboardWrite(): ReturnType<typeof vi.fn> {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText },
  });
  return writeText;
}
