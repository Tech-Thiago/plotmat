import type { CsvLocale } from '../../core/export/index.ts';
import {
  buildLatexTable,
  buildTsvTable,
  type ScientificTableData,
} from '../../core/export/tableExport.ts';
import type {
  ElectrochemMode,
  ElectrochemResult,
  ImpedanceUnit,
} from './schema.ts';

function fmtPt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

function fmtSciPt(v: number | null | undefined, digits = 3): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toExponential(digits).replace('.', ',');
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
  digits: number,
  locale: CsvLocale,
): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '';
  const s = v.toExponential(digits);
  return locale === 'pt-BR' ? s.replace('.', ',') : s;
}

function fmtImpedanceUnit(unit: ImpedanceUnit): string {
  return unit === 'Ohm*cm2' ? 'Ω·cm²' : 'Ω';
}

function fmtCpeQUnit(unit: ImpedanceUnit): string {
  return unit === 'Ohm*cm2' ? 'S·sⁿ/cm²' : 'S·sⁿ';
}

function fmtCapUnit(unit: ImpedanceUnit): string {
  return unit === 'Ohm*cm2' ? 'μF/cm²' : 'μF';
}

export function formatElectrochemModeLabel(mode: ElectrochemMode): string {
  switch (mode) {
    case 'tafel':
      return 'Extrapolação de Tafel (ASTM G102)';
    case 'pitting':
      return 'Polarização — Passivação e Pite (ASTM G61)';
    case 'eis_randles':
      return 'EIS — Nyquist & Bode / Randles-CPE';
  }
}

/**
 * Cabeçalho de metadados comentados (`# `) para CSV reprodutível do módulo `electrochem`.
 */
export function buildElectrochemCsvMetadataHeader(
  sampleName: string,
  result: ElectrochemResult,
  locale: CsvLocale = 'pt-BR',
): string[] {
  const f = (v: number | null | undefined, d: number) =>
    fmtLocale(v, d, locale);
  const fSci = (v: number | null | undefined, d: number) =>
    fmtSciLocale(v, d, locale);

  const lines: string[] = [
    `# PlotMat — Protocolo Reprodutivel de Corrosao & Eletroquimica (${formatElectrochemModeLabel(result.mode)})`,
    `# Amostra: ${sampleName}`,
  ];

  if (result.mode === 'tafel' && result.tafel) {
    const tf = result.tafel;
    lines.push(
      `# Norma: ASTM G102 / G59 | Eletrodo ref.: ${tf.referenceElectrode} | Unidades: E (${tf.potentialUnit}), i (${tf.currentUnit}) | Pontos: ${result.pointCount}`,
      `# Propriedades do metal: EW = ${f(tf.equivalentWeight, 2)} g/eq | rho = ${f(tf.densityGcm3, 3)} g/cm^3`,
    );
    if (tf.valid) {
      lines.push(
        `# Corrosao: E_corr = ${f(tf.eCorrV, 4)} V (${f(tf.eCorrMv, 1)} mV) | i_corr = ${f(tf.iCorrUaCm2, 3)} uA/cm^2`,
        `# Tafel: beta_a = ${f(tf.betaAMvPerDec, 2)} +/- ${f(tf.betaAMvPerDecStdErr, 2)} mV/dec (R^2 = ${f(tf.anodicFit?.r2, 5)}) | beta_c = ${f(tf.betaCMvPerDec, 2)} +/- ${f(tf.betaCMvPerDecStdErr, 2)} mV/dec (R^2 = ${f(tf.cathodicFit?.r2, 5)})`,
        `# Stern-Geary e Taxa: B = ${f(tf.sternGearyBMv, 2)} mV | R_p = ${f(tf.polarizationResistanceOhmCm2, 2)} Ohm*cm^2 | CR = ${f(tf.corrosionRateMmYr, 4)} mm/ano (${f(tf.corrosionRateMpy, 3)} mpy)`,
      );
    }
  } else if (result.mode === 'pitting' && result.pitting) {
    const pt = result.pitting;
    lines.push(
      `# Norma: ASTM G61 | Eletrodo ref.: ${pt.referenceElectrode} | Limiar E_pit: ${f(pt.pittingThresholdUaCm2, 1)} uA/cm^2 | Pontos: ${result.pointCount}`,
    );
    if (pt.valid) {
      lines.push(
        `# Potenciais: E_corr = ${f(pt.eCorrV, 4)} V | E_pit = ${pt.ePitV !== null ? `${f(pt.ePitV, 4)} V` : 'Nao atingido'} | Delta_E_pass = ${pt.passiveRangeV !== null ? `${f(pt.passiveRangeV, 4)} V` : 'N/A'}`,
        `# Regiao passiva (${pt.passivePointCount} pts): i_pass_mediana = ${pt.iPassMedianUaCm2 !== null ? `${f(pt.iPassMedianUaCm2, 3)} uA/cm^2` : 'N/A'} | i_pass_media = ${pt.iPassMeanUaCm2 !== null ? `${f(pt.iPassMeanUaCm2, 3)} uA/cm^2` : 'N/A'}`,
      );
    }
  } else if (result.mode === 'eis_randles' && result.eisRandles) {
    const eis = result.eisRandles;
    const zUnit = eis.impedanceUnit;
    lines.push(
      `# Norma: ASTM G106 | Circuito: ${eis.useCpe ? 'Randles-CPE' : 'Randles ideal (n=1)'} | Unidade: ${zUnit} | Convencao Z'': ${eis.zImSignConvention} | Pontos: ${result.pointCount}`,
    );
    if (eis.valid) {
      lines.push(
        `# Parametros: R_s = ${f(eis.rs, 3)} +/- ${f(eis.rsStdErr, 3)} ${zUnit} | R_ct = ${f(eis.rct, 3)} +/- ${f(eis.rctStdErr, 3)} ${zUnit} | Q = ${fSci(eis.q, 4)} +/- ${fSci(eis.qStdErr, 3)} | n = ${f(eis.n, 4)} +/- ${f(eis.nStdErr, 4)}`,
        `# Derivados: f_max = ${f(eis.fMaxHz, 3)} Hz | C_eff (Hsu-Mansfeld) = ${f(eis.cEffUfCm2, 3)} uF/cm^2 | R^2_complex = ${f(eis.r2Complex, 6)} | Erro_rel = ${f(eis.relErrorPct, 3)}% | Convergido: ${eis.converged ? 'Sim' : 'Nao'} (${eis.iterations} iter)`,
      );
    }
  }

  return lines;
}

