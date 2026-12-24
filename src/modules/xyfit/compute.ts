import type { AnalysisWarning } from '../../core/types/index.ts';
import {
  defaultXyFitParams,
  type ConfidenceLevel,
  type GumBudgetComponent,
  type GumBudgetResult,
  type PropagationResult,
  type PropagationSensitivityRow,
  type RegressionCurvePoint,
  type RegressionModel,
  type RegressionParameter,
  type RegressionPoint,
  type RegressionResult,
  type RegressionWeighting,
  type ResolvedXyFitParams,
  type XyFitInput,
  type XyFitParams,
  type XyFitResult,
} from './schema.ts';

// ---------------------------------------------------------------------------
// Distribuição t de Student — Quantil Bilateral (ISO GUM / JCGM 100:2008)
// ---------------------------------------------------------------------------

const STUDENT_T_DOF_NODES: readonly number[] = [
  1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 60, 100, 200, 500,
  1000, Infinity,
];

const STUDENT_T_TABLES: Record<ConfidenceLevel, readonly number[]> = {
  0.95: [
    12.706205, 4.302653, 3.182446, 2.776445, 2.570582, 2.446912, 2.364624,
    2.306004, 2.262157, 2.228139, 2.178813, 2.13145, 2.085963, 2.059539,
    2.042272, 2.021075, 2.000298, 1.983972, 1.971896, 1.96472, 1.962339,
    1.959964,
  ],
  0.9545: [
    13.968153, 4.526519, 3.306923, 2.869348, 2.649065, 2.516818, 2.429004,
    2.366478, 2.319784, 2.283603, 2.231214, 2.181001, 2.132818, 2.104839,
    2.086548, 2.064101, 2.042107, 2.024886, 2.012156, 2.00487, 2.002437,
    2.000002,
  ],
  0.99: [
    63.656741, 9.924843, 5.840909, 4.604095, 4.032143, 3.707428, 3.499483,
    3.355387, 3.249836, 3.169273, 3.05454, 2.946713, 2.84534, 2.787436,
    2.749996, 2.704459, 2.660283, 2.625891, 2.600634, 2.585698, 2.580755,
    2.575829,
  ],
};

function normalQuantileApprox(pUpper: number): number {
  // Aproximação racional de Peter Acklam para Φ^{-1}(p)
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

  if (pUpper < pLow) {
    const q = Math.sqrt(-2 * Math.log(pUpper));
    return (
      (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
    );
  }
  if (pUpper <= pHigh) {
    const q = pUpper - 0.5;
    const r = q * q;
    return (
      ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) *
        q) /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
    );
  }
  const q = Math.sqrt(-2 * Math.log(1 - pUpper));
  return -(
    (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  );
}

/**
 * Calcula o quantil bilateral da distribuição t de Student para o nível de confiança `p`
 * e graus de liberdade `dof` (erro < 0,002 em todo o domínio ν >= 1).
 */
export function studentTQuantile(p: number, dof: number): number {
  const isInf = !Number.isFinite(dof) || dof > 1e4;
  const knownLevel: ConfidenceLevel | null =
    Math.abs(p - 0.95) < 1e-6
      ? 0.95
      : Math.abs(p - 0.9545) < 1e-6
        ? 0.9545
        : Math.abs(p - 0.99) < 1e-6
          ? 0.99
          : null;

  if (knownLevel !== null) {
    const table = STUDENT_T_TABLES[knownLevel];
    if (isInf) {
      return table[table.length - 1];
    }
    const clampedDof = Math.max(1, dof);
    for (let i = 0; i < STUDENT_T_DOF_NODES.length - 1; i++) {
      const n0 = STUDENT_T_DOF_NODES[i];
      const n1 = STUDENT_T_DOF_NODES[i + 1];
      if (clampedDof === n0) return table[i];
      if (clampedDof < n1) {
        // Interpolação linear em 1/ν (exata para a expansão assintótica de t_{p,ν})
        const u = 1 / clampedDof;
        const u0 = 1 / n0;
        const u1 = Number.isFinite(n1) ? 1 / n1 : 0;
        const frac = (u0 - u) / (u0 - u1);
        return table[i] + frac * (table[i + 1] - table[i]);
      }
    }
    return table[table.length - 1];
  }

  // Fallback genérico (Cornish–Fisher de 4 termos)
  const z = normalQuantileApprox(0.5 + p / 2);
  if (isInf) return z;
  const v = Math.max(1, dof);
  const z2 = z * z;
  const g1 = (z * (z2 + 1)) / 4;
  const g2 = (z * (5 * z2 * z2 + 16 * z2 + 3)) / 96;
  const g3 = (z * (3 * Math.pow(z, 6) + 19 * z2 * z2 + 17 * z2 - 15)) / 384;
  const g4 =
    (z *
      (79 * Math.pow(z, 8) +
        776 * Math.pow(z, 6) +
        1482 * z2 * z2 -
        1920 * z2 -
        945)) /
    92160;
  return z + g1 / v + g2 / (v * v) + g3 / (v * v * v) + g4 / Math.pow(v, 4);
}

// ---------------------------------------------------------------------------
// Solver Linear Ponderado: (X^T W X) β = X^T W y  e  Cov(β) = (X^T W X)^{-1}
// ---------------------------------------------------------------------------

export interface NormalEquationsSuccess {
  ok: true;
  beta: number[];
  covariance: number[][];
}

export interface NormalEquationsFailure {
  ok: false;
  reason: string;
}

export type NormalEquationsResult =
  | NormalEquationsSuccess
  | NormalEquationsFailure;

/**
 * Resolve as equações normais ponderadas `(X^T W X) β = X^T W y` via eliminação
 * de Gauss–Jordan com equilibração diagonal e pivotamento parcial, retornando
 * `β` e a matriz de covariância `(X^T W X)^{-1}`.
 */
