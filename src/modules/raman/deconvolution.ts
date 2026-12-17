import { suggestRamanAssignments } from './assignments.ts';
import type {
  RamanDeconvolutionComponentResult,
  RamanDeconvolutionParams,
  RamanDeconvolutionPeakSeed,
  RamanDeconvolutionResult,
  RamanPeak,
  RamanPeakProfile,
} from './schema.ts';

const LN2 = Math.LN2;
const FOUR_LN2 = 4 * LN2;
const SQRT_PI_OVER_LN2 = Math.sqrt(Math.PI / LN2);

/**
 * Avalia um perfil Lorentziano:
 * `I(x) = A / (1 + ((x - x0) / (w / 2))^2)`.
 */
export function evalLorentzian(
  x: number,
  amplitude: number,
  centerCm1: number,
  fwhmCm1: number,
): number {
  const halfW = Math.max(1e-9, fwhmCm1 * 0.5);
  const t = (x - centerCm1) / halfW;
  return amplitude / (1 + t * t);
}

/**
 * Avalia um perfil Gaussiano:
 * `I(x) = A * exp(-4 * ln(2) * ((x - x0) / w)^2)`.
 */
export function evalGaussian(
  x: number,
  amplitude: number,
  centerCm1: number,
  fwhmCm1: number,
): number {
  const w = Math.max(1e-9, fwhmCm1);
  const u = (x - centerCm1) / w;
  return amplitude * Math.exp(-FOUR_LN2 * u * u);
}

/**
 * Avalia um perfil Pseudo-Voigt:
 * `I(x) = eta * L(x) + (1 - eta) * G(x)`, com `eta ∈ [0, 1]`.
 */
export function evalPseudoVoigt(
  x: number,
  amplitude: number,
  centerCm1: number,
  fwhmCm1: number,
  eta: number,
): number {
  const clampedEta = Math.max(0, Math.min(1, eta));
  return (
    clampedEta * evalLorentzian(x, amplitude, centerCm1, fwhmCm1) +
    (1 - clampedEta) * evalGaussian(x, amplitude, centerCm1, fwhmCm1)
  );
}

/**
 * Avalia qualquer perfil suportado (`lorentzian`, `gaussian`, `pseudo_voigt`).
 */
export function evalPeakProfile(
  x: number,
  profile: RamanPeakProfile,
  amplitude: number,
  centerCm1: number,
  fwhmCm1: number,
  eta: number,
): number {
  if (profile === 'lorentzian') {
    return evalLorentzian(x, amplitude, centerCm1, fwhmCm1);
  }
  if (profile === 'gaussian') {
    return evalGaussian(x, amplitude, centerCm1, fwhmCm1);
  }
  return evalPseudoVoigt(x, amplitude, centerCm1, fwhmCm1, eta);
}

/**
 * Calcula a área analítica exata (integral de -∞ a +∞) de uma componente de pico:
 * - Lorentziana: `(π / 2) * A * w`
 * - Gaussiana: `(1 / 2) * sqrt(π / ln 2) * A * w`
 * - Pseudo-Voigt: `eta * Area_L + (1 - eta) * Area_G`
 */
export function computePeakAnalyticalArea(
  profile: RamanPeakProfile,
  amplitude: number,
  fwhmCm1: number,
  eta: number,
): number {
  const safeA = Math.max(0, amplitude);
  const safeW = Math.max(0, fwhmCm1);
  const areaL = 0.5 * Math.PI * safeA * safeW;
  const areaG = 0.5 * SQRT_PI_OVER_LN2 * safeA * safeW;
  if (profile === 'lorentzian') return areaL;
  if (profile === 'gaussian') return areaG;
  const clampedEta = Math.max(0, Math.min(1, eta));
  return clampedEta * areaL + (1 - clampedEta) * areaG;
}

/**
 * Cria sementes iniciais de deconvolução a partir dos picos detectados dentro da janela.
 */
