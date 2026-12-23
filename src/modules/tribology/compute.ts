import { linearRegression } from '../../core/math/linearRegression.ts';
import type { AnalysisWarning } from '../../core/types/index.ts';
import {
  defaultTribologyParams,
  type FlankWearPoint,
  type FlankWearResult,
  type FrictionWearPoint,
  type FrictionWearResult,
  type ResolvedTribologyParams,
  type TaylorLifePoint,
  type TaylorLifeResult,
  type TribologyInput,
  type TribologyParams,
  type TribologyResult,
  type WearRateResult,
  type WearSeverityClass,
} from './schema.ts';

/**
 * Resolve parâmetros parciais de Tribologia aplicando valores padrão seguros.
 */
export function resolveTribologyParams(
  params?: TribologyParams,
): ResolvedTribologyParams {
  return {
    mode: params?.mode ?? defaultTribologyParams.mode,
    xAxisType: params?.xAxisType ?? defaultTribologyParams.xAxisType,
    slidingSpeedMs:
      params?.slidingSpeedMs !== undefined &&
      Number.isFinite(params.slidingSpeedMs)
        ? params.slidingSpeedMs
        : defaultTribologyParams.slidingSpeedMs,
    yInputType: params?.yInputType ?? defaultTribologyParams.yInputType,
    normalLoadN:
      params?.normalLoadN !== undefined && Number.isFinite(params.normalLoadN)
        ? params.normalLoadN
        : defaultTribologyParams.normalLoadN,
    steadyStateMode:
      params?.steadyStateMode ?? defaultTribologyParams.steadyStateMode,
    steadyStateStart:
      params?.steadyStateStart !== undefined &&
      Number.isFinite(params.steadyStateStart)
        ? params.steadyStateStart
        : undefined,
    wearCalcMethod:
      params?.wearCalcMethod ?? defaultTribologyParams.wearCalcMethod,
    massLossMg:
      params?.massLossMg !== undefined && Number.isFinite(params.massLossMg)
        ? params.massLossMg
        : undefined,
    densityGCm3:
      params?.densityGCm3 !== undefined && Number.isFinite(params.densityGCm3)
        ? params.densityGCm3
        : undefined,
    ballRadiusMm:
      params?.ballRadiusMm !== undefined && Number.isFinite(params.ballRadiusMm)
        ? params.ballRadiusMm
        : undefined,
    scarDiameterMm:
      params?.scarDiameterMm !== undefined &&
      Number.isFinite(params.scarDiameterMm)
        ? params.scarDiameterMm
        : undefined,
    wearVolumeMm3:
      params?.wearVolumeMm3 !== undefined &&
      Number.isFinite(params.wearVolumeMm3)
        ? params.wearVolumeMm3
        : undefined,
    xColumnType: params?.xColumnType ?? defaultTribologyParams.xColumnType,
    targetLifeMin:
      params?.targetLifeMin !== undefined &&
      Number.isFinite(params.targetLifeMin) &&
      params.targetLifeMin > 0
        ? params.targetLifeMin
        : defaultTribologyParams.targetLifeMin,
    vbCriterionMm:
      params?.vbCriterionMm !== undefined &&
      Number.isFinite(params.vbCriterionMm) &&
      params.vbCriterionMm > 0
        ? params.vbCriterionMm
        : defaultTribologyParams.vbCriterionMm,
    cuttingSpeedMMin:
      params?.cuttingSpeedMMin !== undefined &&
      Number.isFinite(params.cuttingSpeedMMin) &&
      params.cuttingSpeedMMin > 0
        ? params.cuttingSpeedMMin
        : undefined,
  };
}

/**
 * Calcula o volume da calota esférica desgastada conforme ASTM G99:
 * h = R − √(R² − (d/2)²), V = (π·h/6)·(3·(d/2)² + h²).
 */
export function computeSphericalCapVolumeMm3(
  ballRadiusMm: number,
  scarDiameterMm: number,
): { volumeMm3: number; heightMm: number } | null {
  if (
    !Number.isFinite(ballRadiusMm) ||
    !Number.isFinite(scarDiameterMm) ||
    ballRadiusMm <= 0 ||
    scarDiameterMm <= 0 ||
    scarDiameterMm >= 2 * ballRadiusMm
  ) {
    return null;
  }
  const r = scarDiameterMm / 2;
  const h = ballRadiusMm - Math.sqrt(ballRadiusMm * ballRadiusMm - r * r);
  const volumeMm3 = ((Math.PI * h) / 6) * (3 * r * r + h * h);
  return { volumeMm3, heightMm: h };
}

