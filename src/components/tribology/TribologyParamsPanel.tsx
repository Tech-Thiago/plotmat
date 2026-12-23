import type { ParsedTable } from '../../core/types/index.ts';
import type {
  TribologyDecimalOverride,
  TribologyDelimiterOverride,
} from '../../hooks/useTribologyWorkspace.ts';
import type {
  ResolvedTribologyParams,
  SteadyStateMode,
  TaylorXColumnType,
  TribologyMode,
  TribologyXAxisType,
  TribologyYInputType,
  WearCalcMethod,
} from '../../modules/tribology/index.ts';
import { AppSelect } from '../ui/index.ts';

export interface TribologyParamsPanelProps {
  params: ResolvedTribologyParams;
  onChangeParams: (next: ResolvedTribologyParams) => void;
  parsedTable?: ParsedTable | null;
  hasRawText?: boolean;
  xColIndex?: number;
  yColIndex?: number;
  onChangeColumns?: (nextX: number, nextY: number) => void;
  delimiterOverride?: TribologyDelimiterOverride;
  decimalOverride?: TribologyDecimalOverride;
  onChangeParseOverrides?: (
    delimiter: TribologyDelimiterOverride,
    decimal: TribologyDecimalOverride,
  ) => void;
}

const MODE_OPTIONS: ReadonlyArray<{ id: TribologyMode; label: string }> = [
  { id: 'friction_wear', label: 'Atrito & Desgaste' },
  { id: 'taylor_life', label: 'Taylor (Vida)' },
  { id: 'flank_wear', label: 'Desgaste de Flanco V_B' },
];

/**
 * Painel de parâmetros de Tribologia & Usinagem (ASTM G99 & ISO 3685).
 * Todos os seletores utilizam `AppSelect`.
 */
