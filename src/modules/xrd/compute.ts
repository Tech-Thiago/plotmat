import {
  computeDescriptiveStats,
  linearRegression,
  savitzkyGolay,
  trapezoidalIntegral,
} from '../../core/math/index.ts';
import { normalizeXYSeries } from '../../core/parser/normalize.ts';
import type { AnalysisWarning } from '../../core/types/index.ts';
import {
  defaultXrdParams,
  getKa2WavelengthAngstrom,
  resolveXrdWavelength,
  type ResolvedXrdParams,
  type XrdBaselineMethod,
  type XrdBroadeningCorrection,
  type XrdInput,
  type XrdParams,
  type XrdPeak,
  type XrdPeakProfile,
  type XrdResult,
  type XrdScherrerSummary,
  type XrdSmoothingParams,
  type XrdWilliamsonHallPoint,
  type XrdWilliamsonHallResult,
} from './schema.ts';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const LN_2 = Math.LN2;
const SQRT_PI_OVER_LN2 = Math.sqrt(Math.PI / LN_2);
const SCHERRER_RELIABILITY_LIMIT_NM = 150;
const FIT_CONVERGENCE_R2_MIN = 0.7;
const PEAK_OVERLAP_R2_MIN = 0.95;
const WH_PEAK_R2_MIN = 0.95;
const WH_LOW_R2_THRESHOLD = 0.7;
const WH_MIN_PEAKS = 3;
const CLUSTER_PROXIMITY_DEG = 1.2;
const CLUSTER_FWHM_FACTOR = 2.5;
const CLUSTER_MAX_SIZE = 5;
const KA2_TO_KA1_INTENSITY_RATIO = 0.5;

function resolveParams(params?: XrdParams): ResolvedXrdParams {
  const smoothing: XrdSmoothingParams = {
    enabled: params?.smoothing?.enabled ?? defaultXrdParams.smoothing.enabled,
    windowSize:
      params?.smoothing?.windowSize ?? defaultXrdParams.smoothing.windowSize,
    polyOrder:
      params?.smoothing?.polyOrder ?? defaultXrdParams.smoothing.polyOrder,
  };

  const scherrerK =
    params?.scherrerK !== undefined &&
    Number.isFinite(params.scherrerK) &&
    params.scherrerK > 0
      ? params.scherrerK
      : defaultXrdParams.scherrerK;

  const instrumentalBroadeningDeg =
    params?.instrumentalBroadeningDeg !== undefined &&
    Number.isFinite(params.instrumentalBroadeningDeg) &&
    params.instrumentalBroadeningDeg >= 0
      ? params.instrumentalBroadeningDeg
      : defaultXrdParams.instrumentalBroadeningDeg;

  const snipIterations =
    params?.snipIterations !== undefined &&
    Number.isFinite(params.snipIterations) &&
    params.snipIterations >= 1
      ? Math.round(params.snipIterations)
      : defaultXrdParams.snipIterations;

  const minProminencePct =
    params?.minProminencePct !== undefined &&
    Number.isFinite(params.minProminencePct) &&
    params.minProminencePct >= 0
      ? params.minProminencePct
      : defaultXrdParams.minProminencePct;

  const minPeakDistanceDeg =
    params?.minPeakDistanceDeg !== undefined &&
    Number.isFinite(params.minPeakDistanceDeg) &&
    params.minPeakDistanceDeg >= 0
      ? params.minPeakDistanceDeg
      : defaultXrdParams.minPeakDistanceDeg;

  const maxPeaks =
    params?.maxPeaks !== undefined &&
    Number.isFinite(params.maxPeaks) &&
    params.maxPeaks >= 1
      ? Math.round(params.maxPeaks)
      : defaultXrdParams.maxPeaks;

  return {
    radiation: params?.radiation ?? defaultXrdParams.radiation,
    customWavelengthAngstrom: params?.customWavelengthAngstrom,
    twoThetaRange: params?.twoThetaRange ?? defaultXrdParams.twoThetaRange,
    smoothing,
    baselineMethod: params?.baselineMethod ?? defaultXrdParams.baselineMethod,
    snipIterations,
    stripKa2: params?.stripKa2 ?? defaultXrdParams.stripKa2,
    normalization: params?.normalization ?? defaultXrdParams.normalization,
    minProminencePct,
    minPeakDistanceDeg,
    maxPeaks,
    peakProfile: params?.peakProfile ?? defaultXrdParams.peakProfile,
    scherrerK,
    instrumentalBroadeningDeg,
    broadeningCorrection:
      params?.broadeningCorrection ?? defaultXrdParams.broadeningCorrection,
  };
}

function computeMedian(sortedValues: readonly number[]): number {
  const n = sortedValues.length;
  if (n === 0) return 0;
  const mid = Math.floor(n / 2);
  if (n % 2 === 1) return sortedValues[mid];
  return (sortedValues[mid - 1] + sortedValues[mid]) / 2;
}

function computeMedianStepDeg(twoThetaDeg: readonly number[]): number {
  const diffs: number[] = [];
  for (let i = 1; i < twoThetaDeg.length; i += 1) {
    const d = twoThetaDeg[i] - twoThetaDeg[i - 1];
    if (d > 1e-9 && Number.isFinite(d)) {
      diffs.push(d);
    }
  }
  if (diffs.length === 0) return 0.02;
  diffs.sort((a, b) => a - b);
  return computeMedian(diffs);
}

function estimateNoiseSigmaMad(values: readonly number[]): number {
  const n = values.length;
  if (n < 4) return 0;
  const d2: number[] = [];
  for (let i = 1; i < n - 1; i += 1) {
    d2.push(values[i + 1] - 2 * values[i] + values[i - 1]);
  }
  d2.sort((a, b) => a - b);
  const med = computeMedian(d2);
  const absDev = d2.map((v) => Math.abs(v - med)).sort((a, b) => a - b);
  const mad = computeMedian(absDev);
  return mad / (0.6745 * Math.sqrt(6));
}

function applyOptionalSmoothing(
  values: readonly number[],
  smoothing: XrdSmoothingParams,
): number[] {
  const n = values.length;
  if (!smoothing.enabled || n < 3) {
    return [...values];
  }
  let effectiveWindow = Math.min(Math.max(3, Math.floor(smoothing.windowSize)), n);
  if (effectiveWindow % 2 === 0) {
    effectiveWindow -= 1;
  }
  if (effectiveWindow < 3) {
    return [...values];
  }
  const effectivePoly = Math.min(
    Math.max(1, Math.round(smoothing.polyOrder)),
    effectiveWindow - 1,
  );
  return savitzkyGolay(values, effectiveWindow, effectivePoly);
}

/**
 * Estima a linha de base (fundo contínuo / halo amorfo) pelo algoritmo SNIP
 * (*Statistics-sensitive Non-linear Iterative Peak-clipping*) com transformação LLS
 * e janela decrescente (Morháč et al., 1997).
 */
export function computeSnipBaseline(
  twoThetaDeg: readonly number[],
  intensity: readonly number[],
  iterations = 24,
): number[] {
  const n = intensity.length;
  if (n === 0) return [];
  if (n < 3) return [...intensity];

  let minY = intensity[0];
  for (let i = 1; i < n; i += 1) {
    if (intensity[i] < minY) minY = intensity[i];
  }
  const shift = minY < 0 ? minY : 0;

  let current = new Float64Array(n);
  let next = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    const yPos = Math.max(0, intensity[i] - shift);
    current[i] = Math.log(Math.log(Math.sqrt(yPos + 1) + 1) + 1);
  }

  const medianStep = computeMedianStepDeg(twoThetaDeg);
  const maxHalfPoints = Math.floor((n - 1) / 2);
  const targetHalfWidthDeg = Math.max(1, iterations) * 0.03;
  const maxOffset = Math.max(
    1,
    Math.min(maxHalfPoints, Math.round(targetHalfWidthDeg / medianStep)),
  );
  const steps = Math.max(1, Math.round(iterations));

  for (let stepIdx = steps; stepIdx >= 1; stepIdx -= 1) {
    const offset =
      steps === 1
        ? maxOffset
        : Math.max(
            1,
            Math.min(
              maxHalfPoints,
              Math.round(
                1 + ((stepIdx - 1) / (steps - 1)) * (maxOffset - 1),
              ),
            ),
          );

    for (let i = 0; i < n; i += 1) {
      const p = Math.min(offset, i, n - 1 - i);
      if (p < 1) {
        next[i] = current[i];
      } else {
        const avg = 0.5 * (current[i - p] + current[i + p]);
        next[i] = current[i] < avg ? current[i] : avg;
      }
    }

    const tmp = current;
    current = next;
    next = tmp;
  }

  const baseline = new Array<number>(n);
  for (let i = 0; i < n; i += 1) {
    const inner = Math.exp(current[i]) - 1;
    const outer = Math.exp(inner) - 1;
    const yInv = outer * outer - 1;
    baseline[i] = Number.isFinite(yInv) ? yInv + shift : intensity[i];
  }

  return baseline;
}

function computeBaselineVector(
  twoThetaDeg: readonly number[],
  intensity: readonly number[],
  method: XrdBaselineMethod,
  snipIterations: number,
): number[] {
  const n = intensity.length;
  if (n === 0 || method === 'none') {
    return new Array<number>(n).fill(0);
  }

  if (method === 'linear') {
    if (n < 2 || twoThetaDeg[n - 1] === twoThetaDeg[0]) {
      return new Array<number>(n).fill(intensity[0] ?? 0);
    }
    const x0 = twoThetaDeg[0];
    const y0 = intensity[0];
    const slope = (intensity[n - 1] - y0) / (twoThetaDeg[n - 1] - x0);
    return twoThetaDeg.map((x) => y0 + slope * (x - x0));
  }

  return computeSnipBaseline(twoThetaDeg, intensity, snipIterations);
}