/**
 * Classifica qualitativamente a taxa de desgaste específico de Archard k [mm³/(N·m)].
 */
export function classifyWearRate(
  kMm3Nm: number | null,
): { severityClass: WearSeverityClass; severityLabel: string } {
  if (kMm3Nm === null || !Number.isFinite(kMm3Nm) || kMm3Nm < 0) {
    return {
      severityClass: 'nao_calculado',
      severityLabel: 'Não calculado',
    };
  }
  if (kMm3Nm < 1e-6) {
    return {
      severityClass: 'muito_baixo',
      severityLabel: 'Muito baixo / lubrificado (k < 10⁻⁶)',
    };
  }
  if (kMm3Nm < 1e-4) {
    return {
      severityClass: 'moderado',
      severityLabel: 'Moderado (10⁻⁶ ≤ k < 10⁻⁴)',
    };
  }
  return {
    severityClass: 'severo',
    severityLabel: 'Severo (k ≥ 10⁻⁴)',
  };
}

function meanOf(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
  }
  return sum / values.length;
}

function sampleStdOf(values: readonly number[], mean: number): number {
  if (values.length < 2) return 0;
  let sumSq = 0;
  for (let i = 0; i < values.length; i += 1) {
    const d = values[i] - mean;
    sumSq += d * d;
  }
  return Math.sqrt(sumSq / (values.length - 1));
}

function sanitizePairs(
  x: readonly number[],
  y: readonly number[],
): {
  pairs: Array<{ x: number; y: number; originalIndex: number }>;
  droppedCount: number;
  wasSorted: boolean;
} {
  const len = Math.min(x.length, y.length);
  const pairs: Array<{ x: number; y: number; originalIndex: number }> = [];
  let droppedCount = Math.abs(x.length - y.length);

  for (let i = 0; i < len; i += 1) {
    const xi = x[i];
    const yi = y[i];
    if (!Number.isFinite(xi) || !Number.isFinite(yi)) {
      droppedCount += 1;
      continue;
    }
    pairs.push({ x: xi, y: yi, originalIndex: i });
  }

  let wasSorted = false;
  for (let i = 1; i < pairs.length; i += 1) {
    if (pairs[i].x < pairs[i - 1].x) {
      wasSorted = true;
      break;
    }
  }

  if (wasSorted) {
    pairs.sort((a, b) => a.x - b.x || a.originalIndex - b.originalIndex);
  }

  return { pairs, droppedCount, wasSorted };
}

/**
 * Detecta automaticamente o índice de início do regime estacionário no ensaio ASTM G99.
 * Varre janelas deslizantes (~10% do percurso) entre 15% e 60% da distância total e
 * seleciona o primeiro ponto a partir do qual a média móvel permanece dentro de ±8%
 * da média do terço final (fallback: 25% da distância total).
 */
function detectSteadyStateStartIndex(
  distances: readonly number[],
  cofs: readonly number[],
): number {
  const n = distances.length;
  if (n <= 3) return 0;

  const dMin = distances[0];
  const dMax = distances[n - 1];
  const span = dMax - dMin;

  if (span <= 0) {
    return Math.min(n - 1, Math.floor(n * 0.25));
  }

  // Média do terço final
  const finalThirdThreshold = dMin + (2 / 3) * span;
  const finalThirdCofs: number[] = [];
  for (let i = 0; i < n; i += 1) {
    if (distances[i] >= finalThirdThreshold) {
      finalThirdCofs.push(cofs[i]);
    }
  }
  const refMean =
    finalThirdCofs.length > 0
      ? meanOf(finalThirdCofs)
      : meanOf(cofs.slice(Math.floor((2 * n) / 3)));

  const tol = Math.abs(refMean) > 1e-9 ? 0.08 * Math.abs(refMean) : 0.01;
  const windowSpan = 0.1 * span;

  // Pré-calcula média móvel à frente (~10% do percurso) para cada ponto i
  const movingMeans = new Array<number>(n);
  let right = 0;
  let runningSum = 0;
  for (let i = 0; i < n; i += 1) {
    const targetEnd = distances[i] + windowSpan;
    while (right < n && (distances[right] <= targetEnd || right - i < 3)) {
      runningSum += cofs[right];
      right += 1;
    }
    const count = right - i;
    movingMeans[i] = count > 0 ? runningSum / count : cofs[i];
    runningSum -= cofs[i];
  }

  const d15 = dMin + 0.15 * span;
  const d60 = dMin + 0.6 * span;

  // Último índice onde a janela de 10% ainda tem cobertura razoável
  const lastCheckIdx = Math.max(0, n - 2);

  for (let i = 0; i < n; i += 1) {
    const d = distances[i];
    if (d < d15) continue;
    if (d > d60) break;

    let allWithin = true;
    for (let j = i; j <= lastCheckIdx; j += 1) {
      if (Math.abs(movingMeans[j] - refMean) > tol) {
        allWithin = false;
        break;
      }
    }

    if (allWithin) {
      return i;
    }
  }

  // Fallback: 25% da distância total
  const d25 = dMin + 0.25 * span;
  for (let i = 0; i < n; i += 1) {
    if (distances[i] >= d25) {
      return i;
    }
  }
  return Math.min(n - 1, Math.floor(n * 0.25));
}

