/**
 * Paleta científica de alto contraste e amigável para daltonismo (inspirada em Okabe–Ito),
 * otimizada para impressão e exportação em fundo branco.
 */
export const SCIENTIFIC_PALETTE: readonly string[] = [
  '#0f172a',
  '#0072B2',
  '#D55E00',
  '#009E73',
  '#CC79A7',
  '#E69F00',
  '#56B4E9',
  '#7C3AED',
];

/**
 * Retorna a cor correspondente ao índice da série com rotação segura pela paleta.
 */
export function getSeriesColor(index: number): string {
  const len = SCIENTIFIC_PALETTE.length;
  const safeIndex = ((index % len) + len) % len;
  return SCIENTIFIC_PALETTE[safeIndex];
}

/**
 * Alterna para a próxima cor da paleta científica a partir da cor atual.
 */
export function getNextSeriesColor(currentColor: string): string {
  const idx = SCIENTIFIC_PALETTE.indexOf(currentColor);
  if (idx === -1) {
    return SCIENTIFIC_PALETTE[0];
  }
  return SCIENTIFIC_PALETTE[(idx + 1) % SCIENTIFIC_PALETTE.length];
}
