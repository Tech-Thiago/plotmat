import {
  findLineCurveIntersection,
  linearRegression,
  savitzkyGolay,
  savitzkyGolayDerivative,
  trapezoidalIntegral,
} from '../../core/math/index.ts';
import { normalizeXYSeries } from '../../core/parser/normalize.ts';
import type { AnalysisWarning } from '../../core/types/index.ts';
import {
  defaultThermalParams,
  type DscAnalysis,
  type DscCrystallinity,
  type DscGlassTransition,
  type DscPeak,
  type ResolvedThermalParams,
  type TgaAnalysis,
  type TgaStep,
  type ThermalDetectedMassUnit,
  type ThermalDscEventType,
  type ThermalInput,
  type ThermalParams,
  type ThermalResult,
  type ThermalSmoothingParams,
} from './schema.ts';

const KELVIN_TO_CELSIUS_OFFSET = 273.15;
const MIN_VALID_POINTS = 5;

function clampOddWindow(
  rawWindow: number,
  minOdd: number,
  maxPoints: number,
): number {
  const maxOdd =
    maxPoints % 2 === 1 ? maxPoints : Math.max(1, maxPoints - 1);
  if (maxOdd < minOdd) {
    return maxOdd;
  }
  let w = Number.isFinite(rawWindow) ? Math.round(rawWindow) : minOdd;
  if (w < minOdd) w = minOdd;
  if (w % 2 === 0) w += 1;
  if (w > maxOdd) w = maxOdd;
  if (w % 2 === 0) w = Math.max(minOdd, w - 1);
  return w;
}

