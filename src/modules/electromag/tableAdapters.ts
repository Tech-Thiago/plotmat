import type { CsvLocale } from '../../core/export/index.ts';
import {
  buildLatexTable,
  buildTsvTable,
  type ScientificTableData,
} from '../../core/export/tableExport.ts';
import type {
  ArrheniusTempUnit,
  ElectromagMode,
  ElectromagResult,
} from './schema.ts';

function fmtPt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

function fmtSciPt(v: number | null | undefined, digits = 3): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toExponential(digits).replace('.', ',');
}

function fmtHysteresisAreaPt(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const absV = Math.abs(v);
  if (absV === 0) return '0,00';
  if (absV >= 1000) return Math.round(v).toLocaleString('pt-BR');
  if (absV >= 10) return v.toFixed(1).replace('.', ',');
  if (absV >= 0.01) return v.toFixed(3).replace('.', ',');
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

function fmtSciLocale(
  v: number | null | undefined,
  digits: number,
  locale: CsvLocale,
): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '';
  const s = v.toExponential(digits);
  return locale === 'pt-BR' ? s.replace('.', ',') : s;
}

function fmtTempUnit(u: ArrheniusTempUnit): string {
  return u === 'C' ? '°C' : 'K';
}

export function formatElectromagModeLabel(mode: ElectromagMode): string {
  switch (mode) {
    case 'iv_curve':
      return 'Curva I–V (Ôhmico / Varistor)';
    case 'arrhenius_cond':
      return 'Condutividade Arrhenius';
    case 'hysteresis_mh':
      return 'Laço de Histerese Magnética (M–H / B–H)';
  }
}

/**
 * Cabeçalho de metadados comentados (`# `) para CSV reprodutível do módulo `electromag`.
 */