function interpolateHistoryLinear(
  xs: readonly number[],
  ys: readonly number[],
  maxIdxExclusive: number,
  targetX: number,
): number {
  if (maxIdxExclusive <= 0 || targetX <= xs[0]) {
    return 0;
  }
  const lastIdx = maxIdxExclusive - 1;
  if (targetX >= xs[lastIdx]) {
    return ys[lastIdx];
  }
  let lo = 0;
  let hi = lastIdx;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= targetX) lo = mid;
    else hi = mid;
  }
  const dx = xs[hi] - xs[lo];
  if (dx <= 1e-12) return ys[lo];
  const frac = (targetX - xs[lo]) / dx;
  return ys[lo] + frac * (ys[hi] - ys[lo]);
}

/**
 * Remove a contribuição do dubleto $\text{K}\alpha_2$ pelo método iterativo de Rachinger (1948),
 * varrendo de $2\theta$ baixo para alto com interpolação linear e clamp em zero:
 * $I_1(2\theta) = \max(0,\; I_{\text{obs}}(2\theta) - r \cdot I_1(2\theta - \Delta 2\theta))$.
 */
export function stripKa2Rachinger(
  twoThetaDeg: readonly number[],
  intensityNet: readonly number[],
  lambda1Angstrom: number,
  lambda2Angstrom: number,
  ratio = KA2_TO_KA1_INTENSITY_RATIO,
): number[] {
  const n = Math.min(twoThetaDeg.length, intensityNet.length);
  if (n === 0) return [];
  if (
    !Number.isFinite(lambda1Angstrom) ||
    !Number.isFinite(lambda2Angstrom) ||
    lambda1Angstrom <= 0 ||
    lambda2Angstrom <= lambda1Angstrom
  ) {
    return [...intensityNet];
  }

  const out = new Array<number>(n);
  const invLambdaRatio = lambda1Angstrom / lambda2Angstrom;

  for (let i = 0; i < n; i += 1) {
    const twoTheta = twoThetaDeg[i];
    const thetaRad = (twoTheta * 0.5) * DEG_TO_RAD;
    const sinTheta1 = invLambdaRatio * Math.sin(thetaRad);
    let i1Prev = 0;
    if (sinTheta1 > 0 && sinTheta1 <= 1) {
      const twoTheta1 = 2 * Math.asin(sinTheta1) * RAD_TO_DEG;
      if (twoTheta - twoTheta1 > 1e-9) {
        i1Prev = interpolateHistoryLinear(twoThetaDeg, out, i, twoTheta1);
      }
    }
    out[i] = Math.max(0, intensityNet[i] - ratio * i1Prev);
  }

  return out;
}

function findLocalMaximaIndices(values: readonly number[]): number[] {
  const n = values.length;
  const indices: number[] = [];
  const PLATEAU_EPS = 1e-12;
  let i = 1;
  while (i < n - 1) {
    if (values[i] - values[i - 1] > PLATEAU_EPS) {
      let j = i;
      while (j + 1 < n - 1 && Math.abs(values[j + 1] - values[i]) <= PLATEAU_EPS) {
        j += 1;
      }
      if (values[j] - values[j + 1] > PLATEAU_EPS) {
        indices.push(Math.floor((i + j) / 2));
      }
      i = j + 1;
    } else {
      i += 1;
    }
  }
  return indices;
}

function computeTopographicProminence(
  values: readonly number[],
  peakIdx: number,
): number {
  const peakVal = values[peakIdx];
  const PLATEAU_EPS = 1e-12;
  let leftMin = peakVal;
  for (let l = peakIdx - 1; l >= 0; l -= 1) {
    if (values[l] - peakVal > PLATEAU_EPS) break;
    if (values[l] < leftMin) leftMin = values[l];
  }
  let rightMin = peakVal;
  for (let r = peakIdx + 1; r < values.length; r += 1) {
    if (values[r] - peakVal > PLATEAU_EPS) break;
    if (values[r] < rightMin) rightMin = values[r];
  }
  return peakVal - Math.max(leftMin, rightMin);
}

function detectPeakCandidateIndices(
  twoThetaDeg: readonly number[],
  intensityCorrected: readonly number[],
  minProminencePct: number,
  minPeakDistanceDeg: number,
  maxPeaks: number,
  medianStepDeg: number,
): number[] {
  const n = intensityCorrected.length;
  if (n < 3) return [];

  let maxCorrected = -Infinity;
  for (let i = 0; i < n; i += 1) {
    if (intensityCorrected[i] > maxCorrected) {
      maxCorrected = intensityCorrected[i];
    }
  }
  if (!Number.isFinite(maxCorrected) || maxCorrected <= 1e-12) {
    return [];
  }

  const noiseSigma = estimateNoiseSigmaMad(intensityCorrected);

  // Suavização auxiliar leve apenas para localização de candidatos, evitando falsos picos em ruído plano
  let auxWin = 0;
  if (n >= 11 && medianStepDeg <= 0.03) {
    auxWin = 7;
  } else if (n >= 7) {
    auxWin = 5;
  }
  const detectionY =
    auxWin > 0 ? savitzkyGolay(intensityCorrected, auxWin, 2) : intensityCorrected;

  let maxDetection = -Infinity;
  for (let i = 0; i < n; i += 1) {
    if (detectionY[i] > maxDetection) {
      maxDetection = detectionY[i];
    }
  }
  if (!Number.isFinite(maxDetection) || maxDetection <= 1e-12) {
    return [];
  }

  const minProminence = Math.max(
    (minProminencePct / 100) * maxDetection,
    4.5 * noiseSigma,
    1e-12,
  );

  const rawMaxima = findLocalMaximaIndices(detectionY);
  const refinedByIndex = new Map<number, { index: number; score: number }>();

  for (const cIdx of rawMaxima) {
    const smoothProminence = computeTopographicProminence(detectionY, cIdx);
    if (smoothProminence < minProminence) {
      continue;
    }

    const searchStart = Math.max(0, cIdx - 2);
    const searchEnd = Math.min(n - 1, cIdx + 2);
    let bestIdx = cIdx;
    for (let k = searchStart; k <= searchEnd; k += 1) {
      if (intensityCorrected[k] > intensityCorrected[bestIdx]) {
        bestIdx = k;
      }
    }

    const netProminence = computeTopographicProminence(intensityCorrected, bestIdx);
    const effectiveProminence = Math.max(netProminence, smoothProminence);
    if (effectiveProminence < minProminence) {
      continue;
    }

    const existing = refinedByIndex.get(bestIdx);
    const score = intensityCorrected[bestIdx];
    if (!existing || score > existing.score) {
      refinedByIndex.set(bestIdx, { index: bestIdx, score });
    }
  }

  const sortedByHeight = Array.from(refinedByIndex.values()).sort(
    (a, b) => b.score - a.score,
  );

  const selected: number[] = [];
  for (const cand of sortedByHeight) {
    const candAngle = twoThetaDeg[cand.index];
    const tooClose = selected.some(
      (selIdx) => Math.abs(twoThetaDeg[selIdx] - candAngle) < minPeakDistanceDeg,
    );
    if (tooClose) continue;
    selected.push(cand.index);
    if (selected.length >= maxPeaks) break;
  }

  selected.sort((a, b) => a - b);
  return selected;
}

function estimateParabolicApex(
  x: readonly number[],
  y: readonly number[],
  peakIdx: number,
): number {
  if (peakIdx <= 0 || peakIdx >= x.length - 1) {
    return x[peakIdx];
  }
  const x1 = x[peakIdx - 1];
  const x2 = x[peakIdx];
  const x3 = x[peakIdx + 1];
  const y1 = y[peakIdx - 1];
  const y2 = y[peakIdx];
  const y3 = y[peakIdx + 1];

  const denom =
    (x1 - x2) * (x1 - x3) * (x2 - x3);
  if (Math.abs(denom) < 1e-18) return x2;

  const a =
    (x3 * (y2 - y1) + x2 * (y1 - y3) + x1 * (y3 - y2)) / denom;
  const b =
    (x3 * x3 * (y1 - y2) + x2 * x2 * (y3 - y1) + x1 * x1 * (y2 - y3)) / denom;

  if (!Number.isFinite(a) || !Number.isFinite(b) || a >= -1e-18) {
    return x2;
  }
  const vertex = -b / (2 * a);
  if (vertex < x1 || vertex > x3) {
    return x2;
  }
  return vertex;
}

function estimateDirectHalfMax(
  x: readonly number[],
  y: readonly number[],
  peakIdx: number,
  leftLimitIdx: number,
  rightLimitIdx: number,
  localBaseline: number,
): {
  fwhmDeg: number;
  amplitude: number;
  centerDeg: number;
} {
  const peakHeight = Math.max(1e-12, y[peakIdx] - localBaseline);
  const halfVal = localBaseline + 0.5 * peakHeight;

  let leftHalfX = x[leftLimitIdx];
  let foundLeft = false;
  for (let i = peakIdx; i > leftLimitIdx; i -= 1) {
    if (y[i] >= halfVal && y[i - 1] <= halfVal) {
      const dy = y[i] - y[i - 1];
      const frac = Math.abs(dy) > 1e-12 ? (halfVal - y[i - 1]) / dy : 0.5;
      leftHalfX = x[i - 1] + frac * (x[i] - x[i - 1]);
      foundLeft = true;
      break;
    }
  }
  if (!foundLeft) {
    leftHalfX = x[leftLimitIdx];
  }

  let rightHalfX = x[rightLimitIdx];
  let foundRight = false;
  for (let i = peakIdx; i < rightLimitIdx; i += 1) {
    if (y[i] >= halfVal && y[i + 1] <= halfVal) {
      const dy = y[i] - y[i + 1];
      const frac = Math.abs(dy) > 1e-12 ? (y[i] - halfVal) / dy : 0.5;
      rightHalfX = x[i] + frac * (x[i + 1] - x[i]);
      foundRight = true;
      break;
    }
  }
  if (!foundRight) {
    rightHalfX = x[rightLimitIdx];
  }

  const fwhmDeg = Math.max(
    1e-4,
    foundLeft && foundRight
      ? rightHalfX - leftHalfX
      : foundLeft
        ? 2 * (x[peakIdx] - leftHalfX)
        : foundRight
          ? 2 * (rightHalfX - x[peakIdx])
          : rightHalfX - leftHalfX,
  );
  const centerDeg =
    foundLeft || foundRight
      ? estimateParabolicApex(x, y, peakIdx)
      : x[peakIdx];

  return {
    fwhmDeg,
    amplitude: peakHeight,
    centerDeg,
  };
}