/**
 * Gera CSV dos dados processados do módulo `electrochem` com cabeçalho `#`.
 */
export function buildElectrochemProcessedCsv(
  sampleName: string,
  result: ElectrochemResult,
  locale: CsvLocale = 'pt-BR',
): string {
  const sep = locale === 'pt-BR' ? ';' : ',';
  const f = (v: number | null | undefined, d = 4) => fmtLocale(v, d, locale);
  const fSci = (v: number | null | undefined, d = 5) =>
    fmtSciLocale(v, d, locale);
  const lines = [
    ...buildElectrochemCsvMetadataHeader(sampleName, result, locale),
  ];

  if (result.mode === 'tafel' && result.tafel) {
    const tf = result.tafel;
    lines.push(
      [
        'Ponto',
        `Potencial_${tf.potentialUnit}`,
        `Corrente_${tf.currentUnit}`,
        'Potencial_V',
        'Corrente_uA_cm2',
        'Abs_Corrente_uA_cm2',
        'log10_Abs_i',
        'Ramo_Ajuste',
      ].join(sep),
    );
    for (const pt of tf.points) {
      lines.push(
        [
          String(pt.index + 1),
          f(pt.potential, 4),
          f(pt.currentDensity, 5),
          f(pt.potentialV, 5),
          f(pt.currentUaCm2, 4),
          f(pt.absCurrentUaCm2, 4),
          f(pt.log10AbsCurrent, 5),
          pt.branch,
        ].join(sep),
      );
    }
  } else if (result.mode === 'pitting' && result.pitting) {
    const ptRes = result.pitting;
    lines.push(
      [
        'Ponto',
        `Potencial_${ptRes.potentialUnit}`,
        `Corrente_${ptRes.currentUnit}`,
        'Potencial_V',
        'Corrente_uA_cm2',
        'log10_Abs_i',
        'Regiao_Passiva',
      ].join(sep),
    );
    for (const pt of ptRes.points) {
      lines.push(
        [
          String(pt.index + 1),
          f(pt.potential, 4),
          f(pt.currentDensity, 5),
          f(pt.potentialV, 5),
          f(pt.currentUaCm2, 4),
          f(pt.log10AbsCurrent, 5),
          pt.inPassiveRegion ? 'Sim' : 'Nao',
        ].join(sep),
      );
    }
  } else if (result.mode === 'eis_randles' && result.eisRandles) {
    const eis = result.eisRandles;
    lines.push(
      [
        'Ponto',
        'Frequencia_Hz',
        'Z_Real',
        'Z_Imag_Padrao',
        'Neg_Z_Imag',
        'Mod_Z',
        'Fase_graus',
        'Z_Real_Ajustado',
        'Z_Imag_Ajustado',
        'Residuo_Real',
        'Residuo_Imag',
      ].join(sep),
    );
    for (const pt of eis.points) {
      lines.push(
        [
          String(pt.index + 1),
          fSci(pt.freqHz, 5),
          f(pt.zReal, 4),
          f(pt.zImag, 4),
          f(pt.negZImag, 4),
          f(pt.zMod, 4),
          f(pt.phaseDeg, 3),
          f(pt.fittedZReal, 4),
          f(pt.fittedZImag, 4),
          f(pt.residualReal, 4),
          f(pt.residualImag, 4),
        ].join(sep),
      );
    }
  }

  return lines.join('\n');
}

