import {
  formatRegressionModelLabel,
  type XyFitResult,
} from '../../modules/xyfit/index.ts';

export interface XyFitResultsCardsProps {
  sampleName: string;
  result: XyFitResult;
}

function fmt(v: number | null | undefined, dec = 4): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

function fmtConfPct(p: number): string {
  return (p * 100).toFixed(p === 0.9545 ? 2 : 0).replace('.', ',') + '%';
}

function fmtDofExpr(dof: number): string {
  if (!Number.isFinite(dof)) return 'ν_eff = ∞';
  if (dof > 1000) return 'ν_eff > 1000';
  return `ν_eff = ${dof.toFixed(1).replace('.', ',')}`;
}

/**
 * Faixa superior com 4 cartões KPI adaptados ao modo ativo do módulo `xyfit`.
 * Todos os badges utilizam `whitespace-nowrap shrink-0`, cabeçalho com `gap-2` e título com `min-w-0`.
 */
export function XyFitResultsCards({
  sampleName,
  result,
}: XyFitResultsCardsProps) {
  if (result.mode === 'regression' && result.regression) {
    const r = result.regression;
    const isWls = r.effectiveWeighting !== 'none';
    const chi2Badge =
      !isWls || r.chi2Red === null
        ? {
            label: 'OLS',
            className:
              'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
          }
        : r.chi2Red >= 0.25 && r.chi2Red <= 2.5
          ? {
              label: 'Ótimo',
              className:
                'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300',
            }
          : {
              label: 'Alerta',
              className:
                'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300',
            };

    const primaryParam =
      r.model === 'linear'
        ? r.parameters.find((p) => p.symbol === 'b')
        : r.model === 'poly2'
          ? r.parameters.find((p) => p.symbol === 'c2')
          : r.model === 'poly3'
            ? r.parameters.find((p) => p.symbol === 'c3')
            : r.parameters.find((p) => p.symbol === 'B');

    return (
      <div
        aria-label={`Resumo Regressão XY — ${sampleName}`}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* KPI 1: Modelo & R² */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Ajuste ({isWls ? 'R² ponderado' : 'R²'})
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-blue-800 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-sky-300">
              {isWls ? 'R²w' : 'R²'} {fmt(r.r2, 4)}
            </span>
          </div>
          <div className="mt-1.5 truncate text-sm font-bold text-slate-900 dark:text-slate-100">
            {formatRegressionModelLabel(r.model)}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            R²_adj = {fmt(r.r2Adj, 4)} · IC {fmtConfPct(r.confidenceLevel)}
          </div>
        </div>

        {/* KPI 2: χ²_red */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Qui-Quadrado Reduzido (χ²_red)
            </span>
            <span
              className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${chi2Badge.className}`}
            >
              {chi2Badge.label}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {r.chi2Red !== null ? fmt(r.chi2Red, 3) : 'Sem σ_y (OLS)'}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {r.chi2 !== null
              ? `χ² = ${fmt(r.chi2, 2)} · ν = ${r.dof}`
              : `s_r = ${fmt(r.residualStdErr, 4)} · ν = ${r.dof}`}
          </div>
        </div>

        {/* KPI 3: Parâmetro Principal */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              {primaryParam ? primaryParam.label : 'Parâmetro principal'}
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {primaryParam?.symbol ?? '—'}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {primaryParam
              ? `${fmt(primaryParam.value, 4)} ± ${fmt(primaryParam.stdErr, 4)}`
              : '—'}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {r.parameters[0] && r.parameters[0] !== primaryParam
              ? `${r.parameters[0].symbol} = ${fmt(r.parameters[0].value, 3)} ± ${fmt(r.parameters[0].stdErr, 3)}`
              : `t = ${fmt(r.tFactor, 3)}`}
          </div>
        </div>

        {/* KPI 4: RMSE & Pontos */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              RMSE & Graus de Liberdade
            </span>
            <span
              className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-semibold ${
                r.outlierCount > 0
                  ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300'
              }`}
            >
              {r.outlierCount > 0
                ? `${r.outlierCount} outlier(s)`
                : `N = ${result.pointCount}`}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(r.rmse, 4)}{' '}
            {result.resolvedParams.yUnit && (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {result.resolvedParams.yUnit}
              </span>
            )}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            ν = N − p = {r.dof} · {r.parameters.length} parâmetros
          </div>
        </div>
      </div>
    );
  }

  if (result.mode === 'gum_budget' && result.gumBudget) {
    const g = result.gumBudget;
    return (
      <div
        aria-label={`Resumo ISO GUM — ${sampleName}`}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Resultado Expandido ({g.measurandSymbol} ± U)
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300">
              {fmtConfPct(g.confidenceLevel)}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(g.bestEstimate, 4)} ± {fmt(g.expandedUncertainty, 4)}{' '}
            {g.unit && (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {g.unit}
              </span>
            )}
          </div>
          <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
            {g.measurandName} · JCGM 100:2008
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Incerteza Combinada (u_c)
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-blue-800 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-sky-300">
              {g.relativeUncertaintyPct !== null
                ? `${fmt(g.relativeUncertaintyPct, 3)}%`
                : '—'}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(g.combinedUncertainty, 5)}{' '}
            {g.unit && (
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {g.unit}
              </span>
            )}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {g.typeAUncertainty !== null
              ? `u_A = ${fmt(g.typeAUncertainty, 5)} (N = ${g.readingCount})`
              : 'Somente fontes Tipo B'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Abrangência (k & ν_eff)
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {fmtDofExpr(g.effectiveDof)}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            k = {fmt(g.coverageFactorK, 4)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Welch–Satterthwaite · t de Student
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Fonte Dominante
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300">
              {fmt(g.dominantSourceSharePct, 1)}%
            </span>
          </div>
          <div className="mt-1.5 truncate text-sm font-bold text-slate-900 dark:text-slate-100">
            {g.dominantSourceName ?? '—'}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {g.components.length} fonte(s) no balanço
          </div>
        </div>
      </div>
    );
  }

  // Modo propagation
  const pr = result.propagation!;
  return (
    <div
      aria-label={`Resumo Propagação ISO GUM — ${sampleName}`}
      className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
    >
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
            Mensurando ({pr.outputSymbol} ± U)
          </span>
          <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300">
            {fmtConfPct(pr.confidenceLevel)}
          </span>
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fmt(pr.outputValue, 4)} ± {fmt(pr.expandedUncertainty, 4)}{' '}
          {pr.outputUnit && (
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {pr.outputUnit}
            </span>
          )}
        </div>
        <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
          {pr.formulaText}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
            Incerteza Combinada (u_c)
          </span>
          <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-blue-800 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-sky-300">
            {pr.relativeUncertaintyPct !== null
              ? `${fmt(pr.relativeUncertaintyPct, 2)}%`
              : '—'}
          </span>
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fmt(pr.combinedUncertainty, 4)}{' '}
          {pr.outputUnit && (
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {pr.outputUnit}
            </span>
          )}
        </div>
        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Propagação analítica (∂Y/∂Xᵢ)
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
            Fator k & ν_eff
          </span>
          <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {fmtDofExpr(pr.effectiveDof)}
          </span>
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          k = {fmt(pr.coverageFactorK, 4)}
        </div>
        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Welch–Satterthwaite · ISO GUM
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
            Variável Dominante
          </span>
          <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300">
            {fmt(pr.dominantVariableSharePct, 1)}%
          </span>
        </div>
        <div className="mt-1.5 font-mono text-base font-bold text-slate-900 dark:text-slate-100">
          {pr.dominantVariableSymbol ?? '—'}
        </div>
        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {pr.sensitivityRows.length} variável(is) de entrada
        </div>
      </div>
    </div>
  );
}
