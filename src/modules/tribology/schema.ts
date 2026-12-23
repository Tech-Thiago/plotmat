import type { AnalysisWarning } from '../../core/types/index.ts';

/** Modo de análise do módulo de Tribologia & Usinagem. */
export type TribologyMode = 'friction_wear' | 'taylor_life' | 'flank_wear';

/** Tipo de eixo X no modo Atrito & Desgaste (ASTM G99). */
export type TribologyXAxisType = 'distance_m' | 'time_s';

/** Tipo de entrada no eixo Y no modo Atrito & Desgaste (ASTM G99). */
export type TribologyYInputType = 'cof' | 'friction_force_N';

/** Modo de detecção do início do regime estacionário (running-in). */
export type SteadyStateMode = 'auto' | 'manual';

/** Método de cálculo do volume desgastado (ASTM G99 / Archard). */
export type WearCalcMethod =
  | 'none'
  | 'mass_loss'
  | 'ball_scar'
  | 'volume_direct';

/** Classificação qualitativa da taxa de desgaste específico de Archard k. */
export type WearSeverityClass =
  | 'muito_baixo'
  | 'moderado'
  | 'severo'
  | 'nao_calculado';

/** Interpretação da coluna X no modo Equação de Taylor (ISO 3685). */
export type TaylorXColumnType = 'speed_m_min' | 'life_min';

/** Parâmetros configuráveis do módulo de Tribologia & Usinagem. */
export interface TribologyParams {
  /** Modo de análise (`'friction_wear'` padrão). */
  mode?: TribologyMode;

  // --- Modo 'friction_wear' (ASTM G99 — Pino-sobre-Disco) ---
  /** Grandeza no eixo X (`'distance_m'` padrão ou `'time_s'`). */
  xAxisType?: TribologyXAxisType;
  /** Velocidade linear de deslizamento v em m/s (padrão `0.10`). */
  slidingSpeedMs?: number;
  /** Grandeza no eixo Y (`'cof'` padrão ou `'friction_force_N'`). */
  yInputType?: TribologyYInputType;
  /** Carga normal aplicada F_N em N (padrão `10.0`). */
  normalLoadN?: number;
  /** Detecção do regime estacionário (`'auto'` padrão ou `'manual'`). */
  steadyStateMode?: SteadyStateMode;
  /** Início manual do regime estacionário (na unidade de X). */
  steadyStateStart?: number;
  /** Método para cálculo do volume desgastado (`'mass_loss'` padrão). */
  wearCalcMethod?: WearCalcMethod;
  /** Perda de massa Δm em mg (para `'mass_loss'`). */
  massLossMg?: number;
  /** Densidade do material desgastado ρ em g/cm³ (para `'mass_loss'`). */
  densityGCm3?: number;
  /** Raio da esfera R em mm (para `'ball_scar'`, ASTM G99). */
  ballRadiusMm?: number;
  /** Diâmetro da calota/cicatriz de desgaste d em mm (para `'ball_scar'`, ASTM G99). */
  scarDiameterMm?: number;
  /** Volume desgastado medido diretamente em mm³ (para `'volume_direct'`). */
  wearVolumeMm3?: number;

  // --- Modo 'taylor_life' (Equação de Taylor — ISO 3685) ---
  /** Significado da coluna X (`'speed_m_min'` padrão ou `'life_min'`). */
  xColumnType?: TaylorXColumnType;
  /** Vida-alvo de referência em minutos (padrão `60` → V_60). */
  targetLifeMin?: number;

  // --- Modo 'flank_wear' (Desgaste de Flanco V_B vs. tempo — ISO 3685) ---
  /** Critério de fim de vida V_{B,crit} em mm (padrão `0.30` mm). */
  vbCriterionMm?: number;
  /** Velocidade de corte V_c em m/min associada à curva (informativo). */
  cuttingSpeedMMin?: number;
}

