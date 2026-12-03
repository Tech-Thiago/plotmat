import { Check, Copy } from 'lucide-react';
import { buildLatexTable, buildTsvTable } from '../../core/export/index.ts';
import { useCopyFeedback } from '../../hooks/useCopyFeedback.ts';
import {
  buildDscEventsTableData,
  buildDscSummaryTableData,
  buildTgaStepsTableData,
  buildTgaSummaryTableData,
  type ThermalDscEventType,
  type ThermalResult,
} from '../../modules/thermal/index.ts';
import { formatDisplayNumber } from '../upload/localeNumber.ts';

export interface ThermalEventsTableProps {
  sampleName: string;
  result: ThermalResult;
}

const DSC_EVENT_TYPE_PT: Record<ThermalDscEventType, string> = {
  endothermic: 'Endotérmico',
  exothermic: 'Exotérmico',
};

const DSC_ROLE_PT: Record<string, string> = {
  melting: 'Fusão (Tm)',
  cold_crystallization: 'Cristalização a frio (Tcc)',
  crystallization: 'Cristalização (Tc)',
  reaction_or_other: 'Evento térmico',
};

/**
 * Tabela detalhada de eventos térmicos:
 * - Modo TGA: etapas de perda de massa (Etapa, T_início, T_onset, T_máx DTG, T_fim, Δm%, |DTG|_máx).
 * - Modo DSC: transições vítreas (Tg) e picos térmicos (Tipo, T_onset, T_pico/Tg_mid, T_fim, ΔH ou ΔCp).
 */
