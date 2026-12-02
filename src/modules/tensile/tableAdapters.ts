import type { ScientificTableData } from '../../core/export/tableExport.ts';
import { computeDescriptiveStats } from '../../core/math/statistics.ts';
import type { TensileResult } from './schema.ts';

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

export interface SingleTensileTableOptions {
  yieldOffset?: number;
  chordRange?: [number, number];
  secantStrain?: number;
  smoothingEnabled?: boolean;
}

/**
 * Converte o resultado de um único corpo de prova de tração em estrutura tabular
 * científica pronta para cópia em LaTeX (`booktabs`) ou Word/Excel (`TSV`).
 */
export function buildSingleTensileTableData(
  specimenName: string,
  result: TensileResult,
  options?: SingleTensileTableOptions,
): ScientificTableData {
  const offsetPct =
    options?.yieldOffset !== undefined ? options.yieldOffset * 100 : 0.2;
  const yieldSymbol =
    Math.abs(offsetPct - 0.2) < 1e-6
      ? 'σ₀,₂'
      : `σ(${fmtPt(offsetPct, 2)}%)`;

  const nDisplay =
    result.hollomonFit !== null
      ? `${fmtPt(result.hollomonFit.n, 3)} ± ${fmtPt(result.hollomonFit.nStandardError, 3)}`
      : '—';

  const modulusLabel =
    result.modulusMode === 'chord'
      ? 'Módulo Cordal (ISO 527-1)'
      : result.modulusMode === 'secant'
        ? 'Módulo Secante (ASTM D638)'
        : 'Módulo de Elasticidade';

  const yieldRows: string[][] =
    result.yieldMode === 'luders'
      ? [
          [
            'Limite de Escoamento Superior',
            'ReH',
            fmtOptPt(result.upperYieldMpa, 1),
            'MPa',
          ],
          [
            'Limite de Escoamento Inferior',
            'ReL',
            fmtOptPt(result.lowerYieldMpa, 1),
            'MPa',
          ],
        ]
      : result.yieldMode === 'zero_slope'
        ? [
            [
              'Limite de Escoamento (dσ/dε = 0)',
              'σy',
              fmtOptPt(result.yieldStrengthMPa, 1),
              'MPa',
            ],
          ]
        : [
            [
              'Limite de Escoamento (Offset)',
              yieldSymbol,
              fmtOptPt(result.yieldStrengthMPa, 1),
              'MPa',
            ],
          ];

  const elastomerRows: string[][] = [];
  if (result.modulus100Mpa !== null) {
    elastomerRows.push([
      'Tensão Nominal a 100% (ASTM D412)',
      'M₁₀₀',
      fmtPt(result.modulus100Mpa, 2),
      'MPa',
    ]);
  }
  if (result.modulus200Mpa !== null) {
    elastomerRows.push([
      'Tensão Nominal a 200% (ASTM D412)',
      'M₂₀₀',
      fmtPt(result.modulus200Mpa, 2),
      'MPa',
    ]);
  }
  if (result.modulus300Mpa !== null) {
    elastomerRows.push([
      'Tensão Nominal a 300% (ASTM D412)',
      'M₃₀₀',
      fmtPt(result.modulus300Mpa, 2),
      'MPa',
    ]);
  }

  const notes: string[] = [
    'Normas de referência: ASTM E8/E8M, ASTM D638, ISO 527-1, ASTM E646, ASTM D412.',
  ];
  if (result.modulusMode === 'chord') {
    const [e1, e2] = options?.chordRange ?? [0.0005, 0.0025];
    notes.push(
      `Módulo cordal calculado entre ${fmtPt(e1 * 100, 2)}% e ${fmtPt(e2 * 100, 2)}% de deformação.`,
    );
  } else if (result.modulusMode === 'secant') {
    const es = options?.secantStrain ?? 0.01;
    notes.push(
      `Módulo secante calculado em ${fmtPt(es * 100, 2)}% de deformação.`,
    );
  }
  if (result.yieldMode === 'zero_slope') {
    notes.push('Escoamento determinado pelo primeiro máximo local (dσ/dε = 0).');
  } else if (result.yieldMode === 'luders') {
    notes.push(
      'Escoamento descontínuo (Lüders): reportados limites superior (ReH) e inferior (ReL).',
    );
  }
  if (result.toeShiftStrain !== 0) {
    notes.push(
      `Correção de toe region aplicada (ε₀ = ${fmtPt(result.toeShiftStrain, 6)} mm/mm).`,
    );
  }
  if (options?.smoothingEnabled) {
    notes.push('Suavização Savitzky-Golay aplicada à curva de tensão.');
  }
  if (!result.hollomonStatus.applicable && result.hollomonStatus.reason) {
    notes.push(`Hollomon não aplicável: ${result.hollomonStatus.reason}`);
  }

  return {
    caption: `Propriedades mecânicas em tração — ${specimenName}`,
    label: 'tab:tracao-resultados',
    headers: ['Propriedade', 'Símbolo', 'Valor', 'Unidade'],
    alignments: ['l', 'c', 'r', 'l'],
    rows: [
      [modulusLabel, 'E', fmtPt(result.youngsModulusGPa, 2), 'GPa'],
      [
        'Coeficiente de Determinação (Região Elástica)',
        'R²',
        fmtPt(result.elasticFit.r2, 5),
        '—',
      ],
      ...yieldRows,
      [
        'Limite de Resistência à Tração',
        'σUTS',
        fmtPt(result.utsMPa, 1),
        'MPa',
      ],
      ['Deformação Uniforme', 'εu', fmtPt(result.uniformStrain * 100, 2), '%'],
      [
        'Alongamento na Ruptura',
        'εf',
        fmtPt(result.fractureStrain * 100, 2),
        '%',
      ],
      ...elastomerRows,
      [
        'Módulo de Resiliência',
        'Ur',
        fmtOptPt(result.resilienceMJm3, 3),
        'MJ/m³',
      ],
      ['Módulo de Tenacidade', 'UT', fmtPt(result.toughnessMJm3, 2), 'MJ/m³'],
      [
        'Coeficiente de Resistência (Hollomon)',
        'K',
        fmtOptPt(result.hollomonFit?.kMPa, 1),
        'MPa',
      ],
      ['Expoente de Encruamento (Hollomon)', 'n', nDisplay, '—'],
      [
        'Coeficiente de Determinação (Hollomon)',
        'R² (Hollomon)',
        fmtOptPt(result.hollomonFit?.r2, 5),
        '—',
      ],
    ],
    notes,
  };
}

