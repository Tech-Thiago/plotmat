import type { CsvLocale, ScientificTableData } from '../../core/export/index.ts';
import {
  getTaucTransitionInfo,
  type UvVisBaselineMode,
  type UvVisBatchItem,
  type UvVisBatchSummary,
  type UvVisComputeResult,
  type UvVisParams,
  type UvVisQuantity,
} from './schema.ts';

function fmtNum(
  value: number | null | undefined,
  decimals: number,
  locale: CsvLocale = 'pt-BR',
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  const fixed = value.toFixed(decimals);
  return locale === 'pt-BR' ? fixed.replace('.', ',') : fixed;
}

function formatQuantityLabel(quantity: UvVisQuantity, locale: CsvLocale): string {
  const pt: Record<UvVisQuantity, string> = {
    absorbance: 'Absorbância (A)',
    transmittance_pct: 'Transmitância (%T → Beer-Lambert)',
    transmittance_frac: 'Transmitância (0–1 → Beer-Lambert)',
    reflectance_pct: 'Refletância difusa (%R → Kubelka-Munk F(R))',
    reflectance_frac: 'Refletância difusa (0–1 → Kubelka-Munk F(R))',
  };
  const en: Record<UvVisQuantity, string> = {
    absorbance: 'Absorbance (A)',
    transmittance_pct: 'Transmittance (%T -> Beer-Lambert)',
    transmittance_frac: 'Transmittance (0-1 -> Beer-Lambert)',
    reflectance_pct: 'Diffuse reflectance (%R -> Kubelka-Munk F(R))',
    reflectance_frac: 'Diffuse reflectance (0-1 -> Kubelka-Munk F(R))',
  };
  return locale === 'pt-BR' ? pt[quantity] : en[quantity];
}

function formatBaselineLabel(mode: UvVisBaselineMode, locale: CsvLocale): string {
  if (locale === 'pt-BR') {
    if (mode === 'min_shift') return 'Deslocamento pelo mínimo';
    if (mode === 'linear_endpoints') return 'Linear pelos extremos';
    return 'Nenhuma';
  }
  if (mode === 'min_shift') return 'Minimum shift';
  if (mode === 'linear_endpoints') return 'Linear endpoints';
  return 'None';
}

function formatMeanStd(
  mean: number | null,
  std: number | null,
  decimals: number,
): string {
  if (mean === null || !Number.isFinite(mean)) return '—';
  if (std === null || !Number.isFinite(std)) return fmtNum(mean, decimals);
  return `${fmtNum(mean, decimals)} ± ${fmtNum(std, decimals)}`;
}

/**
 * Gera cabeçalho de metadados (`#`) para exportação CSV reprodutível do módulo UV-Vis.
 */
