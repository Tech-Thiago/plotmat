import { Check, Copy } from 'lucide-react';
import { buildLatexTable, buildTsvTable } from '../../core/export/index.ts';
import { useCopyFeedback } from '../../hooks/useCopyFeedback.ts';
import {
  buildFtirBandsTableData,
  type FtirDetectedMode,
  type FtirResult,
} from '../../modules/ftir/index.ts';
import { formatDisplayNumber } from '../upload/localeNumber.ts';

export interface FtirResultsCardsProps {
  sampleName: string;
  result: FtirResult;
}

const INPUT_MODE_LABEL: Record<FtirDetectedMode, string> = {
  transmittance_pct: 'Transmitância (%T)',
  transmittance_frac: 'Transmitância (0–1)',
  absorbance: 'Absorbância (A)',
};

/**
 * Faixa superior com os 4 indicadores espectroscópicos da amostra ativa de FTIR
 * e atalhos para copiar a tabela de bandas para Word/Excel ou LaTeX.
 */
export function FtirResultsCards({
  sampleName,
  result,
}: FtirResultsCardsProps) {
  const { copiedKey, copyWithKey } = useCopyFeedback<'tsv' | 'latex'>(2000);

  const mainBand =
    result.bands.length > 0
      ? result.bands.reduce((best, cur) =>
          cur.absorbanceNet > best.absorbanceNet ? cur : best,
        )
      : null;

  const meanR2 =
    result.bands.length > 0
      ? result.bands.reduce((sum, b) => sum + b.fitR2, 0) / result.bands.length
      : null;

  const minWn =
    result.wavenumberCm1.length > 0 ? result.wavenumberCm1[0] : null;
  const maxWn =
    result.wavenumberCm1.length > 0
      ? result.wavenumberCm1[result.wavenumberCm1.length - 1]
      : null;

  const getTableData = () => buildFtirBandsTableData(sampleName, result);

  const primaryAssignment = mainBand?.suggestedAssignments[0]?.group ?? null;

  return (
    <section aria-label="Indicadores principais de FTIR" className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
          Indicadores — {sampleName}
        </span>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={result.bands.length === 0}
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
            disabled={result.bands.length === 0}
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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {/* 1. Banda Principal */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Banda Principal (ν̃₀)
          </div>
          {mainBand ? (
            <>
              <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-blue-700 dark:text-sky-400">
                {formatDisplayNumber(mainBand.wavenumberCm1, 1)}{' '}
                <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  cm⁻¹
                </span>
              </div>
              <div
                title={primaryAssignment ?? undefined}
                className="mt-1 truncate text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                {primaryAssignment ?? 'Sem atribuição na faixa'}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1.5 text-base font-semibold text-slate-500 dark:text-slate-400">
                —
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Nenhuma banda detectada
              </div>
            </>
          )}
        </div>

        {/* 2. Bandas Detectadas */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Bandas Detectadas
          </div>
          <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {result.bands.length}
          </div>
          <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
            {meanR2 !== null
              ? `R² médio = ${formatDisplayNumber(meanR2, 4)}`
              : 'Nenhum ajuste realizado'}
          </div>
        </div>

        {/* 3. Modo & Faixa */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Modo &amp; Faixa
          </div>
          <div className="mt-1.5 truncate text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {INPUT_MODE_LABEL[result.detectedInputMode]}
          </div>
          <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
            {minWn !== null && maxWn !== null
              ? `${formatDisplayNumber(maxWn, 0)} → ${formatDisplayNumber(minWn, 0)} cm⁻¹`
              : '—'}
          </div>
        </div>

        {/* 4. Razão de Bandas (A/B) */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Razão de Bandas (A/B)
          </div>
          {result.bandRatio ? (
            <>
              <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-teal-700 dark:text-teal-400">
                {result.bandRatio.ratio !== null
                  ? formatDisplayNumber(result.bandRatio.ratio, 3)
                  : '—'}
              </div>
              <div className="mt-1 truncate tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                A = {formatDisplayNumber(result.bandRatio.valueA, 2)} / B ={' '}
                {formatDisplayNumber(result.bandRatio.valueB, 2)} (
                {result.bandRatio.mode === 'area' ? 'área' : 'altura'})
              </div>
            </>
          ) : (
            <>
              <div className="mt-1.5 text-base font-semibold text-slate-500 dark:text-slate-400">
                Inativa
              </div>
              <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                Ative em &ldquo;Razão de Bandas&rdquo; na lateral
              </div>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