export function solveWeightedNormalEquations(
  designMatrix: readonly (readonly number[])[],
  y: readonly number[],
  weights: readonly number[],
): NormalEquationsResult {
  const n = designMatrix.length;
  if (n === 0) {
    return { ok: false, reason: 'Matriz de planejamento vazia.' };
  }
  const p = designMatrix[0].length;
  if (p === 0 || n < p) {
    return {
      ok: false,
      reason: `Número de pontos (${n}) insuficiente para estimar ${p} parâmetros.`,
    };
  }

  // Monta A = X^T W X e rhs = X^T W y
  const A: number[][] = Array.from({ length: p }, () => new Array(p).fill(0));
  const rhs: number[] = new Array(p).fill(0);

  for (let i = 0; i < n; i++) {
    const w = weights[i];
    const row = designMatrix[i];
    const yi = y[i];
    if (!Number.isFinite(w) || w <= 0 || !Number.isFinite(yi)) {
      return { ok: false, reason: 'Pesos ou valores de Y não finitos.' };
    }
    for (let j = 0; j < p; j++) {
      const wRowJ = w * row[j];
      rhs[j] += wRowJ * yi;
      for (let k = j; k < p; k++) {
        A[j][k] += wRowJ * row[k];
      }
    }
  }
  for (let j = 0; j < p; j++) {
    for (let k = 0; k < j; k++) {
      A[j][k] = A[k][j];
    }
  }

  // Equilibração diagonal D^{-1} A D^{-1} para preservar condicionamento em polinômios
  const scale: number[] = new Array(p);
  for (let j = 0; j < p; j++) {
    if (!Number.isFinite(A[j][j]) || A[j][j] <= 0) {
      return {
        ok: false,
        reason:
          'Matriz normal singular (coluna constante nula ou pontos colineares/repetidos em X).',
      };
    }
    scale[j] = Math.sqrt(A[j][j]);
  }

  // Matriz aumentada [A_norm | I]
  const aug: number[][] = Array.from({ length: p }, (_, j) => {
    const row = new Array(2 * p).fill(0);
    for (let k = 0; k < p; k++) {
      row[k] = A[j][k] / (scale[j] * scale[k]);
    }
    row[p + j] = 1;
    return row;
  });

  // Eliminação de Gauss–Jordan com pivotamento parcial
  for (let col = 0; col < p; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col][col]);
    for (let row = col + 1; row < p; row++) {
      const v = Math.abs(aug[row][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = row;
      }
    }

    if (!Number.isFinite(maxAbs) || maxAbs < 1e-12) {
      return {
        ok: false,
        reason:
          'Matriz normal singular ou severamente mal condicionada (verifique pontos distintos em X ou reduza o grau do modelo).',
      };
    }

    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }

    const pivotVal = aug[col][col];
    for (let k = 0; k < 2 * p; k++) {
      aug[col][k] /= pivotVal;
    }

    for (let row = 0; row < p; row++) {
      if (row === col) continue;
      const factor = aug[row][col];
      if (factor === 0) continue;
      for (let k = 0; k < 2 * p; k++) {
        aug[row][k] -= factor * aug[col][k];
      }
    }
  }

  // Desescala C = D^{-1} (A_norm)^{-1} D^{-1}
  const covariance: number[][] = Array.from({ length: p }, (_, j) =>
    Array.from(
      { length: p },
      (__, k) => aug[j][p + k] / (scale[j] * scale[k]),
    ),
  );

  // Calcula β = C · rhs
  const beta: number[] = new Array(p).fill(0);
  for (let j = 0; j < p; j++) {
    let sum = 0;
    for (let k = 0; k < p; k++) {
      sum += covariance[j][k] * rhs[k];
    }
    if (!Number.isFinite(sum) || !Number.isFinite(covariance[j][j]) || covariance[j][j] < 0) {
      return {
        ok: false,
        reason: 'Instabilidade numérica na inversão da matriz de covariância.',
      };
    }
    beta[j] = sum;
  }

  return { ok: true, beta, covariance };
}

// ---------------------------------------------------------------------------
// Resolução de Parâmetros
// ---------------------------------------------------------------------------

export function resolveXyFitParams(params?: XyFitParams): ResolvedXyFitParams {
  const mode = params?.mode ?? defaultXyFitParams.mode;
  const formulaType = params?.formulaType ?? defaultXyFitParams.formulaType;
  const defaultConf: ConfidenceLevel = mode === 'regression' ? 0.95 : 0.9545;
  const defaultK = formulaType === 'linear_sum' ? 0 : 1;

  return {
    mode,
    model: params?.model ?? defaultXyFitParams.model,
    weighting: params?.weighting ?? defaultXyFitParams.weighting,
    confidenceLevel: params?.confidenceLevel ?? defaultConf,
    xLabel: params?.xLabel ?? defaultXyFitParams.xLabel,
    yLabel: params?.yLabel ?? defaultXyFitParams.yLabel,
    xUnit: params?.xUnit ?? defaultXyFitParams.xUnit,
    yUnit: params?.yUnit ?? defaultXyFitParams.yUnit,
    measurandName: params?.measurandName ?? defaultXyFitParams.measurandName,
    measurandSymbol:
      params?.measurandSymbol ?? defaultXyFitParams.measurandSymbol,
    unit: params?.unit ?? defaultXyFitParams.unit,
    readings: params?.readings ? [...params.readings] : [],
    nominalValue: params?.nominalValue,
    typeBSources: params?.typeBSources
      ? params.typeBSources.map((s) => ({ ...s }))
      : [],
    formulaType,
    outputName: params?.outputName ?? defaultXyFitParams.outputName,
    outputSymbol: params?.outputSymbol ?? defaultXyFitParams.outputSymbol,
    outputUnit: params?.outputUnit ?? defaultXyFitParams.outputUnit,
    constantK: params?.constantK ?? defaultK,
    variables: params?.variables
      ? params.variables.map((v) => ({ ...v }))
      : [],
  };
}

// ---------------------------------------------------------------------------
// Modo 1 — Regressão XY (OLS / WLS + σ_x efetivo)
// ---------------------------------------------------------------------------

