import { Check, Copy } from 'lucide-react';
import { buildLatexTable, buildTsvTable } from '../../core/export/index.ts';
import { useCopyFeedback } from '../../hooks/useCopyFeedback.ts';
import {
  buildXrdPeaksTableData,
  type XrdResult,
} from '../../modules/xrd/index.ts';
import { formatDisplayNumber } from '../upload/localeNumber.ts';

export interface XrdResultsCardsProps {
  sampleName: string;
  result: XrdResult;
}

/**
 * Faixa superior com os 5 indicadores cristalográficos da amostra ativa de DRX
 * e atalhos para copiar a tabela de picos para Word/Excel ou LaTeX.
 */
export function XrdResultsCards({ sampleName, result }: XrdResultsCardsProps) {
  const { copiedKey, copyWithKey } = useCopyFeedback<'tsv' | 'latex'>(2000);

  const mainPeak =
    result.peaks.length > 0
      ? result.peaks.reduce((best, cur) =>
          cur.intensityNet > best.intensityNet ? cur : best,
        )
      : null;

  const meanR2 =
    result.peaks.length > 0
      ? result.peaks.reduce((sum, p) => sum + p.fitR2, 0) / result.peaks.length
      : null;

  const getTableData = () => buildXrdPeaksTableData(sampleName, result);

  const wh = result.williamsonHall;
  const isWhLowR2 = wh.applicable && wh.r2 !== null && wh.r2 < 0.7;
  const isSnipActive = result.resolvedParams.baselineMethod === 'snip';

  return (
    <section aria-label="Indicadores principais de DRX" className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          Indicadores — {sampleName}
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={result.peaks.length === 0}
            onClick={() => void copyWithKey('tsv', buildTsvTable(getTableData()))}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copiedKey === 'tsv' ? (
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
            disabled={result.peaks.length === 0}
            onClick={() =>
              void copyWithKey('latex', buildLatexTable(getTableData()))
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {copiedKey === 'latex' ? (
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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        {/* 1. Pico Principal */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Pico Principal (2θ₀)
          </div>
          {mainPeak ? (
            <>
              <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-blue-700 dark:text-sky-400">
                {formatDisplayNumber(mainPeak.twoThetaDeg, 2)}°
              </div>
              <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                d<sub>hkl</sub> = {formatDisplayNumber(mainPeak.dSpacingAngstrom, 4)} Å
              </div>
            </>
          ) : (
            <>
              <div className="mt-1.5 text-base font-semibold text-slate-500 dark:text-slate-400">
                —
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Sem picos detectados
              </div>
            </>
          )}
        </div>

        {/* 2. Picos Detectados */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Picos Detectados
          </div>
          <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {result.peaks.length}
          </div>
          <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
            {meanR2 !== null
              ? `R² médio = ${formatDisplayNumber(meanR2, 4)}`
              : 'Nenhum ajuste realizado'}
          </div>
        </div>

        {/* 3. Cristalito Médio (Scherrer) */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Cristalito Médio (Scherrer)
          </div>
          {result.scherrer.meanNm !== null ? (
            <>
              <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                {formatDisplayNumber(result.scherrer.meanNm, 2)}{' '}
                <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  nm
                </span>
              </div>
              <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                {result.scherrer.stdDevNm !== null
                  ? `± ${formatDisplayNumber(result.scherrer.stdDevNm, 2)} nm (n = ${result.scherrer.validPeakCount})`
                  : `${result.scherrer.validPeakCount} pico válido`}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1.5 text-base font-semibold text-slate-500 dark:text-slate-400">
                Não aplicável
              </div>
              <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                Nenhum pico válido (β &gt; B<sub>inst</sub>)
              </div>
            </>
          )}
        </div>

        {/* 4. Williamson-Hall */}
        <div
          className={`rounded-lg border px-3.5 py-3 shadow-xs ${
            isWhLowR2
              ? 'border-amber-300/90 bg-amber-50/40 dark:border-amber-700/60 dark:bg-amber-950/20'
              : 'border-slate-200/80 bg-white dark:border-slate-800 dark:bg-[#111827]'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5 text-[13px] font-medium text-slate-600 dark:text-slate-300">
            <span>
              Williamson-Hall (D<sub>WH</sub>)
            </span>
            {isWhLowR2 && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                Baixa correlação
              </span>
            )}
          </div>
          {wh.applicable && wh.crystalliteSizeNm !== null ? (
            <>
              <div
                className={`mt-1 tabular-nums text-2xl font-semibold tracking-tight ${
                  isWhLowR2
                    ? 'text-amber-700 dark:text-amber-400'
                    : 'text-teal-700 dark:text-teal-400'
                }`}
              >
                {formatDisplayNumber(wh.crystalliteSizeNm, 2)}{' '}
                <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  nm
                </span>
              </div>
              <div
                className={`mt-1 tabular-nums text-xs font-medium ${
                  isWhLowR2
                    ? 'text-amber-800 dark:text-amber-300'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                ε = {wh.microstrainPct !== null ? formatDisplayNumber(wh.microstrainPct, 3) : '—'}% · R² ={' '}
                {wh.r2 !== null ? formatDisplayNumber(wh.r2, 4) : '—'}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1.5 text-base font-semibold text-slate-500 dark:text-slate-400">
                Não aplicável
              </div>
              <div
                title={wh.reason ?? undefined}
                className="mt-1 line-clamp-2 text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                {wh.reason ?? 'Critérios não atendidos'}
              </div>
            </>
          )}
        </div>

        {/* 5. Índice de Cristalinidade */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Índice de Cristalinidade
          </div>
          {isSnipActive && result.crystallinityIndexPct !== null ? (
            <>
              <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                {formatDisplayNumber(result.crystallinityIndexPct, 1)}{' '}
                <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  %
                </span>
              </div>
              <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                Estimativa por razão de áreas (SNIP)
              </div>
            </>
          ) : (
            <>
              <div className="mt-1.5 text-base font-semibold text-slate-500 dark:text-slate-400">
                —
              </div>
              <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                Requer linha de base SNIP
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
