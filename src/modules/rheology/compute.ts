import { linearRegression } from '../../core/math/index.ts';
import type { AnalysisWarning } from '../../core/types/index.ts';
import {
  defaultRheologyParams,
  type ConcreteRheologyModelId,
  type FlowBehaviorClassification,
  type FlowModelFit,
  type FlowResult,
  type OscillatoryCrossover,
  type OscillatoryDominantBehavior,
  type OscillatoryLvrResult,
  type OscillatoryResult,
  type ResolvedRheologyParams,
  type RheologyInput,
  type RheologyParams,
  type RheologyResult,
} from './schema.ts';

/**
 * Resolve parâmetros opcionais com valores padrão seguros.
 */
export function resolveRheologyParams(
  params?: Partial<RheologyParams>,
): ResolvedRheologyParams {
  const mode = params?.mode ?? defaultRheologyParams.mode;
  const flowInputType =
    params?.flowInputType ?? defaultRheologyParams.flowInputType;
  const stressUnit = params?.stressUnit ?? defaultRheologyParams.stressUnit;
  const viscosityUnit =
    params?.viscosityUnit ?? defaultRheologyParams.viscosityUnit;
  const model = params?.model ?? defaultRheologyParams.model;

  let fitRange: [number, number] | null = null;
  if (
    params?.fitRange &&
    Number.isFinite(params.fitRange[0]) &&
    Number.isFinite(params.fitRange[1]) &&
    params.fitRange[0] !== params.fitRange[1]
  ) {
    fitRange = [
      Math.min(params.fitRange[0], params.fitRange[1]),
      Math.max(params.fitRange[0], params.fitRange[1]),
    ];
  }

  const oscillatorySubtype =
    params?.oscillatorySubtype ?? defaultRheologyParams.oscillatorySubtype;
  const freqUnit = params?.freqUnit ?? defaultRheologyParams.freqUnit;
  const ampUnit = params?.ampUnit ?? defaultRheologyParams.ampUnit;
  const modulusUnit = params?.modulusUnit ?? defaultRheologyParams.modulusUnit;
  const rawTol =
    params?.lvrTolerancePct ?? defaultRheologyParams.lvrTolerancePct;
  const lvrTolerancePct =
    Number.isFinite(rawTol) && rawTol > 0 && rawTol <= 50 ? rawTol : 5;

  return {
    mode,
    flowInputType,
    stressUnit,
    viscosityUnit,
    model,
    fitRange,
    oscillatorySubtype,
    freqUnit,
    ampUnit,
    modulusUnit,
    lvrTolerancePct,
  };
}

/**
 * Classifica o comportamento de fluxo segundo o índice n da Lei de Potência.
 */
export function classifyPowerLawIndex(n: number): FlowBehaviorClassification {
  if (n < 0.95) return 'shear_thinning';
  if (n > 1.05) return 'shear_thickening';
  return 'newtonian';
}

export function formatFlowClassificationLabel(
  cls: FlowBehaviorClassification | null,
): string {
  if (cls === 'shear_thinning') return 'Pseudoplástico (shear-thinning)';
  if (cls === 'shear_thickening') return 'Dilatante (shear-thickening)';
  if (cls === 'newtonian') return 'Newtoniano';
  return '—';
}

function computeR2AndRmse(
  observed: readonly number[],
  predicted: readonly number[],
): { r2: number; rmse: number } {
  const n = observed.length;
  if (n === 0) return { r2: 0, rmse: Infinity };
  let sumY = 0;
  for (let i = 0; i < n; i += 1) sumY += observed[i];
  const meanY = sumY / n;

  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i += 1) {
    const res = observed[i] - predicted[i];
    ssRes += res * res;
    const dev = observed[i] - meanY;
    ssTot += dev * dev;
  }
  const rmse = Math.sqrt(ssRes / n);
  const r2 = ssTot === 0 ? (ssRes === 0 ? 1 : 0) : 1 - ssRes / ssTot;
  return { r2, rmse };
}

function buildSmoothLogGrid(minX: number, maxX: number, count = 120): number[] {
  if (!Number.isFinite(minX) || !Number.isFinite(maxX) || maxX <= minX) {
    return [minX];
  }
  const grid: number[] = [];
  if (minX > 0 && maxX / minX > 3) {
    const logMin = Math.log10(minX);
    const logMax = Math.log10(maxX);
    for (let i = 0; i < count; i += 1) {
      const t = i / (count - 1);
      grid.push(10 ** (logMin + t * (logMax - logMin)));
    }
  } else {
    for (let i = 0; i < count; i += 1) {
      const t = i / (count - 1);
      grid.push(minX + t * (maxX - minX));
    }
  }
  return grid;
}

/**
 * Resolve sistema linear pequeno A·x = b via eliminação de Gauss com pivoteamento parcial.
 */
