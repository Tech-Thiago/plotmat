import {
  computeDescriptiveStats,
  type DescriptiveStats,
} from '../math/index.ts';
import type { AnalysisWarning, MethodologyDoc } from '../types/index.ts';
import type { CrossSectionGeometry, LengthUnit } from '../units/index.ts';
import type {
  TensileInputMode,
  TensileParams,
  TensileResult,
} from '../../modules/tensile/index.ts';
import { triggerBlobDownload } from './download.ts';

export type CsvLocale = 'pt-BR' | 'en-US';

export interface ExportMeta {
  fileName: string;
  sampleName: string;
  encoding: string;
  techniqueId: string;
  techniqueName: string;
  inputMode: TensileInputMode;
  specimen?: {
    gaugeLengthMm?: number;
    gaugeLength?: number;
    gaugeLengthUnit?: LengthUnit;
    geometry?: CrossSectionGeometry;
    crossSectionAreaMm2?: number;
  };
  parserWarnings?: readonly AnalysisWarning[];
  methodology?: MethodologyDoc;
  exportedAt?: string;
}

const UTF8_BOM = '\uFEFF';

function formatCsvNumber(
  value: number,
  decimals: number,
  locale: CsvLocale,
): string {
  if (!Number.isFinite(value)) return '';
  const fixed = value.toFixed(decimals);
  return locale === 'pt-BR' ? fixed.replace('.', ',') : fixed;
}

