import type { CsvLocale } from '../../core/export/index.ts';
import {
  buildLatexTable,
  buildTsvTable,
  type ScientificTableData,
} from '../../core/export/tableExport.ts';
import type { TribologyMode, TribologyResult } from './schema.ts';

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

export function formatTribologyModeLabel(mode: TribologyMode): string {
  switch (mode) {
    case 'friction_wear':
      return 'Atrito & Desgaste (ASTM G99)';
    case 'taylor_life':
      return 'Vida de Ferramenta — Taylor (ISO 3685)';
    case 'flank_wear':
      return 'Desgaste de Flanco V_B (ISO 3685)';
  }
}

/**
 * Cabeçalho de metadados comentados (`# `) para CSV reprodutível de Tribologia & Usinagem.
 */
export function buildTribologyCsvMetadataHeader(
  sampleName: string,
  result: TribologyResult,
  locale: CsvLocale = 'pt-BR',
): string[] {
  const f = (v: number | null | undefined, d: number) =>
    fmtLocale(v, d, locale);
  const fSci = (v: number | null | undefined, d: number) =>
    fmtSciLocale(v, d, locale);

  const lines: string[] = [
    `# PlotMat — Protocolo Reprodutivel de Tribologia & Usinagem (${formatTribologyModeLabel(result.mode)})`,
    `# Amostra: ${sampleName}`,
    `# Pontos validos: ${result.pointCount}`,
  ];

  if (result.mode === 'friction_wear' && result.frictionWear) {
    const fw = result.frictionWear;
    lines.push(
      `# Carga normal F_N (N): ${f(result.resolvedParams.normalLoadN, 2)} | Velocidade v (m/s): ${f(result.resolvedParams.slidingSpeedMs, 3)} | Distancia total L (m): ${f(fw.totalDistanceM, 2)}`,
      `# Running-in L_run-in (m): ${f(fw.runInDistanceM, 2)} (${result.resolvedParams.steadyStateMode}) | mu_inicial: ${f(fw.cofInitial, 4)}`,
      `# Regime estacionario: mu_est = ${f(fw.cofSteadyMean, 4)} +/- ${f(fw.cofSteadyStd, 4)} (CV = ${f(fw.cofSteadyCvPct, 2)}%, min = ${f(fw.cofSteadyMin, 4)}, max = ${f(fw.cofSteadyMax, 4)})`,
    );
    if (fw.wear) {
      lines.push(
        `# Desgaste (${fw.wear.method}): V = ${f(fw.wear.volumeMm3, 5)} mm^3 | k = ${fSci(fw.wear.specificWearRateMm3Nm, 3)} mm^3/(N*m) | Severidade: ${fw.wear.severityLabel}`,
      );
    }
  } else if (result.mode === 'taylor_life' && result.taylorLife) {
    const t = result.taylorLife;
    lines.push(
      `# Equacao de Taylor (V_c * T^n = C): n = ${f(t.taylorN, 4)} +/- ${f(t.taylorNStdErr, 4)} | C = ${f(t.taylorC, 2)} m/min | R^2 = ${f(t.r2, 5)}`,
      `# Velocidades de referencia: V_15 = ${f(t.v15MMin, 2)} m/min | V_60 = ${f(t.v60MMin, 2)} m/min | V_${f(t.targetLifeMin, 0)} = ${f(t.vTargetMMin, 2)} m/min`,
    );
  } else if (result.mode === 'flank_wear' && result.flankWear) {
    const fl = result.flankWear;
    lines.push(
      `# Criterio V_B,crit (mm): ${f(fl.vbCriterionMm, 3)}${fl.cuttingSpeedMMin !== null ? ` | V_c (m/min): ${f(fl.cuttingSpeedMMin, 1)}` : ''}`,
      `# Vida de ferramenta T_vida (min): ${fl.toolLifeMin !== null ? f(fl.toolLifeMin, 2) : 'Nao atingida'} | V_B max (mm): ${f(fl.maxVbMm, 3)}`,
      `# Taxa linear dV_B/dt (um/min): ${fl.linearWearRateUmMin !== null ? f(fl.linearWearRateUmMin, 2) : 'N/A'}`,
    );
  }

  return lines;
}

/**
 * Gera CSV dos dados processados de Tribologia com cabeçalho `#`.
 */
