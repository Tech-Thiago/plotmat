import { Check, Copy } from 'lucide-react';
import { useCopyFeedback } from '../../hooks/useCopyFeedback.ts';
import {
  buildEprComparisonTableData,
  buildEprLatexTable,
  buildEprLinesTableData,
  buildEprTsvTable,
  type EprComparisonItem,
  type EprResult,
} from '../../modules/epr/index.ts';

export interface EprDataTableProps {
  sampleName: string;
  result: EprResult;
  comparisonItems?: readonly EprComparisonItem[];
}

function fmtPt(val: number | null | undefined, dec: number): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return val.toFixed(dec).replace('.', ',');
}

function fmtSciPt(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  if (Math.abs(val) === 0) return '0,00';
  if (Math.abs(val) >= 1e-2 && Math.abs(val) < 1e5) {
    return val.toFixed(2).replace('.', ',');
  }
  return val.toExponential(2).replace('.', ',');
}

/**
 * Tabela científica de linhas de ressonância detectadas e comparativo multi-amostra
 * com DI relativo quando há ≥ 2 amostras no lote.
 */
export function EprDataTable({
  sampleName,
  result,
  comparisonItems = [],
}: EprDataTableProps) {
  const { copiedKey, copyWithKey } = useCopyFeedback<
    'lines-tsv' | 'lines-latex' | 'comp-tsv' | 'comp-latex'
  >(2000);

  const linesTableData = buildEprLinesTableData(sampleName, result);
  const showComparison = comparisonItems.length >= 2;
  const compTableData = showComparison
    ? buildEprComparisonTableData(comparisonItems)
    : null;

  const refDi =
    comparisonItems.find(
      (item) => Math.abs(item.result.integration.doubleIntegral) > 1e-18,
    )?.result.integration.doubleIntegral ?? null;

  return (
    <div className="space-y-5">
      {/* Tabela 1: Linhas detectadas na amostra ativa */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Linhas de Ressonância Detectadas ({result.lines.length})
            </h4>
            {result.hyperfine && (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Multipleto hiperfino: N = {result.hyperfine.lineCount} linhas (I ={' '}
                {result.hyperfine.nuclearSpinLabel}), A ={' '}
                {fmtPt(result.hyperfine.couplingAMt, 3)} ±{' '}
                {fmtPt(result.hyperfine.couplingAStdMt, 3)} mT (
                {fmtPt(result.hyperfine.couplingAG, 2)} G ·{' '}
                {fmtPt(result.hyperfine.couplingAMhz, 2)} MHz)
              </p>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                copyWithKey('lines-tsv', buildEprTsvTable(linesTableData))
              }
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedKey === 'lines-tsv' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              TSV
            </button>
            <button
              type="button"
              onClick={() =>
                copyWithKey('lines-latex', buildEprLatexTable(linesTableData))
              }
              className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedKey === 'lines-latex' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              LaTeX
            </button>
          </div>
        </div>

        {result.lines.length === 0 ? (
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-[#1A2234]/40 dark:text-slate-300">
            Nenhuma linha de ressonância (par máximo positivo → mínimo negativo) foi
            detectada na 1ª derivada.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
              <thead className="bg-slate-50 dark:bg-[#1A2234]/70">
                <tr>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600 dark:text-slate-300">
                    #
                  </th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600 dark:text-slate-300">
                    B₀ (mT)
                  </th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600 dark:text-slate-300">
                    B₀ (G)
                  </th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600 dark:text-slate-300">
                    Fator g
                  </th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600 dark:text-slate-300">
                    ΔB_pp (mT)
                  </th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600 dark:text-slate-300">
                    ΔB_pp (G)
                  </th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600 dark:text-slate-300">
                    I_pp (u.a.)
                  </th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600 dark:text-slate-300">
                    A/B
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/70 dark:bg-[#111827]">
                {result.lines.map((line) => (
                  <tr
                    key={line.index}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-3 py-2 text-right font-mono text-slate-500 dark:text-slate-400">
                      {line.index}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-medium text-slate-900 dark:text-slate-100">
                      {fmtPt(line.b0Mt, 3)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-700 dark:text-slate-300">
                      {fmtPt(line.b0G, 2)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-blue-700 dark:text-sky-300">
                      {fmtPt(line.gFactor, 5)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-700 dark:text-slate-300">
                      {fmtPt(line.deltaBppMt, 3)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-700 dark:text-slate-300">
                      {fmtPt(line.deltaBppG, 2)}
                    </td>
                    <td className="px-3 py-2 text-right font-mono text-slate-700 dark:text-slate-300">
                      {fmtSciPt(line.amplitudePp)}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-mono ${
                        line.asymmetryAB > 1.3
                          ? 'font-semibold text-amber-600 dark:text-amber-400'
                          : 'text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {fmtPt(line.asymmetryAB, 2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Tabela 2: Comparativo do lote com DI relativo (≥ 2 amostras) */}
      {showComparison && compTableData && (
        <section className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                Comparativo Multi-Amostra ({comparisonItems.length} amostras)
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                DI relativo calculado em referência à primeira amostra do lote.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  copyWithKey('comp-tsv', buildEprTsvTable(compTableData))
                }
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedKey === 'comp-tsv' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                TSV Lote
              </button>
              <button
                type="button"
                onClick={() =>
                  copyWithKey('comp-latex', buildEprLatexTable(compTableData))
                }
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {copiedKey === 'comp-latex' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                LaTeX Lote
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
            <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
              <thead className="bg-slate-50 dark:bg-[#1A2234]/70">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600 dark:text-slate-300">
                    Amostra
                  </th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600 dark:text-slate-300">
                    ν (GHz)
                  </th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600 dark:text-slate-300">
                    B₀ (mT)
                  </th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600 dark:text-slate-300">
                    Fator g
                  </th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600 dark:text-slate-300">
                    ΔB_pp (mT)
                  </th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600 dark:text-slate-300">
                    DI
                  </th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600 dark:text-slate-300">
                    DI relativo
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/70 dark:bg-[#111827]">
                {comparisonItems.map((item) => {
                  const r = item.result;
                  const b0 =
                    r.hyperfine?.centerFieldMt ??
                    r.lineshapeFit?.b0Mt ??
                    r.primaryLine?.b0Mt ??
                    null;
                  const gVal =
                    r.hyperfine?.gIso ??
                    r.lineshapeFit?.gFactor ??
                    r.primaryLine?.gFactor ??
                    null;
                  const w =
                    r.lineshapeFit?.deltaBppMt ??
                    r.primaryLine?.deltaBppMt ??
                    null;
                  const relDi =
                    refDi !== null && Math.abs(refDi) > 1e-18
                      ? r.integration.doubleIntegral / refDi
                      : null;

                  return (
                    <tr
                      key={item.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                        <span className="inline-flex items-center gap-2">
                          <span
                            className="inline-block h-2.5 w-2.5 rounded-full"
                            style={{ backgroundColor: item.color }}
                          />
                          {item.name}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-slate-700 dark:text-slate-300">
                        {fmtPt(r.resolvedParams.microwaveFreqGhz, 3)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-slate-700 dark:text-slate-300">
                        {fmtPt(b0, 3)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold text-blue-700 dark:text-sky-300">
                        {fmtPt(gVal, 5)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-slate-700 dark:text-slate-300">
                        {fmtPt(w, 3)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-slate-700 dark:text-slate-300">
                        {fmtSciPt(r.integration.doubleIntegral)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-medium text-slate-900 dark:text-slate-100">
                        {relDi !== null ? `${fmtPt(relDi, 2)}×` : '—'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
