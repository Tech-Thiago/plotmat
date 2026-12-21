import { ChevronDown, ChevronRight, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import type { StrainUnit } from '../../core/units/index.ts';
import type {
  TensileInputMode,
  TensileModulusMode,
  TensileParams,
  TensileYieldMode,
} from '../../modules/tensile/index.ts';
import { AppSelect, Switch } from '../ui/index.ts';
import { DecimalInput } from './DecimalInput.tsx';

export interface TreatmentPanelProps {
  params: TensileParams;
  strainUnit: StrainUnit;
  inputMode?: TensileInputMode;
  displayElasticRangeMmMm: [number, number] | null;
  displayHollomonRangeMmMm?: [number, number] | null;
  onChangeParams: (next: TensileParams) => void;
  onChangeDisplayElasticRange: (nextRangeMmMm: [number, number] | null) => void;
  onApplyToAll?: () => void;
}

const SELECT_CLS =
  'w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:focus:border-sky-400';

/**
 * Seção de controle científico da sidebar esquerda:
 * método de módulo (linear, cordal, secante), critério de escoamento,
 * correção de toe, Savitzky-Golay, recorte pós-fratura, Hollomon e correções de máquina.
 */
export function TreatmentPanel({
  params,
  strainUnit,
  inputMode = 'stress-strain',
  displayElasticRangeMmMm,
  displayHollomonRangeMmMm = null,
  onChangeParams,
  onChangeDisplayElasticRange,
  onApplyToAll,
}: TreatmentPanelProps) {
  const [machineSectionOpen, setMachineSectionOpen] = useState(false);

  const modulusMode: TensileModulusMode = params.modulusMode ?? 'linear';
  const yieldMode: TensileYieldMode = params.yieldMode ?? 'offset';
  const chordRange = params.chordRange ?? [0.0005, 0.0025];
  const secantStrain = params.secantStrain ?? 0.01;
  const zeroInitialLoad = params.zeroInitialLoad ?? false;
  const machineStiffness = params.machineStiffnessKnPerMm ?? null;
  const hasMachineCorrectionsActive =
    zeroInitialLoad ||
    (inputMode === 'force-displacement' &&
      machineStiffness !== null &&
      machineStiffness > 0);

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

  const updateChordMinPct = (pct: number) => {
    if (!Number.isFinite(pct) || pct < 0) return;
    const nextMin = pct / 100;
    const curMax = chordRange[1];
    if (nextMin < curMax) {
      onChangeParams({ ...params, chordRange: [nextMin, curMax] });
    }
  };

  const updateChordMaxPct = (pct: number) => {
    if (!Number.isFinite(pct) || pct <= 0) return;
    const nextMax = pct / 100;
    const curMin = chordRange[0];
    if (nextMax > curMin) {
      onChangeParams({ ...params, chordRange: [curMin, nextMax] });
    }
  };

  const hollomonMinDisplay =
    params.hollomonRange?.[0] ?? displayHollomonRangeMmMm?.[0] ?? null;
  const hollomonMaxDisplay =
    params.hollomonRange?.[1] ?? displayHollomonRangeMmMm?.[1] ?? null;

  const updateHollomonMin = (val: number) => {
    if (!Number.isFinite(val) || val <= 0) return;
    const curMax = hollomonMaxDisplay ?? val + 0.01;
    onChangeParams({
      ...params,
      hollomonRange: [Math.min(val, curMax), Math.max(val, curMax)],
    });
  };

  const updateHollomonMax = (val: number) => {
    if (!Number.isFinite(val) || val <= 0) return;
    const curMin = hollomonMinDisplay ?? Math.min(0.001, val * 0.5);
    onChangeParams({
      ...params,
      hollomonRange: [Math.min(curMin, val), Math.max(curMin, val)],
    });
  };

  return (
    <div className="space-y-3.5 text-sm">
      {/* Método do Módulo (E) */}
      <div className="space-y-2">
        <label className="block space-y-1">
          <span className="block text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Método do módulo (E)
          </span>
          <AppSelect
            value={modulusMode}
            onChange={(e) =>
              onChangeParams({
                ...params,
                modulusMode: e.target.value as TensileModulusMode,
              })
            }
            className={SELECT_CLS}
          >
            <option value="linear">Regressão linear</option>
            <option value="chord">Cordal (ISO 527)</option>
            <option value="secant">Secante (ASTM D638)</option>
          </AppSelect>
        </label>

        {modulusMode === 'linear' && (
          <div className="space-y-2 pt-0.5">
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
        )}

        {modulusMode === 'chord' && (
          <div className="space-y-1.5 rounded-md border border-slate-200/80 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/60">
            <span className="block text-xs font-medium text-slate-600 dark:text-slate-300">
              Intervalo cordal (%) — ISO 527-1
            </span>
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
              <DecimalInput
                value={chordRange[0] * 100}
                decimals={2}
                ariaLabel="Deformação inicial do módulo cordal em porcentagem"
                onValueChange={updateChordMinPct}
                className="w-full"
              />
              <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                a
              </span>
              <DecimalInput
                value={chordRange[1] * 100}
                decimals={2}
                ariaLabel="Deformação final do módulo cordal em porcentagem"
                onValueChange={updateChordMaxPct}
                className="w-full"
              />
            </div>
          </div>
        )}

        {modulusMode === 'secant' && (
          <div className="rounded-md border border-slate-200/80 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/60">
            <label className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Deformação secante (%)
              </span>
              <DecimalInput
                value={secantStrain * 100}
                decimals={2}
                ariaLabel="Deformação alvo do módulo secante em porcentagem"
                onValueChange={(pct) => {
                  if (Number.isFinite(pct) && pct > 0) {
                    onChangeParams({ ...params, secantStrain: pct / 100 });
                  }
                }}
                className="w-24 text-right"
              />
            </label>
          </div>
        )}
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

        {/* Critério de Escoamento */}
        <div className="space-y-2 pt-0.5">
          <label className="block space-y-1">
            <span className="block text-[13px] font-medium text-slate-600 dark:text-slate-300">
              Critério de escoamento
            </span>
            <AppSelect
              value={yieldMode}
              onChange={(e) =>
                onChangeParams({
                  ...params,
                  yieldMode: e.target.value as TensileYieldMode,
                })
              }
              className={SELECT_CLS}
            >
              <option value="offset">Offset 0,2%</option>
              <option value="zero_slope">Tangente nula (Polímeros)</option>
              <option value="luders">Superior / Inferior (Lüders)</option>
            </AppSelect>
          </label>

          {yieldMode === 'offset' && (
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
          )}
        </div>
      </div>

      {/* Recorte pós-fratura */}
      <div className="space-y-2.5 border-t border-slate-200/80 pt-3 dark:border-slate-800">
        <Switch
          checked={params.trimPostFracture}
          onChange={(checked) =>
            onChangeParams({
              ...params,
              trimPostFracture: checked,
            })
          }
          label="Recorte pós-fratura"
        />

        {params.trimPostFracture && (
          <div className="rounded-md border border-slate-200/80 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/60">
            <label className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Queda de tensão (% UTS)
              </span>
              <DecimalInput
                value={params.postFractureDropPercent}
                decimals={1}
                ariaLabel="Percentual de queda de tensão após UTS para recorte pós-fratura"
                onValueChange={(pct) => {
                  if (pct > 0 && pct <= 100) {
                    onChangeParams({
                      ...params,
                      postFractureDropPercent: pct,
                    });
                  }
                }}
                className="w-24 text-right"
              />
            </label>
          </div>
        )}
      </div>

      {/* Encruamento de Hollomon */}
      <div className="space-y-2 border-t border-slate-200/80 pt-3 dark:border-slate-800">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Encruamento de Hollomon (ε<sub>v</sub>, mm/mm)
          </span>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
          <DecimalInput
            value={hollomonMinDisplay}
            decimals={5}
            placeholder="Auto"
            ariaLabel="Deformação verdadeira mínima de Hollomon"
            onValueChange={updateHollomonMin}
            className="w-full"
          />
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            a
          </span>
          <DecimalInput
            value={hollomonMaxDisplay}
            decimals={5}
            placeholder="Auto"
            ariaLabel="Deformação verdadeira máxima de Hollomon"
            onValueChange={updateHollomonMax}
            className="w-full"
          />
        </div>

        <button
          type="button"
          onClick={() => onChangeParams({ ...params, hollomonRange: null })}
          disabled={params.hollomonRange === null}
          title="Restaurar intervalo automático do escoamento até o UTS"
          className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 disabled:opacity-45 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-300 dark:hover:bg-slate-800"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
          Automático (escoamento → UTS)
        </button>
      </div>

      {/* Seção recolhível: Correções de máquina (avançado) */}
      <div className="border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
        <button
          type="button"
          aria-expanded={machineSectionOpen}
          onClick={() => setMachineSectionOpen((prev) => !prev)}
          className="flex w-full items-center justify-between gap-2 rounded py-1 text-left text-xs font-semibold text-slate-600 transition-colors hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100"
        >
          <span className="inline-flex items-center gap-1.5">
            {machineSectionOpen ? (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Correções de máquina (avançado)
          </span>
          {hasMachineCorrectionsActive && (
            <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-sky-950/60 dark:text-sky-300">
              Ativo
            </span>
          )}
        </button>

        {machineSectionOpen && (
          <div className="mt-2 space-y-2.5 rounded-md border border-slate-200/80 bg-slate-50/80 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/60">
            <Switch
              checked={zeroInitialLoad}
              onChange={(checked) =>
                onChangeParams({
                  ...params,
                  zeroInitialLoad: checked,
                  elasticRange: null,
                })
              }
              label="Zerar carga inicial (pré-carga / tara)"
            />

            <div className="space-y-1">
              <label className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Rigidez da máquina (K<sub>máq</sub>, kN/mm)
                </span>
                <DecimalInput
                  value={machineStiffness}
                  decimals={2}
                  placeholder="Desativado"
                  disabled={inputMode !== 'force-displacement'}
                  ariaLabel="Rigidez da máquina em kN por mm"
                  onValueChange={(val) => {
                    if (Number.isFinite(val) && val > 0) {
                      onChangeParams({
                        ...params,
                        machineStiffnessKnPerMm: val,
                        elasticRange: null,
                      });
                    }
                  }}
                  onClear={() =>
                    onChangeParams({
                      ...params,
                      machineStiffnessKnPerMm: undefined,
                      elasticRange: null,
                    })
                  }
                  className="w-24 text-right"
                />
              </label>
              <p className="text-[11px] leading-snug text-slate-500 dark:text-slate-400">
                {inputMode === 'force-displacement'
                  ? 'Desconta ΔL = F / K_máq antes do cálculo de ε.'
                  : 'Disponível apenas no modo Força × Deslocamento.'}
              </p>
            </div>
          </div>
        )}
      </div>

      {onApplyToAll && (
        <div className="border-t border-slate-200/80 pt-3 dark:border-slate-800">
          <button
            type="button"
            onClick={onApplyToAll}
            className="w-full rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            Aplicar a todas as amostras
          </button>
        </div>
      )}
    </div>
  );
}