export function buildElectromagCsvMetadataHeader(
  sampleName: string,
  result: ElectromagResult,
  locale: CsvLocale = 'pt-BR',
): string[] {
  const f = (v: number | null | undefined, d: number) =>
    fmtLocale(v, d, locale);
  const fSci = (v: number | null | undefined, d: number) =>
    fmtSciLocale(v, d, locale);

  const lines: string[] = [
    `# PlotMat — Protocolo Reprodutivel de Propriedades Eletricas & Magneticas (${formatElectromagModeLabel(result.mode)})`,
    `# Amostra: ${sampleName}`,
  ];

  if (result.mode === 'iv_curve' && result.ivCurve) {
    const iv = result.ivCurve;
    if (iv.ivModel === 'ohmic') {
      lines.push(
        `# Modelo: Ohmico (ASTM F43 / B193) | Unidades: V (${iv.voltageUnit}), I (${iv.currentUnit}) | Pontos: ${result.pointCount}`,
      );
      if (iv.valid) {
        lines.push(
          `# Equacao: ${iv.equationText} | G = ${fSci(iv.conductanceS, 4)} +/- ${fSci(iv.conductanceSStdErr, 3)} S | R = ${f(iv.resistanceOhm, 4)} +/- ${f(iv.resistanceOhmStdErr, 4)} Ohm`,
          `# Geometria: L = ${f(iv.sampleLengthCm, 3)} cm | A = ${f(iv.sampleAreaCm2, 3)} cm^2 | rho = ${iv.resistivityOhmCm !== null ? `${f(iv.resistivityOhmCm, 4)} Ohm*cm` : 'N/A'} | sigma = ${iv.conductivitySCm !== null ? `${f(iv.conductivitySCm, 5)} S/cm` : 'N/A'}`,
          `# Qualidade: R^2 = ${f(iv.r2, 6)} | RMSE = ${fSci(iv.rmse, 4)} A | dof = ${iv.dof}`,
        );
      }
    } else {
      lines.push(
        `# Modelo: Varistor (IEEE Std C62.11) | Unidades: V (${iv.voltageUnit}), I (${iv.currentUnit}) | Pontos na janela: ${iv.fitPointCount}/${result.pointCount}`,
      );
      if (iv.valid) {
        lines.push(
          `# Equacao: ${iv.equationText} | alpha = ${f(iv.alpha, 3)} +/- ${f(iv.alphaStdErr, 3)} | log10(K) = ${f(iv.log10K, 4)}`,
          `# Ruptura (I_ref = ${f(iv.referenceCurrentMa, 3)} mA): V_ref = ${iv.breakdownVoltageV !== null ? `${f(iv.breakdownVoltageV, 2)} V` : 'N/A'} | E_b = ${iv.breakdownFieldVmm !== null ? `${f(iv.breakdownFieldVmm, 2)} V/mm` : 'N/A'}`,
          `# Qualidade: R^2 = ${f(iv.r2, 6)} | RMSE_log10I = ${f(iv.rmse, 5)} | dof = ${iv.dof}`,
        );
      }
    }
  } else if (result.mode === 'arrhenius_cond' && result.arrheniusCond) {
    const ar = result.arrheniusCond;
    const formLabel =
      ar.arrheniusForm === 'sigma_T'
        ? 'ln(sigma*T) vs 1/T'
        : 'ln(sigma) vs 1/T';
    lines.push(
      `# Modelo: Arrhenius (${formLabel}) | Unidades: T (${ar.tempUnit}), sigma (${ar.condUnit}) | Pontos: ${result.pointCount}`,
    );
    if (ar.valid) {
      lines.push(
        `# Equacao: ${ar.equationText} | a = ${f(ar.interceptA, 4)} +/- ${f(ar.interceptAStdErr, 4)} | b = ${f(ar.slopeB, 2)} +/- ${f(ar.slopeBStdErr, 2)} K`,
        `# Energia de ativacao: Ea = ${f(ar.activationEnergyEv, 4)} +/- ${f(ar.activationEnergyEvStdErr, 4)} eV (${f(ar.activationEnergyKjMol, 3)} +/- ${f(ar.activationEnergyKjMolStdErr, 3)} kJ/mol) | sigma_0 = ${fSci(ar.preExponentialSigma0, 4)} ${ar.preExponentialUnit}`,
        `# Qualidade: R^2 = ${f(ar.r2, 6)} | RMSE_ln = ${f(ar.rmse, 5)} | dof = ${ar.dof}`,
      );
    }
  } else if (result.mode === 'hysteresis_mh' && result.hysteresisMH) {
    const hy = result.hysteresisMH;
    lines.push(
      `# Normas: ASTM A773 / A596 | Curva: ${hy.curveType} | Unidades: H (${hy.fieldUnit}), M (${hy.magUnit}) | Pontos (ordem preservada): ${result.pointCount}`,
    );
    if (hy.valid) {
      lines.push(
        `# Saturacao: Ms = ${f(hy.ms, 3)} ${hy.magUnit} (Ms+ = ${f(hy.msPlus, 3)}, Ms- = ${f(hy.msMinus, 3)}) | Hmax = ${f(hy.hMax, 2)} ${hy.fieldUnit}`,
        `# Remanencia e Coercividade: Mr = ${hy.mr !== null ? `${f(hy.mr, 3)} ${hy.magUnit}` : 'N/A'} | Hc = ${hy.hc !== null ? `${f(hy.hc, 3)} ${hy.fieldUnit}` : 'N/A'} | S = Mr/Ms = ${hy.squarenessRatio !== null ? f(hy.squarenessRatio, 4) : 'N/A'}`,
        `# Perda por histerese (Shoelace): Area = ${f(hy.loopArea, 2)} ${hy.loopAreaUnit} | Classificacao: ${hy.classificationLabel}`,
      );
    }
  }

  return lines;
}

/**
 * Gera CSV dos dados processados do módulo `electromag` com cabeçalho `#`.
 */
