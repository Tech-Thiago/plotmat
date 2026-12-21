import { trapezoidalIntegral } from '../../core/math/integration.ts';
import { savitzkyGolay } from '../../core/math/savitzkyGolay.ts';
import type { AnalysisWarning } from '../../core/types/index.ts';
import { suggestRamanAssignments } from './assignments.ts';
import { fitRamanDeconvolution } from './deconvolution.ts';
import {
  defaultRamanParams,
  type RamanCarbonMetrics,
  type RamanDeconvolutionComponentResult,
  type RamanDeconvolutionResult,
  type RamanInput,
  type RamanParams,
  type RamanPeak,
  type RamanPeakRatioResult,
  type RamanResult,
  type ResolvedRamanParams,
} from './schema.ts';

function resolveRamanParams(params?: RamanParams): ResolvedRamanParams {
  const shiftRange =
    params?.shiftRange &&
    Number.isFinite(params.shiftRange[0]) &&
    Number.isFinite(params.shiftRange[1])
      ? ([
          Math.min(params.shiftRange[0], params.shiftRange[1]),
          Math.max(params.shiftRange[0], params.shiftRange[1]),
        ] as [number, number])
      : null;

  const laserWavelengthNm =
    params?.laserWavelengthNm === null
      ? null
      : params?.laserWavelengthNm !== undefined &&
          Number.isFinite(params.laserWavelengthNm) &&
          params.laserWavelengthNm > 0
        ? params.laserWavelengthNm
        : defaultRamanParams.laserWavelengthNm;

  const rawWin =
    params?.smoothing?.windowSize ?? defaultRamanParams.smoothing.windowSize;
  const winOdd = Math.max(
    3,
    Math.round(rawWin) % 2 === 0 ? Math.round(rawWin) + 1 : Math.round(rawWin),
  );
  const rawPoly =
    params?.smoothing?.polyOrder ?? defaultRamanParams.smoothing.polyOrder;
  const sgPoly = Math.max(1, Math.min(winOdd - 1, Math.round(rawPoly)));

  const baselinePolyOrder = Math.max(
    1,
    Math.min(
      6,
      Math.round(
        params?.baselinePolyOrder ?? defaultRamanParams.baselinePolyOrder,
      ),
    ),
  );
  const baselineAnchorCount = Math.max(
    baselinePolyOrder + 2,
    Math.min(
      40,
      Math.round(
        params?.baselineAnchorCount ?? defaultRamanParams.baselineAnchorCount,
      ),
    ),
  );

  const aslsLambdaExp = Math.max(
    2,
    Math.min(9, params?.aslsLambdaExp ?? defaultRamanParams.aslsLambdaExp),
  );
  const aslsP = Math.max(
    0.0001,
    Math.min(0.25, params?.aslsP ?? defaultRamanParams.aslsP),
  );
  const aslsIterations = Math.max(
    3,
    Math.min(
      30,
      Math.round(params?.aslsIterations ?? defaultRamanParams.aslsIterations),
    ),
  );

  const shiftOffsetCm1 =
    params?.shiftOffsetCm1 !== undefined && Number.isFinite(params.shiftOffsetCm1)
      ? params.shiftOffsetCm1
      : defaultRamanParams.shiftOffsetCm1;

  const referencePeakTargetCm1 =
    params?.referencePeakTargetCm1 !== undefined &&
    Number.isFinite(params.referencePeakTargetCm1)
      ? params.referencePeakTargetCm1
      : defaultRamanParams.referencePeakTargetCm1;
  const referencePeakToleranceCm1 = Math.max(
    1,
    params?.referencePeakToleranceCm1 !== undefined &&
      Number.isFinite(params.referencePeakToleranceCm1)
      ? params.referencePeakToleranceCm1
      : defaultRamanParams.referencePeakToleranceCm1,
  );

  const rawDeconv = params?.deconvolution;
  const rawFitMin =
    rawDeconv?.fitMinCm1 !== undefined && Number.isFinite(rawDeconv.fitMinCm1)
      ? rawDeconv.fitMinCm1
      : defaultRamanParams.deconvolution.fitMinCm1;
  const rawFitMax =
    rawDeconv?.fitMaxCm1 !== undefined && Number.isFinite(rawDeconv.fitMaxCm1)
      ? rawDeconv.fitMaxCm1
      : defaultRamanParams.deconvolution.fitMaxCm1;

  return {
    shiftRange,
    shiftOffsetCm1,
    laserWavelengthNm,
    despiking: {
      enabled:
        params?.despiking?.enabled ?? defaultRamanParams.despiking.enabled,
      zThreshold: Math.max(
        2,
        Math.min(
          50,
          params?.despiking?.zThreshold ??
            defaultRamanParams.despiking.zThreshold,
        ),
      ),
    },
    smoothing: {
      enabled: params?.smoothing?.enabled ?? defaultRamanParams.smoothing.enabled,
      windowSize: winOdd,
      polyOrder: sgPoly,
    },
    baselineMethod: params?.baselineMethod ?? defaultRamanParams.baselineMethod,
    baselinePolyOrder,
    baselineAnchorCount,
    aslsLambdaExp,
    aslsP,
    aslsIterations,
    clampNegativeAfterBaseline:
      params?.clampNegativeAfterBaseline ??
      defaultRamanParams.clampNegativeAfterBaseline,
    normalization: params?.normalization ?? defaultRamanParams.normalization,
    referencePeakTargetCm1,
    referencePeakToleranceCm1,
    minProminencePct: Math.max(
      0.1,
      Math.min(
        95,
        params?.minProminencePct ?? defaultRamanParams.minProminencePct,
      ),
    ),
    minPeakDistanceCm1: Math.max(
      1,
      params?.minPeakDistanceCm1 ?? defaultRamanParams.minPeakDistanceCm1,
    ),
    minFwhmCm1: Math.max(
      0,
      params?.minFwhmCm1 ?? defaultRamanParams.minFwhmCm1,
    ),
    maxFwhmCm1: Math.max(
      0,
      params?.maxFwhmCm1 ?? defaultRamanParams.maxFwhmCm1,
    ),
    maxPeaks: Math.max(
      1,
      Math.min(100, Math.round(params?.maxPeaks ?? defaultRamanParams.maxPeaks)),
    ),
    peakRatio: {
      enabled: params?.peakRatio?.enabled ?? defaultRamanParams.peakRatio.enabled,
      peak1TargetCm1:
        params?.peakRatio?.peak1TargetCm1 ??
        defaultRamanParams.peakRatio.peak1TargetCm1,
      peak2TargetCm1:
        params?.peakRatio?.peak2TargetCm1 ??
        defaultRamanParams.peakRatio.peak2TargetCm1,
      toleranceCm1: Math.max(
        5,
        params?.peakRatio?.toleranceCm1 ??
          defaultRamanParams.peakRatio.toleranceCm1,
      ),
      peak1Label:
        params?.peakRatio?.peak1Label ?? defaultRamanParams.peakRatio.peak1Label,
      peak2Label:
        params?.peakRatio?.peak2Label ?? defaultRamanParams.peakRatio.peak2Label,
    },
    deconvolution: {
      enabled: rawDeconv?.enabled ?? defaultRamanParams.deconvolution.enabled,
      fitMinCm1: Math.min(rawFitMin, rawFitMax),
      fitMaxCm1: Math.max(rawFitMin, rawFitMax),
      defaultProfile:
        rawDeconv?.defaultProfile ??
        defaultRamanParams.deconvolution.defaultProfile,
      localBaseline:
        rawDeconv?.localBaseline ??
        defaultRamanParams.deconvolution.localBaseline,
      maxIterations: Math.max(
        10,
        Math.min(
          300,
          Math.round(
            rawDeconv?.maxIterations ??
              defaultRamanParams.deconvolution.maxIterations,
          ),
        ),
      ),
      peaks: rawDeconv?.peaks ? rawDeconv.peaks.map((p) => ({ ...p })) : [],
      useForPeakRatio:
        rawDeconv?.useForPeakRatio ??
        defaultRamanParams.deconvolution.useForPeakRatio,
    },
  };
}

