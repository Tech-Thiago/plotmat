import type { CsvLocale } from '../../core/export/index.ts';
import {
  buildLatexTable,
  buildTsvTable,
  type ScientificTableData,
} from '../../core/export/tableExport.ts';
import {
  ASTM_D1200_FORD_CUPS,
  type AstmD1200PointStatus,
  type ViscometryResult,
  type ViscometryVerdict,
} from './schema.ts';

function fmtPt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

function fmtSmartPt(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs === 0) return '0';
  if (abs >= 1000) return v.toFixed(1).replace('.', ',');
  if (abs >= 10) return v.toFixed(2).replace('.', ',');
  if (abs >= 0.1) return v.toFixed(3).replace('.', ',');
  return v.toExponential(2).replace('.', ',');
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

export function formatVerdictLabel(verdict: ViscometryVerdict): string {
  switch (verdict) {
    case 'conforme':
      return 'Conforme';
    case 'atencao':
      return 'Atenção';
    case 'critico':
      return 'Crítico';
  }
}

export function formatAstmStatusLabel(status: AstmD1200PointStatus): string {
  switch (status) {
    case 'ok':
      return 'Conforme';
    case 'below_range':
      return 'Abaixo de t_min';
    case 'above_range':
      return 'Acima de t_max';
    case 'unphysical':
      return 'Inválido (t ≤ t₀)';
    case 'not_applicable':
      return 'N/A';
  }
}

/**
 * Cabeçalho de metadados comentados (`# `) para CSV reprodutível de Viscosimetria.
 */
export function buildViscometryCsvMetadataHeader(
  sampleName: string,
  result: ViscometryResult,
  locale: CsvLocale = 'pt-BR',
): string[] {
  const f = (v: number | null | undefined, d: number) =>
    fmtLocale(v, d, locale);
  const cupLabel =
    result.resolvedParams.fordCupOrifice !== 'none'
      ? ASTM_D1200_FORD_CUPS[result.resolvedParams.fordCupOrifice].label
      : 'Nao especificado';

  const lines: string[] = [
    '# PlotMat — Protocolo Reprodutivel de Viscosimetria (ASTM D1200 & Arrhenius)',
    `# Amostra: ${sampleName}`,
    `# Veredito da Auditoria: ${formatVerdictLabel(result.verdict)}`,
    `# Copo Ford (ASTM D1200): ${cupLabel}`,
    `# Pontos validos: ${result.pointCount}`,
    `# Viscosidade dinamica media (cP): ${f(result.meanViscosityCp, 3)}${result.stdViscosityCp !== null ? ` +/- ${f(result.stdViscosityCp, 3)} (CV = ${f(result.cvViscosityPct, 2)}%)` : ''}`,
    `# Viscosidade cinematica media (cSt): ${f(result.meanKinematicCSt, 3)}`,
    `# Densidade media (g/cm^3): ${f(result.meanDensityGCm3, 4)}`,
    `# Temperatura (C): ${f(result.minTempC, 2)} a ${f(result.maxTempC, 2)} (media = ${f(result.meanTempC, 2)}; Delta_T = ${f(result.tempSpanC, 2)})`,
  ];

  if (result.meanEffluxTimeS !== null) {
    const stdPart =
      result.stdEffluxTimeS !== null ? ` +/- ${f(result.stdEffluxTimeS, 2)}` : '';
    const astmStr =
      result.astmCompliance.isCompliant === true
        ? 'Conforme'
        : result.astmCompliance.isCompliant === false
          ? `Fora da faixa (${result.astmCompliance.belowRangeCount} abaixo, ${result.astmCompliance.aboveRangeCount} acima)`
          : 'N/A';
    lines.push(
      `# Tempo de escoamento medio (s): ${f(result.meanEffluxTimeS, 2)}${stdPart} | ASTM D1200: ${astmStr}`,
    );
  }

  if (result.formulaConsistency.checkedCount > 0) {
    lines.push(
      `# Conferencia ASTM D1200 vs CSV: erro medio = ${f(result.formulaConsistency.meanRelativeErrorPct, 2)}% | erro max = ${f(result.formulaConsistency.maxRelativeErrorPct, 2)}%`,
    );
  }

  if (result.outlierIndices.length > 0) {
    lines.push(
      `# Outliers detectados (indices 1-based): ${result.outlierIndices.map((i) => i + 1).join(', ')}`,
    );
  }

  if (result.arrheniusValid && result.arrhenius) {
    const a = result.arrhenius;
    lines.push(
      `# Arrhenius: E_a = ${f(a.activationEnergyKjMol, 3)} +/- ${f(a.activationEnergyStdErrKjMol, 3)} kJ/mol | eta_0 = ${f(a.preExponentialEta0Cp, 6)} cP | R^2 = ${f(a.r2, 5)} | eta(${f(a.referenceTempC, 1)} C) = ${f(a.etaAtRefTempCp, 3)} cP`,
    );
  }

  return lines;
}

