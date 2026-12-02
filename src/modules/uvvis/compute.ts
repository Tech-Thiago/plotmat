import {
  computeDescriptiveStats,
  linearRegression,
  savitzkyGolay,
} from '../../core/math/index.ts';
import { normalizeXYSeries } from '../../core/parser/normalize.ts';
import {
  getTaucTransitionInfo,
  type UvVisBatchItem,
  type UvVisBatchSummary,
  type UvVisComputeResult,
  type UvVisParams,
  type UvVisPeak,
  type UvVisTaucResult,
  type UvVisWarning,
} from './schema.ts';

/**
 * Constante física fundamental hc/e (CODATA 2018 / NIST) para conversão λ(nm) -> hν(eV).
 */
export const HC_EV_NM = 1239.841984;

/**
 * Fator ln(10) utilizado na conversão entre absorbância A e coeficiente de absorção α.
 */
export const LN_10 = Math.LN10;

const MIN_POSITIVE_TR = 1e-6;
const TAUC_LOW_R2_THRESHOLD = 0.98;

function formatR2BelowThreshold(r2: number): string {
  const rounded = Number(r2.toFixed(4));
  const safe =
    rounded >= TAUC_LOW_R2_THRESHOLD
      ? Math.floor(r2 * 10000) / 10000
      : rounded;
  return safe.toFixed(4).replace('.', ',');
}

function clampFraction(value: number): { clamped: number; wasClamped: boolean } {
  if (!Number.isFinite(value) || value <= 0) {
    return { clamped: MIN_POSITIVE_TR, wasClamped: true };
  }
  return { clamped: value, wasClamped: false };
}

function applyBaselineCorrection(
  wavelengthNm: readonly number[],
  values: readonly number[],
  mode: UvVisParams['baselineMode'],
): number[] {
  const n = values.length;
  if (n === 0 || mode === 'none') {
    return [...values];
  }

  if (mode === 'min_shift') {
    let minVal = values[0];
    for (let i = 1; i < n; i += 1) {
      if (values[i] < minVal) minVal = values[i];
    }
    return values.map((v) => v - minVal);
  }

  // 'linear_endpoints'
  if (n < 2 || wavelengthNm[n - 1] === wavelengthNm[0]) {
    return [...values];
  }
  const x0 = wavelengthNm[0];
  const y0 = values[0];
  const slope = (values[n - 1] - y0) / (wavelengthNm[n - 1] - x0);
  return values.map((v, i) => v - (y0 + slope * (wavelengthNm[i] - x0)));
}