export function buildSeedsFromDetectedPeaks(
  peaks: readonly RamanPeak[],
  fitMinCm1: number,
  fitMaxCm1: number,
  defaultProfile: RamanPeakProfile = 'pseudo_voigt',
): RamanDeconvolutionPeakSeed[] {
  const lo = Math.min(fitMinCm1, fitMaxCm1);
  const hi = Math.max(fitMinCm1, fitMaxCm1);
  return peaks
    .filter((p) => p.shiftCm1 >= lo && p.shiftCm1 <= hi)
    .map((p, idx) => ({
      id: `peak-${idx + 1}`,
      label: p.suggestedAssignments[0]?.band ?? `Pico ${idx + 1}`,
      centerCm1: Math.round(p.shiftCm1 * 10) / 10,
      fwhmCm1: Math.max(4, Math.min(220, Math.round(p.fwhmCm1 * 10) / 10 || 30)),
      amplitude: Math.max(0, p.intensity),
      profile: defaultProfile,
      eta:
        defaultProfile === 'lorentzian'
          ? 1
          : defaultProfile === 'gaussian'
            ? 0
            : 0.5,
      lockCenter: false,
      lockFwhm: false,
    }));
}

/**
 * Resolve `A x = b` por eliminação de Gauss com pivoteamento parcial.
 */
function solveLinearSystemLM(matrixA: number[][], rhsB: number[]): number[] | null {
  const n = matrixA.length;
  if (n === 0) return [];
  const aug = matrixA.map((row, idx) => [...row, rhsB[idx]]);

  for (let col = 0; col < n; col += 1) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col][col]);
    for (let row = col + 1; row < n; row += 1) {
      const cand = Math.abs(aug[row][col]);
      if (cand > maxAbs) {
        maxAbs = cand;
        pivotRow = row;
      }
    }

    if (!Number.isFinite(maxAbs) || maxAbs < 1e-18) {
      return null;
    }

    if (pivotRow !== col) {
      const tmp = aug[col];
      aug[col] = aug[pivotRow];
      aug[pivotRow] = tmp;
    }

    const pivot = aug[col][col];
    for (let j = col; j <= n; j += 1) {
      aug[col][j] /= pivot;
    }

    for (let row = 0; row < n; row += 1) {
      if (row === col) continue;
      const factor = aug[row][col];
      if (factor === 0) continue;
      for (let j = col; j <= n; j += 1) {
        aug[row][j] -= factor * aug[col][j];
      }
    }
  }

  return aug.map((row) => row[n]);
}

interface InternalPeakState {
  id: string;
  label: string;
  profile: RamanPeakProfile;
  amplitude: number;
  centerCm1: number;
  fwhmCm1: number;
  eta: number;
  lockCenter: boolean;
  lockFwhm: boolean;
}

interface ParamDescriptor {
  kind: 'amp' | 'center' | 'fwhm' | 'eta' | 'b0' | 'b1';
  peakIdx: number;
  min: number;
  max: number;
}

function nearestYValue(xs: readonly number[], ys: readonly number[], xTarget: number): number {
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < xs.length; i += 1) {
    const d = Math.abs(xs[i] - xTarget);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = i;
    }
  }
  return ys[bestIdx] ?? 0;
}

/**
 * Executa a deconvolução espectral multi-pico por Levenberg-Marquardt amortecido
 * com Jacobiano analítico, limites físicos e linha de base local opcional.
 */