export function buildElectromagProcessedCsv(
  sampleName: string,
  result: ElectromagResult,
  locale: CsvLocale = 'pt-BR',
): string {
  const sep = locale === 'pt-BR' ? ';' : ',';
  const f = (v: number | null | undefined, d = 4) => fmtLocale(v, d, locale);
  const fSci = (v: number | null | undefined, d = 5) =>
    fmtSciLocale(v, d, locale);
  const lines = [
    ...buildElectromagCsvMetadataHeader(sampleName, result, locale),
  ];

  if (result.mode === 'iv_curve' && result.ivCurve) {
    const iv = result.ivCurve;
    lines.push(
      [
        'Ponto',
        `Tensao_${iv.voltageUnit}`,
        `Corrente_${iv.currentUnit}`,
        'Tensao_V',
        'Corrente_A',
        'Janela_Ajuste',
        `Corrente_Predita_${iv.currentUnit}`,
        `Residuo_${iv.currentUnit}`,
      ].join(sep),
    );
    for (const pt of iv.points) {
      lines.push(
        [
          String(pt.index + 1),
          f(pt.voltage, 4),
          f(pt.current, 5),
          f(pt.voltageV, 5),
          fSci(pt.currentA, 5),
          pt.inFitWindow ? 'Sim' : 'Nao',
          f(pt.predictedCurrent, 5),
          f(pt.residualCurrent, 5),
        ].join(sep),
      );
    }
  } else if (result.mode === 'arrhenius_cond' && result.arrheniusCond) {
    const ar = result.arrheniusCond;
    const yCol = ar.arrheniusForm === 'sigma_T' ? 'ln_sigmaT' : 'ln_sigma';
    lines.push(
      [
        'Ponto',
        `Temperatura_${ar.tempUnit}`,
        'Temperatura_K',
        '1000_sobre_T_K-1',
        `Condutividade_${ar.condUnit}`,
        'Condutividade_S_cm',
        yCol,
        `${yCol}_Predito`,
        'Residuo',
      ].join(sep),
    );
    for (const pt of ar.points) {
      lines.push(
        [
          String(pt.index + 1),
          f(pt.temp, 2),
          f(pt.tempK, 2),
          f(pt.invTemp1000K, 5),
          fSci(pt.conductivity, 5),
          fSci(pt.conductivitySCm, 5),
          f(pt.lnY, 5),
          f(pt.predictedLnY, 5),
          f(pt.residualLnY, 5),
        ].join(sep),
      );
    }
  } else if (result.mode === 'hysteresis_mh' && result.hysteresisMH) {
    const hy = result.hysteresisMH;
    lines.push(
      [
        'Ponto',
        `Campo_H_${hy.fieldUnit}`,
        `${hy.curveType === 'BH' ? 'Inducao_B' : 'Magnetizacao_M'}_${hy.magUnit}`,
      ].join(sep),
    );
    for (const pt of hy.points) {
      lines.push(
        [
          String(pt.index + 1),
          f(pt.field, 4),
          f(pt.magnetization, 5),
        ].join(sep),
      );
    }
  }

  return lines.join('\n');
}

/**
 * Constrói `ScientificTableData` detalhada para um resultado individual do módulo `electromag`.
 */
