import type { ParsedTable } from '../../core/types/index.ts';
import type {
  ElectromagDecimalOverride,
  ElectromagDelimiterOverride,
} from '../../hooks/useElectromagWorkspace.ts';
import {
  ELECTROMAG_SAMPLE_PRESETS,
  type ArrheniusForm,
  type ArrheniusTempUnit,
  type ConductivityUnit,
  type ElectromagMode,
  type ElectromagSamplePreset,
  type HysteresisCurveType,
  type IvCurrentUnit,
  type IvModel,
  type IvVoltageUnit,
  type MagneticFieldUnit,
  type MagnetizationUnit,
  type ResolvedElectromagParams,
} from '../../modules/electromag/index.ts';
import { AppSelect } from '../ui/index.ts';

export interface ElectromagParamsPanelProps {
  params: ResolvedElectromagParams;
  onChangeParams: (next: ResolvedElectromagParams) => void;
  onSelectPreset?: (preset: ElectromagSamplePreset) => void;
  parsedTable?: ParsedTable | null;
  hasRawText?: boolean;
  xColIndex?: number;
  yColIndex?: number;
  onChangeColumns?: (nextX: number, nextY: number) => void;
  delimiterOverride?: ElectromagDelimiterOverride;
  decimalOverride?: ElectromagDecimalOverride;
  onChangeParseOverrides?: (
    delimiter: ElectromagDelimiterOverride,
    decimal: ElectromagDecimalOverride,
  ) => void;
  varistorScale?: 'loglog' | 'linear';
  onChangeVaristorScale?: (next: 'loglog' | 'linear') => void;
}

const MODE_OPTIONS: ReadonlyArray<{ id: ElectromagMode; label: string }> = [
  { id: 'iv_curve', label: 'Curva I–V (Ôhmico / Varistor)' },
  { id: 'arrhenius_cond', label: 'Condutividade (Arrhenius)' },
  { id: 'hysteresis_mh', label: 'Histerese Magnética (M–H / B–H)' },
];

/**
 * Painel de parâmetros do módulo Propriedades Elétricas & Magnéticas (`electromag`).
 * Utiliza exclusivamente `AppSelect`.
 */
