import type { AnalysisWarning, ParsedTable } from '../types/index.ts';
import {
  decodeBuffer,
  normalizeLines,
  type DecodeResult,
  type RawInput,
} from './decode.ts';
import { parseNumberToken } from './tokenize.ts';

/**
 * Metadados estruturados extraídos do cabeçalho de um arquivo JCAMP-DX.
 */
export interface JcampMetadata {
  title?: string;
  xUnits?: string;
  yUnits?: string;
  firstX?: number;
  lastX?: number;
  deltaX?: number;
  nPoints?: number;
  xFactor: number;
  yFactor: number;
  dataFormat?: 'XYDATA' | 'XYPOINTS' | 'PEAK TABLE';
  dataStartLineIndex: number;
  rawHeaders: string[];
}

const JCAMP_BLOCK_DIRECTIVE_RE =
  /^\s*##\s*(?:XY\s*DATA|XY\s*POINTS|PEAK\s*TABLE)\s*=/im;
const JCAMP_TITLE_RE = /^\s*##\s*TITLE\s*=/im;
const JCAMP_DX_OR_END_RE = /^\s*##\s*(?:JCAMP-DX|END)\s*=/im;
const LDR_LINE_RE = /^##([^=]+)=(.*)$/;
const AFFN_NUMBER_RE = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/g;

function stripJcampInlineComment(line: string): string {
  const commentIndex = line.indexOf('$$');
  return commentIndex >= 0 ? line.slice(0, commentIndex) : line;
}

function normalizeLdrKey(rawKey: string): string {
  return rawKey.replace(/[\s-]+/g, '').toUpperCase();
}

function parseJcampHeaderNumber(rawValue: string): number | undefined {
  const cleaned = stripJcampInlineComment(rawValue).trim();
  if (cleaned.length === 0) {
    return undefined;
  }
  const dotParsed = parseNumberToken(cleaned, '.');
  if (dotParsed !== null) {
    return dotParsed;
  }
  const commaParsed = parseNumberToken(cleaned, ',');
  return commaParsed !== null ? commaParsed : undefined;
}

function extractAffnNumbers(line: string): number[] {
  const withoutComment = stripJcampInlineComment(line);
  const matches = withoutComment.match(AFFN_NUMBER_RE);
  if (!matches) {
    return [];
  }
  const numbers: number[] = [];
  for (const token of matches) {
    const val = Number(token);
    if (Number.isFinite(val)) {
      numbers.push(val);
    }
  }
  return numbers;
}

function resolveDataFormat(
  key: string,
): 'XYDATA' | 'XYPOINTS' | 'PEAK TABLE' | null {
  if (key === 'XYDATA') return 'XYDATA';
  if (key === 'XYPOINTS') return 'XYPOINTS';
  if (key === 'PEAKTABLE') return 'PEAK TABLE';
  return null;
}

/**
 * Detecta se o conteúdo textual (e opcionalmente o nome do arquivo) corresponde ao padrão JCAMP-DX.
 */
export function isJcampContent(text: string, fileName?: string): boolean {
  if (JCAMP_BLOCK_DIRECTIVE_RE.test(text)) {
    return true;
  }
  if (JCAMP_TITLE_RE.test(text)) {
    if (JCAMP_DX_OR_END_RE.test(text)) {
      return true;
    }
    if (fileName && /\.(?:jdx|dx)$/i.test(fileName)) {
      return true;
    }
  }
  return false;
}

interface ParsedXyDataLine {
  lineNumber: number;
  rawX: number;
  yValues: number[];
}

