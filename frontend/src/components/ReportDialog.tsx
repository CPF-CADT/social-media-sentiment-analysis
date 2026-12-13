import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, FileDown, Loader2 } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  apiClient,
  ApiRequestError,
  createIdempotencyKey,
  formatDateTime,
  mapErrorCodeMessage,
  type CreateReportRequest,
  type Report,
} from '../api';
import { AccessibleDialog } from './AccessibleDialog';

type ReportDialogProps = {
  open: boolean;
  onClose: () => void;
  allowedKinds: CreateReportRequest['kind'][];
  defaultKind?: CreateReportRequest['kind'];
  runIds: string[];
  runLabel: string;
  modelVersion?: string | null;
  runDateIso?: string | null;
  coverageText?: string | null;
  caveats?: string[];
  filters?: Record<string, unknown>;
  filterSummary?: string | null;
};

const KIND_LABELS: Record<CreateReportRequest['kind'], string> = {
  pdf_summary: 'PDF Executive Summary',
  csv_summary: 'CSV Summary Table',
  csv_comments: 'CSV Filtered Comments Export',
  pdf_comparison: 'PDF Comparison Report',
};

export function ReportDialog({
  open,
  onClose,
  allowedKinds,
  defaultKind,
  runIds,
  runLabel,
  modelVersion,
  runDateIso,
  coverageText,
  caveats = [],
  filters,
  filterSummary,
}: ReportDialogProps) {
  const queryClient = useQueryClient();
  const [kind, setKind] = useState<CreateReportRequest['kind']>(
    defaultKind ?? allowedKinds[0] ?? 'pdf_summary'
  );
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createdReport, setCreatedReport] = useState<Report | null>(null);

  const modelQuery = useQuery({
    queryKey: ['model-info'],
    queryFn: () => apiClient.getModel(),
    enabled: open,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (open) {
      setKind(defaultKind ?? allowedKinds[0] ?? 'pdf_summary');
      setIdempotencyKey(createIdempotencyKey());
      setErrorMsg(null);
      setCreatedReport(null);
    }
  }, [open, defaultKind, allowedKinds]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || runIds.length === 0) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const report = await apiClient.createReport(
        {
          kind,
          run_ids: runIds,
          filters,
        },
        { idempotencyKey }
      );
      setCreatedReport(report);
      void queryClient.invalidateQueries({ queryKey: ['reports'] });
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorMsg(
          `${mapErrorCodeMessage(err.code, err.message, err.retryAfterSeconds)}${
            err.requestId ? ` (Request ID: ${err.requestId})` : ''
          }`
        );
      } else {
        setErrorMsg('Could not submit report request.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AccessibleDialog
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Create report"
      description="Server-generated export with provenance and applied filters."
    >
      {createdReport ? (
        <div role="status" className="space-y-4">
          <div className="rounded-xl border border-[#1f9d74]/25 bg-[#1f9d74]/8 p-4 space-y-1.5">
            <p className="text-[14px] font-semibold text-[#146c4b]">
              Report queued ({KIND_LABELS[createdReport.kind as CreateReportRequest['kind']] ?? createdReport.kind})
            </p>
            <p className="text-[13px] text-[#51605b]">
              Report ID <code className="font-mono">{createdReport.id}</code> is generating on the server.
              {createdReport.row_limit
                ? ` Export limit: up to ${createdReport.row_limit.toLocaleString()} rows.`
                : ''}
            </p>
          </div>
          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5]"
            >
              Close
            </button>
            <Link
              to="/reports"
              onClick={onClose}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1f9d74] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#198562]"
            >
              <FileDown className="h-4 w-4" aria-hidden="true" />
              <span>View in Reports</span>
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="report-kind-select"
              className="block text-[13px] font-semibold text-[#15211d]"
            >
              Report format
            </label>
            <select
              id="report-kind-select"
              value={kind}
              onChange={(e) => setKind(e.target.value as CreateReportRequest['kind'])}
              className="mt-1.5 w-full rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-3.5 py-2.5 text-[14px] text-[#15211d] focus:border-[#1f9d74] focus:bg-white focus:outline-none"
            >
              {allowedKinds.map((opt) => (
                <option key={opt} value={opt}>
                  {KIND_LABELS[opt]}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-4 space-y-2 text-[13px]">
            <p className="font-semibold text-[#15211d]">Included provenance & scope</p>
            <dl className="space-y-1 text-[#51605b]">
              <div className="flex justify-between gap-3">
                <dt>Target:</dt>
                <dd className="font-medium text-[#15211d] text-right">{runLabel}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt>Run IDs:</dt>
                <dd className="font-mono text-[#15211d] text-right">{runIds.join(', ')}</dd>
              </div>
              {modelVersion && (
                <div className="flex justify-between gap-3">
                  <dt>Model version:</dt>
                  <dd className="font-mono text-[#15211d]">{modelVersion}</dd>
                </div>
              )}
              {runDateIso && (
                <div className="flex justify-between gap-3">
                  <dt>Run completed:</dt>
                  <dd className="text-[#15211d]">{formatDateTime(runDateIso)}</dd>
                </div>
              )}
              {coverageText && (
                <div className="flex justify-between gap-3">
                  <dt>Coverage:</dt>
                  <dd className="text-[#15211d] text-right">{coverageText}</dd>
                </div>
              )}
              {filterSummary && (
                <div className="flex justify-between gap-3">
                  <dt>Filters:</dt>
                  <dd className="text-[#15211d] text-right">{filterSummary}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt>Export row limit:</dt>
                <dd className="text-[#15211d]">Up to 100,000 rows</dd>
              </div>
            </dl>
          </div>

          {caveats.length > 0 && (
            <div className="rounded-xl border border-[#e8893a]/35 bg-[#e8893a]/10 p-3.5 text-[12.5px] text-[#9c4c11] space-y-1">
              <p className="font-semibold">Included caveats</p>
              <ul className="list-disc pl-4 space-y-0.5">
                {caveats.map((c, idx) => (
                  <li key={idx}>{c}</li>
                ))}
              </ul>
            </div>
          )}

          {modelQuery.data && !modelQuery.data.target_verified && (
            <div className="flex items-start gap-2.5 rounded-xl border border-[#e8893a]/35 bg-[#e8893a]/10 p-3.5 text-[12.5px] text-[#9c4c11]">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <p className="font-semibold">Accuracy target not yet verified</p>
                <p className="mt-0.5">
                  {modelQuery.data.target_note ??
                    'This model has not been verified against the human-adjudicated accuracy target.'}
                </p>
              </div>
            </div>
          )}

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
              onClick={onClose}
              className="rounded-xl border border-[#e8eeeb] bg-white px-4 py-2 text-[13.5px] font-medium text-[#15211d] hover:bg-[#f4f8f5]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || runIds.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-[#1f9d74] px-4 py-2 text-[13.5px] font-medium text-white hover:bg-[#198562] disabled:opacity-50"
            >
              {submitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{errorMsg ? 'Retry export' : 'Generate report'}</span>
            </button>
          </div>
        </form>
      )}
    </AccessibleDialog>
  );
}