function solveSmallLinearSystem(
  A: number[][],
  b: number[],
): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r += 1) {
      const v = Math.abs(M[r][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-18 || !Number.isFinite(maxAbs)) {
      return null;
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }
    const diag = M[col][col];
    for (let r = col + 1; r < n; r += 1) {
      const factor = M[r][col] / diag;
      M[r][col] = 0;
      for (let c = col + 1; c <= n; c += 1) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r -= 1) {
    let sum = M[r][n];
    for (let c = r + 1; c < n; c += 1) {
      sum -= M[r][c] * x[c];
    }
    x[r] = sum / M[r][r];
    if (!Number.isFinite(x[r])) return null;
  }
  return x;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * Refinamento Levenberg–Marquardt para Lei de Potência: τ = K · γ̇^n.
 */
function refinePowerLawLM(
  g: readonly number[],
  tau: readonly number[],
  initK: number,
  initN: number,
): { k: number; n: number; sse: number } {
  const m = g.length;
  let k = Math.max(1e-9, initK);
  let n = clamp(initN, 0.05, 3.0);

  const evalSse = (kk: number, nn: number): number => {
    let s = 0;
    for (let i = 0; i < m; i += 1) {
      const pred = kk * g[i] ** nn;
      const r = tau[i] - pred;
      s += r * r;
    }
    return s;
  };

  let sse = evalSse(k, n);
  let lambda = 1e-3;

  for (let iter = 0; iter < 80; iter += 1) {
    let j00 = 0;
    let j01 = 0;
    let j11 = 0;
    let g0 = 0;
    let g1 = 0;

    for (let i = 0; i < m; i += 1) {
      const gi = g[i];
      const pow = gi ** n;
      const pred = k * pow;
      const res = tau[i] - pred;
      const dK = pow;
      const dN = pred * Math.log(gi);

      j00 += dK * dK;
      j01 += dK * dN;
      j11 += dN * dN;
      g0 += dK * res;
      g1 += dN * res;
    }

    const d0 = Math.max(j00, 1e-12);
    const d1 = Math.max(j11, 1e-12);
    const step = solveSmallLinearSystem(
      [
        [j00 + lambda * d0, j01],
        [j01, j11 + lambda * d1],
      ],
      [g0, g1],
    );

    if (!step) {
      lambda *= 10;
      if (lambda > 1e12) break;
      continue;
    }

    const candK = Math.max(1e-9, k + step[0]);
    const candN = clamp(n + step[1], 0.05, 3.0);
    const candSse = evalSse(candK, candN);

    if (candSse < sse) {
      const relImprove = (sse - candSse) / Math.max(sse, 1e-15);
      k = candK;
      n = candN;
      sse = candSse;
      lambda = Math.max(lambda * 0.3, 1e-9);
      if (relImprove < 1e-11 && Math.abs(step[0]) + Math.abs(step[1]) < 1e-9) {
        break;
      }
    } else {
      lambda *= 5;
      if (lambda > 1e12) break;
    }
  }

  return { k, n, sse };
}

/**
 * Ajuste Levenberg–Marquardt para Herschel–Bulkley: τ = τ₀ + K · γ̇^n
 * com restrições físicas τ₀ ≥ 0, K > 0, 0.05 ≤ n ≤ 3.0.
 */
function runHerschelBulkleyLM(
  g: readonly number[],
  tau: readonly number[],
  initTau0: number,
  initK: number,
  initN: number,
): { tau0: number; k: number; n: number; sse: number } {
  const m = g.length;
  let tau0 = Math.max(0, initTau0);
  let k = Math.max(1e-9, initK);
  let n = clamp(initN, 0.05, 3.0);

  const evalSse = (t0: number, kk: number, nn: number): number => {
    let s = 0;
    for (let i = 0; i < m; i += 1) {
      const pred = t0 + kk * g[i] ** nn;
      const r = tau[i] - pred;
      s += r * r;
    }
    return s;
  };

  let sse = evalSse(tau0, k, n);
  let lambda = 1e-3;

  for (let iter = 0; iter < 150; iter += 1) {
    let j00 = 0;
    let j01 = 0;
    let j02 = 0;
    let j11 = 0;
    let j12 = 0;
    let j22 = 0;
    let g0 = 0;
    let g1 = 0;
    let g2 = 0;

    for (let i = 0; i < m; i += 1) {
      const gi = g[i];
      const pow = gi ** n;
      const kPow = k * pow;
      const pred = tau0 + kPow;
      const res = tau[i] - pred;
      const dT0 = 1;
      const dK = pow;
      const dN = kPow * Math.log(gi);

      j00 += dT0 * dT0;
      j01 += dT0 * dK;
      j02 += dT0 * dN;
      j11 += dK * dK;
      j12 += dK * dN;
      j22 += dN * dN;

      g0 += dT0 * res;
      g1 += dK * res;
      g2 += dN * res;
    }

    const d0 = Math.max(j00, 1e-12);
    const d1 = Math.max(j11, 1e-12);
    const d2 = Math.max(j22, 1e-12);

    const step = solveSmallLinearSystem(
      [
        [j00 + lambda * d0, j01, j02],
        [j01, j11 + lambda * d1, j12],
        [j02, j12, j22 + lambda * d2],
      ],
      [g0, g1, g2],
    );

    if (!step) {
      lambda *= 10;
      if (lambda > 1e12) break;
      continue;
    }

    const candT0 = Math.max(0, tau0 + step[0]);
    const candK = Math.max(1e-9, k + step[1]);
    const candN = clamp(n + step[2], 0.05, 3.0);
    const candSse = evalSse(candT0, candK, candN);

    if (candSse < sse) {
      const relImprove = (sse - candSse) / Math.max(sse, 1e-15);
      tau0 = candT0;
      k = candK;
      n = candN;
      sse = candSse;
      lambda = Math.max(lambda * 0.35, 1e-9);
      if (
        relImprove < 1e-12 &&
        Math.abs(step[0]) + Math.abs(step[1]) + Math.abs(step[2]) < 1e-9
      ) {
        break;
      }
    } else {
      lambda *= 5;
      if (lambda > 1e12) break;
    }
  }

  return { tau0, k, n, sse };
}

function fitAllFlowModels(
  allG: readonly number[],
  fitG: readonly number[],
  fitTau: readonly number[],
  curveG: readonly number[],
): FlowModelFit[] {
  const models: FlowModelFit[] = [];

  // 1. Newtoniano: τ = η · γ̇ (regressão pela origem)
  {
    let sumGG = 0;
    let sumGT = 0;
    for (let i = 0; i < fitG.length; i += 1) {
      sumGG += fitG[i] * fitG[i];
      sumGT += fitG[i] * fitTau[i];
    }
    const eta = sumGG > 0 ? Math.max(1e-12, sumGT / sumGG) : 0;
    const predFit = fitG.map((g) => eta * g);
    const { r2, rmse } = computeR2AndRmse(fitTau, predFit);
    const predictedStressPa = allG.map((g) => eta * g);
    const predictedViscosityPaS = allG.map(() => eta);
    const curveStressPa = curveG.map((g) => eta * g);
    const curveViscosityPaS = curveG.map(() => eta);

    models.push({
      id: 'newtonian',
      name: 'Newtoniano',
      equationText: 'τ = η · γ̇',
      valid: Number.isFinite(eta) && eta > 0,
      parameters: { etaPaS: eta },
      r2,
      rmsePa: rmse,
      predictedStressPa,
      predictedViscosityPaS,
      curveShearRate: [...curveG],
      curveStressPa,
      curveViscosityPaS,
      classification: 'newtonian',
    });
  }

  // 2. Lei de Potência (Ostwald–de Waele): τ = K · γ̇^n
  let powerLawBestK = 1;
  let powerLawBestN = 1;
  {
    const posG: number[] = [];
    const posTau: number[] = [];
    const lnG: number[] = [];
    const lnTau: number[] = [];
    for (let i = 0; i < fitG.length; i += 1) {
      if (fitG[i] > 0 && fitTau[i] > 0) {
        posG.push(fitG[i]);
        posTau.push(fitTau[i]);
        lnG.push(Math.log(fitG[i]));
        lnTau.push(Math.log(fitTau[i]));
      }
    }

    let valid = false;
    let k = 0;
    let n = 1;
    let note: string | undefined;

    if (lnG.length >= 3) {
      try {
        const logFit = linearRegression(lnG, lnTau);
        const initN = clamp(logFit.slope, 0.05, 3.0);
        const initK = Math.max(1e-9, Math.exp(logFit.intercept));

        const refined = refinePowerLawLM(posG, posTau, initK, initN);
        // Compara SSE em τ entre log-log puro e refinado por LM
        let sseInit = 0;
        for (let i = 0; i < posG.length; i += 1) {
          const r = posTau[i] - initK * posG[i] ** initN;
          sseInit += r * r;
        }
        if (refined.sse <= sseInit && Number.isFinite(refined.k)) {
          k = refined.k;
          n = refined.n;
        } else {
          k = initK;
          n = initN;
        }
        valid = Number.isFinite(k) && k > 0 && Number.isFinite(n);
        powerLawBestK = k;
        powerLawBestN = n;
      } catch {
        valid = false;
        note = 'Pontos positivos insuficientes para regressão log-log.';
      }
    } else {
      note = 'São necessários pelo menos 3 pontos com γ̇ > 0 e τ > 0.';
    }

    const predFit = fitG.map((g) => (valid ? k * g ** n : 0));
    const { r2, rmse } = valid
      ? computeR2AndRmse(fitTau, predFit)
      : { r2: -Infinity, rmse: Infinity };
    const predictedStressPa = allG.map((g) => (valid ? k * g ** n : 0));
    const predictedViscosityPaS = allG.map((g) =>
      valid && g > 0 ? k * g ** (n - 1) : 0,
    );
    const curveStressPa = curveG.map((g) => (valid ? k * g ** n : 0));
    const curveViscosityPaS = curveG.map((g) =>
      valid && g > 0 ? k * g ** (n - 1) : 0,
    );

    models.push({
      id: 'power_law',
      name: 'Lei de Potência',
      equationText: 'τ = K · γ̇ⁿ',
      valid,
      parameters: valid ? { kPaSn: k, n } : {},
      r2,
      rmsePa: rmse,
      predictedStressPa,
      predictedViscosityPaS,
      curveShearRate: [...curveG],
      curveStressPa,
      curveViscosityPaS,
      classification: valid ? classifyPowerLawIndex(n) : undefined,
      note,
    });
  }

  // 3. Bingham: τ = τ₀ + η_p · γ̇
  let binghamTau0 = 0;
  let binghamEtaP = 1;
  {
    let valid = false;
    let tau0 = 0;
    let etaP = 0;
    let note: string | undefined;

    if (fitG.length >= 3) {
      try {
        const lin = linearRegression(fitG, fitTau);
        if (lin.intercept < 0) {
          // Restrição física τ₀ ≥ 0: reduz à regressão pela origem
          let sumGG = 0;
          let sumGT = 0;
          for (let i = 0; i < fitG.length; i += 1) {
            sumGG += fitG[i] * fitG[i];
            sumGT += fitG[i] * fitTau[i];
          }
          tau0 = 0;
          etaP = sumGG > 0 ? Math.max(1e-12, sumGT / sumGG) : 0;
          note = 'Intercepto linear negativo; τ₀ restrito a 0 Pa.';
        } else {
          tau0 = lin.intercept;
          etaP = Math.max(0, lin.slope);
        }
        valid = Number.isFinite(tau0) && Number.isFinite(etaP) && etaP >= 0;
        binghamTau0 = tau0;
        binghamEtaP = Math.max(1e-6, etaP);
      } catch {
        valid = false;
        note = 'Não foi possível ajustar regressão linear para Bingham.';
      }
    }

    const predFit = fitG.map((g) => tau0 + etaP * g);
    const { r2, rmse } = valid
      ? computeR2AndRmse(fitTau, predFit)
      : { r2: -Infinity, rmse: Infinity };
    const predictedStressPa = allG.map((g) => tau0 + etaP * g);
    const predictedViscosityPaS = allG.map((g) =>
      g > 0 ? (tau0 + etaP * g) / g : 0,
    );
    const curveStressPa = curveG.map((g) => tau0 + etaP * g);
    const curveViscosityPaS = curveG.map((g) =>
      g > 0 ? (tau0 + etaP * g) / g : 0,
    );

    models.push({
      id: 'bingham',
      name: 'Bingham',
      equationText: 'τ = τ₀ + η_p · γ̇',
      valid,
      parameters: valid ? { tau0Pa: tau0, etaPlasticPaS: etaP } : {},
      r2,
      rmsePa: rmse,
      predictedStressPa,
      predictedViscosityPaS,
      curveShearRate: [...curveG],
      curveStressPa,
      curveViscosityPaS,
      note,
    });
  }

  // 4. Herschel–Bulkley: τ = τ₀ + K · γ̇^n (Levenberg–Marquardt multi-start)
  {
    const posG: number[] = [];
    const posTau: number[] = [];
    for (let i = 0; i < fitG.length; i += 1) {
      if (fitG[i] > 0) {
        posG.push(fitG[i]);
        posTau.push(fitTau[i]);
      }
    }

    let valid = false;
    let best = { tau0: 0, k: 1, n: 1, sse: Infinity };
    let note: string | undefined;

    if (posG.length >= 4) {
      const minTau = Math.min(...posTau);
      const starts: Array<[number, number, number]> = [
        [Math.max(0, binghamTau0), Math.max(1e-6, binghamEtaP), 1.0],
        [Math.max(0, binghamTau0), Math.max(1e-6, binghamEtaP), 0.65],
        [0, Math.max(1e-6, powerLawBestK), clamp(powerLawBestN, 0.05, 3.0)],
      ];

      // Chutes log-log com τ₀ estimado como fração da tensão mínima
      for (const frac of [0.5, 0.85]) {
        const t0Guess = Math.max(0, minTau * frac);
        const lnG: number[] = [];
        const lnDiff: number[] = [];
        for (let i = 0; i < posG.length; i += 1) {
          const diff = posTau[i] - t0Guess;
          if (diff > 1e-6) {
            lnG.push(Math.log(posG[i]));
            lnDiff.push(Math.log(diff));
          }
        }
        if (lnG.length >= 3) {
          try {
            const lf = linearRegression(lnG, lnDiff);
            const nG = clamp(lf.slope, 0.1, 2.5);
            const kG = Math.max(1e-6, Math.exp(lf.intercept));
            starts.push([t0Guess, kG, nG]);
          } catch {
            // ignora chute degenerado
          }
        }
      }

      for (const [t0, kk, nn] of starts) {
        const res = runHerschelBulkleyLM(posG, posTau, t0, kk, nn);
        if (Number.isFinite(res.sse) && res.sse < best.sse) {
          best = res;
        }
      }
      valid = Number.isFinite(best.sse) && best.k > 0;
    } else {
      note =
        'São necessários pelo menos 4 pontos com γ̇ > 0 para o ajuste de 3 parâmetros (Herschel–Bulkley).';
    }

    const predFit = fitG.map((g) =>
      valid ? best.tau0 + best.k * g ** best.n : 0,
    );
    const { r2, rmse } = valid
      ? computeR2AndRmse(fitTau, predFit)
      : { r2: -Infinity, rmse: Infinity };
    const predictedStressPa = allG.map((g) =>
      valid ? best.tau0 + best.k * g ** best.n : 0,
    );
    const predictedViscosityPaS = allG.map((g) =>
      valid && g > 0 ? (best.tau0 + best.k * g ** best.n) / g : 0,
    );
    const curveStressPa = curveG.map((g) =>
      valid ? best.tau0 + best.k * g ** best.n : 0,
    );
    const curveViscosityPaS = curveG.map((g) =>
      valid && g > 0 ? (best.tau0 + best.k * g ** best.n) / g : 0,
    );

    models.push({
      id: 'herschel_bulkley',
      name: 'Herschel–Bulkley',
      equationText: 'τ = τ₀ + K · γ̇ⁿ',
      valid,
      parameters: valid
        ? { tau0Pa: best.tau0, kPaSn: best.k, n: best.n }
        : {},
      r2,
      rmsePa: rmse,
      predictedStressPa,
      predictedViscosityPaS,
      curveShearRate: [...curveG],
      curveStressPa,
      curveViscosityPaS,
      classification: valid ? classifyPowerLawIndex(best.n) : undefined,
      note,
    });
  }

  // 5. Casson: √τ = √τ₀ + √(η_∞ · γ̇)
  {
    const sqrtG: number[] = [];
    const sqrtTau: number[] = [];
    for (let i = 0; i < fitG.length; i += 1) {
      if (fitG[i] >= 0 && fitTau[i] >= 0) {
        sqrtG.push(Math.sqrt(fitG[i]));
        sqrtTau.push(Math.sqrt(fitTau[i]));
      }
    }

    let valid = false;
    let tau0 = 0;
    let etaInf = 0;
    let note: string | undefined;

    if (sqrtG.length >= 3) {
      try {
        const lin = linearRegression(sqrtG, sqrtTau);
        const sT0 = Math.max(0, lin.intercept);
        const sEta = Math.max(0, lin.slope);
        tau0 = sT0 * sT0;
        etaInf = sEta * sEta;
        if (lin.intercept < 0) {
          note = 'Intercepto √τ₀ negativo; τ₀ restrito a 0 Pa.';
        }
        valid = Number.isFinite(tau0) && Number.isFinite(etaInf) && etaInf > 0;
      } catch {
        valid = false;
        note = 'Não foi possível ajustar regressão linear de Casson.';
      }
    } else {
      note = 'São necessários pelo menos 3 pontos com γ̇ ≥ 0 e τ ≥ 0.';
    }

    const evalCasson = (g: number) => {
      const root = Math.sqrt(tau0) + Math.sqrt(etaInf * Math.max(0, g));
      return root * root;
    };

    const predFit = fitG.map((g) => (valid ? evalCasson(g) : 0));
    const { r2, rmse } = valid
      ? computeR2AndRmse(fitTau, predFit)
      : { r2: -Infinity, rmse: Infinity };
    const predictedStressPa = allG.map((g) => (valid ? evalCasson(g) : 0));
    const predictedViscosityPaS = allG.map((g) =>
      valid && g > 0 ? evalCasson(g) / g : 0,
    );
    const curveStressPa = curveG.map((g) => (valid ? evalCasson(g) : 0));
    const curveViscosityPaS = curveG.map((g) =>
      valid && g > 0 ? evalCasson(g) / g : 0,
    );

    models.push({
      id: 'casson',
      name: 'Casson',
      equationText: '√τ = √τ₀ + √(η_∞ · γ̇)',
      valid,
      parameters: valid ? { tau0Pa: tau0, etaInfPaS: etaInf } : {},
      r2,
      rmsePa: rmse,
      predictedStressPa,
      predictedViscosityPaS,
      curveShearRate: [...curveG],
      curveStressPa,
      curveViscosityPaS,
      note,
    });
  }

  // Ordena modelos válidos do melhor R² (e menor RMSE) para o pior
  models.sort((a, b) => {
    if (a.valid !== b.valid) return a.valid ? -1 : 1;
    if (Math.abs(b.r2 - a.r2) > 1e-6) return b.r2 - a.r2;
    return a.rmsePa - b.rmsePa;
  });

  return models;
}

function computeFlowMode(
  input: RheologyInput,
  params: ResolvedRheologyParams,
  warnings: AnalysisWarning[],
): {
  flow: FlowResult;
  pointCount: number;
  wasSorted: boolean;
  droppedCount: number;
} {
  const nRaw = Math.min(input.rawX.length, input.rawY.length);
  const pairs: Array<{ g: number; tau: number; eta: number }> = [];
  let droppedCount = 0;
  let nonPositiveRateCount = 0;

  for (let i = 0; i < nRaw; i += 1) {
    const g = input.rawX[i];
    const yRaw = input.rawY[i];
    if (!Number.isFinite(g) || !Number.isFinite(yRaw)) {
      droppedCount += 1;
      continue;
    }
    if (g <= 0) {
      nonPositiveRateCount += 1;
      droppedCount += 1;
      continue;
    }

    let tauPa: number;
    let etaPaS: number;
    if (params.flowInputType === 'viscosity') {
      etaPaS = params.viscosityUnit === 'mPa_s' ? yRaw * 1e-3 : yRaw;
      tauPa = etaPaS * g;
    } else {
      tauPa = params.stressUnit === 'mPa' ? yRaw * 1e-3 : yRaw;
      etaPaS = tauPa / g;
    }

    if (!Number.isFinite(tauPa) || !Number.isFinite(etaPaS)) {
      droppedCount += 1;
      continue;
    }
    pairs.push({ g, tau: tauPa, eta: etaPaS });
  }

  if (nonPositiveRateCount > 0) {
    warnings.push({
      level: 'warning',
      code: 'RHEOLOGY_NON_POSITIVE_SHEAR_RATE',
      message: `${nonPositiveRateCount} ponto(s) com taxa de cisalhamento γ̇ ≤ 0 foram descartados para garantir estabilidade física e ajustes em escala log-log.`,
    });
  }

  if (pairs.length < 3) {
    throw new Error(
      `São necessários pelo menos 3 pontos válidos com γ̇ > 0 para ajuste reológico de fluxo (encontrados: ${pairs.length}).`,
    );
  }

  let wasSorted = false;
  for (let i = 1; i < pairs.length; i += 1) {
    if (pairs[i].g < pairs[i - 1].g) {
      wasSorted = true;
      break;
    }
  }
  if (wasSorted) {
    pairs.sort((a, b) => a.g - b.g);
    warnings.push({
      level: 'info',
      code: 'RHEOLOGY_DATA_SORTED',
      message:
        'Os dados de entrada foram ordenados em ordem crescente de taxa de cisalhamento γ̇.',
    });
  }

  const shearRate = pairs.map((p) => p.g);
  const shearStressPa = pairs.map((p) => p.tau);
  const viscosityPaS = pairs.map((p) => p.eta);

  // Filtra faixa de ajuste opcional
  let fitG = shearRate;
  let fitTau = shearStressPa;
  let fitRange: [number, number] = [
    shearRate[0],
    shearRate[shearRate.length - 1],
  ];

  if (params.fitRange) {
    const [rMin, rMax] = params.fitRange;
    const subG: number[] = [];
    const subTau: number[] = [];
    for (let i = 0; i < shearRate.length; i += 1) {
      if (shearRate[i] >= rMin && shearRate[i] <= rMax) {
        subG.push(shearRate[i]);
        subTau.push(shearStressPa[i]);
      }
    }
    if (subG.length >= 3) {
      fitG = subG;
      fitTau = subTau;
      fitRange = [subG[0], subG[subG.length - 1]];
    } else {
      warnings.push({
        level: 'warning',
        code: 'RHEOLOGY_FIT_RANGE_FALLBACK',
        message: `A faixa de ajuste selecionada [${rMin}, ${rMax}] s⁻¹ contém menos de 3 pontos (${subG.length}); foi utilizada a faixa completa.`,
      });
    }
  }

  const curveG = buildSmoothLogGrid(
    shearRate[0],
    shearRate[shearRate.length - 1],
    140,
  );
  const models = fitAllFlowModels(
    shearRate,
    fitG,
    fitTau,
    curveG,
  );

  const bestModel = models[0];
  let selectedModel = bestModel;
  if (params.model !== 'auto') {
    const chosen = models.find((m) => m.id === params.model);
    if (chosen && chosen.valid) {
      selectedModel = chosen;
    } else if (chosen) {
      warnings.push({
        level: 'warning',
        code: 'RHEOLOGY_MODEL_UNAVAILABLE',
        message: `O modelo "${chosen.name}" não convergiu para estes dados (${chosen.note ?? 'dados incompatíveis'}). Exibindo "${bestModel.name}".`,
      });
    }
  }

  const plModel = models.find(
    (m) => m.id === 'power_law' && m.valid,
  );
  const powerLawClassification = plModel?.classification ?? null;

  if (selectedModel.r2 < 0.95) {
    warnings.push({
      level: 'warning',
      code: 'RHEOLOGY_LOW_R2',
      message: `Qualidade de ajuste moderada para ${selectedModel.name} (R² = ${selectedModel.r2.toFixed(4)}). Verifique se há deslizamento de parede, tixotropia ou teste outro modelo/faixa de cisalhamento.`,
    });
  }

  const maxStressPa = Math.max(...shearStressPa);

  return {
    flow: {
      shearRate,
      shearStressPa,
      viscosityPaS,
      fitRange,
      fitPointCount: fitG.length,
      models,
      bestModel,
      selectedModel,
      powerLawClassification,
      viscosityAtMinRatePaS: viscosityPaS[0],
      viscosityAtMaxRatePaS: viscosityPaS[viscosityPaS.length - 1],
      maxStressPa,
    },
    pointCount: pairs.length,
    wasSorted,
    droppedCount,
  };
}

function median(values: readonly number[]): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/**
 * Detecta ponto de cruzamento (G' = G'') por interpolação linear em escala log-log.
 */
function detectOscillatoryCrossover(
  xs: readonly number[],
  gp: readonly number[],
  gpp: readonly number[],
  subtype: ResolvedRheologyParams['oscillatorySubtype'],
): OscillatoryCrossover | null {
  for (let i = 0; i < xs.length - 1; i += 1) {
    const d1 = gp[i] - gpp[i];
    const d2 = gp[i + 1] - gpp[i + 1];

    if (d1 === 0 && xs[i] > 0) {
      return {
        xValue: xs[i],
        modulusPa: gp[i],
        relaxationTimeS: subtype === 'frequency_sweep' ? 1 / xs[i] : null,
      };
    }

    if ((d1 < 0 && d2 > 0) || (d1 > 0 && d2 < 0)) {
      let xCross: number;
      let gCross: number;

      if (
        xs[i] > 0 &&
        xs[i + 1] > 0 &&
        gp[i] > 0 &&
        gp[i + 1] > 0 &&
        gpp[i] > 0 &&
        gpp[i + 1] > 0
      ) {
        const u1 = Math.log(xs[i]);
        const u2 = Math.log(xs[i + 1]);
        const a1 = Math.log(gp[i]);
        const a2 = Math.log(gp[i + 1]);
        const b1 = Math.log(gpp[i]);
        const b2 = Math.log(gpp[i + 1]);
        const ld1 = a1 - b1;
        const ld2 = a2 - b2;
        const t = clamp(-ld1 / (ld2 - ld1), 0, 1);
        xCross = Math.exp(u1 + t * (u2 - u1));
        gCross = Math.exp(a1 + t * (a2 - a1));
      } else {
        const t = clamp(-d1 / (d2 - d1), 0, 1);
        xCross = xs[i] + t * (xs[i + 1] - xs[i]);
        gCross = gp[i] + t * (gp[i + 1] - gp[i]);
      }

      return {
        xValue: xCross,
        modulusPa: gCross,
        relaxationTimeS:
          subtype === 'frequency_sweep' && xCross > 0 ? 1 / xCross : null,
      };
    }
  }
  return null;
}

/**
 * Determina o limite da Região Viscoelástica Linear (LVR) em varredura de amplitude
 * (ISO 6721-10 / ASTM D7175): platô inicial G'₀ e desvio percentual configurável (5% ou 10%).
 */
function detectOscillatoryLvr(
  xs: readonly number[],
  gp: readonly number[],
  tolerancePct: number,
): OscillatoryLvrResult | null {
  if (xs.length < 4) return null;
  const plateauCount = Math.max(3, Math.min(6, Math.floor(xs.length * 0.25)));
  const plateauSlice = gp.slice(0, plateauCount).filter((v) => v > 0);
  if (plateauSlice.length < 2) return null;

  const g0 = median(plateauSlice);
  if (!Number.isFinite(g0) || g0 <= 0) return null;

  const tolFrac = tolerancePct / 100;

  for (let i = 1; i < xs.length; i += 1) {
    const devFrac = Math.abs(gp[i] - g0) / g0;
    if (devFrac > tolFrac) {
      // Interpola entre i-1 e i no limiar de desvio
      const prevDev = Math.abs(gp[i - 1] - g0) / g0;
      const denom = devFrac - prevDev;
      const t = denom > 1e-12 ? clamp((tolFrac - prevDev) / denom, 0, 1) : 1;

      const lvrX =
        xs[i - 1] > 0 && xs[i] > 0
          ? Math.exp(
              Math.log(xs[i - 1]) + t * (Math.log(xs[i]) - Math.log(xs[i - 1])),
            )
          : xs[i - 1] + t * (xs[i] - xs[i - 1]);

      const sign = gp[i] < g0 ? -1 : 1;
      const lvrMod = g0 * (1 + sign * tolFrac);

      return {
        plateauStorageModulusPa: g0,
        lvrLimitX: lvrX,
        lvrLimitModulusPa: lvrMod,
        tolerancePct,
        plateauPointCount: plateauSlice.length,
      };
    }
  }

  return null;
}

function computeOscillatoryMode(
  input: RheologyInput,
  params: ResolvedRheologyParams,
  warnings: AnalysisWarning[],
): {
  oscillatory: OscillatoryResult;
  pointCount: number;
  wasSorted: boolean;
  droppedCount: number;
} {
  if (!input.rawY2 || input.rawY2.length === 0) {
    throw new Error(
      "O modo Oscilatório exige 3 colunas mapeadas: Eixo X, Módulo de Armazenamento (G') e Módulo de Perda (G'').",
    );
  }

  const nRaw = Math.min(input.rawX.length, input.rawY.length, input.rawY2.length);
  const rows: Array<{ x: number; gp: number; gpp: number }> = [];
  let droppedCount = 0;

  const modFactor = params.modulusUnit === 'kPa' ? 1000 : 1;
  const xFactor =
    params.oscillatorySubtype === 'frequency_sweep' && params.freqUnit === 'Hz'
      ? 2 * Math.PI
      : 1;

  for (let i = 0; i < nRaw; i += 1) {
    const xRaw = input.rawX[i];
    const gpRaw = input.rawY[i];
    const gppRaw = input.rawY2[i];

    if (
      !Number.isFinite(xRaw) ||
      !Number.isFinite(gpRaw) ||
      !Number.isFinite(gppRaw)
    ) {
      droppedCount += 1;
      continue;
    }

    const x = xRaw * xFactor;
    const gp = gpRaw * modFactor;
    const gpp = gppRaw * modFactor;

    if (x <= 0 || gp <= 0 || gpp <= 0) {
      droppedCount += 1;
      continue;
    }

    rows.push({ x, gp, gpp });
  }

  if (droppedCount > 0) {
    warnings.push({
      level: 'info',
      code: 'RHEOLOGY_OSC_DROPPED_POINTS',
      message: `${droppedCount} linha(s) com valores não numéricos ou não positivos (X, G' ou G'' ≤ 0) foram ignoradas no ensaio oscilatório.`,
    });
  }

  if (rows.length < 3) {
    throw new Error(
      `São necessários pelo menos 3 pontos válidos com X, G' e G'' > 0 para o ensaio oscilatório (encontrados: ${rows.length}).`,
    );
  }

  let wasSorted = false;
  for (let i = 1; i < rows.length; i += 1) {
    if (rows[i].x < rows[i - 1].x) {
      wasSorted = true;
      break;
    }
  }
  if (wasSorted) {
    rows.sort((a, b) => a.x - b.x);
  }

  const xValues = rows.map((r) => r.x);
  const storageModulusPa = rows.map((r) => r.gp);
  const lossModulusPa = rows.map((r) => r.gpp);
  const tanDelta = rows.map((r) => r.gpp / r.gp);
  const complexModulusPa = rows.map((r) => Math.hypot(r.gp, r.gpp));
  const complexViscosityPaS =
    params.oscillatorySubtype === 'frequency_sweep'
      ? rows.map((r, i) => complexModulusPa[i] / r.x)
      : null;

  const crossover = detectOscillatoryCrossover(
    xValues,
    storageModulusPa,
    lossModulusPa,
    params.oscillatorySubtype,
  );

  const lvr =
    params.oscillatorySubtype === 'amplitude_sweep'
      ? detectOscillatoryLvr(xValues, storageModulusPa, params.lvrTolerancePct)
      : null;

  const medTan = median(tanDelta);
  const meanGp =
    storageModulusPa.reduce((acc, v) => acc + v, 0) / storageModulusPa.length;
  const meanGpp =
    lossModulusPa.reduce((acc, v) => acc + v, 0) / lossModulusPa.length;

  let dominantBehavior: OscillatoryDominantBehavior;
  let dominantBehaviorLabel: string;

  if (crossover) {
    dominantBehavior = 'viscoelastic_transition';
    dominantBehaviorLabel =
      params.oscillatorySubtype === 'frequency_sweep'
        ? "Transição viscoelástica (crossover G' = G'' em ω_c)"
        : "Transição gel → fluxo (crossover G' = G'' em ponto crítico)";
  } else if (medTan < 1) {
    dominantBehavior = 'elastic_solid';
    dominantBehaviorLabel = "Predominantemente elástico / gel (G' > G'', tan δ < 1)";
  } else {
    dominantBehavior = 'viscous_liquid';
    dominantBehaviorLabel = "Predominantemente viscoso / líquido (G'' > G', tan δ > 1)";
  }

  const xUnitLabel =
    params.oscillatorySubtype === 'frequency_sweep'
      ? 'rad/s'
      : params.ampUnit === 'pct'
        ? '%'
        : 'Pa';

  if (params.oscillatorySubtype === 'amplitude_sweep' && !lvr) {
    warnings.push({
      level: 'info',
      code: 'RHEOLOGY_LVR_NOT_EXCEEDED',
      message: `O módulo G' permaneceu dentro da tolerância de ±${params.lvrTolerancePct}% em toda a varredura de amplitude (limite da LVR não ultrapassado).`,
    });
  }

  return {
    oscillatory: {
      subtype: params.oscillatorySubtype,
      xValues,
      xUnitLabel,
      storageModulusPa,
      lossModulusPa,
      tanDelta,
      complexModulusPa,
      complexViscosityPaS,
      crossover,
      lvr,
      dominantBehavior,
      dominantBehaviorLabel,
      medianTanDelta: medTan,
      meanStorageModulusPa: meanGp,
      meanLossModulusPa: meanGpp,
    },
    pointCount: rows.length,
    wasSorted,
    droppedCount,
  };
}

/**
 * Motor matemático puro do módulo de Reologia (Fluxo/Viscosidade e Ensaios Oscilatórios).
 */
export function computeRheology(
  input: RheologyInput,
  params?: Partial<RheologyParams>,
): RheologyResult {
  const resolved = resolveRheologyParams(params);
  const warnings: AnalysisWarning[] = [];

  if (resolved.mode === 'flow') {
    const out = computeFlowMode(input, resolved, warnings);
    return {
      mode: 'flow',
      flow: out.flow,
      oscillatory: null,
      resolvedParams: resolved,
      pointCount: out.pointCount,
      wasSorted: out.wasSorted,
      droppedCount: out.droppedCount,
      warnings,
    };
  }

  const out = computeOscillatoryMode(input, resolved, warnings);
  return {
    mode: 'oscillatory',
    flow: null,
    oscillatory: out.oscillatory,
    resolvedParams: resolved,
    pointCount: out.pointCount,
    wasSorted: out.wasSorted,
    droppedCount: out.droppedCount,
    warnings,
  };
}

export type { ConcreteRheologyModelId };