/**
 * Resolve o sistema linear Ax = b por eliminação de Gauss com pivoteamento parcial.
 */
function solveLinearSystem(matrixA: number[][], rhsB: number[]): number[] {
  const n = matrixA.length;
  const aug = matrixA.map((row, idx) => [...row, rhsB[idx]]);

  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col][col]);
    for (let row = col + 1; row < n; row += 1) {
      const cand = Math.abs(aug[row][col]);
      if (cand > maxAbs) {
        maxAbs = cand;
        pivotRow = row;
      }
    }

    if (maxAbs < 1e-14) {
      aug[col][col] = 1e-12;
    } else if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }

    const pivot = aug[col][col];
    for (let j = col; j <= n; j += 1) {
      aug[col][j] /= pivot;
    }

    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = aug[row][col];
      if (factor === 0) continue;
      for (let j = col; j <= n; j += 1) {
        aug[row][j] -= factor * aug[col][j];
      }
    }
  }

  return aug.map((row) => row[n]);
}

function fitPolynomial(
  xs: readonly number[],
  ys: readonly number[],
  degree: number,
  xMid: number,
  xHalfSpan: number,
): number[] {
  const deg = Math.max(0, Math.min(degree, xs.length - 1));
  const cols = deg + 1;
  const gram: number[][] = Array.from({ length: cols }, () =>
    new Array<number>(cols).fill(0),
  );
  const rhs = new Array<number>(cols).fill(0);

  for (let i = 0; i < xs.length; i += 1) {
    const u = xHalfSpan > 1e-12 ? (xs[i] - xMid) / xHalfSpan : 0;
    const powers = new Array<number>(cols);
    let p = 1;
    for (let k = 0; k < cols; k += 1) {
      powers[k] = p;
      p *= u;
    }
    for (let r = 0; r < cols; r += 1) {
      rhs[r] += powers[r] * ys[i];
      for (let c = 0; c < cols; c += 1) {
        gram[r][c] += powers[r] * powers[c];
      }
    }
  }

  for (let r = 0; r < cols; r += 1) {
    gram[r][r] += 1e-12;
  }

  return solveLinearSystem(gram, rhs);
}

function evalPolynomial(
  coeffs: readonly number[],
  x: number,
  xMid: number,
  xHalfSpan: number,
): number {
  const u = xHalfSpan > 1e-12 ? (x - xMid) / xHalfSpan : 0;
  let acc = 0;
  let p = 1;
  for (let k = 0; k < coeffs.length; k += 1) {
    acc += coeffs[k] * p;
    p *= u;
  }
  return acc;
}

function computeMedian(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1
    ? sorted[mid]
    : 0.5 * (sorted[mid - 1] + sorted[mid]);
}

/**
 * Removedor de raios cósmicos (despiking) pelo método de Whitaker & Hayes (2018):
 * calcula o Z-score modificado sobre a primeira diferença do espectro usando mediana
 * e MAD, identifica spikes estreitos (1 a 3 pontos consecutivos) preservando picos
 * reais estreitos (ex.: Si 520,5 cm⁻¹) e substitui os pontos afetados por interpolação
 * linear entre os vizinhos limpos.
 */
export function removeRamanCosmicRays(
  shiftCm1: readonly number[],
  intensity: readonly number[],
  zThreshold = 7,
): { intensity: number[]; despikedCount: number; spikeIndices: number[] } {
  const n = intensity.length;
  if (n < 5) {
    return { intensity: [...intensity], despikedCount: 0, spikeIndices: [] };
  }

  const diff = new Array<number>(n - 1);
  for (let i = 0; i < n - 1; i += 1) {
    diff[i] = intensity[i + 1] - intensity[i];
  }

  const med = computeMedian(diff);
  const absDevs = diff.map((d) => Math.abs(d - med));
  const mad = computeMedian(absDevs);

  if (mad <= 1e-12) {
    return { intensity: [...intensity], despikedCount: 0, spikeIndices: [] };
  }

  const z = diff.map((d) => (0.6745 * (d - med)) / mad);
  const out = [...intensity];
  const spikeIndices: number[] = [];
  let despikedCount = 0;

  // Agrupa trechos onde |z| > zThreshold (permitindo gap de 1 índice para topo plano de 2 pontos)
  let i = 0;
  while (i < n - 1) {
    if (Math.abs(z[i]) <= zThreshold) {
      i += 1;
      continue;
    }

    const runFirst = i;
    let runLast = i;
    let j = i + 1;
    while (j < n - 1) {
      if (Math.abs(z[j]) > zThreshold) {
        runLast = j;
        j += 1;
      } else if (
        j + 1 < n - 1 &&
        Math.abs(z[j + 1]) > zThreshold &&
        j - runFirst <= 3
      ) {
        // Permite 1 ponto interno com derivada pequena em spike plano de 2-3 pontos
        runLast = j + 1;
        j += 2;
      } else {
        break;
      }
    }

    const spikeStart = runFirst + 1;
    const spikeEnd = runLast;
    const width = spikeEnd - spikeStart + 1;

    // Caso 1: spike interno de 1 a 3 pontos com salto de ida e volta (sinais opostos)
    if (
      width >= 1 &&
      width <= 3 &&
      spikeStart > 0 &&
      spikeEnd < n - 1 &&
      z[runFirst] * z[runLast] < 0
    ) {
      const leftIdx = spikeStart - 1;
      const rightIdx = spikeEnd + 1;
      const xL = shiftCm1[leftIdx];
      const xR = shiftCm1[rightIdx];
      const yL = out[leftIdx];
      const yR = out[rightIdx];
      const dx = xR - xL;

      for (let k = spikeStart; k <= spikeEnd; k += 1) {
        const t =
          Math.abs(dx) > 1e-12
            ? (shiftCm1[k] - xL) / dx
            : (k - leftIdx) / (rightIdx - leftIdx);
        out[k] = yL + t * (yR - yL);
        spikeIndices.push(k);
      }
      despikedCount += 1;
    } else if (runFirst === 0 && runLast === 0) {
      // Caso 2: spike isolado no primeiro ponto do espectro
      out[0] = out[1];
      spikeIndices.push(0);
      despikedCount += 1;
    } else if (runFirst === n - 2 && runLast === n - 2) {
      // Caso 3: spike isolado no último ponto do espectro
      out[n - 1] = out[n - 2];
      spikeIndices.push(n - 1);
      despikedCount += 1;
    }

    i = runLast + 1;
  }

  return { intensity: out, despikedCount, spikeIndices };
}

