import { trapezoidalIntegral } from '../../core/math/integration.ts';
import { linearRegression } from '../../core/math/linearRegression.ts';
import { savitzkyGolay } from '../../core/math/savitzkyGolay.ts';
import type { AnalysisWarning } from '../../core/types/index.ts';
import { computeCie1931FromSpectrum } from './cie1931.ts';
import {
  fitLuminescenceDeconvolution,
  fwhmNmToEv,
  solveLinearSystem,
} from './deconvolution.ts';
import { suggestFluorophores } from './references.ts';
import {
  defaultLuminescenceParams,
  HC_EV_NM,
  KB_EV_PER_K,
  type DoubleLogBindingResult,
  type LuminescenceBaselineMethod,
  type LuminescenceInput,
  type LuminescenceLifetimeResult,
  type LuminescenceParams,
  type LuminescencePeak,
  type LuminescenceQuenchingResult,
  type LuminescenceResult,
  type LuminescenceSpectrumResult,
  type LuminescenceThermoluminescenceResult,
  type QuenchingConcentrationUnit,
  type ResolvedLuminescenceParams,
  type SternVolmerPoint,
  type StokesShiftResult,
  type ThermoluminescencePeak,
} from './schema.ts';

const CONCENTRATION_TO_MOLAR: Record<QuenchingConcentrationUnit, number> = {
  M: 1,
  mM: 1e-3,
  uM: 1e-6,
  nM: 1e-9,
};

/**
 * Resolve e normaliza os parâmetros de luminescência aplicando todos os padrões.
 */
export function resolveLuminescenceParams(
  params?: LuminescenceParams,
): ResolvedLuminescenceParams {
  const rawWin =
    params?.smoothing?.windowSize ?? defaultLuminescenceParams.smoothing.windowSize;
  const winOdd = Math.max(
    3,
    Math.round(rawWin) % 2 === 0 ? Math.round(rawWin) + 1 : Math.round(rawWin),
  );
  const rawPoly =
    params?.smoothing?.polyOrder ?? defaultLuminescenceParams.smoothing.polyOrder;
  const sgPoly = Math.max(1, Math.min(winOdd - 1, Math.round(rawPoly)));

  const wavelengthRange =
    params?.wavelengthRange &&
    Number.isFinite(params.wavelengthRange[0]) &&
    Number.isFinite(params.wavelengthRange[1])
      ? ([
          Math.min(params.wavelengthRange[0], params.wavelengthRange[1]),
          Math.max(params.wavelengthRange[0], params.wavelengthRange[1]),
        ] as [number, number])
      : null;

  const baselinePolyOrder = Math.max(
    1,
    Math.min(
      6,
      Math.round(
        params?.baselinePolyOrder ?? defaultLuminescenceParams.baselinePolyOrder,
      ),
    ),
  );
  const baselineAnchorCount = Math.max(
    baselinePolyOrder + 2,
    Math.min(
      40,
      Math.round(
        params?.baselineAnchorCount ?? defaultLuminescenceParams.baselineAnchorCount,
      ),
    ),
  );

  const rawDeconv = params?.deconvolution;
  const fitMinNm =
    rawDeconv?.fitMinNm !== undefined && Number.isFinite(rawDeconv.fitMinNm)
      ? rawDeconv.fitMinNm
      : defaultLuminescenceParams.deconvolution.fitMinNm;
  const fitMaxNm =
    rawDeconv?.fitMaxNm !== undefined && Number.isFinite(rawDeconv.fitMaxNm)
      ? rawDeconv.fitMaxNm
      : defaultLuminescenceParams.deconvolution.fitMaxNm;

  return {
    mode: params?.mode ?? defaultLuminescenceParams.mode,
    spectrumType: params?.spectrumType ?? defaultLuminescenceParams.spectrumType,
    excitationWavelengthNm:
      params?.excitationWavelengthNm !== undefined &&
      params.excitationWavelengthNm !== null &&
      Number.isFinite(params.excitationWavelengthNm) &&
      params.excitationWavelengthNm > 0
        ? params.excitationWavelengthNm
        : null,
    emissionWavelengthNm:
      params?.emissionWavelengthNm !== undefined &&
      params.emissionWavelengthNm !== null &&
      Number.isFinite(params.emissionWavelengthNm) &&
      params.emissionWavelengthNm > 0
        ? params.emissionWavelengthNm
        : null,
    wavelengthRange,
    baselineMethod:
      params?.baselineMethod ?? defaultLuminescenceParams.baselineMethod,
    baselinePolyOrder,
    baselineAnchorCount,
    aslsLambdaExp: Math.max(
      2,
      Math.min(9, params?.aslsLambdaExp ?? defaultLuminescenceParams.aslsLambdaExp),
    ),
    aslsP: Math.max(
      0.0001,
      Math.min(0.25, params?.aslsP ?? defaultLuminescenceParams.aslsP),
    ),
    aslsIterations: Math.max(
      3,
      Math.min(
        30,
        Math.round(
          params?.aslsIterations ?? defaultLuminescenceParams.aslsIterations,
        ),
      ),
    ),
    clampNegativeAfterBaseline:
      params?.clampNegativeAfterBaseline ??
      defaultLuminescenceParams.clampNegativeAfterBaseline,
    smoothing: {
      enabled:
        params?.smoothing?.enabled ?? defaultLuminescenceParams.smoothing.enabled,
      windowSize: winOdd,
      polyOrder: sgPoly,
    },
    normalization:
      params?.normalization ?? defaultLuminescenceParams.normalization,
    minProminencePct: Math.max(
      0.1,
      Math.min(
        95,
        params?.minProminencePct ?? defaultLuminescenceParams.minProminencePct,
      ),
    ),
    minPeakDistanceNm: Math.max(
      0.5,
      params?.minPeakDistanceNm ?? defaultLuminescenceParams.minPeakDistanceNm,
    ),
    minFwhmNm: Math.max(
      0,
      params?.minFwhmNm ?? defaultLuminescenceParams.minFwhmNm,
    ),
    maxFwhmNm: Math.max(
      0,
      params?.maxFwhmNm ?? defaultLuminescenceParams.maxFwhmNm,
    ),
    maxPeaks: Math.max(
      1,
      Math.min(
        50,
        Math.round(params?.maxPeaks ?? defaultLuminescenceParams.maxPeaks),
      ),
    ),
    deconvolution: {
      enabled:
        rawDeconv?.enabled ?? defaultLuminescenceParams.deconvolution.enabled,
      fitMinNm: Math.min(fitMinNm, fitMaxNm),
      fitMaxNm: Math.max(fitMinNm, fitMaxNm),
      defaultProfile:
        rawDeconv?.defaultProfile ??
        defaultLuminescenceParams.deconvolution.defaultProfile,
      localBaseline:
        rawDeconv?.localBaseline ??
        defaultLuminescenceParams.deconvolution.localBaseline,
      maxIterations: Math.max(
        10,
        Math.min(
          300,
          Math.round(
            rawDeconv?.maxIterations ??
              defaultLuminescenceParams.deconvolution.maxIterations,
          ),
        ),
      ),
      peaks: rawDeconv?.peaks ? rawDeconv.peaks.map((p) => ({ ...p })) : [],
    },
    quenchingYMode:
      params?.quenchingYMode ?? defaultLuminescenceParams.quenchingYMode,
    concentrationUnit:
      params?.concentrationUnit ?? defaultLuminescenceParams.concentrationUnit,
    manualF0:
      params?.manualF0 !== undefined &&
      params.manualF0 !== null &&
      Number.isFinite(params.manualF0) &&
      params.manualF0 > 0
        ? params.manualF0
        : null,
    tau0Ns:
      params?.tau0Ns !== undefined &&
      params.tau0Ns !== null &&
      Number.isFinite(params.tau0Ns) &&
      params.tau0Ns > 0
        ? params.tau0Ns
        : null,
    freeIntercept:
      params?.freeIntercept ?? defaultLuminescenceParams.freeIntercept,
    showDoubleLogFit:
      params?.showDoubleLogFit ?? defaultLuminescenceParams.showDoubleLogFit,
    timeUnit: params?.timeUnit ?? defaultLuminescenceParams.timeUnit,
    decayModel: params?.decayModel ?? defaultLuminescenceParams.decayModel,
    autoDecayWindow:
      params?.autoDecayWindow ?? defaultLuminescenceParams.autoDecayWindow,
    decayStart:
      params?.decayStart !== undefined &&
      params.decayStart !== null &&
      Number.isFinite(params.decayStart)
        ? params.decayStart
        : null,
    decayEnd:
      params?.decayEnd !== undefined &&
      params.decayEnd !== null &&
      Number.isFinite(params.decayEnd)
        ? params.decayEnd
        : null,
    logScaleY: params?.logScaleY ?? defaultLuminescenceParams.logScaleY,
    temperatureUnit:
      params?.temperatureUnit ?? defaultLuminescenceParams.temperatureUnit,
    heatingRateKPerS:
      params?.heatingRateKPerS !== undefined &&
      Number.isFinite(params.heatingRateKPerS) &&
      params.heatingRateKPerS > 0
        ? params.heatingRateKPerS
        : defaultLuminescenceParams.heatingRateKPerS,
    tlBaselineMethod:
      params?.tlBaselineMethod ?? defaultLuminescenceParams.tlBaselineMethod,
    tlMinProminencePct: Math.max(
      0.5,
      Math.min(
        95,
        params?.tlMinProminencePct ??
          defaultLuminescenceParams.tlMinProminencePct,
      ),
    ),
    tlMinPeakDistanceK: Math.max(
      1,
      params?.tlMinPeakDistanceK ??
        defaultLuminescenceParams.tlMinPeakDistanceK,
    ),
  };
}