interface RawRegressionRow {
  originalIndex: number;
  x: number;
  y: number;
  sigmaY: number | null;
  sigmaX: number | null;
}

function getModelParamCount(model: RegressionModel): number {
  switch (model) {
    case 'linear':
    case 'power':
    case 'exponential':
      return 2;
    case 'poly2':
      return 3;
    case 'poly3':
      return 4;
  }
}

function buildDesignRow(model: RegressionModel, x: number): number[] {
  switch (model) {
    case 'linear':
      return [1, x];
    case 'poly2':
      return [1, x, x * x];
    case 'poly3':
      return [1, x, x * x, x * x * x];
    case 'power':
      return [1, Math.log(x)];
    case 'exponential':
      return [1, x];
  }
}

function evaluateModel(
  model: RegressionModel,
  beta: readonly number[],
  x: number,
): number {
  switch (model) {
    case 'linear':
      return beta[0] + beta[1] * x;
    case 'poly2':
      return beta[0] + beta[1] * x + beta[2] * x * x;
    case 'poly3':
      return beta[0] + beta[1] * x + beta[2] * x * x + beta[3] * x * x * x;
    case 'power':
      return Math.exp(beta[0]) * Math.pow(x, beta[1]);
    case 'exponential':
      return Math.exp(beta[0]) * Math.exp(beta[1] * x);
  }
}

function evaluateDerivative(
  model: RegressionModel,
  beta: readonly number[],
  x: number,
): number {
  switch (model) {
    case 'linear':
      return beta[1];
    case 'poly2':
      return beta[1] + 2 * beta[2] * x;
    case 'poly3':
      return beta[1] + 2 * beta[2] * x + 3 * beta[3] * x * x;
    case 'power': {
      const A = Math.exp(beta[0]);
      const B = beta[1];
      return A * B * Math.pow(x, B - 1);
    }
    case 'exponential': {
      const A = Math.exp(beta[0]);
      const B = beta[1];
      return A * B * Math.exp(B * x);
    }
  }
}

function formatEquationText(
  model: RegressionModel,
  params: readonly RegressionParameter[],
): string {
  const f = (v: number) => {
    if (!Number.isFinite(v)) return 'NaN';
    const abs = Math.abs(v);
    if (abs !== 0 && (abs < 1e-3 || abs >= 1e5)) {
      return v.toExponential(3);
    }
    return v.toFixed(4);
  };
  switch (model) {
    case 'linear':
      return `y = ${f(params[0].value)} + (${f(params[1].value)})·x`;
    case 'poly2':
      return `y = ${f(params[0].value)} + (${f(params[1].value)})·x + (${f(params[2].value)})·x²`;
    case 'poly3':
      return `y = ${f(params[0].value)} + (${f(params[1].value)})·x + (${f(params[2].value)})·x² + (${f(params[3].value)})·x³`;
    case 'power':
      return `y = ${f(params[0].value)} · x^(${f(params[1].value)})`;
    case 'exponential':
      return `y = ${f(params[0].value)} · exp(${f(params[1].value)}·x)`;
  }
}

function buildEmptyRegressionResult(
  params: ResolvedXyFitParams,
  effectiveWeighting: RegressionWeighting,
): RegressionResult {
  return {
    model: params.model,
    requestedWeighting: params.weighting,
    effectiveWeighting,
    valid: false,
    equationText: 'Ajuste indisponível',
    parameters: [],
    covarianceMatrix: [],
    points: [],
    curvePoints: [],
    dof: 0,
    tFactor: studentTQuantile(params.confidenceLevel, Infinity),
    confidenceLevel: params.confidenceLevel,
    chi2: null,
    chi2Red: null,
    residualStdErr: null,
    r2: NaN,
    r2Adj: null,
    rmse: NaN,
    effectiveXyIterations: 0,
    outlierCount: 0,
  };
}

