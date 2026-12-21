import { CopyCheck } from 'lucide-react';
import type { ParsedColumn } from '../../core/types/index.ts';
import type {
  TaucTransitionType,
  UvVisBaselineMode,
  UvVisComputeResult,
  UvVisParams,
  UvVisQuantity,
  UvVisTaucBaselineMode,
} from '../../modules/uvvis/index.ts';
import { AppSelect, Switch } from '../ui/index.ts';
import { DecimalInput } from '../upload/DecimalInput.tsx';

export interface UvVisParamsPanelProps {
  columns: readonly ParsedColumn[];
  xColIndex: number;
  yColIndex: number;
  params: UvVisParams;
  result: UvVisComputeResult | null;
  onChangeColumns: (
    nextXColIndex: number,
    nextYColIndex: number,
    autoInferQuantity?: boolean,
  ) => void;
  onChangeParams: (next: UvVisParams) => void;
  onApplyToAll?: () => void;
}

const QUANTITY_OPTIONS: ReadonlyArray<{ value: UvVisQuantity; label: string }> = [
  { value: 'absorbance', label: 'Absorbância (A)' },
  { value: 'transmittance_pct', label: 'Transmitância (%T)' },
  { value: 'transmittance_frac', label: 'Transmitância (0–1)' },
  { value: 'reflectance_pct', label: 'Refletância difusa (%R)' },
  { value: 'reflectance_frac', label: 'Refletância difusa (0–1)' },
];

const BASELINE_OPTIONS: ReadonlyArray<{
  value: UvVisBaselineMode;
  label: string;
}> = [
  { value: 'none', label: 'Nenhuma' },
  { value: 'min_shift', label: 'Deslocamento mínimo' },
  { value: 'linear_endpoints', label: 'Linear nas extremidades' },
];

const TRANSITION_OPTIONS: ReadonlyArray<{
  value: TaucTransitionType;
  label: string;
}> = [
  {
    value: 'direct_allowed',
    label: 'Direta permitida — (αhν)² (γ = 1/2)',
  },
  {
    value: 'indirect_allowed',
    label: 'Indireta permitida — (αhν)¹/² (γ = 2)',
  },
  {
    value: 'direct_forbidden',
    label: 'Direta proibida — (αhν)²/³ (γ = 3/2)',
  },
  {
    value: 'indirect_forbidden',
    label: 'Indireta proibida — (αhν)¹/³ (γ = 3)',
  },
];

const SG_WINDOWS = [5, 7, 9, 11, 15, 21, 31];
const SG_ORDERS = [1, 2, 3, 4];

const SELECT_CLS =
  'w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400';

/**
 * Painel lateral de mapeamento de colunas, tratamento espectral e configuração do Tauc Plot.
 */
