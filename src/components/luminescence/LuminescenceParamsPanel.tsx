import { Plus, Sparkles, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  buildLuminescenceSeedsFromPeaks,
  type LifetimeDecayModel,
  type LifetimeTimeUnit,
  type LuminescenceBaselineMethod,
  type LuminescenceDeconvolutionBaselineMode,
  type LuminescenceMode,
  type LuminescenceNormalization,
  type LuminescencePeak,
  type LuminescencePeakProfile,
  type QuenchingConcentrationUnit,
  type QuenchingYMode,
  type ResolvedLuminescenceParams,
  type ThermoluminescenceTempUnit,
} from '../../modules/luminescence/index.ts';
import type { LuminescenceSpecimenSession } from '../../hooks/useLuminescenceWorkspace.ts';
import { AppSelect, Switch } from '../ui/index.ts';
import { DecimalInput } from '../upload/DecimalInput.tsx';

export interface LuminescenceParamsPanelProps {
  params: ResolvedLuminescenceParams;
  detectedPeaks: readonly LuminescencePeak[];
  allSpecimens?: readonly LuminescenceSpecimenSession[];
  onChangeParams: (next: ResolvedLuminescenceParams) => void;
  onApplyToAll?: () => void;
  onBuildQuenchingFromBatch?: (
    entries: readonly { specimenId: string; concentration: number }[],
    unit: QuenchingConcentrationUnit,
    extractMode: 'peak_max' | 'fixed_wavelength' | 'integrated_area',
    targetWavelengthNm?: number,
  ) => void;
}

const MODE_OPTIONS: ReadonlyArray<{ id: LuminescenceMode; label: string }> = [
  { id: 'spectrum', label: 'Espectro PL / PLE' },
  { id: 'quenching', label: 'Stern–Volmer' },
  { id: 'lifetime', label: 'Tempo de Vida' },
  { id: 'thermoluminescence', label: 'Termoluminescência' },
];

/**
 * Painel lateral de configuração de parâmetros do módulo de Luminescência.
 */