export function computeRegression(
  input: XyFitInput,
  params: ResolvedXyFitParams,
  warnings: AnalysisWarning[],
): {
  result: RegressionResult;
  pointCount: number;
  droppedCount: number;
  wasSorted: boolean;
} {
  const rawX = input.x ?? [];
  const rawY = input.y ?? [];
  const rawSy = input.sigmaY ?? [];
  const rawSx = input.sigmaX ?? [];
  const rawLen = Math.min(rawX.length, rawY.length);

  if (rawX.length !== rawY.length) {
    warnings.push({
      level: 'warning',
      code: 'LENGTH_MISMATCH',
      message: `Os vetores X (${rawX.length}) e Y (${rawY.length}) têm comprimentos diferentes; utilizando os ${rawLen} primeiros pares.`,
    });
  }

  let droppedCount = 0;
  const rows: RawRegressionRow[] = [];

  for (let i = 0; i < rawLen; i++) {
    const xv = rawX[i];
    const yv = rawY[i];
    if (!Number.isFinite(xv) || !Number.isFinite(yv)) {
      droppedCount++;
      continue;
    }
    if (params.model === 'power' && (xv <= 0 || yv <= 0)) {
      droppedCount++;
      continue;
    }
    if (params.model === 'exponential' && yv <= 0) {
      droppedCount++;
      continue;
    }

    const syRaw = rawSy[i];
    const sxRaw = rawSx[i];
    const sigmaY =
      syRaw !== null && syRaw !== undefined && Number.isFinite(syRaw)
        ? syRaw
        : null;
    const sigmaX =
      sxRaw !== null && sxRaw !== undefined && Number.isFinite(sxRaw)
        ? sxRaw
        : null;

    rows.push({ originalIndex: i, x: xv, y: yv, sigmaY, sigmaX });
  }

  if (droppedCount > 0) {
    warnings.push({
      level: 'info',
      code: 'POINTS_DROPPED',
      message: `${droppedCount} ponto(s) removido(s) por conterem valores não finitos ou fora do domínio do modelo "${params.model}".`,
    });
  }

  // Verifica se já está ordenado por X crescente
  let wasSorted = false;
  for (let i = 1; i < rows.length; i++) {
    if (rows[i].x < rows[i - 1].x) {
      wasSorted = true;
      break;
    }
  }
  if (wasSorted) {
    rows.sort((a, b) => a.x - b.x);
  }

  const n = rows.length;
  const p = getModelParamCount(params.model);

  // Validação da ponderação
  let effectiveWeighting: RegressionWeighting = params.weighting;
  if (effectiveWeighting !== 'none') {
    const hasAnySy = rows.some((r) => r.sigmaY !== null);
    const invalidSyCount = rows.filter(
      (r) => r.sigmaY === null || r.sigmaY <= 0,
    ).length;

    if (!hasAnySy) {
      warnings.push({
        level: 'info',
        code: 'MISSING_SIGMA_Y',
        message:
          'Coluna de incerteza σ_y não fornecida; realizando regressão ordinária (OLS, sem pesos).',
      });
      effectiveWeighting = 'none';
    } else if (invalidSyCount > 0) {
      warnings.push({
        level: 'warning',
        code: 'INVALID_SIGMA_Y_FALLBACK',
        message: `${invalidSyCount} ponto(s) apresentam σ_y ausente ou ≤ 0; aplicando fallback para regressão ordinária (OLS).`,
      });
      effectiveWeighting = 'none';
    } else if (effectiveWeighting === 'effective_xy') {
      const hasValidSx = rows.some((r) => r.sigmaX !== null && r.sigmaX > 0);
      if (!hasValidSx) {
        warnings.push({
          level: 'info',
          code: 'MISSING_SIGMA_X',
          message:
            'Incerteza σ_x não fornecida ou nula; regressão efetiva reduz-se a WLS apenas com σ_y.',
        });
      }
    }
  }

  if (n < p) {
    warnings.push({
      level: 'error',
      code: 'INSUFFICIENT_POINTS',
      message: `São necessários pelo menos ${p} pontos válidos para o modelo "${params.model}", mas apenas ${n} foram encontrados.`,
    });
    return {
      result: buildEmptyRegressionResult(params, effectiveWeighting),
      pointCount: n,
      droppedCount,
      wasSorted,
    };
  }

  if (n === p) {
    warnings.push({
      level: 'warning',
      code: 'INSUFFICIENT_DOF',
      message: `Graus de liberdade insuficientes (N = ${n}, p = ${p}, ν = 0): o ajuste interpola exatamente os pontos e não permite estimar incertezas residuais.`,
    });
  }

  const isLogModel =
    params.model === 'power' || params.model === 'exponential';
  const designMatrix = rows.map((r) => buildDesignRow(params.model, r.x));
  const yTarget = rows.map((r) => (isLogModel ? Math.log(r.y) : r.y));

  // Incerteza efetiva inicial
  let sigmaEff: (number | null)[] = rows.map((r) =>
    effectiveWeighting === 'none' ? null : r.sigmaY!,
  );

  const computeFitWeights = (sigmas: readonly (number | null)[]): number[] => {
    if (effectiveWeighting === 'none') {
      return new Array(n).fill(1);
    }
    return rows.map((r, i) => {
      const s = sigmas[i]!;
      const wY = 1 / (s * s);
      // Para power e exponential: σ_{ln y} ≈ σ_y / y  =>  w' = w * y^2
      return isLogModel ? wY * r.y * r.y : wY;
    });
  };

  let solveRes = solveWeightedNormalEquations(
    designMatrix,
    yTarget,
    computeFitWeights(sigmaEff),
  );
  if (!solveRes.ok) {
    warnings.push({
      level: 'error',
      code: 'SINGULAR_MATRIX',
      message: solveRes.reason,
    });
    return {
      result: buildEmptyRegressionResult(params, effectiveWeighting),
      pointCount: n,
      droppedCount,
      wasSorted,
    };
  }

  let effectiveXyIterations = 0;
  if (
    effectiveWeighting === 'effective_xy' &&
    rows.some((r) => r.sigmaX !== null && r.sigmaX > 0)
  ) {
    for (let iter = 1; iter <= 8; iter++) {
      effectiveXyIterations = iter;
      const prevBeta = solveRes.beta;
      const nextSigmaEff = rows.map((r) => {
        const sy = r.sigmaY!;
        const sx = r.sigmaX !== null && r.sigmaX > 0 ? r.sigmaX : 0;
        const slope = evaluateDerivative(params.model, prevBeta, r.x);
        return Math.sqrt(sy * sy + slope * sx * (slope * sx));
      });

      const nextSolve = solveWeightedNormalEquations(
        designMatrix,
        yTarget,
        computeFitWeights(nextSigmaEff),
      );
      if (!nextSolve.ok) {
        warnings.push({
          level: 'warning',
          code: 'EFFECTIVE_XY_CONVERGENCE_ISSUE',
          message: `Iteração ${iter} de σ_x efetivo interrompida: ${nextSolve.reason}`,
        });
        break;
      }

      sigmaEff = nextSigmaEff;
      solveRes = nextSolve;

      let maxRelChange = 0;
      for (let j = 0; j < p; j++) {
        const denom = Math.max(1, Math.abs(nextSolve.beta[j]));
        const rel = Math.abs(nextSolve.beta[j] - prevBeta[j]) / denom;
        if (rel > maxRelChange) maxRelChange = rel;
      }
      if (maxRelChange < 1e-7) {
        break;
      }
    }
  }

  const { beta } = solveRes;
  const dof = n - p;
  const isWeighted = effectiveWeighting !== 'none';

  // Predições e resíduos no espaço original Y
  const yPreds = rows.map((r) => evaluateModel(params.model, beta, r.x));
  const residuals = rows.map((r, i) => r.y - yPreds[i]);

  // SSR no espaço Y e (se modelo log) no espaço ln(Y)
  let ssrY = 0;
  let ssrLog = 0;
  for (let i = 0; i < n; i++) {
    ssrY += residuals[i] * residuals[i];
    if (isLogModel) {
      const lnPred = beta[0] + beta[1] * designMatrix[i][1];
      const eLn = yTarget[i] - lnPred;
      ssrLog += eLn * eLn;
    }
  }
  const rmse = Math.sqrt(ssrY / n);
  const residualStdErr = dof > 0 ? Math.sqrt(ssrY / dof) : null;

  // Qui-quadrado (WLS) e matriz de covariância efetiva
  let chi2: number | null = null;
  let chi2Red: number | null = null;
  let covScale = 1;

  if (isWeighted) {
    let sumChi2 = 0;
    for (let i = 0; i < n; i++) {
      const se = sigmaEff[i]!;
      const z = residuals[i] / se;
      sumChi2 += z * z;
    }
    chi2 = sumChi2;
    chi2Red = dof > 0 ? chi2 / dof : null;
    covScale = 1;
  } else {
    const s2ForCov =
      dof > 0 ? (isLogModel ? ssrLog / dof : ssrY / dof) : 0;
    covScale = s2ForCov;
  }

  const covarianceMatrix = solveRes.covariance.map((row) =>
    row.map((val) => val * covScale),
  );

  // R² (ponderado em WLS no espaço Y; ordinário em OLS)
  let r2 = 1;
  if (isWeighted) {
    let sumW = 0;
    let sumWY = 0;
    for (let i = 0; i < n; i++) {
      const w = 1 / (sigmaEff[i]! * sigmaEff[i]!);
      sumW += w;
      sumWY += w * rows[i].y;
    }
    const yBarW = sumWY / sumW;
    let sstW = 0;
    let ssrW = 0;
    for (let i = 0; i < n; i++) {
      const w = 1 / (sigmaEff[i]! * sigmaEff[i]!);
      sstW += w * (rows[i].y - yBarW) * (rows[i].y - yBarW);
      ssrW += w * residuals[i] * residuals[i];
    }
    r2 = sstW > 0 ? 1 - ssrW / sstW : 1;
  } else {
    const yMean = rows.reduce((acc, r) => acc + r.y, 0) / n;
    let sst = 0;
    for (let i = 0; i < n; i++) {
      sst += (rows[i].y - yMean) * (rows[i].y - yMean);
    }
    r2 = sst > 0 ? 1 - ssrY / sst : 1;
  }
  const r2Adj = dof > 0 ? 1 - ((1 - r2) * (n - 1)) / dof : null;

  // Fator t de Student para intervalos de confiança
  const tFactor =
    dof > 0
      ? studentTQuantile(params.confidenceLevel, dof)
      : studentTQuantile(params.confidenceLevel, Infinity);

  const chi2ScaleFactor =
    isWeighted && chi2Red !== null ? Math.sqrt(Math.max(chi2Red, 1)) : 1;

  // Monta lista de parâmetros físicos
  const paramMeta: { symbol: string; label: string }[] =
    params.model === 'linear'
      ? [
          { symbol: 'a', label: 'Intercepto (a)' },
          { symbol: 'b', label: 'Inclinação (b)' },
        ]
      : params.model === 'poly2'
        ? [
            { symbol: 'c0', label: 'Termo constante (c₀)' },
            { symbol: 'c1', label: 'Termo linear (c₁)' },
            { symbol: 'c2', label: 'Termo quadrático (c₂)' },
          ]
        : params.model === 'poly3'
          ? [
              { symbol: 'c0', label: 'Termo constante (c₀)' },
              { symbol: 'c1', label: 'Termo linear (c₁)' },
              { symbol: 'c2', label: 'Termo quadrático (c₂)' },
              { symbol: 'c3', label: 'Termo cúbico (c₃)' },
            ]
          : [
              { symbol: 'A', label: 'Fator pré-exponencial / amplitude (A)' },
              {
                symbol: 'B',
                label:
                  params.model === 'power'
                    ? 'Expoente (B)'
                    : 'Taxa exponencial (B)',
              },
            ];

  const parameters: RegressionParameter[] = paramMeta.map((meta, j) => {
    const rawStdErr = Math.sqrt(Math.max(0, covarianceMatrix[j][j]));
    let value = beta[j];
    let stdErr = rawStdErr;

    if (isLogModel && j === 0) {
      value = Math.exp(beta[0]);
      stdErr = value * rawStdErr;
    }

    const scaledParamStdErr = stdErr * chi2ScaleFactor;
    const halfWidth = tFactor * stdErr;

    return {
      symbol: meta.symbol,
      label: meta.label,
      value,
      stdErr,
      scaledParamStdErr,
      confidenceHalfWidth: halfWidth,
      confidenceInterval: [value - halfWidth, value + halfWidth],
    };
  });

  // Pontos processados e resíduos padronizados
  let outlierCount = 0;
  const points: RegressionPoint[] = rows.map((r, i) => {
    const se = sigmaEff[i];
    const w = se !== null ? 1 / (se * se) : 1;
    const denom = se !== null ? se : residualStdErr;
    const z =
      denom !== null && denom > 0 ? residuals[i] / denom : 0;
    if (Math.abs(z) > 3.0) {
      outlierCount++;
    }
    return {
      index: i,
      originalIndex: r.originalIndex,
      x: r.x,
      y: r.y,
      sigmaY: r.sigmaY,
      sigmaX: r.sigmaX,
      sigmaEffective: se,
      weight: w,
      yPredicted: yPreds[i],
      residual: residuals[i],
      standardizedResidual: z,
    };
  });

  // Curva ajustada suave (120 pontos) com banda de confiança
  const curveCount = 120;
  const xMin = rows[0].x;
  const xMax = rows[n - 1].x;
  const span = xMax - xMin;
  const curvePoints: RegressionCurvePoint[] = [];

  for (let i = 0; i < curveCount; i++) {
    const xVal =
      span === 0 ? xMin : xMin + (span * i) / (curveCount - 1);
    const yPred = evaluateModel(params.model, beta, xVal);
    const dRow = buildDesignRow(params.model, xVal);
    let varLin = 0;
    for (let j = 0; j < p; j++) {
      for (let k = 0; k < p; k++) {
        varLin += dRow[j] * covarianceMatrix[j][k] * dRow[k];
      }
    }
    const stdLin = Math.sqrt(Math.max(0, varLin));
    const stdErrPred = isLogModel ? Math.abs(yPred) * stdLin : stdLin;
    const half = tFactor * stdErrPred;
    curvePoints.push({
      x: xVal,
      yPred,
      yLower: yPred - half,
      yUpper: yPred + half,
      stdErrPred,
    });
  }

  // Diagnósticos de qualidade do ajuste
  if (isWeighted && chi2Red !== null) {
    if (chi2Red > 2.5) {
      warnings.push({
        level: 'warning',
        code: 'HIGH_CHI2_RED',
        message: `Qui-quadrado reduzido elevado (χ²_red = ${chi2Red.toFixed(3)} > 2,5): o modelo pode ser inadequado ou as incertezas σ_y estão subestimadas.`,
      });
    } else if (chi2Red < 0.25) {
      warnings.push({
        level: 'info',
        code: 'LOW_CHI2_RED',
        message: `Qui-quadrado reduzido muito baixo (χ²_red = ${chi2Red.toFixed(3)} < 0,25): as incertezas σ_y podem estar superestimadas.`,
      });
    }
  }

  if (outlierCount > 0) {
    warnings.push({
      level: 'warning',
      code: 'OUTLIERS_DETECTED',
      message: `${outlierCount} ponto(s) apresentaram resíduo padronizado |z_i| > 3,0 (possível outlier experimental).`,
    });
  }

  return {
    result: {
      model: params.model,
      requestedWeighting: params.weighting,
      effectiveWeighting,
      valid: true,
      equationText: formatEquationText(params.model, parameters),
      parameters,
      covarianceMatrix,
      points,
      curvePoints,
      dof,
      tFactor,
      confidenceLevel: params.confidenceLevel,
      chi2,
      chi2Red,
      residualStdErr,
      r2,
      r2Adj,
      rmse,
      effectiveXyIterations,
      outlierCount,
    },
    pointCount: n,
    droppedCount,
    wasSorted,
  };
}

