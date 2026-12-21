import { ChevronDown, ChevronRight, CopyCheck, Sparkles } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type {
  FtirBandProfile,
  FtirBandRatioMode,
  FtirBaselineMethod,
  FtirDisplayMode,
  FtirInputMode,
  FtirNormalization,
  ResolvedFtirParams,
} from '../../modules/ftir/index.ts';
import { AppSelect, Switch } from '../ui/index.ts';
import { DecimalInput } from '../upload/DecimalInput.tsx';

export interface FtirParamsPanelProps {
  params: ResolvedFtirParams;
  onChangeParams: (next: ResolvedFtirParams) => void;
  onApplyToAll?: () => void;
}

const INPUT_MODE_OPTIONS: ReadonlyArray<{
  value: FtirInputMode;
  label: string;
}> = [
  { value: 'auto', label: 'Automático' },
  { value: 'transmittance_pct', label: 'Transmitância (%T)' },
  { value: 'transmittance_frac', label: 'Transmitância (0–1)' },
  { value: 'absorbance', label: 'Absorbância (A)' },
];

const DISPLAY_MODE_OPTIONS: ReadonlyArray<{
  value: FtirDisplayMode;
  label: string;
}> = [
  { value: 'transmittance_pct', label: 'Transmitância (%T)' },
  { value: 'absorbance', label: 'Absorbância (A)' },
];

const BASELINE_OPTIONS: ReadonlyArray<{
  value: FtirBaselineMethod;
  label: string;
}> = [
  { value: 'rubberband', label: 'Rubberband (padrão)' },
  { value: 'snip', label: 'SNIP' },
  { value: 'linear', label: 'Linear' },
  { value: 'none', label: 'Nenhuma' },
];

const NORMALIZATION_OPTIONS: ReadonlyArray<{
  value: FtirNormalization;
  label: string;
}> = [
  { value: 'none', label: 'Nenhuma' },
  { value: 'minmax', label: 'Mín-Máx' },
  { value: 'vector', label: 'Vetorial (L2)' },
  { value: 'band', label: 'Por banda' },
];

const PROFILE_OPTIONS: ReadonlyArray<{
  value: FtirBandProfile;
  label: string;
}> = [
  { value: 'pseudo_voigt', label: 'Pseudo-Voigt' },
  { value: 'gaussian', label: 'Gaussiano' },
  { value: 'lorentzian', label: 'Lorentziano' },
];

const RATIO_MODE_OPTIONS: ReadonlyArray<{
  value: FtirBandRatioMode;
  label: string;
}> = [
  { value: 'area', label: 'Área integrada' },
  { value: 'height', label: 'Altura máxima' },
];

const SG_WINDOWS = [5, 7, 9, 11, 15, 21];
const SG_ORDERS = [1, 2, 3];

const RANGE_AUTO_MIN = 0.001;
const RANGE_AUTO_MAX = 100000;

const SELECT_CLS =
  'w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400';