export function buildTribologyProcessedCsv(
  sampleName: string,
  result: TribologyResult,
  locale: CsvLocale = 'pt-BR',
): string {
  const sep = locale === 'pt-BR' ? ';' : ',';
  const f = (v: number | null | undefined, d = 4) => fmtLocale(v, d, locale);
  const lines = [...buildTribologyCsvMetadataHeader(sampleName, result, locale)];

  if (result.mode === 'friction_wear' && result.frictionWear) {
    lines.push(
      [
        'Ponto',
        'Distancia_m',
        'Tempo_s',
        'COF_mu',
        'Forca_Atrito_N',
        'Regime',
      ].join(sep),
    );
    for (const pt of result.frictionWear.points) {
      lines.push(
        [
          String(pt.index + 1),
          f(pt.distanceM, 3),
          f(pt.timeS, 2),
          f(pt.cof, 5),
          f(pt.frictionForceN, 4),
          pt.isSteadyState ? 'Estacionario' : 'Running-in',
        ].join(sep),
      );
    }
  } else if (result.mode === 'taylor_life' && result.taylorLife) {
    lines.push(
      [
        'Ponto',
        'Vc_m_min',
        'Vida_T_min',
        'ln_Vc',
        'ln_T',
        'Vc_Predito_m_min',
        'T_Predito_min',
      ].join(sep),
    );
    for (const pt of result.taylorLife.points) {
      lines.push(
        [
          String(pt.index + 1),
          f(pt.cuttingSpeedMMin, 2),
          f(pt.toolLifeMin, 3),
          f(pt.lnSpeed, 5),
          f(pt.lnLife, 5),
          f(pt.predictedSpeedMMin, 2),
          f(pt.predictedLifeMin, 3),
        ].join(sep),
      );
    }
  } else if (result.mode === 'flank_wear' && result.flankWear) {
    lines.push(['Ponto', 'Tempo_min', 'VB_mm'].join(sep));
    for (const pt of result.flankWear.points) {
      lines.push(
        [String(pt.index + 1), f(pt.timeMin, 3), f(pt.vbMm, 4)].join(sep),
      );
    }
  }

  return lines.join('\n');
}

/**
 * Constrói `ScientificTableData` detalhada de um ensaio individual de Tribologia.
 */
export function buildTribologyDetailsTableData(
  sampleName: string,
  result: TribologyResult,
): ScientificTableData {
  if (result.mode === 'friction_wear' && result.frictionWear) {
    const fw = result.frictionWear;
    const rows: string[][] = [
      ['Carga normal (F_N)', `${fmtPt(result.resolvedParams.normalLoadN, 2)} N`],
      ['Velocidade de deslizamento (v)', `${fmtPt(result.resolvedParams.slidingSpeedMs, 3)} m/s`],
      ['Distância total (L_total)', `${fmtPt(fw.totalDistanceM, 2)} m`],
      ['Distância de running-in (L_run-in)', `${fmtPt(fw.runInDistanceM, 2)} m`],
      ['Atrito inicial (μ_inicial)', fmtPt(fw.cofInitial, 3)],
      [
        'Atrito estacionário (μ_est ± s_μ)',
        `${fmtPt(fw.cofSteadyMean, 3)} ± ${fmtPt(fw.cofSteadyStd, 3)} (CV = ${fmtPt(fw.cofSteadyCvPct, 2)}%)`,
      ],
      [
        'Faixa estacionária (μ_mín – μ_máx)',
        `${fmtPt(fw.cofSteadyMin, 3)} – ${fmtPt(fw.cofSteadyMax, 3)}`,
      ],
    ];
    if (fw.wear) {
      rows.push(
        [
          'Volume desgastado (V)',
          fw.wear.volumeMm3 !== null ? `${fmtPt(fw.wear.volumeMm3, 4)} mm³` : '—',
        ],
        [
          'Taxa de desgaste específico (k)',
          fw.wear.specificWearRateMm3Nm !== null
            ? `${fmtSciPt(fw.wear.specificWearRateMm3Nm, 2)} mm³/(N·m)`
            : '—',
        ],
        ['Classificação de desgaste', fw.wear.severityLabel],
      );
    }

    return {
      caption: `Resultados tribológicos (ASTM G99) — ${sampleName}`,
      label: 'tab:tribology-friction-wear',
      headers: ['Parâmetro', 'Valor'],
      alignments: ['l', 'r'],
      rows,
      notes: [
        `Regime estacionário identificado (${result.resolvedParams.steadyStateMode}) com ${fw.steadyStatePointCount} de ${result.pointCount} pontos.`,
      ],
    };
  }

  if (result.mode === 'taylor_life' && result.taylorLife) {
    const t = result.taylorLife;
    const rows: string[][] = t.points.map((pt) => [
      String(pt.index + 1),
      fmtPt(pt.cuttingSpeedMMin, 1),
      fmtPt(pt.toolLifeMin, 2),
      fmtPt(pt.predictedSpeedMMin, 1),
      fmtPt(pt.predictedLifeMin, 2),
    ]);

    return {
      caption: `Ajuste da equação de vida de Taylor (ISO 3685) — ${sampleName}`,
      label: 'tab:tribology-taylor',
      headers: [
        '#',
        'V_c exp. (m/min)',
        'T exp. (min)',
        'V_c pred. (m/min)',
        'T pred. (min)',
      ],
      alignments: ['c', 'r', 'r', 'r', 'r'],
      rows,
      notes: [
        `Equação ajustada: V_c·T^(${fmtPt(t.taylorN, 3)} ± ${fmtPt(t.taylorNStdErr, 3)}) = ${fmtPt(t.taylorC, 1)} m/min (R² = ${fmtPt(t.r2, 4)}).`,
        `V_15 = ${fmtPt(t.v15MMin, 1)} m/min; V_60 = ${fmtPt(t.v60MMin, 1)} m/min.`,
      ],
    };
  }

  const fl = result.flankWear!;
  const rows: string[][] = fl.points.map((pt) => [
    String(pt.index + 1),
    fmtPt(pt.timeMin, 2),
    fmtPt(pt.vbMm, 3),
  ]);

  return {
    caption: `Evolução do desgaste de flanco V_B (ISO 3685) — ${sampleName}`,
    label: 'tab:tribology-flank-wear',
    headers: ['#', 'Tempo (min)', 'V_B (mm)'],
    alignments: ['c', 'r', 'r'],
    rows,
    notes: [
      `Critério V_B,crit = ${fmtPt(fl.vbCriterionMm, 2)} mm. Vida interpolada: ${fl.toolLifeMin !== null ? `${fmtPt(fl.toolLifeMin, 2)} min` : 'critério não atingido'}.`,
      `Taxa linear de desgaste (20%–80%): ${fl.linearWearRateUmMin !== null ? `${fmtPt(fl.linearWearRateUmMin, 2)} µm/min` : '—'}.`,
    ],
  };
}

