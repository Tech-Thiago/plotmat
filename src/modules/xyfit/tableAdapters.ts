import type { CsvLocale } from '../../core/export/index.ts';
import {
  buildLatexTable,
  buildTsvTable,
  type ScientificTableData,
} from '../../core/export/tableExport.ts';
import type {
  GumDistribution,
  RegressionModel,
  RegressionWeighting,
  XyFitMode,
  XyFitResult,
} from './schema.ts';

function fmtPt(v: number | null | undefined, dec = 4): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

function fmtLocale(
  v: number | null | undefined,
  dec: number,
  locale: CsvLocale,
): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '';
  const s = v.toFixed(dec);
  return locale === 'pt-BR' ? s.replace('.', ',') : s;
}

function fmtDofPt(dof: number): string {
  if (!Number.isFinite(dof)) return '∞';
  if (dof > 1000) return '> 1000';
  return dof.toFixed(1).replace('.', ',');
}

function fmtDofExprPt(dof: number): string {
  if (!Number.isFinite(dof)) return 'ν_eff = ∞';
  if (dof > 1000) return 'ν_eff > 1000';
  return `ν_eff = ${dof.toFixed(1).replace('.', ',')}`;
}

function fmtConfPct(p: number): string {
  return (p * 100).toFixed(p === 0.9545 ? 2 : 0).replace('.', ',') + '%';
}

export function formatXyFitModeLabel(mode: XyFitMode): string {
  switch (mode) {
    case 'regression':
      return 'Regressão XY (OLS / WLS)';
    case 'gum_budget':
      return 'Balanço de Incertezas (ISO GUM)';
    case 'propagation':
      return 'Propagação Analítica (ISO GUM)';
  }
}

export function formatRegressionModelLabel(model: RegressionModel): string {
  switch (model) {
    case 'linear':
      return 'Linear (y = a + bx)';
    case 'poly2':
      return 'Quadrático (y = c₀ + c₁x + c₂x²)';
    case 'poly3':
      return 'Cúbico (y = c₀ + c₁x + c₂x² + c₃x³)';
    case 'power':
      return 'Potência (y = A·x^B)';
    case 'exponential':
      return 'Exponencial (y = A·e^{Bx})';
  }
}

export function formatWeightingLabel(weighting: RegressionWeighting): string {
  switch (weighting) {
    case 'none':
      return 'OLS (sem pesos)';
    case 'sigma_y':
      return 'WLS (ponderado por σ_y)';
    case 'effective_xy':
      return 'WLS Efetivo (σ_y + σ_x)';
  }
}

function formatDistributionLabel(
  dist: 'normal_type_a' | GumDistribution,
): string {
  switch (dist) {
    case 'normal_type_a':
      return 'Normal (Tipo A)';
    case 'rectangular':
      return 'Retangular (a/√3)';
    case 'triangular':
      return 'Triangular (a/√6)';
    case 'normal':
      return 'Normal (U/k)';
    case 'direct':
      return 'Direta (u)';
  }
}

/**
 * Cabeçalho de metadados comentados (`# `) para CSV reprodutível do módulo `xyfit`.
 */
