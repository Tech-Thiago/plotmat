import type {
  FlowInputType,
  FlowStressUnit,
  FlowViscosityUnit,
  OscillatoryAmpUnit,
  OscillatoryFreqUnit,
  OscillatoryModulusUnit,
  OscillatorySubtype,
  ResolvedRheologyParams,
  RheologyMode,
  RheologyModelId,
} from '../../modules/rheology/index.ts';
import { AppSelect } from '../ui/index.ts';
import { DecimalInput } from '../upload/DecimalInput.tsx';

export interface RheologyParamsPanelProps {
  params: ResolvedRheologyParams;
  onChangeParams: (next: ResolvedRheologyParams) => void;
  onApplyToAll?: () => void;
}

const MODE_OPTIONS: ReadonlyArray<{ id: RheologyMode; label: string }> = [
  { id: 'flow', label: 'Fluxo / Viscosidade' },
  { id: 'oscillatory', label: 'Oscilatório (G′, G″)' },
];

/**
 * Painel lateral de parâmetros para o módulo de Reologia.
 */
export function RheologyParamsPanel({
  params,
  onChangeParams,
  onApplyToAll,
}: RheologyParamsPanelProps) {
  const update = (patch: Partial<ResolvedRheologyParams>) => {
    onChangeParams({ ...params, ...patch });
  };

  return (
    <div className="space-y-3 rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Parâmetros de Reologia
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

      {/* Seletor de modo */}
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
        {MODE_OPTIONS.map((m, idx) => {
          const active = params.mode === m.id;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => update({ mode: m.id })}
              className={`rounded-md border px-2 py-1.5 text-xs font-semibold transition-colors ${
                idx === 2 ? 'sm:col-span-2' : ''
              } ${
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

      {/* ==================== MODO FLUXO ==================== */}
      {params.mode === 'flow' && (
        <div className="space-y-3 border-t border-slate-200/80 pt-3 dark:border-slate-800">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Grandeza de entrada (Y)
              </span>
              <AppSelect
                value={params.flowInputType}
                onChange={(e) =>
                  update({ flowInputType: e.target.value as FlowInputType })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="shear_stress">Tensão τ</option>
                <option value="viscosity">Viscosidade η</option>
              </AppSelect>
            </label>

            {params.flowInputType === 'shear_stress' ? (
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Unidade de τ
                </span>
                <AppSelect
                  value={params.stressUnit}
                  onChange={(e) =>
                    update({ stressUnit: e.target.value as FlowStressUnit })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                >
                  <option value="Pa">Pa</option>
                  <option value="mPa">mPa (→ Pa)</option>
                </AppSelect>
              </label>
            ) : (
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Unidade de η
                </span>
                <AppSelect
                  value={params.viscosityUnit}
                  onChange={(e) =>
                    update({
                      viscosityUnit: e.target.value as FlowViscosityUnit,
                    })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                >
                  <option value="Pa_s">Pa·s</option>
                  <option value="mPa_s">mPa·s / cP (→ Pa·s)</option>
                </AppSelect>
              </label>
            )}
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Modelo reológico
            </span>
            <AppSelect
              value={params.model}
              onChange={(e) =>
                update({ model: e.target.value as RheologyModelId })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
            >
              <option value="auto">Automático (melhor R² / RMSE)</option>
              <option value="newtonian">Newtoniano (τ = η·γ̇)</option>
              <option value="power_law">Lei de Potência (τ = K·γ̇ⁿ)</option>
              <option value="bingham">Bingham (τ = τ₀ + η_p·γ̇)</option>
              <option value="herschel_bulkley">
                Herschel–Bulkley (τ = τ₀ + K·γ̇ⁿ)
              </option>
              <option value="casson">Casson (√τ = √τ₀ + √(η_∞·γ̇))</option>
            </AppSelect>
          </label>

          <div>
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Faixa de ajuste [γ̇_min, γ̇_max] (s⁻¹, vazio = auto)
            </span>
            <div className="grid grid-cols-2 gap-2">
              <DecimalInput
                value={params.fitRange ? params.fitRange[0] : null}
                onValueChange={(val) =>
                  update({
                    fitRange: [
                      Math.max(0, val),
                      params.fitRange ? params.fitRange[1] : Math.max(val * 10, val + 10),
                    ],
                  })
                }
                onClear={() => update({ fitRange: null })}
                placeholder="γ̇ mín (s⁻¹)"
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
              <DecimalInput
                value={params.fitRange ? params.fitRange[1] : null}
                onValueChange={(val) =>
                  update({
                    fitRange: [
                      params.fitRange ? params.fitRange[0] : 0.01,
                      Math.max(0, val),
                    ],
                  })
                }
                onClear={() => update({ fitRange: null })}
                placeholder="γ̇ máx (s⁻¹)"
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </div>
          </div>
        </div>
      )}

      {/* ==================== MODO OSCILATÓRIO ==================== */}
      {params.mode === 'oscillatory' && (
        <div className="space-y-3 border-t border-slate-200/80 pt-3 dark:border-slate-800">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Subtipo de ensaio oscilatório
            </span>
            <AppSelect
              value={params.oscillatorySubtype}
              onChange={(e) =>
                update({
                  oscillatorySubtype: e.target.value as OscillatorySubtype,
                })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
            >
              <option value="frequency_sweep">Varredura de Frequência (ω / f)</option>
              <option value="amplitude_sweep">Varredura de Amplitude (γ / τ)</option>
            </AppSelect>
          </label>

          <div className="grid grid-cols-2 gap-2">
            {params.oscillatorySubtype === 'frequency_sweep' ? (
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Unidade de frequência
                </span>
                <AppSelect
                  value={params.freqUnit}
                  onChange={(e) =>
                    update({ freqUnit: e.target.value as OscillatoryFreqUnit })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                >
                  <option value="rad_s">rad/s (ω)</option>
                  <option value="Hz">Hz (→ 2πf rad/s)</option>
                </AppSelect>
              </label>
            ) : (
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Unidade de amplitude
                </span>
                <AppSelect
                  value={params.ampUnit}
                  onChange={(e) =>
                    update({ ampUnit: e.target.value as OscillatoryAmpUnit })
                  }
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                >
                  <option value="pct">Deformação γ (%)</option>
                  <option value="Pa">Tensão τ (Pa)</option>
                </AppSelect>
              </label>
            )}

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unidade de G′ e G″
              </span>
              <AppSelect
                value={params.modulusUnit}
                onChange={(e) =>
                  update({
                    modulusUnit: e.target.value as OscillatoryModulusUnit,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="Pa">Pa</option>
                <option value="kPa">kPa (→ Pa)</option>
              </AppSelect>
            </label>
          </div>

          {params.oscillatorySubtype === 'amplitude_sweep' && (
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Critério de desvio da LVR (ISO 6721-10 / ASTM D7175)
              </span>
              <AppSelect
                value={params.lvrTolerancePct}
                onChange={(e) =>
                  update({ lvrTolerancePct: Number(e.target.value) })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value={5}>±5% do platô G′₀ (Padrão)</option>
                <option value={10}>±10% do platô G′₀</option>
              </AppSelect>
            </label>
          )}
        </div>
      )}
    </div>
  );
}
