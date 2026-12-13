import { describe, expect, it } from 'vitest';
import {
  buildPlaygroundCsv,
  buildSafeYouTubeUrl,
  getRoundedShares,
  mapErrorCodeMessage,
  RUN_STATUS_META,
  sanitizeCsvCell,
} from './adapters';
import { normalizeApiBaseUrl } from './mode';

describe('API adapters and security helpers', () => {
  it('maps every canonical RunStatus with active and terminal flags', () => {
    expect(RUN_STATUS_META.queued.isActive).toBe(true);
    expect(RUN_STATUS_META.paused_quota.isActive).toBe(true);
    expect(RUN_STATUS_META.completed.isTerminal).toBe(true);
    expect(RUN_STATUS_META.failed.isTerminal).toBe(true);
  });

  it('maps backend error codes and preserves Retry-After and resume_after', () => {
    expect(mapErrorCodeMessage('YOUTUBE_VIDEO_UNAVAILABLE')).toContain('private');
    expect(mapErrorCodeMessage('YOUTUBE_COMMENTS_DISABLED')).toContain('Comments are turned off');
    expect(mapErrorCodeMessage('MODEL_UNAVAILABLE')).toContain('not available');
    expect(mapErrorCodeMessage('RATE_LIMITED', undefined, 42)).toContain('42 seconds');
    expect(
      mapErrorCodeMessage('YOUTUBE_QUOTA_EXHAUSTED', undefined, null, '2025-06-11T07:00:00Z', 'UTC')
    ).toContain('Paused');
  });

  it('builds safe YouTube URLs only from valid 11-character IDs', () => {
    expect(buildSafeYouTubeUrl('dQw4w9WgXcQ')).toBe('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(buildSafeYouTubeUrl('javascript:alert(1)')).toBeNull();
    expect(buildSafeYouTubeUrl('short')).toBeNull();
  });

  it('neutralizes formula-leading CSV cells and exports playground rows safely', () => {
    expect(sanitizeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitizeCsvCell('+1+1')).toBe("'+1+1");
    expect(sanitizeCsvCell('-cmd')).toBe("'-cmd");
    expect(sanitizeCsvCell('@HYPERLINK("evil")')).toBe('"\'@HYPERLINK(""evil"")"');
    expect(sanitizeCsvCell('\t123')).toBe("'\t123");

    const csv = buildPlaygroundCsv([
      { text: '=2+2', label: 'Neutral', confidence: '80.0%', status: 'Scored' },
    ]);
    expect(csv).toContain("'=2+2");
  });

  it('computes rounded summary shares from counts without returning >100 sums', () => {
    const shares = getRoundedShares({
      scored: 100,
      counts: { positive: 62, neutral: 23, negative: 15, unscorable: 4, unsupported_language: 2 },
      shares: { positive: 0.62, neutral: 0.23, negative: 0.15 },
      mean_confidence: 0.85,
      low_confidence_count: 3,
      confidence_threshold: 0.65,
    });
    expect(shares).toEqual({ positive: 62, neutral: 23, negative: 15 });
  });

  it('normalizes VITE_API_BASE_URL without duplicate /api/v1 segments', () => {
    expect(normalizeApiBaseUrl('')).toBe('/api/v1');
    expect(normalizeApiBaseUrl('/api/v1/')).toBe('/api/v1');
    expect(normalizeApiBaseUrl('https://api.example.com/api/v1/api/v1')).toBe(
      'https://api.example.com/api/v1'
    );
  });
});