export function ThermalEventsTable({
  sampleName,
  result,
}: ThermalEventsTableProps) {
  const { copiedKey, copyWithKey } = useCopyFeedback<'tsv' | 'latex'>(2000);

  const tga = result.mode === 'tga' ? result.tga : null;
  const dsc = result.mode === 'dsc' ? result.dsc : null;

  const getTableData = () => {
    if (result.mode === 'tga') {
      return tga && tga.steps.length > 0
        ? buildTgaStepsTableData(sampleName, result)
        : buildTgaSummaryTableData(sampleName, result);
    }
    return dsc && (dsc.peaks.length > 0 || dsc.glassTransitions.length > 0)
      ? buildDscEventsTableData(sampleName, result)
      : buildDscSummaryTableData(sampleName, result);
  };

  const eventCount = tga
    ? tga.steps.length
    : dsc
      ? dsc.glassTransitions.length + dsc.peaks.length
      : 0;

  return (
    <section className="rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
            {tga
              ? `Etapas de Decomposição TGA / DTG (${tga.steps.length})`
              : `Eventos Térmicos DSC (${eventCount})`}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {tga
              ? `Unidade detectada: ${tga.detectedMassUnit === 'mg' ? 'mg (normalizada por m₀)' : '%'} · Janela DTG = ${result.resolvedParams.dtgWindowSize} pts`
              : `Convenção: ${dsc?.convention === 'exo_up' ? 'Exo ↑ (exo-up)' : 'Endo ↑ (exo-down)'} · Unidade: ${dsc?.effectiveUnit ?? 'W/g'} · β = ${formatDisplayNumber(result.resolvedParams.heatingRateCPerMin, 1)} °C/min`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!tga && !dsc}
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
            disabled={!tga && !dsc}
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

      {tga &&
        (tga.steps.length === 0 ? (
          <div className="rounded-md border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-[#1A2234]/40 dark:text-slate-300">
            Nenhuma etapa de decomposição acima de{' '}
            {formatDisplayNumber(result.resolvedParams.minStepMassLossPct, 1)}%
            foi detectada. Reduza a perda mínima por etapa na barra lateral.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-300">
                  <th className="py-2 pr-3">Etapa</th>
                  <th className="py-2 pr-3 text-right">T<sub>início</sub> (°C)</th>
                  <th className="py-2 pr-3 text-right">T<sub>onset</sub> (°C)</th>
                  <th className="py-2 pr-3 text-right">T<sub>máx DTG</sub> (°C)</th>
                  <th className="py-2 pr-3 text-right">T<sub>fim</sub> (°C)</th>
                  <th className="py-2 pr-3 text-right">Δm (%)</th>
                  <th className="py-2 text-right">|DTG|<sub>máx</sub> (%/°C)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums text-xs dark:divide-slate-800/80">
                {tga.steps.map((step) => (
                  <tr
                    key={step.index}
                    className="text-slate-700 hover:bg-slate-50/70 dark:text-slate-200 dark:hover:bg-[#1A2234]/50"
                  >
                    <td className="py-2 pr-3 font-medium">#{step.index}</td>
                    <td className="py-2 pr-3 text-right">
                      {formatDisplayNumber(step.tStartC, 1)}
                    </td>
                    <td className="py-2 pr-3 text-right font-semibold text-slate-900 dark:text-slate-100">
                      {formatDisplayNumber(step.tOnsetC, 1)}
                    </td>
                    <td className="py-2 pr-3 text-right font-semibold text-blue-700 dark:text-sky-400">
                      {formatDisplayNumber(step.tPeakDtgC, 1)}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {formatDisplayNumber(step.tEndC, 1)}
                    </td>
                    <td className="py-2 pr-3 text-right font-semibold">
                      {formatDisplayNumber(step.massLossPct, 2)}
                    </td>
                    <td className="py-2 text-right">
                      {formatDisplayNumber(step.maxRatePctPerC, 3)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {dsc &&
        (eventCount === 0 ? (
          <div className="rounded-md border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-[#1A2234]/40 dark:text-slate-300">
            Nenhum evento térmico (T<sub>g</sub> ou pico) detectado com os
            parâmetros atuais.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-300">
                  <th className="py-2 pr-3">Tipo / Evento</th>
                  <th className="py-2 pr-3 text-right">T<sub>onset</sub> (°C)</th>
                  <th className="py-2 pr-3 text-right">
                    T<sub>pico</sub> / T<sub>g,mid</sub> (°C)
                  </th>
                  <th className="py-2 pr-3 text-right">T<sub>fim</sub> (°C)</th>
                  <th className="py-2 text-right">
                    ΔH (J/g) / ΔC<sub>p</sub> (J/g·°C)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums text-xs dark:divide-slate-800/80">
                {dsc.glassTransitions.map((tg, idx) => (
                  <tr
                    key={`tg-${idx}`}
                    className="text-slate-700 hover:bg-slate-50/70 dark:text-slate-200 dark:hover:bg-[#1A2234]/50"
                  >
                    <td className="py-2 pr-3 font-sans font-medium text-violet-700 dark:text-violet-300">
                      Transição vítrea (T<sub>g</sub>)
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {formatDisplayNumber(tg.tOnsetC, 1)}
                    </td>
                    <td className="py-2 pr-3 text-right font-semibold text-slate-900 dark:text-slate-100">
                      {formatDisplayNumber(tg.tMidC, 1)}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {formatDisplayNumber(tg.tEndC, 1)}
                    </td>
                    <td className="py-2 text-right">
                      {tg.deltaCpJPerGC !== null
                        ? `ΔCp = ${formatDisplayNumber(tg.deltaCpJPerGC, 3)} J/(g·°C)`
                        : '—'}
                    </td>
                  </tr>
                ))}

                {dsc.peaks.map((peak) => (
                  <tr
                    key={`pk-${peak.index}`}
                    className="text-slate-700 hover:bg-slate-50/70 dark:text-slate-200 dark:hover:bg-[#1A2234]/50"
                  >
                    <td className="py-2 pr-3 font-sans">
                      <span className="font-medium text-slate-900 dark:text-slate-100">
                        {DSC_ROLE_PT[peak.role] ?? `Pico #${peak.index}`}
                      </span>{' '}
                      <span className="text-slate-500 dark:text-slate-400">
                        ({DSC_EVENT_TYPE_PT[peak.type]})
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {formatDisplayNumber(peak.tOnsetC, 1)}
                    </td>
                    <td className="py-2 pr-3 text-right font-semibold text-blue-700 dark:text-sky-400">
                      {formatDisplayNumber(peak.tPeakC, 1)}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {formatDisplayNumber(peak.tEndC, 1)}
                    </td>
                    <td className="py-2 text-right font-semibold">
                      {peak.enthalpyJPerG !== null
                        ? `${formatDisplayNumber(peak.enthalpyJPerG, 2)} J/g`
                        : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </section>
  );
}
