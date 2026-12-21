import {
  linearRegression,
  savitzkyGolay,
  savitzkyGolayDerivative,
  trapezoidalIntegral,
} from '../../core/math/index.ts';
import { normalizeXYSeries } from '../../core/parser/normalize.ts';
import type { AnalysisWarning } from '../../core/types/index.ts';
import {
  defaultTmaDtaParams,
  type DtaEventType,
  type DtaGlassTransitionStep,
  type DtaResult,
  type DtaThermalEvent,
  type ResolvedTmaDtaParams,
  type TmaDtaInput,
  type TmaDtaParams,
  type TmaDtaResult,
  type TmaGlassTransitionResult,
  type TmaLinearSegmentFit,
  type TmaResult,
} from './schema.ts';

function sanitizeRange(
  range?: [number, number] | null,
): [number, number] | null {
  if (
    !range ||
    !Number.isFinite(range[0]) ||
    !Number.isFinite(range[1]) ||
    Math.abs(range[1] - range[0]) < 1e-6
  ) {
    return null;
  }
  return [Math.min(range[0], range[1]), Math.max(range[0], range[1])];
}

/**
 * Resolve e normaliza os parâmetros de TMA / DTA aplicando valores padrão.
 */
export function resolveTmaDtaParams(params?: TmaDtaParams): ResolvedTmaDtaParams {
  const rawWin =
    params?.smoothing?.windowSize ?? defaultTmaDtaParams.smoothing.windowSize;
  const winOdd = Math.max(
    5,
    Math.round(rawWin) % 2 === 0 ? Math.round(rawWin) + 1 : Math.round(rawWin),
  );
  const rawPoly =
    params?.smoothing?.polyOrder ?? defaultTmaDtaParams.smoothing.polyOrder;
  const sgPoly = Math.max(1, Math.min(winOdd - 2, Math.round(rawPoly)));

  const initialLengthMm =
    params?.initialLengthMm !== undefined &&
    Number.isFinite(params.initialLengthMm) &&
    params.initialLengthMm > 0
      ? params.initialLengthMm
      : defaultTmaDtaParams.initialLengthMm;

  return {
    mode: params?.mode ?? defaultTmaDtaParams.mode,
    tempUnit: params?.tempUnit ?? defaultTmaDtaParams.tempUnit,
    smoothing: {
      enabled:
        params?.smoothing?.enabled ?? defaultTmaDtaParams.smoothing.enabled,
      windowSize: winOdd,
      polyOrder: sgPoly,
    },
    displacementUnit:
      params?.displacementUnit ?? defaultTmaDtaParams.displacementUnit,
    initialLengthMm,
    cteRangeC: sanitizeRange(params?.cteRangeC),
    tgEnabled: params?.tgEnabled ?? defaultTmaDtaParams.tgEnabled,
    tgPreRangeC: sanitizeRange(params?.tgPreRangeC),
    tgPostRangeC: sanitizeRange(params?.tgPostRangeC),
    showDiffCte: params?.showDiffCte ?? defaultTmaDtaParams.showDiffCte,
    signalUnit: params?.signalUnit ?? defaultTmaDtaParams.signalUnit,
    exoDirection: params?.exoDirection ?? defaultTmaDtaParams.exoDirection,
    minPeakProminencePct: Math.max(
      0.5,
      Math.min(
        95,
        params?.minPeakProminencePct ?? defaultTmaDtaParams.minPeakProminencePct,
      ),
    ),
    minPeakDistanceC: Math.max(
      1,
      params?.minPeakDistanceC ?? defaultTmaDtaParams.minPeakDistanceC,
    ),
    detectTgStep: params?.detectTgStep ?? defaultTmaDtaParams.detectTgStep,
  };
}

/**
 * Interpola linearmente y(targetX) em um vetor x ordenado crescente.
 */
function interpolateAt(
  xs: readonly number[],
  ys: readonly number[],
  targetX: number,
): number {
  const n = xs.length;
  if (n === 0) return 0;
  if (targetX <= xs[0]) return ys[0];
  if (targetX >= xs[n - 1]) return ys[n - 1];
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (xs[mid] <= targetX) lo = mid;
    else hi = mid;
  }
  const dx = xs[hi] - xs[lo];
  if (Math.abs(dx) < 1e-12) return ys[lo];
  const frac = (targetX - xs[lo]) / dx;
  return ys[lo] + frac * (ys[hi] - ys[lo]);
}