function solveLinearSystemSmall(
  aIn: readonly number[][],
  bIn: readonly number[],
): number[] | null {
  const n = bIn.length;
  const a = aIn.map((row) => [...row]);
  const b = [...bIn];

  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let maxAbs = Math.abs(a[col][col]);
    for (let row = col + 1; row < n; row += 1) {
      const val = Math.abs(a[row][col]);
      if (val > maxAbs) {
        maxAbs = val;
        pivotRow = row;
      }
    }
    if (!Number.isFinite(maxAbs) || maxAbs < 1e-16) {
      return null;
    }
    if (pivotRow !== col) {
      const tmpRow = a[col];
      a[col] = a[pivotRow];
      a[pivotRow] = tmpRow;
      const tmpB = b[col];
      b[col] = b[pivotRow];
      b[pivotRow] = tmpB;
    }

    const pivot = a[col][col];
    for (let j = col; j < n; j += 1) {
      a[col][j] /= pivot;
    }
    b[col] /= pivot;

    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = a[row][col];
      if (factor === 0) continue;
      for (let j = col; j < n; j += 1) {
        a[row][j] -= factor * a[col][j];
      }
      b[row] -= factor * b[col];
    }
  }

  for (let i = 0; i < n; i += 1) {
    if (!Number.isFinite(b[i])) return null;
  }
  return b;
}

interface PeakProfileParams {
  amp: number;
  x0: number;
  fwhm: number;
  eta: number;
  b0: number;
}

function evaluateProfilePoint(x: number, p: PeakProfileParams): number {
  const u = (2 * (x - p.x0)) / p.fwhm;
  const u2 = u * u;
  const g = Math.exp(-LN_2 * u2);
  const l = 1 / (1 + u2);
  return p.b0 + p.amp * (p.eta * l + (1 - p.eta) * g);
}

function computeSse(
  xs: readonly number[],
  ys: readonly number[],
  p: PeakProfileParams,
): number {
  let sse = 0;
  for (let i = 0; i < xs.length; i += 1) {
    const err = ys[i] - evaluateProfilePoint(xs[i], p);
    sse += err * err;
  }
  return sse;
}

function computeR2(ys: readonly number[], sse: number): number {
  const n = ys.length;
  if (n < 2) return 0;
  let sum = 0;
  for (let i = 0; i < n; i += 1) sum += ys[i];
  const mean = sum / n;
  let sst = 0;
  for (let i = 0; i < n; i += 1) {
    const d = ys[i] - mean;
    sst += d * d;
  }
  if (sst <= 1e-18) return sse <= 1e-18 ? 1 : 0;
  return Math.max(-1, Math.min(1, 1 - sse / sst));
}

function clampProfileParams(
  p: PeakProfileParams,
  bounds: {
    ampMin: number;
    ampMax: number;
    x0Min: number;
    x0Max: number;
    fwhmMin: number;
    fwhmMax: number;
    b0Min: number;
    b0Max: number;
    fixedEta: number | null;
  },
): PeakProfileParams {
  return {
    amp: Math.min(bounds.ampMax, Math.max(bounds.ampMin, p.amp)),
    x0: Math.min(bounds.x0Max, Math.max(bounds.x0Min, p.x0)),
    fwhm: Math.min(bounds.fwhmMax, Math.max(bounds.fwhmMin, p.fwhm)),
    eta:
      bounds.fixedEta !== null
        ? bounds.fixedEta
        : Math.min(1, Math.max(0, p.eta)),
    b0: Math.min(bounds.b0Max, Math.max(bounds.b0Min, p.b0)),
  };
}

function runLevenbergMarquardtSingle(
  xs: readonly number[],
  ys: readonly number[],
  initial: PeakProfileParams,
  bounds: {
    ampMin: number;
    ampMax: number;
    x0Min: number;
    x0Max: number;
    fwhmMin: number;
    fwhmMax: number;
    b0Min: number;
    b0Max: number;
    fixedEta: number | null;
  },
): {
  params: PeakProfileParams;
  sse: number;
  r2: number;
  converged: boolean;
} {
  const fitEta = bounds.fixedEta === null;
  const dim = fitEta ? 5 : 4;
  let current = clampProfileParams(initial, bounds);
  let currentSse = computeSse(xs, ys, current);
  let lambda = 1e-3;
  let converged = false;

  for (let iter = 0; iter < 60; iter += 1) {
    const jtj: number[][] = Array.from({ length: dim }, () =>
      new Array<number>(dim).fill(0),
    );
    const jtr = new Array<number>(dim).fill(0);

    for (let i = 0; i < xs.length; i += 1) {
      const u = (2 * (xs[i] - current.x0)) / current.fwhm;
      const u2 = u * u;
      const g = Math.exp(-LN_2 * u2);
      const l = 1 / (1 + u2);
      const phi = current.eta * l + (1 - current.eta) * g;
      const yHat = current.b0 + current.amp * phi;
      const r = ys[i] - yHat;

      const dPhiFactor = current.eta * l * l + (1 - current.eta) * LN_2 * g;
      const dAmp = phi;
      const dX0 = ((4 * current.amp * u) / current.fwhm) * dPhiFactor;
      const dFwhm = ((2 * current.amp * u2) / current.fwhm) * dPhiFactor;
      const dB0 = 1;

      const grad = fitEta
        ? [dAmp, dX0, dFwhm, current.amp * (l - g), dB0]
        : [dAmp, dX0, dFwhm, dB0];

      for (let a = 0; a < dim; a += 1) {
        jtr[a] += grad[a] * r;
        for (let b = a; b < dim; b += 1) {
          jtj[a][b] += grad[a] * grad[b];
        }
      }
    }

    for (let a = 0; a < dim; a += 1) {
      for (let b = 0; b < a; b += 1) {
        jtj[a][b] = jtj[b][a];
      }
    }

    let accepted = false;
    for (let trial = 0; trial < 8; trial += 1) {
      const damped = jtj.map((row, rIdx) =>
        row.map((val, cIdx) =>
          rIdx === cIdx ? val + lambda * Math.max(val, 1e-6) : val,
        ),
      );
      const step = solveLinearSystemSmall(damped, jtr);
      if (!step) {
        lambda *= 10;
        continue;
      }

      const rawCandidate: PeakProfileParams = fitEta
        ? {
            amp: current.amp + step[0],
            x0: current.x0 + step[1],
            fwhm: current.fwhm + step[2],
            eta: current.eta + step[3],
            b0: current.b0 + step[4],
          }
        : {
            amp: current.amp + step[0],
            x0: current.x0 + step[1],
            fwhm: current.fwhm + step[2],
            eta: current.eta,
            b0: current.b0 + step[3],
          };

      const candidate = clampProfileParams(rawCandidate, bounds);
      const candSse = computeSse(xs, ys, candidate);

      if (Number.isFinite(candSse) && candSse <= currentSse) {
        const relImprovement =
          currentSse > 1e-18 ? (currentSse - candSse) / currentSse : 0;
        const maxStep = step.reduce((m, s) => Math.max(m, Math.abs(s)), 0);
        current = candidate;
        currentSse = candSse;
        lambda = Math.max(1e-7, lambda * 0.3);
        accepted = true;
        if (relImprovement < 1e-9 || maxStep < 1e-7) {
          converged = true;
        }
        break;
      }

      lambda = Math.min(1e8, lambda * 5);
    }

    if (converged) break;
    if (!accepted && lambda >= 1e7) break;
  }

  const r2 = computeR2(ys, currentSse);
  if (r2 >= FIT_CONVERGENCE_R2_MIN) {
    converged = true;
  }

  return {
    params: current,
    sse: currentSse,
    r2,
    converged,
  };
}

