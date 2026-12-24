import type { AnalysisWarning } from '../../core/types/index.ts';
import {
  defaultElectromagParams,
  type ArrheniusCondResult,
  type ArrheniusCurvePoint,
  type ArrheniusPoint,
  type ArrheniusProcessedPoint,
  type ConductivityUnit,
  type ElectromagInput,
  type ElectromagParams,
  type ElectromagResult,
  type HysteresisMHResult,
  type HysteresisPoint,
  type HysteresisProcessedPoint,
  type IvCurrentUnit,
  type IvCurveFitPoint,
  type IvCurveResult,
  type IvPoint,
  type IvProcessedPoint,
  type IvVoltageUnit,
  type MagneticClassification,
  type MagneticFieldUnit,
  type ResolvedElectromagParams,
} from './schema.ts';

/** Constante de Boltzmann $k_B$ (CODATA 2018) em eV/K. */
export const KB_EV_PER_K = 8.617333262e-5;

/** Constante universal dos gases $R$ (CODATA 2018) em J/(mol·K). */
export const GAS_CONSTANT_R = 8.314462618;

/** Fator de conversão $1\text{ A/m} = 4\pi \times 10^{-3}\text{ Oe}$. */
const AM_TO_OE = 4 * Math.PI * 1e-3;

interface OlsFit {
  valid: boolean;
  slope: number;
  slopeStdErr: number;
  intercept: number;
  interceptStdErr: number;
  r2: number;
  rmse: number;
  dof: number;
}

/** Regressão linear simples por mínimos quadrados ordinários ($y = a + b x$). */
function fitOls(xs: readonly number[], ys: readonly number[]): OlsFit {
  const n = Math.min(xs.length, ys.length);
  if (n < 2) {
    return {
      valid: false,
      slope: Number.NaN,
      slopeStdErr: Number.NaN,
      intercept: Number.NaN,
      interceptStdErr: Number.NaN,
      r2: Number.NaN,
      rmse: Number.NaN,
      dof: 0,
    };
  }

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

  if (sxx <= 0 || !Number.isFinite(sxx)) {
    return {
      valid: false,
      slope: Number.NaN,
      slopeStdErr: Number.NaN,
      intercept: Number.NaN,
      interceptStdErr: Number.NaN,
      r2: Number.NaN,
      rmse: Number.NaN,
      dof: Math.max(0, n - 2),
    };
  }

  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;

  let ssr = 0;
  for (let i = 0; i < n; i++) {
    const resid = ys[i] - (intercept + slope * xs[i]);
    ssr += resid * resid;
  }

  const r2 = syy > 0 ? Math.max(0, Math.min(1, 1 - ssr / syy)) : 1;
  const rmse = Math.sqrt(ssr / n);
  const dof = Math.max(0, n - 2);

  let slopeStdErr = Number.NaN;
  let interceptStdErr = Number.NaN;
  if (dof > 0) {
    const s2 = ssr / dof;
    slopeStdErr = Math.sqrt(s2 / sxx);
    interceptStdErr = Math.sqrt(s2 * (1 / n + (meanX * meanX) / sxx));
  } else {
    slopeStdErr = 0;
    interceptStdErr = 0;
  }

  return {
    valid: Number.isFinite(slope) && Number.isFinite(intercept),
    slope,
    slopeStdErr,
    intercept,
    interceptStdErr,
    r2,
    rmse,
    dof,
  };
}

/** Converte tensão da unidade de entrada para Volts (V). */
export function voltageToVolts(value: number, unit: IvVoltageUnit): number {
  return unit === 'mV' ? value * 1e-3 : value;
}

/** Converte tensão de Volts (V) para a unidade de entrada. */
export function voltsToVoltageUnit(valueV: number, unit: IvVoltageUnit): number {
  return unit === 'mV' ? valueV * 1e3 : valueV;
}

/** Converte corrente da unidade de entrada para Amperes (A). */
export function currentToAmps(value: number, unit: IvCurrentUnit): number {
  switch (unit) {
    case 'A':
      return value;
    case 'mA':
      return value * 1e-3;
    case 'uA':
      return value * 1e-6;
  }
}

/** Converte corrente de Amperes (A) para a unidade de entrada. */
export function ampsToCurrentUnit(valueA: number, unit: IvCurrentUnit): number {
  switch (unit) {
    case 'A':
      return valueA;
    case 'mA':
      return valueA * 1e3;
    case 'uA':
      return valueA * 1e6;
  }
}

/** Converte condutividade da unidade de entrada para S/cm. */
export function conductivityToSCm(value: number, unit: ConductivityUnit): number {
  switch (unit) {
    case 'S/cm':
      return value;
    case 'S/m':
      return value * 1e-2;
    case 'mS/cm':
      return value * 1e-3;
  }
}

