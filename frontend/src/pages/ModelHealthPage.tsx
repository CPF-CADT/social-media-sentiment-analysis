import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Cpu, ShieldAlert, XCircle } from 'lucide-react';
import {
  apiClient,
  ApiRequestError,
  formatDateTime,
  formatNumber,
  formatPercent,
  mapErrorCodeMessage,
  SENTIMENT_DISPLAY_ORDER,
  SENTIMENT_LABELS,
} from '../api';
import { ErrorState, SkeletonBlock } from '../components/StateBlocks';

export function ModelHealthPage() {
  const modelQuery = useQuery({
    queryKey: ['model-info'],
    refetchInterval: 15000,
    queryFn: ({ signal }) => apiClient.getModel({ signal }),
  });

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => apiClient.getHealth({ signal }),
  });

  const readinessQuery = useQuery({
    queryKey: ['readiness'],
    refetchInterval: 15000,
    queryFn: ({ signal }) => apiClient.getReadiness({ signal }),
  });

  const model = modelQuery.data;
  const evalData = model?.evaluation ?? null;

  return (
    <div className="space-y-6">
      <div>
        <h1
          tabIndex={-1}
          className="font-display text-[28px] sm:text-[32px] font-bold tracking-tight text-[#15211d] focus:outline-none"
        >
          Model & Health
        </h1>
        <p className="mt-1 text-[15px] text-[#71817b]">
          Active model provenance, verified evaluation benchmarks, limitations, and backend service
          health.
        </p>
      </div>

      {/* Health & Readiness */}
      <section aria-label="Service health and readiness" className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <div className="ci-card p-6 space-y-3">
          <h2 className="font-display text-[17px] font-semibold text-[#15211d]">
            Service status
          </h2>
          {healthQuery.isLoading ? (
            <SkeletonBlock className="h-20 w-full" />
          ) : healthQuery.isError ? (
            <p className="text-[13.5px] text-[#9c2b1e]">Could not load service health.</p>
          ) : healthQuery.data ? (
            <dl className="space-y-2 text-[13.5px]">
              <div className="flex justify-between">
                <dt className="text-[#71817b]">Status</dt>
                <dd className="font-semibold text-[#15211d]">
                  {healthQuery.data.status === 'ok'
                    ? 'Service OK'
                    : healthQuery.data.status === 'degraded'
                      ? 'Degraded'
                      : 'Unavailable'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#71817b]">Inference model loaded</dt>
                <dd className="font-medium text-[#15211d]">
                  {healthQuery.data.model_loaded ? 'Yes' : 'No'}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#71817b]">Reported version</dt>
                <dd className="font-mono text-[#15211d]">
                  {healthQuery.data.model_version ?? '—'}
                </dd>
              </div>
              {Object.entries({...healthQuery.data.checks, ...healthQuery.data.workers}).map(([name,value]) => (
                <div className="flex justify-between" key={name}>
                  <dt className="capitalize">{name}{name in (healthQuery.data?.workers ?? {}) ? ' worker' : ''}</dt>
                  <dd>{value.replaceAll('_', ' ')}</dd>
                </div>
              ))}
            </dl>
          ) : null}
        </div>

        <div className="ci-card p-6 space-y-3">
          <h2 className="font-display text-[17px] font-semibold text-[#15211d]">
            Dependency readiness
          </h2>
          {readinessQuery.isLoading ? (
            <SkeletonBlock className="h-20 w-full" />
          ) : readinessQuery.isError ? (
            <p className="text-[13.5px] text-[#9c2b1e]">Readiness check unavailable.</p>
          ) : readinessQuery.data ? (
            <div className="grid grid-cols-3 gap-3 pt-1">
              {(['database', 'redis', 'inference'] as const).map((dep) => {
                const ok = readinessQuery.data.checks[dep] === 'ok';
                return (
                  <div
                    key={dep}
                    className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-3 flex flex-col items-start gap-1.5"
                  >
                    <span className="text-[12px] font-medium capitalize text-[#71817b]">
                      {dep}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 text-[13px] font-semibold ${
                        ok ? 'text-[#146c4b]' : 'text-[#9c2b1e]'
                      }`}
                    >
                      {ok ? (
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <XCircle className="h-4 w-4" aria-hidden="true" />
                      )}
                      <span>{ok ? 'OK' : 'Error'}</span>
                    </span>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>
      </section>

      {/* Model Details */}
      {modelQuery.isLoading && <SkeletonBlock className="h-72 w-full rounded-2xl" />}

      {modelQuery.isError && (
        <ErrorState
          title="Could not load model details"
          message={
            modelQuery.error instanceof ApiRequestError
              ? mapErrorCodeMessage(modelQuery.error.code, modelQuery.error.message)
              : 'Failed to retrieve model metadata.'
          }
          onRetry={() => modelQuery.refetch()}
        />
      )}

      {model && (
        <>
          <section className="ci-card p-6 space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f4f8f5] border border-[#e8eeeb] text-[#1f9d74] shrink-0">
                  <Cpu className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2 className="font-display text-[19px] font-semibold text-[#15211d]">
                    {model.name ?? 'No active model'}
                  </h2>
                  <p className="text-[13px] text-[#71817b]">
                    Version <code className="font-mono text-[#15211d]">{model.version ?? 'Unavailable'}</code> ·
                    {model.training_date && <>Trained {formatDateTime(model.training_date)} · </>}
                    Activated {model.activated_at ? formatDateTime(model.activated_at) : '—'} · Languages:{' '}
                    {model.languages.join(', ') || '—'}
                  </p>
                </div>
              </div>

              <div
                className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-[13px] font-semibold ${
                  model.target_verified
                    ? 'border-[#3dbb87]/35 bg-[#3dbb87]/12 text-[#146c4b]'
                    : 'border-[#e8893a]/35 bg-[#e8893a]/12 text-[#9c4c11]'
                }`}
              >
                {model.target_verified ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {model.target_verified && evalData
                    ? `Accuracy target of 85% verified on ${formatNumber(
                        evalData.n
                      )} human-reviewed comments`
                    : 'Accuracy target not yet verified'}
                </span>
              </div>
            </div>

            {model.target_note && (
              <p className="text-[13.5px] text-[#51605b] rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] px-4 py-3">
                {model.target_note}
              </p>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-[#e8eeeb]">
              <div className="space-y-1.5">
                <h3 className="font-display text-[15px] font-semibold text-[#15211d]">
                  How it works
                </h3>
                <p className="text-[13.5px] leading-relaxed text-[#51605b]">
                  Uses pretrained language models as feature extractors with a trained classifier on
                  top; no text is sent to external AI services.
                </p>
              </div>
              <div className="space-y-1.5">
                <h3 className="font-display text-[15px] font-semibold text-[#15211d]">
                  Known limitations
                </h3>
                <p className="text-[13.5px] leading-relaxed text-[#51605b]">
                  English only; Romanized Khmer and mixed-language comments may be mis-scored;
                  sarcasm is hard; emojis are ignored by the current model.
                </p>
              </div>
            </div>
          </section>

          {/* Evaluation Section */}
          <section aria-label="Evaluation metrics" className="ci-card p-6 space-y-5">
            <h2 className="font-display text-[18px] font-semibold text-[#15211d]">
              Evaluation metrics
            </h2>

            {!evalData ? (
              <p className="text-[14px] text-[#71817b]">
                No evaluation has been recorded for this model.
              </p>
            ) : (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-4">
                    <p className="text-[12px] font-medium text-[#71817b]">Label source & sample</p>
                    <p className="mt-1 font-display text-[15px] font-semibold text-[#15211d]">
                      {evalData.label_source}
                    </p>
                    <p className="mt-0.5 font-num text-[13px] text-[#51605b]">
                      n = {formatNumber(evalData.n)} comments
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-4">
                    <p className="text-[12px] font-medium text-[#71817b]">Accuracy (95% CI)</p>
                    <p className="mt-1 font-num text-[24px] font-bold text-[#15211d]">
                      {formatPercent(evalData.accuracy, 1)}
                    </p>
                    <p className="mt-0.5 font-num text-[12px] text-[#51605b]">
                      CI: {formatPercent(evalData.accuracy_ci_low, 1)} –{' '}
                      {formatPercent(evalData.accuracy_ci_high, 1)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-4">
                    <p className="text-[12px] font-medium text-[#71817b]">Macro F1</p>
                    <p className="mt-1 font-num text-[24px] font-bold text-[#15211d]">
                      {evalData.macro_f1.toFixed(3)}
                    </p>
                    <p className="mt-0.5 text-[12px] text-[#51605b]">
                      Evaluated {formatDateTime(evalData.evaluated_at)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#e8eeeb] bg-[#fbfcfb] p-4">
                    <p className="text-[12px] font-medium text-[#71817b]">
                      Expected Calibration Error
                    </p>
                    <p className="mt-1 font-num text-[24px] font-bold text-[#15211d]">
                      {evalData.ece !== null ? evalData.ece.toFixed(3) : '—'}
                    </p>
                    <p className="mt-0.5 text-[12px] text-[#51605b]">
                      Lower indicates better confidence calibration
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Per-class Precision / Recall / F1 */}
                  <div className="space-y-2">
                    <h3 className="font-display text-[15px] font-semibold text-[#15211d]">
                      Per-class metrics
                    </h3>
                    <div className="overflow-x-auto rounded-xl border border-[#e8eeeb]">
                      <table className="w-full border-collapse text-left text-[13.5px]">
                        <thead>
                          <tr className="border-b border-[#e8eeeb] bg-[#f4f8f5] text-[12px] font-medium text-[#71817b]">
                            <th scope="col" className="py-2.5 pl-4 pr-3">Class</th>
                            <th scope="col" className="py-2.5 px-3 text-right">Precision</th>
                            <th scope="col" className="py-2.5 px-3 text-right">Recall</th>
                            <th scope="col" className="py-2.5 pl-3 pr-4 text-right">F1</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#e8eeeb]">
                          {SENTIMENT_DISPLAY_ORDER.map((sentiment) => {
                            const row = evalData.per_class[sentiment];
                            return (
                              <tr key={sentiment}>
                                <th scope="row" className="py-2.5 pl-4 pr-3 font-medium text-[#15211d]">
                                  {SENTIMENT_LABELS[sentiment]}
                                </th>
                                <td className="py-2.5 px-3 text-right font-num">
                                  {formatPercent(row.precision, 1)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-num">
                                  {formatPercent(row.recall, 1)}
                                </td>
                                <td className="py-2.5 pl-3 pr-4 text-right font-num font-semibold">
                                  {formatPercent(row.f1, 1)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Confusion Matrix */}
                  <div className="space-y-2">
                    <h3 className="font-display text-[15px] font-semibold text-[#15211d]">
                      Confusion matrix (actual rows × predicted columns)
                    </h3>
                    <div className="overflow-x-auto rounded-xl border border-[#e8eeeb]">
                      <table className="w-full border-collapse text-left text-[13.5px]">
                        <caption className="sr-only">
                          Confusion matrix showing actual Negative, Neutral, and Positive comment
                          labels in rows against model predictions in columns.
                        </caption>
                        <thead>
                          <tr className="border-b border-[#e8eeeb] bg-[#f4f8f5] text-[12px] font-medium text-[#71817b]">
                            <th scope="col" className="py-2.5 pl-4 pr-3">Actual \ Predicted</th>
                            <th scope="col" className="py-2.5 px-3 text-right">Negative</th>
                            <th scope="col" className="py-2.5 px-3 text-right">Neutral</th>
                            <th scope="col" className="py-2.5 pl-3 pr-4 text-right">Positive</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#e8eeeb]">
                          {(['Negative', 'Neutral', 'Positive'] as const).map((label, rIdx) => {
                            const row = evalData.confusion[rIdx] ?? [0, 0, 0];
                            return (
                              <tr key={label}>
                                <th scope="row" className="py-2.5 pl-4 pr-3 font-medium text-[#15211d]">
                                  {label}
                                </th>
                                {[0, 1, 2].map((cIdx) => (
                                  <td
                                    key={cIdx}
                                    className={`py-2.5 px-3 text-right font-num ${
                                      rIdx === cIdx
                                        ? 'font-semibold text-[#146c4b] bg-[#3dbb87]/8'
                                        : 'text-[#51605b]'
                                    }`}
                                  >
                                    {formatNumber(row[cIdx] ?? 0)}
                                  </td>
                                ))}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <p className="text-[12px] text-[#71817b]">
                      Diagonal cells highlight correct predictions; off-diagonal cells show
                      cross-class confusion counts.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
