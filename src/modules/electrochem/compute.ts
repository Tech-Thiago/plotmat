import type { AnalysisWarning } from '../../core/types/index.ts';
import {
  defaultElectrochemParams,
  type EisModelCurvePoint,
  type EisPoint,
  type EisProcessedPoint,
  type EisRandlesResult,
  type ElectrochemCurrentUnit,
  type ElectrochemInput,
  type ElectrochemParams,
  type ElectrochemPotentialUnit,
  type ElectrochemResult,
  type PittingProcessedPoint,
  type PittingResult,
  type PolarizationPoint,
  type ResolvedElectrochemParams,
  type TafelBranchFit,
  type TafelLinePoint,
  type TafelProcessedPoint,
  type TafelResult,
} from './schema.ts';

// ============================================================================
// Constantes normativas (ASTM G102)
// ============================================================================

/** Constante $K_1$ da ASTM G102 em $\text{mm}\cdot\text{g}/(\mu\text{A}\cdot\text{cm}\cdot\text{ano})$. */
export const ASTM_G102_K1_MM_YR = 3.27e-3;

/** Constante $K_{1,\text{mpy}}$ da ASTM G102 em $\text{mpy}\cdot\text{g}/(\mu\text{A}\cdot\text{cm})$. */
export const ASTM_G102_K1_MPY = 0.1288;

/** Fator de conversão exato: $1\ \text{mm/ano} = 39{,}3701\ \text{mpy}$. */
export const MM_YR_TO_MPY = 39.3701;

// ============================================================================
// Conversores de unidades
// ============================================================================

/** Converte potencial elétrico da unidade de entrada para Volts (V). */
export function potentialToVolts(
  value: number,
  unit: ElectrochemPotentialUnit,
): number {
  return unit === 'mV' ? value / 1000 : value;
}

/** Converte potencial em Volts (V) para a unidade de exibição/entrada. */
export function voltsToPotentialUnit(
  valueV: number,
  unit: ElectrochemPotentialUnit,
): number {
  return unit === 'mV' ? valueV * 1000 : valueV;
}

/** Converte densidade de corrente da unidade de entrada para $\mu\text{A/cm}^2$. */
export function currentToUaCm2(
  value: number,
  unit: ElectrochemCurrentUnit,
): number {
  switch (unit) {
    case 'uA/cm2':
      return value;
    case 'mA/cm2':
      return value * 1000;
    case 'A/cm2':
      return value * 1e6;
  }
}

/** Converte densidade de corrente de $\mu\text{A/cm}^2$ para a unidade especificada. */
export function uaCm2ToCurrentUnit(
  valueUa: number,
  unit: ElectrochemCurrentUnit,
): number {
  switch (unit) {
    case 'uA/cm2':
      return valueUa;
    case 'mA/cm2':
      return valueUa / 1000;
    case 'A/cm2':
      return valueUa / 1e6;
  }
}

/** Resolve parâmetros parciais de `electrochem` aplicando padrões normativos. */
export function resolveElectrochemParams(
  params?: ElectrochemParams,
): ResolvedElectrochemParams {
  const mode = params?.mode ?? defaultElectrochemParams.mode;
  const potentialUnit =
    params?.potentialUnit ?? defaultElectrochemParams.potentialUnit;
  const currentUnit =
    params?.currentUnit ?? defaultElectrochemParams.currentUnit;
  const referenceElectrode =
    params?.referenceElectrode ?? defaultElectrochemParams.referenceElectrode;

  const rawCath =
    params?.cathodicWindowOffsetMv ??
    defaultElectrochemParams.cathodicWindowOffsetMv;
  const cathodicWindowOffsetMv: [number, number] =
    Number.isFinite(rawCath[0]) && Number.isFinite(rawCath[1])
      ? rawCath[0] <= rawCath[1]
        ? [rawCath[0], rawCath[1]]
        : [rawCath[1], rawCath[0]]
      : [...defaultElectrochemParams.cathodicWindowOffsetMv];

  const rawAnod =
    params?.anodicWindowOffsetMv ??
    defaultElectrochemParams.anodicWindowOffsetMv;
  const anodicWindowOffsetMv: [number, number] =
    Number.isFinite(rawAnod[0]) && Number.isFinite(rawAnod[1])
      ? rawAnod[0] <= rawAnod[1]
        ? [rawAnod[0], rawAnod[1]]
        : [rawAnod[1], rawAnod[0]]
      : [...defaultElectrochemParams.anodicWindowOffsetMv];

  const equivalentWeight =
    params?.equivalentWeight !== undefined &&
    Number.isFinite(params.equivalentWeight) &&
    params.equivalentWeight > 0
      ? params.equivalentWeight
      : defaultElectrochemParams.equivalentWeight;

  const densityGcm3 =
    params?.densityGcm3 !== undefined &&
    Number.isFinite(params.densityGcm3) &&
    params.densityGcm3 > 0
      ? params.densityGcm3
      : defaultElectrochemParams.densityGcm3;

  const pittingThresholdUaCm2 =
    params?.pittingThresholdUaCm2 !== undefined &&
    Number.isFinite(params.pittingThresholdUaCm2) &&
    params.pittingThresholdUaCm2 > 0
      ? params.pittingThresholdUaCm2
      : defaultElectrochemParams.pittingThresholdUaCm2;

  let passiveWindowV: [number, number] | null = null;
  if (
    params?.passiveWindowV &&
    Number.isFinite(params.passiveWindowV[0]) &&
    Number.isFinite(params.passiveWindowV[1])
  ) {
    passiveWindowV =
      params.passiveWindowV[0] <= params.passiveWindowV[1]
        ? [params.passiveWindowV[0], params.passiveWindowV[1]]
        : [params.passiveWindowV[1], params.passiveWindowV[0]];
  }

  const impedanceUnit =
    params?.impedanceUnit ?? defaultElectrochemParams.impedanceUnit;
  const zImSignConvention =
    params?.zImSignConvention ?? defaultElectrochemParams.zImSignConvention;
  const useCpe = params?.useCpe ?? defaultElectrochemParams.useCpe;

  return {
    mode,
    potentialUnit,
    currentUnit,
    referenceElectrode,
    cathodicWindowOffsetMv,
    anodicWindowOffsetMv,
    equivalentWeight,
    densityGcm3,
    pittingThresholdUaCm2,
    passiveWindowV,
    impedanceUnit,
    zImSignConvention,
    useCpe,
  };
}

// ============================================================================
// Utilitários matemáticos internos (OLS, mediana, álgebra linear, EIS)
// ============================================================================

interface OlsResult {
  intercept: number;
  slope: number;
  interceptStdErr: number;
  slopeStdErr: number;
  r2: number;
  rmse: number;
  n: number;
}

