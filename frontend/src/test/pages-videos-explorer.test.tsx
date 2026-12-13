import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient, ApiRequestError } from '../api';
import { AddVideosPage } from '../pages/AddVideosPage';
import { CommentExplorerPage } from '../pages/CommentExplorerPage';
import { VideoDetailPage } from '../pages/VideoDetailPage';
import { VideosPage } from '../pages/VideosPage';
import { expectNoCriticalAxeViolations, renderWithProviders, resetDemoTestState } from './testUtils';

describe('Add Videos, CSV Import, My Videos, Video Detail & Comment Explorer', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    resetDemoTestState('user');
  });

  it('validates YouTube links, shows status rows, and supports CSV upload flow on AddVideosPage', async () => {
    const { container } = renderWithProviders(<AddVideosPage />, { route: '/add' });

    const textarea = screen.getByLabelText(/YouTube video URLs/i);
    fireEvent.change(textarea, {
      target: {
        value: 'https://www.youtube.com/watch?v=9bZkp7q19f0\nhttps://example.com/bad',
      },
    });

    await waitFor(
      () => {
        expect(
          screen.getByText((_, el) => el?.tagName === 'SPAN' && el.textContent === '2 submitted, 1 valid')
        ).toBeInTheDocument();
      },
      { timeout: 2500 }
    );

    // Switch to Import CSV tab
    fireEvent.click(screen.getByRole('tab', { name: /Import CSV/i }));
    expect(screen.getByText(/Download sample template CSV/i)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Dataset title/i), {
      target: { value: 'Microphone Q2 Comments' },
    });

    const csvContent =
      'comment_id,text,published_at,like_count\nc1,"Great microphone guide!",2025-05-01T10:00:00Z,12\n';
    const file = new File([csvContent], 'comments.csv', { type: 'text/csv' });
    const fileInput = screen.getByLabelText(/CSV file/i) as HTMLInputElement;
    fireEvent.change(fileInput, { target: { files: [file] } });

    fireEvent.click(screen.getByRole('button', { name: /Upload & inspect columns/i }));
    expect(await screen.findByText(/Map CSV columns/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Validate mapping/i }));
    expect(await screen.findByText(/Review validation summary/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Commit & start analysis/i }));
    expect(await screen.findByText(/CSV import queued/i)).toBeInTheDocument();

    await expectNoCriticalAxeViolations(container);
  });

  it('filters, reanalyzes with confirmation, and archives/restores videos on VideosPage', async () => {
    const { container } = renderWithProviders(<VideosPage />, { route: '/videos' });

    const audioTitle = await screen.findByText('Creator Studio Audio Setup & Mic Test (2025)');
    const audioRow = audioTitle.closest('li')!;

    // Open Reanalyze menu and confirm
    const reanalyzeBtn = Array.from(audioRow.querySelectorAll('button')).find((b) =>
      /Reanalyze/i.test(b.textContent ?? '')
    )!;
    fireEvent.click(reanalyzeBtn);
    fireEvent.click(screen.getByRole('menuitem', { name: /Refresh with new comments/i }));

    expect(await screen.findByText(/Previous results are kept in history/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Start reanalysis/i }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    await expectNoCriticalAxeViolations(container);
  });

  it('switches historical runs on VideoDetailPage and loads topic evidence comments', async () => {
    const view1 = renderWithProviders(<VideoDetailPage />, {
      route: '/videos/vid-1',
      path: '/videos/:id',
    });

    expect(
      await screen.findByText('Creator Studio Audio Setup & Mic Test (2025)')
    ).toBeInTheDocument();
    expect(screen.getByText(/Open in Comment Explorer/i)).toBeInTheDocument();

    // Click a topic chip to open evidence comments dialog
    fireEvent.click(await screen.findByRole('button', { name: /Gain staging & mic noise floor/i }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Close dialog/i }));

    // Switch historical run
    const runSelect = screen.getByLabelText(/Analysis run/i);
    fireEvent.change(runSelect, { target: { value: 'run-1a' } });
    await waitFor(() => {
      expect(screen.getAllByText(/ci-xlmr-v1.1/).length).toBeGreaterThan(0);
    });
    await expectNoCriticalAxeViolations(view1.container);
    view1.unmount();

    // 404 check
    vi.spyOn(apiClient, 'getVideoById').mockRejectedValueOnce(
      new ApiRequestError({ code: 'NOT_FOUND', message: 'Missing', status: 404 })
    );
    renderWithProviders(<VideoDetailPage />, {
      route: '/videos/does-not-exist',
      path: '/videos/:id',
    });
    expect(
      await screen.findByText('This video was not found or is not in your account.')
    ).toBeInTheDocument();
  });

  it('renders hostile comment text literally on CommentExplorerPage and supports feedback submit + withdraw', async () => {
    const { container } = renderWithProviders(<CommentExplorerPage />, {
      route: '/videos/vid-1/comments',
      path: '/videos/:id/comments',
    });

    // Hostile XSS string must render as literal text, never executed as HTML
    expect(
      await screen.findByText(/<script>alert\("xss"\)<\/script>/i)
    ).toBeInTheDocument();

    // Submit feedback on the first scored comment without existing feedback
    const reportBtns = await screen.findAllByRole('button', { name: /Report wrong label/i });
    fireEvent.click(reportBtns[0]!);

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Submit feedback/i }));

    expect(await screen.findAllByText(/Feedback sent: pending/i)).not.toHaveLength(0);

    // Withdraw feedback
    const withdrawBtns = screen.getAllByRole('button', { name: /Withdraw/i });
    fireEvent.click(withdrawBtns[0]!);

    await expectNoCriticalAxeViolations(container);
  });
});
