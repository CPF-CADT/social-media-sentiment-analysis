import { describe, expect, it } from 'vitest';
import {
  distributeCountsRounded,
  distributeRounded,
  formatBytes,
  formatDeltaPoints,
  formatDuration,
  formatPercent,
  formatRelativeTime,
} from './format';

describe('format helpers and largest-remainder rounding', () => {
  it('rounds arbitrary positive shares so non-null outputs always sum to 100', () => {
    for (let i = 1; i <= 50; i += 1) {
      const a = (i * 17) % 97 + 1;
      const b = (i * 31) % 83 + 1;
      const c = (i * 43) % 71 + 1;
      const total = a + b + c;
      const rounded = distributeRounded({
        positive: a / total,
        neutral: b / total,
        negative: c / total,
      });
      const sum = (rounded.positive ?? 0) + (rounded.neutral ?? 0) + (rounded.negative ?? 0);
      expect(sum).toBe(100);
    }
  });

  it('handles null shares, zero sums, and count-based rounding safely', () => {
    expect(distributeRounded(null)).toEqual({ positive: null, neutral: null, negative: null });
    expect(distributeRounded({ positive: null, neutral: 0.5, negative: 0.5 })).toEqual({
      positive: null,
      neutral: null,
      negative: null,
    });
    expect(distributeRounded({ positive: 0, neutral: 0, negative: 0 })).toEqual({
      positive: 0,
      neutral: 0,
      negative: 0,
    });
    expect(distributeCountsRounded({ positive: 1, neutral: 1, negative: 1 })).toEqual({
      positive: 34,
      neutral: 33,
      negative: 33,
    });
    expect(distributeCountsRounded({ positive: 0, neutral: 0, negative: 0 })).toEqual({
      positive: null,
      neutral: null,
      negative: null,
    });
  });

  it('formats durations, byte sizes, relative times, and percentages cleanly', () => {
    expect(formatPercent(0.625, 1)).toBe('62.5%');
    expect(formatDeltaPoints(-0.4)).toBe('−0.4 pts');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(2 * 1024 * 1024)).toBe('2.00 MB');

    const now = Date.UTC(2025, 5, 10, 12, 0, 0);
    expect(formatRelativeTime(new Date(now - 10_000).toISOString(), now)).toBe('Just now');
    expect(formatRelativeTime(new Date(now - 3 * 3_600_000).toISOString(), now)).toContain('hour');
    expect(
      formatDuration('2025-06-10T10:00:00.000Z', '2025-06-10T10:02:15.000Z')
    ).toBe('2m 15s');
  });
});