/** Parâmetros totalmente resolvidos com valores padrão. */
export interface ResolvedTribologyParams {
  mode: TribologyMode;
  xAxisType: TribologyXAxisType;
  slidingSpeedMs: number;
  yInputType: TribologyYInputType;
  normalLoadN: number;
  steadyStateMode: SteadyStateMode;
  steadyStateStart?: number;
  wearCalcMethod: WearCalcMethod;
  massLossMg?: number;
  densityGCm3?: number;
  ballRadiusMm?: number;
  scarDiameterMm?: number;
  wearVolumeMm3?: number;
  xColumnType: TaylorXColumnType;
  targetLifeMin: number;
  vbCriterionMm: number;
  cuttingSpeedMMin?: number;
}

/** Valores padrão do módulo de Tribologia & Usinagem. */
export const defaultTribologyParams: ResolvedTribologyParams = {
  mode: 'friction_wear',
  xAxisType: 'distance_m',
  slidingSpeedMs: 0.1,
  yInputType: 'cof',
  normalLoadN: 10.0,
  steadyStateMode: 'auto',
  wearCalcMethod: 'mass_loss',
  xColumnType: 'speed_m_min',
  targetLifeMin: 60,
  vbCriterionMm: 0.3,
};

/** Dados de entrada bidimensionais do módulo de Tribologia & Usinagem. */
export interface TribologyInput {
  /** Vetor de valores do eixo X. */
  x: readonly number[];
  /** Vetor de valores do eixo Y. */
  y: readonly number[];
  /** Nome opcional da amostra ou condição de ensaio. */
  sampleName?: string;
}

/** Ponto processado do ensaio de Atrito & Desgaste (ASTM G99). */
export interface FrictionWearPoint {
  index: number;
  originalIndex: number;
  /** Valor original no eixo X (m ou s). */
  rawX: number;
  /** Distância acumulada de deslizamento L (m). */
  distanceM: number;
  /** Tempo decorrido t (s). */
  timeS: number;
  /** Coeficiente de atrito adimensional μ. */
  cof: number;
  /** Força tangencial de atrito F_t (N). */
  frictionForceN: number;
  /** Indica se o ponto pertence ao regime estacionário. */
  isSteadyState: boolean;
}

/** Resultado do cálculo de volume desgastado e taxa específica de Archard. */
export interface WearRateResult {
  method: WearCalcMethod;
  /** Volume desgastado V em mm³ (ou `null` se geometria/entrada inválida). */
  volumeMm3: number | null;
  /** Taxa de desgaste específico k = V / (F_N · L) em mm³/(N·m). */
  specificWearRateMm3Nm: number | null;
  /** Classificação qualitativa de severidade de desgaste. */
  severityClass: WearSeverityClass;
  /** Rótulo legível em português da severidade de desgaste. */
  severityLabel: string;
  /** Altura da calota esférica h (mm), quando `method === 'ball_scar'`. */
  sphericalCapHeightMm: number | null;
}

/** Resultado consolidado do modo `'friction_wear'` (ASTM G99). */
export interface FrictionWearResult {
  points: FrictionWearPoint[];
  /** Distância total de deslizamento L_total (m). */
  totalDistanceM: number;
  /** Tempo total de ensaio (s). */
  totalTimeS: number;
  /** Distância estimada de término do running-in L_{run-in} (m). */
  runInDistanceM: number;
  /** Tempo estimado de término do running-in (s). */
  runInTimeS: number;
  /** Índice (em `points`) do primeiro ponto do regime estacionário. */
  steadyStateStartIndex: number;
  /** Quantidade de pontos no regime estacionário. */
  steadyStatePointCount: number;
  /** Coeficiente de atrito inicial μ_inicial (média dos primeiros 5% dos pontos). */
  cofInitial: number;
  /** Coeficiente de atrito médio no regime estacionário μ_est. */
  cofSteadyMean: number;
  /** Desvio-padrão amostral no regime estacionário s_μ. */
  cofSteadyStd: number;
  /** Coeficiente de variação (%) no regime estacionário. */
  cofSteadyCvPct: number;
  /** Mínimo de μ no regime estacionário. */
  cofSteadyMin: number;
  /** Máximo de μ no regime estacionário. */
  cofSteadyMax: number;
  /** Média global de μ (incluindo running-in). */
  cofGlobalMean: number;
  /** Mínimo global de μ. */
  cofGlobalMin: number;
  /** Máximo global de μ. */
  cofGlobalMax: number;
  /** Resultado de volume desgastado e taxa específica de Archard (ou `null` se `'none'`). */
  wear: WearRateResult | null;
}

