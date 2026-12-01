import type {
  AnalysisWarning,
  DecimalSeparator,
  DetectedDelimiter,
  RawFilePreview,
} from '../types/index.ts';
import { decodeBuffer, normalizeLines, type RawInput } from './decode.ts';
import {
  hasQuotedCommaDecimal,
  isExplicitDecimalToken,
  parseNumberToken,
  splitLine,
} from './tokenize.ts';

/**
 * Opções para inspeção inicial de um arquivo tabular.
 */
export interface InspectOptions {
  /** Nome do arquivo para registro no `RawFilePreview` (padrão: `'arquivo_sem_nome'`). */
  fileName?: string;
  /** Quantidade máxima de linhas brutas retornadas em `rawLines` (padrão: `20`). */
  previewLineLimit?: number;
}

/**
 * Overrides opcionais utilizados durante a detecção estrutural.
 */
export interface StructureOverrides {
  delimiter?: DetectedDelimiter;
  decimalSeparator?: DecimalSeparator;
  dataStartRowIndex?: number;
  headerRowIndex?: number | null;
}

/**
 * Resultado interno da análise estrutural de linhas tabulares.
 */
export interface DetectedStructure {
  delimiter: DetectedDelimiter;
  decimalSeparator: DecimalSeparator;
  dataStartRowIndex: number;
  columnCount: number;
  headerRowIndex: number | null;
  unitsRowIndex: number | null;
  headerMetadata: string[];
  hasNumericData: boolean;
}

const DELIMITERS: readonly DetectedDelimiter[] = [';', '\t', ',', 'whitespace'];
const DECIMALS: readonly DecimalSeparator[] = ['.', ','];
const SAMPLE_NON_EMPTY_LIMIT = 500;
const MIN_CONTINUOUS_RUN = 3;

const DELIMITER_PRIORITY: Record<DetectedDelimiter, number> = {
  ';': 4,
  '\t': 3,
  ',': 2,
  whitespace: 1,
};

const KNOWN_UNIT_TOKENS = new Set([
  's',
  'ms',
  'min',
  'h',
  'mm',
  'cm',
  'm',
  'um',
  'µm',
  'nm',
  'pm',
  'n',
  'kn',
  'mn',
  'gf',
  'kgf',
  'lbf',
  'pa',
  'kpa',
  'mpa',
  'gpa',
  'psi',
  'ksi',
  'mm/mm',
  'm/m',
  '%',
  'u.a.',
  'a.u.',
  'ua',
  'au',
  'abs',
  'cps',
  'counts',
  '°c',
  'c',
  'k',
  '°',
  'deg',
  '2theta',
  'cm-1',
  'cm^-1',
  'j',
  'kj',
  'w',
  'mw',
  'v',
  'mv',
  'a',
  'ma',
  'hz',
  'khz',
  '-',
]);

const TRAILING_UNIT_RE = /^(.*?)\s*[\(\[]\s*([^\)\]]+?)\s*[\)\]]\s*$/;
const ENCLOSED_UNIT_RE = /^[\(\[]\s*([^\)\]]+?)\s*[\)\]]$/;

/**
 * Extrai nome limpo e unidade embutida entre `(...)` ou `[...]` de um cabeçalho de coluna.
 */
export function extractColumnNameAndUnit(
  rawHeader: string,
  fallbackIndex: number,
): { name: string; unit?: string } {
  const trimmed = rawHeader.trim();
  if (trimmed.length === 0) {
    return { name: `Coluna ${fallbackIndex + 1}` };
  }

  const match = TRAILING_UNIT_RE.exec(trimmed);
  if (match) {
    const baseName = match[1].trim();
    const unit = match[2].trim();
    return {
      name: baseName.length > 0 ? baseName : `Coluna ${fallbackIndex + 1}`,
      unit: unit.length > 0 ? unit : undefined,
    };
  }

  return { name: trimmed };
}

/**
 * Verifica se uma linha representa uma linha dedicada exclusivamente a unidades
 * (ex.: `(s);(mm);(N)` ou `s, mm, MPa`).
 */
export function isUnitsRow(cells: readonly string[]): boolean {
  const nonEmpty = cells.map((c) => c.trim()).filter((c) => c.length > 0);
  if (nonEmpty.length === 0) {
    return false;
  }

  let matchedCount = 0;
  for (const cell of nonEmpty) {
    if (
      parseNumberToken(cell, '.') !== null ||
      parseNumberToken(cell, ',') !== null
    ) {
      return false;
    }

    if (ENCLOSED_UNIT_RE.test(cell) || KNOWN_UNIT_TOKENS.has(cell.toLowerCase())) {
      matchedCount += 1;
      continue;
    }

    return false;
  }

  return matchedCount > 0;
}

