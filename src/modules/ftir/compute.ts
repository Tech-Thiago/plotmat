import {
  savitzkyGolay,
  trapezoidalIntegral,
} from '../../core/math/index.ts';
import { normalizeXYSeries } from '../../core/parser/normalize.ts';
import type { AnalysisWarning } from '../../core/types/index.ts';
import { suggestAssignments } from './assignments.ts';
import {
  defaultFtirParams,
  type FtirAtrCorrectionParams,
  type FtirBand,
  type FtirBandProfile,
  type FtirBandRatioParams,
  type FtirBandRatioResult,
  type FtirBaselineMethod,
  type FtirDetectedMode,
  type FtirInput,
  type FtirIntensityClass,
  type FtirNormalization,
  type FtirParams,
  type FtirResult,
  type FtirSmoothingParams,
  type FtirWidthClass,
  type ResolvedFtirParams,
} from './schema.ts';

const LN_2 = Math.LN2;
const SQRT_PI_OVER_LN2 = Math.sqrt(Math.PI / LN_2);
const TRANSMITTANCE_CLAMP_EPS = 1e-4;
const CO2_MIN_CM1 = 2280;
const CO2_MAX_CM1 = 2400;
const FIT_CONVERGENCE_R2_MIN = 0.7;
const BAND_OVERLAP_R2_MIN = 0.9;
const BAND_SATURATION_ABSORBANCE = 2.0;
const CLUSTER_PROXIMITY_CM1 = 80;
const CLUSTER_FWHM_FACTOR = 2.5;
const CLUSTER_MAX_SIZE = 6;
const MAX_SEARCH_HALF_CM1 = 450;
const MAX_FIT_HALF_CM1 = 500;
const MAX_FIT_FWHM_CM1 = 600;

function resolveParams(params?: FtirParams): ResolvedFtirParams {
  const atrIn: FtirAtrCorrectionParams | undefined = params?.atrCorrection;
  const refAtr =
    atrIn?.refWavenumberCm1 !== undefined &&
    Number.isFinite(atrIn.refWavenumberCm1) &&
    atrIn.refWavenumberCm1 > 0
      ? atrIn.refWavenumberCm1
      : defaultFtirParams.atrCorrection.refWavenumberCm1;

  const smoothing: FtirSmoothingParams = {
    enabled: params?.smoothing?.enabled ?? defaultFtirParams.smoothing.enabled,
    windowSize:
      params?.smoothing?.windowSize ?? defaultFtirParams.smoothing.windowSize,
    polyOrder:
      params?.smoothing?.polyOrder ?? defaultFtirParams.smoothing.polyOrder,
  };

  const bandRatioIn: FtirBandRatioParams | undefined = params?.bandRatio;
  const bandRatio: FtirBandRatioParams = {
    enabled: bandRatioIn?.enabled ?? defaultFtirParams.bandRatio.enabled,
    bandARange:
      bandRatioIn?.bandARange ?? defaultFtirParams.bandRatio.bandARange,
    bandBRange:
      bandRatioIn?.bandBRange ?? defaultFtirParams.bandRatio.bandBRange,
    mode: bandRatioIn?.mode ?? defaultFtirParams.bandRatio.mode,
  };

  const snipIterations =
    params?.snipIterations !== undefined &&
    Number.isFinite(params.snipIterations) &&
    params.snipIterations >= 1
      ? Math.round(params.snipIterations)
      : defaultFtirParams.snipIterations;

  const minProminencePct =
    params?.minProminencePct !== undefined &&
    Number.isFinite(params.minProminencePct) &&
    params.minProminencePct >= 0
      ? params.minProminencePct
      : defaultFtirParams.minProminencePct;

  const minBandDistanceCm1 =
    params?.minBandDistanceCm1 !== undefined &&
    Number.isFinite(params.minBandDistanceCm1) &&
    params.minBandDistanceCm1 >= 0
      ? params.minBandDistanceCm1
      : defaultFtirParams.minBandDistanceCm1;

  const maxBands =
    params?.maxBands !== undefined &&
    Number.isFinite(params.maxBands) &&
    params.maxBands >= 1
      ? Math.round(params.maxBands)
      : defaultFtirParams.maxBands;

  return {
    inputMode: params?.inputMode ?? defaultFtirParams.inputMode,
    displayMode: params?.displayMode ?? defaultFtirParams.displayMode,
    wavenumberRange:
      params?.wavenumberRange ?? defaultFtirParams.wavenumberRange,
    atrCorrection: {
      enabled: atrIn?.enabled ?? defaultFtirParams.atrCorrection.enabled,
      refWavenumberCm1: refAtr,
    },
    maskCo2: params?.maskCo2 ?? defaultFtirParams.maskCo2,
    baselineMethod: params?.baselineMethod ?? defaultFtirParams.baselineMethod,
    snipIterations,
    smoothing,
    normalization: params?.normalization ?? defaultFtirParams.normalization,
    referenceWavenumberCm1: params?.referenceWavenumberCm1,
    minProminencePct,
    minBandDistanceCm1,
    maxBands,
    bandProfile: params?.bandProfile ?? defaultFtirParams.bandProfile,
    bandRatio,
  };
}

function computeQuantileSorted(sortedValues: readonly number[], q: number): number {
  const n = sortedValues.length;
  if (n === 0) return 0;
  if (n === 1) return sortedValues[0];
  const pos = Math.max(0, Math.min(n - 1, q * (n - 1)));
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  if (lo === hi) return sortedValues[lo];
  const frac = pos - lo;
  return sortedValues[lo] + frac * (sortedValues[hi] - sortedValues[lo]);
}

function computeMedianStepCm1(wavenumberCm1: readonly number[]): number {
  const diffs: number[] = [];
  for (let i = 1; i < wavenumberCm1.length; i += 1) {
    const d = wavenumberCm1[i] - wavenumberCm1[i - 1];
    if (d > 1e-9 && Number.isFinite(d)) {
      diffs.push(d);
    }
  }
  if (diffs.length === 0) return 2;
  diffs.sort((a, b) => a - b);
  return computeQuantileSorted(diffs, 0.5);
}

function estimateNoiseSigmaMad(values: readonly number[]): number {
  const n = values.length;
  if (n < 4) return 0;
  const d2: number[] = [];
  for (let i = 1; i < n - 1; i += 1) {
    d2.push(values[i + 1] - 2 * values[i] + values[i - 1]);
  }
  d2.sort((a, b) => a - b);
  const med = computeQuantileSorted(d2, 0.5);
  const absDev = d2.map((v) => Math.abs(v - med)).sort((a, b) => a - b);
  const mad = computeQuantileSorted(absDev, 0.5);
  return mad / (0.6745 * Math.sqrt(6));
}

/**
 * Detecta automaticamente o modo de entrada (`transmittance_pct`, `transmittance_frac` ou `absorbance`)
 * a partir da distribuição estatística e assimetria das bandas no vetor `y`.
 */