export function buildElectromagDetailsTableData(
  sampleName: string,
  result: ElectromagResult,
): ScientificTableData {
  if (result.mode === 'iv_curve' && result.ivCurve) {
    const iv = result.ivCurve;
    if (iv.ivModel === 'ohmic') {
      const rows: string[][] = [
        [
          'Condutância (G)',
          fmtSciPt(iv.conductanceS, 4),
          fmtSciPt(iv.conductanceSStdErr, 3),
          'S',
        ],
        [
          'Resistência (R = 1/G)',
          fmtPt(iv.resistanceOhm, 3),
          fmtPt(iv.resistanceOhmStdErr, 3),
          'Ω',
        ],
        [
          'Corrente de intercepto (I₀)',
          fmtSciPt(iv.interceptCurrentA, 3),
          fmtSciPt(iv.interceptCurrentAStdErr, 3),
          'A',
        ],
        [
          'Resistividade (ρ)',
          fmtPt(iv.resistivityOhmCm, 4),
          fmtPt(iv.resistivityOhmCmStdErr, 4),
          'Ω·cm',
        ],
        [
          'Condutividade (σ)',
          fmtPt(iv.conductivitySCm, 4),
          fmtPt(iv.conductivitySCmStdErr, 4),
          'S/cm',
        ],
        ['Coeficiente de determinação (R²)', fmtPt(iv.r2, 5), '—', '—'],
        ['Erro quadrático médio (RMSE)', fmtSciPt(iv.rmse, 3), '—', 'A'],
      ];

      return {
        caption: `Parâmetros elétricos da curva I–V ôhmica (ASTM F43 / B193) — ${sampleName}`,
        label: 'tab:electromag-iv-ohmic',
        headers: ['Parâmetro', 'Estimativa', 'Incerteza (±σ)', 'Unidade'],
        alignments: ['l', 'r', 'r', 'c'],
        rows,
        notes: [
          `Regressão linear I(A) = G·V + I₀ (N = ${iv.fitPointCount}, ν = ${iv.dof}): ${iv.equationText}.`,
          `Geometria: L = ${fmtPt(iv.sampleLengthCm, 2)} cm, A = ${fmtPt(iv.sampleAreaCm2, 2)} cm².`,
        ],
      };
    }

    const rows: string[][] = [
      [
        'Coeficiente de não-linearidade (α)',
        fmtPt(iv.alpha, 3),
        fmtPt(iv.alphaStdErr, 3),
        'adimensional',
      ],
      [
        'Intercepto log₁₀(K)',
        fmtPt(iv.log10K, 4),
        fmtPt(iv.log10KStdErr, 4),
        '—',
      ],
      [
        `Tensão de referência (V_${fmtPt(iv.referenceCurrentMa, 1)}mA)`,
        fmtPt(iv.breakdownVoltageV, 2),
        '—',
        'V',
      ],
      [
        'Campo elétrico de ruptura (E_b)',
        fmtPt(iv.breakdownFieldVmm, 2),
        '—',
        'V/mm',
      ],
      ['Coeficiente de determinação (R²)', fmtPt(iv.r2, 5), '—', '—'],
      ['Erro quadrático médio (RMSE)', fmtPt(iv.rmse, 5), '—', 'log₁₀(mA)'],
    ];

    return {
      caption: `Parâmetros da curva I–V não-ôhmica de varistor (IEEE Std C62.11) — ${sampleName}`,
      label: 'tab:electromag-iv-varistor',
      headers: ['Parâmetro', 'Estimativa', 'Incerteza (±σ)', 'Unidade'],
      alignments: ['l', 'r', 'r', 'c'],
      rows,
      notes: [
        `Ajuste log–log na janela de ruptura (${iv.fitPointCount} de ${result.pointCount} pontos): ${iv.equationText}.`,
      ],
    };
  }

  if (result.mode === 'arrhenius_cond' && result.arrheniusCond) {
    const ar = result.arrheniusCond;
    const rows: string[][] = [
      [
        'Energia de ativação (E_a)',
        fmtPt(ar.activationEnergyEv, 4),
        fmtPt(ar.activationEnergyEvStdErr, 4),
        'eV',
      ],
      [
        'Energia de ativação molar (E_a)',
        fmtPt(ar.activationEnergyKjMol, 2),
        fmtPt(ar.activationEnergyKjMolStdErr, 2),
        'kJ/mol',
      ],
      [
        'Fator pré-exponencial (σ₀)',
        fmtSciPt(ar.preExponentialSigma0, 3),
        '—',
        ar.preExponentialUnit,
      ],
      [
        'Inclinação (b = −E_a/k_B)',
        fmtPt(ar.slopeB, 2),
        fmtPt(ar.slopeBStdErr, 2),
        'K',
      ],
      [
        'Intercepto (a = ln σ₀)',
        fmtPt(ar.interceptA, 4),
        fmtPt(ar.interceptAStdErr, 4),
        '—',
      ],
      ['Coeficiente de determinação (R²)', fmtPt(ar.r2, 5), '—', '—'],
      ['Erro quadrático médio (RMSE)', fmtPt(ar.rmse, 5), '—', 'ln'],
    ];

    return {
      caption: `Parâmetros de condutividade Arrhenius — ${sampleName}`,
      label: 'tab:electromag-arrhenius',
      headers: ['Parâmetro', 'Estimativa', 'Incerteza (±σ)', 'Unidade'],
      alignments: ['l', 'r', 'r', 'c'],
      rows,
      notes: [
        `Forma ajustada (${ar.arrheniusForm === 'sigma_T' ? 'ln(σ·T) vs. 1/T' : 'ln(σ) vs. 1/T'}, N = ${result.pointCount}, ν = ${ar.dof}): ${ar.equationText}.`,
        `Constantes CODATA 2018: k_B = 8,617333262×10⁻⁵ eV/K e R = 8,314462618 J/(mol·K).`,
      ],
    };
  }

  const hy = result.hysteresisMH!;
  const rows: string[][] = [
    ['Magnetização de saturação (M_s)', fmtPt(hy.ms, 2), hy.magUnit],
    [
      'Saturação positiva / negativa (M_s⁺ / M_s⁻)',
      `${fmtPt(hy.msPlus, 2)} / ${fmtPt(hy.msMinus, 2)}`,
      hy.magUnit,
    ],
    ['Remanência (M_r)', fmtPt(hy.mr, 2), hy.magUnit],
    [
      'Remanência positiva / negativa (M_r⁺ / M_r⁻)',
      `${fmtPt(hy.mrPlus, 2)} / ${fmtPt(hy.mrMinus, 2)}`,
      hy.magUnit,
    ],
    ['Coercividade (H_c)', fmtPt(hy.hc, 2), hy.fieldUnit],
    [
      'Coercividade positiva / negativa (H_c⁺ / H_c⁻)',
      `${fmtPt(hy.hcPlus, 2)} / ${fmtPt(hy.hcMinus, 2)}`,
      hy.fieldUnit,
    ],
    ['Exchange bias (H_eb)', fmtPt(hy.exchangeBias, 2), hy.fieldUnit],
    ['Razão de quadratura (S = M_r/M_s)', fmtPt(hy.squarenessRatio, 4), 'adimensional'],
    ['Perda por histerese (Área do laço)', fmtHysteresisAreaPt(hy.loopArea), hy.loopAreaUnit],
    ['Classificação magnética', hy.classificationLabel, '—'],
  ];

  return {
    caption: `Parâmetros do laço de histerese magnética (${hy.curveType}, ASTM A773 / A596) — ${sampleName}`,
    label: 'tab:electromag-hysteresis',
    headers: ['Parâmetro', 'Valor', 'Unidade'],
    alignments: ['l', 'r', 'c'],
    rows,
    notes: [
      `N = ${result.pointCount} pontos (ordem sequencial preservada); H_max = ${fmtPt(hy.hMax, 1)} ${hy.fieldUnit}.`,
    ],
  };
}