/**
 * Calcula a linha de base linear conectando os extremos do espectro.
 */
export function computeRamanLinearBaseline(
  shiftCm1: readonly number[],
  intensity: readonly number[],
): number[] {
  const n = shiftCm1.length;
  if (n === 0) return [];
  if (n === 1) return [intensity[0]];

  const x0 = shiftCm1[0];
  const x1 = shiftCm1[n - 1];
  const y0 = intensity[0];
  const y1 = intensity[n - 1];
  const dx = x1 - x0;

  if (Math.abs(dx) < 1e-12) {
    return new Array<number>(n).fill(0.5 * (y0 + y1));
  }

  const slope = (y1 - y0) / dx;
  return shiftCm1.map((x) => y0 + slope * (x - x0));
}

/**
 * Calcula a linha de base polinomial iterativa baseada em pontos âncora da envoltória
 * inferior (remoção de fundo de fluorescência em espectros Raman).
 */
export function computeRamanPolyAnchorBaseline(
  shiftCm1: readonly number[],
  intensity: readonly number[],
  polyOrder = 3,
  anchorCount = 12,
): { baseline: number[]; anchorPoints: Array<[number, number]> } {
  const n = shiftCm1.length;
  if (n === 0) return { baseline: [], anchorPoints: [] };
  if (n < 3) {
    return {
      baseline: computeRamanLinearBaseline(shiftCm1, intensity),
      anchorPoints: shiftCm1.map((x, idx) => [x, intensity[idx]]),
    };
  }

  const xMin = shiftCm1[0];
  const xMax = shiftCm1[n - 1];
  const xMid = 0.5 * (xMin + xMax);
  const xHalfSpan = Math.max(1e-6, 0.5 * (xMax - xMin));

  const deg = Math.max(1, Math.min(polyOrder, n - 1));
  const segCount = Math.max(deg + 2, Math.min(anchorCount, n));

  let workY = [...intensity];
  let coeffs: number[] = [0];
  let anchors: Array<[number, number]> = [];

  const maxIterations = 14;
  for (let iter = 0; iter < maxIterations; iter += 1) {
    const anchorX: number[] = [];
    const anchorY: number[] = [];
    anchors = [];

    for (let s = 0; s < segCount; s += 1) {
      const iStart = Math.floor((s * n) / segCount);
      const iEnd = Math.max(iStart + 1, Math.floor(((s + 1) * n) / segCount));
      let minIdx = iStart;
      let minVal = workY[iStart];
      for (let i = iStart + 1; i < iEnd; i += 1) {
        if (workY[i] < minVal) {
          minVal = workY[i];
          minIdx = i;
        }
      }
      anchorX.push(shiftCm1[minIdx]);
      anchorY.push(minVal);
      anchors.push([shiftCm1[minIdx], minVal]);
    }

    coeffs = fitPolynomial(anchorX, anchorY, deg, xMid, xHalfSpan);

    let maxDiff = 0;
    const nextWorkY = new Array<number>(n);
    for (let i = 0; i < n; i += 1) {
      const fitted = evalPolynomial(coeffs, shiftCm1[i], xMid, xHalfSpan);
      const clipped = Math.min(workY[i], fitted);
      const diff = Math.abs(workY[i] - clipped);
      if (diff > maxDiff) maxDiff = diff;
      nextWorkY[i] = clipped;
    }

    workY = nextWorkY;
    if (maxDiff < 1e-6) {
      break;
    }
  }

  const baseline = shiftCm1.map((x) => evalPolynomial(coeffs, x, xMid, xHalfSpan));
  return { baseline, anchorPoints: anchors };
}

/**
 * Resolve o sistema simétrico pentadiagonal positivo-definido `A z = b`
 * via fatoração de Cholesky em banda (`O(n)` em tempo e memória).
 */
function solvePentadiagonalSPD(
  a0: Float64Array,
  a1: Float64Array,
  a2: Float64Array,
  b: Float64Array,
): Float64Array {
  const n = a0.length;
  const l0 = new Float64Array(n);
  const l1 = new Float64Array(Math.max(0, n - 1));
  const l2 = new Float64Array(Math.max(0, n - 2));

  for (let i = 0; i < n; i += 1) {
    let diag = a0[i];
    if (i >= 1) diag -= l1[i - 1] * l1[i - 1];
    if (i >= 2) diag -= l2[i - 2] * l2[i - 2];
    const root = Math.sqrt(Math.max(diag, 1e-18));
    l0[i] = root;

    if (i + 1 < n) {
      let val1 = a1[i];
      if (i >= 1) val1 -= l1[i - 1] * l2[i - 1];
      l1[i] = val1 / root;
    }
    if (i + 2 < n) {
      l2[i] = a2[i] / root;
    }
  }

  // Substituição direta: L u = b
  const u = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    let rhs = b[i];
    if (i >= 1) rhs -= l1[i - 1] * u[i - 1];
    if (i >= 2) rhs -= l2[i - 2] * u[i - 2];
    u[i] = rhs / l0[i];
  }

  // Substituição reversa: L^T z = u
  const z = new Float64Array(n);
  for (let i = n - 1; i >= 0; i -= 1) {
    let rhs = u[i];
    if (i + 1 < n) rhs -= l1[i] * z[i + 1];
    if (i + 2 < n) rhs -= l2[i] * z[i + 2];
    z[i] = rhs / l0[i];
  }

  return z;
}

/**
 * Calcula a linha de base pelo método AsLS (Asymmetric Least Squares — Eilers & Boelens, 2005)
 * em TypeScript puro, resolvendo `(W + λ D^T D) z = W y` via Cholesky pentadiagonal `O(n)`.
 *
 * @param intensity Vetor de intensidade Raman (suavizada ou bruta).
 * @param lambda Parâmetro de suavidade `λ` (tipicamente `10^4` a `10^7`).
 * @param p Parâmetro de assimetria `p ∈ (0, 1)` (tipicamente `0.001` a `0.05`).
 * @param iterations Número de iterações de reponderação assimétrica (padrão: 10).
 */
export function computeRamanAslsBaseline(
  intensity: readonly number[],
  lambda = 1e5,
  p = 0.01,
  iterations = 10,
): number[] {
  const n = intensity.length;
  if (n === 0) return [];
  if (n < 3) return [...intensity];

  const safeLambda = Math.max(1, lambda);
  const safeP = Math.max(1e-4, Math.min(0.49, p));
  const safeIter = Math.max(1, Math.min(30, Math.round(iterations)));

  // Pré-calcula a matriz pentadiagonal simétrica λ * D^T D para a 2ª diferença D
  const base0 = new Float64Array(n);
  const base1 = new Float64Array(n - 1);
  const base2 = new Float64Array(n - 2);

  for (let k = 0; k < n - 2; k += 1) {
    base0[k] += safeLambda;
    base0[k + 1] += 4 * safeLambda;
    base0[k + 2] += safeLambda;

    base1[k] += -2 * safeLambda;
    base1[k + 1] += -2 * safeLambda;

    base2[k] += safeLambda;
  }

  const w = new Float64Array(n).fill(1);
  const a0 = new Float64Array(n);
  const b = new Float64Array(n);
  let z: Float64Array<ArrayBufferLike> = new Float64Array(n);

  for (let iter = 0; iter < safeIter; iter += 1) {
    for (let i = 0; i < n; i += 1) {
      a0[i] = base0[i] + w[i];
      b[i] = w[i] * intensity[i];
    }

    z = solvePentadiagonalSPD(a0, base1, base2, b);

    for (let i = 0; i < n; i += 1) {
      w[i] = intensity[i] > z[i] ? safeP : 1 - safeP;
    }
  }

  return Array.from(z);
}