export function ElectromagParamsPanel({
  params,
  onChangeParams,
  onSelectPreset,
  parsedTable,
  hasRawText = false,
  xColIndex = 0,
  yColIndex = 1,
  onChangeColumns,
  delimiterOverride = 'auto',
  decimalOverride = 'auto',
  onChangeParseOverrides,
  varistorScale = 'loglog',
  onChangeVaristorScale,
}: ElectromagParamsPanelProps) {
  const update = (patch: Partial<ResolvedElectromagParams>) => {
    onChangeParams({ ...params, ...patch });
  };

  const handleModeChange = (nextMode: ElectromagMode) => {
    if (nextMode === params.mode) return;
    if (!parsedTable && onSelectPreset) {
      const preset = ELECTROMAG_SAMPLE_PRESETS.find(
        (p) => p.params.mode === nextMode,
      );
      if (preset) {
        onSelectPreset(preset);
        return;
      }
    }
    update({ mode: nextMode });
  };

  const xColLabel =
    params.mode === 'iv_curve'
      ? 'Coluna Tensão (V)'
      : params.mode === 'arrhenius_cond'
        ? 'Coluna Temperatura (T)'
        : 'Coluna Campo (H)';

  const yColLabel =
    params.mode === 'iv_curve'
      ? 'Coluna Corrente (I)'
      : params.mode === 'arrhenius_cond'
        ? 'Coluna Condutividade (σ)'
        : params.curveType === 'BH'
          ? 'Coluna Indução (B)'
          : 'Coluna Magnetização (M)';

  return (
    <div className="space-y-3 rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Parâmetros · Elétricas & Magnéticas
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

      {/* Presets calibrados */}
      {onSelectPreset && (
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Carregar exemplo calibrado
          </span>
          <AppSelect
            value=""
            onChange={(e) => {
              const found = ELECTROMAG_SAMPLE_PRESETS.find(
                (p) => p.id === e.target.value,
              );
              if (found) onSelectPreset(found);
            }}
            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
          >
            <option value="">Selecionar preset…</option>
            {ELECTROMAG_SAMPLE_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </AppSelect>
        </label>
      )}

      {/* Mapeamento de colunas e leitura (quando arquivo importado) */}
      {parsedTable && parsedTable.columns.length >= 2 && onChangeColumns && (
        <div className="space-y-2 rounded-md border border-slate-200/70 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/40">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Colunas & Leitura do Arquivo
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                {xColLabel}
              </span>
              <AppSelect
                value={xColIndex}
                onChange={(e) =>
                  onChangeColumns(Number(e.target.value), yColIndex)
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
                {yColLabel}
              </span>
              <AppSelect
                value={yColIndex}
                onChange={(e) =>
                  onChangeColumns(xColIndex, Number(e.target.value))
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
                      e.target.value as ElectromagDelimiterOverride,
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
                      e.target.value as ElectromagDecimalOverride,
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

      {/* === MODO 1: CURVA I–V === */}
      {params.mode === 'iv_curve' && (
        <div className="space-y-2.5">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Modelo elétrico
            </span>
            <AppSelect
              value={params.ivModel}
              onChange={(e) => update({ ivModel: e.target.value as IvModel })}
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            >
              <option value="ohmic">Ôhmico (Lei de Ohm)</option>
              <option value="varistor">Varistor (I = K·V^α)</option>
            </AppSelect>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unidade de tensão
              </span>
              <AppSelect
                value={params.voltageUnit}
                onChange={(e) =>
                  update({ voltageUnit: e.target.value as IvVoltageUnit })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="V">V (Volts)</option>
                <option value="mV">mV (milivolts)</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unidade de corrente
              </span>
              <AppSelect
                value={params.currentUnit}
                onChange={(e) =>
                  update({ currentUnit: e.target.value as IvCurrentUnit })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="A">A (Amperes)</option>
                <option value="mA">mA (miliamperes)</option>
                <option value="uA">µA (microamperes)</option>
              </AppSelect>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Comprimento L (cm)
              </span>
              <input
                type="number"
                step="any"
                min="0"
                value={params.sampleLengthCm}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v >= 0) {
                    update({ sampleLengthCm: v });
                  }
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Área A (cm²)
              </span>
              <input
                type="number"
                step="any"
                min="0"
                value={params.sampleAreaCm2}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v >= 0) {
                    update({ sampleAreaCm2: v });
                  }
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
          </div>

          {params.ivModel === 'varistor' && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    I_min ajuste (mA)
                  </span>
                  <input
                    type="number"
                    step="any"
                    min="0.0001"
                    value={params.varistorMinCurrentMa}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v > 0) {
                        update({ varistorMinCurrentMa: v });
                      }
                    }}
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    I_ref ruptura (mA)
                  </span>
                  <input
                    type="number"
                    step="any"
                    min="0.0001"
                    value={params.referenceCurrentMa}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v > 0) {
                        update({ referenceCurrentMa: v });
                      }
                    }}
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                  />
                </label>
              </div>

              {onChangeVaristorScale && (
                <div>
                  <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                    Escala do gráfico (Varistor)
                  </span>
                  <div className="grid grid-cols-2 gap-1 rounded-md border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-700 dark:bg-[#1A2234]">
                    {(['loglog', 'linear'] as const).map((sc) => {
                      const active = varistorScale === sc;
                      return (
                        <button
                          key={sc}
                          type="button"
                          onClick={() => onChangeVaristorScale(sc)}
                          className={`cursor-pointer rounded px-2 py-1 text-xs font-medium transition-colors ${
                            active
                              ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                          }`}
                        >
                          {sc === 'loglog' ? 'Log–Log' : 'Linear'}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* === MODO 2: CONDUTIVIDADE ARRHENIUS === */}
      {params.mode === 'arrhenius_cond' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Temperatura
              </span>
              <AppSelect
                value={params.tempUnit}
                onChange={(e) =>
                  update({ tempUnit: e.target.value as ArrheniusTempUnit })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="C">°C (Celsius)</option>
                <option value="K">K (Kelvin)</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Condutividade (σ)
              </span>
              <AppSelect
                value={params.condUnit}
                onChange={(e) =>
                  update({ condUnit: e.target.value as ConductivityUnit })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="S/cm">S/cm</option>
                <option value="S/m">S/m</option>
                <option value="mS/cm">mS/cm</option>
              </AppSelect>
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Forma de Arrhenius
            </span>
            <AppSelect
              value={params.arrheniusForm}
              onChange={(e) =>
                update({ arrheniusForm: e.target.value as ArrheniusForm })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            >
              <option value="sigma_T">
                ln(σ·T) vs 1000/T — Iônico / Polaron
              </option>
              <option value="sigma">ln(σ) vs 1000/T — Semicondutor</option>
            </AppSelect>
          </label>
        </div>
      )}

      {/* === MODO 3: HISTERESE MAGNÉTICA === */}
      {params.mode === 'hysteresis_mh' && (
        <div className="space-y-2.5">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Tipo de curva
            </span>
            <AppSelect
              value={params.curveType}
              onChange={(e) =>
                update({ curveType: e.target.value as HysteresisCurveType })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            >
              <option value="MH">M–H (Magnetização vs. Campo)</option>
              <option value="BH">B–H (Indução vs. Campo)</option>
            </AppSelect>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unidade de campo (H)
              </span>
              <AppSelect
                value={params.fieldUnit}
                onChange={(e) =>
                  update({ fieldUnit: e.target.value as MagneticFieldUnit })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="Oe">Oe</option>
                <option value="kOe">kOe</option>
                <option value="A/m">A/m</option>
                <option value="kA/m">kA/m</option>
                <option value="T">T</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unidade ({params.curveType === 'BH' ? 'B' : 'M'})
              </span>
              <AppSelect
                value={params.magUnit}
                onChange={(e) =>
                  update({ magUnit: e.target.value as MagnetizationUnit })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="emu/g">emu/g</option>
                <option value="A·m²/kg">A·m²/kg</option>
                <option value="T">T</option>
                <option value="kA/m">kA/m</option>
              </AppSelect>
            </label>
          </div>
        </div>
      )}
    </div>
  );
}
