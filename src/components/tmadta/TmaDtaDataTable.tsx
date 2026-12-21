import { Check, Copy } from 'lucide-react';
import { buildLatexTable, buildTsvTable } from '../../core/export/index.ts';
import { useCopyFeedback } from '../../hooks/useCopyFeedback.ts';
import {
  buildTmaDtaDetailsTableData,
  type TmaDtaResult,
} from '../../modules/tmadta/index.ts';

export interface TmaDtaDataTableProps {
  sampleName: string;
  result: TmaDtaResult;
}

/**
 * Tabela detalhada de parâmetros TMA ou eventos térmicos DTA com cópia para Word/Excel e LaTeX.
 */
export function TmaDtaDataTable({ sampleName, result }: TmaDtaDataTableProps) {
  const { copiedKey, copyWithKey } = useCopyFeedback<'tsv' | 'latex'>(1800);
  const tableData = buildTmaDtaDetailsTableData(sampleName, result);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          {tableData.caption}
        </h4>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => copyWithKey('tsv', buildTsvTable(tableData))}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copiedKey === 'tsv' ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            Word / Excel
          </button>
          <button
            type="button"
            onClick={() => copyWithKey('latex', buildLatexTable(tableData))}
            className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copiedKey === 'latex' ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            LaTeX
          </button>
        </div>
      </div>

      {tableData.rows.length > 0 ? (
        <div className="overflow-x-auto rounded-md border border-slate-200/80 dark:border-slate-800">
          <table className="min-w-full divide-y divide-slate-200 text-xs dark:divide-slate-800">
            <thead className="bg-slate-50 dark:bg-[#1A2234]/70">
              <tr>
                {tableData.headers.map((h, i) => (
                  <th
                    key={h}
                    className={`px-3 py-2 font-semibold text-slate-700 dark:text-slate-200 ${
                      tableData.alignments?.[i] === 'r'
                        ? 'text-right'
                        : tableData.alignments?.[i] === 'c'
                          ? 'text-center'
                          : 'text-left'
                    }`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white dark:divide-slate-800/70 dark:bg-[#111827]">
              {tableData.rows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className="hover:bg-slate-50/70 dark:hover:bg-[#1A2234]/40"
                >
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className={`whitespace-nowrap px-3 py-2 tabular-nums text-slate-700 dark:text-slate-200 ${
                        tableData.alignments?.[cIdx] === 'r'
                          ? 'text-right'
                          : tableData.alignments?.[cIdx] === 'c'
                            ? 'text-center'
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
      ) : (
        <p className="rounded-md border border-dashed border-slate-300 px-3 py-4 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
          Nenhum evento detectado com os critérios atuais.
        </p>
      )}

      {tableData.notes && tableData.notes.length > 0 && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tableData.notes.join(' ')}
        </p>
      )}
    </div>
  );
}