function escapeCsvField(raw: string, delimiter: string): string {
  if (
    raw.includes(delimiter) ||
    raw.includes('"') ||
    raw.includes('\n') ||
    raw.includes('\r')
  ) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function findPeakIndex(values: readonly number[]): number {
  let maxIdx = 0;
  let maxVal = values[0] ?? -Infinity;
  for (let i = 1; i < values.length; i += 1) {
    if (values[i] > maxVal) {
      maxVal = values[i];
      maxIdx = i;
    }
  }
  return maxIdx;
}

/**
 * Gera CSV com a série experimental completa (deformação em `mm/mm` e `%`,
 * tensão bruta e tensão processada em `MPa`, além da curva verdadeira até o UTS).
 */
export function buildProcessedDataCsv(
  result: TensileResult,
  options: { locale: CsvLocale },
): string {
  const { locale } = options;
  const sep = locale === 'pt-BR' ? ';' : ',';
  const prefix = locale === 'pt-BR' ? UTF8_BOM : '';

  const header =
    locale === 'pt-BR'
      ? [
          'Deformacao_processada (mm/mm)',
          'Deformacao_processada (%)',
          'Tensao_bruta (MPa)',
          'Tensao_processada (MPa)',
          'Deformacao_Verdadeira_mm_mm',
          'Tensao_Verdadeira_MPa',
        ]
      : [
          'Processed_strain (mm/mm)',
          'Processed_strain (%)',
          'Raw_stress (MPa)',
          'Processed_stress (MPa)',
          'True_strain_mm_mm',
          'True_stress_MPa',
        ];

  const lines: string[] = [header.join(sep)];
  const count = result.processedSeries.x.length;
  const utsIdx = findPeakIndex(result.processedSeries.y);

  for (let i = 0; i < count; i += 1) {
    const strainMmMm = result.processedSeries.x[i];
    const strainPct = strainMmMm * 100;
    const rawStress = result.rawSeries.y[i] ?? result.processedSeries.y[i];
    const procStress = result.processedSeries.y[i];

    const hasTruePoint =
      i <= utsIdx && strainMmMm >= 0 && 1 + strainMmMm > 0;
    const trueStrainStr = hasTruePoint
      ? formatCsvNumber(Math.log(1 + strainMmMm), 6, locale)
      : '';
    const trueStressStr = hasTruePoint
      ? formatCsvNumber(procStress * (1 + strainMmMm), 4, locale)
      : '';

    lines.push(
      [
        formatCsvNumber(strainMmMm, 6, locale),
        formatCsvNumber(strainPct, 4, locale),
        formatCsvNumber(rawStress, 4, locale),
        formatCsvNumber(procStress, 4, locale),
        trueStrainStr,
        trueStressStr,
      ].join(sep),
    );
  }

  return `${prefix}${lines.join('\r\n')}\r\n`;
}

/**
 * Gera CSV estruturado contendo a tabela de propriedades mecânicas calculadas,
 * incertezas e observações metodológicas.
 */
export function buildResultsSummaryCsv(
  result: TensileResult,
  meta: ExportMeta,
  options: { locale: CsvLocale },
): string {
  const { locale } = options;
  const sep = locale === 'pt-BR' ? ';' : ',';
  const prefix = locale === 'pt-BR' ? UTF8_BOM : '';
  const isPt = locale === 'pt-BR';

  const header = isPt
    ? ['Grandeza', 'Simbolo', 'Valor', 'Incerteza (±)', 'Unidade', 'Metodo / Observacao']
    : ['Quantity', 'Symbol', 'Value', 'Uncertainty (±)', 'Unit', 'Method / Notes'];

  const fitNote = isPt
    ? `OLS [${formatCsvNumber(result.elasticFit.range[0], 5, locale)}; ${formatCsvNumber(result.elasticFit.range[1], 5, locale)}] mm/mm (n=${result.elasticFit.pointCount})`
    : `OLS [${formatCsvNumber(result.elasticFit.range[0], 5, locale)}, ${formatCsvNumber(result.elasticFit.range[1], 5, locale)}] mm/mm (n=${result.elasticFit.pointCount})`;

  const rows: string[][] = [
    [
      isPt ? 'Amostra' : 'Sample',
      '-',
      meta.sampleName || meta.fileName,
      '',
      '',
      isPt ? `Arquivo: ${meta.fileName}` : `File: ${meta.fileName}`,
    ],
    [
      isPt ? 'Módulo de Elasticidade (Young)' : 'Elastic Modulus (Young)',
      'E',
      formatCsvNumber(result.youngsModulusGPa, 4, locale),
      result.youngsModulusStdErrorGPa !== null
        ? formatCsvNumber(result.youngsModulusStdErrorGPa, 4, locale)
        : isPt
          ? 'Não estimada'
          : 'Not estimated',
      'GPa',
      result.modulusMode === 'chord'
        ? isPt
          ? 'Módulo cordal (ISO 527-1)'
          : 'Chord modulus (ISO 527-1)'
        : result.modulusMode === 'secant'
          ? isPt
            ? 'Módulo secante (ASTM D638)'
            : 'Secant modulus (ASTM D638)'
          : fitNote,
    ],
    [
      isPt ? 'Coeficiente de Determinação' : 'Coefficient of Determination',
      'R²',
      formatCsvNumber(result.elasticFit.r2, 6, locale),
      '',
      '-',
      fitNote,
    ],
    [
      isPt ? 'Raiz do Erro Quadrático Médio' : 'Root Mean Square Error',
      'RMSE',
      formatCsvNumber(result.elasticFit.rmse, 4, locale),
      '',
      'MPa',
      fitNote,
    ],
    [
      isPt ? 'Deslocamento Toe Region' : 'Toe Region Shift',
      'ε₀',
      formatCsvNumber(result.toeShiftStrain, 6, locale),
      '',
      'mm/mm',
      result.toeShiftStrain !== 0
        ? 'ASTM D638 Annex A1'
        : isPt
          ? 'Correção desativada'
          : 'Correction disabled',
    ],
    [
      isPt ? 'Tensão de Escoamento Convencional' : 'Offset Yield Strength',
      result.yieldMode === 'luders' ? 'R_eL' : 'σ_y',
      result.yieldStrengthMPa !== null
        ? formatCsvNumber(result.yieldStrengthMPa, 4, locale)
        : isPt
          ? 'Não atingido (frágil)'
          : 'Not reached (brittle)',
      '',
      result.yieldStrengthMPa !== null ? 'MPa' : '-',
      result.yieldMode === 'zero_slope'
        ? isPt
          ? 'Tangente nula (dσ/dε = 0)'
          : 'Zero slope (dσ/dε = 0)'
        : result.yieldMode === 'luders'
          ? isPt
            ? 'Limite inferior de Lüders (ISO 6892-1)'
            : 'Lower yield strength (Lüders, ISO 6892-1)'
          : isPt
            ? 'Método offset'
            : 'Offset method',
    ],
    ...(result.yieldMode === 'luders'
      ? [
          [
            isPt
              ? 'Limite de Escoamento Superior (Lüders)'
              : 'Upper Yield Strength (Lüders)',
            'R_eH',
            result.upperYieldMpa !== null
              ? formatCsvNumber(result.upperYieldMpa, 4, locale)
              : 'N/A',
            '',
            result.upperYieldMpa !== null ? 'MPa' : '-',
            isPt ? 'Pico superior (ISO 6892-1)' : 'Upper peak (ISO 6892-1)',
          ],
        ]
      : []),
    [
      isPt ? 'Deformação no Escoamento' : 'Yield Strain',
      'ε_y',
      result.yieldStrain !== null
        ? formatCsvNumber(result.yieldStrain, 6, locale)
        : isPt
          ? 'Não atingido (frágil)'
          : 'Not reached (brittle)',
      '',
      result.yieldStrain !== null ? 'mm/mm' : '-',
      isPt ? 'Método offset' : 'Offset method',
    ],
    [
      isPt ? 'Limite de Resistência à Tração' : 'Ultimate Tensile Strength',
      'σ_UTS',
      formatCsvNumber(result.utsMPa, 4, locale),
      '',
      'MPa',
      isPt ? 'Pico de tensão de engenharia' : 'Engineering stress peak',
    ],
    [
      isPt ? 'Deformação Uniforme' : 'Uniform Strain',
      'ε_u',
      formatCsvNumber(result.uniformStrain, 6, locale),
      '',
      'mm/mm',
      isPt ? 'Deformação no UTS' : 'Strain at UTS',
    ],
    [
      result.fractureConfirmed
        ? isPt
          ? 'Tensão na Ruptura (detectada)'
          : 'Fracture Stress (detected)'
        : isPt
          ? 'Tensão no Último Ponto (ruptura não confirmada)'
          : 'Last Point Stress (fracture not confirmed)',
      'σ_f',
      formatCsvNumber(result.fractureStressMPa, 4, locale),
      '',
      'MPa',
      result.fractureConfirmed
        ? isPt
          ? 'Ruptura confirmada pós-UTS'
          : 'Confirmed post-UTS fracture'
        : isPt
          ? 'Último ponto registrado (ruptura não confirmada)'
          : 'Last recorded point (fracture not confirmed)',
    ],
    [
      result.fractureConfirmed
        ? isPt
          ? 'Deformação na Ruptura (detectada)'
          : 'Fracture Strain (detected)'
        : isPt
          ? 'Deformação no Último Ponto (ruptura não confirmada)'
          : 'Last Point Strain (fracture not confirmed)',
      'ε_f',
      formatCsvNumber(result.fractureStrain, 6, locale),
      '',
      'mm/mm',
      result.fractureConfirmed
        ? isPt
          ? 'Ruptura confirmada pós-UTS'
          : 'Confirmed post-UTS fracture'
        : isPt
          ? 'Último ponto registrado (ruptura não confirmada)'
          : 'Last recorded point (fracture not confirmed)',
    ],
    [
      isPt ? 'Módulo de Tenacidade' : 'Modulus of Toughness',
      'U_T',
      formatCsvNumber(result.toughnessMJm3, 4, locale),
      '',
      'MJ/m³',
      isPt ? 'Regra dos trapézios (ε ≥ 0)' : 'Trapezoidal rule (ε ≥ 0)',
    ],
    [
      isPt ? 'Módulo de Resiliência' : 'Modulus of Resilience',
      'U_r',
      result.resilienceMJm3 !== null
        ? formatCsvNumber(result.resilienceMJm3, 6, locale)
        : isPt
          ? 'Não atingido (frágil)'
          : 'Not reached (brittle)',
      '',
      result.resilienceMJm3 !== null ? 'MJ/m³' : '-',
      isPt ? 'Expressão elástica σ_0,2² / (2E)' : 'Elastic expression σ_0.2² / (2E)',
    ],
    [
      isPt ? 'Tensão Verdadeira no UTS' : 'True Stress at UTS',
      'σ_v,UTS',
      formatCsvNumber(result.trueUtsMPa, 4, locale),
      '',
      'MPa',
      isPt ? 'Limite até o início da estricção' : 'Limit at necking onset',
    ],
    [
      isPt ? 'Deformação Verdadeira Uniforme' : 'True Uniform Strain',
      'ε_v,u',
      formatCsvNumber(result.trueUniformStrain, 6, locale),
      '',
      'mm/mm',
      isPt ? 'ln(1 + ε_u)' : 'ln(1 + ε_u)',
    ],
    [
      isPt ? 'Coeficiente de Resistência (Hollomon)' : 'Strength Coefficient (Hollomon)',
      'K',
      result.hollomonFit !== null
        ? formatCsvNumber(result.hollomonFit.kMPa, 4, locale)
        : 'N/A',
      '',
      result.hollomonFit !== null ? 'MPa' : '-',
      result.hollomonFit !== null
        ? `ASTM E646 (${result.hollomonFit.strainBasis === 'plastic' ? 'ε_p = ε_t − σ_t/E' : 'ε_t'}) [${formatCsvNumber(result.hollomonFit.trueStrainRange[0], 5, locale)}; ${formatCsvNumber(result.hollomonFit.trueStrainRange[1], 5, locale)}] (n_pts=${result.hollomonFit.pointCount})`
        : (result.hollomonStatus.reason ??
          (isPt
            ? 'Região plástica uniforme indisponível'
            : 'Uniform plastic region unavailable')),
    ],
    [
      isPt ? 'Expoente de Encruamento (Hollomon)' : 'Strain-Hardening Exponent (Hollomon)',
      'n',
      result.hollomonFit !== null
        ? formatCsvNumber(result.hollomonFit.n, 6, locale)
        : 'N/A',
      result.hollomonFit !== null
        ? formatCsvNumber(result.hollomonFit.nStandardError, 6, locale)
        : '',
      result.hollomonFit !== null ? (isPt ? 'adimensional' : 'dimensionless') : '-',
      isPt ? 'Regressão log–log (ASTM E646)' : 'Log–log regression (ASTM E646)',
    ],
    [
      isPt ? 'R² do Ajuste de Hollomon' : 'Hollomon Fit R²',
      'R²_Hollomon',
      result.hollomonFit !== null
        ? formatCsvNumber(result.hollomonFit.r2, 6, locale)
        : 'N/A',
      '',
      '-',
      result.hollomonFit !== null
        ? `RMSE_log = ${formatCsvNumber(result.hollomonFit.rmseLog, 6, locale)}`
        : '-',
    ],
    ...(result.modulus100Mpa !== null
      ? [
          [
            isPt
              ? 'Tensão Nominal a 100% (ASTM D412)'
              : 'Nominal Stress at 100% (ASTM D412)',
            'M_100',
            formatCsvNumber(result.modulus100Mpa, 4, locale),
            '',
            'MPa',
            'ASTM D412',
          ],
        ]
      : []),
    ...(result.modulus200Mpa !== null
      ? [
          [
            isPt
              ? 'Tensão Nominal a 200% (ASTM D412)'
              : 'Nominal Stress at 200% (ASTM D412)',
            'M_200',
            formatCsvNumber(result.modulus200Mpa, 4, locale),
            '',
            'MPa',
            'ASTM D412',
          ],
        ]
      : []),
    ...(result.modulus300Mpa !== null
      ? [
          [
            isPt
              ? 'Tensão Nominal a 300% (ASTM D412)'
              : 'Nominal Stress at 300% (ASTM D412)',
            'M_300',
            formatCsvNumber(result.modulus300Mpa, 4, locale),
            '',
            'MPa',
            'ASTM D412',
          ],
        ]
      : []),
  ];

  const csvLines = [
    header.map((cell) => escapeCsvField(cell, sep)).join(sep),
    ...rows.map((row) => row.map((cell) => escapeCsvField(cell, sep)).join(sep)),
  ];

  return `${prefix}${csvLines.join('\r\n')}\r\n`;
}

function buildSpecimenJsonFields(
  result: TensileResult,
  params: TensileParams,
  meta?: ExportMeta,
) {
  return {
    parameters: {
      smoothing: params.smoothing,
      toeCorrection: params.toeCorrection,
      modulusMode: params.modulusMode ?? 'linear',
      chordRange: params.chordRange ?? [0.0005, 0.0025],
      secantStrain: params.secantStrain ?? 0.01,
      elasticRangeConfigured: params.elasticRange,
      elasticRangeUsed: result.elasticFit.range,
      yieldMode: params.yieldMode ?? 'offset',
      yieldOffset: params.yieldOffset,
      machineStiffnessKnPerMm: params.machineStiffnessKnPerMm ?? null,
      zeroInitialLoad: params.zeroInitialLoad ?? false,
      trimPostFracture: params.trimPostFracture,
      postFractureDropPercent: params.postFractureDropPercent,
      hollomonRangeConfigured: params.hollomonRange,
    },
    fitQuality: {
      r2: result.elasticFit.r2,
      rmseMPa: result.elasticFit.rmse,
      slopeStandardErrorMPa: result.elasticFit.slopeStandardError,
      slopeStandardErrorGPa: result.youngsModulusStdErrorGPa,
      interceptMPa: result.elasticFit.intercept,
      pointCount: result.elasticFit.pointCount,
    },
    results: {
      modulusMode: result.modulusMode,
      yieldMode: result.yieldMode,
      youngsModulusMPa: result.youngsModulusMPa,
      youngsModulusGPa: result.youngsModulusGPa,
      youngsModulusStdErrorGPa: result.youngsModulusStdErrorGPa,
      toeShiftStrain: result.toeShiftStrain,
      yieldStrengthMPa: result.yieldStrengthMPa,
      yieldStrain: result.yieldStrain,
      upperYieldMpa: result.upperYieldMpa,
      lowerYieldMpa: result.lowerYieldMpa,
      utsMPa: result.utsMPa,
      uniformStrain: result.uniformStrain,
      fractureStressMPa: result.fractureStressMPa,
      fractureStrain: result.fractureStrain,
      modulus100Mpa: result.modulus100Mpa,
      modulus200Mpa: result.modulus200Mpa,
      modulus300Mpa: result.modulus300Mpa,
      toughnessMJm3: result.toughnessMJm3,
      trimmedPostFracturePoints: result.trimmedPostFracturePoints,
      resilienceMJm3: result.resilienceMJm3,
      trueUtsMPa: result.trueUtsMPa,
      trueUniformStrain: result.trueUniformStrain,
      hollomonStatus: result.hollomonStatus,
      hollomonFit: result.hollomonFit
        ? {
            kMPa: result.hollomonFit.kMPa,
            n: result.hollomonFit.n,
            nStandardError: result.hollomonFit.nStandardError,
            lnK: result.hollomonFit.lnK,
            r2: result.hollomonFit.r2,
            rmseLog: result.hollomonFit.rmseLog,
            pointCount: result.hollomonFit.pointCount,
            trueStrainRange: result.hollomonFit.trueStrainRange,
          }
        : null,
    },
    warnings: {
      parser: meta?.parserWarnings ?? [],
      analysis: result.warnings,
    },
  };
}

/**
 * Gera relatório JSON completo e estruturado garantindo reprodutibilidade científica.
 */
export function buildResultsJson(
  result: TensileResult,
  params: TensileParams,
  meta: ExportMeta,
): string {
  const payload = {
    schemaVersion: '1.0.0',
    application: 'PlotMat',
    exportedAt: meta.exportedAt ?? new Date().toISOString(),
    metadata: {
      fileName: meta.fileName,
      sampleName: meta.sampleName,
      encoding: meta.encoding,
      techniqueId: meta.techniqueId,
      techniqueName: meta.techniqueName,
      inputMode: meta.inputMode,
      specimen: meta.specimen ?? null,
    },
    ...buildSpecimenJsonFields(result, params, meta),
    methodology: meta.methodology ?? null,
  };

  return `${JSON.stringify(payload, null, 2)}\n`;
}

export interface BatchSpecimenExportItem {
  id: string;
  name: string;
  fileName: string;
  color?: string;
  includeInStats: boolean;
  params: TensileParams;
  result: TensileResult;
  meta?: ExportMeta;
}

export interface BatchDescriptiveSummary {
  youngsModulusGPa: DescriptiveStats;
  yieldStrengthMPa: DescriptiveStats;
  utsMPa: DescriptiveStats;
  uniformStrainPercent: DescriptiveStats;
  fractureStrainPercent: DescriptiveStats;
  resilienceMJm3: DescriptiveStats;
  toughnessMJm3: DescriptiveStats;
  hollomonKMPa: DescriptiveStats;
  hollomonN: DescriptiveStats;
}

/**
 * Consolida a estatística descritiva amostral de um lote de réplicas
 * considerando exclusivamente as amostras com `includeInStats === true`.
 */
export function computeBatchDescriptiveSummary(
  specimens: readonly BatchSpecimenExportItem[],
): BatchDescriptiveSummary {
  const included = specimens.filter((s) => s.includeInStats);
  return {
    youngsModulusGPa: computeDescriptiveStats(
      included.map((s) => s.result.youngsModulusGPa),
    ),
    yieldStrengthMPa: computeDescriptiveStats(
      included.map((s) => s.result.yieldStrengthMPa),
    ),
    utsMPa: computeDescriptiveStats(included.map((s) => s.result.utsMPa)),
    uniformStrainPercent: computeDescriptiveStats(
      included.map((s) => s.result.uniformStrain * 100),
    ),
    fractureStrainPercent: computeDescriptiveStats(
      included.map((s) => s.result.fractureStrain * 100),
    ),
    resilienceMJm3: computeDescriptiveStats(
      included.map((s) => s.result.resilienceMJm3),
    ),
    toughnessMJm3: computeDescriptiveStats(
      included.map((s) => s.result.toughnessMJm3),
    ),
    hollomonKMPa: computeDescriptiveStats(
      included.map((s) => s.result.hollomonFit?.kMPa ?? null),
    ),
    hollomonN: computeDescriptiveStats(
      included.map((s) => s.result.hollomonFit?.n ?? null),
    ),
  };
}

function formatOptionalCsvNumber(
  value: number | null | undefined,
  decimals: number,
  locale: CsvLocale,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '';
  }
  return formatCsvNumber(value, decimals, locale);
}

