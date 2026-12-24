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
  buildMechTestsComparisonLatex,
  buildMechTestsComparisonTableData,
  buildMechTestsComparisonTsv,
  buildMechTestsDetailsLatex,
  buildMechTestsDetailsTableData,
  buildMechTestsDetailsTsv,
  formatMechTestsModeLabel,
  type MechTestsComparisonEntry,
  type MechTestsResult,
} from '../../modules/mechtests/index.ts';

export interface MechTestsDataTableProps {
  sampleName: string;
  result: MechTestsResult;
  comparisonEntries?: readonly MechTestsComparisonEntry[];
}

function fmtPt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

function fmtCycles(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  if (n >= 1e5) return n.toExponential(2).replace('.', ',');
  return Math.round(n).toLocaleString('pt-BR');
}

/**
 * Painel de diagnósticos por severidade, tabelas detalhadas por modo
 * e tabela comparativa multi-amostra com cópia rápida TSV e LaTeX.
 */
export function MechTestsDataTable({
  sampleName,
  result,
  comparisonEntries = [],
}: MechTestsDataTableProps) {
  const { copiedKey, copyWithKey } = useCopyFeedback<
    'det-tsv' | 'det-latex' | 'comp-tsv' | 'comp-latex'
  >(2000);

  const detailsTable = buildMechTestsDetailsTableData(sampleName, result);
  const showComparison = comparisonEntries.length >= 2;
  const comparisonTable = showComparison
    ? buildMechTestsComparisonTableData(comparisonEntries)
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
            {formatMechTestsModeLabel(result.mode)}
          </span>
        </div>

        {result.warnings.length === 0 ? (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200/80 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-300">
            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              {result.mode === 'fatigue_sn'
                ? 'Curva S-N consistente com a ASTM E739 (amostragem ≥ 12 falhas, inclinação negativa fisicamente coerente e R² ≥ 0,85).'
                : result.mode === 'charpy_dbtt'
                  ? 'Ajuste não linear Charpy (ASTM E23) convergido com patamares inferior e superior bem caracterizados e R² ≥ 0,90.'
                  : 'Perfil de dureza consistente com a ISO 2639 / ASTM E140 (cruzamento de camada identificado e valores dentro da faixa normativa).'}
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

      {/* Tabela resumo principal com TSV / LaTeX */}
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
                  buildMechTestsDetailsTsv(sampleName, result),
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
                  buildMechTestsDetailsLatex(sampleName, result),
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

      {/* Tabela detalhada de dados experimentais por modo */}
      {result.mode === 'fatigue_sn' &&
        result.fatigueSN &&
        result.fatigueSN.points.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Corpos de Prova — Fadiga S–N ({result.fatigueSN.failureCount} falhas,{' '}
              {result.fatigueSN.runoutCount} run-out(s))
            </h3>
            <div className="max-h-72 overflow-auto rounded-lg border border-slate-200/80 dark:border-slate-800">
              <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
                <thead className="sticky top-0 bg-slate-50 text-slate-600 dark:bg-[#1A2234] dark:text-slate-300">
                  <tr>
                    <th className="px-2.5 py-2 text-center font-semibold">#</th>
                    <th className="px-2.5 py-2 text-right font-semibold">
                      Tensão ({result.fatigueSN.stressUnit})
                    </th>
                    <th className="px-2.5 py-2 text-right font-semibold">
                      Ciclos (N)
                    </th>
                    <th className="px-2.5 py-2 text-center font-semibold">
                      Status
                    </th>
                    <th className="px-2.5 py-2 text-right font-semibold">
                      N pred. (50%)
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/70 dark:bg-[#111827]">
                  {result.fatigueSN.points.map((pt) => {
                    const predN =
                      pt.predictedLog10Cycles !== null
                        ? Math.pow(10, pt.predictedLog10Cycles)
                        : null;
                    return (
                      <tr
                        key={pt.index}
                        className="hover:bg-slate-50/70 dark:hover:bg-[#1A2234]/40"
                      >
                        <td className="px-2.5 py-1.5 text-center tabular-nums text-slate-500">
                          {pt.index + 1}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                          {fmtPt(pt.stress, 1)}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                          {fmtCycles(pt.cycles)}
                        </td>
                        <td className="px-2.5 py-1.5 text-center">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              pt.isRunout
                                ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                                : 'bg-blue-50 text-blue-800 dark:bg-sky-950/50 dark:text-sky-300'
                            }`}
                          >
                            {pt.isRunout ? 'Run-out →' : 'Falha'}
                          </span>
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                          {fmtCycles(predN)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

      {result.mode === 'charpy_dbtt' &&
        result.charpyDbtt &&
        result.charpyDbtt.points.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Pontos Experimentais vs. Curva Ajustada Charpy
            </h3>
            <div className="max-h-72 overflow-auto rounded-lg border border-slate-200/80 dark:border-slate-800">
              <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
                <thead className="sticky top-0 bg-slate-50 text-slate-600 dark:bg-[#1A2234] dark:text-slate-300">
                  <tr>
                    <th className="px-2.5 py-2 text-center font-semibold">#</th>
                    <th className="px-2.5 py-2 text-right font-semibold">
                      Temperatura ({result.charpyDbtt.tempUnit === 'C' ? '°C' : 'K'})
                    </th>
                    <th className="px-2.5 py-2 text-right font-semibold">
                      Energia exp. ({result.charpyDbtt.energyUnit === 'J' ? 'J' : 'ft·lbf'})
                    </th>
                    <th className="px-2.5 py-2 text-right font-semibold">
                      Energia pred.
                    </th>
                    <th className="px-2.5 py-2 text-right font-semibold">
                      Resíduo
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/70 dark:bg-[#111827]">
                  {result.charpyDbtt.points.map((pt) => (
                    <tr
                      key={pt.index}
                      className="hover:bg-slate-50/70 dark:hover:bg-[#1A2234]/40"
                    >
                      <td className="px-2.5 py-1.5 text-center tabular-nums text-slate-500">
                        {pt.index + 1}
                      </td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                        {fmtPt(pt.temp, 1)}
                      </td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                        {fmtPt(pt.energy, 2)}
                      </td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {fmtPt(pt.predictedEnergy, 2)}
                      </td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-700 dark:text-slate-300">
                        {fmtPt(pt.residual, 2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

      {result.mode === 'hardness_profile' &&
        result.hardnessProfile &&
        result.hardnessProfile.groupedProfile.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Perfil de Dureza por Posição{' '}
              {result.hardnessProfile.convertSteelE140
                ? 'e Equivalência ASTM E140'
                : ''}
            </h3>
            <div className="max-h-72 overflow-auto rounded-lg border border-slate-200/80 dark:border-slate-800">
              <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
                <thead className="sticky top-0 bg-slate-50 text-slate-600 dark:bg-[#1A2234] dark:text-slate-300">
                  <tr>
                    <th className="px-2.5 py-2 text-right font-semibold">
                      Distância ({result.hardnessProfile.distanceUnit === 'um' ? 'µm' : 'mm'})
                    </th>
                    <th className="px-2.5 py-2 text-right font-semibold">
                      Dureza ({result.hardnessProfile.scale})
                    </th>
                    {result.hardnessProfile.hasReplicates && (
                      <th className="px-2.5 py-2 text-right font-semibold">
                        ± s (n)
                      </th>
                    )}
                    {result.hardnessProfile.convertSteelE140 && (
                      <>
                        {result.hardnessProfile.scale !== 'HV' && (
                          <th className="px-2.5 py-2 text-right font-semibold">
                            HV eq.
                          </th>
                        )}
                        {result.hardnessProfile.scale !== 'HRC' && (
                          <th className="px-2.5 py-2 text-right font-semibold">
                            HRC eq.
                          </th>
                        )}
                        {result.hardnessProfile.scale !== 'HBW' && (
                          <th className="px-2.5 py-2 text-right font-semibold">
                            HBW eq.
                          </th>
                        )}
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/70 dark:bg-[#111827]">
                  {result.hardnessProfile.groupedProfile.map((grp, idx) => (
                    <tr
                      key={idx}
                      className="hover:bg-slate-50/70 dark:hover:bg-[#1A2234]/40"
                    >
                      <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                        {fmtPt(grp.distance, 3)}
                      </td>
                      <td className="px-2.5 py-1.5 text-right tabular-nums font-medium text-slate-900 dark:text-slate-100">
                        {fmtPt(grp.mean, 1)}
                      </td>
                      {result.hardnessProfile!.hasReplicates && (
                        <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                          ± {fmtPt(grp.std, 1)} ({grp.count})
                        </td>
                      )}
                      {result.hardnessProfile!.convertSteelE140 && (
                        <>
                          {result.hardnessProfile!.scale !== 'HV' && (
                            <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                              {fmtPt(grp.e140?.hv, 0)}
                            </td>
                          )}
                          {result.hardnessProfile!.scale !== 'HRC' && (
                            <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                              {fmtPt(grp.e140?.hrc, 1)}
                            </td>
                          )}
                          {result.hardnessProfile!.scale !== 'HBW' && (
                            <td className="px-2.5 py-1.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                              {fmtPt(grp.e140?.hbw, 0)}
                            </td>
                          )}
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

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
                    buildMechTestsComparisonTsv(comparisonEntries),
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
                    buildMechTestsComparisonLatex(comparisonEntries),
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