export interface ReplicateSpecimenTableInput {
  name: string;
  includeInStats: boolean;
  result: TensileResult | null;
}

/**
 * Gera tabela de resumo estatístico das réplicas incluídas na análise
 * reutilizando `computeDescriptiveStats` para Média ± DP, CV%, Mín. e Máx.
 */
export function buildReplicatesTensileTableData(
  specimens: readonly ReplicateSpecimenTableInput[],
): ScientificTableData {
  const included = specimens.filter(
    (s): s is { name: string; includeInStats: boolean; result: TensileResult } =>
      s.includeInStats && s.result !== null,
  );

  const allOffset = included.every((s) => s.result.yieldMode === 'offset');
  const yieldLabel = allOffset
    ? 'Limite de Escoamento (σ₀,₂)'
    : 'Limite de Escoamento (σy)';

  const specs: Array<{
    label: string;
    unit: string;
    decimals: number;
    values: Array<number | null>;
  }> = [
    {
      label: 'Módulo de Elasticidade (E)',
      unit: 'GPa',
      decimals: 2,
      values: included.map((s) => s.result.youngsModulusGPa),
    },
    {
      label: yieldLabel,
      unit: 'MPa',
      decimals: 1,
      values: included.map((s) => s.result.yieldStrengthMPa),
    },
    {
      label: 'Resistência à Tração (σUTS)',
      unit: 'MPa',
      decimals: 1,
      values: included.map((s) => s.result.utsMPa),
    },
    {
      label: 'Deformação Uniforme (εu)',
      unit: '%',
      decimals: 2,
      values: included.map((s) => s.result.uniformStrain * 100),
    },
    {
      label: 'Alongamento na Ruptura (εf)',
      unit: '%',
      decimals: 2,
      values: included.map((s) => s.result.fractureStrain * 100),
    },
    {
      label: 'Módulo de Resiliência (Ur)',
      unit: 'MJ/m³',
      decimals: 3,
      values: included.map((s) => s.result.resilienceMJm3),
    },
    {
      label: 'Módulo de Tenacidade (UT)',
      unit: 'MJ/m³',
      decimals: 2,
      values: included.map((s) => s.result.toughnessMJm3),
    },
    {
      label: 'Coef. de Resistência (K)',
      unit: 'MPa',
      decimals: 1,
      values: included.map((s) => s.result.hollomonFit?.kMPa ?? null),
    },
    {
      label: 'Expoente de Encruamento (n)',
      unit: '—',
      decimals: 3,
      values: included.map((s) => s.result.hollomonFit?.n ?? null),
    },
  ];

  const rows = specs.map((spec) => {
    const stats = computeDescriptiveStats(spec.values);
    const meanSd =
      stats.mean === null
        ? '—'
        : stats.sampleStdDev === null
          ? fmtPt(stats.mean, spec.decimals)
          : `${fmtPt(stats.mean, spec.decimals)} ± ${fmtPt(stats.sampleStdDev, spec.decimals)}`;

    return [
      spec.label,
      spec.unit,
      String(stats.count),
      meanSd,
      stats.cvPercent !== null ? fmtPt(stats.cvPercent, 2) : '—',
      fmtOptPt(stats.min, spec.decimals),
      fmtOptPt(stats.max, spec.decimals),
    ];
  });

  return {
    caption: `Resumo estatístico das réplicas em ensaio de tração (n = ${included.length})`,
    label: 'tab:tracao-estatistica',
    headers: ['Propriedade', 'Unidade', 'n', 'Média ± DP', 'CV (%)', 'Mín.', 'Máx.'],
    alignments: ['l', 'l', 'r', 'r', 'r', 'r', 'r'],
    rows,
    notes: ['Desvio-padrão amostral (n - 1). CV = coeficiente de variação.'],
  };
}