export function buildXyFitCsvMetadataHeader(
  sampleName: string,
  result: XyFitResult,
  locale: CsvLocale = 'pt-BR',
): string[] {
  const f = (v: number | null | undefined, d: number) =>
    fmtLocale(v, d, locale);

  const lines: string[] = [
    `# PlotMat — Protocolo Reprodutivel de Ajuste Geral XY & Incerteza (${formatXyFitModeLabel(result.mode)})`,
    `# Amostra: ${sampleName}`,
  ];

  if (result.mode === 'regression' && result.regression) {
    const r = result.regression;
    const p = result.resolvedParams;
    lines.push(
      `# Modelo: ${formatRegressionModelLabel(r.model)} | Ponderacao: ${formatWeightingLabel(r.effectiveWeighting)} | Pontos validos: ${result.pointCount} | Graus de liberdade: ${r.dof}`,
      `# Eixos: X = ${p.xLabel}${p.xUnit ? ` (${p.xUnit})` : ''} | Y = ${p.yLabel}${p.yUnit ? ` (${p.yUnit})` : ''}`,
      `# Equacao ajustada: ${r.equationText}`,
      `# Qualidade: R^2 = ${f(r.r2, 6)} | R^2_adj = ${r.r2Adj !== null ? f(r.r2Adj, 6) : 'N/A'} | RMSE = ${f(r.rmse, 5)}${r.chi2Red !== null ? ` | chi2 = ${f(r.chi2, 4)} | chi2_red = ${f(r.chi2Red, 4)}` : ''}`,
    );
    for (const param of r.parameters) {
      lines.push(
        `# Parametro ${param.symbol}: ${f(param.value, 6)} +/- ${f(param.stdErr, 6)} (IC ${fmtConfPct(r.confidenceLevel)}: +/- ${f(param.confidenceHalfWidth, 6)})`,
      );
    }
  } else if (result.mode === 'gum_budget' && result.gumBudget) {
    const g = result.gumBudget;
    const unitSuffix = g.unit ? ` ${g.unit}` : '';
    lines.push(
      `# Norma: JCGM 100:2008 (ISO GUM) | Mensurando: ${g.measurandName} (${g.measurandSymbol})`,
      `# Melhor estimativa: ${f(g.bestEstimate, 5)}${unitSuffix} | Leituras Tipo A: ${g.readingCount}`,
      `# Incerteza combinada u_c: ${f(g.combinedUncertainty, 5)}${unitSuffix} | nu_eff: ${Number.isFinite(g.effectiveDof) ? f(g.effectiveDof, 2) : 'Infinito'}`,
      `# Incerteza expandida U (${fmtConfPct(g.confidenceLevel)}, k = ${f(g.coverageFactorK, 4)}): ${f(g.expandedUncertainty, 5)}${unitSuffix}`,
    );
  } else if (result.mode === 'propagation' && result.propagation) {
    const pr = result.propagation;
    const unitSuffix = pr.outputUnit ? ` ${pr.outputUnit}` : '';
    lines.push(
      `# Norma: JCGM 100:2008 (ISO GUM — Propagacao Analitica) | Grandeza: ${pr.outputName} (${pr.outputSymbol})`,
      `# Modelo: ${pr.formulaText}`,
      `# Resultado: ${pr.outputSymbol} = ${f(pr.outputValue, 5)} +/- ${f(pr.combinedUncertainty, 5)}${unitSuffix} (u_rel = ${pr.relativeUncertaintyPct !== null ? `${f(pr.relativeUncertaintyPct, 3)}%` : 'N/A'})`,
      `# Incerteza expandida U (${fmtConfPct(pr.confidenceLevel)}, k = ${f(pr.coverageFactorK, 4)}): ${f(pr.expandedUncertainty, 5)}${unitSuffix}`,
    );
  }

  return lines;
}

/**
 * Gera CSV dos dados processados do módulo `xyfit` com cabeçalho `#`.
 */
export function buildXyFitProcessedCsv(
  sampleName: string,
  result: XyFitResult,
  locale: CsvLocale = 'pt-BR',
): string {
  const sep = locale === 'pt-BR' ? ';' : ',';
  const f = (v: number | null | undefined, d = 5) => fmtLocale(v, d, locale);
  const lines = [...buildXyFitCsvMetadataHeader(sampleName, result, locale)];

  if (result.mode === 'regression' && result.regression) {
    lines.push(
      [
        'Ponto',
        'X',
        'Y',
        'Sigma_Y',
        'Sigma_X',
        'Sigma_Efetivo',
        'Y_Predito',
        'Residuo',
        'Residuo_Padronizado_z',
      ].join(sep),
    );
    for (const pt of result.regression.points) {
      lines.push(
        [
          String(pt.index + 1),
          f(pt.x, 5),
          f(pt.y, 5),
          f(pt.sigmaY, 5),
          f(pt.sigmaX, 5),
          f(pt.sigmaEffective, 5),
          f(pt.yPredicted, 5),
          f(pt.residual, 5),
          f(pt.standardizedResidual, 4),
        ].join(sep),
      );
    }
  } else if (result.mode === 'gum_budget' && result.gumBudget) {
    lines.push(
      [
        'Fonte',
        'Tipo',
        'Distribuicao',
        'Valor_Entrada',
        'Divisor',
        'Incerteza_Padrao_u',
        'DOF',
        'Participacao_Variancia_pct',
      ].join(sep),
    );
    for (const c of result.gumBudget.components) {
      lines.push(
        [
          c.name,
          `Tipo ${c.type}`,
          formatDistributionLabel(c.distribution),
          f(c.inputValue, 6),
          f(c.divisor, 5),
          f(c.standardUncertainty, 6),
          Number.isFinite(c.dof) ? f(c.dof, 1) : 'Infinito',
          f(c.varianceSharePct, 2),
        ].join(sep),
      );
    }
  } else if (result.mode === 'propagation' && result.propagation) {
    lines.push(
      [
        'Simbolo',
        'Nome',
        'Valor',
        'Incerteza_Padrao_u',
        'Expoente_ou_Coef',
        'Coef_Sensibilidade_c',
        'Contribuicao_abs_c_u',
        'Participacao_Variancia_pct',
      ].join(sep),
    );
    for (const row of result.propagation.sensitivityRows) {
      lines.push(
        [
          row.symbol,
          row.name,
          f(row.value, 6),
          f(row.standardUncertainty, 6),
          f(row.coefficientOrPower, 4),
          f(row.sensitivityCoeff, 6),
          f(row.contribution, 6),
          f(row.varianceSharePct, 2),
        ].join(sep),
      );
    }
  }

  return lines.join('\n');
}

