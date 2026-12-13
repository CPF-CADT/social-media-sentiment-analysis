import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Info, Loader2 } from 'lucide-react';
import {
  apiClient,
  ApiRequestError,
  createIdempotencyKey,
  mapErrorCodeMessage,
  type ValidateVideoItem,
} from '../api';
import { AccessibleDialog } from './AccessibleDialog';

type OnboardingModalProps = {
  open: boolean;
  onCompleted: () => void;
};

export function OnboardingModal({ open, onCompleted }: OnboardingModalProps) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [urlInput, setUrlInput] = useState('');
  const [validationResult, setValidationResult] = useState<ValidateVideoItem | null>(null);
  const [validating, setValidating] = useState(false);
  const [submittingVideo, setSubmittingVideo] = useState(false);
  const [queuedNotice, setQueuedNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);

  const completeOnboarding = async () => {
    setFinishing(true);
    setErrorMsg(null);
    try {
      await apiClient.updateMe({ onboarding_completed: true });
      void queryClient.invalidateQueries({ queryKey: ['me'] });
      onCompleted();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiRequestError
          ? mapErrorCodeMessage(err.code, err.message)
          : 'Could not save onboarding state.'
      );
    } finally {
      setFinishing(false);
    }
  };

  const handleValidateUrl = async () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    setValidating(true);
    setErrorMsg(null);
    setValidationResult(null);
    try {
      const res = await apiClient.validateVideos([trimmed]);
      setValidationResult(res.results[0] ?? null);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiRequestError
          ? mapErrorCodeMessage(err.code, err.message)
          : 'Could not validate link.'
      );
    } finally {
      setValidating(false);
    }
  };

  const handleQueueFirstVideo = async () => {
    if (!validationResult || validationResult.status !== 'valid') return;
    setSubmittingVideo(true);
    setErrorMsg(null);
    try {
      await apiClient.addVideos([validationResult.input], true, {
        idempotencyKey: createIdempotencyKey(),
      });
      setQueuedNotice(`Queued "${validationResult.title ?? validationResult.input}" for analysis.`);
      void queryClient.invalidateQueries({ queryKey: ['videos'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
      setStep(3);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiRequestError
          ? mapErrorCodeMessage(err.code, err.message)
          : 'Could not queue video.'
      );
    } finally {
      setSubmittingVideo(false);
    }
  };

  return (
    <AccessibleDialog
      open={open}
      onClose={() => {
        if (!finishing) void completeOnboarding();
      }}
      title="Welcome to Creator Insights"
      description={`Step ${step} of 3`}
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-5">
        <div className="flex gap-2" role="progressbar" aria-label="Onboarding progress" aria-valuemin={1} aria-valuemax={3} aria-valuenow={step}>
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className={`h-1.5 flex-1 rounded-full ${
                idx <= step ? 'bg-[#1f9d74]' : 'bg-[#e8eeeb]'
              }`}
            />
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <h3 className="font-display text-[17px] font-semibold text-[#15211d]">
              How Creator Insights works
            </h3>
            <p className="text-[14px] leading-relaxed text-[#51605b]">
              Submit authorized YouTube videos or CSV comment exports to track Positive, Neutral,
              and Negative audience sentiment, inspect recurring topics, and export evidence-backed
              reports.
            </p>
            <div className="flex items-start gap-3 rounded-xl border border-[#e8eeeb] bg-[#f4f8f5] p-4">
              <Info className="h-5 w-5 text-[#1f9d74] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-[13.5px] leading-relaxed text-[#15211d]">
                Analyses cover public YouTube comments. The model understands English; other scripts
                are reported as unsupported, not guessed.
              </p>
            </div>
            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                disabled={finishing}
                onClick={completeOnboarding}
                className="text-[13.5px] font-medium text-[#71817b] hover:text-[#15211d]"
              >
                Skip setup
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="rounded-xl bg-[#1f9d74] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#198562]"
              >
                Continue
              </button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <h3 className="font-display text-[17px] font-semibold text-[#15211d]">
              Add your first YouTube video (optional)
            </h3>
            <p className="text-[13.5px] text-[#71817b]">
              Analyze YouTube comments you are authorized to process, or skip and add videos later.
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <label htmlFor="onboarding-video-url" className="sr-only">
                YouTube video URL
              </label>
              <input
                id="onboarding-video-url"
                type="url"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="flex-1 rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3.5 py-2 text-[13.5px] text-[#15211d] focus:border-[#1f9d74] focus:bg-white focus:outline-none"
              />
              <button
                type="button"
                disabled={!urlInput.trim() || validating}
                onClick={handleValidateUrl}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5] disabled:opacity-50"
              >
                {validating && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>Check link</span>
              </button>
            </div>

            {validationResult && (
              <div className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-3.5 text-[13px]">
                <p className="font-semibold text-[#15211d]">
                  Status: {validationResult.status.replace(/_/g, ' ')}
                </p>
                {validationResult.title && (
                  <p className="mt-0.5 text-[#51605b]">{validationResult.title}</p>
                )}
                {validationResult.status === 'valid' && (
                  <button
                    type="button"
                    disabled={submittingVideo}
                    onClick={handleQueueFirstVideo}
                    className="mt-3 inline-flex items-center gap-2 rounded-lg bg-[#1f9d74] px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-[#198562] disabled:opacity-50"
                  >
                    {submittingVideo && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    )}
                    <span>Queue for analysis</span>
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5]"
              >
                Back
              </button>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={completeOnboarding}
                  className="text-[13.5px] font-medium text-[#71817b] hover:text-[#15211d]"
                >
                  Skip
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="rounded-xl bg-[#1f9d74] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#198562]"
                >
                  Next
                </button>
              </div>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-6 w-6 text-[#1f9d74] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h3 className="font-display text-[17px] font-semibold text-[#15211d]">
                  You are ready to explore Creator Insights
                </h3>
                <p className="mt-1 text-[13.5px] text-[#51605b]">
                  {queuedNotice ??
                    'Use Overview, My Videos, Comment Explorer, and Compare to track audience sentiment over time.'}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5]"
              >
                Back
              </button>
              <button
                type="button"
                disabled={finishing}
                onClick={completeOnboarding}
                className="inline-flex items-center gap-2 rounded-xl bg-[#1f9d74] px-5 py-2 text-[13.5px] font-medium text-white hover:bg-[#198562] disabled:opacity-50"
              >
                {finishing && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>Finish setup</span>
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <p role="alert" className="text-[13px] font-medium text-[#9c2b1e]">
            {errorMsg}
          </p>
        )}
      </div>
    </AccessibleDialog>
  );
}
