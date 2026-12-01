import { AlertCircle, AlertTriangle, Info } from 'lucide-react';
import type { AnalysisWarning } from '../../core/types/index.ts';

export interface WarningsPanelProps {
  warnings: readonly AnalysisWarning[];
}

/**
 * Exibe avisos consolidados do parser, validação e módulo científico
 * classificados por severidade (`info`, `warning`, `error`).
 */
export function WarningsPanel({ warnings }: WarningsPanelProps) {
  return (
    <div className="rounded-lg border border-slate-200/80 bg-slate-50/50 p-3.5 dark:border-slate-800 dark:bg-[#1A2234]/40">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
          Diagnóstico &amp; Avisos
        </h3>
        <span className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
          {warnings.length} {warnings.length === 1 ? 'registro' : 'registros'}
        </span>
      </div>

      {warnings.length === 0 ? (
        <p className="rounded-md border border-slate-200/70 bg-white px-3 py-2.5 text-sm leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-300">
          Nenhum aviso ou inconsistência detectada na leitura e nos cálculos.
        </p>
      ) : (
        <ul className="max-h-56 space-y-2 overflow-auto pr-0.5">
          {warnings.map((w, idx) => {
            const styles =
              w.level === 'error'
                ? 'border-red-200 bg-red-50/80 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200'
                : w.level === 'warning'
                  ? 'border-amber-200 bg-amber-50/80 text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200'
                  : 'border-sky-200 bg-sky-50/70 text-sky-900 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200';

            const Icon =
              w.level === 'error'
                ? AlertCircle
                : w.level === 'warning'
                  ? AlertTriangle
                  : Info;

            return (
              <li
                key={`${w.code}-${w.lineNumber ?? idx}-${idx}`}
                className={`flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm ${styles}`}
              >
                <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <p className="leading-relaxed">{w.message}</p>
                  <div className="mt-1 flex flex-wrap gap-2.5 tabular-nums text-xs font-medium opacity-80">
                    <span>{w.code}</span>
                    {w.lineNumber !== undefined && <span>Linha {w.lineNumber}</span>}
                    {w.details && <span className="truncate">{w.details}</span>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
