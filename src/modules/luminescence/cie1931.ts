import type { Cie1931Result } from './schema.ts';

/**
 * Aproximação analítica por Gaussianas por partes de Wyman, Sloan & Shirley (2013)
 * para as funções de correspondência de cor CIE 1931 2°: x̄(λ), ȳ(λ), z̄(λ).
 *
 * Referência: WYMAN, C.; SLOAN, P.-P.; SHIRLEY, P. Simple Analytic Approximations
 * to the CIE XYZ Color Matching Functions. Journal of Computer Graphics Techniques,
 * v. 2, n. 2, p. 1–11, 2013.
 */
export function cie1931ColorMatchingFunctions(wavelengthNm: number): {
  xBar: number;
  yBar: number;
  zBar: number;
} {
  if (wavelengthNm < 380 || wavelengthNm > 780) {
    return { xBar: 0, yBar: 0, zBar: 0 };
  }

  const t1 = (wavelengthNm - 442.0) * (wavelengthNm < 442.0 ? 0.0624 : 0.0374);
  const t2 = (wavelengthNm - 599.8) * (wavelengthNm < 599.8 ? 0.0264 : 0.0323);
  const t3 = (wavelengthNm - 501.1) * (wavelengthNm < 501.1 ? 0.049 : 0.0382);
  const xBar =
    0.362 * Math.exp(-0.5 * t1 * t1) +
    1.056 * Math.exp(-0.5 * t2 * t2) -
    0.065 * Math.exp(-0.5 * t3 * t3);

  const u1 = (wavelengthNm - 568.8) * (wavelengthNm < 568.8 ? 0.0213 : 0.0247);
  const u2 = (wavelengthNm - 530.9) * (wavelengthNm < 530.9 ? 0.0613 : 0.0322);
  const yBar =
    0.821 * Math.exp(-0.5 * u1 * u1) + 0.286 * Math.exp(-0.5 * u2 * u2);

  const v1 = (wavelengthNm - 437.0) * (wavelengthNm < 437.0 ? 0.0845 : 0.0278);
  const v2 = (wavelengthNm - 459.0) * (wavelengthNm < 459.0 ? 0.0385 : 0.0725);
  const zBar =
    1.217 * Math.exp(-0.5 * v1 * v1) + 0.681 * Math.exp(-0.5 * v2 * v2);

  return {
    xBar: Math.max(0, xBar),
    yBar: Math.max(0, yBar),
    zBar: Math.max(0, zBar),
  };
}

/**
 * Calcula a distância Δuv em CIE 1960 UCS entre (x, y) e o locus Planckiano
 * para uma temperatura T (K) usando a aproximação racional de Krystek (1985).
 */
function computePlanckianDuv(x: number, y: number, tempK: number): number {
  const denom = -2 * x + 12 * y + 3;
  if (Math.abs(denom) < 1e-9) return Infinity;
  const u = (4 * x) / denom;
  const v = (6 * y) / denom;

  const t = tempK;
  const t2 = t * t;
  const u0 =
    (0.860117757 + 1.54118254e-4 * t + 1.28641212e-7 * t2) /
    (1 + 8.42420235e-4 * t + 7.08145163e-7 * t2);
  const v0 =
    (0.317398726 + 4.22806245e-5 * t + 4.20481691e-8 * t2) /
    (1 - 2.89741816e-5 * t + 1.61456053e-7 * t2);

  return Math.hypot(u - u0, v - v0);
}

/**
 * Converte coordenadas CIE 1931 (x, y) em Temperatura de Cor Correlacionada (CCT em K)
 * pela equação cúbica explícita de McCamy (1992), retornando `null` quando a emissão
 * é saturada/monocromática ou está distante do locus Planckiano (Δuv > 0,05 ou pureza > 65%).
 *
 * `n = (x - 0.3320) / (0.1858 - y)`
 * `CCT = 449 n^3 + 3525 n^2 + 6823.3 n + 5520.33`
 */
export function computeMcCamyCctK(
  x: number,
  y: number,
  colorPurityPct?: number,
): number | null {
  if (colorPurityPct !== undefined && colorPurityPct > 65) {
    return null;
  }
  const denom = 0.1858 - y;
  if (Math.abs(denom) < 1e-6) return null;
  const n = (x - 0.332) / denom;
  const cct = 449 * n * n * n + 3525 * n * n + 6823.3 * n + 5520.33;
  if (!Number.isFinite(cct) || cct < 1500 || cct > 25000) {
    return null;
  }
  const duv = computePlanckianDuv(x, y, cct);
  if (!Number.isFinite(duv) || duv > 0.05) {
    return null;
  }
  return cct;
}

/**
 * Converte triestímulo CIE XYZ normalizado para cor sRGB hexadecimal `#rrggbb`
 * (matriz sRGB D65 com compressão gama padrão).
 */