function computeQuantileSorted(
  sortedValues: readonly number[],
  q: number,
): number {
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

function computeMedian(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return computeQuantileSorted(sorted, 0.5);
}

function estimateNoiseSigmaMad(values: readonly number[]): number {
  const n = values.length;
  if (n < 4) return 0;
  const d2: number[] = [];
  for (let i = 1; i < n - 1; i += 1) {
    d2.push(values[i + 1] - 2 * values[i] + values[i - 1]);
  }
  const med = computeMedian(d2);
  const absDev = d2.map((v) => Math.abs(v - med));
  const mad = computeMedian(absDev);
  return mad / (0.6745 * Math.sqrt(6));
}

function resolveThermalParams(
  params: ThermalParams | undefined,
  warnings: AnalysisWarning[],
): ResolvedThermalParams {
  const mode = params?.mode ?? defaultThermalParams.mode;
  const temperatureUnit =
    params?.temperatureUnit ?? defaultThermalParams.temperatureUnit;

  let temperatureRange: [number, number] | null = null;
  if (
    params?.temperatureRange &&
    Number.isFinite(params.temperatureRange[0]) &&
    Number.isFinite(params.temperatureRange[1])
  ) {
    const lo = Math.min(params.temperatureRange[0], params.temperatureRange[1]);
    const hi = Math.max(params.temperatureRange[0], params.temperatureRange[1]);
    temperatureRange = [lo, hi];
  }

  const rawSmooth = params?.smoothing;
  const smoothWinRaw =
    rawSmooth?.windowSize ?? defaultThermalParams.smoothing.windowSize;
  const smoothWin = Number.isFinite(smoothWinRaw)
    ? Math.max(3, Math.round(smoothWinRaw) | 1)
    : defaultThermalParams.smoothing.windowSize;
  const smoothPolyRaw =
    rawSmooth?.polyOrder ?? defaultThermalParams.smoothing.polyOrder;
  const smoothPoly = Number.isFinite(smoothPolyRaw)
    ? Math.max(1, Math.min(smoothWin - 1, Math.round(smoothPolyRaw)))
    : defaultThermalParams.smoothing.polyOrder;

  const smoothing: ThermalSmoothingParams = {
    enabled: rawSmooth?.enabled ?? defaultThermalParams.smoothing.enabled,
    windowSize: smoothWin,
    polyOrder: smoothPoly,
  };

  // No TGA, smoothing.windowSize também define a janela da DTG caso dtgWindowSize não seja explicitado.
  const rawDtgWin =
    params?.dtgWindowSize !== undefined
      ? params.dtgWindowSize
      : smoothing.enabled
        ? smoothing.windowSize
        : defaultThermalParams.dtgWindowSize;
  let dtgWindowSize = Number.isFinite(rawDtgWin)
    ? Math.max(5, Math.round(rawDtgWin))
    : defaultThermalParams.dtgWindowSize;
  if (dtgWindowSize % 2 === 0) dtgWindowSize += 1;

  const minStepMassLossPct =
    params?.minStepMassLossPct !== undefined &&
    Number.isFinite(params.minStepMassLossPct) &&
    params.minStepMassLossPct >= 0
      ? params.minStepMassLossPct
      : defaultThermalParams.minStepMassLossPct;

  let heatingRateCPerMin = defaultThermalParams.heatingRateCPerMin;
  if (params?.heatingRateCPerMin !== undefined) {
    if (
      Number.isFinite(params.heatingRateCPerMin) &&
      params.heatingRateCPerMin > 0
    ) {
      heatingRateCPerMin = params.heatingRateCPerMin;
    } else {
      warnings.push({
        level: 'warning',
        code: 'THERMAL_INVALID_HEATING_RATE',
        message:
          'Taxa de aquecimento inválida; assumido valor padrão de 10 °C/min.',
      });
    }
  }

  const minPeakProminencePct =
    params?.minPeakProminencePct !== undefined &&
    Number.isFinite(params.minPeakProminencePct) &&
    params.minPeakProminencePct >= 0
      ? params.minPeakProminencePct
      : defaultThermalParams.minPeakProminencePct;

  return {
    mode,
    temperatureUnit,
    temperatureRange,
    smoothing,
    massUnit: params?.massUnit ?? defaultThermalParams.massUnit,
    dtgWindowSize,
    minStepMassLossPct,
    heatFlowUnit: params?.heatFlowUnit ?? defaultThermalParams.heatFlowUnit,
    heatFlowConvention:
      params?.heatFlowConvention ?? defaultThermalParams.heatFlowConvention,
    heatingRateCPerMin,
    sampleMassMg: params?.sampleMassMg,
    minPeakProminencePct,
    detectTg: params?.detectTg ?? defaultThermalParams.detectTg,
    enthalpy100JPerG: params?.enthalpy100JPerG,
  };
}

interface CandidatePeak {
  index: number;
  prominence: number;
}

/**
 * Encontra máximos locais acima de `minHeight` com proeminência topológica >= `minProminence`.
 */
function findProminentLocalMaxima(
  signal: readonly number[],
  minProminence: number,
): CandidatePeak[] {
  const n = signal.length;
  if (n < 3) return [];

  const candidates: CandidatePeak[] = [];
  for (let i = 1; i < n - 1; i += 1) {
    if (signal[i] > signal[i - 1] && signal[i] >= signal[i + 1]) {
      // Para platôs, avança até o ponto médio do platô
      let right = i;
      while (right + 1 < n && signal[right + 1] === signal[i]) {
        right += 1;
      }
      if (right + 1 < n && signal[right + 1] > signal[i]) {
        i = right;
        continue;
      }
      const peakIdx = Math.floor((i + right) / 2);
      const peakVal = signal[peakIdx];

      let minLeft = peakVal;
      for (let l = peakIdx - 1; l >= 0; l -= 1) {
        if (signal[l] < minLeft) minLeft = signal[l];
        if (signal[l] > peakVal) break;
      }

      let minRight = peakVal;
      for (let r = peakIdx + 1; r < n; r += 1) {
        if (signal[r] < minRight) minRight = signal[r];
        if (signal[r] > peakVal) break;
      }

      const refBase = Math.max(minLeft, minRight);
      const prominence = peakVal - refBase;
      if (prominence >= minProminence) {
        candidates.push({ index: peakIdx, prominence });
      }
      i = right;
    }
  }

  return candidates;
}

function mergeClosePeaks<T extends { index: number; score: number }>(
  peaks: readonly T[],
  temperatureC: readonly number[],
  minDistanceC: number,
  minDistanceIdx: number,
): T[] {
  const sortedByScore = [...peaks].sort((a, b) => b.score - a.score);
  const kept: T[] = [];

  for (const cand of sortedByScore) {
    const tooClose = kept.some(
      (k) =>
        Math.abs(temperatureC[k.index] - temperatureC[cand.index]) <
          minDistanceC && Math.abs(k.index - cand.index) < minDistanceIdx,
    );
    if (!tooClose) {
      kept.push(cand);
    }
  }

  return kept.sort((a, b) => a.index - b.index);
}

function interpolateDownwardCrossing(
  x: readonly number[],
  y: readonly number[],
  targetY: number,
): number | null {
  if (x.length < 2) return null;
  if (y[0] <= targetY) {
    return x[0];
  }
  for (let i = 0; i < x.length - 1; i += 1) {
    const y0 = y[i];
    const y1 = y[i + 1];
    if (y0 >= targetY && y1 <= targetY) {
      const denom = y0 - y1;
      if (Math.abs(denom) < 1e-12) return x[i];
      const t = (y0 - targetY) / denom;
      return x[i] + t * (x[i + 1] - x[i]);
    }
  }
  return null;
}

function intersectTwoLines(
  slopeA: number,
  interceptA: number,
  slopeB: number,
  interceptB: number,
): number | null {
  const denom = slopeA - slopeB;
  if (!Number.isFinite(denom) || Math.abs(denom) < 1e-12) {
    return null;
  }
  const x = (interceptB - interceptA) / denom;
  return Number.isFinite(x) ? x : null;
}

const TGA_MIN_DT_MERGE_C = 0.05;
const TGA_MIN_RESAMPLE_STEP_C = 0.1;

function linearInterpolateSeries(
  srcX: readonly number[],
  srcY: readonly number[],
  targetX: readonly number[],
): number[] {
  const m = srcX.length;
  if (m === 0) return new Array<number>(targetX.length).fill(0);
  if (m === 1) return new Array<number>(targetX.length).fill(srcY[0]);

  const out = new Array<number>(targetX.length);
  let j = 0;
  for (let i = 0; i < targetX.length; i += 1) {
    const tx = targetX[i];
    if (tx <= srcX[0]) {
      out[i] = srcY[0];
      continue;
    }
    if (tx >= srcX[m - 1]) {
      out[i] = srcY[m - 1];
      continue;
    }
    while (j + 1 < m - 1 && srcX[j + 1] < tx) {
      j += 1;
    }
    const dx = srcX[j + 1] - srcX[j];
    if (dx <= 0) {
      out[i] = srcY[j];
    } else {
      const frac = (tx - srcX[j]) / dx;
      out[i] = srcY[j] + frac * (srcY[j + 1] - srcY[j]);
    }
  }
  return out;
}

function computeRobustDtg(
  temperatureC: readonly number[],
  massSeries: readonly number[],
  dtgWin: number,
  dtgPoly: number,
): number[] {
  const n = temperatureC.length;
  if (n < 2) return new Array<number>(n).fill(0);

  let minDt = Infinity;
  let maxDt = 0;
  const positiveDts: number[] = [];
  const regularDts: number[] = [];

  for (let i = 1; i < n; i += 1) {
    const dt = temperatureC[i] - temperatureC[i - 1];
    if (dt < minDt) minDt = dt;
    if (dt > maxDt) maxDt = dt;
    if (dt > 0) {
      positiveDts.push(dt);
      if (dt >= TGA_MIN_DT_MERGE_C) {
        regularDts.push(dt);
      }
    }
  }

  const medianDt =
    regularDts.length > 0
      ? computeMedian(regularDts)
      : computeMedian(positiveDts);

  const isIrregularSpacing =
    medianDt > 0 && (minDt < 0.25 * medianDt || maxDt > 4 * medianDt);

  if (minDt >= TGA_MIN_DT_MERGE_C && !isIrregularSpacing) {
    return savitzkyGolayDerivative(temperatureC, massSeries, dtgWin, dtgPoly);
  }

  // Agrupa pontos com temperatura quase duplicada (ΔT < 0,05 °C) calculando médias
  const maxClusterSpan = Math.min(0.5, Math.max(0.25, medianDt * 0.5));
  const collapsedT: number[] = [];
  const collapsedMass: number[] = [];

  let i = 0;
  while (i < n) {
    const clusterStartT = temperatureC[i];
    let sumT = temperatureC[i];
    let sumM = massSeries[i];
    let count = 1;

    while (
      i + count < n &&
      temperatureC[i + count] - temperatureC[i + count - 1] <
        TGA_MIN_DT_MERGE_C &&
      temperatureC[i + count] - clusterStartT <= maxClusterSpan
    ) {
      sumT += temperatureC[i + count];
      sumM += massSeries[i + count];
      count += 1;
    }

    collapsedT.push(sumT / count);
    collapsedMass.push(sumM / count);
    i += count;
  }

  if (collapsedT.length < MIN_VALID_POINTS) {
    if (collapsedT.length >= 3) {
      const smallWin = clampOddWindow(dtgWin, 3, collapsedT.length);
      const smallPoly = Math.min(dtgPoly, smallWin - 1);
      const smallDtg = savitzkyGolayDerivative(
        collapsedT,
        collapsedMass,
        smallWin,
        smallPoly,
      );
      return linearInterpolateSeries(collapsedT, smallDtg, temperatureC);
    }
    return new Array<number>(n).fill(0);
  }

  const collapsedDts: number[] = [];
  for (let k = 1; k < collapsedT.length; k += 1) {
    const dt = collapsedT[k] - collapsedT[k - 1];
    if (dt > 0) collapsedDts.push(dt);
  }
  const medianCollapsedDt = computeMedian(collapsedDts);
  const gridStep = Math.max(medianCollapsedDt, TGA_MIN_RESAMPLE_STEP_C);

  const tStart = collapsedT[0];
  const tEnd = collapsedT[collapsedT.length - 1];
  const tSpan = tEnd - tStart;
  if (tSpan <= 0) {
    return new Array<number>(n).fill(0);
  }

  const gridCount = Math.max(
    MIN_VALID_POINTS,
    Math.floor(tSpan / gridStep) + 1,
  );
  const actualStep = tSpan / (gridCount - 1);
  const gridT = new Array<number>(gridCount);
  for (let k = 0; k < gridCount; k += 1) {
    gridT[k] = k === gridCount - 1 ? tEnd : tStart + k * actualStep;
  }

  const gridMass = linearInterpolateSeries(collapsedT, collapsedMass, gridT);
  const gridWin = clampOddWindow(dtgWin, 5, gridCount);
  const gridPoly = Math.min(dtgPoly, gridWin - 1);
  const gridDtg = savitzkyGolayDerivative(gridT, gridMass, gridWin, gridPoly);

  return linearInterpolateSeries(gridT, gridDtg, temperatureC);
}

function computeTga(
  temperatureC: readonly number[],
  rawSignal: readonly number[],
  params: ResolvedThermalParams,
  warnings: AnalysisWarning[],
): TgaAnalysis {
  const n = temperatureC.length;

  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i += 1) {
    if (rawSignal[i] < minY) minY = rawSignal[i];
    if (rawSignal[i] > maxY) maxY = rawSignal[i];
  }

  let detectedMassUnit: ThermalDetectedMassUnit;
  if (params.massUnit === 'percent' || params.massUnit === 'mg') {
    detectedMassUnit = params.massUnit;
  } else {
    const m0 = rawSignal[0];
    const looksLikePercent =
      m0 >= 95 && m0 <= 105 && maxY <= 105 && minY >= -5;
    detectedMassUnit = looksLikePercent ? 'percent' : 'mg';
  }

  let initialMassMg: number | null = null;
  let finalMassMg: number | null = null;
  let massPct: number[];

  if (detectedMassUnit === 'mg') {
    const m0Candidate = rawSignal[0] > 0 ? rawSignal[0] : maxY;
    if (m0Candidate <= 0) {
      warnings.push({
        level: 'warning',
        code: 'TGA_NON_POSITIVE_INITIAL_MASS',
        message:
          'Massa inicial não positiva detectada em TGA; normalização percentual pode ser imprecisa.',
      });
      massPct = [...rawSignal];
    } else {
      initialMassMg = m0Candidate;
      finalMassMg = rawSignal[n - 1];
      massPct = rawSignal.map((v) => (v / m0Candidate) * 100);
    }
  } else {
    massPct = [...rawSignal];
  }

  let massSmoothedPct: number[];
  if (params.smoothing.enabled) {
    const smoothWin = clampOddWindow(params.smoothing.windowSize, 3, n);
    const smoothPoly = Math.min(params.smoothing.polyOrder, smoothWin - 1);
    massSmoothedPct = savitzkyGolay(massPct, smoothWin, smoothPoly);
  } else {
    massSmoothedPct = [...massPct];
  }

  const dtgWin = clampOddWindow(params.dtgWindowSize, 5, n);
  const dtgPoly = Math.min(
    3,
    Math.max(2, params.smoothing.enabled ? params.smoothing.polyOrder : 3),
    dtgWin - 1,
  );

  // Série auxiliar suave para leitura sem viés de T_5%, T_10%, T_50%, resíduo e tangente
  const massEval = params.smoothing.enabled
    ? massSmoothedPct
    : savitzkyGolay(massPct, dtgWin, dtgPoly);

  const dtgPctPerC = computeRobustDtg(
    temperatureC,
    massSmoothedPct,
    dtgWin,
    dtgPoly,
  );

  const t5PctC = interpolateDownwardCrossing(temperatureC, massEval, 95);
  const t10PctC = interpolateDownwardCrossing(temperatureC, massEval, 90);
  const t50PctC = interpolateDownwardCrossing(temperatureC, massEval, 50);
  const residualMassPct = massEval[n - 1];
  const totalMassLossPct = Math.max(0, massEval[0] - residualMassPct);

  // Taxa de perda de massa positiva (%/°C) para detecção de vales da DTG
  const lossRate = dtgPctPerC.map((v) => Math.max(0, -v));
  const edgeIdxMargin =
    n >= 15
      ? Math.min(Math.floor(n * 0.05), Math.max(2, Math.floor(dtgWin / 2)))
      : 0;
  const tSpanTotal = temperatureC[n - 1] - temperatureC[0];
  const edgeTempMargin = tSpanTotal > 0 ? Math.min(5, tSpanTotal * 0.02) : 0;

  let globalMaxRate = 0;
  let interiorMaxRate = 0;
  for (let i = 0; i < n; i += 1) {
    if (lossRate[i] > globalMaxRate) globalMaxRate = lossRate[i];
    const inInterior =
      i >= edgeIdxMargin &&
      i <= n - 1 - edgeIdxMargin &&
      temperatureC[i] >= temperatureC[0] + edgeTempMargin &&
      temperatureC[i] <= temperatureC[n - 1] - edgeTempMargin;
    if (inInterior && lossRate[i] > interiorMaxRate) {
      interiorMaxRate = lossRate[i];
    }
  }
  const referenceMaxRate =
    interiorMaxRate > 0 ? interiorMaxRate : globalMaxRate;
  const sigmaRate = estimateNoiseSigmaMad(lossRate);
  const rateThreshold = Math.max(
    4 * sigmaRate,
    0.005,
    referenceMaxRate * 0.015,
  );

  const rawCandidates = findProminentLocalMaxima(lossRate, rateThreshold)
    .filter((c) => lossRate[c.index] >= rateThreshold)
    .map((c) => ({
      index: c.index,
      score: lossRate[c.index],
    }));

  const closeMerged = mergeClosePeaks(
    rawCandidates,
    temperatureC,
    15,
    Math.max(5, Math.floor(dtgWin / 2)),
  );

  // Mescla picos DTG adjacentes cujo vale intermediário não retorna próximo da linha de base (> 40% do menor pico)
  const mergedCandidates = [...closeMerged];
  let didMergeDtg = true;
  while (didMergeDtg && mergedCandidates.length > 1) {
    didMergeDtg = false;
    for (let i = 0; i < mergedCandidates.length - 1; i += 1) {
      const a = mergedCandidates[i];
      const b = mergedCandidates[i + 1];
      let minValley = Infinity;
      for (let k = a.index; k <= b.index; k += 1) {
        if (lossRate[k] < minValley) minValley = lossRate[k];
      }
      const smallerPeak = Math.min(lossRate[a.index], lossRate[b.index]);
      if (
        Math.abs(temperatureC[b.index] - temperatureC[a.index]) < 15 ||
        minValley > 0.4 * smallerPeak
      ) {
        const winner = a.score >= b.score ? a : b;
        mergedCandidates.splice(i, 2, winner);
        didMergeDtg = true;
        break;
      }
    }
  }

  const delimitBoundaries = (peakIndices: readonly number[]) => {
    const boundaries: Array<{ peakIdx: number; startIdx: number; endIdx: number }> =
      [];

    for (let p = 0; p < peakIndices.length; p += 1) {
      const pk = peakIndices[p];
      let boundLeft = 0;
      if (p > 0) {
        const prevPk = peakIndices[p - 1];
        let minIdx = prevPk;
        for (let i = prevPk + 1; i < pk; i += 1) {
          if (lossRate[i] < lossRate[minIdx]) minIdx = i;
        }
        boundLeft = minIdx;
      }

      let boundRight = n - 1;
      if (p + 1 < peakIndices.length) {
        const nextPk = peakIndices[p + 1];
        let minIdx = pk;
        for (let i = pk + 1; i < nextPk; i += 1) {
          if (lossRate[i] < lossRate[minIdx]) minIdx = i;
        }
        boundRight = minIdx;
      }

      const stopLevel = Math.max(2 * sigmaRate, lossRate[pk] * 0.015, 0.002);

      let startIdx = pk;
      while (startIdx > boundLeft && lossRate[startIdx] > stopLevel) {
        startIdx -= 1;
      }

      let endIdx = pk;
      while (endIdx < boundRight && lossRate[endIdx] > stopLevel) {
        endIdx += 1;
      }

      boundaries.push({ peakIdx: pk, startIdx, endIdx });
    }

    return boundaries;
  };

  // Primeira passagem para filtrar etapas abaixo de minStepMassLossPct
  const firstPass = delimitBoundaries(mergedCandidates.map((c) => c.index));
  const survivingPeakIndices = firstPass
    .filter((b) => {
      const loss = Math.max(0, massEval[b.startIdx] - massEval[b.endIdx]);
      return loss >= params.minStepMassLossPct;
    })
    .map((b) => b.peakIdx);

  // Segunda passagem delimita apenas entre etapas sobreviventes
  const finalBounds = delimitBoundaries(survivingPeakIndices);

  const steps: TgaStep[] = finalBounds.map((b, idx) => {
    const pk = b.peakIdx;
    const tStartC = temperatureC[b.startIdx];
    const tPeakDtgC = temperatureC[pk];
    const tEndC = temperatureC[b.endIdx];
    const massStartPct = massEval[b.startIdx];
    const massEndPct = massEval[b.endIdx];
    const massLossPct = Math.max(0, massStartPct - massEndPct);
    const massLossMg =
      initialMassMg !== null ? (massLossPct / 100) * initialMassMg : null;
    const maxRatePctPerC = Math.abs(dtgPctPerC[pk]);

    // Tangente no ponto de taxa máxima (ASTM E1131)
    const infSlope = dtgPctPerC[pk];
    const infTemp = tPeakDtgC;
    const infMass = massEval[pk];
    const infIntercept = infMass - infSlope * infTemp;

    let baselineMassPct = massStartPct;
    let baseSlope = 0;
    let baseIntercept = massStartPct;

    const preWindowEnd = b.startIdx;
    const spanPts = Math.max(5, Math.floor(0.25 * (b.endIdx - b.startIdx)));
    const preWindowStart = Math.max(0, preWindowEnd - Math.min(25, spanPts));
    if (preWindowEnd - preWindowStart + 1 >= 4) {
      try {
        const preFit = linearRegression(
          temperatureC.slice(preWindowStart, preWindowEnd + 1),
          massEval.slice(preWindowStart, preWindowEnd + 1),
        );
        if (
          Math.abs(preFit.slope) < 0.25 * Math.abs(infSlope) &&
          Number.isFinite(preFit.slope)
        ) {
          baseSlope = preFit.slope;
          baseIntercept = preFit.intercept;
          baselineMassPct = preFit.slope * tStartC + preFit.intercept;
        }
      } catch {
        // Mantém linha horizontal se regressão degenerar
      }
    }

    const rawOnset = intersectTwoLines(
      baseSlope,
      baseIntercept,
      infSlope,
      infIntercept,
    );
    const tOnsetC =
      rawOnset !== null
        ? Math.max(tStartC, Math.min(tPeakDtgC, rawOnset))
        : tStartC;

    return {
      index: idx + 1,
      tStartC,
      tOnsetC,
      tPeakDtgC,
      tEndC,
      massStartPct,
      massEndPct,
      massLossPct,
      massLossMg,
      maxRatePctPerC,
      onsetTangent: {
        baselineMassPct,
        inflectionTempC: infTemp,
        inflectionMassPct: infMass,
        slopePctPerC: infSlope,
      },
    };
  });

  if (steps.length === 0) {
    warnings.push({
      level: 'info',
      code: 'TGA_NO_STEPS_DETECTED',
      message: `Nenhuma etapa de perda de massa >= ${params.minStepMassLossPct.toFixed(1).replace('.', ',')}% foi detectada na curva TGA.`,
    });
  }

  return {
    detectedMassUnit,
    massPct,
    massSmoothedPct,
    dtgPctPerC,
    initialMassMg,
    finalMassMg,
    t5PctC,
    t10PctC,
    t50PctC,
    residualMassPct,
    totalMassLossPct,
    steps,
  };
}

