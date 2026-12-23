import type { KineticsResult } from '../../../modules/thermal/index.ts';

export interface KineticsResultsCardsProps {
  sampleName: string;
  result: KineticsResult;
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

function fmtSciPt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  if (v === 0) return '0';
  const [mant, expRaw] = v.toExponential(dec).split('e');
  const exp = Number(expRaw);
  const expSup = String(exp)
    .split('')
    .map((ch) => SUPERSCRIPT_MAP[ch] ?? ch)
    .join('');
  return `${mant.replace('.', ',')} × 10${expSup}`;
}

function getR2BadgeClass(r2: number): string {
  if (r2 >= 0.99) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300';
  }
  if (r2 >= 0.98) {
    return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300';
  }
  return 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300';
}

function getCvBadgeClass(cv: number): string {
  if (cv <= 5) {
    return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300';
  }
  if (cv <= 10) {
    return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300';
  }
  return 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/70 dark:bg-red-950/50 dark:text-red-300';
}

/**
 * Faixa superior com 4 cartões KPI adaptados ao modo ativo de Cinética Térmica.
 */
export function KineticsResultsCards({
  sampleName,
  result,
}: KineticsResultsCardsProps) {
  if (result.mode === 'kissinger') {
    const betaMin = result.points[0]?.beta;
    const betaMax = result.points[result.points.length - 1]?.beta;
    const betaUnit =
      result.resolvedParams.betaUnit === 'K_s' ? 'K/s' : '°C/min';

    return (
      <div
        aria-label={`Resumo Kissinger ASTM E698 — ${sampleName}`}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-xs font-medium text-slate-500 dark:text-slate-400">
              Energia de Ativação (Ea ± σ)
            </span>
            <span
              className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-semibold ${getR2BadgeClass(result.r2)}`}
            >
              R² = {fmt(result.r2, 4)}
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(result.eaKjMol, 2)} ± {fmt(result.eaStdErrKjMol, 2)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              kJ/mol
            </span>
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            ASTM E698 · R = 8,3145 J/(mol·K)
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Fator Pré-Exponencial (A)
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmtSciPt(result.preExpA, 2)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {result.preExpUnit}
            </span>
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            A = (Ea / R) · exp(intercepto)
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Logaritmo Natural ln(A)
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(result.lnA, 2)}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            RMSE = {fmt(result.rmse, 4)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Faixa de Taxas (β)
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(betaMin, 1)}–{fmt(betaMax, 1)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              {betaUnit}
            </span>
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            N = {result.pointCount} taxas · Razão {fmt(result.betaRatio, 1)}×
          </div>
        </div>
      </div>
    );
  }

  if (result.mode === 'isoconversional') {
    const isStable = !result.isMultiStepSuggested;

    return (
      <div
        aria-label={`Resumo Isoconversional OFW/KAS — ${sampleName}`}
        className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
      >
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-xs font-medium text-slate-500 dark:text-slate-400">
              Ea OFW Médio ± s
            </span>
            <span
              className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-semibold ${getCvBadgeClass(result.cvOfwPct)}`}
            >
              CV {fmt(result.cvOfwPct, 1)}%
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(result.meanEaOfw, 2)} ± {fmt(result.stdEaOfw, 2)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              kJ/mol
            </span>
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Ozawa–Flynn–Wall (ASTM E1641)
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-xs font-medium text-slate-500 dark:text-slate-400">
              Ea KAS Médio ± s
            </span>
            <span
              className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-semibold ${getCvBadgeClass(result.cvKasPct)}`}
            >
              CV {fmt(result.cvKasPct, 1)}%
            </span>
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(result.meanEaKas, 2)} ± {fmt(result.stdEaKas, 2)}{' '}
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              kJ/mol
            </span>
          </div>
          <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Kissinger–Akahira–Sunose
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0 text-xs font-medium text-slate-500 dark:text-slate-400">
              Estabilidade do Mecanismo
            </span>
            <span
              className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                isStable
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/50 dark:text-emerald-300'
                  : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300'
              }`}
            >
              {isStable ? 'Etapa única' : 'Multietapa'}
            </span>
          </div>
          <div className="mt-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
            {isStable ? 'Ea(α) consistente' : 'Mecanismo variável'}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            Variação extremo-a-extremo: {fmt(result.eaVariationPct, 1)}%
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Curvas & Faixa de α
          </div>
          <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {result.curveCount} taxas · {result.levels.length} níveis
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            α = {fmt(result.resolvedParams.alphaMin, 2)}–
            {fmt(result.resolvedParams.alphaMax, 2)} (Δα ={' '}
            {fmt(result.resolvedParams.alphaStep, 2)})
          </div>
        </div>
      </div>
    );
  }

  // Modo Avrami / JMAK
  const u = result.timeUnit;
  const shortMechanism =
    result.avramiN < 1.5
      ? 'Crescimento 1D / difusão'
      : result.avramiN < 2.5
        ? 'Crescimento 2D (lamelar)'
        : result.avramiN < 3.5
          ? 'Esferulítico 3D (instantânea)'
          : result.avramiN <= 4.5
            ? 'Esferulítico 3D (esporádica)'
            : 'Expoente elevado (n > 4,5)';

  return (
    <div
      aria-label={`Resumo Avrami JMAK — ${sampleName}`}
      className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4"
    >
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="min-w-0 text-xs font-medium text-slate-500 dark:text-slate-400">
            Expoente de Avrami (n ± σ)
          </span>
          <span
            className={`inline-flex shrink-0 whitespace-nowrap items-center rounded-full border px-2 py-0.5 tabular-nums text-[11px] font-semibold ${getR2BadgeClass(result.r2)}`}
          >
            R² = {fmt(result.r2, 4)}
          </span>
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fmt(result.avramiN, 2)} ± {fmt(result.avramiNErr, 2)}
        </div>
        <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
          Janela X = {fmt(result.resolvedParams.fitAlphaMin, 2)}–
          {fmt(result.resolvedParams.fitAlphaMax, 2)} ({result.fitPointCount}{' '}
          pts)
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Constante Cinética (k)
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fmtSciPt(result.rateConstantK, 2)}{' '}
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {result.rateConstantUnit}
          </span>
        </div>
        <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
          ln(k) = {fmt(result.lnK, 3)}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Meia-Transformação (t₁/₂)
        </div>
        <div className="mt-1.5 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
          {fmt(result.tHalfModel, 2)}{' '}
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {u}
          </span>
        </div>
        <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
          Exp.:{' '}
          {result.tHalfExperimental !== null
            ? `${fmt(result.tHalfExperimental, 2)} ${u}`
            : '—'}
          {result.tHalfDiffPct !== null
            ? ` (Δ ${fmt(result.tHalfDiffPct, 1)}%)`
            : ''}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Interpretação Geométrica
        </div>
        <div className="mt-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
          {shortMechanism}
        </div>
        <div
          className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400"
          title={result.mechanismHint}
        >
          {result.mechanismHint}
        </div>
      </div>
    </div>
  );
}
