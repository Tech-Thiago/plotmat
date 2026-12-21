import { ChevronDown, ChevronRight, CopyCheck, Sparkles } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import {
  computeCalibrationOffsetCm1,
  computeLaserEnergyEv,
  findClosestRamanPeak,
  type RamanBaselineMethod,
  type RamanNormalization,
  type RamanPeak,
  type ResolvedRamanParams,
} from '../../modules/raman/index.ts';
import { AppSelect, Switch } from '../ui/index.ts';
import { DecimalInput } from '../upload/DecimalInput.tsx';
import { formatDisplayNumber } from '../upload/localeNumber.ts';

export interface RamanParamsPanelProps {
  params: ResolvedRamanParams;
  detectedPeaks: readonly RamanPeak[];
  onChangeParams: (next: ResolvedRamanParams) => void;
  onApplyToAll?: () => void;
}

const BASELINE_OPTIONS: ReadonlyArray<{
  value: RamanBaselineMethod;
  label: string;
}> = [
  { value: 'asls', label: 'AsLS (Eilers & Boelens)' },
  { value: 'poly_anchor', label: 'Polinomial (pontos âncora)' },
  { value: 'linear', label: 'Linear (extremos)' },
  { value: 'none', label: 'Nenhuma' },
];

const NORMALIZATION_OPTIONS: ReadonlyArray<{
  value: RamanNormalization;
  label: string;
}> = [
  { value: 'none', label: 'Nenhuma' },
  { value: 'max', label: 'Máximo = 1' },
  { value: 'area', label: 'Área total = 1' },
  { value: 'snv', label: 'SNV — (y − média) / DP' },
  { value: 'reference_peak', label: 'Pico de referência = 1' },
];

const LASER_PRESETS_NM = [514, 532, 633, 785] as const;
const ASLS_LAMBDA_EXPS = [4, 4.5, 5, 5.5, 6, 6.5, 7] as const;
const ASLS_P_OPTIONS = [0.001, 0.005, 0.01, 0.02, 0.05] as const;

const SG_WINDOWS = [5, 7, 9, 11, 15, 21];
const SG_ORDERS = [1, 2, 3];
const POLY_ORDERS = [2, 3, 4, 5, 6];

const RANGE_AUTO_MIN = 0;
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
 * Painel lateral de parâmetros de Espectroscopia Raman:
 * Linha de Base (AsLS, Polinomial, Linear), Suavização, Normalização,
 * Laser de Excitação (Cançado L_a) e Detecção de Picos & Razão I₁/I₂.
 */