function applyOptionalSmoothing(
  values: readonly number[],
  smoothing: UvVisParams['smoothing'],
): number[] {
  const n = values.length;
  if (!smoothing.enabled || n < 3) {
    return [...values];
  }

  let effectiveWindow = Math.min(Math.max(3, Math.floor(smoothing.window)), n);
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

function computeMedian(sortedValues: readonly number[]): number {
  const n = sortedValues.length;
  if (n === 0) return 0;
  const mid = Math.floor(n / 2);
  if (n % 2 === 1) return sortedValues[mid];
  return (sortedValues[mid - 1] + sortedValues[mid]) / 2;
}

function estimateNoiseSigmaMad(values: readonly number[]): number {
  const n = values.length;
  if (n < 4) return 0;

  const d2: number[] = [];
  for (let i = 1; i < n - 1; i += 1) {
    d2.push(values[i + 1] - 2 * values[i] + values[i - 1]);
  }
  d2.sort((a, b) => a - b);
  const medianD2 = computeMedian(d2);

  const absDev = d2.map((v) => Math.abs(v - medianD2)).sort((a, b) => a - b);
  const mad = computeMedian(absDev);
  return mad / (0.6745 * Math.sqrt(6));
}

function computeTopographicProminence(
  values: readonly number[],
  pIdx: number,
): number {
  const pVal = values[pIdx];
  const PLATEAU_EPS = 1e-12;
  let leftMin = pVal;
  for (let l = pIdx - 1; l >= 0; l -= 1) {
    if (values[l] - pVal > PLATEAU_EPS) break;
    if (values[l] < leftMin) leftMin = values[l];
  }
  let rightMin = pVal;
  for (let r = pIdx + 1; r < values.length; r += 1) {
    if (values[r] - pVal > PLATEAU_EPS) break;
    if (values[r] < rightMin) rightMin = values[r];
  }
  return pVal - Math.max(leftMin, rightMin);
}

function detectSpectralPeaks(
  wavelengthNm: readonly number[],
  energyEv: readonly number[],
  signalY: readonly number[],
  peakMinProminenceOverride?: number,
): { peaks: UvVisPeak[]; lambdaMaxNm: number | null; peakValue: number | null } {
  const n = signalY.length;
  if (n === 0) {
    return { peaks: [], lambdaMaxNm: null, peakValue: null };
  }

  let minY = signalY[0];
  let maxY = signalY[0];
  let globalMaxIdx = 0;
  for (let i = 1; i < n; i += 1) {
    const v = signalY[i];
    if (v < minY) minY = v;
    if (v > maxY) {
      maxY = v;
      globalMaxIdx = i;
    }
  }

  const hasManualThreshold =
    peakMinProminenceOverride !== undefined &&
    Number.isFinite(peakMinProminenceOverride) &&
    peakMinProminenceOverride >= 0;

  if (hasManualThreshold) {
    const minProminence = peakMinProminenceOverride as number;
    const candidateIndices = findLocalMaximaIndices(signalY);
    const peaks: UvVisPeak[] = [];
    for (const pIdx of candidateIndices) {
      const prominence = computeTopographicProminence(signalY, pIdx);
      if (prominence >= minProminence) {
        peaks.push({
          wavelengthNm: wavelengthNm[pIdx],
          value: signalY[pIdx],
          energyEv: energyEv[pIdx],
          prominence,
        });
      }
    }
    peaks.sort((a, b) => {
      if (b.value !== a.value) return b.value - a.value;
      return b.prominence - a.prominence;
    });
    if (peaks.length > 0) {
      return {
        peaks,
        lambdaMaxNm: peaks[0].wavelengthNm,
        peakValue: peaks[0].value,
      };
    }
    return {
      peaks: [],
      lambdaMaxNm: wavelengthNm[globalMaxIdx],
      peakValue: signalY[globalMaxIdx],
    };
  }

  const noiseSigma = estimateNoiseSigmaMad(signalY);
  const minProminence = Math.max(
    3.2 * noiseSigma,
    0.015 * (maxY - minY),
    1e-4,
  );
  const auxWin = n >= 9 ? 7 : 0;
  const detectionY =
    auxWin > 0 ? savitzkyGolay(signalY, auxWin, 2) : signalY;

  const candidateIndices = findLocalMaximaIndices(detectionY);
  const refinedMap = new Map<number, UvVisPeak>();

  for (const cIdx of candidateIndices) {
    const smoothProminence = computeTopographicProminence(detectionY, cIdx);
    if (smoothProminence < minProminence) {
      continue;
    }

    const searchStart = Math.max(0, cIdx - 2);
    const searchEnd = Math.min(n - 1, cIdx + 2);
    let bestIdx = cIdx;
    for (let k = searchStart; k <= searchEnd; k += 1) {
      if (signalY[k] > signalY[bestIdx]) {
        bestIdx = k;
      }
    }

    const rawProminence = computeTopographicProminence(signalY, bestIdx);
    const peakEntry: UvVisPeak = {
      wavelengthNm: wavelengthNm[bestIdx],
      value: signalY[bestIdx],
      energyEv: energyEv[bestIdx],
      prominence: Math.max(rawProminence, smoothProminence),
    };

    const existing = refinedMap.get(bestIdx);
    if (!existing || peakEntry.prominence > existing.prominence) {
      refinedMap.set(bestIdx, peakEntry);
    }
  }

  const peaks = Array.from(refinedMap.values()).sort((a, b) => {
    if (b.value !== a.value) return b.value - a.value;
    return b.prominence - a.prominence;
  });

  if (peaks.length > 0) {
    return {
      peaks,
      lambdaMaxNm: peaks[0].wavelengthNm,
      peakValue: peaks[0].value,
    };
  }

  return {
    peaks: [],
    lambdaMaxNm: wavelengthNm[globalMaxIdx],
    peakValue: signalY[globalMaxIdx],
  };
}

interface TaucWindowCandidate {
  startIdx: number;
  endIdx: number;
  relPos: number;
  r2: number;
  slope: number;
  intercept: number;
  ySpan: number;
}

function selectAutoTaucRange(
  energyAsc: readonly number[],
  taucAsc: readonly number[],
  peaks: readonly UvVisPeak[],
): [number, number] | null {
  const n = energyAsc.length;
  if (n < 4) {
    return null;
  }

  let yMax = -Infinity;
  for (let i = 0; i < n; i += 1) {
    if (taucAsc[i] > yMax) yMax = taucAsc[i];
  }
  if (!Number.isFinite(yMax) || yMax <= 0) {
    return null;
  }

  const sortedY = [...taucAsc].sort((a, b) => a - b);
  const yFloor = sortedY[Math.floor((sortedY.length - 1) * 0.1)];
  const yAmp = yMax - yFloor > 1e-12 ? yMax - yFloor : yMax;

  let maxIdx = 0;
  for (let i = 0; i < n; i += 1) {
    if (taucAsc[i] >= yFloor + 0.99 * yAmp) {
      maxIdx = i;
      break;
    }
  }
  if (maxIdx < 3) {
    maxIdx = n - 1;
  }

  let end = maxIdx;
  while (end > 3 && taucAsc[end] > yFloor + 0.9 * yAmp) {
    end -= 1;
  }
  if (end < 3) {
    end = maxIdx;
  }

  let start = -1;
  for (let i = 0; i <= end; i += 1) {
    if (taucAsc[i] >= yFloor + 0.05 * yAmp) {
      start = i;
      break;
    }
  }
  if (start === -1 || end - start + 1 < 4) {
    let firstPositive = 0;
    while (firstPositive < maxIdx && taucAsc[firstPositive] <= 0) {
      firstPositive += 1;
    }
    if (maxIdx - firstPositive + 1 < 4) {
      return null;
    }
    start = firstPositive;
    end = maxIdx;
  }

  const slice = { start, end };
  const avgEdgeSlope =
    yAmp / Math.max(1e-6, energyAsc[maxIdx] - energyAsc[slice.start]);

  const subLen = slice.end - slice.start + 1;
  const x0 = energyAsc[slice.start];
  const px = new Float64Array(subLen + 1);
  const py = new Float64Array(subLen + 1);
  const pxx = new Float64Array(subLen + 1);
  const pxy = new Float64Array(subLen + 1);
  const pyy = new Float64Array(subLen + 1);

  for (let k = 0; k < subLen; k += 1) {
    const dx = energyAsc[slice.start + k] - x0;
    const y = taucAsc[slice.start + k];
    px[k + 1] = px[k] + dx;
    py[k + 1] = py[k] + y;
    pxx[k + 1] = pxx[k] + dx * dx;
    pxy[k + 1] = pxy[k] + dx * y;
    pyy[k + 1] = pyy[k] + y * y;
  }

  const computeHalfSlope = (a: number, b: number): number | null => {
    const cnt = b - a + 1;
    if (cnt < 2) return null;
    const sx = px[b + 1] - px[a];
    const sy = py[b + 1] - py[a];
    const sxx = pxx[b + 1] - pxx[a] - (sx * sx) / cnt;
    if (sxx <= 1e-14) return null;
    const sxy = pxy[b + 1] - pxy[a] - (sx * sy) / cnt;
    return sxy / sxx;
  };

  const minWindowLen =
    subLen >= 12
      ? Math.max(8, Math.floor(subLen * 0.12))
      : Math.min(subLen, Math.max(4, Math.floor(subLen * 0.2)));
  const idxStep = subLen > 120 ? Math.ceil(subLen / 90) : 1;
  const maxStartIdx = Math.max(0, subLen - minWindowLen);
  const validWindows: TaucWindowCandidate[] = [];

  for (let i = 0; i <= maxStartIdx; i += idxStep) {
    for (let j = i + minWindowLen - 1; j < subLen; j += idxStep) {
      const mCount = j - i + 1;
      const sx = px[j + 1] - px[i];
      const sy = py[j + 1] - py[i];
      const sxxRaw = pxx[j + 1] - pxx[i];
      const sxyRaw = pxy[j + 1] - pxy[i];
      const syyRaw = pyy[j + 1] - pyy[i];

      const sxx = sxxRaw - (sx * sx) / mCount;
      if (sxx <= 1e-14) continue;

      const sxy = sxyRaw - (sx * sy) / mCount;
      const syy = syyRaw - (sy * sy) / mCount;
      const slope = sxy / sxx;
      if (!Number.isFinite(slope) || slope <= 0 || slope < 0.25 * avgEdgeSlope) {
        continue;
      }

      const meanXShifted = sx / mCount;
      const meanY = sy / mCount;
      const interceptShifted = meanY - slope * meanXShifted;
      const intercept = interceptShifted - slope * x0;
      const eg = -intercept / slope;

      const fitStartE = energyAsc[slice.start + i];
      const fitEndE = energyAsc[slice.start + j];
      if (!Number.isFinite(eg) || eg <= 0 || eg >= fitStartE) {
        continue;
      }

      const containsPeak = peaks.some(
        (p) => p.energyEv >= fitStartE && p.energyEv <= fitEndE,
      );
      if (containsPeak) {
        continue;
      }

      const endY = taucAsc[slice.start + j];
      let hasInternalOvershoot = false;
      for (let k = i + 1; k < j; k += 1) {
        if (taucAsc[slice.start + k] > endY * 1.05) {
          hasInternalOvershoot = true;
          break;
        }
      }
      if (hasInternalOvershoot) {
        continue;
      }

      if (mCount >= 6) {
        const mid = i + Math.floor((j - i) / 2);
        const s1 = computeHalfSlope(i, mid);
        const s2 = computeHalfSlope(mid, j);
        if (s1 === null || s2 === null || s1 <= 0 || s2 <= 0.2 * slope) {
          continue;
        }
      }

      const ySpan =
        Math.max(endY, taucAsc[slice.start + i]) -
        Math.min(endY, taucAsc[slice.start + i]);
      if (ySpan < 0.08 * yAmp) {
        continue;
      }

      const r2 =
        syy <= 0 ? 1 : Math.min(1, Math.max(0, (sxy * sxy) / (sxx * syy)));

      validWindows.push({
        startIdx: slice.start + i,
        endIdx: slice.start + j,
        relPos: maxStartIdx > 0 ? i / maxStartIdx : 0,
        r2,
        slope,
        intercept,
        ySpan,
      });
    }
  }

  if (validWindows.length === 0) {
    return null;
  }

  const GOOD_R2_THRESHOLD = 0.975;
  const goodWindows = validWindows.filter((w) => w.r2 >= GOOD_R2_THRESHOLD);

  let bestWindow = validWindows[0];
  let bestScore = -Infinity;

  if (goodWindows.length > 0) {
    let minGoodStartE = Infinity;
    for (const w of goodWindows) {
      const startE = energyAsc[w.startIdx];
      if (startE < minGoodStartE) {
        minGoodStartE = startE;
      }
    }
    const earliestPool = goodWindows.filter(
      (w) => energyAsc[w.startIdx] <= minGoodStartE + 0.08,
    );
    for (const w of earliestPool) {
      const startE = energyAsc[w.startIdx];
      const score =
        Math.pow(w.r2, 4) *
        (0.75 + 0.25 * Math.min(1, w.ySpan / (0.45 * yAmp))) *
        (1.0 - 0.1 * ((startE - minGoodStartE) / 0.08));

      if (score > bestScore) {
        bestScore = score;
        bestWindow = w;
      }
    }
  } else {
    for (const w of validWindows) {
      const score =
        w.r2 *
        (0.8 + 0.2 * Math.min(1, w.ySpan / (0.45 * yAmp))) *
        (1.0 - 0.05 * w.relPos);

      if (score > bestScore) {
        bestScore = score;
        bestWindow = w;
      }
    }
  }

  return [energyAsc[bestWindow.startIdx], energyAsc[bestWindow.endIdx]];
}

function selectAutoMakulaBaselineRange(
  energyAsc: readonly number[],
  taucAsc: readonly number[],
  fitStartEv: number,
  mainSlope: number,
): [number, number] | null {
  let lastBelowIdx = -1;
  for (let i = 0; i < energyAsc.length; i += 1) {
    if (energyAsc[i] < fitStartEv) {
      lastBelowIdx = i;
    } else {
      break;
    }
  }

  if (lastBelowIdx < 3) {
    return null;
  }

  let preEndIdx = lastBelowIdx;
  while (preEndIdx > 3) {
    const dx = energyAsc[preEndIdx] - energyAsc[preEndIdx - 1];
    if (dx <= 1e-12) {
      preEndIdx -= 1;
      continue;
    }
    const localSlope = (taucAsc[preEndIdx] - taucAsc[preEndIdx - 1]) / dx;
    if (localSlope > 0.4 * mainSlope) {
      preEndIdx -= 1;
    } else {
      break;
    }
  }

  const len = preEndIdx + 1;
  if (len < 4) {
    return [energyAsc[0], energyAsc[lastBelowIdx]];
  }

  const minWin = Math.min(len, Math.max(4, Math.floor(len * 0.45)));
  let bestRange: [number, number] | null = null;
  let bestScore = Infinity;

  for (let i = 0; i <= len - minWin; i += 1) {
    for (let j = i + minWin - 1; j < len; j += 1) {
      const mCount = j - i + 1;
      let sumX = 0;
      let sumY = 0;
      for (let k = i; k <= j; k += 1) {
        sumX += energyAsc[k];
        sumY += taucAsc[k];
      }
      const meanX = sumX / mCount;
      const meanY = sumY / mCount;
      let sxx = 0;
      let sxy = 0;
      for (let k = i; k <= j; k += 1) {
        const dx = energyAsc[k] - meanX;
        sxx += dx * dx;
        sxy += dx * (taucAsc[k] - meanY);
      }
      if (sxx <= 1e-14) continue;
      const slope = sxy / sxx;
      if (!Number.isFinite(slope) || slope >= 0.7 * mainSlope) {
        continue;
      }
      const intercept = meanY - slope * meanX;
      let ssRes = 0;
      for (let k = i; k <= j; k += 1) {
        const res = taucAsc[k] - (slope * energyAsc[k] + intercept);
        ssRes += res * res;
      }
      const rmse = Math.sqrt(ssRes / mCount);
      const score = rmse / Math.sqrt(mCount);
      if (score < bestScore) {
        bestScore = score;
        bestRange = [energyAsc[i], energyAsc[j]];
      }
    }
  }

  return bestRange ?? [energyAsc[0], energyAsc[preEndIdx]];
}

function buildTaucYLabel(
  quantity: UvVisParams['quantity'],
  thicknessCm: number | null | undefined,
  superscript: string,
): string {
  if (quantity === 'reflectance_pct' || quantity === 'reflectance_frac') {
    return `(F(R)·hν)${superscript} (eV)${superscript}`;
  }
  if (thicknessCm !== null && thicknessCm !== undefined && thicknessCm > 0) {
    return `(α·hν)${superscript} (cm⁻¹·eV)${superscript}`;
  }
  return `(A·hν)${superscript} (eV)${superscript}`;
}

function computeTaucPlot(
  energyEv: readonly number[],
  taucY: readonly number[],
  peaks: readonly UvVisPeak[],
  params: UvVisParams,
  yLabel: string,
  warnings: UvVisWarning[],
): UvVisTaucResult | null {
  if (!params.taucEnabled || energyEv.length < 3) {
    return null;
  }

  const transitionInfo = getTaucTransitionInfo(params.taucTransition);
  const xLabel = 'Energia do fóton, hν (eV)';
  const baselineMode = params.taucBaselineMode ?? 'zero';

  // energyEv está em ordem decrescente porque wavelengthNm está em ordem crescente.
  const energyAsc: number[] = [];
  const taucAsc: number[] = [];
  for (let i = energyEv.length - 1; i >= 0; i -= 1) {
    energyAsc.push(energyEv[i]);
    taucAsc.push(taucY[i]);
  }

  const isAutoRange = params.taucFitRangeEv === null;
  const fitRangeEv: [number, number] | null = params.taucFitRangeEv
    ? [
        Math.min(params.taucFitRangeEv[0], params.taucFitRangeEv[1]),
        Math.max(params.taucFitRangeEv[0], params.taucFitRangeEv[1]),
      ]
    : selectAutoTaucRange(energyAsc, taucAsc, peaks);

  if (!fitRangeEv) {
    warnings.push({
      code: 'UVVIS_TAUC_INVALID_FIT',
      severity: 'warning',
      message:
        'Não foi possível identificar uma borda de absorção linear válida para o gráfico de Tauc.',
    });
    return null;
  }

  if (isAutoRange) {
    warnings.push({
      code: 'UVVIS_TAUC_AUTO_RANGE',
      severity: 'info',
      message: `Região linear de Tauc detectada automaticamente em [${fitRangeEv[0].toFixed(3).replace('.', ',')}, ${fitRangeEv[1].toFixed(3).replace('.', ',')}] eV.`,
    });
  }

  let fitResult;
  try {
    fitResult = linearRegression(energyAsc, taucAsc, fitRangeEv);
  } catch {
    warnings.push({
      code: 'UVVIS_TAUC_INVALID_FIT',
      severity: 'warning',
      message:
        'Pontos insuficientes ou variância nula na janela selecionada para o ajuste de Tauc.',
    });
    return null;
  }

  const { slope, intercept, r2, residuals, range, pointCount } = fitResult;
  if (!Number.isFinite(slope) || slope <= 0) {
    warnings.push({
      code: 'UVVIS_TAUC_INVALID_FIT',
      severity: 'warning',
      message:
        'A regressão de Tauc resultou em inclinação não positiva; ajuste a janela de energia.',
    });
    return null;
  }

  let ssRes = 0;
  let sumX = 0;
  for (let i = 0; i < residuals.length; i += 1) {
    ssRes += residuals[i].residual * residuals[i].residual;
    sumX += residuals[i].x;
  }
  const meanX = sumX / pointCount;
  let sxx = 0;
  for (let i = 0; i < residuals.length; i += 1) {
    const dx = residuals[i].x - meanX;
    sxx += dx * dx;
  }
  const sr = Math.sqrt(ssRes / (pointCount - 2));

  let bandGapEv: number;
  let bandGapUncertaintyEv: number;
  let intersectionY = 0;
  let baselineSlope: number | undefined;
  let baselineIntercept: number | undefined;
  let baselineRangeEv: [number, number] | undefined;
  let baselineLine: Array<{ x: number; y: number }> | undefined;

  if (baselineMode === 'makula') {
    const candidateBaselineRange: [number, number] | null =
      params.taucBaselineRangeEv
        ? [
            Math.min(
              params.taucBaselineRangeEv[0],
              params.taucBaselineRangeEv[1],
            ),
            Math.max(
              params.taucBaselineRangeEv[0],
              params.taucBaselineRangeEv[1],
            ),
          ]
        : selectAutoMakulaBaselineRange(energyAsc, taucAsc, range[0], slope);

    if (!candidateBaselineRange) {
      warnings.push({
        code: 'UVVIS_TAUC_INVALID_FIT',
        severity: 'warning',
        message:
          'Pontos insuficientes na região pré-borda para aplicar o método de Makuła et al. (2018).',
      });
      return null;
    }

    let baseFit;
    try {
      baseFit = linearRegression(energyAsc, taucAsc, candidateBaselineRange);
    } catch {
      warnings.push({
        code: 'UVVIS_TAUC_INVALID_FIT',
        severity: 'warning',
        message:
          'Não foi possível ajustar a linha de base pré-borda de Makuła et al. (2018).',
      });
      return null;
    }

    const slopeDiff = slope - baseFit.slope;
    if (!Number.isFinite(slopeDiff) || slopeDiff <= 1e-12) {
      warnings.push({
        code: 'UVVIS_TAUC_INVALID_FIT',
        severity: 'warning',
        message:
          'A inclinação da borda deve ser maior que a da linha de base pré-borda no método de Makuła.',
      });
      return null;
    }

    bandGapEv = (baseFit.intercept - intercept) / slopeDiff;
    if (!Number.isFinite(bandGapEv) || bandGapEv <= 0) {
      warnings.push({
        code: 'UVVIS_TAUC_INVALID_FIT',
        severity: 'warning',
        message: `O band gap por interseção de Makuła (${bandGapEv.toFixed(3)} eV) não é fisicamente positivo.`,
      });
      return null;
    }

    intersectionY = slope * bandGapEv + intercept;

    let baseSsRes = 0;
    let baseSumX = 0;
    for (let i = 0; i < baseFit.residuals.length; i += 1) {
      baseSsRes += baseFit.residuals[i].residual * baseFit.residuals[i].residual;
      baseSumX += baseFit.residuals[i].x;
    }
    const baseMeanX = baseSumX / baseFit.pointCount;
    let baseSxx = 0;
    for (let i = 0; i < baseFit.residuals.length; i += 1) {
      const dx = baseFit.residuals[i].x - baseMeanX;
      baseSxx += dx * dx;
    }
    const baseSr = Math.sqrt(baseSsRes / (baseFit.pointCount - 2));

    const varY1 =
      sxx > 0
        ? sr *
          sr *
          (1 / pointCount + ((bandGapEv - meanX) * (bandGapEv - meanX)) / sxx)
        : 0;
    const varY2 =
      baseSxx > 0
        ? baseSr *
          baseSr *
          (1 / baseFit.pointCount +
            ((bandGapEv - baseMeanX) * (bandGapEv - baseMeanX)) / baseSxx)
        : 0;

    bandGapUncertaintyEv = Math.sqrt(varY1 + varY2) / Math.abs(slopeDiff);
    baselineSlope = baseFit.slope;
    baselineIntercept = baseFit.intercept;
    baselineRangeEv = baseFit.range;
    baselineLine = [
      {
        x: baseFit.range[0],
        y: baseFit.slope * baseFit.range[0] + baseFit.intercept,
      },
      { x: bandGapEv, y: intersectionY },
    ];
  } else {
    bandGapEv = -intercept / slope;
    if (!Number.isFinite(bandGapEv) || bandGapEv <= 0) {
      warnings.push({
        code: 'UVVIS_TAUC_INVALID_FIT',
        severity: 'warning',
        message: `O band gap extrapolado (${bandGapEv.toFixed(3)} eV) não é fisicamente positivo.`,
      });
      return null;
    }
    bandGapUncertaintyEv =
      sxx > 0
        ? (sr / Math.abs(slope)) *
          Math.sqrt(1 / pointCount + ((bandGapEv - meanX) * (bandGapEv - meanX)) / sxx)
        : 0;
  }

  if (r2 < TAUC_LOW_R2_THRESHOLD) {
    warnings.push({
      code: 'UVVIS_TAUC_LOW_R2',
      severity: 'warning',
      message: `Ajuste de Tauc com linearidade moderada/baixa (R² = ${formatR2BelowThreshold(r2)} < 0,98). Revise a janela linear.`,
    });
  }

  const fitMaxE = range[1];
  const extrapolationLine = [
    { x: bandGapEv, y: intersectionY },
    { x: fitMaxE, y: slope * fitMaxE + intercept },
  ];

  return {
    transition: params.taucTransition,
    exponent: transitionInfo.exponent,
    bandGapEv,
    bandGapUncertaintyEv,
    r2,
    slope,
    intercept,
    fitRangeEv: range,
    fitPointCount: pointCount,
    isAutoRange,
    xLabel,
    yLabel,
    extrapolationLine,
    baselineMode,
    intersectionY,
    baselineSlope,
    baselineIntercept,
    baselineRangeEv,
    baselineLine,
  };
}

/**
 * Executa o pipeline científico completo de Espectroscopia UV-Vis e Tauc Plot.
 */
export function computeUvVis(
  rawWavelength: readonly number[],
  rawY: readonly number[],
  params: UvVisParams,
): UvVisComputeResult {
  const warnings: UvVisWarning[] = [];

  const normalized = normalizeXYSeries(rawWavelength, rawY, {
    sortAscending: true,
    deduplicateX: 'average',
  });

  if (normalized.wasReversed) {
    warnings.push({
      code: 'UVVIS_WAVELENGTH_REVERSED',
      severity: 'info',
      message:
        'Espectro originalmente em ordem decrescente de λ foi normalizado em ordem crescente.',
    });
  }

  const hasMin =
    params.wavelengthMinNm !== null &&
    params.wavelengthMinNm !== undefined &&
    Number.isFinite(params.wavelengthMinNm);
  const hasMax =
    params.wavelengthMaxNm !== null &&
    params.wavelengthMaxNm !== undefined &&
    Number.isFinite(params.wavelengthMaxNm);

  let minNm = hasMin ? (params.wavelengthMinNm as number) : -Infinity;
  let maxNm = hasMax ? (params.wavelengthMaxNm as number) : Infinity;
  if (minNm > maxNm) {
    const tmp = minNm;
    minNm = maxNm;
    maxNm = tmp;
  }

  const wavelengthNm: number[] = [];
  const filteredRawY: number[] = [];
  for (let i = 0; i < normalized.x.length; i += 1) {
    const wl = normalized.x[i];
    if (wl <= 0 || wl < minNm || wl > maxNm) {
      continue;
    }
    wavelengthNm.push(wl);
    filteredRawY.push(normalized.y[i]);
  }

  const n = wavelengthNm.length;
  if (n === 0) {
    warnings.push({
      code: 'UVVIS_EMPTY_DATA',
      severity: 'warning',
      message: 'Nenhum ponto espectral válido encontrado na janela selecionada.',
    });
    return {
      wavelengthNm: [],
      energyEv: [],
      rawY: [],
      signalY: [],
      signalLabel: 'Absorbância, A (u.a.)',
      transmittancePct: null,
      taucY: [],
      lambdaMaxNm: null,
      peakValue: null,
      peaks: [],
      tauc: null,
      pointCount: 0,
      wasReversed: normalized.wasReversed,
      duplicateXCount: normalized.duplicateXCount,
      warnings,
    };
  }

  const energyEv = new Array<number>(n);
  const convertedSignal = new Array<number>(n);
  const isReflectance =
    params.quantity === 'reflectance_pct' || params.quantity === 'reflectance_frac';
  const transmittancePct = isReflectance ? null : new Array<number>(n);
  let clampedNonPositive = false;

  for (let i = 0; i < n; i += 1) {
    energyEv[i] = HC_EV_NM / wavelengthNm[i];
    const rawVal = filteredRawY[i];

    switch (params.quantity) {
      case 'absorbance': {
        convertedSignal[i] = rawVal;
        transmittancePct![i] = 100 * Math.pow(10, -rawVal);
        break;
      }
      case 'transmittance_pct': {
        const { clamped, wasClamped } = clampFraction(rawVal / 100);
        if (wasClamped) clampedNonPositive = true;
        convertedSignal[i] = -Math.log10(clamped);
        transmittancePct![i] = clamped * 100;
        break;
      }
      case 'transmittance_frac': {
        const { clamped, wasClamped } = clampFraction(rawVal);
        if (wasClamped) clampedNonPositive = true;
        convertedSignal[i] = -Math.log10(clamped);
        transmittancePct![i] = clamped * 100;
        break;
      }
      case 'reflectance_pct': {
        const { clamped, wasClamped } = clampFraction(rawVal / 100);
        if (wasClamped) clampedNonPositive = true;
        convertedSignal[i] = ((1 - clamped) * (1 - clamped)) / (2 * clamped);
        break;
      }
      case 'reflectance_frac': {
        const { clamped, wasClamped } = clampFraction(rawVal);
        if (wasClamped) clampedNonPositive = true;
        convertedSignal[i] = ((1 - clamped) * (1 - clamped)) / (2 * clamped);
        break;
      }
    }
  }

  if (clampedNonPositive) {
    warnings.push({
      code: 'UVVIS_CLAMPED_NONPOSITIVE_TR',
      severity: 'warning',
      message:
        'Valores não positivos de transmitância/refletância (≤ 0) foram limitados em 1e-6 para evitar singularidades.',
    });
  }

  const signalLabel = isReflectance
    ? 'Kubelka-Munk, F(R) (u.a.)'
    : 'Absorbância, A (u.a.)';

  const baselinedSignal = applyBaselineCorrection(
    wavelengthNm,
    convertedSignal,
    params.baselineMode,
  );
  const signalY = applyOptionalSmoothing(baselinedSignal, params.smoothing);

  const { peaks, lambdaMaxNm, peakValue } = detectSpectralPeaks(
    wavelengthNm,
    energyEv,
    signalY,
    params.peakMinProminence,
  );

  const transitionInfo = getTaucTransitionInfo(params.taucTransition);
  const thicknessCm =
    params.thicknessCm !== null &&
    params.thicknessCm !== undefined &&
    Number.isFinite(params.thicknessCm) &&
    params.thicknessCm > 0
      ? params.thicknessCm
      : null;

  const taucY = new Array<number>(n);
  for (let i = 0; i < n; i += 1) {
    let fVal: number;
    if (isReflectance) {
      fVal = Math.max(signalY[i], 0);
    } else if (thicknessCm !== null) {
      fVal = Math.max((LN_10 * signalY[i]) / thicknessCm, 0);
    } else {
      fVal = Math.max(signalY[i], 0);
    }
    taucY[i] = Math.pow(fVal * energyEv[i], transitionInfo.exponent);
  }

  const taucYLabel = buildTaucYLabel(
    params.quantity,
    thicknessCm,
    transitionInfo.superscript,
  );
  const tauc = computeTaucPlot(
    energyEv,
    taucY,
    peaks,
    params,
    taucYLabel,
    warnings,
  );

  if (tauc !== null && peaks.length > 0) {
    const [fitMinEv, fitMaxEv] = tauc.fitRangeEv;
    const overlappingPeak = peaks.find(
      (p) => p.energyEv >= fitMinEv && p.energyEv <= fitMaxEv,
    );
    if (overlappingPeak) {
      warnings.push({
        code: 'UVVIS_TAUC_PEAK_INSIDE_FIT_WINDOW',
        severity: 'warning',
        message: `Pico de absorção detectado em ${overlappingPeak.wavelengthNm.toFixed(1).replace('.', ',')} nm (${overlappingPeak.energyEv.toFixed(2).replace('.', ',')} eV) dentro da janela de ajuste do Tauc. Considere deslocar a janela manual para a borda linear abaixo do pico.`,
      });
    }
  }

  if (!isReflectance) {
    const hasPeakSaturation = peakValue !== null && peakValue > 2.5;
    let hasTaucWindowSaturation = false;
    if (tauc) {
      const [fitMin, fitMax] = tauc.fitRangeEv;
      for (let i = 0; i < n; i += 1) {
        if (
          energyEv[i] >= fitMin &&
          energyEv[i] <= fitMax &&
          signalY[i] > 2.5
        ) {
          hasTaucWindowSaturation = true;
          break;
        }
      }
    }
    if (hasPeakSaturation || hasTaucWindowSaturation) {
      warnings.push({
        code: 'UVVIS_DETECTOR_SATURATION',
        severity: 'warning',
        message:
          'Absorbância acima de 2,5 detectada (< 0,3% da luz atinge o detector); pode ocorrer achatamento por luz espúria na borda ou no pico.',
      });
    }
  }

  if (
    params.smoothing.enabled &&
    tauc !== null &&
    (params.smoothing.window >= tauc.fitPointCount ||
      (params.smoothing.window > 7 &&
        params.smoothing.window > tauc.fitPointCount * 0.6))
  ) {
    warnings.push({
      code: 'UVVIS_SG_WINDOW_TOO_WIDE',
      severity: 'warning',
      message: `Janela Savitzky-Golay (${params.smoothing.window} pts) muito larga em relação ao trecho Tauc (${tauc.fitPointCount} pts); reduza para 5 ou 7 pontos para evitar deslocar a borda ou achatar picos estreitos.`,
    });
  }

  return {
    wavelengthNm,
    energyEv,
    rawY: filteredRawY,
    signalY,
    signalLabel,
    transmittancePct,
    taucY,
    lambdaMaxNm,
    peakValue,
    peaks,
    tauc,
    pointCount: n,
    wasReversed: normalized.wasReversed,
    duplicateXCount: normalized.duplicateXCount,
    warnings,
  };
}

/**
 * Calcula estatística descritiva amostral ($n - 1$) de um lote de espectros UV-Vis.
 */
export function computeUvVisBatchSummary(
  results: readonly UvVisBatchItem[],
): UvVisBatchSummary {
  const bandGapValues = results.map((item) => item.result.tauc?.bandGapEv ?? null);
  const lambdaMaxValues = results.map((item) => item.result.lambdaMaxNm);
  const peakValues = results.map((item) => item.result.peakValue);

  return {
    sampleCount: results.length,
    bandGapEv: computeDescriptiveStats(bandGapValues),
    lambdaMaxNm: computeDescriptiveStats(lambdaMaxValues),
    peakValue: computeDescriptiveStats(peakValues),
  };
}