/**
 * Remove parênteses/colchetes externos de uma célula de linha de unidades.
 */
export function normalizeUnitCell(rawUnit: string): string | undefined {
  const trimmed = rawUnit.trim();
  if (trimmed.length === 0 || trimmed === '-') {
    return undefined;
  }
  const enclosed = ENCLOSED_UNIT_RE.exec(trimmed);
  if (enclosed) {
    const inner = enclosed[1].trim();
    return inner.length > 0 && inner !== '-' ? inner : undefined;
  }
  return trimmed;
}

function isRowAllNumeric(
  cells: readonly string[],
  decimalSeparator: DecimalSeparator,
): boolean {
  if (cells.length === 0) {
    return false;
  }
  for (const cell of cells) {
    if (parseNumberToken(cell, decimalSeparator) === null) {
      return false;
    }
  }
  return true;
}

function findPreviousNonEmptyIndex(lines: readonly string[], fromIndex: number): number | null {
  for (let i = fromIndex - 1; i >= 0; i -= 1) {
    if (lines[i].trim().length > 0) {
      return i;
    }
  }
  return null;
}

function collectSampleIndices(lines: readonly string[], startIndex = 0): number[] {
  const indices: number[] = [];
  for (let i = startIndex; i < lines.length; i += 1) {
    if (lines[i].trim().length === 0) {
      continue;
    }
    indices.push(i);
    if (indices.length >= SAMPLE_NON_EMPTY_LIMIT) {
      break;
    }
  }
  return indices;
}

function findModalColumnCount(
  lines: readonly string[],
  sampleIndices: readonly number[],
  delimiter: DetectedDelimiter,
  decimalSeparator: DecimalSeparator,
): number {
  const counts = new Map<number, number>();
  for (const idx of sampleIndices) {
    const cells = splitLine(lines[idx], delimiter);
    if (isRowAllNumeric(cells, decimalSeparator)) {
      counts.set(cells.length, (counts.get(cells.length) ?? 0) + 1);
    }
  }

  if (counts.size === 0) {
    return 0;
  }

  let bestMultiCol = 0;
  let bestMultiFreq = 0;
  let singleColFreq = 0;

  for (const [colCount, freq] of counts.entries()) {
    if (colCount === 1) {
      singleColFreq = freq;
      continue;
    }
    if (freq > bestMultiFreq || (freq === bestMultiFreq && colCount > bestMultiCol)) {
      bestMultiCol = colCount;
      bestMultiFreq = freq;
    }
  }

  if (bestMultiCol >= 2) {
    return bestMultiCol;
  }
  return singleColFreq > 0 ? 1 : 0;
}

function findDataStartIndex(
  lines: readonly string[],
  delimiter: DetectedDelimiter,
  decimalSeparator: DecimalSeparator,
  columnCount: number,
  scanLimit: number,
): number {
  const maxIndex = Math.min(lines.length, scanLimit);
  let runStart = -1;
  let runLength = 0;
  let bestRunStart = -1;
  let bestRunLength = 0;

  for (let i = 0; i < maxIndex; i += 1) {
    if (lines[i].trim().length === 0) {
      continue;
    }
    const cells = splitLine(lines[i], delimiter);
    if (cells.length === columnCount && isRowAllNumeric(cells, decimalSeparator)) {
      if (runStart === -1) {
        runStart = i;
      }
      runLength += 1;
      if (runLength > bestRunLength) {
        bestRunStart = runStart;
        bestRunLength = runLength;
      }
      if (runLength >= MIN_CONTINUOUS_RUN) {
        return runStart;
      }
    } else {
      runStart = -1;
      runLength = 0;
    }
  }

  return bestRunStart;
}

interface CandidateEvaluation {
  delimiter: DetectedDelimiter;
  decimalSeparator: DecimalSeparator;
  columnCount: number;
  dataStartRowIndex: number;
  validRowCount: number;
  explicitDecimalCount: number;
  quotedCommaRows: number;
  headerMatchesColumnCount: boolean;
  score: number;
}

