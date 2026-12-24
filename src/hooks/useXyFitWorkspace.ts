import { useCallback, useMemo, useRef, useState } from 'react';
import { getNextSeriesColor, getSeriesColor } from '../components/plot/palette.ts';
import {
  parseTabularData,
  readScientificFile,
} from '../core/parser/index.ts';
import type {
  AnalysisWarning,
  DecimalSeparator,
  DetectedDelimiter,
  ParsedTable,
} from '../core/types/index.ts';
import {
  computeXyFit,
  resolveXyFitParams,
  XYFIT_SAMPLE_PRESETS,
  type GumTypeBSource,
  type PropagationVariable,
  type RegressionWeighting,
  type ResolvedXyFitParams,
  type XyFitMode,
  type XyFitResult,
  type XyFitSamplePreset,
} from '../modules/xyfit/index.ts';

export type XyFitDelimiterOverride = 'auto' | DetectedDelimiter;
export type XyFitDecimalOverride = 'auto' | DecimalSeparator;

function splitCsvLine(line: string, delimiter: DetectedDelimiter): string[] {
  if (delimiter === 'whitespace') {
    return line.trim().split(/\s+/);
  }
  return line.split(delimiter);
}

function isNumericToken(
  raw: string,
  delimiter: DetectedDelimiter,
  decimalOverride: XyFitDecimalOverride,
): boolean {
  const cleaned = raw.trim().replace(/^["']|["']$/g, '').trim();
  if (!cleaned) return false;
  if (/^(?:nan|inf|-inf|\+inf|infinity|null|n\/a|-|--)$/i.test(cleaned)) {
    return false;
  }

  let normalized = cleaned;
  if (decimalOverride === ',') {
    if (cleaned.includes('.') && cleaned.includes(',')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(',', '.');
    }
  } else if (decimalOverride === '.') {
    normalized = cleaned;
  } else if (delimiter !== ',') {
    if (cleaned.includes(',') && !cleaned.includes('.')) {
      normalized = cleaned.replace(',', '.');
    }
  }

  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(normalized)) {
    return false;
  }
  return Number.isFinite(Number(normalized));
}

function inferQuickDelimiter(
  lines: readonly string[],
  override: XyFitDelimiterOverride,
): DetectedDelimiter {
  if (override !== 'auto') return override;

  const sample = lines
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('//'))
    .slice(0, 20);

  if (sample.length === 0) return 'whitespace';

  // Prioridade estrutural: ';' e '\t' nunca são separadores decimais,
  // portanto vencem ',' quando presentes de forma consistente (ex.: CSV PT-BR com decimal ',').
  const minLinesHit = Math.max(1, Math.ceil(sample.length * 0.4));
  for (const strongDelim of [';', '\t'] as const) {
    let linesWithDelim = 0;
    for (const line of sample) {
      if (line.includes(strongDelim)) linesWithDelim += 1;
    }
    if (linesWithDelim >= minLinesHit) {
      return strongDelim;
    }
  }

  let linesWithComma = 0;
  for (const line of sample) {
    if (line.includes(',')) linesWithComma += 1;
  }
  if (linesWithComma >= minLinesHit) {
    return ',';
  }

  return 'whitespace';
}

/**
 * Pré-filtra linhas intermediárias corrompidas em CSVs de Ajuste XY:
 * detecta delimitador e número de colunas esperadas, preserva o cabeçalho real
 * no topo e descarta qualquer linha de dados em que alguma célula esperada
 * esteja vazia, seja NaN ou não seja um número finito válido.
 */
