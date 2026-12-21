import { ChevronDown, ChevronRight, CopyCheck } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  getKa2WavelengthAngstrom,
  type ResolvedXrdParams,
  type XrdBaselineMethod,
  type XrdBroadeningCorrection,
  type XrdNormalization,
  type XrdPeakProfile,
  type XrdRadiation,
} from '../../modules/xrd/index.ts';
import { AppSelect, Switch } from '../ui/index.ts';
import { DecimalInput } from '../upload/DecimalInput.tsx';

export interface XrdParamsPanelProps {
  params: ResolvedXrdParams;
  onChangeParams: (next: ResolvedXrdParams) => void;
  onApplyToAll?: () => void;
}

const RADIATION_OPTIONS: ReadonlyArray<{ value: XrdRadiation; label: string }> = [
  { value: 'Cu_Ka1', label: 'Cu Kα₁ (1,5406 Å)' },
  { value: 'Cu_Ka_avg', label: 'Cu Kα média (1,5418 Å)' },
  { value: 'Co_Ka', label: 'Co Kα (1,7890 Å)' },
  { value: 'Mo_Ka', label: 'Mo Kα (0,7107 Å)' },
  { value: 'Cr_Ka', label: 'Cr Kα (2,2897 Å)' },
  { value: 'custom', label: 'Customizado' },
];

const BASELINE_OPTIONS: ReadonlyArray<{
  value: XrdBaselineMethod;
  label: string;
}> = [
  { value: 'snip', label: 'SNIP (padrão)' },
  { value: 'linear', label: 'Linear' },
  { value: 'none', label: 'Nenhuma' },
];

const NORMALIZATION_OPTIONS: ReadonlyArray<{
  value: XrdNormalization;
  label: string;
}> = [
  { value: 'none', label: 'Nenhuma' },
  { value: 'max100', label: 'Máx = 100%' },
  { value: 'max1', label: 'Máx = 1' },
];

const PROFILE_OPTIONS: ReadonlyArray<{
  value: XrdPeakProfile;
  label: string;
}> = [
  { value: 'pseudo_voigt', label: 'Pseudo-Voigt' },
  { value: 'gaussian', label: 'Gaussiano' },
  { value: 'lorentzian', label: 'Lorentziano' },
];

const BROADENING_OPTIONS: ReadonlyArray<{
  value: XrdBroadeningCorrection;
  label: string;
}> = [
  { value: 'quadrature', label: 'Quadratura' },
  { value: 'linear', label: 'Linear' },
];

const SG_WINDOWS = [5, 7, 9, 11, 15, 21];
const SG_ORDERS = [1, 2, 3];

const RANGE_AUTO_MIN = 0.001;
const RANGE_AUTO_MAX = 179.999;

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
 * Painel lateral de parâmetros de DRX organizado em cartões recolhíveis compactos:
 * Radiação & Faixa, Linha de Base & Tratamento e Detecção de Picos & Scherrer.
 */
