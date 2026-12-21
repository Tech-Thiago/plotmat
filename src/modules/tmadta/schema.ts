import type { AnalysisWarning } from '../../core/types/index.ts';

/**
 * Modo de análise suportado pelo módulo TMA / DTA.
 */
export type TmaDtaMode = 'tma' | 'dta';

/**
 * Unidade de temperatura do eixo X de entrada.
 */
export type TmaDtaTempUnit = 'C' | 'K';

/**
 * Unidade do sinal dimensional de entrada no modo TMA / Dilatometria.
 */
export type TmaDisplacementUnit = 'um' | 'mm' | 'pct' | 'ppm';

/**
 * Unidade do sinal diferencial de entrada no modo DTA.
 */
export type DtaSignalUnit = 'C' | 'uV' | 'mV';

/**
 * Convenção de direção dos picos exotérmicos no DTA.
 */
export type DtaExoDirection = 'exo_up' | 'exo_down';

/**
 * Classificação termodinâmica de um evento DTA.
 */
export type DtaEventType = 'endothermic' | 'exothermic';

/**
 * Configuração do filtro Savitzky-Golay.
 */
export interface TmaDtaSmoothingParams {
  enabled: boolean;
  windowSize: number;
  polyOrder: number;
}

/**
 * Parâmetros configuráveis do módulo de TMA / Dilatometria e DTA.
 */
export interface TmaDtaParams {
  /** Modo de análise ativo (`'tma'` ou `'dta'`; padrão: `'tma'`). */
  mode?: TmaDtaMode;
  /** Unidade de temperatura de entrada (`'C'` ou `'K'`; padrão: `'C'`). */
  tempUnit?: TmaDtaTempUnit;
  /** Suavização Savitzky-Golay opcional (em TMA, padrão ativo com janela 9 e ordem 2). */
  smoothing?: TmaDtaSmoothingParams;

  // --- Específicos de TMA ---
  /** Unidade do sinal dimensional de entrada (`'um'`, `'mm'`, `'pct'` ou `'ppm'`). */
  displacementUnit?: TmaDisplacementUnit;
  /** Comprimento inicial L₀ da amostra em mm (padrão: 10,0). */
  initialLengthMm?: number;
  /** Janela [T1, T2] em °C para cálculo do CTE médio (null = faixa completa). */
  cteRangeC?: [number, number] | null;
  /** Habilita a determinação da transição vítrea T_g por interseção de duas retas (ASTM E1545). */
  tgEnabled?: boolean;
  /** Janela pré-transição (vítreo, α₁) em °C (null = automático). */
  tgPreRangeC?: [number, number] | null;
  /** Janela pós-transição (borrachoso, α₂) em °C (null = automático). */
  tgPostRangeC?: [number, number] | null;
  /** Exibir subgráfico de CTE diferencial α(T) = (1/L₀)·(dL/dT). */
  showDiffCte?: boolean;

  // --- Específicos de DTA ---
  /** Unidade do sinal diferencial ΔT (`'C'`, `'uV'` ou `'mV'`). */
  signalUnit?: DtaSignalUnit;
  /** Direção dos eventos exotérmicos (`'exo_up'` ou `'exo_down'`; padrão `'exo_up'`). */
  exoDirection?: DtaExoDirection;
  /** Proeminência mínima (%) para detecção de picos DTA (padrão: 6). */
  minPeakProminencePct?: number;
  /** Distância mínima entre eventos DTA em °C (padrão: 20). */
  minPeakDistanceC?: number;
  /** Habilita a detecção opcional de degrau de transição vítrea (T_g) na linha de base do DTA. */
  detectTgStep?: boolean;
}

/**
 * Parâmetros totalmente resolvidos com valores padrão.
 */