/**
 * Gera CSV dos dados processados de Viscosimetria com cabeçalho `#`.
 */
export function buildViscometryProcessedCsv(
  sampleName: string,
  result: ViscometryResult,
  locale: CsvLocale = 'pt-BR',
): string {
  const sep = locale === 'pt-BR' ? ';' : ',';
  const f = (v: number | null | undefined, d = 4) => fmtLocale(v, d, locale);
  const lines = [
    ...buildViscometryCsvMetadataHeader(sampleName, result, locale),
    [
      'Ponto',
      'Temperatura_C',
      'Temperatura_K',
      'Tempo_Escoamento_s',
      'Densidade_g_cm3',
      'Viscosidade_Cinematica_cSt',
      'Viscosidade_Dinamica_cP',
      'Viscosidade_Dinamica_Pa_s',
      'Status_ASTM_D1200',
      'Outlier',
    ].join(sep),
  ];

  for (const pt of result.points) {
    lines.push(
      [
        String(pt.index + 1),
        f(pt.tempC, 2),
        f(pt.tempK, 2),
        f(pt.effluxTimeS, 2),
        f(pt.densityGCm3, 4),
        f(pt.kinematicViscosityCSt, 3),
        f(pt.dynamicViscosityCp, 3),
        f(pt.dynamicViscosityPaS, 6),
        formatAstmStatusLabel(pt.astmStatus),
        pt.isOutlier ? 'Sim' : 'Nao',
      ].join(sep),
    );
  }

  return lines.join('\n');
}

/**
 * Constrói `ScientificTableData` detalhada de um ensaio individual de Viscosimetria.
 */
export function buildViscometryDetailsTableData(
  sampleName: string,
  result: ViscometryResult,
): ScientificTableData {
  const cupLabel =
    result.resolvedParams.fordCupOrifice !== 'none'
      ? ASTM_D1200_FORD_CUPS[result.resolvedParams.fordCupOrifice].label
      : 'Não especificado';

  const rows: string[][] = result.points.map((pt) => [
    String(pt.index + 1),
    fmtPt(pt.tempC, 2),
    pt.effluxTimeS !== null ? fmtPt(pt.effluxTimeS, 2) : '—',
    fmtPt(pt.densityGCm3, 3),
    fmtPt(pt.kinematicViscosityCSt, 2),
    fmtPt(pt.dynamicViscosityCp, 2),
    `${formatAstmStatusLabel(pt.astmStatus)}${pt.isOutlier ? ' (Outlier)' : ''}`,
  ]);

  const notes: string[] = [
    `Copo: ${cupLabel}. Veredito: ${formatVerdictLabel(result.verdict)}.`,
    `Viscosidade dinâmica média: ${fmtPt(result.meanViscosityCp, 2)}${result.stdViscosityCp !== null ? ` ± ${fmtPt(result.stdViscosityCp, 2)}` : ''} cP${result.cvViscosityPct !== null ? ` (CV = ${fmtPt(result.cvViscosityPct, 2)}%)` : ''}.`,
  ];

  if (result.arrheniusValid && result.arrhenius) {
    const a = result.arrhenius;
    notes.push(
      `Arrhenius: E_a = ${fmtPt(a.activationEnergyKjMol, 2)} ± ${fmtPt(a.activationEnergyStdErrKjMol, 2)} kJ/mol, R² = ${fmtPt(a.r2, 4)}, η(${fmtPt(a.referenceTempC, 1)} °C) = ${fmtPt(a.etaAtRefTempCp, 2)} cP.`,
    );
  }

  return {
    caption: `Resultados de viscosimetria — ${sampleName}`,
    label: 'tab:viscometry-details',
    headers: [
      '#',
      'T (°C)',
      't (s)',
      'ρ (g/cm³)',
      'ν (cSt)',
      'η (cP)',
      'ASTM D1200',
    ],
    alignments: ['c', 'r', 'r', 'r', 'r', 'r', 'l'],
    rows,
    notes,
  };
}