export function sanitizeXyFitCsvText(
  rawText: string,
  delimiterOverride: XyFitDelimiterOverride = 'auto',
  decimalOverride: XyFitDecimalOverride = 'auto',
  minNumericCells = 2,
): { cleanedText: string; droppedDirtyLines: number } {
  const lines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const delimiter = inferQuickDelimiter(lines, delimiterOverride);

  const getCells = (line: string): string[] => {
    const rawCells = splitCsvLine(line, delimiter);
    // Remove célula vazia final apenas se houver delimitador sobrando no fim da linha
    if (
      delimiter !== 'whitespace' &&
      rawCells.length > 1 &&
      rawCells[rawCells.length - 1].trim() === ''
    ) {
      return rawCells.slice(0, -1);
    }
    return rawCells;
  };

  const isFullyNumericRow = (cells: readonly string[], expectedCols?: number): boolean => {
    const minCols = expectedCols ?? minNumericCells;
    if (cells.length < minCols) return false;
    const checkLen = expectedCols !== undefined ? Math.max(expectedCols, cells.length) : cells.length;
    for (let i = 0; i < checkLen; i += 1) {
      const cell = cells[i] ?? '';
      if (!isNumericToken(cell, delimiter, decimalOverride)) {
        return false;
      }
    }
    return true;
  };

  let firstDataIdx = -1;
  let firstDataCols = 0;
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) {
      continue;
    }
    const cells = getCells(trimmed);
    if (isFullyNumericRow(cells)) {
      firstDataIdx = i;
      firstDataCols = cells.length;
      break;
    }
  }

  if (firstDataIdx === -1) {
    return { cleanedText: rawText, droppedDirtyLines: 0 };
  }

  // Infere número de colunas esperadas a partir do cabeçalho (se houver) ou da 1ª linha de dados
  let expectedCols = firstDataCols;
  for (let i = firstDataIdx - 1; i >= 0; i -= 1) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) {
      continue;
    }
    const headerCells = getCells(trimmed);
    if (headerCells.length >= minNumericCells) {
      expectedCols = Math.max(headerCells.length, firstDataCols);
    }
    break;
  }

  const kept: string[] = lines.slice(0, firstDataIdx);
  let droppedDirtyLines = 0;

  for (let i = firstDataIdx; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#') || trimmed.startsWith('//')) {
      continue;
    }
    const cells = getCells(trimmed);
    if (isFullyNumericRow(cells, expectedCols)) {
      kept.push(lines[i]);
    } else {
      droppedDirtyLines += 1;
    }
  }

  return {
    cleanedText: kept.join('\n'),
    droppedDirtyLines,
  };
}

/**
 * Detecta se um CSV/TXT contém apenas 1 coluna numérica (inclusive com vírgula decimal PT-BR,
 * evitando que o parser genérico interprete a vírgula decimal como delimitador de 2 colunas).
 */