/** Item para tabela comparativa multi-amostra do módulo `electromag`. */
export interface ElectromagComparisonEntry {
  sampleName: string;
  result: ElectromagResult;
}

/**
 * Constrói `ScientificTableData` comparativa entre múltiplas análises `electromag`.
 */
export function buildElectromagComparisonTableData(
  entries: readonly ElectromagComparisonEntry[],
): ScientificTableData {
  const firstMode = entries[0]?.result.mode ?? 'iv_curve';
  const allSameMode = entries.every((e) => e.result.mode === firstMode);

  if (allSameMode && firstMode === 'arrhenius_cond') {
    const rows = entries.map(({ sampleName, result }) => {
      const ar = result.arrheniusCond!;
      return [
        sampleName,
        ar.arrheniusForm === 'sigma_T' ? 'σ·T' : 'σ',
        fmtPt(ar.activationEnergyEv, 4),
        fmtPt(ar.activationEnergyKjMol, 2),
        fmtSciPt(ar.preExponentialSigma0, 2),
        fmtPt(ar.r2, 4),
      ];
    });
    return {
      caption: 'Comparativo de condutividade Arrhenius',
      label: 'tab:electromag-comparison-arrhenius',
      headers: ['Amostra', 'Forma', 'E_a (eV)', 'E_a (kJ/mol)', 'σ₀', 'R²'],
      alignments: ['l', 'c', 'r', 'r', 'r', 'r'],
      rows,
    };
  }

  if (allSameMode && firstMode === 'hysteresis_mh') {
    const rows = entries.map(({ sampleName, result }) => {
      const hy = result.hysteresisMH!;
      return [
        sampleName,
        fmtPt(hy.ms, 2),
        fmtPt(hy.mr, 2),
        fmtPt(hy.hc, 2),
        fmtPt(hy.squarenessRatio, 4),
        fmtHysteresisAreaPt(hy.loopArea),
        hy.classificationLabel,
      ];
    });
    return {
      caption: 'Comparativo de laços de histerese magnética (M–H / B–H)',
      label: 'tab:electromag-comparison-hysteresis',
      headers: [
        'Amostra',
        'M_s',
        'M_r',
        'H_c',
        'S',
        'Área',
        'Classificação',
      ],
      alignments: ['l', 'r', 'r', 'r', 'r', 'r', 'l'],
      rows,
    };
  }

  // Modo I–V ou modos mistos
  const rows = entries.map(({ sampleName, result }) => {
    let summary = '—';
    if (result.ivCurve?.valid) {
      const iv = result.ivCurve;
      if (iv.ivModel === 'ohmic') {
        summary = `R = ${fmtPt(iv.resistanceOhm, 2)} Ω; σ = ${fmtPt(iv.conductivitySCm, 4)} S/cm; R² = ${fmtPt(iv.r2, 4)}`;
      } else {
        summary = `α = ${fmtPt(iv.alpha, 2)}; V_ref = ${fmtPt(iv.breakdownVoltageV, 1)} V; E_b = ${fmtPt(iv.breakdownFieldVmm, 1)} V/mm`;
      }
    } else if (result.arrheniusCond?.valid) {
      const ar = result.arrheniusCond;
      summary = `E_a = ${fmtPt(ar.activationEnergyEv, 3)} eV (${fmtPt(ar.activationEnergyKjMol, 2)} kJ/mol); R² = ${fmtPt(ar.r2, 4)}`;
    } else if (result.hysteresisMH?.valid) {
      const hy = result.hysteresisMH;
      summary = `M_s = ${fmtPt(hy.ms, 2)} ${hy.magUnit}; H_c = ${fmtPt(hy.hc, 1)} ${hy.fieldUnit}; S = ${fmtPt(hy.squarenessRatio, 3)}`;
    }
    return [
      sampleName,
      formatElectromagModeLabel(result.mode),
      String(result.pointCount),
      summary,
    ];
  });

  return {
    caption: 'Resumo comparativo de propriedades elétricas e magnéticas',
    label: 'tab:electromag-comparison',
    headers: ['Amostra', 'Modo', 'N', 'Resultado principal'],
    alignments: ['l', 'l', 'c', 'r'],
    rows,
  };
}