/**
 * Gera CSV comparativo de múltiplas amostras contendo tabela individual
 * seguida pelo bloco de resumo estatístico (Média, DP n-1, CV%, Mín, Máx, n válido).
 */
export function buildReplicatesSummaryCsv(
  specimens: readonly BatchSpecimenExportItem[],
  options: { locale: CsvLocale },
): string {
  const { locale } = options;
  const sep = locale === 'pt-BR' ? ';' : ',';
  const prefix = locale === 'pt-BR' ? UTF8_BOM : '';
  const isPt = locale === 'pt-BR';

  const individualHeader = isPt
    ? [
        'Amostra',
        'Arquivo',
        'Incluida_Estatistica',
        'E (GPa)',
        'sigma_0,2 (MPa)',
        'sigma_UTS (MPa)',
        'eps_u (%)',
        'eps_f (%)',
        'U_r (MJ/m³)',
        'U_T (MJ/m³)',
        'K (MPa)',
        'n',
        'R2_Elastico',
        'R2_Hollomon',
      ]
    : [
        'Sample',
        'File',
        'Included_In_Stats',
        'E (GPa)',
        'sigma_0.2 (MPa)',
        'sigma_UTS (MPa)',
        'eps_u (%)',
        'eps_f (%)',
        'U_r (MJ/m³)',
        'U_T (MJ/m³)',
        'K (MPa)',
        'n',
        'R2_Elastic',
        'R2_Hollomon',
      ];

  const individualRows = specimens.map((s) => {
    const r = s.result;
    return [
      s.name,
      s.fileName,
      s.includeInStats ? (isPt ? 'Sim' : 'Yes') : isPt ? 'Não' : 'No',
      formatCsvNumber(r.youngsModulusGPa, 4, locale),
      formatOptionalCsvNumber(r.yieldStrengthMPa, 4, locale),
      formatCsvNumber(r.utsMPa, 4, locale),
      formatCsvNumber(r.uniformStrain * 100, 4, locale),
      formatCsvNumber(r.fractureStrain * 100, 4, locale),
      formatOptionalCsvNumber(r.resilienceMJm3, 6, locale),
      formatCsvNumber(r.toughnessMJm3, 4, locale),
      formatOptionalCsvNumber(r.hollomonFit?.kMPa, 4, locale),
      formatOptionalCsvNumber(r.hollomonFit?.n, 6, locale),
      formatCsvNumber(r.elasticFit.r2, 6, locale),
      formatOptionalCsvNumber(r.hollomonFit?.r2, 6, locale),
    ];
  });

  const statsSummary = computeBatchDescriptiveSummary(specimens);
  const statsHeader = isPt
    ? [
        'Grandeza',
        'Unidade',
        'n válido',
        'Média',
        'Desvio-Padrão (n-1)',
        'CV (%)',
        'Mínimo',
        'Máximo',
      ]
    : [
        'Quantity',
        'Unit',
        'Valid n',
        'Mean',
        'Std Dev (n-1)',
        'CV (%)',
        'Min',
        'Max',
      ];

  const statDefs: {
    labelPt: string;
    labelEn: string;
    unit: string;
    decimals: number;
    stats: DescriptiveStats;
  }[] = [
    {
      labelPt: 'Módulo de Elasticidade (E)',
      labelEn: 'Elastic Modulus (E)',
      unit: 'GPa',
      decimals: 4,
      stats: statsSummary.youngsModulusGPa,
    },
    {
      labelPt: 'Tensão de Escoamento (σ_0,2)',
      labelEn: 'Yield Strength (σ_0.2)',
      unit: 'MPa',
      decimals: 4,
      stats: statsSummary.yieldStrengthMPa,
    },
    {
      labelPt: 'Resistência à Tração (σ_UTS)',
      labelEn: 'Ultimate Tensile Strength (σ_UTS)',
      unit: 'MPa',
      decimals: 4,
      stats: statsSummary.utsMPa,
    },
    {
      labelPt: 'Deformação Uniforme (ε_u)',
      labelEn: 'Uniform Strain (ε_u)',
      unit: '%',
      decimals: 4,
      stats: statsSummary.uniformStrainPercent,
    },
    {
      labelPt: 'Deformação na Ruptura (ε_f)',
      labelEn: 'Fracture Strain (ε_f)',
      unit: '%',
      decimals: 4,
      stats: statsSummary.fractureStrainPercent,
    },
    {
      labelPt: 'Módulo de Resiliência (U_r)',
      labelEn: 'Modulus of Resilience (U_r)',
      unit: 'MJ/m³',
      decimals: 6,
      stats: statsSummary.resilienceMJm3,
    },
    {
      labelPt: 'Módulo de Tenacidade (U_T)',
      labelEn: 'Modulus of Toughness (U_T)',
      unit: 'MJ/m³',
      decimals: 4,
      stats: statsSummary.toughnessMJm3,
    },
    {
      labelPt: 'Coeficiente de Resistência (K)',
      labelEn: 'Strength Coefficient (K)',
      unit: 'MPa',
      decimals: 4,
      stats: statsSummary.hollomonKMPa,
    },
    {
      labelPt: 'Expoente de Encruamento (n)',
      labelEn: 'Strain-Hardening Exponent (n)',
      unit: isPt ? 'adimensional' : 'dimensionless',
      decimals: 6,
      stats: statsSummary.hollomonN,
    },
  ];

  const statsRows = statDefs.map((def) => [
    isPt ? def.labelPt : def.labelEn,
    def.unit,
    String(def.stats.count),
    formatOptionalCsvNumber(def.stats.mean, def.decimals, locale),
    formatOptionalCsvNumber(def.stats.sampleStdDev, def.decimals, locale),
    formatOptionalCsvNumber(def.stats.cvPercent, 2, locale),
    formatOptionalCsvNumber(def.stats.min, def.decimals, locale),
    formatOptionalCsvNumber(def.stats.max, def.decimals, locale),
  ]);

  const encodeRow = (row: readonly string[]) =>
    row.map((cell) => escapeCsvField(cell, sep)).join(sep);

  const lines = [
    encodeRow(individualHeader),
    ...individualRows.map(encodeRow),
    '',
    encodeRow(statsHeader),
    ...statsRows.map(encodeRow),
  ];

  return `${prefix}${lines.join('\r\n')}\r\n`;
}