/** Converte campo magnético $H$ para Oersted (Oe) para classificação magnética. */
export function fieldToOe(value: number, unit: MagneticFieldUnit): number {
  switch (unit) {
    case 'Oe':
      return value;
    case 'kOe':
      return value * 1e3;
    case 'A/m':
      return value * AM_TO_OE;
    case 'kA/m':
      return value * AM_TO_OE * 1e3;
    case 'T':
      return value * 1e4;
  }
}

/** Classifica material magnético pela coercividade $H_c$ em Oe. */
export function classifyMagneticMaterial(hcInOe: number | null): {
  classification: MagneticClassification;
  label: string;
} {
  if (hcInOe === null || !Number.isFinite(hcInOe) || hcInOe < 0) {
    return { classification: 'unknown', label: 'Indeterminado' };
  }
  if (hcInOe < 12.5) {
    return { classification: 'soft', label: 'Magnético Mole' };
  }
  if (hcInOe <= 125) {
    return { classification: 'semihard', label: 'Semiduro / Intermediário' };
  }
  return { classification: 'hard', label: 'Magnético Duro' };
}

/** Resolve parâmetros parciais preenchendo todos os padrões do módulo `electromag`. */
export function resolveElectromagParams(
  params?: ElectromagParams,
): ResolvedElectromagParams {
  return {
    mode: params?.mode ?? defaultElectromagParams.mode,
    ivModel: params?.ivModel ?? defaultElectromagParams.ivModel,
    voltageUnit: params?.voltageUnit ?? defaultElectromagParams.voltageUnit,
    currentUnit: params?.currentUnit ?? defaultElectromagParams.currentUnit,
    sampleLengthCm:
      params?.sampleLengthCm !== undefined && Number.isFinite(params.sampleLengthCm)
        ? params.sampleLengthCm
        : defaultElectromagParams.sampleLengthCm,
    sampleAreaCm2:
      params?.sampleAreaCm2 !== undefined && Number.isFinite(params.sampleAreaCm2)
        ? params.sampleAreaCm2
        : defaultElectromagParams.sampleAreaCm2,
    varistorMinCurrentMa:
      params?.varistorMinCurrentMa !== undefined &&
      Number.isFinite(params.varistorMinCurrentMa) &&
      params.varistorMinCurrentMa > 0
        ? params.varistorMinCurrentMa
        : defaultElectromagParams.varistorMinCurrentMa,
    referenceCurrentMa:
      params?.referenceCurrentMa !== undefined &&
      Number.isFinite(params.referenceCurrentMa) &&
      params.referenceCurrentMa > 0
        ? params.referenceCurrentMa
        : defaultElectromagParams.referenceCurrentMa,
    tempUnit: params?.tempUnit ?? defaultElectromagParams.tempUnit,
    condUnit: params?.condUnit ?? defaultElectromagParams.condUnit,
    arrheniusForm: params?.arrheniusForm ?? defaultElectromagParams.arrheniusForm,
    fieldUnit: params?.fieldUnit ?? defaultElectromagParams.fieldUnit,
    magUnit: params?.magUnit ?? defaultElectromagParams.magUnit,
    curveType: params?.curveType ?? defaultElectromagParams.curveType,
  };
}

// ============================================================================
// Modo 1: Curva I–V (Ôhmico / Varistor)
// ============================================================================

export interface IvCurveComputation {
  result: IvCurveResult;
  pointCount: number;
  droppedCount: number;
  wasSorted: boolean;
  warnings: AnalysisWarning[];
}