/** Item para tabela comparativa multi-amostra de Tribologia & Usinagem. */
export interface TribologyComparisonEntry {
  sampleName: string;
  result: TribologyResult;
}

/**
 * Constrói `ScientificTableData` comparativa entre múltiplas amostras de Tribologia.
 */
export function buildTribologyComparisonTableData(
  entries: readonly TribologyComparisonEntry[],
): ScientificTableData {
  const firstMode = entries[0]?.result.mode ?? 'friction_wear';
  const allSameMode = entries.every((e) => e.result.mode === firstMode);

  if (allSameMode && firstMode === 'friction_wear') {
    const rows = entries.map(({ sampleName, result }) => {
      const fw = result.frictionWear!;
      return [
        sampleName,
        fmtPt(result.resolvedParams.normalLoadN, 1),
        fmtPt(fw.totalDistanceM, 0),
        fmtPt(fw.runInDistanceM, 0),
        `${fmtPt(fw.cofSteadyMean, 3)} ± ${fmtPt(fw.cofSteadyStd, 3)}`,
        `${fmtPt(fw.cofSteadyCvPct, 1)}%`,
        fw.wear?.volumeMm3 !== null && fw.wear?.volumeMm3 !== undefined
          ? fmtPt(fw.wear.volumeMm3, 3)
          : '—',
        fw.wear?.specificWearRateMm3Nm !== null &&
        fw.wear?.specificWearRateMm3Nm !== undefined
          ? fmtSciPt(fw.wear.specificWearRateMm3Nm, 2)
          : '—',
      ];
    });

    return {
      caption: 'Comparativo tribológico pino-sobre-disco (ASTM G99)',
      label: 'tab:tribology-comparison-g99',
      headers: [
        'Amostra',
        'F_N (N)',
        'L (m)',
        'L_run-in (m)',
        'μ_est ± s_μ',
        'CV (%)',
        'V (mm³)',
        'k (mm³/(N·m))',
      ],
      alignments: ['l', 'r', 'r', 'r', 'r', 'r', 'r', 'r'],
      rows,
      notes: [
        'Coeficiente de atrito estacionário μ_est reportado como média ± desvio-padrão amostral.',
      ],
    };
  }

  if (allSameMode && firstMode === 'taylor_life') {
    const rows = entries.map(({ sampleName, result }) => {
      const t = result.taylorLife!;
      return [
        sampleName,
        String(result.pointCount),
        `${fmtPt(t.taylorN, 3)} ± ${fmtPt(t.taylorNStdErr, 3)}`,
        fmtPt(t.taylorC, 1),
        fmtPt(t.v15MMin, 1),
        fmtPt(t.v60MMin, 1),
        fmtPt(t.r2, 4),
      ];
    });

    return {
      caption: 'Comparativo de vida de ferramenta — Equação de Taylor (ISO 3685)',
      label: 'tab:tribology-comparison-taylor',
      headers: [
        'Amostra / Ferramenta',
        'N',
        'n ± σ_n',
        'C (m/min)',
        'V_15 (m/min)',
        'V_60 (m/min)',
        'R²',
      ],
      alignments: ['l', 'c', 'r', 'r', 'r', 'r', 'r'],
      rows,
    };
  }

  if (allSameMode && firstMode === 'flank_wear') {
    const rows = entries.map(({ sampleName, result }) => {
      const fl = result.flankWear!;
      return [
        sampleName,
        fl.cuttingSpeedMMin !== null ? fmtPt(fl.cuttingSpeedMMin, 1) : '—',
        fmtPt(fl.vbCriterionMm, 2),
        fl.toolLifeMin !== null ? fmtPt(fl.toolLifeMin, 2) : 'Não atingida',
        fmtPt(fl.maxVbMm, 3),
        fl.linearWearRateUmMin !== null
          ? fmtPt(fl.linearWearRateUmMin, 2)
          : '—',
      ];
    });

    return {
      caption: 'Comparativo de desgaste de flanco V_B (ISO 3685)',
      label: 'tab:tribology-comparison-flank',
      headers: [
        'Amostra / Condição',
        'V_c (m/min)',
        'V_B,crit (mm)',
        'T_vida (min)',
        'V_B máx (mm)',
        'dV_B/dt (µm/min)',
      ],
      alignments: ['l', 'r', 'r', 'r', 'r', 'r'],
      rows,
    };
  }

  // Tabela consolidada para modos mistos
  const rows = entries.map(({ sampleName, result }) => {
    let metric = '—';
    if (result.frictionWear) {
      metric = `μ_est = ${fmtPt(result.frictionWear.cofSteadyMean, 3)}`;
    } else if (result.taylorLife) {
      metric = `n = ${fmtPt(result.taylorLife.taylorN, 3)}; V_60 = ${fmtPt(result.taylorLife.v60MMin, 1)} m/min`;
    } else if (result.flankWear) {
      metric =
        result.flankWear.toolLifeMin !== null
          ? `T_vida = ${fmtPt(result.flankWear.toolLifeMin, 2)} min`
          : `V_B máx = ${fmtPt(result.flankWear.maxVbMm, 3)} mm`;
    }
    return [
      sampleName,
      formatTribologyModeLabel(result.mode),
      String(result.pointCount),
      metric,
    ];
  });

  return {
    caption: 'Resumo comparativo de análises de Tribologia & Usinagem',
    label: 'tab:tribology-comparison',
    headers: ['Amostra', 'Modo', 'N', 'Métrica principal'],
    alignments: ['l', 'l', 'c', 'r'],
    rows,
  };
}

