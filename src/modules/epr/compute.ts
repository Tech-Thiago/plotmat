import { savitzkyGolay } from '../../core/math/savitzkyGolay.ts';
import type { AnalysisWarning } from '../../core/types/index.ts';
import {
  defaultEprParams,
  H_OVER_MUB_MT_PER_GHZ,
  MUB_OVER_H_MHZ_PER_MT,
  type EprDetectedLine,
  type EprFieldUnit,
  type EprHyperfineAnalysis,
  type EprInput,
  type EprIntegrationResult,
  type EprLineshapeFitResult,
  type EprParams,
  type EprResult,
  type EprSingleModelFit,
  type ResolvedEprParams,
} from './schema.ts';

// ============================================================================
// Conversões Físicas e Utilitários
// ============================================================================

/** Converte um valor de campo magnético na unidade especificada para mT (SI). */
export function convertFieldToMt(value: number, unit: EprFieldUnit): number {
  if (unit === 'G') return value * 0.1;
  if (unit === 'T') return value * 1000;
  return value;
}

/**
 * Calcula o fator g pela relação de ressonância de Zeeman (CODATA 2018):
 * g = 71.447735058 * ν [GHz] / B [mT].
 * Retorna null se B ≤ 0 ou valores não finitos.
 */
export function computeGFactor(
  freqGhz: number,
  fieldMt: number,
): number | null {
  if (!Number.isFinite(freqGhz) || !Number.isFinite(fieldMt) || freqGhz <= 0 || fieldMt <= 0) {
    return null;
  }
  return (H_OVER_MUB_MT_PER_GHZ * freqGhz) / fieldMt;
}

/**
 * Calcula o campo magnético de ressonância B [mT] correspondente a um fator g e frequência ν [GHz].
 */
export function computeFieldFromGFactor(
  freqGhz: number,
  gFactor: number,
): number {
  return (H_OVER_MUB_MT_PER_GHZ * freqGhz) / gFactor;
}

/**
 * Converte constante de acoplamento hiperfino A de mT para MHz (CODATA 2018):
 * A [MHz] = 13.996244936 * g * A [mT].
 */
export function convertHyperfineMtToMhz(aMt: number, gFactor: number): number {
  return MUB_OVER_H_MHZ_PER_MT * gFactor * aMt;
}

/** Identifica a banda de micro-ondas padrão a partir da frequência em GHz. */
export function detectMicrowaveBand(freqGhz: number): string {
  if (freqGhz < 2.0) return 'Banda L';
  if (freqGhz < 4.0) return 'Banda S';
  if (freqGhz < 8.0) return 'Banda C';
  if (freqGhz <= 12.0) return 'Banda X';
  if (freqGhz < 18.0) return 'Banda Ku';
  if (freqGhz < 26.5) return 'Banda K';
  if (freqGhz <= 40.0) return 'Banda Q';
  if (freqGhz < 75.0) return 'Banda V';
  if (freqGhz <= 110.0) return 'Banda W';
  return 'Alta frequência (> 110 GHz)';
}

/**
 * Avalia a 1ª derivada analítica de uma linha Lorentziana em CW-EPR:
 * y_L(B) = -A_L * [16 * (B - B0) / ΔB_pp] / [3 + 4 * ((B - B0) / ΔB_pp)^2]^2
 * Máximo em B0 - ΔB_pp/2 (+A_L/2) e mínimo em B0 + ΔB_pp/2 (-A_L/2), logo I_pp = A_L.
 */
export function evalLorentzianDerivative(
  bMt: number,
  amplitude: number,
  b0Mt: number,
  deltaBppMt: number,
): number {
  const u = (bMt - b0Mt) / deltaBppMt;
  const denom = 3 + 4 * u * u;
  return (-amplitude * 16 * u) / (denom * denom);
}

/**
 * Avalia a 1ª derivada analítica de uma linha Gaussiana em CW-EPR:
 * y_G(B) = -A_G * [(B - B0) / (ΔB_pp / 2)] * exp(0.5 - 0.5 * ((B - B0) / (ΔB_pp / 2))^2)
 * Máximo em B0 - ΔB_pp/2 (+A_G) e mínimo em B0 + ΔB_pp/2 (-A_G), logo I_pp = 2 * A_G.
 */
export function evalGaussianDerivative(
  bMt: number,
  amplitude: number,
  b0Mt: number,
  deltaBppMt: number,
): number {
  const halfW = deltaBppMt * 0.5;
  const v = (bMt - b0Mt) / halfW;
  const exponent = 0.5 - 0.5 * v * v;
  if (exponent < -700) return 0;
  return -amplitude * v * Math.exp(exponent);
}

// ============================================================================
// Resolução de Parâmetros
// ============================================================================

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function sanitizeOptionalPositive(
  val: number | null | undefined,
): number | null {
  if (val === null || val === undefined || !Number.isFinite(val)) return null;
  return val;
}