/**
 * Sanitiza, ordena em X crescente e consolida pontos duplicados em X pela média de Y.
 */
function sanitizeXY(
  rawX: readonly number[],
  rawY: readonly number[],
  range?: [number, number] | null,
): {
  xs: number[];
  ys: number[];
  wasSorted: boolean;
  droppedCount: number;
  duplicateXCount: number;
} {
  const n = Math.min(rawX.length, rawY.length);
  const pairs: Array<{ x: number; y: number }> = [];
  let droppedCount = Math.abs(rawX.length - rawY.length);
  let wasSorted = false;
  let prevX = -Infinity;

  for (let i = 0; i < n; i += 1) {
    const x = rawX[i];
    const y = rawY[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      droppedCount += 1;
      continue;
    }
    if (range && (x < range[0] || x > range[1])) {
      droppedCount += 1;
      continue;
    }
    if (x < prevX) wasSorted = true;
    prevX = x;
    pairs.push({ x, y });
  }

  if (wasSorted) {
    pairs.sort((a, b) => a.x - b.x);
  }

  const xs: number[] = [];
  const ys: number[] = [];
  let duplicateXCount = 0;

  for (let i = 0; i < pairs.length; ) {
    const xVal = pairs[i].x;
    let sumY = pairs[i].y;
    let count = 1;
    let j = i + 1;
    while (j < pairs.length && Math.abs(pairs[j].x - xVal) <= 1e-12) {
      sumY += pairs[j].y;
      count += 1;
      j += 1;
    }
    if (count > 1) duplicateXCount += count - 1;
    xs.push(xVal);
    ys.push(sumY / count);
    i = j;
  }

  return { xs, ys, wasSorted, droppedCount, duplicateXCount };
}

/**
 * Linha de base linear conectando os extremos do espectro.
 */
export function computeLinearBaseline(
  xs: readonly number[],
  ys: readonly number[],
): number[] {
  const n = xs.length;
  if (n === 0) return [];
  if (n === 1) return [ys[0]];
  const x0 = xs[0];
  const x1 = xs[n - 1];
  const span = x1 - x0;
  if (Math.abs(span) < 1e-12) return ys.map(() => ys[0]);
  const y0 = ys[0];
  const y1 = ys[n - 1];
  return xs.map((x) => y0 + ((y1 - y0) * (x - x0)) / span);
}

/**
 * Resolve sistema pentadiagonal simétrico positivo definido (Cholesky O(n)) para AsLS.
 */
function solvePentadiagonalSymmetric(
  d0: ArrayLike<number>,
  d1: ArrayLike<number>,
  d2: ArrayLike<number>,
  rhs: ArrayLike<number>,
): number[] {
  const n = d0.length;
  const l0 = new Float64Array(n);
  const l1 = new Float64Array(n);
  const l2 = new Float64Array(n);

  for (let i = 0; i < n; i += 1) {
    const a2 = i >= 2 ? l2[i - 2] : 0;
    const a1 = i >= 1 ? l1[i - 1] : 0;
    const diag = d0[i] - a2 * a2 - a1 * a1;
    l0[i] = Math.sqrt(Math.max(1e-15, diag));

    if (i + 1 < n) {
      const prev = i >= 1 ? l1[i - 1] * l2[i - 1] : 0;
      l1[i] = (d1[i] - prev) / l0[i];
    }
    if (i + 2 < n) {
      l2[i] = d2[i] / l0[i];
    }
  }

  const y = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    let sum = rhs[i];
    if (i >= 1) sum -= l1[i - 1] * y[i - 1];
    if (i >= 2) sum -= l2[i - 2] * y[i - 2];
    y[i] = sum / l0[i];
  }

  const z = new Array<number>(n);
  for (let i = n - 1; i >= 0; i -= 1) {
    let sum = y[i];
    if (i + 1 < n) sum -= l1[i] * z[i + 1];
    if (i + 2 < n) sum -= l2[i] * z[i + 2];
    z[i] = sum / l0[i];
  }
  return z;
}

/**
 * Linha de base AsLS (Asymmetric Least Squares — Eilers & Boelens, 2005).
 */
export function computeAslsBaseline(
  ys: readonly number[],
  lambdaExp = 5,
  p = 0.005,
  iterations = 10,
): number[] {
  const n = ys.length;
  if (n < 5) return ys.map(() => 0);

  const lam = Math.pow(10, lambdaExp);
  const w = new Float64Array(n).fill(1);
  const d0 = new Float64Array(n);
  const d1 = new Float64Array(n);
  const d2 = new Float64Array(n);
  const rhs = new Float64Array(n);

  // Coeficientes fixos de D^T D para 2ª diferença
  const c0 = new Float64Array(n);
  const c1 = new Float64Array(n);
  const c2 = new Float64Array(n);
  for (let i = 0; i < n; i += 1) {
    if (i === 0 || i === n - 1) c0[i] = 1 * lam;
    else if (i === 1 || i === n - 2) c0[i] = 5 * lam;
    else c0[i] = 6 * lam;

    if (i + 1 < n) {
      if (i === 0 || i === n - 2) c1[i] = -2 * lam;
      else c1[i] = -4 * lam;
    }
    if (i + 2 < n) {
      c2[i] = 1 * lam;
    }
  }

  let z = new Array<number>(n).fill(0);
  for (let iter = 0; iter < iterations; iter += 1) {
    for (let i = 0; i < n; i += 1) {
      d0[i] = w[i] + c0[i];
      d1[i] = c1[i];
      d2[i] = c2[i];
      rhs[i] = w[i] * ys[i];
    }
    z = solvePentadiagonalSymmetric(d0, d1, d2, rhs);
    for (let i = 0; i < n; i += 1) {
      w[i] = ys[i] > z[i] ? p : 1 - p;
    }
  }
  return z;
}

