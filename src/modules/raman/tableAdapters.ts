import type { ScientificTableData } from '../../core/export/tableExport.ts';
import type { RamanResult } from './schema.ts';

function fmtPt(value: number, decimals: number): string {
  return value.toFixed(decimals).replace('.', ',');
}

function fmtOptPt(
  value: number | null | undefined,
  decimals: number,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return fmtPt(value, decimals);
}

const BASELINE_LABEL: Record<
  RamanResult['resolvedParams']['baselineMethod'],
  string
> = {
  none: 'Nenhuma',
  linear: 'Linear (extremos)',
  poly_anchor: 'Polinomial (pontos âncora)',
  asls: 'AsLS (Eilers & Boelens)',
};

const NORM_LABEL: Record<
  RamanResult['resolvedParams']['normalization'],
  string
> = {
  none: 'Nenhuma',
  max: 'Máximo = 1',
  area: 'Área total = 1',
};

/**
 * Item de entrada para a tabela comparativa multi-amostra de Raman.
 */
export interface RamanComparisonItem {
  id: string;
  name: string;
  color: string;
  result: RamanResult;
}

/**
 * Formata a tabela de picos Raman detectados (`Δν̃`, `Intensidade`, `Rel. %`,
 * `Proeminência`, `FWHM`, `Área`, `Atribuição provável`) para Word/Excel (`TSV`)
 * ou LaTeX (`booktabs`).
 */
export function buildRamanPeaksTableData(
  sampleName: string,
  result: RamanResult,
): ScientificTableData {
  const rows: string[][] = result.peaks.map((peak, idx) => {
    const assignment =
      peak.suggestedAssignments.length > 0
        ? peak.suggestedAssignments
            .slice(0, 2)
            .map((a) => a.band)
            .join('; ')
        : '—';

    return [
      String(idx + 1),
      fmtPt(peak.shiftCm1, 1),
      fmtPt(
        peak.intensity,
        result.resolvedParams.normalization === 'none' ? 2 : 4,
      ),
      fmtPt(peak.relativeIntensityPct, 1),
      fmtPt(peak.prominencePct, 1),
      fmtPt(peak.fwhmCm1, 1),
      fmtPt(peak.area, result.resolvedParams.normalization === 'none' ? 1 : 4),
      assignment,
    ];
  });

  const notes: string[] = [
    `Linha de base: ${BASELINE_LABEL[result.resolvedParams.baselineMethod]}; normalização: ${NORM_LABEL[result.resolvedParams.normalization]}.`,
    'Atribuições vibracionais são sugestões preliminares baseadas em faixas características da literatura.',
  ];

  if (result.resolvedParams.laserWavelengthNm !== null) {
    notes.push(
      `Laser de excitação: λ = ${fmtPt(result.resolvedParams.laserWavelengthNm, 0)} nm.`,
    );
  }

  if (result.peakRatio) {
    const laText =
      result.peakRatio.crystalliteSizeLaNm !== null
        ? `; L_a (Cançado) = ${fmtPt(result.peakRatio.crystalliteSizeLaNm, 1)} nm`
        : '';
    notes.push(
      `Razão ${result.peakRatio.peak1Label}/${result.peakRatio.peak2Label}: I₁/I₂ = ${fmtOptPt(result.peakRatio.intensityRatio, 3)}; A₁/A₂ = ${fmtOptPt(result.peakRatio.areaRatio, 3)}${laText}.`,
    );
  }

  return {
    caption: `Picos Raman detectados e atribuições preliminares — ${sampleName}`,
    label: 'tab:raman-picos',
    headers: [
      '#',
      'Δν̃ (cm⁻¹)',
      'Intensidade',
      'Int. Rel. (%)',
      'Proem. (%)',
      'FWHM (cm⁻¹)',
      'Área aprox.',
      'Atribuição provável',
    ],
    alignments: ['r', 'r', 'r', 'r', 'r', 'r', 'r', 'l'],
    rows,
    notes,
  };
}

/**
 * Gera tabela resumo com parâmetros globais do espectro Raman analisado.
 */
