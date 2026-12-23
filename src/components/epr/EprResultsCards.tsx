import type { EprResult } from '../../modules/epr/index.ts';

export interface EprResultsCardsProps {
  sampleName: string;
  result: EprResult;
}

function fmtPt(val: number | null | undefined, dec: number): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return val.toFixed(dec).replace('.', ',');
}

function fmtSciPt(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  if (Math.abs(val) === 0) return '0,00';
  if (Math.abs(val) >= 1e-2 && Math.abs(val) < 1e5) {
    return val.toFixed(2).replace('.', ',');
  }
  return val.toExponential(2).replace('.', ',');
}

/**
 * Cards de KPI principais do espectro CW-EPR ativo:
 * 1. Fator g principal (com B0 em mT e G)
 * 2. Largura pico-a-pico ΔB_pp (mT e G) e razão A/B
 * 3. Acoplamento Hiperfino (quando multipleto detectado) OU Forma de Linha dominante
 * 4. Integral Dupla DI (e DI_norm quando parâmetros quantitativos forem informados)
 */
export function EprResultsCards({ sampleName, result }: EprResultsCardsProps) {
  const primary = result.primaryLine;
  const hf = result.hyperfine;
  const fit = result.lineshapeFit;

  const gValue = hf?.gIso ?? fit?.gFactor ?? primary?.gFactor ?? null;
  const b0Mt = hf?.centerFieldMt ?? fit?.b0Mt ?? primary?.b0Mt ?? null;
  const b0G = b0Mt !== null ? b0Mt * 10 : null;

  const deltaBppMt = fit?.deltaBppMt ?? primary?.deltaBppMt ?? null;
  const deltaBppG = deltaBppMt !== null ? deltaBppMt * 10 : null;
  const asymAB = primary?.asymmetryAB ?? null;

  return (
    <div
      aria-label={`Indicadores CW-EPR de ${sampleName}`}
      className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
    >
      {/* Card 1: Fator g */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {hf ? 'Fator g isotrópico' : 'Fator g principal'}
          </span>
          <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-sky-950/60 dark:text-sky-300">
            {result.detectedBand}
          </span>
        </div>
        <div className="mt-1 font-mono text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {fmtPt(gValue, 4)}
        </div>
        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          B₀ = {fmtPt(b0Mt, 2)} mT ({fmtPt(b0G, 1)} G)
        </div>
      </div>

      {/* Card 2: Largura pico-a-pico e A/B */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Largura pico-a-pico (ΔB_pp)
          </span>
          {asymAB !== null && Number.isFinite(asymAB) && (
            <span
              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                asymAB > 1.3
                  ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              A/B = {fmtPt(asymAB, 2)}
            </span>
          )}
        </div>
        <div className="mt-1 font-mono text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {deltaBppMt !== null ? `${fmtPt(deltaBppMt, 3)} mT` : '—'}
        </div>
        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {deltaBppG !== null ? `${fmtPt(deltaBppG, 2)} G` : 'Sem linha detectada'}
          {asymAB !== null && asymAB > 1.3 ? ' · Assimetria Dysoniana' : ''}
        </div>
      </div>

      {/* Card 3: Hiperfino (quando detectado) OU Forma de Linha */}
      {hf ? (
        <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3.5 shadow-xs dark:border-indigo-900/60 dark:bg-indigo-950/20">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-indigo-700 dark:text-indigo-300">
              Acoplamento Hiperfino (A)
            </span>
            <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-800 dark:bg-indigo-900/70 dark:text-indigo-200">
              N = {hf.lineCount} · I = {hf.nuclearSpinLabel}
            </span>
          </div>
          <div className="mt-1 font-mono text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {fmtPt(hf.couplingAMt, 2)} mT
          </div>
          <div className="mt-1 text-xs text-slate-600 dark:text-slate-300">
            {fmtPt(hf.couplingAG, 1)} G · {fmtPt(hf.couplingAMhz, 1)} MHz
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Forma de Linha Dominante
            </span>
            {fit && (
              <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                R² = {fmtPt(fit.r2, 4)}
              </span>
            )}
          </div>
          <div className="mt-1 text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {fit
              ? fit.selectedModel === 'lorentzian'
                ? 'Lorentziana'
                : 'Gaussiana'
              : 'Não ajustada'}
          </div>
          <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {fit
              ? fit.broadeningMechanism === 'homogeneous'
                ? 'Alargamento homogêneo'
                : 'Alargamento não homogêneo'
              : 'Ative o ajuste nos parâmetros'}
          </div>
        </div>
      )}

      {/* Card 4: Integral Dupla DI */}
      <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Integral Dupla (DI)
          </span>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            ∝ N_spins
          </span>
        </div>
        <div className="mt-1 font-mono text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
          {fmtSciPt(result.integration.doubleIntegral)}
        </div>
        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          {result.integration.normalizedDoubleIntegral !== null
            ? `DI_norm = ${fmtSciPt(result.integration.normalizedDoubleIntegral)}`
            : 'u.a.·mT² (2 estágios)'}
        </div>
      </div>
    </div>
  );
}
