import type { ParsedTable } from '../../core/types/index.ts';
import type {
  ElectrochemDecimalOverride,
  ElectrochemDelimiterOverride,
} from '../../hooks/useElectrochemWorkspace.ts';
import {
  ELECTROCHEM_SAMPLE_PRESETS,
  type ElectrochemCurrentUnit,
  type ElectrochemMode,
  type ElectrochemPotentialUnit,
  type ElectrochemSamplePreset,
  type ImpedanceUnit,
  type ReferenceElectrode,
  type ResolvedElectrochemParams,
  type ZImSignConvention,
} from '../../modules/electrochem/index.ts';
import { AppSelect } from '../ui/index.ts';

export interface ElectrochemParamsPanelProps {
  params: ResolvedElectrochemParams;
  onChangeParams: (next: ResolvedElectrochemParams) => void;
  onSelectPreset?: (preset: ElectrochemSamplePreset) => void;
  parsedTable?: ParsedTable | null;
  hasRawText?: boolean;
  xColIndex?: number;
  yColIndex?: number;
  zColIndex?: number;
  onChangeColumns?: (nextX: number, nextY: number, nextZ?: number) => void;
  delimiterOverride?: ElectrochemDelimiterOverride;
  decimalOverride?: ElectrochemDecimalOverride;
  onChangeParseOverrides?: (
    delimiter: ElectrochemDelimiterOverride,
    decimal: ElectrochemDecimalOverride,
  ) => void;
  eisView?: 'nyquist' | 'bode';
  onChangeEisView?: (next: 'nyquist' | 'bode') => void;
}

const MODE_OPTIONS: ReadonlyArray<{ id: ElectrochemMode; label: string }> = [
  { id: 'tafel', label: 'Tafel (ASTM G102)' },
  { id: 'pitting', label: 'Passivação & Pite (ASTM G61)' },
  { id: 'eis_randles', label: 'EIS — Randles-CPE (Nyquist/Bode)' },
];

/**
 * Painel de parâmetros do módulo Corrosão & Eletroquímica (`electrochem`).
 * Utiliza exclusivamente `AppSelect`.
 */
