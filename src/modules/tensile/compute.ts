import {
  findLineCurveIntersection,
  linearRegression,
  savitzkyGolay,
  trapezoidalIntegral,
} from '../../core/math/index.ts';
import type {
  AnalysisWarning,
  LinearFitResult,
  SeriesData,
} from '../../core/types/index.ts';
import {
  computeCrossSectionAreaMm2,
  toMillimeters,
  toMPa,
  toNewtons,
  toStrainRatio,
  validateGaugeLengthMm,
  validatePositiveFinite,
} from '../../core/units/index.ts';
import type {
  HollomonFitResult,
  HollomonStatus,
  TensileInput,
  TensileModulusMode,
  TensileParams,
  TensileResult,
  TensileYieldMode,
} from './schema.ts';

interface EngineeringConversionResult {
  strain: number[];
  stress: number[];
  dispMm: number[] | null;
  forceKn: number[] | null;
  gaugeLengthMm: number | null;
}

function validateInputVectors(
  rawX: readonly number[],
  rawY: readonly number[],
): void {
  if (rawX.length !== rawY.length) {
    throw new Error(
      'Os vetores de entrada rawX e rawY devem ter o mesmo comprimento.',
    );
  }
  if (rawX.length < 3) {
    throw new Error(
      `São necessários pelo menos 3 pontos para análise de tração (recebidos: ${rawX.length}).`,
    );
  }
  for (let i = 0; i < rawX.length; i += 1) {
    if (!Number.isFinite(rawX[i]) || !Number.isFinite(rawY[i])) {
      throw new Error(
        `Os vetores de entrada contêm valor não finito na posição ${i}.`,
      );
    }
  }
}

function validateOptionalParams(params: TensileParams): void {
  if (
    params.machineStiffnessKnPerMm !== undefined &&
    (!Number.isFinite(params.machineStiffnessKnPerMm) ||
      params.machineStiffnessKnPerMm < 0)
  ) {
    throw new Error(
      'A rigidez da máquina (machineStiffnessKnPerMm) deve ser um número finito não negativo.',
    );
  }
  if (params.chordRange !== undefined) {
    const [e1, e2] = params.chordRange;
    if (!Number.isFinite(e1) || !Number.isFinite(e2) || e2 <= e1) {
      throw new Error(
        'O intervalo do módulo cordal (chordRange) deve conter [eps1, eps2] finitos com eps2 > eps1.',
      );
    }
  }
  if (
    params.secantStrain !== undefined &&
    (!Number.isFinite(params.secantStrain) || params.secantStrain <= 0)
  ) {
    throw new Error(
      'A deformação do módulo secante (secantStrain) deve ser finita e maior que zero.',
    );
  }
}

function convertInputToEngineering(
  input: TensileInput,
): EngineeringConversionResult {
  validateInputVectors(input.rawX, input.rawY);

  if (input.inputMode === 'force-displacement') {
    const areaMm2 = computeCrossSectionAreaMm2(input.specimen.geometry);
    const gaugeLengthMm = validateGaugeLengthMm(
      input.specimen.gaugeLength,
      input.specimen.gaugeLengthUnit,
    );

    const dispMm = input.rawX.map((disp) => toMillimeters(disp, input.xUnit));
    const forceNewtons = input.rawY.map((force) =>
      toNewtons(force, input.yUnit),
    );
    const forceKn = forceNewtons.map((f) => f / 1000);
    const strain = dispMm.map((d) => d / gaugeLengthMm);
    const stress = forceNewtons.map((f) => f / areaMm2);
    return { strain, stress, dispMm, forceKn, gaugeLengthMm };
  }

  const strain = input.rawX.map((eps) => toStrainRatio(eps, input.xUnit));
  const stress = input.rawY.map((sigma) => toMPa(sigma, input.yUnit));
  return {
    strain,
    stress,
    dispMm: null,
    forceKn: null,
    gaugeLengthMm: null,
  };
}

function findPeakStressIndex(stress: readonly number[]): number {
  let maxIdx = 0;
  let maxVal = stress[0];
  for (let i = 1; i < stress.length; i += 1) {
    if (stress[i] > maxVal) {
      maxVal = stress[i];
      maxIdx = i;
    }
  }
  return maxIdx;
}

/**
 * Interpola linearmente o valor de `y` em `targetX` percorrendo os segmentos
 * em ordem crescente de índice. Retorna `null` se a curva não cruzar `targetX`.
 */
function interpolateYAtX(
  x: readonly number[],
  y: readonly number[],
  targetX: number,
): number | null {
  for (let i = 0; i < x.length - 1; i += 1) {
    const x0 = x[i];
    const x1 = x[i + 1];
    const y0 = y[i];
    const y1 = y[i + 1];
    if (
      !Number.isFinite(x0) ||
      !Number.isFinite(x1) ||
      !Number.isFinite(y0) ||
      !Number.isFinite(y1)
    ) {
      continue;
    }
    if (x0 === targetX) {
      return y0;
    }
    if ((x0 < targetX && targetX <= x1) || (x0 > targetX && targetX >= x1)) {
      const denom = x1 - x0;
      if (denom === 0) {
        return y0;
      }
      const t = (targetX - x0) / denom;
      return y0 + t * (y1 - y0);
    }
  }
  if (x.length > 0 && x[x.length - 1] === targetX && Number.isFinite(y[y.length - 1])) {
    return y[y.length - 1];
  }
  return null;
}

function medianOf(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid];
  }
  return (sorted[mid - 1] + sorted[mid]) / 2;
}

interface HalfSlopeStats {
  e1: number;
  e2: number;
  asym: number;
  driftPercent: number;
}

function computeHalfSlopeStats(
  xs: readonly number[],
  ys: readonly number[],
  fullSlope: number,
): HalfSlopeStats {
  const n = xs.length;
  if (n < 4) {
    return { e1: fullSlope, e2: fullSlope, asym: 0, driftPercent: 0 };
  }
  const mid = Math.floor(n / 2);
  const halfSlope = (start: number, end: number): number => {
    const count = end - start;
    if (count >= 3) {
      try {
        return linearRegression(xs.slice(start, end), ys.slice(start, end))
          .slope;
      } catch {
        // Fallback para inclinação secante da metade
      }
    }
    const dx = xs[end - 1] - xs[start];
    return dx !== 0 ? (ys[end - 1] - ys[start]) / dx : fullSlope;
  };

  const e1 = halfSlope(0, mid);
  const e2 = halfSlope(mid, n);
  const asym =
    Math.abs(e2 - e1) / Math.max(Math.abs(e1), Math.abs(e2), 1e-12);
  const driftPercent = e1 !== 0 ? ((e2 - e1) / e1) * 100 : 0;
  return { e1, e2, asym, driftPercent };
}

/**
 * Estima automaticamente a janela linear mais representativa do trecho elástico,
 * varrendo sub-janelas entre ~5% e ~55% do UTS para evitar acomodação inicial
 * (*toe region*) e o início da curvatura plástica.
 */
