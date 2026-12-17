import type { CsvLocale } from '../../core/export/index.ts';
import type { ScientificTableData } from '../../core/export/tableExport.ts';
import type { RamanPeakProfile, RamanResult } from './schema.ts';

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

function fmtLocale(
  value: number | null | undefined,
  decimals: number,
  locale: CsvLocale,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '';
  }
  const s = value.toFixed(decimals);
  return locale === 'pt-BR' ? s.replace('.', ',') : s;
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
  snv: 'SNV (média 0, DP 1)',
  reference_peak: 'Pico de referência = 1',
};

const PROFILE_LABEL: Record<RamanPeakProfile, string> = {
  lorentzian: 'Lorentziana',
  gaussian: 'Gaussiana',
  pseudo_voigt: 'Pseudo-Voigt',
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
 * Gera o cabeçalho de metadados comentados (`# `) para arquivos CSV exportados,
 * garantindo reprodutibilidade completa do protocolo aplicado.
 */
export function buildRamanCsvMetadataHeader(
  sampleName: string,
  result: RamanResult,
  locale: CsvLocale = 'pt-BR',
): string[] {
  const p = result.resolvedParams;
  const f = (v: number, dec: number) => fmtLocale(v, dec, locale);
  const lines: string[] = [
    '# PlotMat — Protocolo Reprodutivel de Espectroscopia Raman',
    `# Amostra: ${sampleName}`,
  ];

  if (p.laserWavelengthNm !== null) {
    const evStr =
      result.laserEnergyEv !== null
        ? ` (${f(result.laserEnergyEv, 3)} eV)`
        : '';
    lines.push(`# Laser de excitacao: ${f(p.laserWavelengthNm, 1)} nm${evStr}`);
  } else {
    lines.push('# Laser de excitacao: nao informado');
  }

  lines.push(
    `# Calibracao eixo X (offset): ${p.shiftOffsetCm1 >= 0 ? '+' : ''}${f(p.shiftOffsetCm1, 2)} cm^-1`,
  );

  lines.push(
    p.despiking.enabled
      ? `# Despiking Whitaker-Hayes: ativo (Z = ${f(p.despiking.zThreshold, 1)}; spikes removidos = ${result.despikedCount})`
      : '# Despiking Whitaker-Hayes: inativo',
  );

  if (p.baselineMethod === 'asls') {
    const lambdaStr = `10^${f(p.aslsLambdaExp, p.aslsLambdaExp % 1 === 0 ? 0 : 1)}`;
    lines.push(
      `# Linha de base: AsLS (lambda = ${lambdaStr}; p = ${f(p.aslsP, 4)}; iteracoes = ${p.aslsIterations}; truncar negativos = ${p.clampNegativeAfterBaseline ? 'sim' : 'nao'})`,
    );
  } else if (p.baselineMethod === 'poly_anchor') {
    lines.push(
      `# Linha de base: Polinomial por pontos ancora (grau = ${p.baselinePolyOrder}; ancoras = ${p.baselineAnchorCount}; truncar negativos = ${p.clampNegativeAfterBaseline ? 'sim' : 'nao'})`,
    );
  } else if (p.baselineMethod === 'linear') {
    lines.push(
      `# Linha de base: Linear pelos extremos (truncar negativos = ${p.clampNegativeAfterBaseline ? 'sim' : 'nao'})`,
    );
  } else {
    lines.push('# Linha de base: Nenhuma');
  }

  lines.push(
    p.smoothing.enabled
      ? `# Suavizacao Savitzky-Golay: ativa (janela = ${p.smoothing.windowSize} pontos; ordem = ${p.smoothing.polyOrder})`
      : '# Suavizacao Savitzky-Golay: inativa',
  );

  if (p.normalization === 'reference_peak') {
    lines.push(
      `# Normalizacao: Pico de referencia (${f(p.referencePeakTargetCm1, 1)} +/- ${f(p.referencePeakToleranceCm1, 0)} cm^-1; fator = ${f(result.normalizationFactor, 4)})`,
    );
  } else {
    lines.push(`# Normalizacao: ${NORM_LABEL[p.normalization]}`);
  }

  if (result.deconvolution) {
    const d = result.deconvolution;
    lines.push(
      `# Deconvolucao multi-pico: perfil ${PROFILE_LABEL[d.defaultProfile]}; janela ${f(d.fitMinCm1, 1)}-${f(d.fitMaxCm1, 1)} cm^-1; componentes = ${d.components.length}; R^2 = ${f(d.r2, 5)}; R^2_aj = ${f(d.r2Adjusted, 5)}; RMSE = ${f(d.rmse, 5)}; convergencia = ${d.converged ? 'sim' : 'nao'}`,
    );
  } else {
    lines.push('# Deconvolucao multi-pico: inativa');
  }

  return lines;
}

/**
 * Gera o conteúdo CSV completo da deconvolução multi-pico com cabeçalho de metadados `# `
 * e colunas `raman_shift_cm1`, `experimental`, `fit_envelope`, `residual`, `peak_1`, `peak_2`, ...
 */
export function buildRamanDeconvolutionCsv(
  sampleName: string,
  result: RamanResult,
  locale: CsvLocale = 'pt-BR',
): string | null {
  const deconv = result.deconvolution;
  if (!deconv) return null;

  const sep = locale === 'pt-BR' ? ';' : ',';
  const metaLines = buildRamanCsvMetadataHeader(sampleName, result, locale);
  const peakCols = deconv.components.map((_, idx) => `peak_${idx + 1}`);
  const header = [
    'raman_shift_cm1',
    'experimental',
    'fit_envelope',
    'residual',
    ...peakCols,
  ].join(sep);

  const lines = [...metaLines, header];
  for (let i = 0; i < deconv.shiftCm1.length; i += 1) {
    const row = [
      fmtLocale(deconv.shiftCm1[i], 3, locale),
      fmtLocale(deconv.experimental[i], 6, locale),
      fmtLocale(deconv.fittedEnvelope[i], 6, locale),
      fmtLocale(deconv.residuals[i], 6, locale),
      ...deconv.components.map((c) => fmtLocale(c.curve[i], 6, locale)),
    ];
    lines.push(row.join(sep));
  }

  return locale === 'pt-BR'
    ? `\uFEFF${lines.join('\r\n')}\r\n`
    : `${lines.join('\r\n')}\r\n`;
}

/**
 * Gera texto técnico conciso em português para a seção de Materiais e Métodos
 * descrevendo exatamente o tratamento aplicado ao espectro da amostra.
 */
export function buildRamanMaterialsMethodsText(
  sampleName: string,
  result: RamanResult,
): string {
  const p = result.resolvedParams;
  const sentences: string[] = [];

  const minX = result.shiftCm1.length > 0 ? result.shiftCm1[0] : null;
  const maxX =
    result.shiftCm1.length > 0
      ? result.shiftCm1[result.shiftCm1.length - 1]
      : null;

  const laserPart =
    p.laserWavelengthNm !== null
      ? ` utilizando excitação a ${fmtPt(p.laserWavelengthNm, 0)} nm${
          result.laserEnergyEv !== null
            ? ` (E_L = ${fmtPt(result.laserEnergyEv, 2)} eV)`
            : ''
        }`
      : '';
  const rangePart =
    minX !== null && maxX !== null
      ? ` na faixa espectral de ${fmtPt(minX, 0)} a ${fmtPt(maxX, 0)} cm⁻¹`
      : '';

  sentences.push(
    `O espectro de espectroscopia Raman da amostra "${sampleName}" foi processado no software PlotMat${laserPart}${rangePart}.`,
  );

  if (Math.abs(p.shiftOffsetCm1) > 1e-6) {
    sentences.push(
      `O eixo de deslocamento Raman foi calibrado com deslocamento de ${p.shiftOffsetCm1 > 0 ? '+' : ''}${fmtPt(p.shiftOffsetCm1, 2)} cm⁻¹ previamente ao processamento espectral.`,
    );
  }

  const preSteps: string[] = [];
  if (p.despiking.enabled) {
    preSteps.push(
      `remoção de raios cósmicos pelo algoritmo de Whitaker–Hayes (limiar Z = ${fmtPt(p.despiking.zThreshold, 1)}, com ${result.despikedCount} spike(s) corrigido(s))`,
    );
  }
  if (p.smoothing.enabled) {
    preSteps.push(
      `suavização via filtro de Savitzky–Golay (janela de ${p.smoothing.windowSize} pontos e polinômio de grau ${p.smoothing.polyOrder})`,
    );
  }
  if (preSteps.length > 0) {
    sentences.push(`O pré-processamento incluiu ${preSteps.join(' e ')}.`);
  }

  if (p.baselineMethod === 'asls') {
    const lambdaStr = `10^${fmtPt(p.aslsLambdaExp, p.aslsLambdaExp % 1 === 0 ? 0 : 1)}`;
    sentences.push(
      `O fundo de fluorescência foi removido pelo método de Mínimos Quadrados Assimétricos (AsLS, Eilers & Boelens) com λ = ${lambdaStr}, p = ${fmtPt(p.aslsP, 3)} e ${p.aslsIterations} iterações${p.clampNegativeAfterBaseline ? ', com truncamento de resíduos negativos em zero' : ''}.`,
    );
  } else if (p.baselineMethod === 'poly_anchor') {
    sentences.push(
      `O fundo de fluorescência foi subtraído por ajuste polinomial iterativo de grau ${p.baselinePolyOrder} sobre ${p.baselineAnchorCount} pontos âncora da envoltória inferior${p.clampNegativeAfterBaseline ? ', com truncamento de intensidades negativas em zero' : ''}.`,
    );
  } else if (p.baselineMethod === 'linear') {
    sentences.push(
      `Aplicou-se correção de linha de base linear conectando os extremos do espectro${p.clampNegativeAfterBaseline ? ', truncando valores negativos residuais em zero' : ''}.`,
    );
  }

  if (p.normalization === 'max') {
    sentences.push(
      'Após a subtração da linha de base, o espectro foi normalizado pela intensidade máxima (máximo = 1).',
    );
  } else if (p.normalization === 'area') {
    sentences.push(
      'Após a subtração da linha de base, o espectro foi normalizado pela área integrada total (regra dos trapézios, área = 1).',
    );
  } else if (p.normalization === 'snv') {
    sentences.push(
      'Após a subtração da linha de base, aplicou-se normalização por Variável Normal Padrão (SNV, média nula e desvio padrão unitário).',
    );
  } else if (p.normalization === 'reference_peak') {
    sentences.push(
      `Após a subtração da linha de base, as intensidades foram normalizadas pelo pico de referência em ~${fmtPt(p.referencePeakTargetCm1, 1)} cm⁻¹.`,
    );
  }

  if (result.deconvolution) {
    const d = result.deconvolution;
    sentences.push(
      `A deconvolução multi-pico foi realizada na janela de ${fmtPt(d.fitMinCm1, 0)} a ${fmtPt(d.fitMaxCm1, 0)} cm⁻¹ por regressão não linear de Levenberg–Marquardt utilizando ${d.components.length} componente(s) de perfil ${PROFILE_LABEL[d.defaultProfile]} (R² = ${fmtPt(d.r2, 4)}, R²_aj = ${fmtPt(d.r2Adjusted, 4)}, RMSE = ${fmtPt(d.rmse, 4)}).`,
    );
  }

  if (result.carbonMetrics && result.carbonMetrics.idIgRatio !== null && p.laserWavelengthNm !== null) {
    const cm = result.carbonMetrics;
    const idIg = cm.idIgRatio;
    const laPart =
      cm.crystalliteSizeLaNm !== null
        ? `tamanho médio de cristalito L_a = ${fmtPt(cm.crystalliteSizeLaNm, 1)} nm (Cançado et al., 2006)`
        : '';
    const ldPart =
      cm.defectDistanceLdNm !== null && cm.defectDensityNdCm2 !== null
        ? `distância entre defeitos L_D = ${fmtPt(cm.defectDistanceLdNm, 1)} nm e densidade de defeitos n_D = ${cm.defectDensityNdCm2.toExponential(2).replace('.', ',')} cm⁻² (Cançado et al., 2011, regime de baixos defeitos)`
        : '';
    const parts = [laPart, ldPart].filter(Boolean).join(', ');
    if (parts && idIg !== null) {
      sentences.push(
        `A partir da razão I_D/I_G = ${fmtPt(idIg, 3)} (${cm.source === 'deconvolution' ? 'obtida da deconvolução' : 'obtida dos picos detectados'}), estimou-se ${parts}.`,
      );
    }
  }

  return sentences.join(' ');
}

/**
 * Formata a tabela de componentes da deconvolução multi-pico para Word/Excel (`TSV`)
 * ou LaTeX (`booktabs`).
 */
export function buildRamanDeconvolutionTableData(
  sampleName: string,
  result: RamanResult,
): ScientificTableData {
  const deconv = result.deconvolution;
  const isNorm = result.resolvedParams.normalization !== 'none';
  const rows: string[][] = (deconv?.components ?? []).map((comp, idx) => {
    const assignment =
      comp.suggestedAssignments.length > 0
        ? comp.suggestedAssignments
            .slice(0, 2)
            .map((a) => a.band)
            .join('; ')
        : '—';
    return [
      String(idx + 1),
      fmtPt(comp.centerCm1, 1),
      fmtPt(comp.amplitude, isNorm ? 4 : 2),
      fmtPt(comp.fwhmCm1, 1),
      fmtPt(comp.area, isNorm ? 4 : 1),
      fmtPt(comp.areaFractionPct, 1),
      fmtPt(comp.eta, 2),
      assignment,
    ];
  });

  const notes: string[] = [];
  if (deconv) {
    notes.push(
      `Janela de ajuste: ${fmtPt(deconv.fitMinCm1, 0)}–${fmtPt(deconv.fitMaxCm1, 0)} cm⁻¹; perfil padrão: ${PROFILE_LABEL[deconv.defaultProfile]}; R² = ${fmtPt(deconv.r2, 4)}; R²_aj = ${fmtPt(deconv.r2Adjusted, 4)}; RMSE = ${fmtPt(deconv.rmse, 4)}.`,
    );
  }

  return {
    caption: `Componentes da deconvolução Raman — ${sampleName}`,
    label: 'tab:raman-deconvolucao',
    headers: [
      '#',
      'Centro (cm⁻¹)',
      'Amplitude',
      'FWHM (cm⁻¹)',
      'Área analítica',
      '% Área',
      'η',
      'Atribuição provável',
    ],
    alignments: ['r', 'r', 'r', 'r', 'r', 'r', 'r', 'l'],
    rows,
    notes,
  };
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
    const evPart =
      result.laserEnergyEv !== null
        ? ` (E_L = ${fmtPt(result.laserEnergyEv, 2)} eV)`
        : '';
    notes.push(
      `Laser de excitação: λ = ${fmtPt(result.resolvedParams.laserWavelengthNm, 0)} nm${evPart}.`,
    );
  }

  if (result.peakRatio) {
    const laText =
      result.peakRatio.crystalliteSizeLaNm !== null
        ? `; L_a (Cançado) = ${fmtPt(result.peakRatio.crystalliteSizeLaNm, 1)} nm`
        : '';
    const srcText =
      result.peakRatio.source === 'deconvolution' ? ' [deconvoluído]' : '';
    notes.push(
      `Razão ${result.peakRatio.peak1Label}/${result.peakRatio.peak2Label}${srcText}: I₁/I₂ = ${fmtOptPt(result.peakRatio.intensityRatio, 3)}; A₁/A₂ = ${fmtOptPt(result.peakRatio.areaRatio, 3)}${laText}.`,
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

  if (Math.abs(result.resolvedParams.shiftOffsetCm1) > 1e-6) {
    rows.push([
      'Calibração eixo X',
      'Δx',
      `${result.resolvedParams.shiftOffsetCm1 > 0 ? '+' : ''}${fmtPt(result.resolvedParams.shiftOffsetCm1, 2)}`,
      'cm⁻¹',
    ]);
  }

  if (result.resolvedParams.laserWavelengthNm !== null) {
    rows.push([
      'Laser de excitação',
      'λ_laser',
      fmtPt(result.resolvedParams.laserWavelengthNm, 0),
      'nm',
    ]);
    if (result.laserEnergyEv !== null) {
      rows.push([
        'Energia do laser',
        'E_L',
        fmtPt(result.laserEnergyEv, 3),
        'eV',
      ]);
    }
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
        'Tamanho de cristalito (Cançado 2006)',
        'L_a',
        fmtPt(result.peakRatio.crystalliteSizeLaNm, 1),
        'nm',
      ]);
    }
    if (result.peakRatio.defectDistanceLdNm !== null) {
      rows.push([
        'Distância entre defeitos (Cançado 2011)',
        'L_D',
        fmtPt(result.peakRatio.defectDistanceLdNm, 1),
        'nm',
      ]);
    }
    if (result.peakRatio.defectDensityNdCm2 !== null) {
      rows.push([
        'Densidade de defeitos (Cançado 2011)',
        'n_D',
        result.peakRatio.defectDensityNdCm2.toExponential(2).replace('.', ','),
        'cm⁻²',
      ]);
    }
  }

  if (result.carbonMetrics?.i2dIgRatio !== null && result.carbonMetrics?.i2dIgRatio !== undefined) {
    rows.push([
      'Razão I_2D / I_G',
      'I_2D/I_G',
      fmtPt(result.carbonMetrics.i2dIgRatio, 3),
      'adimensional',
    ]);
    if (result.carbonMetrics.grapheneLayerEstimate) {
      rows.push([
        'Estimativa de camadas (2D/G)',
        'Camadas',
        result.carbonMetrics.grapheneLayerEstimate,
        '—',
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