/** Normaliza e resolve todos os parâmetros do módulo CW-EPR aplicando valores padrão. */
export function resolveEprParams(params?: EprParams): ResolvedEprParams {
  const freq =
    params?.microwaveFreqGhz !== undefined &&
    Number.isFinite(params.microwaveFreqGhz) &&
    params.microwaveFreqGhz > 0
      ? params.microwaveFreqGhz
      : defaultEprParams.microwaveFreqGhz;

  const edgeFrac =
    params?.baselineEdgeFraction !== undefined &&
    Number.isFinite(params.baselineEdgeFraction)
      ? clamp(params.baselineEdgeFraction, 0.05, 0.25)
      : defaultEprParams.baselineEdgeFraction;

  let sgWindow =
    params?.smoothingWindow !== undefined &&
    Number.isFinite(params.smoothingWindow)
      ? Math.max(5, Math.round(params.smoothingWindow))
      : defaultEprParams.smoothingWindow;
  if (sgWindow % 2 === 0) sgWindow += 1;

  const sgPolyRaw =
    params?.smoothingPolyOrder !== undefined &&
    Number.isFinite(params.smoothingPolyOrder)
      ? Math.round(params.smoothingPolyOrder)
      : defaultEprParams.smoothingPolyOrder;
  const sgPoly = clamp(sgPolyRaw, 1, Math.min(4, sgWindow - 1));

  return {
    fieldUnit: params?.fieldUnit ?? defaultEprParams.fieldUnit,
    microwaveFreqGhz: freq,
    inputType: params?.inputType ?? defaultEprParams.inputType,
    derivativeBaseline:
      params?.derivativeBaseline ?? defaultEprParams.derivativeBaseline,
    baselineEdgeFraction: edgeFrac,
    absorptionBaseline:
      params?.absorptionBaseline ?? defaultEprParams.absorptionBaseline,
    smoothingEnabled:
      params?.smoothingEnabled ?? defaultEprParams.smoothingEnabled,
    smoothingWindow: sgWindow,
    smoothingPolyOrder: sgPoly,
    lineshapeModel: params?.lineshapeModel ?? defaultEprParams.lineshapeModel,
    sampleMassMg: sanitizeOptionalPositive(params?.sampleMassMg),
    receiverGain: sanitizeOptionalPositive(params?.receiverGain),
    modulationAmpMt: sanitizeOptionalPositive(params?.modulationAmpMt),
    microwavePowerMw: sanitizeOptionalPositive(params?.microwavePowerMw),
  };
}

// ============================================================================
// Pré-processamento, Derivação, Linha de Base e Integração
// ============================================================================

function sanitizeAndSortData(
  input: EprInput,
  unit: EprFieldUnit,
): { fieldMt: number[]; signal: number[] } {
  const len = Math.min(input.field.length, input.intensity.length);
  const pairs: Array<{ b: number; y: number }> = [];
  for (let i = 0; i < len; i += 1) {
    const bRaw = input.field[i];
    const yRaw = input.intensity[i];
    if (Number.isFinite(bRaw) && Number.isFinite(yRaw)) {
      pairs.push({ b: convertFieldToMt(bRaw, unit), y: yRaw });
    }
  }

  pairs.sort((a, b) => a.b - b.b);

  // Deduplica pontos com mesmo campo magnético (calculando média das intensidades)
  const fieldMt: number[] = [];
  const signal: number[] = [];
  let i = 0;
  while (i < pairs.length) {
    let sumY = pairs[i].y;
    let count = 1;
    const bCur = pairs[i].b;
    while (i + count < pairs.length && Math.abs(pairs[i + count].b - bCur) <= 1e-12) {
      sumY += pairs[i + count].y;
      count += 1;
    }
    fieldMt.push(bCur);
    signal.push(sumY / count);
    i += count;
  }

  return { fieldMt, signal };
}

function applyOptionalSmoothing(
  y: readonly number[],
  params: ResolvedEprParams,
  warnings: AnalysisWarning[],
): number[] {
  if (!params.smoothingEnabled) return [...y];

  const n = y.length;
  let win = params.smoothingWindow;
  if (win > n) {
    win = n % 2 === 0 ? n - 1 : n;
  }
  const poly = Math.min(params.smoothingPolyOrder, win - 1);

  if (win < 3 || poly < 1 || win > n) {
    warnings.push({
      level: 'warning',
      code: 'SMOOTHING_SKIPPED_SHORT_SERIES',
      message: `Série muito curta (${n} pontos) para suavização Savitzky–Golay; suavização ignorada.`,
    });
    return [...y];
  }

  if (win !== params.smoothingWindow) {
    warnings.push({
      level: 'info',
      code: 'SMOOTHING_WINDOW_ADJUSTED',
      message: `Janela Savitzky–Golay ajustada de ${params.smoothingWindow} para ${win} pontos devido ao comprimento da série.`,
    });
  }

  return savitzkyGolay(y, win, poly);
}

/** Calcula a 1ª derivada numérica por diferenças centrais (avançada/atrasada nas bordas). */
function computeNumericalDerivative(
  x: readonly number[],
  y: readonly number[],
): number[] {
  const n = x.length;
  const dy = new Array<number>(n).fill(0);
  if (n < 2) return dy;

  for (let i = 0; i < n; i += 1) {
    if (i === 0) {
      const dx = x[1] - x[0];
      dy[i] = dx !== 0 ? (y[1] - y[0]) / dx : 0;
    } else if (i === n - 1) {
      const dx = x[n - 1] - x[n - 2];
      dy[i] = dx !== 0 ? (y[n - 1] - y[n - 2]) / dx : 0;
    } else {
      const dx = x[i + 1] - x[i - 1];
      dy[i] = dx !== 0 ? (y[i + 1] - y[i - 1]) / dx : 0;
    }
  }
  return dy;
}