/**
 * Constrói `ScientificTableData` detalhada para um resultado individual do módulo `xyfit`.
 */
export function buildXyFitDetailsTableData(
  sampleName: string,
  result: XyFitResult,
): ScientificTableData {
  if (result.mode === 'regression' && result.regression) {
    const r = result.regression;
    const rows: string[][] = r.parameters.map((param) => [
      param.label,
      fmtPt(param.value, 4),
      fmtPt(param.stdErr, 4),
      fmtPt(param.scaledParamStdErr, 4),
      `[${fmtPt(param.confidenceInterval[0], 4)}; ${fmtPt(param.confidenceInterval[1], 4)}]`,
    ]);

    const notes: string[] = [
      `Modelo: ${formatRegressionModelLabel(r.model)} (${formatWeightingLabel(r.effectiveWeighting)}).`,
      `R² = ${fmtPt(r.r2, 5)}; R²_adj = ${fmtPt(r.r2Adj, 5)}; RMSE = ${fmtPt(r.rmse, 4)}; N = ${result.pointCount}; ν = ${r.dof}.`,
    ];
    if (r.chi2Red !== null) {
      notes.push(
        `χ² = ${fmtPt(r.chi2, 3)}; χ²_red = ${fmtPt(r.chi2Red, 3)}.`,
      );
    }

    return {
      caption: `Parâmetros da regressão XY (${formatWeightingLabel(r.effectiveWeighting)}) — ${sampleName}`,
      label: 'tab:xyfit-regression',
      headers: [
        'Parâmetro',
        'Estimativa',
        'σ (padrão)',
        'σ escalado',
        `IC ${fmtConfPct(r.confidenceLevel)}`,
      ],
      alignments: ['l', 'r', 'r', 'r', 'r'],
      rows,
      notes,
    };
  }

  if (result.mode === 'gum_budget' && result.gumBudget) {
    const g = result.gumBudget;
    const uStr = g.unit ? ` (${g.unit})` : '';
    const rows: string[][] = g.components.map((c) => [
      c.name,
      `Tipo ${c.type}`,
      formatDistributionLabel(c.distribution),
      fmtPt(c.standardUncertainty, 5),
      fmtDofPt(c.dof),
      `${fmtPt(c.varianceSharePct, 1)}%`,
    ]);

    return {
      caption: `Balanço de incertezas ISO GUM (JCGM 100:2008) — ${sampleName}`,
      label: 'tab:xyfit-gum-budget',
      headers: [
        'Fonte de incerteza',
        'Tipo',
        'Distribuição',
        `u_i${uStr}`,
        'ν_i',
        'Variância (%)',
      ],
      alignments: ['l', 'c', 'l', 'r', 'r', 'r'],
      rows,
      notes: [
        `Resultado: ${g.measurandSymbol} = ${fmtPt(g.bestEstimate, 4)} ± ${fmtPt(g.expandedUncertainty, 4)}${g.unit ? ` ${g.unit}` : ''} (p = ${fmtConfPct(g.confidenceLevel)}, k = ${fmtPt(g.coverageFactorK, 3)}, ${fmtDofExprPt(g.effectiveDof)}).`,
        `Incerteza padrão combinada: u_c = ${fmtPt(g.combinedUncertainty, 5)}${g.unit ? ` ${g.unit}` : ''}.`,
      ],
    };
  }

  const pr = result.propagation!;
  const uOut = pr.outputUnit ? ` (${pr.outputUnit})` : '';
  const rows: string[][] = pr.sensitivityRows.map((row) => [
    `${row.symbol} (${row.name})`,
    `${fmtPt(row.value, 4)}${row.unit ? ` ${row.unit}` : ''}`,
    `${fmtPt(row.standardUncertainty, 5)}${row.unit ? ` ${row.unit}` : ''}`,
    fmtPt(row.sensitivityCoeff, 4),
    fmtPt(row.contribution, 5),
    `${fmtPt(row.varianceSharePct, 1)}%`,
  ]);

  return {
    caption: `Propagação analítica de incertezas (ISO GUM) — ${sampleName}`,
    label: 'tab:xyfit-propagation',
    headers: [
      'Variável',
      'Valor',
      'u(X_i)',
      'c_i = ∂Y/∂X_i',
      `|c_i·u_i|${uOut}`,
      'Variância (%)',
    ],
    alignments: ['l', 'r', 'r', 'r', 'r', 'r'],
    rows,
    notes: [
      `Modelo: ${pr.formulaText}.`,
      `Resultado: ${pr.outputSymbol} = ${fmtPt(pr.outputValue, 4)} ± ${fmtPt(pr.expandedUncertainty, 4)}${pr.outputUnit ? ` ${pr.outputUnit}` : ''} (u_c = ${fmtPt(pr.combinedUncertainty, 4)}, k = ${fmtPt(pr.coverageFactorK, 3)}, p = ${fmtConfPct(pr.confidenceLevel)}).`,
    ],
  };
}