export function computeIvCurve(
  rawPoints: readonly IvPoint[],
  params: ResolvedElectromagParams,
): IvCurveComputation {
  const warnings: AnalysisWarning[] = [];
  const clean: Array<{ originalIndex: number; voltage: number; current: number }> = [];
  let droppedCount = 0;

  for (let i = 0; i < rawPoints.length; i++) {
    const pt = rawPoints[i];
    if (pt && Number.isFinite(pt.voltage) && Number.isFinite(pt.current)) {
      clean.push({ originalIndex: i, voltage: pt.voltage, current: pt.current });
    } else {
      droppedCount++;
    }
  }

  let wasSorted = false;
  for (let i = 1; i < clean.length; i++) {
    if (clean[i].voltage < clean[i - 1].voltage) {
      wasSorted = true;
      break;
    }
  }
  if (wasSorted) {
    clean.sort((a, b) => a.voltage - b.voltage);
  }

  const basePoints: IvProcessedPoint[] = clean.map((pt, idx) => {
    const voltageV = voltageToVolts(pt.voltage, params.voltageUnit);
    const currentA = currentToAmps(pt.current, params.currentUnit);
    return {
      index: idx,
      originalIndex: pt.originalIndex,
      voltage: pt.voltage,
      current: pt.current,
      voltageV,
      currentA,
      currentMa: currentA * 1e3,
      inFitWindow: false,
      predictedCurrent: null,
      residualCurrent: null,
    };
  });

  if (params.ivModel === 'ohmic') {
    const n = basePoints.length;
    if (n < 3) {
      warnings.push({
        level: 'error',
        code: 'IV_OHMIC_INSUFFICIENT_POINTS',
        message: `São necessários pelo menos 3 pontos válidos para o ajuste ôhmico (recebido: ${n}).`,
      });
    }

    const xs = basePoints.map((p) => p.voltageV);
    const ys = basePoints.map((p) => p.currentA);
    const fit = n >= 2 ? fitOls(xs, ys) : fitOls([], []);

    const valid = n >= 3 && fit.valid;
    const conductanceS = fit.valid ? fit.slope : null;
    const conductanceSStdErr = fit.valid ? fit.slopeStdErr : null;
    const interceptCurrentA = fit.valid ? fit.intercept : null;
    const interceptCurrentAStdErr = fit.valid ? fit.interceptStdErr : null;

    const resistanceOhm =
      conductanceS !== null && conductanceS !== 0 ? 1 / conductanceS : null;
    const resistanceOhmStdErr =
      conductanceS !== null &&
      conductanceS !== 0 &&
      conductanceSStdErr !== null &&
      Number.isFinite(conductanceSStdErr)
        ? conductanceSStdErr / (conductanceS * conductanceS)
        : null;

    if (fit.valid && (resistanceOhm === null || resistanceOhm <= 0)) {
      warnings.push({
        level: 'warning',
        code: 'IV_OHMIC_NON_POSITIVE_RESISTANCE',
        message:
          'A resistência ajustada é nula ou negativa (R ≤ 0 Ω). Verifique a polaridade e os dados experimentais.',
      });
    }

    if (valid && fit.r2 < 0.98) {
      warnings.push({
        level: 'warning',
        code: 'IV_OHMIC_LOW_R2',
        message: `Ajuste linear com R² = ${fit.r2.toFixed(4)} (< 0,98), sugerindo comportamento não-ôhmico (considere o modelo de Varistor).`,
      });
    }

    let resistivityOhmCm: number | null = null;
    let resistivityOhmCmStdErr: number | null = null;
    let conductivitySCm: number | null = null;
    let conductivitySCmStdErr: number | null = null;

    if (
      resistanceOhm !== null &&
      resistanceOhm > 0 &&
      params.sampleLengthCm > 0 &&
      params.sampleAreaCm2 > 0
    ) {
      const geomFactor = params.sampleAreaCm2 / params.sampleLengthCm;
      resistivityOhmCm = resistanceOhm * geomFactor;
      resistivityOhmCmStdErr =
        resistanceOhmStdErr !== null ? resistanceOhmStdErr * geomFactor : null;
      conductivitySCm = 1 / resistivityOhmCm;
      conductivitySCmStdErr =
        resistivityOhmCmStdErr !== null
          ? resistivityOhmCmStdErr / (resistivityOhmCm * resistivityOhmCm)
          : null;
    }

    for (const pt of basePoints) {
      pt.inFitWindow = true;
      if (fit.valid) {
        const predA = fit.intercept + fit.slope * pt.voltageV;
        const predInUnit = ampsToCurrentUnit(predA, params.currentUnit);
        pt.predictedCurrent = predInUnit;
        pt.residualCurrent = pt.current - predInUnit;
      }
    }

    const curvePoints: IvCurveFitPoint[] = [];
    if (fit.valid && basePoints.length >= 2) {
      const vMin = basePoints[0].voltageV;
      const vMax = basePoints[basePoints.length - 1].voltageV;
      const steps = 60;
      for (let i = 0; i <= steps; i++) {
        const vV = vMin + ((vMax - vMin) * i) / steps;
        const iA = fit.intercept + fit.slope * vV;
        curvePoints.push({
          voltageV: vV,
          currentA: iA,
          voltage: voltsToVoltageUnit(vV, params.voltageUnit),
          current: ampsToCurrentUnit(iA, params.currentUnit),
        });
      }
    }

    const equationText = fit.valid
      ? `I(A) = ${fit.slope.toExponential(4)}·V ${fit.intercept >= 0 ? '+' : '−'} ${Math.abs(fit.intercept).toExponential(3)}`
      : 'Ajuste indisponível';

    return {
      result: {
        valid,
        ivModel: 'ohmic',
        voltageUnit: params.voltageUnit,
        currentUnit: params.currentUnit,
        sampleLengthCm: params.sampleLengthCm,
        sampleAreaCm2: params.sampleAreaCm2,
        fitPointCount: n,
        dof: fit.dof,
        r2: fit.r2,
        rmse: fit.rmse,
        equationText,
        conductanceS,
        conductanceSStdErr,
        resistanceOhm,
        resistanceOhmStdErr,
        interceptCurrentA,
        interceptCurrentAStdErr,
        resistivityOhmCm,
        resistivityOhmCmStdErr,
        conductivitySCm,
        conductivitySCmStdErr,
        alpha: null,
        alphaStdErr: null,
        log10K: null,
        log10KStdErr: null,
        varistorK: null,
        referenceCurrentMa: params.referenceCurrentMa,
        breakdownVoltageV: null,
        breakdownFieldVmm: null,
        points: basePoints,
        curvePoints,
      },
      pointCount: n,
      droppedCount,
      wasSorted,
      warnings,
    };
  }

  // --- Modelo `'varistor'`: log10(I_mA) = log10(K) + alpha * log10(V) ---
  const fitIndices: number[] = [];
  const logV: number[] = [];
  const logIma: number[] = [];

  for (let i = 0; i < basePoints.length; i++) {
    const pt = basePoints[i];
    if (pt.voltageV > 0 && pt.currentMa >= params.varistorMinCurrentMa && pt.currentMa > 0) {
      pt.inFitWindow = true;
      fitIndices.push(i);
      logV.push(Math.log10(pt.voltageV));
      logIma.push(Math.log10(pt.currentMa));
    }
  }

  const fitCount = fitIndices.length;
  if (fitCount < 3) {
    warnings.push({
      level: 'error',
      code: 'IV_VARISTOR_INSUFFICIENT_POINTS',
      message: `Menos de 3 pontos na janela de ruptura (V > 0 e I ≥ ${params.varistorMinCurrentMa} mA; encontrados: ${fitCount}).`,
    });
  }

  const fit = fitCount >= 2 ? fitOls(logV, logIma) : fitOls([], []);
  const valid = fitCount >= 3 && fit.valid;

  const alpha = fit.valid ? fit.slope : null;
  const alphaStdErr = fit.valid ? fit.slopeStdErr : null;
  const log10K = fit.valid ? fit.intercept : null;
  const log10KStdErr = fit.valid ? fit.interceptStdErr : null;
  const varistorK = log10K !== null ? Math.pow(10, log10K) : null;

  const breakdownVoltageV =
    alpha !== null &&
    log10K !== null &&
    alpha !== 0 &&
    params.referenceCurrentMa > 0
      ? Math.pow(10, (Math.log10(params.referenceCurrentMa) - log10K) / alpha)
      : null;

  const breakdownFieldVmm =
    breakdownVoltageV !== null &&
    Number.isFinite(breakdownVoltageV) &&
    params.sampleLengthCm > 0
      ? breakdownVoltageV / (params.sampleLengthCm * 10)
      : null;

  if (valid && fit.r2 < 0.95) {
    warnings.push({
      level: 'warning',
      code: 'IV_VARISTOR_LOW_R2',
      message: `Ajuste log–log do varistor com R² = ${fit.r2.toFixed(4)} (< 0,95). Verifique a janela de corrente mínima de ruptura.`,
    });
  }

  if (valid && alpha !== null && alpha < 2) {
    warnings.push({
      level: 'warning',
      code: 'IV_VARISTOR_LOW_ALPHA',
      message: `Coeficiente de não-linearidade α = ${alpha.toFixed(2)} (< 2), indicando comportamento próximo ao ôhmico.`,
    });
  }

  for (const pt of basePoints) {
    if (fit.valid && pt.voltageV > 0 && log10K !== null && alpha !== null) {
      const predLogIma = log10K + alpha * Math.log10(pt.voltageV);
      const predA = Math.pow(10, predLogIma) * 1e-3;
      const predInUnit = ampsToCurrentUnit(predA, params.currentUnit);
      pt.predictedCurrent = predInUnit;
      pt.residualCurrent = pt.current - predInUnit;
    }
  }

  const curvePoints: IvCurveFitPoint[] = [];
  if (fit.valid && fitIndices.length >= 2 && log10K !== null && alpha !== null) {
    const vMin = basePoints[fitIndices[0]].voltageV;
    const vMax = basePoints[fitIndices[fitIndices.length - 1]].voltageV;
    const steps = 60;
    for (let i = 0; i <= steps; i++) {
      const vV = vMin + ((vMax - vMin) * i) / steps;
      const predLogIma = log10K + alpha * Math.log10(vV);
      const iA = Math.pow(10, predLogIma) * 1e-3;
      curvePoints.push({
        voltageV: vV,
        currentA: iA,
        voltage: voltsToVoltageUnit(vV, params.voltageUnit),
        current: ampsToCurrentUnit(iA, params.currentUnit),
      });
    }
  }

  const equationText =
    fit.valid && alpha !== null && log10K !== null
      ? `log10(I_mA) = ${log10K.toFixed(4)} + ${alpha.toFixed(3)}·log10(V)`
      : 'Ajuste indisponível';

  return {
    result: {
      valid,
      ivModel: 'varistor',
      voltageUnit: params.voltageUnit,
      currentUnit: params.currentUnit,
      sampleLengthCm: params.sampleLengthCm,
      sampleAreaCm2: params.sampleAreaCm2,
      fitPointCount: fitCount,
      dof: fit.dof,
      r2: fit.r2,
      rmse: fit.rmse,
      equationText,
      conductanceS: null,
      conductanceSStdErr: null,
      resistanceOhm: null,
      resistanceOhmStdErr: null,
      interceptCurrentA: null,
      interceptCurrentAStdErr: null,
      resistivityOhmCm: null,
      resistivityOhmCmStdErr: null,
      conductivitySCm: null,
      conductivitySCmStdErr: null,
      alpha,
      alphaStdErr,
      log10K,
      log10KStdErr,
      varistorK,
      referenceCurrentMa: params.referenceCurrentMa,
      breakdownVoltageV,
      breakdownFieldVmm,
      points: basePoints,
      curvePoints,
    },
    pointCount: basePoints.length,
    droppedCount,
    wasSorted,
    warnings,
  };
}