/** Item para tabela comparativa multi-ensaio de Viscosimetria. */
export interface ViscometryComparisonEntry {
  sampleName: string;
  result: ViscometryResult;
}

/**
 * Constrói `ScientificTableData` comparativa entre múltiplos ensaios de Viscosimetria.
 */
export function buildViscometryComparisonTableData(
  entries: readonly ViscometryComparisonEntry[],
): ScientificTableData {
  const rows: string[][] = entries.map(({ sampleName, result }) => {
    const cup =
      result.resolvedParams.fordCupOrifice !== 'none'
        ? `Nº ${result.resolvedParams.fordCupOrifice}`
        : '—';
    const etaMeanStr =
      result.stdViscosityCp !== null
        ? `${fmtPt(result.meanViscosityCp, 2)} ± ${fmtPt(result.stdViscosityCp, 2)}`
        : fmtPt(result.meanViscosityCp, 2);
    const cvStr =
      result.cvViscosityPct !== null ? `${fmtPt(result.cvViscosityPct, 2)}%` : '—';
    const tempStr =
      result.tempSpanC < 0.05
        ? fmtPt(result.meanTempC, 1)
        : `${fmtPt(result.minTempC, 1)}–${fmtPt(result.maxTempC, 1)}`;
    const eaStr =
      result.arrheniusValid && result.arrhenius
        ? `${fmtPt(result.arrhenius.activationEnergyKjMol, 2)} (R²=${fmtPt(result.arrhenius.r2, 4)})`
        : '—';

    return [
      sampleName,
      cup,
      String(result.pointCount),
      tempStr,
      etaMeanStr,
      cvStr,
      eaStr,
      formatVerdictLabel(result.verdict),
    ];
  });

  return {
    caption: 'Resumo comparativo de ensaios de viscosimetria (ASTM D1200 & Arrhenius)',
    label: 'tab:viscometry-comparison',
    headers: [
      'Amostra / Ensaio',
      'Copo Ford',
      'N',
      'T (°C)',
      'η média (cP)',
      'CV (%)',
      'E_a (kJ/mol)',
      'Veredito',
    ],
    alignments: ['l', 'c', 'c', 'r', 'r', 'r', 'r', 'c'],
    rows,
    notes: [
      'Valores de viscosidade dinâmica η reportados como média ± desvio-padrão amostral (cP = mPa·s).',
      'Energia de ativação E_a calculada via regressão linear de Arrhenius (ln η vs. 1/T) apenas para ensaios com N ≥ 3 e ΔT ≥ 5 °C.',
    ],
  };
}

/** Exporta tabela de detalhes diretamente em TSV (Word/Excel). */
export function buildViscometryDetailsTsv(
  sampleName: string,
  result: ViscometryResult,
): string {
  return buildTsvTable(buildViscometryDetailsTableData(sampleName, result));
}

/** Exporta tabela de detalhes diretamente em LaTeX (`booktabs` + `escapeLatexCell`). */
export function buildViscometryDetailsLatex(
  sampleName: string,
  result: ViscometryResult,
): string {
  return buildLatexTable(buildViscometryDetailsTableData(sampleName, result));
}

/** Exporta tabela comparativa multi-ensaio diretamente em TSV. */
export function buildViscometryComparisonTsv(
  entries: readonly ViscometryComparisonEntry[],
): string {
  return buildTsvTable(buildViscometryComparisonTableData(entries));
}

/** Exporta tabela comparativa multi-ensaio diretamente em LaTeX. */
export function buildViscometryComparisonLatex(
  entries: readonly ViscometryComparisonEntry[],
): string {
  return buildLatexTable(buildViscometryComparisonTableData(entries));
}