/** Ponto processado da curva de Taylor (ISO 3685). */
export interface TaylorLifePoint {
  index: number;
  /** Velocidade de corte V_c (m/min). */
  cuttingSpeedMMin: number;
  /** Vida de ferramenta T (min). */
  toolLifeMin: number;
  /** ln(V_c). */
  lnSpeed: number;
  /** ln(T). */
  lnLife: number;
  /** Velocidade de corte predita pela equação ajustada para T (m/min). */
  predictedSpeedMMin: number;
  /** Vida predita pela equação ajustada para V_c (min). */
  predictedLifeMin: number;
}

/** Resultado consolidado do modo `'taylor_life'` (ISO 3685). */
export interface TaylorLifeResult {
  points: TaylorLifePoint[];
  /** Expoente de Taylor n em V_c · T^n = C. */
  taylorN: number;
  /** Erro padrão do expoente n (σ_n). */
  taylorNStdErr: number;
  /** Constante de Taylor C (m/min — velocidade para T = 1 min). */
  taylorC: number;
  /** Coeficiente de determinação R² da regressão ln(V_c) vs ln(T). */
  r2: number;
  /** RMSE no espaço logarítmico ln(V_c). */
  rmseLnV: number;
  /** Velocidade de corte para 15 min de vida V_15 (m/min). */
  v15MMin: number;
  /** Velocidade de corte para 60 min de vida V_60 (m/min). */
  v60MMin: number;
  /** Vida-alvo configurada pelo usuário (min). */
  targetLifeMin: number;
  /** Velocidade de corte para a vida-alvo configurada V_alvo (m/min). */
  vTargetMMin: number;
  /** Vetor suave de vida T (min) para plotagem da curva ajustada. */
  curveLifeMin: number[];
  /** Vetor suave de velocidade V_c (m/min) para plotagem da curva ajustada. */
  curveSpeedMMin: number[];
  /** Indicação qualitativa da faixa de material de ferramenta segundo n. */
  materialRangeHint: string;
}

/** Ponto processado da curva de desgaste de flanco V_B(t) (ISO 3685). */
export interface FlankWearPoint {
  index: number;
  /** Tempo de usinagem t (min). */
  timeMin: number;
  /** Largura da marca de desgaste de flanco V_B (mm). */
  vbMm: number;
}

/** Resultado consolidado do modo `'flank_wear'` (ISO 3685). */
export interface FlankWearResult {
  points: FlankWearPoint[];
  /** Critério de fim de vida V_{B,crit} (mm). */
  vbCriterionMm: number;
  /** Velocidade de corte V_c (m/min) associada à curva, se informada. */
  cuttingSpeedMMin: number | null;
  /** Indica se a curva atingiu ou ultrapassou V_{B,crit}. */
  criterionReached: boolean;
  /** Vida de ferramenta T_vida (min) interpolada linearmente (ou `null` se não atingida). */
  toolLifeMin: number | null;
  /** Máximo desgaste de flanco registrado (mm). */
  maxVbMm: number;
  /** Tempo máximo registrado (min). */
  maxTimeMin: number;
  /** Taxa linear de desgaste dV_B/dt (µm/min) entre 20% e 80% do percurso até o critério. */
  linearWearRateUmMin: number | null;
  /** Intervalo temporal [t_20, t_80] (min) utilizado no cálculo de dV_B/dt. */
  linearRegionTimeRange: [number, number] | null;
}

/** Resultado completo retornado por `computeTribology`. */
export interface TribologyResult {
  mode: TribologyMode;
  frictionWear: FrictionWearResult | null;
  taylorLife: TaylorLifeResult | null;
  flankWear: FlankWearResult | null;
  resolvedParams: ResolvedTribologyParams;
  pointCount: number;
  droppedCount: number;
  wasSorted: boolean;
  warnings: AnalysisWarning[];
}