/**
 * Calcula a energia de excitação do laser `E_L (eV) = 1239,841984 / lambda_nm` (CODATA 2018).
 */
export function computeLaserEnergyEv(
  laserWavelengthNm: number | null | undefined,
): number | null {
  if (
    laserWavelengthNm === null ||
    laserWavelengthNm === undefined ||
    !Number.isFinite(laserWavelengthNm) ||
    laserWavelengthNm <= 0
  ) {
    return null;
  }
  return 1239.841984 / laserWavelengthNm;
}

/**
 * Calcula o tamanho médio do cristalito no plano L_a (nm) pela equação de
 * Cançado et al. (Appl. Phys. Lett. 88, 163106, 2006):
 * `L_a = (2.4e-10) * (lambda_nm^4) * (I_D / I_G)^(-1)`.
 */
export function computeCancadoLaNm(
  laserWavelengthNm: number,
  idIgRatio: number,
): number | null {
  if (
    !Number.isFinite(laserWavelengthNm) ||
    laserWavelengthNm <= 0 ||
    !Number.isFinite(idIgRatio) ||
    idIgRatio <= 1e-12
  ) {
    return null;
  }
  const lambda4 = Math.pow(laserWavelengthNm, 4);
  return (2.4e-10 * lambda4) / idIgRatio;
}

/**
 * Calcula a distância média entre defeitos `L_D (nm)` e a densidade de defeitos
 * `n_D (cm⁻²)` segundo Cançado et al. (Nano Letters 11, 3190–3196, 2011):
 * - `L_D (nm) = sqrt((1.8e-9) * lambda_nm^4 / (I_D / I_G))`
 * - `n_D (cm^-2) = (1.8e22 / lambda_nm^4) * (I_D / I_G)`
 *
 * Válido no regime de baixos defeitos (`L_D >= 10 nm`).
 */
export function computeCancadoDefectMetrics(
  laserWavelengthNm: number,
  idIgRatio: number,
): {
  defectDistanceLdNm: number;
  defectDensityNdCm2: number;
  isLowDefectRegime: boolean;
} | null {
  if (
    !Number.isFinite(laserWavelengthNm) ||
    laserWavelengthNm <= 0 ||
    !Number.isFinite(idIgRatio) ||
    idIgRatio <= 1e-12
  ) {
    return null;
  }
  const lambda4 = Math.pow(laserWavelengthNm, 4);
  const defectDistanceLdNm = Math.sqrt((1.8e-9 * lambda4) / idIgRatio);
  const defectDensityNdCm2 = (1.8e22 / lambda4) * idIgRatio;
  return {
    defectDistanceLdNm,
    defectDensityNdCm2,
    isLowDefectRegime: defectDistanceLdNm >= 10,
  };
}

/**
 * Calcula o deslocamento de calibração `Δx (cm⁻¹)` necessário para alinhar
 * o pico detectado mais próximo à posição teórica de referência (ex.: Si 520,5 cm⁻¹).
 */
export function computeCalibrationOffsetCm1(
  peaks: readonly RamanPeak[],
  referenceCm1: number,
  toleranceCm1 = 40,
  currentOffsetCm1 = 0,
): number | null {
  const closest = findClosestRamanPeak(peaks, referenceCm1, toleranceCm1);
  if (!closest) return null;
  const delta = referenceCm1 - closest.shiftCm1;
  return Math.round((currentOffsetCm1 + delta) * 100) / 100;
}

function isCarbonDBand(shiftCm1: number): boolean {
  return shiftCm1 >= 1300 && shiftCm1 <= 1400;
}

function isCarbonGBand(shiftCm1: number): boolean {
  return shiftCm1 >= 1545 && shiftCm1 <= 1630;
}

function estimateGrapheneLayers(
  i2dIgRatio: number,
  fwhm2dCm1: number | null,
): string {
  const w = fwhm2dCm1 ?? 50;
  if (i2dIgRatio >= 2.0 && w <= 38) {
    return 'Monocamada (1L)';
  }
  if (i2dIgRatio >= 1.0 && i2dIgRatio < 2.0 && w <= 58) {
    return 'Bicamada (2L)';
  }
  if (i2dIgRatio >= 0.5 && w <= 78) {
    return 'Poucas camadas (3–5L)';
  }
  return 'Grafítico / Multicamada';
}

function findClosestDeconvComponent(
  components: readonly RamanDeconvolutionComponentResult[],
  targetCm1: number,
  toleranceCm1: number,
): RamanDeconvolutionComponentResult | null {
  let best: RamanDeconvolutionComponentResult | null = null;
  let bestDist = Infinity;
  for (const comp of components) {
    const dist = Math.abs(comp.centerCm1 - targetCm1);
    if (dist <= toleranceCm1 && dist < bestDist) {
      bestDist = dist;
      best = comp;
    }
  }
  return best;
}

function estimatePeakFwhmAndArea(
  shiftCm1: readonly number[],
  y: readonly number[],
  peakIdx: number,
  peakBase: number,
): {
  fwhmCm1: number;
  area: number;
  integrationWindowCm1: [number, number];
} {
  const n = shiftCm1.length;
  const yPeak = y[peakIdx];
  const height = Math.max(1e-12, yPeak - peakBase);
  const halfLevel = peakBase + 0.5 * height;

  // Flanco esquerdo
  let xLeft = shiftCm1[peakIdx];
  for (let i = peakIdx; i > 0; i -= 1) {
    if (y[i - 1] <= halfLevel) {
      const yHi = y[i];
      const yLo = y[i - 1];
      const denom = yHi - yLo;
      const frac = Math.abs(denom) > 1e-12 ? (halfLevel - yLo) / denom : 0.5;
      xLeft =
        shiftCm1[i - 1] +
        Math.max(0, Math.min(1, frac)) * (shiftCm1[i] - shiftCm1[i - 1]);
      break;
    }
    xLeft = shiftCm1[i - 1];
  }

  // Flanco direito
  let xRight = shiftCm1[peakIdx];
  for (let i = peakIdx; i < n - 1; i += 1) {
    if (y[i + 1] <= halfLevel) {
      const yHi = y[i];
      const yLo = y[i + 1];
      const denom = yHi - yLo;
      const frac = Math.abs(denom) > 1e-12 ? (halfLevel - yLo) / denom : 0.5;
      xRight =
        shiftCm1[i + 1] -
        Math.max(0, Math.min(1, frac)) * (shiftCm1[i + 1] - shiftCm1[i]);
      break;
    }
    xRight = shiftCm1[i + 1];
  }

  const fwhmCm1 = Math.max(0, xRight - xLeft);

  const maxHalfWindow = Math.max(25, fwhmCm1 * 3);
  let leftBound = peakIdx;
  for (let i = peakIdx - 1; i >= 0; i -= 1) {
    leftBound = i;
    if (y[i] <= peakBase) break;
    if (shiftCm1[peakIdx] - shiftCm1[i] >= maxHalfWindow) break;
    if (i > 0 && y[i - 1] > y[i] && y[i] < halfLevel) {
      break;
    }
  }

  let rightBound = peakIdx;
  for (let i = peakIdx + 1; i < n; i += 1) {
    rightBound = i;
    if (y[i] <= peakBase) break;
    if (shiftCm1[i] - shiftCm1[peakIdx] >= maxHalfWindow) break;
    if (i < n - 1 && y[i + 1] > y[i] && y[i] < halfLevel) {
      break;
    }
  }

  const winX = shiftCm1.slice(leftBound, rightBound + 1);
  const winY = y
    .slice(leftBound, rightBound + 1)
    .map((val) => Math.max(0, val - peakBase));
  const area = winX.length >= 2 ? trapezoidalIntegral(winX, winY) : 0;

  return {
    fwhmCm1,
    area,
    integrationWindowCm1: [shiftCm1[leftBound], shiftCm1[rightBound]],
  };
}

