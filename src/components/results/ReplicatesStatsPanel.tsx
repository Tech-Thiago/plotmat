import { Check, Copy } from 'lucide-react';
import { buildLatexTable, buildTsvTable } from '../../core/export/index.ts';
import { computeDescriptiveStats } from '../../core/math/index.ts';
import { useCopyFeedback } from '../../hooks/useCopyFeedback.ts';
import type { SpecimenSession } from '../../hooks/useTensileWorkspace.ts';
import {
  buildIndividualSpecimensTableData,
  buildReplicatesTensileTableData,
} from '../../modules/tensile/index.ts';
import { formatDisplayNumber } from '../upload/localeNumber.ts';

export interface ReplicatesStatsPanelProps {
  specimens: readonly SpecimenSession[];
  activeSpecimenId: string | null;
  onSelectSpecimen: (id: string) => void;
  onToggleIncludeInStats: (id: string) => void;
}

function fmtOpt(value: number | null | undefined, decimals: number): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return formatDisplayNumber(value, decimals);
}

interface StatMetricRowDef {
  key: string;
  label: string;
  unit: string;
  decimals: number;
  values: (number | null)[];
}

/**
 * Painel comparativo de múltiplas curvas e estatística descritiva de réplicas
 * (Média ± DP amostral, CV%, Mínimo e Máximo), em conformidade com tema claro e escuro.
 */
