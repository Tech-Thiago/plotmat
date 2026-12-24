import type { AnalysisWarning } from '../../core/types/index.ts';

/** Modo de operação do módulo de Ensaios Mecânicos Complementares (`mechtests`). */
export type MechTestsMode = 'fatigue_sn' | 'charpy_dbtt' | 'hardness_profile';

/** Unidades de tensão suportadas no modo de Fadiga S-N (ASTM E739). */
export type FatigueStressUnit = 'MPa' | 'GPa' | 'ksi';

/** Definição da tensão cíclica aplicada no ensaio de fadiga. */
export type FatigueStressType = 'Sa' | 'Smax' | 'DeltaS';

/** Nível de confiança estatística para curvas de fadiga S-N. */
export type FatigueConfidenceLevel = 0.95 | 0.99;

/** Unidades de temperatura suportadas no ensaio de impacto Charpy (ASTM E23). */
export type CharpyTempUnit = 'C' | 'K';

/** Unidades de energia absorvida suportadas no ensaio Charpy (ASTM E23). */
export type CharpyEnergyUnit = 'J' | 'ft_lbf';

/** Escalas de dureza suportadas no perfil de dureza (ISO 2639 / ASTM E384 / E140). */
export type HardnessScale = 'HV' | 'HRC' | 'HBW' | 'HRA';

/** Unidades de distância a partir da superfície no perfil de dureza. */
export type HardnessDistanceUnit = 'mm' | 'um';

/** Ponto experimental de fadiga S-N. */
export interface FatiguePoint {
  stress: number;
  cycles: number;
  isRunout?: boolean;
}

/** Ponto experimental de impacto Charpy (energia vs. temperatura). */
export interface CharpyPoint {
  temp: number;
  energy: number;
}

/** Ponto experimental de perfil de dureza (dureza vs. distância da superfície). */
export interface HardnessPoint {
  distance: number;
  hardness: number;
}

/** Parâmetros configuráveis do módulo `mechtests`. */
export interface MechTestsParams {
  /** Modo de análise (`'fatigue_sn'` padrão). */
  mode?: MechTestsMode;

  // --- Modo `'fatigue_sn'` (ASTM E739 / Basquin) ---
  /** Unidade de tensão (`'MPa'` padrão). */
  stressUnit?: FatigueStressUnit;
  /** Tipo de tensão reportada (`'Sa'` padrão). */
  stressType?: FatigueStressType;
  /** Razão de tensões $R = S_{\min}/S_{\max}$ (padrão `-1`). */
  stressRatioR?: number;
  /** Limiar automático de ciclos para classificar *run-outs* (`1e7` padrão; `null` desativa). */
  runoutThreshold?: number | null;
  /** Ciclos de referência para prever resistência à fadiga (padrão `[1e6, 1e7]`). */
  targetCycles?: readonly number[];
  /** Nível de confiança para bandas de dispersão (`0.95` padrão). */
  confidenceLevel?: FatigueConfidenceLevel;

  // --- Modo `'charpy_dbtt'` (ASTM E23) ---
  /** Unidade de temperatura (`'C'` padrão). */
  tempUnit?: CharpyTempUnit;
  /** Unidade de energia absorvida (`'J'` padrão). */
  energyUnit?: CharpyEnergyUnit;
  /** Energias-alvo em Joules para cálculo de temperaturas de transição (padrão `[27, 41]`). */
  energyCriteria?: readonly number[];

  // --- Modo `'hardness_profile'` (ISO 2639 / ASTM E384 / ASTM E140) ---
  /** Escala de dureza medida (`'HV'` padrão). */
  scale?: HardnessScale;
  /** Unidade de distância a partir da superfície (`'mm'` padrão). */
  distanceUnit?: HardnessDistanceUnit;
  /** Dureza limite para profundidade efetiva de camada (`550` para HV, `50` para HRC). */
  thresholdHardness?: number;
  /** Habilita tabela de equivalência aproximada ASTM E140 para aços carbono/baixa liga. */
  convertSteelE140?: boolean;
}

/** Parâmetros totalmente resolvidos do módulo `mechtests`. */
export interface ResolvedMechTestsParams {
  mode: MechTestsMode;
  // Fadiga S-N
  stressUnit: FatigueStressUnit;
  stressType: FatigueStressType;
  stressRatioR: number;
  runoutThreshold: number | null;
  targetCycles: number[];
  confidenceLevel: FatigueConfidenceLevel;
  // Charpy DBTT
  tempUnit: CharpyTempUnit;
  energyUnit: CharpyEnergyUnit;
  energyCriteria: number[];
  // Perfil de dureza
  scale: HardnessScale;
  distanceUnit: HardnessDistanceUnit;
  thresholdHardness: number;
  convertSteelE140: boolean;
}

/** Valores padrão do módulo `mechtests`. */
export const defaultMechTestsParams: ResolvedMechTestsParams = {
  mode: 'fatigue_sn',
  stressUnit: 'MPa',
  stressType: 'Sa',
  stressRatioR: -1,
  runoutThreshold: 1e7,
  targetCycles: [1e6, 1e7],
  confidenceLevel: 0.95,
  tempUnit: 'C',
  energyUnit: 'J',
  energyCriteria: [27, 41],
  scale: 'HV',
  distanceUnit: 'mm',
  thresholdHardness: 550,
  convertSteelE140: true,
};

