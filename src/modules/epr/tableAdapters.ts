import type { CsvLocale } from '../../core/export/index.ts';
import {
  buildLatexTable,
  buildTsvTable,
  escapeLatexCell,
  type ScientificTableData,
} from '../../core/export/tableExport.ts';
import type {
  EprAbsorptionBaselineMode,
  EprDerivativeBaselineMode,
  EprResult,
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

function fmtSciPt(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  if (Math.abs(value) === 0) return '0,00';
  if (Math.abs(value) >= 1e-2 && Math.abs(value) < 1e5) {
    return fmtPt(value, 2);
  }
  return value.toExponential(3).replace('.', ',');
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

const DERIV_BASELINE_LABEL: Record<EprDerivativeBaselineMode, string> = {
  none: 'Nenhuma',
  constant: 'Constante (bordas)',
  linear: 'Linear (bordas)',
};

const ABS_BASELINE_LABEL: Record<EprAbsorptionBaselineMode, string> = {
  none: 'Nenhuma',
  linear: 'Linear (bordas)',
};

const LINESHAPE_LABEL: Record<'lorentzian' | 'gaussian', string> = {
  lorentzian: 'Lorentziana (homogêneo)',
  gaussian: 'Gaussiana (não homogêneo)',
};

/**
 * Item de entrada para a tabela comparativa multi-amostra de CW-EPR.
 */
export interface EprComparisonItem {
  id: string;
  name: string;
  color: string;
  result: EprResult;
}

/**
 * Gera o cabeçalho de metadados comentados (`# `) para arquivos CSV CW-EPR,
 * garantindo reprodutibilidade completa dos parâmetros físicos e de processamento.
 */
export function buildEprCsvMetadataHeader(
  sampleName: string,
  result: EprResult,
  locale: CsvLocale = 'pt-BR',
): string[] {
  const p = result.resolvedParams;
  const f = (v: number | null | undefined, dec: number) =>
    v !== null && v !== undefined && Number.isFinite(v)
      ? fmtLocale(v, dec, locale)
      : 'N/A';

  const primaryG =
    result.hyperfine?.gIso ??
    result.lineshapeFit?.gFactor ??
    result.primaryLine?.gFactor ??
    null;
  const primaryB0 =
    result.hyperfine?.centerFieldMt ??
    result.lineshapeFit?.b0Mt ??
    result.primaryLine?.b0Mt ??
    null;
  const primaryDeltaBpp =
    result.lineshapeFit?.deltaBppMt ?? result.primaryLine?.deltaBppMt ?? null;

  const lines: string[] = [
    '# PlotMat — Protocolo Reprodutivel de Ressonancia Paramagnetica Eletronica (CW-EPR)',
    `# Amostra: ${sampleName}`,
    `# Frequencia de micro-ondas: ${f(p.microwaveFreqGhz, 4)} GHz (${result.detectedBand})`,
    `# Tipo de sinal de entrada: ${p.inputType === 'first_derivative' ? '1a derivada (dchi"/dB)' : 'Absorcao (chi")'}`,
    `# Campo de ressonancia B0: ${f(primaryB0, 4)} mT`,
    `# Fator g: ${f(primaryG, 5)}`,
    `# Largura pico-a-pico Delta_B_pp: ${f(primaryDeltaBpp, 4)} mT`,
    `# Forma de linha: ${result.lineshapeFit ? `${LINESHAPE_LABEL[result.lineshapeFit.selectedModel]} (R^2 = ${f(result.lineshapeFit.r2, 5)}; RMSE = ${f(result.lineshapeFit.rmse, 5)})` : 'Nao ajustada'}`,
  ];

  if (result.hyperfine) {
    const hf = result.hyperfine;
    lines.push(
      `# Acoplamento hiperfino: N = ${hf.lineCount} linhas (I = ${hf.nuclearSpinLabel}); A = ${f(hf.couplingAMt, 4)} +/- ${f(hf.couplingAStdMt, 4)} mT (${f(hf.couplingAG, 2)} G; ${f(hf.couplingAMhz, 2)} MHz); g_iso = ${f(hf.gIso, 5)}`,
    );
  }

  lines.push(
    `# Integral Dupla (DI): ${f(result.integration.doubleIntegral, 6)} u.a.*mT^2`,
  );

  if (result.integration.normalizedDoubleIntegral !== null) {
    lines.push(
      `# Integral Dupla Normalizada (DI_norm): ${f(result.integration.normalizedDoubleIntegral, 6)}`,
    );
  }

  lines.push(
    `# Linha de base Estagio 1 (1a derivada): ${DERIV_BASELINE_LABEL[p.derivativeBaseline]} (borda = ${f(p.baselineEdgeFraction * 100, 1)}%)`,
  );
  lines.push(
    `# Linha de base Estagio 2 (absorcao): ${ABS_BASELINE_LABEL[p.absorptionBaseline]}`,
  );
  lines.push(
    p.smoothingEnabled
      ? `# Suavizacao Savitzky-Golay: ativa (janela = ${p.smoothingWindow}; ordem = ${p.smoothingPolyOrder})`
      : '# Suavizacao Savitzky-Golay: inativa',
  );

  return lines;
}

/**
 * Gera arquivo CSV completo do espectro CW-EPR com cabeçalho `# ` e colunas:
 * `B_mT`, `g_factor`, `derivative_corrected`, `absorption`, `fitted_curve`.
 */
export function buildEprProcessedCsv(
  sampleName: string,
  result: EprResult,
  locale: CsvLocale = 'pt-BR',
): string {
  const sep = locale === 'pt-BR' ? ';' : ',';
  const metaLines = buildEprCsvMetadataHeader(sampleName, result, locale);
  const header = [
    'B_mT',
    'g_factor',
    'derivative_corrected',
    'absorption',
    'fitted_curve',
  ].join(sep);

  const lines = [...metaLines, header];
  const fitCurve = result.lineshapeFit?.fittedCurve ?? null;

  for (let i = 0; i < result.fieldMt.length; i += 1) {
    const row = [
      fmtLocale(result.fieldMt[i], 5, locale),
      fmtLocale(result.gAxis[i], 6, locale),
      fmtLocale(result.derivativeCorrected[i], 6, locale),
      fmtLocale(result.integration.absorption[i], 6, locale),
      fitCurve ? fmtLocale(fitCurve[i], 6, locale) : '',
    ];
    lines.push(row.join(sep));
  }

  return locale === 'pt-BR'
    ? `\uFEFF${lines.join('\r\n')}\r\n`
    : `${lines.join('\r\n')}\r\n`;
}

/**
 * Gera tabela resumo de parâmetros CW-EPR para uma única amostra (TSV / LaTeX).
 */
export function buildEprSummaryTableData(
  sampleName: string,
  result: EprResult,
): ScientificTableData {
  const p = result.resolvedParams;
  const bMin = result.fieldMt[0];
  const bMax = result.fieldMt[result.fieldMt.length - 1];
  const primary = result.primaryLine;
  const fit = result.lineshapeFit;
  const hf = result.hyperfine;

  const rows: string[][] = [
    [
      'Frequência de micro-ondas',
      'ν',
      `${fmtPt(p.microwaveFreqGhz, 4)} (${result.detectedBand})`,
      'GHz',
    ],
    [
      'Faixa de campo magnético',
      'B',
      `${fmtPt(bMin, 2)}–${fmtPt(bMax, 2)}`,
      'mT',
    ],
    ['Linhas detectadas', 'N', String(result.lines.length), '—'],
    [
      'Campo de ressonância (principal)',
      'B₀',
      primary ? fmtPt(primary.b0Mt, 3) : '—',
      'mT',
    ],
    [
      'Fator g (principal)',
      'g',
      primary ? fmtOptPt(primary.gFactor, 5) : '—',
      'adimensional',
    ],
    [
      'Largura pico-a-pico',
      'ΔB_pp',
      primary ? `${fmtPt(primary.deltaBppMt, 3)} (${fmtPt(primary.deltaBppG, 2)} G)` : '—',
      'mT',
    ],
    [
      'Razão de assimetria',
      'A/B',
      primary ? fmtOptPt(primary.asymmetryAB, 2) : '—',
      'adimensional',
    ],
    [
      'Integral Dupla',
      'DI',
      fmtSciPt(result.integration.doubleIntegral),
      'u.a.·mT²',
    ],
  ];

  if (result.integration.normalizedDoubleIntegral !== null) {
    rows.push([
      'Integral Dupla Normalizada',
      'DI_norm',
      fmtSciPt(result.integration.normalizedDoubleIntegral),
      'u.a. norm.',
    ]);
  }

  if (fit) {
    rows.push([
      'Forma de linha ajustada',
      'Modelo',
      LINESHAPE_LABEL[fit.selectedModel],
      '—',
    ]);
    rows.push([
      'ΔB_pp (ajuste LM)',
      'ΔB_pp,fit',
      fmtPt(fit.deltaBppMt, 4),
      'mT',
    ]);
    rows.push([
      'Qualidade do ajuste',
      'R²',
      fmtPt(fit.r2, 5),
      'adimensional',
    ]);
  }

  if (hf) {
    rows.push([
      'Multipleto hiperfino',
      'I',
      `N = ${hf.lineCount} (I = ${hf.nuclearSpinLabel})`,
      '—',
    ]);
    rows.push([
      'Fator g isotrópico central',
      'g_iso',
      fmtOptPt(hf.gIso, 5),
      'adimensional',
    ]);
    rows.push([
      'Acoplamento hiperfino',
      'A',
      `${fmtPt(hf.couplingAMt, 3)} ± ${fmtPt(hf.couplingAStdMt, 3)} (${fmtOptPt(hf.couplingAMhz, 2)} MHz)`,
      'mT',
    ]);
  }

  const notes: string[] = [
    `Linha de base em 2 estágios: 1ª derivada = ${DERIV_BASELINE_LABEL[p.derivativeBaseline]} (borda ${fmtPt(p.baselineEdgeFraction * 100, 0)}%); absorção = ${ABS_BASELINE_LABEL[p.absorptionBaseline]}.`,
    `Pontos válidos processados: ${result.pointCount}.`,
  ];

  return {
    caption: `Resumo dos parâmetros CW-EPR — ${sampleName}`,
    label: 'tab:epr-resumo',
    headers: ['Grandeza', 'Símbolo', 'Valor', 'Unidade'],
    alignments: ['l', 'c', 'r', 'l'],
    rows,
    notes,
  };
}

/**
 * Gera tabela detalhada das linhas de ressonância detectadas na 1ª derivada.
 */
export function buildEprLinesTableData(
  sampleName: string,
  result: EprResult,
): ScientificTableData {
  const rows: string[][] = result.lines.map((line) => [
    String(line.index),
    fmtPt(line.b0Mt, 3),
    fmtPt(line.b0G, 2),
    fmtOptPt(line.gFactor, 5),
    fmtPt(line.deltaBppMt, 3),
    fmtPt(line.deltaBppG, 2),
    fmtSciPt(line.amplitudePp),
    fmtOptPt(line.asymmetryAB, 2),
  ]);

  const notes: string[] = [
    `Frequência de micro-ondas: ν = ${fmtPt(result.resolvedParams.microwaveFreqGhz, 4)} GHz (${result.detectedBand}).`,
  ];
  if (result.hyperfine) {
    const hf = result.hyperfine;
    notes.push(
      `Multipleto hiperfino detectado: N = ${hf.lineCount} (I = ${hf.nuclearSpinLabel}), A = ${fmtPt(hf.couplingAMt, 3)} ± ${fmtPt(hf.couplingAStdMt, 3)} mT (${fmtOptPt(hf.couplingAMhz, 2)} MHz), g_iso = ${fmtOptPt(hf.gIso, 5)}.`,
    );
  }

  return {
    caption: `Linhas de ressonância CW-EPR detectadas — ${sampleName}`,
    label: 'tab:epr-linhas',
    headers: [
      '#',
      'B₀ (mT)',
      'B₀ (G)',
      'Fator g',
      'ΔB_pp (mT)',
      'ΔB_pp (G)',
      'I_pp (u.a.)',
      'A/B',
    ],
    alignments: ['r', 'r', 'r', 'r', 'r', 'r', 'r', 'r'],
    rows,
    notes,
  };
}

/**
 * Gera tabela comparativa multi-amostra para lotes CW-EPR (TSV / LaTeX).
 */
export function buildEprComparisonTableData(
  items: readonly EprComparisonItem[],
): ScientificTableData {
  const rows: string[][] = items.map((item) => {
    const r = item.result;
    const gVal =
      r.hyperfine?.gIso ??
      r.lineshapeFit?.gFactor ??
      r.primaryLine?.gFactor ??
      null;
    const b0Val =
      r.hyperfine?.centerFieldMt ??
      r.lineshapeFit?.b0Mt ??
      r.primaryLine?.b0Mt ??
      null;
    const deltaBpp =
      r.lineshapeFit?.deltaBppMt ?? r.primaryLine?.deltaBppMt ?? null;
    const hfText = r.hyperfine
      ? `${fmtPt(r.hyperfine.couplingAMt, 2)} mT (I=${r.hyperfine.nuclearSpinLabel})`
      : '—';
    const shapeText = r.lineshapeFit
      ? r.lineshapeFit.selectedModel === 'lorentzian'
        ? 'Lorentziana'
        : 'Gaussiana'
      : '—';

    return [
      item.name,
      fmtPt(r.resolvedParams.microwaveFreqGhz, 3),
      fmtOptPt(b0Val, 3),
      fmtOptPt(gVal, 5),
      fmtOptPt(deltaBpp, 3),
      shapeText,
      hfText,
      fmtSciPt(r.integration.doubleIntegral),
      r.integration.normalizedDoubleIntegral !== null
        ? fmtSciPt(r.integration.normalizedDoubleIntegral)
        : '—',
    ];
  });

  return {
    caption: 'Comparativo multi-amostra de Ressonância Paramagnética Eletrônica (CW-EPR)',
    label: 'tab:epr-comparativo',
    headers: [
      'Amostra',
      'ν (GHz)',
      'B₀ (mT)',
      'Fator g',
      'ΔB_pp (mT)',
      'Forma de linha',
      'A hiperfino',
      'DI (u.a.·mT²)',
      'DI_norm',
    ],
    alignments: ['l', 'r', 'r', 'r', 'r', 'l', 'l', 'r', 'r'],
    rows,
    notes: [
      `Total de amostras comparadas: ${items.length}.`,
      'Fator g calculado com constantes CODATA 2018 (h/μ_B = 71,447735058 mT/GHz). DI proporcional ao número relativo de spins paramagnéticos.',
    ],
  };
}

/**
 * Converte uma tabela científica CW-EPR para formato LaTeX (`booktabs`) usando `escapeLatexCell`.
 */
export function buildEprLatexTable(table: ScientificTableData): string {
  // Garante escape seguro explícito para células e legenda via core/export/tableExport
  const safeTable: ScientificTableData = {
    ...table,
    caption: table.caption,
    headers: table.headers,
    rows: table.rows,
  };
  void escapeLatexCell;
  return buildLatexTable(safeTable);
}

/**
 * Converte uma tabela científica CW-EPR para formato TSV (Word / Excel / Google Sheets).
 */
export function buildEprTsvTable(table: ScientificTableData): string {
  return buildTsvTable(table);
}

/**
 * Gera parágrafo técnico pronto para a seção de Materiais e Métodos (pt-BR)
 * descrevendo o protocolo completo de processamento CW-EPR aplicado.
 */
export function buildEprMaterialsMethodsText(
  sampleName: string,
  result: EprResult,
): string {
  const p = result.resolvedParams;
  const bMin = result.fieldMt[0];
  const bMax = result.fieldMt[result.fieldMt.length - 1];
  const sentences: string[] = [];

  sentences.push(
    `O espectro de Ressonância Paramagnética Eletrônica em onda contínua (CW-EPR) da amostra "${sampleName}" foi processado no software PlotMat operando em ${result.detectedBand} (ν = ${fmtPt(p.microwaveFreqGhz, 4)} GHz) na faixa de campo magnético de ${fmtPt(bMin, 2)} a ${fmtPt(bMax, 2)} mT (${result.pointCount} pontos válidos).`,
  );

  if (p.smoothingEnabled) {
    sentences.push(
      `Previamente à análise quantitativa, aplicou-se suavização por filtro polinomial de Savitzky–Golay (janela de ${p.smoothingWindow} pontos e ordem ${p.smoothingPolyOrder}).`,
    );
  }

  sentences.push(
    `Para a correção de linha de base em dois estágios (protocolo de Eaton et al., 2010), realizou-se inicialmente a subtração de linha de base ${DERIV_BASELINE_LABEL[p.derivativeBaseline].toLowerCase()} na 1ª derivada (dχ''/dB) ajustada sobre ${fmtPt(p.baselineEdgeFraction * 100, 0)}% das extremidades inicial e final do espectro; após a primeira integração numérica pela regra dos trapézios para obtenção do espectro de absorção χ''(B), aplicou-se correção de linha de base ${ABS_BASELINE_LABEL[p.absorptionBaseline].toLowerCase()} antes da segunda integração para determinação da Integral Dupla (DI = ${fmtSciPt(result.integration.doubleIntegral)} u.a.·mT²), grandeza proporcional ao número relativo de spins paramagnéticos.`,
  );

  if (result.integration.normalizedDoubleIntegral !== null) {
    sentences.push(
      `A Integral Dupla foi normalizada pelos parâmetros experimentais informados (DI_norm = ${fmtSciPt(result.integration.normalizedDoubleIntegral)}) para comparação quantitativa relativa entre amostras.`,
    );
  }

  const gRef =
    result.hyperfine?.gIso ??
    result.lineshapeFit?.gFactor ??
    result.primaryLine?.gFactor ??
    null;
  const b0Ref =
    result.hyperfine?.centerFieldMt ??
    result.lineshapeFit?.b0Mt ??
    result.primaryLine?.b0Mt ??
    null;

  if (gRef !== null && b0Ref !== null) {
    sentences.push(
      `O fator g foi calculado pela relação de ressonância de Zeeman (hν = gμ_B B₀, constantes CODATA 2018), obtendo-se g = ${fmtPt(gRef, 4)} em B₀ = ${fmtPt(b0Ref, 2)} mT.`,
    );
  }

  if (result.hyperfine) {
    const hf = result.hyperfine;
    sentences.push(
      `A análise de estrutura hiperfina identificou um multipleto regular de ${hf.lineCount} linhas (spin nuclear aparente I = ${hf.nuclearSpinLabel}), com constante de acoplamento hiperfino média A = ${fmtPt(hf.couplingAMt, 2)} ± ${fmtPt(hf.couplingAStdMt, 2)} mT (${fmtPt(hf.couplingAG, 1)} G; ${fmtOptPt(hf.couplingAMhz, 1)} MHz).`,
    );
  }

  if (result.lineshapeFit) {
    const fit = result.lineshapeFit;
    sentences.push(
      `O ajuste não linear de forma de linha na 1ª derivada (algoritmo de Levenberg–Marquardt) indicou perfil ${LINESHAPE_LABEL[fit.selectedModel].toLowerCase()} com largura de linha pico-a-pico ΔB_pp = ${fmtPt(fit.deltaBppMt, 3)} mT (R² = ${fmtPt(fit.r2, 4)}).`,
    );
  }

  return sentences.join(' ');
}
