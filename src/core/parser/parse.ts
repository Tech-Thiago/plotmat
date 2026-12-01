import type {
  AnalysisWarning,
  DecimalSeparator,
  DetectedDelimiter,
  ParsedColumn,
  ParsedTable,
} from '../types/index.ts';
import { decodeBuffer, normalizeLines, type RawInput } from './decode.ts';
import {
  detectStructure,
  extractColumnNameAndUnit,
  normalizeUnitCell,
  splitHeaderCells,
} from './detect.ts';
import { isJcampContent, parseJcampFromDecoded } from './jcamp.ts';
import { parseNumberToken, splitLine } from './tokenize.ts';

/**
 * Opções de configuração e sobrescrita manual para o parsing completo de dados tabulares.
 */
export interface ParseOptions {
  /** Nome do arquivo de origem (padrão: `'arquivo_sem_nome'`). */
  fileName?: string;
  /** Sobrescrita manual do delimitador de colunas. */
  delimiter?: DetectedDelimiter;
  /** Sobrescrita manual do separador decimal. */
  decimalSeparator?: DecimalSeparator;
  /** Sobrescrita manual da linha inicial de dados (índice base 0). */
  dataStartRowIndex?: number;
  /**
   * Sobrescrita manual da linha de cabeçalho (índice base 0).
   * Passe `null` para forçar ausência de cabeçalho (`Coluna 1`, `Coluna 2`, ...).
   */
  headerRowIndex?: number | null;
}

function isCommentLine(trimmedLine: string): boolean {
  return trimmedLine.startsWith('#') || trimmedLine.startsWith('//');
}

function buildColumns(
  lines: readonly string[],
  columnCount: number,
  delimiter: DetectedDelimiter,
  headerRowIndex: number | null,
  unitsRowIndex: number | null,
): ParsedColumn[] {
  const headerCells =
    headerRowIndex !== null
      ? splitHeaderCells(lines[headerRowIndex], delimiter, columnCount)
      : [];
  const unitCells =
    unitsRowIndex !== null
      ? splitHeaderCells(lines[unitsRowIndex], delimiter, columnCount)
      : [];

  const columns: ParsedColumn[] = [];
  for (let c = 0; c < columnCount; c += 1) {
    const rawHeader = headerCells[c] ?? '';
    const extracted =
      headerRowIndex !== null
        ? extractColumnNameAndUnit(rawHeader, c)
        : { name: `Coluna ${c + 1}` };

    const explicitUnit =
      unitsRowIndex !== null && unitCells[c] !== undefined
        ? normalizeUnitCell(unitCells[c])
        : undefined;

    columns.push({
      index: c,
      name: extracted.name,
      unit: explicitUnit ?? extracted.unit,
      values: [],
    });
  }
  return columns;
}

/**
 * Realiza o parsing completo de um arquivo tabular de laboratório (`ArrayBuffer`, `Uint8Array` ou `string`)
 * para `ParsedTable`, com extração de nomes/unidades de colunas e tolerância a metadados e rodapés.
 *
 * Política de casos de borda: nunca lança exceção em arquivos vazios ou sem dados numéricos;
 * retorna `ParsedTable` vazia (`rowCount: 0`) acompanhada de `AnalysisWarning` com `level: 'error'`.
 */