function computeFrictionWear(
  input: TribologyInput,
  params: ResolvedTribologyParams,
  warnings: AnalysisWarning[],
): {
  result: FrictionWearResult;
  pointCount: number;
  droppedCount: number;
  wasSorted: boolean;
} {
  const { pairs, droppedCount, wasSorted } = sanitizePairs(input.x, input.y);

  if (pairs.length < 2) {
    throw new Error(
      `São necessários pelo menos 2 pontos válidos para análise de atrito e desgaste ASTM G99 (encontrados: ${pairs.length}).`,
    );
  }

  let effectiveSpeedMs = params.slidingSpeedMs;
  if (effectiveSpeedMs <= 0) {
    warnings.push({
      level: 'error',
      code: 'INVALID_SLIDING_SPEED',
      message:
        'A velocidade de deslizamento v deve ser estritamente positiva (> 0 m/s). Usando 0,10 m/s como valor de segurança.',
    });
    effectiveSpeedMs = 0.1;
  }

  const validLoad = params.normalLoadN > 0;
  if (!validLoad) {
    warnings.push({
      level: 'error',
      code: 'INVALID_NORMAL_LOAD',
      message:
        'A carga normal F_N deve ser estritamente positiva (> 0 N). Verifique o parâmetro F_N antes de interpretar força de atrito ou taxa de desgaste.',
    });
  }

  const distances: number[] = [];
  const times: number[] = [];
  const cofs: number[] = [];
  const forces: number[] = [];

  for (let i = 0; i < pairs.length; i += 1) {
    const p = pairs[i];
    const distanceM =
      params.xAxisType === 'time_s' ? p.x * effectiveSpeedMs : p.x;
    const timeS =
      params.xAxisType === 'time_s' ? p.x : p.x / effectiveSpeedMs;

    let cof: number;
    let frictionForceN: number;
    if (params.yInputType === 'friction_force_N') {
      frictionForceN = p.y;
      cof = validLoad ? p.y / params.normalLoadN : 0;
    } else {
      cof = p.y;
      frictionForceN = validLoad ? p.y * params.normalLoadN : 0;
    }

    distances.push(distanceM);
    times.push(timeS);
    cofs.push(cof);
    forces.push(frictionForceN);
  }

  let steadyStateStartIndex = 0;
  if (
    params.steadyStateMode === 'manual' &&
    params.steadyStateStart !== undefined
  ) {
    const targetDist =
      params.xAxisType === 'time_s'
        ? params.steadyStateStart * effectiveSpeedMs
        : params.steadyStateStart;
    let found = pairs.length - 1;
    for (let i = 0; i < distances.length; i += 1) {
      if (distances[i] >= targetDist) {
        found = i;
        break;
      }
    }
    steadyStateStartIndex = found;
  } else {
    steadyStateStartIndex = detectSteadyStateStartIndex(distances, cofs);
  }

  const points: FrictionWearPoint[] = pairs.map((p, idx) => ({
    index: idx,
    originalIndex: p.originalIndex,
    rawX: p.x,
    distanceM: distances[idx],
    timeS: times[idx],
    cof: cofs[idx],
    frictionForceN: forces[idx],
    isSteadyState: idx >= steadyStateStartIndex,
  }));

  const steadyCofs = cofs.slice(steadyStateStartIndex);
  const initialCount = Math.max(1, Math.ceil(cofs.length * 0.05));
  const cofInitial = meanOf(cofs.slice(0, initialCount));

  const cofSteadyMean = meanOf(steadyCofs);
  const cofSteadyStd = sampleStdOf(steadyCofs, cofSteadyMean);
  const cofSteadyCvPct =
    Math.abs(cofSteadyMean) > 1e-12
      ? (cofSteadyStd / Math.abs(cofSteadyMean)) * 100
      : 0;
  const cofSteadyMin = Math.min(...steadyCofs);
  const cofSteadyMax = Math.max(...steadyCofs);

  const cofGlobalMean = meanOf(cofs);
  const cofGlobalMin = Math.min(...cofs);
  const cofGlobalMax = Math.max(...cofs);

  if (cofGlobalMin < 0 || cofGlobalMax > 2.0) {
    warnings.push({
      level: 'warning',
      code: 'OUT_OF_RANGE_COF',
      message: `Coeficiente de atrito fora da faixa física usual [0; 2,0] detectado (mín. = ${cofGlobalMin.toFixed(3)}, máx. = ${cofGlobalMax.toFixed(3)}). Verifique a tara da célula de carga e a carga normal F_N.`,
    });
  }

  if (cofSteadyCvPct > 15) {
    warnings.push({
      level: 'warning',
      code: 'HIGH_STEADY_STATE_CV',
      message: `Alta dispersão no regime estacionário (CV = ${cofSteadyCvPct.toFixed(1)}% > 15%), sugerindo possível fenômeno de stick-slip, vibração ou instabilidade de filme tribológico.`,
    });
  }

  const totalDistanceM =
    distances[distances.length - 1] - Math.min(0, distances[0]);
  const totalTimeS = times[times.length - 1] - Math.min(0, times[0]);
  const runInDistanceM = distances[steadyStateStartIndex];
  const runInTimeS = times[steadyStateStartIndex];

  let wear: WearRateResult | null = null;
  if (params.wearCalcMethod !== 'none') {
    let volumeMm3: number | null = null;
    let sphericalCapHeightMm: number | null = null;

    if (params.wearCalcMethod === 'mass_loss') {
      if (
        params.massLossMg !== undefined &&
        params.densityGCm3 !== undefined &&
        params.massLossMg >= 0 &&
        params.densityGCm3 > 0
      ) {
        volumeMm3 = params.massLossMg / params.densityGCm3;
      } else {
        warnings.push({
          level: 'warning',
          code: 'INCOMPLETE_MASS_LOSS_PARAMS',
          message:
            'Informe perda de massa Δm (≥ 0 mg) e densidade ρ (> 0 g/cm³) para calcular o volume desgastado e a taxa de Archard.',
        });
      }
    } else if (params.wearCalcMethod === 'ball_scar') {
      if (
        params.ballRadiusMm !== undefined &&
        params.scarDiameterMm !== undefined
      ) {
        const cap = computeSphericalCapVolumeMm3(
          params.ballRadiusMm,
          params.scarDiameterMm,
        );
        if (cap === null) {
          warnings.push({
            level: 'error',
            code: 'INVALID_BALL_SCAR_GEOMETRY',
            message: `Geometria inválida da calota esférica ASTM G99: exige 0 < d < 2R (recebido d = ${params.scarDiameterMm} mm, 2R = ${(2 * params.ballRadiusMm).toFixed(3)} mm).`,
          });
        } else {
          volumeMm3 = cap.volumeMm3;
          sphericalCapHeightMm = cap.heightMm;
        }
      } else {
        warnings.push({
          level: 'warning',
          code: 'INCOMPLETE_BALL_SCAR_PARAMS',
          message:
            'Informe o raio da esfera R (mm) e o diâmetro da cicatriz d (mm) para calcular o volume da calota esférica (ASTM G99).',
        });
      }
    } else if (params.wearCalcMethod === 'volume_direct') {
      if (params.wearVolumeMm3 !== undefined && params.wearVolumeMm3 >= 0) {
        volumeMm3 = params.wearVolumeMm3;
      } else {
        warnings.push({
          level: 'warning',
          code: 'INCOMPLETE_VOLUME_DIRECT_PARAMS',
          message:
            'Informe um volume desgastado direto V (≥ 0 mm³) para calcular a taxa de desgaste específico de Archard.',
        });
      }
    }

    const specificWearRateMm3Nm =
      volumeMm3 !== null && validLoad && totalDistanceM > 0
        ? volumeMm3 / (params.normalLoadN * totalDistanceM)
        : null;
    const { severityClass, severityLabel } = classifyWearRate(
      specificWearRateMm3Nm,
    );

    wear = {
      method: params.wearCalcMethod,
      volumeMm3,
      specificWearRateMm3Nm,
      severityClass,
      severityLabel,
      sphericalCapHeightMm,
    };
  }

  return {
    result: {
      points,
      totalDistanceM,
      totalTimeS,
      runInDistanceM,
      runInTimeS,
      steadyStateStartIndex,
      steadyStatePointCount: steadyCofs.length,
      cofInitial,
      cofSteadyMean,
      cofSteadyStd,
      cofSteadyCvPct,
      cofSteadyMin,
      cofSteadyMax,
      cofGlobalMean,
      cofGlobalMin,
      cofGlobalMax,
      wear,
    },
    pointCount: points.length,
    droppedCount,
    wasSorted,
  };
}