/** Item para tabela comparativa multi-análise do módulo `xyfit`. */
export interface XyFitComparisonEntry {
  sampleName: string;
  result: XyFitResult;
}

/**
 * Constrói `ScientificTableData` comparativa entre múltiplas análises `xyfit`.
 */
export function buildXyFitComparisonTableData(
  entries: readonly XyFitComparisonEntry[],
): ScientificTableData {
  const firstMode = entries[0]?.result.mode ?? 'regression';
  const allSameMode = entries.every((e) => e.result.mode === firstMode);

  if (allSameMode && firstMode === 'regression') {
    const rows = entries.map(({ sampleName, result }) => {
      const r = result.regression!;
      return [
        sampleName,
        formatRegressionModelLabel(r.model),
        formatWeightingLabel(r.effectiveWeighting),
        String(result.pointCount),
        fmtPt(r.r2, 5),
        r.chi2Red !== null ? fmtPt(r.chi2Red, 3) : '—',
        fmtPt(r.rmse, 4),
      ];
    });

    return {
      caption: 'Comparativo de ajustes de regressão XY (OLS / WLS)',
      label: 'tab:xyfit-comparison-regression',
      headers: [
        'Amostra',
        'Modelo',
        'Ponderação',
        'N',
        'R²',
        'χ²_red',
        'RMSE',
      ],
      alignments: ['l', 'l', 'l', 'c', 'r', 'r', 'r'],
      rows,
    };
  }

  if (allSameMode && firstMode === 'gum_budget') {
    const rows = entries.map(({ sampleName, result }) => {
      const g = result.gumBudget!;
      return [
        sampleName,
        `${fmtPt(g.bestEstimate, 4)}${g.unit ? ` ${g.unit}` : ''}`,
        fmtPt(g.combinedUncertainty, 5),
        fmtDofPt(g.effectiveDof),
        fmtPt(g.coverageFactorK, 3),
        fmtPt(g.expandedUncertainty, 4),
        g.dominantSourceName ?? '—',
      ];
    });

    return {
      caption: 'Comparativo de balanços de incerteza ISO GUM (JCGM 100:2008)',
      label: 'tab:xyfit-comparison-gum',
      headers: [
        'Amostra',
        'Estimativa',
        'u_c',
        'ν_eff',
        'k',
        'U',
        'Fonte dominante',
      ],
      alignments: ['l', 'r', 'r', 'r', 'r', 'r', 'l'],
      rows,
    };
  }

  if (allSameMode && firstMode === 'propagation') {
    const rows = entries.map(({ sampleName, result }) => {
      const pr = result.propagation!;
      return [
        sampleName,
        pr.formulaText,
        `${fmtPt(pr.outputValue, 4)}${pr.outputUnit ? ` ${pr.outputUnit}` : ''}`,
        fmtPt(pr.combinedUncertainty, 4),
        pr.relativeUncertaintyPct !== null
          ? `${fmtPt(pr.relativeUncertaintyPct, 2)}%`
          : '—',
        fmtPt(pr.expandedUncertainty, 4),
        pr.dominantVariableSymbol ?? '—',
      ];
    });

    return {
      caption: 'Comparativo de propagação analítica de incertezas (ISO GUM)',
      label: 'tab:xyfit-comparison-propagation',
      headers: [
        'Amostra',
        'Modelo',
        'Y',
        'u_c(Y)',
        'u_rel (%)',
        'U(Y)',
        'Var. dominante',
      ],
      alignments: ['l', 'l', 'r', 'r', 'r', 'r', 'c'],
      rows,
    };
  }

  // Modos mistos
  const rows = entries.map(({ sampleName, result }) => {
    let summary = '—';
    if (result.regression && result.regression.valid) {
      summary = `R² = ${fmtPt(result.regression.r2, 4)}${result.regression.chi2Red !== null ? `; χ²_red = ${fmtPt(result.regression.chi2Red, 3)}` : ''}`;
    } else if (result.gumBudget) {
      const g = result.gumBudget;
      summary = `${g.measurandSymbol} = ${fmtPt(g.bestEstimate, 4)} ± ${fmtPt(g.expandedUncertainty, 4)}${g.unit ? ` ${g.unit}` : ''}`;
    } else if (result.propagation && result.propagation.valid) {
      const pr = result.propagation;
      summary = `${pr.outputSymbol} = ${fmtPt(pr.outputValue, 4)} ± ${fmtPt(pr.expandedUncertainty, 4)}${pr.outputUnit ? ` ${pr.outputUnit}` : ''}`;
    }
    return [
      sampleName,
      formatXyFitModeLabel(result.mode),
      String(result.pointCount),
      summary,
    ];
  });

  return {
    caption: 'Resumo comparativo de análises XY & Incerteza (ISO GUM)',
    label: 'tab:xyfit-comparison',
    headers: ['Amostra', 'Modo', 'N', 'Resultado principal'],
    alignments: ['l', 'l', 'c', 'r'],
    rows,
  };
}