function detectRamanPeaks(
  shiftCm1: readonly number[],
  processedY: readonly number[],
  preBaselineY: readonly number[],
  params: ResolvedRamanParams,
): { peaks: RamanPeak[]; hasUltraNarrowSpike: boolean } {
  const n = shiftCm1.length;
  if (n < 3) return { peaks: [], hasUltraNarrowSpike: false };

  let globalMax = -Infinity;
  let globalMin = Infinity;
  for (let i = 0; i < n; i += 1) {
    if (processedY[i] > globalMax) globalMax = processedY[i];
    if (processedY[i] < globalMin) globalMin = processedY[i];
  }

  // Garante denominador fisicamente consistente (evita prominencePct > 100% mesmo sem truncamento)
  const effectiveFloor =
    params.baselineMethod === 'none' || params.normalization === 'snv'
      ? globalMin
      : Math.min(0, globalMin);
  const dynamicRange = Math.max(1e-12, globalMax - effectiveFloor);
  const minProminenceAbs = (params.minProminencePct / 100) * dynamicRange;

  interface Candidate {
    index: number;
    prominence: number;
    leftMin: number;
    rightMin: number;
  }

  const candidates: Candidate[] = [];

  let i = 1;
  while (i < n - 1) {
    if (processedY[i] > processedY[i - 1]) {
      let j = i;
      while (j < n - 1 && processedY[j + 1] === processedY[j]) {
        j += 1;
      }
      if (j < n - 1 && processedY[j] > processedY[j + 1]) {
        const peakIdx = Math.floor((i + j) / 2);
        const yPeak = processedY[peakIdx];

        let leftMin = yPeak;
        for (let k = peakIdx - 1; k >= 0; k -= 1) {
          if (processedY[k] < leftMin) leftMin = processedY[k];
          if (processedY[k] > yPeak) break;
        }

        let rightMin = yPeak;
        for (let k = peakIdx + 1; k < n; k += 1) {
          if (processedY[k] < rightMin) rightMin = processedY[k];
          if (processedY[k] > yPeak) break;
        }

        // Quando há linha de base subtraída (e não SNV), trata piso mínimo em 0 para não inflar proeminência por overshoot negativo
        const valleyRef =
          params.baselineMethod !== 'none' && params.normalization !== 'snv'
            ? Math.max(0, Math.max(leftMin, rightMin))
            : Math.max(leftMin, rightMin);
        const prominence = Math.max(0, yPeak - valleyRef);

        if (prominence >= minProminenceAbs && (yPeak > 0 || params.normalization === 'snv')) {
          candidates.push({ index: peakIdx, prominence, leftMin, rightMin });
        }
      }
      i = j + 1;
    } else {
      i += 1;
    }
  }

  candidates.sort((a, b) => {
    const diffY = processedY[b.index] - processedY[a.index];
    if (Math.abs(diffY) > 1e-12) return diffY;
    return b.prominence - a.prominence;
  });

  const accepted: Array<{
    cand: Candidate;
    fwhmCm1: number;
    area: number;
    integrationWindowCm1: [number, number];
  }> = [];
  let hasUltraNarrowSpike = false;

  for (const cand of candidates) {
    const xCand = shiftCm1[cand.index];
    const tooClose = accepted.some(
      (sel) =>
        Math.abs(shiftCm1[sel.cand.index] - xCand) < params.minPeakDistanceCm1,
    );
    if (tooClose) continue;

    // Ancora a FWHM na base local/proeminência do pico (evita inflação em picos sobrepostos ou degraus)
    const localValleyBase = Math.max(cand.leftMin, cand.rightMin);
    const peakBase =
      params.baselineMethod !== 'none' && params.normalization !== 'snv'
        ? Math.max(0, localValleyBase)
        : localValleyBase;

    const { fwhmCm1, area, integrationWindowCm1 } = estimatePeakFwhmAndArea(
      shiftCm1,
      processedY,
      cand.index,
      peakBase,
    );

    if (fwhmCm1 <= 3) {
      hasUltraNarrowSpike = true;
    }

    if (params.minFwhmCm1 > 0 && fwhmCm1 < params.minFwhmCm1) {
      continue;
    }
    if (params.maxFwhmCm1 > 0 && fwhmCm1 > params.maxFwhmCm1) {
      continue;
    }

    accepted.push({ cand, fwhmCm1, area, integrationWindowCm1 });
    if (accepted.length >= params.maxPeaks) break;
  }

  if (accepted.length === 0) {
    return { peaks: [], hasUltraNarrowSpike };
  }

  const maxPeakY = Math.max(
    ...accepted.map((a) => processedY[a.cand.index]),
    1e-12,
  );
  const promDenom = Math.max(1e-12, dynamicRange, maxPeakY);

  const peaks: RamanPeak[] = accepted.map(
    ({ cand, fwhmCm1, area, integrationWindowCm1 }) => {
      const idx = cand.index;
      let refinedX = shiftCm1[idx];
      let refinedY = processedY[idx];

      if (idx > 0 && idx < n - 1) {
        const y1 = processedY[idx - 1];
        const y2 = processedY[idx];
        const y3 = processedY[idx + 1];
        const denom = y1 - 2 * y2 + y3;
        const dxLeft = shiftCm1[idx] - shiftCm1[idx - 1];
        const dxRight = shiftCm1[idx + 1] - shiftCm1[idx];
        if (
          denom < -1e-12 &&
          dxLeft > 0 &&
          dxRight > 0 &&
          Math.abs(dxLeft - dxRight) / Math.max(dxLeft, dxRight) < 0.15
        ) {
          const delta = Math.max(-0.5, Math.min(0.5, (0.5 * (y1 - y3)) / denom));
          const step = 0.5 * (dxLeft + dxRight);
          refinedX = shiftCm1[idx] + delta * step;
          refinedY = y2 - 0.25 * (y1 - y3) * delta;
        }
      }

      const prominencePct = Math.min(
        100,
        Math.max(0, (cand.prominence / promDenom) * 100),
      );

      return {
        index: idx,
        shiftCm1: refinedX,
        intensity: refinedY,
        rawIntensity: preBaselineY[idx],
        relativeIntensityPct: Math.min(
          100,
          Math.max(0, (refinedY / maxPeakY) * 100),
        ),
        prominence: cand.prominence,
        prominencePct,
        fwhmCm1,
        area,
        integrationWindowCm1,
        suggestedAssignments: suggestRamanAssignments(refinedX),
      };
    },
  );

  peaks.sort((a, b) => a.shiftCm1 - b.shiftCm1);
  return { peaks, hasUltraNarrowSpike };
}