/**
 * Derivada numérica com Savitzky-Golay ou diferenças finitas centradas como fallback.
 */
function safeDerivative(
  xs: readonly number[],
  ys: readonly number[],
  windowSize: number,
  polyOrder: number,
): number[] {
  const n = xs.length;
  if (n < 2) return ys.map(() => 0);
  const win = Math.min(
    n % 2 === 0 ? n - 1 : n,
    Math.max(5, windowSize % 2 === 0 ? windowSize + 1 : windowSize),
  );
  if (n >= 5 && win >= 5) {
    const poly = Math.max(1, Math.min(polyOrder, win - 2));
    try {
      return savitzkyGolayDerivative(xs, ys, win, poly);
    } catch {
      // fallback para diferenças finitas
    }
  }
  const deriv = new Array<number>(n).fill(0);
  for (let i = 0; i < n; i += 1) {
    if (i === 0) {
      deriv[i] = (ys[1] - ys[0]) / Math.max(1e-9, xs[1] - xs[0]);
    } else if (i === n - 1) {
      deriv[i] = (ys[n - 1] - ys[n - 2]) / Math.max(1e-9, xs[n - 1] - xs[n - 2]);
    } else {
      deriv[i] = (ys[i + 1] - ys[i - 1]) / Math.max(1e-9, xs[i + 1] - xs[i - 1]);
    }
  }
  return deriv;
}

interface LinearFitWithVariance {
  fit: TmaLinearSegmentFit;
  meanX: number;
  sxx: number;
  residualVariance: number;
}

function fitLinearSegmentPpm(
  tempsC: readonly number[],
  strainPpm: readonly number[],
  rangeC: [number, number],
): LinearFitWithVariance | null {
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < tempsC.length; i += 1) {
    if (tempsC[i] >= rangeC[0] - 1e-9 && tempsC[i] <= rangeC[1] + 1e-9) {
      xs.push(tempsC[i]);
      ys.push(strainPpm[i]);
    }
  }
  if (xs.length < 3) return null;

  const reg = linearRegression(xs, ys);
  const n = xs.length;
  let meanX = 0;
  for (const x of xs) meanX += x;
  meanX /= n;
  let sxx = 0;
  let ssr = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - meanX;
    sxx += dx * dx;
    const pred = reg.intercept + reg.slope * xs[i];
    const r = ys[i] - pred;
    ssr += r * r;
  }
  const dof = Math.max(1, n - 2);
  const residualVariance = ssr / dof;

  return {
    fit: {
      rangeC: [xs[0], xs[n - 1]],
      alphaPpmPerC: reg.slope,
      alphaStandardError: reg.slopeStandardError,
      interceptPpm: reg.intercept,
      r2: reg.r2,
      pointCount: n,
    },
    meanX,
    sxx,
    residualVariance,
  };
}

/**
 * Processa o modo TMA / Dilatometria (ASTM E831 / ASTM E1545 / ISO 11359-2).
 */