function fitLinearOls(xs: readonly number[], ys: readonly number[]): OlsResult | null {
  const n = xs.length;
  if (n < 2 || ys.length !== n) return null;

  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i++) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }

  if (sxx <= 0) return null;

  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;

  let sse = 0;
  for (let i = 0; i < n; i++) {
    const r = ys[i] - (intercept + slope * xs[i]);
    sse += r * r;
  }

  const dof = n - 2;
  const s2 = dof > 0 ? sse / dof : 0;
  const slopeStdErr = dof > 0 ? Math.sqrt(s2 / sxx) : 0;
  const interceptStdErr =
    dof > 0 ? Math.sqrt(s2 * (1 / n + (meanX * meanX) / sxx)) : 0;
  const r2 = syy > 0 ? Math.max(0, Math.min(1, 1 - sse / syy)) : 1;
  const rmse = Math.sqrt(sse / n);

  return {
    intercept,
    slope,
    interceptStdErr,
    slopeStdErr,
    r2,
    rmse,
    n,
  };
}

function computeMedian(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Estima $E_{\text{corr}}$ a partir de pontos ordenados por `potentialV` crescente:
 * prioriza interpolação linear de cruzamento de zero de `currentUaCm2`;
 * na ausência de troca de sinal, utiliza o potencial do ponto de mínimo $|i|$.
 */
function estimateECorrV(
  points: readonly { potentialV: number; currentUaCm2: number; absCurrentUaCm2: number }[],
): number {
  let minIdx = 0;
  let minAbs = Infinity;
  for (let i = 0; i < points.length; i++) {
    if (points[i].absCurrentUaCm2 < minAbs) {
      minAbs = points[i].absCurrentUaCm2;
      minIdx = i;
    }
  }
  const fallbackE = points[minIdx].potentialV;

  // Se houver ponto exatamente em i = 0
  if (points[minIdx].currentUaCm2 === 0) {
    return fallbackE;
  }

  // Busca cruzamentos de zero e escolhe o mais próximo do mínimo de |i|
  let bestCrossE: number | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const i1 = points[i].currentUaCm2;
    const i2 = points[i + 1].currentUaCm2;
    if ((i1 < 0 && i2 > 0) || (i1 > 0 && i2 < 0)) {
      const t = -i1 / (i2 - i1);
      const eCross =
        points[i].potentialV + t * (points[i + 1].potentialV - points[i].potentialV);
      const dist = Math.abs(eCross - fallbackE);
      if (dist < bestDist) {
        bestDist = dist;
        bestCrossE = eCross;
      }
    }
  }

  return bestCrossE ?? fallbackE;
}

/** Resolve sistema linear $A x = b$ via eliminação gaussiana com pivotamento parcial. */
function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-18 || !Number.isFinite(maxVal)) return null;

    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / pivot;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = M[r][n];
    for (let c = r + 1; c < n; c++) {
      sum -= M[r][c] * x[c];
    }
    const diag = M[r][r];
    if (!Number.isFinite(diag) || Math.abs(diag) < 1e-18) return null;
    x[r] = sum / diag;
  }

  return x.every(Number.isFinite) ? x : null;
}

/** Inverte matriz quadrada simétrica pequena ($p \times p$) via Gauss–Jordan com pivotamento. */
function invertMatrix(A: number[][]): number[][] | null {
  const n = A.length;
  const M: number[][] = A.map((row, i) => [
    ...row,
    ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  ]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-18 || !Number.isFinite(maxVal)) return null;

    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let c = 0; c < 2 * n; c++) {
      M[col][c] /= pivot;
    }

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let c = 0; c < 2 * n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const inv = M.map((row) => row.slice(n));
  return inv.every((row) => row.every(Number.isFinite)) ? inv : null;
}

/**
 * Avalia o circuito equivalente de Randles–CPE em frequência angular $\omega$ (rad/s):
 * $Z(\omega) = R_s + \frac{R_{ct}}{1 + R_{ct} Q (j\omega)^n}$,
 * onde $(j\omega)^n = \omega^n [\cos(n\pi/2) + j\sin(n\pi/2)]$.
 */
export function evaluateRandlesCpe(
  omegaRadS: number,
  rs: number,
  rct: number,
  q: number,
  n: number,
): { zReal: number; zImag: number } {
  const wn = Math.pow(omegaRadS, n);
  const angle = (n * Math.PI) / 2;
  const rqwn = rct * q * wn;
  const dr = 1 + rqwn * Math.cos(angle);
  const di = rqwn * Math.sin(angle);
  const denom = dr * dr + di * di;
  return {
    zReal: rs + (rct * dr) / denom,
    zImag: -(rct * di) / denom,
  };
}

// ============================================================================
// Modo 1: Extrapolação de Tafel (ASTM G102 / G59)
// ============================================================================

export interface TafelComputation {
  result: TafelResult;
  pointCount: number;
  droppedCount: number;
  wasSorted: boolean;
  warnings: AnalysisWarning[];
}