export function detectSingleColumnGumCsv(rawText: string): {
  isSingleColumn: boolean;
  readings: number[];
  headerName: string | null;
  headerUnit: string;
} {
  const lines = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('//'));

  if (lines.length < 2) {
    return { isSingleColumn: false, readings: [], headerName: null, headerUnit: '' };
  }

  // Se alguma linha contém ';' ou '\t', não é arquivo simples de 1 coluna
  if (lines.some((l) => l.includes(';') || l.includes('\t'))) {
    return { isSingleColumn: false, readings: [], headerName: null, headerUnit: '' };
  }

  const singleNumberRegex = /^[+-]?(?:\d+(?:[.,]\d+)?|[.,]\d+)(?:[eE][+-]?\d+)?$/;

  let startIdx = 0;
  let headerName: string | null = null;
  let headerUnit = '';

  const firstClean = lines[0].replace(/^["']|["']$/g, '').trim();
  if (!singleNumberRegex.test(firstClean)) {
    // Se a primeira linha (cabeçalho) tem vírgula ou múltiplos tokens separados por espaços largos
    // típicos de 2+ colunas (ex.: "x,y"), não é 1 coluna
    if (firstClean.includes(',')) {
      return { isSingleColumn: false, readings: [], headerName: null, headerUnit: '' };
    }
    const unitMatch = firstClean.match(/^(.+?)\s*[([]\s*([^)\]]+)\s*[)\]]$/);
    if (unitMatch) {
      headerName = unitMatch[1].trim();
      headerUnit = unitMatch[2].trim();
    } else {
      headerName = firstClean;
    }
    startIdx = 1;
  }

  const dataLines = lines.slice(startIdx);
  if (dataLines.length < 2) {
    return { isSingleColumn: false, readings: [], headerName: null, headerUnit: '' };
  }

  // Se todas as linhas de dados casarem com "número único" (sem espaço interno e no máximo 1 vírgula/ponto)
  const readings: number[] = [];
  let nonSingleCount = 0;

  for (const line of dataLines) {
    const cleaned = line.replace(/^["']|["']$/g, '').trim();
    if (singleNumberRegex.test(cleaned)) {
      const normalized = cleaned.replace(',', '.');
      const num = Number(normalized);
      if (Number.isFinite(num)) {
        readings.push(num);
        continue;
      }
    }
    nonSingleCount += 1;
  }

  // Requer ao menos 2 leituras e maioria absoluta das linhas no formato de 1 coluna
  if (readings.length >= 2 && nonSingleCount === 0) {
    return {
      isSingleColumn: true,
      readings,
      headerName,
      headerUnit,
    };
  }

  return { isSingleColumn: false, readings: [], headerName: null, headerUnit: '' };
}

/**
 * Faz parsing tolerante de leituras repetidas (Tipo A ISO GUM) coladas em texto livre
 * ou extraídas de um CSV de 1 coluna, suportando decimal PT-BR (vírgula) e EN (ponto).
 */
export function parseReadingsText(rawText: string): number[] {
  const text = rawText.trim();
  if (!text) return [];

  // Decide se vírgula é separador decimal (ex.: "12,42; 12,45" ou "12,42\n12,45")
  // ou separador de itens (ex.: "12.42, 12.45")
  const hasDotDecimal = /\d\.\d/.test(text);
  const hasSemicolonOrNewline = /[;\n\r\t]/.test(text);
  const commaAsDecimal = !hasDotDecimal && (hasSemicolonOrNewline || !/,\s+\d/.test(text));

  const tokens = commaAsDecimal
    ? text.split(/[;\s]+/)
    : text.split(/[;,\s]+/);

  const values: number[] = [];
  for (const tok of tokens) {
    const cleaned = tok.trim().replace(/^["']|["']$/g, '');
    if (!cleaned) continue;
    const normalized = commaAsDecimal ? cleaned.replace(',', '.') : cleaned;
    if (/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(normalized)) {
      const n = Number(normalized);
      if (Number.isFinite(n)) values.push(n);
    }
  }
  return values;
}

/**
 * Infere automaticamente colunas X, Y, σ_y e σ_x a partir dos cabeçalhos da tabela.
 */
export function inferXyFitColumns(table: ParsedTable): {
  xColIndex: number;
  yColIndex: number;
  sigmaYColIndex: number | null;
  sigmaXColIndex: number | null;
  weighting: RegressionWeighting;
} {
  const sigmaYRegex = /(?:^|[\s_(/-])(?:sy|sigma[_\s-]?y|σ[_\s-]?y|u[_\s-]?y|erro[_\s-]?y|err[_\s-]?y|incerteza[_\s-]?y|std[_\s-]?y|dy)(?:$|[\s_)/-])|^sy$/i;
  const sigmaXRegex = /(?:^|[\s_(/-])(?:sx|sigma[_\s-]?x|σ[_\s-]?x|u[_\s-]?x|erro[_\s-]?x|err[_\s-]?x|incerteza[_\s-]?x|std[_\s-]?x|dx)(?:$|[\s_)/-])|^sx$/i;

  let sigmaYColIndex: number | null = null;
  let sigmaXColIndex: number | null = null;

  for (const col of table.columns) {
    const label = col.name.trim();
    if (sigmaYColIndex === null && sigmaYRegex.test(label)) {
      sigmaYColIndex = col.index;
    } else if (sigmaXColIndex === null && sigmaXRegex.test(label)) {
      sigmaXColIndex = col.index;
    }
  }

  const nonUncertainty = table.columns
    .map((c) => c.index)
    .filter((idx) => idx !== sigmaYColIndex && idx !== sigmaXColIndex);

  const xColIndex = nonUncertainty[0] ?? 0;
  const yColIndex =
    nonUncertainty[1] ?? Math.min(1, Math.max(0, table.columns.length - 1));

  const weighting: RegressionWeighting =
    sigmaYColIndex !== null && sigmaXColIndex !== null
      ? 'effective_xy'
      : sigmaYColIndex !== null
        ? 'sigma_y'
        : 'none';

  return {
    xColIndex,
    yColIndex,
    sigmaYColIndex,
    sigmaXColIndex,
    weighting,
  };
}

export interface XyFitSampleSession {
  id: string;
  fileName: string;
  name: string;
  color: string;
  visible: boolean;
  rawText: string | null;
  parsedTable: ParsedTable | null;
  presetX: number[] | null;
  presetY: number[] | null;
  presetSigmaY: number[] | null;
  presetSigmaX: number[] | null;
  xColIndex: number;
  yColIndex: number;
  sigmaYColIndex: number | null;
  sigmaXColIndex: number | null;
  delimiterOverride: XyFitDelimiterOverride;
  decimalOverride: XyFitDecimalOverride;
  params: ResolvedXyFitParams;
  result: XyFitResult | null;
  computeError: string | null;
  parseWarnings: AnalysisWarning[];
}

function evaluateXyFitSession(
  parsedTable: ParsedTable | null,
  presetX: readonly number[] | null,
  presetY: readonly number[] | null,
  presetSigmaY: readonly number[] | null,
  presetSigmaX: readonly number[] | null,
  xColIndex: number,
  yColIndex: number,
  sigmaYColIndex: number | null,
  sigmaXColIndex: number | null,
  params: ResolvedXyFitParams,
  sampleName: string,
): { result: XyFitResult | null; computeError: string | null } {
  try {
    if (params.mode === 'gum_budget' || params.mode === 'propagation') {
      const result = computeXyFit({ sampleName }, params);
      return { result, computeError: null };
    }

    let xValues: readonly number[] = [];
    let yValues: readonly number[] = [];
    let sigmaYValues: readonly number[] | undefined;
    let sigmaXValues: readonly number[] | undefined;

    if (parsedTable && parsedTable.columns.length >= 2) {
      const safeX =
        xColIndex >= 0 && xColIndex < parsedTable.columns.length ? xColIndex : 0;
      const safeY =
        yColIndex >= 0 && yColIndex < parsedTable.columns.length
          ? yColIndex
          : Math.min(1, parsedTable.columns.length - 1);
      xValues = parsedTable.columns[safeX].values;
      yValues = parsedTable.columns[safeY].values;
      if (
        sigmaYColIndex !== null &&
        sigmaYColIndex >= 0 &&
        sigmaYColIndex < parsedTable.columns.length
      ) {
        sigmaYValues = parsedTable.columns[sigmaYColIndex].values;
      }
      if (
        sigmaXColIndex !== null &&
        sigmaXColIndex >= 0 &&
        sigmaXColIndex < parsedTable.columns.length
      ) {
        sigmaXValues = parsedTable.columns[sigmaXColIndex].values;
      }
    } else if (presetX && presetY) {
      xValues = presetX;
      yValues = presetY;
      sigmaYValues = presetSigmaY ?? undefined;
      sigmaXValues = presetSigmaX ?? undefined;
    } else {
      return {
        result: null,
        computeError:
          'Carregue um arquivo CSV/TXT com ao menos 2 colunas ou selecione um preset para realizar a regressão XY.',
      };
    }

    const result = computeXyFit(
      {
        x: xValues,
        y: yValues,
        sigmaY: sigmaYValues,
        sigmaX: sigmaXValues,
        sampleName,
      },
      params,
    );
    return { result, computeError: null };
  } catch (err) {
    return {
      result: null,
      computeError:
        err instanceof Error
          ? err.message
          : 'Erro inesperado durante o cálculo de Ajuste Geral XY & Incerteza.',
    };
  }
}

function cleanFileTitle(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '') || fileName;
}

/**
 * Gerencia o estado da bancada de Ajuste Geral XY & Incerteza — ISO GUM (`xyfit`).
 */
export function useXyFitWorkspace() {
  const idCounterRef = useRef(1);
  const nextId = useCallback(() => {
    const id = `xyfit-${idCounterRef.current}`;
    idCounterRef.current += 1;
    return id;
  }, []);

  const [samples, setSamples] = useState<XyFitSampleSession[]>([]);
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);

  const activeSample = useMemo(
    () => samples.find((s) => s.id === activeSampleId) ?? samples[0] ?? null,
    [samples, activeSampleId],
  );

  const buildSessionFromFileText = useCallback(
    (
      rawText: string,
      fileName: string,
      colorIndex: number,
      preferredMode: XyFitMode = 'regression',
      extraWarnings: readonly AnalysisWarning[] = [],
    ): XyFitSampleSession => {
      const name = cleanFileTitle(fileName);

      // Detecção automática de CSV/TXT de 1 coluna numérica -> Balanço ISO GUM (mesmo no modo regression)
      const singleCol = detectSingleColumnGumCsv(rawText);
      if (singleCol.isSingleColumn) {
        const params = resolveXyFitParams({
          mode: 'gum_budget',
          measurandName: singleCol.headerName || name,
          measurandSymbol: 'x',
          unit: singleCol.headerUnit,
          readings: singleCol.readings,
          typeBSources: [],
          confidenceLevel: 0.9545,
        });
        const evaluated = evaluateXyFitSession(
          null,
          null,
          null,
          null,
          null,
          0,
          0,
          null,
          null,
          params,
          name,
        );
        return {
          id: nextId(),
          fileName,
          name,
          color: getSeriesColor(colorIndex),
          visible: true,
          rawText,
          parsedTable: null,
          presetX: null,
          presetY: null,
          presetSigmaY: null,
          presetSigmaX: null,
          xColIndex: 0,
          yColIndex: 0,
          sigmaYColIndex: null,
          sigmaXColIndex: null,
          delimiterOverride: 'auto',
          decimalOverride: 'auto',
          params,
          result: evaluated.result,
          computeError: evaluated.computeError,
          parseWarnings: [...extraWarnings],
        };
      }

      // Se o usuário estiver no modo ISO GUM e arrastar lista livre de leituras, carrega como Tipo A
      if (preferredMode === 'gum_budget') {
        const readings = parseReadingsText(rawText);
        if (readings.length >= 2) {
          const params = resolveXyFitParams({
            mode: 'gum_budget',
            measurandName: name,
            measurandSymbol: 'x',
            unit: '',
            readings,
            typeBSources: [],
            confidenceLevel: 0.9545,
          });
          const evaluated = evaluateXyFitSession(
            null,
            null,
            null,
            null,
            null,
            0,
            1,
            null,
            null,
            params,
            name,
          );
          return {
            id: nextId(),
            fileName,
            name,
            color: getSeriesColor(colorIndex),
            visible: true,
            rawText,
            parsedTable: null,
            presetX: null,
            presetY: null,
            presetSigmaY: null,
            presetSigmaX: null,
            xColIndex: 0,
            yColIndex: 1,
            sigmaYColIndex: null,
            sigmaXColIndex: null,
            delimiterOverride: 'auto',
            decimalOverride: 'auto',
            params,
            result: evaluated.result,
            computeError: evaluated.computeError,
            parseWarnings: [...extraWarnings],
          };
        }
      }

      const { cleanedText, droppedDirtyLines } = sanitizeXyFitCsvText(
        rawText,
        'auto',
        'auto',
        2,
      );
      const table = parseTabularData(cleanedText, { fileName });
      const mergedWarnings: AnalysisWarning[] = [
        ...extraWarnings,
        ...table.warnings,
      ];
      if (droppedDirtyLines > 0) {
        mergedWarnings.push({
          level: 'warning',
          code: 'DIRTY_ROWS_SANITIZED',
          message: `${droppedDirtyLines} linha(s) intermediária(s) corrompida(s) foram descartadas automaticamente preservando o cabeçalho original.`,
        });
      }

      // Fallback para arquivo de 1 coluna -> Balanço ISO GUM (Tipo A)
      if (table.columns.length === 1 && table.columns[0].values.length >= 2) {
        const col = table.columns[0];
        const params = resolveXyFitParams({
          mode: 'gum_budget',
          measurandName: col.name || name,
          measurandSymbol: 'x',
          unit: col.unit ?? '',
          readings: [...col.values],
          typeBSources: [],
          confidenceLevel: 0.9545,
        });
        const evaluated = evaluateXyFitSession(
          null,
          null,
          null,
          null,
          null,
          0,
          0,
          null,
          null,
          params,
          name,
        );
        return {
          id: nextId(),
          fileName,
          name,
          color: getSeriesColor(colorIndex),
          visible: true,
          rawText,
          parsedTable: table,
          presetX: null,
          presetY: null,
          presetSigmaY: null,
          presetSigmaX: null,
          xColIndex: 0,
          yColIndex: 0,
          sigmaYColIndex: null,
          sigmaXColIndex: null,
          delimiterOverride: 'auto',
          decimalOverride: 'auto',
          params,
          result: evaluated.result,
          computeError: evaluated.computeError,
          parseWarnings: mergedWarnings,
        };
      }

      if (table.columns.length < 2 || table.rowCount < 2) {
        return {
          id: nextId(),
          fileName,
          name,
          color: getSeriesColor(colorIndex),
          visible: true,
          rawText,
          parsedTable: table,
          presetX: null,
          presetY: null,
          presetSigmaY: null,
          presetSigmaX: null,
          xColIndex: 0,
          yColIndex: Math.min(1, Math.max(0, table.columns.length - 1)),
          sigmaYColIndex: null,
          sigmaXColIndex: null,
          delimiterOverride: 'auto',
          decimalOverride: 'auto',
          params: resolveXyFitParams({ mode: 'regression', weighting: 'none' }),
          result: null,
          computeError:
            table.warnings[0]?.message ??
            `O arquivo "${fileName}" não contém ao menos 2 colunas numéricas válidas.`,
          parseWarnings: mergedWarnings,
        };
      }

      const inferred = inferXyFitColumns(table);
      const xCol = table.columns[inferred.xColIndex];
      const yCol = table.columns[inferred.yColIndex];

      const params = resolveXyFitParams({
        mode: 'regression',
        model: 'linear',
        weighting: inferred.weighting,
        confidenceLevel: 0.95,
        xLabel: xCol?.name || 'X',
        xUnit: xCol?.unit ?? '',
        yLabel: yCol?.name || 'Y',
        yUnit: yCol?.unit ?? '',
      });

      const evaluated = evaluateXyFitSession(
        table,
        null,
        null,
        null,
        null,
        inferred.xColIndex,
        inferred.yColIndex,
        inferred.sigmaYColIndex,
        inferred.sigmaXColIndex,
        params,
        name,
      );

      return {
        id: nextId(),
        fileName,
        name,
        color: getSeriesColor(colorIndex),
        visible: true,
        rawText,
        parsedTable: table,
        presetX: null,
        presetY: null,
        presetSigmaY: null,
        presetSigmaX: null,
        xColIndex: inferred.xColIndex,
        yColIndex: inferred.yColIndex,
        sigmaYColIndex: inferred.sigmaYColIndex,
        sigmaXColIndex: inferred.sigmaXColIndex,
        delimiterOverride: 'auto',
        decimalOverride: 'auto',
        params,
        result: evaluated.result,
        computeError: evaluated.computeError,
        parseWarnings: mergedWarnings,
      };
    },
    [nextId],
  );

  const addFiles = useCallback(
    async (
      files: readonly File[],
      preferredMode?: XyFitMode,
    ): Promise<XyFitSampleSession[]> => {
      if (files.length === 0) return [];
      const readResults = await Promise.all(
        files.map((f) => readScientificFile(f)),
      );
      const modeHint = preferredMode ?? activeSample?.params.mode ?? 'regression';

      let created: XyFitSampleSession[] = [];
      setSamples((prev) => {
        const batch = readResults.map((res, idx) =>
          buildSessionFromFileText(
            res.text,
            res.fileName,
            prev.length + idx,
            modeHint,
            res.warnings,
          ),
        );
        created = batch;
        return [...prev, ...batch];
      });

      setActiveSampleId((prevActive) => created[0]?.id ?? prevActive ?? null);
      return created;
    },
    [buildSessionFromFileText, activeSample?.params.mode],
  );

  const loadSamplePreset = useCallback(
    (preset: XyFitSamplePreset): XyFitSampleSession[] => {
      const params = resolveXyFitParams(preset.params);
      const name = preset.input.sampleName ?? preset.name;
      const presetX = preset.input.x ? [...preset.input.x] : null;
      const presetY = preset.input.y ? [...preset.input.y] : null;
      const presetSigmaY = preset.input.sigmaY
        ? preset.input.sigmaY.map((v) => (v ?? NaN))
        : null;
      const presetSigmaX = preset.input.sigmaX
        ? preset.input.sigmaX.map((v) => (v ?? NaN))
        : null;

      const evaluated = evaluateXyFitSession(
        null,
        presetX,
        presetY,
        presetSigmaY,
        presetSigmaX,
        0,
        1,
        presetSigmaY ? 2 : null,
        presetSigmaX ? 3 : null,
        params,
        name,
      );

      const session: XyFitSampleSession = {
        id: nextId(),
        fileName: `${preset.id}.csv`,
        name,
        color: getSeriesColor(0),
        visible: true,
        rawText: null,
        parsedTable: null,
        presetX,
        presetY,
        presetSigmaY,
        presetSigmaX,
        xColIndex: 0,
        yColIndex: 1,
        sigmaYColIndex: presetSigmaY ? 2 : null,
        sigmaXColIndex: presetSigmaX ? 3 : null,
        delimiterOverride: 'auto',
        decimalOverride: 'auto',
        params,
        result: evaluated.result,
        computeError: evaluated.computeError,
        parseWarnings: [],
      };

      setSamples([session]);
      setActiveSampleId(session.id);
      return [session];
    },
    [nextId],
  );

  const loadDemoDefault = useCallback(
    () => loadSamplePreset(XYFIT_SAMPLE_PRESETS[0]),
    [loadSamplePreset],
  );

  const clearAllSamples = useCallback(() => {
    setSamples([]);
    setActiveSampleId(null);
    idCounterRef.current = 1;
  }, []);

  const renameSample = useCallback((id: string, nextName: string) => {
    const trimmed = nextName.trim();
    if (!trimmed) return;
    setSamples((prev) =>
      prev.map((s) => (s.id === id ? { ...s, name: trimmed } : s)),
    );
  }, []);

  const cycleSampleColor = useCallback((id: string) => {
    setSamples((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, color: getNextSeriesColor(s.color) } : s,
      ),
    );
  }, []);

  const toggleSampleVisibility = useCallback((id: string) => {
    setSamples((prev) =>
      prev.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s)),
    );
  }, []);

  const removeSample = useCallback((id: string) => {
    setSamples((prev) => {
      const idx = prev.findIndex((s) => s.id === id);
      if (idx === -1) return prev;
      const nextList = prev.filter((s) => s.id !== id);
      setActiveSampleId((prevActive) => {
        if (prevActive !== id) return prevActive;
        if (nextList.length === 0) return null;
        return nextList[Math.min(idx, nextList.length - 1)].id;
      });
      return nextList;
    });
  }, []);

  const updateSampleParams = useCallback(
    (id: string, nextParams: ResolvedXyFitParams) => {
      setSamples((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const resolved = resolveXyFitParams(nextParams);
          const evaluated = evaluateXyFitSession(
            s.parsedTable,
            s.presetX,
            s.presetY,
            s.presetSigmaY,
            s.presetSigmaX,
            s.xColIndex,
            s.yColIndex,
            s.sigmaYColIndex,
            s.sigmaXColIndex,
            resolved,
            s.name,
          );
          return {
            ...s,
            params: resolved,
            result: evaluated.result,
            computeError: evaluated.computeError,
          };
        }),
      );
    },
    [],
  );

  const updateSampleColumns = useCallback(
    (
      id: string,
      nextX: number,
      nextY: number,
      nextSigmaY: number | null,
      nextSigmaX: number | null,
    ) => {
      setSamples((prev) =>
        prev.map((s) => {
          if (s.id !== id || !s.parsedTable) return s;
          const xCol = s.parsedTable.columns[nextX];
          const yCol = s.parsedTable.columns[nextY];

          let nextWeighting = s.params.weighting;
          if (nextSigmaY === null) {
            nextWeighting = 'none';
          } else if (nextWeighting === 'none') {
            nextWeighting = nextSigmaX !== null ? 'effective_xy' : 'sigma_y';
          }

          const nextParams: ResolvedXyFitParams = {
            ...s.params,
            weighting: nextWeighting,
            xLabel: xCol?.name || s.params.xLabel,
            xUnit: xCol?.unit ?? s.params.xUnit,
            yLabel: yCol?.name || s.params.yLabel,
            yUnit: yCol?.unit ?? s.params.yUnit,
          };

          const evaluated = evaluateXyFitSession(
            s.parsedTable,
            s.presetX,
            s.presetY,
            s.presetSigmaY,
            s.presetSigmaX,
            nextX,
            nextY,
            nextSigmaY,
            nextSigmaX,
            nextParams,
            s.name,
          );
          return {
            ...s,
            xColIndex: nextX,
            yColIndex: nextY,
            sigmaYColIndex: nextSigmaY,
            sigmaXColIndex: nextSigmaX,
            params: nextParams,
            result: evaluated.result,
            computeError: evaluated.computeError,
          };
        }),
      );
    },
    [],
  );

  const updateSampleParseOverrides = useCallback(
    (
      id: string,
      delimiterOverride: XyFitDelimiterOverride,
      decimalOverride: XyFitDecimalOverride,
    ) => {
      setSamples((prev) =>
        prev.map((s) => {
          if (s.id !== id || !s.rawText) return s;
          const { cleanedText, droppedDirtyLines } = sanitizeXyFitCsvText(
            s.rawText,
            delimiterOverride,
            decimalOverride,
            2,
          );
          const table = parseTabularData(cleanedText, {
            fileName: s.fileName,
            delimiter:
              delimiterOverride === 'auto' ? undefined : delimiterOverride,
            decimalSeparator:
              decimalOverride === 'auto' ? undefined : decimalOverride,
          });
          const warnings: AnalysisWarning[] = [...table.warnings];
          if (droppedDirtyLines > 0) {
            warnings.push({
              level: 'warning',
              code: 'DIRTY_ROWS_SANITIZED',
              message: `${droppedDirtyLines} linha(s) intermediária(s) corrompida(s) foram descartadas automaticamente preservando o cabeçalho original.`,
            });
          }
          const inferred = inferXyFitColumns(table);
          const safeX =
            s.xColIndex < table.columns.length ? s.xColIndex : inferred.xColIndex;
          const safeY =
            s.yColIndex < table.columns.length ? s.yColIndex : inferred.yColIndex;
          const safeSy =
            s.sigmaYColIndex !== null && s.sigmaYColIndex < table.columns.length
              ? s.sigmaYColIndex
              : inferred.sigmaYColIndex;
          const safeSx =
            s.sigmaXColIndex !== null && s.sigmaXColIndex < table.columns.length
              ? s.sigmaXColIndex
              : inferred.sigmaXColIndex;

          const evaluated = evaluateXyFitSession(
            table,
            null,
            null,
            null,
            null,
            safeX,
            safeY,
            safeSy,
            safeSx,
            s.params,
            s.name,
          );
          return {
            ...s,
            parsedTable: table,
            xColIndex: safeX,
            yColIndex: safeY,
            sigmaYColIndex: safeSy,
            sigmaXColIndex: safeSx,
            delimiterOverride,
            decimalOverride,
            parseWarnings: warnings,
            result: evaluated.result,
            computeError: evaluated.computeError,
          };
        }),
      );
    },
    [],
  );

  // Helpers de CRUD para ISO GUM (Tipo B) e Propagação
  const addTypeBSource = useCallback(
    (id: string) => {
      const target = samples.find((s) => s.id === id);
      if (!target) return;
      const nextSource: GumTypeBSource = {
        id: `typeb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: `Fonte Tipo B ${target.params.typeBSources.length + 1}`,
        distribution: 'rectangular',
        halfWidthOrU: 0.01,
        divisorK: 2,
        dof: null,
      };
      updateSampleParams(id, {
        ...target.params,
        typeBSources: [...target.params.typeBSources, nextSource],
      });
    },
    [samples, updateSampleParams],
  );

  const addPropagationVariable = useCallback(
    (id: string) => {
      const target = samples.find((s) => s.id === id);
      if (!target) return;
      const idx = target.params.variables.length + 1;
      const nextVar: PropagationVariable = {
        id: `var-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        symbol: `x${idx}`,
        name: `Variável ${idx}`,
        value: 1,
        standardUncertainty: 0.01,
        coefficientOrPower: 1,
        dof: null,
        unit: '',
      };
      updateSampleParams(id, {
        ...target.params,
        variables: [...target.params.variables, nextVar],
      });
    },
    [samples, updateSampleParams],
  );

  return {
    samples,
    activeSampleId,
    activeSample,
    setActiveSampleId,
    addFiles,
    loadSamplePreset,
    loadDemoDefault,
    clearAllSamples,
    renameSample,
    cycleSampleColor,
    toggleSampleVisibility,
    removeSample,
    updateSampleParams,
    updateSampleColumns,
    updateSampleParseOverrides,
    addTypeBSource,
    addPropagationVariable,
  };
}