export function buildRamanSummaryTableData(
  sampleName: string,
  result: RamanResult,
): ScientificTableData {
  const minShift = result.shiftCm1.length > 0 ? result.shiftCm1[0] : null;
  const maxShift =
    result.shiftCm1.length > 0
      ? result.shiftCm1[result.shiftCm1.length - 1]
      : null;

  const rangeStr =
    minShift !== null && maxShift !== null
      ? `${fmtPt(minShift, 0)}–${fmtPt(maxShift, 0)}`
      : '—';

  const rows: string[][] = [
    ['Faixa espectral', 'Δν̃', rangeStr, 'cm⁻¹'],
    ['Picos detectados', 'N_picos', String(result.peaks.length), '—'],
    [
      'Pico principal',
      'Δν̃_máx',
      result.mainPeak ? fmtPt(result.mainPeak.shiftCm1, 1) : '—',
      'cm⁻¹',
    ],
    [
      'FWHM do pico principal',
      'FWHM',
      result.mainPeak ? fmtPt(result.mainPeak.fwhmCm1, 1) : '—',
      'cm⁻¹',
    ],
    [
      'Linha de base',
      'Base',
      BASELINE_LABEL[result.resolvedParams.baselineMethod],
      '—',
    ],
    [
      'Normalização',
      'Norm.',
      NORM_LABEL[result.resolvedParams.normalization],
      '—',
    ],
  ];

  if (result.resolvedParams.laserWavelengthNm !== null) {
    rows.push([
      'Laser de excitação',
      'λ_laser',
      fmtPt(result.resolvedParams.laserWavelengthNm, 0),
      'nm',
    ]);
  }

  if (result.peakRatio) {
    rows.push([
      `Razão de intensidade (${result.peakRatio.peak1Label}/${result.peakRatio.peak2Label})`,
      'I₁/I₂',
      fmtOptPt(result.peakRatio.intensityRatio, 3),
      'adimensional',
    ]);
    rows.push([
      `Razão de área (${result.peakRatio.peak1Label}/${result.peakRatio.peak2Label})`,
      'A₁/A₂',
      fmtOptPt(result.peakRatio.areaRatio, 3),
      'adimensional',
    ]);
    if (result.peakRatio.crystalliteSizeLaNm !== null) {
      rows.push([
        'Tamanho de cristalito (Cançado)',
        'L_a',
        fmtPt(result.peakRatio.crystalliteSizeLaNm, 1),
        'nm',
      ]);
    }
  }

  return {
    caption: `Resumo do processamento espectral Raman — ${sampleName}`,
    label: 'tab:raman-resumo',
    headers: ['Grandeza', 'Símbolo', 'Valor', 'Unidade'],
    alignments: ['l', 'c', 'r', 'l'],
    rows,
    notes: [`Total de pontos válidos processados: ${result.pointCount}.`],
  };
}

/**
 * Gera tabela comparativa lado a lado para múltiplas amostras Raman visíveis
 * (nome, pico principal, FWHM, razão I₁/I₂, razão A₁/A₂ e L_a de Cançado).
 */
export function buildRamanComparisonTableData(
  items: readonly RamanComparisonItem[],
): ScientificTableData {
  const rows: string[][] = items.map((item) => {
    const { mainPeak, peakRatio } = item.result;
    return [
      item.name,
      mainPeak ? fmtPt(mainPeak.shiftCm1, 1) : '—',
      mainPeak ? fmtPt(mainPeak.fwhmCm1, 1) : '—',
      fmtOptPt(peakRatio?.intensityRatio, 3),
      fmtOptPt(peakRatio?.areaRatio, 3),
      fmtOptPt(peakRatio?.crystalliteSizeLaNm, 1),
    ];
  });

  return {
    caption: 'Comparativo multi-amostra de Espectroscopia Raman',
    label: 'tab:raman-comparativo',
    headers: [
      'Amostra',
      'Pico principal (cm⁻¹)',
      'FWHM (cm⁻¹)',
      'I₁ / I₂',
      'A₁ / A₂',
      'L_a (nm)',
    ],
    alignments: ['l', 'r', 'r', 'r', 'r', 'r'],
    rows,
    notes: [
      `Total de amostras comparadas: ${items.length}.`,
      'L_a (nm) calculado pela equação de Cançado (2006) quando a razão D/G e o comprimento de onda do laser estão definidos.',
    ],
  };
}
