import { Minus, ThumbsDown, ThumbsUp } from 'lucide-react';
import { SENTIMENT_LABELS, type Sentiment } from '../api';
import { SENTIMENT_COLORS, SENTIMENT_TEXT_COLORS } from '../constants/sentiment';

type SentimentLabelProps = {
  sentiment: Sentiment;
  suffix?: string;
};

export function SentimentLabel({ sentiment, suffix }: SentimentLabelProps) {
  const Icon =
    sentiment === 'positive' ? ThumbsUp : sentiment === 'negative' ? ThumbsDown : Minus;

  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] font-medium whitespace-nowrap">
      <Icon
        className="h-3.5 w-3.5 shrink-0"
        style={{ color: SENTIMENT_COLORS[sentiment] }}
        aria-hidden="true"
      />
      <span style={{ color: SENTIMENT_TEXT_COLORS[sentiment] }}>
        {SENTIMENT_LABELS[sentiment]}
      </span>
      {suffix && <span className="font-num text-[#71817b]">{suffix}</span>}
    </span>
  );
}
