import type { CsvLocale } from '../../core/export/index.ts';
import {
  buildLatexTable,
  buildTsvTable,
  escapeLatexCell,
  type ScientificTableData,
} from '../../core/export/tableExport.ts';
import type { KineticsMode, KineticsResult } from './kineticsSchema.ts';

function fmtPt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

function fmtSciPt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  if (v === 0) return '0';
  return v.toExponential(dec).replace('.', ',');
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

function fmtSciLocale(
  v: number | null | undefined,
  dec: number,
  locale: CsvLocale,
): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '';
  const s = v.toExponential(dec);
  return locale === 'pt-BR' ? s.replace('.', ',') : s;
}

export function formatKineticsModeLabel(mode: KineticsMode): string {
  switch (mode) {
    case 'kissinger':
      return 'Kissinger (ASTM E698)';
    case 'isoconversional':
      return 'Isoconversional OFW (ASTM E1641) / KAS';
    case 'avrami':
      return 'Avrami / JMAK (Cristalização Isotérmica)';
  }
}

/**
 * Cabeçalho de metadados comentados (`# `) para CSV reprodutível de Cinética Térmica.
 */
export function buildKineticsCsvMetadataHeader(
  sampleName: string,
  result: KineticsResult,
  locale: CsvLocale = 'pt-BR',
): string[] {
  const f = (v: number | null | undefined, d: number) =>
    fmtLocale(v, d, locale);
  const fSci = (v: number | null | undefined, d: number) =>
    fmtSciLocale(v, d, locale);

  const lines: string[] = [
    `# PlotMat — Protocolo Reprodutivel de Cinetica Termica (${formatKineticsModeLabel(result.mode)})`,
    `# Amostra: ${sampleName}`,
  ];

  if (result.mode === 'kissinger') {
    lines.push(
      `# Taxas analisadas: ${result.pointCount} | Razao beta_max/beta_min: ${f(result.betaRatio, 2)}`,
      `# Energia de ativacao Ea (kJ/mol): ${f(result.eaKjMol, 2)} +/- ${f(result.eaStdErrKjMol, 2)}`,
      `# Fator pre-exponencial A (${result.preExpUnit}): ${fSci(result.preExpA, 3)} | ln(A): ${f(result.lnA, 4)}`,
      `# Qualidade do ajuste: R^2 = ${f(result.r2, 5)} | RMSE = ${f(result.rmse, 5)}`,
    );
  } else if (result.mode === 'isoconversional') {
    lines.push(
      `# Curvas analisadas: ${result.curveCount} | Niveis de conversao alpha: ${result.levels.length} (${f(result.resolvedParams.alphaMin, 2)} a ${f(result.resolvedParams.alphaMax, 2)})`,
      `# Ea OFW media (kJ/mol): ${f(result.meanEaOfw, 2)} +/- ${f(result.stdEaOfw, 2)} (CV = ${f(result.cvOfwPct, 2)}%)`,
      `# Ea KAS media (kJ/mol): ${f(result.meanEaKas, 2)} +/- ${f(result.stdEaKas, 2)} (CV = ${f(result.cvKasPct, 2)}%)`,
      `# Diagnostico de mecanismo: ${result.isMultiStepSuggested ? 'Cinetica multietapa / mecanismo variavel sugerida' : 'Consistente com etapa unica aparente'}`,
    );
  } else {
    lines.push(
      `# Pontos totais: ${result.pointCount} | Pontos na janela de ajuste [${f(result.resolvedParams.fitAlphaMin, 2)}, ${f(result.resolvedParams.fitAlphaMax, 2)}]: ${result.fitPointCount} | t0 (${result.timeUnit}): ${f(result.resolvedParams.inductionTimeT0, 3)}`,
      `# Expoente de Avrami n: ${f(result.avramiN, 4)} +/- ${f(result.avramiNErr, 4)} | k (${result.rateConstantUnit}): ${fSci(result.rateConstantK, 4)} | ln(k): ${f(result.lnK, 4)}`,
      `# Tempo de meia-cristalizacao (${result.timeUnit}): t_1/2 modelo = ${f(result.tHalfModel, 3)} | t_1/2 experimental = ${result.tHalfExperimental !== null ? f(result.tHalfExperimental, 3) : 'N/A'} | R^2 = ${f(result.r2, 5)}`,
    );
  }

  return lines;
}

