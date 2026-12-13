import type { Sentiment } from '../api/types';

export const SENTIMENT_COLORS: Record<Sentiment, string> = {
  positive: '#3dbb87',
  neutral: '#9aa8a2',
  negative: '#e8893a',
};

/**
 * WCAG AA accessible text colors paired with each sentiment.
 */
export const SENTIMENT_TEXT_COLORS: Record<Sentiment, string> = {
  positive: '#146c4b',
  neutral: '#51605b',
  negative: '#9c4c11',
};

export const SENTIMENT_ORDER: Sentiment[] = ['positive', 'neutral', 'negative'];