export function buildUvVisCsvMetadataHeader(
  sampleName: string,
  params: UvVisParams,
  result: UvVisComputeResult,
  locale: CsvLocale = 'pt-BR',
): string[] {
  const isPt = locale === 'pt-BR';
  const lines: string[] = [
    isPt
      ? '# PlotMat — Espectroscopia UV-Vis / Tauc Plot'
      : '# PlotMat — UV-Vis Spectroscopy / Tauc Plot',
    `# ${isPt ? 'Amostra' : 'Sample'}: ${sampleName}`,
    `# ${isPt ? 'Modo / Espectro' : 'Spectrum mode'}: ${formatQuantityLabel(params.quantity, locale)}`,
    `# ${isPt ? 'Linha de base espectral' : 'Spectral baseline'}: ${formatBaselineLabel(params.baselineMode, locale)}`,
    `# ${isPt ? 'Suavização Savitzky-Golay' : 'Savitzky-Golay smoothing'}: ${
      params.smoothing.enabled
        ? isPt
          ? `ativa (janela = ${params.smoothing.window}, ordem = ${params.smoothing.polyOrder})`
          : `enabled (window = ${params.smoothing.window}, order = ${params.smoothing.polyOrder})`
        : isPt
          ? 'desativada'
          : 'disabled'
    }`,
  ];

  if (
    params.thicknessCm !== null &&
    params.thicknessCm !== undefined &&
    Number.isFinite(params.thicknessCm) &&
    params.thicknessCm > 0
  ) {
    lines.push(
      `# ${isPt ? 'Caminho óptico / espessura (d)' : 'Optical path / thickness (d)'}: ${fmtNum(params.thicknessCm, 4, locale)} cm`,
    );
  }

  if (result.tauc) {
    const t = result.tauc;
    const info = getTaucTransitionInfo(t.transition);
    const baselineMethod =
      t.baselineMode === 'makula'
        ? isPt
          ? 'Interseção de Makuła et al. (2018)'
          : 'Makula et al. (2018) baseline intersection'
        : isPt
          ? 'Extrapolação ao eixo zero (y = 0)'
          : 'Zero-axis extrapolation (y = 0)';
    lines.push(
      `# ${isPt ? 'Transição Tauc' : 'Tauc transition'}: ${info.label} (n = 1/γ = ${fmtNum(t.exponent, 3, locale)})`,
    );
    lines.push(
      `# ${isPt ? 'Extrapolação Tauc' : 'Tauc extrapolation'}: ${baselineMethod}`,
    );
    lines.push(
      `# ${isPt ? 'Faixa de ajuste Tauc (eV)' : 'Tauc fit range (eV)'}: [${fmtNum(t.fitRangeEv[0], 3, locale)}, ${fmtNum(t.fitRangeEv[1], 3, locale)}] (${
        t.isAutoRange
          ? isPt
            ? 'automática'
            : 'auto'
          : isPt
            ? 'manual'
            : 'manual'
      }, ${t.fitPointCount} pts)`,
    );
    lines.push(
      `# E_g: ${fmtNum(t.bandGapEv, 4, locale)} ± ${fmtNum(t.bandGapUncertaintyEv, 4, locale)} eV | R² = ${fmtNum(t.r2, 4, locale)}`,
    );
  } else {
    lines.push(
      `# E_g: ${isPt ? 'não determinado' : 'not determined'}`,
    );
  }

  if (result.lambdaMaxNm !== null && result.peakValue !== null) {
    lines.push(
      `# ${isPt ? 'Pico principal (λ_max)' : 'Main peak (λ_max)'}: ${fmtNum(result.lambdaMaxNm, 1, locale)} nm (${fmtNum(result.peakValue, 4, locale)} u.a.)`,
    );
  }

  return lines;
}

/**
 * Gera CSV completo (com cabeçalho de metadados `#`) da curva UV-Vis processada e eixo de Tauc.
 */
export function buildUvVisProcessedCsv(
  sampleName: string,
  params: UvVisParams,
  result: UvVisComputeResult,
  locale: CsvLocale = 'pt-BR',
): string {
  const sep = locale === 'pt-BR' ? ';' : ',';
  const metaLines = buildUvVisCsvMetadataHeader(sampleName, params, result, locale);
  const header =
    locale === 'pt-BR'
      ? ['Comprimento de onda (nm)', 'Energia hν (eV)', 'Sinal processado', 'Tauc Y'].join(sep)
      : ['Wavelength (nm)', 'Photon energy (eV)', 'Processed signal', 'Tauc Y'].join(sep);

  const dataLines: string[] = [];
  for (let i = 0; i < result.pointCount; i += 1) {
    dataLines.push(
      [
        fmtNum(result.wavelengthNm[i], 3, locale),
        fmtNum(result.energyEv[i], 5, locale),
        fmtNum(result.signalY[i], 6, locale),
        fmtNum(result.taucY[i], 6, locale),
      ].join(sep),
    );
  }

  const allLines = [...metaLines, header, ...dataLines];
  return locale === 'pt-BR'
    ? `\uFEFF${allLines.join('\r\n')}\r\n`
    : `${allLines.join('\n')}\n`;
}

/**
 * Monta tabela científica (Word/Excel TSV e LaTeX) para amostra única UV-Vis / Tauc Plot.
 */