// ============================================================================
// Modo 2: Condutividade Arrhenius
// ============================================================================

export interface ArrheniusCondComputation {
  result: ArrheniusCondResult;
  pointCount: number;
  droppedCount: number;
  wasSorted: boolean;
  warnings: AnalysisWarning[];
}

export function computeArrheniusCond(
  rawPoints: readonly ArrheniusPoint[],
  params: ResolvedElectromagParams,
): ArrheniusCondComputation {
  const warnings: AnalysisWarning[] = [];
  const clean: Array<{
    originalIndex: number;
    temp: number;
    tempK: number;
    conductivity: number;
    conductivitySCm: number;
  }> = [];
  let droppedCount = 0;

  for (let i = 0; i < rawPoints.length; i++) {
    const pt = rawPoints[i];
    if (!pt || !Number.isFinite(pt.temp) || !Number.isFinite(pt.conductivity)) {
      droppedCount++;
      continue;
    }
    const tempK = params.tempUnit === 'C' ? pt.temp + 273.15 : pt.temp;
    const condSCm = conductivityToSCm(pt.conductivity, params.condUnit);
    if (tempK <= 0 || condSCm <= 0) {
      droppedCount++;
      continue;
    }
    clean.push({
      originalIndex: i,
      temp: pt.temp,
      tempK,
      conductivity: pt.conductivity,
      conductivitySCm: condSCm,
    });
  }

  let wasSorted = false;
  for (let i = 1; i < clean.length; i++) {
    if (clean[i].tempK < clean[i - 1].tempK) {
      wasSorted = true;
      break;
    }
  }
  if (wasSorted) {
    clean.sort((a, b) => a.tempK - b.tempK);
  }

  const n = clean.length;
  if (n < 3) {
    warnings.push({
      level: 'error',
      code: 'ARRHENIUS_INSUFFICIENT_POINTS',
      message: `São necessários pelo menos 3 pontos válidos (T_K > 0 e σ > 0) para o ajuste de Arrhenius (recebido: ${n}).`,
    });
  }

  const xs: number[] = [];
  const ys: number[] = [];
  const points: ArrheniusProcessedPoint[] = clean.map((pt, idx) => {
    const invTempK = 1 / pt.tempK;
    const lnY =
      params.arrheniusForm === 'sigma_T'
        ? Math.log(pt.conductivitySCm * pt.tempK)
        : Math.log(pt.conductivitySCm);
    xs.push(invTempK);
    ys.push(lnY);
    return {
      index: idx,
      originalIndex: pt.originalIndex,
      temp: pt.temp,
      tempK: pt.tempK,
      conductivity: pt.conductivity,
      conductivitySCm: pt.conductivitySCm,
      invTempK,
      invTemp1000K: 1000 / pt.tempK,
      lnY,
      predictedLnY: null,
      residualLnY: null,
    };
  });

  const fit = n >= 2 ? fitOls(xs, ys) : fitOls([], []);
  const valid = n >= 3 && fit.valid;

  const eaEv = fit.valid ? -fit.slope * KB_EV_PER_K : Number.NaN;
  const eaEvStdErr = fit.valid ? fit.slopeStdErr * KB_EV_PER_K : Number.NaN;
  const eaKjMol = fit.valid ? (-fit.slope * GAS_CONSTANT_R) / 1000 : Number.NaN;
  const eaKjMolStdErr = fit.valid
    ? (fit.slopeStdErr * GAS_CONSTANT_R) / 1000
    : Number.NaN;
  const sigma0 = fit.valid ? Math.exp(fit.intercept) : Number.NaN;
  const preExponentialUnit =
    params.arrheniusForm === 'sigma_T' ? 'S·K/cm' : 'S/cm';

  if (valid && eaEv <= 0) {
    warnings.push({
      level: 'warning',
      code: 'ARRHENIUS_NON_POSITIVE_EA',
      message: `Energia de ativação não positiva (E_a = ${eaEv.toFixed(4)} eV), indicando comportamento metálico (condutividade decresce com T), não termicamente ativado.`,
    });
  }

  if (valid && fit.r2 < 0.98) {
    warnings.push({
      level: 'warning',
      code: 'ARRHENIUS_LOW_R2',
      message: `Ajuste de Arrhenius com R² = ${fit.r2.toFixed(4)} (< 0,98), sugerindo possível mudança de mecanismo de condução com a temperatura.`,
    });
  }

  for (const pt of points) {
    if (fit.valid) {
      const pred = fit.intercept + fit.slope * pt.invTempK;
      pt.predictedLnY = pred;
      pt.residualLnY = pt.lnY - pred;
    }
  }

  const curvePoints: ArrheniusCurvePoint[] = [];
  if (fit.valid && points.length >= 2) {
    const xMin = Math.min(...xs);
    const xMax = Math.max(...xs);
    const steps = 60;
    for (let i = 0; i <= steps; i++) {
      const invT = xMin + ((xMax - xMin) * i) / steps;
      const lnY = fit.intercept + fit.slope * invT;
      curvePoints.push({
        invTempK: invT,
        invTemp1000K: invT * 1000,
        tempK: 1 / invT,
        lnY,
      });
    }
  }

  const lhs = params.arrheniusForm === 'sigma_T' ? 'ln(σ·T)' : 'ln(σ)';
  const equationText = fit.valid
    ? `${lhs} = ${fit.intercept.toFixed(4)} ${fit.slope >= 0 ? '+' : '−'} ${Math.abs(fit.slope).toFixed(2)}·(1/T)`
    : 'Ajuste indisponível';

  return {
    result: {
      valid,
      tempUnit: params.tempUnit,
      condUnit: params.condUnit,
      arrheniusForm: params.arrheniusForm,
      interceptA: fit.intercept,
      interceptAStdErr: fit.interceptStdErr,
      slopeB: fit.slope,
      slopeBStdErr: fit.slopeStdErr,
      activationEnergyEv: eaEv,
      activationEnergyEvStdErr: eaEvStdErr,
      activationEnergyKjMol: eaKjMol,
      activationEnergyKjMolStdErr: eaKjMolStdErr,
      preExponentialSigma0: sigma0,
      preExponentialUnit,
      r2: fit.r2,
      rmse: fit.rmse,
      dof: fit.dof,
      equationText,
      points,
      curvePoints,
    },
    pointCount: n,
    droppedCount,
    wasSorted,
    warnings,
  };
}

