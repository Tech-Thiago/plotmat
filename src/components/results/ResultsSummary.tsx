import { Check, Copy } from 'lucide-react';
import { buildLatexTable, buildTsvTable } from '../../core/export/index.ts';
import type { StrainUnit } from '../../core/units/index.ts';
import { useCopyFeedback } from '../../hooks/useCopyFeedback.ts';
import {
  buildSingleTensileTableData,
  type TensileResult,
} from '../../modules/tensile/index.ts';
import { formatDisplayNumber } from '../upload/localeNumber.ts';

export interface ResultsSummaryProps {
  result: TensileResult;
  strainUnit: StrainUnit;
  yieldOffset: number;
  chordRange?: [number, number];
  secantStrain?: number;
  specimenName?: string;
  smoothingEnabled?: boolean;
}

function formatStrain(valueMmMm: number, strainUnit: StrainUnit): string {
  if (strainUnit === '%') {
    return `${formatDisplayNumber(valueMmMm * 100, 3)} %`;
  }
  return `${formatDisplayNumber(valueMmMm, 5)} mm/mm`;
}

function formatCompactPct(ratio: number): string {
  const pct = Number((ratio * 100).toFixed(2));
  return String(pct).replace('.', ',');
}

function summarizeHollomonReason(reason: string | null): string {
  if (!reason) return 'Critérios físicos não atendidos';
  if (reason.includes('Ausência de escoamento')) {
    return 'Sem escoamento plástico definido';
  }
  if (reason.includes('insuficiente')) {
    return 'Faixa plástica uniforme insuficiente (< 8 pts ou Δεᵥ < 0,01)';
  }
  if (reason.includes('R²')) {
    return 'Baixa linearidade em log–log (R² < 0,90)';
  }
  if (reason.includes('expoente')) {
    return 'Expoente fora do intervalo físico (0 < n < 1)';
  }
  return reason;
}

/**
 * Faixa superior de KPIs científicos com tipografia Inter tabular (24px nos valores)
 * e alto contraste para modos claro e escuro.
 */