function evaluateCandidate(
  lines: readonly string[],
  delimiter: DetectedDelimiter,
  decimalSeparator: DecimalSeparator,
  forcedDataStart?: number,
): CandidateEvaluation | null {
  const scanStart = forcedDataStart ?? 0;
  const sampleIndices = collectSampleIndices(lines, scanStart);
  if (sampleIndices.length === 0) {
    return null;
  }

  const columnCount = findModalColumnCount(
    lines,
    sampleIndices,
    delimiter,
    decimalSeparator,
  );
  if (columnCount === 0) {
    return null;
  }

  const lastSampledLine = sampleIndices[sampleIndices.length - 1] + 1;
  const dataStartRowIndex =
    forcedDataStart !== undefined
      ? forcedDataStart
      : findDataStartIndex(lines, delimiter, decimalSeparator, columnCount, lastSampledLine);

  if (dataStartRowIndex < 0) {
    return null;
  }

  let validRowCount = 0;
  let explicitDecimalCount = 0;
  let quotedCommaRows = 0;

  for (const idx of sampleIndices) {
    if (idx < dataStartRowIndex) {
      continue;
    }
    const line = lines[idx];
    const cells = splitLine(line, delimiter);
    if (cells.length !== columnCount || !isRowAllNumeric(cells, decimalSeparator)) {
      continue;
    }
    validRowCount += 1;
    if (delimiter === ',' && decimalSeparator === ',' && hasQuotedCommaDecimal(line)) {
      quotedCommaRows += 1;
    }
    for (const cell of cells) {
      if (isExplicitDecimalToken(cell, decimalSeparator)) {
        explicitDecimalCount += 1;
      }
    }
  }

  if (validRowCount === 0) {
    return null;
  }

  // Evita interpretar CSV de inteiros simples (`1,2,3`) como vírgula decimal sem aspas.
  if (delimiter === ',' && decimalSeparator === ',' && quotedCommaRows === 0) {
    return null;
  }

  let headerMatchesColumnCount = false;
  const prevIdx = findPreviousNonEmptyIndex(lines, dataStartRowIndex);
  if (prevIdx !== null) {
    const prevCells = splitLine(lines[prevIdx], delimiter);
    if (
      prevCells.length === columnCount &&
      !isRowAllNumeric(prevCells, decimalSeparator)
    ) {
      headerMatchesColumnCount = true;
    }
  }

  const multiColumnBonus = columnCount >= 2 ? 1000 : 0;
  const headerBonus = headerMatchesColumnCount ? 25 : 0;
  const quotedCommaBonus = quotedCommaRows * 12;
  const decimalBonus = Math.min(explicitDecimalCount, validRowCount * columnCount) * 8;
  const defaultDecimalTiebreak =
    delimiter === ';'
      ? decimalSeparator === ','
        ? 0.5
        : 0
      : decimalSeparator === '.'
        ? 0.5
        : 0;

  const score =
    multiColumnBonus +
    validRowCount * 10 +
    decimalBonus +
    quotedCommaBonus +
    headerBonus +
    DELIMITER_PRIORITY[delimiter] +
    defaultDecimalTiebreak;

  return {
    delimiter,
    decimalSeparator,
    columnCount,
    dataStartRowIndex,
    validRowCount,
    explicitDecimalCount,
    quotedCommaRows,
    headerMatchesColumnCount,
    score,
  };
}

function resolveHeaderAndUnitsRows(
  lines: readonly string[],
  delimiter: DetectedDelimiter,
  decimalSeparator: DecimalSeparator,
  columnCount: number,
  dataStartRowIndex: number,
  overrideHeaderRowIndex?: number | null,
): { headerRowIndex: number | null; unitsRowIndex: number | null } {
  if (overrideHeaderRowIndex === null) {
    return { headerRowIndex: null, unitsRowIndex: null };
  }

  if (overrideHeaderRowIndex !== undefined) {
    if (overrideHeaderRowIndex < 0 || overrideHeaderRowIndex >= lines.length) {
      return { headerRowIndex: null, unitsRowIndex: null };
    }
    const nextIdx = findPreviousNonEmptyIndex(lines, dataStartRowIndex);
    let unitsRowIndex: number | null = null;
    if (nextIdx !== null && nextIdx > overrideHeaderRowIndex) {
      const cells = splitLine(lines[nextIdx], delimiter);
      if (cells.length === columnCount && isUnitsRow(cells)) {
        unitsRowIndex = nextIdx;
      }
    }
    return { headerRowIndex: overrideHeaderRowIndex, unitsRowIndex };
  }

  const firstAbove = findPreviousNonEmptyIndex(lines, dataStartRowIndex);
  if (firstAbove === null) {
    return { headerRowIndex: null, unitsRowIndex: null };
  }

  const firstCells = splitLine(lines[firstAbove], delimiter);
  if (firstCells.length !== columnCount || isRowAllNumeric(firstCells, decimalSeparator)) {
    return { headerRowIndex: null, unitsRowIndex: null };
  }

  if (isUnitsRow(firstCells)) {
    const secondAbove = findPreviousNonEmptyIndex(lines, firstAbove);
    if (secondAbove !== null) {
      const secondCells = splitLine(lines[secondAbove], delimiter);
      if (
        secondCells.length === columnCount &&
        !isRowAllNumeric(secondCells, decimalSeparator)
      ) {
        return { headerRowIndex: secondAbove, unitsRowIndex: firstAbove };
      }
    }
  }

  return { headerRowIndex: firstAbove, unitsRowIndex: null };
}

