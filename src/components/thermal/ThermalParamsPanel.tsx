import {
  ChevronDown,
  ChevronRight,
  CopyCheck,
  FolderOpen,
  Upload,
} from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import {
  readScientificFile,
  SCIENTIFIC_FILE_ACCEPT,
} from '../../core/parser/index.ts';
import type { AnalysisWarning } from '../../core/types/index.ts';
import type { ThermalSpecimenSession } from '../../hooks/useThermalWorkspace.ts';
import type {
  ResolvedThermalParams,
  ThermalHeatFlowConvention,
  ThermalHeatFlowUnit,
  ThermalMassUnit,
  ThermalMode,
  ThermalTemperatureUnit,
} from '../../modules/thermal/index.ts';
import { AppSelect, Switch } from '../ui/index.ts';
import {
  DecimalInput,
  RawPreviewDrawer,
  SpecimensListPanel,
  type ParserOverrideState,
} from '../upload/index.ts';

export interface ThermalParamsPanelProps {
  params: ResolvedThermalParams;
  onChangeParams: (next: ResolvedThermalParams) => void;
  onApplyToAll?: () => void;
  // Props opcionais para integração direta com a lista de amostras e mapeamento de arquivo
  specimens?: readonly ThermalSpecimenSession[];
  activeSpecimen?: ThermalSpecimenSession | null;
  onSelectSpecimen?: (id: string) => void;
  onAddFiles?: (files: File[]) => void;
  onCycleColor?: (id: string) => void;
  onRenameSpecimen?: (id: string, nextName: string) => void;
  onToggleVisible?: (id: string) => void;
  onToggleIncludeInStats?: (id: string) => void;
  onRemoveSpecimen?: (id: string) => void;
  onClearAll?: () => void;
  onRequestNewSession?: () => void;
  onReplaceSpecimenFile?: (
    id: string,
    fileName: string,
    rawText: string,
    meta?: {
      detectedEncoding?: string;
      fileSizeBytes?: number;
      warnings?: readonly AnalysisWarning[];
    },
  ) => void;
  onChangeParseOptions?: (id: string, next: ParserOverrideState) => void;
  onChangeColumns?: (id: string, xColIndex: number, yColIndex: number) => void;
}

const TEMPERATURE_UNIT_OPTIONS: ReadonlyArray<{
  value: ThermalTemperatureUnit;
  label: string;
}> = [
  { value: 'C', label: '°C (Celsius)' },
  { value: 'K', label: 'K (Kelvin)' },
];

const MASS_UNIT_OPTIONS: ReadonlyArray<{
  value: ThermalMassUnit;
  label: string;
}> = [
  { value: 'auto', label: 'Automático' },
  { value: 'percent', label: 'Percentual (%)' },
  { value: 'mg', label: 'Massa absoluta (mg)' },
];

const DSC_CONVENTION_OPTIONS: ReadonlyArray<{
  value: ThermalHeatFlowConvention;
  label: string;
}> = [
  { value: 'exo_down', label: 'Endo ↑ (exo-down)' },
  { value: 'exo_up', label: 'Exo ↑ (exo-up)' },
];

const DSC_UNIT_OPTIONS: ReadonlyArray<{
  value: Extract<ThermalHeatFlowUnit, 'W_g' | 'mW'>;
  label: string;
}> = [
  { value: 'W_g', label: 'W/g (= mW/mg)' },
  { value: 'mW', label: 'mW (requer massa)' },
];

const ENTHALPY_100_PRESETS: ReadonlyArray<{
  label: string;
  value: number;
}> = [
  { label: 'PET', value: 140 },
  { label: 'PP', value: 207 },
  { label: 'PE', value: 293 },
  { label: 'PLA', value: 93 },
];

const SG_WINDOWS = [5, 7, 9, 11, 15, 21];
const SG_ORDERS = [1, 2, 3];
const DTG_WINDOWS = [5, 7, 9, 11, 15, 21, 25, 31];

const TEMP_AUTO_MIN = -273.15;
const TEMP_AUTO_MAX = 3000;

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
 * Painel lateral de parâmetros de Análise Térmica (TGA / DSC) organizado em cartões recolhíveis:
 * Seletor de Modo, Amostras carregadas, Arquivo & Mapeamento, Temperatura & Faixa e parâmetros específicos de TGA ou DSC.
 */
