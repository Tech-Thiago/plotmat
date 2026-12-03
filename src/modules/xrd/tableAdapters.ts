import type { ScientificTableData } from '../../core/export/tableExport.ts';
import type { XrdResult } from './schema.ts';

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

/**
 * Formata a tabela de picos caracterizados de DRX (`2θ`, `d_hkl`, `I/I₀`, `FWHM`, `D_Scherrer`, `R²`)
 * pronta para cópia em Word/Excel (`TSV`) ou LaTeX (`booktabs`).
 */
export function buildXrdPeaksTableData(
  sampleName: string,
  result: XrdResult,
): ScientificTableData {
  const rows: string[][] = result.peaks.map((peak, idx) => [
    String(idx + 1),
    fmtPt(peak.twoThetaDeg, 3),
    fmtPt(peak.dSpacingAngstrom, 4),
    fmtPt(peak.relativeIntensityPct, 1),
    fmtPt(peak.fwhmDeg, 4),
    fmtOptPt(peak.crystalliteSizeNm, 2),
    fmtPt(peak.fitR2, 4),
  ]);

  const notes: string[] = [
    `Radiação: ${result.radiationLabel} (λ = ${fmtPt(result.wavelengthAngstrom, 5)} Å).`,
    `Fator de forma de Scherrer K = ${fmtPt(result.resolvedParams.scherrerK, 2)}; B_inst = ${fmtPt(result.resolvedParams.instrumentalBroadeningDeg, 3)}° (${result.resolvedParams.broadeningCorrection === 'quadrature' ? 'correção em quadratura' : 'correção linear'}).`,
  ];

  if (result.scherrer.meanNm !== null) {
    const dpPart =
      result.scherrer.stdDevNm !== null
        ? ` ± ${fmtPt(result.scherrer.stdDevNm, 2)}`
        : '';
    notes.push(
      `Tamanho médio de cristalito (Scherrer, n = ${result.scherrer.validPeakCount}): ${fmtPt(result.scherrer.meanNm, 2)}${dpPart} nm.`,
    );
  }

  if (result.williamsonHall.applicable && result.williamsonHall.crystalliteSizeNm !== null) {
    notes.push(
      `Williamson-Hall: D_WH = ${fmtPt(result.williamsonHall.crystalliteSizeNm, 2)} nm, ε = ${fmtOptPt(result.williamsonHall.microstrainPct, 3)}% (R² = ${fmtOptPt(result.williamsonHall.r2, 4)}).`,
    );
  }

  if (result.crystallinityIndexPct !== null) {
    notes.push(
      `Índice de cristalinidade estimado (SNIP): ${fmtPt(result.crystallinityIndexPct, 1)}%.`,
    );
  }

  return {
    caption: `Picos de difração de raios X e parâmetros cristalográficos — ${sampleName}`,
    label: 'tab:drx-picos',
    headers: [
      '#',
      '2θ (°)',
      'd_hkl (Å)',
      'I/I₀ (%)',
      'FWHM (°)',
      'D_Scherrer (nm)',
      'R²',
    ],
    alignments: ['r', 'r', 'r', 'r', 'r', 'r', 'r'],
    rows,
    notes,
  };
}

/**
 * Gera tabela resumo das propriedades globais obtidas para uma amostra de DRX.
 */
export function buildXrdSummaryTableData(
  sampleName: string,
  result: XrdResult,
): ScientificTableData {
  const wh = result.williamsonHall;
  const rows: string[][] = [
    ['Radiação (λ)', 'λ', fmtPt(result.wavelengthAngstrom, 5), 'Å'],
    ['Picos detectados', 'N_picos', String(result.peaks.length), '—'],
    [
      'Cristalito médio (Scherrer)',
      'D_médio',
      result.scherrer.meanNm !== null
        ? result.scherrer.stdDevNm !== null
          ? `${fmtPt(result.scherrer.meanNm, 2)} ± ${fmtPt(result.scherrer.stdDevNm, 2)}`
          : fmtPt(result.scherrer.meanNm, 2)
        : '—',
      'nm',
    ],
    [
      'Cristalito ponderado (Scherrer)',
      'D_pond',
      fmtOptPt(result.scherrer.weightedMeanNm, 2),
      'nm',
    ],
    [
      'Cristalito (Williamson-Hall)',
      'D_WH',
      wh.applicable ? fmtOptPt(wh.crystalliteSizeNm, 2) : '—',
      'nm',
    ],
    [
      'Microdeformação (Williamson-Hall)',
      'ε',
      wh.applicable ? fmtOptPt(wh.microstrainPct, 4) : '—',
      '%',
    ],
    [
      'R² (Williamson-Hall)',
      'R²_WH',
      wh.applicable ? fmtOptPt(wh.r2, 4) : '—',
      '—',
    ],
    [
      'Índice de cristalinidade (SNIP)',
      'CI',
      fmtOptPt(result.crystallinityIndexPct, 1),
      '%',
    ],
  ];

  const notes: string[] = [
    `Perfil de ajuste: ${result.resolvedParams.peakProfile}; linha de base: ${result.resolvedParams.baselineMethod}.`,
  ];
  if (!wh.applicable && wh.reason) {
    notes.push(`Williamson-Hall não aplicável: ${wh.reason}`);
  }

  return {
    caption: `Resumo da análise cristalográfica por DRX — ${sampleName}`,
    label: 'tab:drx-resumo',
    headers: ['Grandeza', 'Símbolo', 'Valor', 'Unidade'],
    alignments: ['l', 'c', 'r', 'l'],
    rows,
    notes,
  };
}