export function buildUvVisSingleTableData(
  sampleName: string,
  params: UvVisParams,
  result: UvVisComputeResult,
): ScientificTableData {
  const tauc = result.tauc;
  const transInfo = getTaucTransitionInfo(params.taucTransition);
  const rows: string[][] = [
    [
      'Band gap óptico',
      'E_g',
      tauc
        ? `${fmtNum(tauc.bandGapEv, 3)} ± ${fmtNum(tauc.bandGapUncertaintyEv, 3)}`
        : '—',
      'eV',
    ],
    [
      'Coeficiente de determinação (Tauc)',
      'R²',
      tauc ? fmtNum(tauc.r2, 4) : '—',
      '—',
    ],
    [
      'Faixa linear de Tauc',
      'Δ(hν)',
      tauc
        ? `${fmtNum(tauc.fitRangeEv[0], 2)} – ${fmtNum(tauc.fitRangeEv[1], 2)}`
        : '—',
      'eV',
    ],
    [
      'Transição eletrônica',
      'γ',
      transInfo.label,
      '—',
    ],
    [
      'Método de extrapolação Tauc',
      'Base',
      tauc
        ? tauc.baselineMode === 'makula'
          ? 'Makuła et al. (2018)'
          : 'Eixo zero (y = 0)'
        : '—',
      '—',
    ],
    [
      'Pico principal de absorção',
      'λ_max',
      result.lambdaMaxNm !== null ? fmtNum(result.lambdaMaxNm, 1) : '—',
      'nm',
    ],
    [
      'Intensidade no pico principal',
      'I_max',
      result.peakValue !== null ? fmtNum(result.peakValue, 4) : '—',
      'u.a.',
    ],
    [
      'Pontos espectrais válidos',
      'N',
      String(result.pointCount),
      'pts',
    ],
  ];

  if (
    params.thicknessCm !== null &&
    params.thicknessCm !== undefined &&
    Number.isFinite(params.thicknessCm) &&
    params.thicknessCm > 0
  ) {
    rows.push([
      'Caminho óptico / espessura',
      'd',
      fmtNum(params.thicknessCm, 4),
      'cm',
    ]);
  }

  return {
    caption: `Resultados de Espectroscopia UV-Vis e Tauc Plot — ${sampleName}`,
    label: 'tab:uvvis-resumo',
    headers: ['Propriedade', 'Símbolo', 'Valor', 'Unidade'],
    alignments: ['l', 'c', 'r', 'c'],
    rows,
    notes: [
      `Grandeza espectral: ${formatQuantityLabel(params.quantity, 'pt-BR')}.`,
      'Conversão energética via CODATA 2018 (hc/e = 1239,841984 eV·nm).',
    ],
  };
}

/**
 * Monta tabela comparativa e estatística (Word/Excel TSV e LaTeX) para lote UV-Vis (`>= 2` amostras).
 */
export function buildUvVisBatchTableData(
  batchItems: readonly UvVisBatchItem[],
  batchSummary: UvVisBatchSummary,
): ScientificTableData {
  const rows = batchItems.map((item) => [
    item.name,
    item.result.tauc ? fmtNum(item.result.tauc.bandGapEv, 3) : '—',
    item.result.tauc ? fmtNum(item.result.tauc.r2, 4) : '—',
    item.result.lambdaMaxNm !== null ? fmtNum(item.result.lambdaMaxNm, 1) : '—',
    item.result.peakValue !== null ? fmtNum(item.result.peakValue, 4) : '—',
  ]);

  rows.push([
    'Média ± DP (n − 1)',
    formatMeanStd(
      batchSummary.bandGapEv.mean,
      batchSummary.bandGapEv.sampleStdDev,
      3,
    ),
    '—',
    formatMeanStd(
      batchSummary.lambdaMaxNm.mean,
      batchSummary.lambdaMaxNm.sampleStdDev,
      1,
    ),
    formatMeanStd(
      batchSummary.peakValue.mean,
      batchSummary.peakValue.sampleStdDev,
      4,
    ),
  ]);

  rows.push([
    'CV (%)',
    batchSummary.bandGapEv.cvPercent !== null
      ? `${fmtNum(batchSummary.bandGapEv.cvPercent, 2)} %`
      : '—',
    '—',
    batchSummary.lambdaMaxNm.cvPercent !== null
      ? `${fmtNum(batchSummary.lambdaMaxNm.cvPercent, 2)} %`
      : '—',
    batchSummary.peakValue.cvPercent !== null
      ? `${fmtNum(batchSummary.peakValue.cvPercent, 2)} %`
      : '—',
  ]);

  return {
    caption: 'Resultados comparativos de Espectroscopia UV-Vis e Tauc Plot',
    label: 'tab:uvvis-lote',
    headers: ['Amostra', 'E_g (eV)', 'R² (Tauc)', 'λ_max (nm)', 'Pico (u.a.)'],
    alignments: ['l', 'r', 'r', 'r', 'r'],
    rows,
    notes: [
      'Desvio-padrão amostral calculado com denominador n − 1.',
    ],
  };
}