function estimateElasticRange(
  strain: readonly number[],
  stress: readonly number[],
): [number, number] {
  const utsIdx = findPeakStressIndex(stress);
  const utsStress = stress[utsIdx];
  const searchEnd = Math.max(2, utsIdx);

  const collectContiguousBand = (
    minFraction: number,
    maxFraction: number,
  ): number[] => {
    let firstIdx = -1;
    for (let i = 0; i <= searchEnd; i += 1) {
      if (stress[i] >= utsStress * minFraction) {
        firstIdx = i;
        break;
      }
    }
    if (firstIdx === -1) {
      return [];
    }
    let stopIdx = searchEnd + 1;
    for (let j = firstIdx + 1; j <= searchEnd; j += 1) {
      if (stress[j] > utsStress * maxFraction) {
        stopIdx = j;
        break;
      }
    }
    const indices: number[] = [];
    for (let i = firstIdx; i < stopIdx; i += 1) {
      indices.push(i);
    }
    return indices;
  };

  let band = collectContiguousBand(0.05, 0.58);
  if (band.length < 4) {
    band = collectContiguousBand(0.02, 0.7);
  }
  if (band.length < 3) {
    band = collectContiguousBand(0, 0.85);
  }
  if (band.length < 3) {
    band = Array.from(
      { length: Math.min(3, strain.length) },
      (_, idx) => idx,
    );
  }

  if (band.length <= 4) {
    return [strain[band[0]], strain[band[band.length - 1]]];
  }

  const probeLen = Math.max(
    4,
    Math.min(16, Math.round(band.length * 0.22)),
  );
  const maxWindows = 120;
  const step = Math.max(1, Math.floor((band.length - probeLen) / maxWindows));

  interface WindowCandidate {
    bandStart: number;
    bandEnd: number;
    range: [number, number];
    slope: number;
    r2: number;
    asym: number;
    smoothSlope: number;
    neighborSpread: number;
  }

  const candidates: WindowCandidate[] = [];
  for (let start = 0; start <= band.length - probeLen; start += step) {
    const subX: number[] = [];
    const subY: number[] = [];
    for (let k = start; k < start + probeLen; k += 1) {
      const idx = band[k];
      subX.push(strain[idx]);
      subY.push(stress[idx]);
    }
    try {
      const fit = linearRegression(subX, subY);
      if (fit.slope > 0) {
        candidates.push({
          bandStart: start,
          bandEnd: start + probeLen - 1,
          range: fit.range,
          slope: fit.slope,
          r2: fit.r2,
          asym: computeHalfSlopeStats(subX, subY, fit.slope).asym,
          smoothSlope: fit.slope,
          neighborSpread: 0,
        });
      }
    } catch {
      // Ignora sub-janelas com variância nula em x
    }
  }

  if (candidates.length === 0) {
    return [strain[band[0]], strain[band[band.length - 1]]];
  }

  const rad = candidates.length >= 7 ? 2 : candidates.length >= 3 ? 1 : 0;
  for (let i = 0; i < candidates.length; i += 1) {
    const lo = Math.max(0, i - rad);
    const hi = Math.min(candidates.length - 1, i + rad);
    const slopes: number[] = [];
    for (let j = lo; j <= hi; j += 1) {
      slopes.push(candidates[j].slope);
    }
    const med = medianOf(slopes);
    candidates[i].smoothSlope = med;
    const minS = Math.min(...slopes);
    const maxS = Math.max(...slopes);
    candidates[i].neighborSpread = (maxS - minS) / Math.max(med, 1e-12);
  }

  const buildIndexSpanVectors = (
    startIdx: number,
    endIdx: number,
  ): { xs: number[]; ys: number[] } => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = startIdx; i <= endIdx; i += 1) {
      xs.push(strain[i]);
      ys.push(stress[i]);
    }
    return { xs, ys };
  };

  // Regime 1: Curvas ultra-lineares analíticas (1 - R² <= 1e-8)
  const ultraLinearIndices: number[] = [];
  for (let i = 0; i < candidates.length; i += 1) {
    if (1 - candidates[i].r2 <= 1e-8 && candidates[i].asym <= 0.005) {
      ultraLinearIndices.push(i);
    }
  }

  if (ultraLinearIndices.length > 0) {
    let bestIdx = ultraLinearIndices[0];
    for (let i = 1; i < ultraLinearIndices.length; i += 1) {
      const idx = ultraLinearIndices[i];
      const cur = candidates[idx];
      const best = candidates[bestIdx];
      if (
        cur.smoothSlope > best.smoothSlope * (1 + 1e-6) ||
        (Math.abs(cur.smoothSlope - best.smoothSlope) <=
          best.smoothSlope * 1e-6 &&
          (cur.r2 > best.r2 || (cur.r2 === best.r2 && cur.asym < best.asym)))
      ) {
        bestIdx = idx;
      }
    }

    const best = candidates[bestIdx];
    const refSlope = best.smoothSlope;
    const minR2Expand = Math.max(1 - 1e-8, best.r2 - 1e-9);
    let leftPt = band[best.bandStart];
    let rightPt = band[best.bandEnd];
    const minBandPt = band[0];
    const maxBandPt = band[band.length - 1];

    const canExpandUltra = (a: number, b: number): boolean => {
      const { xs, ys } = buildIndexSpanVectors(a, b);
      try {
        const merged = linearRegression(xs, ys);
        const mergedAsym = computeHalfSlopeStats(xs, ys, merged.slope).asym;
        return (
          merged.r2 >= minR2Expand &&
          mergedAsym <= 0.005 &&
          Math.abs(merged.slope - refSlope) / refSlope <= 0.002
        );
      } catch {
        return false;
      }
    };

    while (rightPt < maxBandPt && canExpandUltra(leftPt, rightPt + 1)) {
      rightPt += 1;
    }
    while (leftPt > minBandPt && canExpandUltra(leftPt - 1, rightPt)) {
      leftPt -= 1;
    }

    return [strain[leftPt], strain[rightPt]];
  }

  // Regime 2: Curvas com ruído, toe region longa ou comportamento polimérico
  let poolIndices = candidates
    .map((_, idx) => idx)
    .filter((idx) => candidates[idx].r2 >= 0.995);
  if (poolIndices.length === 0) {
    poolIndices = candidates
      .map((_, idx) => idx)
      .filter((idx) => candidates[idx].r2 >= 0.98);
  }
  if (poolIndices.length === 0) {
    poolIndices = candidates
      .map((_, idx) => idx)
      .filter((idx) => candidates[idx].r2 >= 0.95);
  }
  if (poolIndices.length === 0) {
    poolIndices = candidates.map((_, idx) => idx);
  }

  const stablePool = poolIndices.filter((idx) => candidates[idx].asym <= 0.25);
  const slopeRefPool = stablePool.length > 0 ? stablePool : poolIndices;
  let maxSmoothSlope = 0;
  for (const idx of slopeRefPool) {
    if (candidates[idx].smoothSlope > maxSmoothSlope) {
      maxSmoothSlope = candidates[idx].smoothSlope;
    }
  }
  maxSmoothSlope = Math.max(maxSmoothSlope, 1e-12);

  let bestIdx = poolIndices[0];
  let bestScore = -Infinity;
  for (const idx of poolIndices) {
    const c = candidates[idx];
    const slopeTerm = Math.min(1.05, c.smoothSlope / maxSmoothSlope);
    const linearityTerm = 1 / (0.002 + Math.max(0, 1 - c.r2));
    const curvaturePenalty =
      probeLen >= 8
        ? 1 + 4.0 * c.asym + 18.0 * c.asym * c.asym
        : 1 + 2.5 * c.asym;
    const penalty = curvaturePenalty * (1 + 2.0 * c.neighborSpread);
    const score = (slopeTerm * linearityTerm) / penalty;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = idx;
    }
  }

  const best = candidates[bestIdx];
  const refSlope = best.smoothSlope;
  let leftPt = band[best.bandStart];
  let rightPt = band[best.bandEnd];
  const minPt = Math.max(0, band[0] - 1);
  const maxPt = Math.min(utsIdx, band[band.length - 1]);

  const canExpandNoisy = (
    a: number,
    b: number,
    edgeA: number,
    edgeB: number,
  ): boolean => {
    try {
      if (edgeB - edgeA + 1 >= 3) {
        const edge = buildIndexSpanVectors(edgeA, edgeB);
        const edgeFit = linearRegression(edge.xs, edge.ys);
        if (Math.abs(edgeFit.slope - refSlope) / refSlope > 0.1) {
          return false;
        }
      }
      const { xs, ys } = buildIndexSpanVectors(a, b);
      const merged = linearRegression(xs, ys);
      const mergedAsym = computeHalfSlopeStats(xs, ys, merged.slope).asym;
      return (
        merged.r2 >= Math.max(0.96, best.r2 - 0.015) &&
        mergedAsym <= 0.12 &&
        Math.abs(merged.slope - refSlope) / refSlope <= 0.08
      );
    } catch {
      return false;
    }
  };

  while (
    rightPt < maxPt &&
    canExpandNoisy(
      leftPt,
      rightPt + 1,
      Math.max(leftPt, rightPt + 1 - probeLen + 1),
      rightPt + 1,
    )
  ) {
    rightPt += 1;
  }
  while (
    leftPt > minPt &&
    canExpandNoisy(
      leftPt - 1,
      rightPt,
      leftPt - 1,
      Math.min(rightPt, leftPt - 1 + probeLen - 1),
    )
  ) {
    leftPt -= 1;
  }

  // Aparar pontos residuais nas bordas (ex.: cauda da toe region) caso reduzam deriva de curvatura
  const expandedLen = rightPt - leftPt + 1;
  const maxTrim = Math.floor(expandedLen * 0.2);
  let trimmed = 0;
  while (trimmed < maxTrim && rightPt - leftPt + 1 > 10) {
    try {
      const curSpan = buildIndexSpanVectors(leftPt, rightPt);
      const curFit = linearRegression(curSpan.xs, curSpan.ys);
      const curStats = computeHalfSlopeStats(
        curSpan.xs,
        curSpan.ys,
        curFit.slope,
      );
      if (curStats.asym <= 0.03) {
        break;
      }
      const evalTrim = (nL: number, nR: number) => {
        try {
          const s = buildIndexSpanVectors(nL, nR);
          const f = linearRegression(s.xs, s.ys);
          const st = computeHalfSlopeStats(s.xs, s.ys, f.slope);
          return { nL, nR, asym: st.asym, r2: f.r2 };
        } catch {
          return null;
        }
      };
      const leftOpt = evalTrim(leftPt + 1, rightPt);
      const rightOpt = evalTrim(leftPt, rightPt - 1);
      const opts = [leftOpt, rightOpt].filter(
        (
          opt,
        ): opt is { nL: number; nR: number; asym: number; r2: number } =>
          opt !== null &&
          opt.asym < curStats.asym - 0.004 &&
          opt.r2 >= curFit.r2 - 0.002,
      );
      if (opts.length === 0) {
        break;
      }
      opts.sort((a, b) => a.asym - b.asym);
      leftPt = opts[0].nL;
      rightPt = opts[0].nR;
      trimmed += 1;
    } catch {
      break;
    }
  }

  return [strain[leftPt], strain[rightPt]];
}