function inferTaylorMaterialHint(n: number): string {
  if (!Number.isFinite(n) || n <= 0) {
    return 'Fora de faixa física (n ≤ 0)';
  }
  if (n < 0.08) {
    return 'Abaixo da faixa típica de aço rápido (< 0,08)';
  }
  if (n <= 0.2) {
    return 'Faixa típica de aço rápido / HSS (0,08–0,20)';
  }
  if (n <= 0.45) {
    return 'Faixa típica de metal duro / carbeto (0,20–0,45)';
  }
  if (n <= 0.7) {
    return 'Faixa típica de cerâmica / cermet (0,40–0,70)';
  }
  return 'Acima da faixa típica de ferramentas de corte (> 0,70)';
}

function computeTaylorLife(
  input: TribologyInput,
  params: ResolvedTribologyParams,
  warnings: AnalysisWarning[],
): {
  result: TaylorLifeResult;
  pointCount: number;
  droppedCount: number;
  wasSorted: boolean;
} {
  const len = Math.min(input.x.length, input.y.length);
  let droppedCount = Math.abs(input.x.length - input.y.length);

  const validPairs: Array<{
    speed: number;
    life: number;
    originalIndex: number;
  }> = [];

  for (let i = 0; i < len; i += 1) {
    const xi = input.x[i];
    const yi = input.y[i];
    const speed = params.xColumnType === 'speed_m_min' ? xi : yi;
    const life = params.xColumnType === 'speed_m_min' ? yi : xi;

    if (
      !Number.isFinite(speed) ||
      !Number.isFinite(life) ||
      speed <= 0 ||
      life <= 0
    ) {
      droppedCount += 1;
      continue;
    }
    validPairs.push({ speed, life, originalIndex: i });
  }

  if (validPairs.length < 3) {
    throw new Error(
      `São necessários pelo menos 3 pontos válidos com V_c > 0 e T > 0 para o ajuste de Taylor (encontrados: ${validPairs.length}).`,
    );
  }

  let wasSorted = false;
  for (let i = 1; i < validPairs.length; i += 1) {
    if (validPairs[i].life < validPairs[i - 1].life) {
      wasSorted = true;
      break;
    }
  }
  if (wasSorted) {
    validPairs.sort(
      (a, b) => a.life - b.life || a.originalIndex - b.originalIndex,
    );
  }

  const lnT = validPairs.map((p) => Math.log(p.life));
  const lnV = validPairs.map((p) => Math.log(p.speed));

  const fit = linearRegression(lnT, lnV);
  const taylorN = -fit.slope;
  const taylorNStdErr = fit.slopeStandardError;
  const taylorC = Math.exp(fit.intercept);

  const v15MMin = taylorC * Math.pow(15, -taylorN);
  const v60MMin = taylorC * Math.pow(60, -taylorN);
  const vTargetMMin = taylorC * Math.pow(params.targetLifeMin, -taylorN);

  const points: TaylorLifePoint[] = validPairs.map((p, idx) => ({
    index: idx,
    cuttingSpeedMMin: p.speed,
    toolLifeMin: p.life,
    lnSpeed: lnV[idx],
    lnLife: lnT[idx],
    predictedSpeedMMin: taylorC * Math.pow(p.life, -taylorN),
    predictedLifeMin:
      Math.abs(taylorN) > 1e-9
        ? Math.pow(taylorC / p.speed, 1 / taylorN)
        : Number.NaN,
  }));

  // Curva ajustada suave espaçada logaritmicamente em T
  const minLife = validPairs[0].life;
  const maxLife = validPairs[validPairs.length - 1].life;
  const curveSteps = 60;
  const curveLifeMin: number[] = [];
  const curveSpeedMMin: number[] = [];
  const logMin = Math.log(minLife);
  const logMax = Math.log(maxLife);
  for (let i = 0; i < curveSteps; i += 1) {
    const frac = curveSteps > 1 ? i / (curveSteps - 1) : 0;
    const tVal = Math.exp(logMin + frac * (logMax - logMin));
    curveLifeMin.push(tVal);
    curveSpeedMMin.push(taylorC * Math.pow(tVal, -taylorN));
  }

  if (taylorN <= 0 || taylorN > 0.8) {
    warnings.push({
      level: 'warning',
      code: 'TAYLOR_N_OUT_OF_RANGE',
      message: `Expoente de Taylor n = ${taylorN.toFixed(3)} fora da faixa física típica de usinagem (aço rápido: 0,08–0,20; metal duro: 0,20–0,45; cerâmica: 0,40–0,70). Verifique a ordem das colunas V_c e T.`,
    });
  }

  if (fit.r2 < 0.95) {
    warnings.push({
      level: 'warning',
      code: 'LOW_TAYLOR_R2',
      message: `Coeficiente de determinação baixo no ajuste de Taylor (R² = ${fit.r2.toFixed(4)} < 0,95). Possível mudança de mecanismo de desgaste ou dispersão experimental elevada.`,
    });
  }

  return {
    result: {
      points,
      taylorN,
      taylorNStdErr,
      taylorC,
      r2: fit.r2,
      rmseLnV: fit.rmse,
      v15MMin,
      v60MMin,
      targetLifeMin: params.targetLifeMin,
      vTargetMMin,
      curveLifeMin,
      curveSpeedMMin,
      materialRangeHint: inferTaylorMaterialHint(taylorN),
    },
    pointCount: points.length,
    droppedCount,
    wasSorted,
  };
}