function fitLocalPeakProfile(
  twoThetaDeg: readonly number[],
  intensityCorrected: readonly number[],
  peakIndices: readonly number[],
  peakPos: number,
  profile: XrdPeakProfile,
  baselineMethod: XrdBaselineMethod,
  medianStepDeg: number,
): {
  twoThetaDeg: number;
  intensityNet: number;
  fwhmDeg: number;
  eta: number;
  fitR2: number;
  fitMethod: 'profile_fit' | 'direct_interpolation';
  integratedArea: number;
  fitWindowDeg: [number, number];
  fittedCurve: { twoThetaDeg: number[]; intensityNet: number[] };
} {
  const n = twoThetaDeg.length;
  const peakIdx = peakIndices[peakPos];
  const peakAngle = twoThetaDeg[peakIdx];

  // Limite pela esquerda/direita até o vale com o pico adjacente mais próximo
  let valleyLeftIdx = 0;
  if (peakPos > 0) {
    const prevIdx = peakIndices[peakPos - 1];
    let minIdx = prevIdx;
    for (let k = prevIdx + 1; k < peakIdx; k += 1) {
      if (intensityCorrected[k] < intensityCorrected[minIdx]) {
        minIdx = k;
      }
    }
    valleyLeftIdx = minIdx;
  }

  let valleyRightIdx = n - 1;
  if (peakPos < peakIndices.length - 1) {
    const nextIdx = peakIndices[peakPos + 1];
    let minIdx = peakIdx;
    for (let k = peakIdx + 1; k <= nextIdx; k += 1) {
      if (intensityCorrected[k] < intensityCorrected[minIdx]) {
        minIdx = k;
      }
    }
    valleyRightIdx = minIdx;
  }

  // Estimativa preliminar de FWHM em uma busca ampla limitada pelos vales
  let preliminaryLeft = valleyLeftIdx;
  while (
    preliminaryLeft < peakIdx &&
    peakAngle - twoThetaDeg[preliminaryLeft] > 3.5
  ) {
    preliminaryLeft += 1;
  }
  let preliminaryRight = valleyRightIdx;
  while (
    preliminaryRight > peakIdx &&
    twoThetaDeg[preliminaryRight] - peakAngle > 3.5
  ) {
    preliminaryRight -= 1;
  }

  let localMinPrelim = intensityCorrected[preliminaryLeft];
  for (let i = preliminaryLeft + 1; i <= preliminaryRight; i += 1) {
    if (intensityCorrected[i] < localMinPrelim) {
      localMinPrelim = intensityCorrected[i];
    }
  }
  const b0Prelim = baselineMethod === 'none' ? localMinPrelim : Math.max(0, localMinPrelim);
  const directPrelim = estimateDirectHalfMax(
    twoThetaDeg,
    intensityCorrected,
    peakIdx,
    preliminaryLeft,
    preliminaryRight,
    b0Prelim,
  );

  const halfWinDeg = Math.min(3.5, Math.max(3.5 * directPrelim.fwhmDeg, 0.45));
  let leftIdx = peakIdx;
  while (
    leftIdx > valleyLeftIdx &&
    peakAngle - twoThetaDeg[leftIdx - 1] <= halfWinDeg
  ) {
    leftIdx -= 1;
  }
  let rightIdx = peakIdx;
  while (
    rightIdx < valleyRightIdx &&
    twoThetaDeg[rightIdx + 1] - peakAngle <= halfWinDeg
  ) {
    rightIdx += 1;
  }

  // Garante mínimo de pontos dentro dos vales se o passo angular for largo
  while (rightIdx - leftIdx + 1 < 6 && (leftIdx > valleyLeftIdx || rightIdx < valleyRightIdx)) {
    if (leftIdx > valleyLeftIdx) leftIdx -= 1;
    if (rightIdx - leftIdx + 1 >= 6) break;
    if (rightIdx < valleyRightIdx) rightIdx += 1;
  }

  const xs = twoThetaDeg.slice(leftIdx, rightIdx + 1);
  const ys = intensityCorrected.slice(leftIdx, rightIdx + 1);
  const winSpan = Math.max(1e-4, xs[xs.length - 1] - xs[0]);

  let minWinY = ys[0];
  let maxWinY = ys[0];
  for (let i = 1; i < ys.length; i += 1) {
    if (ys[i] < minWinY) minWinY = ys[i];
    if (ys[i] > maxWinY) maxWinY = ys[i];
  }

  const b0Init =
    baselineMethod === 'none'
      ? Math.min(ys[0], ys[ys.length - 1])
      : 0;
  const direct = estimateDirectHalfMax(
    twoThetaDeg,
    intensityCorrected,
    peakIdx,
    leftIdx,
    rightIdx,
    b0Init,
  );

  const fitWindowDeg: [number, number] = [xs[0], xs[xs.length - 1]];
  const fixedEta =
    profile === 'gaussian' ? 0 : profile === 'lorentzian' ? 1 : null;
  const minParamNeeded = fixedEta === null ? 6 : 5;

  if (xs.length >= minParamNeeded) {
    const ampInit = Math.max(1e-9, intensityCorrected[peakIdx] - b0Init);
    const maxShift = Math.max(0.5 * direct.fwhmDeg, 2 * medianStepDeg);
    let x0Min = Math.max(xs[0], peakAngle - maxShift);
    let x0Max = Math.min(xs[xs.length - 1], peakAngle + maxShift);
    if (x0Min > x0Max) {
      x0Min = Math.min(peakAngle, xs[0]);
      x0Max = Math.max(peakAngle, xs[xs.length - 1]);
    }
    const bounds = {
      ampMin: 0.1 * ampInit,
      ampMax: 3.0 * Math.max(ampInit, maxWinY - minWinY),
      x0Min,
      x0Max,
      fwhmMin: Math.max(1e-4, 0.15 * medianStepDeg),
      fwhmMax: Math.max(direct.fwhmDeg * 2, 1.5 * winSpan),
      b0Min:
        baselineMethod === 'none'
          ? minWinY - 0.1 * ampInit
          : -0.08 * ampInit,
      b0Max:
        baselineMethod === 'none'
          ? maxWinY
          : 0.08 * ampInit,
      fixedEta,
    };

    const etaSeeds = fixedEta !== null ? [fixedEta] : [0.5, 0.15, 0.85];
    let bestFit = runLevenbergMarquardtSingle(
      xs,
      ys,
      {
        amp: ampInit,
        x0: direct.centerDeg,
        fwhm: direct.fwhmDeg,
        eta: etaSeeds[0],
        b0: b0Init,
      },
      bounds,
    );

    if (fixedEta === null && bestFit.r2 < 0.98) {
      for (let s = 1; s < etaSeeds.length; s += 1) {
        const candidateFit = runLevenbergMarquardtSingle(
          xs,
          ys,
          {
            amp: ampInit,
            x0: direct.centerDeg,
            fwhm: direct.fwhmDeg,
            eta: etaSeeds[s],
            b0: b0Init,
          },
          bounds,
        );
        if (candidateFit.sse < bestFit.sse) {
          bestFit = candidateFit;
        }
      }
    }

    const p = bestFit.params;
    const isValid =
      bestFit.converged &&
      Number.isFinite(bestFit.r2) &&
      bestFit.r2 >= FIT_CONVERGENCE_R2_MIN &&
      Number.isFinite(p.fwhm) &&
      p.fwhm > 0 &&
      Number.isFinite(p.x0) &&
      Number.isFinite(p.amp) &&
      p.amp > 0;

    if (isValid) {
      const curveY = xs.map((x) => evaluateProfilePoint(x, p));
      const areaFactor = p.eta * Math.PI + (1 - p.eta) * SQRT_PI_OVER_LN2;
      const integratedArea = 0.5 * p.amp * p.fwhm * areaFactor;

      return {
        twoThetaDeg: p.x0,
        intensityNet: p.amp,
        fwhmDeg: p.fwhm,
        eta: p.eta,
        fitR2: bestFit.r2,
        fitMethod: 'profile_fit',
        integratedArea,
        fitWindowDeg,
        fittedCurve: {
          twoThetaDeg: xs,
          intensityNet: curveY,
        },
      };
    }
  }

  // Fallback para interpolação direta da meia altura
  const fallbackEta = fixedEta ?? 0.5;
  const fallbackCurve = xs.map((x) =>
    evaluateProfilePoint(x, {
      amp: direct.amplitude,
      x0: direct.centerDeg,
      fwhm: direct.fwhmDeg,
      eta: fallbackEta,
      b0: b0Init,
    }),
  );
  const fallbackSse = computeSse(xs, ys, {
    amp: direct.amplitude,
    x0: direct.centerDeg,
    fwhm: direct.fwhmDeg,
    eta: fallbackEta,
    b0: b0Init,
  });
  const fallbackR2 = Math.max(0, computeR2(ys, fallbackSse));
  const areaFactor = fallbackEta * Math.PI + (1 - fallbackEta) * SQRT_PI_OVER_LN2;

  return {
    twoThetaDeg: direct.centerDeg,
    intensityNet: direct.amplitude,
    fwhmDeg: direct.fwhmDeg,
    eta: fallbackEta,
    fitR2: fallbackR2,
    fitMethod: 'direct_interpolation',
    integratedArea: 0.5 * direct.amplitude * direct.fwhmDeg * areaFactor,
    fitWindowDeg,
    fittedCurve: {
      twoThetaDeg: xs,
      intensityNet: fallbackCurve,
    },
  };
}

interface PeakFitOutput {
  twoThetaDeg: number;
  intensityNet: number;
  fwhmDeg: number;
  eta: number;
  fitR2: number;
  fitMethod: 'profile_fit' | 'direct_interpolation';
  integratedArea: number;
  fitWindowDeg: [number, number];
  fittedCurve: { twoThetaDeg: number[]; intensityNet: number[] };
}

interface ClusterPeakComponent {
  amp: number;
  x0: number;
  fwhm: number;
  eta: number;
}

interface ClusterPeakBounds {
  ampMin: number;
  ampMax: number;
  x0Min: number;
  x0Max: number;
  fwhmMin: number;
  fwhmMax: number;
}

function findValleyIndexBetween(
  values: readonly number[],
  leftIdx: number,
  rightIdx: number,
): number {
  let minIdx = leftIdx;
  for (let k = leftIdx + 1; k <= rightIdx; k += 1) {
    if (values[k] < values[minIdx]) {
      minIdx = k;
    }
  }
  return minIdx;
}