export function ElectrochemParamsPanel({
  params,
  onChangeParams,
  onSelectPreset,
  parsedTable,
  hasRawText = false,
  xColIndex = 0,
  yColIndex = 1,
  zColIndex = 2,
  onChangeColumns,
  delimiterOverride = 'auto',
  decimalOverride = 'auto',
  onChangeParseOverrides,
  eisView = 'nyquist',
  onChangeEisView,
}: ElectrochemParamsPanelProps) {
  const update = (patch: Partial<ResolvedElectrochemParams>) => {
    onChangeParams({ ...params, ...patch });
  };

  const handleModeChange = (nextMode: ElectrochemMode) => {
    if (nextMode === params.mode) return;
    if (!parsedTable && onSelectPreset) {
      const preset = ELECTROCHEM_SAMPLE_PRESETS.find(
        (p) => p.mode === nextMode,
      );
      if (preset) {
        onSelectPreset(preset);
        return;
      }
    }
    update({ mode: nextMode });
  };

  const isEis = params.mode === 'eis_randles';

  return (
    <div className="space-y-3 rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Parâmetros · Corrosão & Eletroquímica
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
              const found = ELECTROCHEM_SAMPLE_PRESETS.find(
                (p) => p.id === e.target.value,
              );
              if (found) onSelectPreset(found);
            }}
            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
          >
            <option value="">Selecionar preset…</option>
            {ELECTROCHEM_SAMPLE_PRESETS.map((p) => (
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
          <div className={`grid gap-2 ${isEis ? 'grid-cols-1' : 'grid-cols-2'}`}>
            <label className="block">
              <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                {isEis ? 'Frequência (Hz)' : 'Coluna Potencial (E)'}
              </span>
              <AppSelect
                value={xColIndex}
                onChange={(e) =>
                  onChangeColumns(Number(e.target.value), yColIndex, zColIndex)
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
                {isEis ? "Z' (Real)" : 'Coluna Corrente (i)'}
              </span>
              <AppSelect
                value={yColIndex}
                onChange={(e) =>
                  onChangeColumns(xColIndex, Number(e.target.value), zColIndex)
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

            {isEis && parsedTable.columns.length >= 3 && (
              <label className="block">
                <span className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-300">
                  Z″ (Imag.)
                </span>
                <AppSelect
                  value={zColIndex}
                  onChange={(e) =>
                    onChangeColumns(xColIndex, yColIndex, Number(e.target.value))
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
            )}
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
                      e.target.value as ElectrochemDelimiterOverride,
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
                      e.target.value as ElectrochemDecimalOverride,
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

      {/* === CONTROLES COMPARTILHADOS: TAFEL & PITTING === */}
      {!isEis && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Potencial (E)
              </span>
              <AppSelect
                value={params.potentialUnit}
                onChange={(e) =>
                  update({
                    potentialUnit: e.target.value as ElectrochemPotentialUnit,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="V">V (Volts)</option>
                <option value="mV">mV (milivolts)</option>
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Corrente (i)
              </span>
              <AppSelect
                value={params.currentUnit}
                onChange={(e) =>
                  update({
                    currentUnit: e.target.value as ElectrochemCurrentUnit,
                  })
                }
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value="uA/cm2">µA/cm²</option>
                <option value="mA/cm2">mA/cm²</option>
                <option value="A/cm2">A/cm²</option>
              </AppSelect>
            </label>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Eletrodo de referência
            </span>
            <AppSelect
              value={params.referenceElectrode}
              onChange={(e) =>
                update({
                  referenceElectrode: e.target.value as ReferenceElectrode,
                })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            >
              <option value="Ag/AgCl">Ag/AgCl (KCl sat.)</option>
              <option value="SCE">SCE (Calomelano sat.)</option>
              <option value="SHE">SHE (Hidrogênio padrão)</option>
            </AppSelect>
          </label>
        </div>
      )}

      {/* === MODO 1: TAFEL === */}
      {params.mode === 'tafel' && (
        <div className="space-y-2.5">
          <div>
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Janela catódica rel. a E_corr (mV)
            </span>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="5"
                value={params.cathodicWindowOffsetMv[0]}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) {
                    update({
                      cathodicWindowOffsetMv: [v, params.cathodicWindowOffsetMv[1]],
                    });
                  }
                }}
                aria-label="Janela catódica mínimo em mV"
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
              <input
                type="number"
                step="5"
                value={params.cathodicWindowOffsetMv[1]}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) {
                    update({
                      cathodicWindowOffsetMv: [params.cathodicWindowOffsetMv[0], v],
                    });
                  }
                }}
                aria-label="Janela catódica máximo em mV"
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Janela anódica rel. a E_corr (mV)
            </span>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                step="5"
                value={params.anodicWindowOffsetMv[0]}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) {
                    update({
                      anodicWindowOffsetMv: [v, params.anodicWindowOffsetMv[1]],
                    });
                  }
                }}
                aria-label="Janela anódica mínimo em mV"
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
              <input
                type="number"
                step="5"
                value={params.anodicWindowOffsetMv[1]}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) {
                    update({
                      anodicWindowOffsetMv: [params.anodicWindowOffsetMv[0], v],
                    });
                  }
                }}
                aria-label="Janela anódica máximo em mV"
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                EW (g/eq)
              </span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={params.equivalentWeight}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v > 0) {
                    update({ equivalentWeight: v });
                  }
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                ρ (g/cm³)
              </span>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={params.densityGcm3}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v > 0) {
                    update({ densityGcm3: v });
                  }
                }}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              />
            </label>
          </div>
        </div>
      )}

      {/* === MODO 2: PASSIVAÇÃO & PITE === */}
      {params.mode === 'pitting' && (
        <div className="space-y-2.5">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Limiar de pite (µA/cm²)
            </span>
            <input
              type="number"
              step="5"
              min="1"
              value={params.pittingThresholdUaCm2}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (Number.isFinite(v) && v > 0) {
                  update({ pittingThresholdUaCm2: v });
                }
              }}
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            />
          </label>
        </div>
      )}

      {/* === MODO 3: EIS RANDLES-CPE === */}
      {params.mode === 'eis_randles' && (
        <div className="space-y-2.5">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Unidade de impedância
            </span>
            <AppSelect
              value={params.impedanceUnit}
              onChange={(e) =>
                update({ impedanceUnit: e.target.value as ImpedanceUnit })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            >
              <option value="Ohm*cm2">Ω·cm² (normalizada por área)</option>
              <option value="Ohm">Ω (absoluta)</option>
            </AppSelect>
          </label>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Convenção de sinal de Z″
            </span>
            <AppSelect
              value={params.zImSignConvention}
              onChange={(e) =>
                update({
                  zImSignConvention: e.target.value as ZImSignConvention,
                })
              }
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            >
              <option value="standard">Padrão (Z″ &lt; 0 capacitivo)</option>
              <option value="inverted">Invertida (−Z″ &gt; 0)</option>
            </AppSelect>
          </label>

          <label className="flex cursor-pointer items-start gap-2 rounded-md border border-slate-200/80 bg-slate-50/70 px-2.5 py-2 text-xs text-slate-700 dark:border-slate-800 dark:bg-[#1A2234]/40 dark:text-slate-300">
            <input
              type="checkbox"
              checked={params.useCpe}
              onChange={(e) => update({ useCpe: e.target.checked })}
              className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              Usar CPE (n livre; desmarcado fixa capacitor ideal n = 1)
            </span>
          </label>

          {onChangeEisView && (
            <div>
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Visualização do gráfico EIS
              </span>
              <div className="grid grid-cols-2 gap-1 rounded-md border border-slate-200 bg-slate-100/80 p-1 dark:border-slate-700 dark:bg-[#1A2234]">
                {(
                  [
                    { id: 'nyquist', label: 'Nyquist' },
                    { id: 'bode', label: 'Bode (|Z| e Fase)' },
                  ] as const
                ).map((v) => {
                  const active = eisView === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => onChangeEisView(v.id)}
                      className={`cursor-pointer rounded px-2 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-white text-blue-700 shadow-xs dark:bg-[#111827] dark:text-sky-300'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                      }`}
                    >
                      {v.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