export function TribologyParamsPanel({
  params,
  onChangeParams,
  parsedTable,
  hasRawText = false,
  xColIndex = 0,
  yColIndex = 1,
  onChangeColumns,
  delimiterOverride = 'auto',
  decimalOverride = 'auto',
  onChangeParseOverrides,
}: TribologyParamsPanelProps) {
  const update = (patch: Partial<ResolvedTribologyParams>) => {
    onChangeParams({ ...params, ...patch });
  };

  return (
    <div className="space-y-3 rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Parâmetros · ASTM G99 & ISO 3685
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
                onClick={() => update({ mode: opt.id })}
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

      {/* Mapeamento de colunas e sobrescrita de parser (apenas arquivos importados) */}
      {parsedTable && parsedTable.columns.length >= 2 && onChangeColumns && (
        <div className="space-y-2 rounded-md border border-slate-200/70 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/40">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Colunas & Leitura do Arquivo
          </div>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Coluna X
            </span>
            <AppSelect
              value={xColIndex}
              onChange={(e) => onChangeColumns(Number(e.target.value), yColIndex)}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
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
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Coluna Y
            </span>
            <AppSelect
              value={yColIndex}
              onChange={(e) => onChangeColumns(xColIndex, Number(e.target.value))}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            >
              {parsedTable.columns.map((c) => (
                <option key={c.index} value={c.index}>
                  {c.name}
                  {c.unit ? ` (${c.unit})` : ''}
                </option>
              ))}
            </AppSelect>
          </label>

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
                      e.target.value as TribologyDelimiterOverride,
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
                      e.target.value as TribologyDecimalOverride,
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

      {/* === Controles para friction_wear (ASTM G99) === */}
      {params.mode === 'friction_wear' && (
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Grandeza do eixo X
            </span>
            <AppSelect
              value={params.xAxisType}
              onChange={(e) =>
                update({ xAxisType: e.target.value as TribologyXAxisType })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            >
              <option value="distance_m">Distância de deslizamento (m)</option>
              <option value="time_s">Tempo de ensaio (s)</option>
            </AppSelect>
          </label>

          {params.xAxisType === 'time_s' && (
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Velocidade de deslizamento v (m/s)
              </span>
              <input
                type="number"
                step="0.01"
                min="0.001"
                value={params.slidingSpeedMs}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) update({ slidingSpeedMs: v });
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
          )}

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Entrada do eixo Y
              </span>
              <AppSelect
                value={params.yInputType}
                onChange={(e) =>
                  update({ yInputType: e.target.value as TribologyYInputType })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="cof">COF (μ)</option>
                <option value="friction_force_N">Força F_t (N)</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Carga normal F_N (N)
              </span>
              <input
                type="number"
                step="0.5"
                min="0"
                value={params.normalLoadN}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) update({ normalLoadN: v });
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Regime estacionário
              </span>
              <AppSelect
                value={params.steadyStateMode}
                onChange={(e) =>
                  update({
                    steadyStateMode: e.target.value as SteadyStateMode,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="auto">Automático</option>
                <option value="manual">Manual</option>
              </AppSelect>
            </label>

            {params.steadyStateMode === 'manual' && (
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                  Início ({params.xAxisType === 'time_s' ? 's' : 'm'})
                </span>
                <input
                  type="number"
                  step="10"
                  min="0"
                  value={params.steadyStateStart ?? ''}
                  placeholder="ex.: 180"
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === '') {
                      update({ steadyStateStart: undefined });
                    } else {
                      const v = Number(raw);
                      if (Number.isFinite(v)) update({ steadyStateStart: v });
                    }
                  }}
                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                />
              </label>
            )}
          </div>

          {/* Método de desgaste */}
          <div className="space-y-2 rounded-md border border-slate-200/80 bg-slate-50/60 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/40">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Método de desgaste (Archard)
              </span>
              <AppSelect
                value={params.wearCalcMethod}
                onChange={(e) =>
                  update({
                    wearCalcMethod: e.target.value as WearCalcMethod,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="none">Nenhum (somente atrito)</option>
                <option value="mass_loss">Perda de massa (Δm / ρ)</option>
                <option value="ball_scar">Calota esférica (ASTM G99)</option>
                <option value="volume_direct">Volume direto (mm³)</option>
              </AppSelect>
            </label>

            {params.wearCalcMethod === 'mass_loss' && (
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Δm (mg)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={params.massLossMg ?? ''}
                    placeholder="15.7"
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      update({
                        massLossMg:
                          e.target.value === '' || !Number.isFinite(v)
                            ? undefined
                            : v,
                      });
                    }}
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    ρ (g/cm³)
                  </span>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={params.densityGCm3 ?? ''}
                    placeholder="7.85"
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      update({
                        densityGCm3:
                          e.target.value === '' || !Number.isFinite(v)
                            ? undefined
                            : v,
                      });
                    }}
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                  />
                </label>
              </div>
            )}

            {params.wearCalcMethod === 'ball_scar' && (
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Raio da esfera R (mm)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={params.ballRadiusMm ?? ''}
                    placeholder="3.0"
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      update({
                        ballRadiusMm:
                          e.target.value === '' || !Number.isFinite(v)
                            ? undefined
                            : v,
                      });
                    }}
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                  />
                </label>

                <label className="block">
                  <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    Diâmetro calota d (mm)
                  </span>
                  <input
                    type="number"
                    step="0.05"
                    min="0.01"
                    value={params.scarDiameterMm ?? ''}
                    placeholder="1.2"
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      update({
                        scarDiameterMm:
                          e.target.value === '' || !Number.isFinite(v)
                            ? undefined
                            : v,
                      });
                    }}
                    className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                  />
                </label>
              </div>
            )}

            {params.wearCalcMethod === 'volume_direct' && (
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Volume desgastado V (mm³)
                </span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={params.wearVolumeMm3 ?? ''}
                  placeholder="2.00"
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    update({
                      wearVolumeMm3:
                        e.target.value === '' || !Number.isFinite(v)
                          ? undefined
                          : v,
                    });
                  }}
                  className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
                />
              </label>
            )}
          </div>
        </div>
      )}

      {/* === Controles para taylor_life (ISO 3685) === */}
      {params.mode === 'taylor_life' && (
        <div className="space-y-3">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Significado da coluna X
            </span>
            <AppSelect
              value={params.xColumnType}
              onChange={(e) =>
                update({ xColumnType: e.target.value as TaylorXColumnType })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            >
              <option value="speed_m_min">
                Velocidade V_c (m/min) · Y = Vida T (min)
              </option>
              <option value="life_min">
                Vida T (min) · Y = Velocidade V_c (m/min)
              </option>
            </AppSelect>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Vida-alvo de referência T_alvo (min)
            </span>
            <input
              type="number"
              step="5"
              min="1"
              value={params.targetLifeMin}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0) update({ targetLifeMin: v });
              }}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            />
          </label>
        </div>
      )}

      {/* === Controles para flank_wear (ISO 3685) === */}
      {params.mode === 'flank_wear' && (
        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Critério V_B,crit (mm)
            </span>
            <input
              type="number"
              step="0.05"
              min="0.05"
              value={params.vbCriterionMm}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0) update({ vbCriterionMm: v });
              }}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            />
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              V_c opcional (m/min)
            </span>
            <input
              type="number"
              step="5"
              min="1"
              value={params.cuttingSpeedMMin ?? ''}
              placeholder="ex.: 180"
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === '') {
                  update({ cuttingSpeedMMin: undefined });
                } else {
                  const v = Number(raw);
                  if (Number.isFinite(v) && v > 0) {
                    update({ cuttingSpeedMMin: v });
                  }
                }
              }}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            />
          </label>
        </div>
      )}
    </div>
  );
}
