import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Loader2, RefreshCw } from 'lucide-react';
import {
  apiClient,
  ApiRequestError,
  createIdempotencyKey,
  mapErrorCodeMessage,
  type ReanalyzeMode,
  type RunBrief,
} from '../api';
import { AccessibleDialog } from './AccessibleDialog';

type ReanalyzeOption = {
  mode: ReanalyzeMode;
  label: string;
  description: string;
};

const REANALYZE_OPTIONS: ReanalyzeOption[] = [
  {
    mode: 'incremental',
    label: 'Refresh with new comments',
    description: 'Collect newly posted comments since the previous run and score them.',
  },
  {
    mode: 'full',
    label: 'Re-collect everything',
    description: 'Fetch all comments again from scratch and run full sentiment scoring.',
  },
  {
    mode: 'rescore_with_active_model',
    label: 'Re-score with the current model',
    description: 'Keep existing collected comments and re-score them under the active model version.',
  },
];

type ReanalyzeMenuProps = {
  videoId: string;
  videoTitle: string;
  isCsvDataset?: boolean;
  onRunCreated?: (run: RunBrief) => void;
  compact?: boolean;
  defaultLabel?: string;
};

export function ReanalyzeMenu({
  videoId,
  videoTitle,
  isCsvDataset = false,
  onRunCreated,
  compact = false,
  defaultLabel = 'Reanalyze',
}: ReanalyzeMenuProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedOption, setSelectedOption] = useState<ReanalyzeOption | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const visibleOptions = isCsvDataset
    ? REANALYZE_OPTIONS.filter((o) => o.mode === 'rescore_with_active_model')
    : REANALYZE_OPTIONS;

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [menuOpen]);

  const openConfirm = (option: ReanalyzeOption) => {
    setMenuOpen(false);
    setErrorMsg(null);
    setIdempotencyKey(createIdempotencyKey());
    setSelectedOption(option);
  };

  const handleConfirm = async () => {
    if (!selectedOption || submitting) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const run = await apiClient.createVideoRun(videoId, selectedOption.mode, {
        idempotencyKey,
      });
      setSelectedOption(null);
      onRunCreated?.(run);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorMsg(
          `${mapErrorCodeMessage(err.code, err.message, err.retryAfterSeconds)}${
            err.requestId ? ` (Request ID: ${err.requestId})` : ''
          }`
        );
      } else {
        setErrorMsg('Failed to queue reanalysis. Please retry.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleMenuKeyDown = (event: React.KeyboardEvent, idx: number) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      itemRefs.current[(idx + 1) % visibleOptions.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      itemRefs.current[(idx - 1 + visibleOptions.length) % visibleOptions.length]?.focus();
    }
  };

  return (
    <div ref={containerRef} className="relative inline-block text-left">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => {
          setMenuOpen((prev) => {
            const next = !prev;
            if (next) {
              window.setTimeout(() => itemRefs.current[0]?.focus(), 0);
            }
            return next;
          });
        }}
        className={`inline-flex items-center gap-1.5 rounded-xl border border-[#e8eeeb] bg-white font-medium text-[#15211d] hover:bg-[#f4f8f5] transition-colors whitespace-nowrap ${
          compact ? 'px-3 py-1.5 text-[12.5px]' : 'px-3.5 py-2 text-[13.5px]'
        }`}
      >
        <RefreshCw className="h-3.5 w-3.5 text-[#1f9d74]" aria-hidden="true" />
        <span>{defaultLabel}</span>
        <ChevronDown className="h-3.5 w-3.5 text-[#71817b]" aria-hidden="true" />
      </button>

      {menuOpen && (
        <div
          role="menu"
          aria-label={`Reanalyze options for ${videoTitle}`}
          className="absolute right-0 z-30 mt-1.5 w-72 rounded-xl border border-[#e8eeeb] bg-white p-1.5 shadow-lg"
        >
          {visibleOptions.map((option, idx) => (
            <button
              key={option.mode}
              ref={(el) => {
                itemRefs.current[idx] = el;
              }}
              type="button"
              role="menuitem"
              onKeyDown={(e) => handleMenuKeyDown(e, idx)}
              onClick={() => openConfirm(option)}
              className="w-full rounded-lg px-3 py-2 text-left transition-colors hover:bg-[#f4f8f5] focus:bg-[#f4f8f5] focus:outline-none"
            >
              <span className="block text-[13px] font-semibold text-[#15211d]">
                {option.label}
              </span>
              <span className="mt-0.5 block text-[12px] leading-snug text-[#71817b]">
                {option.description}
              </span>
            </button>
          ))}
        </div>
      )}

      <AccessibleDialog
        open={selectedOption !== null}
        onClose={() => {
          if (!submitting) setSelectedOption(null);
        }}
        title={selectedOption?.label ?? 'Confirm reanalysis'}
        description={`Video: ${videoTitle}`}
      >
        <div className="space-y-4">
          <p className="text-[14px] text-[#15211d] leading-relaxed">
            {selectedOption?.description}
          </p>
          <p className="rounded-xl border border-[#e8eeeb] bg-[#f4f8f5] px-4 py-3 text-[13px] text-[#51605b]">
            Previous results are kept in history. Selecting an earlier run remains immutable.
          </p>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-[#9c2b1e]/25 bg-[#e8893a]/12 px-4 py-3 text-[13px] text-[#9c2b1e]"
            >
              {errorMsg}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => setSelectedOption(null)}
              className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5] disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleConfirm}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1f9d74] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#198562] disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{errorMsg ? 'Retry reanalysis' : 'Start reanalysis'}</span>
            </button>
          </div>
        </div>
      </AccessibleDialog>
    </div>
  );
}