/** Ajusta linha de base constante ou linear sobre as bordas inicial e final do espectro. */
function computeEdgeBaseline(
  x: readonly number[],
  y: readonly number[],
  mode: 'none' | 'constant' | 'linear',
  edgeFraction: number,
): number[] {
  const n = x.length;
  if (mode === 'none' || n < 2) {
    return new Array<number>(n).fill(0);
  }

  const edgeCount = Math.max(
    2,
    Math.min(Math.floor(n / 2), Math.floor(n * edgeFraction)),
  );

  // Coleta índices das bordas esquerda [0..edgeCount-1] e direita [n-edgeCount..n-1]
  const edgeIndices: number[] = [];
  for (let i = 0; i < edgeCount; i += 1) edgeIndices.push(i);
  for (let i = n - edgeCount; i < n; i += 1) {
    if (i >= edgeCount) edgeIndices.push(i);
  }

  let sumX = 0;
  let sumY = 0;
  for (const idx of edgeIndices) {
    sumX += x[idx];
    sumY += y[idx];
  }
  const m = edgeIndices.length;
  const meanX = sumX / m;
  const meanY = sumY / m;

  if (mode === 'constant') {
    return new Array<number>(n).fill(meanY);
  }

  // Regressão linear (mínimos quadrados ordinários) sobre as bordas
  let sxx = 0;
  let sxy = 0;
  for (const idx of edgeIndices) {
    const dx = x[idx] - meanX;
    sxx += dx * dx;
    sxy += dx * (y[idx] - meanY);
  }

  if (sxx <= 1e-24) {
    return new Array<number>(n).fill(meanY);
  }

  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;
  return x.map((xi) => slope * xi + intercept);
}

/** Calcula a integral cumulativa pela regra dos trapézios. */
function cumulativeTrapezoidal(
  x: readonly number[],
  y: readonly number[],
): number[] {
  const n = x.length;
  const out = new Array<number>(n).fill(0);
  for (let i = 1; i < n; i += 1) {
    out[i] = out[i - 1] + 0.5 * (y[i - 1] + y[i]) * (x[i] - x[i - 1]);
  }
  return out;
}

// ============================================================================
// Detecção de Linhas e Análise Hiperfina na 1ª Derivada
// ============================================================================

interface ExcursionRun {
  sign: 1 | -1;
  startIdx: number;
  endIdx: number;
  peakIdx: number;
  peakVal: number;
}

function detectDerivativeLines(
  fieldMt: readonly number[],
  yCorr: readonly number[],
  freqGhz: number,
): EprDetectedLine[] {
  const n = fieldMt.length;
  if (n < 3) return [];

  let maxAbs = 0;
  for (let i = 0; i < n; i += 1) {
    const a = Math.abs(yCorr[i]);
    if (a > maxAbs) maxAbs = a;
  }
  if (maxAbs <= 1e-18) return [];

  const ampThresh = 0.06 * maxAbs;

  // Segmenta em excursões contíguas positivas (y >= 0) e negativas (y < 0)
  const runs: ExcursionRun[] = [];
  let idx = 0;
  while (idx < n) {
    const sign: 1 | -1 = yCorr[idx] >= 0 ? 1 : -1;
    const startIdx = idx;
    let peakIdx = idx;
    let peakVal = yCorr[idx];
    idx += 1;
    while (idx < n && (yCorr[idx] >= 0 ? 1 : -1) === sign) {
      if (sign === 1 ? yCorr[idx] > peakVal : yCorr[idx] < peakVal) {
        peakVal = yCorr[idx];
        peakIdx = idx;
      }
      idx += 1;
    }
    runs.push({
      sign,
      startIdx,
      endIdx: idx - 1,
      peakIdx,
      peakVal,
    });
  }

  // Filtra excursões significativas (acima do limiar de ruído)
  const sigRuns = runs.filter((r) => Math.abs(r.peakVal) >= ampThresh);

  // Emparelha cada excursão positiva seguida de uma excursão negativa (fase CW-EPR padrão)
  const lines: EprDetectedLine[] = [];
  let r = 0;
  while (r < sigRuns.length - 1) {
    const cur = sigRuns[r];
    const next = sigRuns[r + 1];

    if (cur.sign === 1 && next.sign === -1) {
      const bMaxIdx = cur.peakIdx;
      const bMinIdx = next.peakIdx;

      if (bMinIdx > bMaxIdx && fieldMt[bMinIdx] > fieldMt[bMaxIdx]) {
        // Localiza o cruzamento por zero descendente mais íngreme entre bMaxIdx e bMinIdx
        let bestCrossIdx = -1;
        let steepestSlope = Infinity;
        for (let k = bMaxIdx; k < bMinIdx; k += 1) {
          if (yCorr[k] >= 0 && yCorr[k + 1] < 0) {
            const dx = fieldMt[k + 1] - fieldMt[k];
            const slope = dx > 0 ? (yCorr[k + 1] - yCorr[k]) / dx : -Infinity;
            if (slope < steepestSlope) {
              steepestSlope = slope;
              bestCrossIdx = k;
            }
          }
        }

        let b0Mt: number;
        if (bestCrossIdx >= 0) {
          const y0 = yCorr[bestCrossIdx];
          const y1 = yCorr[bestCrossIdx + 1];
          const frac = y1 !== y0 ? -y0 / (y1 - y0) : 0.5;
          b0Mt =
            fieldMt[bestCrossIdx] +
            frac * (fieldMt[bestCrossIdx + 1] - fieldMt[bestCrossIdx]);
        } else {
          b0Mt = 0.5 * (fieldMt[bMaxIdx] + fieldMt[bMinIdx]);
        }

        const bMaxMt = fieldMt[bMaxIdx];
        const bMinMt = fieldMt[bMinIdx];
        const yMax = cur.peakVal;
        const yMin = next.peakVal;
        const deltaBppMt = bMinMt - bMaxMt;
        const amplitudePp = yMax - yMin;
        const asymmetryAB = Math.abs(yMin) > 1e-18 ? Math.abs(yMax / yMin) : Infinity;

        lines.push({
          index: lines.length + 1,
          b0Mt,
          b0G: b0Mt * 10,
          gFactor: computeGFactor(freqGhz, b0Mt),
          bMaxMt,
          bMinMt,
          yMax,
          yMin,
          deltaBppMt,
          deltaBppG: deltaBppMt * 10,
          amplitudePp,
          asymmetryAB,
        });
      }
      r += 2;
    } else {
      r += 1;
    }
  }

  return lines;
}

