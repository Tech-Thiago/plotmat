import type { AnalysisWarning } from '../../core/types/index.ts';
import {
  defaultMechTestsParams,
  type CharpyCurvePoint,
  type CharpyDbttResult,
  type CharpyPoint,
  type CharpyProcessedPoint,
  type FatigueConfidenceLevel,
  type FatigueCurvePoint,
  type FatiguePoint,
  type FatigueProcessedPoint,
  type FatigueSNResult,
  type HardnessGroupedPoint,
  type HardnessPoint,
  type HardnessProcessedPoint,
  type HardnessProfileResult,
  type HardnessScale,
  type MechTestsInput,
  type MechTestsParams,
  type MechTestsResult,
  type ResolvedMechTestsParams,
  type SteelE140Conversion,
} from './schema.ts';

/** Fator de conversão exato: 1 ft·lbf = 1.3558179483314004 J. */
export const FT_LBF_TO_JOULES = 1.3558179483314004;

// ============================================================================
// Utilitários estatísticos e álgebra linear
// ============================================================================

/**
 * Aproximação precisa da inversa da normal padrão $\Phi^{-1}(p)$
 * (algoritmo de Peter J. Acklam, erro relativo < 1.15e-9).
 */
function normalQuantile(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p === 0.5) return 0;

  const a = [
    -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2,
    1.38357751867269e2, -3.066479806614716e1, 2.506628277459239,
  ];
  const b = [
    -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2,
    6.680131188771972e1, -1.328068155288572e1,
  ];
  const c = [
    -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838,
    -2.549732539343734, 4.374664141464968, 2.938163982698783,
  ];
  const d = [
    7.784695709041462e-3, 3.224671290700398e-1, 2.445134137142996,
    3.754408661907416,
  ];

  const pLow = 0.02425;
  const pHigh = 1 - pLow;

  if (p < pLow) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  if (p <= pHigh) {
    const q = p - 0.5;
    const r = q * q;
    return (
      ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) *
        q) /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
    );
  }
  const q = Math.sqrt(-2 * Math.log(1 - p));
  return (
    -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  );
}

/**
 * Quantil bilateral da distribuição t de Student para nível de confiança `confidenceLevel`
 * (ex.: 0.95 ou 0.99) e graus de liberdade `dof` (expansão de Cornish–Fisher + tabela exata para dof <= 10).
 */
export function studentTQuantile(
  confidenceLevel: FatigueConfidenceLevel,
  dof: number,
): number {
  const z = normalQuantile(0.5 + confidenceLevel / 2);
  if (!Number.isFinite(dof) || dof <= 0) return z;

  const exact95: Record<number, number> = {
    1: 12.7062047364,
    2: 4.3026527299,
    3: 3.1824463053,
    4: 2.7764451052,
    5: 2.5705818366,
    6: 2.4469118488,
    7: 2.364624251,
    8: 2.306004135,
    9: 2.2621571627,
    10: 2.2281388519,
  };
  const exact99: Record<number, number> = {
    1: 63.6567411629,
    2: 9.9248432009,
    3: 5.8409092998,
    4: 4.6040948714,
    5: 4.0321429836,
    6: 3.7074280213,
    7: 3.4994832974,
    8: 3.3553873313,
    9: 3.249835544,
    10: 3.1692726672,
  };

  if (Number.isInteger(dof) && dof >= 1 && dof <= 10) {
    const table = confidenceLevel === 0.99 ? exact99 : exact95;
    return table[dof];
  }

  // Expansão de Cornish–Fisher de 4ª ordem (erro < 1e-4 para dof > 10)
  const g1 = (z ** 3 + z) / 4;
  const g2 = (5 * z ** 5 + 16 * z ** 3 + 3 * z) / 96;
  const g3 = (3 * z ** 7 + 19 * z ** 5 + 17 * z ** 3 - 15 * z) / 384;
  const g4 =
    (79 * z ** 9 + 776 * z ** 7 + 1482 * z ** 5 - 1920 * z ** 3 - 945 * z) /
    92160;
  return (
    z + g1 / dof + g2 / dof ** 2 + g3 / dof ** 3 + g4 / dof ** 4
  );
}

/**
 * Resolve sistema linear $A x = b$ por eliminação gaussiana com pivoteamento parcial.
 * Retorna `null` se a matriz for singular.
 */
function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let row = col + 1; row < n; row++) {
      const v = Math.abs(M[row][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = row;
      }
    }
    if (maxAbs < 1e-14 || !Number.isFinite(maxAbs)) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let row = col + 1; row < n; row++) {
      const factor = M[row][col] / pivot;
      M[row][col] = 0;
      for (let k = col + 1; k <= n; k++) {
        M[row][k] -= factor * M[col][k];
      }
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let sum = M[i][n];
    for (let k = i + 1; k < n; k++) {
      sum -= M[i][k] * x[k];
    }
    x[i] = sum / M[i][i];
    if (!Number.isFinite(x[i])) return null;
  }
  return x;
}

/**
 * Inverte matriz quadrada $n \times n$ por Gauss–Jordan com pivoteamento parcial.
 * Retorna `null` se a matriz for singular.
 */
function invertMatrix(A: number[][]): number[][] | null {
  const n = A.length;
  const aug = A.map((row, i) => {
    const id = new Array<number>(n).fill(0);
    id[i] = 1;
    return [...row, ...id];
  });

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col][col]);
    for (let row = col + 1; row < n; row++) {
      const v = Math.abs(aug[row][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = row;
      }
    }
    if (maxAbs < 1e-14 || !Number.isFinite(maxAbs)) return null;
    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }

    const pivot = aug[col][col];
    for (let k = 0; k < 2 * n; k++) {
      aug[col][k] /= pivot;
    }
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = aug[row][col];
      for (let k = 0; k < 2 * n; k++) {
        aug[row][k] -= factor * aug[col][k];
      }
    }
  }

  return aug.map((row) => row.slice(n));
}

// ============================================================================
// Resolução de parâmetros
// ============================================================================