interface RawDscCandidate {
  index: number;
  type: ThermalDscEventType;
  score: number;
}

interface InternalDscPeak {
  peak: DscPeak;
  startIdx: number;
  endIdx: number;
}

function computeDsc(
  temperatureC: readonly number[],
  rawSignal: readonly number[],
  params: ResolvedThermalParams,
  warnings: AnalysisWarning[],
): DscAnalysis {
  const n = temperatureC.length;
  const convention = params.heatFlowConvention;
  const beta = params.heatingRateCPerMin;
  const betaFactor = 60 / beta;

  let effectiveUnit: 'W/g' | 'mW' = 'W/g';
  let enthalpyAvailable = true;
  let heatFlow: number[];

  if (params.heatFlowUnit === 'mW') {
    if (
      params.sampleMassMg !== undefined &&
      Number.isFinite(params.sampleMassMg) &&
      params.sampleMassMg > 0
    ) {
      const massMg = params.sampleMassMg;
      heatFlow = rawSignal.map((v) => v / massMg);
      effectiveUnit = 'W/g';
      enthalpyAvailable = true;
    } else {
      heatFlow = [...rawSignal];
      effectiveUnit = 'mW';
      enthalpyAvailable = false;
      warnings.push({
        level: 'warning',
        code: 'DSC_MISSING_MASS_FOR_ENTHALPY',
        message:
          'Fluxo de calor informado em mW sem massa da amostra (sampleMassMg > 0); entalpias (ΔH) e grau de cristalinidade (Xc%) indisponíveis.',
      });
    }
  } else {
    // 1 W/g === 1 mW/mg
    heatFlow = [...rawSignal];
    effectiveUnit = 'W/g';
    enthalpyAvailable = true;
  }

  let heatFlowSmoothed: number[];
  if (params.smoothing.enabled) {
    const smoothWin = clampOddWindow(params.smoothing.windowSize, 3, n);
    const smoothPoly = Math.min(params.smoothing.polyOrder, smoothWin - 1);
    heatFlowSmoothed = savitzkyGolay(heatFlow, smoothWin, smoothPoly);
  } else {
    heatFlowSmoothed = [...heatFlow];
  }

  // Sinal canônico orientado: +1 = endotérmico para cima, -1 = exotérmico para baixo
  const endoSign = convention === 'exo_down' ? 1 : -1;
  const endoSignal = heatFlowSmoothed.map((v) => endoSign * v);

  const derivWin = clampOddWindow(
    params.smoothing.enabled ? params.smoothing.windowSize : 11,
    5,
    n,
  );
  const derivPoly = Math.min(
    3,
    Math.max(2, params.smoothing.enabled ? params.smoothing.polyOrder : 3),
    derivWin - 1,
  );
  const dEndoDt = savitzkyGolayDerivative(
    temperatureC,
    endoSignal,
    derivWin,
    derivPoly,
  );
  const dHeatFlowDt = dEndoDt.map((v) => endoSign * v);

  let minEndo = Infinity;
  let maxEndo = -Infinity;
  for (let i = 0; i < n; i += 1) {
    if (endoSignal[i] < minEndo) minEndo = endoSignal[i];
    if (endoSignal[i] > maxEndo) maxEndo = endoSignal[i];
  }
  const signalRange = maxEndo - minEndo;
  const noiseSigma = estimateNoiseSigmaMad(endoSignal);
  const sigmaDu = estimateNoiseSigmaMad(dEndoDt);

  if (signalRange <= 1e-9 || (noiseSigma > 0 && signalRange <= 8 * noiseSigma)) {
    warnings.push({
      level: 'info',
      code: 'DSC_NO_EVENTS_DETECTED',
      message:
        'Nenhum evento térmico significativo foi detectado acima do nível de ruído da linha de base.',
    });
    return {
      effectiveUnit,
      convention,
      heatFlow,
      heatFlowSmoothed,
      dHeatFlowDt,
      enthalpyAvailable,
      peaks: [],
      glassTransitions: [],
      primaryTg: null,
      crystallinity: null,
    };
  }

  const promThreshold = Math.max(
    (params.minPeakProminencePct / 100) * signalRange,
    6 * noiseSigma,
  );
  const tempSpan = Math.max(1, temperatureC[n - 1] - temperatureC[0]);
  const minPeakSepC = Math.max(5, 0.02 * tempSpan);

  const endoMax = findProminentLocalMaxima(endoSignal, promThreshold).map(
    (c): RawDscCandidate => ({
      index: c.index,
      type: 'endothermic',
      score: c.prominence,
    }),
  );
  const exoSignal = endoSignal.map((v) => -v);
  const exoMax = findProminentLocalMaxima(exoSignal, promThreshold).map(
    (c): RawDscCandidate => ({
      index: c.index,
      type: 'exothermic',
      score: c.prominence,
    }),
  );

  const mergedEndo = mergeClosePeaks(endoMax, temperatureC, minPeakSepC, 5);
  const mergedExo = mergeClosePeaks(exoMax, temperatureC, minPeakSepC, 5);
  const rawCombined = [...mergedEndo, ...mergedExo].sort(
    (a, b) => a.index - b.index,
  );

  // Passo 1: remove vales entre dois picos do mesmo sinal (ex.: mínimo entre dupla fusão DSC) que não cruzam a linha de base
  const baselineMed = computeMedian(endoSignal);
  const withoutValleys = rawCombined.filter((cand, idx) => {
    const pk = cand.index;
    const s = cand.type === 'endothermic' ? 1 : -1;

    if (
      idx - 1 >= 0 &&
      idx + 1 < rawCombined.length &&
      rawCombined[idx - 1].type !== cand.type &&
      rawCombined[idx + 1].type !== cand.type
    ) {
      if (s * (endoSignal[pk] - baselineMed) <= 2 * noiseSigma) {
        return false;
      }
    }

    return true;
  });

  // Passo 2: remove falsos picos de platô adjacentes a um pico de sinal oposto (ex.: platô pós-Tg antes de Tcc)
  const allCandidates = withoutValleys.filter((cand, idx) => {
    const pk = cand.index;
    const s = cand.type === 'endothermic' ? 1 : -1;

    const hasSameSignLeft =
      idx - 1 >= 0 && withoutValleys[idx - 1].type === cand.type;
    const hasSameSignRight =
      idx + 1 < withoutValleys.length &&
      withoutValleys[idx + 1].type === cand.type;

    if (
      !hasSameSignLeft &&
      idx + 1 < withoutValleys.length &&
      withoutValleys[idx + 1].type !== cand.type
    ) {
      const opp = withoutValleys[idx + 1];
      const leftLimit = idx > 0 ? withoutValleys[idx - 1].index : 0;
      const rightLimit =
        idx + 2 < withoutValleys.length ? withoutValleys[idx + 2].index : n - 1;

      let leftBaseIdx = pk;
      let minLeftVal = s * endoSignal[pk];
      for (let i = pk; i >= leftLimit; i -= 1) {
        const val = s * endoSignal[i];
        if (val < minLeftVal) {
          minLeftVal = val;
          leftBaseIdx = i;
        }
      }

      let afterOppIdx = opp.index;
      let maxAfterVal = s * endoSignal[opp.index];
      let maxSlopeRight = 0;
      let sawRise = false;
      for (let i = opp.index + 1; i <= rightLimit; i += 1) {
        const val = s * endoSignal[i];
        const sl = s * dEndoDt[i];
        if (sl > maxSlopeRight) maxSlopeRight = sl;
        if (val >= maxAfterVal) {
          maxAfterVal = val;
          afterOppIdx = i;
          if (val - s * endoSignal[opp.index] > 0.25 * opp.score) {
            sawRise = true;
          }
        } else if (sawRise) {
          break;
        }
        if (
          sawRise &&
          maxSlopeRight > 0 &&
          sl <= Math.max(0.05 * maxSlopeRight, 2 * sigmaDu)
        ) {
          afterOppIdx = i;
          maxAfterVal = val;
          break;
        }
      }

      const spanT = temperatureC[afterOppIdx] - temperatureC[leftBaseIdx];
      if (spanT > 1e-9) {
        const frac =
          (temperatureC[pk] - temperatureC[leftBaseIdx]) / spanT;
        const chordY = minLeftVal + frac * (maxAfterVal - minLeftVal);
        // Também rejeita rampa/platô largo pré-Tcc quando o sinal após o pico oposto retorna próximo ao nível de pk
        if (
          s * endoSignal[pk] - chordY < promThreshold ||
          (minLeftVal < maxAfterVal &&
            s * endoSignal[pk] - maxAfterVal < promThreshold)
        ) {
          return false;
        }
      }
    }

    if (
      !hasSameSignRight &&
      idx - 1 >= 0 &&
      withoutValleys[idx - 1].type !== cand.type
    ) {
      const opp = withoutValleys[idx - 1];
      const leftLimit = idx - 2 >= 0 ? withoutValleys[idx - 2].index : 0;
      const rightLimit =
        idx + 1 < withoutValleys.length ? withoutValleys[idx + 1].index : n - 1;

      let beforeOppIdx = opp.index;
      let maxBeforeVal = s * endoSignal[opp.index];
      let maxSlopeLeft = 0;
      let sawRiseLeft = false;
      for (let i = opp.index - 1; i >= leftLimit; i -= 1) {
        const val = s * endoSignal[i];
        const sl = -s * dEndoDt[i];
        if (sl > maxSlopeLeft) maxSlopeLeft = sl;
        if (val >= maxBeforeVal) {
          maxBeforeVal = val;
          beforeOppIdx = i;
          if (val - s * endoSignal[opp.index] > 0.25 * opp.score) {
            sawRiseLeft = true;
          }
        } else if (sawRiseLeft) {
          break;
        }
        if (
          sawRiseLeft &&
          maxSlopeLeft > 0 &&
          sl <= Math.max(0.05 * maxSlopeLeft, 2 * sigmaDu)
        ) {
          beforeOppIdx = i;
          maxBeforeVal = val;
          break;
        }
      }

      let rightBaseIdx = pk;
      let minRightVal = s * endoSignal[pk];
      for (let i = pk; i <= rightLimit; i += 1) {
        const val = s * endoSignal[i];
        if (val < minRightVal) {
          minRightVal = val;
          rightBaseIdx = i;
        }
      }

      const spanT = temperatureC[rightBaseIdx] - temperatureC[beforeOppIdx];
      if (spanT > 1e-9) {
        const frac =
          (temperatureC[pk] - temperatureC[beforeOppIdx]) / spanT;
        const chordY = maxBeforeVal + frac * (minRightVal - maxBeforeVal);
        if (s * endoSignal[pk] - chordY < promThreshold) {
          return false;
        }
      }
    }

    return true;
  });

  const internalPeaks: InternalDscPeak[] = [];

  for (let p = 0; p < allCandidates.length; p += 1) {
    const cand = allCandidates[p];
    const pkInit = cand.index;
    const sign = cand.type === 'endothermic' ? 1 : -1;

    const hasSameSignLeft =
      p > 0 && allCandidates[p - 1].type === cand.type;
    const hasSameSignRight =
      p + 1 < allCandidates.length && allCandidates[p + 1].type === cand.type;

    let boundLeft = 0;
    if (p > 0) {
      if (hasSameSignLeft) {
        let valleyIdx = allCandidates[p - 1].index;
        let minVal = sign * endoSignal[valleyIdx];
        for (let i = allCandidates[p - 1].index + 1; i <= pkInit; i += 1) {
          const v = sign * endoSignal[i];
          if (v < minVal) {
            minVal = v;
            valleyIdx = i;
          }
        }
        boundLeft = valleyIdx;
      } else {
        boundLeft = Math.floor(0.5 * (allCandidates[p - 1].index + pkInit));
      }
    }

    let boundRight = n - 1;
    if (p + 1 < allCandidates.length) {
      if (hasSameSignRight) {
        let valleyIdx = pkInit;
        let minVal = sign * endoSignal[pkInit];
        for (let i = pkInit + 1; i <= allCandidates[p + 1].index; i += 1) {
          const v = sign * endoSignal[i];
          if (v < minVal) {
            minVal = v;
            valleyIdx = i;
          }
        }
        boundRight = valleyIdx;
      } else {
        boundRight = Math.ceil(0.5 * (pkInit + allCandidates[p + 1].index));
      }
    }

    if (boundRight - boundLeft < 4) continue;

    // Localiza inclinações máximas nos flancos ascendente e descendente em sinal orientado `s = sign * endoSignal`
    let maxDuIdx = pkInit;
    let maxDuVal = -Infinity;
    for (let i = boundLeft; i <= pkInit; i += 1) {
      const du = sign * dEndoDt[i];
      if (du > maxDuVal) {
        maxDuVal = du;
        maxDuIdx = i;
      }
    }

    let minDuIdx = pkInit;
    let minDuVal = Infinity;
    for (let i = pkInit; i <= boundRight; i += 1) {
      const du = sign * dEndoDt[i];
      if (du < minDuVal) {
        minDuVal = du;
        minDuIdx = i;
      }
    }

    const wLeftPts = Math.max(3, pkInit - maxDuIdx);
    const wRightPts = Math.max(3, minDuIdx - pkInit);
    const hwhmLeftC = Math.max(2, temperatureC[pkInit] - temperatureC[maxDuIdx]);
    const hwhmRightC = Math.max(
      2,
      temperatureC[minDuIdx] - temperatureC[pkInit],
    );

    const bgLeftFrom = Math.max(boundLeft, pkInit - 5 * wLeftPts);
    const bgLeftTo = Math.max(bgLeftFrom, pkInit - Math.ceil(2.5 * wLeftPts));
    const bgLeftSlice: number[] = [];
    for (let i = bgLeftFrom; i <= bgLeftTo; i += 1) {
      bgLeftSlice.push(sign * dEndoDt[i]);
    }
    const bgSlopeLeft =
      bgLeftSlice.length >= 2 ? computeMedian(bgLeftSlice) : 0;

    const bgRightTo = Math.min(boundRight, pkInit + 5 * wRightPts);
    const bgRightFrom = Math.min(
      bgRightTo,
      pkInit + Math.ceil(2.5 * wRightPts),
    );
    const bgRightSlice: number[] = [];
    for (let i = bgRightFrom; i <= bgRightTo; i += 1) {
      bgRightSlice.push(sign * dEndoDt[i]);
    }
    const bgSlopeRight =
      bgRightSlice.length >= 2 ? computeMedian(bgRightSlice) : 0;

    const peakExcLeft = maxDuVal - bgSlopeLeft;
    const peakExcRight = -(minDuVal - bgSlopeRight);
    if (peakExcLeft <= 0 || peakExcRight <= 0) continue;

    const stopLeft = Math.max(0.015 * peakExcLeft, 2 * sigmaDu);
    const stopRight = Math.max(0.015 * peakExcRight, 2 * sigmaDu);
    const minLeftTemp = temperatureC[pkInit] - 5 * hwhmLeftC;
    const maxRightTemp = temperatureC[pkInit] + 5 * hwhmRightC;

    let startIdx = maxDuIdx;
    if (hasSameSignLeft) {
      startIdx = boundLeft;
    } else {
      while (startIdx > boundLeft && temperatureC[startIdx] >= minLeftTemp) {
        const exc = sign * dEndoDt[startIdx] - bgSlopeLeft;
        if (exc <= stopLeft) break;
        startIdx -= 1;
      }
    }

    let endIdx = minDuIdx;
    if (hasSameSignRight) {
      endIdx = boundRight;
    } else {
      while (endIdx < boundRight && temperatureC[endIdx] <= maxRightTemp) {
        const exc = -(sign * dEndoDt[endIdx] - bgSlopeRight);
        if (exc <= stopRight) break;
        endIdx += 1;
      }
    }

    if (endIdx - startIdx < 4) continue;

    const tStartC = temperatureC[startIdx];
    const tEndC = temperatureC[endIdx];
    const yStartEndo = endoSignal[startIdx];
    const yEndEndo = endoSignal[endIdx];
    const spanT = tEndC - tStartC;
    if (spanT <= 1e-9) continue;

    const baseSlope = (yEndEndo - yStartEndo) / spanT;
    const baseIntercept = yStartEndo - baseSlope * tStartC;

    // Refina índice do pico acima da linha de base linear
    let pk = pkInit;
    let bestNetHeight = -Infinity;
    for (let i = startIdx + 1; i < endIdx; i += 1) {
      const baseY = baseSlope * temperatureC[i] + baseIntercept;
      const h = sign * (endoSignal[i] - baseY);
      if (h > bestNetHeight) {
        bestNetHeight = h;
        pk = i;
      }
    }

    const minRequiredHeight =
      hasSameSignLeft || hasSameSignRight
        ? Math.max(3 * noiseSigma, 0.2 * promThreshold)
        : promThreshold;
    if (bestNetHeight < minRequiredHeight) continue;

    // Garante formato unimodal com retorno consistente à linha de base para picos não sobrepostos
    if (!hasSameSignLeft && !hasSameSignRight) {
      const sPk = sign * endoSignal[pk];
      const sStart = sign * yStartEndo;
      const sEnd = sign * yEndEndo;
      if (sPk - Math.max(sStart, sEnd) < 0.4 * promThreshold) {
        continue;
      }
    }

    // Flancos dentro de [startIdx, endIdx] para tangentes ASTM E794 / ISO 11357
    let ascIdx = startIdx;
    let ascSlopeSign = -Infinity;
    for (let i = startIdx; i <= pk; i += 1) {
      const s = sign * dEndoDt[i];
      if (s > ascSlopeSign) {
        ascSlopeSign = s;
        ascIdx = i;
      }
    }

    let descIdx = pk;
    let descSlopeSign = Infinity;
    for (let i = pk; i <= endIdx; i += 1) {
      const s = sign * dEndoDt[i];
      if (s < descSlopeSign) {
        descSlopeSign = s;
        descIdx = i;
      }
    }

    const ascSlope = dEndoDt[ascIdx];
    const ascIntercept = endoSignal[ascIdx] - ascSlope * temperatureC[ascIdx];
    const rawOnset = intersectTwoLines(
      ascSlope,
      ascIntercept,
      baseSlope,
      baseIntercept,
    );
    const tPeakC = temperatureC[pk];
    const tOnsetC =
      rawOnset !== null
        ? Math.max(tStartC, Math.min(tPeakC, rawOnset))
        : tStartC;

    const descSlope = dEndoDt[descIdx];
    const descIntercept =
      endoSignal[descIdx] - descSlope * temperatureC[descIdx];
    const rawEndset = intersectTwoLines(
      descSlope,
      descIntercept,
      baseSlope,
      baseIntercept,
    );
    const tEndsetC =
      rawEndset !== null
        ? Math.max(tPeakC, Math.min(tEndC, rawEndset))
        : tEndC;

    // Integração por trapézios em sinal orientado endotérmico para cima
    const subT = temperatureC.slice(startIdx, endIdx + 1);
    const subExcess = new Array<number>(subT.length);
    for (let j = 0; j < subT.length; j += 1) {
      const ti = subT[j];
      const baseY = baseSlope * ti + baseIntercept;
      subExcess[j] = endoSignal[startIdx + j] - baseY;
    }
    const integralEndo = trapezoidalIntegral(subT, subExcess);
    const enthalpyJPerG = enthalpyAvailable ? integralEndo * betaFactor : null;
    const enthalpyAbsJPerG =
      enthalpyJPerG !== null ? Math.abs(enthalpyJPerG) : null;

    const baseAtPeak = baseSlope * tPeakC + baseIntercept;
    const peakHeatFlow = endoSign * endoSignal[pk];
    const peakHeight = endoSign * (endoSignal[pk] - baseAtPeak);

    internalPeaks.push({
      startIdx,
      endIdx,
      peak: {
        index: internalPeaks.length + 1,
        type: cand.type,
        role: cand.type === 'endothermic' ? 'melting' : 'crystallization',
        tStartC,
        tOnsetC,
        tPeakC,
        tEndsetC,
        tEndC,
        peakHeatFlow,
        peakHeight,
        enthalpyJPerG,
        enthalpyAbsJPerG,
        baseline: {
          tStartC,
          yStart: endoSign * yStartEndo,
          tEndC,
          yEnd: endoSign * yEndEndo,
        },
      },
    });
  }

  // Classificação semântica de papel: pico exotérmico antes de fusão -> cristalização a frio (T_cc)
  const lastEndoPeak = [...internalPeaks]
    .reverse()
    .find((p) => p.peak.type === 'endothermic');
  if (lastEndoPeak) {
    for (const item of internalPeaks) {
      if (
        item.peak.type === 'exothermic' &&
        item.peak.tPeakC < lastEndoPeak.peak.tPeakC
      ) {
        item.peak.role = 'cold_crystallization';
      }
    }
  }

  const peaks = internalPeaks.map((item) => item.peak);

  // Detecção de Transição Vítrea (Tg) fora das janelas de picos
  const glassTransitions: DscGlassTransition[] = [];
  if (params.detectTg) {
    const masked = new Array<boolean>(n).fill(false);
    for (const item of internalPeaks) {
      const pad = Math.max(
        4,
        Math.round(0.1 * (item.endIdx - item.startIdx)),
      );
      const from = Math.max(0, item.startIdx - pad);
      const to = Math.min(n - 1, item.endIdx + pad);
      for (let i = from; i <= to; i += 1) {
        masked[i] = true;
      }
    }

    const segments: Array<[number, number]> = [];
    let segStart: number | null = null;
    for (let i = 0; i < n; i += 1) {
      if (!masked[i] && segStart === null) {
        segStart = i;
      } else if ((masked[i] || i === n - 1) && segStart !== null) {
        const segEnd = masked[i] ? i - 1 : i;
        if (
          segEnd - segStart + 1 >= 15 &&
          temperatureC[segEnd] - temperatureC[segStart] >= 15
        ) {
          segments.push([segStart, segEnd]);
        }
        segStart = null;
      }
    }

    for (const [sStart, sEnd] of segments) {
      const segLen = sEnd - sStart + 1;
      const margin = Math.max(5, Math.floor(0.15 * segLen));
      if (sStart + margin >= sEnd - margin) continue;

      const segDeriv = dEndoDt.slice(sStart, sEnd + 1);
      const medSlope = computeMedian(segDeriv);

      let infIdx = sStart + margin;
      let maxExcSlope = -Infinity;
      for (let i = sStart + margin; i <= sEnd - margin; i += 1) {
        const exc = dEndoDt[i] - medSlope;
        if (exc > maxExcSlope) {
          maxExcSlope = exc;
          infIdx = i;
        }
      }

      if (maxExcSlope <= Math.max(3 * sigmaDu, 1e-4)) continue;

      const slopeStop = Math.max(0.1 * maxExcSlope, 1.5 * sigmaDu);
      let transLeftIdx = infIdx;
      while (
        transLeftIdx > sStart + 4 &&
        dEndoDt[transLeftIdx] - medSlope > slopeStop
      ) {
        transLeftIdx -= 1;
      }

      let transRightIdx = infIdx;
      while (
        transRightIdx < sEnd - 4 &&
        dEndoDt[transRightIdx] - medSlope > slopeStop
      ) {
        transRightIdx += 1;
      }

      if (transLeftIdx - sStart < 3 || sEnd - transRightIdx < 3) continue;

      const transWidthC = temperatureC[transRightIdx] - temperatureC[transLeftIdx];
      if (transWidthC < 2 || transWidthC > 80) continue;

      let preFit;
      let postFit;
      try {
        preFit = linearRegression(
          temperatureC.slice(sStart, transLeftIdx + 1),
          endoSignal.slice(sStart, transLeftIdx + 1),
        );
        postFit = linearRegression(
          temperatureC.slice(transRightIdx, sEnd + 1),
          endoSignal.slice(transRightIdx, sEnd + 1),
        );
      } catch {
        continue;
      }

      const tInf = temperatureC[infIdx];
      const preAtInf = preFit.slope * tInf + preFit.intercept;
      const postAtInf = postFit.slope * tInf + postFit.intercept;
      const stepHeight = postAtInf - preAtInf;

      const minStepHeight = Math.max(
        4 * noiseSigma,
        0.002 * signalRange,
        3 * Math.max(preFit.rmse, postFit.rmse),
      );
      if (stepHeight <= minStepHeight) continue;

      const tSegEnd = temperatureC[sEnd];
      const endGap =
        postFit.slope * tSegEnd +
        postFit.intercept -
        (preFit.slope * tSegEnd + preFit.intercept);
      if (endGap <= 0.25 * stepHeight) continue;

      // Garante que o sinal real após a inflexão permaneça em platô (descontando eventual inclinação da linha de base)
      const tailSlice = endoSignal.slice(
        Math.max(transRightIdx, sEnd - 4),
        sEnd + 1,
      );
      const actualTailVal = computeMedian(tailSlice);
      const preAtTail = preFit.slope * tSegEnd + preFit.intercept;
      if (actualTailVal - preAtTail <= 0.25 * stepHeight) continue;

      let postMaxExcess = -Infinity;
      for (let i = transRightIdx; i <= sEnd; i += 1) {
        const exc =
          endoSignal[i] - (preFit.slope * temperatureC[i] + preFit.intercept);
        if (exc > postMaxExcess) postMaxExcess = exc;
      }
      if (postMaxExcess - (actualTailVal - preAtTail) > 0.65 * stepHeight) {
        continue;
      }

      const infSlope = dEndoDt[infIdx];
      const infIntercept = endoSignal[infIdx] - infSlope * tInf;
      const rawOnset = intersectTwoLines(
        infSlope,
        infIntercept,
        preFit.slope,
        preFit.intercept,
      );
      const rawEnd = intersectTwoLines(
        infSlope,
        infIntercept,
        postFit.slope,
        postFit.intercept,
      );

      const tOnsetC =
        rawOnset !== null
          ? Math.max(temperatureC[sStart], Math.min(tInf, rawOnset))
          : temperatureC[transLeftIdx];
      const tEndC =
        rawEnd !== null
          ? Math.max(tInf, Math.min(temperatureC[sEnd], rawEnd))
          : temperatureC[transRightIdx];

      const midSlope = 0.5 * (preFit.slope + postFit.slope);
      const midIntercept = 0.5 * (preFit.intercept + postFit.intercept);
      const midHit = findLineCurveIntersection(
        temperatureC.slice(transLeftIdx, transRightIdx + 1),
        endoSignal.slice(transLeftIdx, transRightIdx + 1),
        midSlope,
        midIntercept,
      );
      const tMidC = midHit ? midHit.x : 0.5 * (tOnsetC + tEndC);

      const deltaPhiEndo =
        postFit.slope * tMidC +
        postFit.intercept -
        (preFit.slope * tMidC + preFit.intercept);
      const deltaPhiAbs = Math.abs(deltaPhiEndo);
      const deltaHeatFlowWPerG = effectiveUnit === 'W/g' ? deltaPhiAbs : null;
      const deltaCpJPerGC = enthalpyAvailable ? deltaPhiAbs * betaFactor : null;

      // Descarta candidatos com |ΔCp| fisicamente incompatível com transição vítrea de polímeros (ex.: ruído ou subida de fusão)
      if (
        deltaCpJPerGC !== null &&
        (Math.abs(deltaCpJPerGC) < 0.05 || Math.abs(deltaCpJPerGC) > 1.8)
      ) {
        continue;
      }

      const overlapsAnyPeak = internalPeaks.some(
        (item) =>
          tEndC >= item.peak.tStartC - 2 && tOnsetC <= item.peak.tEndC + 2,
      );
      if (overlapsAnyPeak) continue;

      glassTransitions.push({
        tOnsetC,
        tMidC,
        tEndC,
        deltaHeatFlowWPerG,
        deltaCpJPerGC,
        preBaseline: {
          slope: endoSign * preFit.slope,
          intercept: endoSign * preFit.intercept,
          rangeC: [temperatureC[sStart], temperatureC[transLeftIdx]],
        },
        postBaseline: {
          slope: endoSign * postFit.slope,
          intercept: endoSign * postFit.intercept,
          rangeC: [temperatureC[transRightIdx], temperatureC[sEnd]],
        },
      });
    }
  }

  const primaryTg =
    glassTransitions.length > 0
      ? glassTransitions.reduce((best, curr) => {
          const bestVal = best.deltaCpJPerGC ?? best.deltaHeatFlowWPerG ?? 0;
          const currVal = curr.deltaCpJPerGC ?? curr.deltaHeatFlowWPerG ?? 0;
          return currVal > bestVal ? curr : best;
        })
      : null;

  // Grau de Cristalinidade (Xc%)
  let crystallinity: DscCrystallinity | null = null;
  if (
    params.enthalpy100JPerG !== undefined &&
    Number.isFinite(params.enthalpy100JPerG) &&
    params.enthalpy100JPerG > 0 &&
    enthalpyAvailable
  ) {
    const endoPeaks = peaks.filter(
      (p) => p.type === 'endothermic' && p.enthalpyAbsJPerG !== null,
    );
    if (endoPeaks.length > 0) {
      const mainMelt = endoPeaks.reduce((best, curr) =>
        (curr.enthalpyAbsJPerG ?? 0) > (best.enthalpyAbsJPerG ?? 0)
          ? curr
          : best,
      );
      const deltaHm = mainMelt.enthalpyAbsJPerG ?? 0;

      const coldCrystPeaks = peaks.filter(
        (p) =>
          p.type === 'exothermic' &&
          p.tPeakC < mainMelt.tPeakC &&
          p.enthalpyAbsJPerG !== null,
      );
      const deltaHcc = coldCrystPeaks.reduce(
        (sum, p) => sum + (p.enthalpyAbsJPerG ?? 0),
        0,
      );

      if (deltaHcc > 0) {
        warnings.push({
          level: 'info',
          code: 'DSC_COLD_CRYSTALLIZATION_SUBTRACTED',
          message: `Cristalização a frio (|ΔH_cc| = ${deltaHcc.toFixed(1).replace('.', ',')} J/g) descontada da entalpia de fusão no cálculo de Xc%.`,
        });
      }

      let xc = ((deltaHm - deltaHcc) / params.enthalpy100JPerG) * 100;
      if (xc < 0) {
        xc = 0;
        warnings.push({
          level: 'warning',
          code: 'DSC_CRYSTALLINITY_CLAMPED',
          message:
            'Diferença |ΔH_m| - |ΔH_cc| negativa; grau de cristalinidade Xc% limitado a 0%.',
        });
      }

      crystallinity = {
        crystallinityPct: xc,
        meltingEnthalpyJPerG: deltaHm,
        coldCrystallizationEnthalpyJPerG: deltaHcc,
        enthalpy100JPerG: params.enthalpy100JPerG,
        meltingPeakTempC: mainMelt.tPeakC,
        coldCrystallizationPeakTempC:
          coldCrystPeaks.length > 0 ? coldCrystPeaks[0].tPeakC : null,
      };
    }
  }

  if (peaks.length === 0 && glassTransitions.length === 0) {
    warnings.push({
      level: 'info',
      code: 'DSC_NO_EVENTS_DETECTED',
      message:
        'Nenhum pico térmico ou transição vítrea significativa foi detectado no intervalo analisado.',
    });
  }

  return {
    effectiveUnit,
    convention,
    heatFlow,
    heatFlowSmoothed,
    dHeatFlowDt,
    enthalpyAvailable,
    peaks,
    glassTransitions,
    primaryTg,
    crystallinity,
  };
}