const MAX_HYPERFINE_COUPLING_MT = 50;
const MAX_HYPERFINE_AMPLITUDE_RATIO = 3.5;
const MAX_HYPERFINE_LINEWIDTH_RATIO = 2.5;
const MAX_HYPERFINE_SPACING_CV = 0.15;

function analyzeHyperfine(
  lines: readonly EprDetectedLine[],
  freqGhz: number,
): EprHyperfineAnalysis | null {
  if (lines.length < 2) return null;

  const spacingsMt: number[] = [];
  for (let i = 0; i < lines.length - 1; i += 1) {
    spacingsMt.push(lines[i + 1].b0Mt - lines[i].b0Mt);
  }

  const meanA =
    spacingsMt.reduce((acc, v) => acc + v, 0) / spacingsMt.length;
  if (!Number.isFinite(meanA) || meanA <= 0) return null;

  // 1. Espaçamento médio A dentro de uma faixa hiperfina plausível (≤ 50 mT / 500 G)
  if (meanA > MAX_HYPERFINE_COUPLING_MT) {
    return null;
  }

  // 2. Intensidades pico-a-pico (I_pp) na mesma ordem de grandeza
  let minAmp = Infinity;
  let maxAmp = 0;
  let minWidth = Infinity;
  let maxWidth = 0;
  for (const line of lines) {
    if (line.amplitudePp < minAmp) minAmp = line.amplitudePp;
    if (line.amplitudePp > maxAmp) maxAmp = line.amplitudePp;
    if (line.deltaBppMt < minWidth) minWidth = line.deltaBppMt;
    if (line.deltaBppMt > maxWidth) maxWidth = line.deltaBppMt;
  }

  if (
    !Number.isFinite(minAmp) ||
    !Number.isFinite(maxAmp) ||
    minAmp <= 0 ||
    maxAmp / minAmp > MAX_HYPERFINE_AMPLITUDE_RATIO
  ) {
    return null;
  }

  // 3. Larguras de linha (ΔB_pp) compatíveis
  if (
    !Number.isFinite(minWidth) ||
    !Number.isFinite(maxWidth) ||
    minWidth <= 0 ||
    maxWidth / minWidth > MAX_HYPERFINE_LINEWIDTH_RATIO
  ) {
    return null;
  }

  const variance =
    spacingsMt.reduce((acc, v) => acc + (v - meanA) * (v - meanA), 0) /
    spacingsMt.length;
  const stdA = Math.sqrt(variance);
  const cv = stdA / meanA;

  // 4. Exige regularidade do espaçamento (CV < 15%) para classificar como multipleto hiperfino
  if (lines.length >= 3 && cv >= MAX_HYPERFINE_SPACING_CV) {
    return null;
  }

  const nLines = lines.length;
  const nuclearSpinI = (nLines - 1) / 2;
  const nuclearSpinLabel = Number.isInteger(nuclearSpinI)
    ? String(nuclearSpinI)
    : `${nLines - 1}/2`;

  const centerFieldMt =
    lines.reduce((acc, l) => acc + l.b0Mt, 0) / nLines;
  const gIso = computeGFactor(freqGhz, centerFieldMt);

  return {
    lineCount: nLines,
    nuclearSpinI,
    nuclearSpinLabel,
    centerFieldMt,
    gIso,
    couplingAMt: meanA,
    couplingAStdMt: stdA,
    couplingAG: meanA * 10,
    couplingAStdG: stdA * 10,
    couplingAMhz: gIso !== null ? convertHyperfineMtToMhz(meanA, gIso) : null,
    couplingAStdMhz:
      gIso !== null ? convertHyperfineMtToMhz(stdA, gIso) : null,
    spacingsMt,
    spacingCvPct: cv * 100,
  };
}

// ============================================================================
// Ajuste de Forma de Linha por Levenberg–Marquardt (3 parâmetros: A, B0, ΔB_pp)
// ============================================================================