/**
 * Linha de base polinomial iterativa sobre pontos âncora da envoltória inferior.
 */
export function computePolyAnchorBaseline(
  xs: readonly number[],
  ys: readonly number[],
  polyOrder = 3,
  anchorCount = 10,
): number[] {
  const n = xs.length;
  if (n < 4) return computeLinearBaseline(xs, ys);
  const order = Math.max(1, Math.min(6, polyOrder));
  const segs = Math.max(order + 2, Math.min(n, anchorCount));
  const xMin = xs[0];
  const xMax = xs[n - 1];
  const xSpan = Math.max(1e-12, xMax - xMin);
  const normX = (x: number) => ((x - xMin) / xSpan) * 2 - 1;

  const anchorX: number[] = [];
  const anchorY: number[] = [];
  for (let s = 0; s < segs; s += 1) {
    const start = Math.floor((s * n) / segs);
    const end = Math.max(start + 1, Math.floor(((s + 1) * n) / segs));
    let minIdx = start;
    for (let i = start + 1; i < end; i += 1) {
      if (ys[i] < ys[minIdx]) minIdx = i;
    }
    anchorX.push(normX(xs[minIdx]));
    anchorY.push(ys[minIdx]);
  }

  const m = order + 1;
  const ata: number[][] = Array.from({ length: m }, () => new Array<number>(m).fill(0));
  const atb = new Array<number>(m).fill(0);

  for (let i = 0; i < anchorX.length; i += 1) {
    const u = anchorX[i];
    const y = anchorY[i];
    const powers = new Array<number>(m);
    powers[0] = 1;
    for (let k = 1; k < m; k += 1) powers[k] = powers[k - 1] * u;
    for (let r = 0; r < m; r += 1) {
      atb[r] += powers[r] * y;
      for (let c = 0; c < m; c += 1) {
        ata[r][c] += powers[r] * powers[c];
      }
    }
  }

  const coeffs = solveLinearSystem(ata, atb);
  if (!coeffs) return computeLinearBaseline(xs, ys);

  return xs.map((x) => {
    const u = normX(x);
    let val = 0;
    let pow = 1;
    for (let k = 0; k < m; k += 1) {
      val += coeffs[k] * pow;
      pow *= u;
    }
    return val;
  });
}

function applyBaseline(
  xs: readonly number[],
  ys: readonly number[],
  method: LuminescenceBaselineMethod,
  params: ResolvedLuminescenceParams,
): number[] {
  if (method === 'none') return ys.map(() => 0);
  if (method === 'linear') return computeLinearBaseline(xs, ys);
  if (method === 'asls') {
    return computeAslsBaseline(
      ys,
      params.aslsLambdaExp,
      params.aslsP,
      params.aslsIterations,
    );
  }
  return computePolyAnchorBaseline(
    xs,
    ys,
    params.baselinePolyOrder,
    params.baselineAnchorCount,
  );
}

/**
 * Calcula o Deslocamento de Stokes a partir de λ_exc e λ_em (em nm).
 */
export function computeStokesShift(
  excitationNm: number,
  emissionNm: number,
): StokesShiftResult | null {
  if (
    !Number.isFinite(excitationNm) ||
    !Number.isFinite(emissionNm) ||
    excitationNm <= 0 ||
    emissionNm <= 0
  ) {
    return null;
  }
  const deltaLambdaNm = emissionNm - excitationNm;
  const deltaWavenumberCm1 = (1 / excitationNm - 1 / emissionNm) * 1e7;
  const deltaEnergyEv = HC_EV_NM * (1 / excitationNm - 1 / emissionNm);
  return {
    excitationNm,
    emissionNm,
    deltaLambdaNm,
    deltaWavenumberCm1,
    deltaEnergyEv,
  };
}

interface RawDetectedPeak {
  index: number;
  xRefined: number;
  intensity: number;
  prominence: number;
  xLeftHalf: number;
  xRightHalf: number;
  fwhm: number;
  leftValleyIdx: number;
  rightValleyIdx: number;
}

/**
 * Detector genérico de picos positivos com refinamento parabólico, proeminência e FWHM.
 */
function detectPositivePeaks(
  xs: readonly number[],
  ys: readonly number[],
  minProminencePct: number,
  minDistanceX: number,
  minFwhm: number,
  maxFwhm: number,
  maxPeaks: number,
): RawDetectedPeak[] {
  const n = xs.length;
  if (n < 3) return [];

  let yMin = Infinity;
  let yMax = -Infinity;
  for (let i = 0; i < n; i += 1) {
    if (ys[i] < yMin) yMin = ys[i];
    if (ys[i] > yMax) yMax = ys[i];
  }
  const ySpan = yMax - yMin;
  if (ySpan <= 1e-12) return [];
  const minPromAbs = (minProminencePct / 100) * ySpan;

  const candidates: RawDetectedPeak[] = [];

  for (let i = 1; i < n - 1; i += 1) {
    const yc = ys[i];
    if (!(yc >= ys[i - 1] && yc > ys[i + 1]) && !(yc > ys[i - 1] && yc >= ys[i + 1])) {
      continue;
    }

    // Vale à esquerda até encontrar ponto mais alto que yc
    let leftMin = yc;
    let leftValleyIdx = i;
    for (let l = i - 1; l >= 0; l -= 1) {
      if (ys[l] < leftMin) {
        leftMin = ys[l];
        leftValleyIdx = l;
      }
      if (ys[l] > yc) break;
    }

    // Vale à direita até encontrar ponto mais alto que yc
    let rightMin = yc;
    let rightValleyIdx = i;
    for (let r = i + 1; r < n; r += 1) {
      if (ys[r] < rightMin) {
        rightMin = ys[r];
        rightValleyIdx = r;
      }
      if (ys[r] > yc) break;
    }

    const baseRef = Math.max(leftMin, rightMin);
    const prominence = yc - baseRef;
    if (prominence < minPromAbs) continue;

    // Refinamento parabólico local
    const yL = ys[i - 1];
    const yR = ys[i + 1];
    const denom = yL - 2 * yc + yR;
    let xRefined = xs[i];
    if (Math.abs(denom) > 1e-15) {
      const delta = Math.max(-0.5, Math.min(0.5, (0.5 * (yL - yR)) / denom));
      const step =
        delta >= 0 ? xs[i + 1] - xs[i] : xs[i] - xs[i - 1];
      xRefined = xs[i] + delta * step;
    }

    // Meia altura relativa à base local (ou 0 se baseRef <= 0)
    const halfLevel = Math.max(0, baseRef) + 0.5 * (yc - Math.max(0, baseRef));

    let xLeftHalf = xs[leftValleyIdx];
    for (let l = i; l > 0; l -= 1) {
      if (ys[l - 1] <= halfLevel && ys[l] >= halfLevel) {
        const dy = ys[l] - ys[l - 1];
        const frac = Math.abs(dy) > 1e-15 ? (halfLevel - ys[l - 1]) / dy : 0.5;
        xLeftHalf = xs[l - 1] + frac * (xs[l] - xs[l - 1]);
        break;
      }
    }

    let xRightHalf = xs[rightValleyIdx];
    for (let r = i; r < n - 1; r += 1) {
      if (ys[r] >= halfLevel && ys[r + 1] <= halfLevel) {
        const dy = ys[r] - ys[r + 1];
        const frac = Math.abs(dy) > 1e-15 ? (ys[r] - halfLevel) / dy : 0.5;
        xRightHalf = xs[r] + frac * (xs[r + 1] - xs[r]);
        break;
      }
    }

    const fwhm = Math.max(0, xRightHalf - xLeftHalf);
    if (minFwhm > 0 && fwhm < minFwhm) continue;
    if (maxFwhm > 0 && fwhm > maxFwhm) continue;

    candidates.push({
      index: i,
      xRefined,
      intensity: yc,
      prominence,
      xLeftHalf,
      xRightHalf,
      fwhm,
      leftValleyIdx,
      rightValleyIdx,
    });
  }

  // Supressão por distância mínima (prioriza maior proeminência/intensidade)
  candidates.sort((a, b) => b.intensity - a.intensity);
  const kept: RawDetectedPeak[] = [];
  for (const cand of candidates) {
    if (kept.some((k) => Math.abs(k.xRefined - cand.xRefined) < minDistanceX)) {
      continue;
    }
    kept.push(cand);
    if (kept.length >= maxPeaks) break;
  }

  kept.sort((a, b) => a.xRefined - b.xRefined);
  return kept;
}

