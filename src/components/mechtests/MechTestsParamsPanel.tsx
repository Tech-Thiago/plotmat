import { useEffect, useState } from 'react';
import type { ParsedTable } from '../../core/types/index.ts';
import type {
  MechTestsDecimalOverride,
  MechTestsDelimiterOverride,
} from '../../hooks/useMechTestsWorkspace.ts';
import {
  MECHTESTS_SAMPLE_PRESETS,
  type CharpyEnergyUnit,
  type CharpyTempUnit,
  type FatigueConfidenceLevel,
  type FatigueStressType,
  type FatigueStressUnit,
  type HardnessDistanceUnit,
  type HardnessScale,
  type MechTestsMode,
  type MechTestsSamplePreset,
  type ResolvedMechTestsParams,
} from '../../modules/mechtests/index.ts';
import { AppSelect } from '../ui/index.ts';

export interface MechTestsParamsPanelProps {
  params: ResolvedMechTestsParams;
  onChangeParams: (next: ResolvedMechTestsParams) => void;
  onSelectPreset?: (preset: MechTestsSamplePreset) => void;
  parsedTable?: ParsedTable | null;
  hasRawText?: boolean;
  xColIndex?: number;
  yColIndex?: number;
  runoutColIndex?: number | null;
  onChangeColumns?: (
    nextX: number,
    nextY: number,
    nextRunout: number | null,
  ) => void;
  delimiterOverride?: MechTestsDelimiterOverride;
  decimalOverride?: MechTestsDecimalOverride;
  onChangeParseOverrides?: (
    delimiter: MechTestsDelimiterOverride,
    decimal: MechTestsDecimalOverride,
  ) => void;
  fatigueYScale?: 'linear' | 'log';
  onChangeFatigueYScale?: (next: 'linear' | 'log') => void;
}

const MODE_OPTIONS: ReadonlyArray<{ id: MechTestsMode; label: string }> = [
  { id: 'fatigue_sn', label: 'Fadiga S–N (ASTM E739)' },
  { id: 'charpy_dbtt', label: 'Impacto Charpy (ASTM E23)' },
  { id: 'hardness_profile', label: 'Perfil de Dureza (ISO 2639)' },
];

function parseCriteriaText(raw: string): number[] {
  return raw
    .split(/[;,\s]+/)
    .map((tok) => Number(tok.trim().replace(',', '.')))
    .filter((v) => Number.isFinite(v) && v > 0);
}

/**
 * Painel de parâmetros do módulo Ensaios Mecânicos Complementares (`mechtests`).
 * Utiliza exclusivamente `AppSelect`.
 */