/**
 * Gera relatório JSON consolidado para um lote de amostras e suas estatísticas descritivas.
 */
export function buildBatchResultsJson(
  specimens: readonly BatchSpecimenExportItem[],
  options?: { exportedAt?: string },
): string {
  const statistics = computeBatchDescriptiveSummary(specimens);
  const payload = {
    schemaVersion: '1.1.0',
    application: 'PlotMat',
    exportedAt: options?.exportedAt ?? new Date().toISOString(),
    specimenCount: specimens.length,
    includedInStatsCount: specimens.filter((s) => s.includeInStats).length,
    specimens: specimens.map((s) => ({
      id: s.id,
      name: s.name,
      fileName: s.fileName,
      color: s.color ?? null,
      includeInStats: s.includeInStats,
      metadata: s.meta
        ? {
            fileName: s.meta.fileName,
            sampleName: s.meta.sampleName,
            encoding: s.meta.encoding,
            techniqueId: s.meta.techniqueId,
            techniqueName: s.meta.techniqueName,
            inputMode: s.meta.inputMode,
            specimen: s.meta.specimen ?? null,
          }
        : null,
      ...buildSpecimenJsonFields(s.result, s.params, s.meta),
    })),
    statistics,
  };

  return `${JSON.stringify(payload, null, 2)}\n`;
}