export function ThermalParamsPanel({
  params,
  onChangeParams,
  onApplyToAll,
  specimens,
  activeSpecimen,
  onSelectSpecimen,
  onAddFiles,
  onCycleColor,
  onRenameSpecimen,
  onToggleVisible,
  onToggleIncludeInStats,
  onRemoveSpecimen,
  onClearAll,
  onRequestNewSession,
  onReplaceSpecimenFile,
  onChangeParseOptions,
  onChangeColumns,
}: ThermalParamsPanelProps) {
  const filePickerRef = useRef<HTMLInputElement>(null);

  const normalizedRange = params.temperatureRange
    ? ([
        Math.min(params.temperatureRange[0], params.temperatureRange[1]),
        Math.max(params.temperatureRange[0], params.temperatureRange[1]),
      ] as [number, number])
    : null;

  const displayedRangeMin =
    normalizedRange && normalizedRange[0] > TEMP_AUTO_MIN + 1e-4
      ? normalizedRange[0]
      : null;
  const displayedRangeMax =
    normalizedRange && normalizedRange[1] < TEMP_AUTO_MAX - 1e-4
      ? normalizedRange[1]
      : null;

  const updateRangeBounds = (
    nextMin: number | null,
    nextMax: number | null,
  ) => {
    if (nextMin === null && nextMax === null) {
      onChangeParams({ ...params, temperatureRange: null });
      return;
    }
    const lo =
      nextMin !== null && Number.isFinite(nextMin) ? nextMin : TEMP_AUTO_MIN;
    const hi =
      nextMax !== null && Number.isFinite(nextMax) ? nextMax : TEMP_AUTO_MAX;
    onChangeParams({
      ...params,
      temperatureRange: [Math.min(lo, hi), Math.max(lo, hi)],
    });
  };

  const handleModeSwitch = (nextMode: ThermalMode) => {
    if (params.mode === nextMode) return;
    onChangeParams({ ...params, mode: nextMode });
  };

  const normalizedHeatFlowUnit: Extract<ThermalHeatFlowUnit, 'W_g' | 'mW'> =
    params.heatFlowUnit === 'mW' ? 'mW' : 'W_g';

  return (
    <div className="space-y-3">
      {/* Seletor de Modo no topo */}
      <div
        role="group"
        aria-label="Modo de análise térmica"
        className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200/80 bg-slate-100/80 p-1 shadow-xs dark:border-slate-800 dark:bg-[#0D1322]"
      >
        <button
          type="button"
          onClick={() => handleModeSwitch('tga')}
          aria-pressed={params.mode === 'tga'}
          className={`rounded-md px-2.5 py-2 text-xs font-semibold transition-colors ${
            params.mode === 'tga'
              ? 'bg-white text-blue-700 shadow-xs dark:bg-[#1A2234] dark:text-sky-300'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          TGA (Termogravimetria)
        </button>
        <button
          type="button"
          onClick={() => handleModeSwitch('dsc')}
          aria-pressed={params.mode === 'dsc'}
          className={`rounded-md px-2.5 py-2 text-xs font-semibold transition-colors ${
            params.mode === 'dsc'
              ? 'bg-white text-blue-700 shadow-xs dark:bg-[#1A2234] dark:text-sky-300'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
          }`}
        >
          DSC (Calorimetria)
        </button>
      </div>

      {/* Amostras carregadas (quando conectado ao workspace) */}
      {specimens &&
        specimens.length > 0 &&
        onSelectSpecimen &&
        onAddFiles &&
        onCycleColor &&
        onRenameSpecimen &&
        onToggleVisible &&
        onToggleIncludeInStats &&
        onRemoveSpecimen && (
          <SpecimensListPanel
            specimens={specimens}
            activeSpecimenId={activeSpecimen?.id ?? null}
            onSelect={onSelectSpecimen}
            onAddFiles={onAddFiles}
            onCycleColor={onCycleColor}
            onRename={onRenameSpecimen}
            onToggleVisible={onToggleVisible}
            onToggleIncludeInStats={onToggleIncludeInStats}
            onRemove={onRemoveSpecimen}
            onClearAll={onClearAll}
          />
        )}

      {/* Arquivo & Mapeamento (quando há amostra ativa) */}
      {activeSpecimen && (
        <CollapsibleCard
          title="Arquivo & Mapeamento"
          badge={`${activeSpecimen.parsedTable.rowCount}×${activeSpecimen.parsedTable.columns.length}`}
        >
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200/80 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-[#1A2234]/70">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-slate-900 dark:text-slate-100">
                  {activeSpecimen.parsedTable.fileName}
                </div>
                <div className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                  {activeSpecimen.parsedTable.encoding} ·{' '}
                  {(activeSpecimen.rawPreview.fileSizeBytes / 1024)
                    .toFixed(1)
                    .replace('.', ',')}{' '}
                  KB
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {onReplaceSpecimenFile && (
                  <>
                    <button
                      type="button"
                      onClick={() => filePickerRef.current?.click()}
                      title="Substituir o arquivo desta amostra"
                      className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
                    >
                      <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                      Trocar
                    </button>
                    <input
                      ref={filePickerRef}
                      type="file"
                      accept={SCIENTIFIC_FILE_ACCEPT}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          const targetId = activeSpecimen.id;
                          void readScientificFile(file).then((result) => {
                            onReplaceSpecimenFile(
                              targetId,
                              result.fileName,
                              result.text,
                              {
                                detectedEncoding: result.detectedEncoding,
                                fileSizeBytes: result.fileSizeBytes,
                                warnings: result.warnings,
                              },
                            );
                          });
                        }
                        e.target.value = '';
                      }}
                    />
                  </>
                )}

                {onRequestNewSession && (
                  <button
                    type="button"
                    onClick={onRequestNewSession}
                    title="Voltar à tela inicial e exemplos"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-transparent px-2 py-1.5 text-xs text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100"
                  >
                    <FolderOpen className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {onChangeParseOptions && (
              <RawPreviewDrawer
                preview={activeSpecimen.rawPreview}
                overrides={activeSpecimen.parseOptions}
                onChangeOverrides={(next) =>
                  onChangeParseOptions(activeSpecimen.id, next)
                }
              />
            )}

            {activeSpecimen.parsedTable.columns.length > 0 &&
              onChangeColumns && (
                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      Eixo X (Temperatura)
                    </span>
                    <AppSelect
                      value={activeSpecimen.xColIndex}
                      onChange={(e) =>
                        onChangeColumns(
                          activeSpecimen.id,
                          Number(e.target.value),
                          activeSpecimen.yColIndex,
                        )
                      }
                      className={SELECT_CLS}
                    >
                      {activeSpecimen.parsedTable.columns.map((col) => (
                        <option key={col.index} value={col.index}>
                          {col.name}
                          {col.unit ? ` (${col.unit})` : ''}
                        </option>
                      ))}
                    </AppSelect>
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                      {params.mode === 'tga'
                        ? 'Eixo Y (Massa)'
                        : 'Eixo Y (Fluxo de Calor)'}
                    </span>
                    <AppSelect
                      value={activeSpecimen.yColIndex}
                      onChange={(e) =>
                        onChangeColumns(
                          activeSpecimen.id,
                          activeSpecimen.xColIndex,
                          Number(e.target.value),
                        )
                      }
                      className={SELECT_CLS}
                    >
                      {activeSpecimen.parsedTable.columns.map((col) => (
                        <option key={col.index} value={col.index}>
                          {col.name}
                          {col.unit ? ` (${col.unit})` : ''}
                        </option>
                      ))}
                    </AppSelect>
                  </label>
                </div>
              )}
          </div>
        </CollapsibleCard>
      )}

      {/* 1. Temperatura & Faixa */}
      <CollapsibleCard title="Temperatura & Faixa">
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Unidade de temperatura na entrada
            </span>
            <AppSelect
              value={params.temperatureUnit}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  temperatureUnit: e.target.value as ThermalTemperatureUnit,
                })
              }
              className={SELECT_CLS}
            >
              {TEMPERATURE_UNIT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </AppSelect>
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                T mín (°C)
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
                T máx (°C)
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
        </div>
      </CollapsibleCard>

      {/* 2A. Parâmetros TGA / DTG */}
      {params.mode === 'tga' && (
        <CollapsibleCard title="Parâmetros TGA / DTG">
          <div className="space-y-3">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unidade de massa na entrada
              </span>
              <AppSelect
                value={params.massUnit}
                onChange={(e) =>
                  onChangeParams({
                    ...params,
                    massUnit: e.target.value as ThermalMassUnit,
                  })
                }
                className={SELECT_CLS}
              >
                {MASS_UNIT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </AppSelect>
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Janela DTG (pts)
                </span>
                <AppSelect
                  value={params.dtgWindowSize}
                  onChange={(e) =>
                    onChangeParams({
                      ...params,
                      dtgWindowSize: Number(e.target.value),
                    })
                  }
                  className={SELECT_CLS}
                >
                  {DTG_WINDOWS.map((w) => (
                    <option key={w} value={w}>
                      {w} pontos
                    </option>
                  ))}
                </AppSelect>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Perda mín. etapa (%)
                </span>
                <DecimalInput
                  value={params.minStepMassLossPct}
                  decimals={1}
                  placeholder="2,0"
                  onValueChange={(v) =>
                    onChangeParams({
                      ...params,
                      minStepMassLossPct: Math.max(0.1, Math.min(95, v)),
                    })
                  }
                  className="w-full"
                />
              </label>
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
      )}

      {/* 2B. Parâmetros DSC */}
      {params.mode === 'dsc' && (
        <CollapsibleCard title="Parâmetros DSC">
          <div className="space-y-3">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Convenção do fluxo de calor
              </span>
              <AppSelect
                value={params.heatFlowConvention}
                onChange={(e) =>
                  onChangeParams({
                    ...params,
                    heatFlowConvention: e.target
                      .value as ThermalHeatFlowConvention,
                  })
                }
                className={SELECT_CLS}
              >
                {DSC_CONVENTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </AppSelect>
            </label>

            <div
              className={
                normalizedHeatFlowUnit === 'mW'
                  ? 'grid grid-cols-[1fr_112px] gap-2.5'
                  : ''
              }
            >
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Unidade do sinal
                </span>
                <AppSelect
                  value={normalizedHeatFlowUnit}
                  onChange={(e) =>
                    onChangeParams({
                      ...params,
                      heatFlowUnit: e.target.value as ThermalHeatFlowUnit,
                    })
                  }
                  className={SELECT_CLS}
                >
                  {DSC_UNIT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </AppSelect>
              </label>

              {normalizedHeatFlowUnit === 'mW' && (
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Massa (mg)
                  </span>
                  <DecimalInput
                    value={params.sampleMassMg ?? null}
                    decimals={2}
                    placeholder="10,0"
                    onValueChange={(v) =>
                      onChangeParams({
                        ...params,
                        sampleMassMg: v > 0 ? v : undefined,
                      })
                    }
                    onClear={() =>
                      onChangeParams({
                        ...params,
                        sampleMassMg: undefined,
                      })
                    }
                    className="w-full"
                  />
                </label>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Taxa β (°C/min)
                </span>
                <DecimalInput
                  value={params.heatingRateCPerMin}
                  decimals={1}
                  placeholder="10,0"
                  onValueChange={(v) =>
                    onChangeParams({
                      ...params,
                      heatingRateCPerMin: v > 0 ? v : 10,
                    })
                  }
                  className="w-full"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Proeminência mín. (%)
                </span>
                <DecimalInput
                  value={params.minPeakProminencePct}
                  decimals={1}
                  placeholder="5,0"
                  onValueChange={(v) =>
                    onChangeParams({
                      ...params,
                      minPeakProminencePct: Math.max(0.5, Math.min(95, v)),
                    })
                  }
                  className="w-full"
                />
              </label>
            </div>

            <div className="rounded-md border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/50">
              <Switch
                checked={params.detectTg}
                onChange={(checked) =>
                  onChangeParams({ ...params, detectTg: checked })
                }
                label="Detectar transição vítrea (Tg)"
              />
            </div>

            <div>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  ΔH<sub>m</sub>° 100% cristalino (J/g) — opcional
                </span>
                <DecimalInput
                  value={params.enthalpy100JPerG ?? null}
                  decimals={1}
                  placeholder="Ex.: 140 (PET)"
                  onValueChange={(v) =>
                    onChangeParams({
                      ...params,
                      enthalpy100JPerG: v > 0 ? v : undefined,
                    })
                  }
                  onClear={() =>
                    onChangeParams({
                      ...params,
                      enthalpy100JPerG: undefined,
                    })
                  }
                  className="w-full"
                />
              </label>

              <div className="mt-2 flex flex-wrap gap-1.5">
                {ENTHALPY_100_PRESETS.map((preset) => {
                  const isActive = params.enthalpy100JPerG === preset.value;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() =>
                        onChangeParams({
                          ...params,
                          enthalpy100JPerG: preset.value,
                        })
                      }
                      className={`rounded border px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors ${
                        isActive
                          ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-sky-400 dark:bg-sky-950/50 dark:text-sky-300'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      {preset.label} {preset.value}
                    </button>
                  );
                })}
              </div>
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
      )}
    </div>
  );
}
