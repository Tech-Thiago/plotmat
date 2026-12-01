import type { AnalysisWarning, MethodologyDoc } from '../types/index.ts';
import type { CrossSectionGeometry, LengthUnit } from '../units/index.ts';
import type {
  TensileInputMode,
  TensileParams,
  TensileResult,
} from '../..//modules/tensile/index.ts';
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

/**
 * Gera CSV com a série experimental completa (deformação em `mm/mm` e `%`,
 * tensão bruta e tensão processada em `MPa`).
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
        ]
      : [
          'Processed_strain (mm/mm)',
          'Processed_strain (%)',
          'Raw_stress (MPa)',
          'Processed_stress (MPa)',
        ];

  const lines: string[] = [header.join(sep)];
  const count = result.processedSeries.x.length;

  for (let i = 0; i < count; i += 1) {
    const strainMmMm = result.processedSeries.x[i];
    const strainPct = strainMmMm * 100;
    const rawStress = result.rawSeries.y[i] ?? result.processedSeries.y[i];
    const procStress = result.processedSeries.y[i];

    lines.push(
      [
        formatCsvNumber(strainMmMm, 6, locale),
        formatCsvNumber(strainPct, 4, locale),
        formatCsvNumber(rawStress, 4, locale),
        formatCsvNumber(procStress, 4, locale),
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
      formatCsvNumber(result.youngsModulusStdErrorGPa, 4, locale),
      'GPa',
      fitNote,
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
      'σ_y',
      result.yieldStrengthMPa !== null
        ? formatCsvNumber(result.yieldStrengthMPa, 4, locale)
        : isPt
          ? 'Não atingido (frágil)'
          : 'Not reached (brittle)',
      '',
      result.yieldStrengthMPa !== null ? 'MPa' : '-',
      isPt ? 'Método offset' : 'Offset method',
    ],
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
      isPt ? 'Tensão na Ruptura' : 'Fracture Stress',
      'σ_f',
      formatCsvNumber(result.fractureStressMPa, 4, locale),
      '',
      'MPa',
      isPt ? 'Último ponto registrado' : 'Last recorded point',
    ],
    [
      isPt ? 'Deformação na Ruptura' : 'Fracture Strain',
      'ε_f',
      formatCsvNumber(result.fractureStrain, 6, locale),
      '',
      'mm/mm',
      isPt ? 'Último ponto registrado' : 'Last recorded point',
    ],
    [
      isPt ? 'Módulo de Tenacidade' : 'Modulus of Toughness',
      'U_T',
      formatCsvNumber(result.toughnessMJm3, 4, locale),
      '',
      'MJ/m³',
      isPt ? 'Regra dos trapézios (ε ≥ 0)' : 'Trapezoidal rule (ε ≥ 0)',
    ],
  ];

  const csvLines = [
    header.map((cell) => escapeCsvField(cell, sep)).join(sep),
    ...rows.map((row) => row.map((cell) => escapeCsvField(cell, sep)).join(sep)),
  ];

  return `${prefix}${csvLines.join('\r\n')}\r\n`;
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
    parameters: {
      smoothing: params.smoothing,
      toeCorrection: params.toeCorrection,
      elasticRangeConfigured: params.elasticRange,
      elasticRangeUsed: result.elasticFit.range,
      yieldOffset: params.yieldOffset,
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
      youngsModulusMPa: result.youngsModulusMPa,
      youngsModulusGPa: result.youngsModulusGPa,
      youngsModulusStdErrorGPa: result.youngsModulusStdErrorGPa,
      toeShiftStrain: result.toeShiftStrain,
      yieldStrengthMPa: result.yieldStrengthMPa,
      yieldStrain: result.yieldStrain,
      utsMPa: result.utsMPa,
      uniformStrain: result.uniformStrain,
      fractureStressMPa: result.fractureStressMPa,
      fractureStrain: result.fractureStrain,
      toughnessMJm3: result.toughnessMJm3,
    },
    warnings: {
      parser: meta.parserWarnings ?? [],
      analysis: result.warnings,
    },
    methodology: meta.methodology ?? null,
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
