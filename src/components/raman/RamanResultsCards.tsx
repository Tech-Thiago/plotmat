import { Check, Copy } from 'lucide-react';
import { buildLatexTable, buildTsvTable } from '../../core/export/index.ts';
import { useCopyFeedback } from '../../hooks/useCopyFeedback.ts';
import { useRamanWorkspaceBridge } from '../../hooks/useRamanWorkspace.ts';
import {
  buildRamanPeaksTableData,
  type RamanComparisonItem,
  type RamanResult,
} from '../../modules/raman/index.ts';
import { formatDisplayNumber } from '../upload/localeNumber.ts';
import { RamanBatchComparisonTable } from './RamanBatchComparisonTable.tsx';

export interface RamanResultsCardsProps {
  sampleName: string;
  result: RamanResult;
  comparisonItems?: readonly RamanComparisonItem[];
}

/**
 * Faixa superior com os 4 indicadores principais da amostra ativa de Raman:
 * Número de picos, Pico principal, FWHM do pico principal e Razão I₁/I₂ (+ L_a Cançado),
 * além do comparativo multi-amostra quando há 2+ amostras visíveis.
 */
export function RamanResultsCards({
  sampleName,
  result,
  comparisonItems,
}: RamanResultsCardsProps) {
  const { copiedKey, copyWithKey } = useCopyFeedback<'tsv' | 'latex'>(2000);
  const bridge = useRamanWorkspaceBridge();
  const effectiveComparison = comparisonItems ?? bridge.visibleComparisonItems;

  const { mainPeak, peakRatio, carbonMetrics, laserEnergyEv } = result;
  const primaryAssignment = mainPeak?.suggestedAssignments[0]?.band ?? null;

  const getTableData = () => buildRamanPeaksTableData(sampleName, result);

  const minShift = result.shiftCm1.length > 0 ? result.shiftCm1[0] : null;
  const maxShift =
    result.shiftCm1.length > 0
      ? result.shiftCm1[result.shiftCm1.length - 1]
      : null;

  return (
    <section
      aria-label="Indicadores principais de Espectroscopia Raman"
      className="space-y-3"
    >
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

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {/* 1. Picos Detectados */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Picos Detectados
          </div>
          <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            {result.peaks.length}
          </div>
          <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
            {minShift !== null && maxShift !== null
              ? `Faixa ${formatDisplayNumber(minShift, 0)}–${formatDisplayNumber(maxShift, 0)} cm⁻¹`
              : '—'}
          </div>
        </div>

        {/* 2. Pico Principal */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Pico Principal (Δν̃)
          </div>
          {mainPeak ? (
            <>
              <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-blue-700 dark:text-sky-400">
                {formatDisplayNumber(mainPeak.shiftCm1, 1)}{' '}
                <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  cm⁻¹
                </span>
              </div>
              <div
                title={primaryAssignment ?? undefined}
                className="mt-1 truncate text-xs font-medium text-slate-600 dark:text-slate-300"
              >
                {primaryAssignment ?? 'Sem atribuição na tabela'}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1.5 text-base font-semibold text-slate-500 dark:text-slate-400">
                —
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Nenhum pico detectado
              </div>
            </>
          )}
        </div>

        {/* 3. FWHM do Pico Principal */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="text-[13px] font-medium text-slate-600 dark:text-slate-300">
            FWHM do Pico Principal
          </div>
          {mainPeak ? (
            <>
              <div className="mt-1 tabular-nums text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-100">
                {formatDisplayNumber(mainPeak.fwhmCm1, 1)}{' '}
                <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                  cm⁻¹
                </span>
              </div>
              <div className="mt-1 tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                Proeminência: {formatDisplayNumber(mainPeak.prominencePct, 1)}%
              </div>
            </>
          ) : (
            <>
              <div className="mt-1.5 text-base font-semibold text-slate-500 dark:text-slate-400">
                —
              </div>
              <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Aguardando detecção
              </div>
            </>
          )}
        </div>

        {/* 4. Razão I1 / I2 + L_a (Cançado) */}
        <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
          <div className="flex items-center justify-between gap-1 text-[13px] font-medium text-slate-600 dark:text-slate-300">
            <span className="truncate">
              {peakRatio
                ? `Razão I(${peakRatio.peak1Label}) / I(${peakRatio.peak2Label})`
                : 'Razão de Picos (I₁ / I₂)'}
            </span>
            {result.resolvedParams.laserWavelengthNm !== null && (
              <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {formatDisplayNumber(result.resolvedParams.laserWavelengthNm, 0)}{' '}
                nm
                {laserEnergyEv !== null
                  ? ` · ${formatDisplayNumber(laserEnergyEv, 2)} eV`
                  : ''}
              </span>
            )}
          </div>
          {peakRatio ? (
            <>
              <div className="mt-1 flex flex-wrap items-baseline gap-2 tabular-nums">
                <span className="text-2xl font-semibold tracking-tight text-teal-700 dark:text-teal-400">
                  {peakRatio.intensityRatio !== null
                    ? formatDisplayNumber(peakRatio.intensityRatio, 3)
                    : '—'}
                </span>
                {peakRatio.source === 'deconvolution' && (
                  <span
                    title="Razão calculada a partir das amplitudes e áreas analíticas da deconvolução"
                    className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-sky-950/60 dark:text-sky-300"
                  >
                    Deconvoluído
                  </span>
                )}
                {peakRatio.crystalliteSizeLaNm !== null && (
                  <span
                    title="Tamanho médio de cristalito no plano L_a pela equação de Cançado (2006)"
                    className="rounded bg-teal-50 px-1.5 py-0.5 text-xs font-semibold text-teal-800 dark:bg-teal-950/60 dark:text-teal-300"
                  >
                    L<sub>a</sub> ={' '}
                    {formatDisplayNumber(peakRatio.crystalliteSizeLaNm, 1)} nm
                  </span>
                )}
              </div>
              <div className="mt-1 truncate tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
                {peakRatio.areaRatio !== null
                  ? `Área A₁/A₂ = ${formatDisplayNumber(peakRatio.areaRatio, 3)}`
                  : 'Picos não encontrados na tolerância'}
              </div>
            </>
          ) : (
            <>
              <div className="mt-1.5 text-base font-semibold text-slate-500 dark:text-slate-400">
                Inativa
              </div>
              <div className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300">
                Ative em &ldquo;Razão de Picos&rdquo; na lateral
              </div>
            </>
          )}
        </div>
      </div>

      {/* Faixa complementar de métricas avançadas de carbono (Cançado 2011 e 2D/G) */}
      {carbonMetrics &&
        (carbonMetrics.defectDistanceLdNm !== null ||
          carbonMetrics.i2dIgRatio !== null) && (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {carbonMetrics.defectDistanceLdNm !== null &&
              carbonMetrics.defectDensityNdCm2 !== null && (
                <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-2.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Defeitos em Carbono — Cançado et al. (2011)
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        carbonMetrics.isLowDefectRegime
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                          : 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                      }`}
                    >
                      {carbonMetrics.isLowDefectRegime
                        ? 'Regime baixos defeitos (L_D ≥ 10 nm)'
                        : 'Atenção: L_D < 10 nm (fora do regime)'}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1 tabular-nums text-xs">
                    <span>
                      <span className="text-slate-500 dark:text-slate-400">
                        L<sub>D</sub>:{' '}
                      </span>
                      <strong className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {formatDisplayNumber(carbonMetrics.defectDistanceLdNm, 1)}{' '}
                        nm
                      </strong>
                    </span>
                    <span>
                      <span className="text-slate-500 dark:text-slate-400">
                        n<sub>D</sub>:{' '}
                      </span>
                      <strong className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {carbonMetrics.defectDensityNdCm2
                          .toExponential(2)
                          .replace('.', ',')}{' '}
                        cm⁻²
                      </strong>
                    </span>
                    {carbonMetrics.source === 'deconvolution' && (
                      <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-sky-950/60 dark:text-sky-300">
                        Deconvoluído
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                    Fórmula de Cançado et al. (Nano Lett., 2011) válida no regime
                    de baixos defeitos (L<sub>D</sub> ≥ 10 nm).
                  </p>
                </div>
              )}

            {carbonMetrics.i2dIgRatio !== null && (
              <div className="rounded-lg border border-slate-200/80 bg-white px-3.5 py-2.5 shadow-xs dark:border-slate-800 dark:bg-[#111827]">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                    Indicador de Camadas — Bandas 2D / G
                  </span>
                  {carbonMetrics.grapheneLayerEstimate && (
                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                      {carbonMetrics.grapheneLayerEstimate}
                    </span>
                  )}
                </div>
                <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1 tabular-nums text-xs">
                  <span>
                    <span className="text-slate-500 dark:text-slate-400">
                      I<sub>2D</sub>/I<sub>G</sub>:{' '}
                    </span>
                    <strong className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {formatDisplayNumber(carbonMetrics.i2dIgRatio, 3)}
                    </strong>
                  </span>
                  {carbonMetrics.fwhm2dCm1 !== null && (
                    <span>
                      <span className="text-slate-500 dark:text-slate-400">
                        FWHM<sub>2D</sub>:{' '}
                      </span>
                      <strong className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {formatDisplayNumber(carbonMetrics.fwhm2dCm1, 1)} cm⁻¹
                      </strong>
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Interpretação qualitativa baseada em I<sub>2D</sub>/I
                  <sub>G</sub> e largura da banda 2D (Ferrari et al., 2006).
                </p>
              </div>
            )}
          </div>
        )}

      {effectiveComparison.length >= 2 && (
        <RamanBatchComparisonTable
          items={effectiveComparison}
          activeSpecimenId={bridge.activeSpecimenId}
        />
      )}
    </section>
  );
}