function estimatePeakPreliminaryFwhm(
  twoThetaDeg: readonly number[],
  intensityCorrected: readonly number[],
  peakIndices: readonly number[],
  pos: number,
  baselineMethod: XrdBaselineMethod,
): { fwhmDeg: number; centerDeg: number } {
  const n = twoThetaDeg.length;
  const peakIdx = peakIndices[pos];
  const peakAngle = twoThetaDeg[peakIdx];

  let leftIdx = pos > 0 ? findValleyIndexBetween(intensityCorrected, peakIndices[pos - 1], peakIdx) : 0;
  let rightIdx =
    pos < peakIndices.length - 1
      ? findValleyIndexBetween(intensityCorrected, peakIdx, peakIndices[pos + 1])
      : n - 1;

  while (leftIdx < peakIdx && peakAngle - twoThetaDeg[leftIdx] > 3.5) {
    leftIdx += 1;
  }
  while (rightIdx > peakIdx && twoThetaDeg[rightIdx] - peakAngle > 3.5) {
    rightIdx -= 1;
  }

  let localMin = intensityCorrected[leftIdx];
  for (let i = leftIdx + 1; i <= rightIdx; i += 1) {
    if (intensityCorrected[i] < localMin) localMin = intensityCorrected[i];
  }
  const b0 = baselineMethod === 'none' ? localMin : Math.max(0, localMin);
  const direct = estimateDirectHalfMax(
    twoThetaDeg,
    intensityCorrected,
    peakIdx,
    leftIdx,
    rightIdx,
    b0,
  );
  return {
    fwhmDeg: Math.min(2.5, Math.max(0.05, direct.fwhmDeg)),
    centerDeg: direct.centerDeg,
  };
}

function groupPeaksIntoClusters(
  twoThetaDeg: readonly number[],
  peakIndices: readonly number[],
  estFwhms: readonly number[],
): number[][] {
  const clusters: number[][] = [];
  if (peakIndices.length === 0) return clusters;

  let currentCluster: number[] = [0];
  for (let p = 1; p < peakIndices.length; p += 1) {
    const prevPos = p - 1;
    const sepDeg =
      twoThetaDeg[peakIndices[p]] - twoThetaDeg[peakIndices[prevPos]];
    const overlapThreshold = Math.max(
      CLUSTER_PROXIMITY_DEG,
      CLUSTER_FWHM_FACTOR * Math.max(estFwhms[prevPos], estFwhms[p]),
    );
    if (sepDeg < overlapThreshold && currentCluster.length < CLUSTER_MAX_SIZE) {
      currentCluster.push(p);
    } else {
      clusters.push(currentCluster);
      currentCluster = [p];
    }
  }
  clusters.push(currentCluster);
  return clusters;
}

function evaluateClusterPoint(
  x: number,
  components: readonly ClusterPeakComponent[],
  b0: number,
): number {
  let sum = b0;
  for (let k = 0; k < components.length; k += 1) {
    const c = components[k];
    const u = (2 * (x - c.x0)) / c.fwhm;
    const u2 = u * u;
    const g = Math.exp(-LN_2 * u2);
    const l = 1 / (1 + u2);
    sum += c.amp * (c.eta * l + (1 - c.eta) * g);
  }
  return sum;
}

function computeClusterSse(
  xs: readonly number[],
  ys: readonly number[],
  components: readonly ClusterPeakComponent[],
  b0: number,
): number {
  let sse = 0;
  for (let i = 0; i < xs.length; i += 1) {
    const err = ys[i] - evaluateClusterPoint(xs[i], components, b0);
    sse += err * err;
  }
  return sse;
}

function clampClusterParams(
  components: readonly ClusterPeakComponent[],
  b0: number,
  compBounds: readonly ClusterPeakBounds[],
  b0Min: number,
  b0Max: number,
  fixedEta: number | null,
): { components: ClusterPeakComponent[]; b0: number } {
  const clampedComps = components.map((c, k) => {
    const b = compBounds[k];
    return {
      amp: Math.min(b.ampMax, Math.max(b.ampMin, c.amp)),
      x0: Math.min(b.x0Max, Math.max(b.x0Min, c.x0)),
      fwhm: Math.min(b.fwhmMax, Math.max(b.fwhmMin, c.fwhm)),
      eta: fixedEta !== null ? fixedEta : Math.min(1, Math.max(0, c.eta)),
    };
  });
  return {
    components: clampedComps,
    b0: Math.min(b0Max, Math.max(b0Min, b0)),
  };
}

function runLevenbergMarquardtCluster(
  xs: readonly number[],
  ys: readonly number[],
  initialComps: readonly ClusterPeakComponent[],
  initialB0: number,
  compBounds: readonly ClusterPeakBounds[],
  b0Min: number,
  b0Max: number,
  fixedEta: number | null,
): {
  components: ClusterPeakComponent[];
  b0: number;
  sse: number;
  r2: number;
  converged: boolean;
} {
  const m = initialComps.length;
  const fitEta = fixedEta === null;
  const perPeakDim = fitEta ? 4 : 3;
  const dim = m * perPeakDim + 1;

  let state = clampClusterParams(
    initialComps,
    initialB0,
    compBounds,
    b0Min,
    b0Max,
    fixedEta,
  );
  let currentSse = computeClusterSse(xs, ys, state.components, state.b0);
  let lambda = 1e-3;
  let converged = false;

  for (let iter = 0; iter < 80; iter += 1) {
    const jtj: number[][] = Array.from({ length: dim }, () =>
      new Array<number>(dim).fill(0),
    );
    const jtr = new Array<number>(dim).fill(0);
    const grad = new Array<number>(dim).fill(0);

    for (let i = 0; i < xs.length; i += 1) {
      const xi = xs[i];
      let yHat = state.b0;

      for (let k = 0; k < m; k += 1) {
        const c = state.components[k];
        const u = (2 * (xi - c.x0)) / c.fwhm;
        const u2 = u * u;
        const g = Math.exp(-LN_2 * u2);
        const l = 1 / (1 + u2);
        const phi = c.eta * l + (1 - c.eta) * g;
        yHat += c.amp * phi;

        const dPhiFactor = c.eta * l * l + (1 - c.eta) * LN_2 * g;
        const baseIdx = k * perPeakDim;
        grad[baseIdx] = phi;
        grad[baseIdx + 1] = ((4 * c.amp * u) / c.fwhm) * dPhiFactor;
        grad[baseIdx + 2] = ((2 * c.amp * u2) / c.fwhm) * dPhiFactor;
        if (fitEta) {
          grad[baseIdx + 3] = c.amp * (l - g);
        }
      }
      grad[dim - 1] = 1;

      const r = ys[i] - yHat;
      for (let a = 0; a < dim; a += 1) {
        const ga = grad[a];
        if (ga === 0) continue;
        jtr[a] += ga * r;
        for (let b = a; b < dim; b += 1) {
          jtj[a][b] += ga * grad[b];
        }
      }
    }

    for (let a = 0; a < dim; a += 1) {
      for (let b = 0; b < a; b += 1) {
        jtj[a][b] = jtj[b][a];
      }
    }

    let accepted = false;
    for (let trial = 0; trial < 8; trial += 1) {
      const damped = jtj.map((row, rIdx) =>
        row.map((val, cIdx) =>
          rIdx === cIdx ? val + lambda * Math.max(val, 1e-6) : val,
        ),
      );
      const step = solveLinearSystemSmall(damped, jtr);
      if (!step) {
        lambda *= 10;
        continue;
      }

      const rawComps: ClusterPeakComponent[] = state.components.map((c, k) => {
        const baseIdx = k * perPeakDim;
        return {
          amp: c.amp + step[baseIdx],
          x0: c.x0 + step[baseIdx + 1],
          fwhm: c.fwhm + step[baseIdx + 2],
          eta: fitEta ? c.eta + step[baseIdx + 3] : c.eta,
        };
      });
      const rawB0 = state.b0 + step[dim - 1];

      const candidate = clampClusterParams(
        rawComps,
        rawB0,
        compBounds,
        b0Min,
        b0Max,
        fixedEta,
      );
      const candSse = computeClusterSse(
        xs,
        ys,
        candidate.components,
        candidate.b0,
      );

      if (Number.isFinite(candSse) && candSse <= currentSse) {
        const relImprovement =
          currentSse > 1e-18 ? (currentSse - candSse) / currentSse : 0;
        const maxStep = step.reduce((mx, s) => Math.max(mx, Math.abs(s)), 0);
        state = candidate;
        currentSse = candSse;
        lambda = Math.max(1e-7, lambda * 0.3);
        accepted = true;
        if (relImprovement < 1e-9 || maxStep < 1e-7) {
          converged = true;
        }
        break;
      }

      lambda = Math.min(1e8, lambda * 5);
    }

    if (converged) break;
    if (!accepted && lambda >= 1e7) break;
  }

  const r2 = computeR2(ys, currentSse);
  if (r2 >= FIT_CONVERGENCE_R2_MIN) {
    converged = true;
  }

  return {
    components: state.components,
    b0: state.b0,
    sse: currentSse,
    r2,
    converged,
  };
}

