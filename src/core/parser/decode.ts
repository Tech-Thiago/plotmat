import type { AnalysisWarning } from '../types/index.ts';

/**
 * Entrada bruta aceita pelo decodificador do parser.
 */
export type RawInput = ArrayBuffer | Uint8Array | string;

/**
 * Resultado da decodificação de bytes ou texto com detecção de BOM e fallback de encoding.
 */
export interface DecodeResult {
  /** Texto decodificado com eventual BOM UTF-8 removido. */
  text: string;
  /** Codificação efetivamente aplicada na decodificação. */
  encoding: 'UTF-8' | 'windows-1252';
  /** Tamanho original da entrada em bytes. */
  byteLength: number;
  /** Indica se um BOM UTF-8 (`\uFEFF` / `EF BB BF`) foi encontrado e removido. */
  bomRemoved: boolean;
  /** Avisos gerados durante a decodificação (ex.: fallback para Windows-1252). */
  warnings: AnalysisWarning[];
}

function toUint8Array(input: ArrayBuffer | Uint8Array): Uint8Array {
  if (input instanceof Uint8Array) {
    return input;
  }
  return new Uint8Array(input);
}

function hasUtf8BomBytes(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf
  );
}

function stripLeadingBom(text: string): { cleanText: string; hadBomChar: boolean } {
  if (text.startsWith('\uFEFF')) {
    return { cleanText: text.slice(1), hadBomChar: true };
  }
  return { cleanText: text, hadBomChar: false };
}

/**
 * Decodifica um buffer binário (`ArrayBuffer` ou `Uint8Array`) ou `string` para texto.
 *
 * - Remove UTF-8 BOM (`\uFEFF`) caso presente.
 * - Tenta decodificar estritamente como UTF-8 (`fatal: true`).
 * - Em caso de bytes inválidos para UTF-8, realiza fallback automático para
 *   `windows-1252` e registra um aviso informativo.
 */
export function decodeBuffer(input: RawInput): DecodeResult {
  if (typeof input === 'string') {
    const byteLength = new TextEncoder().encode(input).byteLength;
    const { cleanText, hadBomChar } = stripLeadingBom(input);
    return {
      text: cleanText,
      encoding: 'UTF-8',
      byteLength,
      bomRemoved: hadBomChar,
      warnings: [],
    };
  }

  const bytes = toUint8Array(input);
  const bomBytes = hasUtf8BomBytes(bytes);

  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const { cleanText, hadBomChar } = stripLeadingBom(decoded);
    return {
      text: cleanText,
      encoding: 'UTF-8',
      byteLength: bytes.byteLength,
      bomRemoved: bomBytes || hadBomChar,
      warnings: [],
    };
  } catch {
    const decoded = new TextDecoder('windows-1252').decode(bytes);
    const { cleanText, hadBomChar } = stripLeadingBom(decoded);
    return {
      text: cleanText,
      encoding: 'windows-1252',
      byteLength: bytes.byteLength,
      bomRemoved: bomBytes || hadBomChar,
      warnings: [
        {
          level: 'info',
          code: 'ENCODING_FALLBACK_WIN1252',
          message:
            'Arquivo não está em UTF-8 válido; decodificado automaticamente como Windows-1252.',
        },
      ],
    };
  }
}

/**
 * Normaliza quebras de linha (`\r\n`, `\r`, `\n`) e divide em linhas,
 * preservando eventuais linhas vazias intermediárias e removendo apenas a quebra final de EOF.
 */
export function normalizeLines(text: string): string[] {
  if (text.length === 0) {
    return [];
  }
  const normalized = text.replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  if (lines.length > 1 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}
