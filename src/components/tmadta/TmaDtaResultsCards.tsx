import {
  formatDtaUnit,
  formatTmaTgUncertainty,
  type TmaDtaResult,
} from '../../modules/tmadta/index.ts';

export interface TmaDtaResultsCardsProps {
  sampleName: string;
  result: TmaDtaResult;
}

function fmt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

/**
 * Faixa superior de cartões KPI adaptada ao modo TMA ou DTA.
 */
export function TmaDtaResultsCards({
  sampleName,
  result,
}: TmaDtaResultsCardsProps) {
  if (result.mode === 'tma' && result.tma) {
    const tma = result.tma;
    const tg = tma.glassTransition;
    return (
      <div
        aria-label={`Resumo TMA — ${sampleName}`}
        className="grid grid-cols-2 gap-2.5 xl:grid-cols-4"
      >
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            CTE Secante (ASTM E831)
          </div>
          <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
            {fmt(tma.alphaSecantPpmPerC, 2)} ×10⁻⁶ °C⁻¹
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            Faixa {fmt(tma.cteRangeC[0], 0)}–{fmt(tma.cteRangeC[1], 0)} °C · L₀ = {fmt(tma.initialLengthMm, 1)} mm
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            CTE Regressão Linear (OLS)
          </div>
          <div className="mt-1 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(tma.alphaOlsPpmPerC, 2)} ± {fmt(tma.alphaOlsStandardError, 2)} ×10⁻⁶ °C⁻¹
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            R² = {fmt(tma.cteOlsR2, 5)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Transição Vítrea T_g (ASTM E1545)
          </div>
          <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
            {tg ? `${fmt(tg.tgC, 1)} ${formatTmaTgUncertainty(tg.sigmaTgC)} °C` : 'Não detectada'}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {tg
              ? `α₂/α₁ = ${fmt(tg.alphaRatio, 2)} · Δα = ${fmt(tg.deltaAlphaPpmPerC, 1)} ppm/°C`
              : 'Sem mudança de inclinação clara'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Inclinações Vítreo / Borrachoso
          </div>
          <div className="mt-1 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {tg
              ? `α₁ ${fmt(tg.preFit.alphaPpmPerC, 1)} · α₂ ${fmt(tg.postFit.alphaPpmPerC, 1)}`
              : '—'}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {tg
              ? `R₁² ${fmt(tg.preFit.r2, 4)} · R₂² ${fmt(tg.postFit.r2, 4)}`
              : 'Ative T_g para polímeros/vidros'}
          </div>
        </div>
      </div>
    );
  }

  // Modo DTA
  const dta = result.dta;
  const main = dta?.mainEvent ?? null;
  const unit = dta ? formatDtaUnit(dta.signalUnit) : 'µV';
  const exoCount = dta?.events.filter((e) => e.type === 'exothermic').length ?? 0;
  const endoCount = dta?.events.filter((e) => e.type === 'endothermic').length ?? 0;

  return (
    <div
      aria-label={`Resumo DTA — ${sampleName}`}
      className="grid grid-cols-2 gap-2.5 xl:grid-cols-4"
    >
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Evento Principal (T_pico)
        </div>
        <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
          {main ? `${fmt(main.tPeakC, 1)} °C` : '—'}
        </div>
        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {main
            ? `${main.type === 'exothermic' ? 'Exotérmico' : 'Endotérmico'} · ${fmt(main.amplitude, 2)} ${unit}`
            : 'Nenhum pico detectado'}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Onset Extrapolado (ASTM E794)
        </div>
        <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
          {main ? `${fmt(main.tOnsetC, 1)} °C` : '—'}
        </div>
        <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
          {main ? `T_endset = ${fmt(main.tEndsetC, 1)} °C` : '—'}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Degrau de T_g (DTA)
        </div>
        <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
          {dta?.tgStep ? `${fmt(dta.tgStep.tgMidC, 1)} °C` : 'Não detectado'}
        </div>
        <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
          {dta?.tgStep
            ? `Onset ${fmt(dta.tgStep.tgOnsetC, 1)} · Fim ${fmt(dta.tgStep.tgEndC, 1)} °C`
            : 'Linha de base sem degrau claro'}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Eventos Detectados
        </div>
        <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
          {dta ? `${dta.events.length} evento(s)` : '0'}
        </div>
        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          {exoCount} exo · {endoCount} endo ({dta?.exoDirection === 'exo_up' ? 'Exo ↑' : 'Exo ↓'})
        </div>
      </div>
    </div>
  );
}