/**
 * Gera CSV dos dados processados de Cinética Térmica com cabeçalho `#`.
 */
export function buildKineticsProcessedCsv(
  sampleName: string,
  result: KineticsResult,
  locale: CsvLocale = 'pt-BR',
): string {
  const sep = locale === 'pt-BR' ? ';' : ',';
  const f = (v: number | null | undefined, d = 4) => fmtLocale(v, d, locale);
  const lines = [
    ...buildKineticsCsvMetadataHeader(sampleName, result, locale),
  ];

  if (result.mode === 'kissinger') {
    lines.push(
      [
        'Ponto',
        `Beta_${result.resolvedParams.betaUnit}`,
        'Tp_C',
        'Tp_K',
        '1000_sobre_Tp_K-1',
        'ln_beta_sobre_Tp2',
        'ln_Ajustado',
        'Residuo',
      ].join(sep),
    );
    for (const pt of result.points) {
      lines.push(
        [
          String(pt.index + 1),
          f(pt.beta, 3),
          f(pt.tpC, 2),
          f(pt.tpK, 2),
          f(pt.invTp1000, 5),
          f(pt.lnBetaOverTp2, 5),
          f(pt.yFitted, 5),
          f(pt.residual, 5),
        ].join(sep),
      );
    }
  } else if (result.mode === 'isoconversional') {
    lines.push(
      [
        'Alpha',
        'Ea_OFW_kJ_mol',
        'Erro_OFW_kJ_mol',
        'R2_OFW',
        'Ea_KAS_kJ_mol',
        'Erro_KAS_kJ_mol',
        'R2_KAS',
      ].join(sep),
    );
    for (const lv of result.levels) {
      lines.push(
        [
          f(lv.alpha, 2),
          f(lv.eaOfwKjMol, 2),
          f(lv.eaOfwErr, 2),
          f(lv.r2Ofw, 5),
          f(lv.eaKasKjMol, 2),
          f(lv.eaKasErr, 2),
          f(lv.r2Kas, 5),
        ].join(sep),
      );
    }
  } else {
    lines.push(
      [
        'Ponto',
        `Tempo_${result.timeUnit}`,
        `t_eff_${result.timeUnit}`,
        'Fracao_X',
        'X_Predito',
        'Na_Janela',
        'ln_t_eff',
        'ln_menos_ln_1_menos_X',
        'y_Ajustado',
      ].join(sep),
    );
    for (const pt of result.points) {
      lines.push(
        [
          String(pt.index + 1),
          f(pt.time, 4),
          f(pt.tEff, 4),
          f(pt.fraction, 5),
          f(pt.predictedFraction, 5),
          pt.inFitWindow ? 'Sim' : 'Nao',
          f(pt.lnTEff, 5),
          f(pt.lnNegLn1MinusX, 5),
          f(pt.yFitted, 5),
        ].join(sep),
      );
    }
  }

  return lines.join('\n');
}

/**
 * Constrói `ScientificTableData` detalhada para exportação em TSV e LaTeX (`booktabs`).
 */