/**
 * Constrói `ScientificTableData` detalhada para um resultado individual do módulo `electrochem`.
 */
export function buildElectrochemDetailsTableData(
  sampleName: string,
  result: ElectrochemResult,
): ScientificTableData {
  if (result.mode === 'tafel' && result.tafel) {
    const tf = result.tafel;
    const refLabel = `V vs. ${tf.referenceElectrode}`;
    const rows: string[][] = [
      ['Potencial de corrosão (E_corr)', fmtPt(tf.eCorrV, 4), '—', refLabel],
      [
        'Densidade de corrente de corrosão (i_corr)',
        fmtPt(tf.iCorrUaCm2, 3),
        '—',
        'μA/cm²',
      ],
      [
        'Constante anódica de Tafel (β_a)',
        fmtPt(tf.betaAMvPerDec, 2),
        fmtPt(tf.betaAMvPerDecStdErr, 2),
        'mV/dec',
      ],
      [
        'Constante catódica de Tafel (β_c)',
        fmtPt(tf.betaCMvPerDec, 2),
        fmtPt(tf.betaCMvPerDecStdErr, 2),
        'mV/dec',
      ],
      [
        'Constante de Stern–Geary (B)',
        fmtPt(tf.sternGearyBMv, 2),
        '—',
        'mV',
      ],
      [
        'Resistência de polarização (R_p)',
        fmtPt(tf.polarizationResistanceOhmCm2, 1),
        '—',
        'Ω·cm²',
      ],
      [
        'Taxa de corrosão (CR)',
        fmtPt(tf.corrosionRateMmYr, 4),
        '—',
        'mm/ano',
      ],
      [
        'Taxa de corrosão (CR)',
        fmtPt(tf.corrosionRateMpy, 3),
        '—',
        'mpy',
      ],
      [
        'Coeficientes de determinação (R²_a / R²_c)',
        `${fmtPt(tf.anodicFit?.r2, 5)} / ${fmtPt(tf.cathodicFit?.r2, 5)}`,
        '—',
        '—',
      ],
    ];

    return {
      caption: `Parâmetros eletroquímicos de extrapolação de Tafel (ASTM G102 / G59) — ${sampleName}`,
      label: 'tab:electrochem-tafel',
      headers: ['Parâmetro', 'Estimativa', 'Incerteza (±σ)', 'Unidade'],
      alignments: ['l', 'r', 'r', 'c'],
      rows,
      notes: [
        `EW = ${fmtPt(tf.equivalentWeight, 2)} g/eq, ρ = ${fmtPt(tf.densityGcm3, 2)} g/cm³, K₁ = 3,27×10⁻³ mm·g/(μA·cm·ano).`,
        `Pontos ajustados: ${tf.cathodicFit?.pointCount ?? 0} (catódico) e ${tf.anodicFit?.pointCount ?? 0} (anódico) de ${result.pointCount} totais.`,
      ],
    };
  }

  if (result.mode === 'pitting' && result.pitting) {
    const pt = result.pitting;
    const refLabel = `V vs. ${pt.referenceElectrode}`;
    const rows: string[][] = [
      ['Potencial de corrosão (E_corr)', fmtPt(pt.eCorrV, 4), refLabel],
      [
        `Potencial de pite (E_pit @ ${fmtPt(pt.pittingThresholdUaCm2, 0)} μA/cm²)`,
        pt.ePitV !== null ? fmtPt(pt.ePitV, 4) : 'Não atingido',
        refLabel,
      ],
      [
        'Largura da janela passiva (ΔE_pass)',
        pt.passiveRangeV !== null ? fmtPt(pt.passiveRangeV, 4) : '—',
        'V',
      ],
      [
        'Corrente passiva — mediana (i_pass,med)',
        fmtPt(pt.iPassMedianUaCm2, 3),
        'μA/cm²',
      ],
      [
        'Corrente passiva — média (i_pass,méd)',
        fmtPt(pt.iPassMeanUaCm2, 3),
        'μA/cm²',
      ],
      [
        'Densidade de corrente máxima (i_max)',
        fmtPt(pt.maxCurrentUaCm2, 1),
        'μA/cm²',
      ],
    ];

    return {
      caption: `Parâmetros de passivação e corrosão por pite (ASTM G61) — ${sampleName}`,
      label: 'tab:electrochem-pitting',
      headers: ['Parâmetro', 'Valor', 'Unidade'],
      alignments: ['l', 'r', 'c'],
      rows,
      notes: [
        `N = ${result.pointCount} pontos; região passiva avaliada sobre ${pt.passivePointCount} ponto(s) com limiar de pite em ${fmtPt(pt.pittingThresholdUaCm2, 1)} μA/cm².`,
      ],
    };
  }

  const eis = result.eisRandles!;
  const zU = fmtImpedanceUnit(eis.impedanceUnit);
  const qU = fmtCpeQUnit(eis.impedanceUnit);
  const cU = fmtCapUnit(eis.impedanceUnit);

  const rows: string[][] = [
    [
      'Resistência da solução (R_s)',
      fmtPt(eis.rs, 3),
      fmtPt(eis.rsStdErr, 3),
      zU,
    ],
    [
      'Resistência de transferência de carga (R_ct)',
      fmtPt(eis.rct, 2),
      fmtPt(eis.rctStdErr, 2),
      zU,
    ],
    [
      eis.useCpe ? 'Parâmetro do CPE (Q)' : 'Capacitância de dupla camada (C_dl)',
      fmtSciPt(eis.q, 3),
      fmtSciPt(eis.qStdErr, 2),
      eis.useCpe ? qU : eis.impedanceUnit === 'Ohm*cm2' ? 'F/cm²' : 'F',
    ],
    [
      'Expoente do CPE (n)',
      fmtPt(eis.n, 4),
      eis.useCpe ? fmtPt(eis.nStdErr, 4) : 'fixo',
      'adimensional',
    ],
    ['Frequência característica (f_max)', fmtPt(eis.fMaxHz, 3), '—', 'Hz'],
    [
      'Capacitância efetiva de Hsu–Mansfeld (C_eff)',
      fmtPt(eis.cEffUfCm2, 2),
      '—',
      cU,
    ],
    ['Determinação complexa (R²_complex)', fmtPt(eis.r2Complex, 5), '—', '—'],
    ['Erro médio relativo (χ²_rel)', fmtPt(eis.relErrorPct, 3), '—', '%'],
  ];

  return {
    caption: `Parâmetros do ajuste CNLS-LM de EIS (${eis.useCpe ? 'Randles–CPE' : 'Randles ideal'}, ASTM G106) — ${sampleName}`,
    label: 'tab:electrochem-eis',
    headers: ['Parâmetro', 'Estimativa', 'Incerteza (±σ)', 'Unidade'],
    alignments: ['l', 'r', 'r', 'c'],
    rows,
    notes: [
      `Ajuste CNLS ponderado por |Z_i| (N = ${result.pointCount} frequências, ν = ${eis.dof}, ${eis.iterations} iterações, convergido: ${eis.converged ? 'sim' : 'não'}).`,
    ],
  };
}

