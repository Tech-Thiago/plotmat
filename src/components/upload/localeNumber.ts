/**
 * Utilitários de parsing e formatação numérica amigáveis a pt-BR
 * (aceitando vírgula e ponto decimal em campos editáveis).
 */

const PTBR_THOUSANDS_RE =
  /^[+-]?[1-9]\d{0,2}(?:\.\d{3})+,\d*(?:[eE][+-]?\d+)?$/;
const EN_THOUSANDS_RE =
  /^[+-]?[1-9]\d{0,2}(?:,\d{3})+\.\d*(?:[eE][+-]?\d+)?$/;

/**
 * Converte texto digitado pelo usuário (com vírgula ou ponto decimal) em número finito.
 */
export function parseLocaleNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }

  let normalized: string;
  if (PTBR_THOUSANDS_RE.test(trimmed)) {
    normalized = trimmed.replace(/\./g, '').replace(',', '.');
  } else if (EN_THOUSANDS_RE.test(trimmed)) {
    normalized = trimmed.replace(/,/g, '');
  } else if (trimmed.includes(',') && !trimmed.includes('.')) {
    normalized = trimmed.replace(',', '.');
  } else {
    normalized = trimmed;
  }

  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(normalized)) {
    return null;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Formata um número com vírgula decimal sem separador de milhar para edição em inputs.
 */
export function formatDecimalPtBr(value: number, decimals: number): string {
  if (!Number.isFinite(value)) {
    return '';
  }
  const fixed = value.toFixed(decimals);
  return fixed.replace('.', ',');
}

/**
 * Formata um número no padrão pt-BR para exibição tabular em resultados e legendas.
 */
export function formatDisplayNumber(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) {
    return '—';
  }
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}