function interpolateVbAtTime(
  points: readonly FlankWearPoint[],
  targetTime: number,
): number {
  if (targetTime <= points[0].timeMin) return points[0].vbMm;
  const last = points[points.length - 1];
  if (targetTime >= last.timeMin) return last.vbMm;

  for (let i = 0; i < points.length - 1; i += 1) {
    const p0 = points[i];
    const p1 = points[i + 1];
    if (targetTime >= p0.timeMin && targetTime <= p1.timeMin) {
      const dt = p1.timeMin - p0.timeMin;
      if (dt <= 0) return p0.vbMm;
      const frac = (targetTime - p0.timeMin) / dt;
      return p0.vbMm + frac * (p1.vbMm - p0.vbMm);
    }
  }
  return last.vbMm;
}

function computeFlankWear(
  input: TribologyInput,
  params: ResolvedTribologyParams,
  warnings: AnalysisWarning[],
): {
  result: FlankWearResult;
  pointCount: number;
  droppedCount: number;
  wasSorted: boolean;
} {
  const { pairs, droppedCount, wasSorted } = sanitizePairs(input.x, input.y);

  if (pairs.length < 2) {
    throw new Error(
      `São necessários pelo menos 2 pontos válidos para análise de desgaste de flanco V_B (encontrados: ${pairs.length}).`,
    );
  }

  const points: FlankWearPoint[] = pairs.map((p, idx) => ({
    index: idx,
    timeMin: p.x,
    vbMm: p.y,
  }));

  const vbCrit = params.vbCriterionMm;
  let criterionReached = false;
  let toolLifeMin: number | null = null;

  if (points[0].vbMm >= vbCrit) {
    criterionReached = true;
    toolLifeMin = points[0].timeMin;
  } else {
    for (let i = 0; i < points.length - 1; i += 1) {
      const p0 = points[i];
      const p1 = points[i + 1];
      if (p0.vbMm < vbCrit && p1.vbMm >= vbCrit) {
        const dVb = p1.vbMm - p0.vbMm;
        const frac = dVb > 0 ? (vbCrit - p0.vbMm) / dVb : 0;
        toolLifeMin = p0.timeMin + frac * (p1.timeMin - p0.timeMin);
        criterionReached = true;
        break;
      }
    }
  }

  const maxVbMm = Math.max(...points.map((p) => p.vbMm));
  const maxTimeMin = points[points.length - 1].timeMin;

  if (!criterionReached) {
    warnings.push({
      level: 'warning',
      code: 'VB_CRITERION_NOT_REACHED',
      message: `A curva experimental atingiu no máximo V_B = ${maxVbMm.toFixed(3)} mm e não alcançou o critério de fim de vida V_B,crit = ${vbCrit.toFixed(2)} mm. A vida de ferramenta não foi extrapolada.`,
    });
  }

  // Taxa linear de desgaste dV_B/dt (µm/min) entre 20% e 80% do percurso até o critério
  const tStart = points[0].timeMin;
  const tRef = toolLifeMin ?? maxTimeMin;
  const tSpan = tRef - tStart;
  let linearWearRateUmMin: number | null = null;
  let linearRegionTimeRange: [number, number] | null = null;

  if (tSpan > 0) {
    const t20 = tStart + 0.2 * tSpan;
    const t80 = tStart + 0.8 * tSpan;
    linearRegionTimeRange = [t20, t80];

    const regTimes: number[] = [];
    const regVbs: number[] = [];
    for (let i = 0; i < points.length; i += 1) {
      const pt = points[i];
      if (pt.timeMin >= t20 && pt.timeMin <= t80) {
        regTimes.push(pt.timeMin);
        regVbs.push(pt.vbMm);
      }
    }

    if (regTimes.length >= 3) {
      try {
        const fit = linearRegression(regTimes, regVbs);
        linearWearRateUmMin = fit.slope * 1000;
      } catch {
        const vb20 = interpolateVbAtTime(points, t20);
        const vb80 = interpolateVbAtTime(points, t80);
        linearWearRateUmMin = ((vb80 - vb20) / (t80 - t20)) * 1000;
      }
    } else {
      const vb20 = interpolateVbAtTime(points, t20);
      const vb80 = interpolateVbAtTime(points, t80);
      linearWearRateUmMin = ((vb80 - vb20) / (t80 - t20)) * 1000;
    }
  }

  return {
    result: {
      points,
      vbCriterionMm: vbCrit,
      cuttingSpeedMMin: params.cuttingSpeedMMin ?? null,
      criterionReached,
      toolLifeMin,
      maxVbMm,
      maxTimeMin,
      linearWearRateUmMin,
      linearRegionTimeRange,
    },
    pointCount: points.length,
    droppedCount,
    wasSorted,
  };
}

