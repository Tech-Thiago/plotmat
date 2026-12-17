import { Check, Copy } from 'lucide-react';
import { buildLatexTable, buildTsvTable } from '../../core/export/index.ts';
import { useCopyFeedback } from '../../hooks/useCopyFeedback.ts';
import { useRamanWorkspaceBridge } from '../../hooks/useRamanWorkspace.ts';
import {
  buildRamanPeaksTableData,
  type RamanPeak,
  type RamanResult,
} from '../../modules/raman/index.ts';
import { formatDisplayNumber } from '../upload/localeNumber.ts';
import { RamanDeconvolutionPanel } from './RamanDeconvolutionPanel.tsx';

export interface RamanPeaksTableProps {
  sampleName: string;
  result: RamanResult;
  onSelectRatioPeak?: (slot: 1 | 2, peak: RamanPeak) => void;
}

const BASELINE_LABELS: Record<
  RamanResult['resolvedParams']['baselineMethod'],
  string
> = {
  none: 'Nenhuma',
  linear: 'Linear',
  poly_anchor: 'Polinomial (âncoras)',
  asls: 'AsLS',
};

/**
 * Tabela completa dos picos Raman detectados, com posição (cm⁻¹), intensidade,
 * proeminência, FWHM, área aproximada, sugestão de atribuição vibracional e
 * botões discretos P1/P2 para definir rapidamente o numerador/denominador da razão.
 */
export function RamanPeaksTable({
  sampleName,
  result,
  onSelectRatioPeak,
}: RamanPeaksTableProps) {
  const { copiedKey, copyWithKey } = useCopyFeedback<'tsv' | 'latex'>(2000);
  const bridge = useRamanWorkspaceBridge();
  const { peaks } = result;
  const isNorm = result.resolvedParams.normalization !== 'none';

  const getTableData = () => buildRamanPeaksTableData(sampleName, result);

  const handlePickRatioPeak = (slot: 1 | 2, peak: RamanPeak) => {
    if (onSelectRatioPeak) {
      onSelectRatioPeak(slot, peak);
      return;
    }
    bridge.selectRatioPeak?.(slot, peak.shiftCm1);
  };

  const canSelectRatio = Boolean(onSelectRatioPeak || bridge.selectRatioPeak);

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
            Tabela de Picos Detectados ({peaks.length})
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Linha de base: {BASELINE_LABELS[result.resolvedParams.baselineMethod]}{' '}
            · Clique em P1/P2 para comparar dois picos na razão I₁/I₂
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
          mínima ou ajuste a linha de base na barra lateral.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-300">
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3 text-right">Δν̃ (cm⁻¹)</th>
                <th className="py-2 pr-3 text-right">Intensidade</th>
                <th className="py-2 pr-3 text-right">Rel. (%)</th>
                <th className="py-2 pr-3 text-right">Proem. (%)</th>
                <th className="py-2 pr-3 text-right">FWHM (cm⁻¹)</th>
                <th className="py-2 pr-3 text-right">Área aprox.</th>
                <th className="py-2 pr-3">Atribuição provável</th>
                {canSelectRatio && <th className="py-2 text-right">Razão</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums text-xs dark:divide-slate-800/80">
              {peaks.map((peak, idx) => {
                const topSuggestions = peak.suggestedAssignments.slice(0, 2);
                const tooltip = peak.suggestedAssignments
                  .map(
                    (s) =>
                      `${s.band} [${s.rangeCm1[0]}–${s.rangeCm1[1]} cm⁻¹] (${s.material}): ${s.vibration}`,
                  )
                  .join('\n');

                const isRatioPeak1 =
                  result.peakRatio?.peak1?.index === peak.index;
                const isRatioPeak2 =
                  result.peakRatio?.peak2?.index === peak.index;

                return (
                  <tr
                    key={`${peak.index}-${idx}`}
                    className="text-slate-700 hover:bg-slate-50/70 dark:text-slate-200 dark:hover:bg-[#1A2234]/50"
                  >
                    <td className="py-2 pr-3 font-medium">
                      {idx + 1}
                      {isRatioPeak1 && (
                        <span className="ml-1 rounded bg-teal-100 px-1 py-0.5 text-[10px] font-semibold text-teal-800 dark:bg-teal-900/50 dark:text-teal-300">
                          {result.peakRatio?.peak1Label}
                        </span>
                      )}
                      {isRatioPeak2 && (
                        <span className="ml-1 rounded bg-indigo-100 px-1 py-0.5 text-[10px] font-semibold text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-300">
                          {result.peakRatio?.peak2Label}
                        </span>
                      )}
                    </td>
                    <td className="py-2 pr-3 text-right font-semibold text-slate-900 dark:text-slate-100">
                      {formatDisplayNumber(peak.shiftCm1, 1)}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {formatDisplayNumber(peak.intensity, isNorm ? 4 : 1)}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {formatDisplayNumber(peak.relativeIntensityPct, 1)}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {formatDisplayNumber(peak.prominencePct, 1)}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {formatDisplayNumber(peak.fwhmCm1, 1)}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {formatDisplayNumber(peak.area, isNorm ? 4 : 1)}
                    </td>
                    <td
                      className="max-w-[260px] truncate py-2 pr-3 font-sans text-slate-700 dark:text-slate-200"
                      title={tooltip || undefined}
                    >
                      {topSuggestions.length > 0
                        ? topSuggestions.map((s) => s.band).join('; ')
                        : '—'}
                    </td>
                    {canSelectRatio && (
                      <td className="py-2 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handlePickRatioPeak(1, peak)}
                            title="Definir como Pico 1 (numerador da razão I₁/I₂)"
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                              isRatioPeak1
                                ? 'border-teal-600 bg-teal-600 text-white dark:border-teal-400 dark:bg-teal-500 dark:text-slate-950'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-teal-400 hover:text-teal-700 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300 dark:hover:border-teal-500 dark:hover:text-teal-300'
                            }`}
                          >
                            P1
                          </button>
                          <button
                            type="button"
                            onClick={() => handlePickRatioPeak(2, peak)}
                            title="Definir como Pico 2 (denominador da razão I₁/I₂)"
                            className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors ${
                              isRatioPeak2
                                ? 'border-indigo-600 bg-indigo-600 text-white dark:border-indigo-400 dark:bg-indigo-500 dark:text-slate-950'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-400 hover:text-indigo-700 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300 dark:hover:border-indigo-500 dark:hover:text-indigo-300'
                            }`}
                          >
                            P2
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      </section>

      <RamanDeconvolutionPanel sampleName={sampleName} result={result} />
    </div>
  );
}
