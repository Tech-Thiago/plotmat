import type { AnalysisWarning } from '../../core/types/index.ts';

/**
 * Constante universal dos gases ideais (CODATA 2018) em J/(mol·K).
 */
export const GAS_CONSTANT_R = 8.314462618;

/**
 * Deslocamento exato entre as escalas Celsius e Kelvin (ITS-90).
 */
export const KELVIN_OFFSET = 273.15;

/**
 * Modos suportados pelo motor de Cinética Térmica.
 */
export type KineticsMode = 'kissinger' | 'isoconversional' | 'avrami';

/**
 * Unidade de temperatura de entrada.
 */
export type KineticsTempUnit = 'C' | 'K';

/**
 * Unidade da taxa de aquecimento β.
 */
export type KineticsBetaUnit = 'K_min' | 'K_s';

/**
 * Tipo de grandeza na coluna de valores de curvas isoconversionais.
 */
export type IsoconversionalValueType = 'mass_pct' | 'mass_mg' | 'alpha';

/**
 * Unidade de tempo para cristalização isotérmica (Avrami / JMAK).
 */
export type AvramiTimeUnit = 'min' | 's';

/**
 * Formato da série de entrada para Avrami / JMAK.
 */
export type AvramiFractionInput =
  | 'fraction_0_1'
  | 'percent_0_100'
  | 'heat_flow_integrate';

// ============================================================================
// MODO 1 — KISSINGER (ASTM E698)
// ============================================================================

/** Par experimental (taxa de aquecimento β, temperatura de pico Tp). */
export interface KissingerPointInput {
  beta: number;
  tp: number;
  label?: string;
}

/** Dados de entrada para análise cinética de Kissinger. */
export interface KissingerInput {
  points: readonly KissingerPointInput[];
  sampleName?: string;
}

/** Parâmetros configuráveis de Kissinger. */
export interface KissingerParams {
  tempUnit?: KineticsTempUnit;
  betaUnit?: KineticsBetaUnit;
}

/** Parâmetros resolvidos de Kissinger com padrões aplicados. */
export interface ResolvedKissingerParams {
  tempUnit: KineticsTempUnit;
  betaUnit: KineticsBetaUnit;
}

export const defaultKissingerParams: ResolvedKissingerParams = {
  tempUnit: 'C',
  betaUnit: 'K_min',
};

/** Ponto individual linearizado no gráfico de Kissinger. */
export interface KissingerPlotPoint {
  index: number;
  label?: string;
  beta: number;
  tpC: number;
  tpK: number;
  invTp: number;
  invTp1000: number;
  lnBetaOverTp2: number;
  yFitted: number;
  residual: number;
}

/** Resultado completo da análise cinética de Kissinger (ASTM E698). */
export interface KissingerResult {
  mode: 'kissinger';
  eaKjMol: number;
  eaStdErrKjMol: number;
  preExpA: number;
  preExpUnit: 'min⁻¹' | 's⁻¹';
  lnA: number;
  slope: number;
  intercept: number;
  r2: number;
  rmse: number;
  pointCount: number;
  betaRatio: number;
  points: KissingerPlotPoint[];
  fitLine: {
    xInvTp1000: number[];
    yFitted: number[];
  };
  resolvedParams: ResolvedKissingerParams;
  warnings: AnalysisWarning[];
}

// ============================================================================
// MODO 2 — ISOCONVERSIONAL (OFW · ASTM E1641 + KAS)
// ============================================================================

/** Curva térmica individual sob uma taxa de aquecimento constante β. */
export interface IsoconversionalCurveInput {
  label: string;
  beta: number;
  temp: readonly number[];
  value: readonly number[];
}

/** Dados de entrada para análise isoconversional multi-taxa (OFW e KAS). */
export interface IsoconversionalInput {
  curves: readonly IsoconversionalCurveInput[];
  sampleName?: string;
}

/** Parâmetros configuráveis da análise isoconversional. */
export interface IsoconversionalParams {
  tempUnit?: KineticsTempUnit;
  valueType?: IsoconversionalValueType;
  alphaMin?: number;
  alphaMax?: number;
  alphaStep?: number;
}

/** Parâmetros resolvidos da análise isoconversional. */
export interface ResolvedIsoconversionalParams {
  tempUnit: KineticsTempUnit;
  valueType: IsoconversionalValueType;
  alphaMin: number;
  alphaMax: number;
  alphaStep: number;
}

