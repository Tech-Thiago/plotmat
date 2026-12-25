import type { ElectrochemResult } from '../../modules/electrochem/index.ts';

export interface ElectrochemResultsCardsProps {
  sampleName: string;
  result: ElectrochemResult;
}

function fmt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

function fmtSci(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toExponential(dec).replace('.', ',');
}

/**
 * Faixa superior com 4 cartões KPI adaptados ao modo ativo do módulo `electrochem`.
 * Todos os badges utilizam `whitespace-nowrap shrink-0`, cabeçalho com `gap-2` e título com `min-w-0`.
 */
export function ElectrochemResultsCards({
  sampleName,
  result,
}: ElectrochemResultsCardsProps) {
  // === MODO 1: TAFEL (ASTM G102) ===
  if (result.mode === 'tafel' && result.tafel) {
    const tf = result.tafel;
    const minR2 = Math.min(tf.anodicFit?.r2 ?? 0, tf.cathodicFit?.r2 ?? 0);
    const r2Ok = tf.valid && Number.isFinite(minR2) && minR2 >= 0.95;

    return (
      <div
        aria-label={`Resumo Tafel — ${sampleName}`}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* KPI 1: E_corr */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Potencial de Corrosão (E_corr)
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-sky-300">
              {tf.referenceElectrode}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(tf.eCorrV, 4)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              V
            </span>
          </div>
          <div className="mt-0.5 truncate tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {fmt(tf.eCorrMv, 1)} mV vs. {tf.referenceElectrode}
          </div>
        </div>

        {/* KPI 2: i_corr */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Densidade de Corrosão (i_corr)
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              Tafel
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(tf.iCorrUaCm2, 2)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              µA/cm²
            </span>
          </div>
          <div className="mt-0.5 truncate tabular-nums text-xs text-slate-500 dark:text-slate-400">
            β_a = {fmt(tf.betaAMvPerDec, 1)} · β_c = {fmt(tf.betaCMvPerDec, 1)} mV/dec
          </div>
        </div>

        {/* KPI 3: R_p */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Resistência de Polarização (R_p)
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              Stern–Geary
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(tf.polarizationResistanceOhmCm2, 1)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Ω·cm²
            </span>
          </div>
          <div className="mt-0.5 truncate tabular-nums text-xs text-slate-500 dark:text-slate-400">
            B = {fmt(tf.sternGearyBMv, 2)} mV
          </div>
        </div>

        {/* KPI 4: Taxa de Corrosão CR */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Taxa de Corrosão (CR)
            </span>
            <span
              className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-semibold ${
                r2Ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300'
              }`}
            >
              R² = {fmt(minR2, 3)}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(tf.corrosionRateMmYr, 4)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              mm/ano
            </span>
          </div>
          <div className="mt-0.5 truncate tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {fmt(tf.corrosionRateMpy, 2)} mpy · ASTM G102
          </div>
        </div>
      </div>
    );
  }

  // === MODO 2: PASSIVAÇÃO & PITE (ASTM G61) ===
  if (result.mode === 'pitting' && result.pitting) {
    const pt = result.pitting;
    const hasPit = pt.ePitV !== null;

    return (
      <div
        aria-label={`Resumo Passivação e Pite — ${sampleName}`}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* KPI 1: E_corr */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Potencial de Corrosão (E_corr)
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-sky-300">
              {pt.referenceElectrode}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(pt.eCorrV, 4)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              V
            </span>
          </div>
          <div className="mt-0.5 truncate tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {fmt(pt.eCorrMv, 1)} mV vs. {pt.referenceElectrode}
          </div>
        </div>

        {/* KPI 2: E_pit */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Potencial de Pite (E_pit)
            </span>
            <span
              className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-semibold ${
                hasPit
                  ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300'
                  : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300'
              }`}
            >
              {hasPit
                ? `${fmt(pt.pittingThresholdUaCm2, 0)} µA/cm²`
                : 'Sem ruptura'}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {hasPit ? (
              <>
                {fmt(pt.ePitV, 4)}{' '}
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  V
                </span>
              </>
            ) : (
              'Não atingido'
            )}
          </div>
          <div className="mt-0.5 truncate tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {hasPit
              ? `${fmt(pt.ePitMv, 1)} mV vs. ${pt.referenceElectrode}`
              : `i_max = ${fmt(pt.maxCurrentUaCm2, 1)} µA/cm²`}
          </div>
        </div>

        {/* KPI 3: i_pass */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Corrente Passiva (i_pass)
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              Patamar ({pt.passivePointCount} pts)
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(pt.iPassMedianUaCm2, 2)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              µA/cm²
            </span>
          </div>
          <div className="mt-0.5 truncate tabular-nums text-xs text-slate-500 dark:text-slate-400">
            Média = {fmt(pt.iPassMeanUaCm2, 2)} µA/cm²
          </div>
        </div>

        {/* KPI 4: Faixa de Passivação */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Faixa de Passivação (ΔE_pass)
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              ASTM G61
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {pt.passiveRangeV !== null ? (
              <>
                {fmt(pt.passiveRangeV, 4)}{' '}
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  V
                </span>
              </>
            ) : (
              '—'
            )}
          </div>
          <div className="mt-0.5 truncate tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {pt.passiveRangeMv !== null
              ? `E_pit − E_corr = ${fmt(pt.passiveRangeMv, 1)} mV`
              : 'Sem ruptura até fim da varredura'}
          </div>
        </div>
      </div>
    );
  }

  // === MODO 3: EIS RANDLES-CPE ===
  const eis = result.eisRandles!;
  const zUnit = eis.impedanceUnit === 'Ohm*cm2' ? 'Ω·cm²' : 'Ω';
  const cUnit = eis.impedanceUnit === 'Ohm*cm2' ? 'µF/cm²' : 'µF';
  const qUnit = eis.impedanceUnit === 'Ohm*cm2' ? 'S·sⁿ/cm²' : 'S·sⁿ';
  const errOk = eis.valid && eis.relErrorPct <= 5;

  return (
    <div
      aria-label={`Resumo EIS Randles-CPE — ${sampleName}`}
      className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
    >
      {/* KPI 1: R_s */}
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
            Resistência da Solução (R_s)
          </span>
          <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-sky-300">
            {eis.useCpe ? 'Randles-CPE' : 'Randles-Cdl'}
          </span>
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fmt(eis.rs, 2)} ± {fmt(eis.rsStdErr, 2)}{' '}
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {zUnit}
          </span>
        </div>
        <div className="mt-0.5 truncate tabular-nums text-xs text-slate-500 dark:text-slate-400">
          N = {result.pointCount} freq. · R² = {fmt(eis.r2Complex, 4)}
        </div>
      </div>

      {/* KPI 2: R_ct */}
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
            Transferência de Carga (R_ct)
          </span>
          <span
            className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-semibold ${
              errOk
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300'
            }`}
          >
            Erro {fmt(eis.relErrorPct, 2)}%
          </span>
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fmt(eis.rct, 1)} ± {fmt(eis.rctStdErr, 1)}{' '}
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {zUnit}
          </span>
        </div>
        <div className="mt-0.5 truncate tabular-nums text-xs text-slate-500 dark:text-slate-400">
          {eis.converged
            ? `CNLS-LM (${eis.iterations} iter)`
            : `Não convergido (${eis.iterations} iter)`}
        </div>
      </div>

      {/* KPI 3: Parâmetros CPE (Q e n) */}
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
            {eis.useCpe ? 'Parâmetros CPE (Q, n)' : 'Capacitância Ideal (C_dl)'}
          </span>
          <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {eis.useCpe ? `n = ${fmt(eis.n, 3)}` : 'n = 1 fixo'}
          </span>
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fmtSci(eis.q, 2)}{' '}
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {eis.useCpe ? qUnit : eis.impedanceUnit === 'Ohm*cm2' ? 'F/cm²' : 'F'}
          </span>
        </div>
        <div className="mt-0.5 truncate tabular-nums text-xs text-slate-500 dark:text-slate-400">
          {eis.useCpe
            ? `n = ${fmt(eis.n, 4)} ± ${fmt(eis.nStdErr, 4)}`
            : `σ_Q = ${fmtSci(eis.qStdErr, 2)}`}
        </div>
      </div>

      {/* KPI 4: C_eff (Hsu–Mansfeld) & f_max */}
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
            Capacitância Efetiva (C_eff)
          </span>
          <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            Hsu–Mansfeld
          </span>
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fmt(eis.cEffUfCm2, 2)}{' '}
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {cUnit}
          </span>
        </div>
        <div className="mt-0.5 truncate tabular-nums text-xs text-slate-500 dark:text-slate-400">
          f_max = {fmt(eis.fMaxHz, 2)} Hz
        </div>
      </div>
    </div>
  );
}
