import {
  ASTM_D1200_FORD_CUPS,
  type ConcreteFordCupOrifice,
  type FordCupOrifice,
  type ResolvedViscometryParams,
  type ViscometryInputType,
  type ViscometryTempUnit,
} from '../../modules/viscometry/index.ts';
import type { ParsedTable } from '../../core/types/index.ts';
import { AppSelect } from '../ui/index.ts';

export interface ViscometryParamsPanelProps {
  params: ResolvedViscometryParams;
  onChangeParams: (next: ResolvedViscometryParams) => void;
  hasPinnedColumn: boolean;
  pinnedCount: number;
  totalRows: number;
  /** Presente apenas em CSVs tabulares simples para permitir remapear colunas X/Y. */
  parsedTable?: ParsedTable | null;
  xColIndex?: number;
  yColIndex?: number;
  onChangeColumns?: (nextX: number, nextY: number) => void;
}

const ORIFICE_KEYS: readonly ConcreteFordCupOrifice[] = ['1', '2', '3', '4', '5'];

/**
 * Painel de parâmetros de Viscosimetria / Copo Ford (ASTM D1200) & Arrhenius.
 * Todos os seletores utilizam `AppSelect`.
 */
export function ViscometryParamsPanel({
  params,
  onChangeParams,
  hasPinnedColumn,
  pinnedCount,
  totalRows,
  parsedTable,
  xColIndex = 0,
  yColIndex = 1,
  onChangeColumns,
}: ViscometryParamsPanelProps) {
  const update = (patch: Partial<ResolvedViscometryParams>) => {
    onChangeParams({ ...params, ...patch });
  };

  return (
    <div className="space-y-3 rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          Parâmetros · ASTM D1200 & Arrhenius
        </h3>
      </div>

      {/* Mapeamento de colunas (apenas para CSV tabular simples) */}
      {parsedTable && parsedTable.columns.length >= 2 && onChangeColumns && (
        <div className="grid grid-cols-1 gap-2 rounded-md border border-slate-200/70 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-[#1A2234]/40">
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Mapeamento de Colunas (CSV Simples)
          </div>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Eixo X (Temperatura)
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
              Eixo Y (Viscosidade / Tempo)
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
        </div>
      )}

      {/* Tipo de grandeza de entrada */}
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
          Grandeza principal de entrada
        </span>
        <AppSelect
          value={params.inputType}
          onChange={(e) =>
            update({ inputType: e.target.value as ViscometryInputType })
          }
          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
        >
          <option value="dynamic_cP">Viscosidade Dinâmica (cP / mPa·s)</option>
          <option value="dynamic_Pas">Viscosidade Dinâmica (Pa·s)</option>
          <option value="kinematic_cSt">Viscosidade Cinemática (cSt)</option>
          <option value="efflux_time_s">Tempo de Escoamento (s)</option>
        </AppSelect>
      </label>

      {/* Orifício Copo Ford (ASTM D1200) */}
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
          Orifício do Copo Ford (ASTM D1200)
        </span>
        <AppSelect
          value={params.fordCupOrifice}
          onChange={(e) =>
            update({ fordCupOrifice: e.target.value as FordCupOrifice })
          }
          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
        >
          {ORIFICE_KEYS.map((key) => {
            const spec = ASTM_D1200_FORD_CUPS[key];
            return (
              <option key={key} value={key}>
                {spec.label} ({spec.minTimeS}–{spec.maxTimeS} s · Ø{' '}
                {spec.orificeDiameterMm.toFixed(2).replace('.', ',')} mm)
              </option>
            );
          })}
          <option value="none">Nenhum / Outro viscosímetro</option>
        </AppSelect>
      </label>

      {/* Unidade de temperatura */}
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
          Unidade de temperatura
        </span>
        <AppSelect
          value={params.tempUnit}
          onChange={(e) =>
            update({ tempUnit: e.target.value as ViscometryTempUnit })
          }
          className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
        >
          <option value="C">Graus Celsius (°C)</option>
          <option value="K">Kelvin (K)</option>
        </AppSelect>
      </label>

      {/* Densidade padrão e T_ref */}
      <div className="grid grid-cols-2 gap-2">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            Densidade ρ (g/cm³)
          </span>
          <input
            type="number"
            step="0.001"
            min="0.1"
            max="25"
            value={params.defaultDensityGCm3}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v) && v > 0) {
                update({ defaultDensityGCm3: v });
              }
            }}
            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
            T ref Arrhenius (°C)
          </span>
          <input
            type="number"
            step="0.5"
            value={params.referenceTempC}
            onChange={(e) => {
              const v = Number(e.target.value);
              if (Number.isFinite(v)) {
                update({ referenceTempC: v });
              }
            }}
            className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
          />
        </label>
      </div>

      {/* Filtro de medições fixadas (quando presente no CSV do app) */}
      {hasPinnedColumn && (
        <label className="flex cursor-pointer items-start gap-2 rounded-md border border-slate-200/80 bg-slate-50/80 p-2.5 text-xs dark:border-slate-800 dark:bg-[#1A2234]/50">
          <input
            type="checkbox"
            checked={params.onlyPinned}
            onChange={(e) => update({ onlyPinned: e.target.checked })}
            className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          <span className="leading-snug text-slate-700 dark:text-slate-200">
            <span className="font-medium">
              Considerar apenas medições fixadas (Fixado = Sim)
            </span>
            <span className="mt-0.5 block text-[11px] text-slate-500 dark:text-slate-400">
              {pinnedCount} de {totalRows} fixadas neste ensaio
            </span>
          </span>
        </label>
      )}
    </div>
  );
}
