import type { StrainUnit } from '../../core/units/index.ts';
import { Switch } from '../ui/index.ts';

export type InsetPosition = 'bottom-right' | 'top-left' | 'top-right';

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
}

export interface PlotToolbarProps {
  displayOptions: PlotDisplayOptions;
  hasRawBackgroundAvailable: boolean;
  onChangeDisplayOptions: (next: PlotDisplayOptions) => void;
}

/**
 * Barra integrada no topo do card do gráfico para controle de camadas visuais,
 * unidade de deformação no eixo X e zoom embutido (inset) da região elástica.
 */
export function PlotToolbar({
  displayOptions,
  hasRawBackgroundAvailable,
  onChangeDisplayOptions,
}: PlotToolbarProps) {
  const update = <K extends keyof PlotDisplayOptions>(
    key: K,
    value: PlotDisplayOptions[K],
  ) => {
    onChangeDisplayOptions({ ...displayOptions, [key]: value });
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2.5 border-b border-slate-200/80 px-4 py-3 dark:border-slate-800">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2.5">
        <Switch
          checked={displayOptions.showElasticInset}
          onChange={(v) => update('showElasticInset', v)}
          label="Zoom elástico (inset)"
        />

        {displayOptions.showElasticInset && (
          <label className="inline-flex items-center gap-2 text-[13px] font-medium text-slate-600 dark:text-slate-300">
            <span>Posição:</span>
            <select
              value={displayOptions.insetPosition}
              onChange={(e) =>
                update('insetPosition', e.target.value as InsetPosition)
              }
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm leading-snug font-medium text-slate-800 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            >
              <option value="bottom-right">Inferior dir.</option>
              <option value="top-left">Superior esq.</option>
              <option value="top-right">Superior dir.</option>
            </select>
          </label>
        )}

        <span className="hidden h-4 w-px bg-slate-200 sm:inline-block dark:bg-slate-800" />

        <Switch
          checked={displayOptions.showGrid}
          onChange={(v) => update('showGrid', v)}
          label="Grade"
        />

        <Switch
          checked={displayOptions.showOffsetLine}
          onChange={(v) => update('showOffsetLine', v)}
          label="Offset"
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
      </div>

      <div className="flex items-center gap-2">
        <span className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
          Deformação:
        </span>
        <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-slate-800/80">
          {(['mm/mm', '%'] as const).map((unit) => (
            <button
              key={unit}
              type="button"
              onClick={() => update('strainUnit', unit)}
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
    </div>
  );
}
