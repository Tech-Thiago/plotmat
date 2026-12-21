import type {
  LuminescenceResult,
  QuenchingConcentrationUnit,
} from '../../modules/luminescence/index.ts';

const UNIT_TO_MOLAR_INV: Record<QuenchingConcentrationUnit, number> = {
  M: 1,
  mM: 1e3,
  uM: 1e6,
  nM: 1e9,
};

export interface LuminescenceResultsCardsProps {
  sampleName: string;
  result: LuminescenceResult;
}

function fmt(value: number | null | undefined, dec = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toFixed(dec).replace('.', ',');
}

function fmtSci(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return value.toExponential(2).replace('.', ',');
}

/**
 * Faixa superior de cartões KPI adaptada ao modo ativo de Luminescência.
 */
export function LuminescenceResultsCards({
  sampleName,
  result,
}: LuminescenceResultsCardsProps) {
  if (result.mode === 'spectrum' && result.spectrum) {
    const sp = result.spectrum;
    const mp = sp.mainPeak;
    return (
      <div
        aria-label={`Resumo dos resultados de ${sampleName}`}
        className="grid grid-cols-2 gap-2.5 xl:grid-cols-4"
      >
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Pico principal ({sp.spectrumType === 'emission' ? 'λ_em' : 'λ_exc'})
          </div>
          <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
            {mp ? `${fmt(mp.wavelengthNm, 1)} nm` : '—'}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {mp ? `${fmt(mp.energyEv, 3)} eV · FWHM ${fmt(mp.fwhmNm, 1)} nm` : `${sp.peaks.length} pico(s)`}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Deslocamento de Stokes
          </div>
          <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
            {sp.stokesShift ? `${fmt(sp.stokesShift.deltaLambdaNm, 1)} nm` : '—'}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {sp.stokesShift
              ? `${fmt(sp.stokesShift.deltaWavenumberCm1, 0)} cm⁻¹ · ${fmt(sp.stokesShift.deltaEnergyEv, 3)} eV`
              : 'Informe λ_exc / λ_em'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              CIE 1931 (x, y)
            </span>
            {sp.cie1931 && (
              <span
                className="inline-block h-4 w-4 rounded-full border border-slate-300 shadow-xs dark:border-slate-600"
                style={{ backgroundColor: sp.cie1931.hexColor }}
                title={`Cor aproximada: ${sp.cie1931.hexColor}`}
              />
            )}
          </div>
          <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
            {sp.cie1931 ? `(${fmt(sp.cie1931.x, 3)}; ${fmt(sp.cie1931.y, 3)})` : 'Fora do visível'}
          </div>
          <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
            {sp.cie1931
              ? `${sp.cie1931.colorRegionLabel} · ${sp.cie1931.cctK !== null ? `${fmt(sp.cie1931.cctK, 0)} K` : 'Fora do locus'}`
              : 'Requer 380–780 nm'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {sp.deconvolution ? 'Deconvolução Multi-Pico' : 'Picos & Área'}
          </div>
          <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
            {sp.deconvolution
              ? `R² = ${fmt(sp.deconvolution.r2, 4)}`
              : `${sp.peaks.length} pico(s)`}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {sp.deconvolution
              ? `${sp.deconvolution.components.length} bandas · RMSE ${fmt(sp.deconvolution.rmse, 3)}`
              : `Área total: ${fmt(sp.totalCorrectedArea, 1)}`}
          </div>
        </div>
      </div>
    );
  }

  if (result.mode === 'quenching' && result.quenching) {
    const q = result.quenching;
    const molarScale = UNIT_TO_MOLAR_INV[q.concentrationUnit];
    const ksvMolarErr = q.ksvStandardError * molarScale;
    const molarText =
      Math.abs(q.ksvMolar) >= 1e4 || (Math.abs(q.ksvMolar) > 0 && Math.abs(q.ksvMolar) < 0.1)
        ? `${fmtSci(q.ksvMolar)} ± ${fmtSci(ksvMolarErr)} M⁻¹`
        : `${fmt(q.ksvMolar, 1)} ± ${fmt(ksvMolarErr, 1)} M⁻¹`;

    return (
      <div
        aria-label={`Resumo de Stern-Volmer — ${sampleName}`}
        className="grid grid-cols-2 gap-2.5 xl:grid-cols-4"
      >
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Constante Stern–Volmer (K_SV)
          </div>
          <div className="mt-1 tabular-nums text-base font-bold text-slate-900 dark:text-slate-100">
            {fmt(q.ksv, 4)} ± {fmt(q.ksvStandardError, 4)} {q.concentrationUnit}⁻¹
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {molarText}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Constante Bimolecular (k_q)
          </div>
          <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
            {q.kqMolarPerS !== null ? `${fmtSci(q.kqMolarPerS)} M⁻¹s⁻¹` : '—'}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {q.tau0Ns !== null ? `τ₀ = ${fmt(q.tau0Ns, 2)} ns` : 'Informe τ₀ (ns)'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Qualidade do Ajuste Linear
          </div>
          <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
            R² = {fmt(q.r2, 4)}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            Intercepto = {fmt(q.intercept, 3)} · RMSE = {fmt(q.rmse, 4)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Ligação Log–Log (K_a, n)
          </div>
          <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
            {q.doubleLogFit ? `n = ${fmt(q.doubleLogFit.bindingSitesN, 2)}` : '—'}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {q.doubleLogFit
              ? `log K_a = ${fmt(q.doubleLogFit.logKa, 2)} · R² = ${fmt(q.doubleLogFit.r2, 4)}`
              : 'Ative o ajuste log-log'}
          </div>
        </div>
      </div>
    );
  }

  if (result.mode === 'lifetime' && result.lifetime) {
    const lt = result.lifetime;
    return (
      <div
        aria-label={`Resumo de Tempo de Vida — ${sampleName}`}
        className="grid grid-cols-2 gap-2.5 xl:grid-cols-4"
      >
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Componente τ₁ {lt.model === 'bi' ? `(f_int ${fmt(lt.f1IntPct, 1)}%)` : '(Mono)'}
          </div>
          <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
            {fmt(lt.tau1, 3)} {lt.timeUnit}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            A₁ = {fmt(lt.a1, 1)} · f_amp = {fmt(lt.f1AmpPct, 1)}%
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Componente τ₂ {lt.model === 'bi' && lt.f2IntPct !== null ? `(f_int ${fmt(lt.f2IntPct, 1)}%)` : ''}
          </div>
          <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
            {lt.tau2 !== null ? `${fmt(lt.tau2, 3)} ${lt.timeUnit}` : '—'}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            {lt.a2 !== null
              ? `A₂ = ${fmt(lt.a2, 1)} · f_amp = ${fmt(lt.f2AmpPct, 1)}%`
              : 'Modelo monoexponencial'}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Tempos de Vida Médios
          </div>
          <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
            ⟨τ⟩_int = {fmt(lt.tauAvgInt, 3)} {lt.timeUnit}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            ⟨τ⟩_amp = {fmt(lt.tauAvgAmp, 3)} {lt.timeUnit}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Ajuste Levenberg–Marquardt
          </div>
          <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
            R² = {fmt(lt.r2, 5)}
          </div>
          <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
            RMSE = {fmt(lt.rmse, 2)} · y₀ = {fmt(lt.y0, 1)}
          </div>
        </div>
      </div>
    );
  }

  // Thermoluminescence
  const tl = result.thermoluminescence;
  const mp = tl?.mainPeak ?? null;
  return (
    <div
      aria-label={`Resumo de Termoluminescência — ${sampleName}`}
      className="grid grid-cols-2 gap-2.5 xl:grid-cols-4"
    >
      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Pico Glow Principal (T_m)
        </div>
        <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
          {mp ? `${fmt(mp.tmC, 1)} °C` : '—'}
        </div>
        <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
          {mp ? `${fmt(mp.tmK, 1)} K · ω = ${fmt(mp.omegaK, 1)} K` : 'Nenhum pico glow'}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Simetria μ_g e Ordem Cinética
        </div>
        <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
          {mp ? `μ_g = ${fmt(mp.symmetryFactorMuG, 3)}` : '—'}
        </div>
        <div className="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">
          {mp ? mp.kineticOrderLabel : '—'}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Energia de Ativação (Chen 1969)
        </div>
        <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
          {mp ? `${fmt(mp.eaChenMeanEv, 3)} eV` : '—'}
        </div>
        <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
          {mp
            ? `τ: ${fmt(mp.eaChenTauEv, 2)} · δ: ${fmt(mp.eaChenDeltaEv, 2)} · ω: ${fmt(mp.eaChenOmegaEv, 2)}`
            : '—'}
        </div>
      </div>

      <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Referência Urbach & Picos
        </div>
        <div className="mt-1 tabular-nums text-lg font-bold text-slate-900 dark:text-slate-100">
          {mp ? `${fmt(mp.eaUrbachEv, 3)} eV` : '—'}
        </div>
        <div className="mt-0.5 tabular-nums text-xs text-slate-500 dark:text-slate-400">
          {tl ? `${tl.peaks.length} pico(s) · β = ${fmt(tl.heatingRateKPerS, 1)} K/s` : '—'}
        </div>
      </div>
    </div>
  );
}