export function computeTafel(
  rawPoints: readonly PolarizationPoint[],
  params?: ElectrochemParams,
): TafelComputation {
  const resolved = resolveElectrochemParams({ ...params, mode: 'tafel' });
  const warnings: AnalysisWarning[] = [];

  const sanitized: {
    originalIndex: number;
    potential: number;
    currentDensity: number;
    potentialV: number;
    currentUaCm2: number;
    absCurrentUaCm2: number;
    log10AbsCurrent: number | null;
  }[] = [];

  let droppedCount = 0;
  for (let i = 0; i < rawPoints.length; i++) {
    const pt = rawPoints[i];
    if (
      !pt ||
      !Number.isFinite(pt.potential) ||
      !Number.isFinite(pt.currentDensity)
    ) {
      droppedCount++;
      continue;
    }
    const potentialV = potentialToVolts(pt.potential, resolved.potentialUnit);
    const currentUaCm2 = currentToUaCm2(pt.currentDensity, resolved.currentUnit);
    const absCurrentUaCm2 = Math.abs(currentUaCm2);
    sanitized.push({
      originalIndex: i,
      potential: pt.potential,
      currentDensity: pt.currentDensity,
      potentialV,
      currentUaCm2,
      absCurrentUaCm2,
      log10AbsCurrent: absCurrentUaCm2 > 0 ? Math.log10(absCurrentUaCm2) : null,
    });
  }

  let wasSorted = false;
  for (let i = 1; i < sanitized.length; i++) {
    if (sanitized[i].potentialV < sanitized[i - 1].potentialV) {
      wasSorted = true;
      break;
    }
  }
  if (wasSorted) {
    sanitized.sort((a, b) => a.potentialV - b.potentialV);
  }

  const emptyResult = (
    eCorrInitV = 0,
    points: TafelProcessedPoint[] = [],
  ): TafelComputation => ({
    result: {
      valid: false,
      potentialUnit: resolved.potentialUnit,
      currentUnit: resolved.currentUnit,
      referenceElectrode: resolved.referenceElectrode,
      equivalentWeight: resolved.equivalentWeight,
      densityGcm3: resolved.densityGcm3,
      eCorrInitV,
      eCorrV: NaN,
      eCorrMv: NaN,
      log10ICorr: NaN,
      iCorrUaCm2: NaN,
      betaAVPerDec: NaN,
      betaAMvPerDec: NaN,
      betaAMvPerDecStdErr: NaN,
      betaCVPerDec: NaN,
      betaCMvPerDec: NaN,
      betaCMvPerDecStdErr: NaN,
      sternGearyBMv: NaN,
      sternGearyBV: NaN,
      polarizationResistanceOhmCm2: NaN,
      corrosionRateMmYr: NaN,
      corrosionRateMpy: NaN,
      cathodicFit: null,
      anodicFit: null,
      points,
      cathodicLinePoints: [],
      anodicLinePoints: [],
    },
    pointCount: sanitized.length,
    droppedCount,
    wasSorted,
    warnings,
  });

  if (sanitized.length < 6) {
    warnings.push({
      level: 'error',
      code: 'TAFEL_INSUFFICIENT_DATA',
      message: `São necessários pelo menos 6 pontos válidos para extrapolação de Tafel (recebidos: ${sanitized.length}).`,
    });
    const pts: TafelProcessedPoint[] = sanitized.map((p, idx) => ({
      ...p,
      index: idx,
      branch: 'none',
    }));
    return emptyResult(sanitized.length > 0 ? estimateECorrV(sanitized) : 0, pts);
  }

  const eCorrInitV = estimateECorrV(sanitized);

  const cathMinV = eCorrInitV + resolved.cathodicWindowOffsetMv[0] / 1000;
  const cathMaxV = eCorrInitV + resolved.cathodicWindowOffsetMv[1] / 1000;
  const anodMinV = eCorrInitV + resolved.anodicWindowOffsetMv[0] / 1000;
  const anodMaxV = eCorrInitV + resolved.anodicWindowOffsetMv[1] / 1000;

  const cathXs: number[] = [];
  const cathYs: number[] = [];
  const anodXs: number[] = [];
  const anodYs: number[] = [];

  const processedPoints: TafelProcessedPoint[] = sanitized.map((p, idx) => {
    let branch: 'cathodic' | 'anodic' | 'none' = 'none';
    if (p.log10AbsCurrent !== null) {
      if (p.potentialV >= cathMinV - 1e-9 && p.potentialV <= cathMaxV + 1e-9) {
        branch = 'cathodic';
        cathXs.push(p.log10AbsCurrent);
        cathYs.push(p.potentialV);
      } else if (
        p.potentialV >= anodMinV - 1e-9 &&
        p.potentialV <= anodMaxV + 1e-9
      ) {
        branch = 'anodic';
        anodXs.push(p.log10AbsCurrent);
        anodYs.push(p.potentialV);
      }
    }
    return {
      ...p,
      index: idx,
      branch,
    };
  });

  if (cathXs.length < 3) {
    warnings.push({
      level: cathXs.length < 2 ? 'error' : 'warning',
      code: 'TAFEL_FEW_CATHODIC_POINTS',
      message: `Janela catódica [${resolved.cathodicWindowOffsetMv[0]}, ${resolved.cathodicWindowOffsetMv[1]}] mV contém apenas ${cathXs.length} ponto(s) (recomendado ≥ 3).`,
    });
  }

  if (anodXs.length < 3) {
    warnings.push({
      level: anodXs.length < 2 ? 'error' : 'warning',
      code: 'TAFEL_FEW_ANODIC_POINTS',
      message: `Janela anódica [${resolved.anodicWindowOffsetMv[0]}, ${resolved.anodicWindowOffsetMv[1]}] mV contém apenas ${anodXs.length} ponto(s) (recomendado ≥ 3).`,
    });
  }

  const cathOls = fitLinearOls(cathXs, cathYs);
  const anodOls = fitLinearOls(anodXs, anodYs);

  if (!cathOls || !anodOls) {
    warnings.push({
      level: 'error',
      code: 'TAFEL_FIT_FAILED',
      message:
        'Não foi possível ajustar as retas de Tafel nos ramos catódico e/ou anódico com as janelas configuradas.',
    });
    return emptyResult(eCorrInitV, processedPoints);
  }

  const cathodicFit: TafelBranchFit = {
    pointCount: cathOls.n,
    interceptV: cathOls.intercept,
    interceptVStdErr: cathOls.interceptStdErr,
    slopeVPerDec: cathOls.slope,
    slopeVPerDecStdErr: cathOls.slopeStdErr,
    betaVPerDec: Math.abs(cathOls.slope),
    betaMvPerDec: Math.abs(cathOls.slope) * 1000,
    betaMvPerDecStdErr: cathOls.slopeStdErr * 1000,
    r2: cathOls.r2,
    rmseV: cathOls.rmse,
    windowRangeV: [cathMinV, cathMaxV],
  };

  const anodicFit: TafelBranchFit = {
    pointCount: anodOls.n,
    interceptV: anodOls.intercept,
    interceptVStdErr: anodOls.interceptStdErr,
    slopeVPerDec: anodOls.slope,
    slopeVPerDecStdErr: anodOls.slopeStdErr,
    betaVPerDec: Math.abs(anodOls.slope),
    betaMvPerDec: Math.abs(anodOls.slope) * 1000,
    betaMvPerDecStdErr: anodOls.slopeStdErr * 1000,
    r2: anodOls.r2,
    rmseV: anodOls.rmse,
    windowRangeV: [anodMinV, anodMaxV],
  };

  const denom = anodOls.slope - cathOls.slope;
  if (Math.abs(denom) < 1e-12 || anodOls.slope <= 0 || cathOls.slope >= 0) {
    warnings.push({
      level: 'error',
      code: 'TAFEL_INVALID_SLOPES',
      message:
        'As inclinações dos ramos anódico (b_a > 0) e catódico (b_c < 0) não convergem para uma interseção física válida.',
    });
    return {
      ...emptyResult(eCorrInitV, processedPoints),
      result: {
        ...emptyResult(eCorrInitV, processedPoints).result,
        cathodicFit,
        anodicFit,
      },
    };
  }

  // Interseção exata: a_a + b_a * log10(i_corr) = a_c + b_c * log10(i_corr)
  const log10ICorr = (cathOls.intercept - anodOls.intercept) / denom;
  const iCorrUaCm2 = Math.pow(10, log10ICorr);
  const eCorrV = anodOls.intercept + anodOls.slope * log10ICorr;
  const eCorrMv = eCorrV * 1000;

  const betaAVPerDec = anodicFit.betaVPerDec;
  const betaCVPerDec = cathodicFit.betaVPerDec;
  const betaAMvPerDec = anodicFit.betaMvPerDec;
  const betaCMvPerDec = cathodicFit.betaMvPerDec;

  const sternGearyBV =
    (betaAVPerDec * betaCVPerDec) / (Math.LN10 * (betaAVPerDec + betaCVPerDec));
  const sternGearyBMv = sternGearyBV * 1000;
  const polarizationResistanceOhmCm2 = sternGearyBV / (iCorrUaCm2 * 1e-6);

  const corrosionRateMmYr =
    ASTM_G102_K1_MM_YR *
    (iCorrUaCm2 / resolved.densityGcm3) *
    resolved.equivalentWeight;
  const corrosionRateMpy = corrosionRateMmYr * MM_YR_TO_MPY;

  // Diagnósticos de qualidade
  if (anodicFit.r2 < 0.95) {
    warnings.push({
      level: 'warning',
      code: 'TAFEL_LOW_R2_ANODIC',
      message: `Linearidade baixa no ramo anódico (R²_a = ${anodicFit.r2.toFixed(4)} < 0,95). Verifique a janela anódica ou possível passivação.`,
    });
  }
  if (cathodicFit.r2 < 0.95) {
    warnings.push({
      level: 'warning',
      code: 'TAFEL_LOW_R2_CATHODIC',
      message: `Linearidade baixa no ramo catódico (R²_c = ${cathodicFit.r2.toFixed(4)} < 0,95). Verifique a janela catódica ou controle difusional.`,
    });
  }
  if (betaAMvPerDec < 20 || betaAMvPerDec > 300) {
    warnings.push({
      level: 'warning',
      code: 'TAFEL_BETA_A_OUT_OF_RANGE',
      message: `Constante anódica β_a = ${betaAMvPerDec.toFixed(1)} mV/dec fora da faixa típica (20–300 mV/dec).`,
    });
  }
  if (betaCMvPerDec < 20 || betaCMvPerDec > 300) {
    warnings.push({
      level: 'warning',
      code: 'TAFEL_BETA_C_OUT_OF_RANGE',
      message: `Constante catódica β_c = ${betaCMvPerDec.toFixed(1)} mV/dec fora da faixa típica (20–300 mV/dec).`,
    });
  }

  // Retas extrapoladas para plotagem
  const lineSteps = 40;
  const cathEStart = Math.min(cathMinV, eCorrV - 0.05);
  const cathEEnd = eCorrV + 0.03;
  const cathodicLinePoints: TafelLinePoint[] = [];
  for (let k = 0; k < lineSteps; k++) {
    const eV = cathEStart + (k / (lineSteps - 1)) * (cathEEnd - cathEStart);
    const log10I = (eV - cathOls.intercept) / cathOls.slope;
    cathodicLinePoints.push({
      potentialV: eV,
      log10AbsCurrent: log10I,
      absCurrentUaCm2: Math.pow(10, log10I),
    });
  }

  const anodEStart = eCorrV - 0.03;
  const anodEEnd = Math.max(anodMaxV, eCorrV + 0.05);
  const anodicLinePoints: TafelLinePoint[] = [];
  for (let k = 0; k < lineSteps; k++) {
    const eV = anodEStart + (k / (lineSteps - 1)) * (anodEEnd - anodEStart);
    const log10I = (eV - anodOls.intercept) / anodOls.slope;
    anodicLinePoints.push({
      potentialV: eV,
      log10AbsCurrent: log10I,
      absCurrentUaCm2: Math.pow(10, log10I),
    });
  }

  return {
    result: {
      valid: true,
      potentialUnit: resolved.potentialUnit,
      currentUnit: resolved.currentUnit,
      referenceElectrode: resolved.referenceElectrode,
      equivalentWeight: resolved.equivalentWeight,
      densityGcm3: resolved.densityGcm3,
      eCorrInitV,
      eCorrV,
      eCorrMv,
      log10ICorr,
      iCorrUaCm2,
      betaAVPerDec,
      betaAMvPerDec,
      betaAMvPerDecStdErr: anodicFit.betaMvPerDecStdErr,
      betaCVPerDec,
      betaCMvPerDec,
      betaCMvPerDecStdErr: cathodicFit.betaMvPerDecStdErr,
      sternGearyBMv,
      sternGearyBV,
      polarizationResistanceOhmCm2,
      corrosionRateMmYr,
      corrosionRateMpy,
      cathodicFit,
      anodicFit,
      points: processedPoints,
      cathodicLinePoints,
      anodicLinePoints,
    },
    pointCount: sanitized.length,
    droppedCount,
    wasSorted,
    warnings,
  };
}

