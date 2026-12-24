import {
  convertSteelHardnessE140,
  type HardnessScale,
  type MechTestsResult,
} from '../../modules/mechtests/index.ts';

export interface MechTestsResultsCardsProps {
  sampleName: string;
  result: MechTestsResult;
}

function fmt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

function formatE140PairSubtext(
  maxVal: number,
  minVal: number,
  scale: HardnessScale,
  convertSteelE140: boolean,
  positionCount: number,
): string {
  if (!convertSteelE140 || scale === 'HRA') {
    return `${positionCount} posições medidas`;
  }
  const maxConv = convertSteelHardnessE140(maxVal, scale);
  const minConv = convertSteelHardnessE140(minVal, scale);

  if (scale === 'HRC') {
    const maxHv = maxConv.hv !== null ? fmt(maxConv.hv, 0) : '—';
    const minHv = minConv.hv !== null ? fmt(minConv.hv, 0) : '—';
    if (maxConv.hv === null && minConv.hv === null) return '—';
    return `~${maxHv} / ${minHv} HV`;
  }

  if (scale === 'HV' || scale === 'HBW') {
    const maxHrc = maxConv.hrc !== null ? fmt(maxConv.hrc, 1) : '—';
    const minHrc = minConv.hrc !== null ? fmt(minConv.hrc, 1) : '—';
    if (maxConv.hrc === null && minConv.hrc === null) return '—';
    return `~${maxHrc} / ${minHrc} HRC`;
  }

  return `${positionCount} posições medidas`;
}

/**
 * Faixa superior com 4 cartões KPI adaptados ao modo ativo do módulo `mechtests`.
 * Todos os badges utilizam `whitespace-nowrap shrink-0`, cabeçalho com `gap-2` e título com `min-w-0`.
 */