export function parseTabularData(
  input: RawInput,
  options?: ParseOptions,
): ParsedTable {
  const fileName = options?.fileName ?? 'arquivo_sem_nome';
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
      columns: [],
      rows: [],
      rowCount: 0,
      headerMetadata: [],
      detectedDelimiter: options?.delimiter ?? ';',
      detectedDecimalSeparator: options?.decimalSeparator ?? ',',
      encoding: decoded.encoding,
      warnings,
    };
  }

  const hasTabularOverride =
    options?.delimiter !== undefined ||
    options?.decimalSeparator !== undefined ||
    options?.dataStartRowIndex !== undefined;

  if (!hasTabularOverride && isJcampContent(decoded.text, fileName)) {
    return parseJcampFromDecoded(decoded, fileName).table;
  }

  const structure = detectStructure(lines, {
    delimiter: options?.delimiter,
    decimalSeparator: options?.decimalSeparator,
    dataStartRowIndex: options?.dataStartRowIndex,
    headerRowIndex: options?.headerRowIndex,
  });

  if (!structure.hasNumericData || structure.columnCount === 0) {
    warnings.push({
      level: 'error',
      code: 'NO_NUMERIC_DATA',
      message:
        'Não foi possível localizar um bloco contínuo de dados numéricos no arquivo.',
    });
    return {
      fileName,
      columns: [],
      rows: [],
      rowCount: 0,
      headerMetadata: structure.headerMetadata,
      detectedDelimiter: structure.delimiter,
      detectedDecimalSeparator: structure.decimalSeparator,
      encoding: decoded.encoding,
      warnings,
    };
  }

  const columns = buildColumns(
    lines,
    structure.columnCount,
    structure.delimiter,
    structure.headerRowIndex,
    structure.unitsRowIndex,
  );

  interface CandidateRow {
    lineIndex: number;
    values: number[] | null;
    rawTrimmed: string;
  }

  const evaluatedRows: CandidateRow[] = [];
  let lastValidLineIndex = -1;
  const blockEndLimit = Math.min(lines.length - 1, structure.dataEndRowIndex);

  for (let i = structure.dataStartRowIndex; i <= blockEndLimit; i += 1) {
    const rawTrimmed = lines[i].trim();
    if (rawTrimmed.length === 0 || isCommentLine(rawTrimmed)) {
      evaluatedRows.push({ lineIndex: i, values: null, rawTrimmed });
      continue;
    }

    const cells = splitLine(lines[i], structure.delimiter);
    if (cells.length !== structure.columnCount) {
      evaluatedRows.push({ lineIndex: i, values: null, rawTrimmed });
      continue;
    }

    const numericValues: number[] = [];
    let allFinite = true;
    for (let c = 0; c < structure.columnCount; c += 1) {
      const parsed = parseNumberToken(cells[c], structure.decimalSeparator);
      if (parsed === null || !Number.isFinite(parsed)) {
        allFinite = false;
        break;
      }
      numericValues.push(parsed);
    }

    if (allFinite) {
      evaluatedRows.push({ lineIndex: i, values: numericValues, rawTrimmed });
      lastValidLineIndex = i;
    } else {
      evaluatedRows.push({ lineIndex: i, values: null, rawTrimmed });
    }
  }

  const footerStartIndex = Math.max(
    structure.dataStartRowIndex,
    blockEndLimit + 1,
  );
  for (let i = footerStartIndex; i < lines.length; i += 1) {
    const rawTrimmed = lines[i].trim();
    if (rawTrimmed.length === 0) {
      continue;
    }
    evaluatedRows.push({ lineIndex: i, values: null, rawTrimmed });
  }

  const rows: number[][] = [];
  for (const row of evaluatedRows) {
    if (row.values !== null) {
      rows.push(row.values);
      for (let c = 0; c < structure.columnCount; c += 1) {
        columns[c].values.push(row.values[c]);
      }
      continue;
    }

    const lineNumber = row.lineIndex + 1;
    if (row.rawTrimmed.length === 0) {
      if (row.lineIndex < lastValidLineIndex) {
        warnings.push({
          level: 'warning',
          code: 'EMPTY_LINE_SKIPPED',
          message: `Linha ${lineNumber} vazia ignorada no meio do bloco de dados.`,
          lineNumber,
        });
      }
      continue;
    }

    if (isCommentLine(row.rawTrimmed)) {
      warnings.push({
        level: 'warning',
        code: 'COMMENT_LINE_SKIPPED',
        message: `Linha de comentário ignorada na linha ${lineNumber}.`,
        lineNumber,
        details: row.rawTrimmed,
      });
      continue;
    }

    if (row.lineIndex > lastValidLineIndex) {
      warnings.push({
        level: 'warning',
        code: 'FOOTER_LINE_SKIPPED',
        message: `Linha de rodapé textual ignorada na linha ${lineNumber}.`,
        lineNumber,
        details: row.rawTrimmed,
      });
      continue;
    }

    warnings.push({
      level: 'warning',
      code: 'MALFORMED_DATA_ROW_SKIPPED',
      message: `Linha ${lineNumber} com dados inválidos ou número incompatível de colunas foi ignorada.`,
      lineNumber,
      details: row.rawTrimmed,
    });
  }

  if (rows.length === 0) {
    warnings.push({
      level: 'error',
      code: 'NO_NUMERIC_DATA',
      message:
        'Nenhuma linha numérica válida foi encontrada a partir do início configurado.',
    });
  }

  return {
    fileName,
    columns,
    rows,
    rowCount: rows.length,
    headerMetadata: structure.headerMetadata,
    detectedDelimiter: structure.delimiter,
    detectedDecimalSeparator: structure.decimalSeparator,
    encoding: decoded.encoding,
    warnings,
  };
}
