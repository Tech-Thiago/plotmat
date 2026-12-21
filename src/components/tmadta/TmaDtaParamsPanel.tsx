import type {
  DtaExoDirection,
  DtaSignalUnit,
  ResolvedTmaDtaParams,
  TmaDisplacementUnit,
  TmaDtaMode,
  TmaDtaTempUnit,
} from '../../modules/tmadta/index.ts';
import { AppSelect, Switch } from '../ui/index.ts';
import { DecimalInput } from '../upload/DecimalInput.tsx';

export interface TmaDtaParamsPanelProps {
  params: ResolvedTmaDtaParams;
  onChangeParams: (next: ResolvedTmaDtaParams) => void;
  onApplyToAll?: () => void;
}

const MODE_OPTIONS: ReadonlyArray<{ id: TmaDtaMode; label: string }> = [
  { id: 'tma', label: 'TMA / Dilatometria' },
  { id: 'dta', label: 'DTA (Diferencial)' },
];

/**
 * Painel lateral de parâmetros para TMA / Dilatometria e DTA.
 */
export function TmaDtaParamsPanel({
  params,
  onChangeParams,
  onApplyToAll,
}: TmaDtaParamsPanelProps) {
  const update = (patch: Partial<ResolvedTmaDtaParams>) => {
    onChangeParams({ ...params, ...patch });
  };

  return (
    <div className="space-y-3 rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold tracking-tight text-slate-900 dark:text-slate-100">
          Parâmetros TMA / DTA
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

      {/* Controles comuns */}
      <div className="grid grid-cols-2 gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-800">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Unidade de T (entrada)
          </span>
          <AppSelect
            value={params.tempUnit}
            onChange={(e) =>
              update({ tempUnit: e.target.value as TmaDtaTempUnit })
            }
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
          >
            <option value="C">°C (Celsius)</option>
            <option value="K">K (Kelvin → °C)</option>
          </AppSelect>
        </label>

        <div className="flex flex-col justify-between">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Savitzky–Golay
          </span>
          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Janela {params.smoothing.windowSize}
            </span>
            <Switch
              checked={params.smoothing.enabled}
              onChange={(checked) =>
                update({ smoothing: { ...params.smoothing, enabled: checked } })
              }
            />
          </div>
        </div>
      </div>

      {/* ==================== MODO TMA ==================== */}
      {params.mode === 'tma' && (
        <div className="space-y-3 border-t border-slate-200/80 pt-3 dark:border-slate-800">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unidade dimensional
              </span>
              <AppSelect
                value={params.displacementUnit}
                onChange={(e) =>
                  update({
                    displacementUnit: e.target.value as TmaDisplacementUnit,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="um">ΔL (µm)</option>
                <option value="mm">ΔL (mm)</option>
                <option value="pct">ΔL/L₀ (%)</option>
                <option value="ppm">ΔL/L₀ (ppm)</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                L₀ inicial (mm)
              </span>
              <DecimalInput
                value={params.initialLengthMm}
                onValueChange={(val) =>
                  val > 0 && update({ initialLengthMm: val })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </label>
          </div>

          <div>
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Janela CTE médio [T₁, T₂] (°C, vazio = auto)
            </span>
            <div className="grid grid-cols-2 gap-2">
              <DecimalInput
                value={params.cteRangeC ? params.cteRangeC[0] : null}
                onValueChange={(val) =>
                  update({
                    cteRangeC: [val, params.cteRangeC ? params.cteRangeC[1] : val + 100],
                  })
                }
                onClear={() => update({ cteRangeC: null })}
                placeholder="T₁ (°C)"
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
              <DecimalInput
                value={params.cteRangeC ? params.cteRangeC[1] : null}
                onValueChange={(val) =>
                  update({
                    cteRangeC: [params.cteRangeC ? params.cteRangeC[0] : val - 100, val],
                  })
                }
                onClear={() => update({ cteRangeC: null })}
                placeholder="T₂ (°C)"
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Subgráfico CTE diferencial α(T)
            </span>
            <Switch
              checked={params.showDiffCte}
              onChange={(checked) => update({ showDiffCte: checked })}
            />
          </div>

          <div className="space-y-2 rounded-md border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-700/80 dark:bg-[#1A2234]/50">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Transição Vítrea T_g (ASTM E1545)
              </span>
              <Switch
                checked={params.tgEnabled}
                onChange={(checked) => update({ tgEnabled: checked })}
              />
            </div>

            {params.tgEnabled && (
              <div className="space-y-2 pt-1">
                <div>
                  <span className="mb-0.5 block text-[11px] text-slate-600 dark:text-slate-300">
                    Trecho pré-T_g (α₁, vazio = auto)
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <DecimalInput
                      value={params.tgPreRangeC ? params.tgPreRangeC[0] : null}
                      onValueChange={(val) =>
                        update({
                          tgPreRangeC: [
                            val,
                            params.tgPreRangeC ? params.tgPreRangeC[1] : val + 40,
                          ],
                        })
                      }
                      onClear={() => update({ tgPreRangeC: null })}
                      placeholder="T₁ (°C)"
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                    />
                    <DecimalInput
                      value={params.tgPreRangeC ? params.tgPreRangeC[1] : null}
                      onValueChange={(val) =>
                        update({
                          tgPreRangeC: [
                            params.tgPreRangeC ? params.tgPreRangeC[0] : val - 40,
                            val,
                          ],
                        })
                      }
                      onClear={() => update({ tgPreRangeC: null })}
                      placeholder="T₂ (°C)"
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                    />
                  </div>
                </div>

                <div>
                  <span className="mb-0.5 block text-[11px] text-slate-600 dark:text-slate-300">
                    Trecho pós-T_g (α₂, vazio = auto)
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <DecimalInput
                      value={params.tgPostRangeC ? params.tgPostRangeC[0] : null}
                      onValueChange={(val) =>
                        update({
                          tgPostRangeC: [
                            val,
                            params.tgPostRangeC ? params.tgPostRangeC[1] : val + 40,
                          ],
                        })
                      }
                      onClear={() => update({ tgPostRangeC: null })}
                      placeholder="T₃ (°C)"
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                    />
                    <DecimalInput
                      value={params.tgPostRangeC ? params.tgPostRangeC[1] : null}
                      onValueChange={(val) =>
                        update({
                          tgPostRangeC: [
                            params.tgPostRangeC ? params.tgPostRangeC[0] : val - 40,
                            val,
                          ],
                        })
                      }
                      onClear={() => update({ tgPostRangeC: null })}
                      placeholder="T₄ (°C)"
                      className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== MODO DTA ==================== */}
      {params.mode === 'dta' && (
        <div className="space-y-3 border-t border-slate-200/80 pt-3 dark:border-slate-800">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unidade do sinal ΔT
              </span>
              <AppSelect
                value={params.signalUnit}
                onChange={(e) =>
                  update({ signalUnit: e.target.value as DtaSignalUnit })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="uV">µV (Termopar)</option>
                <option value="mV">mV (Termopar)</option>
                <option value="C">°C (ΔT)</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Convenção Exo
              </span>
              <AppSelect
                value={params.exoDirection}
                onChange={(e) =>
                  update({ exoDirection: e.target.value as DtaExoDirection })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              >
                <option value="exo_up">Exo para cima (↑)</option>
                <option value="exo_down">Exo para baixo (↓)</option>
              </AppSelect>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Proeminência mín. (%)
              </span>
              <DecimalInput
                value={params.minPeakProminencePct}
                onValueChange={(val) =>
                  update({ minPeakProminencePct: Math.max(0.5, val) })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Distância mín. (°C)
              </span>
              <DecimalInput
                value={params.minPeakDistanceC}
                onValueChange={(val) =>
                  update({ minPeakDistanceC: Math.max(2, val) })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
              />
            </label>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Detectar degrau de T_g na base
            </span>
            <Switch
              checked={params.detectTgStep}
              onChange={(checked) => update({ detectTgStep: checked })}
            />
          </div>
        </div>
      )}
    </div>
  );
}