/** Exporta tabela de detalhes diretamente em TSV (Word/Excel). */
export function buildTribologyDetailsTsv(
  sampleName: string,
  result: TribologyResult,
): string {
  return buildTsvTable(buildTribologyDetailsTableData(sampleName, result));
}

/** Exporta tabela de detalhes diretamente em LaTeX (`booktabs` + `escapeLatexCell`). */
export function buildTribologyDetailsLatex(
  sampleName: string,
  result: TribologyResult,
): string {
  return buildLatexTable(buildTribologyDetailsTableData(sampleName, result));
}

/** Exporta tabela comparativa multi-amostra diretamente em TSV. */
export function buildTribologyComparisonTsv(
  entries: readonly TribologyComparisonEntry[],
): string {
  return buildTsvTable(buildTribologyComparisonTableData(entries));
}

/** Exporta tabela comparativa multi-amostra diretamente em LaTeX. */
export function buildTribologyComparisonLatex(
  entries: readonly TribologyComparisonEntry[],
): string {
  return buildLatexTable(buildTribologyComparisonTableData(entries));
}

/**
 * Gera parágrafo científico pronto para a seção "Materiais e Métodos" (pt-BR)
 * cobrindo os 3 modos do módulo de Tribologia & Usinagem.
 */
export function buildTribologyMaterialsMethodsText(
  sampleName: string,
  result: TribologyResult,
): string {
  if (result.mode === 'friction_wear' && result.frictionWear) {
    const fw = result.frictionWear;
    const p = result.resolvedParams;
    const wearSentence =
      fw.wear && fw.wear.volumeMm3 !== null && fw.wear.specificWearRateMm3Nm !== null
        ? ` O volume desgastado determinado pelo método "${fw.wear.method === 'mass_loss' ? 'perda de massa (V = Δm/ρ)' : fw.wear.method === 'ball_scar' ? 'calota esférica ASTM G99' : 'volume direto'}" foi de V = ${fmtPt(fw.wear.volumeMm3, 4)} mm³, resultando em taxa de desgaste específico de Archard k = ${fmtSciPt(fw.wear.specificWearRateMm3Nm, 2)} mm³/(N·m) (${fw.wear.severityLabel}).`
        : '';

    return `O comportamento tribológico da amostra "${sampleName}" foi avaliado em ensaio de deslizamento pino-sobre-disco conforme a norma ASTM G99-17, sob carga normal de F_N = ${fmtPt(p.normalLoadN, 2)} N, velocidade linear de v = ${fmtPt(p.slidingSpeedMs, 2)} m/s e distância total de deslizamento de L = ${fmtPt(fw.totalDistanceM, 1)} m (${result.pointCount} pontos). Após o período de acomodação inicial (running-in) de aproximadamente ${fmtPt(fw.runInDistanceM, 1)} m (μ_inicial = ${fmtPt(fw.cofInitial, 3)}), o coeficiente de atrito em regime estacionário estabilizou-se em μ_est = ${fmtPt(fw.cofSteadyMean, 3)} ± ${fmtPt(fw.cofSteadyStd, 3)} (CV = ${fmtPt(fw.cofSteadyCvPct, 2)}%).${wearSentence}`;
  }

  if (result.mode === 'taylor_life' && result.taylorLife) {
    const t = result.taylorLife;
    return `A avaliação de vida de ferramenta da condição "${sampleName}" foi conduzida segundo a norma ISO 3685:1993 em ${result.pointCount} velocidades de corte. O ajuste linear em escala logarítmica da equação de Taylor (V_c·T^n = C) forneceu expoente n = ${fmtPt(t.taylorN, 3)} ± ${fmtPt(t.taylorNStdErr, 3)} (${t.materialRangeHint}) e constante C = ${fmtPt(t.taylorC, 1)} m/min (R² = ${fmtPt(t.r2, 4)}). A partir do modelo ajustado, estimaram-se as velocidades de corte de referência V_15 = ${fmtPt(t.v15MMin, 1)} m/min e V_60 = ${fmtPt(t.v60MMin, 1)} m/min.`;
  }

  const fl = result.flankWear!;
  const vcPhrase =
    fl.cuttingSpeedMMin !== null
      ? ` à velocidade de corte V_c = ${fmtPt(fl.cuttingSpeedMMin, 1)} m/min`
      : '';
  const lifePhrase =
    fl.toolLifeMin !== null
      ? `atingiu o critério de fim de vida V_B,crit = ${fmtPt(fl.vbCriterionMm, 2)} mm em T_vida = ${fmtPt(fl.toolLifeMin, 2)} min (interpolação linear)`
      : `atingiu desgaste máximo de V_B = ${fmtPt(fl.maxVbMm, 3)} mm em ${fmtPt(fl.maxTimeMin, 1)} min sem alcançar o critério de fim de vida V_B,crit = ${fmtPt(fl.vbCriterionMm, 2)} mm (sem extrapolação)`;
  const ratePhrase =
    fl.linearWearRateUmMin !== null
      ? `, apresentando taxa linear de desgaste no estágio intermediário (20%–80%) de dV_B/dt = ${fmtPt(fl.linearWearRateUmMin, 2)} µm/min`
      : '';

  return `A evolução do desgaste de flanco V_B para a condição "${sampleName}" foi monitorada conforme a norma ISO 3685:1993${vcPhrase} ao longo de ${result.pointCount} medições. A curva experimental ${lifePhrase}${ratePhrase}.`;
}
