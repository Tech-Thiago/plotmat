import * as XLSX from 'xlsx';
import type { AnalysisWarning } from '../types/index.ts';
import { decodeBuffer } from './decode.ts';
import { isJcampContent } from './jcamp.ts';

/**
 * Lista padrão de extensões científicas aceitas nos seletores de arquivo da interface.
 */
export const SCIENTIFIC_FILE_ACCEPT =
  '.csv,.txt,.tsv,.dat,.dpt,.asc,.xy,.sp,.jdx,.dx,.xlsx,.xls';

/**
 * Formato lógico detectado na leitura inicial de um arquivo de equipamento.
 */
export type DetectedFileFormat = 'text' | 'jcamp' | 'excel';

/**
 * Resultado padronizado da leitura universal de um arquivo científico.
 */
export interface ScientificFileReadResult {
  text: string;
  fileName: string;
  detectedFormat: DetectedFileFormat;
  detectedEncoding: string;
  fileSizeBytes: number;
  warnings: AnalysisWarning[];
}

const EXCEL_EXTENSION_RE = /\.xlsx?$/i;
const JCAMP_EXTENSION_RE = /\.j?dx$/i;

function toUint8Array(buffer: ArrayBuffer | Uint8Array): Uint8Array {
  return buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
}

function formatExcelCell(cell: unknown): string {
  if (cell === null || cell === undefined) {
    return '';
  }
  if (typeof cell === 'number') {
    return Number.isFinite(cell) ? String(cell) : '';
  }
  if (typeof cell === 'boolean') {
    return cell ? 'true' : 'false';
  }
  if (cell instanceof Date) {
    return Number.isNaN(cell.getTime()) ? '' : cell.toISOString();
  }
  return String(cell).replace(/[\r\n\t]+/g, ' ').trim();
}

function extractFirstNonEmptySheetAsTabText(bytes: Uint8Array): string {
  const workbook = XLSX.read(bytes, { type: 'array', cellDates: true });

  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet || !sheet['!ref']) {
      continue;
    }

    const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      raw: true,
      defval: '',
    });

    const formattedRows: string[] = [];
    let hasAnyNonEmptyCell = false;

    for (const row of matrix) {
      if (!Array.isArray(row) || row.length === 0) {
        formattedRows.push('');
        continue;
      }

      const cells = row.map(formatExcelCell);
      let lastNonEmpty = -1;
      for (let i = cells.length - 1; i >= 0; i -= 1) {
        if (cells[i].length > 0) {
          lastNonEmpty = i;
          break;
        }
      }

      if (lastNonEmpty < 0) {
        formattedRows.push('');
      } else {
        hasAnyNonEmptyCell = true;
        formattedRows.push(cells.slice(0, lastNonEmpty + 1).join('\t'));
      }
    }

    if (hasAnyNonEmptyCell) {
      return formattedRows.join('\n');
    }
  }

  return '';
}

/**
 * Helper puro (sem dependência de DOM) para decodificar bytes em texto,
 * detectando BOM (`UTF-16LE`, `UTF-16BE`, `UTF-8`) e fazendo fallback para `windows-1252`.
 */
export function decodeBufferToText(
  buffer: ArrayBuffer | Uint8Array,
): { text: string; detectedEncoding: string } {
  const decoded = decodeBuffer(buffer);
  return {
    text: decoded.text,
    detectedEncoding: decoded.encoding,
  };
}

/**
 * Versão pura e síncrona de `readScientificFile` a partir de `ArrayBuffer` ou `Uint8Array` + nome do arquivo.
 */
export function readScientificBuffer(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string,
): ScientificFileReadResult {
  const bytes = toUint8Array(buffer);

  if (EXCEL_EXTENSION_RE.test(fileName)) {
    const text = extractFirstNonEmptySheetAsTabText(bytes);
    const isLegacyXls = /\.xls$/i.test(fileName);
    return {
      text,
      fileName,
      detectedFormat: 'excel',
      detectedEncoding: isLegacyXls ? 'Excel (XLS)' : 'Excel (XLSX)',
      fileSizeBytes: bytes.byteLength,
      warnings: [],
    };
  }

  const decoded = decodeBuffer(bytes);
  const isJcamp =
    JCAMP_EXTENSION_RE.test(fileName) || isJcampContent(decoded.text, fileName);

  return {
    text: decoded.text,
    fileName,
    detectedFormat: isJcamp ? 'jcamp' : 'text',
    detectedEncoding: decoded.encoding,
    fileSizeBytes: bytes.byteLength,
    warnings: decoded.warnings,
  };
}

/**
 * Lê qualquer arquivo experimental suportado (`.csv`, `.txt`, `.tsv`, `.dat`, `.asc`,
 * `.xy`, `.sp`, `.jdx`, `.dx`, `.xlsx`, `.xls`) 100% no navegador e devolve texto normalizado.
 */
export async function readScientificFile(
  file: File,
): Promise<ScientificFileReadResult> {
  const buffer = await file.arrayBuffer();
  return readScientificBuffer(buffer, file.name);
}