export function fitRamanDeconvolution(
  fullShiftCm1: readonly number[],
  fullIntensity: readonly number[],
  params: RamanDeconvolutionParams,
  detectedPeaks: readonly RamanPeak[] = [],
): RamanDeconvolutionResult | null {
  const fitMin = Math.min(params.fitMinCm1, params.fitMaxCm1);
  const fitMax = Math.max(params.fitMinCm1, params.fitMaxCm1);
  if (!Number.isFinite(fitMin) || !Number.isFinite(fitMax) || fitMax <= fitMin) {
    return null;
  }

  // Extrai subvetor dentro da janela espectral
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < fullShiftCm1.length; i += 1) {
    const x = fullShiftCm1[i];
    const y = fullIntensity[i];
    if (x >= fitMin && x <= fitMax && Number.isFinite(x) && Number.isFinite(y)) {
      xs.push(x);
      ys.push(y);
    }
  }

  const n = xs.length;
  if (n < 5) {
    return null;
  }

  // Usa sementes fornecidas ou inicializa automaticamente pelos picos detectados na janela
  const rawSeeds =
    params.peaks.length > 0
      ? params.peaks
      : buildSeedsFromDetectedPeaks(
          detectedPeaks,
          fitMin,
          fitMax,
          params.defaultProfile,
        );

  if (rawSeeds.length === 0) {
    return null;
  }

  let yMin = Infinity;
  let yMax = -Infinity;
  let ySum = 0;
  for (let i = 0; i < n; i += 1) {
    if (ys[i] < yMin) yMin = ys[i];
    if (ys[i] > yMax) yMax = ys[i];
    ySum += ys[i];
  }
  const yMean = ySum / n;
  const ySpan = Math.max(1e-9, yMax - yMin);

  const xMid = 0.5 * (xs[0] + xs[n - 1]);
  const xHalfSpan = Math.max(1e-6, 0.5 * (xs[n - 1] - xs[0]));

  // Estima espaçamento típico para limitar FWHM mínima de forma realista
  const dxs: number[] = [];
  for (let i = 1; i < n; i += 1) {
    const dx = xs[i] - xs[i - 1];
    if (dx > 0) dxs.push(dx);
  }
  dxs.sort((a, b) => a - b);
  const medianDx = dxs.length > 0 ? dxs[dxs.length >> 1] : 1;

  const fwhmMin = Math.max(1.5, medianDx * 1.1);
  const fwhmMax = Math.max(300, (xs[n - 1] - xs[0]) * 0.9);
  const ampMax = Math.max(yMax * 3, ySpan * 4, 1e-3);

  // Linha de base local inicial
  let b0 = 0;
  let b1 = 0;
  if (params.localBaseline === 'constant') {
    b0 = Math.min(ys[0], ys[n - 1], yMin);
  } else if (params.localBaseline === 'linear') {
    b0 = 0.5 * (ys[0] + ys[n - 1]);
    b1 = 0.5 * (ys[n - 1] - ys[0]);
  }

  // Inicializa estado das componentes
  const peakStates: InternalPeakState[] = rawSeeds.map((seed, idx) => {
    const clampedCenter = Math.max(xs[0], Math.min(xs[n - 1], seed.centerCm1));
    const clampedFwhm = Math.max(fwhmMin, Math.min(fwhmMax, seed.fwhmCm1 || 35));
    const profile = seed.profile ?? params.defaultProfile;
    const baseAtCenter =
      params.localBaseline === 'none'
        ? 0
        : b0 + b1 * ((clampedCenter - xMid) / xHalfSpan);
    const estAmp =
      seed.amplitude !== undefined &&
      Number.isFinite(seed.amplitude) &&
      seed.amplitude > 0
        ? seed.amplitude
        : Math.max(
            ySpan * 0.05,
            nearestYValue(xs, ys, clampedCenter) - baseAtCenter,
          );
    const initEta =
      profile === 'lorentzian'
        ? 1
        : profile === 'gaussian'
          ? 0
          : Math.max(0, Math.min(1, seed.eta ?? 0.5));

    return {
      id: seed.id || `peak-${idx + 1}`,
      label: seed.label?.trim() || `Pico ${idx + 1}`,
      profile,
      amplitude: Math.max(0, Math.min(ampMax, estAmp)),
      centerCm1: clampedCenter,
      fwhmCm1: clampedFwhm,
      eta: initEta,
      lockCenter: Boolean(seed.lockCenter),
      lockFwhm: Boolean(seed.lockFwhm),
    };
  });

  // Monta descritores dos parâmetros livres
  const descriptors: ParamDescriptor[] = [];
  for (let k = 0; k < peakStates.length; k += 1) {
    const pk = peakStates[k];
    descriptors.push({ kind: 'amp', peakIdx: k, min: 0, max: ampMax });
    if (!pk.lockCenter) {
      descriptors.push({ kind: 'center', peakIdx: k, min: xs[0], max: xs[n - 1] });
    }
    if (!pk.lockFwhm) {
      descriptors.push({ kind: 'fwhm', peakIdx: k, min: fwhmMin, max: fwhmMax });
    }
    if (pk.profile === 'pseudo_voigt') {
      descriptors.push({ kind: 'eta', peakIdx: k, min: 0, max: 1 });
    }
  }
  if (params.localBaseline === 'constant' || params.localBaseline === 'linear') {
    const bMargin = ySpan * 2;
    descriptors.push({
      kind: 'b0',
      peakIdx: -1,
      min: yMin - bMargin,
      max: yMax + bMargin,
    });
  }
  if (params.localBaseline === 'linear') {
    const slopeLim = ySpan * 2;
    descriptors.push({
      kind: 'b1',
      peakIdx: -1,
      min: -slopeLim,
      max: slopeLim,
    });
  }

  const pCount = descriptors.length;

  const readTheta = (): number[] =>
    descriptors.map((d) => {
      if (d.kind === 'b0') return b0;
      if (d.kind === 'b1') return b1;
      const pk = peakStates[d.peakIdx];
      if (d.kind === 'amp') return pk.amplitude;
      if (d.kind === 'center') return pk.centerCm1;
      if (d.kind === 'fwhm') return pk.fwhmCm1;
      return pk.eta;
    });

  const applyTheta = (theta: readonly number[]) => {
    for (let j = 0; j < descriptors.length; j += 1) {
      const d = descriptors[j];
      const val = Math.max(d.min, Math.min(d.max, theta[j]));
      if (d.kind === 'b0') {
        b0 = val;
      } else if (d.kind === 'b1') {
        b1 = val;
      } else {
        const pk = peakStates[d.peakIdx];
        if (d.kind === 'amp') pk.amplitude = val;
        else if (d.kind === 'center') pk.centerCm1 = val;
        else if (d.kind === 'fwhm') pk.fwhmCm1 = val;
        else pk.eta = val;
      }
    }
  };

  const evaluateModel = (
    theta: readonly number[],
    outPred: Float64Array,
  ): number => {
    applyTheta(theta);
    let ssr = 0;
    for (let i = 0; i < n; i += 1) {
      const x = xs[i];
      const u = (x - xMid) / xHalfSpan;
      let yHat =
        params.localBaseline === 'none'
          ? 0
          : params.localBaseline === 'constant'
            ? b0
            : b0 + b1 * u;
      for (let k = 0; k < peakStates.length; k += 1) {
        const pk = peakStates[k];
        const halfW = pk.fwhmCm1 * 0.5;
        const t = (x - pk.centerCm1) / halfW;
        const t2 = t * t;
        if (pk.profile === 'lorentzian') {
          yHat += pk.amplitude / (1 + t2);
        } else if (pk.profile === 'gaussian') {
          yHat += pk.amplitude * Math.exp(-LN2 * t2);
        } else {
          const lor = 1 / (1 + t2);
          const gau = Math.exp(-LN2 * t2);
          yHat += pk.amplitude * (pk.eta * lor + (1 - pk.eta) * gau);
        }
      }
      outPred[i] = yHat;
      const r = ys[i] - yHat;
      ssr += r * r;
    }
    return ssr;
  };

  let theta = readTheta();
  const pred = new Float64Array(n);
  const trialPred = new Float64Array(n);
  let currentSsr = evaluateModel(theta, pred);

  const maxIter = Math.max(10, Math.min(300, Math.round(params.maxIterations || 80)));
  let lambda = 1e-2;
  let converged = false;
  let iterations = 0;

  if (pCount > 0) {
    // Pré-aloca estruturas do Jacobiano e equações normais
    const jacRow = new Float64Array(pCount);
    const jtJ: number[][] = Array.from({ length: pCount }, () =>
      new Array<number>(pCount).fill(0),
    );
    const jtR = new Array<number>(pCount).fill(0);

    for (let iter = 0; iter < maxIter; iter += 1) {
      iterations = iter + 1;
      applyTheta(theta);

      // Zera J^T J e J^T r
      for (let r = 0; r < pCount; r += 1) {
        jtR[r] = 0;
        for (let c = 0; c < pCount; c += 1) {
          jtJ[r][c] = 0;
        }
      }

      // Acumula Jacobiano analítico ponto a ponto
      for (let i = 0; i < n; i += 1) {
        const x = xs[i];
        const u = (x - xMid) / xHalfSpan;
        const residual = ys[i] - pred[i];

        for (let j = 0; j < pCount; j += 1) {
          const d = descriptors[j];
          if (d.kind === 'b0') {
            jacRow[j] = 1;
          } else if (d.kind === 'b1') {
            jacRow[j] = u;
          } else {
            const pk = peakStates[d.peakIdx];
            const w = pk.fwhmCm1;
            const t = (2 * (x - pk.centerCm1)) / w;
            const t2 = t * t;
            const denom = 1 + t2;
            const lor = 1 / denom;
            const gau = Math.exp(-LN2 * t2);
            const eta =
              pk.profile === 'lorentzian'
                ? 1
                : pk.profile === 'gaussian'
                  ? 0
                  : pk.eta;

            if (d.kind === 'amp') {
              jacRow[j] = eta * lor + (1 - eta) * gau;
            } else if (d.kind === 'center') {
              const dLor = (4 * t) / (w * denom * denom);
              const dGau = ((4 * LN2 * t) / w) * gau;
              jacRow[j] = pk.amplitude * (eta * dLor + (1 - eta) * dGau);
            } else if (d.kind === 'fwhm') {
              const dLor = (2 * t2) / (w * denom * denom);
              const dGau = ((2 * LN2 * t2) / w) * gau;
              jacRow[j] = pk.amplitude * (eta * dLor + (1 - eta) * dGau);
            } else {
              // eta
              jacRow[j] = pk.amplitude * (lor - gau);
            }
          }
        }

        for (let r = 0; r < pCount; r += 1) {
          const jr = jacRow[r];
          if (jr === 0) continue;
          jtR[r] += jr * residual;
          for (let c = r; c < pCount; c += 1) {
            jtJ[r][c] += jr * jacRow[c];
          }
        }
      }

      // Espelha triângulo superior para simetria
      for (let r = 0; r < pCount; r += 1) {
        for (let c = 0; c < r; c += 1) {
          jtJ[r][c] = jtJ[c][r];
        }
      }

      // Tenta passos amortecidos até reduzir SSR ou saturar lambda
      let stepAccepted = false;
      let relImprovement = 0;
      let maxRelParamStep = 0;

      for (let sub = 0; sub < 8; sub += 1) {
        const dampedA = jtJ.map((row, r) => {
          const copy = [...row];
          const diagScale = Math.max(Math.abs(copy[r]), 1e-8);
          copy[r] += lambda * diagScale;
          return copy;
        });

        const delta = solveLinearSystemLM(dampedA, jtR);
        if (!delta) {
          lambda = Math.min(lambda * 10, 1e10);
          continue;
        }

        const trialTheta = theta.map((val, j) => {
          const d = descriptors[j];
          return Math.max(d.min, Math.min(d.max, val + delta[j]));
        });

        const trialSsr = evaluateModel(trialTheta, trialPred);
        if (Number.isFinite(trialSsr) && trialSsr < currentSsr) {
          relImprovement =
            (currentSsr - trialSsr) / Math.max(currentSsr, 1e-15);
          maxRelParamStep = 0;
          for (let j = 0; j < pCount; j += 1) {
            const denom = Math.max(Math.abs(theta[j]), 1e-6);
            const rel = Math.abs(trialTheta[j] - theta[j]) / denom;
            if (rel > maxRelParamStep) maxRelParamStep = rel;
          }

          theta = trialTheta;
          currentSsr = trialSsr;
          pred.set(trialPred);
          lambda = Math.max(lambda / 3, 1e-10);
          stepAccepted = true;
          break;
        }

        lambda = Math.min(lambda * 5, 1e10);
      }

      if (!stepAccepted) {
        // Sem melhoria possível: considera convergido se o ajuste já está estável
        converged = currentSsr <= 1e-12 || lambda >= 1e6;
        break;
      }

      if (relImprovement < 1e-9 && maxRelParamStep < 1e-6) {
        converged = true;
        break;
      }
    }
  } else {
    converged = true;
  }

  // Reaplica o melhor vetor theta encontrado
  currentSsr = evaluateModel(theta, pred);

  const localBaselineCurve = xs.map((x) => {
    if (params.localBaseline === 'none') return 0;
    if (params.localBaseline === 'constant') return b0;
    return b0 + b1 * ((x - xMid) / xHalfSpan);
  });

  const fittedEnvelope = Array.from(pred);
  const residuals = ys.map((y, i) => y - fittedEnvelope[i]);

  let sst = 0;
  for (let i = 0; i < n; i += 1) {
    const diff = ys[i] - yMean;
    sst += diff * diff;
  }

  const r2 = sst > 1e-15 ? Math.max(-1, Math.min(1, 1 - currentSsr / sst)) : 1;
  const dof = Math.max(1, n - pCount);
  const r2Adjusted =
    n - pCount - 1 > 0
      ? Math.max(-1, Math.min(1, 1 - ((1 - r2) * (n - 1)) / (n - pCount - 1)))
      : r2;
  const rmse = Math.sqrt(currentSsr / n);
  const reducedChi2 = currentSsr / dof;

  // Monta componentes individuais + áreas analíticas exatas
  const rawComponents = peakStates.map((pk) => {
    const effEta =
      pk.profile === 'lorentzian'
        ? 1
        : pk.profile === 'gaussian'
          ? 0
          : pk.eta;
    const curve = xs.map((x) =>
      evalPeakProfile(x, pk.profile, pk.amplitude, pk.centerCm1, pk.fwhmCm1, effEta),
    );
    const area = computePeakAnalyticalArea(
      pk.profile,
      pk.amplitude,
      pk.fwhmCm1,
      effEta,
    );
    return {
      id: pk.id,
      label: pk.label,
      profile: pk.profile,
      centerCm1: pk.centerCm1,
      amplitude: pk.amplitude,
      fwhmCm1: pk.fwhmCm1,
      eta: effEta,
      area,
      areaFractionPct: 0,
      curve,
      suggestedAssignments: suggestRamanAssignments(pk.centerCm1),
    } satisfies RamanDeconvolutionComponentResult;
  });

  rawComponents.sort((a, b) => a.centerCm1 - b.centerCm1);

  const totalCompArea = rawComponents.reduce((acc, c) => acc + c.area, 0);
  const components = rawComponents.map((c) => ({
    ...c,
    areaFractionPct: totalCompArea > 1e-12 ? (c.area / totalCompArea) * 100 : 0,
  }));

  // Converte inclinação para unidade física (u.a. / cm⁻¹) em torno de xMid
  const physicalSlope =
    params.localBaseline === 'linear' ? b1 / xHalfSpan : 0;

  return {
    fitMinCm1: fitMin,
    fitMaxCm1: fitMax,
    defaultProfile: params.defaultProfile,
    localBaseline: params.localBaseline,
    baselineIntercept: b0,
    baselineSlope: physicalSlope,
    shiftCm1: xs,
    experimental: ys,
    fittedEnvelope,
    residuals,
    localBaselineCurve,
    components,
    r2,
    r2Adjusted,
    rmse,
    reducedChi2,
    iterations,
    converged: converged || r2 > 0.9999,
  };
}
