import { Check, Copy } from 'lucide-react';
import { buildLatexTable, buildTsvTable } from '../../core/export/index.ts';
import { useCopyFeedback } from '../../hooks/useCopyFeedback.ts';
import {
  buildXrdPeaksTableData,
  type XrdResult,
} from '../../modules/xrd/index.ts';
import { formatDisplayNumber } from '../upload/localeNumber.ts';

export interface XrdPeaksTableProps {
  sampleName: string;
  result: XrdResult;
}

/**
 * Tabela completa dos picos de difração caracterizados para a amostra ativa,
 * exibindo 2θ, d_hkl, I/I₀, FWHM, D_Scherrer, η e R².
 */
export function XrdPeaksTable({ sampleName, result }: XrdPeaksTableProps) {
  const { copiedKey, copyWithKey } = useCopyFeedback<'tsv' | 'latex'>(2000);
  const { peaks } = result;

  const getTableData = () => buildXrdPeaksTableData(sampleName, result);

  return (
    <section className="rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
            Tabela de Picos Detectados ({peaks.length})
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {result.radiationLabel} · K = {formatDisplayNumber(result.resolvedParams.scherrerK, 2)} · B<sub>inst</sub> ={' '}
            {formatDisplayNumber(result.resolvedParams.instrumentalBroadeningDeg, 3)}°
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={peaks.length === 0}
            onClick={() => void copyWithKey('tsv', buildTsvTable(getTableData()))}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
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
            disabled={peaks.length === 0}
            onClick={() =>
              void copyWithKey('latex', buildLatexTable(getTableData()))
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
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

      {peaks.length === 0 ? (
        <div className="rounded-md border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-[#1A2234]/40 dark:text-slate-300">
          Nenhum pico detectado com os limiares atuais. Reduza a proeminência
          mínima ou verifique a faixa angular selecionada.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-300">
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3 text-right">2θ (°)</th>
                <th className="py-2 pr-3 text-right">d<sub>hkl</sub> (Å)</th>
                <th className="py-2 pr-3 text-right">I/I₀ (%)</th>
                <th className="py-2 pr-3 text-right">FWHM (°)</th>
                <th className="py-2 pr-3 text-right">D<sub>Scherrer</sub> (nm)</th>
                <th className="py-2 pr-3 text-right">η</th>
                <th className="py-2 text-right">R²</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums text-xs dark:divide-slate-800/80">
              {peaks.map((peak, idx) => (
                <tr
                  key={`${peak.index}-${idx}`}
                  className="text-slate-700 hover:bg-slate-50/70 dark:text-slate-200 dark:hover:bg-[#1A2234]/50"
                >
                  <td className="py-2 pr-3 font-medium">{idx + 1}</td>
                  <td className="py-2 pr-3 text-right font-semibold text-slate-900 dark:text-slate-100">
                    {formatDisplayNumber(peak.twoThetaDeg, 3)}
                  </td>
                  <td className="py-2 pr-3 text-right">
                    {formatDisplayNumber(peak.dSpacingAngstrom, 4)}
                  </td>
                  <td className="py-2 pr-3 text-right">
                    {formatDisplayNumber(peak.relativeIntensityPct, 1)}
                  </td>
                  <td className="py-2 pr-3 text-right">
                    {formatDisplayNumber(peak.fwhmDeg, 4)}
                  </td>
                  <td className="py-2 pr-3 text-right font-medium">
                    {peak.crystalliteSizeNm !== null
                      ? formatDisplayNumber(peak.crystalliteSizeNm, 2)
                      : '—'}
                  </td>
                  <td className="py-2 pr-3 text-right">
                    {formatDisplayNumber(peak.eta, 2)}
                  </td>
                  <td
                    className="py-2 text-right"
                    title={
                      peak.fitMethod === 'direct_interpolation'
                        ? 'Fallback por interpolação direta da meia altura'
                        : 'Ajuste não-linear de perfil'
                    }
                  >
                    {formatDisplayNumber(peak.fitR2, 4)}
                    {peak.fitMethod === 'direct_interpolation' ? ' *' : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