// ---------------------------------------------------------------------------
// Modo 2 — Balanço de Incertezas ISO GUM (JCGM 100:2008)
// ---------------------------------------------------------------------------

function computeWelchSatterthwaiteDof(
  contributions: readonly { u: number; dof: number }[],
  combinedU: number,
): number {
  if (combinedU <= 0) return Infinity;
  let denom = 0;
  for (const c of contributions) {
    if (Number.isFinite(c.dof) && c.dof > 0 && c.u > 0) {
      denom += Math.pow(c.u, 4) / c.dof;
    }
  }
  if (denom <= 0) return Infinity;
  return Math.pow(combinedU, 4) / denom;
}

export function computeGumBudget(
  params: ResolvedXyFitParams,
  warnings: AnalysisWarning[],
): { result: GumBudgetResult; pointCount: number; droppedCount: number } {
  const validReadings: number[] = [];
  let droppedCount = 0;
  for (const r of params.readings) {
    if (Number.isFinite(r)) {
      validReadings.push(r);
    } else {
      droppedCount++;
    }
  }

  const n = validReadings.length;
  let bestEstimate: number;
  let sampleStdDev: number | null = null;
  let typeAUncertainty: number | null = null;
  let typeADof: number | null = null;

  const rawComponents: Omit<GumBudgetComponent, 'varianceSharePct'>[] = [];

  if (n >= 2) {
    const mean = validReadings.reduce((acc, v) => acc + v, 0) / n;
    let sumSq = 0;
    for (const v of validReadings) {
      sumSq += (v - mean) * (v - mean);
    }
    const s = Math.sqrt(sumSq / (n - 1));
    const uA = s / Math.sqrt(n);
    bestEstimate = mean;
    sampleStdDev = s;
    typeAUncertainty = uA;
    typeADof = n - 1;

    rawComponents.push({
      id: 'type_a_repeatability',
      name: `Repetibilidade (Tipo A, N = ${n})`,
      type: 'A',
      distribution: 'normal_type_a',
      inputValue: s,
      divisor: Math.sqrt(n),
      standardUncertainty: uA,
      dof: n - 1,
    });

    if (n < 5) {
      warnings.push({
        level: 'warning',
        code: 'LOW_REPEATABILITY',
        message: `Apenas ${n} leituras repetidas para avaliação Tipo A (recomenda-se N ≥ 5 para boa estabilidade de s e ν_A).`,
      });
    }
  } else if (n === 1) {
    bestEstimate = validReadings[0];
    warnings.push({
      level: 'warning',
      code: 'LOW_REPEATABILITY',
      message:
        'Apenas 1 leitura fornecida; não é possível calcular incerteza Tipo A (repetibilidade).',
    });
  } else {
    if (
      params.nominalValue !== undefined &&
      Number.isFinite(params.nominalValue)
    ) {
      bestEstimate = params.nominalValue;
    } else {
      bestEstimate = 0;
      warnings.push({
        level: 'warning',
        code: 'MISSING_NOMINAL_VALUE',
        message:
          'Nenhuma leitura repetida ou valor nominal informado; assumindo valor nominal 0.',
      });
    }
  }

  // Fontes Tipo B
  for (const src of params.typeBSources) {
    const val = Math.abs(src.halfWidthOrU);
    if (!Number.isFinite(val)) {
      warnings.push({
        level: 'warning',
        code: 'INVALID_TYPE_B_SOURCE',
        message: `Fonte Tipo B "${src.name}" ignorada por conter valor não finito.`,
      });
      continue;
    }
    let divisor = 1;
    switch (src.distribution) {
      case 'rectangular':
        divisor = Math.sqrt(3);
        break;
      case 'triangular':
        divisor = Math.sqrt(6);
        break;
      case 'normal':
        divisor =
          src.divisorK !== undefined &&
          Number.isFinite(src.divisorK) &&
          src.divisorK > 0
            ? src.divisorK
            : 2;
        break;
      case 'direct':
        divisor = 1;
        break;
    }
    const uB = val / divisor;
    const dof =
      src.dof !== null &&
      src.dof !== undefined &&
      Number.isFinite(src.dof) &&
      src.dof > 0
        ? src.dof
        : Infinity;

    rawComponents.push({
      id: src.id,
      name: src.name,
      type: 'B',
      distribution: src.distribution,
      inputValue: val,
      divisor,
      standardUncertainty: uB,
      dof,
    });
  }

  const totalVariance = rawComponents.reduce(
    (acc, c) => acc + c.standardUncertainty * c.standardUncertainty,
    0,
  );
  const combinedUncertainty = Math.sqrt(totalVariance);

  const effectiveDof = computeWelchSatterthwaiteDof(
    rawComponents.map((c) => ({ u: c.standardUncertainty, dof: c.dof })),
    combinedUncertainty,
  );

  const coverageFactorK = studentTQuantile(
    params.confidenceLevel,
    effectiveDof,
  );
  const expandedUncertainty = coverageFactorK * combinedUncertainty;

  let dominantSourceName: string | null = null;
  let dominantSourceSharePct = 0;

  const components: GumBudgetComponent[] = rawComponents.map((c) => {
    const share =
      totalVariance > 0
        ? ((c.standardUncertainty * c.standardUncertainty) / totalVariance) *
          100
        : 0;
    if (share > dominantSourceSharePct) {
      dominantSourceSharePct = share;
      dominantSourceName = c.name;
    }
    return {
      ...c,
      varianceSharePct: share,
    };
  });

  if (components.length > 1 && dominantSourceSharePct > 90) {
    warnings.push({
      level: 'info',
      code: 'DOMINANT_SOURCE',
      message: `A fonte "${dominantSourceName}" concentra ${dominantSourceSharePct.toFixed(1)}% da variância total (> 90%).`,
    });
  }

  const relativeUncertaintyPct =
    bestEstimate !== 0
      ? (combinedUncertainty / Math.abs(bestEstimate)) * 100
      : null;

  return {
    result: {
      measurandName: params.measurandName,
      measurandSymbol: params.measurandSymbol,
      unit: params.unit,
      bestEstimate,
      readingCount: n,
      sampleStdDev,
      typeAUncertainty,
      typeADof,
      components,
      combinedUncertainty,
      effectiveDof,
      confidenceLevel: params.confidenceLevel,
      coverageFactorK,
      expandedUncertainty,
      relativeUncertaintyPct,
      dominantSourceName,
      dominantSourceSharePct,
    },
    pointCount: n,
    droppedCount,
  };
}