export interface ResolvedTmaDtaParams {
  mode: TmaDtaMode;
  tempUnit: TmaDtaTempUnit;
  smoothing: TmaDtaSmoothingParams;
  displacementUnit: TmaDisplacementUnit;
  initialLengthMm: number;
  cteRangeC: [number, number] | null;
  tgEnabled: boolean;
  tgPreRangeC: [number, number] | null;
  tgPostRangeC: [number, number] | null;
  showDiffCte: boolean;
  signalUnit: DtaSignalUnit;
  exoDirection: DtaExoDirection;
  minPeakProminencePct: number;
  minPeakDistanceC: number;
  detectTgStep: boolean;
}

/**
 * Parâmetros padrão recomendados para TMA / DTA.
 */
export const defaultTmaDtaParams: ResolvedTmaDtaParams = {
  mode: 'tma',
  tempUnit: 'C',
  smoothing: {
    enabled: true,
    windowSize: 9,
    polyOrder: 2,
  },
  displacementUnit: 'um',
  initialLengthMm: 10.0,
  cteRangeC: null,
  tgEnabled: true,
  tgPreRangeC: null,
  tgPostRangeC: null,
  showDiffCte: true,
  signalUnit: 'uV',
  exoDirection: 'exo_up',
  minPeakProminencePct: 6,
  minPeakDistanceC: 20,
  detectTgStep: true,
};

/**
 * Dados de entrada genéricos do módulo TMA / DTA.
 */
export interface TmaDtaInput {
  /** Temperatura bruta (°C ou K). */
  rawTemperature: readonly number[];
  /** Sinal bruto: ΔL/deformação (TMA) ou ΔT/tensão (DTA). */
  rawSignal: readonly number[];
  /** Nome opcional da amostra. */
  sampleName?: string;
}

/**
 * Parâmetros de um ajuste linear sobre `strainPpm` (ppm vs. °C).
 */
export interface TmaLinearSegmentFit {
  rangeC: [number, number];
  /** Coeficiente angular α em 10⁻⁶ °C⁻¹ (ppm/°C). */
  alphaPpmPerC: number;
  /** Erro padrão de α em 10⁻⁶ °C⁻¹. */
  alphaStandardError: number;
  /** Intercepto em ppm. */
  interceptPpm: number;
  /** Coeficiente de determinação R². */
  r2: number;
  /** Quantidade de pontos usados no ajuste. */
  pointCount: number;
}

/**
 * Resultado da determinação de transição vítrea T_g em TMA (ASTM E1545 / ISO 11359-2).
 */
export interface TmaGlassTransitionResult {
  /** Temperatura de transição vítrea T_g (°C) pela interseção das retas pré e pós-transição. */
  tgC: number;
  /** Incerteza propagada σ_Tg (°C) a partir das variâncias das duas regressões lineares. */
  sigmaTgC: number;
  /** Deformação (ppm) no ponto de interseção T_g. */
  strainAtTgPpm: number;
  /** Ajuste linear no estado vítreo (pré-transição, α₁). */
  preFit: TmaLinearSegmentFit;
  /** Ajuste linear no estado borrachoso (pós-transição, α₂). */
  postFit: TmaLinearSegmentFit;
  /** Razão de expansão α₂ / α₁. */
  alphaRatio: number | null;
  /** Variação de CTE Δα = α₂ - α₁ em 10⁻⁶ °C⁻¹. */
  deltaAlphaPpmPerC: number;
  /** Indica se os trechos foram detectados automaticamente. */
  isAutoDetected: boolean;
}

/**
 * Resultado completo do modo TMA / Dilatometria.
 */