function fitPeakClusterProfile(
  twoThetaDeg: readonly number[],
  intensityCorrected: readonly number[],
  peakIndices: readonly number[],
  clusterPositions: readonly number[],
  prelimFwhms: readonly number[],
  prelimCenters: readonly number[],
  profile: XrdPeakProfile,
  baselineMethod: XrdBaselineMethod,
  medianStepDeg: number,
): PeakFitOutput[] {
  const n = twoThetaDeg.length;
  const firstPos = clusterPositions[0];
  const lastPos = clusterPositions[clusterPositions.length - 1];
  const firstPeakIdx = peakIndices[firstPos];
  const lastPeakIdx = peakIndices[lastPos];
  const firstAngle = twoThetaDeg[firstPeakIdx];
  const lastAngle = twoThetaDeg[lastPeakIdx];

  const valleyLeftIdx =
    firstPos > 0
      ? findValleyIndexBetween(
          intensityCorrected,
          peakIndices[firstPos - 1],
          firstPeakIdx,
        )
      : 0;
  const valleyRightIdx =
    lastPos < peakIndices.length - 1
      ? findValleyIndexBetween(
          intensityCorrected,
          lastPeakIdx,
          peakIndices[lastPos + 1],
        )
      : n - 1;

  const leftHalfWin = Math.min(3.5, Math.max(3.5 * prelimFwhms[firstPos], 0.5));
  const rightHalfWin = Math.min(3.5, Math.max(3.5 * prelimFwhms[lastPos], 0.5));

  let leftIdx = firstPeakIdx;
  while (
    leftIdx > valleyLeftIdx &&
    firstAngle - twoThetaDeg[leftIdx - 1] <= leftHalfWin
  ) {
    leftIdx -= 1;
  }
  let rightIdx = lastPeakIdx;
  while (
    rightIdx < valleyRightIdx &&
    twoThetaDeg[rightIdx + 1] - lastAngle <= rightHalfWin
  ) {
    rightIdx += 1;
  }

  const xs = twoThetaDeg.slice(leftIdx, rightIdx + 1);
  const ys = intensityCorrected.slice(leftIdx, rightIdx + 1);
  const winSpan = Math.max(1e-4, xs[xs.length - 1] - xs[0]);

  let minWinY = ys[0];
  let maxWinY = ys[0];
  for (let i = 1; i < ys.length; i += 1) {
    if (ys[i] < minWinY) minWinY = ys[i];
    if (ys[i] > maxWinY) maxWinY = ys[i];
  }

  const b0Init =
    baselineMethod === 'none' ? Math.min(ys[0], ys[ys.length - 1]) : 0;
  const maxWinAmp = Math.max(1e-9, maxWinY - b0Init);

  const fixedEta =
    profile === 'gaussian' ? 0 : profile === 'lorentzian' ? 1 : null;
  const m = clusterPositions.length;
  const minParamNeeded = m * (fixedEta === null ? 4 : 3) + 2;

  if (xs.length >= minParamNeeded) {
    const initialComps: ClusterPeakComponent[] = [];
    const compBounds: ClusterPeakBounds[] = [];

    for (let k = 0; k < m; k += 1) {
      const pos = clusterPositions[k];
      const idx = peakIndices[pos];
      const angle = twoThetaDeg[idx];
      const estW = prelimFwhms[pos];
      const estCenter = prelimCenters[pos];
      const ampInit = Math.max(1e-9, 0.85 * (intensityCorrected[idx] - b0Init));

      const leftNeighbor =
        k > 0 ? twoThetaDeg[peakIndices[clusterPositions[k - 1]]] : xs[0];
      const rightNeighbor =
        k < m - 1
          ? twoThetaDeg[peakIndices[clusterPositions[k + 1]]]
          : xs[xs.length - 1];

      const midLeft = k > 0 ? 0.5 * (leftNeighbor + angle) : xs[0];
      const midRight =
        k < m - 1 ? 0.5 * (angle + rightNeighbor) : xs[xs.length - 1];
      const maxShift = Math.max(0.45 * estW, 2 * medianStepDeg);

      let x0Min = Math.max(midLeft + 0.01, angle - maxShift);
      let x0Max = Math.min(midRight - 0.01, angle + maxShift);
      if (x0Min > x0Max) {
        x0Min = Math.min(angle, midLeft);
        x0Max = Math.max(angle, midRight);
      }

      initialComps.push({
        amp: ampInit,
        x0: Math.min(x0Max, Math.max(x0Min, estCenter)),
        fwhm: estW,
        eta: fixedEta ?? 0.4,
      });

      compBounds.push({
        ampMin: 0.05 * ampInit,
        ampMax: 3.0 * maxWinAmp,
        x0Min,
        x0Max,
        fwhmMin: Math.max(1e-4, 0.15 * medianStepDeg),
        fwhmMax: Math.min(3.5, Math.max(estW * 2.5, 1.2 * winSpan)),
      });
    }

    const b0Min =
      baselineMethod === 'none' ? minWinY - 0.1 * maxWinAmp : -0.08 * maxWinAmp;
    const b0Max = baselineMethod === 'none' ? maxWinY : 0.08 * maxWinAmp;

    const etaSeeds = fixedEta !== null ? [fixedEta] : [0.4, 0.15, 0.75];
    let bestFit = runLevenbergMarquardtCluster(
      xs,
      ys,
      initialComps,
      b0Init,
      compBounds,
      b0Min,
      b0Max,
      fixedEta,
    );

    if (fixedEta === null && bestFit.r2 < 0.985) {
      for (let s = 1; s < etaSeeds.length; s += 1) {
        const seeded = initialComps.map((c) => ({ ...c, eta: etaSeeds[s] }));
        const cand = runLevenbergMarquardtCluster(
          xs,
          ys,
          seeded,
          b0Init,
          compBounds,
          b0Min,
          b0Max,
          fixedEta,
        );
        if (cand.sse < bestFit.sse) {
          bestFit = cand;
        }
      }
    }

    const allParamsValid = bestFit.components.every(
      (c) =>
        Number.isFinite(c.amp) &&
        c.amp > 0 &&
        Number.isFinite(c.x0) &&
        Number.isFinite(c.fwhm) &&
        c.fwhm > 0,
    );

    if (
      bestFit.converged &&
      Number.isFinite(bestFit.r2) &&
      bestFit.r2 >= FIT_CONVERGENCE_R2_MIN &&
      allParamsValid
    ) {
      const fitWindowDeg: [number, number] = [xs[0], xs[xs.length - 1]];

      return bestFit.components.map((comp) => {
        const localHalf = Math.max(1.5 * comp.fwhm, 0.25);
        const localYs: number[] = [];
        let localSse = 0;
        for (let i = 0; i < xs.length; i += 1) {
          if (Math.abs(xs[i] - comp.x0) <= localHalf) {
            localYs.push(ys[i]);
            const err =
              ys[i] - evaluateClusterPoint(xs[i], bestFit.components, bestFit.b0);
            localSse += err * err;
          }
        }
        const localR2 =
          localYs.length >= 5 ? computeR2(localYs, localSse) : bestFit.r2;

        const curveHalf = Math.max(3.0 * comp.fwhm, 0.45);
        const curveXs: number[] = [];
        const curveYs: number[] = [];
        for (let i = 0; i < xs.length; i += 1) {
          if (Math.abs(xs[i] - comp.x0) <= curveHalf) {
            curveXs.push(xs[i]);
            curveYs.push(
              evaluateProfilePoint(xs[i], {
                amp: comp.amp,
                x0: comp.x0,
                fwhm: comp.fwhm,
                eta: comp.eta,
                b0: bestFit.b0,
              }),
            );
          }
        }

        const areaFactor =
          comp.eta * Math.PI + (1 - comp.eta) * SQRT_PI_OVER_LN2;

        return {
          twoThetaDeg: comp.x0,
          intensityNet: comp.amp,
          fwhmDeg: comp.fwhm,
          eta: comp.eta,
          fitR2: localR2,
          fitMethod: 'profile_fit',
          integratedArea: 0.5 * comp.amp * comp.fwhm * areaFactor,
          fitWindowDeg,
          fittedCurve: {
            twoThetaDeg: curveXs,
            intensityNet: curveYs,
          },
        };
      });
    }
  }

  // Fallback para ajuste individual caso o cluster não convirja
  return clusterPositions.map((pos) =>
    fitLocalPeakProfile(
      twoThetaDeg,
      intensityCorrected,
      peakIndices,
      pos,
      profile,
      baselineMethod,
      medianStepDeg,
    ),
  );
}

function correctBroadeningDeg(
  fwhmObsDeg: number,
  instrumentalBroadeningDeg: number,
  mode: XrdBroadeningCorrection,
): number | null {
  if (instrumentalBroadeningDeg <= 0) {
    return fwhmObsDeg > 0 ? fwhmObsDeg : null;
  }
  if (fwhmObsDeg <= instrumentalBroadeningDeg) {
    return null;
  }
  if (mode === 'linear') {
    return fwhmObsDeg - instrumentalBroadeningDeg;
  }
  return Math.sqrt(
    fwhmObsDeg * fwhmObsDeg - instrumentalBroadeningDeg * instrumentalBroadeningDeg,
  );
}

function computeScherrerSummary(peaks: readonly XrdPeak[]): XrdScherrerSummary {
  const validPeaks = peaks.filter(
    (p): p is XrdPeak & { crystalliteSizeNm: number } =>
      p.crystalliteSizeNm !== null && Number.isFinite(p.crystalliteSizeNm),
  );
  if (validPeaks.length === 0) {
    return {
      validPeakCount: 0,
      meanNm: null,
      stdDevNm: null,
      weightedMeanNm: null,
      minNm: null,
      maxNm: null,
    };
  }

  const stats = computeDescriptiveStats(validPeaks.map((p) => p.crystalliteSizeNm));
  let weightSum = 0;
  let weightedSum = 0;
  for (const p of validPeaks) {
    const w = Math.max(0, p.intensityNet);
    weightSum += w;
    weightedSum += w * p.crystalliteSizeNm;
  }
  const weightedMeanNm =
    weightSum > 0 ? weightedSum / weightSum : stats.mean;

  return {
    validPeakCount: stats.count,
    meanNm: stats.mean,
    stdDevNm: stats.sampleStdDev,
    weightedMeanNm,
    minNm: stats.min,
    maxNm: stats.max,
  };
}