/**
 * Processa o modo `spectrum` (Emissão PL / Excitação PLE).
 */
function computeSpectrumMode(
  xs: number[],
  rawYs: number[],
  params: ResolvedLuminescenceParams,
  warnings: AnalysisWarning[],
): LuminescenceSpectrumResult {
  let smoothed = [...rawYs];
  if (params.smoothing.enabled && rawYs.length >= params.smoothing.windowSize) {
    try {
      smoothed = savitzkyGolay(
        rawYs,
        params.smoothing.windowSize,
        params.smoothing.polyOrder,
      );
    } catch {
      warnings.push({
        level: 'warning',
        code: 'SG_SKIPPED',
        message:
          'Janela Savitzky-Golay incompatível com o número de pontos; suavização ignorada.',
      });
    }
  }

  const baseline = applyBaseline(xs, smoothed, params.baselineMethod, params);
  const baselineCorrected = smoothed.map((y, i) => {
    const diff = y - baseline[i];
    return params.clampNegativeAfterBaseline ? Math.max(0, diff) : diff;
  });

  const totalCorrectedArea = trapezoidalIntegral(
    xs,
    baselineCorrected.map((v) => Math.max(0, v)),
  );

  let normalizationFactor = 1;
  let processed = [...baselineCorrected];
  if (params.normalization === 'max') {
    const maxVal = Math.max(...baselineCorrected);
    if (maxVal > 1e-12) {
      normalizationFactor = maxVal;
      processed = baselineCorrected.map((v) => v / maxVal);
    }
  } else if (params.normalization === 'area') {
    if (totalCorrectedArea > 1e-12) {
      normalizationFactor = totalCorrectedArea;
      processed = baselineCorrected.map((v) => v / totalCorrectedArea);
    }
  }

  const rawPeaks = detectPositivePeaks(
    xs,
    processed,
    params.minProminencePct,
    params.minPeakDistanceNm,
    params.minFwhmNm,
    params.maxFwhmNm,
    params.maxPeaks,
  );

  const maxPeakInt = rawPeaks.reduce((m, p) => Math.max(m, p.intensity), 0);
  let ySpan = 0;
  {
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of processed) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    ySpan = Math.max(1e-12, hi - lo);
  }

  const peaks: LuminescencePeak[] = rawPeaks.map((p) => {
    const winX = xs.slice(p.leftValleyIdx, p.rightValleyIdx + 1);
    const winY = processed
      .slice(p.leftValleyIdx, p.rightValleyIdx + 1)
      .map((v) => Math.max(0, v));
    const area = winX.length >= 2 ? trapezoidalIntegral(winX, winY) : 0;
    return {
      index: p.index,
      wavelengthNm: p.xRefined,
      energyEv: p.xRefined > 0 ? HC_EV_NM / p.xRefined : 0,
      intensity: p.intensity,
      rawIntensity: rawYs[p.index],
      relativeIntensityPct: maxPeakInt > 1e-12 ? (p.intensity / maxPeakInt) * 100 : 100,
      prominence: p.prominence,
      prominencePct: Math.min(100, (p.prominence / ySpan) * 100),
      fwhmNm: p.fwhm,
      fwhmEv: fwhmNmToEv(p.xRefined, p.fwhm),
      area,
      integrationWindowNm: [xs[p.leftValleyIdx], xs[p.rightValleyIdx]],
      suggestedFluorophores: suggestFluorophores(p.xRefined, params.spectrumType),
    };
  });

  const mainPeak =
    peaks.length > 0
      ? peaks.reduce((best, cur) => (cur.intensity > best.intensity ? cur : best))
      : null;

  let stokesShift: StokesShiftResult | null = null;
  if (mainPeak) {
    if (
      params.spectrumType === 'emission' &&
      params.excitationWavelengthNm !== null
    ) {
      stokesShift = computeStokesShift(
        params.excitationWavelengthNm,
        mainPeak.wavelengthNm,
      );
      if (stokesShift && stokesShift.deltaLambdaNm < 0) {
        warnings.push({
          level: 'warning',
          code: 'ANTI_STOKES_SHIFT',
          message:
            'O comprimento de onda de emissão principal é menor que λ_exc (deslocamento negativo / anti-Stokes ou upconversion).',
        });
      }
    } else if (
      params.spectrumType === 'excitation' &&
      params.emissionWavelengthNm !== null
    ) {
      stokesShift = computeStokesShift(
        mainPeak.wavelengthNm,
        params.emissionWavelengthNm,
      );
    }
  }

  const cie1931 =
    params.spectrumType === 'emission'
      ? computeCie1931FromSpectrum(xs, processed)
      : null;

  let deconvolution = null;
  if (params.deconvolution.enabled) {
    deconvolution = fitLuminescenceDeconvolution(
      xs,
      processed,
      params.deconvolution,
      peaks,
    );
    if (!deconvolution) {
      warnings.push({
        level: 'warning',
        code: 'DECONV_FAILED',
        message:
          'Não foi possível ajustar a deconvolução multi-pico na janela selecionada (verifique se há picos ou pontos suficientes).',
      });
    }
  }

  return {
    spectrumType: params.spectrumType,
    wavelengthNm: xs,
    rawIntensity: rawYs,
    smoothedIntensity: smoothed,
    baseline,
    baselineCorrected,
    processedIntensity: processed,
    peaks,
    mainPeak,
    stokesShift,
    cie1931,
    deconvolution,
    totalCorrectedArea,
    normalizationFactor,
  };
}

/**
 * Processa o modo `quenching` (Supressão de Stern-Volmer e ajuste log-log).
 */