/** Exporta tabela de detalhes diretamente em TSV (Word/Excel). */
export function buildElectromagDetailsTsv(
  sampleName: string,
  result: ElectromagResult,
): string {
  return buildTsvTable(buildElectromagDetailsTableData(sampleName, result));
}

/** Exporta tabela de detalhes diretamente em LaTeX (`booktabs` + `escapeLatexCell`). */
export function buildElectromagDetailsLatex(
  sampleName: string,
  result: ElectromagResult,
): string {
  return buildLatexTable(buildElectromagDetailsTableData(sampleName, result));
}

/** Exporta tabela comparativa diretamente em TSV. */
export function buildElectromagComparisonTsv(
  entries: readonly ElectromagComparisonEntry[],
): string {
  return buildTsvTable(buildElectromagComparisonTableData(entries));
}

/** Exporta tabela comparativa diretamente em LaTeX (`booktabs`). */
export function buildElectromagComparisonLatex(
  entries: readonly ElectromagComparisonEntry[],
): string {
  return buildLatexTable(buildElectromagComparisonTableData(entries));
}

/**
 * Gera parágrafo científico pronto para a seção "Materiais e Métodos" (pt-BR)
 * cobrindo os 3 modos do módulo de Propriedades Elétricas & Magnéticas.
 */