export interface TmaResult {
  /** Temperatura em °C (ordenada crescente). */
  temperatureC: number[];
  /** Deformação térmica relativa adimensional (ΔL / L₀) bruta. */
  rawStrain: number[];
  /** Deformação térmica relativa adimensional suavizada. */
  strain: number[];
  /** Deformação térmica em % (`strain * 100`). */
  strainPct: number[];
  /** Deformação térmica em ppm (`strain * 1e6`). */
  strainPpm: number[];
  /** Variação dimensional ΔL em µm (`strain * L0 * 1000`). */
  deltaLUm: number[];
  /** CTE diferencial instantâneo α(T) = d(strain)/dT * 10⁶ [10⁻⁶ °C⁻¹]. */
  diffCtePpmPerC: number[];
  /** Comprimento inicial L₀ utilizado (mm). */
  initialLengthMm: number;
  /** Janela efetiva [T1, T2] (°C) do CTE médio. */
  cteRangeC: [number, number];
  /** CTE secante (ASTM E831) em 10⁻⁶ °C⁻¹. */
  alphaSecantPpmPerC: number;
  /** CTE por regressão linear OLS em 10⁻⁶ °C⁻¹. */
  alphaOlsPpmPerC: number;
  /** Erro padrão do CTE OLS em 10⁻⁶ °C⁻¹. */
  alphaOlsStandardError: number;
  /** R² do ajuste linear do CTE médio. */
  cteOlsR2: number;
  /** Intercepto do ajuste linear do CTE médio (ppm). */
  cteOlsInterceptPpm: number;
  /** Resultado da transição vítrea T_g (quando habilitada e válida). */
  glassTransition: TmaGlassTransitionResult | null;
}

/**
 * Evento térmico (pico endotérmico ou exotérmico) detectado no modo DTA.
 */
export interface DtaThermalEvent {
  index: number;
  type: DtaEventType;
  tStartC: number;
  tOnsetC: number;
  tPeakC: number;
  tEndsetC: number;
  tEndC: number;
  /** Valor do sinal no pico. */
  peakSignal: number;
  /** Valor da linha de base local em `tPeakC`. */
  baselineAtPeak: number;
  /** Amplitude líquida absoluta acima/abaixo da linha de base (na unidade de entrada). */
  amplitude: number;
  /** Amplitude líquida com sinal (`peakSignal - baselineAtPeak`). */
  signedAmplitude: number;
  /** Área líquida semi-quantitativa (em °C², µV·°C ou mV·°C). */
  relativeArea: number;
  /** Pontos da linha de base local para renderização no gráfico. */
  baselineLine: { t1: number; y1: number; t2: number; y2: number };
  /** Reta tangente de onset para renderização no gráfico. */
  onsetTangent: { t1: number; y1: number; t2: number; y2: number };
}

/**
 * Degrau de transição vítrea (T_g) detectado na linha de base do DTA.
 */
export interface DtaGlassTransitionStep {
  tgOnsetC: number;
  tgMidC: number;
  tgEndC: number;
  /** Altura do degrau na unidade do sinal DTA. */
  stepHeight: number;
}

/**
 * Resultado completo do modo DTA.
 */
export interface DtaResult {
  /** Temperatura em °C (ordenada crescente). */
  temperatureC: number[];
  /** Sinal ΔT bruto (na unidade `signalUnit`). */
  rawSignal: number[];
  /** Sinal ΔT suavizado (ou cópia do bruto). */
  signal: number[];
  /** Derivada d(ΔT)/dT (na unidade `[signalUnit]/°C`). */
  derivative: number[];
  signalUnit: DtaSignalUnit;
  exoDirection: DtaExoDirection;
  /** Eventos endotérmicos e exotérmicos detectados ordenados por temperatura. */
  events: DtaThermalEvent[];
  /** Evento mais intenso (ou null). */
  mainEvent: DtaThermalEvent | null;
  /** Degrau de transição vítrea na linha de base (quando `detectTgStep` ativo e detectado). */
  tgStep: DtaGlassTransitionStep | null;
}

/**
 * Resultado unificado retornado por `computeTmaDta`.
 */
export interface TmaDtaResult {
  mode: TmaDtaMode;
  tma: TmaResult | null;
  dta: DtaResult | null;
  resolvedParams: ResolvedTmaDtaParams;
  pointCount: number;
  wasSorted: boolean;
  droppedCount: number;
  duplicateXCount: number;
  warnings: AnalysisWarning[];
}
