import { useState, type ReactNode } from 'react';
import { BarChart3, Table2 } from 'lucide-react';

export type ChartTableColumn<T> = {
  key: string;
  header: string;
  align?: 'left' | 'right';
  render: (row: T) => string | number;
};

type ChartTableToggleProps<T> = {
  title: string;
  subtitle?: string;
  summaryText: string;
  rows: T[];
  columns: ChartTableColumn<T>[];
  rowKey: (row: T, idx: number) => string;
  headerExtra?: ReactNode;
  children: ReactNode;
};

export function ChartTableToggle<T>({
  title,
  subtitle,
  summaryText,
  rows,
  columns,
  rowKey,
  headerExtra,
  children,
}: ChartTableToggleProps<T>) {
  const [showTable, setShowTable] = useState(false);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-display text-[18px] font-semibold text-[#15211d]">{title}</h2>
          {subtitle && <p className="mt-1 text-[13px] text-[#71817b]">{subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {headerExtra}
          {rows.length > 0 && (
            <button
              type="button"
              onClick={() => setShowTable((prev) => !prev)}
              aria-pressed={showTable}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#e8eeeb] bg-[#fbfcfb] px-3 py-1.5 text-[12px] font-medium text-[#15211d] hover:bg-[#f4f8f5] transition-colors whitespace-nowrap"
            >
              {showTable ? (
                <>
                  <BarChart3 className="h-3.5 w-3.5 text-[#1f9d74]" aria-hidden="true" />
                  <span>Show chart</span>
                </>
              ) : (
                <>
                  <Table2 className="h-3.5 w-3.5 text-[#1f9d74]" aria-hidden="true" />
                  <span>Show data table</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>

      <p className="sr-only">{summaryText}</p>

      {showTable && rows.length > 0 ? (
        <div className="overflow-x-auto rounded-xl border border-[#e8eeeb]">
          <table className="w-full border-collapse text-left text-[13px]">
            <caption className="sr-only">{title} data table</caption>
            <thead>
              <tr className="border-b border-[#e8eeeb] bg-[#f4f8f5] text-[12px] font-medium text-[#71817b]">
                {columns.map((col) => (
                  <th
                    key={col.key}
                    scope="col"
                    className={`px-4 py-2.5 font-medium ${
                      col.align === 'right' ? 'text-right' : 'text-left'
                    }`}
                  >
                    {col.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e8eeeb] bg-white">
              {rows.map((row, idx) => (
                <tr key={rowKey(row, idx)}>
                  {columns.map((col) => (
                    <td
                      key={col.key}
                      className={`px-4 py-2.5 text-[#15211d] ${
                        col.align === 'right' ? 'text-right font-num' : 'text-left'
                      }`}
                    >
                      {col.render(row)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div role="region" aria-label={`${title}: ${summaryText}`}>
          {children}
        </div>
      )}
    </div>
  );
}