export function ReplicatesStatsPanel({
  specimens,
  activeSpecimenId,
  onSelectSpecimen,
  onToggleIncludeInStats,
}: ReplicatesStatsPanelProps) {
  const { copiedKey, copyWithKey } = useCopyFeedback<
    'ind-tsv' | 'stat-tsv' | 'stat-latex'
  >(2000);
  const includedSpecimens = specimens.filter(
    (s) => s.includeInStats && s.result !== null,
  );

  const allOffset = includedSpecimens.every(
    (s) => s.result!.yieldMode === 'offset',
  );

  const metricRows: StatMetricRowDef[] = [
    {
      key: 'E',
      label: 'Módulo de Elasticidade (E)',
      unit: 'GPa',
      decimals: 2,
      values: includedSpecimens.map((s) => s.result!.youngsModulusGPa),
    },
    {
      key: 'sigma_y',
      label: allOffset ? 'Escoamento (σ₀,₂)' : 'Escoamento (σ_y)',
      unit: 'MPa',
      decimals: 2,
      values: includedSpecimens.map((s) => s.result!.yieldStrengthMPa),
    },
    {
      key: 'uts',
      label: 'Resistência à Tração (σ_UTS)',
      unit: 'MPa',
      decimals: 2,
      values: includedSpecimens.map((s) => s.result!.utsMPa),
    },
    {
      key: 'eps_u',
      label: 'Deformação Uniforme (ε_u)',
      unit: '%',
      decimals: 2,
      values: includedSpecimens.map((s) => s.result!.uniformStrain * 100),
    },
    {
      key: 'eps_f',
      label: 'Deformação na Ruptura (ε_f)',
      unit: '%',
      decimals: 2,
      values: includedSpecimens.map((s) => s.result!.fractureStrain * 100),
    },
    {
      key: 'u_r',
      label: 'Módulo de Resiliência (U_r)',
      unit: 'MJ/m³',
      decimals: 3,
      values: includedSpecimens.map((s) => s.result!.resilienceMJm3),
    },
    {
      key: 'u_t',
      label: 'Módulo de Tenacidade (U_T)',
      unit: 'MJ/m³',
      decimals: 2,
      values: includedSpecimens.map((s) => s.result!.toughnessMJm3),
    },
    {
      key: 'K',
      label: 'Coef. de Resistência (K)',
      unit: 'MPa',
      decimals: 1,
      values: includedSpecimens.map((s) => s.result!.hollomonFit?.kMPa ?? null),
    },
    {
      key: 'n',
      label: 'Expoente de Encruamento (n)',
      unit: 'adim.',
      decimals: 4,
      values: includedSpecimens.map((s) => s.result!.hollomonFit?.n ?? null),
    },
  ];

  const computedRows = metricRows.map((row) => ({
    ...row,
    stats: computeDescriptiveStats(row.values),
  }));

  const hasInsufficientForStd = computedRows.some((r) => r.stats.count < 2);

  return (
    <div className="space-y-6">
      {/* 1. Tabela individual por amostra */}
      <div>
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Resultados Individuais por Corpo de Prova
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Clique em uma linha para ativar a amostra no gráfico e nos ajustes.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
              {includedSpecimens.length} de {specimens.length} incluída(s) na estatística
            </span>
            <button
              type="button"
              onClick={() =>
                void copyWithKey(
                  'ind-tsv',
                  buildTsvTable(buildIndividualSpecimensTableData(specimens)),
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedKey === 'ind-tsv' ? (
                <>
                  <Check
                    className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span className="text-emerald-700 dark:text-emerald-300">
                    Copiado!
                  </span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copiar Word/Excel</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200/80 dark:border-slate-800">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:border-slate-800 dark:bg-[#1A2234] dark:text-slate-300">
                <th className="px-3 py-2.5">Amostra</th>
                <th className="px-2.5 py-2.5 text-center">Est.</th>
                <th className="px-2.5 py-2.5 text-right">E (GPa)</th>
                <th className="px-2.5 py-2.5 text-right">σ₀,₂ (MPa)</th>
                <th className="px-2.5 py-2.5 text-right">σ_UTS (MPa)</th>
                <th className="px-2.5 py-2.5 text-right">ε_f (%)</th>
                <th className="px-2.5 py-2.5 text-right">U_r (MJ/m³)</th>
                <th className="px-2.5 py-2.5 text-right">U_T (MJ/m³)</th>
                <th className="px-2.5 py-2.5 text-right">K (MPa)</th>
                <th className="px-3 py-2.5 text-right">n</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {specimens.map((s) => {
                const isActive = s.id === activeSpecimenId;
                const res = s.result;
                return (
                  <tr
                    key={s.id}
                    onClick={() => onSelectSpecimen(s.id)}
                    className={`cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-blue-50/60 dark:bg-sky-950/30'
                        : 'bg-white hover:bg-slate-50/80 dark:bg-[#111827] dark:hover:bg-[#1A2234]/60'
                    }`}
                  >
                    <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: s.color }}
                          aria-hidden="true"
                        />
                        <span className="max-w-[200px] truncate" title={s.name}>
                          {s.name}
                        </span>
                      </div>
                    </td>
                    <td className="px-2.5 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleIncludeInStats(s.id);
                        }}
                        className={`rounded border px-2 py-0.5 text-[11px] font-semibold transition-colors ${
                          s.includeInStats
                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800/80 dark:bg-emerald-950/50 dark:text-emerald-300'
                            : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-400'
                        }`}
                      >
                        {s.includeInStats ? 'Sim' : 'Não'}
                      </button>
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                      {fmtOpt(res?.youngsModulusGPa, 2)}
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                      {fmtOpt(res?.yieldStrengthMPa, 2)}
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                      {fmtOpt(res?.utsMPa, 2)}
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                      {res ? fmtOpt(res.fractureStrain * 100, 2) : '—'}
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                      {fmtOpt(res?.resilienceMJm3, 3)}
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                      {fmtOpt(res?.toughnessMJm3, 2)}
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                      {fmtOpt(res?.hollomonFit?.kMPa, 1)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                      {fmtOpt(res?.hollomonFit?.n, 4)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. Tabela de Resumo Estatístico */}
      <div>
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Resumo Estatístico das Réplicas (n − 1)
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Calculado apenas sobre as amostras marcadas como incluídas na estatística.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void copyWithKey(
                  'stat-tsv',
                  buildTsvTable(buildReplicatesTensileTableData(specimens)),
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedKey === 'stat-tsv' ? (
                <>
                  <Check
                    className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span className="text-emerald-700 dark:text-emerald-300">
                    Copiado!
                  </span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copiar Word/Excel</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() =>
                void copyWithKey(
                  'stat-latex',
                  buildLatexTable(buildReplicatesTensileTableData(specimens)),
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedKey === 'stat-latex' ? (
                <>
                  <Check
                    className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span className="text-emerald-700 dark:text-emerald-300">
                    Copiado!
                  </span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copiar LaTeX</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200/80 dark:border-slate-800">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 bg-slate-50/90 text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:border-slate-800 dark:bg-[#1A2234] dark:text-slate-300">
                <th className="px-3 py-2.5">Grandeza</th>
                <th className="px-2.5 py-2.5">Unidade</th>
                <th className="px-2.5 py-2.5 text-right">n válido</th>
                <th className="px-2.5 py-2.5 text-right">Média ± DP</th>
                <th className="px-2.5 py-2.5 text-right">CV (%)</th>
                <th className="px-2.5 py-2.5 text-right">Mínimo</th>
                <th className="px-3 py-2.5 text-right">Máximo</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800">
              {computedRows.map(({ key, label, unit, decimals, stats }) => {
                const meanPlusSd =
                  stats.mean === null
                    ? '—'
                    : stats.sampleStdDev === null
                      ? `${formatDisplayNumber(stats.mean, decimals)} ± —`
                      : `${formatDisplayNumber(stats.mean, decimals)} ± ${formatDisplayNumber(stats.sampleStdDev, decimals)}`;

                return (
                  <tr
                    key={key}
                    className="bg-white dark:bg-[#111827]"
                  >
                    <td className="px-3 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {label}
                    </td>
                    <td className="px-2.5 py-2.5 text-slate-600 dark:text-slate-300">
                      {unit}
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                      {stats.count}
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {meanPlusSd}
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                      {stats.cvPercent !== null
                        ? `${formatDisplayNumber(stats.cvPercent, 2)}%`
                        : '—'}
                    </td>
                    <td className="px-2.5 py-2.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                      {fmtOpt(stats.min, decimals)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-slate-800 dark:text-slate-200">
                      {fmtOpt(stats.max, decimals)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {hasInsufficientForStd && (
          <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
            Nota: desvio-padrão amostral (divisor n − 1) e coeficiente de variação (CV%) exigem pelo menos 2 réplicas válidas na grandeza.
          </p>
        )}
      </div>
    </div>
  );
}
