import { describe, expect, it } from 'vitest';
import {
  formatDeltaPoints,
  formatNumber,
  formatPercent,
} from '../api/format';
import {
  SENTIMENT_COLORS,
  SENTIMENT_ORDER,
  SENTIMENT_TEXT_COLORS,
} from './sentiment';

describe('sentiment constants and formatting helpers', () => {
  it('defines canonical sentiment order and WCAG AA text colors', () => {
    expect(SENTIMENT_ORDER).toEqual(['positive', 'neutral', 'negative']);
    expect(SENTIMENT_COLORS.positive).toBe('#3dbb87');
    expect(SENTIMENT_TEXT_COLORS.negative).toBe('#9c4c11');
  });

  it('formats counts, percentages, and point changes accurately', () => {
    expect(formatNumber(1482)).toBe('1,482');
    expect(formatPercent(0.744, 0)).toBe('74%');
    expect(formatPercent(0.7444, 1)).toBe('74.4%');
    expect(formatPercent(null)).toBe('—');
    expect(formatDeltaPoints(4.2)).toBe('+4.2 pts');
    expect(formatDeltaPoints(4.0)).toBe('+4 pts');
    expect(formatDeltaPoints(-2.5)).toBe('−2.5 pts');
    expect(formatDeltaPoints(0)).toBe('0 pts');
    expect(formatDeltaPoints(null)).toBe('—');
  });
});