/**
 * Motor matemático puro do módulo de Tribologia & Usinagem.
 * Suporta ASTM G99 (atrito, running-in e Archard) e ISO 3685 (Taylor e desgaste de flanco V_B).
 */
export function computeTribology(
  input: TribologyInput,
  params?: TribologyParams,
): TribologyResult {
  const resolvedParams = resolveTribologyParams(params);
  const warnings: AnalysisWarning[] = [];

  if (resolvedParams.mode === 'friction_wear') {
    const { result, pointCount, droppedCount, wasSorted } = computeFrictionWear(
      input,
      resolvedParams,
      warnings,
    );
    return {
      mode: 'friction_wear',
      frictionWear: result,
      taylorLife: null,
      flankWear: null,
      resolvedParams,
      pointCount,
      droppedCount,
      wasSorted,
      warnings,
    };
  }

  if (resolvedParams.mode === 'taylor_life') {
    const { result, pointCount, droppedCount, wasSorted } = computeTaylorLife(
      input,
      resolvedParams,
      warnings,
    );
    return {
      mode: 'taylor_life',
      frictionWear: null,
      taylorLife: result,
      flankWear: null,
      resolvedParams,
      pointCount,
      droppedCount,
      wasSorted,
      warnings,
    };
  }

  const { result, pointCount, droppedCount, wasSorted } = computeFlankWear(
    input,
    resolvedParams,
    warnings,
  );
  return {
    mode: 'flank_wear',
    frictionWear: null,
    taylorLife: null,
    flankWear: result,
    resolvedParams,
    pointCount,
    droppedCount,
    wasSorted,
    warnings,
  };
}