/**
 * Gera parágrafo científico pronto para seção de "Materiais e Métodos" (pt-BR)
 * descrevendo o ensaio em Copo Ford (ASTM D1200), controle de replicatas e Arrhenius.
 */
export function buildViscometryMaterialsMethodsText(
  sampleName: string,
  result: ViscometryResult,
): string {
  const cupSpec =
    result.resolvedParams.fordCupOrifice !== 'none'
      ? ASTM_D1200_FORD_CUPS[result.resolvedParams.fordCupOrifice]
      : null;

  const cupPhrase = cupSpec
    ? `em ${cupSpec.label} (diâmetro de orifício de ${fmtPt(cupSpec.orificeDiameterMm, 2)} mm; faixa normativa de ${cupSpec.minTimeS} a ${cupSpec.maxTimeS} s; equação ${cupSpec.equationText}) conforme a norma ASTM D1200`
    : 'por viscosimetria de escoamento conforme a norma ASTM D1200';

  const tempPhrase =
    result.tempSpanC < 0.5
      ? `a temperatura controlada de ${fmtPt(result.meanTempC, 2)} °C (ΔT = ${fmtPt(result.tempSpanC, 2)} °C)`
      : `na faixa térmica de ${fmtPt(result.minTempC, 1)} a ${fmtPt(result.maxTempC, 1)} °C (ΔT = ${fmtPt(result.tempSpanC, 1)} °C)`;

  const replicatePhrase =
    result.stdViscosityCp !== null && result.cvViscosityPct !== null
      ? `A partir de N = ${result.pointCount} medições (densidade média ρ = ${fmtPt(result.meanDensityGCm3, 3)} g/cm³), obteve-se viscosidade dinâmica média de η = ${fmtPt(result.meanViscosityCp, 2)} ± ${fmtPt(result.stdViscosityCp, 2)} cP (CV = ${fmtPt(result.cvViscosityPct, 2)}%; viscosidade cinemática média ν = ${fmtPt(result.meanKinematicCSt, 2)} cSt).`
      : `A partir de N = ${result.pointCount} medição(ões) (ρ = ${fmtPt(result.meanDensityGCm3, 3)} g/cm³), obteve-se viscosidade dinâmica de η = ${fmtPt(result.meanViscosityCp, 2)} cP (ν = ${fmtPt(result.meanKinematicCSt, 2)} cSt).`;

  const auditPhrase =
    result.verdict === 'conforme'
      ? 'A auditoria técnica confirmou plena conformidade com os critérios da ASTM D1200 e controle estatístico de repetibilidade.'
      : `A auditoria técnica classificou o ensaio com status "${formatVerdictLabel(result.verdict)}" (${result.verdictReasons[0] ?? 'verificar diagnósticos'}).`;

  const arrheniusPhrase =
    result.arrheniusValid && result.arrhenius
      ? ` A dependência térmica da viscosidade foi modelada pela equação de Arrhenius (η(T) = η₀·exp(E_a / RT), com R = 8,3145 J/(mol·K)), fornecendo energia de ativação de escoamento E_a = ${fmtPt(result.arrhenius.activationEnergyKjMol, 2)} ± ${fmtPt(result.arrhenius.activationEnergyStdErrKjMol, 2)} kJ/mol, fator pré-exponencial η₀ = ${fmtSmartPt(result.arrhenius.preExponentialEta0Cp)} cP (R² = ${fmtPt(result.arrhenius.r2, 4)}) e viscosidade estimada η(${fmtPt(result.arrhenius.referenceTempC, 1)} °C) = ${fmtPt(result.arrhenius.etaAtRefTempCp, 2)} cP.`
      : ' Como a amplitude térmica foi inferior a 5 °C (ensaio quase isotérmico), a modelagem térmica de Arrhenius não foi aplicada, priorizando-se o controle estatístico das replicatas.';

  return `A caracterização viscosimétrica da amostra "${sampleName}" foi conduzida ${cupPhrase}, ${tempPhrase}. ${replicatePhrase} ${auditPhrase}${arrheniusPhrase}`;
}
