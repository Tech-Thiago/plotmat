import type { DecimalSeparator, DetectedDelimiter } from '../types/index.ts';

interface SplitField {
  value: string;
  quoted: boolean;
}

const PTBR_THOUSANDS_WITH_DECIMAL_RE =
  /^[+-]?[1-9]\d{0,2}(?:\.\d{3})+,\d*(?:[eE][+-]?\d+)?$/;
const PTBR_THOUSANDS_INT_RE = /^[+-]?[1-9]\d{0,2}(?:\.\d{3})+$/;
const PTBR_SIMPLE_RE = /^[+-]?(?:\d+(?:,\d*)?|,\d+)(?:[eE][+-]?\d+)?$/;

const EN_THOUSANDS_WITH_DECIMAL_RE =
  /^[+-]?[1-9]\d{0,2}(?:,\d{3})+\.\d*(?:[eE][+-]?\d+)?$/;
const EN_THOUSANDS_INT_RE = /^[+-]?[1-9]\d{0,2}(?:,\d{3})+$/;
const EN_SIMPLE_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

const QUOTED_SEGMENT_RE = /"((?:[^"]|"")*)"/g;

/**
 * Divide uma linha textual em campos utilizando o delimitador especificado,
 * respeitando aspas duplas (estilo RFC-4180) para delimitadores explícitos.
 */
export function splitLine(line: string, delimiter: DetectedDelimiter): string[] {
  if (delimiter === 'whitespace') {
    const trimmed = line.trim();
    return trimmed.length === 0 ? [] : trimmed.split(/\s+/);
  }

  const fields: SplitField[] = [];
  let current = '';
  let inQuotes = false;
  let wasQuoted = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];

    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === delimiter) {
      fields.push({ value: current.trim(), quoted: wasQuoted });
      current = '';
      wasQuoted = false;
      continue;
    }

    if (ch === '"' && current.trim() === '' && !wasQuoted) {
      current = '';
      inQuotes = true;
      wasQuoted = true;
      continue;
    }

    current += ch;
  }

  fields.push({ value: current.trim(), quoted: wasQuoted });

  // Muitos equipamentos (ex.: EMIC) terminam cada linha com delimitador sobrando.
  if (fields.length > 1) {
    const last = fields[fields.length - 1];
    if (!last.quoted && last.value === '') {
      fields.pop();
    }
  }

  return fields.map((field) => field.value);
}

/**
 * Verifica se a linha contém ao menos um campo entre aspas representando número com vírgula decimal.
 */
export function hasQuotedCommaDecimal(line: string): boolean {
  QUOTED_SEGMENT_RE.lastIndex = 0;
  let match: RegExpExecArray | null = QUOTED_SEGMENT_RE.exec(line);
  while (match !== null) {
    const inner = match[1].replace(/""/g, '"').trim();
    if (inner.includes(',') && parseNumberToken(inner, ',') !== null) {
      return true;
    }
    match = QUOTED_SEGMENT_RE.exec(line);
  }
  return false;
}

/**
 * Converte um token textual para número finito respeitando o separador decimal
 * e eventual separador de milhar inequívoco. Retorna `null` caso inválido.
 */
export function parseNumberToken(
  raw: string,
  decimalSeparator: DecimalSeparator,
): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }

  let normalized: string | null = null;

  if (decimalSeparator === ',') {
    if (PTBR_THOUSANDS_WITH_DECIMAL_RE.test(trimmed) || PTBR_THOUSANDS_INT_RE.test(trimmed)) {
      normalized = trimmed.replace(/\./g, '').replace(',', '.');
    } else if (PTBR_SIMPLE_RE.test(trimmed)) {
      normalized = trimmed.replace(',', '.');
    }
  } else {
    if (EN_THOUSANDS_WITH_DECIMAL_RE.test(trimmed) || EN_THOUSANDS_INT_RE.test(trimmed)) {
      normalized = trimmed.replace(/,/g, '');
    } else if (EN_SIMPLE_RE.test(trimmed)) {
      normalized = trimmed;
    }
  }

  if (normalized === null) {
    return null;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Indica se o token fornece evidência explícita do separador decimal informado
 * (ex.: contém `,` válido sob `','`, ou contém `.` válido sob `'.'`).
 */
export function isExplicitDecimalToken(
  raw: string,
  decimalSeparator: DecimalSeparator,
): boolean {
  const trimmed = raw.trim();
  if (decimalSeparator === ',') {
    return trimmed.includes(',') && parseNumberToken(trimmed, ',') !== null;
  }
  return trimmed.includes('.') && parseNumberToken(trimmed, '.') !== null;
}