function CollapsibleCard({
  title,
  badge,
  defaultOpen = true,
  children,
}: {
  title: string;
  badge?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-lg border border-slate-200/80 bg-white shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex w-full items-center justify-between px-3.5 py-3 text-left transition-colors hover:bg-slate-50/80 dark:hover:bg-[#1A2234]/60"
      >
        <span className="flex items-center gap-1.5 text-base font-semibold tracking-tight text-slate-800 dark:text-slate-100">
          {open ? (
            <ChevronDown className="h-4 w-4 text-slate-400" aria-hidden="true" />
          ) : (
            <ChevronRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
          )}
          {title}
        </span>
        {badge && (
          <span className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
            {badge}
          </span>
        )}
      </button>
      {open && (
        <div className="border-t border-slate-200/80 p-3.5 dark:border-slate-800">
          {children}
        </div>
      )}
    </section>
  );
}

/**
 * Painel lateral de parâmetros de FTIR organizado em cartões recolhíveis compactos:
 * Modo & Faixa, Linha de Base & Tratamento e Detecção de Bandas / Razão de Bandas.
 */
export function FtirParamsPanel({
  params,
  onChangeParams,
  onApplyToAll,
}: FtirParamsPanelProps) {
  const [bandRatioOpen, setBandRatioOpen] = useState(false);

  const normalizedRange = params.wavenumberRange
    ? ([
        Math.min(params.wavenumberRange[0], params.wavenumberRange[1]),
        Math.max(params.wavenumberRange[0], params.wavenumberRange[1]),
      ] as [number, number])
    : null;

  const displayedRangeMin =
    normalizedRange && normalizedRange[0] > RANGE_AUTO_MIN + 1e-4
      ? normalizedRange[0]
      : null;
  const displayedRangeMax =
    normalizedRange && normalizedRange[1] < RANGE_AUTO_MAX - 1e-4
      ? normalizedRange[1]
      : null;

  const updateRangeBounds = (
    nextMin: number | null,
    nextMax: number | null,
  ) => {
    if (nextMin === null && nextMax === null) {
      onChangeParams({ ...params, wavenumberRange: null });
      return;
    }
    const lo =
      nextMin !== null && Number.isFinite(nextMin) ? nextMin : RANGE_AUTO_MIN;
    const hi =
      nextMax !== null && Number.isFinite(nextMax) ? nextMax : RANGE_AUTO_MAX;
    onChangeParams({ ...params, wavenumberRange: [hi, lo] });
  };

  return (
    <div className="space-y-3">
      {/* 1. Modo & Faixa */}
      <CollapsibleCard title="Modo & Faixa">
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Modo de entrada
            </span>
            <AppSelect
              value={params.inputMode}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  inputMode: e.target.value as FtirInputMode,
                })
              }
              className={SELECT_CLS}
            >
              {INPUT_MODE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </AppSelect>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Exibição no gráfico
            </span>
            <AppSelect
              value={params.displayMode}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  displayMode: e.target.value as FtirDisplayMode,
                })
              }
              className={SELECT_CLS}
            >
              {DISPLAY_MODE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </AppSelect>
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                ν̃ máx (cm⁻¹)
              </span>
              <DecimalInput
                value={displayedRangeMax}
                decimals={0}
                placeholder="4000"
                onValueChange={(v) => updateRangeBounds(displayedRangeMin, v)}
                onClear={() => updateRangeBounds(displayedRangeMin, null)}
                className="w-full"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                ν̃ mín (cm⁻¹)
              </span>
              <DecimalInput
                value={displayedRangeMin}
                decimals={0}
                placeholder="400"
                onValueChange={(v) => updateRangeBounds(v, displayedRangeMax)}
                onClear={() => updateRangeBounds(null, displayedRangeMax)}
                className="w-full"
              />
            </label>
          </div>
        </div>
      </CollapsibleCard>

      {/* 2. Linha de Base & Tratamento */}
      <CollapsibleCard title="Linha de Base & Tratamento">
        <div className="space-y-3">
          <div
            className={
              params.baselineMethod === 'snip'
                ? 'grid grid-cols-[1fr_104px] gap-2.5'
                : ''
            }
          >
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Linha de base (em Absorbância)
              </span>
              <AppSelect
                value={params.baselineMethod}
                onChange={(e) =>
                  onChangeParams({
                    ...params,
                    baselineMethod: e.target.value as FtirBaselineMethod,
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

            {params.baselineMethod === 'snip' && (
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Iterações
                </span>
                <input
                  type="number"
                  min={4}
                  max={120}
                  step={1}
                  value={params.snipIterations}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    if (Number.isFinite(parsed) && parsed >= 1) {
                      onChangeParams({
                        ...params,
                        snipIterations: Math.min(
                          120,
                          Math.max(4, Math.round(parsed)),
                        ),
                      });
                    }
                  }}
                  className="w-full tabular-nums rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400"
                />
              </label>
            )}
          </div>

          <div className="rounded-md border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/50">
            <Switch
              checked={params.atrCorrection.enabled}
              onChange={(checked) =>
                onChangeParams({
                  ...params,
                  atrCorrection: {
                    ...params.atrCorrection,
                    enabled: checked,
                  },
                })
              }
              label="Correção ATR (profundidade d_p)"
            />

            {params.atrCorrection.enabled && (
              <label className="mt-2.5 block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  ν̃<sub>ref</sub> ATR (cm⁻¹)
                </span>
                <DecimalInput
                  value={params.atrCorrection.refWavenumberCm1}
                  decimals={0}
                  placeholder="1000"
                  onValueChange={(v) =>
                    onChangeParams({
                      ...params,
                      atrCorrection: {
                        ...params.atrCorrection,
                        refWavenumberCm1: v > 0 ? v : 1000,
                      },
                    })
                  }
                  className="w-full"
                />
              </label>
            )}
          </div>

          <div className="rounded-md border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/50">
            <Switch
              checked={params.maskCo2}
              onChange={(checked) =>
                onChangeParams({ ...params, maskCo2: checked })
              }
              label="Mascarar CO₂ (2400–2280 cm⁻¹)"
            />
          </div>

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
                    value={params.smoothing.windowSize}
                    onChange={(e) =>
                      onChangeParams({
                        ...params,
                        smoothing: {
                          ...params.smoothing,
                          windowSize: Number(e.target.value),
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

          <div
            className={
              params.normalization === 'band'
                ? 'grid grid-cols-[1fr_112px] gap-2.5'
                : ''
            }
          >
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Normalização
              </span>
              <AppSelect
                value={params.normalization}
                onChange={(e) => {
                  const nextNorm = e.target.value as FtirNormalization;
                  onChangeParams({
                    ...params,
                    normalization: nextNorm,
                    referenceWavenumberCm1:
                      nextNorm === 'band'
                        ? params.referenceWavenumberCm1 ?? 1465
                        : params.referenceWavenumberCm1,
                  });
                }}
                className={SELECT_CLS}
              >
                {NORMALIZATION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </AppSelect>
            </label>

            {params.normalization === 'band' && (
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  ν̃<sub>ref</sub> (cm⁻¹)
                </span>
                <DecimalInput
                  value={params.referenceWavenumberCm1 ?? 1465}
                  decimals={0}
                  placeholder="1465"
                  onValueChange={(v) =>
                    onChangeParams({
                      ...params,
                      referenceWavenumberCm1: v,
                    })
                  }
                  className="w-full"
                />
              </label>
            )}
          </div>
        </div>
      </CollapsibleCard>

      {/* 3. Detecção de Bandas */}
      <CollapsibleCard title="Detecção de Bandas">
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Proeminência mín. (%)
              </span>
              <DecimalInput
                value={params.minProminencePct}
                decimals={1}
                onValueChange={(v) =>
                  onChangeParams({
                    ...params,
                    minProminencePct: Math.max(0.1, Math.min(95, v)),
                  })
                }
                className="w-full"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Distância mín. (cm⁻¹)
              </span>
              <DecimalInput
                value={params.minBandDistanceCm1}
                decimals={0}
                onValueChange={(v) =>
                  onChangeParams({
                    ...params,
                    minBandDistanceCm1: Math.max(2, v),
                  })
                }
                className="w-full"
              />
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Perfil de ajuste local
            </span>
            <AppSelect
              value={params.bandProfile}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  bandProfile: e.target.value as FtirBandProfile,
                })
              }
              className={SELECT_CLS}
            >
              {PROFILE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </AppSelect>
          </label>

          {/* Razão de Bandas (recolhível, fechada por padrão) */}
          <div className="rounded-md border border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-[#1A2234]/50">
            <button
              type="button"
              onClick={() => setBandRatioOpen((prev) => !prev)}
              aria-expanded={bandRatioOpen}
              className="flex w-full items-center justify-between px-2.5 py-2 text-left text-xs font-semibold text-slate-700 transition-colors hover:text-slate-900 dark:text-slate-200 dark:hover:text-slate-100"
            >
              <span className="flex items-center gap-1.5">
                {bandRatioOpen ? (
                  <ChevronDown
                    className="h-3.5 w-3.5 text-slate-400"
                    aria-hidden="true"
                  />
                ) : (
                  <ChevronRight
                    className="h-3.5 w-3.5 text-slate-400"
                    aria-hidden="true"
                  />
                )}
                Razão de Bandas (A / B)
              </span>
              {params.bandRatio.enabled && (
                <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-sky-900/50 dark:text-sky-300">
                  Ativa
                </span>
              )}
            </button>

            {bandRatioOpen && (
              <div className="space-y-2.5 border-t border-slate-200/80 p-2.5 dark:border-slate-800">
                <Switch
                  checked={params.bandRatio.enabled}
                  onChange={(checked) =>
                    onChangeParams({
                      ...params,
                      bandRatio: { ...params.bandRatio, enabled: checked },
                    })
                  }
                  label="Calcular razão Banda A / Banda B"
                />

                <button
                  type="button"
                  onClick={() =>
                    onChangeParams({
                      ...params,
                      bandRatio: {
                        enabled: true,
                        bandARange: [1670, 1760],
                        bandBRange: [1425, 1505],
                        mode: 'area',
                      },
                    })
                  }
                  className="inline-flex w-full items-center justify-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-700 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:border-sky-500/50 dark:hover:bg-slate-800 dark:hover:text-sky-300"
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Índice de Carbonila: 1715 / 1465 cm⁻¹
                </button>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Modo de cálculo
                  </span>
                  <AppSelect
                    value={params.bandRatio.mode}
                    onChange={(e) =>
                      onChangeParams({
                        ...params,
                        bandRatio: {
                          ...params.bandRatio,
                          mode: e.target.value as FtirBandRatioMode,
                        },
                      })
                    }
                    className={SELECT_CLS}
                  >
                    {RATIO_MODE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </AppSelect>
                </label>

                <div>
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Banda A (cm⁻¹): mín – máx
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <DecimalInput
                      value={Math.min(
                        params.bandRatio.bandARange[0],
                        params.bandRatio.bandARange[1],
                      )}
                      decimals={0}
                      onValueChange={(v) =>
                        onChangeParams({
                          ...params,
                          bandRatio: {
                            ...params.bandRatio,
                            bandARange: [
                              v,
                              Math.max(
                                params.bandRatio.bandARange[0],
                                params.bandRatio.bandARange[1],
                              ),
                            ],
                          },
                        })
                      }
                      className="w-full"
                    />
                    <DecimalInput
                      value={Math.max(
                        params.bandRatio.bandARange[0],
                        params.bandRatio.bandARange[1],
                      )}
                      decimals={0}
                      onValueChange={(v) =>
                        onChangeParams({
                          ...params,
                          bandRatio: {
                            ...params.bandRatio,
                            bandARange: [
                              Math.min(
                                params.bandRatio.bandARange[0],
                                params.bandRatio.bandARange[1],
                              ),
                              v,
                            ],
                          },
                        })
                      }
                      className="w-full"
                    />
                  </div>
                </div>

                <div>
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Banda B (cm⁻¹): mín – máx
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <DecimalInput
                      value={Math.min(
                        params.bandRatio.bandBRange[0],
                        params.bandRatio.bandBRange[1],
                      )}
                      decimals={0}
                      onValueChange={(v) =>
                        onChangeParams({
                          ...params,
                          bandRatio: {
                            ...params.bandRatio,
                            bandBRange: [
                              v,
                              Math.max(
                                params.bandRatio.bandBRange[0],
                                params.bandRatio.bandBRange[1],
                              ),
                            ],
                          },
                        })
                      }
                      className="w-full"
                    />
                    <DecimalInput
                      value={Math.max(
                        params.bandRatio.bandBRange[0],
                        params.bandRatio.bandBRange[1],
                      )}
                      decimals={0}
                      onValueChange={(v) =>
                        onChangeParams({
                          ...params,
                          bandRatio: {
                            ...params.bandRatio,
                            bandBRange: [
                              Math.min(
                                params.bandRatio.bandBRange[0],
                                params.bandRatio.bandBRange[1],
                              ),
                              v,
                            ],
                          },
                        })
                      }
                      className="w-full"
                    />
                  </div>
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
      </CollapsibleCard>
    </div>
  );
}