/** Item para tabela comparativa multi-amostra do módulo `electrochem`. */
export interface ElectrochemComparisonEntry {
  sampleName: string;
  result: ElectrochemResult;
}

/**
 * Constrói `ScientificTableData` comparativa entre múltiplas análises `electrochem`.
 */
export function buildElectrochemComparisonTableData(
  entries: readonly ElectrochemComparisonEntry[],
): ScientificTableData {
  const firstMode = entries[0]?.result.mode ?? 'tafel';
  const allSameMode = entries.every((e) => e.result.mode === firstMode);

  if (allSameMode && firstMode === 'tafel') {
    const rows = entries.map(({ sampleName, result }) => {
      const tf = result.tafel!;
      return [
        sampleName,
        fmtPt(tf.eCorrV, 4),
        fmtPt(tf.iCorrUaCm2, 2),
        fmtPt(tf.betaAMvPerDec, 1),
        fmtPt(tf.betaCMvPerDec, 1),
        fmtPt(tf.polarizationResistanceOhmCm2, 1),
        fmtPt(tf.corrosionRateMmYr, 4),
      ];
    });
    return {
      caption: 'Comparativo de parâmetros de corrosão por extrapolação de Tafel (ASTM G102)',
      label: 'tab:electrochem-comparison-tafel',
      headers: [
        'Amostra',
        'E_corr (V)',
        'i_corr (μA/cm²)',
        'β_a (mV/dec)',
        'β_c (mV/dec)',
        'R_p (Ω·cm²)',
        'CR (mm/ano)',
      ],
      alignments: ['l', 'r', 'r', 'r', 'r', 'r', 'r'],
      rows,
    };
  }

  if (allSameMode && firstMode === 'pitting') {
    const rows = entries.map(({ sampleName, result }) => {
      const pt = result.pitting!;
      return [
        sampleName,
        fmtPt(pt.eCorrV, 4),
        pt.ePitV !== null ? fmtPt(pt.ePitV, 4) : 'Não atingido',
        fmtPt(pt.passiveRangeV, 4),
        fmtPt(pt.iPassMedianUaCm2, 2),
      ];
    });
    return {
      caption: 'Comparativo de passivação e resistência à corrosão por pite (ASTM G61)',
      label: 'tab:electrochem-comparison-pitting',
      headers: [
        'Amostra',
        'E_corr (V)',
        'E_pit (V)',
        'ΔE_pass (V)',
        'i_pass,med (μA/cm²)',
      ],
      alignments: ['l', 'r', 'r', 'r', 'r'],
      rows,
    };
  }

  if (allSameMode && firstMode === 'eis_randles') {
    const rows = entries.map(({ sampleName, result }) => {
      const eis = result.eisRandles!;
      return [
        sampleName,
        fmtPt(eis.rs, 2),
        fmtPt(eis.rct, 1),
        fmtSciPt(eis.q, 2),
        fmtPt(eis.n, 3),
        fmtPt(eis.cEffUfCm2, 2),
        fmtPt(eis.relErrorPct, 2),
      ];
    });
    return {
      caption: 'Comparativo de espectroscopia de impedância eletroquímica (Randles–CPE)',
      label: 'tab:electrochem-comparison-eis',
      headers: [
        'Amostra',
        'R_s',
        'R_ct',
        'Q',
        'n',
        'C_eff (μF/cm²)',
        'Erro (%)',
      ],
      alignments: ['l', 'r', 'r', 'r', 'r', 'r', 'r'],
      rows,
    };
  }

  // Modos mistos
  const rows = entries.map(({ sampleName, result }) => {
    let summary = '—';
    if (result.tafel?.valid) {
      const tf = result.tafel;
      summary = `E_corr = ${fmtPt(tf.eCorrV, 3)} V; i_corr = ${fmtPt(tf.iCorrUaCm2, 2)} μA/cm²; CR = ${fmtPt(tf.corrosionRateMmYr, 3)} mm/ano`;
    } else if (result.pitting?.valid) {
      const pt = result.pitting;
      summary = `E_corr = ${fmtPt(pt.eCorrV, 3)} V; E_pit = ${pt.ePitV !== null ? `${fmtPt(pt.ePitV, 3)} V` : 'N/A'}; i_pass = ${fmtPt(pt.iPassMedianUaCm2, 2)} μA/cm²`;
    } else if (result.eisRandles?.valid) {
      const eis = result.eisRandles;
      summary = `R_s = ${fmtPt(eis.rs, 2)}; R_ct = ${fmtPt(eis.rct, 1)}; n = ${fmtPt(eis.n, 3)}; C_eff = ${fmtPt(eis.cEffUfCm2, 1)} μF/cm²`;
    }
    return [
      sampleName,
      formatElectrochemModeLabel(result.mode),
      String(result.pointCount),
      summary,
    ];
  });

  return {
    caption: 'Resumo comparativo de análises eletroquímicas e de corrosão',
    label: 'tab:electrochem-comparison',
    headers: ['Amostra', 'Modo', 'N', 'Resultado principal'],
    alignments: ['l', 'l', 'c', 'r'],
    rows,
  };
}

