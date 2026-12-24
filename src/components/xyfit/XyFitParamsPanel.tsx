import { Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ParsedTable } from '../../core/types/index.ts';
import {
  parseReadingsText,
  type XyFitDecimalOverride,
  type XyFitDelimiterOverride,
} from '../../hooks/useXyFitWorkspace.ts';
import {
  XYFIT_SAMPLE_PRESETS,
  type ConfidenceLevel,
  type GumDistribution,
  type GumTypeBSource,
  type PropagationFormulaType,
  type PropagationVariable,
  type RegressionModel,
  type RegressionWeighting,
  type ResolvedXyFitParams,
  type XyFitMode,
  type XyFitSamplePreset,
} from '../../modules/xyfit/index.ts';
import { AppSelect } from '../ui/index.ts';

export interface XyFitParamsPanelProps {
  params: ResolvedXyFitParams;
  onChangeParams: (next: ResolvedXyFitParams) => void;
  onSelectPreset?: (preset: XyFitSamplePreset) => void;
  parsedTable?: ParsedTable | null;
  hasRawText?: boolean;
  xColIndex?: number;
  yColIndex?: number;
  sigmaYColIndex?: number | null;
  sigmaXColIndex?: number | null;
  onChangeColumns?: (
    nextX: number,
    nextY: number,
    nextSigmaY: number | null,
    nextSigmaX: number | null,
  ) => void;
  delimiterOverride?: XyFitDelimiterOverride;
  decimalOverride?: XyFitDecimalOverride;
  onChangeParseOverrides?: (
    delimiter: XyFitDelimiterOverride,
    decimal: XyFitDecimalOverride,
  ) => void;
}

const MODE_OPTIONS: ReadonlyArray<{ id: XyFitMode; label: string }> = [
  { id: 'regression', label: 'Ajuste XY (OLS/WLS)' },
  { id: 'gum_budget', label: 'Balanço ISO GUM' },
  { id: 'propagation', label: 'Propagação Analítica' },
];

/**
 * Painel de parâmetros do módulo Ajuste Geral XY & Incerteza — ISO GUM.
 * Todos os seletores utilizam `AppSelect`.
 */