export function buildKineticsDetailsTableData(
  sampleName: string,
  result: KineticsResult,
): ScientificTableData {
  if (result.mode === 'kissinger') {
    const betaUnitLabel =
      result.resolvedParams.betaUnit === 'K_s' ? 'K/s' : '°C/min';
    const rows = result.points.map((pt) => [
      String(pt.index + 1),
      fmtPt(pt.beta, 2),
      fmtPt(pt.tpC, 2),
      fmtPt(pt.tpK, 2),
      fmtPt(pt.invTp1000, 4),
      fmtPt(pt.lnBetaOverTp2, 4),
    ]);

    return {
      caption: `Análise cinética de Kissinger (ASTM E698) — ${sampleName}`,
      label: 'tab:kinetics-kissinger',
      headers: [
        '#',
        `β (${betaUnitLabel})`,
        'Tp (°C)',
        'Tp (K)',
        '1000/Tp (K⁻¹)',
        'ln(β/Tp²)',
      ],
      alignments: ['c', 'r', 'r', 'r', 'r', 'r'],
      rows,
      notes: [
        `Ea = ${fmtPt(result.eaKjMol, 2)} ± ${fmtPt(result.eaStdErrKjMol, 2)} kJ/mol; A = ${fmtSciPt(result.preExpA, 2)} ${result.preExpUnit} (ln A = ${fmtPt(result.lnA, 2)}); R² = ${fmtPt(result.r2, 5)}.`,
      ],
    };
  }

  if (result.mode === 'isoconversional') {
    const rows = result.levels.map((lv) => [
      fmtPt(lv.alpha, 2),
      `${fmtPt(lv.eaOfwKjMol, 2)} ± ${fmtPt(lv.eaOfwErr, 2)}`,
      fmtPt(lv.r2Ofw, 4),
      `${fmtPt(lv.eaKasKjMol, 2)} ± ${fmtPt(lv.eaKasErr, 2)}`,
      fmtPt(lv.r2Kas, 4),
    ]);

    return {
      caption: `Energia de ativação isoconversional OFW (ASTM E1641) e KAS — ${sampleName}`,
      label: 'tab:kinetics-isoconversional',
      headers: [
        'α',
        'Ea OFW (kJ/mol)',
        'R² OFW',
        'Ea KAS (kJ/mol)',
        'R² KAS',
      ],
      alignments: ['c', 'r', 'r', 'r', 'r'],
      rows,
      notes: [
        `Média OFW: ${fmtPt(result.meanEaOfw, 2)} ± ${fmtPt(result.stdEaOfw, 2)} kJ/mol (CV = ${fmtPt(result.cvOfwPct, 1)}%). Média KAS: ${fmtPt(result.meanEaKas, 2)} ± ${fmtPt(result.stdEaKas, 2)} kJ/mol (CV = ${fmtPt(result.cvKasPct, 1)}%).`,
      ],
    };
  }

  const u = result.timeUnit;
  const rows: string[][] = [
    [
      'Expoente de Avrami (n)',
      `${fmtPt(result.avramiN, 3)} ± ${fmtPt(result.avramiNErr, 3)}`,
    ],
    [
      `Constante cinética (k)`,
      `${fmtSciPt(result.rateConstantK, 3)} ${result.rateConstantUnit}`,
    ],
    ['ln(k)', fmtPt(result.lnK, 4)],
    ['Coeficiente de determinação (R²)', fmtPt(result.r2, 5)],
    ['Tempo de indução (t₀)', `${fmtPt(result.resolvedParams.inductionTimeT0, 2)} ${u}`],
    ['t₁/₂ (modelo Avrami)', `${fmtPt(result.tHalfModel, 2)} ${u}`],
    [
      't₁/₂ (experimental, X = 0,50)',
      result.tHalfExperimental !== null
        ? `${fmtPt(result.tHalfExperimental, 2)} ${u}`
        : '—',
    ],
    [
      'Janela de ajuste (X)',
      `${fmtPt(result.resolvedParams.fitAlphaMin, 2)} – ${fmtPt(result.resolvedParams.fitAlphaMax, 2)} (${result.fitPointCount} pontos)`,
    ],
    ['Interpretação geométrica', result.mechanismHint],
  ];

  return {
    caption: `Parâmetros cinéticos de cristalização isotérmica (Avrami / JMAK) — ${sampleName}`,
    label: 'tab:kinetics-avrami',
    headers: ['Parâmetro', 'Valor'],
    alignments: ['l', 'r'],
    rows,
  };
}

/** Exporta tabela de Cinética Térmica diretamente em TSV (Word/Excel). */
export function buildKineticsDetailsTsv(
  sampleName: string,
  result: KineticsResult,
): string {
  return buildTsvTable(buildKineticsDetailsTableData(sampleName, result));
}

/** Exporta tabela de Cinética Térmica diretamente em LaTeX (`booktabs` + `escapeLatexCell`). */
export function buildKineticsDetailsLatex(
  sampleName: string,
  result: KineticsResult,
): string {
  const table = buildKineticsDetailsTableData(sampleName, result);
  // Garantir uso explícito de escapeLatexCell também em quaisquer metadados auxiliares
  return buildLatexTable({
    ...table,
    caption: table.caption,
  });
}

/** Reexportação conveniente de `escapeLatexCell` para consumidores de Cinética Térmica. */
export { escapeLatexCell };

/**
 * Gera parágrafo científico pronto para a seção "Materiais e Métodos" (pt-BR)
 * cobrindo os 3 modos do motor de Cinética Térmica.
 */