function computeTmaMode(
  tempsC: number[],
  rawSignal: number[],
  params: ResolvedTmaDtaParams,
  warnings: AnalysisWarning[],
): TmaResult {
  const n = tempsC.length;
  const L0 = params.initialLengthMm;

  // Converte sinal de entrada para deformação térmica relativa adimensional (ΔL / L0)
  const rawStrain = rawSignal.map((val) => {
    if (params.displacementUnit === 'um') return val / (L0 * 1000);
    if (params.displacementUnit === 'mm') return val / L0;
    if (params.displacementUnit === 'pct') return val / 100;
    return val / 1e6; // ppm
  });

  let strain = [...rawStrain];
  if (params.smoothing.enabled && n >= params.smoothing.windowSize) {
    try {
      strain = savitzkyGolay(
        rawStrain,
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

  const strainPct = strain.map((s) => s * 100);
  const strainPpm = strain.map((s) => s * 1e6);
  const deltaLUm = strain.map((s) => s * L0 * 1000);

  // CTE diferencial instantâneo α(T) = d(strain)/dT * 10^6 [ppm/°C]
  const diffCtePpmPerC = safeDerivative(
    tempsC,
    strain,
    params.smoothing.windowSize,
    params.smoothing.polyOrder,
  ).map((d) => d * 1e6);

  const tMin = tempsC[0];
  const tMax = tempsC[n - 1];
  const tSpan = Math.max(1e-6, tMax - tMin);

  // CTE médio na janela [T1, T2]
  const cteRangeC: [number, number] = params.cteRangeC
    ? [
        Math.max(tMin, params.cteRangeC[0]),
        Math.min(tMax, params.cteRangeC[1]),
      ]
    : [tMin, tMax];
  if (cteRangeC[1] <= cteRangeC[0]) {
    cteRangeC[0] = tMin;
    cteRangeC[1] = tMax;
  }

  const s1 = interpolateAt(tempsC, strain, cteRangeC[0]);
  const s2 = interpolateAt(tempsC, strain, cteRangeC[1]);
  const alphaSecantPpmPerC =
    ((s2 - s1) / Math.max(1e-9, cteRangeC[1] - cteRangeC[0])) * 1e6;

  const olsFit = fitLinearSegmentPpm(tempsC, strainPpm, cteRangeC);
  const alphaOlsPpmPerC = olsFit?.fit.alphaPpmPerC ?? alphaSecantPpmPerC;
  const alphaOlsStandardError = olsFit?.fit.alphaStandardError ?? 0;
  const cteOlsR2 = olsFit?.fit.r2 ?? 1;
  const cteOlsInterceptPpm = olsFit?.fit.interceptPpm ?? 0;

  // Transição vítrea T_g (ASTM E1545 / ISO 11359-2)
  let glassTransition: TmaGlassTransitionResult | null = null;
  if (params.tgEnabled && n >= 10) {
    let preRange = params.tgPreRangeC;
    let postRange = params.tgPostRangeC;
    const isAutoDetected = !preRange || !postRange;

    if (isAutoDetected) {
      // Localiza o joelho de mudança de inclinação pelo máximo de |d(α_diff)/dT|
      const d2 = safeDerivative(tempsC, diffCtePpmPerC, 9, 2);
      const startIdx = Math.max(2, Math.floor(n * 0.15));
      const endIdx = Math.min(n - 3, Math.ceil(n * 0.85));
      let kneeIdx = Math.floor(n / 2);
      let maxD2 = -1;
      for (let i = startIdx; i <= endIdx; i += 1) {
        const cand = Math.abs(d2[i]);
        if (cand > maxD2) {
          maxD2 = cand;
          kneeIdx = i;
        }
      }
      const tKnee = tempsC[kneeIdx];
      const guard = Math.max(8, tSpan * 0.12);
      const edgePad = tSpan * 0.04;

      if (!preRange) {
        const preEnd = Math.max(tMin + tSpan * 0.12, tKnee - guard);
        preRange = [tMin + edgePad, preEnd];
      }
      if (!postRange) {
        const postStart = Math.min(tMax - tSpan * 0.12, tKnee + guard);
        postRange = [postStart, tMax - edgePad];
      }
    }

    if (preRange && postRange) {
      const pre = fitLinearSegmentPpm(tempsC, strainPpm, preRange);
      const post = fitLinearSegmentPpm(tempsC, strainPpm, postRange);
      if (pre && post) {
        const m1 = pre.fit.alphaPpmPerC;
        const b1 = pre.fit.interceptPpm;
        const m2 = post.fit.alphaPpmPerC;
        const b2 = post.fit.interceptPpm;
        const dm = m1 - m2;

        const deltaAlpha = m2 - m1;
        const relativeChange =
          Math.abs(deltaAlpha) / Math.max(Math.abs(m1), 1);

        if (Math.abs(dm) < 1e-6 || (isAutoDetected && (Math.abs(deltaAlpha) < 5 || relativeChange < 0.15))) {
          warnings.push({
            level: 'info',
            code: 'TMA_NO_CLEAR_TG',
            message:
              'Variação de inclinação |α₂ − α₁| muito pequena na faixa analisada — comportamento típico de materiais sem transição vítrea clara (ex.: cerâmicas ou metais).',
          });
        } else {
          const tgC = (b2 - b1) / dm;
          const strainAtTgPpm = m1 * tgC + b1;

          // Propagação de incerteza σ_Tg a partir das variâncias das duas retas no ponto x = Tg
          const varY1 =
            pre.sxx > 1e-12
              ? pre.residualVariance *
                (1 / pre.fit.pointCount +
                  Math.pow(tgC - pre.meanX, 2) / pre.sxx)
              : 0;
          const varY2 =
            post.sxx > 1e-12
              ? post.residualVariance *
                (1 / post.fit.pointCount +
                  Math.pow(tgC - post.meanX, 2) / post.sxx)
              : 0;
          const sigmaTgC = Math.sqrt(Math.max(0, varY1 + varY2)) / Math.abs(dm);

          if (pre.fit.r2 < 0.98 || post.fit.r2 < 0.98) {
            warnings.push({
              level: 'warning',
              code: 'TMA_TG_LOW_R2',
              message: `Ajuste linear de T_g com R² < 0,98 (pré: ${pre.fit.r2.toFixed(4).replace('.', ',')}; pós: ${post.fit.r2.toFixed(4).replace('.', ',')}). Ajuste manualmente as janelas lineares pré e pós-transição.`,
            });
          }

          if (tgC < tMin - tSpan * 0.2 || tgC > tMax + tSpan * 0.2) {
            warnings.push({
              level: 'warning',
              code: 'TMA_TG_OUT_OF_RANGE',
              message:
                'A interseção T_g calculada caiu fora da faixa de temperatura medida. Verifique se as janelas pré e pós-transição estão corretamente posicionadas.',
            });
          }

          glassTransition = {
            tgC,
            sigmaTgC,
            strainAtTgPpm,
            preFit: pre.fit,
            postFit: post.fit,
            alphaRatio: Math.abs(m1) > 1e-6 ? m2 / m1 : null,
            deltaAlphaPpmPerC: deltaAlpha,
            isAutoDetected,
          };
        }
      }
    }
  }

  return {
    temperatureC: tempsC,
    rawStrain,
    strain,
    strainPct,
    strainPpm,
    deltaLUm,
    diffCtePpmPerC,
    initialLengthMm: L0,
    cteRangeC,
    alphaSecantPpmPerC,
    alphaOlsPpmPerC,
    alphaOlsStandardError,
    cteOlsR2,
    cteOlsInterceptPpm,
    glassTransition,
  };
}

/**
 * Encontra os índices de início e fim de um pico DTA (positivo quando `sign = +1`, negativo quando `sign = -1`).
 */
function locatePeakBounds(
  tempsC: readonly number[],
  signal: readonly number[],
  peakIdx: number,
  sign: 1 | -1,
  prominence: number,
): { startIdx: number; endIdx: number } {
  const n = signal.length;
  const peakVal = signal[peakIdx] * sign;
  const deriv = safeDerivative(tempsC, signal, 7, 2);
  const slopeEps = (prominence / Math.max(10, tempsC[n - 1] - tempsC[0])) * 0.25;

  // Caminha para a esquerda até atingir mínimo local ou retorno à linha de base plana
  let startIdx = Math.max(0, peakIdx - 1);
  let minLeft = peakVal;
  for (let i = peakIdx - 1; i >= 0; i -= 1) {
    const v = signal[i] * sign;
    if (v <= minLeft) {
      minLeft = v;
      startIdx = i;
    } else if (v - minLeft > prominence * 0.08) {
      break;
    }
    if (
      peakVal - v > prominence * 0.85 &&
      Math.abs(deriv[i]) < slopeEps &&
      peakIdx - i >= 3
    ) {
      startIdx = i;
      break;
    }
  }

  // Caminha para a direita até atingir mínimo local ou retorno à linha de base plana
  let endIdx = Math.min(n - 1, peakIdx + 1);
  let minRight = peakVal;
  for (let i = peakIdx + 1; i < n; i += 1) {
    const v = signal[i] * sign;
    if (v <= minRight) {
      minRight = v;
      endIdx = i;
    } else if (v - minRight > prominence * 0.08) {
      break;
    }
    if (
      peakVal - v > prominence * 0.85 &&
      Math.abs(deriv[i]) < slopeEps &&
      i - peakIdx >= 3
    ) {
      endIdx = i;
      break;
    }
  }

  return { startIdx, endIdx };
}

/**
 * Calcula interseção da reta tangente no ponto de máxima inclinação de um flanco
 * com a linha de base linear `(tStart, yStart) -> (tEnd, yEnd)`.
 */
function computeTangentIntersection(
  tempsC: readonly number[],
  signal: readonly number[],
  flankStartIdx: number,
  flankEndIdx: number,
  tStart: number,
  yStart: number,
  tEnd: number,
  yEnd: number,
  expectedSlopeSign: 1 | -1,
): { tIntersect: number; tInfl: number; yInfl: number; slope: number } {
  const baseSlope = (yEnd - yStart) / Math.max(1e-9, tEnd - tStart);
  const lo = Math.min(flankStartIdx, flankEndIdx);
  const hi = Math.max(flankStartIdx, flankEndIdx);

  let bestIdx = Math.floor(0.5 * (lo + hi));
  let bestSlopeVal = -Infinity;

  for (let i = Math.max(1, lo); i <= Math.min(tempsC.length - 2, hi); i += 1) {
    const dt = tempsC[i + 1] - tempsC[i - 1];
    if (dt <= 1e-9) continue;
    const slope = (signal[i + 1] - signal[i - 1]) / dt;
    const score = slope * expectedSlopeSign;
    if (score > bestSlopeVal) {
      bestSlopeVal = score;
      bestIdx = i;
    }
  }

  const tInfl = tempsC[bestIdx];
  const yInfl = signal[bestIdx];
  const dtBest =
    bestIdx > 0 && bestIdx < tempsC.length - 1
      ? tempsC[bestIdx + 1] - tempsC[bestIdx - 1]
      : 1;
  const slope =
    bestIdx > 0 && bestIdx < tempsC.length - 1
      ? (signal[bestIdx + 1] - signal[bestIdx - 1]) / Math.max(1e-9, dtBest)
      : expectedSlopeSign;

  const denom = slope - baseSlope;
  let tIntersect = tInfl;
  if (Math.abs(denom) > 1e-9) {
    tIntersect =
      (yStart - baseSlope * tStart - (yInfl - slope * tInfl)) / denom;
  }
  tIntersect = Math.max(tStart, Math.min(tEnd, tIntersect));

  return { tIntersect, tInfl, yInfl, slope };
}

function medianOf(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1
    ? sorted[mid]
    : 0.5 * (sorted[mid - 1] + sorted[mid]);
}

/**
 * Detecta degrau de transição vítrea (T_g) na linha de base do DTA fora das janelas de picos,
 * utilizando limiar baseado no ruído local (MAD das segundas diferenças) e método da meia-altura (ASTM E1356).
 */
function detectDtaTgStep(
  tempsC: readonly number[],
  signal: readonly number[],
  deriv: readonly number[],
  events: readonly DtaThermalEvent[],
  exoDirection: 'exo_up' | 'exo_down',
): DtaGlassTransitionStep | null {
  const n = tempsC.length;
  if (n < 20) return null;

  const isFree = new Array<boolean>(n);
  for (let i = 0; i < n; i += 1) {
    const t = tempsC[i];
    isFree[i] = !events.some((ev) => t >= ev.tStartC - 5 && t <= ev.tEndC + 5);
  }

  // Em DTA, transição vítrea (aumento de Cp) gera deslocamento no sentido endotérmico:
  // para exo_up -> degrau negativo (queda na linha de base); para exo_down -> degrau positivo (subida).
  const expectedDir = exoDirection === 'exo_up' ? -1 : 1;

  let sigMin = Infinity;
  let sigMax = -Infinity;
  for (const v of signal) {
    if (v < sigMin) sigMin = v;
    if (v > sigMax) sigMax = v;
  }
  const totalSignalRange = Math.max(1e-9, sigMax - sigMin);

  // Estima o ruído local da linha de base pela MAD das segundas diferenças nos trechos livres de picos
  // Para ruído branco N(0, σ²), Var(y[i+1] - 2y[i] + y[i-1]) = 6σ² => σ = 1.4826 * MAD / √6
  const secondDiffs: number[] = [];
  for (let i = 1; i < n - 1; i += 1) {
    if (isFree[i - 1] && isFree[i] && isFree[i + 1]) {
      secondDiffs.push(signal[i + 1] - 2 * signal[i] + signal[i - 1]);
    }
  }
  let noiseSigma = 0;
  if (secondDiffs.length >= 3) {
    const med = medianOf(secondDiffs);
    const absDevs = secondDiffs.map((d) => Math.abs(d - med));
    const mad = medianOf(absDevs);
    noiseSigma = (1.4826 * mad) / Math.sqrt(6);
  }

  const minStepHeight = Math.max(5 * noiseSigma, 0.008 * totalSignalRange);

  // Segmenta trechos contíguos livres de picos
  const freeSegments: Array<[number, number]> = [];
  let segStart = -1;
  for (let i = 0; i < n; i += 1) {
    if (isFree[i]) {
      if (segStart === -1) segStart = i;
    } else if (segStart !== -1) {
      freeSegments.push([segStart, i - 1]);
      segStart = -1;
    }
  }
  if (segStart !== -1) {
    freeSegments.push([segStart, n - 1]);
  }

  let bestResult: DtaGlassTransitionStep | null = null;
  let bestScore = 0;

  for (const [sStart, sEnd] of freeSegments) {
    const segLen = sEnd - sStart + 1;
    if (segLen < 12) continue;

    // Inclinação de fundo do trecho livre (mediana da derivada ignora o degrau localizado)
    const segDerivs: number[] = [];
    for (let i = sStart; i <= sEnd; i += 1) {
      segDerivs.push(deriv[i]);
    }
    const baseDeriv = medianOf(segDerivs);

    // Excesso de derivada no sentido endotérmico esperado
    const excessDeriv = new Array<number>(segLen);
    for (let k = 0; k < segLen; k += 1) {
      excessDeriv[k] = (deriv[sStart + k] - baseDeriv) * expectedDir;
    }

    // Identifica máximos locais de excessDeriv como candidatos a ponto de inflexão do degrau
    const margin = 3;
    const candidateOffsets: number[] = [];
    for (let k = margin; k < segLen - margin; k += 1) {
      const vc = excessDeriv[k];
      if (vc <= 0) continue;
      if (
        (vc >= excessDeriv[k - 1] && vc > excessDeriv[k + 1]) ||
        (vc > excessDeriv[k - 1] && vc >= excessDeriv[k + 1])
      ) {
        candidateOffsets.push(k);
      }
    }

    const maxBaseFitPts = Math.max(5, Math.min(30, Math.floor(segLen * 0.25)));

    for (const kCand of candidateOffsets) {
      const idx = sStart + kCand;
      const peakExcess = excessDeriv[kCand];

      // Delimita a zona de transição caminhando a partir do ponto de inflexão
      let trStart = idx;
      while (
        trStart > sStart + 3 &&
        excessDeriv[trStart - sStart] > peakExcess * 0.15
      ) {
        trStart -= 1;
      }
      let trEnd = idx;
      while (
        trEnd < sEnd - 3 &&
        excessDeriv[trEnd - sStart] > peakExcess * 0.15
      ) {
        trEnd += 1;
      }

      const preEnd = trStart;
      const preStart = Math.max(sStart, preEnd - maxBaseFitPts);
      const postStart = trEnd;
      const postEnd = Math.min(sEnd, postStart + maxBaseFitPts);

      if (preEnd - preStart + 1 < 3 || postEnd - postStart + 1 < 3) continue;

      const preReg = linearRegression(
        tempsC.slice(preStart, preEnd + 1),
        signal.slice(preStart, preEnd + 1),
      );
      const postReg = linearRegression(
        tempsC.slice(postStart, postEnd + 1),
        signal.slice(postStart, postEnd + 1),
      );

      // A inclinação no ponto de inflexão deve estar no sentido endotérmico em relação às linhas de base
      const meanBaseSlope = 0.5 * (preReg.slope + postReg.slope);
      if ((deriv[idx] - meanBaseSlope) * expectedDir <= 0) continue;

      const yPre = (t: number) => preReg.intercept + preReg.slope * t;
      const yPost = (t: number) => postReg.intercept + postReg.slope * t;
      const yMid = (t: number) => 0.5 * (yPre(t) + yPost(t));

      // Método da meia-altura (ASTM E1356): interseção da curva com a linha média yMid(T)
      const searchStart = Math.max(sStart, trStart - 2);
      const searchEnd = Math.min(sEnd, trEnd + 2);
      let tgMidC = tempsC[idx];
      let foundMidCrossing = false;
      for (let i = searchStart; i < searchEnd; i += 1) {
        const d0 = (signal[i] - yMid(tempsC[i])) * expectedDir;
        const d1 = (signal[i + 1] - yMid(tempsC[i + 1])) * expectedDir;
        if (d0 <= 0 && d1 >= 0 && d1 > d0) {
          const frac = -d0 / (d1 - d0);
          tgMidC = tempsC[i] + frac * (tempsC[i + 1] - tempsC[i]);
          foundMidCrossing = true;
          break;
        }
      }
      if (!foundMidCrossing) {
        tgMidC = tempsC[idx];
      }

      // Altura do degrau no sentido endotérmico avaliada em Tg_mid
      const signedStep = (yPost(tgMidC) - yPre(tgMidC)) * expectedDir;
      if (signedStep < minStepHeight) continue;

      // Tg_onset e Tg_end extrapolados pela interseção da tangente de inflexão com as linhas de base pré/pós (ASTM E1356)
      const tInfl = tempsC[idx];
      const yInfl = signal[idx];
      const sInfl = deriv[idx];

      let tgOnsetC = tempsC[trStart];
      const denomPre = sInfl - preReg.slope;
      if (Math.abs(denomPre) > 1e-9) {
        const tInt = (preReg.intercept - yInfl + sInfl * tInfl) / denomPre;
        if (Number.isFinite(tInt)) {
          tgOnsetC = Math.max(tempsC[trStart], Math.min(tgMidC, tInt));
        }
      }

      let tgEndC = tempsC[trEnd];
      const denomPost = sInfl - postReg.slope;
      if (Math.abs(denomPost) > 1e-9) {
        const tInt = (postReg.intercept - yInfl + sInfl * tInfl) / denomPost;
        if (Number.isFinite(tInt)) {
          tgEndC = Math.min(tempsC[trEnd], Math.max(tgMidC, tInt));
        }
      }

      const score = signedStep * peakExcess;
      if (score > bestScore) {
        bestScore = score;
        bestResult = {
          tgOnsetC,
          tgMidC,
          tgEndC,
          stepHeight: signedStep,
        };
      }
    }
  }

  return bestResult;
}

/**
 * Processa o modo DTA (Análise Térmica Diferencial — ASTM E794).
 */
function computeDtaMode(
  tempsC: number[],
  rawSignal: number[],
  params: ResolvedTmaDtaParams,
  warnings: AnalysisWarning[],
): DtaResult {
  const n = tempsC.length;
  let signal = [...rawSignal];
  if (params.smoothing.enabled && n >= params.smoothing.windowSize) {
    try {
      signal = savitzkyGolay(
        rawSignal,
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

  const derivative = safeDerivative(
    tempsC,
    signal,
    params.smoothing.windowSize,
    params.smoothing.polyOrder,
  );

  let yMin = Infinity;
  let yMax = -Infinity;
  for (const v of signal) {
    if (v < yMin) yMin = v;
    if (v > yMax) yMax = v;
  }
  const ySpan = Math.max(1e-12, yMax - yMin);
  const minPromAbs = (params.minPeakProminencePct / 100) * ySpan;

  interface Candidate {
    index: number;
    sign: 1 | -1;
    prominence: number;
  }
  const candidates: Candidate[] = [];

  for (const sign of [1, -1] as const) {
    for (let i = 2; i < n - 2; i += 1) {
      const vc = signal[i] * sign;
      const vL = signal[i - 1] * sign;
      const vR = signal[i + 1] * sign;
      if (!(vc >= vL && vc > vR) && !(vc > vL && vc >= vR)) continue;

      let leftMin = vc;
      for (let l = i - 1; l >= 0; l -= 1) {
        const v = signal[l] * sign;
        if (v < leftMin) leftMin = v;
        if (v > vc) break;
      }
      let rightMin = vc;
      for (let r = i + 1; r < n; r += 1) {
        const v = signal[r] * sign;
        if (v < rightMin) rightMin = v;
        if (v > vc) break;
      }
      const prom = vc - Math.max(leftMin, rightMin);
      if (prom >= minPromAbs) {
        candidates.push({ index: i, sign, prominence: prom });
      }
    }
  }

  // Supressão por distância mínima (prioriza maior proeminência)
  candidates.sort((a, b) => b.prominence - a.prominence);
  const kept: Candidate[] = [];
  for (const cand of candidates) {
    if (
      kept.some(
        (k) => Math.abs(tempsC[k.index] - tempsC[cand.index]) < params.minPeakDistanceC,
      )
    ) {
      continue;
    }
    kept.push(cand);
    if (kept.length >= 12) break;
  }
  kept.sort((a, b) => a.index - b.index);

  const events: DtaThermalEvent[] = kept.map((cand) => {
    const { startIdx, endIdx } = locatePeakBounds(
      tempsC,
      signal,
      cand.index,
      cand.sign,
      cand.prominence,
    );
    const tStartC = tempsC[startIdx];
    const tEndC = tempsC[endIdx];
    const yStart = signal[startIdx];
    const yEnd = signal[endIdx];
    const tPeakC = tempsC[cand.index];
    const peakSignal = signal[cand.index];

    const baseAt = (t: number) =>
      yStart + ((yEnd - yStart) * (t - tStartC)) / Math.max(1e-9, tEndC - tStartC);

    const baselineAtPeak = baseAt(tPeakC);
    const signedAmplitude = peakSignal - baselineAtPeak;
    const amplitude = Math.abs(signedAmplitude);

    const onsetCalc = computeTangentIntersection(
      tempsC,
      signal,
      startIdx,
      cand.index,
      tStartC,
      yStart,
      tEndC,
      yEnd,
      cand.sign,
    );
    const endsetCalc = computeTangentIntersection(
      tempsC,
      signal,
      cand.index,
      endIdx,
      tStartC,
      yStart,
      tEndC,
      yEnd,
      (cand.sign * -1) as 1 | -1,
    );

    const segT = tempsC.slice(startIdx, endIdx + 1);
    const segNet = segT.map((t, idx) => signal[startIdx + idx] - baseAt(t));
    const relativeArea = Math.abs(trapezoidalIntegral(segT, segNet));

    const type: DtaEventType =
      params.exoDirection === 'exo_up'
        ? cand.sign === 1
          ? 'exothermic'
          : 'endothermic'
        : cand.sign === 1
          ? 'endothermic'
          : 'exothermic';

    return {
      index: cand.index,
      type,
      tStartC,
      tOnsetC: onsetCalc.tIntersect,
      tPeakC,
      tEndsetC: endsetCalc.tIntersect,
      tEndC,
      peakSignal,
      baselineAtPeak,
      amplitude,
      signedAmplitude,
      relativeArea,
      baselineLine: { t1: tStartC, y1: yStart, t2: tEndC, y2: yEnd },
      onsetTangent: {
        t1: onsetCalc.tIntersect,
        y1: baseAt(onsetCalc.tIntersect),
        t2: tPeakC,
        y2: onsetCalc.yInfl + onsetCalc.slope * (tPeakC - onsetCalc.tInfl),
      },
    };
  });

  const mainEvent =
    events.length > 0
      ? events.reduce((best, cur) => (cur.amplitude > best.amplitude ? cur : best))
      : null;

  const tgStep = params.detectTgStep
    ? detectDtaTgStep(tempsC, signal, derivative, events, params.exoDirection)
    : null;

  if (events.length === 0) {
    warnings.push({
      level: 'info',
      code: 'DTA_NO_EVENTS',
      message:
        'Nenhum pico endotérmico ou exotérmico foi detectado com a proeminência mínima atual.',
    });
  }

  return {
    temperatureC: tempsC,
    rawSignal,
    signal,
    derivative,
    signalUnit: params.signalUnit,
    exoDirection: params.exoDirection,
    events,
    mainEvent,
    tgStep,
  };
}

/**
 * Função principal pura do módulo TMA / Dilatometria e DTA.
 */
export function computeTmaDta(
  input: TmaDtaInput,
  params?: TmaDtaParams,
): TmaDtaResult {
  const resolved = resolveTmaDtaParams(params);
  const warnings: AnalysisWarning[] = [];

  const norm = normalizeXYSeries(input.rawTemperature, input.rawSignal, {
    sortAscending: true,
    deduplicateX: 'average',
  });

  if (norm.x.length < 3) {
    throw new Error(
      'São necessários pelo menos 3 pontos numéricos válidos para o processamento de TMA / DTA.',
    );
  }

  const tempsC =
    resolved.tempUnit === 'K' ? norm.x.map((t) => t - 273.15) : norm.x;

  if (norm.wasSorted) {
    warnings.push({
      level: 'info',
      code: 'SORTED_TEMPERATURE',
      message:
        'Os pontos de entrada foram ordenados em ordem crescente de temperatura.',
    });
  }

  let tma: TmaResult | null = null;
  let dta: DtaResult | null = null;

  if (resolved.mode === 'tma') {
    tma = computeTmaMode(tempsC, norm.y, resolved, warnings);
  } else {
    dta = computeDtaMode(tempsC, norm.y, resolved, warnings);
  }

  return {
    mode: resolved.mode,
    tma,
    dta,
    resolvedParams: resolved,
    pointCount: tempsC.length,
    wasSorted: norm.wasSorted,
    droppedCount: norm.droppedCount,
    duplicateXCount: norm.duplicateXCount,
    warnings,
  };
}