/** Exporta tabela de detalhes diretamente em TSV (Word/Excel). */
export function buildXyFitDetailsTsv(
  sampleName: string,
  result: XyFitResult,
): string {
  return buildTsvTable(buildXyFitDetailsTableData(sampleName, result));
}

/** Exporta tabela de detalhes diretamente em LaTeX (`booktabs` + `escapeLatexCell`). */
export function buildXyFitDetailsLatex(
  sampleName: string,
  result: XyFitResult,
): string {
  return buildLatexTable(buildXyFitDetailsTableData(sampleName, result));
}

/** Exporta tabela comparativa multi-análise diretamente em TSV. */
export function buildXyFitComparisonTsv(
  entries: readonly XyFitComparisonEntry[],
): string {
  return buildTsvTable(buildXyFitComparisonTableData(entries));
}

/** Exporta tabela comparativa multi-análise diretamente em LaTeX. */
export function buildXyFitComparisonLatex(
  entries: readonly XyFitComparisonEntry[],
): string {
  return buildLatexTable(buildXyFitComparisonTableData(entries));
}

/**
 * Gera parágrafo científico pronto para a seção "Materiais e Métodos" (pt-BR)
 * cobrindo os 3 modos do módulo Ajuste Geral XY & Incerteza — ISO GUM.
 */