/**
 * Calcula a área sob a curva processada considerando apenas o domínio $\varepsilon \ge 0$,
 * interpolando o valor de tensão em $\varepsilon = 0$ caso haja pontos negativos após correção de *toe*.
 */
function computeToughnessFromZeroStrain(
  strain: readonly number[],
  stress: readonly number[],
): number {
  const tx: number[] = [];
  const ty: number[] = [];

  for (let i = 0; i < strain.length; i += 1) {
    const x = strain[i];
    const y = stress[i];
    if (x < 0) {
      continue;
    }
    if (tx.length === 0 && i > 0 && strain[i - 1] < 0) {
      const xPrev = strain[i - 1];
      const yPrev = stress[i - 1];
      const t = (0 - xPrev) / (x - xPrev);
      tx.push(0);
      ty.push(yPrev + t * (y - yPrev));
    }
    tx.push(x);
    ty.push(y);
  }

  return trapezoidalIntegral(tx, ty);
}

/**
 * Detecta escorregamento de garra (*grip slip*) durante a subida elástica
 * antes do escoamento/UTS: queda brusca relativa (> 5%) e absoluta significativa
 * frente à escala do ensaio e ao ruído local, seguida de retomada positiva acima do pico.
 */
function detectGripSlip(
  strain: readonly number[],
  stress: readonly number[],
  stopIdx: number,
  utsIdx: number,
  utsMPa: number,
  localNoiseSigma = 0,
): { strain: number; dropPercent: number } | null {
  if (utsMPa <= 0 || stopIdx < 2) {
    return null;
  }
  const minAbsoluteDrop = Math.max(0.02 * utsMPa, 4 * localNoiseSigma);
  let peakStress = stress[0];
  let i = 1;
  while (i <= stopIdx) {
    const s = stress[i];
    if (s >= peakStress) {
      peakStress = s;
      i += 1;
      continue;
    }

    if (peakStress >= 0.08 * utsMPa && s < peakStress * 0.95) {
      let troughIdx = i;
      let troughStress = s;
      let recovered = false;
      for (let j = i + 1; j <= utsIdx; j += 1) {
        if (stress[j] < troughStress) {
          troughStress = stress[j];
          troughIdx = j;
        }
        if (stress[j] > peakStress) {
          recovered = true;
          break;
        }
      }
      const dropMpa = peakStress - troughStress;
      if (recovered && dropMpa / peakStress > 0.05 && dropMpa >= minAbsoluteDrop) {
        const dropPercent = (dropMpa / peakStress) * 100;
        return { strain: strain[troughIdx], dropPercent };
      }
    }
    i += 1;
  }
  return null;
}

/**
 * Detecta o primeiro máximo local real (derivada suavizada cruzando de positivo
 * para negativo) após a região elástica para polímeros dúcteis (ASTM D638 / ISO 527).
 */
