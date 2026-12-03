import { Check, Copy } from 'lucide-react';
import { buildLatexTable, buildTsvTable } from '../../core/export/index.ts';
import { useCopyFeedback } from '../../hooks/useCopyFeedback.ts';
import {
  buildDscEventsTableData,
  buildDscSummaryTableData,
  buildTgaStepsTableData,
  buildTgaSummaryTableData,
  type ThermalResult,
} from '../../modules/thermal/index.ts';
import { formatDisplayNumber } from '../upload/localeNumber.ts';

export interface ThermalResultsCardsProps {
  sampleName: string;
  result: ThermalResult;
}

/**
 * Faixa superior com os 4 indicadores da amostra ativa de Análise Térmica (TGA ou DSC)
 * e atalhos para copiar a tabela de eventos/etapas para Word/Excel ou LaTeX.
 */
export function ThermalResultsCards({
  sampleName,
  result,
}: ThermalResultsCardsProps) {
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

  const hasData = tga !== null || dsc !== null;

  const mainTgaStep =
    tga && tga.steps.length > 0
      ? tga.steps.reduce((best, cur) =>
          cur.massLossPct > best.massLossPct ? cur : best,
        )
      : null;

  const mainMelt =
    dsc && dsc.peaks.length > 0
      ? dsc.peaks
          .filter((p) => p.type === 'endothermic')
          .sort(
            (a, b) =>
              (b.enthalpyAbsJPerG ?? Math.abs(b.peakHeight)) -
              (a.enthalpyAbsJPerG ?? Math.abs(a.peakHeight)),
          )[0] ?? null
      : null;

  const mainCryst =
    dsc && dsc.peaks.length > 0
      ? dsc.peaks
          .filter((p) => p.type === 'exothermic')
          .sort(
            (a, b) =>
              (b.enthalpyAbsJPerG ?? Math.abs(b.peakHeight)) -
              (a.enthalpyAbsJPerG ?? Math.abs(a.peakHeight)),
          )[0] ?? null
      : null;

  return (
    <section
      aria-label="Indicadores principais de Análise Térmica"
      className="space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          Indicadores ({result.mode.toUpperCase()}) — {sampleName}
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!hasData}
            onClick={() => void copyWithKey('tsv', buildTsvTable(getTableData()))}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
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
            disabled={!hasData}
            onClick={() =>
              void copyWithKey('latex', buildLatexTable(getTableData()))
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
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

      {tga && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {/* 1. T5% / T10% */}
          <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
              Estabilidade (T<sub>5%</sub> / T<sub>10%</sub>)
            </div>
            <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-blue-700 dark:text-sky-400">
              {tga.t5PctC !== null ? (
                <>
                  {formatDisplayNumber(tga.t5PctC, 1)}{' '}
                  <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    °C
                  </span>
                </>
              ) : (
                '—'
              )}
            </div>
            <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
              T<sub>10%</sub> ={' '}
              {tga.t10PctC !== null
                ? `${formatDisplayNumber(tga.t10PctC, 1)} °C`
                : '—'}
            </div>
          </div>

          {/* 2. T50% */}
          <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
              Meia-Degradação (T<sub>50%</sub>)
            </div>
            <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {tga.t50PctC !== null ? (
                <>
                  {formatDisplayNumber(tga.t50PctC, 1)}{' '}
                  <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    °C
                  </span>
                </>
              ) : (
                '—'
              )}
            </div>
            <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
              Perda total = {formatDisplayNumber(tga.totalMassLossPct, 1)}%
            </div>
          </div>

          {/* 3. Etapas detectadas + Tmax (pico DTG) */}
          <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
              Etapas / T<sub>máx</sub> (DTG)
            </div>
            <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {tga.steps.length}{' '}
              <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                {tga.steps.length === 1 ? 'etapa' : 'etapas'}
              </span>
            </div>
            <div className="mt-1 truncate tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
              {mainTgaStep
                ? `Tₘₐₓ = ${formatDisplayNumber(mainTgaStep.tPeakDtgC, 1)} °C (${formatDisplayNumber(mainTgaStep.massLossPct, 1)}%)`
                : 'Nenhuma etapa acima do limiar'}
            </div>
          </div>

          {/* 4. Resíduo final */}
          <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
              Resíduo Final
            </div>
            <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-teal-700 dark:text-teal-400">
              {formatDisplayNumber(tga.residualMassPct, 1)}{' '}
              <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                %
              </span>
            </div>
            <div className="mt-1 truncate tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
              {tga.finalMassMg !== null
                ? `${formatDisplayNumber(tga.finalMassMg, 2)} mg (de ${formatDisplayNumber(tga.initialMassMg ?? 0, 2)} mg)`
                : 'Entrada em % de massa'}
            </div>
          </div>
        </div>
      )}

      {dsc && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {/* 1. Tg_mid e ΔCp */}
          <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
              Transição Vítrea (T<sub>g,mid</sub>)
            </div>
            <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-blue-700 dark:text-sky-400">
              {dsc.primaryTg ? (
                <>
                  {formatDisplayNumber(dsc.primaryTg.tMidC, 1)}{' '}
                  <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    °C
                  </span>
                </>
              ) : (
                '—'
              )}
            </div>
            <div className="mt-1 truncate tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
              {dsc.primaryTg
                ? dsc.primaryTg.deltaCpJPerGC !== null
                  ? `ΔCp = ${formatDisplayNumber(dsc.primaryTg.deltaCpJPerGC, 3)} J/(g·°C)`
                  : 'ΔCp indisponível (mW)'
                : 'Nenhuma Tg detectada'}
            </div>
          </div>

          {/* 2. Fusão principal (Tm, Tonset, |ΔHm|) */}
          <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
              Fusão Principal (T<sub>m</sub>)
            </div>
            <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {mainMelt ? (
                <>
                  {formatDisplayNumber(mainMelt.tPeakC, 1)}{' '}
                  <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    °C
                  </span>
                </>
              ) : (
                '—'
              )}
            </div>
            <div className="mt-1 truncate tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
              {mainMelt
                ? `T_onset ${formatDisplayNumber(mainMelt.tOnsetC, 1)} °C · |ΔHm| = ${
                    mainMelt.enthalpyAbsJPerG !== null
                      ? `${formatDisplayNumber(mainMelt.enthalpyAbsJPerG, 1)} J/g`
                      : '—'
                  }`
                : 'Nenhum pico endotérmico'}
            </div>
          </div>

          {/* 3. Cristalização (Tc / Tcc, |ΔHc|) */}
          <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
              {mainCryst?.role === 'cold_crystallization' ? (
                <>
                  Cristalização a Frio (T<sub>cc</sub>)
                </>
              ) : (
                <>
                  Cristalização (T<sub>c</sub>)
                </>
              )}
            </div>
            <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              {mainCryst ? (
                <>
                  {formatDisplayNumber(mainCryst.tPeakC, 1)}{' '}
                  <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    °C
                  </span>
                </>
              ) : (
                '—'
              )}
            </div>
            <div className="mt-1 truncate tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
              {mainCryst
                ? `|ΔHc| = ${
                    mainCryst.enthalpyAbsJPerG !== null
                      ? `${formatDisplayNumber(mainCryst.enthalpyAbsJPerG, 1)} J/g`
                      : '—'
                  }`
                : 'Nenhum pico exotérmico'}
            </div>
          </div>

          {/* 4. Cristalinidade (Xc%) */}
          <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
            <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
              Cristalinidade (X<sub>c</sub>)
            </div>
            {dsc.crystallinity ? (
              <>
                <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-teal-700 dark:text-teal-400">
                  {formatDisplayNumber(dsc.crystallinity.crystallinityPct, 1)}{' '}
                  <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    %
                  </span>
                </div>
                <div className="mt-1 truncate tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                  ΔH<sub>m</sub>° ={' '}
                  {formatDisplayNumber(dsc.crystallinity.enthalpy100JPerG, 0)}{' '}
                  J/g
                </div>
              </>
            ) : (
              <>
                <div className="mt-1.5 text-base font-semibold text-slate-500 dark:text-slate-400">
                  —
                </div>
                <div className="mt-1 truncate text-xs font-medium text-slate-600 dark:text-slate-300">
                  Informe ΔH<sub>m</sub>° na lateral
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