export function RamanParamsPanel({
  params,
  detectedPeaks,
  onChangeParams,
  onApplyToAll,
}: RamanParamsPanelProps) {
  const [ratioOpen, setRatioOpen] = useState(params.peakRatio.enabled);
  const [calibRefCm1, setCalibRefCm1] = useState(520.5);
  const [calibFeedback, setCalibFeedback] = useState<string | null>(null);

  const laserEnergyEv = computeLaserEnergyEv(params.laserWavelengthNm);

  const handleCalibrateToReference = (refCm1: number) => {
    const nextOffset = computeCalibrationOffsetCm1(
      detectedPeaks,
      refCm1,
      45,
      params.shiftOffsetCm1,
    );
    if (nextOffset === null) {
      setCalibFeedback(
        `Nenhum pico detectado a até ±45 cm⁻¹ de ${formatDisplayNumber(refCm1, 1)} cm⁻¹.`,
      );
      return;
    }
    setCalibFeedback(null);
    onChangeParams({ ...params, shiftOffsetCm1: nextOffset });
  };

  const normalizedRange = params.shiftRange
    ? ([
        Math.min(params.shiftRange[0], params.shiftRange[1]),
        Math.max(params.shiftRange[0], params.shiftRange[1]),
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
      onChangeParams({ ...params, shiftRange: null });
      return;
    }
    const lo =
      nextMin !== null && Number.isFinite(nextMin) ? nextMin : RANGE_AUTO_MIN;
    const hi =
      nextMax !== null && Number.isFinite(nextMax) ? nextMax : RANGE_AUTO_MAX;
    onChangeParams({ ...params, shiftRange: [lo, hi] });
  };

  // Sincronização dos dropdowns de Pico 1 e Pico 2 com o pico detectado que efetivamente casou
  const matchedPeak1 = findClosestRamanPeak(
    detectedPeaks,
    params.peakRatio.peak1TargetCm1,
    params.peakRatio.toleranceCm1,
  );
  const matchedPeak2 = findClosestRamanPeak(
    detectedPeaks,
    params.peakRatio.peak2TargetCm1,
    params.peakRatio.toleranceCm1,
  );
  const matchedPeak1Idx = matchedPeak1
    ? detectedPeaks.findIndex((p) => p.index === matchedPeak1.index)
    : -1;
  const matchedPeak2Idx = matchedPeak2
    ? detectedPeaks.findIndex((p) => p.index === matchedPeak2.index)
    : -1;

  return (
    <div className="space-y-3">
      {/* 1. Pré-processamento & Linha de Base */}
      <CollapsibleCard title="Tratamento & Linha de Base">
        <div className="space-y-3">
          {/* Comprimento de onda do laser de excitação */}
          <div className="rounded-md border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/50">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Laser de excitação (nm)
              </span>
              <span className="tabular-nums text-[11px] font-medium text-blue-700 dark:text-sky-400">
                {laserEnergyEv !== null
                  ? `E_L = ${formatDisplayNumber(laserEnergyEv, 2)} eV`
                  : 'Usado em L_a / L_D'}
              </span>
            </div>
            <div className="mb-2 flex flex-wrap gap-1.5">
              {LASER_PRESETS_NM.map((wl) => {
                const isSelected = params.laserWavelengthNm === wl;
                return (
                  <button
                    key={wl}
                    type="button"
                    onClick={() =>
                      onChangeParams({ ...params, laserWavelengthNm: wl })
                    }
                    className={`rounded-md border px-2 py-1 text-xs font-medium tabular-nums transition-colors ${
                      isSelected
                        ? 'border-blue-600 bg-blue-600 text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    {wl} nm
                  </button>
                );
              })}
            </div>
            <DecimalInput
              value={params.laserWavelengthNm}
              decimals={1}
              placeholder="Ex.: 532"
              onValueChange={(v) =>
                onChangeParams({
                  ...params,
                  laserWavelengthNm: v > 0 ? v : null,
                })
              }
              onClear={() =>
                onChangeParams({ ...params, laserWavelengthNm: null })
              }
              className="w-full"
            />
          </div>

          {/* Calibração de Eixo X (Offset de referência) */}
          <div className="rounded-md border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/50">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Calibração eixo X (Δx cm⁻¹)
              </span>
              {Math.abs(params.shiftOffsetCm1) > 1e-6 && (
                <button
                  type="button"
                  onClick={() => {
                    setCalibFeedback(null);
                    onChangeParams({ ...params, shiftOffsetCm1: 0 });
                  }}
                  className="text-[11px] font-medium text-amber-700 hover:underline dark:text-amber-400"
                >
                  Zerar
                </button>
              )}
            </div>
            <DecimalInput
              value={params.shiftOffsetCm1}
              decimals={2}
              placeholder="0,00"
              onValueChange={(v) => {
                setCalibFeedback(null);
                onChangeParams({ ...params, shiftOffsetCm1: v });
              }}
              onClear={() => {
                setCalibFeedback(null);
                onChangeParams({ ...params, shiftOffsetCm1: 0 });
              }}
              className="w-full"
            />
            <button
              type="button"
              onClick={() => handleCalibrateToReference(520.5)}
              className="mt-2 inline-flex w-full items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-700 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:border-sky-500/50 dark:hover:bg-slate-800 dark:hover:text-sky-300"
            >
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Calibrar pelo Silício (520,5 cm⁻¹)
            </button>
            <div className="mt-2 flex items-center gap-1.5">
              <DecimalInput
                value={calibRefCm1}
                decimals={1}
                placeholder="Ref. cm⁻¹"
                onValueChange={(v) => setCalibRefCm1(v)}
                className="w-full"
              />
              <button
                type="button"
                onClick={() => handleCalibrateToReference(calibRefCm1)}
                className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Alinhar
              </button>
            </div>
            {calibFeedback && (
              <p className="mt-1.5 text-[11px] text-amber-700 dark:text-amber-400">
                {calibFeedback}
              </p>
            )}
          </div>

          {/* Faixa opcional de deslocamento Raman */}
          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Δν̃ mín (cm⁻¹)
              </span>
              <DecimalInput
                value={displayedRangeMin}
                decimals={0}
                placeholder="Auto"
                onValueChange={(v) => updateRangeBounds(v, displayedRangeMax)}
                onClear={() => updateRangeBounds(null, displayedRangeMax)}
                className="w-full"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Δν̃ máx (cm⁻¹)
              </span>
              <DecimalInput
                value={displayedRangeMax}
                decimals={0}
                placeholder="Auto"
                onValueChange={(v) => updateRangeBounds(displayedRangeMin, v)}
                onClear={() => updateRangeBounds(displayedRangeMin, null)}
                className="w-full"
              />
            </label>
          </div>

          {/* Linha de base (remoção de fluorescência) */}
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Linha de base (fluorescência)
            </span>
            <AppSelect
              value={params.baselineMethod}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  baselineMethod: e.target.value as RamanBaselineMethod,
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

          {params.baselineMethod === 'asls' && (
            <div className="grid grid-cols-2 gap-2.5 rounded-md border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/50">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Suavidade log₁₀(λ)
                </span>
                <AppSelect
                  value={params.aslsLambdaExp}
                  onChange={(e) =>
                    onChangeParams({
                      ...params,
                      aslsLambdaExp: Number(e.target.value),
                    })
                  }
                  className={SELECT_CLS}
                >
                  {ASLS_LAMBDA_EXPS.map((exp) => (
                    <option key={exp} value={exp}>
                      10^{formatDisplayNumber(exp, exp % 1 === 0 ? 0 : 1)}
                    </option>
                  ))}
                </AppSelect>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Assimetria (p)
                </span>
                <AppSelect
                  value={params.aslsP}
                  onChange={(e) =>
                    onChangeParams({
                      ...params,
                      aslsP: Number(e.target.value),
                    })
                  }
                  className={SELECT_CLS}
                >
                  {ASLS_P_OPTIONS.map((pVal) => (
                    <option key={pVal} value={pVal}>
                      {formatDisplayNumber(pVal, 3)}
                    </option>
                  ))}
                </AppSelect>
              </label>
            </div>
          )}

          {params.baselineMethod === 'poly_anchor' && (
            <div className="grid grid-cols-2 gap-2.5 rounded-md border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/50">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Grau polinomial
                </span>
                <AppSelect
                  value={params.baselinePolyOrder}
                  onChange={(e) =>
                    onChangeParams({
                      ...params,
                      baselinePolyOrder: Number(e.target.value),
                    })
                  }
                  className={SELECT_CLS}
                >
                  {POLY_ORDERS.map((deg) => (
                    <option key={deg} value={deg}>
                      Grau {deg}
                    </option>
                  ))}
                </AppSelect>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Pontos âncora
                </span>
                <input
                  type="number"
                  min={params.baselinePolyOrder + 2}
                  max={40}
                  step={1}
                  value={params.baselineAnchorCount}
                  onChange={(e) => {
                    const parsed = Number(e.target.value);
                    if (Number.isFinite(parsed) && parsed >= 4) {
                      onChangeParams({
                        ...params,
                        baselineAnchorCount: Math.min(
                          40,
                          Math.max(
                            params.baselinePolyOrder + 2,
                            Math.round(parsed),
                          ),
                        ),
                      });
                    }
                  }}
                  className="w-full tabular-nums rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400"
                />
              </label>
            </div>
          )}

          {params.baselineMethod !== 'none' && (
            <div className="rounded-md border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/50">
              <Switch
                checked={params.clampNegativeAfterBaseline}
                onChange={(checked) =>
                  onChangeParams({
                    ...params,
                    clampNegativeAfterBaseline: checked,
                  })
                }
                label="Truncar intensidades negativas em zero"
              />
            </div>
          )}

          {/* Removedor de raios cósmicos (Whitaker-Hayes) */}
          <div className="rounded-md border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/50">
            <Switch
              checked={params.despiking.enabled}
              onChange={(checked) =>
                onChangeParams({
                  ...params,
                  despiking: { ...params.despiking, enabled: checked },
                })
              }
              label="Remover raios cósmicos (Whitaker-Hayes)"
            />

            {params.despiking.enabled && (
              <label className="mt-2.5 block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Limiar Z (mediana / MAD)
                </span>
                <DecimalInput
                  value={params.despiking.zThreshold}
                  decimals={1}
                  placeholder="7,0"
                  onValueChange={(v) =>
                    onChangeParams({
                      ...params,
                      despiking: {
                        ...params.despiking,
                        zThreshold: Math.max(2, Math.min(50, v)),
                      },
                    })
                  }
                  className="w-full"
                />
              </label>
            )}
          </div>

          {/* Suavização Savitzky-Golay */}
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

          {/* Normalização */}
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Normalização
            </span>
            <AppSelect
              value={params.normalization}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  normalization: e.target.value as RamanNormalization,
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

          {params.normalization === 'reference_peak' && (
            <div className="space-y-2 rounded-md border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/50">
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Pico alvo (cm⁻¹)
                  </span>
                  <DecimalInput
                    value={params.referencePeakTargetCm1}
                    decimals={1}
                    onValueChange={(v) =>
                      onChangeParams({ ...params, referencePeakTargetCm1: v })
                    }
                    className="w-full"
                  />
                </label>
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Tolerância (±cm⁻¹)
                  </span>
                  <DecimalInput
                    value={params.referencePeakToleranceCm1}
                    decimals={0}
                    onValueChange={(v) =>
                      onChangeParams({
                        ...params,
                        referencePeakToleranceCm1: Math.max(2, v),
                      })
                    }
                    className="w-full"
                  />
                </label>
              </div>
              <button
                type="button"
                onClick={() =>
                  onChangeParams({
                    ...params,
                    referencePeakTargetCm1: 1585,
                    referencePeakToleranceCm1: 40,
                  })
                }
                className="inline-flex w-full items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Usar Banda G (~1585 cm⁻¹)
              </button>
            </div>
          )}
        </div>
      </CollapsibleCard>

      {/* 2. Detecção de Picos & Razão I1 / I2 */}
      <CollapsibleCard title="Detecção de Picos & Razão">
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
                value={params.minPeakDistanceCm1}
                decimals={0}
                onValueChange={(v) =>
                  onChangeParams({
                    ...params,
                    minPeakDistanceCm1: Math.max(2, v),
                  })
                }
                className="w-full"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                FWHM mín. (cm⁻¹)
              </span>
              <DecimalInput
                value={params.minFwhmCm1}
                decimals={1}
                placeholder="0 = off"
                onValueChange={(v) =>
                  onChangeParams({
                    ...params,
                    minFwhmCm1: Math.max(0, v),
                  })
                }
                onClear={() =>
                  onChangeParams({
                    ...params,
                    minFwhmCm1: 0,
                  })
                }
                className="w-full"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                FWHM máx. (cm⁻¹)
              </span>
              <DecimalInput
                value={params.maxFwhmCm1}
                decimals={0}
                placeholder="0 = off"
                onValueChange={(v) =>
                  onChangeParams({
                    ...params,
                    maxFwhmCm1: Math.max(0, v),
                  })
                }
                onClear={() =>
                  onChangeParams({
                    ...params,
                    maxFwhmCm1: 0,
                  })
                }
                className="w-full"
              />
            </label>
          </div>

          {/* Razão entre dois picos (ex.: I_D / I_G) */}
          <div className="rounded-md border border-slate-200/80 bg-slate-50/70 dark:border-slate-800 dark:bg-[#1A2234]/50">
            <button
              type="button"
              onClick={() => setRatioOpen((prev) => !prev)}
              aria-expanded={ratioOpen}
              className="flex w-full items-center justify-between px-2.5 py-2 text-left text-xs font-semibold text-slate-700 transition-colors hover:text-slate-900 dark:text-slate-200 dark:hover:text-slate-100"
            >
              <span className="flex items-center gap-1.5">
                {ratioOpen ? (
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
                Razão de Picos (I₁ / I₂)
              </span>
              {params.peakRatio.enabled && (
                <span className="rounded bg-teal-100 px-1.5 py-0.5 text-[10px] font-semibold text-teal-800 dark:bg-teal-900/50 dark:text-teal-300">
                  Ativa
                </span>
              )}
            </button>

            {ratioOpen && (
              <div className="space-y-2.5 border-t border-slate-200/80 p-2.5 dark:border-slate-800">
                <Switch
                  checked={params.peakRatio.enabled}
                  onChange={(checked) =>
                    onChangeParams({
                      ...params,
                      peakRatio: { ...params.peakRatio, enabled: checked },
                    })
                  }
                  label="Calcular razão I₁ / I₂ e A₁ / A₂"
                />

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeParams({
                        ...params,
                        peakRatio: {
                          enabled: true,
                          peak1TargetCm1: 1350,
                          peak2TargetCm1: 1584,
                          toleranceCm1: 60,
                          peak1Label: 'D',
                          peak2Label: 'G',
                        },
                      })
                    }
                    className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-700 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:border-sky-500/50 dark:hover:bg-slate-800 dark:hover:text-sky-300"
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    I_D / I_G
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onChangeParams({
                        ...params,
                        peakRatio: {
                          enabled: true,
                          peak1TargetCm1: 2690,
                          peak2TargetCm1: 1584,
                          toleranceCm1: 70,
                          peak1Label: '2D',
                          peak2Label: 'G',
                        },
                      })
                    }
                    className="inline-flex items-center justify-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-medium text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50/70 hover:text-blue-700 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:border-sky-500/50 dark:hover:bg-slate-800 dark:hover:text-sky-300"
                  >
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    I_2D / I_G
                  </button>
                </div>

                {detectedPeaks.length >= 1 && (
                  <div className="space-y-2">
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                        Selecionar Pico 1 (numerador)
                      </span>
                      <AppSelect
                        value={matchedPeak1Idx >= 0 ? String(matchedPeak1Idx) : ''}
                        onChange={(e) => {
                          if (e.target.value === '') return;
                          const peakIdx = Number(e.target.value);
                          const chosen = detectedPeaks[peakIdx];
                          if (!chosen) return;
                          onChangeParams({
                            ...params,
                            peakRatio: {
                              ...params.peakRatio,
                              enabled: true,
                              peak1TargetCm1:
                                Math.round(chosen.shiftCm1 * 10) / 10,
                              peak1Label: `${Math.round(chosen.shiftCm1)}`,
                            },
                          });
                        }}
                        className={SELECT_CLS}
                      >
                        <option value="">Nenhum pico casado na tolerância…</option>
                        {detectedPeaks.map((p, idx) => (
                          <option key={`p1-${p.index}-${idx}`} value={String(idx)}>
                            #{idx + 1} · {formatDisplayNumber(p.shiftCm1, 1)} cm⁻¹
                            {p.suggestedAssignments[0]
                              ? ` (${p.suggestedAssignments[0].band})`
                              : ''}
                          </option>
                        ))}
                      </AppSelect>
                    </label>

                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                        Selecionar Pico 2 (denominador)
                      </span>
                      <AppSelect
                        value={matchedPeak2Idx >= 0 ? String(matchedPeak2Idx) : ''}
                        onChange={(e) => {
                          if (e.target.value === '') return;
                          const peakIdx = Number(e.target.value);
                          const chosen = detectedPeaks[peakIdx];
                          if (!chosen) return;
                          onChangeParams({
                            ...params,
                            peakRatio: {
                              ...params.peakRatio,
                              enabled: true,
                              peak2TargetCm1:
                                Math.round(chosen.shiftCm1 * 10) / 10,
                              peak2Label: `${Math.round(chosen.shiftCm1)}`,
                            },
                          });
                        }}
                        className={SELECT_CLS}
                      >
                        <option value="">Nenhum pico casado na tolerância…</option>
                        {detectedPeaks.map((p, idx) => (
                          <option key={`p2-${p.index}-${idx}`} value={String(idx)}>
                            #{idx + 1} · {formatDisplayNumber(p.shiftCm1, 1)} cm⁻¹
                            {p.suggestedAssignments[0]
                              ? ` (${p.suggestedAssignments[0].band})`
                              : ''}
                          </option>
                        ))}
                      </AppSelect>
                    </label>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Pico 1 (cm⁻¹)
                    </span>
                    <DecimalInput
                      value={params.peakRatio.peak1TargetCm1}
                      decimals={1}
                      onValueChange={(v) =>
                        onChangeParams({
                          ...params,
                          peakRatio: {
                            ...params.peakRatio,
                            peak1TargetCm1: v,
                          },
                        })
                      }
                      className="w-full"
                    />
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Pico 2 (cm⁻¹)
                    </span>
                    <DecimalInput
                      value={params.peakRatio.peak2TargetCm1}
                      decimals={1}
                      onValueChange={(v) =>
                        onChangeParams({
                          ...params,
                          peakRatio: {
                            ...params.peakRatio,
                            peak2TargetCm1: v,
                          },
                        })
                      }
                      className="w-full"
                    />
                  </label>
                </div>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Tolerância de busca (± cm⁻¹)
                  </span>
                  <DecimalInput
                    value={params.peakRatio.toleranceCm1}
                    decimals={0}
                    onValueChange={(v) =>
                      onChangeParams({
                        ...params,
                        peakRatio: {
                          ...params.peakRatio,
                          toleranceCm1: Math.max(5, v),
                        },
                      })
                    }
                    className="w-full"
                  />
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