export function resolveMechTestsParams(
  params?: MechTestsParams,
): ResolvedMechTestsParams {
  const scale: HardnessScale = params?.scale ?? defaultMechTestsParams.scale;
  const defaultThreshold = scale === 'HRC' ? 50 : 550;
  const defaultConvertE140 =
    scale === 'HV' || scale === 'HRC' || scale === 'HBW';

  const targetCycles =
    params?.targetCycles && params.targetCycles.length > 0
      ? params.targetCycles.filter((c) => Number.isFinite(c) && c > 0)
      : [...defaultMechTestsParams.targetCycles];

  const energyCriteria =
    params?.energyCriteria && params.energyCriteria.length > 0
      ? params.energyCriteria.filter((e) => Number.isFinite(e) && e > 0)
      : [...defaultMechTestsParams.energyCriteria];

  return {
    mode: params?.mode ?? defaultMechTestsParams.mode,
    stressUnit: params?.stressUnit ?? defaultMechTestsParams.stressUnit,
    stressType: params?.stressType ?? defaultMechTestsParams.stressType,
    stressRatioR:
      params?.stressRatioR !== undefined && Number.isFinite(params.stressRatioR)
        ? params.stressRatioR
        : defaultMechTestsParams.stressRatioR,
    runoutThreshold:
      params?.runoutThreshold === null
        ? null
        : params?.runoutThreshold !== undefined &&
            Number.isFinite(params.runoutThreshold) &&
            params.runoutThreshold > 0
          ? params.runoutThreshold
          : defaultMechTestsParams.runoutThreshold,
    targetCycles:
      targetCycles.length > 0
        ? targetCycles
        : [...defaultMechTestsParams.targetCycles],
    confidenceLevel:
      params?.confidenceLevel ?? defaultMechTestsParams.confidenceLevel,
    tempUnit: params?.tempUnit ?? defaultMechTestsParams.tempUnit,
    energyUnit: params?.energyUnit ?? defaultMechTestsParams.energyUnit,
    energyCriteria:
      energyCriteria.length > 0
        ? energyCriteria
        : [...defaultMechTestsParams.energyCriteria],
    scale,
    distanceUnit: params?.distanceUnit ?? defaultMechTestsParams.distanceUnit,
    thresholdHardness:
      params?.thresholdHardness !== undefined &&
      Number.isFinite(params.thresholdHardness) &&
      params.thresholdHardness > 0
        ? params.thresholdHardness
        : defaultThreshold,
    convertSteelE140:
      params?.convertSteelE140 !== undefined
        ? params.convertSteelE140
        : defaultConvertE140,
  };
}

// ============================================================================
// Modo 1: Fadiga S-N (ASTM E739 / Basquin)
// ============================================================================

export interface FatigueSNComputation {
  result: FatigueSNResult;
  pointCount: number;
  droppedCount: number;
  wasSorted: boolean;
  warnings: AnalysisWarning[];
}