function computeWilliamsonHall(
  peaks: readonly XrdPeak[],
  wavelengthAngstrom: number,
  scherrerK: number,
  warnings: AnalysisWarning[],
): XrdWilliamsonHallResult {
  const eligible = peaks.filter(
    (p): p is XrdPeak & { fwhmCorrectedDeg: number } =>
      p.fwhmCorrectedDeg !== null &&
      p.fwhmCorrectedDeg > 0 &&
      p.fitR2 >= WH_PEAK_R2_MIN,
  );

  const rawPoints: XrdWilliamsonHallPoint[] = eligible.map((p) => {
    const thetaRad = (p.twoThetaDeg * 0.5) * DEG_TO_RAD;
    const betaRad = p.fwhmCorrectedDeg * DEG_TO_RAD;
    return {
      peakIndex: p.index,
      twoThetaDeg: p.twoThetaDeg,
      fourSinTheta: 4 * Math.sin(thetaRad),
      betaCosTheta: betaRad * Math.cos(thetaRad),
      yPredicted: null,
    };
  });

  if (eligible.length < WH_MIN_PEAKS) {
    return {
      applicable: false,
      reason: `São necessários pelo menos ${WH_MIN_PEAKS} picos válidos com R² ≥ 0,95 para o gráfico de Williamson-Hall (disponíveis: ${eligible.length}).`,
      crystalliteSizeNm: null,
      microstrain: null,
      microstrainPct: null,
      microstrainStdError: null,
      intercept: null,
      r2: null,
      pointCount: eligible.length,
      points: rawPoints,
      fitLine: [],
    };
  }

  const xs = rawPoints.map((pt) => pt.fourSinTheta);
  const ys = rawPoints.map((pt) => pt.betaCosTheta);

  let fit;
  try {
    fit = linearRegression(xs, ys);
  } catch {
    return {
      applicable: false,
      reason:
        'Dispersão angular insuficiente entre os picos para ajustar a reta de Williamson-Hall.',
      crystalliteSizeNm: null,
      microstrain: null,
      microstrainPct: null,
      microstrainStdError: null,
      intercept: null,
      r2: null,
      pointCount: eligible.length,
      points: rawPoints,
      fitLine: [],
    };
  }

  const points: XrdWilliamsonHallPoint[] = rawPoints.map((pt, i) => ({
    ...pt,
    yPredicted: fit.residuals[i]?.yPredicted ?? null,
  }));
  const fitLine = [
    { x: fit.range[0], y: fit.slope * fit.range[0] + fit.intercept },
    { x: fit.range[1], y: fit.slope * fit.range[1] + fit.intercept },
  ];

  if (!Number.isFinite(fit.intercept) || fit.intercept <= 0) {
    warnings.push({
      code: 'XRD_WH_NONPOSITIVE_INTERCEPT',
      level: 'warning',
      message:
        'O ajuste de Williamson-Hall resultou em intercepto ≤ 0; não é possível determinar D_WH fisicamente.',
    });
    return {
      applicable: false,
      reason:
        'Intercepto linear ≤ 0 (possível subestimação de alargamento instrumental ou dispersão excessiva).',
      crystalliteSizeNm: null,
      microstrain: fit.slope,
      microstrainPct: fit.slope * 100,
      microstrainStdError: fit.slopeStandardError,
      intercept: fit.intercept,
      r2: fit.r2,
      pointCount: fit.pointCount,
      points,
      fitLine,
    };
  }

  if (fit.slope < 0) {
    warnings.push({
      code: 'XRD_WH_NEGATIVE_STRAIN',
      level: 'info',
      message:
        'A inclinação de Williamson-Hall resultou negativa (ε < 0), indicando possível sobrecorreção instrumental ou anisotropia de forma.',
    });
  }

  if (fit.r2 < WH_LOW_R2_THRESHOLD) {
    warnings.push({
      code: 'XRD_WILLIAMSON_HALL_LOW_R2',
      level: 'warning',
      message: `Correlação linear baixa no gráfico de Williamson-Hall (R² = ${fit.r2.toFixed(3).replace('.', ',')} < 0,70): possível mistura de fases, anisotropia cristalográfica ou picos sobrepostos; D_WH e ε não são confiáveis.`,
    });
  }

  const crystalliteSizeNm = (scherrerK * wavelengthAngstrom) / (10 * fit.intercept);

  return {
    applicable: true,
    reason: null,
    crystalliteSizeNm,
    microstrain: fit.slope,
    microstrainPct: fit.slope * 100,
    microstrainStdError: fit.slopeStandardError,
    intercept: fit.intercept,
    r2: fit.r2,
    pointCount: fit.pointCount,
    points,
    fitLine,
  };
}

function buildEmptyResult(
  resolvedParams: ResolvedXrdParams,
  wavelengthAngstrom: number,
  radiationLabel: string,
  wasReversed: boolean,
  wasSorted: boolean,
  droppedCount: number,
  duplicateXCount: number,
  warnings: AnalysisWarning[],
): XrdResult {
  return {
    twoThetaDeg: [],
    intensityRaw: [],
    intensitySmoothed: [],
    baseline: [],
    intensityCorrected: [],
    baselineNormalized: [],
    intensityTotalNormalized: [],
    wavelengthAngstrom,
    radiationLabel,
    resolvedParams,
    peaks: [],
    scherrer: {
      validPeakCount: 0,
      meanNm: null,
      stdDevNm: null,
      weightedMeanNm: null,
      minNm: null,
      maxNm: null,
    },
    williamsonHall: {
      applicable: false,
      reason: 'Dados insuficientes para cálculo de Williamson-Hall.',
      crystalliteSizeNm: null,
      microstrain: null,
      microstrainPct: null,
      microstrainStdError: null,
      intercept: null,
      r2: null,
      pointCount: 0,
      points: [],
      fitLine: [],
    },
    crystallinityIndexPct: null,
    pointCount: 0,
    wasReversed,
    wasSorted,
    droppedCount,
    duplicateXCount,
    warnings,
  };
}

/**
 * Executa o pipeline científico completo de análise de Difração de Raios X (DRX):
 * sanitização, suavização opcional, linha de base SNIP/linear, índice de cristalinidade,
 * detecção e ajuste local de picos (Pseudo-Voigt / Gaussiano / Lorentziano),
 * Lei de Bragg, equação de Scherrer e gráfico de Williamson-Hall.
 */