/**
 * Gera tabela comparativa com os resultados individuais por corpo de prova
 * para cópia direta em Word ou Excel.
 */
export function buildIndividualSpecimensTableData(
  specimens: readonly ReplicateSpecimenTableInput[],
): ScientificTableData {
  const allOffset = specimens.every(
    (s) => !s.result || s.result.yieldMode === 'offset',
  );
  const rows = specimens.map((s) => {
    const r = s.result;
    return [
      s.name,
      fmtOptPt(r?.youngsModulusGPa, 2),
      fmtOptPt(r?.yieldStrengthMPa, 1),
      fmtOptPt(r?.utsMPa, 1),
      r ? fmtPt(r.fractureStrain * 100, 2) : '—',
      fmtOptPt(r?.resilienceMJm3, 3),
      fmtOptPt(r?.toughnessMJm3, 2),
      fmtOptPt(r?.hollomonFit?.kMPa, 1),
      fmtOptPt(r?.hollomonFit?.n, 3),
    ];
  });

  return {
    caption: `Resultados individuais por corpo de prova (n = ${specimens.length})`,
    label: 'tab:tracao-amostras',
    headers: [
      'Amostra',
      'E (GPa)',
      allOffset ? 'σ₀,₂ (MPa)' : 'σy (MPa)',
      'σUTS (MPa)',
      'εf (%)',
      'Ur (MJ/m³)',
      'UT (MJ/m³)',
      'K (MPa)',
      'n',
    ],
    alignments: ['l', 'r', 'r', 'r', 'r', 'r', 'r', 'r', 'r'],
    rows,
  };
}
