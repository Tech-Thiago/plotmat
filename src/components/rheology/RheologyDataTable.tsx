import {
  buildRheologyDetailsTableData,
  formatFlowModelParametersSummary,
  type ConcreteRheologyModelId,
  type RheologyResult,
} from '../../modules/rheology/index.ts';

export interface RheologyDataTableProps {
  sampleName: string;
  result: RheologyResult;
  onSelectFlowModel?: (modelId: ConcreteRheologyModelId) => void;
}

function fmt(v: number, dec = 5): string {
  return Number.isFinite(v) ? v.toFixed(dec).replace('.', ',') : '—';
}

function fmtSmart(v: number): string {
  if (!Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs >= 1000) return v.toFixed(1).replace('.', ',');
  if (abs >= 10) return v.toFixed(2).replace('.', ',');
  if (abs >= 0.1) return v.toFixed(3).replace('.', ',');
  return v.toExponential(2).replace('.', ',');
}

/**
 * Tabela comparativa de modelos (modo Fluxo) ou resumo de parâmetros viscoelásticos (modo Oscilatório).
 */
export function RheologyDataTable({
  sampleName,
  result,
  onSelectFlowModel,
}: RheologyDataTableProps) {
  if (result.mode === 'flow' && result.flow) {
    const fl = result.flow;
    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Comparação de Modelos Reológicos — {sampleName}
          </h4>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Ordenados por R² e RMSE em τ (Pa) · clique para ativar o modelo no gráfico
          </span>
        </div>

        <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-[#1A2234]/70 dark:text-slate-300">
                <th className="px-3 py-2 font-semibold">#</th>
                <th className="px-3 py-2 font-semibold">Modelo</th>
                <th className="px-3 py-2 font-semibold">Equação</th>
                <th className="px-3 py-2 font-semibold">Parâmetros</th>
                <th className="px-3 py-2 text-right font-semibold">R²</th>
                <th className="px-3 py-2 text-right font-semibold">RMSE (Pa)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
              {fl.models.map((m, idx) => {
                const isSelected = m.id === fl.selectedModel.id;
                const isBest = m.id === fl.bestModel.id;
                return (
                  <tr
                    key={m.id}
                    onClick={() => m.valid && onSelectFlowModel?.(m.id)}
                    className={`transition-colors ${
                      m.valid && onSelectFlowModel ? 'cursor-pointer' : ''
                    } ${
                      isSelected
                        ? 'bg-blue-50/80 dark:bg-sky-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-[#1A2234]/40'
                    }`}
                  >
                    <td className="px-3 py-2 tabular-nums font-medium text-slate-500 dark:text-slate-400">
                      {idx + 1}
                    </td>
                    <td className="px-3 py-2 font-semibold text-slate-900 dark:text-slate-100">
                      <span className="inline-flex items-center gap-1.5">
                        {m.name}
                        {isBest && (
                          <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                            Melhor
                          </span>
                        )}
                        {isSelected && (
                          <span className="rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-800 dark:bg-sky-950/70 dark:text-sky-300">
                            Ativo
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                      {m.equationText}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-slate-700 dark:text-slate-200">
                      {formatFlowModelParametersSummary(m)}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                      {m.valid ? fmt(m.r2, 5) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-slate-700 dark:text-slate-200">
                      {m.valid ? fmtSmart(m.rmsePa) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  // Modo Oscilatório
  const table = buildRheologyDetailsTableData(sampleName, result);
  return (
    <div className="space-y-2">
      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
        {table.caption}
      </h4>
      <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-800 dark:bg-[#1A2234]/70 dark:text-slate-300">
              {table.headers.map((h, i) => (
                <th
                  key={h}
                  className={`px-3 py-2 font-semibold ${
                    table.alignments?.[i] === 'r'
                      ? 'text-right'
                      : table.alignments?.[i] === 'c'
                        ? 'text-center'
                        : 'text-left'
                  }`}
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80 dark:divide-slate-800">
            {table.rows.map((row, rIdx) => (
              <tr
                key={`${row[0]}-${rIdx}`}
                className="hover:bg-slate-50 dark:hover:bg-[#1A2234]/40"
              >
                {row.map((cell, cIdx) => (
                  <td
                    key={`${rIdx}-${cIdx}`}
                    className={`px-3 py-2 ${
                      cIdx === 0
                        ? 'font-medium text-slate-800 dark:text-slate-200'
                        : 'tabular-nums text-slate-700 dark:text-slate-300'
                    } ${
                      table.alignments?.[cIdx] === 'r'
                        ? 'text-right font-semibold text-slate-900 dark:text-slate-100'
                        : table.alignments?.[cIdx] === 'c'
                          ? 'text-center font-mono'
                          : 'text-left'
                    }`}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