function computeQuenchingMode(
  xs: number[],
  ys: number[],
  params: ResolvedLuminescenceParams,
  warnings: AnalysisWarning[],
): LuminescenceQuenchingResult {
  const n = xs.length;
  if (n < 2) {
    throw new Error(
      'São necessários pelo menos 2 pontos ([Q], F) para o ajuste de Stern-Volmer.',
    );
  }

  let f0Used = 1;
  let f0Source: LuminescenceQuenchingResult['f0Source'] = 'direct_ratio';

  if (params.quenchingYMode === 'intensity') {
    if (params.manualF0 !== null && params.manualF0 > 0) {
      f0Used = params.manualF0;
      f0Source = 'manual';
    } else {
      // Procura [Q] = 0 (ou menor [Q] <= 1e-12)
      const zeroIdx = xs.findIndex((q) => Math.abs(q) <= 1e-12);
      if (zeroIdx !== -1 && ys[zeroIdx] > 0) {
        f0Used = ys[zeroIdx];
        f0Source = 'auto_zero';
      } else {
        f0Used = Math.max(...ys);
        f0Source = 'auto_zero';
        warnings.push({
          level: 'warning',
          code: 'NO_ZERO_QUENCHER',
          message:
            'Nenhum ponto com [Q] = 0 foi encontrado; utilizou-se a maior intensidade observada como F₀. Informe F₀ manualmente se necessário.',
        });
      }
    }
  }

  const unitFactor = CONCENTRATION_TO_MOLAR[params.concentrationUnit];
  const validQ: number[] = [];
  const validRatio: number[] = [];
  const rawPoints: Array<{
    concentration: number;
    concentrationM: number;
    intensity: number;
    f0OverF: number;
  }> = [];

  for (let i = 0; i < n; i += 1) {
    const q = xs[i];
    const y = ys[i];
    if (params.quenchingYMode === 'intensity') {
      if (y <= 0) {
        warnings.push({
          level: 'warning',
          code: 'NON_POSITIVE_INTENSITY',
          message: `Ponto em [Q] = ${q} ignorado pois F ≤ 0 impede o cálculo de F₀/F.`,
        });
        continue;
      }
      const ratio = f0Used / y;
      validQ.push(q);
      validRatio.push(ratio);
      rawPoints.push({
        concentration: q,
        concentrationM: q * unitFactor,
        intensity: y,
        f0OverF: ratio,
      });
    } else {
      validQ.push(q);
      validRatio.push(y);
      rawPoints.push({
        concentration: q,
        concentrationM: q * unitFactor,
        intensity: y > 0 ? 1 / y : 0,
        f0OverF: y,
      });
    }
  }

  const m = validQ.length;
  if (m < 3 && params.freeIntercept) {
    throw new Error(
      'São necessários pelo menos 3 pontos válidos para regressão linear de Stern-Volmer com intercepto livre.',
    );
  }
  if (m < 2) {
    throw new Error(
      'Pontos válidos insuficientes para regressão linear de Stern-Volmer.',
    );
  }

  let ksv = 0;
  let intercept = 1;
  let ksvStandardError = 0;
  let r2 = 1;
  let rmse = 0;

  if (params.freeIntercept) {
    const fit = linearRegression(validQ, validRatio);
    ksv = fit.slope;
    intercept = fit.intercept;
    ksvStandardError = fit.slopeStandardError;
    r2 = fit.r2;
    rmse = fit.rmse;
  } else {
    // Regressão forçada em intercepto = 1: y - 1 = K_SV * x
    let sumXX = 0;
    let sumXY = 0;
    for (let i = 0; i < m; i += 1) {
      sumXX += validQ[i] * validQ[i];
      sumXY += validQ[i] * (validRatio[i] - 1);
    }
    ksv = sumXX > 1e-18 ? sumXY / sumXX : 0;
    intercept = 1;
    let ssr = 0;
    let meanY = 0;
    for (let i = 0; i < m; i += 1) meanY += validRatio[i];
    meanY /= m;
    let sst = 0;
    for (let i = 0; i < m; i += 1) {
      const pred = 1 + ksv * validQ[i];
      const r = validRatio[i] - pred;
      ssr += r * r;
      const d = validRatio[i] - meanY;
      sst += d * d;
    }
    rmse = Math.sqrt(ssr / m);
    r2 = sst > 1e-18 ? 1 - ssr / sst : 1;
    const dof = Math.max(1, m - 1);
    ksvStandardError = sumXX > 1e-18 ? Math.sqrt(ssr / dof / sumXX) : 0;
  }

  const ksvMolar = ksv / unitFactor;
  const kqMolarPerS =
    params.tau0Ns !== null && params.tau0Ns > 0
      ? ksvMolar / (params.tau0Ns * 1e-9)
      : null;

  // Diagnóstico de desvio positivo (curvatura para cima -> supressão combinada estática + dinâmica)
  let positiveCurvatureDetected = false;
  let curvatureRatio: number | null = null;
  if (m >= 5) {
    const mid = Math.floor(m / 2);
    const lowX = validQ.slice(0, Math.max(3, mid + 1));
    const lowY = validRatio.slice(0, Math.max(3, mid + 1));
    const highX = validQ.slice(Math.min(m - 3, mid));
    const highY = validRatio.slice(Math.min(m - 3, mid));
    if (lowX.length >= 3 && highX.length >= 3) {
      const lowFit = linearRegression(lowX, lowY);
      const highFit = linearRegression(highX, highY);
      if (lowFit.slope > 1e-9) {
        curvatureRatio = highFit.slope / lowFit.slope;
        if (curvatureRatio > 1.25 && r2 < 0.995) {
          positiveCurvatureDetected = true;
          warnings.push({
            level: 'warning',
            code: 'STERN_VOLMER_POSITIVE_CURVATURE',
            message: `Desvio positivo acentuado da linearidade detectado (razão de inclinação superior/inferior = ${curvatureRatio.toFixed(2).replace('.', ',')}). Isso sugere supressão combinada (dinâmica + estática) ou esfera de ação.`,
          });
        }
      }
    }
  }

  if (kqMolarPerS !== null && kqMolarPerS > 2e10) {
    warnings.push({
      level: 'info',
      code: 'KQ_ABOVE_DIFFUSION_LIMIT',
      message: `A constante bimolecular k_q = ${kqMolarPerS.toExponential(2)} M⁻¹s⁻¹ excede o limite difusional típico em água (~1–2×10¹⁰ M⁻¹s⁻¹), forte indicativo de mecanismo de supressão estática (formação de complexo no estado fundamental).`,
    });
  }

  const points: SternVolmerPoint[] = rawPoints.map((pt) => {
    const pred = intercept + ksv * pt.concentration;
    const deltaRatio = pt.f0OverF - 1; // (F0 - F) / F = F0/F - 1
    const canLog = pt.concentration > 0 && deltaRatio > 0;
    return {
      ...pt,
      predictedF0OverF: pred,
      residual: pt.f0OverF - pred,
      logQ: canLog ? Math.log10(pt.concentration) : null,
      logDeltaFOverF: canLog ? Math.log10(deltaRatio) : null,
    };
  });

  // Ajuste logarítmico duplo opcional: log10((F0 - F)/F) = log10(K_a) + n * log10([Q])
  let doubleLogFit: DoubleLogBindingResult | null = null;
  if (params.showDoubleLogFit) {
    const logQs: number[] = [];
    const logRatios: number[] = [];
    for (const pt of points) {
      if (pt.logQ !== null && pt.logDeltaFOverF !== null) {
        logQs.push(pt.logQ);
        logRatios.push(pt.logDeltaFOverF);
      }
    }
    if (logQs.length >= 3) {
      const dlReg = linearRegression(logQs, logRatios);
      const nSites = dlReg.slope;
      const logKa = dlReg.intercept;
      const ka = Math.pow(10, logKa);
      // Conversão de K_a ([unidade]^-n) para M^-n: K_a_M = K_a / (unitFactor^n)
      const kaMolar = ka / Math.pow(unitFactor, nSites);
      doubleLogFit = {
        logQ: logQs,
        logRatio: logRatios,
        predictedLogRatio: logQs.map((x) => dlReg.intercept + dlReg.slope * x),
        bindingSitesN: nSites,
        logKa,
        ka,
        kaMolar,
        r2: dlReg.r2,
        rmse: dlReg.rmse,
        pointCount: logQs.length,
      };
    }
  }

  return {
    concentrationUnit: params.concentrationUnit,
    yMode: params.quenchingYMode,
    f0Used,
    f0Source,
    points,
    ksv,
    ksvMolar,
    ksvStandardError,
    intercept,
    freeIntercept: params.freeIntercept,
    r2,
    rmse,
    kqMolarPerS,
    tau0Ns: params.tau0Ns,
    positiveCurvatureDetected,
    curvatureRatio,
    doubleLogFit,
  };
}

