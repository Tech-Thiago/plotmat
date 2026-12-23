import {
  formatFlowClassificationLabel,
  formatFlowModelParametersSummary,
  type RheologyResult,
} from '../../modules/rheology/index.ts';

export interface RheologyResultsCardsProps {
  sampleName: string;
  result: RheologyResult;
}

function fmt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

function fmtSmart(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs === 0) return '0';
  if (abs >= 1000) return v.toFixed(1).replace('.', ',');
  if (abs >= 10) return v.toFixed(2).replace('.', ',');
  if (abs >= 0.1) return v.toFixed(3).replace('.', ',');
  return v.toExponential(2).replace('.', ',');
}

/**
 * Faixa superior de cartões KPI adaptada ao modo Fluxo ou Oscilatório.
 */
export function RheologyResultsCards({
  sampleName,
  result,
}: RheologyResultsCardsProps) {
  if (result.mode === 'flow' && result.flow) {
    const fl = result.flow;
    const sel = fl.selectedModel;
    const plModel = fl.models.find((m) => m.id === 'power_law' && m.valid);

    return (
      <div
        aria-label={`Resumo Reologia (Fluxo) — ${sampleName}`}
        className="grid grid-cols-2 gap-2.5 xl:grid-cols-4"
      >
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Modelo Ativo
          </div>
          <div className="mt-1 text-base font-bold text-slate-900 dark:text-slate-100">
            {sel.name}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            R² = {fmt(sel.r2, 5)} · RMSE = {fmtSmart(sel.rmsePa)} Pa
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Parâmetros Ajustados
          </div>
          <div className="mt-1 tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100">
            {formatFlowModelParametersSummary(sel)}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            {sel.equationText}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Comportamento de Fluxo
          </div>
          <div className="mt-1 text-sm font-bold text-slate-900 dark:text-slate-100">
            {formatFlowClassificationLabel(fl.powerLawClassification)}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {plModel?.parameters.n !== undefined
              ? `Índice n = ${fmt(plModel.parameters.n, 3)} (Lei de Potência)`
              : 'Classificação indisponível'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Faixa de Viscosidade η
          </div>
          <div className="mt-1 tabular-nums text-sm font-bold text-slate-900 dark:text-slate-100">
            {fmtSmart(fl.viscosityAtMinRatePaS)} → {fmtSmart(fl.viscosityAtMaxRatePaS)} Pa·s
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            τ_máx = {fmtSmart(fl.maxStressPa)} Pa ({fl.fitPointCount} pts)
          </div>
        </div>
      </div>
    );
  }

  // Modo Oscilatório
  const osc = result.oscillatory;
  const cross = osc?.crossover ?? null;
  const lvr = osc?.lvr ?? null;
  const isFreq = osc?.subtype === 'frequency_sweep';

  return (
    <div
      aria-label={`Resumo Reologia (Oscilatório) — ${sampleName}`}
      className="grid grid-cols-2 gap-2.5 xl:grid-cols-4"
    >
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Crossover (G′ = G″)
        </div>
        <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
          {cross ? `${fmtSmart(cross.xValue)} ${osc?.xUnitLabel ?? ''}` : 'Não detectado'}
        </div>
        <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
          {cross
            ? `G_c = ${fmtSmart(cross.modulusPa)} Pa`
            : 'Sem cruzamento na faixa'}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          {isFreq ? 'Tempo de Relaxação λ_c' : 'Limite da LVR'}
        </div>
        <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
          {isFreq
            ? cross?.relaxationTimeS !== null && cross?.relaxationTimeS !== undefined
              ? `${fmtSmart(cross.relaxationTimeS)} s`
              : '—'
            : lvr
              ? `${fmtSmart(lvr.lvrLimitX)} ${osc?.xUnitLabel ?? ''}`
              : 'Não ultrapassado'}
        </div>
        <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
          {isFreq
            ? 'λ_c = 1 / ω_c'
            : lvr
              ? `Platô G′₀ = ${fmtSmart(lvr.plateauStorageModulusPa)} Pa (±${fmt(lvr.tolerancePct, 0)}%)`
              : 'G′ estável em toda a varredura'}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Fator de Perda (tan δ)
        </div>
        <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
          {osc ? fmt(osc.medianTanDelta, 3) : '—'}
        </div>
        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Mediana (G″ / G′)
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Diagnóstico Viscoelástico
        </div>
        <div className="mt-1 text-xs font-bold leading-snug text-slate-900 dark:text-slate-100">
          {osc?.dominantBehaviorLabel ?? '—'}
        </div>
        <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
          {result.pointCount} pontos analisados
        </div>
      </div>
    </div>
  );
}