export function detectFtirInputMode(values: readonly number[]): FtirDetectedMode {
  const n = values.length;
  if (n === 0) return 'absorbance';

  let countInPct = 0;
  let countInUnit = 0;
  for (let i = 0; i < n; i += 1) {
    const v = values[i];
    if (v >= 0 && v <= 105) countInPct += 1;
    if (v >= 0 && v <= 1.05) countInUnit += 1;
  }

  const sorted = [...values].sort((a, b) => a - b);
  const minVal = sorted[0];
  const maxVal = sorted[n - 1];
  const median = computeQuantileSorted(sorted, 0.5);
  const p05 = computeQuantileSorted(sorted, 0.05);
  const p95 = computeQuantileSorted(sorted, 0.95);

  const fracInPct = countInPct / n;
  const fracInUnit = countInUnit / n;

  if (fracInPct > 0.5 && (median > 15 || maxVal > 10)) {
    return 'transmittance_pct';
  }

  if (fracInUnit > 0.5 && median > 0.5) {
    const downwardSpan = median - p05;
    const upwardSpan = p95 - median;
    const downwardExt = median - minVal;
    const upwardExt = maxVal - median;
    if (
      downwardSpan > Math.max(upwardSpan, 1e-6) * 1.15 ||
      downwardExt > Math.max(upwardExt, 1e-6) * 1.25
    ) {
      return 'transmittance_frac';
    }
  }

  return 'absorbance';
}

function applyCo2Mask(
  wavenumberCm1: readonly number[],
  absorbance: readonly number[],
): { values: number[]; maskedCount: number } {
  const n = wavenumberCm1.length;
  const out = [...absorbance];

  let firstInIdx = -1;
  let lastInIdx = -1;
  for (let i = 0; i < n; i += 1) {
    if (wavenumberCm1[i] >= CO2_MIN_CM1 && wavenumberCm1[i] <= CO2_MAX_CM1) {
      if (firstInIdx === -1) firstInIdx = i;
      lastInIdx = i;
    }
  }

  if (firstInIdx === -1) {
    return { values: out, maskedCount: 0 };
  }

  const leftAnchorIdx = firstInIdx > 0 ? firstInIdx - 1 : -1;
  const rightAnchorIdx = lastInIdx < n - 1 ? lastInIdx + 1 : -1;

  if (leftAnchorIdx === -1 && rightAnchorIdx === -1) {
    return { values: out, maskedCount: 0 };
  }

  const x0 =
    leftAnchorIdx !== -1
      ? wavenumberCm1[leftAnchorIdx]
      : wavenumberCm1[rightAnchorIdx];
  const y0 =
    leftAnchorIdx !== -1 ? absorbance[leftAnchorIdx] : absorbance[rightAnchorIdx];
  const x1 =
    rightAnchorIdx !== -1
      ? wavenumberCm1[rightAnchorIdx]
      : wavenumberCm1[leftAnchorIdx];
  const y1 =
    rightAnchorIdx !== -1 ? absorbance[rightAnchorIdx] : absorbance[leftAnchorIdx];

  const dx = x1 - x0;
  let maskedCount = 0;
  for (let i = firstInIdx; i <= lastInIdx; i += 1) {
    if (wavenumberCm1[i] >= CO2_MIN_CM1 && wavenumberCm1[i] <= CO2_MAX_CM1) {
      out[i] =
        Math.abs(dx) > 1e-12
          ? y0 + ((wavenumberCm1[i] - x0) / dx) * (y1 - y0)
          : y0;
      maskedCount += 1;
    }
  }

  return { values: out, maskedCount };
}

function applyOptionalSmoothing(
  values: readonly number[],
  smoothing: FtirSmoothingParams,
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
 * Calcula a linha de base *Rubberband* em espaço de Absorbância via envoltória
 * convexa inferior (*lower convex hull* de Andrew / monotone chain) e interpolação
 * linear entre os vértices da envoltória.
 */
export function computeRubberbandBaseline(
  wavenumberCm1: readonly number[],
  absorbance: readonly number[],
): number[] {
  const n = Math.min(wavenumberCm1.length, absorbance.length);
  if (n === 0) return [];
  if (n <= 2) return [...absorbance.slice(0, n)];

  const hull: number[] = [];
  for (let i = 0; i < n; i += 1) {
    while (hull.length >= 2) {
      const a = hull[hull.length - 2];
      const b = hull[hull.length - 1];
      const cross =
        (wavenumberCm1[b] - wavenumberCm1[a]) * (absorbance[i] - absorbance[a]) -
        (absorbance[b] - absorbance[a]) * (wavenumberCm1[i] - wavenumberCm1[a]);
      if (cross <= 0) {
        hull.pop();
      } else {
        break;
      }
    }
    hull.push(i);
  }

  const baseline = new Array<number>(n);
  for (let h = 0; h < hull.length - 1; h += 1) {
    const idx0 = hull[h];
    const idx1 = hull[h + 1];
    const x0 = wavenumberCm1[idx0];
    const y0 = absorbance[idx0];
    const x1 = wavenumberCm1[idx1];
    const y1 = absorbance[idx1];
    const dx = x1 - x0;
    baseline[idx0] = y0;
    for (let i = idx0 + 1; i < idx1; i += 1) {
      const t = Math.abs(dx) > 1e-12 ? (wavenumberCm1[i] - x0) / dx : 0;
      baseline[i] = y0 + t * (y1 - y0);
    }
  }
  const lastHull = hull[hull.length - 1];
  baseline[lastHull] = absorbance[lastHull];

  return baseline;
}

/**
 * Estima a linha de base em espaço de Absorbância pelo algoritmo SNIP
 * (*Statistics-sensitive Non-linear Iterative Peak-clipping*) com transformação LLS
 * e janela decrescente adaptada à escala de número de onda ($\text{cm}^{-1}$).
 */
export function computeFtirSnipBaseline(
  wavenumberCm1: readonly number[],
  absorbance: readonly number[],
  iterations = 32,
): number[] {
  const n = absorbance.length;
  if (n === 0) return [];
  if (n < 3) return [...absorbance];

  let minY = absorbance[0];
  for (let i = 1; i < n; i += 1) {
    if (absorbance[i] < minY) minY = absorbance[i];
  }
  const shift = minY < 0 ? minY : 0;

  let current = new Float64Array(n);
  let next = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    const yPos = Math.max(0, absorbance[i] - shift);
    current[i] = Math.log(Math.log(Math.sqrt(yPos + 1) + 1) + 1);
  }

  const medianStep = computeMedianStepCm1(wavenumberCm1);
  const maxHalfPoints = Math.floor((n - 1) / 2);
  const targetHalfWidthCm1 = Math.max(1, iterations) * 3;
  const maxOffset = Math.max(
    1,
    Math.min(maxHalfPoints, Math.round(targetHalfWidthCm1 / medianStep)),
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
    baseline[i] = Number.isFinite(yInv) ? yInv + shift : absorbance[i];
  }

  return baseline;
}