/**
 * Monta automaticamente um conjunto de entrada `quenching` ([Q], F) a partir de um lote
 * de espectros medidos em concentrações distintas de supressor.
 */
export function buildQuenchingInputFromBatch(
  spectra: readonly {
    concentration: number;
    wavelengthNm: readonly number[];
    intensity: readonly number[];
  }[],
  mode: 'peak_max' | 'fixed_wavelength' | 'integrated_area' = 'peak_max',
  targetWavelengthNm?: number,
): LuminescenceInput {
  const rawX: number[] = [];
  const rawY: number[] = [];

  for (const item of spectra) {
    if (!Number.isFinite(item.concentration) || item.wavelengthNm.length < 2) {
      continue;
    }
    let val = 0;
    if (mode === 'integrated_area') {
      val = trapezoidalIntegral(
        item.wavelengthNm,
        item.intensity.map((v) => Math.max(0, v)),
      );
    } else if (
      mode === 'fixed_wavelength' &&
      targetWavelengthNm !== undefined &&
      Number.isFinite(targetWavelengthNm)
    ) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < item.wavelengthNm.length; i += 1) {
        const d = Math.abs(item.wavelengthNm[i] - targetWavelengthNm);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      val = item.intensity[bestIdx];
    } else {
      val = Math.max(...item.intensity);
    }
    rawX.push(item.concentration);
    rawY.push(val);
  }

  return { rawX, rawY, sampleName: 'Curva Stern-Volmer (lote)' };
}

/**
 * Executa ajuste exponencial (mono ou bi) por Levenberg-Marquardt a partir de um vetor inicial.
 */
function runExponentialLM(
  dt: readonly number[],
  ys: readonly number[],
  model: 'mono' | 'bi',
  init: number[],
  bounds: Array<[number, number]>,
  maxIter = 120,
): { params: number[]; pred: number[]; ssr: number; iterations: number; converged: boolean } {
  const n = dt.length;
  const p = init.length;
  let vec = init.map((v, k) => Math.max(bounds[k][0], Math.min(bounds[k][1], v)));

  const evaluate = (v: readonly number[]) => {
    const pred = new Array<number>(n);
    let ssr = 0;
    if (model === 'mono') {
      const [y0, a1, tau1] = v;
      for (let i = 0; i < n; i += 1) {
        const val = y0 + a1 * Math.exp(-dt[i] / tau1);
        pred[i] = val;
        const r = ys[i] - val;
        ssr += r * r;
      }
    } else {
      const [y0, a1, tau1, a2, tau2] = v;
      for (let i = 0; i < n; i += 1) {
        const val = y0 + a1 * Math.exp(-dt[i] / tau1) + a2 * Math.exp(-dt[i] / tau2);
        pred[i] = val;
        const r = ys[i] - val;
        ssr += r * r;
      }
    }
    return { pred, ssr };
  };

  let { pred, ssr } = evaluate(vec);
  let damping = 1e-3;
  let converged = false;
  let iterations = 0;

  for (let iter = 0; iter < maxIter; iter += 1) {
    iterations = iter + 1;
    const jtj: number[][] = Array.from({ length: p }, () => new Array<number>(p).fill(0));
    const jtr = new Array<number>(p).fill(0);
    const jRow = new Array<number>(p);

    for (let i = 0; i < n; i += 1) {
      const t = dt[i];
      const r = ys[i] - pred[i];
      if (model === 'mono') {
        const [, a1, tau1] = vec;
        const e1 = Math.exp(-t / tau1);
        jRow[0] = 1;
        jRow[1] = e1;
        jRow[2] = (a1 * t * e1) / (tau1 * tau1);
      } else {
        const [, a1, tau1, a2, tau2] = vec;
        const e1 = Math.exp(-t / tau1);
        const e2 = Math.exp(-t / tau2);
        jRow[0] = 1;
        jRow[1] = e1;
        jRow[2] = (a1 * t * e1) / (tau1 * tau1);
        jRow[3] = e2;
        jRow[4] = (a2 * t * e2) / (tau2 * tau2);
      }

      for (let a = 0; a < p; a += 1) {
        jtr[a] += jRow[a] * r;
        for (let b = a; b < p; b += 1) {
          jtj[a][b] += jRow[a] * jRow[b];
        }
      }
    }
    for (let a = 0; a < p; a += 1) {
      for (let b = 0; b < a; b += 1) jtj[a][b] = jtj[b][a];
    }

    let accepted = false;
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const damped = jtj.map((row, a) =>
        row.map((val, b) => (a === b ? val + damping * Math.max(val, 1e-6) : val)),
      );
      const step = solveLinearSystem(damped, jtr);
      if (!step) {
        damping *= 10;
        continue;
      }
      const cand = vec.map((val, k) =>
        Math.max(bounds[k][0], Math.min(bounds[k][1], val + step[k])),
      );
      const candEval = evaluate(cand);
      if (candEval.ssr < ssr) {
        const rel = (ssr - candEval.ssr) / Math.max(ssr, 1e-18);
        vec = cand;
        pred = candEval.pred;
        ssr = candEval.ssr;
        damping = Math.max(1e-7, damping * 0.3);
        accepted = true;
        if (rel < 1e-10) converged = true;
        break;
      } else {
        damping = Math.min(1e9, damping * 5);
      }
    }

    if (converged || !accepted) {
      if (!accepted && damping >= 1e7) converged = true;
      break;
    }
  }

  return { params: vec, pred, ssr, iterations, converged };
}

/**
 * Processa o modo `lifetime` (Decaimento de Tempo de Vida — mono e biexponencial).
 */