export function ResultsSummary({
  result,
  strainUnit,
  yieldOffset,
  chordRange = [0.0005, 0.0025],
  secantStrain = 0.01,
  specimenName,
  smoothingEnabled,
}: ResultsSummaryProps) {
  const offsetPctLabel = formatDisplayNumber(yieldOffset * 100, 2);
  const { copiedKey, copyWithKey } = useCopyFeedback<'tsv' | 'latex'>(2000);

  const resolvedName =
    specimenName?.trim() || result.processedSeries.name || 'Amostra';

  const getTableData = () =>
    buildSingleTensileTableData(resolvedName, result, {
      yieldOffset,
      chordRange,
      secantStrain,
      smoothingEnabled,
    });

  const isModulusFallback =
    result.modulusMode !== 'linear' &&
    result.warnings.some((w) => w.code === 'MODULUS_RANGE_OUT_OF_BOUNDS');

  const stdErrText =
    result.youngsModulusStdErrorGPa !== null
      ? `± ${formatDisplayNumber(result.youngsModulusStdErrorGPa, 3)} GPa`
      : 'Incerteza não estimada';

  const modulusSubtitle = isModulusFallback
    ? 'Regressão linear (fallback)'
    : result.modulusMode === 'chord'
      ? `Cordal ${formatCompactPct(chordRange[0])}–${formatCompactPct(chordRange[1])}% · Incerteza não estimada`
      : result.modulusMode === 'secant'
        ? `Secante ${formatCompactPct(secantStrain)}% · Incerteza não estimada`
        : `Regressão linear · ${stdErrText}`;

  const hollomonShortReason = summarizeHollomonReason(
    result.hollomonStatus.reason,
  );

  return (
    <section
      aria-label="Indicadores principais do ensaio"
      className="space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          Indicadores — {resolvedName}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void copyWithKey('tsv', buildTsvTable(getTableData()))}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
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
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {/* Módulo de Elasticidade */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Módulo de Elasticidade (E)
          </div>
          <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {formatDisplayNumber(result.youngsModulusGPa, 2)}{' '}
            <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
              GPa
            </span>
          </div>
          <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
            {modulusSubtitle}
          </div>
        </div>

        {/* Escoamento */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            {result.yieldMode === 'zero_slope' ? (
              'Escoamento (dσ/dε = 0)'
            ) : result.yieldMode === 'luders' ? (
              'Escoamento (Lüders)'
            ) : (
              <>
                Escoamento (σ<sub>{offsetPctLabel}%</sub>)
              </>
            )}
          </div>
          {result.yieldMode === 'luders' ? (
            result.upperYieldMpa !== null && result.lowerYieldMpa !== null ? (
              <>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-2 tabular-nums">
                  <span className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                    {formatDisplayNumber(result.upperYieldMpa, 2)}{' '}
                    <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                      MPa
                    </span>
                  </span>
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    (R<sub>eH</sub>)
                  </span>
                </div>
                <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                  R<sub>eL</sub> = {formatDisplayNumber(result.lowerYieldMpa, 2)} MPa
                  {result.yieldStrain !== null
                    ? ` · εy = ${formatStrain(result.yieldStrain, strainUnit)}`
                    : ''}
                </div>
              </>
            ) : (
              <>
                <div className="mt-1.5 text-base font-semibold text-amber-700 dark:text-amber-400">
                  Não detectado
                </div>
                <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                  Sem patamar descontínuo de Lüders
                </div>
              </>
            )
          ) : result.yieldStrengthMPa !== null && result.yieldStrain !== null ? (
            <>
              <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                {formatDisplayNumber(result.yieldStrengthMPa, 2)}{' '}
                <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  MPa
                </span>
              </div>
              <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                ε<sub>y</sub> = {formatStrain(result.yieldStrain, strainUnit)}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1.5 text-base font-semibold text-amber-700 dark:text-amber-400">
                Não atingido (frágil)
              </div>
              <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                {result.yieldMode === 'zero_slope'
                  ? 'Sem máximo local pós-elástico'
                  : `Sem cruzamento da reta ${offsetPctLabel}%`}
              </div>
            </>
          )}
        </div>

        {/* UTS */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Resistência à Tração (σ<sub>UTS</sub>)
          </div>
          <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {formatDisplayNumber(result.utsMPa, 2)}{' '}
            <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
              MPa
            </span>
          </div>
          <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
            Deformação uniforme: {formatStrain(result.uniformStrain, strainUnit)}
          </div>
        </div>

        {/* Ruptura */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            {result.fractureConfirmed
              ? 'Deformação na Ruptura (detectada)'
              : 'Último Ponto Registrado (ε_f)'}
          </div>
          <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {strainUnit === '%'
              ? formatDisplayNumber(result.fractureStrain * 100, 2)
              : formatDisplayNumber(result.fractureStrain, 4)}{' '}
            <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
              {strainUnit}
            </span>
          </div>
          <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
            {result.fractureConfirmed
              ? `Tensão na ruptura: ${formatDisplayNumber(result.fractureStressMPa, 2)} MPa`
              : `Ruptura não confirmada · σ = ${formatDisplayNumber(result.fractureStressMPa, 2)} MPa`}
          </div>
        </div>

        {/* Tenacidade */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Módulo de Tenacidade (U<sub>T</sub>)
          </div>
          <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {formatDisplayNumber(result.toughnessMJm3, 2)}{' '}
            <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
              MJ/m³
            </span>
          </div>
          <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
            {result.toeShiftStrain !== 0
              ? `Correção toe ε₀ = ${formatStrain(result.toeShiftStrain, strainUnit)}`
              : 'Integral trapezoidal (ε ≥ 0)'}
          </div>
        </div>

        {/* Qualidade do ajuste */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Qualidade do Ajuste Linear (R²)
          </div>
          <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-blue-700 dark:text-sky-400">
            {formatDisplayNumber(result.elasticFit.r2, 5)}
          </div>
          <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
            RMSE: {formatDisplayNumber(result.elasticFit.rmse, 2)} MPa ·{' '}
            {result.elasticFit.pointCount} pontos
          </div>
        </div>

        {/* Módulo de Resiliência */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Módulo de Resiliência (U<sub>r</sub>)
          </div>
          {result.resilienceMJm3 !== null ? (
            <>
              <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                {formatDisplayNumber(result.resilienceMJm3, 3)}{' '}
                <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  MJ/m³
                </span>
              </div>
              <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                Energia elástica (
                {result.yieldMode === 'offset' ? 'σ₀,₂² / 2E' : 'σy² / 2E'})
              </div>
            </>
          ) : (
            <>
              <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-400 dark:text-slate-500">
                —
              </div>
              <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                {result.yieldMode === 'offset'
                  ? 'Material frágil (sem escoamento)'
                  : 'Sem escoamento detectado'}
              </div>
            </>
          )}
        </div>

        {/* Coeficiente de Resistência K (Hollomon) */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Coef. de Resistência (K)
          </div>
          {result.hollomonFit !== null ? (
            <>
              <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                {formatDisplayNumber(result.hollomonFit.kMPa, 1)}{' '}
                <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  MPa
                </span>
              </div>
              <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                Hollomon {result.hollomonFit.strainBasis === 'plastic' ? '(ε_p)' : '(ε_t)'} · R² = {formatDisplayNumber(result.hollomonFit.r2, 5)}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1.5 text-base font-semibold text-slate-500 dark:text-slate-400">
                Não aplicável
              </div>
              <div
                title={result.hollomonStatus.reason ?? undefined}
                className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                {hollomonShortReason}
              </div>
            </>
          )}
        </div>

        {/* Expoente de Encruamento n (Hollomon) */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Expoente de Encruamento (n)
          </div>
          {result.hollomonFit !== null ? (
            <>
              <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-teal-700 dark:text-teal-400">
                {formatDisplayNumber(result.hollomonFit.n, 4)}
              </div>
              <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                ± {formatDisplayNumber(result.hollomonFit.nStandardError, 4)} · R² ={' '}
                {formatDisplayNumber(result.hollomonFit.r2, 5)}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1.5 text-base font-semibold text-slate-500 dark:text-slate-400">
                Não aplicável
              </div>
              <div
                title={result.hollomonStatus.reason ?? undefined}
                className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                {hollomonShortReason}
              </div>
            </>
          )}
        </div>

        {/* Elastômeros (ASTM D412): exibido apenas quando ε >= 100% */}
        {result.modulus100Mpa !== null && (
          <div className="rounded-lg border border-slate-200/80 bg-white px-4 py-3 shadow-xs sm:col-span-2 xl:col-span-3 dark:border-slate-800 dark:bg-[#111827]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
                Tensões de Referência (ASTM D412)
              </span>
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Elastômero / grande deformação (ε ≥ 100%)
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-6 gap-y-2 tabular-nums">
              <div>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  M<sub>100</sub>:{' '}
                </span>
                <span className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {formatDisplayNumber(result.modulus100Mpa, 2)} MPa
                </span>
              </div>
              {result.modulus200Mpa !== null && (
                <div>
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    M<sub>200</sub>:{' '}
                  </span>
                  <span className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {formatDisplayNumber(result.modulus200Mpa, 2)} MPa
                  </span>
                </div>
              )}
              {result.modulus300Mpa !== null && (
                <div>
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    M<sub>300</sub>:{' '}
                  </span>
                  <span className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {formatDisplayNumber(result.modulus300Mpa, 2)} MPa
                  </span>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