export function computeFatigueSN(
  rawPoints: readonly FatiguePoint[],
  params: ResolvedMechTestsParams,
): FatigueSNComputation {
  const warnings: AnalysisWarning[] = [];
  let droppedCount = 0;

  const validPoints: Array<{
    originalIndex: number;
    stress: number;
    cycles: number;
    isRunout: boolean;
  }> = [];

  for (let i = 0; i < rawPoints.length; i++) {
    const pt = rawPoints[i];
    if (
      !pt ||
      !Number.isFinite(pt.stress) ||
      !Number.isFinite(pt.cycles) ||
      pt.stress <= 0 ||
      pt.cycles <= 0
    ) {
      droppedCount++;
      continue;
    }
    const isRunout =
      pt.isRunout !== undefined
        ? Boolean(pt.isRunout)
        : params.runoutThreshold !== null && pt.cycles >= params.runoutThreshold;
    validPoints.push({
      originalIndex: i,
      stress: pt.stress,
      cycles: pt.cycles,
      isRunout,
    });
  }

  if (droppedCount > 0) {
    warnings.push({
      level: 'warning',
      code: 'DROPPED_INVALID_POINTS',
      message: `${droppedCount} ponto(s) com tensão ou ciclos não positivos/inválidos foram descartados.`,
    });
  }

  const failures = validPoints.filter((p) => !p.isRunout);
  const runouts = validPoints.filter((p) => p.isRunout);

  const emptyResult = (): FatigueSNResult => ({
    valid: false,
    stressUnit: params.stressUnit,
    stressType: params.stressType,
    stressRatioR: params.stressRatioR,
    confidenceLevel: params.confidenceLevel,
    failureCount: failures.length,
    runoutCount: runouts.length,
    interceptA: NaN,
    interceptAStdErr: NaN,
    slopeB: NaN,
    slopeBStdErr: NaN,
    basquinExponentB: NaN,
    basquinExponentBStdErr: NaN,
    basquinCoeffC: NaN,
    r2: NaN,
    residualStdLogN: NaN,
    dof: Math.max(0, failures.length - 2),
    scatterFactorK: NaN,
    e739EquationText: '—',
    basquinEquationText: '—',
    predictions: params.targetCycles.map((cycles) => ({
      cycles,
      predictedStress: null,
    })),
    fatigueStrength1e6: null,
    fatigueStrength1e7: null,
    points: validPoints.map((p, idx) => ({
      index: idx,
      originalIndex: p.originalIndex,
      stress: p.stress,
      cycles: p.cycles,
      log10Stress: Math.log10(p.stress),
      log10Cycles: Math.log10(p.cycles),
      isRunout: p.isRunout,
      predictedLog10Cycles: null,
      residualLog10Cycles: null,
    })),
    curvePoints: [],
  });

  if (failures.length < 3) {
    warnings.push({
      level: 'error',
      code: 'INSUFFICIENT_FAILURES',
      message: `São necessários pelo menos 3 corpos de prova com falha (não run-out) para ajustar a curva S-N pela ASTM E739 (encontrados: ${failures.length}).`,
    });
    return {
      result: emptyResult(),
      pointCount: validPoints.length,
      droppedCount,
      wasSorted: false,
      warnings,
    };
  }

  const n = failures.length;
  const xs = failures.map((p) => Math.log10(p.stress));
  const ys = failures.map((p) => Math.log10(p.cycles));

  const xMean = xs.reduce((acc, v) => acc + v, 0) / n;
  const yMean = ys.reduce((acc, v) => acc + v, 0) / n;

  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - xMean;
    const dy = ys[i] - yMean;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }

  if (sxx <= 1e-15) {
    warnings.push({
      level: 'error',
      code: 'ZERO_STRESS_VARIANCE',
      message:
        'Todos os corpos de prova com falha estão no mesmo nível de tensão; não é possível estimar a inclinação da curva S-N.',
    });
    return {
      result: emptyResult(),
      pointCount: validPoints.length,
      droppedCount,
      wasSorted: false,
      warnings,
    };
  }

  const slopeB = sxy / sxx;
  const interceptA = yMean - slopeB * xMean;

  let ssr = 0;
  for (let i = 0; i < n; i++) {
    const pred = interceptA + slopeB * xs[i];
    const res = ys[i] - pred;
    ssr += res * res;
  }

  const dof = n - 2;
  const residualStdLogN = Math.sqrt(ssr / dof);
  const slopeBStdErr = residualStdLogN / Math.sqrt(sxx);
  const interceptAStdErr =
    residualStdLogN * Math.sqrt(1 / n + (xMean * xMean) / sxx);
  const r2 = syy > 1e-15 ? Math.max(0, Math.min(1, 1 - ssr / syy)) : 0;

  const basquinExponentB = Math.abs(slopeB) > 1e-12 ? 1 / slopeB : NaN;
  const basquinExponentBStdErr =
    Math.abs(slopeB) > 1e-12 ? slopeBStdErr / (slopeB * slopeB) : NaN;
  const basquinCoeffC =
    Math.abs(slopeB) > 1e-12 ? Math.pow(10, -interceptA / slopeB) : NaN;

  const scatterFactorK = studentTQuantile(params.confidenceLevel, dof);

  // Diagnósticos ASTM E739
  if (n < 6) {
    warnings.push({
      level: 'warning',
      code: 'LOW_FAILURE_COUNT',
      message: `Apenas ${n} falhas registradas. A ASTM E739 recomenda no mínimo 6 corpos de prova para pesquisa exploratória e 12 para dados de projeto.`,
    });
  } else if (n < 12) {
    warnings.push({
      level: 'info',
      code: 'EXPLORATORY_SAMPLE_SIZE',
      message: `${n} falhas registradas (adequado para pesquisa exploratória conforme ASTM E739; para projeto estrutural recomenda-se ≥ 12 falhas).`,
    });
  }

  if (slopeB >= 0) {
    warnings.push({
      level: 'warning',
      code: 'NON_NEGATIVE_SLOPE',
      message: `Inclinação B = ${slopeB.toFixed(3)} ≥ 0 é fisicamente inconsistente para curvas S-N (espera-se B < 0, vida decrescente com o aumento da tensão).`,
    });
  }

  if (r2 < 0.85) {
    warnings.push({
      level: 'warning',
      code: 'LOW_R2',
      message: `Coeficiente de determinação baixo (R² = ${r2.toFixed(4)} < 0,85), indicando elevada dispersão na vida em fadiga ou desvio da relação linear log-log.`,
    });
  }

  const predictStress = (targetN: number): number | null => {
    if (!Number.isFinite(basquinCoeffC) || !Number.isFinite(basquinExponentB)) {
      return null;
    }
    if (slopeB >= 0) return null;
    const s = basquinCoeffC * Math.pow(targetN, basquinExponentB);
    return Number.isFinite(s) && s > 0 ? s : null;
  };

  const predictions = params.targetCycles.map((cycles) => ({
    cycles,
    predictedStress: predictStress(cycles),
  }));

  const fatigueStrength1e6 = predictStress(1e6);
  const fatigueStrength1e7 = predictStress(1e7);

  const processedPoints: FatigueProcessedPoint[] = validPoints.map((p, idx) => {
    const log10Stress = Math.log10(p.stress);
    const log10Cycles = Math.log10(p.cycles);
    const pred = interceptA + slopeB * log10Stress;
    return {
      index: idx,
      originalIndex: p.originalIndex,
      stress: p.stress,
      cycles: p.cycles,
      log10Stress,
      log10Cycles,
      isRunout: p.isRunout,
      predictedLog10Cycles: pred,
      residualLog10Cycles: p.isRunout ? null : log10Cycles - pred,
    };
  });

  // Curva suave (80 pontos no intervalo de tensão das falhas/run-outs)
  const allStresses = validPoints.map((p) => p.stress);
  const sMin = Math.min(...allStresses);
  const sMax = Math.max(...allStresses);
  const logSMin = Math.log10(sMin);
  const logSMax = Math.log10(sMax);
  const curveSteps = 80;
  const curvePoints: FatigueCurvePoint[] = [];

  for (let i = 0; i < curveSteps; i++) {
    const frac = curveSteps > 1 ? i / (curveSteps - 1) : 0;
    const log10Stress = logSMin + frac * (logSMax - logSMin);
    const stress = Math.pow(10, log10Stress);
    const log10MedianCycles = interceptA + slopeB * log10Stress;
    const halfBand = scatterFactorK * residualStdLogN;
    const log10LowerCycles = log10MedianCycles - halfBand;
    const log10UpperCycles = log10MedianCycles + halfBand;
    curvePoints.push({
      stress,
      medianCycles: Math.pow(10, log10MedianCycles),
      lowerCycles: Math.pow(10, log10LowerCycles),
      upperCycles: Math.pow(10, log10UpperCycles),
      log10Stress,
      log10MedianCycles,
      log10LowerCycles,
      log10UpperCycles,
    });
  }

  const signB = slopeB >= 0 ? '+' : '−';
  const e739EquationText = `log10(N) = ${interceptA.toFixed(3)} ${signB} ${Math.abs(slopeB).toFixed(3)}·log10(S)`;
  const basquinEquationText =
    Number.isFinite(basquinCoeffC) && Number.isFinite(basquinExponentB)
      ? `S = ${basquinCoeffC.toFixed(1)} · N^(${basquinExponentB.toFixed(4)})`
      : '—';

  return {
    result: {
      valid: true,
      stressUnit: params.stressUnit,
      stressType: params.stressType,
      stressRatioR: params.stressRatioR,
      confidenceLevel: params.confidenceLevel,
      failureCount: n,
      runoutCount: runouts.length,
      interceptA,
      interceptAStdErr,
      slopeB,
      slopeBStdErr,
      basquinExponentB,
      basquinExponentBStdErr,
      basquinCoeffC,
      r2,
      residualStdLogN,
      dof,
      scatterFactorK,
      e739EquationText,
      basquinEquationText,
      predictions,
      fatigueStrength1e6,
      fatigueStrength1e7,
      points: processedPoints,
      curvePoints,
    },
    pointCount: validPoints.length,
    droppedCount,
    wasSorted: false,
    warnings,
  };
}