export function buildElectromagMaterialsMethodsText(
  sampleName: string,
  result: ElectromagResult,
): string {
  if (result.mode === 'iv_curve' && result.ivCurve) {
    const iv = result.ivCurve;
    if (!iv.valid) {
      return `A análise da curva corrente–tensão (I–V) de "${sampleName}" não pôde ser concluída devido ao número insuficiente de pontos válidos.`;
    }
    if (iv.ivModel === 'ohmic') {
      const geomPhrase =
        iv.resistivityOhmCm !== null && iv.conductivitySCm !== null
          ? ` Considerando a geometria da amostra (L = ${fmtPt(iv.sampleLengthCm, 2)} cm e A = ${fmtPt(iv.sampleAreaCm2, 2)} cm²), calcularam-se resistividade elétrica ρ = ${fmtPt(iv.resistivityOhmCm, 3)} Ω·cm e condutividade elétrica σ = ${fmtPt(iv.conductivitySCm, 4)} S/cm (ASTM F43 / ASTM B193).`
          : '';
      return `A caracterização elétrica por curva I–V de "${sampleName}" (N = ${iv.fitPointCount} pontos) foi analisada no regime ôhmico por regressão linear I(A) = G·V + I₀, obtendo-se condutância G = ${fmtSciPt(iv.conductanceS, 3)} ± ${fmtSciPt(iv.conductanceSStdErr, 2)} S e resistência elétrica R = ${fmtPt(iv.resistanceOhm, 2)} ± ${fmtPt(iv.resistanceOhmStdErr, 2)} Ω (R² = ${fmtPt(iv.r2, 5)}).${geomPhrase}`;
    }

    const ebPhrase =
      iv.breakdownFieldVmm !== null
        ? `, correspondendo a um campo elétrico de ruptura E_b = ${fmtPt(iv.breakdownFieldVmm, 2)} V/mm para espessura L = ${fmtPt(iv.sampleLengthCm * 10, 2)} mm`
        : '';
    return `O comportamento não-ôhmico de "${sampleName}" foi avaliado conforme a norma IEEE Std C62.11 por regressão linear no espaço log–log (log₁₀(I) = log₁₀(K) + α·log₁₀(V)) sobre ${iv.fitPointCount} pontos na região de ruptura. Determinaram-se coeficiente de não-linearidade α = ${fmtPt(iv.alpha, 2)} ± ${fmtPt(iv.alphaStdErr, 2)} (R² = ${fmtPt(iv.r2, 5)}) e tensão de referência V_${fmtPt(iv.referenceCurrentMa, 1)}mA = ${fmtPt(iv.breakdownVoltageV, 2)} V${ebPhrase}.`;
  }

  if (result.mode === 'arrhenius_cond' && result.arrheniusCond) {
    const ar = result.arrheniusCond;
    if (!ar.valid) {
      return `A análise de Arrhenius da condutividade elétrica de "${sampleName}" não pôde ser concluída devido a dados insuficientes.`;
    }
    const formDesc =
      ar.arrheniusForm === 'sigma_T'
        ? 'ln(σ·T) em função de 1/T (modelo de condução iônica / pequeno polaron)'
        : 'ln(σ) em função de 1/T (modelo de semicondutor termicamente ativado)';
    const tMin = ar.points[0]?.temp;
    const tMax = ar.points[ar.points.length - 1]?.temp;
    const tU = fmtTempUnit(ar.tempUnit);
    return `A dependência térmica da condutividade elétrica de "${sampleName}" (N = ${result.pointCount} pontos entre ${fmtPt(tMin, 1)} ${tU} e ${fmtPt(tMax, 1)} ${tU}) foi ajustada pela equação de Arrhenius na forma ${formDesc}, utilizando constantes CODATA 2018. O ajuste linear (R² = ${fmtPt(ar.r2, 5)}) forneceu energia de ativação E_a = ${fmtPt(ar.activationEnergyEv, 3)} ± ${fmtPt(ar.activationEnergyEvStdErr, 3)} eV (${fmtPt(ar.activationEnergyKjMol, 2)} ± ${fmtPt(ar.activationEnergyKjMolStdErr, 2)} kJ/mol) e fator pré-exponencial σ₀ = ${fmtSciPt(ar.preExponentialSigma0, 3)} ${ar.preExponentialUnit}.`;
  }

  const hy = result.hysteresisMH!;
  if (!hy.valid) {
    return `O laço de histerese magnética de "${sampleName}" não pôde ser processado devido à ausência de pontos suficientes.`;
  }
  const mrHcPhrase =
    hy.mr !== null && hy.hc !== null
      ? `remanência M_r = ${fmtPt(hy.mr, 2)} ${hy.magUnit}, coercividade H_c = ${fmtPt(hy.hc, 2)} ${hy.fieldUnit} e razão de quadratura S = M_r/M_s = ${fmtPt(hy.squarenessRatio, 4)}`
      : `cruzamentos parciais em H = 0 ou M = 0`;
  return `O laço de histerese magnética ${hy.curveType} de "${sampleName}" (N = ${result.pointCount} pontos em ordem sequencial, ASTM A773 / A596, H_max = ${fmtPt(hy.hMax, 1)} ${hy.fieldUnit}) apresentou magnetização de saturação M_s = ${fmtPt(hy.ms, 2)} ${hy.magUnit}, ${mrHcPhrase}. A perda por histerese integrada pela fórmula de Shoelace resultou em área de ${fmtHysteresisAreaPt(hy.loopArea)} ${hy.loopAreaUnit}, classificando o material como ${hy.classificationLabel.toLowerCase()}.`;
}