// ============================================================================
// Modo 2: Polarização Potenciodinâmica — Passivação e Pite (ASTM G61)
// ============================================================================

export interface PittingComputation {
  result: PittingResult;
  pointCount: number;
  droppedCount: number;
  wasSorted: boolean;
  warnings: AnalysisWarning[];
}

export function computePitting(
  rawPoints: readonly PolarizationPoint[],
  params?: ElectrochemParams,
): PittingComputation {
  const resolved = resolveElectrochemParams({ ...params, mode: 'pitting' });
  const warnings: AnalysisWarning[] = [];

  const sanitized: {
    originalIndex: number;
    potential: number;
    currentDensity: number;
    potentialV: number;
    currentUaCm2: number;
    absCurrentUaCm2: number;
    log10AbsCurrent: number | null;
  }[] = [];

  let droppedCount = 0;
  for (let i = 0; i < rawPoints.length; i++) {
    const pt = rawPoints[i];
    if (
      !pt ||
      !Number.isFinite(pt.potential) ||
      !Number.isFinite(pt.currentDensity)
    ) {
      droppedCount++;
      continue;
    }
    const potentialV = potentialToVolts(pt.potential, resolved.potentialUnit);
    const currentUaCm2 = currentToUaCm2(pt.currentDensity, resolved.currentUnit);
    const absCurrentUaCm2 = Math.abs(currentUaCm2);
    sanitized.push({
      originalIndex: i,
      potential: pt.potential,
      currentDensity: pt.currentDensity,
      potentialV,
      currentUaCm2,
      absCurrentUaCm2,
      log10AbsCurrent: absCurrentUaCm2 > 0 ? Math.log10(absCurrentUaCm2) : null,
    });
  }

  let wasSorted = false;
  for (let i = 1; i < sanitized.length; i++) {
    if (sanitized[i].potentialV < sanitized[i - 1].potentialV) {
      wasSorted = true;
      break;
    }
  }
  if (wasSorted) {
    sanitized.sort((a, b) => a.potentialV - b.potentialV);
  }

  if (sanitized.length < 4) {
    warnings.push({
      level: 'error',
      code: 'PITTING_INSUFFICIENT_DATA',
      message: `São necessários pelo menos 4 pontos válidos para análise de passivação e pite (recebidos: ${sanitized.length}).`,
    });
    return {
      result: {
        valid: false,
        potentialUnit: resolved.potentialUnit,
        currentUnit: resolved.currentUnit,
        referenceElectrode: resolved.referenceElectrode,
        pittingThresholdUaCm2: resolved.pittingThresholdUaCm2,
        eCorrV: NaN,
        eCorrMv: NaN,
        ePitV: null,
        ePitMv: null,
        passiveRangeV: null,
        passiveRangeMv: null,
        passiveWindowUsedV: null,
        passivePointCount: 0,
        iPassMedianUaCm2: null,
        iPassMeanUaCm2: null,
        maxCurrentUaCm2: 0,
        points: sanitized.map((p, idx) => ({
          ...p,
          index: idx,
          inPassiveRegion: false,
        })),
      },
      pointCount: sanitized.length,
      droppedCount,
      wasSorted,
      warnings,
    };
  }

  const eCorrV = estimateECorrV(sanitized);
  const eCorrMv = eCorrV * 1000;
  const threshold = resolved.pittingThresholdUaCm2;

  // Busca primeiro cruzamento ascendente de i >= threshold acima de E_corr
  let ePitV: number | null = null;
  for (let i = 0; i < sanitized.length; i++) {
    const curr = sanitized[i];
    if (curr.potentialV <= eCorrV) continue;

    if (curr.currentUaCm2 >= threshold) {
      if (i > 0 && sanitized[i - 1].currentUaCm2 < threshold) {
        const prev = sanitized[i - 1];
        if (prev.currentUaCm2 > 0 && curr.currentUaCm2 > prev.currentUaCm2) {
          const logPrev = Math.log10(prev.currentUaCm2);
          const logCurr = Math.log10(curr.currentUaCm2);
          const logThr = Math.log10(threshold);
          const t = (logThr - logPrev) / (logCurr - logPrev);
          ePitV = prev.potentialV + t * (curr.potentialV - prev.potentialV);
        } else if (curr.currentUaCm2 > prev.currentUaCm2) {
          const t =
            (threshold - prev.currentUaCm2) /
            (curr.currentUaCm2 - prev.currentUaCm2);
          ePitV = prev.potentialV + t * (curr.potentialV - prev.potentialV);
        } else {
          ePitV = curr.potentialV;
        }
      } else {
        ePitV = curr.potentialV;
      }
      break;
    }
  }

  const ePitMv = ePitV !== null ? ePitV * 1000 : null;
  const passiveRangeV = ePitV !== null ? ePitV - eCorrV : null;
  const passiveRangeMv = passiveRangeV !== null ? passiveRangeV * 1000 : null;

  if (ePitV === null) {
    warnings.push({
      level: 'warning',
      code: 'NO_PITTING_BREAKDOWN',
      message: `A densidade de corrente não atingiu o limiar de pite (${threshold} μA/cm²) acima de E_corr; E_pit não foi detectado.`,
    });
  } else if (passiveRangeV !== null && passiveRangeV < 0.1) {
    warnings.push({
      level: 'warning',
      code: 'NO_PASSIVE_REGION',
      message: `Janela passiva muito estreita ou inexistente (ΔE_pass = ${passiveRangeV.toFixed(3)} V < 0,10 V).`,
    });
  }

  // Determina janela passiva
  let passiveWindowUsedV: [number, number] | null = null;
  if (resolved.passiveWindowV !== null) {
    passiveWindowUsedV = resolved.passiveWindowV;
  } else if (ePitV !== null) {
    const winStart = eCorrV + 0.1;
    const winEnd = ePitV - 0.05;
    if (winEnd > winStart) {
      passiveWindowUsedV = [winStart, winEnd];
    }
  } else {
    const maxE = sanitized[sanitized.length - 1].potentialV;
    const winStart = eCorrV + 0.1;
    if (maxE > winStart) {
      passiveWindowUsedV = [winStart, maxE];
    }
  }

  const passiveCurrents: number[] = [];
  let maxCurrentUaCm2 = -Infinity;

  const processedPoints: PittingProcessedPoint[] = sanitized.map((p, idx) => {
    if (p.currentUaCm2 > maxCurrentUaCm2) {
      maxCurrentUaCm2 = p.currentUaCm2;
    }
    const inPassiveRegion =
      passiveWindowUsedV !== null &&
      p.potentialV >= passiveWindowUsedV[0] - 1e-9 &&
      p.potentialV <= passiveWindowUsedV[1] + 1e-9;
    if (inPassiveRegion) {
      passiveCurrents.push(p.absCurrentUaCm2);
    }
    return {
      ...p,
      index: idx,
      inPassiveRegion,
    };
  });

  const iPassMedianUaCm2 = computeMedian(passiveCurrents);
  const iPassMeanUaCm2 =
    passiveCurrents.length > 0
      ? passiveCurrents.reduce((acc, v) => acc + v, 0) / passiveCurrents.length
      : null;

  if (passiveCurrents.length === 0 && ePitV !== null && (passiveRangeV ?? 0) >= 0.1) {
    warnings.push({
      level: 'warning',
      code: 'EMPTY_PASSIVE_WINDOW',
      message:
        'Nenhum ponto experimental caiu dentro da janela passiva selecionada para estimativa de i_pass.',
    });
  }

  return {
    result: {
      valid: true,
      potentialUnit: resolved.potentialUnit,
      currentUnit: resolved.currentUnit,
      referenceElectrode: resolved.referenceElectrode,
      pittingThresholdUaCm2: threshold,
      eCorrV,
      eCorrMv,
      ePitV,
      ePitMv,
      passiveRangeV,
      passiveRangeMv,
      passiveWindowUsedV,
      passivePointCount: passiveCurrents.length,
      iPassMedianUaCm2,
      iPassMeanUaCm2,
      maxCurrentUaCm2: Number.isFinite(maxCurrentUaCm2) ? maxCurrentUaCm2 : 0,
      points: processedPoints,
    },
    pointCount: sanitized.length,
    droppedCount,
    wasSorted,
    warnings,
  };
}