// ============================================================================
// Modo 3: Laço de Histerese Magnética (M–H / B–H)
// ============================================================================

export interface HysteresisMHComputation {
  result: HysteresisMHResult;
  pointCount: number;
  droppedCount: number;
  wasSorted: boolean;
  warnings: AnalysisWarning[];
}

/**
 * Encontra todos os valores interpolados de `targetVals` onde `axisVals` cruza zero
 * ao longo da sequência ordenada de segmentos consecutivos $(i \to i+1)$,
 * sem duplicar vértices exatos em zero.
 */
function findZeroCrossings(
  axisVals: readonly number[],
  targetVals: readonly number[],
): number[] {
  const crossings: number[] = [];
  const n = axisVals.length;
  if (n === 0) return crossings;

  for (let i = 0; i < n - 1; i++) {
    const a0 = axisVals[i];
    const a1 = axisVals[i + 1];
    if (a0 === 0) {
      crossings.push(targetVals[i]);
    } else if ((a0 < 0 && a1 > 0) || (a0 > 0 && a1 < 0)) {
      const t = -a0 / (a1 - a0);
      crossings.push(targetVals[i] + t * (targetVals[i + 1] - targetVals[i]));
    }
  }

  if (axisVals[n - 1] === 0) {
    crossings.push(targetVals[n - 1]);
  }

  return crossings;
}

