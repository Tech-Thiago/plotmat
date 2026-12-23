import type {
  TribologyResult,
  WearSeverityClass,
} from '../../modules/tribology/index.ts';

export interface TribologyResultsCardsProps {
  sampleName: string;
  result: TribologyResult;
}

function fmt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

const SUPERSCRIPT_MAP: Record<string, string> = {
  '-': '⁻',
  '+': '',
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};

function fmtSciPt(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  if (v === 0) return '0';
  const [mant, expRaw] = v.toExponential(2).split('e');
  const exp = Number(expRaw);
  const expSup = String(exp)
    .split('')
    .map((ch) => SUPERSCRIPT_MAP[ch] ?? ch)
    .join('');
  return `${mant.replace('.', ',')} × 10${expSup}`;
}

function getCvBadgeClass(cv: number): string {
  if (cv <= 5) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300';
  }
  if (cv <= 15) {
    return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300';
  }
  return 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300';
}

function getSeverityBadge(cls: WearSeverityClass): {
  label: string;
  className: string;
} {
  switch (cls) {
    case 'muito_baixo':
      return {
        label: 'Muito baixo',
        className:
          'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300',
      };
    case 'moderado':
      return {
        label: 'Moderado',
        className:
          'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300',
      };
    case 'severo':
      return {
        label: 'Severo',
        className:
          'border-red-200 bg-red-50 text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300',
      };
    default:
      return {
        label: 'N/A',
        className:
          'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300',
      };
  }
}

/**
 * Faixa superior com 4 cartões KPI adaptados ao modo ativo de Tribologia & Usinagem.
 */
