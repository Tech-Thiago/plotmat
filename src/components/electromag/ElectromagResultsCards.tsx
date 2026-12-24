import type { ElectromagResult } from '../../modules/electromag/index.ts';

export interface ElectromagResultsCardsProps {
  sampleName: string;
  result: ElectromagResult;
}

function fmt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

function fmtSci(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toExponential(dec).replace('.', ',');
}

function fmtHysteresisArea(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const absV = Math.abs(v);
  if (absV === 0) return '0,00';
  if (absV >= 1000) return Math.round(v).toLocaleString('pt-BR');
  if (absV >= 10) return v.toFixed(1).replace('.', ',');
  if (absV >= 0.01) return v.toFixed(3).replace('.', ',');
  return v.toExponential(2).replace('.', ',');
}

/**
 * Faixa superior com 4 cartões KPI adaptados ao modo ativo do módulo `electromag`.
 * Todos os badges utilizam `whitespace-nowrap shrink-0`, cabeçalho com `gap-2` e título com `min-w-0`.
 */
export function ElectromagResultsCards({
  sampleName,
  result,
}: ElectromagResultsCardsProps) {
  // === MODO 1A: CURVA I–V ÔHMICO ===
  if (result.mode === 'iv_curve' && result.ivCurve?.ivModel === 'ohmic') {
    const iv = result.ivCurve;
    const r2Ok = Number.isFinite(iv.r2) && iv.r2 >= 0.98;
    const hasGeom = iv.resistivityOhmCm !== null && iv.conductivitySCm !== null;
    const gMs = iv.conductanceS !== null ? iv.conductanceS * 1e3 : null;

    return (
      <div
        aria-label={`Resumo Curva I–V Ôhmica — ${sampleName}`}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* KPI 1: Resistência R */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Resistência (R)
            </span>
            <span
              className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-semibold ${
                r2Ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300'
              }`}
            >
              R² = {fmt(iv.r2, 4)}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(iv.resistanceOhm, 2)} ± {fmt(iv.resistanceOhmStdErr, 2)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Ω
            </span>
          </div>
          <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
            Lei de Ohm · ASTM F43 / B193
          </div>
        </div>

        {/* KPI 2: Condutância G */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Condutância (G)
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-sky-300">
              1 / R
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {gMs !== null && Math.abs(gMs) >= 0.1 && Math.abs(gMs) < 1000 ? (
              <>
                {fmt(gMs, 2)}{' '}
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  mS
                </span>
              </>
            ) : (
              <>
                {fmtSci(iv.conductanceS, 3)}{' '}
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  S
                </span>
              </>
            )}
          </div>
          <div className="mt-0.5 truncate tabular-nums text-xs text-slate-500 dark:text-slate-400">
            I₀ = {fmtSci(iv.interceptCurrentA, 2)} A
          </div>
        </div>

        {/* KPI 3: Resistividade ρ & Condutividade σ */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Resistividade (ρ) & σ
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {hasGeom ? 'Volumétrica' : 'Informar L e A'}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {hasGeom ? (
              <>
                {fmt(iv.resistivityOhmCm, 3)}{' '}
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Ω·cm
                </span>
              </>
            ) : (
              'Informar L e A'
            )}
          </div>
          <div className="mt-0.5 truncate tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {hasGeom
              ? `σ = ${fmt(iv.conductivitySCm, 4)} S/cm`
              : 'Defina L > 0 e A > 0 no painel'}
          </div>
        </div>

        {/* KPI 4: Qualidade & Amostragem */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Qualidade & Amostragem
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              N = {result.pointCount}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmtSci(iv.rmse, 2)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              A (RMSE)
            </span>
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            ν = {iv.dof} · V ({iv.voltageUnit}) × I ({iv.currentUnit})
          </div>
        </div>
      </div>
    );
  }

  // === MODO 1B: CURVA I–V VARISTOR ===
  if (result.mode === 'iv_curve' && result.ivCurve?.ivModel === 'varistor') {
    const iv = result.ivCurve;
    const r2Ok = Number.isFinite(iv.r2) && iv.r2 >= 0.95;

    return (
      <div
        aria-label={`Resumo Varistor I–V — ${sampleName}`}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* KPI 1: Coeficiente α */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Não-Linearidade (α)
            </span>
            <span
              className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-semibold ${
                r2Ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300'
              }`}
            >
              R² = {fmt(iv.r2, 4)}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(iv.alpha, 2)} ± {fmt(iv.alphaStdErr, 2)}
          </div>
          <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
            I = K·V^α · IEEE Std C62.11
          </div>
        </div>

        {/* KPI 2: Tensão de Ruptura V_ref */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Tensão de Ruptura (V_ref)
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-blue-800 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-sky-300">
              {fmt(iv.referenceCurrentMa, 1)} mA
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(iv.breakdownVoltageV, 2)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              V
            </span>
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            log₁₀(K) = {fmt(iv.log10K, 3)}
          </div>
        </div>

        {/* KPI 3: Campo de Ruptura E_b */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Campo de Ruptura (E_b)
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              L = {fmt(iv.sampleLengthCm * 10, 1)} mm
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {iv.breakdownFieldVmm !== null ? (
              <>
                {fmt(iv.breakdownFieldVmm, 1)}{' '}
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  V/mm
                </span>
              </>
            ) : (
              'Informar L'
            )}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            E_b = V_ref / (10·L_cm)
          </div>
        </div>

        {/* KPI 4: Janela de Ajuste */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Janela de Ajuste
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {iv.fitPointCount}/{result.pointCount} pts
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            I ≥ {fmt(result.resolvedParams.varistorMinCurrentMa, 2)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              mA
            </span>
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            RMSE = {fmt(iv.rmse, 4)} (log₁₀ mA)
          </div>
        </div>
      </div>
    );
  }

  // === MODO 2: CONDUTIVIDADE ARRHENIUS ===
  if (result.mode === 'arrhenius_cond' && result.arrheniusCond) {
    const ar = result.arrheniusCond;
    const r2Ok = Number.isFinite(ar.r2) && ar.r2 >= 0.98;

    return (
      <div
        aria-label={`Resumo Condutividade Arrhenius — ${sampleName}`}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* KPI 1: E_a (eV) */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Energia de Ativação (E_a)
            </span>
            <span
              className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-semibold ${
                r2Ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300'
              }`}
            >
              R² = {fmt(ar.r2, 4)}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(ar.activationEnergyEv, 3)} ± {fmt(ar.activationEnergyEvStdErr, 3)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              eV
            </span>
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            k_B = 8,6173×10⁻⁵ eV/K (CODATA 2018)
          </div>
        </div>

        {/* KPI 2: E_a (kJ/mol) */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              E_a Molar
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-sky-300">
              kJ/mol
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(ar.activationEnergyKjMol, 2)} ±{' '}
            {fmt(ar.activationEnergyKjMolStdErr, 2)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              kJ/mol
            </span>
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            Inclinação b = {fmt(ar.slopeB, 1)} K
          </div>
        </div>

        {/* KPI 3: Fator Pré-Exponencial σ_0 */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Pré-Exponencial (σ₀)
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {ar.preExponentialUnit}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmtSci(ar.preExponentialSigma0, 2)}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            ln(σ₀) = {fmt(ar.interceptA, 3)} ± {fmt(ar.interceptAStdErr, 3)}
          </div>
        </div>

        {/* KPI 4: Modelo & Amostragem */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Modelo & Amostragem
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              N = {result.pointCount}
            </span>
          </div>
          <div className="mt-1.5 text-base font-bold text-slate-900 dark:text-slate-100">
            {ar.arrheniusForm === 'sigma_T' ? 'ln(σ·T)' : 'ln(σ)'}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            RMSE = {fmt(ar.rmse, 4)} · ν = {ar.dof}
          </div>
        </div>
      </div>
    );
  }

  // === MODO 3: HISTERESE MAGNÉTICA M–H / B–H ===
  const hy = result.hysteresisMH!;
  const classBadgeClass =
    hy.classification === 'soft'
      ? 'border-blue-200 bg-blue-50 text-blue-800 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-sky-300'
      : hy.classification === 'semihard'
        ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300'
        : hy.classification === 'hard'
          ? 'border-purple-200 bg-purple-50 text-purple-800 dark:border-purple-900/70 dark:bg-purple-950/50 dark:text-purple-300'
          : 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';

  const classShort =
    hy.classification === 'soft'
      ? 'Mole'
      : hy.classification === 'semihard'
        ? 'Semiduro'
        : hy.classification === 'hard'
          ? 'Duro'
          : 'Indefinido';

  return (
    <div
      aria-label={`Resumo Histerese Magnética — ${sampleName}`}
      className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
    >
      {/* KPI 1: Saturação M_s */}
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
            Saturação ({hy.curveType === 'BH' ? 'B_s' : 'M_s'})
          </span>
          <span
            className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${classBadgeClass}`}
          >
            {classShort}
          </span>
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fmt(hy.ms, 2)}{' '}
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {hy.magUnit}
          </span>
        </div>
        <div className="mt-0.5 truncate tabular-nums text-xs text-slate-500 dark:text-slate-400">
          H_max = {fmt(hy.hMax, 0)} {hy.fieldUnit} · N = {result.pointCount}
        </div>
      </div>

      {/* KPI 2: Remanência M_r & Quadratura S */}
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
            Remanência ({hy.curveType === 'BH' ? 'B_r' : 'M_r'})
          </span>
          <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300">
            S = {fmt(hy.squarenessRatio, 3)}
          </span>
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fmt(hy.mr, 2)}{' '}
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {hy.magUnit}
          </span>
        </div>
        <div className="mt-0.5 truncate tabular-nums text-xs text-slate-500 dark:text-slate-400">
          M_r⁺ = {fmt(hy.mrPlus, 2)} · M_r⁻ = {fmt(hy.mrMinus, 2)}
        </div>
      </div>

      {/* KPI 3: Coercividade H_c */}
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
            Coercividade (H_c)
          </span>
          <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-sky-300">
            {hy.fieldUnit}
          </span>
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fmt(hy.hc, 1)}{' '}
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {hy.fieldUnit}
          </span>
        </div>
        <div className="mt-0.5 truncate tabular-nums text-xs text-slate-500 dark:text-slate-400">
          H_eb = {fmt(hy.exchangeBias, 2)} {hy.fieldUnit}
        </div>
      </div>

      {/* KPI 4: Perda por Histerese (Área) */}
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
            Perda por Histerese
          </span>
          <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            ∮ M dH
          </span>
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fmtHysteresisArea(hy.loopArea)}
        </div>
        <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
          {hy.loopAreaUnit} · Shoelace
        </div>
      </div>
    </div>
  );
}