export function MechTestsParamsPanel({
  params,
  onChangeParams,
  onSelectPreset,
  parsedTable,
  hasRawText = false,
  xColIndex = 0,
  yColIndex = 1,
  runoutColIndex = null,
  onChangeColumns,
  delimiterOverride = 'auto',
  decimalOverride = 'auto',
  onChangeParseOverrides,
  fatigueYScale = 'linear',
  onChangeFatigueYScale,
}: MechTestsParamsPanelProps) {
  const [criteriaDraft, setCriteriaDraft] = useState(() =>
    params.energyCriteria.join(', '),
  );

  useEffect(() => {
    const parsed = parseCriteriaText(criteriaDraft);
    const same =
      parsed.length === params.energyCriteria.length &&
      parsed.every((v, i) => Math.abs(v - params.energyCriteria[i]) < 1e-9);
    if (!same) {
      setCriteriaDraft(params.energyCriteria.join(', '));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.energyCriteria]);

  const update = (patch: Partial<ResolvedMechTestsParams>) => {
    onChangeParams({ ...params, ...patch });
  };

  const handleModeChange = (nextMode: MechTestsMode) => {
    if (nextMode === params.mode) return;
    // Se não há arquivo tabular carregado, carrega o preset calibrado do modo selecionado
    if (!parsedTable && onSelectPreset) {
      const preset = MECHTESTS_SAMPLE_PRESETS.find((p) => p.mode === nextMode);
      if (preset) {
        onSelectPreset(preset);
        return;
      }
    }
    update({ mode: nextMode });
  };

  const xColLabel =
    params.mode === 'fatigue_sn'
      ? 'Coluna Tensão (S)'
      : params.mode === 'charpy_dbtt'
        ? 'Coluna Temperatura (T)'
        : 'Coluna Distância (x)';

  const yColLabel =
    params.mode === 'fatigue_sn'
      ? 'Coluna Ciclos (N)'
      : params.mode === 'charpy_dbtt'
        ? 'Coluna Energia (E)'
        : 'Coluna Dureza (H)';

  return (
    <div className="space-y-3 rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Parâmetros · Ensaios Mecânicos
        </h3>
      </div>

      {/* Seletor de modo */}
      <div>
        <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
          Ensaio / Modo de análise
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
              const found = MECHTESTS_SAMPLE_PRESETS.find(
                (p) => p.id === e.target.value,
              );
              if (found) onSelectPreset(found);
            }}
            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
          >
            <option value="">Selecionar preset…</option>
            {MECHTESTS_SAMPLE_PRESETS.map((p) => (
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
                  onChangeColumns(
                    Number(e.target.value),
                    yColIndex,
                    runoutColIndex,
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
                {yColLabel}
              </span>
              <AppSelect
                value={yColIndex}
                onChange={(e) =>
                  onChangeColumns(
                    xColIndex,
                    Number(e.target.value),
                    runoutColIndex,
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

          {params.mode === 'fatigue_sn' && (
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                Coluna Run-out (opcional, 0/1 ou Sim/Não)
              </span>
              <AppSelect
                value={runoutColIndex === null ? '' : String(runoutColIndex)}
                onChange={(e) =>
                  onChangeColumns(
                    xColIndex,
                    yColIndex,
                    e.target.value === '' ? null : Number(e.target.value),
                  )
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="">Automático (limiar de ciclos)</option>
                {parsedTable.columns.map((c) => (
                  <option key={c.index} value={c.index}>
                    {c.name}
                  </option>
                ))}
              </AppSelect>
            </label>
          )}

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
                      e.target.value as MechTestsDelimiterOverride,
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
                      e.target.value as MechTestsDecimalOverride,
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

      {/* === MODO 1: FADIGA S-N === */}
      {params.mode === 'fatigue_sn' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unidade de tensão
              </span>
              <AppSelect
                value={params.stressUnit}
                onChange={(e) =>
                  update({ stressUnit: e.target.value as FatigueStressUnit })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="MPa">MPa</option>
                <option value="GPa">GPa</option>
                <option value="ksi">ksi</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Tipo de tensão
              </span>
              <AppSelect
                value={params.stressType}
                onChange={(e) =>
                  update({ stressType: e.target.value as FatigueStressType })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="Sa">Amplitude (Sₐ)</option>
                <option value="Smax">Máxima (S_max)</option>
                <option value="DeltaS">Faixa (ΔS)</option>
              </AppSelect>
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Razão R (S_min/S_max)
              </span>
              <input
                type="number"
                step="0.1"
                value={params.stressRatioR}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) update({ stressRatioR: v });
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Confiança (banda)
              </span>
              <AppSelect
                value={String(params.confidenceLevel)}
                onChange={(e) =>
                  update({
                    confidenceLevel: Number(
                      e.target.value,
                    ) as FatigueConfidenceLevel,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="0.95">95%</option>
                <option value="0.99">99%</option>
              </AppSelect>
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Limiar automático de run-out (ciclos; vazio = desativado)
            </span>
            <input
              type="number"
              step="any"
              min="0"
              placeholder="ex.: 10000000"
              value={params.runoutThreshold ?? ''}
              onChange={(e) => {
                const raw = e.target.value.trim();
                if (raw === '') {
                  update({ runoutThreshold: null });
                } else {
                  const v = Number(raw);
                  if (Number.isFinite(v) && v > 0) {
                    update({ runoutThreshold: v });
                  }
                }
              }}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            />
          </label>

          {onChangeFatigueYScale && (
            <div>
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Escala do eixo Y (Tensão S)
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-md border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-700 dark:bg-[#1A2234]">
                {(['linear', 'log'] as const).map((sc) => {
                  const active = fatigueYScale === sc;
                  return (
                    <button
                      key={sc}
                      type="button"
                      onClick={() => onChangeFatigueYScale(sc)}
                      className={`cursor-pointer rounded px-2 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      {sc === 'linear' ? 'Linear' : 'Logarítmica'}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* === MODO 2: CHARPY DBTT === */}
      {params.mode === 'charpy_dbtt' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Temperatura
              </span>
              <AppSelect
                value={params.tempUnit}
                onChange={(e) =>
                  update({ tempUnit: e.target.value as CharpyTempUnit })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="C">°C (Celsius)</option>
                <option value="K">K (Kelvin)</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Energia absorvida
              </span>
              <AppSelect
                value={params.energyUnit}
                onChange={(e) =>
                  update({ energyUnit: e.target.value as CharpyEnergyUnit })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="J">J (Joules)</option>
                <option value="ft_lbf">ft·lbf</option>
              </AppSelect>
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Critérios de energia (J, separados por vírgula)
            </span>
            <input
              type="text"
              value={criteriaDraft}
              onChange={(e) => {
                const raw = e.target.value;
                setCriteriaDraft(raw);
                const parsed = parseCriteriaText(raw);
                if (parsed.length > 0) {
                  update({ energyCriteria: parsed });
                }
              }}
              placeholder="ex.: 27, 41"
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            />
          </label>
        </div>
      )}

      {/* === MODO 3: PERFIL DE DUREZA === */}
      {params.mode === 'hardness_profile' && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Escala de dureza
              </span>
              <AppSelect
                value={params.scale}
                onChange={(e) => {
                  const nextScale = e.target.value as HardnessScale;
                  const patch: Partial<ResolvedMechTestsParams> = {
                    scale: nextScale,
                  };
                  if (
                    (params.scale === 'HV' && params.thresholdHardness === 550) ||
                    (params.scale === 'HRC' && params.thresholdHardness === 50)
                  ) {
                    patch.thresholdHardness = nextScale === 'HRC' ? 50 : 550;
                  }
                  if (nextScale === 'HRA') {
                    patch.convertSteelE140 = false;
                  }
                  update(patch);
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="HV">Vickers (HV)</option>
                <option value="HRC">Rockwell C (HRC)</option>
                <option value="HBW">Brinell (HBW)</option>
                <option value="HRA">Rockwell A (HRA)</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Unidade de distância
              </span>
              <AppSelect
                value={params.distanceUnit}
                onChange={(e) =>
                  update({
                    distanceUnit: e.target.value as HardnessDistanceUnit,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="mm">mm</option>
                <option value="um">µm</option>
              </AppSelect>
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Dureza-limite de camada ({params.scale})
            </span>
            <input
              type="number"
              step="any"
              min="1"
              value={params.thresholdHardness}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0) {
                  update({ thresholdHardness: v });
                }
              }}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            />
          </label>

          <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-xs font-medium text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              disabled={params.scale === 'HRA'}
              checked={params.convertSteelE140 && params.scale !== 'HRA'}
              onChange={(e) => update({ convertSteelE140: e.target.checked })}
              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 disabled:opacity-40"
            />
            Conversão ASTM E140 (aços carbono/baixa liga)
          </label>
        </div>
      )}
    </div>
  );
}