function computeXyDataStep(
  metadata: JcampMetadata,
  parsedLines: readonly ParsedXyDataLine[],
  lineIndex: number,
): number {
  if (metadata.deltaX !== undefined && Number.isFinite(metadata.deltaX) && metadata.deltaX !== 0) {
    return metadata.deltaX;
  }
  if (
    metadata.firstX !== undefined &&
    metadata.lastX !== undefined &&
    metadata.nPoints !== undefined &&
    Number.isFinite(metadata.firstX) &&
    Number.isFinite(metadata.lastX) &&
    metadata.nPoints > 1
  ) {
    return (metadata.lastX - metadata.firstX) / (metadata.nPoints - 1);
  }
  const current = parsedLines[lineIndex];
  const next = parsedLines[lineIndex + 1];
  if (next && current.yValues.length > 0) {
    const delta =
      (next.rawX * metadata.xFactor - current.rawX * metadata.xFactor) /
      current.yValues.length;
    if (Number.isFinite(delta) && delta !== 0) {
      return delta;
    }
  }
  return 1;
}

/**
 * Realiza o parsing completo de um resultado já decodificado em formato JCAMP-DX
 * para `ParsedTable` e `JcampMetadata`.
 */
export function parseJcampFromDecoded(
  decoded: DecodeResult,
  fileName = 'arquivo_sem_nome',
): { table: ParsedTable; metadata: JcampMetadata } {
  const warnings: AnalysisWarning[] = [...decoded.warnings];
  const lines = normalizeLines(decoded.text);

  const metadata: JcampMetadata = {
    xFactor: 1,
    yFactor: 1,
    dataStartLineIndex: 0,
    rawHeaders: [],
  };

  let dataBlockStartIndex: number | null = null;
  let dataBlockEndIndex = lines.length;

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed.length === 0) {
      continue;
    }

    const ldrMatch = LDR_LINE_RE.exec(trimmed);
    if (ldrMatch) {
      const key = normalizeLdrKey(ldrMatch[1]);
      const rawValue = ldrMatch[2];
      const cleanValue = stripJcampInlineComment(rawValue).trim();

      if (dataBlockStartIndex !== null) {
        dataBlockEndIndex = i;
        break;
      }

      metadata.rawHeaders.push(trimmed);

      const blockFormat = resolveDataFormat(key);
      if (blockFormat) {
        metadata.dataFormat = blockFormat;
        dataBlockStartIndex = i + 1;
        metadata.dataStartLineIndex = i + 1;
        continue;
      }

      switch (key) {
        case 'TITLE':
          if (cleanValue.length > 0) metadata.title = cleanValue;
          break;
        case 'XUNITS':
          if (cleanValue.length > 0) metadata.xUnits = cleanValue;
          break;
        case 'YUNITS':
          if (cleanValue.length > 0) metadata.yUnits = cleanValue;
          break;
        case 'FIRSTX':
          metadata.firstX = parseJcampHeaderNumber(rawValue);
          break;
        case 'LASTX':
          metadata.lastX = parseJcampHeaderNumber(rawValue);
          break;
        case 'DELTAX':
          metadata.deltaX = parseJcampHeaderNumber(rawValue);
          break;
        case 'NPOINTS': {
          const n = parseJcampHeaderNumber(rawValue);
          if (n !== undefined) metadata.nPoints = Math.round(n);
          break;
        }
        case 'XFACTOR': {
          const xf = parseJcampHeaderNumber(rawValue);
          if (xf !== undefined) metadata.xFactor = xf;
          break;
        }
        case 'YFACTOR': {
          const yf = parseJcampHeaderNumber(rawValue);
          if (yf !== undefined) metadata.yFactor = yf;
          break;
        }
        default:
          break;
      }
    } else if (dataBlockStartIndex === null) {
      metadata.rawHeaders.push(trimmed);
    }
  }

  const xValues: number[] = [];
  const yValues: number[] = [];

  if (dataBlockStartIndex !== null) {
    if (metadata.dataFormat === 'XYDATA') {
      const parsedLines: ParsedXyDataLine[] = [];

      for (let i = dataBlockStartIndex; i < dataBlockEndIndex; i += 1) {
        const line = lines[i];
        const trimmed = line.trim();
        if (trimmed.length === 0 || trimmed.startsWith('$$')) {
          continue;
        }
        const nums = extractAffnNumbers(line);
        if (nums.length === 0) {
          continue;
        }
        if (nums.length < 2) {
          warnings.push({
            level: 'warning',
            code: 'MALFORMED_DATA_ROW_SKIPPED',
            message: `Linha ${i + 1} do bloco JCAMP-DX sem valores Y foi ignorada.`,
            lineNumber: i + 1,
            details: trimmed,
          });
          continue;
        }
        parsedLines.push({
          lineNumber: i + 1,
          rawX: nums[0],
          yValues: nums.slice(1),
        });
      }

      for (let idx = 0; idx < parsedLines.length; idx += 1) {
        const entry = parsedLines[idx];
        const step = computeXyDataStep(metadata, parsedLines, idx);
        const baseX = entry.rawX * metadata.xFactor;
        for (let k = 0; k < entry.yValues.length; k += 1) {
          const x = baseX + k * step;
          const y = entry.yValues[k] * metadata.yFactor;
          if (Number.isFinite(x) && Number.isFinite(y)) {
            xValues.push(x);
            yValues.push(y);
          }
        }
      }
    } else {
      for (let i = dataBlockStartIndex; i < dataBlockEndIndex; i += 1) {
        const line = lines[i];
        const trimmed = line.trim();
        if (trimmed.length === 0 || trimmed.startsWith('$$')) {
          continue;
        }
        const nums = extractAffnNumbers(line);
        if (nums.length === 0) {
          continue;
        }
        if (nums.length % 2 !== 0) {
          warnings.push({
            level: 'warning',
            code: 'MALFORMED_DATA_ROW_SKIPPED',
            message: `Linha ${i + 1} do bloco JCAMP-DX com número ímpar de coordenadas foi parcialmente ignorada.`,
            lineNumber: i + 1,
            details: trimmed,
          });
        }
        const pairCount = Math.floor(nums.length / 2);
        for (let j = 0; j < pairCount; j += 1) {
          const x = nums[2 * j] * metadata.xFactor;
          const y = nums[2 * j + 1] * metadata.yFactor;
          if (Number.isFinite(x) && Number.isFinite(y)) {
            xValues.push(x);
            yValues.push(y);
          }
        }
      }
    }
  }

  const rows: number[][] = [];
  for (let i = 0; i < xValues.length; i += 1) {
    rows.push([xValues[i], yValues[i]]);
  }

  if (rows.length === 0) {
    warnings.push({
      level: 'error',
      code: 'NO_NUMERIC_DATA',
      message:
        'Não foi possível extrair pares numéricos válidos do bloco de dados JCAMP-DX.',
    });
  }

  const xName = metadata.xUnits || 'X';
  const yName = metadata.yUnits || 'Y';

  const table: ParsedTable = {
    fileName,
    columns:
      rows.length > 0
        ? [
            {
              index: 0,
              name: xName,
              unit: metadata.xUnits || undefined,
              values: xValues,
            },
            {
              index: 1,
              name: yName,
              unit: metadata.yUnits || undefined,
              values: yValues,
            },
          ]
        : [],
    rows,
    rowCount: rows.length,
    headerMetadata: metadata.rawHeaders,
    detectedDelimiter: 'whitespace',
    detectedDecimalSeparator: '.',
    encoding: decoded.encoding,
    warnings,
  };

  return { table, metadata };
}

/**
 * Converte uma entrada bruta JCAMP-DX (`ArrayBuffer`, `Uint8Array` ou `string`) em `ParsedTable`.
 */
export function parseJcampData(
  input: RawInput,
  options?: { fileName?: string },
): ParsedTable {
  const decoded = decodeBuffer(input);
  return parseJcampFromDecoded(decoded, options?.fileName ?? 'arquivo_sem_nome').table;
}