export function computeXrd(input: XrdInput, params?: XrdParams): XrdResult {
  const warnings: AnalysisWarning[] = [];
  const resolved = resolveParams(params);
  const wavelengthInfo = resolveXrdWavelength(
    resolved.radiation,
    resolved.customWavelengthAngstrom,
  );

  if (wavelengthInfo.usedFallback) {
    warnings.push({
      code: 'XRD_INVALID_CUSTOM_WAVELENGTH',
      level: 'warning',
      message:
        'Comprimento de onda personalizado inválido ou ausente; adotado padrão Cu Kα₁ (1,5406 Å).',
    });
  }

  const normalized = normalizeXYSeries(input.rawTwoTheta, input.rawIntensity, {
    sortAscending: true,
    deduplicateX: 'average',
  });

  if (normalized.wasReversed || normalized.wasSorted) {
    warnings.push({
      code: 'XRD_TWO_THETA_SORTED',
      level: 'info',
      message:
        'Os dados de 2θ foram ordenados em ordem crescente antes da análise.',
    });
  }

  if (normalized.duplicateXCount > 0) {
    warnings.push({
      code: 'XRD_DUPLICATE_ANGLES_AVERAGED',
      level: 'info',
      message: `${normalized.duplicateXCount} ponto(s) com 2θ duplicado foram consolidados pela média das intensidades.`,
    });
  }

  let rangeMin = -Infinity;
  let rangeMax = Infinity;
  if (
    resolved.twoThetaRange !== null &&
    Number.isFinite(resolved.twoThetaRange[0]) &&
    Number.isFinite(resolved.twoThetaRange[1])
  ) {
    rangeMin = Math.min(resolved.twoThetaRange[0], resolved.twoThetaRange[1]);
    rangeMax = Math.max(resolved.twoThetaRange[0], resolved.twoThetaRange[1]);
  }

  const twoThetaDeg: number[] = [];
  const intensityRaw: number[] = [];
  let invalidAngleCount = 0;

  for (let i = 0; i < normalized.x.length; i += 1) {
    const angle = normalized.x[i];
    if (angle <= 0 || angle >= 180) {
      invalidAngleCount += 1;
      continue;
    }
    if (angle < rangeMin || angle > rangeMax) {
      continue;
    }
    twoThetaDeg.push(angle);
    intensityRaw.push(normalized.y[i]);
  }

  if (invalidAngleCount > 0) {
    warnings.push({
      code: 'XRD_INVALID_ANGLE_DROPPED',
      level: 'warning',
      message: `${invalidAngleCount} ponto(s) fora do domínio físico 0° < 2θ < 180° foram descartados.`,
    });
  }

  const n = twoThetaDeg.length;
  if (n < 3) {
    warnings.push({
      code: 'XRD_INSUFFICIENT_DATA',
      level: 'warning',
      message:
        'Pontos válidos insuficientes para análise de DRX na faixa selecionada (mínimo: 3 pontos).',
    });
    return buildEmptyResult(
      resolved,
      wavelengthInfo.wavelengthAngstrom,
      wavelengthInfo.label,
      normalized.wasReversed,
      normalized.wasSorted,
      normalized.droppedCount + invalidAngleCount,
      normalized.duplicateXCount,
      warnings,
    );
  }

  const intensitySmoothed = applyOptionalSmoothing(intensityRaw, resolved.smoothing);
  const baseline = computeBaselineVector(
    twoThetaDeg,
    intensitySmoothed,
    resolved.baselineMethod,
    resolved.snipIterations,
  );

  // Índice de cristalinidade por separação de halo amorfo via SNIP
  let crystallinityIndexPct: number | null = null;
  if (resolved.baselineMethod === 'snip') {
    let minSignal = intensitySmoothed[0];
    for (let i = 1; i < n; i += 1) {
      if (intensitySmoothed[i] < minSignal) minSignal = intensitySmoothed[i];
    }
    const crystIntegrand = new Array<number>(n);
    const totalIntegrand = new Array<number>(n);
    for (let i = 0; i < n; i += 1) {
      crystIntegrand[i] = Math.max(0, intensitySmoothed[i] - baseline[i]);
      totalIntegrand[i] = Math.max(0, intensitySmoothed[i] - minSignal);
    }
    const areaCryst = trapezoidalIntegral(twoThetaDeg, crystIntegrand);
    const areaTotal = trapezoidalIntegral(twoThetaDeg, totalIntegrand);
    if (areaTotal > 1e-12) {
      crystallinityIndexPct = Math.min(
        100,
        Math.max(0, (areaCryst / areaTotal) * 100),
      );
      warnings.push({
        code: 'XRD_CRYSTALLINITY_ESTIMATE',
        level: 'info',
        message:
          'O índice de cristalinidade (CI%) é uma estimativa semiquantitativa obtida pela razão de áreas após separação do halo amorfo via linha de base SNIP.',
      });
    }
  }

  let netRaw = new Array<number>(n);
  for (let i = 0; i < n; i += 1) {
    netRaw[i] = intensitySmoothed[i] - baseline[i];
  }

  if (resolved.stripKa2) {
    const ka2Lambda = getKa2WavelengthAngstrom(resolved.radiation);
    if (ka2Lambda !== null) {
      netRaw = stripKa2Rachinger(
        twoThetaDeg,
        netRaw,
        wavelengthInfo.wavelengthAngstrom,
        ka2Lambda,
        KA2_TO_KA1_INTENSITY_RATIO,
      );
      warnings.push({
        code: 'XRD_KA2_STRIPPED',
        level: 'info',
        message: `Contribuição Kα₂ (λ₂ = ${ka2Lambda.toFixed(5).replace('.', ',')} Å, razão 0,50) removida pelo método de Rachinger.`,
      });
    } else {
      warnings.push({
        code: 'XRD_KA2_STRIP_IGNORED',
        level: 'info',
        message: `Remoção de Kα₂ (Rachinger) ignorada porque a radiação selecionada (${wavelengthInfo.label}) não possui comprimento de onda Kα₂ definido.`,
      });
    }
  }

  let maxNetRaw = -Infinity;
  for (let i = 0; i < n; i += 1) {
    if (netRaw[i] > maxNetRaw) maxNetRaw = netRaw[i];
  }

  let normScale = 1;
  if (maxNetRaw > 0) {
    if (resolved.normalization === 'max100') {
      normScale = 100 / maxNetRaw;
    } else if (resolved.normalization === 'max1') {
      normScale = 1 / maxNetRaw;
    }
  }

  const intensityCorrected = netRaw.map((v) => v * normScale);
  const baselineNormalized = baseline.map((v) => v * normScale);
  const intensityTotalNormalized = intensitySmoothed.map((v) => v * normScale);

  const medianStepDeg = computeMedianStepDeg(twoThetaDeg);
  const peakIndices = detectPeakCandidateIndices(
    twoThetaDeg,
    intensityCorrected,
    resolved.minProminencePct,
    resolved.minPeakDistanceDeg,
    resolved.maxPeaks,
    medianStepDeg,
  );

  if (peakIndices.length === 0) {
    warnings.push({
      code: 'XRD_NO_PEAKS_DETECTED',
      level: 'warning',
      message:
        'Nenhum pico de difração significativo foi detectado acima dos limiares de proeminência e ruído.',
    });
  }

  // Estima larguras preliminares e agrupa picos vizinhos sobrepostos em clusters
  const prelimStats = peakIndices.map((_, pos) =>
    estimatePeakPreliminaryFwhm(
      twoThetaDeg,
      intensityCorrected,
      peakIndices,
      pos,
      resolved.baselineMethod,
    ),
  );
  const prelimFwhms = prelimStats.map((s) => s.fwhmDeg);
  const prelimCenters = prelimStats.map((s) => s.centerDeg);
  const clusters = groupPeaksIntoClusters(
    twoThetaDeg,
    peakIndices,
    prelimFwhms,
  );

  const fittedOutputs = new Array<PeakFitOutput>(peakIndices.length);
  for (const cluster of clusters) {
    if (cluster.length === 1) {
      const pos = cluster[0];
      fittedOutputs[pos] = fitLocalPeakProfile(
        twoThetaDeg,
        intensityCorrected,
        peakIndices,
        pos,
        resolved.peakProfile,
        resolved.baselineMethod,
        medianStepDeg,
      );
    } else {
      const clusterResults = fitPeakClusterProfile(
        twoThetaDeg,
        intensityCorrected,
        peakIndices,
        cluster,
        prelimFwhms,
        prelimCenters,
        resolved.peakProfile,
        resolved.baselineMethod,
        medianStepDeg,
      );
      for (let k = 0; k < cluster.length; k += 1) {
        fittedOutputs[cluster[k]] = clusterResults[k];
      }
    }
  }

  let fallbackCount = 0;
  let broadeningTooSmallCount = 0;
  let scherrerLimitExceededCount = 0;

  const rawPeaks: Omit<XrdPeak, 'relativeIntensityPct'>[] = peakIndices.map(
    (idx, pos) => {
      const fitted = fittedOutputs[pos];

      if (fitted.fitMethod === 'direct_interpolation') {
        fallbackCount += 1;
      }

      const thetaRad = (fitted.twoThetaDeg * 0.5) * DEG_TO_RAD;
      const sinTheta = Math.sin(thetaRad);
      const cosTheta = Math.cos(thetaRad);
      const dSpacingAngstrom =
        sinTheta > 1e-12
          ? wavelengthInfo.wavelengthAngstrom / (2 * sinTheta)
          : Infinity;

      const fwhmCorrectedDeg = correctBroadeningDeg(
        fitted.fwhmDeg,
        resolved.instrumentalBroadeningDeg,
        resolved.broadeningCorrection,
      );

      let crystalliteSizeNm: number | null = null;
      if (fwhmCorrectedDeg === null) {
        if (resolved.instrumentalBroadeningDeg > 0) {
          broadeningTooSmallCount += 1;
        }
      } else {
        const betaRad = fwhmCorrectedDeg * DEG_TO_RAD;
        if (betaRad > 1e-12 && cosTheta > 1e-12) {
          crystalliteSizeNm =
            (resolved.scherrerK * wavelengthInfo.wavelengthAngstrom) /
            (10 * betaRad * cosTheta);
          if (crystalliteSizeNm > SCHERRER_RELIABILITY_LIMIT_NM) {
            scherrerLimitExceededCount += 1;
          }
        }
      }

      return {
        index: idx,
        twoThetaDeg: fitted.twoThetaDeg,
        intensityNet: fitted.intensityNet,
        intensityTotal: intensityTotalNormalized[idx],
        dSpacingAngstrom,
        fwhmDeg: fitted.fwhmDeg,
        fwhmCorrectedDeg,
        eta: fitted.eta,
        fitR2: fitted.fitR2,
        fitMethod: fitted.fitMethod,
        profile: resolved.peakProfile,
        crystalliteSizeNm,
        integratedArea: fitted.integratedArea,
        fitWindowDeg: fitted.fitWindowDeg,
        fittedCurve: fitted.fittedCurve,
      };
    },
  );

  let maxPeakNet = 0;
  for (const p of rawPeaks) {
    if (p.intensityNet > maxPeakNet) maxPeakNet = p.intensityNet;
  }

  const peaks: XrdPeak[] = rawPeaks.map((p) => ({
    ...p,
    relativeIntensityPct:
      maxPeakNet > 0 ? (p.intensityNet / maxPeakNet) * 100 : 0,
  }));

  const overlapSuspectedPeaks = peaks.filter((p) => p.fitR2 < PEAK_OVERLAP_R2_MIN);
  if (overlapSuspectedPeaks.length > 0) {
    const angleList = overlapSuspectedPeaks
      .map((p) => `${p.twoThetaDeg.toFixed(2).replace('.', ',')}°`)
      .join(', ');
    warnings.push({
      code: 'XRD_PEAK_OVERLAP_SUSPECTED',
      level: 'warning',
      message: `Possível sobreposição ou assimetria detectada em ${overlapSuspectedPeaks.length} pico(s) com R² < 0,95 (${angleList}); esses picos foram excluídos da regressão de Williamson-Hall.`,
    });
  }

  if (fallbackCount > 0) {
    warnings.push({
      code: 'XRD_PEAK_FIT_FALLBACK',
      level: 'warning',
      message: `${fallbackCount} pico(s) apresentaram R² < 0,70 ou não convergiram no ajuste de perfil e utilizaram interpolação direta da meia altura.`,
    });
  }

  if (broadeningTooSmallCount > 0) {
    warnings.push({
      code: 'SCHERRER_BROADENING_TOO_SMALL',
      level: 'warning',
      message: `${broadeningTooSmallCount} pico(s) apresentaram FWHM observado menor ou igual ao alargamento instrumental B_inst (${resolved.instrumentalBroadeningDeg.toFixed(3).replace('.', ',')}°); o tamanho de cristalito de Scherrer foi marcado como indeterminado.`,
    });
  }

  if (scherrerLimitExceededCount > 0) {
    warnings.push({
      code: 'SCHERRER_LIMIT_EXCEEDED',
      level: 'info',
      message: `${scherrerLimitExceededCount} pico(s) resultaram em D > ${SCHERRER_RELIABILITY_LIMIT_NM} nm; a equação de Scherrer perde confiabilidade acima de ~100–150 nm e não separa a contribuição de microdeformação da rede.`,
    });
  }

  const scherrer = computeScherrerSummary(peaks);
  const williamsonHall = computeWilliamsonHall(
    peaks,
    wavelengthInfo.wavelengthAngstrom,
    resolved.scherrerK,
    warnings,
  );

  return {
    twoThetaDeg,
    intensityRaw,
    intensitySmoothed,
    baseline,
    intensityCorrected,
    baselineNormalized,
    intensityTotalNormalized,
    wavelengthAngstrom: wavelengthInfo.wavelengthAngstrom,
    radiationLabel: wavelengthInfo.label,
    resolvedParams: resolved,
    peaks,
    scherrer,
    williamsonHall,
    crystallinityIndexPct,
    pointCount: n,
    wasReversed: normalized.wasReversed,
    wasSorted: normalized.wasSorted,
    droppedCount: normalized.droppedCount + invalidAngleCount,
    duplicateXCount: normalized.duplicateXCount,
    warnings,
  };
}