export function exportProcessedDataCsvFile(
  result: TensileResult,
  options: { locale: CsvLocale; fileName: string },
): void {
  const csv = buildProcessedDataCsv(result, { locale: options.locale });
  const finalName = options.fileName.endsWith('.csv')
    ? options.fileName
    : `${options.fileName}.csv`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  triggerBlobDownload(blob, finalName);
}

export function exportResultsSummaryCsvFile(
  result: TensileResult,
  meta: ExportMeta,
  options: { locale: CsvLocale; fileName: string },
): void {
  const csv = buildResultsSummaryCsv(result, meta, { locale: options.locale });
  const finalName = options.fileName.endsWith('.csv')
    ? options.fileName
    : `${options.fileName}.csv`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  triggerBlobDownload(blob, finalName);
}

export function exportResultsJsonFile(
  result: TensileResult,
  params: TensileParams,
  meta: ExportMeta,
  fileName: string,
): void {
  const json = buildResultsJson(result, params, meta);
  const finalName = fileName.endsWith('.json') ? fileName : `${fileName}.json`;
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  triggerBlobDownload(blob, finalName);
}

export function exportReplicatesSummaryCsvFile(
  specimens: readonly BatchSpecimenExportItem[],
  options: { locale: CsvLocale; fileName: string },
): void {
  const csv = buildReplicatesSummaryCsv(specimens, { locale: options.locale });
  const finalName = options.fileName.endsWith('.csv')
    ? options.fileName
    : `${options.fileName}.csv`;
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  triggerBlobDownload(blob, finalName);
}

export function exportBatchResultsJsonFile(
  specimens: readonly BatchSpecimenExportItem[],
  fileName: string,
): void {
  const json = buildBatchResultsJson(specimens);
  const finalName = fileName.endsWith('.json') ? fileName : `${fileName}.json`;
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  triggerBlobDownload(blob, finalName);
}
