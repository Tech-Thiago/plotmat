import type { StrainUnit } from '../../core/units/index.ts';
import type { TensileResult } from '../../modules/tensile/index.ts';
import { formatDisplayNumber } from '../upload/localeNumber.ts';

export interface ResultsSummaryProps {
  result: TensileResult;
  strainUnit: StrainUnit;
  yieldOffset: number;
}

function formatStrain(valueMmMm: number, strainUnit: StrainUnit): string {
  if (strainUnit === '%') {
    return `${formatDisplayNumber(valueMmMm * 100, 3)} %`;
  }
  return `${formatDisplayNumber(valueMmMm, 5)} mm/mm`;
}

/**
 * Faixa superior de KPIs científicos com tipografia Inter tabular (24px nos valores)
 * e alto contraste para modos claro e escuro.
 */
export function ResultsSummary({
  result,
  strainUnit,
  yieldOffset,
}: ResultsSummaryProps) {
  const offsetPctLabel = formatDisplayNumber(yieldOffset * 100, 2);

  return (
    <section
      aria-label="Indicadores principais do ensaio"
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3"
    >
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
          ± {formatDisplayNumber(result.youngsModulusStdErrorGPa, 3)} GPa (erro padrão)
        </div>
      </div>

      {/* Escoamento */}
      <div className="rounded-lg border border-slate-200/80 bg-white px-4 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
          Escoamento (σ<sub>{offsetPctLabel}%</sub>)
        </div>
        {result.yieldStrengthMPa !== null && result.yieldStrain !== null ? (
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
              Sem cruzamento da reta {offsetPctLabel}%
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
          Deformação na Ruptura (ε<sub>f</sub>)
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
          Tensão na ruptura: {formatDisplayNumber(result.fractureStressMPa, 2)} MPa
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
    </section>
  );
}