/**
 * Encontra o pico detectado mais próximo de `targetCm1` dentro de `toleranceCm1`.
 */
export function findClosestRamanPeak(
  peaks: readonly RamanPeak[],
  targetCm1: number,
  toleranceCm1: number,
): RamanPeak | null {
  let best: RamanPeak | null = null;
  let bestDist = Infinity;
  for (const peak of peaks) {
    const dist = Math.abs(peak.shiftCm1 - targetCm1);
    if (dist <= toleranceCm1 && dist < bestDist) {
      bestDist = dist;
      best = peak;
    }
  }
  return best;
}

/**
 * Executa o pipeline completo de processamento de Espectroscopia Raman.
 */
export function computeRaman(
  input: RamanInput,
  params?: RamanParams,
): RamanResult {
  const resolvedParams = resolveRamanParams(params);
  const warnings: AnalysisWarning[] = [];

  const nRaw = Math.min(input.rawShiftCm1.length, input.rawIntensity.length);
  if (nRaw === 0) {
    throw new Error('Os vetores de entrada do espectro Raman estão vazios.');
  }

  let droppedCount = Math.abs(input.rawShiftCm1.length - input.rawIntensity.length);
  const pairs: Array<{ x: number; y: number }> = [];

  for (let i = 0; i < nRaw; i += 1) {
    const rawX = input.rawShiftCm1[i];
    const y = input.rawIntensity[i];
    if (!Number.isFinite(rawX) || !Number.isFinite(y)) {
      droppedCount += 1;
      continue;
    }
    const x = rawX + resolvedParams.shiftOffsetCm1;
    if (resolvedParams.shiftRange) {
      const [lo, hi] = resolvedParams.shiftRange;
      if (x < lo || x > hi) {
        droppedCount += 1;
        continue;
      }
    }
    pairs.push({ x, y });
  }

  if (pairs.length < 3) {
    throw new Error(
      'São necessários pelo menos 3 pontos numéricos válidos na faixa selecionada para processar o espectro Raman.',
    );
  }

  let wasSorted = false;
  for (let i = 1; i < pairs.length; i += 1) {
    if (pairs[i].x < pairs[i - 1].x) {
      wasSorted = true;
      break;
    }
  }
  if (wasSorted) {
    pairs.sort((a, b) => a.x - b.x);
  }

  // Consolidação de posições X duplicadas por média
  const shiftCm1: number[] = [];
  const rawIntensity: number[] = [];
  let duplicateXCount = 0;

  let idx = 0;
  while (idx < pairs.length) {
    const xVal = pairs[idx].x;
    let ySum = pairs[idx].y;
    let count = 1;
    while (
      idx + count < pairs.length &&
      Math.abs(pairs[idx + count].x - xVal) <= 1e-9
    ) {
      ySum += pairs[idx + count].y;
      count += 1;
    }
    if (count > 1) {
      duplicateXCount += count - 1;
    }
    shiftCm1.push(xVal);
    rawIntensity.push(ySum / count);
    idx += count;
  }

  if (shiftCm1.length < 3) {
    throw new Error(
      'O espectro Raman possui menos de 3 deslocamentos distintos após consolidação.',
    );
  }

  if (duplicateXCount > 0) {
    warnings.push({
      level: 'info',
      code: 'RAMAN_DUPLICATE_X_MERGED',
      message: `${duplicateXCount} ponto(s) com deslocamento Raman duplicado foram consolidados pela média.`,
    });
  }

  // 0. Removedor de raios cósmicos (Whitaker-Hayes) ANTES de suavização e linha de base
  let despikedCount = 0;
  let despikedIntensity: number[];
  if (resolvedParams.despiking.enabled) {
    const despikeRes = removeRamanCosmicRays(
      shiftCm1,
      rawIntensity,
      resolvedParams.despiking.zThreshold,
    );
    despikedIntensity = despikeRes.intensity;
    despikedCount = despikeRes.despikedCount;
    if (despikedCount > 0) {
      warnings.push({
        level: 'info',
        code: 'RAMAN_COSMIC_RAYS_REMOVED',
        message: `Removedor Whitaker-Hayes eliminou ${despikedCount} spike(s) de raio cósmico antes da linha de base e suavização.`,
      });
    }
  } else {
    despikedIntensity = [...rawIntensity];
  }

  // 1. Suavização Savitzky-Golay opcional
  let smoothedIntensity: number[];
  if (resolvedParams.smoothing.enabled) {
    const maxOddWin =
      shiftCm1.length % 2 === 0 ? shiftCm1.length - 1 : shiftCm1.length;
    const effectiveWin = Math.min(resolvedParams.smoothing.windowSize, maxOddWin);
    const effectivePoly = Math.min(
      resolvedParams.smoothing.polyOrder,
      effectiveWin - 1,
    );
    if (effectiveWin >= 3 && effectivePoly >= 1) {
      smoothedIntensity = savitzkyGolay(
        despikedIntensity,
        effectiveWin,
        effectivePoly,
      );
    } else {
      smoothedIntensity = [...despikedIntensity];
      warnings.push({
        level: 'warning',
        code: 'RAMAN_SMOOTHING_SKIPPED',
        message:
          'Pontos insuficientes para aplicar o filtro Savitzky-Golay; os dados foram preservados sem suavização.',
      });
    }
  } else {
    smoothedIntensity = [...despikedIntensity];
  }

  // 2. Correção de linha de base (remoção de fluorescência)
  let baseline: number[];
  let anchorPoints: Array<[number, number]> = [];
  if (resolvedParams.baselineMethod === 'none') {
    baseline = new Array<number>(shiftCm1.length).fill(0);
  } else if (resolvedParams.baselineMethod === 'linear') {
    baseline = computeRamanLinearBaseline(shiftCm1, smoothedIntensity);
  } else if (resolvedParams.baselineMethod === 'asls') {
    const lambda = Math.pow(10, resolvedParams.aslsLambdaExp);
    baseline = computeRamanAslsBaseline(
      smoothedIntensity,
      lambda,
      resolvedParams.aslsP,
      resolvedParams.aslsIterations,
    );
  } else {
    const polyRes = computeRamanPolyAnchorBaseline(
      shiftCm1,
      smoothedIntensity,
      resolvedParams.baselinePolyOrder,
      resolvedParams.baselineAnchorCount,
    );
    baseline = polyRes.baseline;
    anchorPoints = polyRes.anchorPoints;
  }

  const shouldClampNeg =
    resolvedParams.baselineMethod !== 'none' &&
    resolvedParams.clampNegativeAfterBaseline;

  const baselineCorrected = smoothedIntensity.map((val, i) => {
    const diff = val - baseline[i];
    return shouldClampNeg ? Math.max(0, diff) : diff;
  });

  const nonNegativeCorrected = baselineCorrected.map((val) => Math.max(0, val));
  const totalCorrectedArea = trapezoidalIntegral(shiftCm1, nonNegativeCorrected);

  // 3. Normalização opcional
  let normalizationFactor = 1;
  let processedIntensity: number[];

  if (resolvedParams.normalization === 'max') {
    const maxVal = Math.max(...baselineCorrected);
    if (Number.isFinite(maxVal) && maxVal > 1e-12) {
      normalizationFactor = maxVal;
      processedIntensity = baselineCorrected.map((v) => v / maxVal);
    } else {
      processedIntensity = [...baselineCorrected];
      warnings.push({
        level: 'warning',
        code: 'RAMAN_NORM_MAX_ZERO',
        message:
          'Intensidade máxima corrigida não positiva; normalização pelo máximo ignorada.',
      });
    }
  } else if (resolvedParams.normalization === 'area') {
    if (Number.isFinite(totalCorrectedArea) && totalCorrectedArea > 1e-12) {
      normalizationFactor = totalCorrectedArea;
      processedIntensity = baselineCorrected.map((v) => v / totalCorrectedArea);
    } else {
      processedIntensity = [...baselineCorrected];
      warnings.push({
        level: 'warning',
        code: 'RAMAN_NORM_AREA_ZERO',
        message:
          'Área total corrigida nula; normalização por área ignorada.',
      });
    }
  } else if (resolvedParams.normalization === 'snv') {
    const nPts = baselineCorrected.length;
    const mean =
      baselineCorrected.reduce((acc, v) => acc + v, 0) / Math.max(1, nPts);
    let varSum = 0;
    for (let i = 0; i < nPts; i += 1) {
      const d = baselineCorrected[i] - mean;
      varSum += d * d;
    }
    const std = Math.sqrt(varSum / Math.max(1, nPts));
    if (Number.isFinite(std) && std > 1e-12) {
      normalizationFactor = std;
      processedIntensity = baselineCorrected.map((v) => (v - mean) / std);
    } else {
      processedIntensity = [...baselineCorrected];
      warnings.push({
        level: 'warning',
        code: 'RAMAN_NORM_SNV_ZERO',
        message:
          'Desvio padrão nulo no espectro corrigido; normalização SNV ignorada.',
      });
    }
  } else if (resolvedParams.normalization === 'reference_peak') {
    const target = resolvedParams.referencePeakTargetCm1;
    const tol = resolvedParams.referencePeakToleranceCm1;
    let refMax = -Infinity;
    for (let i = 0; i < shiftCm1.length; i += 1) {
      if (Math.abs(shiftCm1[i] - target) <= tol) {
        if (baselineCorrected[i] > refMax) {
          refMax = baselineCorrected[i];
        }
      }
    }
    if (Number.isFinite(refMax) && refMax > 1e-12) {
      normalizationFactor = refMax;
      processedIntensity = baselineCorrected.map((v) => v / refMax);
    } else {
      processedIntensity = [...baselineCorrected];
      warnings.push({
        level: 'warning',
        code: 'RAMAN_NORM_REF_PEAK_NOT_FOUND',
        message: `Nenhum sinal positivo encontrado próximo ao pico de referência (${target.toFixed(1)} ± ${tol.toFixed(0)} cm⁻¹); normalização ignorada.`,
      });
    }
  } else {
    processedIntensity = [...baselineCorrected];
  }

  // 4. Detecção automática de picos (máximos locais apontando para cima)
  const { peaks, hasUltraNarrowSpike } = detectRamanPeaks(
    shiftCm1,
    processedIntensity,
    smoothedIntensity,
    resolvedParams,
  );

  if (!resolvedParams.despiking.enabled && hasUltraNarrowSpike) {
    warnings.push({
      level: 'warning',
      code: 'RAMAN_POSSIBLE_COSMIC_RAY',
      message:
        'Detectado pico extremamente estreito (FWHM ≤ 3 cm⁻¹), compatível com raio cósmico. Ative "Remover raios cósmicos (Whitaker-Hayes)" na barra lateral.',
    });
  }

  const mainPeak =
    peaks.length > 0
      ? peaks.reduce((best, cur) =>
          cur.intensity > best.intensity ? cur : best,
        )
      : null;

  if (peaks.length === 0) {
    warnings.push({
      level: 'info',
      code: 'RAMAN_NO_PEAKS',
      message:
        'Nenhum pico Raman atingiu o limiar de proeminência configurado. Reduza a proeminência mínima ou ajuste a linha de base.',
    });
  }

  // 5. Deconvolução multi-pico opcional (Levenberg-Marquardt)
  let deconvolution: RamanDeconvolutionResult | null = null;
  if (resolvedParams.deconvolution.enabled) {
    deconvolution = fitRamanDeconvolution(
      shiftCm1,
      processedIntensity,
      resolvedParams.deconvolution,
      peaks,
    );
    if (!deconvolution) {
      warnings.push({
        level: 'warning',
        code: 'RAMAN_DECONV_INSUFFICIENT_DATA',
        message:
          'Não foi possível executar a deconvolução: verifique se há pontos e picos suficientes dentro da janela espectral configurada.',
      });
    } else if (!deconvolution.converged) {
      warnings.push({
        level: 'warning',
        code: 'RAMAN_DECONV_NOT_CONVERGED',
        message: `A deconvolução atingiu ${deconvolution.iterations} iterações sem convergência estrita (R² = ${deconvolution.r2.toFixed(4)}). Ajuste as sementes ou a janela.`,
      });
    }
  }

  const laserEnergyEv = computeLaserEnergyEv(resolvedParams.laserWavelengthNm);

  // Quando SNV está ativo, o deslocamento de média (I - μ)/σ altera o zero de referência;
  // razões de bandas e métricas de carbono são avaliadas no espectro corrigido pré-SNV.
  const isSnv = resolvedParams.normalization === 'snv';
  const ratioPeaks = isSnv
    ? detectRamanPeaks(shiftCm1, baselineCorrected, smoothedIntensity, {
        ...resolvedParams,
        normalization: 'none',
      }).peaks
    : peaks;
  const ratioDeconvolution =
    isSnv &&
    resolvedParams.deconvolution.enabled &&
    resolvedParams.deconvolution.useForPeakRatio
      ? fitRamanDeconvolution(
          shiftCm1,
          baselineCorrected,
          resolvedParams.deconvolution,
          ratioPeaks,
        )
      : deconvolution;

  // 6. Cálculo opcional de razão entre dois picos selecionados (ex.: I_D / I_G), L_a (2006) e L_D / n_D (2011)
  let peakRatio: RamanPeakRatioResult | null = null;
  const canUseDeconvForRatio =
    ratioDeconvolution !== null &&
    ratioDeconvolution.converged &&
    resolvedParams.deconvolution.useForPeakRatio &&
    ratioDeconvolution.components.length >= 2;

  if (resolvedParams.peakRatio.enabled) {
    const {
      peak1TargetCm1,
      peak2TargetCm1,
      toleranceCm1,
      peak1Label,
      peak2Label,
    } = resolvedParams.peakRatio;

    const peak1 = findClosestRamanPeak(ratioPeaks, peak1TargetCm1, toleranceCm1);
    const peak2 = findClosestRamanPeak(ratioPeaks, peak2TargetCm1, toleranceCm1);

    let source: 'peaks' | 'deconvolution' = 'peaks';
    let intensityRatio: number | null =
      peak1 && peak2 && peak2.intensity > 1e-12
        ? peak1.intensity / peak2.intensity
        : null;
    let areaRatio: number | null =
      peak1 && peak2 && peak2.area > 1e-12 ? peak1.area / peak2.area : null;
    let pos1Cm1 = peak1?.shiftCm1 ?? null;
    let pos2Cm1 = peak2?.shiftCm1 ?? null;

    if (canUseDeconvForRatio && ratioDeconvolution) {
      const comp1 = findClosestDeconvComponent(
        ratioDeconvolution.components,
        peak1TargetCm1,
        toleranceCm1,
      );
      const comp2 = findClosestDeconvComponent(
        ratioDeconvolution.components,
        peak2TargetCm1,
        toleranceCm1,
      );
      if (comp1 && comp2 && comp1.id !== comp2.id && comp2.amplitude > 1e-12) {
        source = 'deconvolution';
        intensityRatio = comp1.amplitude / comp2.amplitude;
        areaRatio = comp2.area > 1e-12 ? comp1.area / comp2.area : null;
        pos1Cm1 = comp1.centerCm1;
        pos2Cm1 = comp2.centerCm1;
      }
    }

    let crystalliteSizeLaNm: number | null = null;
    let defectDistanceLdNm: number | null = null;
    let defectDensityNdCm2: number | null = null;

    if (
      pos1Cm1 !== null &&
      pos2Cm1 !== null &&
      intensityRatio !== null &&
      intensityRatio > 1e-12 &&
      resolvedParams.laserWavelengthNm !== null &&
      resolvedParams.laserWavelengthNm > 0
    ) {
      let idIgForCancado: number | null = null;
      if (isCarbonDBand(pos1Cm1) && isCarbonGBand(pos2Cm1)) {
        idIgForCancado = intensityRatio;
      } else if (isCarbonGBand(pos1Cm1) && isCarbonDBand(pos2Cm1)) {
        idIgForCancado = 1 / intensityRatio;
      }

      if (idIgForCancado !== null) {
        crystalliteSizeLaNm = computeCancadoLaNm(
          resolvedParams.laserWavelengthNm,
          idIgForCancado,
        );
        const defectMetrics = computeCancadoDefectMetrics(
          resolvedParams.laserWavelengthNm,
          idIgForCancado,
        );
        if (defectMetrics) {
          defectDistanceLdNm = defectMetrics.defectDistanceLdNm;
          defectDensityNdCm2 = defectMetrics.defectDensityNdCm2;
        }
      }
    }

    if (source === 'peaks' && (!peak1 || !peak2)) {
      warnings.push({
        level: 'warning',
        code: 'RAMAN_RATIO_PEAK_NOT_FOUND',
        message:
          'Um ou ambos os picos selecionados para a razão I₁/I₂ não foram encontrados dentro da tolerância definida.',
      });
    }

    peakRatio = {
      peak1Label: peak1Label?.trim() || `${Math.round(peak1TargetCm1)} cm⁻¹`,
      peak2Label: peak2Label?.trim() || `${Math.round(peak2TargetCm1)} cm⁻¹`,
      peak1TargetCm1,
      peak2TargetCm1,
      peak1,
      peak2,
      source,
      intensityRatio,
      areaRatio,
      laserWavelengthNm: resolvedParams.laserWavelengthNm,
      crystalliteSizeLaNm,
      defectDistanceLdNm,
      defectDensityNdCm2,
    };
  }

  // 7. Métricas avançadas de carbono (L_a, L_D, n_D e indicador 2D/G)
  let carbonMetrics: RamanCarbonMetrics | null = null;
  {
    let carbonSource: 'deconvolution' | 'peaks' = 'peaks';
    let idIgRatio: number | null = null;
    let i2dIgRatio: number | null = null;
    let fwhm2dCm1: number | null = null;

    // Prioriza componentes deconvoluídas para D/G quando disponíveis e ativas
    if (canUseDeconvForRatio && ratioDeconvolution) {
      const compD = findClosestDeconvComponent(ratioDeconvolution.components, 1350, 50);
      const compG = findClosestDeconvComponent(ratioDeconvolution.components, 1585, 45);
      if (compD && compG && compG.amplitude > 1e-12) {
        idIgRatio = compD.amplitude / compG.amplitude;
        carbonSource = 'deconvolution';
      }
    }

    // Fallback para picos detectados (ou razão D/G já computada)
    const detectedD = findClosestRamanPeak(ratioPeaks, 1350, 50);
    const detectedG = findClosestRamanPeak(ratioPeaks, 1585, 45);
    const detected2D = findClosestRamanPeak(ratioPeaks, 2690, 90);

    if (idIgRatio === null && detectedD && detectedG && detectedG.intensity > 1e-12) {
      idIgRatio = detectedD.intensity / detectedG.intensity;
      carbonSource = 'peaks';
    }

    if (detected2D && detectedG && detectedG.intensity > 1e-12) {
      i2dIgRatio = detected2D.intensity / detectedG.intensity;
      fwhm2dCm1 = detected2D.fwhmCm1;
    }

    const wl = resolvedParams.laserWavelengthNm;
    const laNm =
      idIgRatio !== null && wl !== null ? computeCancadoLaNm(wl, idIgRatio) : null;
    const defects =
      idIgRatio !== null && wl !== null
        ? computeCancadoDefectMetrics(wl, idIgRatio)
        : null;

    if (idIgRatio !== null || i2dIgRatio !== null) {
      carbonMetrics = {
        laserEnergyEv,
        idIgRatio,
        source: carbonSource,
        crystalliteSizeLaNm: laNm,
        defectDistanceLdNm: defects?.defectDistanceLdNm ?? null,
        defectDensityNdCm2: defects?.defectDensityNdCm2 ?? null,
        isLowDefectRegime: defects?.isLowDefectRegime ?? null,
        i2dIgRatio,
        fwhm2dCm1,
        grapheneLayerEstimate:
          i2dIgRatio !== null
            ? estimateGrapheneLayers(i2dIgRatio, fwhm2dCm1)
            : null,
      };
    }
  }

  if (isSnv && (peakRatio !== null || carbonMetrics !== null)) {
    warnings.push({
      level: 'info',
      code: 'RAMAN_SNV_RATIOS_PRE_SNV',
      message:
        'A normalização SNV centra o espectro em zero ((I − μ)/σ) e desloca o nível de referência das intensidades; as razões de bandas (I₁/I₂, I_D/I_G, I_2D/I_G) e as métricas de carbono (L_a, L_D, n_D) foram calculadas sobre o espectro corrigido de linha de base (pré-SNV).',
    });
  }

  return {
    shiftCm1,
    rawIntensity,
    smoothedIntensity,
    baseline,
    baselineCorrected,
    processedIntensity,
    anchorPoints,
    peaks,
    mainPeak,
    peakRatio,
    deconvolution,
    laserEnergyEv,
    carbonMetrics,
    totalCorrectedArea,
    normalizationFactor,
    resolvedParams,
    pointCount: shiftCm1.length,
    wasSorted,
    droppedCount,
    duplicateXCount,
    despikedCount,
    warnings,
  };
}