/**
 * Seleciona automaticamente tabela de lote (quando `>= 2` amostras) ou tabela de amostra única.
 */
export function buildUvVisTableData(
  sampleName: string,
  params: UvVisParams,
  result: UvVisComputeResult,
  batchItems?: readonly UvVisBatchItem[],
  batchSummary?: UvVisBatchSummary | null,
): ScientificTableData {
  if (batchItems && batchItems.length >= 2 && batchSummary) {
    return buildUvVisBatchTableData(batchItems, batchSummary);
  }
  return buildUvVisSingleTableData(sampleName, params, result);
}

/**
 * Gera parágrafo técnico em português pronto para a seção de "Materiais e Métodos"
 * de artigos científicos, dissertações e TCCs.
 */
export function buildUvVisMaterialsMethodsText(
  sampleName: string,
  params: UvVisParams,
  result: UvVisComputeResult,
): string {
  const isReflectance =
    params.quantity === 'reflectance_pct' ||
    params.quantity === 'reflectance_frac';
  const isTransmittance =
    params.quantity === 'transmittance_pct' ||
    params.quantity === 'transmittance_frac';

  const conversionDesc = isReflectance
    ? 'os dados de refletância difusa (R) foram convertidos pela função de remissão de Kubelka–Munk, F(R) = (1 − R)²/(2R)'
    : isTransmittance
      ? 'os dados de transmitância (T) foram convertidos em absorbância pela lei de Beer–Lambert, A = −log₁₀(T)'
      : 'o espectro de absorbância (A) foi analisado diretamente conforme a lei de Beer–Lambert';

  const thicknessClause =
    !isReflectance &&
    params.thicknessCm !== null &&
    params.thicknessCm !== undefined &&
    Number.isFinite(params.thicknessCm) &&
    params.thicknessCm > 0
      ? `, adotando caminho óptico d = ${fmtNum(params.thicknessCm, 4)} cm para obtenção do coeficiente de absorção α = ln(10)·A/d`
      : '';

  const preprocessParts: string[] = [];
  if (params.baselineMode !== 'none') {
    preprocessParts.push(
      `correção de linha de base (${formatBaselineLabel(params.baselineMode, 'pt-BR').toLowerCase()})`,
    );
  }
  if (params.smoothing.enabled) {
    preprocessParts.push(
      `suavização polinomial de Savitzky–Golay (janela de ${params.smoothing.window} pontos, ordem ${params.smoothing.polyOrder})`,
    );
  }
  const preprocessClause =
    preprocessParts.length > 0
      ? ` Aplicou-se ${preprocessParts.join(' e ')} ao espectro antes das extrações.`
      : '';

  let taucSentence = '';
  if (result.tauc) {
    const t = result.tauc;
    const info = getTaucTransitionInfo(t.transition);
    const methodClause =
      t.baselineMode === 'makula'
        ? 'empregando o método da interseção com a linha de base linear sub-band-gap proposto por Makuła, Pacia e Macyk (2018)'
        : 'por extrapolação da região linear até o eixo de abscissas (y = 0)';
    taucSentence = ` O band gap óptico (E_g) foi determinado pelo método de Tauc considerando transição ${info.label.toLowerCase()}, ${methodClause}, com regressão linear sobre a janela de ${fmtNum(t.fitRangeEv[0], 2)} a ${fmtNum(t.fitRangeEv[1], 2)} eV (${t.fitPointCount} pontos, R² = ${fmtNum(t.r2, 4)}), resultando em E_g = ${fmtNum(t.bandGapEv, 3)} ± ${fmtNum(t.bandGapUncertaintyEv, 3)} eV.`;
  }

  const peakSentence =
    result.lambdaMaxNm !== null
      ? ` O máximo principal de absorção foi identificado em λ_max = ${fmtNum(result.lambdaMaxNm, 1)} nm.`
      : '';

  return `O espectro UV-Vis da amostra "${sampleName}" (${result.pointCount} pontos válidos) foi processado no software PlotMat, utilizando a constante CODATA 2018 (hc/e = 1239,841984 eV·nm) para conversão de comprimento de onda em energia do fóton (hν). Na preparação óptica, ${conversionDesc}${thicknessClause}.${preprocessClause}${taucSentence}${peakSentence}`;
}