export function cieXyToHexSrgb(x: number, y: number): string {
  const safeY = Math.max(1e-6, y);
  const Y = 1.0;
  const X = (x / safeY) * Y;
  const Z = ((1 - x - y) / safeY) * Y;

  let r = 3.2406 * X - 1.5372 * Y - 0.4986 * Z;
  let g = -0.9689 * X + 1.8758 * Y + 0.0415 * Z;
  let b = 0.0557 * X - 0.204 * Y + 1.057 * Z;

  r = Math.max(0, r);
  g = Math.max(0, g);
  b = Math.max(0, b);
  const maxRgb = Math.max(r, g, b, 1e-9);
  r /= maxRgb;
  g /= maxRgb;
  b /= maxRgb;

  const gamma = (c: number) =>
    c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055;

  const toHex = (c: number) =>
    Math.max(0, Math.min(255, Math.round(gamma(c) * 255)))
      .toString(16)
      .padStart(2, '0');

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/**
 * Classifica de forma qualitativa a região cromática CIE 1931 (x, y).
 */
function classifyColorRegion(x: number, y: number): string {
  const distWhite = Math.hypot(x - 0.3333, y - 0.3333);
  if (distWhite < 0.08) return 'Branco / Quase acromático';
  if (x < 0.22 && y < 0.22) return 'Azul / Violeta';
  if (x < 0.24 && y >= 0.22 && y < 0.48) return 'Ciano / Azul-esverdeado';
  if (x < 0.36 && y >= 0.48) return 'Verde';
  if (x >= 0.36 && x < 0.5 && y >= 0.44) return 'Amarelo-esverdeado / Amarelo';
  if (x >= 0.5 && y >= 0.34) return 'Laranja / Âmbar';
  if (x >= 0.5 && y < 0.34) return 'Vermelho';
  if (x >= 0.22 && x < 0.5 && y < 0.26) return 'Magenta / Púrpura';
  return 'Visível intermediário';
}

/**
 * Gera os pontos do locus espectral CIE 1931 (380–700 nm) para desenho do mini diagrama.
 */
export function getCie1931SpectralLocus(stepNm = 5): Array<{
  wavelengthNm: number;
  x: number;
  y: number;
}> {
  const pts: Array<{ wavelengthNm: number; x: number; y: number }> = [];
  for (let wl = 380; wl <= 700; wl += stepNm) {
    const { xBar, yBar, zBar } = cie1931ColorMatchingFunctions(wl);
    const sum = xBar + yBar + zBar;
    if (sum > 1e-9) {
      pts.push({ wavelengthNm: wl, x: xBar / sum, y: yBar / sum });
    }
  }
  return pts;
}

/**
 * Estima a pureza de excitação (%) a partir da distância ao ponto branco equienérgetico
 * E = (1/3, 1/3) comparada à distância até a borda do locus espectral na mesma direção.
 */
function estimateColorPurityPct(x: number, y: number): number {
  const wx = 1 / 3;
  const wy = 1 / 3;
  const dx = x - wx;
  const dy = y - wy;
  const distPoint = Math.hypot(dx, dy);
  if (distPoint < 1e-6) return 0;

  const locus = getCie1931SpectralLocus(5);
  // Fecha o polígono (linha dos púrpuras entre 700 nm e 380 nm)
  let maxT = 0;
  for (let i = 0; i < locus.length; i += 1) {
    const p1 = locus[i];
    const p2 = locus[(i + 1) % locus.length];
    // Interseção do raio W + t*(dx, dy) com segmento p1 -> p2
    const sx = p2.x - p1.x;
    const sy = p2.y - p1.y;
    const denom = dx * sy - dy * sx;
    if (Math.abs(denom) < 1e-12) continue;
    const t = ((p1.x - wx) * sy - (p1.y - wy) * sx) / denom;
    const u = ((p1.x - wx) * dy - (p1.y - wy) * dx) / denom;
    if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6) {
      if (t > maxT) maxT = t;
    }
  }

  if (maxT <= 1e-6) {
    return Math.min(100, Math.round((distPoint / 0.45) * 1000) / 10);
  }
  // Como t = distBoundary / distPoint, pureza = 1 / t
  const purity = Math.max(0, Math.min(1, 1 / maxT));
  return Math.round(purity * 1000) / 10;
}

/**
 * Calcula as coordenadas cromáticas CIE 1931 (x, y), CCT de McCamy (K),
 * pureza de cor estimada e cor sRGB hexadecimal a partir de um espectro de emissão
 * que tenha interseção válida com a janela visível (380–780 nm).
 */
export function computeCie1931FromSpectrum(
  wavelengthNm: readonly number[],
  intensity: readonly number[],
): Cie1931Result | null {
  const n = Math.min(wavelengthNm.length, intensity.length);
  if (n < 2) return null;

  const visWls: number[] = [];
  const visInt: number[] = [];
  for (let i = 0; i < n; i += 1) {
    const wl = wavelengthNm[i];
    const val = Math.max(0, intensity[i]);
    if (wl >= 380 && wl <= 780 && Number.isFinite(wl) && Number.isFinite(val)) {
      visWls.push(wl);
      visInt.push(val);
    }
  }

  if (visWls.length < 2) return null;

  let X = 0;
  let Y = 0;
  let Z = 0;
  for (let i = 1; i < visWls.length; i += 1) {
    const dLambda = visWls[i] - visWls[i - 1];
    if (dLambda <= 0) continue;
    const cmf0 = cie1931ColorMatchingFunctions(visWls[i - 1]);
    const cmf1 = cie1931ColorMatchingFunctions(visWls[i]);
    const i0 = visInt[i - 1];
    const i1 = visInt[i];
    X += 0.5 * (i0 * cmf0.xBar + i1 * cmf1.xBar) * dLambda;
    Y += 0.5 * (i0 * cmf0.yBar + i1 * cmf1.yBar) * dLambda;
    Z += 0.5 * (i0 * cmf0.zBar + i1 * cmf1.zBar) * dLambda;
  }

  const sum = X + Y + Z;
  if (!Number.isFinite(sum) || sum <= 1e-12) return null;

  const x = X / sum;
  const y = Y / sum;
  const z = Z / sum;
  const colorPurityPct = estimateColorPurityPct(x, y);

  return {
    X,
    Y,
    Z,
    x,
    y,
    z,
    cctK: computeMcCamyCctK(x, y, colorPurityPct),
    colorPurityPct,
    hexColor: cieXyToHexSrgb(x, y),
    colorRegionLabel: classifyColorRegion(x, y),
    integratedRangeNm: [visWls[0], visWls[visWls.length - 1]],
  };
}