/**
 * Detecta automaticamente delimitador, separador decimal, início dos dados numéricos,
 * linha de cabeçalho, linha dedicada de unidades e metadados anteriores à tabela.
 */
export function detectStructure(
  lines: readonly string[],
  overrides?: StructureOverrides,
): DetectedStructure {
  const delimitersToTry = overrides?.delimiter ? [overrides.delimiter] : DELIMITERS;
  const decimalsToTry = overrides?.decimalSeparator
    ? [overrides.decimalSeparator]
    : DECIMALS;

  let best: CandidateEvaluation | null = null;

  for (const delimiter of delimitersToTry) {
    for (const decimalSeparator of decimalsToTry) {
      const candidate = evaluateCandidate(
        lines,
        delimiter,
        decimalSeparator,
        overrides?.dataStartRowIndex,
      );
      if (candidate !== null && (best === null || candidate.score > best.score)) {
        best = candidate;
      }
    }
  }

  if (best === null) {
    const fallbackDelimiter = overrides?.delimiter ?? ';';
    const fallbackDecimal = overrides?.decimalSeparator ?? ',';
    const fallbackStart = overrides?.dataStartRowIndex ?? 0;
    const headerMetadata = lines
      .slice(0, fallbackStart)
      .filter((line) => line.trim().length > 0);

    return {
      delimiter: fallbackDelimiter,
      decimalSeparator: fallbackDecimal,
      dataStartRowIndex: fallbackStart,
      columnCount: 0,
      headerRowIndex: null,
      unitsRowIndex: null,
      headerMetadata,
      hasNumericData: false,
    };
  }

  const { headerRowIndex, unitsRowIndex } = resolveHeaderAndUnitsRows(
    lines,
    best.delimiter,
    best.decimalSeparator,
    best.columnCount,
    best.dataStartRowIndex,
    overrides?.headerRowIndex,
  );

  const metadataCutoff =
    headerRowIndex !== null
      ? Math.min(headerRowIndex, best.dataStartRowIndex)
      : unitsRowIndex !== null
        ? Math.min(unitsRowIndex, best.dataStartRowIndex)
        : best.dataStartRowIndex;

  const headerMetadata = lines
    .slice(0, metadataCutoff)
    .filter((line) => line.trim().length > 0);

  return {
    delimiter: best.delimiter,
    decimalSeparator: best.decimalSeparator,
    dataStartRowIndex: best.dataStartRowIndex,
    columnCount: best.columnCount,
    headerRowIndex,
    unitsRowIndex,
    headerMetadata,
    hasNumericData: true,
  };
}

/**
 * Inspeciona um arquivo tabular bruto sem converter a matriz completa de dados,
 * retornando pré-visualização, metadados ignorados, delimitador e separador decimal detectados.
 */
export function inspectRawFile(
  input: RawInput,
  options?: InspectOptions,
): RawFilePreview {
  const fileName = options?.fileName ?? 'arquivo_sem_nome';
  const previewLineLimit = options?.previewLineLimit ?? 20;

  const decoded = decodeBuffer(input);
  const warnings: AnalysisWarning[] = [...decoded.warnings];
  const lines = normalizeLines(decoded.text);

  const hasNonEmptyLine = lines.some((line) => line.trim().length > 0);
  if (!hasNonEmptyLine) {
    warnings.push({
      level: 'error',
      code: 'EMPTY_FILE',
      message: 'O arquivo está vazio ou não contém conteúdo legível.',
    });
    return {
      fileName,
      fileSizeBytes: decoded.byteLength,
      encoding: decoded.encoding,
      rawLines: [],
      totalLines: lines.length,
      headerMetadata: [],
      dataStartRowIndex: 0,
      detectedDelimiter: ';',
      detectedDecimalSeparator: ',',
      warnings,
    };
  }

  const structure = detectStructure(lines);
  if (!structure.hasNumericData) {
    warnings.push({
      level: 'error',
      code: 'NO_NUMERIC_DATA',
      message:
        'Não foi possível localizar um bloco contínuo de dados numéricos no arquivo.',
    });
  }

  return {
    fileName,
    fileSizeBytes: decoded.byteLength,
    encoding: decoded.encoding,
    rawLines: lines.slice(0, previewLineLimit),
    totalLines: lines.length,
    headerMetadata: structure.headerMetadata,
    dataStartRowIndex: structure.dataStartRowIndex,
    detectedDelimiter: structure.delimiter,
    detectedDecimalSeparator: structure.decimalSeparator,
    warnings,
  };
}