export function buildKineticsMaterialsMethodsText(
  sampleName: string,
  result: KineticsResult,
): string {
  if (result.mode === 'kissinger') {
    const betaUnitLabel =
      result.resolvedParams.betaUnit === 'K_s' ? 'K/s' : '°C/min';
    const betaMin = result.points[0]?.beta;
    const betaMax = result.points[result.points.length - 1]?.beta;
    return `A energia de ativação aparente (Ea) da amostra "${sampleName}" foi determinada pelo método cinético de Kissinger conforme a norma ASTM E698, a partir de ${result.pointCount} taxas de aquecimento distintas entre ${fmtPt(betaMin, 1)} e ${fmtPt(betaMax, 1)} ${betaUnitLabel}. O ajuste linear de ln(β/Tp²) em função de 1/Tp (com R = 8,3145 J/(mol·K)) forneceu Ea = ${fmtPt(result.eaKjMol, 2)} ± ${fmtPt(result.eaStdErrKjMol, 2)} kJ/mol e fator pré-exponencial A = ${fmtSciPt(result.preExpA, 2)} ${result.preExpUnit} (ln A = ${fmtPt(result.lnA, 2)}, R² = ${fmtPt(result.r2, 4)}).`;
  }

  if (result.mode === 'isoconversional') {
    const mechanismText = result.isMultiStepSuggested
      ? `A variação expressiva de Ea(α) ao longo da conversão (CV_KAS = ${fmtPt(result.cvKasPct, 1)}%; variação extremo-a-extremo = ${fmtPt(result.eaVariationPct, 1)}%) indica cinética multietapa ou mudança de mecanismo reacional, não sendo recomendável um modelo cinético de etapa única.`
      : `A estabilidade de Ea(α) ao longo da faixa analisada (CV_KAS = ${fmtPt(result.cvKasPct, 1)}%; CV_OFW = ${fmtPt(result.cvOfwPct, 1)}%) mostra-se consistente com uma degradação controlada por etapa única aparente.`;

    return `A dependência da energia de ativação aparente com o grau de conversão Ea(α) da amostra "${sampleName}" foi investigada por métodos isoconversionais integrais sem modelo prévio (model-free), utilizando ${result.curveCount} taxas de aquecimento na faixa α = ${fmtPt(result.resolvedParams.alphaMin, 2)}–${fmtPt(result.resolvedParams.alphaMax, 2)} (passo ${fmtPt(result.resolvedParams.alphaStep, 2)}). Pelo método de Ozawa–Flynn–Wall (OFW, norma ASTM E1641), obteve-se Ea média de ${fmtPt(result.meanEaOfw, 2)} ± ${fmtPt(result.stdEaOfw, 2)} kJ/mol, enquanto o método de Kissinger–Akahira–Sunose (KAS) forneceu Ea média de ${fmtPt(result.meanEaKas, 2)} ± ${fmtPt(result.stdEaKas, 2)} kJ/mol. ${mechanismText}`;
  }

  const u = result.timeUnit;
  const tHalfExpText =
    result.tHalfExperimental !== null
      ? ` (em comparação a t₁/₂ experimental = ${fmtPt(result.tHalfExperimental, 2)} ${u})`
      : '';
  const t0Text =
    result.resolvedParams.inductionTimeT0 > 0
      ? `, descontado o tempo de indução t₀ = ${fmtPt(result.resolvedParams.inductionTimeT0, 2)} ${u},`
      : '';

  return `A cinética de cristalização isotérmica da amostra "${sampleName}" foi modelada pela equação de Avrami / JMAK (X(t) = 1 − exp[−k(t − t₀)^n]) na janela de conversão relativa X = ${fmtPt(result.resolvedParams.fitAlphaMin, 2)}–${fmtPt(result.resolvedParams.fitAlphaMax, 2)} (${result.fitPointCount} pontos)${t0Text} mediante regressão linear de ln[−ln(1 − X)] versus ln(t − t₀). O ajuste forneceu expoente de Avrami n = ${fmtPt(result.avramiN, 2)} ± ${fmtPt(result.avramiNErr, 2)}, constante de taxa k = ${fmtSciPt(result.rateConstantK, 3)} ${result.rateConstantUnit} (R² = ${fmtPt(result.r2, 4)}) e tempo de meia-cristalização t₁/₂ = ${fmtPt(result.tHalfModel, 2)} ${u}${tHalfExpText}, compatível com ${result.mechanismHint.toLowerCase()}.`;
}
