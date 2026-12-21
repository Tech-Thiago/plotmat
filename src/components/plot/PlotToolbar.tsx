import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import type { StrainUnit } from '../../core/units/index.ts';
import type { TensileYieldMode } from '../../modules/tensile/index.ts';
import { AppSelect, Switch } from '../ui/index.ts';
import { DecimalInput } from '../upload/DecimalInput.tsx';
import {
  DEFAULT_PUBLICATION_PLOT_CONFIG,
  type AxisLimits,
  type CornerPosition,
  type LegendPosition,
  type LineWidthOption,
  type PublicationPlotConfig,
} from './types.ts';

export type InsetPosition = CornerPosition;

export interface PlotDisplayOptions {
  strainUnit: StrainUnit;
  showGrid: boolean;
  showRawCurve: boolean;
  showOffsetLine: boolean;
  showUtsMarker: boolean;
  showFractureMarker: boolean;
  showDataPoints: boolean;
  showElasticInset: boolean;
  insetPosition: InsetPosition;
  showTrueCurve: boolean;
  showHollomonFit: boolean;
}

export interface PlotToolbarProps {
  displayOptions: PlotDisplayOptions;
  hasRawBackgroundAvailable: boolean;
  hasHollomonFit: boolean;
  yieldMode?: TensileYieldMode;
  hollomonUnavailableReason?: string | null;
  publicationPlotConfig: PublicationPlotConfig;
  onChangeDisplayOptions: (next: PlotDisplayOptions) => void;
  onChangePublicationPlotConfig: (next: PublicationPlotConfig) => void;
}

function countCustomSettings(cfg: PublicationPlotConfig): number {
  let count = 0;
  if (cfg.axisLimits.xMin !== null) count += 1;
  if (cfg.axisLimits.xMax !== null) count += 1;
  if (cfg.axisLimits.yMin !== null) count += 1;
  if (cfg.axisLimits.yMax !== null) count += 1;
  if (cfg.legendPosition !== DEFAULT_PUBLICATION_PLOT_CONFIG.legendPosition) {
    count += 1;
  }
  if (cfg.insetPosition !== DEFAULT_PUBLICATION_PLOT_CONFIG.insetPosition) {
    count += 1;
  }
  if (cfg.lineWidth !== DEFAULT_PUBLICATION_PLOT_CONFIG.lineWidth) {
    count += 1;
  }
  if (cfg.showGrid !== DEFAULT_PUBLICATION_PLOT_CONFIG.showGrid) {
    count += 1;
  }
  return count;
}

const CORNER_OPTIONS: ReadonlyArray<{ value: CornerPosition; label: string }> = [
  { value: 'bottom-right', label: 'Inferior direita' },
  { value: 'top-right', label: 'Superior direita' },
  { value: 'top-left', label: 'Superior esquerda' },
  { value: 'bottom-left', label: 'Inferior esquerda' },
];

const LINE_WIDTH_OPTIONS: ReadonlyArray<{
  value: LineWidthOption;
  label: string;
}> = [
  { value: 1.5, label: '1,5 px (Fina)' },
  { value: 2, label: '2,0 px (Padrão)' },
  { value: 2.5, label: '2,5 px (Espessa)' },
  { value: 3, label: '3,0 px (Apresentação)' },
];

const SELECT_CLS =
  'w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:focus:border-sky-400';

/**
 * Barra integrada no topo do card do gráfico para controle de camadas visuais,
 * unidade de deformação no eixo X, zoom embutido (inset) e gaveta de ajuste fino de publicação.
 */
