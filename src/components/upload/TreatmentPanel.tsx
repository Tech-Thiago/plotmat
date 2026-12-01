import { RotateCcw } from 'lucide-react';
import type { StrainUnit } from '../../core/units/index.ts';
import type { TensileParams } from '../../modules/tensile/index.ts';
import { Switch } from '../ui/index.ts';
import { DecimalInput } from './DecimalInput.tsx';

export interface TreatmentPanelProps {
  params: TensileParams;
  strainUnit: StrainUnit;
  displayElasticRangeMmMm: [number, number] | null;
  onChangeParams: (next: TensileParams) => void;
  onChangeDisplayElasticRange: (nextRangeMmMm: [number, number] | null) => void;
}

/**
 * Seção de controle científico da sidebar esquerda:
 * intervalo elástico sincronizado, correção de toe, Savitzky-Golay e offset.
 */
export function TreatmentPanel({
  params,
  strainUnit,
  displayElasticRangeMmMm,
  onChangeParams,
  onChangeDisplayElasticRange,
}: TreatmentPanelProps) {
  const factor = strainUnit === '%' ? 100 : 1;
  const decimals = strainUnit === '%' ? 4 : 6;

  const minDisplay =
    displayElasticRangeMmMm !== null ? displayElasticRangeMmMm[0] * factor : null;
  const maxDisplay =
    displayElasticRangeMmMm !== null ? displayElasticRangeMmMm[1] * factor : null;

  const updateMin = (val: number) => {
    const nextMin = val / factor;
    const curMax = displayElasticRangeMmMm?.[1] ?? nextMin + 0.001;
    onChangeDisplayElasticRange([
      Math.min(nextMin, curMax),
      Math.max(nextMin, curMax),
    ]);
  };

  const updateMax = (val: number) => {
    const nextMax = val / factor;
    const curMin = displayElasticRangeMmMm?.[0] ?? 0;
    onChangeDisplayElasticRange([
      Math.min(curMin, nextMax),
      Math.max(curMin, nextMax),
    ]);
  };

  return (
    <div className="space-y-3.5 text-sm">
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Intervalo elástico ({strainUnit})
          </span>
          <button
            type="button"
            onClick={() => onChangeDisplayElasticRange(null)}
            disabled={params.elasticRange === null}
            title="Voltar à estimativa automática do trecho elástico"
            className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            Auto
          </button>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
          <DecimalInput
            value={minDisplay}
            decimals={decimals}
            ariaLabel="Deformação mínima do trecho elástico"
            onValueChange={updateMin}
            className="w-full"
          />
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            a
          </span>
          <DecimalInput
            value={maxDisplay}
            decimals={decimals}
            ariaLabel="Deformação máxima do trecho elástico"
            onValueChange={updateMax}
            className="w-full"
          />
        </div>
      </div>

      <div className="space-y-3 border-t border-slate-200/80 pt-3 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <Switch
            checked={params.toeCorrection}
            onChange={(checked) =>
              onChangeParams({
                ...params,
                toeCorrection: checked,
                elasticRange: null,
              })
            }
            label="Correção toe (ASTM D638)"
          />
        </div>

        <div className="space-y-2.5">
          <Switch
            checked={params.smoothing.enabled}
            onChange={(checked) =>
              onChangeParams({
                ...params,
                smoothing: {
                  ...params.smoothing,
                  enabled: checked,
                },
              })
            }
            label="Suavização Savitzky-Golay"
          />

          {params.smoothing.enabled && (
            <div className="grid grid-cols-2 gap-2.5 rounded-md border border-slate-200/80 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/60">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Janela (ímpar)
                </span>
                <input
                  type="number"
                  min={3}
                  step={2}
                  value={params.smoothing.windowSize}
                  onChange={(e) => {
                    const raw = Number.parseInt(e.target.value, 10);
                    if (!Number.isFinite(raw)) return;
                    const odd = raw < 3 ? 3 : raw % 2 === 0 ? raw + 1 : raw;
                    const polyOrder = Math.min(params.smoothing.polyOrder, odd - 1);
                    onChangeParams({
                      ...params,
                      smoothing: {
                        ...params.smoothing,
                        windowSize: odd,
                        polyOrder: Math.max(1, polyOrder),
                      },
                    });
                  }}
                  className="w-full tabular-nums rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm leading-snug text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Ordem polinomial
                </span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(1, params.smoothing.windowSize - 1)}
                  value={params.smoothing.polyOrder}
                  onChange={(e) => {
                    const raw = Number.parseInt(e.target.value, 10);
                    if (!Number.isFinite(raw)) return;
                    const clamped = Math.max(
                      1,
                      Math.min(params.smoothing.windowSize - 1, raw),
                    );
                    onChangeParams({
                      ...params,
                      smoothing: {
                        ...params.smoothing,
                        polyOrder: clamped,
                      },
                    });
                  }}
                  className="w-full tabular-nums rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm leading-snug text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                />
              </label>
            </div>
          )}
        </div>

        <label className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Offset de escoamento (%)
          </span>
          <DecimalInput
            value={params.yieldOffset * 100}
            decimals={2}
            ariaLabel="Offset de escoamento em porcentagem"
            onValueChange={(pct) => {
              if (pct > 0) {
                onChangeParams({ ...params, yieldOffset: pct / 100 });
              }
            }}
            className="w-24 text-right"
          />
        </label>
      </div>
    </div>
  );
}
