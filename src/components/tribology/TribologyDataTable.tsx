import {
  AlertCircle,
  AlertTriangle,
  Check,
  Copy,
  FileCode2,
  Info,
} from 'lucide-react';
import { useCopyFeedback } from '../../hooks/useCopyFeedback.ts';
import {
  buildTribologyComparisonLatex,
  buildTribologyComparisonTableData,
  buildTribologyComparisonTsv,
  buildTribologyDetailsTableData,
  formatTribologyModeLabel,
  type TribologyComparisonEntry,
  type TribologyResult,
} from '../../modules/tribology/index.ts';

export interface TribologyDataTableProps {
  sampleName: string;
  result: TribologyResult;
  comparisonEntries?: readonly TribologyComparisonEntry[];
}

/**
 * Painel de diagnósticos por severidade, tabela de resultados do modo ativo
 * e tabela comparativa multi-amostra com cópia TSV e LaTeX.
 */
export function TribologyDataTable({
  sampleName,
  result,
  comparisonEntries = [],
}: TribologyDataTableProps) {
  const { copiedKey, copyWithKey } = useCopyFeedback<'comp-tsv' | 'comp-latex'>(
    2000,
  );
  const detailsTable = buildTribologyDetailsTableData(sampleName, result);
  const showComparison = comparisonEntries.length >= 2;
  const comparisonTable = showComparison
    ? buildTribologyComparisonTableData(comparisonEntries)
    : null;

  return (
    <div className="space-y-5">
      {/* Diagnósticos */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Diagnósticos — {sampleName}
          </h3>
          <span className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {formatTribologyModeLabel(result.mode)}
          </span>
        </div>

        {result.warnings.length === 0 ? (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Ensaio consistente com os critérios físicos e normativos do modo
              ativo, sem alertas de qualidade ou geometria.
            </span>
          </div>
        ) : (
          <div className="space-y-2">
            {result.warnings.map((w, idx) => {
              const isError = w.level === 'error';
              const isWarning = w.level === 'warning';
              const boxClass = isError
                ? 'border-red-200 bg-red-50/80 text-red-900 dark:border-red-900/70 dark:bg-red-950/40 dark:text-red-200'
                : isWarning
                  ? 'border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/40 dark:text-amber-200'
                  : 'border-blue-200 bg-blue-50/80 text-blue-900 dark:border-blue-900/70 dark:bg-blue-950/40 dark:text-blue-200';
              const Icon = isError
                ? AlertCircle
                : isWarning
                  ? AlertTriangle
                  : Info;

              return (
                <div
                  key={`${w.code}-${idx}`}
                  className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs leading-relaxed ${boxClass}`}
                >
                  <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <div>
                    <span className="font-mono text-[11px] font-semibold opacity-80">
                      {w.code}
                    </span>
                    <p className="mt-0.5">{w.message}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Tabela de resultados do modo ativo */}
      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {detailsTable.caption}
        </h3>
        <div className="overflow-x-auto rounded-lg border border-slate-200/80 dark:border-slate-800">
          <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
            <thead className="bg-slate-50 text-slate-600 dark:bg-[#1A2234] dark:text-slate-300">
              <tr>
                {detailsTable.headers.map((header, idx) => {
                  const align = detailsTable.alignments?.[idx] ?? 'l';
                  const alignClass =
                    align === 'r'
                      ? 'text-right'
                      : align === 'c'
                        ? 'text-center'
                        : 'text-left';
                  return (
                    <th
                      key={`${header}-${idx}`}
                      className={`px-3 py-2 font-semibold ${alignClass}`}
                    >
                      {header}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/70 dark:bg-[#111827]">
              {detailsTable.rows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className="hover:bg-slate-50/70 dark:hover:bg-[#1A2234]/40"
                >
                  {row.map((cell, cIdx) => {
                    const align = detailsTable.alignments?.[cIdx] ?? 'l';
                    const alignClass =
                      align === 'r'
                        ? 'text-right tabular-nums'
                        : align === 'c'
                          ? 'text-center tabular-nums'
                          : 'text-left';
                    return (
                      <td
                        key={cIdx}
                        className={`px-3 py-2 text-slate-800 dark:text-slate-200 ${alignClass} ${
                          cIdx === 0 ? 'font-medium' : ''
                        }`}
                      >
                        {cell}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {detailsTable.notes && detailsTable.notes.length > 0 && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {detailsTable.notes.join(' ')}
          </p>
        )}
      </section>

      {/* Tabela comparativa multi-amostra */}
      {showComparison && comparisonTable && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {comparisonTable.caption} ({comparisonEntries.length} amostras)
            </h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  void copyWithKey(
                    'comp-tsv',
                    buildTribologyComparisonTsv(comparisonEntries),
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedKey === 'comp-tsv' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedKey === 'comp-tsv' ? 'Copiado!' : 'Copiar TSV'}
              </button>
              <button
                type="button"
                onClick={() =>
                  void copyWithKey(
                    'comp-latex',
                    buildTribologyComparisonLatex(comparisonEntries),
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedKey === 'comp-latex' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <FileCode2 className="h-3.5 w-3.5" />
                )}
                {copiedKey === 'comp-latex' ? 'Copiado!' : 'Copiar LaTeX'}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200/80 dark:border-slate-800">
            <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
              <thead className="bg-slate-50 text-slate-600 dark:bg-[#1A2234] dark:text-slate-300">
                <tr>
                  {comparisonTable.headers.map((header, idx) => {
                    const align = comparisonTable.alignments?.[idx] ?? 'l';
                    const alignClass =
                      align === 'r'
                        ? 'text-right'
                        : align === 'c'
                          ? 'text-center'
                          : 'text-left';
                    return (
                      <th
                        key={`${header}-${idx}`}
                        className={`px-3 py-2 font-semibold ${alignClass}`}
                      >
                        {header}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/70 dark:bg-[#111827]">
                {comparisonTable.rows.map((row, rIdx) => (
                  <tr
                    key={rIdx}
                    className="hover:bg-slate-50/70 dark:hover:bg-[#1A2234]/40"
                  >
                    {row.map((cell, cIdx) => {
                      const align = comparisonTable.alignments?.[cIdx] ?? 'l';
                      const alignClass =
                        align === 'r'
                          ? 'text-right tabular-nums'
                          : align === 'c'
                            ? 'text-center tabular-nums'
                            : 'text-left';
                      return (
                        <td
                          key={cIdx}
                          className={`px-3 py-2 text-slate-800 dark:text-slate-200 ${alignClass} ${
                            cIdx === 0 ? 'font-medium' : ''
                          }`}
                        >
                          {cell}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