// ============================================================================
// Modo 2: Transição Dúctil-Frágil Charpy DBTT (ASTM E23)
// ============================================================================

export interface CharpyDbttComputation {
  result: CharpyDbttResult;
  pointCount: number;
  droppedCount: number;
  wasSorted: boolean;
  warnings: AnalysisWarning[];
}

function evalCharpyTanh(
  T: number,
  A: number,
  B: number,
  T0: number,
  C: number,
): number {
  return A + B * Math.tanh((T - T0) / C);
}

export function computeCharpyDbtt(
  rawPoints: readonly CharpyPoint[],
  params: ResolvedMechTestsParams,
): CharpyDbttComputation {
  const warnings: AnalysisWarning[] = [];
  let droppedCount = 0;

  const validPoints: Array<{
    originalIndex: number;
    temp: number;
    energy: number;
  }> = [];

  for (let i = 0; i < rawPoints.length; i++) {
    const pt = rawPoints[i];
    if (
      !pt ||
      !Number.isFinite(pt.temp) ||
      !Number.isFinite(pt.energy) ||
      pt.energy < 0
    ) {
      droppedCount++;
      continue;
    }
    validPoints.push({
      originalIndex: i,
      temp: pt.temp,
      energy: pt.energy,
    });
  }

  if (droppedCount > 0) {
    warnings.push({
      level: 'warning',
      code: 'DROPPED_INVALID_POINTS',
      message: `${droppedCount} ponto(s) Charpy com temperatura inválida ou energia negativa foram descartados.`,
    });
  }

  let wasSorted = false;
  for (let i = 1; i < validPoints.length; i++) {
    if (validPoints[i].temp < validPoints[i - 1].temp) {
      wasSorted = true;
      break;
    }
  }
  const sorted = [...validPoints].sort((a, b) => a.temp - b.temp);

  const energyFactorFromJ =
    params.energyUnit === 'ft_lbf' ? 1 / FT_LBF_TO_JOULES : 1;

  const emptyResult = (): CharpyDbttResult => ({
    valid: false,
    converged: false,
    iterations: 0,
    tempUnit: params.tempUnit,
    energyUnit: params.energyUnit,
    paramA: NaN,
    paramAStdErr: NaN,
    paramB: NaN,
    paramBStdErr: NaN,
    paramT0: NaN,
    paramT0StdErr: NaN,
    paramC: NaN,
    paramCStdErr: NaN,
    lse: NaN,
    lseStdErr: NaN,
    use: NaN,
    useStdErr: NaN,
    dbttMid: NaN,
    r2: NaN,
    rmse: NaN,
    dof: Math.max(0, sorted.length - 4),
    covarianceMatrix: [],
    equationText: '—',
    criteriaTemperatures: params.energyCriteria.map((energyJ) => ({
      energyJ,
      energyInSelectedUnit: energyJ * energyFactorFromJ,
      temperature: null,
    })),
    points: sorted.map((p, idx) => ({
      index: idx,
      originalIndex: p.originalIndex,
      temp: p.temp,
      energy: p.energy,
      predictedEnergy: null,
      residual: null,
    })),
    curvePoints: [],
  });

  if (sorted.length < 5) {
    warnings.push({
      level: 'error',
      code: 'INSUFFICIENT_POINTS',
      message: `São necessários pelo menos 5 pontos de temperatura × energia para ajustar a curva de transição Charpy de 4 parâmetros (encontrados: ${sorted.length}).`,
    });
    return {
      result: emptyResult(),
      pointCount: sorted.length,
      droppedCount,
      wasSorted,
      warnings,
    };
  }

  if (sorted.length < 6) {
    warnings.push({
      level: 'warning',
      code: 'LOW_POINT_COUNT',
      message: `Apenas ${sorted.length} pontos experimentais. Recomenda-se ≥ 6 temperaturas cobrindo os patamares inferior e superior conforme ASTM E23.`,
    });
  }

  const n = sorted.length;
  const Ts = sorted.map((p) => p.temp);
  const Es = sorted.map((p) => p.energy);

  const eMin = Math.min(...Es);
  const eMax = Math.max(...Es);
  const tMin = Ts[0];
  const tMax = Ts[n - 1];

  // Chute inicial automático robusto
  let A = (eMax + eMin) / 2;
  let B = Math.max((eMax - eMin) / 2, 1);

  // T0 inicial por interpolação no nível A0 (ou mediana das temperaturas)
  let T0 = Ts[Math.floor(n / 2)];
  for (let i = 0; i < n - 1; i++) {
    const e1 = Es[i];
    const e2 = Es[i + 1];
    if ((e1 <= A && e2 >= A) || (e1 >= A && e2 <= A)) {
      if (Math.abs(e2 - e1) > 1e-12) {
        T0 = Ts[i] + ((A - e1) / (e2 - e1)) * (Ts[i + 1] - Ts[i]);
      } else {
        T0 = 0.5 * (Ts[i] + Ts[i + 1]);
      }
      break;
    }
  }
  let C = Math.max((tMax - tMin) / 6, 5);

  const computeSsr = (pA: number, pB: number, pT0: number, pC: number) => {
    let s = 0;
    for (let i = 0; i < n; i++) {
      const r = Es[i] - evalCharpyTanh(Ts[i], pA, pB, pT0, pC);
      s += r * r;
    }
    return s;
  };

  let ssr = computeSsr(A, B, T0, C);
  let lambda = 1e-3;
  const maxIterations = 200;
  const tol = 1e-9;
  let converged = false;
  let iterations = 0;

  for (let iter = 1; iter <= maxIterations; iter++) {
    iterations = iter;

    // Monta J^T J (4x4) e J^T r (4x1)
    const H: number[][] = [
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ];
    const g: number[] = [0, 0, 0, 0];

    for (let i = 0; i < n; i++) {
      const u = (Ts[i] - T0) / C;
      const t = Math.tanh(u);
      const sech2 = 1 - t * t;
      const pred = A + B * t;
      const r = Es[i] - pred;

      const j0 = 1;
      const j1 = t;
      const j2 = -(B / C) * sech2;
      const j3 = -((B * u) / C) * sech2;
      const J = [j0, j1, j2, j3];

      for (let a = 0; a < 4; a++) {
        g[a] += J[a] * r;
        for (let b = 0; b < 4; b++) {
          H[a][b] += J[a] * J[b];
        }
      }
    }

    // Damping de Marquardt
    const Hd = H.map((row, idx) => {
      const copy = [...row];
      const diag = Math.max(copy[idx], 1e-8);
      copy[idx] += lambda * diag;
      return copy;
    });

    const delta = solveLinearSystem(Hd, g);
    if (!delta) {
      lambda = Math.min(lambda * 10, 1e12);
      if (lambda >= 1e12) break;
      continue;
    }

    const candA = A + delta[0];
    const candB = B + delta[1];
    const candT0 = T0 + delta[2];
    const candC = C + delta[3];

    if (candB <= 1e-6 || candC <= 1e-6) {
      lambda = Math.min(lambda * 10, 1e12);
      if (lambda >= 1e12) break;
      continue;
    }

    const candSsr = computeSsr(candA, candB, candT0, candC);
    if (candSsr < ssr) {
      const relSsrChange = Math.abs(ssr - candSsr) / Math.max(ssr, 1e-12);
      const maxRelStep = Math.max(
        Math.abs(delta[0]) / Math.max(Math.abs(A), 1),
        Math.abs(delta[1]) / Math.max(Math.abs(B), 1),
        Math.abs(delta[2]) / Math.max(Math.abs(T0), 1),
        Math.abs(delta[3]) / Math.max(Math.abs(C), 1),
      );

      A = candA;
      B = candB;
      T0 = candT0;
      C = candC;
      ssr = candSsr;
      lambda = Math.max(lambda / 3, 1e-12);

      if (relSsrChange < tol && maxRelStep < tol) {
        converged = true;
        break;
      }
    } else {
      lambda = Math.min(lambda * 10, 1e12);
      if (lambda >= 1e12) break;
    }
  }

  if (!converged) {
    warnings.push({
      level: 'warning',
      code: 'LM_NO_CONVERGENCE',
      message: `O algoritmo Levenberg–Marquardt atingiu ${iterations} iterações sem convergência estrita (tolerância 1e-9). Verifique a qualidade dos dados.`,
    });
  }

  // Matriz de covariância final s_r^2 (J^T J)^{-1}
  const Hfinal: number[][] = [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
  for (let i = 0; i < n; i++) {
    const u = (Ts[i] - T0) / C;
    const t = Math.tanh(u);
    const sech2 = 1 - t * t;
    const J = [1, t, -(B / C) * sech2, -((B * u) / C) * sech2];
    for (let a = 0; a < 4; a++) {
      for (let b = 0; b < 4; b++) {
        Hfinal[a][b] += J[a] * J[b];
      }
    }
  }

  const dof = n - 4;
  const residualVar = dof > 0 ? ssr / dof : 0;
  const invH = invertMatrix(Hfinal);
  const covarianceMatrix = invH
    ? invH.map((row) => row.map((v) => v * residualVar))
    : [
        [NaN, NaN, NaN, NaN],
        [NaN, NaN, NaN, NaN],
        [NaN, NaN, NaN, NaN],
        [NaN, NaN, NaN, NaN],
      ];

  const paramAStdErr = Math.sqrt(Math.max(0, covarianceMatrix[0][0]));
  const paramBStdErr = Math.sqrt(Math.max(0, covarianceMatrix[1][1]));
  const paramT0StdErr = Math.sqrt(Math.max(0, covarianceMatrix[2][2]));
  const paramCStdErr = Math.sqrt(Math.max(0, covarianceMatrix[3][3]));

  const lse = A - B;
  const use = A + B;
  const lseVar =
    covarianceMatrix[0][0] +
    covarianceMatrix[1][1] -
    2 * covarianceMatrix[0][1];
  const useVar =
    covarianceMatrix[0][0] +
    covarianceMatrix[1][1] +
    2 * covarianceMatrix[0][1];
  const lseStdErr = Math.sqrt(Math.max(0, lseVar));
  const useStdErr = Math.sqrt(Math.max(0, useVar));

  const eMean = Es.reduce((acc, v) => acc + v, 0) / n;
  const syy = Es.reduce((acc, v) => acc + (v - eMean) ** 2, 0);
  const r2 = syy > 1e-15 ? Math.max(0, Math.min(1, 1 - ssr / syy)) : 0;
  const rmse = Math.sqrt(ssr / n);

  // Diagnósticos de qualidade e cobertura de patamares
  if (r2 < 0.9) {
    warnings.push({
      level: 'warning',
      code: 'LOW_R2',
      message: `Qualidade do ajuste abaixo do esperado (R² = ${r2.toFixed(4)} < 0,90). A transição pode apresentar dispersão elevada ou comportamento assimétrico.`,
    });
  }

  const shelfSpan = use - lse;
  if (shelfSpan > 0 && eMin > lse + 0.25 * shelfSpan) {
    warnings.push({
      level: 'warning',
      code: 'MISSING_LOWER_SHELF',
      message:
        'A menor energia experimental está significativamente acima do patamar inferior (LSE) estimado; recomenda-se ensaios em temperaturas mais baixas.',
    });
  }
  if (shelfSpan > 0 && eMax < use - 0.25 * shelfSpan) {
    warnings.push({
      level: 'warning',
      code: 'MISSING_UPPER_SHELF',
      message:
        'A maior energia experimental está significativamente abaixo do patamar superior (USE) estimado; recomenda-se ensaios em temperaturas mais altas.',
    });
  }

  // Temperaturas para critérios de energia (ex.: 27 J, 41 J)
  const criteriaTemperatures = params.energyCriteria.map((energyJ) => {
    const energyInSelectedUnit = energyJ * energyFactorFromJ;
    const z = (energyInSelectedUnit - A) / B;
    const temperature =
      z > -1 && z < 1 ? T0 + C * Math.atanh(z) : null;
    return {
      energyJ,
      energyInSelectedUnit,
      temperature,
    };
  });

  // Pontos processados
  const processedPoints: CharpyProcessedPoint[] = sorted.map((p, idx) => {
    const pred = evalCharpyTanh(p.temp, A, B, T0, C);
    return {
      index: idx,
      originalIndex: p.originalIndex,
      temp: p.temp,
      energy: p.energy,
      predictedEnergy: pred,
      residual: p.energy - pred,
    };
  });

  // Curva suave (120 pontos)
  const curveSteps = 120;
  const curvePoints: CharpyCurvePoint[] = [];
  for (let i = 0; i < curveSteps; i++) {
    const frac = curveSteps > 1 ? i / (curveSteps - 1) : 0;
    const temp = tMin + frac * (tMax - tMin);
    curvePoints.push({
      temp,
      energy: evalCharpyTanh(temp, A, B, T0, C),
    });
  }

  const t0Sign = T0 >= 0 ? '−' : '+';
  const equationText = `E(T) = ${A.toFixed(2)} + ${B.toFixed(2)}·tanh((T ${t0Sign} ${Math.abs(T0).toFixed(2)}) / ${C.toFixed(2)})`;

  return {
    result: {
      valid: true,
      converged,
      iterations,
      tempUnit: params.tempUnit,
      energyUnit: params.energyUnit,
      paramA: A,
      paramAStdErr,
      paramB: B,
      paramBStdErr,
      paramT0: T0,
      paramT0StdErr,
      paramC: C,
      paramCStdErr,
      lse,
      lseStdErr,
      use,
      useStdErr,
      dbttMid: T0,
      r2,
      rmse,
      dof,
      covarianceMatrix,
      equationText,
      criteriaTemperatures,
      points: processedPoints,
      curvePoints,
    },
    pointCount: n,
    droppedCount,
    wasSorted,
    warnings,
  };
}

// ============================================================================
// Modo 3: Perfil de Dureza / Profundidade de Camada (ISO 2639 / ASTM E140)
// ============================================================================

/**
 * Tabela de equivalência ASTM E140 (Tabela 1 — Aços não-austeníticos / carbono e baixa liga).
 * Faixa: 240–940 HV ↔ 20,3–68,0 HRC ↔ 228–739 HBW (esfera de carbeto de tungstênio).
 */
interface E140Row {
  hv: number;
  hrc: number;
  hbw: number | null;
}

const ASTM_E140_STEEL_TABLE: readonly E140Row[] = [
  { hv: 240, hrc: 20.3, hbw: 228 },
  { hv: 250, hrc: 22.2, hbw: 238 },
  { hv: 260, hrc: 24.0, hbw: 247 },
  { hv: 270, hrc: 25.6, hbw: 257 },
  { hv: 280, hrc: 27.1, hbw: 266 },
  { hv: 290, hrc: 28.5, hbw: 275 },
  { hv: 300, hrc: 29.8, hbw: 284 },
  { hv: 310, hrc: 31.0, hbw: 294 },
  { hv: 320, hrc: 32.2, hbw: 303 },
  { hv: 340, hrc: 34.4, hbw: 322 },
  { hv: 360, hrc: 36.6, hbw: 341 },
  { hv: 380, hrc: 38.8, hbw: 360 },
  { hv: 400, hrc: 40.8, hbw: 379 },
  { hv: 420, hrc: 42.7, hbw: 397 },
  { hv: 440, hrc: 44.5, hbw: 415 },
  { hv: 460, hrc: 46.1, hbw: 433 },
  { hv: 480, hrc: 47.7, hbw: 452 },
  { hv: 500, hrc: 49.1, hbw: 471 },
  { hv: 520, hrc: 50.5, hbw: 487 },
  { hv: 540, hrc: 51.7, hbw: 507 },
  { hv: 560, hrc: 53.0, hbw: 525 },
  { hv: 580, hrc: 54.1, hbw: 545 },
  { hv: 600, hrc: 55.2, hbw: 564 },
  { hv: 620, hrc: 56.3, hbw: 582 },
  { hv: 640, hrc: 57.3, hbw: 601 },
  { hv: 660, hrc: 58.3, hbw: 620 },
  { hv: 680, hrc: 59.2, hbw: 638 },
  { hv: 700, hrc: 60.1, hbw: 656 },
  { hv: 720, hrc: 61.0, hbw: 670 },
  { hv: 740, hrc: 61.8, hbw: 684 },
  { hv: 760, hrc: 62.5, hbw: 698 },
  { hv: 780, hrc: 63.3, hbw: 710 },
  { hv: 800, hrc: 64.0, hbw: 722 },
  { hv: 820, hrc: 64.7, hbw: 733 },
  { hv: 832, hrc: 65.0, hbw: 739 },
  { hv: 860, hrc: 65.9, hbw: null },
  { hv: 880, hrc: 66.4, hbw: null },
  { hv: 900, hrc: 67.0, hbw: null },
  { hv: 920, hrc: 67.5, hbw: null },
  { hv: 940, hrc: 68.0, hbw: null },
];

/**
 * Converte um valor de dureza em aços carbono/baixa liga conforme tabela ASTM E140
 * por interpolação linear por partes. Retorna `null` nos campos fora da faixa válida.
 */
export function convertSteelHardnessE140(
  value: number,
  scale: HardnessScale,
): SteelE140Conversion {
  if (!Number.isFinite(value) || scale === 'HRA') {
    return { hv: null, hrc: null, hbw: null, inRange: false };
  }

  const rows = ASTM_E140_STEEL_TABLE;

  if (scale === 'HV') {
    if (value < rows[0].hv || value > rows[rows.length - 1].hv) {
      return { hv: value, hrc: null, hbw: null, inRange: false };
    }
    for (let i = 0; i < rows.length - 1; i++) {
      const r0 = rows[i];
      const r1 = rows[i + 1];
      if (value >= r0.hv && value <= r1.hv) {
        const t = (value - r0.hv) / (r1.hv - r0.hv);
        const hrc = r0.hrc + t * (r1.hrc - r0.hrc);
        const hbw =
          r0.hbw !== null && r1.hbw !== null
            ? r0.hbw + t * (r1.hbw - r0.hbw)
            : null;
        return { hv: value, hrc, hbw, inRange: true };
      }
    }
  }

  if (scale === 'HRC') {
    if (value < rows[0].hrc || value > rows[rows.length - 1].hrc) {
      return { hv: null, hrc: value, hbw: null, inRange: false };
    }
    for (let i = 0; i < rows.length - 1; i++) {
      const r0 = rows[i];
      const r1 = rows[i + 1];
      if (value >= r0.hrc && value <= r1.hrc) {
        const t = (value - r0.hrc) / (r1.hrc - r0.hrc);
        const hv = r0.hv + t * (r1.hv - r0.hv);
        const hbw =
          r0.hbw !== null && r1.hbw !== null
            ? r0.hbw + t * (r1.hbw - r0.hbw)
            : null;
        return { hv, hrc: value, hbw, inRange: true };
      }
    }
  }

  if (scale === 'HBW') {
    const hbwRows = rows.filter(
      (r): r is { hv: number; hrc: number; hbw: number } => r.hbw !== null,
    );
    if (value < hbwRows[0].hbw || value > hbwRows[hbwRows.length - 1].hbw) {
      return { hv: null, hrc: null, hbw: value, inRange: false };
    }
    for (let i = 0; i < hbwRows.length - 1; i++) {
      const r0 = hbwRows[i];
      const r1 = hbwRows[i + 1];
      if (value >= r0.hbw && value <= r1.hbw) {
        const t = (value - r0.hbw) / (r1.hbw - r0.hbw);
        const hv = r0.hv + t * (r1.hv - r0.hv);
        const hrc = r0.hrc + t * (r1.hrc - r0.hrc);
        return { hv, hrc, hbw: value, inRange: true };
      }
    }
  }

  return { hv: null, hrc: null, hbw: null, inRange: false };
}

export interface HardnessProfileComputation {
  result: HardnessProfileResult;
  pointCount: number;
  droppedCount: number;
  wasSorted: boolean;
  warnings: AnalysisWarning[];
}

export function computeHardnessProfile(
  rawPoints: readonly HardnessPoint[],
  params: ResolvedMechTestsParams,
): HardnessProfileComputation {
  const warnings: AnalysisWarning[] = [];
  let droppedCount = 0;

  const validPoints: Array<{
    originalIndex: number;
    distance: number;
    hardness: number;
  }> = [];

  for (let i = 0; i < rawPoints.length; i++) {
    const pt = rawPoints[i];
    if (
      !pt ||
      !Number.isFinite(pt.distance) ||
      !Number.isFinite(pt.hardness) ||
      pt.distance < 0 ||
      pt.hardness <= 0
    ) {
      droppedCount++;
      continue;
    }
    validPoints.push({
      originalIndex: i,
      distance: pt.distance,
      hardness: pt.hardness,
    });
  }

  if (droppedCount > 0) {
    warnings.push({
      level: 'warning',
      code: 'DROPPED_INVALID_POINTS',
      message: `${droppedCount} ponto(s) com distância negativa ou dureza não positiva foram descartados.`,
    });
  }

  let wasSorted = false;
  for (let i = 1; i < validPoints.length; i++) {
    if (validPoints[i].distance < validPoints[i - 1].distance) {
      wasSorted = true;
      break;
    }
  }
  const sorted = [...validPoints].sort((a, b) => a.distance - b.distance);

  if (sorted.length === 0) {
    warnings.push({
      level: 'error',
      code: 'INSUFFICIENT_POINTS',
      message:
        'Nenhum ponto válido de perfil de dureza foi fornecido (distância ≥ 0 e dureza > 0).',
    });
    return {
      result: {
        valid: false,
        scale: params.scale,
        distanceUnit: params.distanceUnit,
        thresholdHardness: params.thresholdHardness,
        convertSteelE140: params.convertSteelE140,
        caseDepth: null,
        surfaceHardness: NaN,
        coreHardness: NaN,
        max: NaN,
        min: NaN,
        mean: NaN,
        std: NaN,
        cvPct: NaN,
        meanE140: null,
        maxE140: null,
        minE140: null,
        outOfE140RangeCount: 0,
        hasReplicates: false,
        points: [],
        groupedProfile: [],
      },
      pointCount: 0,
      droppedCount,
      wasSorted,
      warnings,
    };
  }

  const shouldConvert =
    params.convertSteelE140 &&
    (params.scale === 'HV' || params.scale === 'HRC' || params.scale === 'HBW');

  let outOfE140RangeCount = 0;
  const processedPoints: HardnessProcessedPoint[] = sorted.map((p, idx) => {
    const e140 = shouldConvert
      ? convertSteelHardnessE140(p.hardness, params.scale)
      : null;
    if (e140 && !e140.inRange) {
      outOfE140RangeCount++;
    }
    return {
      index: idx,
      originalIndex: p.originalIndex,
      distance: p.distance,
      hardness: p.hardness,
      e140,
    };
  });

  // Agrupamento por distância (tolerância 1e-9)
  const groupedProfile: HardnessGroupedPoint[] = [];
  let hasReplicates = false;
  for (const pt of processedPoints) {
    const last = groupedProfile[groupedProfile.length - 1];
    if (last && Math.abs(last.distance - pt.distance) <= 1e-9) {
      hasReplicates = true;
      // Recalcula estatísticas do grupo posteriormente
      last.count += 1;
    } else {
      groupedProfile.push({
        distance: pt.distance,
        mean: pt.hardness,
        std: 0,
        min: pt.hardness,
        max: pt.hardness,
        count: 1,
        e140: pt.e140,
      });
    }
  }

  if (hasReplicates) {
    let cursor = 0;
    for (const grp of groupedProfile) {
      const slice = processedPoints
        .slice(cursor, cursor + grp.count)
        .map((p) => p.hardness);
      cursor += grp.count;
      const gMean = slice.reduce((a, b) => a + b, 0) / slice.length;
      const gVar =
        slice.length > 1
          ? slice.reduce((a, b) => a + (b - gMean) ** 2, 0) / (slice.length - 1)
          : 0;
      grp.mean = gMean;
      grp.std = Math.sqrt(gVar);
      grp.min = Math.min(...slice);
      grp.max = Math.max(...slice);
      grp.e140 = shouldConvert
        ? convertSteelHardnessE140(gMean, params.scale)
        : null;
    }
  }

  // Estatísticas globais
  const values = processedPoints.map((p) => p.hardness);
  const n = values.length;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const mean = values.reduce((a, b) => a + b, 0) / n;
  const variance =
    n > 1 ? values.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1) : 0;
  const std = Math.sqrt(variance);
  const cvPct = mean > 0 ? (std / mean) * 100 : 0;

  const surfaceHardness = groupedProfile[0].mean;
  const coreCount = Math.max(1, Math.ceil(n * 0.2));
  const coreSlice = values.slice(n - coreCount);
  const coreHardness =
    coreSlice.reduce((a, b) => a + b, 0) / coreSlice.length;

  // Profundidade efetiva de camada (primeiro cruzamento descendente com thresholdHardness)
  let caseDepth: number | null = null;
  const thr = params.thresholdHardness;
  for (let i = 0; i < groupedProfile.length - 1; i++) {
    const p0 = groupedProfile[i];
    const p1 = groupedProfile[i + 1];
    if (p0.mean >= thr && p1.mean <= thr) {
      if (Math.abs(p0.mean - p1.mean) <= 1e-12) {
        caseDepth = p0.distance;
      } else {
        const frac = (thr - p0.mean) / (p1.mean - p0.mean);
        caseDepth = p0.distance + frac * (p1.distance - p0.distance);
      }
      break;
    }
  }

  if (caseDepth === null) {
    const allAbove = groupedProfile.every((p) => p.mean > thr);
    const allBelow = groupedProfile.every((p) => p.mean < thr);
    const reason = allAbove
      ? `todo o perfil está acima de ${thr} ${params.scale}`
      : allBelow
        ? `todo o perfil está abaixo de ${thr} ${params.scale}`
        : `não houve cruzamento descendente em ${thr} ${params.scale}`;
    warnings.push({
      level: 'warning',
      code: 'CASE_DEPTH_NOT_FOUND',
      message: `Profundidade efetiva de camada não determinada: ${reason}.`,
    });
  }

  if (outOfE140RangeCount > 0) {
    warnings.push({
      level: 'warning',
      code: 'E140_OUT_OF_RANGE',
      message: `${outOfE140RangeCount} ponto(s) estão fora da faixa válida da tabela ASTM E140 para aços (240–940 HV / 20,3–68,0 HRC / 228–739 HBW) e receberam conversão nula.`,
    });
  }

  const meanE140 = shouldConvert
    ? convertSteelHardnessE140(mean, params.scale)
    : null;
  const maxE140 = shouldConvert
    ? convertSteelHardnessE140(max, params.scale)
    : null;
  const minE140 = shouldConvert
    ? convertSteelHardnessE140(min, params.scale)
    : null;

  return {
    result: {
      valid: true,
      scale: params.scale,
      distanceUnit: params.distanceUnit,
      thresholdHardness: thr,
      convertSteelE140: shouldConvert,
      caseDepth,
      surfaceHardness,
      coreHardness,
      max,
      min,
      mean,
      std,
      cvPct,
      meanE140,
      maxE140,
      minE140,
      outOfE140RangeCount,
      hasReplicates,
      points: processedPoints,
      groupedProfile,
    },
    pointCount: n,
    droppedCount,
    wasSorted,
    warnings,
  };
}

