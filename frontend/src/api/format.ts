import type { Sentiment } from './types';

const ORDER: Sentiment[] = ['positive', 'neutral', 'negative'];

/**
 * Formats a 0..1 fraction as a percentage string, or em dash when null.
 */
export function formatPercent(fraction: number | null | undefined, decimals = 0): string {
  if (fraction === null || fraction === undefined || Number.isNaN(fraction)) {
    return '—';
  }
  const pct = fraction * 100;
  return `${decimals > 0 ? pct.toFixed(decimals) : Math.round(pct)}%`;
}

/**
 * Formats a numeric point delta with explicit sign, or em dash when null.
 */
export function formatDeltaPoints(deltaPoints: number | null | undefined): string {
  if (deltaPoints === null || deltaPoints === undefined || Number.isNaN(deltaPoints)) {
    return '—';
  }
  const sign = deltaPoints > 0 ? '+' : deltaPoints < 0 ? '−' : '';
  const abs = Math.abs(deltaPoints).toFixed(1).replace(/\.0$/, '');
  return `${sign}${abs} pts`;
}

/**
 * Largest-remainder rounding so non-null 0..1 sentiment shares always sum to 100.
 * If all shares are null/invalid or sum to 0, returns nulls (or 0s if explicitly 0).
 */
export function distributeRounded(
  shares: Record<Sentiment, number | null> | null | undefined
): Record<Sentiment, number | null> {
  if (!shares) {
    return { positive: null, neutral: null, negative: null };
  }

  const values = ORDER.map((key) => shares[key]);
  if (values.some((v) => v === null || v === undefined || Number.isNaN(v))) {
    return { positive: null, neutral: null, negative: null };
  }

  const numeric = values as number[];
  const sum = numeric.reduce((acc, v) => acc + v, 0);
  if (sum <= 0) {
    return { positive: 0, neutral: 0, negative: 0 };
  }

  // Normalize to 100 total so floating-point precision never drifts off 100
  const scaled = numeric.map((v) => (v / sum) * 100);
  const floors = scaled.map((v) => Math.floor(v));
  let remainder = 100 - floors.reduce((acc, v) => acc + v, 0);

  const remainders = scaled
    .map((v, idx) => ({ idx, rem: v - floors[idx]! }))
    .sort((a, b) => b.rem - a.rem || a.idx - b.idx);

  for (let i = 0; i < remainder; i += 1) {
    const target = remainders[i % remainders.length]!;
    floors[target.idx] = (floors[target.idx] ?? 0) + 1;
  }

  return {
    positive: floors[0] ?? 0,
    neutral: floors[1] ?? 0,
    negative: floors[2] ?? 0,
  };
}

/**
 * Derives rounded integer percentages summing to 100 directly from scored counts.
 */
export function distributeCountsRounded(counts: {
  negative: number;
  neutral: number;
  positive: number;
}): Record<Sentiment, number | null> {
  const total = counts.negative + counts.neutral + counts.positive;
  if (total <= 0) {
    return { positive: null, neutral: null, negative: null };
  }
  return distributeRounded({
    positive: counts.positive / total,
    neutral: counts.neutral / total,
    negative: counts.negative / total,
  });
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return new Intl.NumberFormat('en-US').format(value);
}

export function formatRelativeTime(iso: string | null | undefined, nowMs = Date.now()): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '—';

  const diffSec = Math.round((nowMs - ts) / 1000);
  if (Math.abs(diffSec) < 45) return 'Just now';

  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  const absSec = Math.abs(diffSec);
  const sign = diffSec >= 0 ? -1 : 1;

  if (absSec < 3600) {
    return rtf.format(sign * Math.round(absSec / 60), 'minute');
  }
  if (absSec < 86_400) {
    return rtf.format(sign * Math.round(absSec / 3600), 'hour');
  }
  if (absSec < 2_592_000) {
    return rtf.format(sign * Math.round(absSec / 86_400), 'day');
  }
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(new Date(ts));
}

export function formatDateTime(
  iso: string | null | undefined,
  timeZone?: string
): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '—';

  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZone: timeZone || undefined,
    }).format(new Date(ts));
  } catch {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ts));
  }
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '—';
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
  }).format(new Date(ts));
}

export function formatDuration(
  startedAt: string | null | undefined,
  finishedAt: string | null | undefined
): string {
  if (!startedAt) return '—';
  const start = Date.parse(startedAt);
  const end = finishedAt ? Date.parse(finishedAt) : Date.now();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return '—';

  const totalSeconds = Math.round((end - start) / 1000);
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (mins < 60) return `${mins}m ${secs}s`;
  const hours = Math.floor(mins / 60);
  return `${hours}h ${mins % 60}m`;
}

export function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || Number.isNaN(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
