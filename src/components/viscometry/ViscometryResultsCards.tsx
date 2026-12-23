import {
  ASTM_D1200_FORD_CUPS,
  formatVerdictLabel,
  type ViscometryResult,
  type ViscometryVerdict,
} from '../../modules/viscometry/index.ts';

export interface ViscometryResultsCardsProps {
  sampleName: string;
  result: ViscometryResult;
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
  if (v === null || v === undefined || !Number.isFinite(v) || v <= 0) return '—';
  const [mant, expRaw] = v.toExponential(2).split('e');
  const exp = Number(expRaw);
  const expSup = String(exp)
    .split('')
    .map((ch) => SUPERSCRIPT_MAP[ch] ?? ch)
    .join('');
  return `${mant.replace('.', ',')} × 10${expSup}`;
}

function getVerdictBadgeClass(verdict: ViscometryVerdict): string {
  switch (verdict) {
    case 'conforme':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300';
    case 'atencao':
      return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300';
    case 'critico':
      return 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300';
  }
}

function getCvBadgeClass(cv: number | null): string {
  if (cv === null || !Number.isFinite(cv)) {
    return 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';
  }
  if (cv <= 3.0) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300';
  }
  if (cv <= 5.0) {
    return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300';
  }
  return 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300';
}

/**
 * Faixa superior com 4 cartões KPI e auditoria crítica ASTM D1200 & Arrhenius.
 */
export function ViscometryResultsCards({
  sampleName,
  result,
}: ViscometryResultsCardsProps) {
  const cupSpec =
    result.resolvedParams.fordCupOrifice !== 'none'
      ? ASTM_D1200_FORD_CUPS[result.resolvedParams.fordCupOrifice]
      : null;

  const astm = result.astmCompliance;
  const outCount = astm.belowRangeCount + astm.aboveRangeCount;

  return (
    <div
      aria-label={`Resumo Viscosimetria — ${sampleName}`}
      className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
    >
      {/* Card 1: Veredito & Status ASTM D1200 */}
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Veredito & ASTM D1200
          </span>
          <span
            className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${getVerdictBadgeClass(result.verdict)}`}
          >
            {formatVerdictLabel(result.verdict)}
          </span>
        </div>
        <div className="mt-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
          {cupSpec ? cupSpec.label : 'Sem Copo Ford'}
        </div>
        <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
          {astm.totalChecked > 0
            ? `${astm.compliantCount}/${astm.totalChecked} conformes${outCount > 0 ? ` (${outCount} fora)` : ''}`
            : 'Sem coluna de tempo t (s)'}
          {result.meanEffluxTimeS !== null
            ? ` · t̄ = ${fmt(result.meanEffluxTimeS, 2)}${result.stdEffluxTimeS !== null ? ` ± ${fmt(result.stdEffluxTimeS, 2)}` : ''} s`
            : ''}
        </div>
      </div>

      {/* Card 2: Viscosidade Média */}
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Viscosidade Média (η̄ ± s)
          </span>
          {result.cvViscosityPct !== null && (
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-semibold ${getCvBadgeClass(result.cvViscosityPct)}`}
            >
              CV {fmt(result.cvViscosityPct, 2)}%
            </span>
          )}
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fmt(result.meanViscosityCp, 2)}
          {result.stdViscosityCp !== null ? ` ± ${fmt(result.stdViscosityCp, 2)}` : ''}{' '}
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            cP (mPa·s)
          </span>
        </div>
        <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
          N = {result.pointCount} · ΔT = {fmt(result.tempSpanC, 2)} °C (
          {fmt(result.minTempC, 1)}–{fmt(result.maxTempC, 1)} °C)
        </div>
      </div>

      {/* Card 3: Energia de Ativação (E_a) */}
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Energia de Ativação (Eₐ)
        </div>
        {result.arrheniusValid && result.arrhenius ? (
          <>
            <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
              {fmt(result.arrhenius.activationEnergyKjMol, 2)} ±{' '}
              {fmt(result.arrhenius.activationEnergyStdErrKjMol, 2)}{' '}
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                kJ/mol
              </span>
            </div>
            <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
              Arrhenius R² = {fmt(result.arrhenius.r2, 4)} · RMSE ={' '}
              {fmt(result.arrhenius.rmseCp, 2)} cP
            </div>
          </>
        ) : (
          <>
            <div className="mt-1.5 text-sm font-bold text-slate-700 dark:text-slate-200">
              {result.isNearlyIsothermal
                ? 'Ensaio isotérmico'
                : 'Ajuste indisponível'}
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              {result.isNearlyIsothermal
                ? 'ΔT < 5 °C (controle de replicatas)'
                : 'Requer N ≥ 3 e Eₐ > 0'}
            </div>
          </>
        )}
      </div>

      {/* Card 4: Viscosidade em T_ref */}
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Viscosidade em T_ref ({fmt(result.resolvedParams.referenceTempC, 1)} °C)
        </div>
        {result.arrheniusValid && result.arrhenius ? (
          <>
            <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
              {fmt(result.arrhenius.etaAtRefTempCp, 2)}{' '}
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                cP
              </span>
              {result.arrhenius.isExtrapolation && (
                <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                  Extrapolado
                </span>
              )}
            </div>
            <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
              η₀ = {fmtSciPt(result.arrhenius.preExponentialEta0Cp)} cP
            </div>
          </>
        ) : (
          <>
            <div className="mt-1.5 text-sm font-bold text-slate-700 dark:text-slate-200">
              Requer ΔT ≥ 5 °C
            </div>
            <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Sem extrapolação térmica em ensaio isotérmico
            </div>
          </>
        )}
      </div>
    </div>
  );
}