export function XrdParamsPanel({
  params,
  onChangeParams,
  onApplyToAll,
}: XrdParamsPanelProps) {
  const [scherrerOpen, setScherrerOpen] = useState(false);

  const displayedRangeMin =
    params.twoThetaRange && params.twoThetaRange[0] > RANGE_AUTO_MIN + 1e-4
      ? params.twoThetaRange[0]
      : null;
  const displayedRangeMax =
    params.twoThetaRange && params.twoThetaRange[1] < RANGE_AUTO_MAX - 1e-4
      ? params.twoThetaRange[1]
      : null;

  const updateRangeBounds = (
    nextMin: number | null,
    nextMax: number | null,
  ) => {
    if (nextMin === null && nextMax === null) {
      onChangeParams({ ...params, twoThetaRange: null });
      return;
    }
    const lo =
      nextMin !== null && Number.isFinite(nextMin) ? nextMin : RANGE_AUTO_MIN;
    const hi =
      nextMax !== null && Number.isFinite(nextMax) ? nextMax : RANGE_AUTO_MAX;
    onChangeParams({ ...params, twoThetaRange: [lo, hi] });
  };

  return (
    <div className="space-y-3">
      {/* 1. Radiação & Faixa */}
      <CollapsibleCard title="Radiação & Faixa">
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Fonte de raios X
            </span>
            <AppSelect
              value={params.radiation}
              onChange={(e) => {
                const nextRad = e.target.value as XrdRadiation;
                const supportsKa2 = getKa2WavelengthAngstrom(nextRad) !== null;
                onChangeParams({
                  ...params,
                  radiation: nextRad,
                  stripKa2: supportsKa2 ? params.stripKa2 : false,
                  customWavelengthAngstrom:
                    nextRad === 'custom'
                      ? params.customWavelengthAngstrom ?? 1.5406
                      : params.customWavelengthAngstrom,
                });
              }}
              className={SELECT_CLS}
            >
              {RADIATION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </AppSelect>
          </label>

          {params.radiation === 'custom' && (
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Comprimento de onda λ (Å)
              </span>
              <DecimalInput
                value={params.customWavelengthAngstrom ?? 1.5406}
                decimals={5}
                placeholder="1,54060"
                onValueChange={(v) =>
                  onChangeParams({
                    ...params,
                    customWavelengthAngstrom: v,
                  })
                }
                className="w-full"
              />
            </label>
          )}

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                2θ mín (°)
              </span>
              <DecimalInput
                value={displayedRangeMin}
                decimals={2}
                placeholder="Auto"
                onValueChange={(v) => updateRangeBounds(v, displayedRangeMax)}
                onClear={() => updateRangeBounds(null, displayedRangeMax)}
                className="w-full"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                2θ máx (°)
              </span>
              <DecimalInput
                value={displayedRangeMax}
                decimals={2}
                placeholder="Auto"
                onValueChange={(v) => updateRangeBounds(displayedRangeMin, v)}
                onClear={() => updateRangeBounds(displayedRangeMin, null)}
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
                Linha de base
              </span>
              <AppSelect
                value={params.baselineMethod}
                onChange={(e) =>
                  onChangeParams({
                    ...params,
                    baselineMethod: e.target.value as XrdBaselineMethod,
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
                        snipIterations: Math.min(120, Math.max(4, Math.round(parsed))),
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

          {(() => {
            const ka2Available =
              getKa2WavelengthAngstrom(params.radiation) !== null;
            return (
              <div className="rounded-md border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/50">
                <Switch
                  checked={ka2Available && params.stripKa2}
                  disabled={!ka2Available}
                  onChange={(checked) =>
                    onChangeParams({ ...params, stripKa2: checked })
                  }
                  label="Remover contribuição Kα₂ (Rachinger)"
                />
                {!ka2Available && (
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Disponível para fontes Cu Kα₁, Co Kα, Mo Kα e Cr Kα.
                  </p>
                )}
              </div>
            );
          })()}

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Normalização
            </span>
            <AppSelect
              value={params.normalization}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  normalization: e.target.value as XrdNormalization,
                })
              }
              className={SELECT_CLS}
            >
              {NORMALIZATION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </AppSelect>
          </label>
        </div>
      </CollapsibleCard>

      {/* 3. Detecção de Picos & Scherrer */}
      <CollapsibleCard title="Detecção de Picos & Scherrer">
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
                Distância mín. (°)
              </span>
              <DecimalInput
                value={params.minPeakDistanceDeg}
                decimals={2}
                onValueChange={(v) =>
                  onChangeParams({
                    ...params,
                    minPeakDistanceDeg: Math.max(0.05, v),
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
              value={params.peakProfile}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  peakProfile: e.target.value as XrdPeakProfile,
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

          {/* Subseção recolhível fechada por padrão */}
          <div className="rounded-md border border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-[#1A2234]/50">
            <button
              type="button"
              onClick={() => setScherrerOpen((prev) => !prev)}
              aria-expanded={scherrerOpen}
              className="flex w-full items-center justify-between px-2.5 py-2 text-left text-xs font-semibold text-slate-700 transition-colors hover:text-slate-900 dark:text-slate-200 dark:hover:text-slate-100"
            >
              <span className="flex items-center gap-1.5">
                {scherrerOpen ? (
                  <ChevronDown className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                ) : (
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                )}
                Scherrer &amp; Alargamento (avançado)
              </span>
            </button>

            {scherrerOpen && (
              <div className="space-y-2.5 border-t border-slate-200/80 p-2.5 dark:border-slate-800">
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Fator de forma K
                    </span>
                    <DecimalInput
                      value={params.scherrerK}
                      decimals={2}
                      onValueChange={(v) =>
                        onChangeParams({
                          ...params,
                          scherrerK: v > 0 ? v : 0.9,
                        })
                      }
                      className="w-full"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      B<sub>inst</sub> (°)
                    </span>
                    <DecimalInput
                      value={params.instrumentalBroadeningDeg}
                      decimals={3}
                      onValueChange={(v) =>
                        onChangeParams({
                          ...params,
                          instrumentalBroadeningDeg: Math.max(0, v),
                        })
                      }
                      onClear={() =>
                        onChangeParams({
                          ...params,
                          instrumentalBroadeningDeg: 0,
                        })
                      }
                      className="w-full"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Correção de alargamento
                  </span>
                  <AppSelect
                    value={params.broadeningCorrection}
                    onChange={(e) =>
                      onChangeParams({
                        ...params,
                        broadeningCorrection: e.target
                          .value as XrdBroadeningCorrection,
                      })
                    }
                    className={SELECT_CLS}
                  >
                    {BROADENING_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </AppSelect>
                </label>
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
