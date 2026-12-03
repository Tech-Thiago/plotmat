import { Check, Copy } from 'lucide-react';
import { buildLatexTable, buildTsvTable } from '../../core/export/index.ts';
import { useCopyFeedback } from '../../hooks/useCopyFeedback.ts';
import {
  buildFtirBandsTableData,
  type FtirIntensityClass,
  type FtirResult,
  type FtirWidthClass,
} from '../../modules/ftir/index.ts';
import { formatDisplayNumber } from '../upload/localeNumber.ts';

export interface FtirBandsTableProps {
  sampleName: string;
  result: FtirResult;
}

const INTENSITY_LABEL_PT: Record<FtirIntensityClass, string> = {
  muito_forte: 'Muito forte',
  forte: 'Forte',
  media: 'Média',
  fraca: 'Fraca',
};

const WIDTH_LABEL_PT: Record<FtirWidthClass, string> = {
  larga: 'Larga',
  media: 'Média',
  estreita: 'Estreita',
};

/**
 * Tabela completa das bandas vibracionais FTIR caracterizadas para a amostra ativa,
 * exibindo ν̃, A, %T, FWHM, Área, Intensidade/Largura, R² e atribuições preliminares.
 */
export function FtirBandsTable({ sampleName, result }: FtirBandsTableProps) {
  const { copiedKey, copyWithKey } = useCopyFeedback<'tsv' | 'latex'>(2000);
  const { bands } = result;

  const getTableData = () => buildFtirBandsTableData(sampleName, result);

  return (
    <section className="rounded-lg border border-slate-200/80 bg-white p-3.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">
            Tabela de Bandas Detectadas ({bands.length})
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Base: {result.resolvedParams.baselineMethod} · Perfil:{' '}
            {result.resolvedParams.bandProfile} · Atribuições preliminares por
            faixa e FWHM
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={bands.length === 0}
            onClick={() => void copyWithKey('tsv', buildTsvTable(getTableData()))}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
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
            disabled={bands.length === 0}
            onClick={() =>
              void copyWithKey('latex', buildLatexTable(getTableData()))
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-200 dark:hover:bg-slate-800"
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

      {bands.length === 0 ? (
        <div className="rounded-md border border-dashed border-slate-300 bg-slate-50/70 px-4 py-6 text-center text-sm text-slate-600 dark:border-slate-700 dark:bg-[#1A2234]/40 dark:text-slate-300">
          Nenhuma banda detectada com os limiares atuais. Reduza a proeminência
          mínima ou verifique a faixa espectral selecionada.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:text-slate-300">
                <th className="py-2 pr-3">#</th>
                <th className="py-2 pr-3 text-right">ν̃ (cm⁻¹)</th>
                <th className="py-2 pr-3 text-right">A (u.a.)</th>
                <th className="py-2 pr-3 text-right">%T (%)</th>
                <th className="py-2 pr-3 text-right">FWHM (cm⁻¹)</th>
                <th className="py-2 pr-3 text-right">Área (A·cm⁻¹)</th>
                <th className="py-2 pr-3">Int. / Larg.</th>
                <th className="py-2 pr-3 text-right">R²</th>
                <th className="py-2">Atribuição provável</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums text-xs dark:divide-slate-800/80">
              {bands.map((band, idx) => {
                const topSuggestions = band.suggestedAssignments.slice(0, 2);
                const tooltip = band.suggestedAssignments
                  .map(
                    (s) =>
                      `${s.group} [${s.rangeCm1[0]}–${s.rangeCm1[1]} cm⁻¹]: ${s.vibration} (ex.: ${s.examples})`,
                  )
                  .join('\n');

                return (
                  <tr
                    key={`${band.index}-${idx}`}
                    className="text-slate-700 hover:bg-slate-50/70 dark:text-slate-200 dark:hover:bg-[#1A2234]/50"
                  >
                    <td className="py-2 pr-3 font-medium">{idx + 1}</td>
                    <td className="py-2 pr-3 text-right font-semibold text-slate-900 dark:text-slate-100">
                      {formatDisplayNumber(band.wavenumberCm1, 1)}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {formatDisplayNumber(band.absorbanceNet, 4)}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {formatDisplayNumber(band.transmittancePct, 1)}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {formatDisplayNumber(band.fwhmCm1, 1)}
                    </td>
                    <td className="py-2 pr-3 text-right">
                      {formatDisplayNumber(band.area, 2)}
                    </td>
                    <td className="py-2 pr-3 font-sans">
                      {INTENSITY_LABEL_PT[band.intensityClass]} /{' '}
                      {WIDTH_LABEL_PT[band.widthClass]}
                    </td>
                    <td
                      className="py-2 pr-3 text-right"
                      title={
                        band.fitMethod === 'direct_interpolation'
                          ? 'Fallback por interpolação direta da meia altura'
                          : 'Ajuste não-linear de perfil'
                      }
                    >
                      {formatDisplayNumber(band.fitR2, 4)}
                      {band.fitMethod === 'direct_interpolation' ? ' *' : ''}
                    </td>
                    <td
                      className="max-w-[260px] truncate py-2 font-sans text-slate-700 dark:text-slate-200"
                      title={tooltip || undefined}
                    >
                      {topSuggestions.length > 0
                        ? topSuggestions.map((s) => s.group).join('; ')
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