/** Dados de entrada do módulo `mechtests`. */
export interface MechTestsInput {
  /** Pontos de entrada para o modo `'fatigue_sn'`. */
  fatiguePoints?: readonly FatiguePoint[];
  /** Pontos de entrada para o modo `'charpy_dbtt'`. */
  charpyPoints?: readonly CharpyPoint[];
  /** Pontos de entrada para o modo `'hardness_profile'`. */
  hardnessPoints?: readonly HardnessPoint[];
  /** Nome opcional da amostra ou material. */
  sampleName?: string;
}

// ============================================================================
// Resultados — Modo 1: Fadiga S-N (ASTM E739 / Basquin)
// ============================================================================

/** Ponto experimental processado de fadiga S-N. */
export interface FatigueProcessedPoint {
  index: number;
  originalIndex: number;
  stress: number;
  cycles: number;
  log10Stress: number;
  log10Cycles: number;
  isRunout: boolean;
  predictedLog10Cycles: number | null;
  residualLog10Cycles: number | null;
}

/** Ponto suave da curva S-N mediana e bandas de dispersão. */
export interface FatigueCurvePoint {
  stress: number;
  medianCycles: number;
  lowerCycles: number;
  upperCycles: number;
  log10Stress: number;
  log10MedianCycles: number;
  log10LowerCycles: number;
  log10UpperCycles: number;
}

/** Previsão de resistência à fadiga para um número de ciclos alvo. */
export interface FatigueStrengthPrediction {
  cycles: number;
  predictedStress: number | null;
}

/** Resultado completo do modo `'fatigue_sn'` (ASTM E739). */
export interface FatigueSNResult {
  valid: boolean;
  stressUnit: FatigueStressUnit;
  stressType: FatigueStressType;
  stressRatioR: number;
  confidenceLevel: FatigueConfidenceLevel;
  /** Quantidade de corpos de prova que romperam usados na regressão. */
  failureCount: number;
  /** Quantidade de *run-outs* excluídos da regressão linear. */
  runoutCount: number;
  /** Intercepto $A$ de $\log_{10}(N) = A + B \log_{10}(S)$. */
  interceptA: number;
  /** Incerteza padrão $\sigma_A$. */
  interceptAStdErr: number;
  /** Inclinação $B$ de $\log_{10}(N) = A + B \log_{10}(S)$ (espera-se $B < 0$). */
  slopeB: number;
  /** Incerteza padrão $\sigma_B$. */
  slopeBStdErr: number;
  /** Expoente de Basquin $b = 1 / B$ em $S = C \cdot N^b$. */
  basquinExponentB: number;
  /** Incerteza padrão aproximada $\sigma_b = \sigma_B / B^2$. */
  basquinExponentBStdErr: number;
  /** Coeficiente de Basquin $C = 10^{-A/B}$ em $S = C \cdot N^b$. */
  basquinCoeffC: number;
  /** Coeficiente de determinação $R^2$ no espaço $\log_{10}(N)$ vs. $\log_{10}(S)$. */
  r2: number;
  /** Desvio padrão residual $s_{\log N} = \sqrt{\text{SSR}/(n-2)}$. */
  residualStdLogN: number;
  /** Graus de liberdade $\nu = n_{\text{falhas}} - 2$. */
  dof: number;
  /** Fator $k_s$ utilizado nas bandas de dispersão $\log_{10}(N) \pm k_s s_{\log N}$. */
  scatterFactorK: number;
  /** Equação ASTM E739 formatada em texto. */
  e739EquationText: string;
  /** Equação de Basquin formatada em texto. */
  basquinEquationText: string;
  /** Previsões de resistência à fadiga nos ciclos-alvo (ex.: $10^6$ e $10^7$). */
  predictions: FatigueStrengthPrediction[];
  /** Atalho para $S(10^6)$ na unidade de tensão selecionada. */
  fatigueStrength1e6: number | null;
  /** Atalho para $S(10^7)$ na unidade de tensão selecionada. */
  fatigueStrength1e7: number | null;
  /** Pontos experimentais classificados (falhas e *run-outs*). */
  points: FatigueProcessedPoint[];
  /** Curva mediana (50% de sobrevivência) e bandas de dispersão. */
  curvePoints: FatigueCurvePoint[];
}

// ============================================================================
// Resultados — Modo 2: Transição Dúctil-Frágil Charpy DBTT (ASTM E23)
// ============================================================================

/** Ponto experimental processado de impacto Charpy. */
export interface CharpyProcessedPoint {
  index: number;
  originalIndex: number;
  temp: number;
  energy: number;
  predictedEnergy: number | null;
  residual: number | null;
}

/** Ponto da curva ajustada suave Charpy. */
export interface CharpyCurvePoint {
  temp: number;
  energy: number;
}

