import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient, ApiRequestError } from '../api';
import { setMockScenario } from '../api/mockTransport';
import { OnboardingModal } from '../components/OnboardingModal';
import { RouteErrorBoundary } from '../components/StateBlocks';
import { LoginPage } from '../pages/LoginPage';
import { OverviewPage } from '../pages/OverviewPage';
import { RegisterPage } from '../pages/RegisterPage';
import { NotFoundPage } from '../pages/SystemPages';
import {
  expectNoCriticalAxeViolations,
  renderWithProviders,
  resetDemoTestState,
  resetSignedOutState,
} from './testUtils';

describe('Authentication, Onboarding, Overview, Boundary & 404', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetDemoTestState('user');
  });

  it('shows generic 401 message and 429 countdown on LoginPage, and passes axe', async () => {
    resetSignedOutState();
    const loginSpy = vi
      .spyOn(apiClient, 'login')
      .mockRejectedValueOnce(
        new ApiRequestError({
          code: 'UNAUTHENTICATED',
          message: 'Bad credentials',
          status: 401,
          requestId: 'req-401',
        })
      )
      .mockRejectedValueOnce(
        new ApiRequestError({
          code: 'RATE_LIMITED',
          message: 'Rate limited',
          status: 429,
          retryAfterSeconds: 12,
          requestId: 'req-429',
        })
      );

    const { container } = renderWithProviders(<LoginPage />, { route: '/login' });

    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'maya@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^password/i), {
      target: { value: 'wrongpassword' },
    });
    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));

    expect(await screen.findByText('Email or password is incorrect.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText(/Try again in 12 seconds/i)).toBeInTheDocument();
    expect(loginSpy).toHaveBeenCalledTimes(2);

    await expectNoCriticalAxeViolations(container);
  });

  it('shows 409 duplicate-email error and password length rule on RegisterPage', async () => {
    resetSignedOutState();
    vi.spyOn(apiClient, 'register').mockRejectedValueOnce(
      new ApiRequestError({
        code: 'CONFLICT',
        message: 'Email exists',
        status: 409,
        requestId: 'req-409',
      })
    );

    const { container } = renderWithProviders(<RegisterPage />, { route: '/register' });
    expect(screen.getByText(/at least 10 characters/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/display name/i), {
      target: { value: 'Maya' },
    });
    fireEvent.change(screen.getByLabelText(/email/i), {
      target: { value: 'maya@example.com' },
    });
    fireEvent.change(screen.getByLabelText(/^password/i), {
      target: { value: 'longenough123' },
    });
    fireEvent.click(screen.getByRole('button', { name: /create account/i }));

    expect(
      await screen.findByText('An account with this email already exists.')
    ).toBeInTheDocument();
    await expectNoCriticalAxeViolations(container);
  });

  it('completes skippable OnboardingModal and sends onboarding_completed=true', async () => {
    const updateSpy = vi.spyOn(apiClient, 'updateMe').mockResolvedValue({
      id: 'usr-creator-01',
      email: 'maya@creatorstudio.demo',
      display_name: 'Maya Lin',
      role: 'user',
      onboarding_completed: true,
    });
    const onCompleted = vi.fn();

    renderWithProviders(<OnboardingModal open={true} onCompleted={onCompleted} />);
    expect(
      screen.getByText(/The model understands English; other scripts are reported as unsupported/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /skip/i }));
    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith({ onboarding_completed: true });
      expect(onCompleted).toHaveBeenCalled();
    });
  });

  it('renders Overview normal state, empty state, in-progress state, and error state accurately', async () => {
    const view1 = renderWithProviders(<OverviewPage />);

    expect(await screen.findByText('Video performance')).toBeInTheDocument();
    expect(
      screen.getByText('Creator Studio Audio Setup & Mic Test (2025)')
    ).toBeInTheDocument();
    await expectNoCriticalAxeViolations(view1.container);
    view1.unmount();

    // Empty database state
    setMockScenario('empty');
    const view2 = renderWithProviders(<OverviewPage />);
    expect(await screen.findByText('No analysis yet')).toBeInTheDocument();
    view2.unmount();

    // In-progress only state
    setMockScenario('in_progress_only');
    const view3 = renderWithProviders(<OverviewPage />);
    expect(await screen.findByText('Your first analysis is running')).toBeInTheDocument();
    view3.unmount();

    // Network error state (no silent mock fallback!)
    setMockScenario('network_error');
    const view4 = renderWithProviders(<OverviewPage />);
    expect(await screen.findByText(/Could not load overview/i)).toBeInTheDocument();
    view4.unmount();
  });

  it('renders RouteErrorBoundary fallback and 404 NotFoundPage cleanly', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    function Boom(): never {
      throw new Error('Test render boom');
    }

    const bView = renderWithProviders(
      <RouteErrorBoundary>
        <Boom />
      </RouteErrorBoundary>
    );
    expect(screen.getByText('Something went wrong on this page')).toBeInTheDocument();
    expect(screen.getByText('Test render boom')).toBeInTheDocument();
    bView.unmount();

    const { container } = renderWithProviders(<NotFoundPage />);
    expect(screen.getByText('Page not found (404)')).toBeInTheDocument();
    await expectNoCriticalAxeViolations(container);
    consoleSpy.mockRestore();
  });
});