/** Exporta tabela de detalhes diretamente em TSV (Word/Excel). */
export function buildElectrochemDetailsTsv(
  sampleName: string,
  result: ElectrochemResult,
): string {
  return buildTsvTable(buildElectrochemDetailsTableData(sampleName, result));
}

/** Exporta tabela de detalhes diretamente em LaTeX (`booktabs` + `escapeLatexCell`). */
export function buildElectrochemDetailsLatex(
  sampleName: string,
  result: ElectrochemResult,
): string {
  return buildLatexTable(buildElectrochemDetailsTableData(sampleName, result));
}

/** Exporta tabela comparativa diretamente em TSV. */
export function buildElectrochemComparisonTsv(
  entries: readonly ElectrochemComparisonEntry[],
): string {
  return buildTsvTable(buildElectrochemComparisonTableData(entries));
}

/** Exporta tabela comparativa diretamente em LaTeX (`booktabs`). */
export function buildElectrochemComparisonLatex(
  entries: readonly ElectrochemComparisonEntry[],
): string {
  return buildLatexTable(buildElectrochemComparisonTableData(entries));
}

/**
 * Gera parágrafo científico pronto para a seção "Materiais e Métodos" (pt-BR)
 * cobrindo os 3 modos do módulo de Corrosão & Eletroquímica.
 */