function detectZeroSlopeYield(
  strain: readonly number[],
  stress: readonly number[],
  elasticEndStrain: number,
  utsMPa: number,
): { strain: number; stress: number; index: number } | null {
  const n = strain.length;
  if (n < 5) {
    return null;
  }

  let sgWin = Math.round(n * 0.03);
  if (sgWin % 2 === 0) sgWin += 1;
  sgWin = Math.max(5, Math.min(11, sgWin));
  if (sgWin > n) {
    sgWin = n % 2 === 1 ? n : n - 1;
  }
  const ySmooth =
    sgWin >= 5 ? savitzkyGolay(stress, sgWin, 2) : [...stress];

  const deriv = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i += 1) {
    const dx = strain[i + 1] - strain[i - 1];
    deriv[i] = dx !== 0 ? (ySmooth[i + 1] - ySmooth[i - 1]) / dx : 0;
  }

  let startIdx = 1;
  for (let i = 1; i < n - 2; i += 1) {
    if (strain[i] >= elasticEndStrain) {
      startIdx = i;
      break;
    }
  }

  for (let k = startIdx; k < n - 2; k += 1) {
    const d0 = deriv[k];
    const d1 = deriv[k + 1];
    if (!(d0 > 0 && d1 <= 0)) {
      continue;
    }

    // Confirma queda sustentada após o cruzamento (evita micro-ruído residual)
    let hasNegativeAfter = d1 < 0;
    if (!hasNegativeAfter && k + 2 < n - 1 && deriv[k + 2] < 0) {
      hasNegativeAfter = true;
    }
    if (!hasNegativeAfter) {
      continue;
    }

    const peakSmooth = Math.max(ySmooth[k], ySmooth[k + 1]);
    if (peakSmooth < 0.25 * utsMPa) {
      continue;
    }

    let minAfter = peakSmooth;
    let belowCount = 0;
    for (let j = k + 2; j < n; j += 1) {
      if (ySmooth[j] > peakSmooth) {
        break;
      }
      if (ySmooth[j] < minAfter) {
        minAfter = ySmooth[j];
      }
      belowCount += 1;
    }

    const minDrop = Math.max(0.005 * peakSmooth, 0.01 * utsMPa);
    if (belowCount < 2 || peakSmooth - minAfter < minDrop) {
      continue;
    }

    const denom = d0 - d1;
    const t = denom !== 0 ? d0 / denom : 0;
    const zeroStrain = strain[k] + t * (strain[k + 1] - strain[k]);
    const interpStress = interpolateYAtX(strain, stress, zeroStrain);

    let localBestIdx = k;
    for (
      let idx = Math.max(0, k - 2);
      idx <= Math.min(n - 1, k + 2);
      idx += 1
    ) {
      if (stress[idx] > stress[localBestIdx]) {
        localBestIdx = idx;
      }
    }

    const yieldStress =
      interpStress !== null && interpStress >= stress[localBestIdx] * 0.995
        ? interpStress
        : stress[localBestIdx];
    const yieldStrain =
      interpStress !== null && interpStress >= stress[localBestIdx] * 0.995
        ? zeroStrain
        : strain[localBestIdx];

    return {
      strain: yieldStrain,
      stress: yieldStress,
      index: localBestIdx,
    };
  }

  return null;
}

/**
 * Detecta escoamento descontínuo (bandas de Lüders) em aços baixo carbono:
 * limite superior ($R_{eH}$) e limite inferior ($R_{eL}$).
 */
function detectLudersYield(
  strain: readonly number[],
  stress: readonly number[],
  elasticEndStrain: number,
  utsIdx: number,
  utsMPa: number,
): {
  upperYieldMpa: number;
  lowerYieldMpa: number;
  lowerYieldStrain: number;
  upperIndex: number;
  ludersEndStrain: number;
  recoveredAboveUpper: boolean;
} | null {
  const n = stress.length;
  if (n < 5) {
    return null;
  }

  let startIdx = 1;
  for (let i = 1; i < n - 2; i += 1) {
    if (strain[i] >= elasticEndStrain) {
      startIdx = i;
      break;
    }
  }

  for (let i = startIdx; i < n - 2; i += 1) {
    if (!(stress[i] >= stress[i - 1] && stress[i] > stress[i + 1])) {
      continue;
    }

    const candidateUpper = stress[i];
    if (candidateUpper < 0.15 * utsMPa) {
      continue;
    }

    let minAfter = candidateUpper;
    let minIdx = i + 1;
    let plateauEndIdx = i + 1;
    let belowCount = 0;
    let recoveredAboveUpper = false;

    for (let j = i + 1; j <= utsIdx; j += 1) {
      if (stress[j] >= candidateUpper) {
        plateauEndIdx = j;
        recoveredAboveUpper = true;
        break;
      }
      belowCount += 1;
      plateauEndIdx = j;
      if (stress[j] < minAfter) {
        minAfter = stress[j];
        minIdx = j;
      }
    }

    const requiredDrop = Math.max(0.02 * candidateUpper, 0.015 * utsMPa);
    if (belowCount >= 2 && candidateUpper - minAfter >= requiredDrop) {
      return {
        upperYieldMpa: candidateUpper,
        lowerYieldMpa: minAfter,
        lowerYieldStrain: strain[minIdx],
        upperIndex: i,
        ludersEndStrain: strain[plateauEndIdx],
        recoveredAboveUpper,
      };
    }
  }

  return null;
}

/**
 * Executa a análise completa de um Ensaio de Tração uniaxial a partir de
 * dados brutos e parâmetros de processamento.
 */
