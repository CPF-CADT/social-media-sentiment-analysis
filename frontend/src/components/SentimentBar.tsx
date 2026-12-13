import { Clock } from 'lucide-react';
import type { RunStatus } from '../api';
import { SENTIMENT_COLORS, SENTIMENT_TEXT_COLORS } from '../constants/sentiment';

type SentimentBarProps = {
  positive: number | null;
  neutral: number | null;
  negative: number | null;
  runStatus?: RunStatus | null;
  isPreviousAnalysis?: boolean;
  compact?: boolean;
};

export function SentimentBar({
  positive,
  neutral,
  negative,
  runStatus,
  isPreviousAnalysis = false,
  compact = false,
}: SentimentBarProps) {
  const hasValues =
    positive !== null &&
    neutral !== null &&
    negative !== null &&
    positive + neutral + negative > 0;

  if (!hasValues) {
    const isRunning =
      runStatus === 'queued' ||
      runStatus === 'collecting' ||
      runStatus === 'analyzing' ||
      runStatus === 'aggregating';
    return (
      <div className="inline-flex items-center gap-2 text-[13px] font-medium text-[#71817b]">
        <Clock className="h-3.5 w-3.5 text-[#1f9d74] shrink-0" aria-hidden="true" />
        <span>{isRunning ? 'In progress' : '— (no scored comments)'}</span>
      </div>
    );
  }

  const total = positive + neutral + negative;
  const posWidth = total > 0 ? (positive / total) * 100 : 0;
  const neuWidth = total > 0 ? (neutral / total) * 100 : 0;
  const negWidth = total > 0 ? (negative / total) * 100 : 0;

  return (
    <div className="w-full space-y-2">
      {isPreviousAnalysis && (
        <span className="inline-block text-[11px] font-medium text-[#9c4c11]">
          Previous analysis
        </span>
      )}
      <div
        className={`flex w-full overflow-hidden rounded-full bg-[#e8eeeb] ${
          compact ? 'h-2' : 'h-2.5'
        }`}
        role="img"
        aria-label={`Sentiment breakdown: Positive ${positive}%, Neutral ${neutral}%, Negative ${negative}%`}
      >
        {posWidth > 0 && (
          <div
            style={{ width: `${posWidth}%`, backgroundColor: SENTIMENT_COLORS.positive }}
            className="h-full"
          />
        )}
        {neuWidth > 0 && (
          <div
            style={{ width: `${neuWidth}%`, backgroundColor: SENTIMENT_COLORS.neutral }}
            className="h-full"
          />
        )}
        {negWidth > 0 && (
          <div
            style={{ width: `${negWidth}%`, backgroundColor: SENTIMENT_COLORS.negative }}
            className="h-full"
          />
        )}
      </div>

      <div
        className={`flex flex-wrap items-center gap-y-1 ${
          compact ? 'gap-x-2.5 text-[12px]' : 'gap-x-3 text-[13px]'
        }`}
      >
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span
            className="h-2 w-2 rounded-[2px] shrink-0"
            style={{ backgroundColor: SENTIMENT_COLORS.positive }}
            aria-hidden="true"
          />
          <span style={{ color: SENTIMENT_TEXT_COLORS.positive }} className="font-medium">
            Positive
          </span>
          <span className="font-num font-semibold text-[#15211d]">{positive}%</span>
        </span>

        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span
            className="h-2 w-2 rounded-[2px] shrink-0"
            style={{ backgroundColor: SENTIMENT_COLORS.neutral }}
            aria-hidden="true"
          />
          <span style={{ color: SENTIMENT_TEXT_COLORS.neutral }} className="font-medium">
            Neutral
          </span>
          <span className="font-num font-semibold text-[#15211d]">{neutral}%</span>
        </span>

        <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
          <span
            className="h-2 w-2 rounded-[2px] shrink-0"
            style={{ backgroundColor: SENTIMENT_COLORS.negative }}
            aria-hidden="true"
          />
          <span style={{ color: SENTIMENT_TEXT_COLORS.negative }} className="font-medium">
            Negative
          </span>
          <span className="font-num font-semibold text-[#15211d]">{negative}%</span>
        </span>
      </div>
    </div>
  );
}