export function LuminescenceParamsPanel({
  params,
  detectedPeaks,
  allSpecimens = [],
  onChangeParams,
  onApplyToAll,
  onBuildQuenchingFromBatch,
}: LuminescenceParamsPanelProps) {
  const [batchConcMap, setBatchConcMap] = useState<Record<string, number>>({});
  const [batchExtractMode, setBatchExtractMode] = useState<
    'peak_max' | 'fixed_wavelength' | 'integrated_area'
  >('peak_max');
  const [batchTargetWl, setBatchTargetWl] = useState<number | null>(null);

  const spectrumSpecimens = allSpecimens.filter(
    (s) => s.params.mode === 'spectrum' && s.result?.spectrum,
  );

  const update = (patch: Partial<ResolvedLuminescenceParams>) => {
    onChangeParams({ ...params, ...patch });
  };

  const updateDeconv = (
    patch: Partial<ResolvedLuminescenceParams['deconvolution']>,
  ) => {
    onChangeParams({
      ...params,
      deconvolution: { ...params.deconvolution, ...patch },
    });
  };

  return (
    <div className="space-y-3 rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Parâmetros de Luminescência
        </h3>
        {onApplyToAll && (
          <button
            type="button"
            onClick={onApplyToAll}
            className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Aplicar a todas
          </button>
        )}
      </div>

      {/* Seletor dos 4 modos */}
      <div>
        <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
          Modo de Análise
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {MODE_OPTIONS.map((m) => {
            const active = params.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => update({ mode: m.id })}
                className={`rounded-md border px-2 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/40 dark:text-sky-300'
                    : 'border-slate-200 bg-slate-50/70 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234]/60 dark:text-slate-300 dark:hover:bg-[#1A2234]'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* ==================== MODO SPECTRUM ==================== */}
      {params.mode === 'spectrum' && (
        <div className="space-y-3 border-t border-slate-200/80 pt-3 dark:border-slate-800">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Tipo de espectro
              </span>
              <AppSelect
                value={params.spectrumType}
                onChange={(e) =>
                  update({
                    spectrumType: e.target.value as 'emission' | 'excitation',
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="emission">Emissão (PL)</option>
                <option value="excitation">Excitação (PLE)</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                {params.spectrumType === 'emission'
                  ? 'λ_exc (nm) — Stokes'
                  : 'λ_em (nm) — Stokes'}
              </span>
              <DecimalInput
                value={
                  params.spectrumType === 'emission'
                    ? params.excitationWavelengthNm
                    : params.emissionWavelengthNm
                }
                onValueChange={(val) =>
                  params.spectrumType === 'emission'
                    ? update({ excitationWavelengthNm: val })
                    : update({ emissionWavelengthNm: val })
                }
                onClear={() =>
                  params.spectrumType === 'emission'
                    ? update({ excitationWavelengthNm: null })
                    : update({ emissionWavelengthNm: null })
                }
                placeholder="ex.: 350"
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Linha de base
              </span>
              <AppSelect
                value={params.baselineMethod}
                onChange={(e) =>
                  update({
                    baselineMethod: e.target.value as LuminescenceBaselineMethod,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="none">Nenhuma</option>
                <option value="linear">Linear (extremos)</option>
                <option value="asls">AsLS</option>
                <option value="poly_anchor">Polinomial (âncoras)</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Normalização
              </span>
              <AppSelect
                value={params.normalization}
                onChange={(e) =>
                  update({
                    normalization: e.target.value as LuminescenceNormalization,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="none">Nenhuma</option>
                <option value="max">Máximo = 1</option>
                <option value="area">Área = 1</option>
              </AppSelect>
            </label>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Suavização Savitzky–Golay
            </span>
            <Switch
              checked={params.smoothing.enabled}
              onChange={(checked) =>
                update({ smoothing: { ...params.smoothing, enabled: checked } })
              }
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Proeminência mín. (%)
              </span>
              <DecimalInput
                value={params.minProminencePct}
                onValueChange={(val) =>
                  update({ minProminencePct: Math.max(0.5, val) })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Distância mín. (nm)
              </span>
              <DecimalInput
                value={params.minPeakDistanceNm}
                onValueChange={(val) =>
                  update({ minPeakDistanceNm: Math.max(0.5, val) })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </label>
          </div>

          {/* Deconvolução Multi-Pico */}
          <div className="space-y-2.5 rounded-md border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-700/80 dark:bg-[#1A2234]/50">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Deconvolução Multi-Pico (LM)
              </span>
              <Switch
                checked={params.deconvolution.enabled}
                onChange={(checked) => {
                  const nextPeaks =
                    checked && params.deconvolution.peaks.length === 0
                      ? buildLuminescenceSeedsFromPeaks(
                          detectedPeaks,
                          params.deconvolution.fitMinNm,
                          params.deconvolution.fitMaxNm,
                          params.deconvolution.defaultProfile,
                        )
                      : params.deconvolution.peaks;
                  updateDeconv({ enabled: checked, peaks: nextPeaks });
                }}
              />
            </div>

            {params.deconvolution.enabled && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="mb-0.5 block text-[11px] text-slate-600 dark:text-slate-300">
                      λ mín. (nm)
                    </span>
                    <DecimalInput
                      value={params.deconvolution.fitMinNm}
                      onValueChange={(val) => updateDeconv({ fitMinNm: val })}
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-0.5 block text-[11px] text-slate-600 dark:text-slate-300">
                      λ máx. (nm)
                    </span>
                    <DecimalInput
                      value={params.deconvolution.fitMaxNm}
                      onValueChange={(val) => updateDeconv({ fitMaxNm: val })}
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="mb-0.5 block text-[11px] text-slate-600 dark:text-slate-300">
                      Perfil
                    </span>
                    <AppSelect
                      value={params.deconvolution.defaultProfile}
                      onChange={(e) => {
                        const prof = e.target.value as LuminescencePeakProfile;
                        updateDeconv({
                          defaultProfile: prof,
                          peaks: params.deconvolution.peaks.map((pk) => ({
                            ...pk,
                            profile: prof,
                          })),
                        });
                      }}
                      className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-xs dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                    >
                      <option value="gaussian">Gaussiana</option>
                      <option value="lorentzian">Lorentziana</option>
                      <option value="pseudo_voigt">Pseudo-Voigt</option>
                    </AppSelect>
                  </label>

                  <label className="block">
                    <span className="mb-0.5 block text-[11px] text-slate-600 dark:text-slate-300">
                      Base local
                    </span>
                    <AppSelect
                      value={params.deconvolution.localBaseline}
                      onChange={(e) =>
                        updateDeconv({
                          localBaseline: e.target
                            .value as LuminescenceDeconvolutionBaselineMode,
                        })
                      }
                      className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-xs dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                    >
                      <option value="none">Nenhuma</option>
                      <option value="constant">Constante</option>
                      <option value="linear">Linear</option>
                    </AppSelect>
                  </label>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Sementes ({params.deconvolution.peaks.length})
                    </span>
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          updateDeconv({
                            peaks: buildLuminescenceSeedsFromPeaks(
                              detectedPeaks,
                              params.deconvolution.fitMinNm,
                              params.deconvolution.fitMaxNm,
                              params.deconvolution.defaultProfile,
                            ),
                          })
                        }
                        className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200"
                      >
                        Auto
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const mid =
                            0.5 *
                            (params.deconvolution.fitMinNm +
                              params.deconvolution.fitMaxNm);
                          updateDeconv({
                            peaks: [
                              ...params.deconvolution.peaks,
                              {
                                id: `band-${Date.now()}`,
                                label: `Banda ${params.deconvolution.peaks.length + 1}`,
                                centerNm: Math.round(mid * 10) / 10,
                                fwhmNm: 15,
                                profile: params.deconvolution.defaultProfile,
                                eta: 0.5,
                              },
                            ],
                          });
                        }}
                        className="inline-flex items-center gap-0.5 rounded bg-blue-600 px-1.5 py-0.5 text-[11px] font-medium text-white hover:bg-blue-700"
                      >
                        <Plus className="h-3 w-3" />
                        Banda
                      </button>
                    </div>
                  </div>

                  {params.deconvolution.peaks.map((pk, idx) => (
                    <div
                      key={pk.id}
                      className="grid grid-cols-[1fr_1fr_auto] items-center gap-1.5 rounded border border-slate-200 bg-white px-2 py-1 dark:border-slate-700 dark:bg-[#111827]"
                    >
                      <DecimalInput
                        value={pk.centerNm}
                        onValueChange={(val) => {
                          const next = params.deconvolution.peaks.map((item, i) =>
                            i === idx ? { ...item, centerNm: val } : item,
                          );
                          updateDeconv({ peaks: next });
                        }}
                        placeholder="λ (nm)"
                        className="w-full rounded border border-slate-200 px-1.5 py-0.5 text-xs dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                      />
                      <DecimalInput
                        value={pk.fwhmNm}
                        onValueChange={(val) => {
                          const next = params.deconvolution.peaks.map((item, i) =>
                            i === idx ? { ...item, fwhmNm: Math.max(0.5, val) } : item,
                          );
                          updateDeconv({ peaks: next });
                        }}
                        placeholder="FWHM"
                        className="w-full rounded border border-slate-200 px-1.5 py-0.5 text-xs dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                      />
                      <button
                        type="button"
                        aria-label="Remover banda"
                        onClick={() =>
                          updateDeconv({
                            peaks: params.deconvolution.peaks.filter((_, i) => i !== idx),
                          })
                        }
                        className="text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Montagem automática de Stern-Volmer a partir de lote de espectros */}
          {onBuildQuenchingFromBatch && spectrumSpecimens.length >= 2 && (
            <div className="space-y-2 rounded-md border border-blue-200/80 bg-blue-50/40 p-2.5 dark:border-sky-900/60 dark:bg-sky-950/20">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-800 dark:text-sky-300">
                <Sparkles className="h-3.5 w-3.5" />
                Montar Stern–Volmer do lote ({spectrumSpecimens.length} espectros)
              </div>
              <div className="space-y-1">
                {spectrumSpecimens.map((sp, idx) => (
                  <div
                    key={sp.id}
                    className="grid grid-cols-[1fr_80px] items-center gap-1.5 text-xs"
                  >
                    <span className="truncate text-slate-700 dark:text-slate-300">
                      {sp.name}
                    </span>
                    <DecimalInput
                      value={batchConcMap[sp.id] ?? idx * 5}
                      onValueChange={(val) =>
                        setBatchConcMap((prev) => ({
                          ...prev,
                          [sp.id]: val,
                        }))
                      }
                      placeholder="[Q]"
                      className="w-full rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                    />
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <AppSelect
                  value={batchExtractMode}
                  onChange={(e) =>
                    setBatchExtractMode(
                      e.target.value as
                        | 'peak_max'
                        | 'fixed_wavelength'
                        | 'integrated_area',
                    )
                  }
                  className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                >
                  <option value="peak_max">Máximo do pico</option>
                  <option value="integrated_area">Área integrada</option>
                  <option value="fixed_wavelength">λ fixo (nm)</option>
                </AppSelect>
                {batchExtractMode === 'fixed_wavelength' && (
                  <DecimalInput
                    value={batchTargetWl}
                    onValueChange={(val) => setBatchTargetWl(val)}
                    onClear={() => setBatchTargetWl(null)}
                    placeholder="λ alvo"
                    className="rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                  />
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  onBuildQuenchingFromBatch(
                    spectrumSpecimens.map((sp, idx) => ({
                      specimenId: sp.id,
                      concentration: batchConcMap[sp.id] ?? idx * 5,
                    })),
                    params.concentrationUnit,
                    batchExtractMode,
                    batchTargetWl ?? undefined,
                  )
                }
                className="w-full rounded bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-sky-500 dark:text-slate-950"
              >
                Gerar curva Stern–Volmer
              </button>
            </div>
          )}
        </div>
      )}

      {/* ==================== MODO QUENCHING ==================== */}
      {params.mode === 'quenching' && (
        <div className="space-y-3 border-t border-slate-200/80 pt-3 dark:border-slate-800">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Eixo Y de entrada
              </span>
              <AppSelect
                value={params.quenchingYMode}
                onChange={(e) =>
                  update({ quenchingYMode: e.target.value as QuenchingYMode })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="intensity">Intensidade F</option>
                <option value="f0_over_f">Razão F₀/F direta</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unidade de [Q]
              </span>
              <AppSelect
                value={params.concentrationUnit}
                onChange={(e) =>
                  update({
                    concentrationUnit: e.target
                      .value as QuenchingConcentrationUnit,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="M">M (mol/L)</option>
                <option value="mM">mM</option>
                <option value="uM">µM</option>
                <option value="nM">nM</option>
              </AppSelect>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                F₀ manual (vazio = auto)
              </span>
              <DecimalInput
                value={params.manualF0}
                onValueChange={(val) => update({ manualF0: val })}
                onClear={() => update({ manualF0: null })}
                placeholder="Auto ([Q]=0)"
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                τ₀ (ns) para k_q
              </span>
              <DecimalInput
                value={params.tau0Ns}
                onValueChange={(val) => update({ tau0Ns: val })}
                onClear={() => update({ tau0Ns: null })}
                placeholder="ex.: 18,9"
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </label>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Intercepto livre (diagnóstico)
            </span>
            <Switch
              checked={params.freeIntercept}
              onChange={(checked) => update({ freeIntercept: checked })}
            />
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Ajuste log-log (K_a e sítios n)
            </span>
            <Switch
              checked={params.showDoubleLogFit}
              onChange={(checked) => update({ showDoubleLogFit: checked })}
            />
          </div>
        </div>
      )}

      {/* ==================== MODO LIFETIME ==================== */}
      {params.mode === 'lifetime' && (
        <div className="space-y-3 border-t border-slate-200/80 pt-3 dark:border-slate-800">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unidade de tempo
              </span>
              <AppSelect
                value={params.timeUnit}
                onChange={(e) =>
                  update({ timeUnit: e.target.value as LifetimeTimeUnit })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="ps">ps</option>
                <option value="ns">ns</option>
                <option value="us">µs</option>
                <option value="ms">ms</option>
                <option value="s">s</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Modelo exponencial
              </span>
              <AppSelect
                value={params.decayModel}
                onChange={(e) =>
                  update({ decayModel: e.target.value as LifetimeDecayModel })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="mono">Monoexponencial</option>
                <option value="bi">Biexponencial</option>
              </AppSelect>
            </label>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Recorte automático a partir de t₀
            </span>
            <Switch
              checked={params.autoDecayWindow}
              onChange={(checked) => update({ autoDecayWindow: checked })}
            />
          </div>

          {!params.autoDecayWindow && (
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  t inicial ({params.timeUnit})
                </span>
                <DecimalInput
                  value={params.decayStart}
                  onValueChange={(val) => update({ decayStart: val })}
                  onClear={() => update({ decayStart: null })}
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  t final ({params.timeUnit})
                </span>
                <DecimalInput
                  value={params.decayEnd}
                  onValueChange={(val) => update({ decayEnd: val })}
                  onClear={() => update({ decayEnd: null })}
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                />
              </label>
            </div>
          )}

          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Eixo Y em escala logarítmica
            </span>
            <Switch
              checked={params.logScaleY}
              onChange={(checked) => update({ logScaleY: checked })}
            />
          </div>
        </div>
      )}

      {/* ==================== MODO THERMOLUMINESCENCE ==================== */}
      {params.mode === 'thermoluminescence' && (
        <div className="space-y-3 border-t border-slate-200/80 pt-3 dark:border-slate-800">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unidade de temperatura
              </span>
              <AppSelect
                value={params.temperatureUnit}
                onChange={(e) =>
                  update({
                    temperatureUnit: e.target.value as ThermoluminescenceTempUnit,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="C">°C (Celsius)</option>
                <option value="K">K (Kelvin)</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Taxa β (K/s)
              </span>
              <DecimalInput
                value={params.heatingRateKPerS}
                onValueChange={(val) =>
                  val > 0 && update({ heatingRateKPerS: val })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Fundo térmico (incandescência)
            </span>
            <AppSelect
              value={params.tlBaselineMethod}
              onChange={(e) =>
                update({
                  tlBaselineMethod: e.target.value as LuminescenceBaselineMethod,
                })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
            >
              <option value="none">Nenhum</option>
              <option value="linear">Linear (extremos)</option>
              <option value="asls">AsLS</option>
              <option value="poly_anchor">Polinomial (âncoras)</option>
            </AppSelect>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Proeminência mín. (%)
              </span>
              <DecimalInput
                value={params.tlMinProminencePct}
                onValueChange={(val) =>
                  update({ tlMinProminencePct: Math.max(1, val) })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Distância mín. (K)
              </span>
              <DecimalInput
                value={params.tlMinPeakDistanceK}
                onValueChange={(val) =>
                  update({ tlMinPeakDistanceK: Math.max(2, val) })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
