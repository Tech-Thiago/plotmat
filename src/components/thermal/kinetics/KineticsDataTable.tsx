import { Check, Copy, FileCode2 } from 'lucide-react';
import { useCopyFeedback } from '../../../hooks/useCopyFeedback.ts';
import {
  buildKineticsDetailsLatex,
  buildKineticsDetailsTsv,
  type KineticsResult,
} from '../../../modules/thermal/index.ts';

export interface KineticsDataTableProps {
  sampleName: string;
  result: KineticsResult;
}

function fmt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

/**
 * Tabela detalhada de resultados de Cinética Térmica com cópia rápida TSV e LaTeX.
 */
export function KineticsDataTable({
  sampleName,
  result,
}: KineticsDataTableProps) {
  const { copiedKey, copyWithKey } = useCopyFeedback<'tsv' | 'latex'>(2000);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {result.mode === 'kissinger'
            ? 'Tabela de Pontos Linearizados — Kissinger (ASTM E698)'
            : result.mode === 'isoconversional'
              ? 'Energia de Ativação por Conversão α — OFW (ASTM E1641) e KAS'
              : 'Curva Isotérmica & Linearização — Avrami / JMAK'}
        </h3>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() =>
              void copyWithKey(
                'tsv',
                buildKineticsDetailsTsv(sampleName, result),
              )
            }
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200"
          >
            {copiedKey === 'tsv' ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copiedKey === 'tsv' ? 'Copiado!' : 'Copiar TSV'}
          </button>
          <button
            type="button"
            onClick={() =>
              void copyWithKey(
                'latex',
                buildKineticsDetailsLatex(sampleName, result),
              )
            }
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200"
          >
            {copiedKey === 'latex' ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <FileCode2 className="h-3.5 w-3.5" />
            )}
            {copiedKey === 'latex' ? 'Copiado!' : 'Copiar LaTeX'}
          </button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-md border border-slate-200/80 dark:border-slate-800">
        {result.mode === 'kissinger' && (
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 dark:bg-[#1A2234] dark:text-slate-300">
              <tr>
                <th className="px-3 py-2 font-semibold">#</th>
                <th className="px-3 py-2 text-right font-semibold">
                  β ({result.resolvedParams.betaUnit === 'K_s' ? 'K/s' : '°C/min'})
                </th>
                <th className="px-3 py-2 text-right font-semibold">Tp (°C)</th>
                <th className="px-3 py-2 text-right font-semibold">Tp (K)</th>
                <th className="px-3 py-2 text-right font-semibold">
                  1000/Tp (K⁻¹)
                </th>
                <th className="px-3 py-2 text-right font-semibold">
                  ln(β/Tp²)
                </th>
                <th className="px-3 py-2 text-right font-semibold">Resíduo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 tabular-nums dark:divide-slate-800">
              {result.points.map((pt) => (
                <tr
                  key={pt.index}
                  className="hover:bg-slate-50/70 dark:hover:bg-[#1A2234]/40"
                >
                  <td className="px-3 py-1.5 text-slate-500 dark:text-slate-400">
                    {pt.index + 1}
                  </td>
                  <td className="px-3 py-1.5 text-right font-medium text-slate-900 dark:text-slate-100">
                    {fmt(pt.beta, 2)}
                  </td>
                  <td className="px-3 py-1.5 text-right text-slate-700 dark:text-slate-200">
                    {fmt(pt.tpC, 2)}
                  </td>
                  <td className="px-3 py-1.5 text-right text-slate-700 dark:text-slate-200">
                    {fmt(pt.tpK, 2)}
                  </td>
                  <td className="px-3 py-1.5 text-right text-slate-700 dark:text-slate-200">
                    {fmt(pt.invTp1000, 4)}
                  </td>
                  <td className="px-3 py-1.5 text-right text-slate-700 dark:text-slate-200">
                    {fmt(pt.lnBetaOverTp2, 4)}
                  </td>
                  <td className="px-3 py-1.5 text-right text-slate-500 dark:text-slate-400">
                    {fmt(pt.residual, 5)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {result.mode === 'isoconversional' && (
          <table className="w-full border-collapse text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 dark:bg-[#1A2234] dark:text-slate-300">
              <tr>
                <th className="px-3 py-2 font-semibold">α</th>
                <th className="px-3 py-2 text-right font-semibold">
                  Ea OFW (kJ/mol)
                </th>
                <th className="px-3 py-2 text-right font-semibold">R² OFW</th>
                <th className="px-3 py-2 text-right font-semibold">
                  Ea KAS (kJ/mol)
                </th>
                <th className="px-3 py-2 text-right font-semibold">R² KAS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 tabular-nums dark:divide-slate-800">
              {result.levels.map((lv) => (
                <tr
                  key={lv.alpha}
                  className="hover:bg-slate-50/70 dark:hover:bg-[#1A2234]/40"
                >
                  <td className="px-3 py-1.5 font-semibold text-slate-900 dark:text-slate-100">
                    {fmt(lv.alpha, 2)}
                  </td>
                  <td className="px-3 py-1.5 text-right text-slate-800 dark:text-slate-100">
                    {fmt(lv.eaOfwKjMol, 2)} ± {fmt(lv.eaOfwErr, 2)}
                  </td>
                  <td className="px-3 py-1.5 text-right text-slate-600 dark:text-slate-300">
                    {fmt(lv.r2Ofw, 4)}
                  </td>
                  <td className="px-3 py-1.5 text-right text-slate-800 dark:text-slate-100">
                    {fmt(lv.eaKasKjMol, 2)} ± {fmt(lv.eaKasErr, 2)}
                  </td>
                  <td className="px-3 py-1.5 text-right text-slate-600 dark:text-slate-300">
                    {fmt(lv.r2Kas, 4)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {result.mode === 'avrami' && (
          <div className="max-h-72 overflow-y-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="sticky top-0 bg-slate-50 text-slate-600 dark:bg-[#1A2234] dark:text-slate-300">
                <tr>
                  <th className="px-3 py-2 font-semibold">#</th>
                  <th className="px-3 py-2 text-right font-semibold">
                    Tempo ({result.timeUnit})
                  </th>
                  <th className="px-3 py-2 text-right font-semibold">
                    X(t) exp.
                  </th>
                  <th className="px-3 py-2 text-right font-semibold">
                    X(t) pred.
                  </th>
                  <th className="px-3 py-2 text-right font-semibold">
                    ln(t − t₀)
                  </th>
                  <th className="px-3 py-2 text-right font-semibold">
                    ln(−ln(1−X))
                  </th>
                  <th className="px-3 py-2 text-center font-semibold">
                    Janela
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/70 tabular-nums dark:divide-slate-800">
                {result.points.map((pt) => (
                  <tr
                    key={pt.index}
                    className={
                      pt.inFitWindow
                        ? 'bg-blue-50/30 hover:bg-blue-50/60 dark:bg-sky-950/20 dark:hover:bg-sky-950/40'
                        : 'hover:bg-slate-50/70 dark:hover:bg-[#1A2234]/40'
                    }
                  >
                    <td className="px-3 py-1.5 text-slate-500 dark:text-slate-400">
                      {pt.index + 1}
                    </td>
                    <td className="px-3 py-1.5 text-right font-medium text-slate-900 dark:text-slate-100">
                      {fmt(pt.time, 3)}
                    </td>
                    <td className="px-3 py-1.5 text-right text-slate-700 dark:text-slate-200">
                      {fmt(pt.fraction, 4)}
                    </td>
                    <td className="px-3 py-1.5 text-right text-slate-700 dark:text-slate-200">
                      {fmt(pt.predictedFraction, 4)}
                    </td>
                    <td className="px-3 py-1.5 text-right text-slate-600 dark:text-slate-300">
                      {fmt(pt.lnTEff, 4)}
                    </td>
                    <td className="px-3 py-1.5 text-right text-slate-600 dark:text-slate-300">
                      {fmt(pt.lnNegLn1MinusX, 4)}
                    </td>
                    <td className="px-3 py-1.5 text-center">
                      {pt.inFitWindow ? (
                        <span className="inline-block rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-sky-900/60 dark:text-sky-300">
                          Ajuste
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