// ============================================================================
// Modo 3: EIS — Nyquist & Bode / Randles-CPE (CNLS Levenberg–Marquardt)
// ============================================================================

export interface EisRandlesComputation {
  result: EisRandlesResult;
  pointCount: number;
  droppedCount: number;
  wasSorted: boolean;
  warnings: AnalysisWarning[];
}

export function computeEisRandles(
  rawPoints: readonly EisPoint[],
  params?: ElectrochemParams,
): EisRandlesComputation {
  const resolved = resolveElectrochemParams({ ...params, mode: 'eis_randles' });
  const warnings: AnalysisWarning[] = [];

  const sanitized: {
    originalIndex: number;
    freqHz: number;
    omegaRadS: number;
    log10Freq: number;
    zReal: number;
    zImag: number;
    negZImag: number;
    zMod: number;
    phaseDeg: number;
  }[] = [];

  let droppedCount = 0;
  for (let i = 0; i < rawPoints.length; i++) {
    const pt = rawPoints[i];
    if (
      !pt ||
      !Number.isFinite(pt.freqHz) ||
      pt.freqHz <= 0 ||
      !Number.isFinite(pt.zReal) ||
      !Number.isFinite(pt.zImag)
    ) {
      droppedCount++;
      continue;
    }
    const zImagStd =
      resolved.zImSignConvention === 'inverted' ? -pt.zImag : pt.zImag;
    const zMod = Math.hypot(pt.zReal, zImagStd);
    const phaseDeg = (Math.atan2(zImagStd, pt.zReal) * 180) / Math.PI;
    sanitized.push({
      originalIndex: i,
      freqHz: pt.freqHz,
      omegaRadS: 2 * Math.PI * pt.freqHz,
      log10Freq: Math.log10(pt.freqHz),
      zReal: pt.zReal,
      zImag: zImagStd,
      negZImag: -zImagStd,
      zMod,
      phaseDeg,
    });
  }

  // Ordena por frequência decrescente (alta -> baixa frequência)
  let wasSorted = false;
  for (let i = 1; i < sanitized.length; i++) {
    if (sanitized[i].freqHz > sanitized[i - 1].freqHz) {
      wasSorted = true;
      break;
    }
  }
  if (wasSorted) {
    sanitized.sort((a, b) => b.freqHz - a.freqHz);
  }

  const N = sanitized.length;
  const pCount = resolved.useCpe ? 4 : 3;

  if (N < pCount + 1) {
    warnings.push({
      level: 'error',
      code: 'EIS_INSUFFICIENT_DATA',
      message: `São necessários pelo menos ${pCount + 1} pontos válidos de EIS para o ajuste Randles${resolved.useCpe ? '-CPE' : ''} (recebidos: ${N}).`,
    });
    return {
      result: {
        valid: false,
        converged: false,
        iterations: 0,
        impedanceUnit: resolved.impedanceUnit,
        zImSignConvention: resolved.zImSignConvention,
        useCpe: resolved.useCpe,
        rs: NaN,
        rsStdErr: NaN,
        rct: NaN,
        rctStdErr: NaN,
        q: NaN,
        qStdErr: NaN,
        n: resolved.useCpe ? NaN : 1,
        nStdErr: NaN,
        fMaxHz: NaN,
        cEffUfCm2: NaN,
        r2Complex: NaN,
        relErrorPct: NaN,
        reducedChi2: NaN,
        dof: 0,
        points: sanitized.map((pt, idx) => ({
          ...pt,
          index: idx,
          fittedZReal: null,
          fittedZImag: null,
          fittedNegZImag: null,
          fittedZMod: null,
          fittedPhaseDeg: null,
          residualReal: null,
          residualImag: null,
        })),
        curvePoints: [],
      },
      pointCount: N,
      droppedCount,
      wasSorted,
      warnings,
    };
  }

  if (N < 6) {
    warnings.push({
      level: 'warning',
      code: 'EIS_FEW_POINTS',
      message: `Espectro EIS com poucos pontos (N = ${N} < 6); incertezas dos parâmetros podem ser elevadas.`,
    });
  }

  // --- Chute inicial automático robusto ---
  const highFreqCount = Math.max(1, Math.ceil(N * 0.2));
  let rs0 = Infinity;
  for (let i = 0; i < highFreqCount; i++) {
    if (sanitized[i].zReal < rs0) rs0 = sanitized[i].zReal;
  }
  for (let i = 0; i < N; i++) {
    if (sanitized[i].zReal < rs0) rs0 = sanitized[i].zReal;
  }
  rs0 = Math.max(rs0, 1e-3);

  let maxZReal = -Infinity;
  let peakNegZImag = -Infinity;
  let omegaPeak = sanitized[Math.floor(N / 2)].omegaRadS;
  for (let i = 0; i < N; i++) {
    if (sanitized[i].zReal > maxZReal) maxZReal = sanitized[i].zReal;
    if (sanitized[i].negZImag > peakNegZImag) {
      peakNegZImag = sanitized[i].negZImag;
      omegaPeak = sanitized[i].omegaRadS;
    }
  }
  const rct0 = Math.max(maxZReal - rs0, 1.0);
  const n0 = resolved.useCpe ? 0.9 : 1.0;
  const q0 = Math.min(
    Math.max(1 / (rct0 * Math.pow(omegaPeak, n0)), 1e-12),
    10,
  );

  // Parametrização logarítmica interna para estabilidade numérica:
  // u = [ln(Rs), ln(Rct), ln(Q)] (+ n quando useCpe = true)
  const clampU = (u: number[]): number[] => {
    const out = [...u];
    out[0] = Math.min(Math.max(out[0], Math.log(1e-6)), Math.log(1e9));
    out[1] = Math.min(Math.max(out[1], Math.log(1e-6)), Math.log(1e12));
    out[2] = Math.min(Math.max(out[2], Math.log(1e-13)), Math.log(1e2));
    if (resolved.useCpe) {
      out[3] = Math.min(Math.max(out[3], 0.3), 1.0);
    }
    return out;
  };

  const unpackU = (u: readonly number[]) => ({
    rs: Math.exp(u[0]),
    rct: Math.exp(u[1]),
    q: Math.exp(u[2]),
    n: resolved.useCpe ? u[3] : 1.0,
  });

  const weights = sanitized.map((pt) => Math.max(pt.zMod, 1e-12));

  const computeResiduals = (
    rs: number,
    rct: number,
    q: number,
    n: number,
  ): number[] => {
    const r = new Array<number>(2 * N);
    for (let i = 0; i < N; i++) {
      const pred = evaluateRandlesCpe(sanitized[i].omegaRadS, rs, rct, q, n);
      const w = weights[i];
      r[2 * i] = (sanitized[i].zReal - pred.zReal) / w;
      r[2 * i + 1] = (sanitized[i].zImag - pred.zImag) / w;
    }
    return r;
  };

  const computeCost = (r: readonly number[]): number => {
    let s = 0;
    for (let i = 0; i < r.length; i++) s += r[i] * r[i];
    return s;
  };

  let u = clampU(
    resolved.useCpe
      ? [Math.log(rs0), Math.log(rct0), Math.log(q0), n0]
      : [Math.log(rs0), Math.log(rct0), Math.log(q0)],
  );

  let curP = unpackU(u);
  let rCur = computeResiduals(curP.rs, curP.rct, curP.q, curP.n);
  let costCur = computeCost(rCur);

  let lambda = 1e-3;
  const maxIter = 250;
  let iterations = 0;
  let converged = false;

  for (let iter = 0; iter < maxIter; iter++) {
    iterations = iter + 1;

    // Jacobiano numérico central de r(u) em relação a u: J[m][j] = dr_m / du_j
    const m = 2 * N;
    const J: number[][] = Array.from({ length: m }, () =>
      new Array<number>(pCount).fill(0),
    );
    const step = 1e-6;

    for (let j = 0; j < pCount; j++) {
      const uPlus = [...u];
      const uMinus = [...u];
      uPlus[j] += step;
      uMinus[j] -= step;
      // Mantém n dentro de [0.3, 1.0] nas diferenças finitas
      if (resolved.useCpe && j === 3) {
        if (uPlus[3] > 1.0) uPlus[3] = 1.0;
        if (uMinus[3] < 0.3) uMinus[3] = 0.3;
      }
      const hEff = uPlus[j] - uMinus[j];
      const pPlus = unpackU(uPlus);
      const pMinus = unpackU(uMinus);
      const rPlus = computeResiduals(pPlus.rs, pPlus.rct, pPlus.q, pPlus.n);
      const rMinus = computeResiduals(pMinus.rs, pMinus.rct, pMinus.q, pMinus.n);
      for (let i = 0; i < m; i++) {
        J[i][j] = (rPlus[i] - rMinus[i]) / hEff;
      }
    }

    // Monta H = J^T J e g = -J^T r
    const H: number[][] = Array.from({ length: pCount }, () =>
      new Array<number>(pCount).fill(0),
    );
    const g = new Array<number>(pCount).fill(0);

    for (let i = 0; i < m; i++) {
      for (let j = 0; j < pCount; j++) {
        const Jij = J[i][j];
        g[j] -= Jij * rCur[i];
        for (let k = j; k < pCount; k++) {
          H[j][k] += Jij * J[i][k];
        }
      }
    }
    for (let j = 0; j < pCount; j++) {
      for (let k = 0; k < j; k++) {
        H[j][k] = H[k][j];
      }
    }

    // Tenta passo LM com amortecimento multiplicativo de Marquardt
    let accepted = false;
    let maxStep = 0;
    let relDrop = 0;

    for (let attempt = 0; attempt < 15; attempt++) {
      const A = H.map((row, j) =>
        row.map((val, k) =>
          j === k ? val + lambda * Math.max(val, 1e-6) : val,
        ),
      );
      const du = solveLinearSystem(A, g);
      if (!du) {
        lambda *= 10;
        continue;
      }

      const uCand = clampU(u.map((v, j) => v + du[j]));
      const pCand = unpackU(uCand);
      const rCand = computeResiduals(pCand.rs, pCand.rct, pCand.q, pCand.n);
      const costCand = computeCost(rCand);

      if (Number.isFinite(costCand) && costCand < costCur) {
        relDrop = (costCur - costCand) / Math.max(costCur, 1e-30);
        maxStep = Math.max(...uCand.map((v, j) => Math.abs(v - u[j])));
        u = uCand;
        curP = pCand;
        rCur = rCand;
        costCur = costCand;
        lambda = Math.max(lambda / 3, 1e-12);
        accepted = true;
        break;
      }

      lambda = Math.min(lambda * 5, 1e12);
    }

    if (!accepted) {
      // Se não houve melhora mesmo com passo minúsculo, já estamos em mínimo local
      converged = costCur < 1e-2 || maxStep < 1e-9;
      break;
    }

    if (maxStep < 1e-9 || relDrop < 1e-12) {
      converged = true;
      break;
    }
  }

  // --- Estimativa de incertezas na parametrização física [Rs, Rct, Q (, n)] ---
  const dof = Math.max(2 * N - pCount, 1);
  const s2 = costCur / dof;

  const physVals = resolved.useCpe
    ? [curP.rs, curP.rct, curP.q, curP.n]
    : [curP.rs, curP.rct, curP.q];

  const m = 2 * N;
  const Jphys: number[][] = Array.from({ length: m }, () =>
    new Array<number>(pCount).fill(0),
  );

  for (let j = 0; j < pCount; j++) {
    const h = Math.max(Math.abs(physVals[j]) * 1e-6, 1e-12);
    const pPlus = [...physVals];
    const pMinus = [...physVals];
    pPlus[j] += h;
    pMinus[j] = Math.max(pMinus[j] - h, j === 3 ? 0.3 : 1e-15);
    if (j === 3 && pPlus[3] > 1.0) pPlus[3] = 1.0;
    const hEff = pPlus[j] - pMinus[j];
    const rPlus = computeResiduals(
      pPlus[0],
      pPlus[1],
      pPlus[2],
      resolved.useCpe ? pPlus[3] : 1.0,
    );
    const rMinus = computeResiduals(
      pMinus[0],
      pMinus[1],
      pMinus[2],
      resolved.useCpe ? pMinus[3] : 1.0,
    );
    for (let i = 0; i < m; i++) {
      Jphys[i][j] = (rPlus[i] - rMinus[i]) / hEff;
    }
  }

  // Escalonamento por norma de coluna para inverter (J^T J) sem mal-condicionamento
  const colNorms = new Array<number>(pCount).fill(0);
  for (let j = 0; j < pCount; j++) {
    let sumSq = 0;
    for (let i = 0; i < m; i++) sumSq += Jphys[i][j] * Jphys[i][j];
    colNorms[j] = sumSq > 0 ? Math.sqrt(sumSq) : 1;
  }

  const Hscaled: number[][] = Array.from({ length: pCount }, () =>
    new Array<number>(pCount).fill(0),
  );
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < pCount; j++) {
      const a = Jphys[i][j] / colNorms[j];
      for (let k = j; k < pCount; k++) {
        Hscaled[j][k] += a * (Jphys[i][k] / colNorms[k]);
      }
    }
  }
  for (let j = 0; j < pCount; j++) {
    for (let k = 0; k < j; k++) Hscaled[j][k] = Hscaled[k][j];
  }

  const invScaled = invertMatrix(Hscaled);
  const stdErrs = new Array<number>(pCount).fill(0);
  if (invScaled) {
    for (let j = 0; j < pCount; j++) {
      const diagUnscaled = invScaled[j][j] / (colNorms[j] * colNorms[j]);
      stdErrs[j] = diagUnscaled > 0 ? Math.sqrt(s2 * diagUnscaled) : 0;
    }
  }

  const { rs, rct, q, n } = curP;
  const rsStdErr = stdErrs[0];
  const rctStdErr = stdErrs[1];
  const qStdErr = stdErrs[2];
  const nStdErr = resolved.useCpe ? stdErrs[3] : 0;

  // Frequência característica e capacitância efetiva de Hsu–Mansfeld
  const fMaxHz = Math.pow(rct * q, -1 / n) / (2 * Math.PI);
  const cEffF = Math.pow(q, 1 / n) * Math.pow(rct, (1 - n) / n);
  const cEffUfCm2 = cEffF * 1e6;

  // Métricas de ajuste complexo
  let meanRe = 0;
  let meanIm = 0;
  for (let i = 0; i < N; i++) {
    meanRe += sanitized[i].zReal;
    meanIm += sanitized[i].zImag;
  }
  meanRe /= N;
  meanIm /= N;

  let ssRes = 0;
  let ssTot = 0;
  const processedPoints: EisProcessedPoint[] = sanitized.map((pt, idx) => {
    const pred = evaluateRandlesCpe(pt.omegaRadS, rs, rct, q, n);
    const fittedZMod = Math.hypot(pred.zReal, pred.zImag);
    const fittedPhaseDeg = (Math.atan2(pred.zImag, pred.zReal) * 180) / Math.PI;
    const resRe = pt.zReal - pred.zReal;
    const resIm = pt.zImag - pred.zImag;
    ssRes += resRe * resRe + resIm * resIm;
    ssTot +=
      (pt.zReal - meanRe) * (pt.zReal - meanRe) +
      (pt.zImag - meanIm) * (pt.zImag - meanIm);
    return {
      ...pt,
      index: idx,
      fittedZReal: pred.zReal,
      fittedZImag: pred.zImag,
      fittedNegZImag: -pred.zImag,
      fittedZMod,
      fittedPhaseDeg,
      residualReal: resRe,
      residualImag: resIm,
    };
  });

  const r2Complex = ssTot > 0 ? Math.max(0, Math.min(1, 1 - ssRes / ssTot)) : 1;
  const relErrorPct = 100 * Math.sqrt(costCur / (2 * N));
  const reducedChi2 = costCur / dof;

  // Curva suave do modelo (120 frequências log-espaçadas de fMax até fMin)
  const fHigh = sanitized[0].freqHz;
  const fLow = sanitized[N - 1].freqHz;
  const logHigh = Math.log10(fHigh);
  const logLow = Math.log10(fLow);
  const curveSteps = 120;
  const curvePoints: EisModelCurvePoint[] = [];
  for (let k = 0; k < curveSteps; k++) {
    const logF = logHigh + (k / (curveSteps - 1)) * (logLow - logHigh);
    const freqHz = Math.pow(10, logF);
    const omega = 2 * Math.PI * freqHz;
    const pred = evaluateRandlesCpe(omega, rs, rct, q, n);
    curvePoints.push({
      freqHz,
      log10Freq: logF,
      zReal: pred.zReal,
      zImag: pred.zImag,
      negZImag: -pred.zImag,
      zMod: Math.hypot(pred.zReal, pred.zImag),
      phaseDeg: (Math.atan2(pred.zImag, pred.zReal) * 180) / Math.PI,
    });
  }

  // Diagnósticos EIS
  if (!converged) {
    warnings.push({
      level: 'warning',
      code: 'EIS_LM_NOT_CONVERGED',
      message: `O algoritmo Levenberg–Marquardt não convergiu completamente após ${iterations} iterações.`,
    });
  }
  if (resolved.useCpe && n < 0.7) {
    warnings.push({
      level: 'warning',
      code: 'EIS_LOW_CPE_EXPONENT',
      message: `Expoente do CPE baixo (n = ${n.toFixed(3)} < 0,70), indicando forte heterogeneidade superficial ou possível difusão de Warburg não modelada.`,
    });
  }
  if (relErrorPct > 5) {
    warnings.push({
      level: 'warning',
      code: 'EIS_HIGH_REL_ERROR',
      message: `Erro médio relativo complexo elevado (${relErrorPct.toFixed(2)}% > 5%). O circuito de Randles–CPE simples pode não descrever adequadamente este espectro.`,
    });
  }

  return {
    result: {
      valid: true,
      converged,
      iterations,
      impedanceUnit: resolved.impedanceUnit,
      zImSignConvention: resolved.zImSignConvention,
      useCpe: resolved.useCpe,
      rs,
      rsStdErr,
      rct,
      rctStdErr,
      q,
      qStdErr,
      n,
      nStdErr,
      fMaxHz,
      cEffUfCm2,
      r2Complex,
      relErrorPct,
      reducedChi2,
      dof,
      points: processedPoints,
      curvePoints,
    },
    pointCount: N,
    droppedCount,
    wasSorted,
    warnings,
  };
}