export function buildXyFitMaterialsMethodsText(
  sampleName: string,
  result: XyFitResult,
): string {
  if (result.mode === 'regression' && result.regression) {
    const r = result.regression;
    if (!r.valid) {
      return `O ajuste de regressão XY para "${sampleName}" não pôde ser concluído devido a dados insuficientes ou matriz normal singular.`;
    }
    const methodPhrase =
      r.effectiveWeighting === 'effective_xy'
        ? 'mínimos quadrados ponderados com variância efetiva iterativa (incorporando incertezas σ_y e σ_x)'
        : r.effectiveWeighting === 'sigma_y'
          ? 'mínimos quadrados ponderados (WLS) utilizando pesos w_i = 1/σ_{y,i}²'
          : 'mínimos quadrados ordinários (OLS)';

    const paramsList = r.parameters
      .map((p) => `${p.symbol} = ${fmtPt(p.value, 4)} ± ${fmtPt(p.stdErr, 4)}`)
      .join(', ');

    const chi2Phrase =
      r.chi2Red !== null
        ? `, qui-quadrado reduzido χ²_red = ${fmtPt(r.chi2Red, 3)} (ν = ${r.dof})`
        : ` (ν = ${r.dof})`;

    return `Os dados experimentais de "${sampleName}" (N = ${result.pointCount} pontos) foram ajustados ao modelo ${formatRegressionModelLabel(r.model)} por ${methodPhrase}, com intervalos de confiança bilaterais de ${fmtConfPct(r.confidenceLevel)} baseados na distribuição t de Student (t = ${fmtPt(r.tFactor, 3)}). Os parâmetros estimados foram ${paramsList}, resultando em coeficiente de determinação R² = ${fmtPt(r.r2, 5)}${chi2Phrase} e erro quadrático médio RMSE = ${fmtPt(r.rmse, 4)}.`;
  }

  if (result.mode === 'gum_budget' && result.gumBudget) {
    const g = result.gumBudget;
    const uStr = g.unit ? ` ${g.unit}` : '';
    const typeAPhrase =
      g.typeAUncertainty !== null
        ? `incerteza Tipo A obtida a partir de N = ${g.readingCount} leituras repetidas (u_A = ${fmtPt(g.typeAUncertainty, 5)}${uStr}, ν_A = ${g.typeADof})`
        : 'valor nominal sem repetibilidade Tipo A';
    const typeBCount = g.components.filter((c) => c.type === 'B').length;
    const dominantPhrase = g.dominantSourceName
      ? ` A fonte dominante foi "${g.dominantSourceName}" (${fmtPt(g.dominantSourceSharePct, 1)}% da variância combinada).`
      : '';

    return `A incerteza de medição de ${g.measurandName} (${g.measurandSymbol}) para "${sampleName}" foi avaliada conforme o Guia para a Expressão da Incerteza de Medição (JCGM 100:2008 / ISO GUM), combinando ${typeAPhrase} com ${typeBCount} fonte(s) de incerteza Tipo B em quadratura. Obteve-se incerteza padrão combinada u_c = ${fmtPt(g.combinedUncertainty, 5)}${uStr} e graus de liberdade efetivos ${fmtDofExprPt(g.effectiveDof)} pela fórmula de Welch–Satterthwaite. Aplicando o fator de abrangência k = ${fmtPt(g.coverageFactorK, 3)} para nível de confiança de ${fmtConfPct(g.confidenceLevel)}, o resultado final foi expresso como ${g.measurandSymbol} = ${fmtPt(g.bestEstimate, 4)} ± ${fmtPt(g.expandedUncertainty, 4)}${uStr}.${dominantPhrase}`;
  }

  const pr = result.propagation!;
  if (!pr.valid) {
    return `A propagação analítica de incertezas para "${sampleName}" não pôde ser concluída devido a parâmetros de entrada inválidos.`;
  }
  const uOut = pr.outputUnit ? ` ${pr.outputUnit}` : '';
  const relPhrase =
    pr.relativeUncertaintyPct !== null
      ? ` (incerteza relativa combinada de ${fmtPt(pr.relativeUncertaintyPct, 2)}%)`
      : '';
  const domPhrase = pr.dominantVariableSymbol
    ? ` A variável com maior contribuição na variância propagada foi ${pr.dominantVariableSymbol} (${fmtPt(pr.dominantVariableSharePct, 1)}%).`
    : '';

  return `A grandeza ${pr.outputName} (${pr.outputSymbol}) referente a "${sampleName}" foi determinada segundo o modelo ${pr.formulaText}, com propagação analítica de incertezas via coeficientes de sensibilidade exatos (c_i = ∂Y/∂X_i) conforme o JCGM 100:2008 (ISO GUM). A partir das ${pr.sensitivityRows.length} variáveis de entrada, obteve-se ${pr.outputSymbol} = ${fmtPt(pr.outputValue, 4)}${uOut} com incerteza padrão combinada u_c = ${fmtPt(pr.combinedUncertainty, 4)}${uOut}${relPhrase}. Considerando graus de liberdade efetivos ${fmtDofExprPt(pr.effectiveDof)} e fator de abrangência k = ${fmtPt(pr.coverageFactorK, 3)} (${fmtConfPct(pr.confidenceLevel)}), a incerteza expandida resultou em U = ${fmtPt(pr.expandedUncertainty, 4)}${uOut}.${domPhrase}`;
}
