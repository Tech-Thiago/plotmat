import type {
  AnalysisWarning,
  DecimalSeparator,
  DetectedDelimiter,
  RawFilePreview,
} from '../types/index.ts';
import { decodeBuffer, normalizeLines, type RawInput } from './decode.ts';
import { isJcampContent, parseJcampFromDecoded } from './jcamp.ts';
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
  dataEndRowIndex: number;
  columnCount: number;
  headerRowIndex: number | null;
  unitsRowIndex: number | null;
  headerMetadata: string[];
  hasNumericData: boolean;
}

const DELIMITERS: readonly DetectedDelimiter[] = [';', '\t', ',', 'whitespace'];
const DECIMALS: readonly DecimalSeparator[] = ['.', ','];
const SAMPLE_NON_EMPTY_LIMIT = 2000;
const MAX_CONSECUTIVE_EMPTY_IN_BLOCK = 2;
const MAX_CONSECUTIVE_CORRUPTED_IN_BLOCK = 1;

const MARKER_LINE_RE = /^(?:>{3,}.*<{3,}|>{3,}\s*(?:begin|end).*|##[A-Z0-9 _-]+=.*)$/i;
const BLOCK_END_MARKER_RE = /^(?:>{3,}\s*end\b|##\s*end\s*=|\[end\b)/i;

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

function isMarkerLine(trimmedLine: string): boolean {
  return MARKER_LINE_RE.test(trimmedLine);
}

/**
 * Divide uma linha de cabeçalho ou unidades em células compatíveis com `columnCount`.
 * Para delimitador `whitespace`, tenta primeiro `\s+` e, se não bater com `columnCount`,
 * faz fallback para múltiplos espaços (`\s{2,}`) ou `\t`.
 */
export function splitHeaderCells(
  line: string,
  delimiter: DetectedDelimiter,
  columnCount: number,
): string[] {
  if (delimiter !== 'whitespace') {
    return splitLine(line, delimiter);
  }

  const singleSpace = splitLine(line, 'whitespace');
  if (singleSpace.length === columnCount) {
    return singleSpace;
  }

  const multiSpace = line
    .trim()
    .split(/\s{2,}/)
    .map((cell) => cell.trim())
    .filter((cell) => cell.length > 0);
  if (multiSpace.length === columnCount) {
    return multiSpace;
  }

  if (line.includes('\t')) {
    const tabSplit = line
      .trim()
      .split(/\t+/)
      .map((cell) => cell.trim())
      .filter((cell) => cell.length > 0);
    if (tabSplit.length === columnCount) {
      return tabSplit;
    }
  }

  return singleSpace;
}

interface NumericBlockSpan {
  startIndex: number;
  endIndex: number;
  validCount: number;
}

type LineClassification =
  | 'empty'
  | 'hardBreak'
  | 'comment'
  | 'valid'
  | 'corruptedRow'
  | 'text';

function classifyBlockLine(
  line: string,
  delimiter: DetectedDelimiter,
  decimalSeparator: DecimalSeparator,
  columnCount: number,
): LineClassification {
  const trimmed = line.trim();
  if (trimmed.length === 0) {
    return 'empty';
  }
  if (BLOCK_END_MARKER_RE.test(trimmed)) {
    return 'hardBreak';
  }
  if ((trimmed.startsWith('#') && !trimmed.startsWith('##')) || trimmed.startsWith('//')) {
    return 'comment';
  }

  const cells = splitLine(line, delimiter);
  if (cells.length === columnCount) {
    if (isRowAllNumeric(cells, decimalSeparator)) {
      return 'valid';
    }
    for (const cell of cells) {
      if (parseNumberToken(cell, decimalSeparator) !== null) {
        return 'corruptedRow';
      }
    }
  }

  return 'text';
}

function findMainNumericBlock(
  lines: readonly string[],
  delimiter: DetectedDelimiter,
  decimalSeparator: DecimalSeparator,
  columnCount: number,
  startScanIndex: number,
  endScanIndex: number,
): NumericBlockSpan | null {
  const maxIndex = Math.min(lines.length, endScanIndex);
  let best: NumericBlockSpan | null = null;

  let currentStart = -1;
  let currentEnd = -1;
  let currentValid = 0;
  let consecutiveEmpty = 0;
  let consecutiveCorrupted = 0;

  const commitCurrent = () => {
    if (
      currentStart !== -1 &&
      (best === null ||
        currentValid > best.validCount ||
        (currentValid === best.validCount && currentStart < best.startIndex))
    ) {
      best = {
        startIndex: currentStart,
        endIndex: currentEnd,
        validCount: currentValid,
      };
    }
    currentStart = -1;
    currentEnd = -1;
    currentValid = 0;
    consecutiveEmpty = 0;
    consecutiveCorrupted = 0;
  };

  for (let i = Math.max(0, startScanIndex); i < maxIndex; i += 1) {
    const kind = classifyBlockLine(
      lines[i],
      delimiter,
      decimalSeparator,
      columnCount,
    );

    if (kind === 'valid') {
      if (currentStart === -1) {
        currentStart = i;
      }
      currentEnd = i;
      currentValid += 1;
      consecutiveEmpty = 0;
      consecutiveCorrupted = 0;
      continue;
    }

    if (currentStart === -1) {
      continue;
    }

    if (kind === 'empty') {
      consecutiveEmpty += 1;
      if (consecutiveEmpty > MAX_CONSECUTIVE_EMPTY_IN_BLOCK) {
        commitCurrent();
      }
      continue;
    }

    if (kind === 'comment') {
      consecutiveEmpty = 0;
      continue;
    }

    if (kind === 'corruptedRow') {
      consecutiveEmpty = 0;
      consecutiveCorrupted += 1;
      if (consecutiveCorrupted > MAX_CONSECUTIVE_CORRUPTED_IN_BLOCK) {
        commitCurrent();
      }
      continue;
    }

    commitCurrent();
  }

  commitCurrent();
  return best;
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

interface CandidateEvaluation {
  delimiter: DetectedDelimiter;
  decimalSeparator: DecimalSeparator;
  columnCount: number;
  dataStartRowIndex: number;
  dataEndRowIndex: number;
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
  const mainBlock = findMainNumericBlock(
    lines,
    delimiter,
    decimalSeparator,
    columnCount,
    scanStart,
    lastSampledLine,
  );

  if (mainBlock === null) {
    return null;
  }

  const dataStartRowIndex =
    forcedDataStart !== undefined ? forcedDataStart : mainBlock.startIndex;
  const dataEndRowIndex = mainBlock.endIndex;

  let validRowCount = 0;
  let explicitDecimalCount = 0;
  let quotedCommaRows = 0;

  for (const idx of sampleIndices) {
    if (idx < dataStartRowIndex || idx > dataEndRowIndex) {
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
  if (prevIdx !== null && !isMarkerLine(lines[prevIdx].trim())) {
    const prevCells = splitHeaderCells(lines[prevIdx], delimiter, columnCount);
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
    dataEndRowIndex,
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
      const cells = splitHeaderCells(lines[nextIdx], delimiter, columnCount);
      if (cells.length === columnCount && isUnitsRow(cells)) {
        unitsRowIndex = nextIdx;
      }
    }
    return { headerRowIndex: overrideHeaderRowIndex, unitsRowIndex };
  }

  const firstAbove = findPreviousNonEmptyIndex(lines, dataStartRowIndex);
  if (firstAbove === null || isMarkerLine(lines[firstAbove].trim())) {
    return { headerRowIndex: null, unitsRowIndex: null };
  }

  const firstCells = splitHeaderCells(lines[firstAbove], delimiter, columnCount);
  if (firstCells.length !== columnCount || isRowAllNumeric(firstCells, decimalSeparator)) {
    return { headerRowIndex: null, unitsRowIndex: null };
  }

  if (isUnitsRow(firstCells)) {
    const secondAbove = findPreviousNonEmptyIndex(lines, firstAbove);
    if (secondAbove !== null && !isMarkerLine(lines[secondAbove].trim())) {
      const secondCells = splitHeaderCells(lines[secondAbove], delimiter, columnCount);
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
 * Detecta automaticamente delimitador, separador decimal, início e fim do bloco principal de dados,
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
      dataEndRowIndex: Math.max(fallbackStart - 1, -1),
      columnCount: 0,
      headerRowIndex: null,
      unitsRowIndex: null,
      headerMetadata,
      hasNumericData: false,
    };
  }

  const fullBlock = findMainNumericBlock(
    lines,
    best.delimiter,
    best.decimalSeparator,
    best.columnCount,
    overrides?.dataStartRowIndex ?? 0,
    lines.length,
  );

  const dataStartRowIndex =
    overrides?.dataStartRowIndex !== undefined
      ? overrides.dataStartRowIndex
      : fullBlock !== null
        ? fullBlock.startIndex
        : best.dataStartRowIndex;

  const dataEndRowIndex =
    fullBlock !== null ? fullBlock.endIndex : best.dataEndRowIndex;

  const { headerRowIndex, unitsRowIndex } = resolveHeaderAndUnitsRows(
    lines,
    best.delimiter,
    best.decimalSeparator,
    best.columnCount,
    dataStartRowIndex,
    overrides?.headerRowIndex,
  );

  const metadataCutoff =
    headerRowIndex !== null
      ? Math.min(headerRowIndex, dataStartRowIndex)
      : unitsRowIndex !== null
        ? Math.min(unitsRowIndex, dataStartRowIndex)
        : dataStartRowIndex;

  const headerMetadata = lines
    .slice(0, metadataCutoff)
    .filter((line) => line.trim().length > 0);

  return {
    delimiter: best.delimiter,
    decimalSeparator: best.decimalSeparator,
    dataStartRowIndex,
    dataEndRowIndex,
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

  if (isJcampContent(decoded.text, fileName)) {
    const { table, metadata } = parseJcampFromDecoded(decoded, fileName);
    return {
      fileName,
      fileSizeBytes: decoded.byteLength,
      encoding: decoded.encoding,
      rawLines: lines.slice(0, previewLineLimit),
      totalLines: lines.length,
      headerMetadata: metadata.rawHeaders,
      dataStartRowIndex: metadata.dataStartLineIndex,
      detectedDelimiter: table.detectedDelimiter,
      detectedDecimalSeparator: table.detectedDecimalSeparator,
      warnings: table.warnings,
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