// ---------------------------------------------------------------------------
// Modo 3 — Propagação Analítica de Incertezas (ISO GUM)
// ---------------------------------------------------------------------------

function formatPropagationFormula(params: ResolvedXyFitParams): string {
  const sym = params.outputSymbol || 'Y';
  if (params.formulaType === 'power_product') {
    const kPart =
      Math.abs(params.constantK - 1) < 1e-12
        ? ''
        : `${Number(params.constantK.toPrecision(5))} · `;
    const terms = params.variables.map((v) => {
      if (Math.abs(v.coefficientOrPower - 1) < 1e-12) return v.symbol;
      return `${v.symbol}^(${v.coefficientOrPower})`;
    });
    return `${sym} = ${kPart}${terms.join(' · ') || '1'}`;
  }
  const c0Part =
    Math.abs(params.constantK) < 1e-12
      ? ''
      : `${Number(params.constantK.toPrecision(5))} + `;
  const terms = params.variables.map(
    (v) => `(${v.coefficientOrPower})·${v.symbol}`,
  );
  return `${sym} = ${c0Part}${terms.join(' + ') || '0'}`;
}

export function computePropagation(
  params: ResolvedXyFitParams,
  warnings: AnalysisWarning[],
): { result: PropagationResult; pointCount: number } {
  const vars = params.variables;
  const formulaText = formatPropagationFormula(params);

  const invalidResult = (): { result: PropagationResult; pointCount: number } => ({
    result: {
      formulaType: params.formulaType,
      outputName: params.outputName,
      outputSymbol: params.outputSymbol,
      outputUnit: params.outputUnit,
      constantK: params.constantK,
      formulaText,
      valid: false,
      outputValue: NaN,
      combinedUncertainty: NaN,
      relativeUncertaintyPct: null,
      effectiveDof: Infinity,
      confidenceLevel: params.confidenceLevel,
      coverageFactorK: studentTQuantile(params.confidenceLevel, Infinity),
      expandedUncertainty: NaN,
      sensitivityRows: [],
      dominantVariableSymbol: null,
      dominantVariableSharePct: 0,
    },
    pointCount: vars.length,
  });

  if (vars.length === 0) {
    warnings.push({
      level: 'error',
      code: 'NO_PROPAGATION_VARIABLES',
      message: 'Nenhuma variável de entrada fornecida para propagação de incertezas.',
    });
    return invalidResult();
  }

  let outputValue: number;
  const sensitivities: number[] = [];

  if (params.formulaType === 'power_product') {
    for (const v of vars) {
      if (!Number.isFinite(v.value) || !Number.isFinite(v.coefficientOrPower)) {
        warnings.push({
          level: 'error',
          code: 'INVALID_VARIABLE',
          message: `Variável "${v.symbol}" possui valor ou expoente não finito.`,
        });
        return invalidResult();
      }
      if (v.value === 0 && v.coefficientOrPower < 0) {
        warnings.push({
          level: 'error',
          code: 'ZERO_BASE_NEGATIVE_POWER',
          message: `Divisão por zero na variável "${v.symbol}" (valor = 0 com expoente ${v.coefficientOrPower} < 0).`,
        });
        return invalidResult();
      }
      if (
        v.value < 0 &&
        !Number.isInteger(v.coefficientOrPower)
      ) {
        warnings.push({
          level: 'error',
          code: 'NEGATIVE_BASE_FRACTIONAL_POWER',
          message: `Variável "${v.symbol}" tem valor negativo (${v.value}) com expoente não inteiro (${v.coefficientOrPower}).`,
        });
        return invalidResult();
      }
    }

    outputValue = params.constantK;
    for (const v of vars) {
      outputValue *= Math.pow(v.value, v.coefficientOrPower);
    }

    for (let i = 0; i < vars.length; i++) {
      const v = vars[i];
      if (v.value !== 0) {
        sensitivities.push((v.coefficientOrPower * outputValue) / v.value);
      } else if (v.coefficientOrPower === 1) {
        let prodOther = params.constantK;
        for (let j = 0; j < vars.length; j++) {
          if (j !== i) {
            prodOther *= Math.pow(vars[j].value, vars[j].coefficientOrPower);
          }
        }
        sensitivities.push(prodOther);
      } else {
        sensitivities.push(0);
      }
    }
  } else {
    // linear_sum: Y = c0 + Σ a_i X_i
    outputValue = params.constantK;
    for (const v of vars) {
      if (!Number.isFinite(v.value) || !Number.isFinite(v.coefficientOrPower)) {
        warnings.push({
          level: 'error',
          code: 'INVALID_VARIABLE',
          message: `Variável "${v.symbol}" possui valor ou coeficiente não finito.`,
        });
        return invalidResult();
      }
      outputValue += v.coefficientOrPower * v.value;
      sensitivities.push(v.coefficientOrPower);
    }
  }

  let totalVariance = 0;
  const contribList: { u: number; dof: number }[] = [];

  for (let i = 0; i < vars.length; i++) {
    const v = vars[i];
    const uVal = Math.abs(v.standardUncertainty);
    const contrib = Math.abs(sensitivities[i] * uVal);
    totalVariance += contrib * contrib;
    const dof =
      v.dof !== null &&
      v.dof !== undefined &&
      Number.isFinite(v.dof) &&
      v.dof > 0
        ? v.dof
        : Infinity;
    contribList.push({ u: contrib, dof });
  }

  const combinedUncertainty = Math.sqrt(totalVariance);
  const effectiveDof = computeWelchSatterthwaiteDof(
    contribList,
    combinedUncertainty,
  );
  const coverageFactorK = studentTQuantile(
    params.confidenceLevel,
    effectiveDof,
  );
  const expandedUncertainty = coverageFactorK * combinedUncertainty;
  const relativeUncertaintyPct =
    outputValue !== 0
      ? (combinedUncertainty / Math.abs(outputValue)) * 100
      : null;

  let dominantVariableSymbol: string | null = null;
  let dominantVariableSharePct = 0;

  const sensitivityRows: PropagationSensitivityRow[] = vars.map((v, i) => {
    const uVal = Math.abs(v.standardUncertainty);
    const c = sensitivities[i];
    const contrib = Math.abs(c * uVal);
    const share =
      totalVariance > 0 ? ((contrib * contrib) / totalVariance) * 100 : 0;
    if (share > dominantVariableSharePct) {
      dominantVariableSharePct = share;
      dominantVariableSymbol = v.symbol;
    }
    const dof = contribList[i].dof;
    return {
      id: v.id,
      symbol: v.symbol,
      name: v.name,
      unit: v.unit ?? '',
      value: v.value,
      standardUncertainty: uVal,
      coefficientOrPower: v.coefficientOrPower,
      dof,
      sensitivityCoeff: c,
      contribution: contrib,
      varianceSharePct: share,
    };
  });

  if (sensitivityRows.length > 1 && dominantVariableSharePct > 90) {
    warnings.push({
      level: 'info',
      code: 'DOMINANT_VARIABLE',
      message: `A variável "${dominantVariableSymbol}" responde por ${dominantVariableSharePct.toFixed(1)}% da variância propagada (> 90%).`,
    });
  }

  return {
    result: {
      formulaType: params.formulaType,
      outputName: params.outputName,
      outputSymbol: params.outputSymbol,
      outputUnit: params.outputUnit,
      constantK: params.constantK,
      formulaText,
      valid: true,
      outputValue,
      combinedUncertainty,
      relativeUncertaintyPct,
      effectiveDof,
      confidenceLevel: params.confidenceLevel,
      coverageFactorK,
      expandedUncertainty,
      sensitivityRows,
      dominantVariableSymbol,
      dominantVariableSharePct,
    },
    pointCount: vars.length,
  };
}