/**
 * Executa a análise completa de Dados Térmicos (TGA/DTG ou DSC).
 */
export function computeThermal(
  input: ThermalInput,
  params?: ThermalParams,
): ThermalResult {
  const warnings: AnalysisWarning[] = [];
  const resolved = resolveThermalParams(params, warnings);

  const normalized = normalizeXYSeries(
    input.rawTemperature,
    input.rawSignal,
    {
      sortAscending: true,
      deduplicateX: 'average',
    },
  );

  if (normalized.droppedCount > 0) {
    warnings.push({
      level: 'warning',
      code: 'THERMAL_NON_FINITE_DROPPED',
      message: `${normalized.droppedCount} ponto(s) não finito(s) ou excedente(s) foram removidos durante a sanitização.`,
    });
  }

  if (normalized.duplicateXCount > 0) {
    warnings.push({
      level: 'info',
      code: 'THERMAL_DUPLICATE_TEMPERATURES_AVERAGED',
      message: `${normalized.duplicateXCount} temperatura(s) duplicada(s) foram consolidadas por média aritmética.`,
    });
  }

  if (normalized.wasSorted) {
    warnings.push({
      level: 'info',
      code: 'THERMAL_TEMPERATURES_SORTED',
      message:
        'Os dados foram ordenados em ordem crescente de temperatura para o processamento numérico.',
    });
  }

  let temperatureC = normalized.x;
  let rawSignal = normalized.y;

  if (resolved.temperatureUnit === 'K') {
    temperatureC = temperatureC.map((t) => t - KELVIN_TO_CELSIUS_OFFSET);
    warnings.push({
      level: 'info',
      code: 'THERMAL_TEMPERATURE_CONVERTED_K_TO_C',
      message:
        'Temperaturas convertidas de Kelvin (K) para graus Celsius (°C = K − 273,15).',
    });
  }

  if (resolved.temperatureRange) {
    const [tMin, tMax] = resolved.temperatureRange;
    const filteredT: number[] = [];
    const filteredY: number[] = [];
    for (let i = 0; i < temperatureC.length; i += 1) {
      if (temperatureC[i] >= tMin && temperatureC[i] <= tMax) {
        filteredT.push(temperatureC[i]);
        filteredY.push(rawSignal[i]);
      }
    }
    temperatureC = filteredT;
    rawSignal = filteredY;
  }

  const pointCount = temperatureC.length;
  if (pointCount < MIN_VALID_POINTS) {
    warnings.push({
      level: 'error',
      code: 'THERMAL_INSUFFICIENT_POINTS',
      message: `São necessários pelo menos ${MIN_VALID_POINTS} pontos válidos para análise térmica (encontrados: ${pointCount}).`,
    });
    return {
      mode: resolved.mode,
      temperatureC,
      rawSignal,
      tga:
        resolved.mode === 'tga'
          ? {
              detectedMassUnit:
                resolved.massUnit === 'mg' ? 'mg' : 'percent',
              massPct: [...rawSignal],
              massSmoothedPct: [...rawSignal],
              dtgPctPerC: new Array<number>(pointCount).fill(0),
              initialMassMg: null,
              finalMassMg: null,
              t5PctC: null,
              t10PctC: null,
              t50PctC: null,
              residualMassPct: pointCount > 0 ? rawSignal[pointCount - 1] : 0,
              totalMassLossPct: 0,
              steps: [],
            }
          : null,
      dsc:
        resolved.mode === 'dsc'
          ? {
              effectiveUnit: resolved.heatFlowUnit === 'mW' ? 'mW' : 'W/g',
              convention: resolved.heatFlowConvention,
              heatFlow: [...rawSignal],
              heatFlowSmoothed: [...rawSignal],
              dHeatFlowDt: new Array<number>(pointCount).fill(0),
              enthalpyAvailable: resolved.heatFlowUnit !== 'mW',
              peaks: [],
              glassTransitions: [],
              primaryTg: null,
              crystallinity: null,
            }
          : null,
      resolvedParams: resolved,
      pointCount,
      wasReversed: normalized.wasReversed,
      wasSorted: normalized.wasSorted,
      droppedCount: normalized.droppedCount,
      duplicateXCount: normalized.duplicateXCount,
      warnings,
    };
  }

  if (resolved.mode === 'tga') {
    return {
      mode: 'tga',
      temperatureC,
      rawSignal,
      tga: computeTga(temperatureC, rawSignal, resolved, warnings),
      dsc: null,
      resolvedParams: resolved,
      pointCount,
      wasReversed: normalized.wasReversed,
      wasSorted: normalized.wasSorted,
      droppedCount: normalized.droppedCount,
      duplicateXCount: normalized.duplicateXCount,
      warnings,
    };
  }

  return {
    mode: 'dsc',
    temperatureC,
    rawSignal,
    tga: null,
    dsc: computeDsc(temperatureC, rawSignal, resolved, warnings),
    resolvedParams: resolved,
    pointCount,
    wasReversed: normalized.wasReversed,
    wasSorted: normalized.wasSorted,
    droppedCount: normalized.droppedCount,
    duplicateXCount: normalized.duplicateXCount,
    warnings,
  };
}
