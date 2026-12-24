import type { CsvLocale } from '../../core/export/index.ts';
import {
  buildLatexTable,
  buildTsvTable,
  type ScientificTableData,
} from '../../core/export/tableExport.ts';
import { convertSteelHardnessE140 } from './compute.ts';
import type {
  CharpyEnergyUnit,
  CharpyTempUnit,
  FatigueStressType,
  HardnessDistanceUnit,
  HardnessScale,
  MechTestsMode,
  MechTestsResult,
} from './schema.ts';

function fmtPt(v: number | null | undefined, dec = 2): string {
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

function fmtTempUnit(u: CharpyTempUnit): string {
  return u === 'C' ? '°C' : 'K';
}

function fmtEnergyUnit(u: CharpyEnergyUnit): string {
  return u === 'J' ? 'J' : 'ft·lbf';
}

function fmtDistUnit(u: HardnessDistanceUnit): string {
  return u === 'um' ? 'µm' : 'mm';
}

function formatSteelE140Equiv(
  value: number,
  scale: HardnessScale,
  convertSteelE140: boolean,
): string {
  if (!convertSteelE140 || scale === 'HRA' || !Number.isFinite(value)) {
    return '—';
  }
  const conv = convertSteelHardnessE140(value, scale);
  if (scale === 'HRC') {
    return conv.hv !== null ? `${fmtPt(conv.hv, 0)} HV` : '—';
  }
  if (scale === 'HV' || scale === 'HBW') {
    return conv.hrc !== null ? `${fmtPt(conv.hrc, 1)} HRC` : '—';
  }
  return '—';
}

export function formatStressTypeLabel(t: FatigueStressType): string {
  switch (t) {
    case 'Sa':
      return 'Amplitude S_a';
    case 'Smax':
      return 'Máxima S_max';
    case 'DeltaS':
      return 'Faixa ΔS';
  }
}

export function formatMechTestsModeLabel(mode: MechTestsMode): string {
  switch (mode) {
    case 'fatigue_sn':
      return 'Fadiga S-N (ASTM E739 / Basquin)';
    case 'charpy_dbtt':
      return 'Impacto Charpy DBTT (ASTM E23)';
    case 'hardness_profile':
      return 'Perfil de Dureza / Camada (ISO 2639 / ASTM E140)';
  }
}

/**
 * Cabeçalho de metadados comentados (`# `) para CSV reprodutível do módulo `mechtests`.
 */
export function buildMechTestsCsvMetadataHeader(
  sampleName: string,
  result: MechTestsResult,
  locale: CsvLocale = 'pt-BR',
): string[] {
  const f = (v: number | null | undefined, d: number) =>
    fmtLocale(v, d, locale);

  const lines: string[] = [
    `# PlotMat — Protocolo Reprodutivel de Ensaios Mecanicos Complementares (${formatMechTestsModeLabel(result.mode)})`,
    `# Amostra: ${sampleName}`,
  ];

  if (result.mode === 'fatigue_sn' && result.fatigueSN) {
    const sn = result.fatigueSN;
    lines.push(
      `# Norma: ASTM E739-10 | Tipo de tensao: ${sn.stressType} (${sn.stressUnit}) | Razao R: ${f(sn.stressRatioR, 2)} | Falhas: ${sn.failureCount} | Run-outs: ${sn.runoutCount}`,
    );
    if (sn.valid) {
      lines.push(
        `# Equacao ASTM E739: ${sn.e739EquationText} | A = ${f(sn.interceptA, 4)} +/- ${f(sn.interceptAStdErr, 4)} | B = ${f(sn.slopeB, 4)} +/- ${f(sn.slopeBStdErr, 4)}`,
        `# Equacao de Basquin: ${sn.basquinEquationText} | b = ${f(sn.basquinExponentB, 5)} | C = ${f(sn.basquinCoeffC, 2)} ${sn.stressUnit}`,
        `# Qualidade: R^2 = ${f(sn.r2, 5)} | s_logN = ${f(sn.residualStdLogN, 5)} | dof = ${sn.dof} | S(1e6) = ${sn.fatigueStrength1e6 !== null ? `${f(sn.fatigueStrength1e6, 2)} ${sn.stressUnit}` : 'N/A'} | S(1e7) = ${sn.fatigueStrength1e7 !== null ? `${f(sn.fatigueStrength1e7, 2)} ${sn.stressUnit}` : 'N/A'}`,
      );
    }
  } else if (result.mode === 'charpy_dbtt' && result.charpyDbtt) {
    const ch = result.charpyDbtt;
    const tU = fmtTempUnit(ch.tempUnit);
    const eU = fmtEnergyUnit(ch.energyUnit);
    lines.push(
      `# Norma: ASTM E23-18 | Pontos: ${result.pointCount} | Convergencia LM: ${ch.converged ? 'Sim' : 'Nao'} (${ch.iterations} iteracoes)`,
    );
    if (ch.valid) {
      const critStr = ch.criteriaTemperatures
        .map(
          (c) =>
            `T_${c.energyJ}J = ${c.temperature !== null ? `${f(c.temperature, 2)} ${tU}` : 'N/A'}`,
        )
        .join(' | ');
      lines.push(
        `# Equacao: ${ch.equationText}`,
        `# Patamares: LSE = ${f(ch.lse, 2)} ${eU} | USE = ${f(ch.use, 2)} ${eU} | DBTT_mid (T0) = ${f(ch.dbttMid, 2)} +/- ${f(ch.paramT0StdErr, 2)} ${tU} | C = ${f(ch.paramC, 2)} ${tU}`,
        `# Qualidade: R^2 = ${f(ch.r2, 5)} | RMSE = ${f(ch.rmse, 3)} ${eU}${critStr ? ` | ${critStr}` : ''}`,
      );
    }
  } else if (result.mode === 'hardness_profile' && result.hardnessProfile) {
    const hp = result.hardnessProfile;
    const dU = fmtDistUnit(hp.distanceUnit);
    lines.push(
      `# Normas: ISO 2639 / ASTM E384 / ASTM E140 | Escala: ${hp.scale} | Limite de camada: ${f(hp.thresholdHardness, 1)} ${hp.scale} | Pontos: ${result.pointCount}`,
    );
    if (hp.valid) {
      lines.push(
        `# CHD: ${hp.caseDepth !== null ? `${f(hp.caseDepth, 4)} ${dU}` : 'Nao cruzado'} | Superficie: ${f(hp.surfaceHardness, 1)} ${hp.scale} | Nucleo: ${f(hp.coreHardness, 1)} ${hp.scale}`,
        `# Estatisticas: Max = ${f(hp.max, 1)} | Min = ${f(hp.min, 1)} | Media = ${f(hp.mean, 1)} | Desvio = ${f(hp.std, 2)} | CV = ${f(hp.cvPct, 2)}%`,
      );
    }
  }

  return lines;
}

/**
 * Gera CSV dos dados processados do módulo `mechtests` com cabeçalho `#`.
 */
export function buildMechTestsProcessedCsv(
  sampleName: string,
  result: MechTestsResult,
  locale: CsvLocale = 'pt-BR',
): string {
  const sep = locale === 'pt-BR' ? ';' : ',';
  const f = (v: number | null | undefined, d = 4) => fmtLocale(v, d, locale);
  const lines = [...buildMechTestsCsvMetadataHeader(sampleName, result, locale)];

  if (result.mode === 'fatigue_sn' && result.fatigueSN) {
    const sn = result.fatigueSN;
    lines.push(
      [
        'Ponto',
        `Tensao_${sn.stressUnit}`,
        'Ciclos_N',
        'Runout',
        'log10_S',
        'log10_N',
        'log10_N_Predito',
        'Residuo_log10_N',
      ].join(sep),
    );
    for (const pt of sn.points) {
      lines.push(
        [
          String(pt.index + 1),
          f(pt.stress, 3),
          f(pt.cycles, 0),
          pt.isRunout ? 'Sim' : 'Nao',
          f(pt.log10Stress, 5),
          f(pt.log10Cycles, 5),
          f(pt.predictedLog10Cycles, 5),
          f(pt.residualLog10Cycles, 5),
        ].join(sep),
      );
    }
  } else if (result.mode === 'charpy_dbtt' && result.charpyDbtt) {
    const ch = result.charpyDbtt;
    lines.push(
      [
        'Ponto',
        `Temperatura_${ch.tempUnit}`,
        `Energia_${ch.energyUnit}`,
        `Energia_Predita_${ch.energyUnit}`,
        `Residuo_${ch.energyUnit}`,
      ].join(sep),
    );
    for (const pt of ch.points) {
      lines.push(
        [
          String(pt.index + 1),
          f(pt.temp, 2),
          f(pt.energy, 3),
          f(pt.predictedEnergy, 3),
          f(pt.residual, 3),
        ].join(sep),
      );
    }
  } else if (result.mode === 'hardness_profile' && result.hardnessProfile) {
    const hp = result.hardnessProfile;
    const headers = [
      'Ponto',
      `Distancia_${hp.distanceUnit}`,
      `Dureza_${hp.scale}`,
    ];
    if (hp.convertSteelE140) {
      headers.push('E140_HV', 'E140_HRC', 'E140_HBW');
    }
    lines.push(headers.join(sep));
    for (const pt of hp.points) {
      const cols = [
        String(pt.index + 1),
        f(pt.distance, 4),
        f(pt.hardness, 2),
      ];
      if (hp.convertSteelE140) {
        cols.push(
          f(pt.e140?.hv, 1),
          f(pt.e140?.hrc, 1),
          f(pt.e140?.hbw, 1),
        );
      }
      lines.push(cols.join(sep));
    }
  }

  return lines.join('\n');
}

/**
 * Constrói `ScientificTableData` detalhada para um resultado individual do módulo `mechtests`.
 */
export function buildMechTestsDetailsTableData(
  sampleName: string,
  result: MechTestsResult,
): ScientificTableData {
  if (result.mode === 'fatigue_sn' && result.fatigueSN) {
    const sn = result.fatigueSN;
    const rows: string[][] = [
      [
        'Intercepto ASTM E739 (A)',
        fmtPt(sn.interceptA, 4),
        fmtPt(sn.interceptAStdErr, 4),
        '—',
      ],
      [
        'Inclinação ASTM E739 (B)',
        fmtPt(sn.slopeB, 4),
        fmtPt(sn.slopeBStdErr, 4),
        '—',
      ],
      [
        'Expoente de Basquin (b = 1/B)',
        fmtPt(sn.basquinExponentB, 4),
        fmtPt(sn.basquinExponentBStdErr, 4),
        'adimensional',
      ],
      [
        'Coeficiente de Basquin (C)',
        fmtPt(sn.basquinCoeffC, 2),
        '—',
        sn.stressUnit,
      ],
      ['Desvio padrão residual (s_logN)', fmtPt(sn.residualStdLogN, 4), '—', 'décadas'],
      ['Coeficiente de determinação (R²)', fmtPt(sn.r2, 5), '—', '—'],
      ...sn.predictions.map((pred) => [
        `Resistência à fadiga S(${pred.cycles.toExponential(0)})`,
        fmtPt(pred.predictedStress, 2),
        '—',
        sn.stressUnit,
      ]),
    ];

    return {
      caption: `Parâmetros da curva S-N de fadiga (ASTM E739 / Basquin) — ${sampleName}`,
      label: 'tab:mechtests-fatigue-sn',
      headers: ['Parâmetro', 'Estimativa', 'Incerteza (±σ)', 'Unidade'],
      alignments: ['l', 'r', 'r', 'c'],
      rows,
      notes: [
        `Regressão ASTM E739 (${formatStressTypeLabel(sn.stressType)}, R = ${fmtPt(sn.stressRatioR, 2)}): ${sn.e739EquationText}.`,
        `Falhas usadas na regressão: ${sn.failureCount}; run-outs excluídos: ${sn.runoutCount}; graus de liberdade ν = ${sn.dof}.`,
      ],
    };
  }

  if (result.mode === 'charpy_dbtt' && result.charpyDbtt) {
    const ch = result.charpyDbtt;
    const tU = fmtTempUnit(ch.tempUnit);
    const eU = fmtEnergyUnit(ch.energyUnit);

    const rows: string[][] = [
      ['Patamar inferior (LSE = A − B)', fmtPt(ch.lse, 2), fmtPt(ch.lseStdErr, 2), eU],
      ['Patamar superior (USE = A + B)', fmtPt(ch.use, 2), fmtPt(ch.useStdErr, 2), eU],
      ['DBTT média (T₀)', fmtPt(ch.dbttMid, 2), fmtPt(ch.paramT0StdErr, 2), tU],
      ['Largura de transição (C)', fmtPt(ch.paramC, 2), fmtPt(ch.paramCStdErr, 2), tU],
      ...ch.criteriaTemperatures.map((c) => [
        `Temperatura de transição T_${c.energyJ}J`,
        fmtPt(c.temperature, 2),
        '—',
        tU,
      ]),
      ['Coeficiente de determinação (R²)', fmtPt(ch.r2, 5), '—', '—'],
      ['Erro quadrático médio (RMSE)', fmtPt(ch.rmse, 3), '—', eU],
    ];

    return {
      caption: `Parâmetros da curva de transição dúctil-frágil Charpy (ASTM E23) — ${sampleName}`,
      label: 'tab:mechtests-charpy-dbtt',
      headers: ['Parâmetro', 'Estimativa', 'Incerteza (±σ)', 'Unidade'],
      alignments: ['l', 'r', 'r', 'c'],
      rows,
      notes: [
        `Ajuste não linear por Levenberg–Marquardt (N = ${result.pointCount}, ν = ${ch.dof}): ${ch.equationText}.`,
      ],
    };
  }

  const hp = result.hardnessProfile!;
  const dU = fmtDistUnit(hp.distanceUnit);
  const rows: string[][] = [
    [
      `Profundidade efetiva de camada (CHD_${fmtPt(hp.thresholdHardness, 0)} ${hp.scale})`,
      hp.caseDepth !== null ? fmtPt(hp.caseDepth, 4) : 'Não cruzado',
      dU,
      '—',
    ],
    [
      'Dureza superficial',
      fmtPt(hp.surfaceHardness, 1),
      hp.scale,
      formatSteelE140Equiv(hp.surfaceHardness, hp.scale, hp.convertSteelE140),
    ],
    [
      'Dureza de núcleo (20% finais)',
      fmtPt(hp.coreHardness, 1),
      hp.scale,
      formatSteelE140Equiv(hp.coreHardness, hp.scale, hp.convertSteelE140),
    ],
    [
      'Máxima',
      fmtPt(hp.max, 1),
      hp.scale,
      formatSteelE140Equiv(hp.max, hp.scale, hp.convertSteelE140),
    ],
    [
      'Mínima',
      fmtPt(hp.min, 1),
      hp.scale,
      formatSteelE140Equiv(hp.min, hp.scale, hp.convertSteelE140),
    ],
    [
      'Média ± desvio padrão',
      `${fmtPt(hp.mean, 1)} ± ${fmtPt(hp.std, 1)}`,
      hp.scale,
      formatSteelE140Equiv(hp.mean, hp.scale, hp.convertSteelE140),
    ],
    ['Coeficiente de variação (CV)', fmtPt(hp.cvPct, 2), '%', '—'],
  ];

  return {
    caption: `Resumo do perfil de dureza e profundidade efetiva de camada (ISO 2639 / ASTM E140) — ${sampleName}`,
    label: 'tab:mechtests-hardness-profile',
    headers: ['Métrica', 'Valor', 'Unidade', 'Equiv. ASTM E140'],
    alignments: ['l', 'r', 'c', 'r'],
    rows,
    notes: [
      `N = ${result.pointCount} indentações (${hp.groupedProfile.length} posições); dureza limite = ${fmtPt(hp.thresholdHardness, 1)} ${hp.scale}.`,
      hp.convertSteelE140
        ? 'Equivalência aproximada ASTM E140 válida apenas para aços carbono/baixa liga (240–940 HV).'
        : 'Conversão ASTM E140 desabilitada.',
    ],
  };
}

/** Item para tabela comparativa multi-amostra do módulo `mechtests`. */
export interface MechTestsComparisonEntry {
  sampleName: string;
  result: MechTestsResult;
}

/**
 * Constrói `ScientificTableData` comparativa entre múltiplas análises `mechtests`.
 */
export function buildMechTestsComparisonTableData(
  entries: readonly MechTestsComparisonEntry[],
): ScientificTableData {
  const firstMode = entries[0]?.result.mode ?? 'fatigue_sn';
  const allSameMode = entries.every((e) => e.result.mode === firstMode);

  if (allSameMode && firstMode === 'fatigue_sn') {
    const rows = entries.map(({ sampleName, result }) => {
      const sn = result.fatigueSN!;
      return [
        sampleName,
        `${sn.failureCount} (${sn.runoutCount} RO)`,
        fmtPt(sn.basquinExponentB, 4),
        fmtPt(sn.basquinCoeffC, 1),
        fmtPt(sn.fatigueStrength1e6, 1),
        fmtPt(sn.fatigueStrength1e7, 1),
        fmtPt(sn.r2, 4),
      ];
    });
    return {
      caption: 'Comparativo de curvas S-N de fadiga (ASTM E739 / Basquin)',
      label: 'tab:mechtests-comparison-fatigue',
      headers: [
        'Amostra',
        'Falhas (RO)',
        'b',
        'C',
        'S(10^6)',
        'S(10^7)',
        'R²',
      ],
      alignments: ['l', 'c', 'r', 'r', 'r', 'r', 'r'],
      rows,
    };
  }

  if (allSameMode && firstMode === 'charpy_dbtt') {
    const rows = entries.map(({ sampleName, result }) => {
      const ch = result.charpyDbtt!;
      const t27 = ch.criteriaTemperatures.find((c) => c.energyJ === 27);
      return [
        sampleName,
        fmtPt(ch.lse, 1),
        fmtPt(ch.use, 1),
        fmtPt(ch.dbttMid, 2),
        fmtPt(t27?.temperature, 2),
        fmtPt(ch.r2, 4),
      ];
    });
    return {
      caption: 'Comparativo de transição dúctil-frágil Charpy (ASTM E23)',
      label: 'tab:mechtests-comparison-charpy',
      headers: ['Amostra', 'LSE', 'USE', 'DBTT (T₀)', 'T_27J', 'R²'],
      alignments: ['l', 'r', 'r', 'r', 'r', 'r'],
      rows,
    };
  }

  if (allSameMode && firstMode === 'hardness_profile') {
    const rows = entries.map(({ sampleName, result }) => {
      const hp = result.hardnessProfile!;
      return [
        sampleName,
        hp.scale,
        hp.caseDepth !== null
          ? `${fmtPt(hp.caseDepth, 4)} ${fmtDistUnit(hp.distanceUnit)}`
          : '—',
        fmtPt(hp.surfaceHardness, 1),
        fmtPt(hp.coreHardness, 1),
        fmtPt(hp.mean, 1),
      ];
    });
    return {
      caption: 'Comparativo de perfis de dureza e profundidade efetiva de camada (ISO 2639)',
      label: 'tab:mechtests-comparison-hardness',
      headers: [
        'Amostra',
        'Escala',
        'CHD',
        'Superfície',
        'Núcleo',
        'Média',
      ],
      alignments: ['l', 'c', 'r', 'r', 'r', 'r'],
      rows,
    };
  }

  // Modos mistos
  const rows = entries.map(({ sampleName, result }) => {
    let summary = '—';
    if (result.fatigueSN?.valid) {
      summary = `b = ${fmtPt(result.fatigueSN.basquinExponentB, 4)}; S(10^6) = ${fmtPt(result.fatigueSN.fatigueStrength1e6, 1)} ${result.fatigueSN.stressUnit}`;
    } else if (result.charpyDbtt?.valid) {
      summary = `DBTT = ${fmtPt(result.charpyDbtt.dbttMid, 2)} ${fmtTempUnit(result.charpyDbtt.tempUnit)}; USE = ${fmtPt(result.charpyDbtt.use, 1)} ${fmtEnergyUnit(result.charpyDbtt.energyUnit)}`;
    } else if (result.hardnessProfile?.valid) {
      const hp = result.hardnessProfile;
      summary =
        hp.caseDepth !== null
          ? `CHD = ${fmtPt(hp.caseDepth, 4)} ${fmtDistUnit(hp.distanceUnit)}`
          : `Média = ${fmtPt(hp.mean, 1)} ${hp.scale}`;
    }
    return [
      sampleName,
      formatMechTestsModeLabel(result.mode),
      String(result.pointCount),
      summary,
    ];
  });

  return {
    caption: 'Resumo comparativo de ensaios mecânicos complementares',
    label: 'tab:mechtests-comparison',
    headers: ['Amostra', 'Modo', 'N', 'Resultado principal'],
    alignments: ['l', 'l', 'c', 'r'],
    rows,
  };
}

/** Exporta tabela de detalhes diretamente em TSV (Word/Excel). */
export function buildMechTestsDetailsTsv(
  sampleName: string,
  result: MechTestsResult,
): string {
  return buildTsvTable(buildMechTestsDetailsTableData(sampleName, result));
}

/** Exporta tabela de detalhes diretamente em LaTeX (`booktabs` + `escapeLatexCell`). */
export function buildMechTestsDetailsLatex(
  sampleName: string,
  result: MechTestsResult,
): string {
  return buildLatexTable(buildMechTestsDetailsTableData(sampleName, result));
}

/** Exporta tabela comparativa diretamente em TSV. */
export function buildMechTestsComparisonTsv(
  entries: readonly MechTestsComparisonEntry[],
): string {
  return buildTsvTable(buildMechTestsComparisonTableData(entries));
}

/** Exporta tabela comparativa diretamente em LaTeX (`booktabs`). */
export function buildMechTestsComparisonLatex(
  entries: readonly MechTestsComparisonEntry[],
): string {
  return buildLatexTable(buildMechTestsComparisonTableData(entries));
}

/**
 * Gera parágrafo científico pronto para a seção "Materiais e Métodos" (pt-BR)
 * cobrindo os 3 modos do módulo de Ensaios Mecânicos Complementares.
 */
export function buildMechTestsMaterialsMethodsText(
  sampleName: string,
  result: MechTestsResult,
): string {
  if (result.mode === 'fatigue_sn' && result.fatigueSN) {
    const sn = result.fatigueSN;
    if (!sn.valid) {
      return `A análise de fadiga S-N para "${sampleName}" não pôde ser concluída devido ao número insuficiente de corpos de prova com fratura.`;
    }
    const s1e6Phrase =
      sn.fatigueStrength1e6 !== null
        ? ` A resistência à fadiga mediana estimada foi de ${fmtPt(sn.fatigueStrength1e6, 1)} ${sn.stressUnit} para 10^6 ciclos` +
          (sn.fatigueStrength1e7 !== null
            ? ` e ${fmtPt(sn.fatigueStrength1e7, 1)} ${sn.stressUnit} para 10^7 ciclos.`
            : '.')
        : '';
    return `Os dados de vida em fadiga de "${sampleName}" (${formatStressTypeLabel(sn.stressType)}, razão de tensões R = ${fmtPt(sn.stressRatioR, 2)}) foram analisados conforme a norma ASTM E739-10 por regressão linear de log10(N) em função de log10(S), considerando ${sn.failureCount} corpos de prova com falha e excluindo ${sn.runoutCount} ensaio(s) suspenso(s) (run-outs). O ajuste resultou em A = ${fmtPt(sn.interceptA, 3)} ± ${fmtPt(sn.interceptAStdErr, 3)} e B = ${fmtPt(sn.slopeB, 3)} ± ${fmtPt(sn.slopeBStdErr, 3)} (R² = ${fmtPt(sn.r2, 4)}, desvio padrão residual s_logN = ${fmtPt(sn.residualStdLogN, 4)}), correspondendo aos parâmetros de Basquin b = ${fmtPt(sn.basquinExponentB, 4)} e C = ${fmtPt(sn.basquinCoeffC, 1)} ${sn.stressUnit}.${s1e6Phrase}`;
  }

  if (result.mode === 'charpy_dbtt' && result.charpyDbtt) {
    const ch = result.charpyDbtt;
    if (!ch.valid) {
      return `A curva de transição dúctil-frágil Charpy para "${sampleName}" não pôde ser ajustada devido a dados insuficientes.`;
    }
    const tU = fmtTempUnit(ch.tempUnit);
    const eU = fmtEnergyUnit(ch.energyUnit);
    const critParts = ch.criteriaTemperatures
      .filter((c) => c.temperature !== null)
      .map((c) => `T_${c.energyJ}J = ${fmtPt(c.temperature, 2)} ${tU}`);
    const critPhrase =
      critParts.length > 0
        ? ` Para os critérios normativos de energia, determinaram-se ${critParts.join(' e ')}.`
        : '';
    return `A transição dúctil-frágil por impacto Charpy de "${sampleName}" (N = ${result.pointCount} ensaios, ASTM E23-18) foi modelada pela função tangente hiperbólica E(T) = A + B·tanh((T − T₀)/C) via algoritmo não linear de Levenberg–Marquardt. Obtiveram-se patamar inferior LSE = ${fmtPt(ch.lse, 1)} ${eU}, patamar superior USE = ${fmtPt(ch.use, 1)} ${eU}, temperatura média de transição DBTT = ${fmtPt(ch.dbttMid, 2)} ± ${fmtPt(ch.paramT0StdErr, 2)} ${tU} e largura de transição C = ${fmtPt(ch.paramC, 2)} ${tU} (R² = ${fmtPt(ch.r2, 4)}, RMSE = ${fmtPt(ch.rmse, 2)} ${eU}).${critPhrase}`;
  }

  const hp = result.hardnessProfile!;
  if (!hp.valid) {
    return `O perfil de dureza para "${sampleName}" não pôde ser processado devido à ausência de pontos válidos.`;
  }
  const dU = fmtDistUnit(hp.distanceUnit);
  const chdPhrase =
    hp.caseDepth !== null
      ? `a profundidade efetiva de camada determinada por interpolação linear no limite de ${fmtPt(hp.thresholdHardness, 0)} ${hp.scale} foi CHD = ${fmtPt(hp.caseDepth, 4)} ${dU}`
      : `o perfil não cruzou o limite especificado de ${fmtPt(hp.thresholdHardness, 0)} ${hp.scale}`;
  const maxEquiv = formatSteelE140Equiv(hp.max, hp.scale, hp.convertSteelE140);
  const e140Phrase =
    maxEquiv !== '—'
      ? ` As equivalências aproximadas segundo a norma ASTM E140 indicaram dureza máxima de ~${maxEquiv}.`
      : '';
  return `O perfil de dureza (${hp.scale}) de "${sampleName}" (N = ${result.pointCount} medições, ISO 2639 / ASTM E384) apresentou dureza superficial de ${fmtPt(hp.surfaceHardness, 1)} ${hp.scale}, dureza de núcleo de ${fmtPt(hp.coreHardness, 1)} ${hp.scale} e valor médio global de ${fmtPt(hp.mean, 1)} ± ${fmtPt(hp.std, 1)} ${hp.scale} (mín. ${fmtPt(hp.min, 1)}, máx. ${fmtPt(hp.max, 1)} ${hp.scale}); ${chdPhrase}.${e140Phrase}`;
}