function computeLifetimeMode(
  xs: number[],
  ys: number[],
  params: ResolvedLuminescenceParams,
  warnings: AnalysisWarning[],
): LuminescenceLifetimeResult {
  const n = xs.length;
  if (n < 5) {
    throw new Error(
      'São necessários pelo menos 5 pontos para ajuste de tempo de vida.',
    );
  }

  // Encontra o pico máximo para recorte automático da janela de decaimento
  let peakIdx = 0;
  for (let i = 1; i < n; i += 1) {
    if (ys[i] > ys[peakIdx]) peakIdx = i;
  }

  const t0 =
    params.autoDecayWindow || params.decayStart === null
      ? xs[peakIdx]
      : params.decayStart;
  const tEnd =
    params.autoDecayWindow || params.decayEnd === null
      ? xs[n - 1]
      : params.decayEnd;

  const fitTime: number[] = [];
  const fitExp: number[] = [];
  for (let i = 0; i < n; i += 1) {
    if (xs[i] >= t0 - 1e-12 && xs[i] <= tEnd + 1e-12) {
      fitTime.push(xs[i]);
      fitExp.push(ys[i]);
    }
  }

  const m = fitTime.length;
  const minRequired = params.decayModel === 'bi' ? 6 : 4;
  if (m < minRequired) {
    throw new Error(
      `A janela de decaimento selecionada contém apenas ${m} pontos (mínimo exigido: ${minRequired}).`,
    );
  }

  const dt = fitTime.map((t) => t - fitTime[0]);
  const dtMax = Math.max(1e-9, dt[m - 1]);
  const yStart = fitExp[0];
  const tailCount = Math.max(2, Math.floor(m * 0.1));
  let yTailMean = 0;
  for (let i = m - tailCount; i < m; i += 1) yTailMean += fitExp[i];
  yTailMean /= tailCount;
  const yMin = Math.min(...fitExp);
  const yMax = Math.max(...fitExp);
  const ySpan = Math.max(1e-9, yMax - yMin);

  // Inicialização robusta via regressão linear em ln(I - y0)
  const y0Init = Math.max(0, Math.min(yTailMean, yMin));
  const logT: number[] = [];
  const logY: number[] = [];
  for (let i = 0; i < m; i += 1) {
    const diff = fitExp[i] - y0Init;
    if (diff > ySpan * 0.03) {
      logT.push(dt[i]);
      logY.push(Math.log(diff));
    }
  }

  let tauEst = dtMax * 0.25;
  let ampEst = Math.max(1e-6, yStart - y0Init);
  if (logT.length >= 3) {
    const lin = linearRegression(logT, logY);
    if (lin.slope < -1e-9) {
      tauEst = Math.max(dtMax * 1e-4, Math.min(dtMax * 5, -1 / lin.slope));
      ampEst = Math.max(1e-6, Math.exp(lin.intercept));
    }
  }

  const tauMin = Math.max(1e-6, dtMax * 1e-4);
  const tauMax = dtMax * 20;

  let bestFit: {
    params: number[];
    pred: number[];
    ssr: number;
    iterations: number;
    converged: boolean;
  };

  if (params.decayModel === 'mono') {
    const bounds: Array<[number, number]> = [
      [yMin - ySpan, yMax],
      [0, ySpan * 5],
      [tauMin, tauMax],
    ];
    bestFit = runExponentialLM(
      dt,
      fitExp,
      'mono',
      [y0Init, ampEst, tauEst],
      bounds,
    );
  } else {
    const bounds: Array<[number, number]> = [
      [yMin - ySpan, yMax],
      [0, ySpan * 5],
      [tauMin, tauMax],
      [0, ySpan * 5],
      [tauMin, tauMax],
    ];
    const seeds: number[][] = [
      [y0Init, ampEst * 0.55, tauEst * 0.35, ampEst * 0.45, tauEst * 2.2],
      [y0Init, ampEst * 0.7, tauEst * 0.2, ampEst * 0.3, tauEst * 1.8],
      [y0Init, ampEst * 0.35, tauEst * 0.5, ampEst * 0.65, tauEst * 3.0],
    ];
    bestFit = runExponentialLM(dt, fitExp, 'bi', seeds[0], bounds);
    for (let s = 1; s < seeds.length; s += 1) {
      const cand = runExponentialLM(dt, fitExp, 'bi', seeds[s], bounds);
      if (cand.ssr < bestFit.ssr) bestFit = cand;
    }
  }

  let y0 = bestFit.params[0];
  let a1 = bestFit.params[1];
  let tau1 = bestFit.params[2];
  let a2: number | null = params.decayModel === 'bi' ? bestFit.params[3] : null;
  let tau2: number | null = params.decayModel === 'bi' ? bestFit.params[4] : null;

  // Ordena componentes biexponenciais por τ1 ≤ τ2
  if (a2 !== null && tau2 !== null && tau1 > tau2) {
    const tmpA = a1;
    const tmpT = tau1;
    a1 = a2;
    tau1 = tau2;
    a2 = tmpA;
    tau2 = tmpT;
  }

  let meanY = 0;
  for (const v of fitExp) meanY += v;
  meanY /= m;
  let sst = 0;
  for (const v of fitExp) {
    const d = v - meanY;
    sst += d * d;
  }
  const r2 = sst > 1e-18 ? Math.max(0, 1 - bestFit.ssr / sst) : 1;
  const rmse = Math.sqrt(bestFit.ssr / m);
  const residuals = fitExp.map((y, i) => y - bestFit.pred[i]);

  let f1AmpPct = 100;
  let f2AmpPct: number | null = null;
  let f1IntPct = 100;
  let f2IntPct: number | null = null;
  let tauAvgAmp = tau1;
  let tauAvgInt = tau1;

  if (a2 !== null && tau2 !== null) {
    const sumA = a1 + a2;
    const w1 = a1 * tau1;
    const w2 = a2 * tau2;
    const sumW = w1 + w2;
    f1AmpPct = sumA > 1e-12 ? (a1 / sumA) * 100 : 50;
    f2AmpPct = 100 - f1AmpPct;
    f1IntPct = sumW > 1e-12 ? (w1 / sumW) * 100 : 50;
    f2IntPct = 100 - f1IntPct;
    tauAvgAmp = sumA > 1e-12 ? (a1 * tau1 + a2 * tau2) / sumA : tau1;
    tauAvgInt = sumW > 1e-12 ? (a1 * tau1 * tau1 + a2 * tau2 * tau2) / sumW : tau1;
  }

  if (!bestFit.converged) {
    warnings.push({
      level: 'warning',
      code: 'LIFETIME_NOT_CONVERGED',
      message:
        'O ajuste exponencial atingiu o limite de iterações sem convergência estrita. Verifique a janela de decaimento ou teste o modelo monoexponencial.',
    });
  }

  return {
    timeUnit: params.timeUnit,
    model: params.decayModel,
    time: xs,
    rawIntensity: ys,
    t0: fitTime[0],
    tEnd: fitTime[m - 1],
    fitTime,
    fitExperimental: fitExp,
    fitCurve: bestFit.pred,
    residuals,
    y0,
    a1,
    tau1,
    a2,
    tau2,
    f1AmpPct,
    f2AmpPct,
    f1IntPct,
    f2IntPct,
    tauAvgAmp,
    tauAvgInt,
    r2,
    rmse,
    iterations: bestFit.iterations,
    converged: bestFit.converged,
  };
}

/**
 * Calcula energia de ativação E_a (eV) pelo método de forma de pico de Chen (1969)
 * e estimativa de Urbach a partir de T_1, T_m, T_2 em Kelvin.
 */