// ============================================================================
// Orquestrador principal (`computeMechTests`)
// ============================================================================

export function computeMechTests(
  input: MechTestsInput,
  params?: MechTestsParams,
): MechTestsResult {
  const resolved = resolveMechTestsParams(params);

  if (resolved.mode === 'fatigue_sn') {
    const out = computeFatigueSN(input.fatiguePoints ?? [], resolved);
    return {
      mode: 'fatigue_sn',
      fatigueSN: out.result,
      charpyDbtt: null,
      hardnessProfile: null,
      resolvedParams: resolved,
      pointCount: out.pointCount,
      droppedCount: out.droppedCount,
      wasSorted: out.wasSorted,
      warnings: out.warnings,
    };
  }

  if (resolved.mode === 'charpy_dbtt') {
    const out = computeCharpyDbtt(input.charpyPoints ?? [], resolved);
    return {
      mode: 'charpy_dbtt',
      fatigueSN: null,
      charpyDbtt: out.result,
      hardnessProfile: null,
      resolvedParams: resolved,
      pointCount: out.pointCount,
      droppedCount: out.droppedCount,
      wasSorted: out.wasSorted,
      warnings: out.warnings,
    };
  }

  const out = computeHardnessProfile(input.hardnessPoints ?? [], resolved);
  return {
    mode: 'hardness_profile',
    fatigueSN: null,
    charpyDbtt: null,
    hardnessProfile: out.result,
    resolvedParams: resolved,
    pointCount: out.pointCount,
    droppedCount: out.droppedCount,
    wasSorted: out.wasSorted,
    warnings: out.warnings,
  };
}
