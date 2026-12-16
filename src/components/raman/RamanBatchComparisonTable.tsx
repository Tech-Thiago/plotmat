import { Check, Copy } from 'lucide-react';
import { buildLatexTable, buildTsvTable } from '../../core/export/index.ts';
import { useCopyFeedback } from '../../hooks/useCopyFeedback.ts';
import {
  buildRamanComparisonTableData,
  type RamanComparisonItem,
} from '../../modules/raman/index.ts';
import { formatDisplayNumber } from '../upload/localeNumber.ts';

export interface RamanBatchComparisonTableProps {
  items: readonly RamanComparisonItem[];
  activeSpecimenId?: string | null;
}

/**
 * Tabela comparativa lado a lado exibida quando 2 ou mais amostras Raman
 * estão carregadas e visíveis no workspace, com exportação Word/Excel e LaTeX.
 */
export function RamanBatchComparisonTable({
  items,
  activeSpecimenId,
}: RamanBatchComparisonTableProps) {
  const { copiedKey, copyWithKey } = useCopyFeedback<'tsv' | 'latex'>(2000);

  if (items.length < 2) return null;

  const getTableData = () => buildRamanComparisonTableData(items);

  return (
    <section
      aria-label="Comparativo multi-amostra Raman"
      className="rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]"
    >
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            Comparativo Multi-amostra ({items.length} visíveis)
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Pico principal, FWHM, razões I₁/I₂, A₁/A₂ e L_a (Cançado) lado a
            lado
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void copyWithKey('tsv', buildTsvTable(getTableData()))}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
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
            onClick={() =>
              void copyWithKey('latex', buildLatexTable(getTableData()))
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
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
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-300">
              <th className="py-1.5 pr-3">Amostra</th>
              <th className="py-1.5 pr-3 text-right">Pico principal (cm⁻¹)</th>
              <th className="py-1.5 pr-3 text-right">FWHM (cm⁻¹)</th>
              <th className="py-1.5 pr-3 text-right">I₁ / I₂</th>
              <th className="py-1.5 pr-3 text-right">A₁ / A₂</th>
              <th className="py-1.5 text-right">L_a (nm)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 tabular-nums dark:divide-slate-800/80">
            {items.map((item) => {
              const { mainPeak, peakRatio } = item.result;
              const isActive = item.id === activeSpecimenId;
              return (
                <tr
                  key={item.id}
                  className={
                    isActive
                      ? 'bg-blue-50/50 text-slate-900 dark:bg-sky-950/30 dark:text-slate-100'
                      : 'text-slate-700 hover:bg-slate-50/70 dark:text-slate-200 dark:hover:bg-[#1A2234]/50'
                  }
                >
                  <td className="py-1.5 pr-3 font-sans font-medium">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: item.color }}
                        aria-hidden="true"
                      />
                      <span className="max-w-[200px] truncate">{item.name}</span>
                    </span>
                  </td>
                  <td className="py-1.5 pr-3 text-right font-semibold">
                    {mainPeak ? formatDisplayNumber(mainPeak.shiftCm1, 1) : '—'}
                  </td>
                  <td className="py-1.5 pr-3 text-right">
                    {mainPeak ? formatDisplayNumber(mainPeak.fwhmCm1, 1) : '—'}
                  </td>
                  <td className="py-1.5 pr-3 text-right font-medium text-teal-700 dark:text-teal-400">
                    {peakRatio?.intensityRatio !== null &&
                    peakRatio?.intensityRatio !== undefined
                      ? formatDisplayNumber(peakRatio.intensityRatio, 3)
                      : '—'}
                  </td>
                  <td className="py-1.5 pr-3 text-right">
                    {peakRatio?.areaRatio !== null &&
                    peakRatio?.areaRatio !== undefined
                      ? formatDisplayNumber(peakRatio.areaRatio, 3)
                      : '—'}
                  </td>
                  <td className="py-1.5 text-right font-medium">
                    {peakRatio?.crystalliteSizeLaNm !== null &&
                    peakRatio?.crystalliteSizeLaNm !== undefined
                      ? formatDisplayNumber(peakRatio.crystalliteSizeLaNm, 1)
                      : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
