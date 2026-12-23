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
  buildViscometryComparisonLatex,
  buildViscometryComparisonTsv,
  formatAstmStatusLabel,
  formatVerdictLabel,
  type AstmD1200PointStatus,
  type ViscometryComparisonEntry,
  type ViscometryResult,
  type ViscometryVerdict,
} from '../../modules/viscometry/index.ts';

export interface ViscometryDataTableProps {
  sampleName: string;
  result: ViscometryResult;
  comparisonEntries?: readonly ViscometryComparisonEntry[];
}

function fmt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

function getStatusPillClass(status: AstmD1200PointStatus): string {
  switch (status) {
    case 'ok':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300';
    case 'below_range':
    case 'above_range':
      return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300';
    case 'unphysical':
      return 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300';
    case 'not_applicable':
      return 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';
  }
}

function getVerdictPillClass(verdict: ViscometryVerdict): string {
  switch (verdict) {
    case 'conforme':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300';
    case 'atencao':
      return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300';
    case 'critico':
      return 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300';
  }
}

/**
 * Painel de diagnóstico, tabela ponto a ponto e tabela comparativa multi-ensaio
 * do módulo de Viscosimetria.
 */
export function ViscometryDataTable({
  sampleName,
  result,
  comparisonEntries = [],
}: ViscometryDataTableProps) {
  const { copiedKey, copyWithKey } = useCopyFeedback<'comp-tsv' | 'comp-latex'>(2000);
  const showFormulaErrCol = result.formulaConsistency.checkedCount > 0;
  const showComparison = comparisonEntries.length >= 2;

  return (
    <div className="space-y-5">
      {/* Diagnósticos da Auditoria Técnica */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Auditoria Técnica & Diagnósticos — {sampleName}
          </h3>
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${getVerdictPillClass(result.verdict)}`}
          >
            Veredito: {formatVerdictLabel(result.verdict)}
          </span>
        </div>

        {result.warnings.length === 0 ? (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Todas as medições atendem aos critérios normativos ASTM D1200 e de
              qualidade experimental sem alertas críticos ou moderados.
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

      {/* Tabela Ponto a Ponto */}
      <section className="space-y-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Medições Processadas ({result.pointCount} pontos)
        </h3>
        <div className="overflow-x-auto rounded-lg border border-slate-200/80 dark:border-slate-800">
          <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
            <thead className="bg-slate-50 text-slate-600 dark:bg-[#1A2234] dark:text-slate-300">
              <tr>
                <th className="px-3 py-2 text-center font-semibold">#</th>
                <th className="px-3 py-2 text-right font-semibold">T (°C)</th>
                <th className="px-3 py-2 text-right font-semibold">t (s)</th>
                <th className="px-3 py-2 text-right font-semibold">ρ (g/cm³)</th>
                <th className="px-3 py-2 text-right font-semibold">ν (cSt)</th>
                <th className="px-3 py-2 text-right font-semibold">η (cP)</th>
                {showFormulaErrCol && (
                  <th className="px-3 py-2 text-right font-semibold">
                    Desvio ASTM (%)
                  </th>
                )}
                <th className="px-3 py-2 text-left font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/70 dark:bg-[#111827]">
              {result.points.map((pt) => (
                <tr
                  key={pt.index}
                  className={
                    pt.isOutlier
                      ? 'bg-amber-50/50 dark:bg-amber-950/20'
                      : 'hover:bg-slate-50/70 dark:hover:bg-[#1A2234]/40'
                  }
                >
                  <td className="px-3 py-2 text-center tabular-nums text-slate-500 dark:text-slate-400">
                    {pt.index + 1}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-900 dark:text-slate-100">
                    {fmt(pt.tempC, 2)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-900 dark:text-slate-100">
                    {pt.effluxTimeS !== null ? fmt(pt.effluxTimeS, 2) : '—'}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                    {fmt(pt.densityGCm3, 3)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-900 dark:text-slate-100">
                    {fmt(pt.kinematicViscosityCSt, 2)}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums font-medium text-slate-900 dark:text-slate-100">
                    {fmt(pt.dynamicViscosityCp, 2)}
                  </td>
                  {showFormulaErrCol && (
                    <td
                      className={`px-3 py-2 text-right tabular-nums ${
                        (pt.formulaRelativeErrorPct ?? 0) > 5
                          ? 'font-semibold text-amber-700 dark:text-amber-300'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {pt.formulaRelativeErrorPct !== null
                        ? `${fmt(pt.formulaRelativeErrorPct, 2)}%`
                        : '—'}
                    </td>
                  )}
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${getStatusPillClass(pt.astmStatus)}`}
                      >
                        {formatAstmStatusLabel(pt.astmStatus)}
                      </span>
                      {pt.isOutlier && (
                        <span className="inline-flex items-center rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300">
                          Outlier
                        </span>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Tabela Comparativa do Lote (quando >= 2 amostras visíveis) */}
      {showComparison && (
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Tabela Comparativa do Lote ({comparisonEntries.length} ensaios)
            </h3>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  void copyWithKey(
                    'comp-tsv',
                    buildViscometryComparisonTsv(comparisonEntries),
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
                    buildViscometryComparisonLatex(comparisonEntries),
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
                  <th className="px-3 py-2 text-left font-semibold">Amostra</th>
                  <th className="px-3 py-2 text-center font-semibold">Copo Ford</th>
                  <th className="px-3 py-2 text-center font-semibold">N</th>
                  <th className="px-3 py-2 text-right font-semibold">η̄ ± s (cP)</th>
                  <th className="px-3 py-2 text-right font-semibold">CV (%)</th>
                  <th className="px-3 py-2 text-right font-semibold">Eₐ (kJ/mol)</th>
                  <th className="px-3 py-2 text-center font-semibold">Veredito</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/70 dark:bg-[#111827]">
                {comparisonEntries.map(({ sampleName: name, result: res }) => (
                  <tr
                    key={name}
                    className="hover:bg-slate-50/70 dark:hover:bg-[#1A2234]/40"
                  >
                    <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                      {name}
                    </td>
                    <td className="px-3 py-2 text-center text-slate-700 dark:text-slate-300">
                      {res.resolvedParams.fordCupOrifice !== 'none'
                        ? `Nº ${res.resolvedParams.fordCupOrifice}`
                        : '—'}
                    </td>
                    <td className="px-3 py-2 text-center tabular-nums text-slate-700 dark:text-slate-300">
                      {res.pointCount}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-900 dark:text-slate-100">
                      {fmt(res.meanViscosityCp, 2)}
                      {res.stdViscosityCp !== null
                        ? ` ± ${fmt(res.stdViscosityCp, 2)}`
                        : ''}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                      {res.cvViscosityPct !== null
                        ? `${fmt(res.cvViscosityPct, 2)}%`
                        : '—'}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-300">
                      {res.arrheniusValid && res.arrhenius
                        ? fmt(res.arrhenius.activationEnergyKjMol, 2)
                        : '—'}
                    </td>
                    <td className="px-3 py-2 text-center">
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${getVerdictPillClass(res.verdict)}`}
                      >
                        {formatVerdictLabel(res.verdict)}
                      </span>
                    </td>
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