export function UvVisParamsPanel({
  columns,
  xColIndex,
  yColIndex,
  params,
  result,
  onChangeColumns,
  onChangeParams,
  onApplyToAll,
}: UvVisParamsPanelProps) {
  const isReflectance =
    params.quantity === 'reflectance_pct' ||
    params.quantity === 'reflectance_frac';

  const isManualTaucRange = params.taucFitRangeEv !== null;
  const taucBaselineMode = params.taucBaselineMode ?? 'zero';
  const isManualBaselineRange =
    params.taucBaselineRangeEv !== null &&
    params.taucBaselineRangeEv !== undefined;

  const fallbackRangeEv = (): [number, number] => {
    if (result?.tauc) {
      return [...result.tauc.fitRangeEv];
    }
    if (result && result.energyEv.length >= 2) {
      const eMin = Math.min(...result.energyEv);
      const eMax = Math.max(...result.energyEv);
      const midLow = eMin + (eMax - eMin) * 0.35;
      const midHigh = eMin + (eMax - eMin) * 0.75;
      return [Number(midLow.toFixed(3)), Number(midHigh.toFixed(3))];
    }
    return [3.0, 4.0];
  };

  const fallbackBaselineRangeEv = (): [number, number] => {
    if (result?.tauc?.baselineRangeEv) {
      return [...result.tauc.baselineRangeEv];
    }
    if (result && result.energyEv.length >= 2) {
      const eMin = Math.min(...result.energyEv);
      const fitStart = result.tauc?.fitRangeEv[0] ?? eMin + 0.8;
      const hi = Math.max(eMin + 0.1, fitStart - 0.1);
      return [Number(eMin.toFixed(3)), Number(hi.toFixed(3))];
    }
    return [1.8, 2.5];
  };

  const handleToggleTaucRangeMode = (manual: boolean) => {
    if (!manual) {
      onChangeParams({ ...params, taucFitRangeEv: null });
      return;
    }
    onChangeParams({
      ...params,
      taucFitRangeEv: params.taucFitRangeEv ?? fallbackRangeEv(),
    });
  };

  const handleToggleBaselineRangeMode = (manual: boolean) => {
    if (!manual) {
      onChangeParams({ ...params, taucBaselineRangeEv: null });
      return;
    }
    onChangeParams({
      ...params,
      taucBaselineRangeEv:
        params.taucBaselineRangeEv ?? fallbackBaselineRangeEv(),
    });
  };

  return (
    <div className="space-y-4">
      {/* Colunas e grandeza */}
      <div className="space-y-2.5">
        <div className="grid grid-cols-2 gap-2.5">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Eixo X (λ)
            </span>
            <AppSelect
              value={xColIndex}
              onChange={(e) =>
                onChangeColumns(Number(e.target.value), yColIndex, false)
              }
              className={SELECT_CLS}
            >
              {columns.map((col) => (
                <option key={col.index} value={col.index}>
                  {col.name}
                  {col.unit ? ` (${col.unit})` : ''}
                </option>
              ))}
            </AppSelect>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Eixo Y (Sinal)
            </span>
            <AppSelect
              value={yColIndex}
              onChange={(e) =>
                onChangeColumns(xColIndex, Number(e.target.value), true)
              }
              className={SELECT_CLS}
            >
              {columns.map((col) => (
                <option key={col.index} value={col.index}>
                  {col.name}
                  {col.unit ? ` (${col.unit})` : ''}
                </option>
              ))}
            </AppSelect>
          </label>
        </div>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Grandeza medida
          </span>
          <AppSelect
            value={params.quantity}
            onChange={(e) =>
              onChangeParams({
                ...params,
                quantity: e.target.value as UvVisQuantity,
              })
            }
            className={SELECT_CLS}
          >
            {QUANTITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </AppSelect>
        </label>
      </div>

      {/* Janela espectral e linha de base */}
      <div className="space-y-2.5 border-t border-slate-200/80 pt-3 dark:border-slate-800">
        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          Tratamento espectral
        </span>

        <div className="grid grid-cols-2 gap-2.5">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              λ mín (nm)
            </span>
            <DecimalInput
              value={params.wavelengthMinNm ?? null}
              decimals={1}
              placeholder="Auto"
              onValueChange={(v) =>
                onChangeParams({ ...params, wavelengthMinNm: v })
              }
              onClear={() =>
                onChangeParams({ ...params, wavelengthMinNm: null })
              }
              className="w-full"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              λ máx (nm)
            </span>
            <DecimalInput
              value={params.wavelengthMaxNm ?? null}
              decimals={1}
              placeholder="Auto"
              onValueChange={(v) =>
                onChangeParams({ ...params, wavelengthMaxNm: v })
              }
              onClear={() =>
                onChangeParams({ ...params, wavelengthMaxNm: null })
              }
              className="w-full"
            />
          </label>
        </div>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Correção de linha de base
          </span>
          <AppSelect
            value={params.baselineMode}
            onChange={(e) =>
              onChangeParams({
                ...params,
                baselineMode: e.target.value as UvVisBaselineMode,
              })
            }
            className={SELECT_CLS}
          >
            {BASELINE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </AppSelect>
        </label>

        <div className="rounded-md border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/50">
          <Switch
            checked={params.smoothing.enabled}
            onChange={(checked) =>
              onChangeParams({
                ...params,
                smoothing: { ...params.smoothing, enabled: checked },
              })
            }
            label="Suavização Savitzky-Golay"
          />

          {params.smoothing.enabled && (
            <div className="mt-2.5 grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Janela (pontos)
                </span>
                <AppSelect
                  value={params.smoothing.window}
                  onChange={(e) =>
                    onChangeParams({
                      ...params,
                      smoothing: {
                        ...params.smoothing,
                        window: Number(e.target.value),
                      },
                    })
                  }
                  className={SELECT_CLS}
                >
                  {SG_WINDOWS.map((w) => (
                    <option key={w} value={w}>
                      {w} pontos
                    </option>
                  ))}
                </AppSelect>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Ordem polinomial
                </span>
                <AppSelect
                  value={params.smoothing.polyOrder}
                  onChange={(e) =>
                    onChangeParams({
                      ...params,
                      smoothing: {
                        ...params.smoothing,
                        polyOrder: Number(e.target.value),
                      },
                    })
                  }
                  className={SELECT_CLS}
                >
                  {SG_ORDERS.map((p) => (
                    <option key={p} value={p}>
                      Grau {p}
                    </option>
                  ))}
                </AppSelect>
              </label>
            </div>
          )}
        </div>
      </div>

      {/* Tauc Plot */}
      <div className="space-y-2.5 border-t border-slate-200/80 pt-3 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
            Tauc Plot (Band Gap)
          </span>
          <Switch
            checked={params.taucEnabled}
            onChange={(checked) =>
              onChangeParams({ ...params, taucEnabled: checked })
            }
            label={params.taucEnabled ? 'Ativo' : 'Oculto'}
          />
        </div>

        {params.taucEnabled && (
          <div className="space-y-2.5">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Tipo de transição eletrônica
              </span>
              <AppSelect
                value={params.taucTransition}
                onChange={(e) =>
                  onChangeParams({
                    ...params,
                    taucTransition: e.target.value as TaucTransitionType,
                  })
                }
                className={SELECT_CLS}
              >
                {TRANSITION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </AppSelect>
            </label>

            {!isReflectance && (
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Espessura d (cm) — opcional para α (cm⁻¹)
                </span>
                <DecimalInput
                  value={params.thicknessCm ?? null}
                  decimals={4}
                  placeholder="Ex.: 0,1000 (opcional)"
                  onValueChange={(v) =>
                    onChangeParams({
                      ...params,
                      thicknessCm: v > 0 ? v : null,
                    })
                  }
                  onClear={() =>
                    onChangeParams({ ...params, thicknessCm: null })
                  }
                  className="w-full"
                />
              </label>
            )}

            <div className="space-y-2 rounded-md border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/50">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-200">
                  Janela linear do ajuste
                </span>
                <div className="inline-flex rounded border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-[#111827]">
                  <button
                    type="button"
                    onClick={() => handleToggleTaucRangeMode(false)}
                    className={`rounded px-2 py-1 text-xs font-semibold transition-colors ${
                      !isManualTaucRange
                        ? 'bg-blue-600 text-white dark:bg-sky-500 dark:text-slate-950'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                    }`}
                  >
                    Automático
                  </button>
                  <button
                    type="button"
                    onClick={() => handleToggleTaucRangeMode(true)}
                    className={`rounded px-2 py-1 text-xs font-semibold transition-colors ${
                      isManualTaucRange
                        ? 'bg-blue-600 text-white dark:bg-sky-500 dark:text-slate-950'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                    }`}
                  >
                    Manual (eV)
                  </button>
                </div>
              </div>

              {isManualTaucRange && params.taucFitRangeEv && (
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      hν mín (eV)
                    </span>
                    <DecimalInput
                      value={params.taucFitRangeEv[0]}
                      decimals={3}
                      onValueChange={(v) =>
                        onChangeParams({
                          ...params,
                          taucFitRangeEv: [v, params.taucFitRangeEv![1]],
                        })
                      }
                      className="w-full"
                    />
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      hν máx (eV)
                    </span>
                    <DecimalInput
                      value={params.taucFitRangeEv[1]}
                      decimals={3}
                      onValueChange={(v) =>
                        onChangeParams({
                          ...params,
                          taucFitRangeEv: [params.taucFitRangeEv![0], v],
                        })
                      }
                      className="w-full"
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="space-y-2 rounded-md border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/50">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-200">
                  Extrapolação Tauc
                </span>
                <AppSelect
                  value={taucBaselineMode}
                  onChange={(e) =>
                    onChangeParams({
                      ...params,
                      taucBaselineMode: e.target.value as UvVisTaucBaselineMode,
                    })
                  }
                  className={SELECT_CLS}
                >
                  <option value="zero">Eixo zero (padrão)</option>
                  <option value="makula">Linha de base (Makuła 2018)</option>
                </AppSelect>
              </label>

              {taucBaselineMode === 'makula' && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                      Região pré-borda
                    </span>
                    <div className="inline-flex rounded border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-[#111827]">
                      <button
                        type="button"
                        onClick={() => handleToggleBaselineRangeMode(false)}
                        className={`rounded px-2 py-1 text-xs font-semibold transition-colors ${
                          !isManualBaselineRange
                            ? 'bg-blue-600 text-white dark:bg-sky-500 dark:text-slate-950'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                        }`}
                      >
                        Automático
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleBaselineRangeMode(true)}
                        className={`rounded px-2 py-1 text-xs font-semibold transition-colors ${
                          isManualBaselineRange
                            ? 'bg-blue-600 text-white dark:bg-sky-500 dark:text-slate-950'
                            : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                        }`}
                      >
                        Manual (eV)
                      </button>
                    </div>
                  </div>

                  {isManualBaselineRange && params.taucBaselineRangeEv && (
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                          Pré mín (eV)
                        </span>
                        <DecimalInput
                          value={params.taucBaselineRangeEv[0]}
                          decimals={3}
                          onValueChange={(v) =>
                            onChangeParams({
                              ...params,
                              taucBaselineRangeEv: [
                                v,
                                params.taucBaselineRangeEv![1],
                              ],
                            })
                          }
                          className="w-full"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                          Pré máx (eV)
                        </span>
                        <DecimalInput
                          value={params.taucBaselineRangeEv[1]}
                          decimals={3}
                          onValueChange={(v) =>
                            onChangeParams({
                              ...params,
                              taucBaselineRangeEv: [
                                params.taucBaselineRangeEv![0],
                                v,
                              ],
                            })
                          }
                          className="w-full"
                        />
                      </label>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {onApplyToAll && (
        <button
          type="button"
          onClick={onApplyToAll}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-blue-200 bg-blue-50/70 px-3 py-2 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 dark:border-sky-800/70 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-900/60"
        >
          <CopyCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Aplicar parâmetros a todas as amostras
        </button>
      )}
    </div>
  );
}
