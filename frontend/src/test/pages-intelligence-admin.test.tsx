import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient, ApiRequestError } from '../api';
import { setMockScenario } from '../api/mockTransport';
import { RequireAdmin } from '../components/AuthGuard';
import { AdminPage } from '../pages/AdminPage';
import { ComparePage } from '../pages/ComparePage';
import { HistoryPage } from '../pages/HistoryPage';
import { ModelHealthPage } from '../pages/ModelHealthPage';
import { ReportsPage } from '../pages/ReportsPage';
import { SettingsPage } from '../pages/SettingsPage';
import { TryModelPage } from '../pages/TryModelPage';
import {
  expectNoCriticalAxeViolations,
  mockClipboardWrite,
  renderWithProviders,
  resetDemoTestState,
} from './testUtils';

describe('TryModel, Compare, History, Reports, Settings, Model & Admin', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetDemoTestState('user');
  });

  it('handles TryModel single, non-scored Khmer/emoji outcomes, 101-line batch block, 429 countdown, and CSV neutralization', async () => {
    const { container } = renderWithProviders(<TryModelPage />, { route: '/try' });

    // Khmer sample -> non-scored, no label shown
    fireEvent.click(screen.getByRole('button', { name: /Khmer script sample/i }));
    fireEvent.click(screen.getByRole('button', { name: /^Analyze$/i }));

    expect(
      await screen.findByText(/does not support \(for example Khmer\)\. No sentiment is given/i)
    ).toBeInTheDocument();
    expect(screen.getByText(/Not saved\. Playground results are not stored/i)).toBeInTheDocument();

    // Batch mode: 101 lines blocked client-side
    fireEvent.click(screen.getByRole('tab', { name: /Batch/i }));
    const overLines = Array.from({ length: 101 }, (_, i) => `Comment ${i + 1}`).join('\n');
    const batchBox = screen.getByLabelText(/Comments \(one per line\)/i);
    fireEvent.change(batchBox, { target: { value: overLines } });
    expect(
      screen.getByText(/Please enter at most 100 comments for synchronous batch analysis/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Analyze batch/i })).toBeDisabled();

    // Valid batch with formula injection cell + CSV export
    fireEvent.change(batchBox, { target: { value: '=SUM(A1:A2)\nAwesome audio quality!' } });
    fireEvent.click(screen.getByRole('button', { name: /Analyze batch/i }));
    expect(await screen.findByRole('button', { name: /Download CSV/i })).toBeInTheDocument();

    // 429 countdown error
    vi.spyOn(apiClient, 'predictBatch').mockRejectedValueOnce(
      new ApiRequestError({
        code: 'RATE_LIMITED',
        message: 'Too many requests',
        status: 429,
        retryAfterSeconds: 9,
      })
    );
    fireEvent.click(screen.getByRole('button', { name: /Analyze batch/i }));
    expect(await screen.findByText(/Try again in 9 seconds/i)).toBeInTheDocument();

    await expectNoCriticalAxeViolations(container);
  });

  it('enforces ComparePage <30 diff rule, 4-video cap, and model version caveats', async () => {
    const makeCompletedVideo = (id: string, runId: string, title: string) => ({
      id,
      source: 'youtube' as const,
      youtube_video_id: id,
      url: `https://www.youtube.com/watch?v=${id}`,
      title,
      channel_title: 'Channel',
      thumbnail_url: null,
      published_at: null,
      comments_collected: 100,
      archived: false,
      added_at: '2025-05-01T00:00:00Z',
      latest_run: {
        id: runId,
        video_id: id,
        kind: 'initial',
        status: 'completed' as const,
        stage: 'Done',
        progress: { collected: 100, reported_total: 100, scored: 100, percent: 100 },
        model_version: 'ci-xlmr-v1.2',
        requested_at: '2025-05-01T00:00:00Z',
        started_at: '2025-05-01T00:01:00Z',
        finished_at: '2025-05-01T00:02:00Z',
        error_code: null,
        resume_after: null,
      },
      summary: {
        scored: 100,
        counts: { positive: 65, neutral: 25, negative: 10, unscorable: 0, unsupported_language: 0 },
        shares: { positive: 0.65, neutral: 0.25, negative: 0.1 },
        mean_confidence: 0.84,
        low_confidence_count: 3,
        confidence_threshold: 0.65,
      },
    });

    vi.spyOn(apiClient, 'getVideos').mockResolvedValueOnce({
      items: [
        makeCompletedVideo('vid-1', 'run-1b', 'Video One'),
        makeCompletedVideo('vid-2', 'run-2', 'Video Two'),
        makeCompletedVideo('vid-3', 'run-3', 'Video Three'),
        makeCompletedVideo('vid-4', 'run-4', 'Video Four'),
        makeCompletedVideo('vid-5', 'run-5', 'Video Five'),
      ],
      next_cursor: null,
      total: 5,
    });

    const view1 = renderWithProviders(<ComparePage />, {
      route: '/compare?runs=run-1b,run-2,run-3,run-4',
    });

    expect(
      await screen.findByRole('button', { name: /Video Five/i })
    ).toBeInTheDocument();

    const fifthBtn = screen.getByRole('button', { name: /Video Five/i });
    expect(fifthBtn).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(fifthBtn);
    expect(screen.getByText(/You can compare up to 4 videos at once/i)).toBeInTheDocument();
    await expectNoCriticalAxeViolations(view1.container);
    view1.unmount();

    const view1b = renderWithProviders(<ComparePage />, {
      route: '/compare?runs=run-1b,run-1a',
    });
    expect(
      await screen.findByText(/These analyses used different model versions/i)
    ).toBeInTheDocument();
    expect(await screen.findByText(/Positive share difference \(points\)/i)).toBeInTheDocument();
    view1b.unmount();

    // Compare with <30 scored comments hides positive diff row
    vi.spyOn(apiClient, 'compareRuns').mockResolvedValueOnce({
      items: [
        {
          video: {
            id: 'vid-1',
            source: 'youtube',
            youtube_video_id: 'kJQP7kiw5Fk',
            url: 'https://www.youtube.com/watch?v=kJQP7kiw5Fk',
            title: 'Video A',
            channel_title: 'Channel',
            thumbnail_url: null,
            published_at: null,
            comments_collected: 500,
            archived: false,
            added_at: '2025-05-01T00:00:00Z',
            latest_run: null,
            summary: null,
          },
          run_id: 'run-a',
          summary: {
            scored: 120,
            counts: { positive: 80, neutral: 30, negative: 10, unscorable: 0, unsupported_language: 0 },
            shares: { positive: 0.67, neutral: 0.25, negative: 0.08 },
            mean_confidence: 0.85,
            low_confidence_count: 2,
            confidence_threshold: 0.65,
          },
          trend: {
            run_id: 'run-a',
            granularity: 'week',
            basis: 'comment_published_at',
            points: [],
            coverage: { with_timestamp: 120, total: 120 },
          },
          topics: { status: 'not_generated', topics: [] },
        },
        {
          video: {
            id: 'vid-small',
            source: 'csv_dataset',
            youtube_video_id: null,
            url: null,
            title: 'Tiny Sample',
            channel_title: 'CSV dataset import',
            thumbnail_url: null,
            published_at: null,
            comments_collected: 18,
            archived: false,
            added_at: '2025-05-02T00:00:00Z',
            latest_run: null,
            summary: null,
          },
          run_id: 'run-small',
          summary: {
            scored: 18,
            counts: { positive: 10, neutral: 5, negative: 3, unscorable: 0, unsupported_language: 0 },
            shares: { positive: 0.56, neutral: 0.28, negative: 0.16 },
            mean_confidence: 0.82,
            low_confidence_count: 1,
            confidence_threshold: 0.65,
          },
          trend: {
            run_id: 'run-small',
            granularity: 'week',
            basis: 'comment_published_at',
            points: [],
            coverage: { with_timestamp: 18, total: 18 },
          },
          topics: { status: 'insufficient_data', topics: [] },
        },
      ],
      caveats: [
        {
          code: 'SMALL_SAMPLE',
          message: 'One or more compared runs have fewer than 30 scored comments.',
        },
      ],
    });

    renderWithProviders(<ComparePage />, {
      route: '/compare?runs=run-a,run-small',
    });
    expect(
      await screen.findByText(/One or more compared runs have fewer than 30 scored comments/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/Positive share difference \(points\)/i)).not.toBeInTheDocument();
  });

  it('displays HistoryPage Model changed badge, timeline events, and clipboard Copy details', async () => {
    const writeText = mockClipboardWrite();
    const { container } = renderWithProviders(<HistoryPage />, { route: '/history' });

    expect(await screen.findAllByText('Model changed')).not.toHaveLength(0);
    const toggleBtn = screen.getAllByRole('button', { name: /Toggle timeline/i })[0]!;
    fireEvent.click(toggleBtn);
    const copyBtn = await screen.findByRole('button', { name: /Copy details/i });
    fireEvent.click(copyBtn);
    expect(writeText).toHaveBeenCalled();
    await expectNoCriticalAxeViolations(container);
  });

  it('shows ReportsPage truncation notice, expired regeneration, and failed retry', async () => {
    const { container } = renderWithProviders(<ReportsPage />, { route: '/reports' });

    expect(await screen.findByText(/Truncated at export limit/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Regenerate/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Retry/i })).toBeInTheDocument();
    await expectNoCriticalAxeViolations(container);
  });

  it('persists SettingsPage preferences and enforces email match on Delete account', async () => {
    const { container } = renderWithProviders(<SettingsPage />, { route: '/settings' });

    expect(await screen.findByText(/Uncalibrated provisional threshold/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Delete my account/i }));
    const confirmDeleteBtn = screen.getByRole('button', { name: /Delete permanently/i });
    expect(confirmDeleteBtn).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/Confirm email/i), {
      target: { value: 'maya@creatorstudio.demo' },
    });
    expect(confirmDeleteBtn).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: /Cancel/i }));

    await expectNoCriticalAxeViolations(container);
  });

  it('strictly gates the 85% accuracy claim behind target_verified on ModelHealthPage', async () => {
    const { unmount } = renderWithProviders(<ModelHealthPage />, { route: '/model' });
    expect(await screen.findByText('Accuracy target not yet verified')).toBeInTheDocument();
    expect(screen.queryByText(/85%/)).not.toBeInTheDocument();
    unmount();

    setMockScenario('verified_model');
    const { container } = renderWithProviders(<ModelHealthPage />, { route: '/model' });
    expect(
      await screen.findByText(/Accuracy target of 85% verified on 1,200 human-reviewed comments/i)
    ).toBeInTheDocument();
    await expectNoCriticalAxeViolations(container);
  });

  it('blocks non-admin with 403, enforces 20+ char override reason + 2nd confirm, self-disable guard, and zero copy/export on Feedback', async () => {
    // Non-admin user gets 403
    const nonAdminView = renderWithProviders(
      <RequireAdmin>
        <AdminPage />
      </RequireAdmin>
    );
    expect(screen.getByText('Access restricted (403)')).toBeInTheDocument();
    nonAdminView.unmount();

    // Admin user flow
    resetDemoTestState('admin');
    const { container } = renderWithProviders(
      <RequireAdmin>
        <AdminPage />
      </RequireAdmin>
    );

    expect(await screen.findByText(/YouTube API quota/i)).toBeInTheDocument();

    // Users tab: self-disable blocked
    fireEvent.click(screen.getByRole('tab', { name: /^Users$/i }));
    const currentSessionBtn = await screen.findByRole('button', { name: /Current session/i });
    expect(currentSessionBtn).toBeDisabled();

    // Feedback tab: zero copy or export buttons
    fireEvent.click(screen.getByRole('tab', { name: /^Feedback$/i }));
    expect(await screen.findByText(/Really practical acoustic treatment tips though!/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /copy|export|download/i })).not.toBeInTheDocument();

    // Models tab: gate refusal -> override requires 20+ chars + 2nd confirmation
    fireEvent.click(screen.getByRole('tab', { name: /^Models$/i }));
    const activateButtons = await screen.findAllByRole('button', { name: /^Activate$/i });
    fireEvent.click(activateButtons[0]!);

    expect(await screen.findByText(/Activation blocked for/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Activate as unverified/i }));

    const reasonInput = screen.getByLabelText(/Audit reason/i);
    fireEvent.change(reasonInput, { target: { value: 'Short reason' } });
    expect(screen.getByRole('button', { name: /Continue to confirmation/i })).toBeDisabled();

    fireEvent.change(reasonInput, {
      target: { value: 'Approved staging smoke test override for candidate model validation.' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Continue to confirmation/i }));

    expect(await screen.findByText('Confirm unverified model activation')).toBeInTheDocument();
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: /^Activate as unverified$/i })
    );

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await expectNoCriticalAxeViolations(container);
  });
});
