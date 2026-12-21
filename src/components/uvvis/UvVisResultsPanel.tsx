import { Check, Copy, Download } from 'lucide-react';
import { useState } from 'react';
import {
  buildLatexTable,
  buildTsvTable,
  sanitizeFileNameBase,
  triggerBlobDownload,
  type ScientificTableData,
} from '../../core/export/index.ts';
import type { AnalysisWarning } from '../../core/types/index.ts';
import { useCopyFeedback } from '../../hooks/useCopyFeedback.ts';
import {
  buildUvVisBatchTableData,
  buildUvVisProcessedCsv,
  buildUvVisSingleTableData,
  getTaucTransitionInfo,
  type UvVisBatchItem,
  type UvVisBatchSummary,
  type UvVisComputeResult,
  type UvVisParams,
} from '../../modules/uvvis/index.ts';
import { WarningsPanel } from '../results/WarningsPanel.tsx';
import { formatDisplayNumber } from '../upload/localeNumber.ts';

export interface UvVisResultsPanelProps {
  sampleName: string;
  params: UvVisParams;
  result: UvVisComputeResult | null;
  parserWarnings: readonly AnalysisWarning[];
  computeError: string | null;
  batchItems: readonly UvVisBatchItem[];
  batchSummary: UvVisBatchSummary | null;
}

function formatMeanStd(
  mean: number | null,
  std: number | null,
  decimals: number,
  unit = '',
): string {
  if (mean === null) return '—';
  const suffix = unit ? ` ${unit}` : '';
  if (std === null) return `${formatDisplayNumber(mean, decimals)}${suffix}`;
  return `${formatDisplayNumber(mean, decimals)} ± ${formatDisplayNumber(std, decimals)}${suffix}`;
}

/**
 * Painel de KPIs, avisos diagnósticos, lista de picos e tabela estatística de lote UV-Vis.
 */