// ---------------------------------------------------------------------------
// Ponto de Entrada Principal do Módulo `xyfit`
// ---------------------------------------------------------------------------

/**
 * Executa o cálculo completo do módulo Ajuste Geral XY & Incerteza — ISO GUM.
 */
export function computeXyFit(
  input: XyFitInput,
  params?: XyFitParams,
): XyFitResult {
  const resolvedParams = resolveXyFitParams(params);
  const warnings: AnalysisWarning[] = [];

  if (resolvedParams.mode === 'regression') {
    const { result, pointCount, droppedCount, wasSorted } = computeRegression(
      input,
      resolvedParams,
      warnings,
    );
    return {
      mode: 'regression',
      regression: result,
      gumBudget: null,
      propagation: null,
      resolvedParams,
      pointCount,
      droppedCount,
      wasSorted,
      warnings,
    };
  }

  if (resolvedParams.mode === 'gum_budget') {
    const { result, pointCount, droppedCount } = computeGumBudget(
      resolvedParams,
      warnings,
    );
    return {
      mode: 'gum_budget',
      regression: null,
      gumBudget: result,
      propagation: null,
      resolvedParams,
      pointCount,
      droppedCount,
      wasSorted: false,
      warnings,
    };
  }

  const { result, pointCount } = computePropagation(resolvedParams, warnings);
  return {
    mode: 'propagation',
    regression: null,
    gumBudget: null,
    propagation: result,
    resolvedParams,
    pointCount,
    droppedCount: 0,
    wasSorted: false,
    warnings,
  };
}