export function MechTestsResultsCards({
  sampleName,
  result,
}: MechTestsResultsCardsProps) {
  if (result.mode === 'fatigue_sn' && result.fatigueSN) {
    const sn = result.fatigueSN;
    const r2Ok = Number.isFinite(sn.r2) && sn.r2 >= 0.85;

    return (
      <div
        aria-label={`Resumo Fadiga S-N — ${sampleName}`}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* KPI 1: Expoente de Basquin b */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Expoente de Basquin (b)
            </span>
            <span
              className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-semibold ${
                r2Ok
                  ? 'border-blue-200 bg-blue-50 text-blue-800 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-sky-300'
                  : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300'
              }`}
            >
              R² = {fmt(sn.r2, 4)}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(sn.basquinExponentB, 4)}
          </div>
          <div className="mt-0.5 truncate tabular-nums text-xs text-slate-500 dark:text-slate-400">
            C = {fmt(sn.basquinCoeffC, 1)} {sn.stressUnit} · S = C·N^b
          </div>
        </div>

        {/* KPI 2: Resistência em 10^6 ciclos */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Resistência S(10⁶ ciclos)
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300">
              50% sobrev.
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(sn.fatigueStrength1e6, 1)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {sn.stressUnit}
            </span>
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            S(10⁷) = {fmt(sn.fatigueStrength1e7, 1)} {sn.stressUnit}
          </div>
        </div>

        {/* KPI 3: Dispersão s_logN */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Dispersão (s_logN)
            </span>
            <span
              className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-semibold ${
                sn.failureCount >= 6
                  ? 'border-slate-200 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300'
              }`}
            >
              {sn.failureCount} falhas
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(sn.residualStdLogN, 4)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              décadas
            </span>
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {sn.runoutCount} run-out(s) · ν = {sn.dof}
          </div>
        </div>

        {/* KPI 4: Equação ASTM E739 */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Regressão ASTM E739
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              R = {fmt(sn.stressRatioR, 1)}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100">
            A = {fmt(sn.interceptA, 3)} · B = {fmt(sn.slopeB, 3)}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            ±{fmt(sn.interceptAStdErr, 3)} / ±{fmt(sn.slopeBStdErr, 3)} ({sn.stressType})
          </div>
        </div>
      </div>
    );
  }

  if (result.mode === 'charpy_dbtt' && result.charpyDbtt) {
    const ch = result.charpyDbtt;
    const tU = ch.tempUnit === 'C' ? '°C' : 'K';
    const eU = ch.energyUnit === 'J' ? 'J' : 'ft·lbf';
    const t27 = ch.criteriaTemperatures.find((c) => c.energyJ === 27);
    const t41 = ch.criteriaTemperatures.find((c) => c.energyJ === 41);
    const firstCrit = t27 ?? ch.criteriaTemperatures[0];
    const secondCrit = t41 ?? ch.criteriaTemperatures[1];

    return (
      <div
        aria-label={`Resumo Charpy DBTT — ${sampleName}`}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* KPI 1: DBTT (T0) */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              DBTT Média (T₀)
            </span>
            <span
              className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-semibold ${
                ch.r2 >= 0.9
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300'
              }`}
            >
              R² = {fmt(ch.r2, 4)}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(ch.dbttMid, 2)} ± {fmt(ch.paramT0StdErr, 2)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {tU}
            </span>
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            ASTM E23 · Tangente hiperbólica
          </div>
        </div>

        {/* KPI 2: Patamares USE / LSE */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Patamares (USE / LSE)
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-sky-300">
              {eU}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(ch.use, 1)} / {fmt(ch.lse, 1)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {eU}
            </span>
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            USE = {fmt(ch.use, 1)} · LSE = {fmt(ch.lse, 1)} {eU}
          </div>
        </div>

        {/* KPI 3: Critérios de Energia */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Critérios de Energia
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {firstCrit ? `${firstCrit.energyJ} J` : '—'}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {firstCrit
              ? `T_${firstCrit.energyJ}J = ${fmt(firstCrit.temperature, 1)} ${tU}`
              : '—'}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {secondCrit
              ? `T_${secondCrit.energyJ}J = ${fmt(secondCrit.temperature, 1)} ${tU}`
              : '—'}
          </div>
        </div>

        {/* KPI 4: Largura C e RMSE */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
              Largura (C) & RMSE
            </span>
            <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
              N = {result.pointCount}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            C = {fmt(ch.paramC, 2)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {tU}
            </span>
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            RMSE = {fmt(ch.rmse, 2)} {eU} · {ch.iterations} iterações LM
          </div>
        </div>
      </div>
    );
  }

  // Modo hardness_profile
  const hp = result.hardnessProfile!;
  const dU = hp.distanceUnit === 'um' ? 'µm' : 'mm';
  const chdFound = hp.caseDepth !== null;

  return (
    <div
      aria-label={`Resumo Perfil de Dureza — ${sampleName}`}
      className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
    >
      {/* KPI 1: Profundidade Efetiva CHD */}
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
            Profundidade Efetiva (CHD)
          </span>
          <span
            className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-semibold ${
              chdFound
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300'
            }`}
          >
            {chdFound
              ? `${fmt(hp.thresholdHardness, 0)} ${hp.scale}`
              : 'Não atingido'}
          </span>
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {chdFound ? (
            <>
              {fmt(hp.caseDepth, 4)}{' '}
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {dU}
              </span>
            </>
          ) : (
            'Não cruzado'
          )}
        </div>
        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          ISO 2639 · Interpolação linear
        </div>
      </div>

      {/* KPI 2: Superfície vs. Núcleo */}
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
            Superfície vs. Núcleo
          </span>
          <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-800 dark:border-sky-900/70 dark:bg-sky-950/50 dark:text-sky-300">
            {hp.scale}
          </span>
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fmt(hp.surfaceHardness, 1)} → {fmt(hp.coreHardness, 1)}{' '}
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {hp.scale}
          </span>
        </div>
        <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
          Gradiente: {fmt(hp.surfaceHardness - hp.coreHardness, 1)} {hp.scale}
        </div>
      </div>

      {/* KPI 3: Máxima / Mínima + ASTM E140 */}
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
            Máxima / Mínima
          </span>
          <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {hp.convertSteelE140 ? 'ASTM E140' : hp.scale}
          </span>
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fmt(hp.max, 1)} / {fmt(hp.min, 1)}{' '}
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {hp.scale}
          </span>
        </div>
        <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
          {formatE140PairSubtext(
            hp.max,
            hp.min,
            hp.scale,
            hp.convertSteelE140,
            hp.groupedProfile.length,
          )}
        </div>
      </div>

      {/* KPI 4: Média ± Desvio Padrão */}
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 truncate text-xs font-medium text-slate-500 dark:text-slate-400">
            Média ± Desvio Padrão
          </span>
          <span className="inline-flex shrink-0 whitespace-nowrap items-center rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 tabular-nums text-[11px] font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            CV {fmt(hp.cvPct, 1)}%
          </span>
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fmt(hp.mean, 1)} ± {fmt(hp.std, 1)}{' '}
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {hp.scale}
          </span>
        </div>
        <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
          N = {result.pointCount} indentações
        </div>
      </div>
    </div>
  );
}