function computeBaselineVector(
  wavenumberCm1: readonly number[],
  absorbance: readonly number[],
  method: FtirBaselineMethod,
  snipIterations: number,
): number[] {
  const n = absorbance.length;
  if (n === 0 || method === 'none') {
    return new Array<number>(n).fill(0);
  }

  if (method === 'linear') {
    if (n < 2 || wavenumberCm1[n - 1] === wavenumberCm1[0]) {
      return new Array<number>(n).fill(absorbance[0] ?? 0);
    }
    const x0 = wavenumberCm1[0];
    const y0 = absorbance[0];
    const slope = (absorbance[n - 1] - y0) / (wavenumberCm1[n - 1] - x0);
    return wavenumberCm1.map((x) => y0 + slope * (x - x0));
  }

  if (method === 'snip') {
    return computeFtirSnipBaseline(wavenumberCm1, absorbance, snipIterations);
  }

  return computeRubberbandBaseline(wavenumberCm1, absorbance);
}

function interpolateValueAtX(
  xs: readonly number[],
  ys: readonly number[],
  targetX: number,
): number | null {
  const n = xs.length;
  if (n === 0 || targetX < xs[0] || targetX > xs[n - 1]) {
    return null;
  }
  if (targetX === xs[0]) return ys[0];
  if (targetX === xs[n - 1]) return ys[n - 1];

  let lo = 0;
  let hi = n - 1;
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

function applyNormalization(
  wavenumberCm1: readonly number[],
  netAbsorbance: readonly number[],
  normalization: FtirNormalization,
  referenceWavenumberCm1: number | undefined,
  warnings: AnalysisWarning[],
): number[] {
  const n = netAbsorbance.length;
  if (n === 0 || normalization === 'none') {
    return [...netAbsorbance];
  }

  if (normalization === 'minmax') {
    let minV = netAbsorbance[0];
    let maxV = netAbsorbance[0];
    for (let i = 1; i < n; i += 1) {
      if (netAbsorbance[i] < minV) minV = netAbsorbance[i];
      if (netAbsorbance[i] > maxV) maxV = netAbsorbance[i];
    }
    const span = maxV - minV;
    if (span <= 1e-12) return [...netAbsorbance];
    return netAbsorbance.map((v) => (v - minV) / span);
  }

  if (normalization === 'vector') {
    let sumSq = 0;
    for (let i = 0; i < n; i += 1) {
      sumSq += netAbsorbance[i] * netAbsorbance[i];
    }
    const norm = Math.sqrt(sumSq);
    if (norm <= 1e-12) return [...netAbsorbance];
    return netAbsorbance.map((v) => v / norm);
  }

  if (
    referenceWavenumberCm1 === undefined ||
    !Number.isFinite(referenceWavenumberCm1)
  ) {
    warnings.push({
      code: 'FTIR_INVALID_NORM_BAND',
      level: 'warning',
      message:
        'Normalização por banda solicitada sem número de onda de referência válido; sinal mantido sem normalização.',
    });
    return [...netAbsorbance];
  }

  const refVal = interpolateValueAtX(
    wavenumberCm1,
    netAbsorbance,
    referenceWavenumberCm1,
  );
  if (refVal === null || refVal <= 1e-12) {
    warnings.push({
      code: 'FTIR_INVALID_NORM_BAND',
      level: 'warning',
      message: `Número de onda de referência (${referenceWavenumberCm1.toFixed(1).replace('.', ',')} cm⁻¹) fora da faixa ou com absorbância nula; sinal mantido sem normalização.`,
    });
    return [...netAbsorbance];
  }

  return netAbsorbance.map((v) => v / refVal);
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

function detectBandCandidateIndices(
  wavenumberCm1: readonly number[],
  absorbanceCorrected: readonly number[],
  minProminencePct: number,
  minBandDistanceCm1: number,
  maxBands: number,
  medianStepCm1: number,
): number[] {
  const n = absorbanceCorrected.length;
  if (n < 3) return [];

  let maxCorrected = -Infinity;
  for (let i = 0; i < n; i += 1) {
    if (absorbanceCorrected[i] > maxCorrected) {
      maxCorrected = absorbanceCorrected[i];
    }
  }
  if (!Number.isFinite(maxCorrected) || maxCorrected <= 1e-12) {
    return [];
  }

  const noiseSigma = estimateNoiseSigmaMad(absorbanceCorrected);

  let auxWin = 0;
  if (n >= 11 && medianStepCm1 <= 2.5) {
    auxWin = 7;
  } else if (n >= 7 && medianStepCm1 <= 5) {
    auxWin = 5;
  }
  const detectionY =
    auxWin > 0 ? savitzkyGolay(absorbanceCorrected, auxWin, 2) : absorbanceCorrected;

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
    5.0 * noiseSigma,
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
      if (absorbanceCorrected[k] > absorbanceCorrected[bestIdx]) {
        bestIdx = k;
      }
    }

    const netProminence = computeTopographicProminence(absorbanceCorrected, bestIdx);
    const effectiveProminence = Math.max(netProminence, smoothProminence);
    if (effectiveProminence < minProminence) {
      continue;
    }

    const existing = refinedByIndex.get(bestIdx);
    const score = absorbanceCorrected[bestIdx];
    if (!existing || score > existing.score) {
      refinedByIndex.set(bestIdx, { index: bestIdx, score });
    }
  }

  const sortedByHeight = Array.from(refinedByIndex.values()).sort(
    (a, b) => b.score - a.score,
  );

  const selected: number[] = [];
  for (const cand of sortedByHeight) {
    const candWavenumber = wavenumberCm1[cand.index];
    const tooClose = selected.some(
      (selIdx) =>
        Math.abs(wavenumberCm1[selIdx] - candWavenumber) < minBandDistanceCm1,
    );
    if (tooClose) continue;
    selected.push(cand.index);
    if (selected.length >= maxBands) break;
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

  const denom = (x1 - x2) * (x1 - x3) * (x2 - x3);
  if (Math.abs(denom) < 1e-18) return x2;

  const a = (x3 * (y2 - y1) + x2 * (y1 - y3) + x1 * (y3 - y2)) / denom;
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
  fwhmCm1: number;
  amplitude: number;
  centerCm1: number;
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

  const fwhmCm1 = Math.max(
    1,
    foundLeft && foundRight
      ? rightHalfX - leftHalfX
      : foundLeft
        ? 2 * (x[peakIdx] - leftHalfX)
        : foundRight
          ? 2 * (rightHalfX - x[peakIdx])
          : rightHalfX - leftHalfX,
  );
  const centerCm1 =
    foundLeft || foundRight
      ? estimateParabolicApex(x, y, peakIdx)
      : x[peakIdx];

  return {
    fwhmCm1,
    amplitude: peakHeight,
    centerCm1,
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

interface BandProfileParams {
  amp: number;
  x0: number;
  fwhm: number;
  eta: number;
  b0: number;
}

function evaluateProfilePoint(x: number, p: BandProfileParams): number {
  const u = (2 * (x - p.x0)) / p.fwhm;
  const u2 = u * u;
  const g = Math.exp(-LN_2 * u2);
  const l = 1 / (1 + u2);
  return p.b0 + p.amp * (p.eta * l + (1 - p.eta) * g);
}

function computeSse(
  xs: readonly number[],
  ys: readonly number[],
  p: BandProfileParams,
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
  p: BandProfileParams,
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
): BandProfileParams {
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
  initial: BandProfileParams,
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
  params: BandProfileParams;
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

      const rawCandidate: BandProfileParams = fitEta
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

interface BandFitOutput {
  wavenumberCm1: number;
  absorbanceNet: number;
  fwhmCm1: number;
  eta: number;
  fitR2: number;
  fitMethod: 'profile_fit' | 'direct_interpolation';
  area: number;
  fitWindowCm1: [number, number];
  fittedCurve: { wavenumberCm1: number[]; absorbanceNet: number[] };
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

function fitLocalBandProfile(
  wavenumberCm1: readonly number[],
  absorbanceCorrected: readonly number[],
  bandIndices: readonly number[],
  bandPos: number,
  profile: FtirBandProfile,
  baselineMethod: FtirBaselineMethod,
  medianStepCm1: number,
): BandFitOutput {
  const n = wavenumberCm1.length;
  const bandIdx = bandIndices[bandPos];
  const bandPosCm1 = wavenumberCm1[bandIdx];

  const valleyLeftIdx =
    bandPos > 0
      ? findValleyIndexBetween(
          absorbanceCorrected,
          bandIndices[bandPos - 1],
          bandIdx,
        )
      : 0;
  const valleyRightIdx =
    bandPos < bandIndices.length - 1
      ? findValleyIndexBetween(
          absorbanceCorrected,
          bandIdx,
          bandIndices[bandPos + 1],
        )
      : n - 1;

  let preliminaryLeft = valleyLeftIdx;
  while (
    preliminaryLeft < bandIdx &&
    bandPosCm1 - wavenumberCm1[preliminaryLeft] > MAX_SEARCH_HALF_CM1
  ) {
    preliminaryLeft += 1;
  }
  let preliminaryRight = valleyRightIdx;
  while (
    preliminaryRight > bandIdx &&
    wavenumberCm1[preliminaryRight] - bandPosCm1 > MAX_SEARCH_HALF_CM1
  ) {
    preliminaryRight -= 1;
  }

  let localMinPrelim = absorbanceCorrected[preliminaryLeft];
  for (let i = preliminaryLeft + 1; i <= preliminaryRight; i += 1) {
    if (absorbanceCorrected[i] < localMinPrelim) {
      localMinPrelim = absorbanceCorrected[i];
    }
  }
  const b0Prelim =
    baselineMethod === 'none' ? localMinPrelim : Math.max(0, localMinPrelim);
  const directPrelim = estimateDirectHalfMax(
    wavenumberCm1,
    absorbanceCorrected,
    bandIdx,
    preliminaryLeft,
    preliminaryRight,
    b0Prelim,
  );

  const halfWinCm1 = Math.min(
    MAX_FIT_HALF_CM1,
    Math.max(3.5 * directPrelim.fwhmCm1, 30),
  );
  let leftIdx = bandIdx;
  while (
    leftIdx > valleyLeftIdx &&
    bandPosCm1 - wavenumberCm1[leftIdx - 1] <= halfWinCm1
  ) {
    leftIdx -= 1;
  }
  let rightIdx = bandIdx;
  while (
    rightIdx < valleyRightIdx &&
    wavenumberCm1[rightIdx + 1] - bandPosCm1 <= halfWinCm1
  ) {
    rightIdx += 1;
  }

  while (
    rightIdx - leftIdx + 1 < 6 &&
    (leftIdx > valleyLeftIdx || rightIdx < valleyRightIdx)
  ) {
    if (leftIdx > valleyLeftIdx) leftIdx -= 1;
    if (rightIdx - leftIdx + 1 >= 6) break;
    if (rightIdx < valleyRightIdx) rightIdx += 1;
  }

  const xs = wavenumberCm1.slice(leftIdx, rightIdx + 1);
  const ys = absorbanceCorrected.slice(leftIdx, rightIdx + 1);
  const winSpan = Math.max(1, xs[xs.length - 1] - xs[0]);

  let minWinY = ys[0];
  let maxWinY = ys[0];
  for (let i = 1; i < ys.length; i += 1) {
    if (ys[i] < minWinY) minWinY = ys[i];
    if (ys[i] > maxWinY) maxWinY = ys[i];
  }

  const b0Init =
    baselineMethod === 'none' ? Math.min(ys[0], ys[ys.length - 1]) : 0;
  const direct = estimateDirectHalfMax(
    wavenumberCm1,
    absorbanceCorrected,
    bandIdx,
    leftIdx,
    rightIdx,
    b0Init,
  );

  const fitWindowCm1: [number, number] = [xs[0], xs[xs.length - 1]];
  const fixedEta =
    profile === 'gaussian' ? 0 : profile === 'lorentzian' ? 1 : null;
  const minParamNeeded = fixedEta === null ? 6 : 5;

  if (xs.length >= minParamNeeded) {
    const ampInit = Math.max(1e-9, absorbanceCorrected[bandIdx] - b0Init);
    const maxShift = Math.max(0.5 * direct.fwhmCm1, 2 * medianStepCm1);
    const bounds = {
      ampMin: 0.1 * ampInit,
      ampMax: 3.0 * Math.max(ampInit, maxWinY - minWinY),
      x0Min: Math.max(xs[0], bandPosCm1 - maxShift),
      x0Max: Math.min(xs[xs.length - 1], bandPosCm1 + maxShift),
      fwhmMin: Math.max(1, 0.25 * medianStepCm1),
      fwhmMax: Math.min(
        MAX_FIT_FWHM_CM1,
        Math.max(direct.fwhmCm1 * 2, 1.5 * winSpan),
      ),
      b0Min:
        baselineMethod === 'none'
          ? minWinY - 0.1 * ampInit
          : -0.08 * ampInit,
      b0Max: baselineMethod === 'none' ? maxWinY : 0.08 * ampInit,
      fixedEta,
    };

    const etaSeeds = fixedEta !== null ? [fixedEta] : [0.5, 0.15, 0.85];
    let bestFit = runLevenbergMarquardtSingle(
      xs,
      ys,
      {
        amp: ampInit,
        x0: direct.centerCm1,
        fwhm: direct.fwhmCm1,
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
            x0: direct.centerCm1,
            fwhm: direct.fwhmCm1,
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
      const area = 0.5 * p.amp * p.fwhm * areaFactor;

      return {
        wavenumberCm1: p.x0,
        absorbanceNet: p.amp,
        fwhmCm1: p.fwhm,
        eta: p.eta,
        fitR2: bestFit.r2,
        fitMethod: 'profile_fit',
        area,
        fitWindowCm1,
        fittedCurve: {
          wavenumberCm1: xs,
          absorbanceNet: curveY,
        },
      };
    }
  }

  const fallbackEta = fixedEta ?? 0.5;
  const fallbackCurve = xs.map((x) =>
    evaluateProfilePoint(x, {
      amp: direct.amplitude,
      x0: direct.centerCm1,
      fwhm: direct.fwhmCm1,
      eta: fallbackEta,
      b0: b0Init,
    }),
  );
  const fallbackSse = computeSse(xs, ys, {
    amp: direct.amplitude,
    x0: direct.centerCm1,
    fwhm: direct.fwhmCm1,
    eta: fallbackEta,
    b0: b0Init,
  });
  const fallbackR2 = Math.max(0, computeR2(ys, fallbackSse));
  const areaFactor =
    fallbackEta * Math.PI + (1 - fallbackEta) * SQRT_PI_OVER_LN2;

  return {
    wavenumberCm1: direct.centerCm1,
    absorbanceNet: direct.amplitude,
    fwhmCm1: direct.fwhmCm1,
    eta: fallbackEta,
    fitR2: fallbackR2,
    fitMethod: 'direct_interpolation',
    area: 0.5 * direct.amplitude * direct.fwhmCm1 * areaFactor,
    fitWindowCm1,
    fittedCurve: {
      wavenumberCm1: xs,
      absorbanceNet: fallbackCurve,
    },
  };
}

interface ClusterBandComponent {
  amp: number;
  x0: number;
  fwhm: number;
  eta: number;
}

interface ClusterBandBounds {
  ampMin: number;
  ampMax: number;
  x0Min: number;
  x0Max: number;
  fwhmMin: number;
  fwhmMax: number;
}

function estimateBandPreliminaryFwhm(
  wavenumberCm1: readonly number[],
  absorbanceCorrected: readonly number[],
  bandIndices: readonly number[],
  pos: number,
  baselineMethod: FtirBaselineMethod,
  medianStepCm1: number,
): { fwhmCm1: number; centerCm1: number } {
  const n = wavenumberCm1.length;
  const bandIdx = bandIndices[pos];
  const bandPosCm1 = wavenumberCm1[bandIdx];

  let leftIdx =
    pos > 0
      ? findValleyIndexBetween(absorbanceCorrected, bandIndices[pos - 1], bandIdx)
      : 0;
  let rightIdx =
    pos < bandIndices.length - 1
      ? findValleyIndexBetween(absorbanceCorrected, bandIdx, bandIndices[pos + 1])
      : n - 1;

  while (
    leftIdx < bandIdx &&
    bandPosCm1 - wavenumberCm1[leftIdx] > MAX_SEARCH_HALF_CM1
  ) {
    leftIdx += 1;
  }
  while (
    rightIdx > bandIdx &&
    wavenumberCm1[rightIdx] - bandPosCm1 > MAX_SEARCH_HALF_CM1
  ) {
    rightIdx -= 1;
  }

  let localMin = absorbanceCorrected[leftIdx];
  for (let i = leftIdx + 1; i <= rightIdx; i += 1) {
    if (absorbanceCorrected[i] < localMin) localMin = absorbanceCorrected[i];
  }
  const b0 = baselineMethod === 'none' ? localMin : Math.max(0, localMin);
  const direct = estimateDirectHalfMax(
    wavenumberCm1,
    absorbanceCorrected,
    bandIdx,
    leftIdx,
    rightIdx,
    b0,
  );
  return {
    fwhmCm1: Math.min(450, Math.max(Math.max(2, medianStepCm1), direct.fwhmCm1)),
    centerCm1: direct.centerCm1,
  };
}

function groupBandsIntoClusters(
  wavenumberCm1: readonly number[],
  bandIndices: readonly number[],
  estFwhms: readonly number[],
): number[][] {
  const clusters: number[][] = [];
  if (bandIndices.length === 0) return clusters;

  let currentCluster: number[] = [0];
  for (let p = 1; p < bandIndices.length; p += 1) {
    const prevPos = p - 1;
    const sepCm1 =
      wavenumberCm1[bandIndices[p]] - wavenumberCm1[bandIndices[prevPos]];
    const overlapThreshold = Math.max(
      CLUSTER_PROXIMITY_CM1,
      CLUSTER_FWHM_FACTOR * Math.max(estFwhms[prevPos], estFwhms[p]),
    );
    if (sepCm1 < overlapThreshold && currentCluster.length < CLUSTER_MAX_SIZE) {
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
  components: readonly ClusterBandComponent[],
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
  components: readonly ClusterBandComponent[],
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
  components: readonly ClusterBandComponent[],
  b0: number,
  compBounds: readonly ClusterBandBounds[],
  b0Min: number,
  b0Max: number,
  fixedEta: number | null,
): { components: ClusterBandComponent[]; b0: number } {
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
  initialComps: readonly ClusterBandComponent[],
  initialB0: number,
  compBounds: readonly ClusterBandBounds[],
  b0Min: number,
  b0Max: number,
  fixedEta: number | null,
): {
  components: ClusterBandComponent[];
  b0: number;
  sse: number;
  r2: number;
  converged: boolean;
} {
  const m = initialComps.length;
  const fitEta = fixedEta === null;
  const perBandDim = fitEta ? 4 : 3;
  const dim = m * perBandDim + 1;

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
        const baseIdx = k * perBandDim;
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

      const rawComps: ClusterBandComponent[] = state.components.map((c, k) => {
        const baseIdx = k * perBandDim;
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

function fitBandClusterProfile(
  wavenumberCm1: readonly number[],
  absorbanceCorrected: readonly number[],
  bandIndices: readonly number[],
  clusterPositions: readonly number[],
  prelimFwhms: readonly number[],
  prelimCenters: readonly number[],
  profile: FtirBandProfile,
  baselineMethod: FtirBaselineMethod,
  medianStepCm1: number,
): BandFitOutput[] {
  const n = wavenumberCm1.length;
  const firstPos = clusterPositions[0];
  const lastPos = clusterPositions[clusterPositions.length - 1];
  const firstBandIdx = bandIndices[firstPos];
  const lastBandIdx = bandIndices[lastPos];
  const firstCm1 = wavenumberCm1[firstBandIdx];
  const lastCm1 = wavenumberCm1[lastBandIdx];

  const valleyLeftIdx =
    firstPos > 0
      ? findValleyIndexBetween(
          absorbanceCorrected,
          bandIndices[firstPos - 1],
          firstBandIdx,
        )
      : 0;
  const valleyRightIdx =
    lastPos < bandIndices.length - 1
      ? findValleyIndexBetween(
          absorbanceCorrected,
          lastBandIdx,
          bandIndices[lastPos + 1],
        )
      : n - 1;

  const leftHalfWin = Math.min(
    MAX_FIT_HALF_CM1,
    Math.max(3.5 * prelimFwhms[firstPos], 35),
  );
  const rightHalfWin = Math.min(
    MAX_FIT_HALF_CM1,
    Math.max(3.5 * prelimFwhms[lastPos], 35),
  );

  let leftIdx = firstBandIdx;
  while (
    leftIdx > valleyLeftIdx &&
    firstCm1 - wavenumberCm1[leftIdx - 1] <= leftHalfWin
  ) {
    leftIdx -= 1;
  }
  let rightIdx = lastBandIdx;
  while (
    rightIdx < valleyRightIdx &&
    wavenumberCm1[rightIdx + 1] - lastCm1 <= rightHalfWin
  ) {
    rightIdx += 1;
  }

  const xs = wavenumberCm1.slice(leftIdx, rightIdx + 1);
  const ys = absorbanceCorrected.slice(leftIdx, rightIdx + 1);
  const winSpan = Math.max(1, xs[xs.length - 1] - xs[0]);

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
    const initialComps: ClusterBandComponent[] = [];
    const compBounds: ClusterBandBounds[] = [];

    for (let k = 0; k < m; k += 1) {
      const pos = clusterPositions[k];
      const idx = bandIndices[pos];
      const centerNominal = wavenumberCm1[idx];
      const estW = prelimFwhms[pos];
      const estCenter = prelimCenters[pos];
      const ampInit = Math.max(
        1e-9,
        0.85 * (absorbanceCorrected[idx] - b0Init),
      );

      const leftNeighbor =
        k > 0 ? wavenumberCm1[bandIndices[clusterPositions[k - 1]]] : xs[0];
      const rightNeighbor =
        k < m - 1
          ? wavenumberCm1[bandIndices[clusterPositions[k + 1]]]
          : xs[xs.length - 1];

      const midLeft = k > 0 ? 0.5 * (leftNeighbor + centerNominal) : xs[0];
      const midRight =
        k < m - 1
          ? 0.5 * (centerNominal + rightNeighbor)
          : xs[xs.length - 1];
      const maxShift = Math.max(0.45 * estW, 2 * medianStepCm1);

      let x0Min = Math.max(midLeft + 0.1, centerNominal - maxShift);
      let x0Max = Math.min(midRight - 0.1, centerNominal + maxShift);
      if (x0Min > x0Max) {
        x0Min = Math.min(centerNominal, midLeft);
        x0Max = Math.max(centerNominal, midRight);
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
        fwhmMin: Math.max(1, 0.25 * medianStepCm1),
        fwhmMax: Math.min(
          MAX_FIT_FWHM_CM1,
          Math.max(estW * 2.5, 1.2 * winSpan),
        ),
      });
    }

    const b0Min =
      baselineMethod === 'none'
        ? minWinY - 0.1 * maxWinAmp
        : -0.08 * maxWinAmp;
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
      const fitWindowCm1: [number, number] = [xs[0], xs[xs.length - 1]];

      return bestFit.components.map((comp) => {
        const localHalf = Math.max(1.5 * comp.fwhm, 15);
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

        const curveHalf = Math.max(3.0 * comp.fwhm, 30);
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
          wavenumberCm1: comp.x0,
          absorbanceNet: comp.amp,
          fwhmCm1: comp.fwhm,
          eta: comp.eta,
          fitR2: localR2,
          fitMethod: 'profile_fit',
          area: 0.5 * comp.amp * comp.fwhm * areaFactor,
          fitWindowCm1,
          fittedCurve: {
            wavenumberCm1: curveXs,
            absorbanceNet: curveYs,
          },
        };
      });
    }
  }

  return clusterPositions.map((pos) =>
    fitLocalBandProfile(
      wavenumberCm1,
      absorbanceCorrected,
      bandIndices,
      pos,
      profile,
      baselineMethod,
      medianStepCm1,
    ),
  );
}

function classifyIntensity(relativeIntensityPct: number): FtirIntensityClass {
  if (relativeIntensityPct >= 75) return 'muito_forte';
  if (relativeIntensityPct >= 45) return 'forte';
  if (relativeIntensityPct >= 20) return 'media';
  return 'fraca';
}

function classifyWidth(fwhmCm1: number): FtirWidthClass {
  if (fwhmCm1 > 120) return 'larga';
  if (fwhmCm1 >= 35) return 'media';
  return 'estreita';
}

function extractWindowSeries(
  xs: readonly number[],
  ys: readonly number[],
  rawRange: [number, number],
): { wx: number[]; wy: number[] } {
  const minW = Math.min(rawRange[0], rawRange[1]);
  const maxW = Math.max(rawRange[0], rawRange[1]);
  const wx: number[] = [];
  const wy: number[] = [];

  if (xs.length === 0) return { wx, wy };

  if (minW > xs[0] && minW < xs[xs.length - 1]) {
    const startVal = interpolateValueAtX(xs, ys, minW);
    if (startVal !== null) {
      wx.push(minW);
      wy.push(Math.max(0, startVal));
    }
  }

  for (let i = 0; i < xs.length; i += 1) {
    if (xs[i] >= minW && xs[i] <= maxW) {
      if (wx.length === 0 || Math.abs(xs[i] - wx[wx.length - 1]) > 1e-9) {
        wx.push(xs[i]);
        wy.push(Math.max(0, ys[i]));
      }
    }
  }

  if (maxW > xs[0] && maxW < xs[xs.length - 1]) {
    if (wx.length === 0 || Math.abs(maxW - wx[wx.length - 1]) > 1e-9) {
      const endVal = interpolateValueAtX(xs, ys, maxW);
      if (endVal !== null) {
        wx.push(maxW);
        wy.push(Math.max(0, endVal));
      }
    }
  }

  return { wx, wy };
}

function computeBandMetricInRange(
  xs: readonly number[],
  ys: readonly number[],
  rawRange: [number, number],
  mode: 'area' | 'height',
): number {
  const { wx, wy } = extractWindowSeries(xs, ys, rawRange);
  if (wx.length === 0) return 0;

  if (mode === 'height') {
    let maxY = 0;
    for (let i = 0; i < wy.length; i += 1) {
      if (wy[i] > maxY) maxY = wy[i];
    }
    return maxY;
  }

  if (wx.length < 2) return 0;
  return Math.max(0, trapezoidalIntegral(wx, wy));
}

function computeBandRatio(
  wavenumberCm1: readonly number[],
  absorbanceCorrected: readonly number[],
  params: FtirBandRatioParams,
  warnings: AnalysisWarning[],
): FtirBandRatioResult | null {
  if (!params.enabled) return null;

  const bandARange: [number, number] = [
    Math.min(params.bandARange[0], params.bandARange[1]),
    Math.max(params.bandARange[0], params.bandARange[1]),
  ];
  const bandBRange: [number, number] = [
    Math.min(params.bandBRange[0], params.bandBRange[1]),
    Math.max(params.bandBRange[0], params.bandBRange[1]),
  ];

  const valueA = computeBandMetricInRange(
    wavenumberCm1,
    absorbanceCorrected,
    bandARange,
    params.mode,
  );
  const valueB = computeBandMetricInRange(
    wavenumberCm1,
    absorbanceCorrected,
    bandBRange,
    params.mode,
  );

  const ratio = valueB > 1e-12 ? valueA / valueB : null;
  if (ratio === null) {
    warnings.push({
      code: 'FTIR_BAND_RATIO_ZERO_DENOMINATOR',
      level: 'warning',
      message:
        'A banda de referência (denominador) apresentou valor nulo na janela selecionada; razão de bandas indisponível.',
    });
  }

  return {
    mode: params.mode,
    bandARange,
    bandBRange,
    valueA,
    valueB,
    ratio,
  };
}

function buildEmptyResult(
  resolvedParams: ResolvedFtirParams,
  detectedInputMode: FtirDetectedMode,
  wasReversed: boolean,
  wasSorted: boolean,
  droppedCount: number,
  duplicateXCount: number,
  warnings: AnalysisWarning[],
): FtirResult {
  return {
    wavenumberCm1: [],
    rawY: [],
    detectedInputMode,
    displayMode: resolvedParams.displayMode,
    absorbanceRaw: [],
    absorbancePreprocessed: [],
    baselineAbsorbance: [],
    absorbanceCorrected: [],
    transmittanceRawPct: [],
    transmittanceCorrectedPct: [],
    displayY: [],
    bands: [],
    bandRatio: null,
    resolvedParams,
    pointCount: 0,
    wasReversed,
    wasSorted,
    droppedCount,
    duplicateXCount,
    warnings,
  };
}

/**
 * Executa o pipeline científico completo de análise de Espectroscopia FTIR:
 * sanitização, detecção automática de `%T`/`A`, conversão para Absorbância,
 * máscara opcional de $\text{CO}_2$, correção ATR de 1ª ordem, suavização
 * Savitzky-Golay, linha de base Rubberband/SNIP/linear, normalização,
 * detecção e deconvolução local de bandas, atribuição preliminar de grupos
 * funcionais e razão de bandas (ex.: Índice de Carbonila).
 */
export function computeFtir(
  input: FtirInput,
  params?: FtirParams,
): FtirResult {
  const warnings: AnalysisWarning[] = [];
  const resolved = resolveParams(params);

  const normalized = normalizeXYSeries(input.rawWavenumber, input.rawY, {
    sortAscending: true,
    deduplicateX: 'average',
  });

  if (normalized.wasReversed || normalized.wasSorted) {
    warnings.push({
      code: 'FTIR_WAVENUMBER_SORTED',
      level: 'info',
      message:
        'Os dados de número de onda foram ordenados em ordem crescente internamente antes do processamento.',
    });
  }

  if (normalized.duplicateXCount > 0) {
    warnings.push({
      code: 'FTIR_DUPLICATE_WAVENUMBERS_AVERAGED',
      level: 'info',
      message: `${normalized.duplicateXCount} ponto(s) com número de onda duplicado foram consolidados pela média das ordenadas.`,
    });
  }

  let rangeMin = -Infinity;
  let rangeMax = Infinity;
  if (
    resolved.wavenumberRange !== null &&
    Number.isFinite(resolved.wavenumberRange[0]) &&
    Number.isFinite(resolved.wavenumberRange[1])
  ) {
    rangeMin = Math.min(
      resolved.wavenumberRange[0],
      resolved.wavenumberRange[1],
    );
    rangeMax = Math.max(
      resolved.wavenumberRange[0],
      resolved.wavenumberRange[1],
    );
  }

  const wavenumberCm1: number[] = [];
  const rawY: number[] = [];
  let invalidWavenumberCount = 0;

  for (let i = 0; i < normalized.x.length; i += 1) {
    const wn = normalized.x[i];
    if (wn <= 0) {
      invalidWavenumberCount += 1;
      continue;
    }
    if (wn < rangeMin || wn > rangeMax) {
      continue;
    }
    wavenumberCm1.push(wn);
    rawY.push(normalized.y[i]);
  }

  if (invalidWavenumberCount > 0) {
    warnings.push({
      code: 'FTIR_INVALID_WAVENUMBER_DROPPED',
      level: 'warning',
      message: `${invalidWavenumberCount} ponto(s) com número de onda ≤ 0 cm⁻¹ foram descartados.`,
    });
  }

  const n = wavenumberCm1.length;
  const detectedInputMode: FtirDetectedMode =
    resolved.inputMode === 'auto'
      ? detectFtirInputMode(rawY)
      : resolved.inputMode;

  if (n < 3) {
    warnings.push({
      code: 'FTIR_INSUFFICIENT_DATA',
      level: 'warning',
      message:
        'Pontos válidos insuficientes para análise de FTIR na faixa selecionada (mínimo: 3 pontos).',
    });
    return buildEmptyResult(
      resolved,
      detectedInputMode,
      normalized.wasReversed,
      normalized.wasSorted,
      normalized.droppedCount + invalidWavenumberCount,
      normalized.duplicateXCount,
      warnings,
    );
  }

  if (resolved.inputMode === 'auto') {
    const modeLabel =
      detectedInputMode === 'transmittance_pct'
        ? 'Transmitância (%T)'
        : detectedInputMode === 'transmittance_frac'
          ? 'Transmitância (fração 0–1)'
          : 'Absorbância (A)';
    warnings.push({
      code: 'FTIR_INPUT_MODE_DETECTED',
      level: 'info',
      message: `Modo de entrada detectado automaticamente: ${modeLabel}.`,
    });
  }

  const absorbanceRaw = new Array<number>(n);
  const transmittanceRawPct = new Array<number>(n);
  let clampedTransmittanceCount = 0;

  for (let i = 0; i < n; i += 1) {
    if (detectedInputMode === 'absorbance') {
      const a = rawY[i];
      absorbanceRaw[i] = a;
      transmittanceRawPct[i] = 100 * Math.pow(10, -a);
    } else {
      const tFrac =
        detectedInputMode === 'transmittance_pct' ? rawY[i] / 100 : rawY[i];
      if (tFrac <= 0) {
        clampedTransmittanceCount += 1;
      }
      const tClamped = Math.max(tFrac, TRANSMITTANCE_CLAMP_EPS);
      absorbanceRaw[i] = -Math.log10(tClamped);
      transmittanceRawPct[i] = Math.max(0, tFrac * 100);
    }
  }

  if (clampedTransmittanceCount > 0) {
    warnings.push({
      code: 'FTIR_ZERO_TRANSMITTANCE_CLAMPED',
      level: 'warning',
      message: `${clampedTransmittanceCount} ponto(s) com transmitância ≤ 0 foram limitados a T = ${TRANSMITTANCE_CLAMP_EPS} (A_máx = 4,0) para evitar singularidade logarítmica.`,
    });
  }

  let workingAbs = [...absorbanceRaw];

  if (resolved.maskCo2) {
    const masked = applyCo2Mask(wavenumberCm1, workingAbs);
    workingAbs = masked.values;
    if (masked.maskedCount > 0) {
      warnings.push({
        code: 'FTIR_CO2_MASKED',
        level: 'info',
        message: `Região do dubleto de CO₂ atmosférico (2280–2400 cm⁻¹, ${masked.maskedCount} ponto(s)) substituída por interpolação linear.`,
      });
    }
  }

  if (resolved.atrCorrection.enabled) {
    const refWn = resolved.atrCorrection.refWavenumberCm1;
    workingAbs = workingAbs.map(
      (a, i) => a * (wavenumberCm1[i] / refWn),
    );
    warnings.push({
      code: 'FTIR_ATR_CORRECTION_APPLIED',
      level: 'info',
      message: `Correção ATR de 1ª ordem aplicada em espaço de Absorbância (ν̃_ref = ${refWn.toFixed(0)} cm⁻¹).`,
    });
  }

  const absorbancePreprocessed = applyOptionalSmoothing(
    workingAbs,
    resolved.smoothing,
  );

  const baselineAbsorbance = computeBaselineVector(
    wavenumberCm1,
    absorbancePreprocessed,
    resolved.baselineMethod,
    resolved.snipIterations,
  );

  const netAbsorbance = new Array<number>(n);
  for (let i = 0; i < n; i += 1) {
    netAbsorbance[i] = absorbancePreprocessed[i] - baselineAbsorbance[i];
  }

  const absorbanceCorrected = applyNormalization(
    wavenumberCm1,
    netAbsorbance,
    resolved.normalization,
    resolved.referenceWavenumberCm1,
    warnings,
  );

  const transmittanceCorrectedPct = absorbanceCorrected.map(
    (a) => 100 * Math.pow(10, -Math.max(0, a)),
  );
  const displayY =
    resolved.displayMode === 'transmittance_pct'
      ? [...transmittanceCorrectedPct]
      : [...absorbanceCorrected];

  const medianStepCm1 = computeMedianStepCm1(wavenumberCm1);
  const bandIndices = detectBandCandidateIndices(
    wavenumberCm1,
    absorbanceCorrected,
    resolved.minProminencePct,
    resolved.minBandDistanceCm1,
    resolved.maxBands,
    medianStepCm1,
  );

  if (bandIndices.length === 0) {
    warnings.push({
      code: 'FTIR_NO_BANDS_DETECTED',
      level: 'warning',
      message:
        'Nenhuma banda de absorção significativa foi detectada acima dos limiares de proeminência e ruído.',
    });
  }

  const prelimStats = bandIndices.map((_, pos) =>
    estimateBandPreliminaryFwhm(
      wavenumberCm1,
      absorbanceCorrected,
      bandIndices,
      pos,
      resolved.baselineMethod,
      medianStepCm1,
    ),
  );
  const prelimFwhms = prelimStats.map((s) => s.fwhmCm1);
  const prelimCenters = prelimStats.map((s) => s.centerCm1);
  const clusters = groupBandsIntoClusters(
    wavenumberCm1,
    bandIndices,
    prelimFwhms,
  );

  const fittedOutputs = new Array<BandFitOutput>(bandIndices.length);
  for (const cluster of clusters) {
    if (cluster.length === 1) {
      const pos = cluster[0];
      fittedOutputs[pos] = fitLocalBandProfile(
        wavenumberCm1,
        absorbanceCorrected,
        bandIndices,
        pos,
        resolved.bandProfile,
        resolved.baselineMethod,
        medianStepCm1,
      );
    } else {
      const clusterResults = fitBandClusterProfile(
        wavenumberCm1,
        absorbanceCorrected,
        bandIndices,
        cluster,
        prelimFwhms,
        prelimCenters,
        resolved.bandProfile,
        resolved.baselineMethod,
        medianStepCm1,
      );
      for (let k = 0; k < cluster.length; k += 1) {
        fittedOutputs[cluster[k]] = clusterResults[k];
      }
    }
  }

  let fallbackCount = 0;
  const rawBands: Omit<FtirBand, 'relativeIntensityPct' | 'intensityClass'>[] =
    bandIndices.map((idx, pos) => {
      const fitted = fittedOutputs[pos];
      if (fitted.fitMethod === 'direct_interpolation') {
        fallbackCount += 1;
      }
      const widthClass = classifyWidth(fitted.fwhmCm1);
      const transmittancePct = Math.min(
        100,
        Math.max(0, 100 * Math.pow(10, -Math.max(0, fitted.absorbanceNet))),
      );

      return {
        index: idx,
        wavenumberCm1: fitted.wavenumberCm1,
        absorbanceNet: fitted.absorbanceNet,
        absorbanceTotal: absorbancePreprocessed[idx],
        transmittancePct,
        fwhmCm1: fitted.fwhmCm1,
        area: fitted.area,
        eta: fitted.eta,
        widthClass,
        fitR2: fitted.fitR2,
        fitMethod: fitted.fitMethod,
        profile: resolved.bandProfile,
        fitWindowCm1: fitted.fitWindowCm1,
        fittedCurve: fitted.fittedCurve,
        suggestedAssignments: suggestAssignments(
          fitted.wavenumberCm1,
          widthClass,
          3,
        ),
      };
    });

  let maxBandAbs = 0;
  for (const b of rawBands) {
    if (b.absorbanceNet > maxBandAbs) maxBandAbs = b.absorbanceNet;
  }

  const bands: FtirBand[] = rawBands
    .map((b) => {
      const relativeIntensityPct =
        maxBandAbs > 0 ? (b.absorbanceNet / maxBandAbs) * 100 : 0;
      return {
        ...b,
        relativeIntensityPct,
        intensityClass: classifyIntensity(relativeIntensityPct),
      };
    })
    .sort((a, b) => b.wavenumberCm1 - a.wavenumberCm1);

  const overlapSuspectedBands = bands.filter(
    (b) => b.fitR2 < BAND_OVERLAP_R2_MIN,
  );
  if (overlapSuspectedBands.length > 0) {
    const wnList = overlapSuspectedBands
      .map((b) => `${b.wavenumberCm1.toFixed(1).replace('.', ',')} cm⁻¹`)
      .join(', ');
    warnings.push({
      code: 'FTIR_BAND_OVERLAP_SUSPECTED',
      level: 'warning',
      message: `Possível sobreposição ou assimetria acentuada detectada em ${overlapSuspectedBands.length} banda(s) com R² < 0,90 (${wnList}).`,
    });
  }

  if (fallbackCount > 0) {
    warnings.push({
      code: 'FTIR_BAND_FIT_FALLBACK',
      level: 'warning',
      message: `${fallbackCount} banda(s) apresentaram R² < 0,70 ou não convergiram no ajuste de perfil e utilizaram interpolação direta da meia altura.`,
    });
  }

  const saturatedBands = bands.filter(
    (b) =>
      b.absorbanceNet > BAND_SATURATION_ABSORBANCE ||
      (absorbanceRaw[b.index] ?? 0) > BAND_SATURATION_ABSORBANCE,
  );
  if (saturatedBands.length > 0) {
    const wnList = saturatedBands
      .map((b) => `${b.wavenumberCm1.toFixed(1).replace('.', ',')} cm⁻¹`)
      .join(', ');
    warnings.push({
      code: 'FTIR_BAND_SATURATION_SUSPECTED',
      level: 'warning',
      message: `Possível saturação de banda (A > 2,0, fora do regime linear da Lei de Beer-Lambert) detectada em ${wnList}; evite usar essas bandas para quantificação ou razão de bandas.`,
    });
  }

  const bandRatio = computeBandRatio(
    wavenumberCm1,
    absorbanceCorrected,
    resolved.bandRatio,
    warnings,
  );

  return {
    wavenumberCm1,
    rawY,
    detectedInputMode,
    displayMode: resolved.displayMode,
    absorbanceRaw,
    absorbancePreprocessed,
    baselineAbsorbance,
    absorbanceCorrected,
    transmittanceRawPct,
    transmittanceCorrectedPct,
    displayY,
    bands,
    bandRatio,
    resolvedParams: resolved,
    pointCount: n,
    wasReversed: normalized.wasReversed,
    wasSorted: normalized.wasSorted,
    droppedCount: normalized.droppedCount + invalidWavenumberCount,
    duplicateXCount: normalized.duplicateXCount,
    warnings,
  };
}
