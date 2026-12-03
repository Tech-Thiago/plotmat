import type { ScientificTableData } from '../../core/export/tableExport.ts';
import type {
  FtirIntensityClass,
  FtirResult,
  FtirWidthClass,
} from './schema.ts';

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
 * Formata a tabela de bandas caracterizadas de FTIR (`ν̃`, `A`, `%T`, `FWHM`, `Área`,
 * `Intensidade / Largura`, `R²`, `Atribuição provável`) pronta para cópia em Word/Excel
 * (`TSV`) ou LaTeX (`booktabs`).
 */
export function buildFtirBandsTableData(
  sampleName: string,
  result: FtirResult,
): ScientificTableData {
  const rows: string[][] = result.bands.map((band, idx) => {
    const intWidth = `${INTENSITY_LABEL_PT[band.intensityClass]} / ${WIDTH_LABEL_PT[band.widthClass]}`;
    const assignment =
      band.suggestedAssignments.length > 0
        ? band.suggestedAssignments
            .slice(0, 2)
            .map((a) => a.group)
            .join('; ')
        : '—';

    return [
      String(idx + 1),
      fmtPt(band.wavenumberCm1, 1),
      fmtPt(band.absorbanceNet, 4),
      fmtPt(band.transmittancePct, 1),
      fmtPt(band.fwhmCm1, 1),
      fmtPt(band.area, 2),
      intWidth,
      fmtPt(band.fitR2, 4),
      assignment,
    ];
  });

  const notes: string[] = [
    `Modo de entrada detectado: ${result.detectedInputMode}; linha de base: ${result.resolvedParams.baselineMethod}; perfil: ${result.resolvedParams.bandProfile}.`,
    'As atribuições listadas são sugestões preliminares por faixa espectral e largura de banda (FWHM).',
  ];

  if (result.resolvedParams.atrCorrection.enabled) {
    notes.push(
      `Correção ATR de 1ª ordem aplicada (ν̃_ref = ${fmtPt(result.resolvedParams.atrCorrection.refWavenumberCm1, 0)} cm⁻¹).`,
    );
  }

  if (result.resolvedParams.maskCo2) {
    notes.push('Região de CO₂ atmosférico (2280–2400 cm⁻¹) mascarada.');
  }

  if (result.bandRatio) {
    const modeLabel =
      result.bandRatio.mode === 'area' ? 'área integrada' : 'altura máxima';
    notes.push(
      `Razão de bandas (${modeLabel}, [${fmtPt(result.bandRatio.bandARange[0], 0)}–${fmtPt(result.bandRatio.bandARange[1], 0)}] / [${fmtPt(result.bandRatio.bandBRange[0], 0)}–${fmtPt(result.bandRatio.bandBRange[1], 0)}] cm⁻¹): ${fmtOptPt(result.bandRatio.ratio, 4)}.`,
    );
  }

  return {
    caption: `Bandas vibracionais de FTIR e atribuições preliminares — ${sampleName}`,
    label: 'tab:ftir-bandas',
    headers: [
      '#',
      'ν̃ (cm⁻¹)',
      'A (u.a.)',
      '%T (%)',
      'FWHM (cm⁻¹)',
      'Área (A·cm⁻¹)',
      'Int. / Larg.',
      'R²',
      'Atribuição provável',
    ],
    alignments: ['r', 'r', 'r', 'r', 'r', 'r', 'l', 'r', 'l'],
    rows,
    notes,
  };
}

/**
 * Gera tabela resumo com parâmetros globais do espectro FTIR analisado.
 */
export function buildFtirSummaryTableData(
  sampleName: string,
  result: FtirResult,
): ScientificTableData {
  const minWn =
    result.wavenumberCm1.length > 0 ? result.wavenumberCm1[0] : null;
  const maxWn =
    result.wavenumberCm1.length > 0
      ? result.wavenumberCm1[result.wavenumberCm1.length - 1]
      : null;
  const rangeStr =
    minWn !== null && maxWn !== null
      ? `${fmtPt(maxWn, 0)}–${fmtPt(minWn, 0)}`
      : '—';

  const strongestBand =
    result.bands.length > 0
      ? result.bands.reduce((best, curr) =>
          curr.absorbanceNet > best.absorbanceNet ? curr : best,
        )
      : null;

  const rows: string[][] = [
    ['Modo de entrada', 'Modo', result.detectedInputMode, '—'],
    ['Faixa espectral', 'Δν̃', rangeStr, 'cm⁻¹'],
    ['Bandas detectadas', 'N_bandas', String(result.bands.length), '—'],
    [
      'Banda mais intensa',
      'ν̃_máx',
      strongestBand ? fmtPt(strongestBand.wavenumberCm1, 1) : '—',
      'cm⁻¹',
    ],
    [
      'Absorbância líquida máxima',
      'A_máx',
      strongestBand ? fmtPt(strongestBand.absorbanceNet, 4) : '—',
      'u.a.',
    ],
    [
      'Linha de base / Perfil',
      'Base / Perf.',
      `${result.resolvedParams.baselineMethod} / ${result.resolvedParams.bandProfile}`,
      '—',
    ],
  ];

  if (result.bandRatio) {
    rows.push([
      `Razão de bandas (${result.bandRatio.mode === 'area' ? 'área' : 'altura'})`,
      'R_banda',
      fmtOptPt(result.bandRatio.ratio, 4),
      'adimensional',
    ]);
  }

  return {
    caption: `Resumo do processamento espectral FTIR — ${sampleName}`,
    label: 'tab:ftir-resumo',
    headers: ['Grandeza', 'Símbolo', 'Valor', 'Unidade'],
    alignments: ['l', 'c', 'r', 'l'],
    rows,
    notes: [
      `Total de pontos válidos processados: ${result.pointCount}.`,
    ],
  };
}