export const defaultIsoconversionalParams: ResolvedIsoconversionalParams = {
  tempUnit: 'C',
  valueType: 'mass_pct',
  alphaMin: 0.1,
  alphaMax: 0.9,
  alphaStep: 0.1,
};

/** Ponto individual de um nível de conversão α nas retas OFW e KAS. */
export interface IsoconversionalLinePoint {
  label: string;
  beta: number;
  tempC: number;
  tempK: number;
  invT1000: number;
  yOfw: number;
  yOfwFit: number;
  yKas: number;
  yKasFit: number;
}

/** Resultado dos ajustes OFW e KAS em um nível específico de conversão α. */
export interface IsoconversionalAlphaResult {
  alpha: number;
  temperaturesC: number[];
  temperaturesK: number[];
  betas: number[];
  eaOfwKjMol: number;
  eaOfwErr: number;
  r2Ofw: number;
  slopeOfw: number;
  interceptOfw: number;
  eaKasKjMol: number;
  eaKasErr: number;
  r2Kas: number;
  slopeKas: number;
  interceptKas: number;
  points: IsoconversionalLinePoint[];
}

/** Curva normalizada em conversão α(T) usada no processamento isoconversional. */
export interface IsoconversionalCurveProcessed {
  label: string;
  beta: number;
  tempC: number[];
  alpha: number[];
}

/** Resultado completo da análise isoconversional (OFW e KAS). */
export interface IsoconversionalResult {
  mode: 'isoconversional';
  curveCount: number;
  levels: IsoconversionalAlphaResult[];
  curves: IsoconversionalCurveProcessed[];
  meanEaOfw: number;
  stdEaOfw: number;
  cvOfwPct: number;
  meanEaKas: number;
  stdEaKas: number;
  cvKasPct: number;
  eaVariationPct: number;
  isMultiStepSuggested: boolean;
  resolvedParams: ResolvedIsoconversionalParams;
  warnings: AnalysisWarning[];
}

// ============================================================================
// MODO 3 — AVRAMI / JMAK (CRISTALIZAÇÃO ISOTÉRMICA)
// ============================================================================

/** Dados de entrada para cinética isotérmica de Avrami / JMAK. */
export interface AvramiInput {
  time: readonly number[];
  fraction: readonly number[];
  sampleName?: string;
}

/** Parâmetros configuráveis de Avrami / JMAK. */
export interface AvramiParams {
  timeUnit?: AvramiTimeUnit;
  fractionInput?: AvramiFractionInput;
  inductionTimeT0?: number;
  fitAlphaMin?: number;
  fitAlphaMax?: number;
}

/** Parâmetros resolvidos de Avrami / JMAK. */
export interface ResolvedAvramiParams {
  timeUnit: AvramiTimeUnit;
  fractionInput: AvramiFractionInput;
  inductionTimeT0: number;
  fitAlphaMin: number;
  fitAlphaMax: number;
}

export const defaultAvramiParams: ResolvedAvramiParams = {
  timeUnit: 'min',
  fractionInput: 'fraction_0_1',
  inductionTimeT0: 0,
  fitAlphaMin: 0.05,
  fitAlphaMax: 0.9,
};

/** Ponto individual da curva isotérmica e da linearização de Avrami. */
export interface AvramiCurvePoint {
  index: number;
  time: number;
  tEff: number;
  fraction: number;
  predictedFraction: number;
  inFitWindow: boolean;
  lnTEff: number | null;
  lnNegLn1MinusX: number | null;
  yFitted: number | null;
}

/** Resultado completo da análise cinética de Avrami / JMAK. */
export interface AvramiResult {
  mode: 'avrami';
  avramiN: number;
  avramiNErr: number;
  lnK: number;
  rateConstantK: number;
  rateConstantUnit: string;
  r2: number;
  rmse: number;
  tHalfModel: number;
  tHalfModelEff: number;
  tHalfExperimental: number | null;
  tHalfDiffPct: number | null;
  timeUnit: AvramiTimeUnit;
  mechanismHint: string;
  pointCount: number;
  fitPointCount: number;
  points: AvramiCurvePoint[];
  fitLine: {
    xLnTEff: number[];
    yFitted: number[];
  };
  resolvedParams: ResolvedAvramiParams;
  warnings: AnalysisWarning[];
}

/** União discriminada dos resultados do motor de Cinética Térmica. */
export type KineticsResult =
  | KissingerResult
  | IsoconversionalResult
  | AvramiResult;