export function computeTensile(
  input: TensileInput,
  params: TensileParams,
): TensileResult {
  validatePositiveFinite(
    params.yieldOffset,
    'Offset para tensão de escoamento',
  );
  if (
    !Number.isFinite(params.postFractureDropPercent) ||
    params.postFractureDropPercent <= 0 ||
    params.postFractureDropPercent > 100
  ) {
    throw new Error(
      'O percentual de queda para recorte pós-fratura deve estar entre 0 e 100%.',
    );
  }
  validateOptionalParams(params);

  const modulusMode: TensileModulusMode = params.modulusMode ?? 'linear';
  const yieldMode: TensileYieldMode = params.yieldMode ?? 'offset';

  const warnings: AnalysisWarning[] = [];
  const converted = convertInputToEngineering(input);
  const { strain: rawStrain, stress: rawStress } = converted;

  // Validação de monotonicidade da deformação sem reordenar os dados originais
  let nonMonotonicCount = 0;
  let duplicateStrainCount = 0;
  for (let i = 1; i < rawStrain.length; i += 1) {
    if (rawStrain[i] < rawStrain[i - 1]) {
      nonMonotonicCount += 1;
    } else if (rawStrain[i] === rawStrain[i - 1]) {
      duplicateStrainCount += 1;
    }
  }
  if (nonMonotonicCount > 0) {
    warnings.push({
      level: 'warning',
      code: 'STRAIN_NON_MONOTONIC',
      message: `Detectada(s) ${nonMonotonicCount} regressão(ões) de deformação fora de ordem na curva original; a ordem sequencial dos dados foi preservada sem reordenação silenciosa.`,
    });
  }
  if (duplicateStrainCount > 0) {
    warnings.push({
      level: 'info',
      code: 'STRAIN_DUPLICATES_DETECTED',
      message: `Detectado(s) ${duplicateStrainCount} ponto(s) consecutivo(s) com deformação duplicada na curva de entrada.`,
    });
  }

  const rawSeries: SeriesData = {
    name: input.sampleName ? `${input.sampleName} (Bruta)` : 'Curva Bruta',
    x: [...rawStrain],
    y: [...rawStress],
    xLabel: 'Deformação de Engenharia',
    yLabel: 'Tensão de Engenharia',
    xUnit: 'mm/mm',
    yUnit: 'MPa',
  };

  let workingStrain = [...rawStrain];
  let workingStress = [...rawStress];
  let workingForceKn = converted.forceKn ? [...converted.forceKn] : null;

  // Artefato 1: Pré-carga / célula sem tarar
  const initialStress = rawStress[0];
  const rawUtsIdx = findPeakStressIndex(rawStress);
  const rawUtsStress = rawStress[rawUtsIdx];
  const hasSignificantInitialOffset =
    initialStress < 0 ||
    (rawUtsStress > 0 && Math.abs(initialStress) > 0.02 * rawUtsStress);

  if (hasSignificantInitialOffset) {
    warnings.push({
      level: 'warning',
      code: 'INITIAL_LOAD_OFFSET',
      message: `Tensão inicial fora de zero detectada (σ₀ = ${initialStress.toFixed(2)} MPa). Verifique a tara da célula de carga ou habilite o zeramento inicial.`,
    });
  }

  if (params.zeroInitialLoad === true) {
    workingStress = workingStress.map((s) => s - initialStress);
    if (workingForceKn !== null) {
      const f0 = workingForceKn[0];
      workingForceKn = workingForceKn.map((f) => f - f0);
    }
  }

  // Artefato 2: Rigidez da máquina (compliância) no modo força × deslocamento
  if (
    input.inputMode === 'force-displacement' &&
    params.machineStiffnessKnPerMm !== undefined &&
    params.machineStiffnessKnPerMm > 0 &&
    converted.dispMm !== null &&
    workingForceKn !== null &&
    converted.gaugeLengthMm !== null
  ) {
    const kMaq = params.machineStiffnessKnPerMm;
    const l0 = converted.gaugeLengthMm;
    workingStrain = converted.dispMm.map(
      (disp, idx) => (disp - workingForceKn![idx] / kMaq) / l0,
    );
    warnings.push({
      level: 'info',
      code: 'MACHINE_COMPLIANCE_APPLIED',
      message: `Compensação de rigidez da máquina aplicada (K_máq = ${kMaq.toFixed(2)} kN/mm).`,
    });
  }

  let processedStrain = workingStrain;
  let processedStress = workingStress;
  let effectiveSgWindow: number | null = null;
  if (params.smoothing.enabled) {
    const nPts = workingStress.length;
    if (nPts < 5) {
      warnings.push({
        level: 'info',
        code: 'SG_SMOOTHING_SKIPPED_SHORT_SERIES',
        message: `Série muito curta (${nPts} pontos) para aplicar o filtro Savitzky-Golay (mínimo: 5 pontos); suavização ignorada.`,
      });
    } else {
      const maxOddWindow = nPts % 2 === 1 ? nPts : nPts - 1;
      const requestedPoly = Math.max(1, Math.round(params.smoothing.polyOrder));
      const effectivePoly = Math.min(requestedPoly, Math.max(1, maxOddWindow - 2));
      let minWindow = effectivePoly + 2;
      if (minWindow % 2 === 0) minWindow += 1;
      let requestedWindow = Math.round(params.smoothing.windowSize);
      if (requestedWindow % 2 === 0) requestedWindow -= 1;
      const effectiveWindow = Math.min(
        maxOddWindow,
        Math.max(minWindow, requestedWindow),
      );
      effectiveSgWindow = effectiveWindow;
      processedStress = savitzkyGolay(
        workingStress,
        effectiveWindow,
        effectivePoly,
      );
      if (effectiveWindow !== params.smoothing.windowSize) {
        warnings.push({
          level: 'info',
          code: 'SG_WINDOW_ADJUSTED',
          message: `A janela do filtro Savitzky-Golay foi ajustada de ${params.smoothing.windowSize} para ${effectiveWindow} pontos para se adequar ao tamanho da série (${nPts} pontos).`,
        });
      }
    }
  }

  let selectedRange: [number, number];
  if (params.elasticRange !== null) {
    selectedRange = params.elasticRange;
  } else {
    selectedRange = estimateElasticRange(processedStrain, processedStress);
    warnings.push({
      level: 'info',
      code: 'ELASTIC_RANGE_AUTO_ESTIMATED',
      message: `Intervalo elástico estimado automaticamente entre ${selectedRange[0].toFixed(6)} e ${selectedRange[1].toFixed(6)} mm/mm; recomenda-se conferência pelo pesquisador.`,
    });
  }

  let elasticFit: LinearFitResult = linearRegression(
    processedStrain,
    processedStress,
    selectedRange,
  );

  if (elasticFit.slope <= 0) {
    throw new Error(
      'A inclinação ajustada no intervalo elástico não é positiva; revise o intervalo selecionado.',
    );
  }

  let toeShiftStrain = 0;
  if (params.toeCorrection) {
    toeShiftStrain = -elasticFit.intercept / elasticFit.slope;
    processedStrain = processedStrain.map((eps) => eps - toeShiftStrain);
    elasticFit = linearRegression(processedStrain, processedStress, [
      elasticFit.range[0] - toeShiftStrain,
      elasticFit.range[1] - toeShiftStrain,
    ]);
    warnings.push({
      level: 'info',
      code: 'TOE_CORRECTION_APPLIED',
      message: `Correção de região de acomodação (toe region) aplicada com deslocamento de deformação ε₀ = ${toeShiftStrain.toFixed(6)} mm/mm.`,
    });
  }

  if (effectiveSgWindow !== null) {
    const sgWindow = effectiveSgWindow;
    const elasticPointCount = elasticFit.pointCount;
    if (
      sgWindow >= elasticPointCount ||
      (sgWindow > 7 && sgWindow > elasticPointCount * 0.6)
    ) {
      warnings.push({
        level: 'warning',
        code: 'SG_WINDOW_TOO_WIDE_FOR_ELASTIC_RANGE',
        message: `A janela do filtro Savitzky-Golay (${sgWindow} pontos) é larga para o trecho elástico (${elasticPointCount} pontos) e pode distorcer o módulo E perto do escoamento. Considere reduzir para 5 ou 7 pontos.`,
      });
    }
  }

  // Diagnóstico de curvatura / estabilidade de inclinação na janela elástica final
  const winX: number[] = [];
  const winY: number[] = [];
  for (let i = 0; i < processedStrain.length; i += 1) {
    const x = processedStrain[i];
    if (x >= elasticFit.range[0] && x <= elasticFit.range[1]) {
      winX.push(x);
      winY.push(processedStress[i]);
    }
  }
  if (winX.length >= 8) {
    const { e1, e2, driftPercent } = computeHalfSlopeStats(
      winX,
      winY,
      elasticFit.slope,
    );
    if (Math.abs(driftPercent) > 6) {
      warnings.push({
        level: 'warning',
        code: 'ELASTIC_WINDOW_CURVATURE',
        message: `Variação de inclinação de ${driftPercent >= 0 ? '+' : ''}${driftPercent.toFixed(1).replace('.', ',')}% entre as metades da janela elástica (E₁ = ${(e1 / 1000).toFixed(2)} GPa, E₂ = ${(e2 / 1000).toFixed(2)} GPa). Revise o intervalo elástico ou considere utilizar módulo cordal/secante.`,
      });
    }
  }

  const utsIdx = findPeakStressIndex(processedStress);
  const utsMPa = processedStress[utsIdx];

  // Recorte automático da cauda pós-fratura (evita cortar cold drawing de termoplásticos)
  let trimmedPostFracturePoints = 0;
  if (params.trimPostFracture) {
    const threshold = utsMPa * (1 - params.postFractureDropPercent / 100);
    const coldDrawingFloor = utsMPa * 0.15;

    for (let i = utsIdx + 1; i < processedStress.length; i += 1) {
      if (processedStress[i] < threshold) {
        let isColdDrawing = false;
        let resumeIdx = i;
        if (processedStress[i] >= coldDrawingFloor) {
          let sustainedCount = 0;
          let lastSustained = i;
          let recoveredAboveThreshold = false;
          for (let j = i; j < processedStress.length; j += 1) {
            if (processedStress[j] >= threshold) {
              recoveredAboveThreshold = true;
            }
            if (processedStress[j] >= coldDrawingFloor) {
              sustainedCount += 1;
              lastSustained = j;
            } else {
              break;
            }
          }
          const sustainedSpan =
            processedStrain[lastSustained] - processedStrain[i];
          if (
            (sustainedCount >= 3 && sustainedSpan >= 0.03) ||
            recoveredAboveThreshold
          ) {
            isColdDrawing = true;
            resumeIdx = lastSustained;
          }
        }

        if (isColdDrawing) {
          i = resumeIdx;
          continue;
        }

        trimmedPostFracturePoints = processedStress.length - i;
        processedStrain = processedStrain.slice(0, i);
        processedStress = processedStress.slice(0, i);
        warnings.push({
          level: 'info',
          code: 'POST_FRACTURE_TRIMMED',
          message: `Recorte pós-fratura aplicado: ${trimmedPostFracturePoints} pontos descartados após queda de tensão superior a ${params.postFractureDropPercent.toFixed(1).replace('.', ',')}% em relação ao UTS.`,
        });
        break;
      }
    }
  }

  const processedSeries: SeriesData = {
    name: input.sampleName ?? 'Curva Processada',
    x: processedStrain,
    y: processedStress,
    xLabel: 'Deformação de Engenharia',
    yLabel: 'Tensão de Engenharia',
    xUnit: 'mm/mm',
    yUnit: 'MPa',
  };

  // Determinação do módulo elástico segundo modulusMode
  let youngsModulusMPa = elasticFit.slope;
  let youngsModulusStdErrorGPa: number | null =
    elasticFit.slopeStandardError / 1000;
  let modulusLine = {
    x1: elasticFit.range[0],
    y1: elasticFit.slope * elasticFit.range[0] + elasticFit.intercept,
    x2: elasticFit.range[1],
    y2: elasticFit.slope * elasticFit.range[1] + elasticFit.intercept,
  };

  if (modulusMode === 'chord') {
    const [e1, e2] = params.chordRange ?? [0.0005, 0.0025];
    const s1 = interpolateYAtX(processedStrain, processedStress, e1);
    const s2 = interpolateYAtX(processedStrain, processedStress, e2);
    if (s1 !== null && s2 !== null && s2 > s1) {
      youngsModulusMPa = (s2 - s1) / (e2 - e1);
      youngsModulusStdErrorGPa = null;
      modulusLine = { x1: e1, y1: s1, x2: e2, y2: s2 };
    } else {
      warnings.push({
        level: 'warning',
        code: 'MODULUS_RANGE_OUT_OF_BOUNDS',
        message: `A curva não cobre a faixa de deformação [${e1.toFixed(4)}, ${e2.toFixed(4)}] mm/mm solicitada para o módulo cordal; mantendo inclinação do ajuste linear.`,
      });
    }
  } else if (modulusMode === 'secant') {
    const es = params.secantStrain ?? 0.01;
    const sS = interpolateYAtX(processedStrain, processedStress, es);
    if (sS !== null && sS > 0) {
      youngsModulusMPa = sS / es;
      youngsModulusStdErrorGPa = null;
      modulusLine = { x1: 0, y1: 0, x2: es, y2: sS };
    } else {
      warnings.push({
        level: 'warning',
        code: 'MODULUS_RANGE_OUT_OF_BOUNDS',
        message: `A curva não atinge a deformação de ${(es * 100).toFixed(2)}% solicitada para o módulo secante; mantendo inclinação do ajuste linear.`,
      });
    }
  }

  const youngsModulusGPa = youngsModulusMPa / 1000;
  const uniformStrain = processedStrain[utsIdx];

  const lastIdx = processedStrain.length - 1;
  const fractureStrain = processedStrain[lastIdx];
  const fractureStressMPa = processedStress[lastIdx];

  // Diferencia ruptura confirmada pós-UTS de último ponto sem queda brusca
  let hasSuddenDropPostUts = false;
  if (utsMPa > 0 && utsIdx < lastIdx) {
    if ((utsMPa - fractureStressMPa) / utsMPa >= 0.25) {
      hasSuddenDropPostUts = true;
    } else {
      for (let i = utsIdx + 1; i <= lastIdx; i += 1) {
        if ((processedStress[i - 1] - processedStress[i]) / utsMPa >= 0.25) {
          hasSuddenDropPostUts = true;
          break;
        }
      }
    }
  }
  const fractureConfirmed = trimmedPostFracturePoints > 0 || hasSuddenDropPostUts;
  if (!fractureConfirmed) {
    warnings.push({
      level: 'info',
      code: 'FRACTURE_NOT_CONFIRMED',
      message:
        'A curva termina sem queda brusca de tensão pós-UTS (≥ 25%); o último ponto registrado não confirma ruptura do corpo de prova.',
    });
  }

  // Reta auxiliar de escoamento (mantida sempre válida para plotagem)
  const offsetSlope = youngsModulusMPa;
  const offsetIntercept =
    (modulusMode === 'linear' ? elasticFit.intercept : 0) -
    offsetSlope * params.yieldOffset;

  let yieldStrengthMPa: number | null = null;
  let yieldStrain: number | null = null;
  let upperYieldMpa: number | null = null;
  let upperYieldStrain: number | null = null;
  let lowerYieldMpa: number | null = null;
  let ludersEndStrain: number | null = null;
  let gripSlipStopIdx = utsIdx;
  let offsetIntersectionX: number | null = null;

  if (yieldMode === 'offset') {
    const intersection = findLineCurveIntersection(
      processedStrain,
      processedStress,
      offsetSlope,
      offsetIntercept,
      elasticFit.range[0],
    );
    if (intersection !== null) {
      yieldStrain = intersection.x;
      yieldStrengthMPa = intersection.y;
      offsetIntersectionX = intersection.x;
      gripSlipStopIdx = Math.min(utsIdx, intersection.segmentIndex);
    } else {
      warnings.push({
        level: 'warning',
        code: 'YIELD_OFFSET_NOT_FOUND',
        message: `A curva não interceptou a reta auxiliar de escoamento (offset = ${(params.yieldOffset * 100).toFixed(2)}%); comportamento compatível com fratura frágil ou ensaio interrompido.`,
      });
    }

    const proactiveLuders = detectLudersYield(
      processedStrain,
      processedStress,
      elasticFit.range[1],
      utsIdx,
      utsMPa,
    );
    if (proactiveLuders !== null) {
      gripSlipStopIdx = Math.min(
        gripSlipStopIdx,
        Math.max(0, proactiveLuders.upperIndex - 1),
      );
      if (proactiveLuders.recoveredAboveUpper) {
        warnings.push({
          level: 'info',
          code: 'LUDERS_PLATEAU_SUSPECTED',
          message: `Detectado possível patamar de escoamento descontínuo (Lüders: R_eH ≈ ${proactiveLuders.upperYieldMpa.toFixed(1)} MPa, R_eL ≈ ${proactiveLuders.lowerYieldMpa.toFixed(1)} MPa). Recomenda-se alterar o critério de escoamento para "Superior / Inferior (Lüders)" para evitar distorção no ajuste de Hollomon.`,
        });
      }
    }
  } else if (yieldMode === 'zero_slope') {
    const detected = detectZeroSlopeYield(
      processedStrain,
      processedStress,
      elasticFit.range[1],
      utsMPa,
    );
    if (detected !== null) {
      yieldStrain = detected.strain;
      yieldStrengthMPa = detected.stress;
      gripSlipStopIdx = Math.max(0, Math.min(utsIdx, detected.index - 1));
    } else {
      warnings.push({
        level: 'warning',
        code: 'YIELD_ZERO_SLOPE_NOT_FOUND',
        message:
          'Não foi identificado máximo local real pós-elástico com derivada nula (dσ/dε = 0) para o escoamento.',
      });
    }
  } else if (yieldMode === 'luders') {
    const detected = detectLudersYield(
      processedStrain,
      processedStress,
      elasticFit.range[1],
      utsIdx,
      utsMPa,
    );
    if (detected !== null) {
      upperYieldMpa = detected.upperYieldMpa;
      upperYieldStrain = processedStrain[detected.upperIndex];
      lowerYieldMpa = detected.lowerYieldMpa;
      // Referência principal documentada: limite de escoamento inferior R_eL (ISO 6892-1)
      yieldStrengthMPa = detected.lowerYieldMpa;
      yieldStrain = detected.lowerYieldStrain;
      ludersEndStrain = detected.ludersEndStrain;
      gripSlipStopIdx = Math.max(0, Math.min(utsIdx, detected.upperIndex - 1));
    } else {
      warnings.push({
        level: 'warning',
        code: 'YIELD_LUDERS_NOT_FOUND',
        message:
          'Não foi identificado patamar descontínuo de Lüders (picos R_eH e R_eL) após o trecho elástico.',
      });
    }
  }

  // Artefato 3: Escorregamento de garra (grip slip) na subida elástica
  const gripSlip = detectGripSlip(
    processedStrain,
    processedStress,
    gripSlipStopIdx,
    utsIdx,
    utsMPa,
    elasticFit.rmse,
  );
  if (gripSlip !== null) {
    warnings.push({
      level: 'warning',
      code: 'GRIP_SLIP_DETECTED',
      message: `Possível escorregamento de garra detectado durante a subida elástica em torno de ε ≈ ${gripSlip.strain.toFixed(5)} mm/mm (${(gripSlip.strain * 100).toFixed(2)}%), com queda abrupta de ${gripSlip.dropPercent.toFixed(1)}%.`,
    });
  }

  const startX = -offsetIntercept / offsetSlope;
  const maxStrainInCurve = processedStrain[lastIdx];
  const fallbackEndX = Math.max(
    startX,
    Math.min(maxStrainInCurve, (utsMPa - offsetIntercept) / offsetSlope),
  );
  const endX = offsetIntersectionX !== null ? offsetIntersectionX : fallbackEndX;

  const toughnessMJm3 = computeToughnessFromZeroStrain(
    processedStrain,
    processedStress,
  );

  // Módulo de Resiliência (U_r = sigma_y^2 / (2E))
  const resilienceMJm3 =
    yieldStrengthMPa !== null && youngsModulusMPa > 0
      ? (yieldStrengthMPa * yieldStrengthMPa) / (2 * youngsModulusMPa)
      : null;

  // Tensões de referência para elastômeros (ASTM D412)
  const maxPositiveStrain = Math.max(...processedStrain);
  const modulus100Mpa =
    maxPositiveStrain >= 1.0
      ? interpolateYAtX(processedStrain, processedStress, 1.0)
      : null;
  const modulus200Mpa =
    maxPositiveStrain >= 2.0
      ? interpolateYAtX(processedStrain, processedStress, 2.0)
      : null;
  const modulus300Mpa =
    maxPositiveStrain >= 3.0
      ? interpolateYAtX(processedStrain, processedStress, 3.0)
      : null;

  // Curva Tensão–Deformação Verdadeira até o início da estricção (UTS)
  const trueStrain: number[] = [];
  const trueStress: number[] = [];
  for (let i = 0; i <= utsIdx; i += 1) {
    const eps = processedStrain[i];
    const sigma = processedStress[i];
    if (eps >= 0 && 1 + eps > 0) {
      trueStrain.push(Math.log(1 + eps));
      trueStress.push(sigma * (1 + eps));
    }
  }

  const trueSeries: SeriesData = {
    name: input.sampleName
      ? `${input.sampleName} (Verdadeira)`
      : 'Curva Verdadeira',
    x: trueStrain,
    y: trueStress,
    xLabel: 'Deformação Verdadeira',
    yLabel: 'Tensão Verdadeira',
    xUnit: 'mm/mm',
    yUnit: 'MPa',
  };

  const trueUtsMPa =
    trueStress.length > 0 ? trueStress[trueStress.length - 1] : 0;
  const trueUniformStrain =
    trueStrain.length > 0 ? trueStrain[trueStrain.length - 1] : 0;

  if (utsIdx < processedStrain.length - 1) {
    warnings.push({
      level: 'info',
      code: 'TRUE_CURVE_TRUNCATED_AT_UTS',
      message:
        'A curva tensão–deformação verdadeira foi encerrada no início da estricção (σ_UTS), ponto a partir do qual a hipótese de volume constante e seção transversal uniforme deixa de ser válida.',
    });
  }

  // Ajuste de Encruamento de Hollomon com trava física (sigma_v = K * eps_v^n, ASTM E646)
  let hollomonFit: HollomonFitResult | null = null;
  let hollomonStatus: HollomonStatus = {
    applicable: false,
    reason: 'Ajuste de Hollomon não avaliado.',
  };
  let hollomonBounds: [number, number] | null = null;

  const markHollomonNotApplicable = (reason: string): void => {
    hollomonFit = null;
    hollomonStatus = { applicable: false, reason };
    warnings.push({
      level: 'info',
      code: 'HOLLOMON_NOT_APPLICABLE',
      message: reason,
    });
  };

  if (params.hollomonRange !== null) {
    const [r0, r1] = params.hollomonRange;
    if (!Number.isFinite(r0) || !Number.isFinite(r1)) {
      throw new Error(
        'O intervalo manual de Hollomon deve conter limites numéricos finitos.',
      );
    }
    hollomonBounds = [Math.min(r0, r1), Math.max(r0, r1)];
  } else if (yieldStrain === null) {
    warnings.push({
      level: 'info',
      code: 'HOLLOMON_UNAVAILABLE_BRITTLE',
      message:
        'O modelo de encruamento de Hollomon requer uma região plástica uniforme definida após o escoamento; ajuste indisponível para comportamento frágil.',
    });
    markHollomonNotApplicable(
      'Ausência de escoamento plástico definido (comportamento frágil ou ensaio interrompido).',
    );
  } else {
    const startEngStrain =
      yieldMode === 'luders' &&
      ludersEndStrain !== null &&
      ludersEndStrain < uniformStrain
        ? ludersEndStrain
        : yieldStrain;
    const yieldTrueStrain = Math.log(1 + Math.max(0, startEngStrain));
    hollomonBounds = [yieldTrueStrain, trueUniformStrain];
  }

  if (hollomonBounds !== null) {
    const [minTrueStrain, maxTrueStrain] = hollomonBounds;
    const validEpsV: number[] = [];
    const validSigmaV: number[] = [];
    const validEpsP: number[] = [];
    const validSigmaP: number[] = [];

    for (let i = 0; i < trueStrain.length; i += 1) {
      const ev = trueStrain[i];
      const sv = trueStress[i];
      if (
        ev >= minTrueStrain &&
        ev <= maxTrueStrain &&
        ev > 0 &&
        sv > 0
      ) {
        validEpsV.push(ev);
        validSigmaV.push(sv);
        if (youngsModulusMPa > 0) {
          const ep = ev - sv / youngsModulusMPa;
          if (ep > 0) {
            validEpsP.push(ep);
            validSigmaP.push(sv);
          }
        }
      }
    }

    const plasticSpanP =
      validEpsP.length > 0
        ? Math.max(...validEpsP) - Math.min(...validEpsP)
        : 0;
    const totalSpanV =
      validEpsV.length > 0
        ? Math.max(...validEpsV) - Math.min(...validEpsV)
        : 0;

    let strainBasis: 'plastic' | 'total' = 'plastic';
    let fitEps = validEpsP;
    let fitSigma = validSigmaP;
    let domainMin = validEpsP.length > 0 ? Math.min(...validEpsP) : 0;
    let domainMax = validEpsP.length > 0 ? Math.max(...validEpsP) : 0;
    let plasticSpan = plasticSpanP;

    if (
      !(validEpsP.length >= 8 && plasticSpanP >= 0.01) &&
      validEpsV.length >= 8 &&
      totalSpanV >= 0.01
    ) {
      strainBasis = 'total';
      fitEps = validEpsV;
      fitSigma = validSigmaV;
      domainMin = Math.min(...validEpsV);
      domainMax = Math.max(...validEpsV);
      plasticSpan = totalSpanV;
      warnings.push({
        level: 'warning',
        code: 'HOLLOMON_ELASTIC_CORRECTION_FALLBACK',
        message:
          'A subtração da parcela elástica (ε_p = ε_t − σ_t/E) reduziu a faixa plástica abaixo do mínimo; ajuste de Hollomon realizado sobre deformação verdadeira total (ε_t) como fallback.',
      });
    }

    if (fitEps.length < 8 || plasticSpan < 0.01) {
      markHollomonNotApplicable(
        `Região plástica uniforme insuficiente para ajuste de Hollomon (${fitEps.length} pontos, Δε_p = ${plasticSpan.toFixed(4)} mm/mm; mínimo exigido: 8 pontos e Δε_p ≥ 0,01).`,
      );
    } else {
      const lnX = fitEps.map(Math.log);
      const lnY = fitSigma.map(Math.log);
      try {
        const logFit = linearRegression(lnX, lnY);
        const n = logFit.slope;
        const nStandardError = logFit.slopeStandardError;
        const lnK = logFit.intercept;
        const kMPa = Math.exp(lnK);

        if (logFit.r2 < 0.9) {
          markHollomonNotApplicable(
            `Modelo de Hollomon não aplicável: baixa aderência em log–log (R² = ${logFit.r2.toFixed(3)} < 0,90).`,
          );
        } else if (!(n > 0 && n < 1) || !Number.isFinite(kMPa)) {
          markHollomonNotApplicable(
            `Modelo de Hollomon não aplicável: expoente fisicamente inválido (n = ${n.toFixed(3)}, esperado 0 < n < 1).`,
          );
        } else {
          const trueStrainRange: [number, number] = [domainMin, domainMax];
          const sampleCount = 60;
          const predX: number[] = [];
          const predY: number[] = [];
          for (let k = 0; k < sampleCount; k += 1) {
            const ep =
              domainMin +
              ((domainMax - domainMin) * k) / (sampleCount - 1);
            const st = kMPa * Math.pow(ep, n);
            const et =
              strainBasis === 'plastic' && youngsModulusMPa > 0
                ? ep + st / youngsModulusMPa
                : ep;
            predX.push(et);
            predY.push(st);
          }

          hollomonFit = {
            applicable: true,
            strainBasis,
            kMPa,
            n,
            nStandardError,
            lnK,
            r2: logFit.r2,
            rmseLog: logFit.rmse,
            pointCount: logFit.pointCount,
            trueStrainRange,
            logFit,
            predictedTrueCurve: { x: predX, y: predY },
          };
          hollomonStatus = { applicable: true, reason: null };
        }
      } catch {
        markHollomonNotApplicable(
          'Variância insuficiente em deformação verdadeira no intervalo selecionado para o ajuste de Hollomon.',
        );
      }
    }
  }

  return {
    rawSeries,
    processedSeries,
    elasticFit,
    modulusMode,
    yieldMode,
    youngsModulusMPa,
    youngsModulusGPa,
    youngsModulusStdErrorGPa,
    toeShiftStrain,
    yieldStrengthMPa,
    yieldStrain,
    upperYieldMpa,
    upperYieldStrain,
    lowerYieldMpa,
    offsetLine: {
      slope: offsetSlope,
      intercept: offsetIntercept,
      startX,
      endX,
    },
    modulusLine,
    utsMPa,
    uniformStrain,
    fractureStressMPa,
    fractureStrain,
    fractureConfirmed,
    modulus100Mpa,
    modulus200Mpa,
    modulus300Mpa,
    toughnessMJm3,
    trimmedPostFracturePoints,
    resilienceMJm3,
    trueSeries,
    trueUtsMPa,
    trueUniformStrain,
    hollomonFit,
    hollomonStatus,
    warnings,
  };
}