export function TribologyResultsCards({
  sampleName,
  result,
}: TribologyResultsCardsProps) {
  if (result.mode === 'friction_wear' && result.frictionWear) {
    const fw = result.frictionWear;
    const sev = getSeverityBadge(fw.wear?.severityClass ?? 'nao_calculado');

    return (
      <div
        aria-label={`Resumo ASTM G99 — ${sampleName}`}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        {/* KPI 1: Atrito estacionário */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-xs font-medium text-slate-500 dark:text-slate-400">
              Atrito Estacionário (μ̄_est ± s)
            </span>
            <span
              className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-semibold ${getCvBadgeClass(fw.cofSteadyCvPct)}`}
            >
              CV {fmt(fw.cofSteadyCvPct, 1)}%
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(fw.cofSteadyMean, 3)} ± {fmt(fw.cofSteadyStd, 3)}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            Faixa: {fmt(fw.cofSteadyMin, 3)}–{fmt(fw.cofSteadyMax, 3)} ({fw.steadyStatePointCount} pts)
          </div>
        </div>

        {/* KPI 2: Running-in */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Running-in (L_run-in)
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(fw.runInDistanceM, 1)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              m
            </span>
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            μ_inicial = {fmt(fw.cofInitial, 3)} · L_total = {fmt(fw.totalDistanceM, 0)} m
          </div>
        </div>

        {/* KPI 3: Volume desgastado */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Volume Desgastado (V)
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fw.wear?.volumeMm3 !== null && fw.wear?.volumeMm3 !== undefined ? (
              <>
                {fmt(fw.wear.volumeMm3, fw.wear.volumeMm3 < 0.1 ? 5 : 3)}{' '}
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  mm³
                </span>
              </>
            ) : (
              <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                Não calculado
              </span>
            )}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            F_N = {fmt(result.resolvedParams.normalLoadN, 1)} N · Método:{' '}
            {result.resolvedParams.wearCalcMethod === 'mass_loss'
              ? 'Δm/ρ'
              : result.resolvedParams.wearCalcMethod === 'ball_scar'
                ? 'Calota G99'
                : result.resolvedParams.wearCalcMethod === 'volume_direct'
                  ? 'Direto'
                  : 'Nenhum'}
          </div>
        </div>

        {/* KPI 4: Taxa de desgaste específico de Archard k */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-xs font-medium text-slate-500 dark:text-slate-400">
              Taxa de Archard (k)
            </span>
            <span
              className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${sev.className}`}
            >
              {sev.label}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fw.wear?.specificWearRateMm3Nm !== null &&
            fw.wear?.specificWearRateMm3Nm !== undefined ? (
              <>
                {fmtSciPt(fw.wear.specificWearRateMm3Nm)}{' '}
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  mm³/(N·m)
                </span>
              </>
            ) : (
              <span className="text-sm font-semibold text-slate-500 dark:text-slate-400">
                —
              </span>
            )}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            k = V / (F_N · L)
          </div>
        </div>
      </div>
    );
  }

  if (result.mode === 'taylor_life' && result.taylorLife) {
    const t = result.taylorLife;
    const r2Badge =
      t.r2 >= 0.98
        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300'
        : t.r2 >= 0.95
          ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300'
          : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300';

    const showCustomTarget = Math.abs(t.targetLifeMin - 60) > 1e-6 && Math.abs(t.targetLifeMin - 15) > 1e-6;

    return (
      <div
        aria-label={`Resumo Taylor ISO 3685 — ${sampleName}`}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-xs font-medium text-slate-500 dark:text-slate-400">
              Expoente de Taylor (n ± σₙ)
            </span>
            <span
              className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-semibold ${r2Badge}`}
            >
              R² = {fmt(t.r2, 4)}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(t.taylorN, 3)} ± {fmt(t.taylorNStdErr, 3)}
          </div>
          <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
            {t.materialRangeHint}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Constante de Taylor (C)
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(t.taylorC, 1)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              m/min
            </span>
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Velocidade para T = 1 min (N = {result.pointCount})
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Velocidade V₆₀ (T = 60 min)
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(t.v60MMin, 1)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              m/min
            </span>
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Referência padrão ISO 3685
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {showCustomTarget
              ? `Velocidade V_${fmt(t.targetLifeMin, 0)} (Alvo)`
              : 'Velocidade V₁₅ (T = 15 min)'}
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(showCustomTarget ? t.vTargetMMin : t.v15MMin, 1)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              m/min
            </span>
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {showCustomTarget
              ? `V₁₅ = ${fmt(t.v15MMin, 1)} m/min`
              : `Alvo configurado: ${fmt(t.targetLifeMin, 0)} min`}
          </div>
        </div>
      </div>
    );
  }

  // Modo flank_wear
  const fl = result.flankWear!;
  return (
    <div
      aria-label={`Resumo Desgaste de Flanco ISO 3685 — ${sampleName}`}
      className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
    >
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 text-xs font-medium text-slate-500 dark:text-slate-400">
            Tempo de Vida (T_vida)
          </span>
          <span
            className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
              fl.criterionReached
                ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300'
                : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300'
            }`}
          >
            {fl.criterionReached ? 'Atingido' : 'Incompleto'}
          </span>
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fl.toolLifeMin !== null ? (
            <>
              {fmt(fl.toolLifeMin, 2)}{' '}
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                min
              </span>
            </>
          ) : (
            <span className="text-sm font-semibold text-amber-700 dark:text-amber-300">
              Critério não atingido
            </span>
          )}
        </div>
        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Interpolação linear em V_B = {fmt(fl.vbCriterionMm, 2)} mm
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Taxa Linear (dV_B/dt)
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fl.linearWearRateUmMin !== null ? (
            <>
              {fmt(fl.linearWearRateUmMin, 2)}{' '}
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                µm/min
              </span>
            </>
          ) : (
            '—'
          )}
        </div>
        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
          Estágio II (20%–80% até o critério)
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Desgaste Máximo (V_B,máx)
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fmt(fl.maxVbMm, 3)}{' '}
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            mm
          </span>
        </div>
        <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
          Tempo máximo: {fmt(fl.maxTimeMin, 1)} min ({result.pointCount} pts)
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Critério ISO 3685
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          V_B = {fmt(fl.vbCriterionMm, 2)}{' '}
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            mm
          </span>
        </div>
        <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
          {fl.cuttingSpeedMMin !== null
            ? `V_c = ${fmt(fl.cuttingSpeedMMin, 1)} m/min`
            : 'V_c não informada'}
        </div>
      </div>
    </div>
  );
}