export function computeChenThermoluminescenceKinetics(
  t1K: number,
  tmK: number,
  t2K: number,
): {
  omegaK: number;
  deltaK: number;
  tauK: number;
  symmetryFactorMuG: number;
  estimatedOrderB: number;
  kineticOrderLabel: string;
  eaChenTauEv: number;
  eaChenDeltaEv: number;
  eaChenOmegaEv: number;
  eaChenMeanEv: number;
  eaUrbachEv: number;
} {
  const tauK = Math.max(1e-6, tmK - t1K);
  const deltaK = Math.max(1e-6, t2K - tmK);
  const omegaK = Math.max(1e-6, t2K - t1K);
  const muG = deltaK / omegaK;

  // Coeficientes de Chen (1969) para cinética de ordem geral em função de μ_g
  const dMu = muG - 0.42;
  const cTau = 1.51 + 3.0 * dMu;
  const bTau = 1.58 + 4.2 * dMu;

  const cDelta = 0.976 + 7.3 * dMu;
  const bDelta = 0.0;

  const cOmega = 2.52 + 10.2 * dMu;
  const bOmega = 1.0;

  const kTm2 = KB_EV_PER_K * tmK * tmK;
  const twoKTm = 2 * KB_EV_PER_K * tmK;

  const eaChenTauEv = Math.max(0, (cTau * kTm2) / tauK - bTau * twoKTm);
  const eaChenDeltaEv = Math.max(0, (cDelta * kTm2) / deltaK - bDelta * twoKTm);
  const eaChenOmegaEv = Math.max(0, (cOmega * kTm2) / omegaK - bOmega * twoKTm);
  const eaChenMeanEv = (eaChenTauEv + eaChenDeltaEv + eaChenOmegaEv) / 3;
  const eaUrbachEv = tmK / 500;

  // Estimativa aproximada da ordem cinética b a partir de μ_g (0,42 -> 1; 0,52 -> 2)
  const estimatedOrderB = Math.max(0.8, Math.min(2.5, 1 + (muG - 0.42) / 0.1));
  let kineticOrderLabel: string;
  if (muG < 0.445) {
    kineticOrderLabel = '1ª ordem (b ≈ 1)';
  } else if (muG > 0.495) {
    kineticOrderLabel = '2ª ordem (b ≈ 2)';
  } else {
    kineticOrderLabel = `Ordem geral (b ≈ ${estimatedOrderB.toFixed(2).replace('.', ',')})`;
  }

  return {
    omegaK,
    deltaK,
    tauK,
    symmetryFactorMuG: muG,
    estimatedOrderB,
    kineticOrderLabel,
    eaChenTauEv,
    eaChenDeltaEv,
    eaChenOmegaEv,
    eaChenMeanEv,
    eaUrbachEv,
  };
}

/**
 * Processa o modo `thermoluminescence` (Curva Glow I(T) e cinética de Chen 1969).
 */
function computeThermoluminescenceMode(
  xs: number[],
  rawYs: number[],
  params: ResolvedLuminescenceParams,
  warnings: AnalysisWarning[],
): LuminescenceThermoluminescenceResult {
  const tempDisplay = [...xs];
  const tempK =
    params.temperatureUnit === 'C' ? xs.map((t) => t + 273.15) : [...xs];

  if (tempK.some((t) => t <= 0)) {
    warnings.push({
      level: 'warning',
      code: 'TL_NON_POSITIVE_KELVIN',
      message:
        'Foram detectadas temperaturas ≤ 0 K após conversão; verifique se a unidade de temperatura (°C vs. K) está correta.',
    });
  }

  let smoothed = [...rawYs];
  if (params.smoothing.enabled && rawYs.length >= params.smoothing.windowSize) {
    try {
      smoothed = savitzkyGolay(
        rawYs,
        params.smoothing.windowSize,
        params.smoothing.polyOrder,
      );
    } catch {
      // ignora se janela exceder
    }
  }

  const baseline = applyBaseline(tempK, smoothed, params.tlBaselineMethod, params);
  const processed = smoothed.map((y, i) => Math.max(0, y - baseline[i]));
  const totalArea = trapezoidalIntegral(tempK, processed);

  const rawPeaks = detectPositivePeaks(
    tempK,
    processed,
    params.tlMinProminencePct,
    params.tlMinPeakDistanceK,
    2,
    0,
    12,
  );

  const peaks: ThermoluminescencePeak[] = [];
  for (const p of rawPeaks) {
    const tmK = p.xRefined;
    if (!Number.isFinite(tmK) || tmK <= 0) {
      continue;
    }
    const t1K = p.xLeftHalf;
    const t2K = p.xRightHalf;
    const kinetics = computeChenThermoluminescenceKinetics(t1K, tmK, t2K);
    const winT = tempK.slice(p.leftValleyIdx, p.rightValleyIdx + 1);
    const winI = processed.slice(p.leftValleyIdx, p.rightValleyIdx + 1);
    const area = winT.length >= 2 ? trapezoidalIntegral(winT, winI) : 0;

    peaks.push({
      index: p.index,
      tmK,
      tmC: tmK - 273.15,
      t1K,
      t1C: t1K - 273.15,
      t2K,
      t2C: t2K - 273.15,
      intensity: p.intensity,
      ...kinetics,
      area,
    });
  }

  const mainPeak =
    peaks.length > 0
      ? peaks.reduce((best, cur) => (cur.intensity > best.intensity ? cur : best))
      : null;

  if (peaks.length === 0) {
    warnings.push({
      level: 'info',
      code: 'TL_NO_PEAKS',
      message:
        'Nenhum pico glow foi detectado com os critérios atuais de proeminência e distância mínima.',
    });
  }

  return {
    temperatureUnit: params.temperatureUnit,
    heatingRateKPerS: params.heatingRateKPerS,
    temperatureDisplay: tempDisplay,
    temperatureK: tempK,
    rawIntensity: rawYs,
    baseline,
    processedIntensity: processed,
    peaks,
    mainPeak,
    totalArea,
  };
}

/**
 * Função principal pura do módulo de Espectroscopia de Luminescência.
 */
export function computeLuminescence(
  input: LuminescenceInput,
  params?: LuminescenceParams,
): LuminescenceResult {
  const resolved = resolveLuminescenceParams(params);
  const warnings: AnalysisWarning[] = [];

  const range = resolved.mode === 'spectrum' ? resolved.wavelengthRange : null;
  const { xs, ys, wasSorted, droppedCount, duplicateXCount } = sanitizeXY(
    input.rawX,
    input.rawY,
    range,
  );

  if (xs.length < 2) {
    throw new Error(
      'São necessários pelo menos 2 pontos numéricos válidos para o processamento de Luminescência.',
    );
  }

  if (wasSorted) {
    warnings.push({
      level: 'info',
      code: 'SORTED_X',
      message:
        'Os pontos de entrada foram reordenados em ordem crescente do eixo X.',
    });
  }

  let spectrum: LuminescenceSpectrumResult | null = null;
  let quenching: LuminescenceQuenchingResult | null = null;
  let lifetime: LuminescenceLifetimeResult | null = null;
  let thermoluminescence: LuminescenceThermoluminescenceResult | null = null;

  if (resolved.mode === 'spectrum') {
    spectrum = computeSpectrumMode(xs, ys, resolved, warnings);
  } else if (resolved.mode === 'quenching') {
    quenching = computeQuenchingMode(xs, ys, resolved, warnings);
  } else if (resolved.mode === 'lifetime') {
    lifetime = computeLifetimeMode(xs, ys, resolved, warnings);
  } else {
    thermoluminescence = computeThermoluminescenceMode(xs, ys, resolved, warnings);
  }

  return {
    mode: resolved.mode,
    spectrum,
    quenching,
    lifetime,
    thermoluminescence,
    resolvedParams: resolved,
    pointCount: xs.length,
    wasSorted,
    droppedCount,
    duplicateXCount,
    warnings,
  };
}