/** Temperatura de transição para um critério de energia específico (em J). */
export interface CharpyCriterionTemperature {
  /** Energia de referência em Joules (ex.: `27` ou `41`). */
  energyJ: number;
  /** Energia equivalente na unidade selecionada pelo usuário. */
  energyInSelectedUnit: number;
  /** Temperatura calculada $T_E$ na unidade selecionada, ou `null` se fora de `(LSE, USE)`. */
  temperature: number | null;
}

/** Resultado completo do modo `'charpy_dbtt'` (ASTM E23). */
export interface CharpyDbttResult {
  valid: boolean;
  converged: boolean;
  iterations: number;
  tempUnit: CharpyTempUnit;
  energyUnit: CharpyEnergyUnit;
  /** Parâmetro $A$ (energia média entre os patamares). */
  paramA: number;
  paramAStdErr: number;
  /** Parâmetro $B$ (meia-amplitude entre patamares, $B > 0$). */
  paramB: number;
  paramBStdErr: number;
  /** Parâmetro $T_0$ ($\text{DBTT}_{\text{mid}}$). */
  paramT0: number;
  paramT0StdErr: number;
  /** Parâmetro $C$ (largura característica da transição, $C > 0$). */
  paramC: number;
  paramCStdErr: number;
  /** Patamar inferior $\text{LSE} = A - B$. */
  lse: number;
  lseStdErr: number;
  /** Patamar superior $\text{USE} = A + B$. */
  use: number;
  useStdErr: number;
  /** Temperatura de transição na metade da energia ($\text{DBTT}_{\text{mid}} = T_0$). */
  dbttMid: number;
  /** Coeficiente de determinação $R^2$. */
  r2: number;
  /** Raiz do erro quadrático médio $\text{RMSE}$. */
  rmse: number;
  /** Graus de liberdade $\nu = N - 4$. */
  dof: number;
  /** Matriz de covariância 4x4 dos parâmetros `[A, B, T0, C]`. */
  covarianceMatrix: number[][];
  /** Equação formatada em texto. */
  equationText: string;
  /** Temperaturas de transição para os critérios de energia configurados. */
  criteriaTemperatures: CharpyCriterionTemperature[];
  /** Pontos experimentais ordenados por temperatura. */
  points: CharpyProcessedPoint[];
  /** Curva suave (120 pontos) para plotagem. */
  curvePoints: CharpyCurvePoint[];
}

// ============================================================================
// Resultados — Modo 3: Perfil de Dureza / Profundidade de Camada (ISO 2639 / E140)
// ============================================================================

/** Equivalência aproximada ASTM E140 para aços carbono / baixa liga. */
export interface SteelE140Conversion {
  hv: number | null;
  hrc: number | null;
  hbw: number | null;
  inRange: boolean;
}

/** Ponto individual do perfil de dureza. */
export interface HardnessProcessedPoint {
  index: number;
  originalIndex: number;
  distance: number;
  hardness: number;
  e140: SteelE140Conversion | null;
}

/** Posição agrupada do perfil (quando há múltiplas medições na mesma distância). */
export interface HardnessGroupedPoint {
  distance: number;
  mean: number;
  std: number;
  min: number;
  max: number;
  count: number;
  e140: SteelE140Conversion | null;
}

/** Resultado completo do modo `'hardness_profile'` (ISO 2639 / ASTM E384 / E140). */
export interface HardnessProfileResult {
  valid: boolean;
  scale: HardnessScale;
  distanceUnit: HardnessDistanceUnit;
  thresholdHardness: number;
  convertSteelE140: boolean;
  /** Profundidade efetiva de camada (primeiro cruzamento descendente com `thresholdHardness`), ou `null`. */
  caseDepth: number | null;
  /** Dureza superficial (média na primeira posição medida). */
  surfaceHardness: number;
  /** Dureza de núcleo (média dos últimos 20% dos pontos ordenados). */
  coreHardness: number;
  /** Estatísticas globais do perfil. */
  max: number;
  min: number;
  mean: number;
  std: number;
  cvPct: number;
  /** Conversões ASTM E140 para estatísticas-chave (quando `convertSteelE140` está ativo). */
  meanE140: SteelE140Conversion | null;
  maxE140: SteelE140Conversion | null;
  minE140: SteelE140Conversion | null;
  /** Quantidade de pontos fora da faixa válida da tabela ASTM E140. */
  outOfE140RangeCount: number;
  /** Indica se houve medições repetidas na mesma distância. */
  hasReplicates: boolean;
  /** Pontos individuais ordenados por distância crescente. */
  points: HardnessProcessedPoint[];
  /** Perfil agrupado por distância (média e desvio padrão). */
  groupedProfile: HardnessGroupedPoint[];
}

/** Resultado consolidado retornado por `computeMechTests`. */
export interface MechTestsResult {
  mode: MechTestsMode;
  fatigueSN: FatigueSNResult | null;
  charpyDbtt: CharpyDbttResult | null;
  hardnessProfile: HardnessProfileResult | null;
  resolvedParams: ResolvedMechTestsParams;
  pointCount: number;
  droppedCount: number;
  wasSorted: boolean;
  warnings: AnalysisWarning[];
}