function solve3x3(A: number[][], b: number[]): number[] | null {
  const m = [
    [A[0][0], A[0][1], A[0][2], b[0]],
    [A[1][0], A[1][1], A[1][2], b[1]],
    [A[2][0], A[2][1], A[2][2], b[2]],
  ];

  for (let col = 0; col < 3; col += 1) {
    let pivotRow = col;
    let maxVal = Math.abs(m[col][col]);
    for (let row = col + 1; row < 3; row += 1) {
      const v = Math.abs(m[row][col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = row;
      }
    }
    if (maxVal < 1e-18 || !Number.isFinite(maxVal)) return null;
    if (pivotRow !== col) {
      const tmp = m[col];
      m[col] = m[pivotRow];
      m[pivotRow] = tmp;
    }

    const pivot = m[col][col];
    for (let j = col; j < 4; j += 1) m[col][j] /= pivot;

    for (let row = 0; row < 3; row += 1) {
      if (row === col) continue;
      const factor = m[row][col];
      for (let j = col; j < 4; j += 1) {
        m[row][j] -= factor * m[col][j];
      }
    }
  }

  return [m[0][3], m[1][3], m[2][3]];
}

function fitSingleLineshapeLM(
  fieldMt: readonly number[],
  yCorr: readonly number[],
  fitIndices: readonly number[],
  model: 'lorentzian' | 'gaussian',
  seedLine: EprDetectedLine,
  freqGhz: number,
): EprSingleModelFit {
  const nAll = fieldMt.length;
  const nFit = fitIndices.length;

  const bMinDomain = fieldMt[fitIndices[0]];
  const bMaxDomain = fieldMt[fitIndices[nFit - 1]];
  const span = Math.max(bMaxDomain - bMinDomain, 1e-6);
  const minW = Math.max(span / Math.max(nFit * 2, 10), 1e-6);
  const maxW = span * 2;

  let amp =
    model === 'lorentzian'
      ? Math.max(seedLine.amplitudePp, 1e-9)
      : Math.max(seedLine.amplitudePp * 0.5, 1e-9);
  let b0 = seedLine.b0Mt;
  let w = clamp(seedLine.deltaBppMt, minW, maxW);

  const evalAt = (b: number, pA: number, pB0: number, pW: number): number =>
    model === 'lorentzian'
      ? evalLorentzianDerivative(b, pA, pB0, pW)
      : evalGaussianDerivative(b, pA, pB0, pW);

  const computeCost = (pA: number, pB0: number, pW: number): number => {
    let sse = 0;
    for (let k = 0; k < nFit; k += 1) {
      const idx = fitIndices[k];
      const r = yCorr[idx] - evalAt(fieldMt[idx], pA, pB0, pW);
      sse += r * r;
    }
    return sse;
  };

  let currentSse = computeCost(amp, b0, w);
  let lambda = 1e-3;
  let converged = false;
  let iterations = 0;
  const maxIter = 100;

  for (let iter = 0; iter < maxIter; iter += 1) {
    iterations = iter + 1;

    // Monta J^T J (3x3) e J^T r (3x1) usando Jacobiano analítico
    const jtj = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    const jtr = [0, 0, 0];

    for (let k = 0; k < nFit; k += 1) {
      const idx = fitIndices[k];
      const b = fieldMt[idx];
      let fVal: number;
      let dA: number;
      let dB0: number;
      let dW: number;

      if (model === 'lorentzian') {
        const u = (b - b0) / w;
        const u2 = u * u;
        const D = 3 + 4 * u2;
        const D2 = D * D;
        const D3 = D2 * D;
        fVal = (-amp * 16 * u) / D2;
        dA = (-16 * u) / D2;
        const common = (16 * amp * (3 - 12 * u2)) / (w * D3);
        dB0 = common;
        dW = common * u;
      } else {
        const halfW = 0.5 * w;
        const v = (b - b0) / halfW;
        const v2 = v * v;
        const expArg = 0.5 - 0.5 * v2;
        const E = expArg < -700 ? 0 : Math.exp(expArg);
        fVal = -amp * v * E;
        dA = -v * E;
        const common = (amp * (1 - v2) * E) / w;
        dB0 = 2 * common;
        dW = common * v;
      }

      const r = yCorr[idx] - fVal;
      const J = [dA, dB0, dW];
      for (let row = 0; row < 3; row += 1) {
        jtr[row] += J[row] * r;
        for (let col = row; col < 3; col += 1) {
          jtj[row][col] += J[row] * J[col];
        }
      }
    }
    jtj[1][0] = jtj[0][1];
    jtj[2][0] = jtj[0][2];
    jtj[2][1] = jtj[1][2];

    // Sistema amortecido (J^T J + λ diag(J^T J)) δ = J^T r
    const damped = [
      [jtj[0][0] + lambda * Math.max(jtj[0][0], 1e-12), jtj[0][1], jtj[0][2]],
      [jtj[1][0], jtj[1][1] + lambda * Math.max(jtj[1][1], 1e-12), jtj[1][2]],
      [jtj[2][0], jtj[2][1], jtj[2][2] + lambda * Math.max(jtj[2][2], 1e-12)],
    ];

    const step = solve3x3(damped, jtr);
    if (!step) {
      lambda = Math.min(lambda * 10, 1e12);
      continue;
    }

    const candA = Math.max(amp + step[0], 1e-12);
    const candB0 = clamp(b0 + step[1], bMinDomain, bMaxDomain);
    const candW = clamp(w + step[2], minW, maxW);
    const candSse = computeCost(candA, candB0, candW);

    if (candSse < currentSse) {
      const relImprovement = (currentSse - candSse) / Math.max(currentSse, 1e-30);
      amp = candA;
      b0 = candB0;
      w = candW;
      currentSse = candSse;
      lambda = Math.max(lambda * 0.3, 1e-9);
      if (
        relImprovement < 1e-11 &&
        Math.abs(step[1]) < 1e-9 &&
        Math.abs(step[2]) < 1e-9
      ) {
        converged = true;
        break;
      }
    } else {
      lambda = Math.min(lambda * 5, 1e12);
      if (lambda >= 1e11) {
        converged = true;
        break;
      }
    }
  }

  // Avalia curva em todo o espectro e calcula R² / RMSE sobre a janela de ajuste
  const fittedCurve = new Array<number>(nAll);
  for (let i = 0; i < nAll; i += 1) {
    fittedCurve[i] = evalAt(fieldMt[i], amp, b0, w);
  }

  let meanY = 0;
  for (let k = 0; k < nFit; k += 1) {
    meanY += yCorr[fitIndices[k]];
  }
  meanY /= Math.max(nFit, 1);

  let sst = 0;
  let sse = 0;
  for (let k = 0; k < nFit; k += 1) {
    const idx = fitIndices[k];
    const diff = yCorr[idx] - meanY;
    sst += diff * diff;
    const res = yCorr[idx] - fittedCurve[idx];
    sse += res * res;
  }

  const r2 = sst > 1e-30 ? 1 - sse / sst : 1;
  const rmse = Math.sqrt(sse / Math.max(nFit, 1));
  const amplitudePp = model === 'lorentzian' ? amp : 2 * amp;

  return {
    model,
    b0Mt: b0,
    gFactor: computeGFactor(freqGhz, b0),
    deltaBppMt: w,
    deltaBppG: w * 10,
    amplitude: amp,
    amplitudePp,
    r2,
    rmse,
    fittedCurve,
    converged,
    iterations,
  };
}

function runLineshapeFit(
  fieldMt: readonly number[],
  yCorr: readonly number[],
  lines: readonly EprDetectedLine[],
  primaryLine: EprDetectedLine | null,
  params: ResolvedEprParams,
  warnings: AnalysisWarning[],
): EprLineshapeFitResult | null {
  if (params.lineshapeModel === 'none' || !primaryLine) {
    return null;
  }

  const n = fieldMt.length;
  let fitIndices: number[];

  if (lines.length > 1) {
    warnings.push({
      level: 'info',
      code: 'MULTI_LINE_SINGLE_FIT',
      message: `Foram detectadas ${lines.length} linhas de ressonância; o ajuste de forma de linha única foi aplicado localmente à linha dominante (B₀ = ${primaryLine.b0Mt.toFixed(2)} mT) e não modela o multipleto completo simultaneamente.`,
    });

    // Janela local centrada na linha dominante, limitada à metade da distância até vizinhos
    let leftBound = primaryLine.b0Mt - 3.5 * primaryLine.deltaBppMt;
    let rightBound = primaryLine.b0Mt + 3.5 * primaryLine.deltaBppMt;
    for (const other of lines) {
      if (other.index === primaryLine.index) continue;
      if (other.b0Mt < primaryLine.b0Mt) {
        leftBound = Math.max(leftBound, 0.5 * (other.b0Mt + primaryLine.b0Mt));
      } else {
        rightBound = Math.min(rightBound, 0.5 * (other.b0Mt + primaryLine.b0Mt));
      }
    }

    fitIndices = [];
    for (let i = 0; i < n; i += 1) {
      if (fieldMt[i] >= leftBound && fieldMt[i] <= rightBound) {
        fitIndices.push(i);
      }
    }
    if (fitIndices.length < 5) {
      fitIndices = Array.from({ length: n }, (_, idx) => idx);
    }
  } else {
    fitIndices = Array.from({ length: n }, (_, idx) => idx);
  }

  let lorFit: EprSingleModelFit | null = null;
  let gauFit: EprSingleModelFit | null = null;

  if (params.lineshapeModel === 'lorentzian' || params.lineshapeModel === 'auto') {
    lorFit = fitSingleLineshapeLM(
      fieldMt,
      yCorr,
      fitIndices,
      'lorentzian',
      primaryLine,
      params.microwaveFreqGhz,
    );
  }

  if (params.lineshapeModel === 'gaussian' || params.lineshapeModel === 'auto') {
    gauFit = fitSingleLineshapeLM(
      fieldMt,
      yCorr,
      fitIndices,
      'gaussian',
      primaryLine,
      params.microwaveFreqGhz,
    );
  }

  let winner: EprSingleModelFit;
  if (params.lineshapeModel === 'lorentzian' && lorFit) {
    winner = lorFit;
  } else if (params.lineshapeModel === 'gaussian' && gauFit) {
    winner = gauFit;
  } else if (lorFit && gauFit) {
    winner = lorFit.rmse <= gauFit.rmse ? lorFit : gauFit;
  } else {
    return null;
  }

  const residuals = fieldMt.map((_, i) => yCorr[i] - winner.fittedCurve[i]);
  const isLor = winner.model === 'lorentzian';

  return {
    selectedModel: winner.model,
    broadeningMechanism: isLor ? 'homogeneous' : 'inhomogeneous',
    broadeningLabel: isLor
      ? 'Alargamento predominantemente homogêneo (Lorentziano)'
      : 'Alargamento predominantemente não homogêneo (Gaussiano)',
    b0Mt: winner.b0Mt,
    gFactor: winner.gFactor,
    deltaBppMt: winner.deltaBppMt,
    deltaBppG: winner.deltaBppG,
    amplitudePp: winner.amplitudePp,
    r2: winner.r2,
    rmse: winner.rmse,
    fittedCurve: winner.fittedCurve,
    residuals,
    lorentzianFit: lorFit,
    gaussianFit: gauFit,
  };
}

// ============================================================================
// Motor Principal de Cálculo CW-EPR
// ============================================================================

/**
 * Executa o pipeline científico completo de Ressonância Paramagnética Eletrônica (CW-EPR):
 * 1. Sanitização, ordenação e conversão do campo magnético para mT (SI) + eixo de fator g.
 * 2. Estágio 1: suavização opcional Savitzky-Golay e linha de base na 1ª derivada.
 * 3. Detecção automática de linhas de ressonância e análise hiperfina (multipletos).
 * 4. Estágio 2: 1ª integração (absorção χ''(B)), linha de base da absorção e 2ª integração (DI).
 * 5. Ajuste não linear de forma de linha (Lorentziana / Gaussiana) por Levenberg-Marquardt.
 * 6. Diagnóstico automático e avisos.
 */
export function computeEpr(
  input: EprInput,
  params?: EprParams,
): EprResult {
  const resolved = resolveEprParams(params);
  const warnings: AnalysisWarning[] = [];

  const { fieldMt, signal: rawSignal } = sanitizeAndSortData(
    input,
    resolved.fieldUnit,
  );
  const n = fieldMt.length;

  if (n < 3) {
    throw new Error(
      'São necessários pelo menos 3 pontos numéricos válidos para análise CW-EPR.',
    );
  }

  const fieldG = fieldMt.map((b) => b * 10);

  // Eixo de fator g ponto a ponto
  let nonPositiveFieldCount = 0;
  const gAxis = fieldMt.map((b) => {
    if (b <= 0) {
      nonPositiveFieldCount += 1;
      return null;
    }
    return computeGFactor(resolved.microwaveFreqGhz, b);
  });

  if (nonPositiveFieldCount > 0) {
    warnings.push({
      level: 'warning',
      code: 'NON_POSITIVE_FIELD',
      message: `Foram encontrados ${nonPositiveFieldCount} ponto(s) com campo magnético B ≤ 0 mT; o fator g não é definido para B ≤ 0.`,
    });
  }

  // Estágio 1 — Pré-processamento da 1ª derivada
  const smoothedSignal = applyOptionalSmoothing(rawSignal, resolved, warnings);

  let derivativeRaw: number[];
  let preservedAbsorption: number[] | null = null;

  if (resolved.inputType === 'absorption') {
    preservedAbsorption = smoothedSignal;
    derivativeRaw = computeNumericalDerivative(fieldMt, smoothedSignal);
  } else {
    derivativeRaw = smoothedSignal;
  }

  const derivativeBaselineCurve = computeEdgeBaseline(
    fieldMt,
    derivativeRaw,
    resolved.derivativeBaseline,
    resolved.baselineEdgeFraction,
  );

  const derivativeCorrected = derivativeRaw.map(
    (y, i) => y - derivativeBaselineCurve[i],
  );

  // Diagnóstico de drift severo de linha de base
  let maxAbsCorr = 0;
  let maxAbsBase = 0;
  for (let i = 0; i < n; i += 1) {
    const ac = Math.abs(derivativeCorrected[i]);
    const ab = Math.abs(derivativeBaselineCurve[i]);
    if (ac > maxAbsCorr) maxAbsCorr = ac;
    if (ab > maxAbsBase) maxAbsBase = ab;
  }

  if (resolved.derivativeBaseline !== 'none' && maxAbsCorr > 0 && maxAbsBase > 0.25 * maxAbsCorr) {
    warnings.push({
      level: 'warning',
      code: 'SEVERE_BASELINE_DRIFT',
      message:
        'Drift acentuado de linha de base detectado na 1ª derivada (> 25% da amplitude do sinal). Verifique as extremidades do espectro e a fração de borda.',
    });
  } else if (resolved.derivativeBaseline === 'none' && maxAbsCorr > 0) {
    const edgeCount = Math.max(2, Math.floor(n * resolved.baselineEdgeFraction));
    let edgeMax = 0;
    for (let i = 0; i < edgeCount; i += 1) {
      edgeMax = Math.max(edgeMax, Math.abs(derivativeRaw[i]));
      edgeMax = Math.max(edgeMax, Math.abs(derivativeRaw[n - 1 - i]));
    }
    if (edgeMax > 0.15 * maxAbsCorr) {
      warnings.push({
        level: 'warning',
        code: 'UNCORRECTED_BASELINE_DRIFT',
        message:
          'Deslocamento significativo detectado nas bordas sem correção de linha de base ativa; isso pode distorcer fortemente a Integral Dupla (DI).',
      });
    }
  }

  // Detecção de linhas e análise hiperfina
  const lines = detectDerivativeLines(
    fieldMt,
    derivativeCorrected,
    resolved.microwaveFreqGhz,
  );

  let primaryLine: EprDetectedLine | null = null;
  for (const line of lines) {
    if (!primaryLine || line.amplitudePp > primaryLine.amplitudePp) {
      primaryLine = line;
    }
  }

  if (lines.length === 0) {
    warnings.push({
      level: 'warning',
      code: 'NO_RESONANCE_LINES_DETECTED',
      message:
        'Nenhuma linha de ressonância CW-EPR (par máximo positivo → mínimo negativo) foi detectada na 1ª derivada.',
    });
  } else {
    const maxAsym = lines.reduce(
      (acc, l) => (Number.isFinite(l.asymmetryAB) ? Math.max(acc, l.asymmetryAB) : acc),
      0,
    );
    if (maxAsym > 1.3) {
      warnings.push({
        level: 'warning',
        code: 'DYSONIAN_ASYMMETRY',
        message: `Assimetria de linha elevada detectada (A/B = ${maxAsym.toFixed(2)} > 1,30), característica de perfil Dysoniano (materiais condutores/efeito pelicular) ou fase fora de quadratura.`,
      });
    }
  }

  const hyperfine = analyzeHyperfine(lines, resolved.microwaveFreqGhz);

  if (lines.length >= 2 && hyperfine === null) {
    warnings.push({
      level: 'info',
      code: 'MULTIPLE_PARAMAGNETIC_SPECIES',
      message: `Foram detectadas ${lines.length} linhas de ressonância que não satisfazem critérios físicos de multipleto hiperfino único (A ≤ 50 mT, amplitudes e larguras compatíveis e espaçamento regular); tratadas como espécies/componentes paramagnéticas distintas, mantendo o fator g principal na linha dominante${primaryLine ? ` (B₀ = ${primaryLine.b0Mt.toFixed(2)} mT${primaryLine.gFactor !== null ? `, g = ${primaryLine.gFactor.toFixed(4)}` : ''})` : ''}.`,
    });
  }

  // Estágio 2 — 1ª Integração (Absorção) e 2ª Integração (Integral Dupla DI)
  const rawAbsorption =
    preservedAbsorption !== null
      ? [...preservedAbsorption]
      : cumulativeTrapezoidal(fieldMt, derivativeCorrected);

  const absorptionBaselineCurve = computeEdgeBaseline(
    fieldMt,
    rawAbsorption,
    resolved.absorptionBaseline,
    resolved.baselineEdgeFraction,
  );

  const absorption = rawAbsorption.map(
    (val, i) => val - absorptionBaselineCurve[i],
  );

  const cumulativeDoubleIntegral = cumulativeTrapezoidal(fieldMt, absorption);
  const doubleIntegral =
    cumulativeDoubleIntegral[cumulativeDoubleIntegral.length - 1] ?? 0;

  // Normalização quantitativa opcional: DI_norm = DI / (m · G_rec · B_mod · √P)
  const quantFactors: Array<{ name: string; value: number | null; isPower?: boolean }> = [
    { name: 'massa (mg)', value: resolved.sampleMassMg },
    { name: 'ganho do receptor', value: resolved.receiverGain },
    { name: 'amplitude de modulação (mT)', value: resolved.modulationAmpMt },
    { name: 'potência de micro-ondas (mW)', value: resolved.microwavePowerMw, isPower: true },
  ];

  let anyQuantProvided = false;
  let invalidQuant = false;
  let denom = 1;
  for (const factor of quantFactors) {
    if (factor.value !== null) {
      if (factor.value <= 0) {
        invalidQuant = true;
        warnings.push({
          level: 'warning',
          code: 'INVALID_QUANTITATIVE_PARAM',
          message: `Parâmetro quantitativo "${factor.name}" deve ser estritamente positivo; normalização de DI ignorada.`,
        });
      } else {
        anyQuantProvided = true;
        denom *= factor.isPower ? Math.sqrt(factor.value) : factor.value;
      }
    }
  }

  const normalizationDenominator =
    anyQuantProvided && !invalidQuant && denom > 0 ? denom : null;
  const normalizedDoubleIntegral =
    normalizationDenominator !== null
      ? doubleIntegral / normalizationDenominator
      : null;

  const integration: EprIntegrationResult = {
    rawAbsorption,
    absorptionBaselineCurve,
    absorption,
    cumulativeDoubleIntegral,
    doubleIntegral,
    normalizedDoubleIntegral,
    normalizationDenominator,
  };

  // Ajuste de forma de linha na 1ª derivada (Levenberg-Marquardt)
  const lineshapeFit = runLineshapeFit(
    fieldMt,
    derivativeCorrected,
    lines,
    primaryLine,
    resolved,
    warnings,
  );

  return {
    fieldMt,
    fieldG,
    gAxis,
    rawSignal,
    derivativeRaw,
    derivativeBaselineCurve,
    derivativeCorrected,
    integration,
    lines,
    primaryLine,
    hyperfine,
    lineshapeFit,
    detectedBand: detectMicrowaveBand(resolved.microwaveFreqGhz),
    pointCount: n,
    resolvedParams: resolved,
    warnings,
  };
}