export function computeHysteresisMH(
  rawPoints: readonly HysteresisPoint[],
  params: ResolvedElectromagParams,
): HysteresisMHComputation {
  const warnings: AnalysisWarning[] = [];
  const points: HysteresisProcessedPoint[] = [];
  let droppedCount = 0;

  // Preserva estritamente a ordem sequencial do laço — NUNCA ordena por H!
  for (let i = 0; i < rawPoints.length; i++) {
    const pt = rawPoints[i];
    if (pt && Number.isFinite(pt.field) && Number.isFinite(pt.magnetization)) {
      points.push({
        index: points.length,
        originalIndex: i,
        field: pt.field,
        magnetization: pt.magnetization,
      });
    } else {
      droppedCount++;
    }
  }

  const n = points.length;
  const loopAreaUnit = `${params.magUnit}·${params.fieldUnit}`;

  if (n < 10) {
    warnings.push({
      level: n < 3 ? 'error' : 'warning',
      code: 'HYSTERESIS_INSUFFICIENT_POINTS',
      message: `O laço de histerese possui poucos pontos (N = ${n}; recomenda-se N ≥ 10 para caracterização confiável).`,
    });
  }

  if (n < 2) {
    return {
      result: {
        valid: false,
        fieldUnit: params.fieldUnit,
        magUnit: params.magUnit,
        curveType: params.curveType,
        msPlus: Number.NaN,
        msMinus: Number.NaN,
        ms: Number.NaN,
        hMax: Number.NaN,
        remanenceCrossings: [],
        mrPlus: null,
        mrMinus: null,
        mr: null,
        coercivityCrossings: [],
        hcPlus: null,
        hcMinus: null,
        hc: null,
        hcInOe: null,
        exchangeBias: null,
        coercivityAsymmetry: null,
        squarenessRatio: null,
        loopArea: 0,
        loopAreaUnit,
        classification: 'unknown',
        classificationLabel: 'Indeterminado',
        points,
      },
      pointCount: n,
      droppedCount,
      wasSorted: false,
      warnings,
    };
  }

  const fields = points.map((p) => p.field);
  const mags = points.map((p) => p.magnetization);

  let msPlus = -Infinity;
  let msMinus = Infinity;
  let hMinVal = Infinity;
  let hMaxVal = -Infinity;
  let hMax = 0;
  for (let i = 0; i < n; i++) {
    if (mags[i] > msPlus) msPlus = mags[i];
    if (mags[i] < msMinus) msMinus = mags[i];
    if (fields[i] < hMinVal) hMinVal = fields[i];
    if (fields[i] > hMaxVal) hMaxVal = fields[i];
    const absH = Math.abs(fields[i]);
    if (absH > hMax) hMax = absH;
  }
  const ms = (msPlus - msMinus) / 2;

  // Cruzamentos em H = 0 -> Remanência M_r
  const remanenceCrossings = findZeroCrossings(fields, mags);
  const posMr = remanenceCrossings.filter((m) => m > 0);
  const negMr = remanenceCrossings.filter((m) => m < 0);
  const mrPlus = posMr.length > 0 ? Math.max(...posMr) : null;
  const mrMinus = negMr.length > 0 ? Math.min(...negMr) : null;

  let mr: number | null = null;
  if (mrPlus !== null && mrMinus !== null) {
    mr = (Math.abs(mrPlus) + Math.abs(mrMinus)) / 2;
  } else if (mrPlus !== null) {
    mr = Math.abs(mrPlus);
  } else if (mrMinus !== null) {
    mr = Math.abs(mrMinus);
  } else if (remanenceCrossings.length > 0) {
    mr = 0;
  }

  // Cruzamentos em M = 0 -> Coercividade H_c
  const coercivityCrossings = findZeroCrossings(mags, fields);
  const posHc = coercivityCrossings.filter((h) => h > 0);
  const negHc = coercivityCrossings.filter((h) => h < 0);
  const hcPlus = posHc.length > 0 ? Math.max(...posHc) : null;
  const hcMinus = negHc.length > 0 ? Math.min(...negHc) : null;

  let hc: number | null = null;
  let exchangeBias: number | null = null;
  let coercivityAsymmetry: number | null = null;

  if (hcPlus !== null && hcMinus !== null) {
    hc = (Math.abs(hcPlus) + Math.abs(hcMinus)) / 2;
    exchangeBias = (hcPlus + hcMinus) / 2;
    coercivityAsymmetry = hc > 0 ? Math.abs(hcPlus + hcMinus) / hc : 0;
  } else if (hcPlus !== null) {
    hc = Math.abs(hcPlus);
  } else if (hcMinus !== null) {
    hc = Math.abs(hcMinus);
  } else if (coercivityCrossings.length > 0) {
    hc = 0;
    exchangeBias = 0;
    coercivityAsymmetry = 0;
  }

  const isIncompleteLoop =
    hMinVal >= 0 ||
    hMaxVal <= 0 ||
    msMinus >= 0 ||
    msPlus <= 0 ||
    mrPlus === null ||
    mrMinus === null ||
    hcPlus === null ||
    hcMinus === null;

  if (isIncompleteLoop) {
    warnings.push({
      level: 'warning',
      code: 'INCOMPLETE_HYSTERESIS_LOOP',
      message:
        'Laço de histerese incompleto ou curva virgem de magnetização (sem ciclos positivo e negativo completos com cruzamentos em H = 0 e M = 0).',
    });
  }

  if (coercivityAsymmetry !== null && coercivityAsymmetry > 0.15) {
    warnings.push({
      level: 'warning',
      code: 'HYSTERESIS_ASYMMETRY',
      message: `Assimetria elevada de coercividade (|H_c⁺ + H_c⁻|/H_c = ${(coercivityAsymmetry * 100).toFixed(1)}% > 15%), indicando possível exchange bias ou deslocamento de calibração.`,
    });
  }

  const squarenessRatio = mr !== null && ms > 0 ? mr / ms : null;

  // Área do laço fechado via fórmula de Shoelace fechando o último ponto ao primeiro
  let shoelaceSum = 0;
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    shoelaceSum += fields[i] * mags[next] - fields[next] * mags[i];
  }
  const loopArea = 0.5 * Math.abs(shoelaceSum);

  const hcInOe = hc !== null ? fieldToOe(hc, params.fieldUnit) : null;
  const { classification, label: classificationLabel } =
    classifyMagneticMaterial(hcInOe);

  return {
    result: {
      valid: n >= 3,
      fieldUnit: params.fieldUnit,
      magUnit: params.magUnit,
      curveType: params.curveType,
      msPlus,
      msMinus,
      ms,
      hMax,
      remanenceCrossings,
      mrPlus,
      mrMinus,
      mr,
      coercivityCrossings,
      hcPlus,
      hcMinus,
      hc,
      hcInOe,
      exchangeBias,
      coercivityAsymmetry,
      squarenessRatio,
      loopArea,
      loopAreaUnit,
      classification,
      classificationLabel,
      points,
    },
    pointCount: n,
    droppedCount,
    wasSorted: false,
    warnings,
  };
}