// ============================================================================
// Dispatcher unificado do módulo `electrochem`
// ============================================================================

export function computeElectrochem(
  input: ElectrochemInput,
  params?: ElectrochemParams,
): ElectrochemResult {
  const resolved = resolveElectrochemParams(params);

  if (resolved.mode === 'tafel') {
    const comp = computeTafel(input.tafelPoints ?? [], resolved);
    return {
      mode: 'tafel',
      tafel: comp.result,
      pitting: null,
      eisRandles: null,
      resolvedParams: resolved,
      pointCount: comp.pointCount,
      droppedCount: comp.droppedCount,
      wasSorted: comp.wasSorted,
      warnings: comp.warnings,
    };
  }

  if (resolved.mode === 'pitting') {
    const comp = computePitting(input.pittingPoints ?? [], resolved);
    return {
      mode: 'pitting',
      tafel: null,
      pitting: comp.result,
      eisRandles: null,
      resolvedParams: resolved,
      pointCount: comp.pointCount,
      droppedCount: comp.droppedCount,
      wasSorted: comp.wasSorted,
      warnings: comp.warnings,
    };
  }

  const comp = computeEisRandles(input.eisPoints ?? [], resolved);
  return {
    mode: 'eis_randles',
    tafel: null,
    pitting: null,
    eisRandles: comp.result,
    resolvedParams: resolved,
    pointCount: comp.pointCount,
    droppedCount: comp.droppedCount,
    wasSorted: comp.wasSorted,
    warnings: comp.warnings,
  };
}
