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
  buildXyFitComparisonLatex,
  buildXyFitComparisonTableData,
  buildXyFitComparisonTsv,
  buildXyFitDetailsLatex,
  buildXyFitDetailsTableData,
  buildXyFitDetailsTsv,
  formatXyFitModeLabel,
  type XyFitComparisonEntry,
  type XyFitResult,
} from '../../modules/xyfit/index.ts';

export interface XyFitDataTableProps {
  sampleName: string;
  result: XyFitResult;
  comparisonEntries?: readonly XyFitComparisonEntry[];
}

function fmtPt(v: number | null | undefined, dec = 4): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

/**
 * Painel de diagnósticos por severidade, tabelas detalhadas por modo
 * e tabela comparativa multi-análise com cópia rápida TSV e LaTeX.
 */
export function XyFitDataTable({
  sampleName,
  result,
  comparisonEntries = [],
}: XyFitDataTableProps) {
  const { copiedKey, copyWithKey } = useCopyFeedback<
    'det-tsv' | 'det-latex' | 'comp-tsv' | 'comp-latex'
  >(2000);

  const detailsTable = buildXyFitDetailsTableData(sampleName, result);
  const showComparison = comparisonEntries.length >= 2;
  const comparisonTable = showComparison
    ? buildXyFitComparisonTableData(comparisonEntries)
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
            {formatXyFitModeLabel(result.mode)}
          </span>
        </div>

        {result.warnings.length === 0 ? (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {result.mode === 'regression'
                ? 'Ajuste consistente com os critérios estatísticos (sem alertas de χ²_red, outliers ou singularidade).'
                : result.mode === 'gum_budget'
                  ? 'Balanço ISO GUM consistente (repetibilidade adequada e sem fonte excessivamente dominante).'
                  : 'Propagação analítica ISO GUM consistente, sem alertas de domínio ou condicionamento.'}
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

      {/* Tabela principal do modo ativo com cópia TSV / LaTeX */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {detailsTable.caption}
          </h3>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                void copyWithKey(
                  'det-tsv',
                  buildXyFitDetailsTsv(sampleName, result),
                )
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedKey === 'det-tsv' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedKey === 'det-tsv' ? 'Copiado!' : 'TSV'}
            </button>
            <button
              type="button"
              onClick={() =>
                void copyWithKey(
                  'det-latex',
                  buildXyFitDetailsLatex(sampleName, result),
                )
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedKey === 'det-latex' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <FileCode2 className="h-3.5 w-3.5" />
              )}
              {copiedKey === 'det-latex' ? 'Copiado!' : 'LaTeX'}
            </button>
          </div>
        </div>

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

      {/* Tabela de pontos e resíduos padronizados z_i no modo regression */}
      {result.mode === 'regression' &&
        result.regression &&
        result.regression.valid &&
        result.regression.points.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Pontos Experimentais, Preditos e Resíduos Padronizados (z_i)
            </h3>
            <div className="max-h-72 overflow-auto rounded-lg border border-slate-200/80 dark:border-slate-800">
              <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
                <thead className="sticky top-0 bg-slate-50 text-slate-600 dark:bg-[#1A2234] dark:text-slate-300">
                  <tr>
                    <th className="px-2.5 py-2 text-center font-semibold">#</th>
                    <th className="px-2.5 py-2 text-right font-semibold">X</th>
                    <th className="px-2.5 py-2 text-right font-semibold">Y</th>
                    <th className="px-2.5 py-2 text-right font-semibold">σ_eff</th>
                    <th className="px-2.5 py-2 text-right font-semibold">
                      Y_pred
                    </th>
                    <th className="px-2.5 py-2 text-right font-semibold">
                      Resíduo (e_i)
                    </th>
                    <th className="px-2.5 py-2 text-right font-semibold">z_i</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/70 dark:bg-[#111827]">
                  {result.regression.points.map((pt) => {
                    const isOutlier = Math.abs(pt.standardizedResidual) > 3;
                    return (
                      <tr
                        key={pt.index}
                        className={
                          isOutlier
                            ? 'bg-red-50/70 dark:bg-red-950/30'
                            : 'hover:bg-slate-50/70 dark:hover:bg-[#1A2234]/40'
                        }
                      >
                        <td className="px-2.5 py-1.5 text-center tabular-nums text-slate-500">
                          {pt.index + 1}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                          {fmtPt(pt.x, 4)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                          {fmtPt(pt.y, 4)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                          {fmtPt(pt.sigmaEffective, 4)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                          {fmtPt(pt.yPredicted, 4)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                          {fmtPt(pt.residual, 4)}
                        </td>
                        <td
                          className={`px-2.5 py-1.5 text-right tabular-nums font-semibold ${
                            isOutlier
                              ? 'text-red-700 dark:text-red-400'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {fmtPt(pt.standardizedResidual, 2)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

      {/* Tabela comparativa multi-análise */}
      {showComparison && comparisonTable && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {comparisonTable.caption} ({comparisonEntries.length} análises)
            </h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  void copyWithKey(
                    'comp-tsv',
                    buildXyFitComparisonTsv(comparisonEntries),
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedKey === 'comp-tsv' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedKey === 'comp-tsv' ? 'Copiado!' : 'TSV'}
              </button>
              <button
                type="button"
                onClick={() =>
                  void copyWithKey(
                    'comp-latex',
                    buildXyFitComparisonLatex(comparisonEntries),
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedKey === 'comp-latex' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <FileCode2 className="h-3.5 w-3.5" />
                )}
                {copiedKey === 'comp-latex' ? 'Copiado!' : 'LaTeX'}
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