// ============================================================================
// Ponto de entrada consolidado do módulo `electromag`
// ============================================================================

export function computeElectromag(
  input: ElectromagInput,
  params?: ElectromagParams,
): ElectromagResult {
  const resolved = resolveElectromagParams(params);

  if (resolved.mode === 'iv_curve') {
    const comp = computeIvCurve(input.ivPoints ?? [], resolved);
    return {
      mode: 'iv_curve',
      ivCurve: comp.result,
      arrheniusCond: null,
      hysteresisMH: null,
      resolvedParams: resolved,
      pointCount: comp.pointCount,
      droppedCount: comp.droppedCount,
      wasSorted: comp.wasSorted,
      warnings: comp.warnings,
    };
  }

  if (resolved.mode === 'arrhenius_cond') {
    const comp = computeArrheniusCond(input.arrheniusPoints ?? [], resolved);
    return {
      mode: 'arrhenius_cond',
      ivCurve: null,
      arrheniusCond: comp.result,
      hysteresisMH: null,
      resolvedParams: resolved,
      pointCount: comp.pointCount,
      droppedCount: comp.droppedCount,
      wasSorted: comp.wasSorted,
      warnings: comp.warnings,
    };
  }

  const comp = computeHysteresisMH(input.hysteresisPoints ?? [], resolved);
  return {
    mode: 'hysteresis_mh',
    ivCurve: null,
    arrheniusCond: null,
    hysteresisMH: comp.result,
    resolvedParams: resolved,
    pointCount: comp.pointCount,
    droppedCount: comp.droppedCount,
    wasSorted: comp.wasSorted,
    warnings: comp.warnings,
  };
}