export function buildElectrochemMaterialsMethodsText(
  sampleName: string,
  result: ElectrochemResult,
): string {
  if (result.mode === 'tafel' && result.tafel) {
    const tf = result.tafel;
    if (!tf.valid) {
      return `A análise de extrapolação de Tafel de "${sampleName}" não pôde ser concluída devido à insuficiência de pontos válidos nas janelas catódica ou anódica.`;
    }
    return `A taxa de corrosão uniforme de "${sampleName}" (N = ${result.pointCount} pontos, eletrodo de referência ${tf.referenceElectrode}) foi determinada por extrapolação de Tafel conforme as normas ASTM G59 e ASTM G102. Os ajustes lineares nos ramos anódico (R² = ${fmtPt(tf.anodicFit?.r2, 4)}) e catódico (R² = ${fmtPt(tf.cathodicFit?.r2, 4)}) forneceram β_a = ${fmtPt(tf.betaAMvPerDec, 1)} ± ${fmtPt(tf.betaAMvPerDecStdErr, 1)} mV/dec, β_c = ${fmtPt(tf.betaCMvPerDec, 1)} ± ${fmtPt(tf.betaCMvPerDecStdErr, 1)} mV/dec, potencial de corrosão E_corr = ${fmtPt(tf.eCorrV, 4)} V vs. ${tf.referenceElectrode} e densidade de corrente de corrosão i_corr = ${fmtPt(tf.iCorrUaCm2, 2)} μA/cm². A partir da constante de Stern–Geary (B = ${fmtPt(tf.sternGearyBMv, 2)} mV), obteve-se resistência de polarização R_p = ${fmtPt(tf.polarizationResistanceOhmCm2, 1)} Ω·cm² e, adotando-se peso equivalente EW = ${fmtPt(tf.equivalentWeight, 2)} g/eq e massa específica ρ = ${fmtPt(tf.densityGcm3, 2)} g/cm³, taxa de corrosão CR = ${fmtPt(tf.corrosionRateMmYr, 4)} mm/ano (${fmtPt(tf.corrosionRateMpy, 2)} mpy).`;
  }

  if (result.mode === 'pitting' && result.pitting) {
    const pt = result.pitting;
    if (!pt.valid) {
      return `A análise de polarização potenciodinâmica de "${sampleName}" não pôde ser concluída devido à quantidade insuficiente de pontos válidos.`;
    }
    const pitPhrase =
      pt.ePitV !== null
        ? `potencial de pite E_pit = ${fmtPt(pt.ePitV, 4)} V vs. ${pt.referenceElectrode} (limiar de ${fmtPt(pt.pittingThresholdUaCm2, 0)} μA/cm²), resultando em janela passiva ΔE_pass = ${fmtPt(pt.passiveRangeV, 4)} V`
        : `ausência de ruptura por pite até o limite da varredura (limiar de ${fmtPt(pt.pittingThresholdUaCm2, 0)} μA/cm² não atingido)`;
    const passPhrase =
      pt.iPassMedianUaCm2 !== null
        ? ` Na região passiva (${pt.passivePointCount} pontos), observou-se densidade de corrente passiva mediana i_pass = ${fmtPt(pt.iPassMedianUaCm2, 2)} μA/cm² (média de ${fmtPt(pt.iPassMeanUaCm2, 2)} μA/cm²).`
        : '';
    return `A suscetibilidade à corrosão localizada de "${sampleName}" (N = ${result.pointCount} pontos, eletrodo de referência ${pt.referenceElectrode}) foi avaliada por polarização potenciodinâmica conforme a norma ASTM G61. A curva apresentou potencial de corrosão E_corr = ${fmtPt(pt.eCorrV, 4)} V vs. ${pt.referenceElectrode} e ${pitPhrase}.${passPhrase}`;
  }

  const eis = result.eisRandles!;
  if (!eis.valid) {
    return `A espectroscopia de impedância eletroquímica (EIS) de "${sampleName}" não pôde ser ajustada devido à quantidade insuficiente de frequências válidas.`;
  }
  const zU = fmtImpedanceUnit(eis.impedanceUnit);
  const cU = fmtCapUnit(eis.impedanceUnit);
  const modelName = eis.useCpe
    ? 'circuito equivalente de Randles com elemento de fase constante (Randles–CPE)'
    : 'circuito equivalente de Randles com capacitor ideal (n = 1)';
  return `O espectro de impedância eletroquímica (EIS) de "${sampleName}" (N = ${result.pointCount} frequências, ASTM G106) foi modelado pelo ${modelName} via mínimos quadrados não lineares complexos (CNLS Levenberg–Marquardt) com ponderação proporcional ao módulo |Z_i|. O ajuste (R²_complex = ${fmtPt(eis.r2Complex, 5)}, erro médio relativo de ${fmtPt(eis.relErrorPct, 2)}%) forneceu resistência do eletrólito R_s = ${fmtPt(eis.rs, 2)} ± ${fmtPt(eis.rsStdErr, 2)} ${zU}, resistência de transferência de carga R_ct = ${fmtPt(eis.rct, 1)} ± ${fmtPt(eis.rctStdErr, 1)} ${zU}, parâmetro de CPE Q = ${fmtSciPt(eis.q, 3)} ${fmtCpeQUnit(eis.impedanceUnit)} e expoente n = ${fmtPt(eis.n, 3)}, correspondendo a frequência característica f_max = ${fmtPt(eis.fMaxHz, 2)} Hz e capacitância efetiva de Hsu–Mansfeld C_eff = ${fmtPt(eis.cEffUfCm2, 2)} ${cU}.`;
}