export function PlotToolbar({
  displayOptions,
  hasRawBackgroundAvailable,
  hasHollomonFit,
  yieldMode = 'offset',
  hollomonUnavailableReason = null,
  publicationPlotConfig,
  onChangeDisplayOptions,
  onChangePublicationPlotConfig,
}: PlotToolbarProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const update = <K extends keyof PlotDisplayOptions>(
    key: K,
    value: PlotDisplayOptions[K],
  ) => {
    onChangeDisplayOptions({ ...displayOptions, [key]: value });
  };

  const updateAxisLimit = <K extends keyof AxisLimits>(
    key: K,
    value: AxisLimits[K],
  ) => {
    onChangePublicationPlotConfig({
      ...publicationPlotConfig,
      axisLimits: {
        ...publicationPlotConfig.axisLimits,
        [key]: value,
      },
    });
  };

  const handleStrainUnitChange = (nextUnit: StrainUnit) => {
    if (nextUnit === displayOptions.strainUnit) return;
    const scale = nextUnit === '%' ? 100 : 0.01;
    const { xMin, xMax, yMin, yMax } = publicationPlotConfig.axisLimits;
    if (xMin !== null || xMax !== null) {
      onChangePublicationPlotConfig({
        ...publicationPlotConfig,
        axisLimits: {
          xMin: xMin !== null ? Number((xMin * scale).toPrecision(8)) : null,
          xMax: xMax !== null ? Number((xMax * scale).toPrecision(8)) : null,
          yMin,
          yMax,
        },
      });
    }
    update('strainUnit', nextUnit);
  };

  const handleToggleGrid = (checked: boolean) => {
    onChangeDisplayOptions({ ...displayOptions, showGrid: checked });
    onChangePublicationPlotConfig({
      ...publicationPlotConfig,
      showGrid: checked,
    });
  };

  const handleInsetPositionChange = (nextPos: CornerPosition) => {
    onChangeDisplayOptions({ ...displayOptions, insetPosition: nextPos });
    onChangePublicationPlotConfig({
      ...publicationPlotConfig,
      insetPosition: nextPos,
    });
  };

  const customCount = countCustomSettings(publicationPlotConfig);
  const { xMin, xMax, yMin, yMax } = publicationPlotConfig.axisLimits;
  const xRangeInvalid = xMin !== null && xMax !== null && xMin >= xMax;
  const yRangeInvalid = yMin !== null && yMax !== null && yMin >= yMax;
  const xDecimals = displayOptions.strainUnit === '%' ? 3 : 5;

  const hasCustomAxes =
    xMin !== null || xMax !== null || yMin !== null || yMax !== null;

  return (
    <div className="border-b border-slate-200/80 dark:border-slate-800">
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 px-4 py-3">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
          <Switch
            checked={displayOptions.showElasticInset}
            onChange={(v) => update('showElasticInset', v)}
            label="Zoom elástico (inset)"
          />

          <span className="hidden h-4 w-px bg-slate-200 sm:inline-block dark:bg-slate-800" />

          <Switch
            checked={publicationPlotConfig.showGrid}
            onChange={handleToggleGrid}
            label="Grade"
          />

          <Switch
            checked={displayOptions.showOffsetLine}
            onChange={(v) => update('showOffsetLine', v)}
            label={yieldMode === 'offset' ? 'Offset' : 'Escoamento'}
          />

          <Switch
            checked={displayOptions.showUtsMarker}
            onChange={(v) => update('showUtsMarker', v)}
            label="UTS"
          />

          <Switch
            checked={displayOptions.showFractureMarker}
            onChange={(v) => update('showFractureMarker', v)}
            label="Marcador de fratura"
          />

          <Switch
            checked={displayOptions.showDataPoints}
            onChange={(v) => update('showDataPoints', v)}
            label="Pontos experimentais"
          />

          {hasRawBackgroundAvailable && (
            <Switch
              checked={displayOptions.showRawCurve}
              onChange={(v) => update('showRawCurve', v)}
              label="Curva bruta"
            />
          )}

          <span className="hidden h-4 w-px bg-slate-200 sm:inline-block dark:bg-slate-800" />

          <Switch
            checked={displayOptions.showTrueCurve}
            onChange={(v) => update('showTrueCurve', v)}
            label="Curva verdadeira (até UTS)"
          />

          <span
            title={
              !hasHollomonFit
                ? (hollomonUnavailableReason ??
                  'Ajuste de Hollomon não aplicável para esta curva')
                : !displayOptions.showTrueCurve
                  ? 'Ative a Curva verdadeira para visualizar o ajuste de Hollomon'
                  : undefined
            }
          >
            <Switch
              checked={displayOptions.showHollomonFit}
              disabled={!displayOptions.showTrueCurve || !hasHollomonFit}
              onChange={(v) => update('showHollomonFit', v)}
              label={
                hasHollomonFit
                  ? 'Ajuste de Hollomon'
                  : 'Ajuste de Hollomon (indisponível)'
              }
            />
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
              Deformação:
            </span>
            <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800/80">
              {(['mm/mm', '%'] as const).map((unit) => (
                <button
                  key={unit}
                  type="button"
                  onClick={() => handleStrainUnitChange(unit)}
                  className={`rounded px-2.5 py-1 text-sm leading-snug font-medium transition-colors ${
                    displayOptions.strainUnit === unit
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                  }`}
                >
                  {unit}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen((prev) => !prev)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-semibold transition-colors ${
              drawerOpen || customCount > 0
                ? 'border-blue-300 bg-blue-50/80 text-blue-800 hover:bg-blue-100 dark:border-sky-700/70 dark:bg-sky-950/50 dark:text-sky-200 dark:hover:bg-sky-900/50'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800'
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Publicação</span>
            {customCount > 0 && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 tabular-nums text-xs font-semibold text-white dark:bg-sky-500 dark:text-slate-950">
                {customCount}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Gaveta compacta de ajuste fino de publicação */}
      {drawerOpen && (
        <div className="border-t border-slate-200/80 bg-slate-50/70 px-4 py-3.5 dark:border-slate-800 dark:bg-[#1A2234]/40">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
            {/* 1. Limites do Eixo X */}
            <div className="space-y-1.5 rounded-md border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-[#111827]">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Limites do Eixo X (Deformação, {displayOptions.strainUnit})
              </span>
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                <DecimalInput
                  value={xMin}
                  decimals={xDecimals}
                  placeholder="Auto"
                  ariaLabel="Limite mínimo do eixo X"
                  onValueChange={(v) => updateAxisLimit('xMin', v)}
                  onClear={() => updateAxisLimit('xMin', null)}
                  className="w-full py-1.5"
                />
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  a
                </span>
                <DecimalInput
                  value={xMax}
                  decimals={xDecimals}
                  placeholder="Auto"
                  ariaLabel="Limite máximo do eixo X"
                  onValueChange={(v) => updateAxisLimit('xMax', v)}
                  onClear={() => updateAxisLimit('xMax', null)}
                  className="w-full py-1.5"
                />
              </div>
              {xRangeInvalid && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">
                  X mín deve ser menor que X máx
                </p>
              )}
            </div>

            {/* 2. Limites do Eixo Y */}
            <div className="space-y-1.5 rounded-md border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-[#111827]">
              <span className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                Limites do Eixo Y (Tensão MPa)
              </span>
              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                <DecimalInput
                  value={yMin}
                  decimals={1}
                  placeholder="Auto"
                  ariaLabel="Limite mínimo do eixo Y"
                  onValueChange={(v) => updateAxisLimit('yMin', v)}
                  onClear={() => updateAxisLimit('yMin', null)}
                  className="w-full py-1.5"
                />
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  a
                </span>
                <DecimalInput
                  value={yMax}
                  decimals={1}
                  placeholder="Auto"
                  ariaLabel="Limite máximo do eixo Y"
                  onValueChange={(v) => updateAxisLimit('yMax', v)}
                  onClear={() => updateAxisLimit('yMax', null)}
                  className="w-full py-1.5"
                />
              </div>
              {yRangeInvalid && (
                <p className="text-xs font-medium text-red-600 dark:text-red-400">
                  Y mín deve ser menor que Y máx
                </p>
              )}
            </div>

            {/* 3. Legenda e Inset */}
            <div className="space-y-2 rounded-md border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-[#111827]">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Posição da legenda
                </span>
                <AppSelect
                  value={publicationPlotConfig.legendPosition}
                  onChange={(e) =>
                    onChangePublicationPlotConfig({
                      ...publicationPlotConfig,
                      legendPosition: e.target.value as LegendPosition,
                    })
                  }
                  className={SELECT_CLS}
                >
                  {CORNER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                  <option value="hidden">Ocultar</option>
                </AppSelect>
              </label>

              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Posição do inset (zoom elástico)
                </span>
                <AppSelect
                  value={publicationPlotConfig.insetPosition}
                  disabled={!displayOptions.showElasticInset}
                  title={
                    !displayOptions.showElasticInset
                      ? 'Ative o Zoom elástico para posicionar'
                      : 'Posição do zoom elástico no gráfico'
                  }
                  onChange={(e) =>
                    handleInsetPositionChange(e.target.value as CornerPosition)
                  }
                  className={`${SELECT_CLS} ${
                    !displayOptions.showElasticInset ? 'opacity-50' : ''
                  }`}
                >
                  {CORNER_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </AppSelect>
              </label>
            </div>

            {/* 4. Traço e Grade */}
            <div className="flex flex-col justify-between space-y-2.5 rounded-md border border-slate-200/80 bg-white p-3 dark:border-slate-800 dark:bg-[#111827]">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Espessura da curva
                </span>
                <AppSelect
                  value={publicationPlotConfig.lineWidth}
                  onChange={(e) =>
                    onChangePublicationPlotConfig({
                      ...publicationPlotConfig,
                      lineWidth: Number(e.target.value) as LineWidthOption,
                    })
                  }
                  className={SELECT_CLS}
                >
                  {LINE_WIDTH_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </AppSelect>
              </label>

              <div className="pt-0.5">
                <Switch
                  checked={publicationPlotConfig.showGrid}
                  onChange={handleToggleGrid}
                  label="Linhas de grade"
                />
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={!hasCustomAxes}
              onClick={() =>
                onChangePublicationPlotConfig({
                  ...publicationPlotConfig,
                  axisLimits: { xMin: null, xMax: null, yMin: null, yMax: null },
                })
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-45 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Resetar eixos (Auto)
            </button>

            <button
              type="button"
              disabled={customCount === 0}
              onClick={() => {
                onChangePublicationPlotConfig(DEFAULT_PUBLICATION_PLOT_CONFIG);
                onChangeDisplayOptions({
                  ...displayOptions,
                  showGrid: DEFAULT_PUBLICATION_PLOT_CONFIG.showGrid,
                  insetPosition: DEFAULT_PUBLICATION_PLOT_CONFIG.insetPosition,
                });
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-45 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Restaurar padrão
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