export function XyFitParamsPanel({
  params,
  onChangeParams,
  onSelectPreset,
  parsedTable,
  hasRawText = false,
  xColIndex = 0,
  yColIndex = 1,
  sigmaYColIndex = null,
  sigmaXColIndex = null,
  onChangeColumns,
  delimiterOverride = 'auto',
  decimalOverride = 'auto',
  onChangeParseOverrides,
}: XyFitParamsPanelProps) {
  const [readingsDraft, setReadingsDraft] = useState(() =>
    params.readings.join(', '),
  );

  // Sincroniza o rascunho quando um novo preset/arquivo carrega leituras diferentes
  useEffect(() => {
    const parsed = parseReadingsText(readingsDraft);
    const same =
      parsed.length === params.readings.length &&
      parsed.every((v, idx) => Math.abs(v - params.readings[idx]) < 1e-12);
    if (!same) {
      setReadingsDraft(params.readings.join(', '));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.readings]);

  const update = (patch: Partial<ResolvedXyFitParams>) => {
    onChangeParams({ ...params, ...patch });
  };

  const handleModeChange = (nextMode: XyFitMode) => {
    const nextConf: ConfidenceLevel =
      nextMode === 'regression' ? 0.95 : 0.9545;
    update({ mode: nextMode, confidenceLevel: nextConf });
  };

  const handleUpdateTypeB = (
    idx: number,
    patch: Partial<GumTypeBSource>,
  ) => {
    const nextList = params.typeBSources.map((src, i) =>
      i === idx ? { ...src, ...patch } : src,
    );
    update({ typeBSources: nextList });
  };

  const handleAddTypeB = () => {
    const nextSource: GumTypeBSource = {
      id: `typeb-${Date.now()}-${params.typeBSources.length + 1}`,
      name: `Fonte Tipo B ${params.typeBSources.length + 1}`,
      distribution: 'rectangular',
      halfWidthOrU: 0.01,
      divisorK: 2,
      dof: null,
    };
    update({ typeBSources: [...params.typeBSources, nextSource] });
  };

  const handleRemoveTypeB = (idx: number) => {
    update({
      typeBSources: params.typeBSources.filter((_, i) => i !== idx),
    });
  };

  const handleUpdateVariable = (
    idx: number,
    patch: Partial<PropagationVariable>,
  ) => {
    const nextList = params.variables.map((v, i) =>
      i === idx ? { ...v, ...patch } : v,
    );
    update({ variables: nextList });
  };

  const handleAddVariable = () => {
    const n = params.variables.length + 1;
    const nextVar: PropagationVariable = {
      id: `var-${Date.now()}-${n}`,
      symbol: `x${n}`,
      name: `Variável ${n}`,
      value: 1,
      standardUncertainty: 0.01,
      coefficientOrPower: 1,
      dof: null,
      unit: '',
    };
    update({ variables: [...params.variables, nextVar] });
  };

  const handleRemoveVariable = (idx: number) => {
    update({
      variables: params.variables.filter((_, i) => i !== idx),
    });
  };

  return (
    <div className="space-y-3 rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Parâmetros · XY & ISO GUM
        </h3>
      </div>

      {/* Seletor de modo */}
      <div>
        <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
          Modo de análise
        </span>
        <div className="grid grid-cols-1 gap-1 rounded-md border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-700 dark:bg-[#1A2234]">
          {MODE_OPTIONS.map((opt) => {
            const active = params.mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleModeChange(opt.id)}
                className={`cursor-pointer rounded px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                  active
                    ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Presets calibrados rápidos */}
      {onSelectPreset && (
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Carregar exemplo calibrado
          </span>
          <AppSelect
            value=""
            onChange={(e) => {
              const found = XYFIT_SAMPLE_PRESETS.find(
                (p) => p.id === e.target.value,
              );
              if (found) onSelectPreset(found);
            }}
            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
          >
            <option value="">Selecionar preset…</option>
            {XYFIT_SAMPLE_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </AppSelect>
        </label>
      )}

      {/* === MODO 1: REGRESSÃO XY (OLS / WLS) === */}
      {params.mode === 'regression' && (
        <div className="space-y-3">
          {/* Mapeamento de colunas e leitura (quando arquivo importado) */}
          {parsedTable && parsedTable.columns.length >= 2 && onChangeColumns && (
            <div className="space-y-2 rounded-md border border-slate-200/70 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/40">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Colunas & Leitura do Arquivo
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Coluna X
                  </span>
                  <AppSelect
                    value={xColIndex}
                    onChange={(e) =>
                      onChangeColumns(
                        Number(e.target.value),
                        yColIndex,
                        sigmaYColIndex,
                        sigmaXColIndex,
                      )
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                  >
                    {parsedTable.columns.map((c) => (
                      <option key={c.index} value={c.index}>
                        {c.name}
                        {c.unit ? ` (${c.unit})` : ''}
                      </option>
                    ))}
                  </AppSelect>
                </label>

                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Coluna Y
                  </span>
                  <AppSelect
                    value={yColIndex}
                    onChange={(e) =>
                      onChangeColumns(
                        xColIndex,
                        Number(e.target.value),
                        sigmaYColIndex,
                        sigmaXColIndex,
                      )
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                  >
                    {parsedTable.columns.map((c) => (
                      <option key={c.index} value={c.index}>
                        {c.name}
                        {c.unit ? ` (${c.unit})` : ''}
                      </option>
                    ))}
                  </AppSelect>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Coluna σ_y (opcional)
                  </span>
                  <AppSelect
                    value={sigmaYColIndex === null ? '' : String(sigmaYColIndex)}
                    onChange={(e) =>
                      onChangeColumns(
                        xColIndex,
                        yColIndex,
                        e.target.value === '' ? null : Number(e.target.value),
                        sigmaXColIndex,
                      )
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                  >
                    <option value="">Nenhuma</option>
                    {parsedTable.columns.map((c) => (
                      <option key={c.index} value={c.index}>
                        {c.name}
                      </option>
                    ))}
                  </AppSelect>
                </label>

                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Coluna σ_x (opcional)
                  </span>
                  <AppSelect
                    value={sigmaXColIndex === null ? '' : String(sigmaXColIndex)}
                    onChange={(e) =>
                      onChangeColumns(
                        xColIndex,
                        yColIndex,
                        sigmaYColIndex,
                        e.target.value === '' ? null : Number(e.target.value),
                      )
                    }
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                  >
                    <option value="">Nenhuma</option>
                    {parsedTable.columns.map((c) => (
                      <option key={c.index} value={c.index}>
                        {c.name}
                      </option>
                    ))}
                  </AppSelect>
                </label>
              </div>

              {hasRawText && onChangeParseOverrides && (
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Delimitador
                    </span>
                    <AppSelect
                      value={delimiterOverride}
                      onChange={(e) =>
                        onChangeParseOverrides(
                          e.target.value as XyFitDelimiterOverride,
                          decimalOverride,
                        )
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                    >
                      <option value="auto">Automático</option>
                      <option value=";">Ponto e vírgula (;)</option>
                      <option value=",">Vírgula (,)</option>
                      <option value={'\t'}>Tabulação (TSV)</option>
                      <option value="whitespace">Espaço</option>
                    </AppSelect>
                  </label>

                  <label className="block">
                    <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Decimal
                    </span>
                    <AppSelect
                      value={decimalOverride}
                      onChange={(e) =>
                        onChangeParseOverrides(
                          delimiterOverride,
                          e.target.value as XyFitDecimalOverride,
                        )
                      }
                      className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                    >
                      <option value="auto">Automático</option>
                      <option value=",">Vírgula (,)</option>
                      <option value=".">Ponto (.)</option>
                    </AppSelect>
                  </label>
                </div>
              )}
            </div>
          )}

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Modelo de ajuste
            </span>
            <AppSelect
              value={params.model}
              onChange={(e) =>
                update({ model: e.target.value as RegressionModel })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            >
              <option value="linear">Linear (y = a + bx)</option>
              <option value="poly2">Quadrático (y = c₀ + c₁x + c₂x²)</option>
              <option value="poly3">Cúbico (grau 3)</option>
              <option value="power">Potência (y = A·x^B)</option>
              <option value="exponential">Exponencial (y = A·e^Bx)</option>
            </AppSelect>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Ponderação
              </span>
              <AppSelect
                value={params.weighting}
                onChange={(e) =>
                  update({ weighting: e.target.value as RegressionWeighting })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="none">OLS (sem pesos)</option>
                <option value="sigma_y">WLS (σ_y)</option>
                <option value="effective_xy">WLS Efetivo (σ_x + σ_y)</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Confiança
              </span>
              <AppSelect
                value={String(params.confidenceLevel)}
                onChange={(e) =>
                  update({
                    confidenceLevel: Number(e.target.value) as ConfidenceLevel,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="0.95">95%</option>
                <option value="0.9545">95,45% (k ≈ 2)</option>
                <option value="0.99">99%</option>
              </AppSelect>
            </label>
          </div>

          {/* Rótulos e unidades dos eixos */}
          <div className="grid grid-cols-2 gap-2 rounded-md border border-slate-200/70 bg-slate-50/50 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/40">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Rótulo X
              </span>
              <input
                type="text"
                value={params.xLabel}
                onChange={(e) => update({ xLabel: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Unidade X
              </span>
              <input
                type="text"
                value={params.xUnit}
                onChange={(e) => update({ xUnit: e.target.value })}
                placeholder="ex.: N"
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Rótulo Y
              </span>
              <input
                type="text"
                value={params.yLabel}
                onChange={(e) => update({ yLabel: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Unidade Y
              </span>
              <input
                type="text"
                value={params.yUnit}
                onChange={(e) => update({ yUnit: e.target.value })}
                placeholder="ex.: mV"
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
          </div>
        </div>
      )}

      {/* === MODO 2: BALANÇO ISO GUM (JCGM 100:2008) === */}
      {params.mode === 'gum_budget' && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <label className="col-span-2 block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Mensurando
              </span>
              <input
                type="text"
                value={params.measurandName}
                onChange={(e) => update({ measurandName: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Símbolo
              </span>
              <input
                type="text"
                value={params.measurandSymbol}
                onChange={(e) => update({ measurandSymbol: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Unidade
              </span>
              <input
                type="text"
                value={params.unit}
                onChange={(e) => update({ unit: e.target.value })}
                placeholder="ex.: mm"
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Confiança
              </span>
              <AppSelect
                value={String(params.confidenceLevel)}
                onChange={(e) =>
                  update({
                    confidenceLevel: Number(e.target.value) as ConfidenceLevel,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="0.95">95%</option>
                <option value="0.9545">95,45% (GUM)</option>
                <option value="0.99">99%</option>
              </AppSelect>
            </label>
          </div>

          {/* Leituras repetidas (Tipo A) */}
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Leituras repetidas — Tipo A ({params.readings.length} leituras)
            </span>
            <textarea
              rows={3}
              value={readingsDraft}
              onChange={(e) => {
                const raw = e.target.value;
                setReadingsDraft(raw);
                update({ readings: parseReadingsText(raw) });
              }}
              placeholder="Cole valores separados por vírgula, ponto e vírgula, espaço ou quebra de linha"
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            />
          </label>

          {params.readings.length === 0 && (
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Valor nominal (sem leituras Tipo A)
              </span>
              <input
                type="number"
                step="any"
                value={params.nominalValue ?? ''}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  update({
                    nominalValue:
                      e.target.value === '' || !Number.isFinite(v)
                        ? undefined
                        : v,
                  });
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
          )}

          {/* CRUD Fontes Tipo B */}
          <div className="space-y-2 rounded-md border border-slate-200/80 bg-slate-50/60 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/40">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Fontes Tipo B ({params.typeBSources.length})
              </span>
              <button
                type="button"
                onClick={handleAddTypeB}
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
              >
                <Plus className="h-3 w-3" />
                Fonte Tipo B
              </button>
            </div>

            {params.typeBSources.map((src, idx) => (
              <div
                key={src.id}
                className="space-y-1.5 rounded-md border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-[#111827]"
              >
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={src.name}
                    onChange={(e) =>
                      handleUpdateTypeB(idx, { name: e.target.value })
                    }
                    className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveTypeB(idx)}
                    title="Remover fonte"
                    className="cursor-pointer rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <AppSelect
                    value={src.distribution}
                    onChange={(e) =>
                      handleUpdateTypeB(idx, {
                        distribution: e.target.value as GumDistribution,
                      })
                    }
                    className="w-full rounded border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                  >
                    <option value="rectangular">Retangular (a/√3)</option>
                    <option value="triangular">Triangular (a/√6)</option>
                    <option value="normal">Normal (U/k)</option>
                    <option value="direct">Direta (u)</option>
                  </AppSelect>

                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={src.halfWidthOrU}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v)) {
                        handleUpdateTypeB(idx, { halfWidthOrU: v });
                      }
                    }}
                    title="Semi-amplitude a, U ou u"
                    className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                  />
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  {src.distribution === 'normal' ? (
                    <label className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                      <span>k:</span>
                      <input
                        type="number"
                        step="0.1"
                        min="0.1"
                        value={src.divisorK ?? 2}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          if (Number.isFinite(v) && v > 0) {
                            handleUpdateTypeB(idx, { divisorK: v });
                          }
                        }}
                        className="w-full rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                      />
                    </label>
                  ) : (
                    <div />
                  )}

                  <label className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                    <span>ν:</span>
                    <input
                      type="number"
                      step="1"
                      min="1"
                      placeholder="∞"
                      value={src.dof ?? ''}
                      onChange={(e) => {
                        const raw = e.target.value;
                        if (raw === '') {
                          handleUpdateTypeB(idx, { dof: null });
                        } else {
                          const v = Number(raw);
                          if (Number.isFinite(v) && v > 0) {
                            handleUpdateTypeB(idx, { dof: v });
                          }
                        }
                      }}
                      className="w-full rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                    />
                  </label>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* === MODO 3: PROPAGAÇÃO ANALÍTICA (ISO GUM) === */}
      {params.mode === 'propagation' && (
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Tipo de modelo
            </span>
            <AppSelect
              value={params.formulaType}
              onChange={(e) => {
                const nextType = e.target.value as PropagationFormulaType;
                update({
                  formulaType: nextType,
                  constantK: nextType === 'linear_sum' ? 0 : 1,
                });
              }}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            >
              <option value="power_product">
                Produto / Quociente / Potência (K · Π Xᵢ^pᵢ)
              </option>
              <option value="linear_sum">
                Combinação Linear (c₀ + Σ aᵢ·Xᵢ)
              </option>
            </AppSelect>
          </label>

          <div className="grid grid-cols-3 gap-2">
            <label className="col-span-2 block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Saída
              </span>
              <input
                type="text"
                value={params.outputName}
                onChange={(e) => update({ outputName: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Símbolo
              </span>
              <input
                type="text"
                value={params.outputSymbol}
                onChange={(e) => update({ outputSymbol: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Unidade
              </span>
              <input
                type="text"
                value={params.outputUnit}
                onChange={(e) => update({ outputUnit: e.target.value })}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                {params.formulaType === 'power_product' ? 'Fator K' : 'Termo c₀'}
              </span>
              <input
                type="number"
                step="any"
                value={params.constantK}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) update({ constantK: v });
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Confiança
              </span>
              <AppSelect
                value={String(params.confidenceLevel)}
                onChange={(e) =>
                  update({
                    confidenceLevel: Number(e.target.value) as ConfidenceLevel,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-1.5 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="0.95">95%</option>
                <option value="0.9545">95,45%</option>
                <option value="0.99">99%</option>
              </AppSelect>
            </label>
          </div>

          {/* CRUD Variáveis de Entrada */}
          <div className="space-y-2 rounded-md border border-slate-200/80 bg-slate-50/60 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/40">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Variáveis ({params.variables.length})
              </span>
              <button
                type="button"
                onClick={handleAddVariable}
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 hover:bg-blue-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300"
              >
                <Plus className="h-3 w-3" />
                Variável
              </button>
            </div>

            {params.variables.map((v, idx) => (
              <div
                key={v.id}
                className="space-y-1.5 rounded-md border border-slate-200 bg-white p-2 dark:border-slate-700 dark:bg-[#111827]"
              >
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={v.symbol}
                    onChange={(e) =>
                      handleUpdateVariable(idx, { symbol: e.target.value })
                    }
                    placeholder="x"
                    className="w-12 rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                  />
                  <input
                    type="text"
                    value={v.name}
                    onChange={(e) =>
                      handleUpdateVariable(idx, { name: e.target.value })
                    }
                    placeholder="Nome"
                    className="min-w-0 flex-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => handleRemoveVariable(idx)}
                    title="Remover variável"
                    className="cursor-pointer rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <label className="block">
                    <span className="block text-[10px] text-slate-500">Valor</span>
                    <input
                      type="number"
                      step="any"
                      value={v.value}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          handleUpdateVariable(idx, { value: val });
                        }
                      }}
                      className="w-full rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[10px] text-slate-500">u_i</span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      value={v.standardUncertainty}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          handleUpdateVariable(idx, {
                            standardUncertainty: val,
                          });
                        }
                      }}
                      className="w-full rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-[10px] text-slate-500">
                      {params.formulaType === 'power_product'
                        ? 'Expoente pᵢ'
                        : 'Coef. aᵢ'}
                    </span>
                    <input
                      type="number"
                      step="any"
                      value={v.coefficientOrPower}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        if (Number.isFinite(val)) {
                          handleUpdateVariable(idx, {
                            coefficientOrPower: val,
                          });
                        }
                      }}
                      className="w-full rounded border border-slate-300 bg-white px-1.5 py-0.5 text-xs tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={v.unit ?? ''}
                    placeholder="Unidade (ex.: cm)"
                    onChange={(e) =>
                      handleUpdateVariable(idx, { unit: e.target.value })
                    }
                    className="w-full rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                  />
                  <input
                    type="number"
                    step="1"
                    min="1"
                    placeholder="ν (∞)"
                    value={v.dof ?? ''}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === '') {
                        handleUpdateVariable(idx, { dof: null });
                      } else {
                        const val = Number(raw);
                        if (Number.isFinite(val) && val > 0) {
                          handleUpdateVariable(idx, { dof: val });
                        }
                      }
                    }}
                    className="w-full rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[11px] tabular-nums text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