export function UvVisResultsPanel({
  sampleName,
  params,
  result,
  parserWarnings,
  computeError,
  batchItems,
  batchSummary,
}: UvVisResultsPanelProps) {
  const { copiedKey, copyWithKey } = useCopyFeedback<
    'tsv' | 'latex' | 'single-tsv' | 'single-latex'
  >(2000);
  const [showAllPeaks, setShowAllPeaks] = useState(false);

  const combinedWarnings: AnalysisWarning[] = [
    ...parserWarnings,
    ...(result?.warnings.map((w) => ({
      level: w.severity,
      code: w.code,
      message: w.message,
    })) ?? []),
    ...(computeError
      ? [
          {
            level: 'error' as const,
            code: 'COMPUTATION_ERROR',
            message: computeError,
          },
        ]
      : []),
  ];

  const buildBatchTableData = (): ScientificTableData | null => {
    if (!batchSummary || batchItems.length < 2) return null;
    return buildUvVisBatchTableData(batchItems, batchSummary);
  };

  const tauc = result?.tauc ?? null;
  const transitionLabel = getTaucTransitionInfo(params.taucTransition).label;

  const handleExportProcessedCsv = () => {
    if (!result || result.pointCount === 0) return;
    const content = buildUvVisProcessedCsv(sampleName, params, result, 'pt-BR');
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const baseName = sanitizeFileNameBase(sampleName, 'espectro_uvvis');
    triggerBlobDownload(blob, `${baseName}_processado.csv`);
  };

  return (
    <div className="space-y-4">
      {/* KPIs da amostra ativa */}
      {result && (
        <section aria-label="Indicadores principais UV-Vis" className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
              Indicadores — {sampleName}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  const tableData = buildUvVisSingleTableData(sampleName, params, result);
                  void copyWithKey('single-tsv', buildTsvTable(tableData));
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedKey === 'single-tsv' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span className="text-emerald-700 dark:text-emerald-300">Copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Word / Excel</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => {
                  const tableData = buildUvVisSingleTableData(sampleName, params, result);
                  void copyWithKey('single-latex', buildLatexTable(tableData));
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedKey === 'single-latex' ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                    <span className="text-emerald-700 dark:text-emerald-300">Copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>LaTeX</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleExportProcessedCsv}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Exportar CSV processado</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {/* Band Gap Eg */}
            <div className="rounded-lg border border-slate-200/80 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
              <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
                Band Gap Óptico (E<sub>g</sub>)
              </div>
              {tauc ? (
                <>
                  <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-blue-700 dark:text-sky-400">
                    {formatDisplayNumber(tauc.bandGapEv, 3)}{' '}
                    <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                      eV
                    </span>
                  </div>
                  <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                    ± {formatDisplayNumber(tauc.bandGapUncertaintyEv, 3)} eV · R² ={' '}
                    {formatDisplayNumber(tauc.r2, 4)}
                  </div>
                  <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
                    {tauc.isAutoRange ? 'Janela automática' : 'Janela manual'} ·{' '}
                    {tauc.baselineMode === 'makula'
                      ? 'Makuła 2018'
                      : 'Eixo zero'}{' '}
                    · {tauc.fitPointCount} pts ({transitionLabel})
                  </div>
                </>
              ) : (
                <>
                  <div className="mt-1.5 text-base font-semibold text-slate-500 dark:text-slate-400">
                    {params.taucEnabled ? 'Não determinado' : 'Desativado'}
                  </div>
                  <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                    {params.taucEnabled
                      ? 'Ajuste a janela em eV nos parâmetros.'
                      : 'Ative o Tauc Plot na barra lateral.'}
                  </div>
                </>
              )}
            </div>

            {/* Pico principal lambda_max */}
            <div className="rounded-lg border border-slate-200/80 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
              <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
                Pico Principal (λ<sub>max</sub>)
              </div>
              {result.lambdaMaxNm !== null && result.peakValue !== null ? (
                <>
                  <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                    {formatDisplayNumber(result.lambdaMaxNm, 1)}{' '}
                    <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                      nm
                    </span>
                  </div>
                  <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                    Intensidade: {formatDisplayNumber(result.peakValue, 4)} u.a.
                  </div>
                  <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
                    hν = {formatDisplayNumber(1239.841984 / result.lambdaMaxNm, 3)} eV
                  </div>
                </>
              ) : (
                <div className="mt-1.5 text-base font-semibold text-slate-500 dark:text-slate-400">
                  —
                </div>
              )}
            </div>

            {/* Espectro & Normalização */}
            <div className="rounded-lg border border-slate-200/80 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
              <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
                Espectro &amp; Normalização
              </div>
              <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                {result.pointCount}{' '}
                <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  pontos
                </span>
              </div>
              <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                {result.signalLabel}
              </div>
              <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
                {result.wasReversed
                  ? 'λ invertido normalizado'
                  : 'Ordem λ crescente'}
                {result.duplicateXCount > 0
                  ? ` · ${result.duplicateXCount} duplicatas agrupadas`
                  : ''}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Avisos diagnósticos priorizados logo abaixo dos KPIs */}
      <WarningsPanel warnings={combinedWarnings} />

      {/* Lista de picos detectados (quando houver múltiplos picos) */}
      {result &&
        result.peaks.length > 1 &&
        (() => {
          const sortedPeaks = [...result.peaks].sort(
            (a, b) => b.prominence - a.prominence || b.value - a.value,
          );
          const visiblePeaks = showAllPeaks
            ? sortedPeaks
            : sortedPeaks.slice(0, 8);
          const hasHiddenPeaks = sortedPeaks.length > 8;

          return (
            <section className="rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Picos de absorção detectados ({result.peaks.length})
                </h3>
                {hasHiddenPeaks && (
                  <button
                    type="button"
                    onClick={() => setShowAllPeaks((prev) => !prev)}
                    className="rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    {showAllPeaks
                      ? 'Mostrar menos'
                      : `Mostrar todos (${sortedPeaks.length})`}
                  </button>
                )}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-300">
                      <th className="py-1.5 pr-3">#</th>
                      <th className="py-1.5 pr-3 text-right">λ (nm)</th>
                      <th className="py-1.5 pr-3 text-right">hν (eV)</th>
                      <th className="py-1.5 pr-3 text-right">Intensidade</th>
                      <th className="py-1.5 text-right">Proeminência</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums text-xs dark:divide-slate-800/80">
                    {visiblePeaks.map((peak, idx) => (
                      <tr
                        key={`${peak.wavelengthNm}-${idx}`}
                        className="text-slate-700 dark:text-slate-200"
                      >
                        <td className="py-1.5 pr-3 font-medium">{idx + 1}</td>
                        <td className="py-1.5 pr-3 text-right font-semibold">
                          {formatDisplayNumber(peak.wavelengthNm, 1)}
                        </td>
                        <td className="py-1.5 pr-3 text-right">
                          {formatDisplayNumber(peak.energyEv, 3)}
                        </td>
                        <td className="py-1.5 pr-3 text-right">
                          {formatDisplayNumber(peak.value, 4)}
                        </td>
                        <td className="py-1.5 text-right">
                          {formatDisplayNumber(peak.prominence, 4)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })()}

      {/* Resumo estatístico do lote */}
      {batchSummary && batchItems.length >= 2 && (
        <section className="rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
                Resumo Estatístico do Lote ({batchSummary.sampleCount} amostras)
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Média, desvio-padrão amostral (n − 1) e coeficiente de variação (CV%).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const tableData = buildBatchTableData();
                  if (tableData) {
                    void copyWithKey('tsv', buildTsvTable(tableData));
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedKey === 'tsv' ? (
                  <>
                    <Check
                      className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span className="text-emerald-700 dark:text-emerald-300">
                      Copiado!
                    </span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copiar Word/Excel</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  const tableData = buildBatchTableData();
                  if (tableData) {
                    void copyWithKey('latex', buildLatexTable(tableData));
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedKey === 'latex' ? (
                  <>
                    <Check
                      className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                      aria-hidden="true"
                    />
                    <span className="text-emerald-700 dark:text-emerald-300">
                      Copiado!
                    </span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copiar LaTeX</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-300">
                  <th className="py-2 pr-3">Amostra</th>
                  <th className="py-2 pr-3 text-right">E<sub>g</sub> (eV)</th>
                  <th className="py-2 pr-3 text-right">R²</th>
                  <th className="py-2 pr-3 text-right">λ<sub>max</sub> (nm)</th>
                  <th className="py-2 text-right">Pico (u.a.)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums text-xs dark:divide-slate-800/80">
                {batchItems.map((item) => (
                  <tr
                    key={item.id}
                    className="text-slate-700 dark:text-slate-200"
                  >
                    <td className="py-2 pr-3 font-medium">{item.name}</td>
                    <td className="py-2 pr-3 text-right">
                      {item.result.tauc
                        ? formatDisplayNumber(item.result.tauc.bandGapEv, 3)
                        : '—'}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {item.result.tauc
                        ? formatDisplayNumber(item.result.tauc.r2, 4)
                        : '—'}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {item.result.lambdaMaxNm !== null
                        ? formatDisplayNumber(item.result.lambdaMaxNm, 1)
                        : '—'}
                    </td>
                    <td className="py-2 text-right">
                      {item.result.peakValue !== null
                        ? formatDisplayNumber(item.result.peakValue, 4)
                        : '—'}
                    </td>
                  </tr>
                ))}

                <tr className="bg-slate-50/80 font-semibold text-slate-900 dark:bg-[#1A2234]/60 dark:text-slate-100">
                  <td className="py-2 pr-3">Média ± DP (n − 1)</td>
                  <td className="py-2 pr-3 text-right">
                    {formatMeanStd(
                      batchSummary.bandGapEv.mean,
                      batchSummary.bandGapEv.sampleStdDev,
                      3,
                    )}
                  </td>
                  <td className="py-2 pr-3 text-right">—</td>
                  <td className="py-2 pr-3 text-right">
                    {formatMeanStd(
                      batchSummary.lambdaMaxNm.mean,
                      batchSummary.lambdaMaxNm.sampleStdDev,
                      1,
                    )}
                  </td>
                  <td className="py-2 text-right">
                    {formatMeanStd(
                      batchSummary.peakValue.mean,
                      batchSummary.peakValue.sampleStdDev,
                      4,
                    )}
                  </td>
                </tr>

                <tr className="bg-slate-50/50 font-medium text-slate-700 dark:bg-[#1A2234]/40 dark:text-slate-300">
                  <td className="py-2 pr-3">CV (%)</td>
                  <td className="py-2 pr-3 text-right">
                    {batchSummary.bandGapEv.cvPercent !== null
                      ? `${formatDisplayNumber(batchSummary.bandGapEv.cvPercent, 2)} %`
                      : '—'}
                  </td>
                  <td className="py-2 pr-3 text-right">—</td>
                  <td className="py-2 pr-3 text-right">
                    {batchSummary.lambdaMaxNm.cvPercent !== null
                      ? `${formatDisplayNumber(batchSummary.lambdaMaxNm.cvPercent, 2)} %`
                      : '—'}
                  </td>
                  <td className="py-2 text-right">
                    {batchSummary.peakValue.cvPercent !== null
                      ? `${formatDisplayNumber(batchSummary.peakValue.cvPercent, 2)} %`
                      : '—'}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
