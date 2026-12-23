import type { AnalysisWarning } from '../../core/types/index.ts';

/** Constante universal dos gases ideais R (J/(mol·K) — CODATA 2018). */
export const GAS_CONSTANT_R = 8.314462618;

/** Unidade de temperatura de entrada na viscosimetria. */
export type ViscometryTempUnit = 'C' | 'K';

/** Grandeza principal fornecida na entrada de viscosimetria. */
export type ViscometryInputType =
  | 'dynamic_cP'
  | 'dynamic_Pas'
  | 'kinematic_cSt'
  | 'efflux_time_s';

/** Número do orifício do Copo Ford segundo ASTM D1200. */
export type FordCupOrifice = 'none' | '1' | '2' | '3' | '4' | '5';

/** Orifício efetivo de Copo Ford (excluindo `'none'`). */
export type ConcreteFordCupOrifice = Exclude<FordCupOrifice, 'none'>;

/** Status normativo ASTM D1200 de uma medição de tempo de escoamento. */
export type AstmD1200PointStatus =
  | 'ok'
  | 'below_range'
  | 'above_range'
  | 'unphysical'
  | 'not_applicable';

/** Veredito consolidado da auditoria técnica do ensaio de viscosimetria. */
export type ViscometryVerdict = 'conforme' | 'atencao' | 'critico';

/** Recomendação de orifício quando o tempo de escoamento está fora da janela ASTM D1200. */
export type FordCupRecommendation =
  | ConcreteFordCupOrifice
  | 'below_cup_1'
  | 'above_cup_5'
  | null;

/** Parâmetros normativos ASTM D1200 para cada orifício de Copo Ford. */
export interface FordCupSpec {
  orifice: ConcreteFordCupOrifice;
  label: string;
  /** Coeficiente angular a em ν [cSt] = a·(t − t₀). */
  slope: number;
  /** Offset temporal t₀ (s) em ν [cSt] = a·(t − t₀). */
  offsetS: number;
  /** Limite inferior normativo de tempo de escoamento t_min (s). */
  minTimeS: number;
  /** Limite superior normativo de tempo de escoamento t_max (s). */
  maxTimeS: number;
  /** Diâmetro nominal do orifício (mm) segundo ASTM D1200. */
  orificeDiameterMm: number;
  /** Representação textual da equação em pt-BR. */
  equationText: string;
}

/**
 * Tabela normativa ASTM D1200 para Copos Ford nº 1 a nº 5:
 * ν [cSt] = slope · (t − offsetS).
 */
export const ASTM_D1200_FORD_CUPS: Readonly<
  Record<ConcreteFordCupOrifice, FordCupSpec>
> = {
  '1': {
    orifice: '1',
    label: 'Copo Ford nº 1',
    slope: 0.49,
    offsetS: 35.0,
    minTimeS: 55,
    maxTimeS: 100,
    orificeDiameterMm: 1.9,
    equationText: 'ν = 0,49·(t − 35,0)',
  },
  '2': {
    orifice: '2',
    label: 'Copo Ford nº 2',
    slope: 1.44,
    offsetS: 18.0,
    minTimeS: 40,
    maxTimeS: 100,
    orificeDiameterMm: 2.53,
    equationText: 'ν = 1,44·(t − 18,0)',
  },
  '3': {
    orifice: '3',
    label: 'Copo Ford nº 3',
    slope: 2.31,
    offsetS: 6.58,
    minTimeS: 30,
    maxTimeS: 100,
    orificeDiameterMm: 3.4,
    equationText: 'ν = 2,31·(t − 6,58)',
  },
  '4': {
    orifice: '4',
    label: 'Copo Ford nº 4',
    slope: 3.85,
    offsetS: 4.49,
    minTimeS: 20,
    maxTimeS: 105,
    orificeDiameterMm: 4.12,
    equationText: 'ν = 3,85·(t − 4,49)',
  },
  '5': {
    orifice: '5',
    label: 'Copo Ford nº 5',
    slope: 12.1,
    offsetS: 2.0,
    minTimeS: 30,
    maxTimeS: 100,
    orificeDiameterMm: 5.2,
    equationText: 'ν = 12,1·(t − 2,0)',
  },
};

/** Parâmetros configuráveis do módulo de Viscosimetria. */
export interface ViscometryParams {
  /** Unidade de temperatura de entrada (`'C'` padrão ou `'K'`). */
  tempUnit?: ViscometryTempUnit;
  /** Grandeza principal da entrada (`'dynamic_cP'` padrão). */
  inputType?: ViscometryInputType;
  /** Orifício do Copo Ford segundo ASTM D1200 (`'none'` ou `'1'`–`'5'`, padrão `'4'`). */
  fordCupOrifice?: FordCupOrifice;
  /** Densidade padrão ρ em g/cm³ (número positivo, padrão `1.000`). */
  defaultDensityGCm3?: number;
  /** Temperatura de referência T_ref (°C) para cálculo de η(T_ref) via Arrhenius (padrão `25.0`). */
  referenceTempC?: number;
  /** Quando `true`, considera apenas linhas marcadas como `Fixado = Sim` quando a coluna existir. */
  onlyPinned?: boolean;
}

/** Parâmetros totalmente resolvidos com valores padrão. */
export interface ResolvedViscometryParams {
  tempUnit: ViscometryTempUnit;
  inputType: ViscometryInputType;
  fordCupOrifice: FordCupOrifice;
  defaultDensityGCm3: number;
  referenceTempC: number;
  onlyPinned: boolean;
}

/** Valores padrão do módulo de Viscosimetria. */
export const defaultViscometryParams: ResolvedViscometryParams = {
  tempUnit: 'C',
  inputType: 'dynamic_cP',
  fordCupOrifice: '4',
  defaultDensityGCm3: 1.0,
  referenceTempC: 25.0,
  onlyPinned: false,
};

/** Linha estruturada extraída pelo parser multi-ensaio do app ou CSV tabular. */
export interface ViscometryParsedRow {
  /** Temperatura em °C (ou na unidade informada quando tabular genérico). */
  tempC: number;
  /** Tempo de escoamento t (s), quando disponível. */
  effluxTimeS: number | null;
  /** Viscosidade cinemática reportada ν (cSt), quando disponível. */
  kinematicCst: number | null;
  /** Viscosidade dinâmica reportada η (cP), quando disponível. */
  dynamicCp: number | null;
  /** Densidade ρ (g/cm³), quando disponível. */
  densityGCm3: number | null;
  /** Marcação da coluna `Fixado` (`true` = Sim, `false` = Não, `null` = ausente). */
  pinned: boolean | null;
  /** Data/Hora original da linha, quando disponível. */
  timestamp: string | null;
  /** Observação original da linha, quando disponível. */
  note: string | null;
  /** Número da linha no CSV original (base 1). */
  lineNumber?: number;
}

/** Entrada de dados brutos do módulo de Viscosimetria. */
export interface ViscometryInput {
  /** Vetor de temperaturas (em °C ou K conforme `params.tempUnit`). */
  rawTemp?: readonly number[];
  /** Vetor da grandeza principal (conforme `params.inputType`). */
  rawValue?: readonly number[];
  /** Coluna opcional de tempo de escoamento t (s). */
  rawEffluxTimeS?: readonly (number | null)[];
  /** Coluna opcional de viscosidade cinemática reportada ν (cSt). */
  rawKinematicCSt?: readonly (number | null)[];
  /** Coluna opcional de viscosidade dinâmica reportada η (cP). */
  rawDynamicCp?: readonly (number | null)[];
  /** Coluna opcional de densidade ρ (g/cm³). */
  rawDensityGCm3?: readonly (number | null)[];
  /** Coluna opcional de flags `Fixado` por linha. */
  rawPinned?: readonly (boolean | null)[];
  /** Coluna opcional de timestamps por linha. */
  rawTimestamps?: readonly (string | null)[];
  /** Coluna opcional de observações por linha. */
  rawNotes?: readonly (string | null)[];
  /** Alternativa estruturada diretamente produzida por `splitViscometryAppCsv`. */
  rows?: readonly ViscometryParsedRow[];
  /** Nome opcional da amostra / ensaio. */
  sampleName?: string;
}

/** Ponto individual processado pelo motor de Viscosimetria. */
export interface ViscometryPoint {
  /** Índice sequencial após ordenação (base 0). */
  index: number;
  /** Índice original na entrada antes de ordenação (base 0). */
  originalIndex: number;
  /** Temperatura em °C. */
  tempC: number;
  /** Temperatura absoluta em K. */
  tempK: number;
  /** Tempo de escoamento t (s), ou `null` se não informado. */
  effluxTimeS: number | null;
  /** Densidade efetiva ρ (g/cm³). */
  densityGCm3: number;
  /** Viscosidade cinemática consolidada ν (cSt = mm²/s). */
  kinematicViscosityCSt: number;
  /** Viscosidade dinâmica consolidada η (cP = mPa·s). */
  dynamicViscosityCp: number;
  /** Viscosidade dinâmica consolidada η (Pa·s). */
  dynamicViscosityPaS: number;
  /** Viscosidade cinemática esperada pela equação ASTM D1200 (cSt), quando aplicável. */
  astmExpectedKinematicCSt: number | null;
  /** Erro relativo percentual entre valor reportado e equação ASTM D1200, quando aplicável. */
  formulaRelativeErrorPct: number | null;
  /** Status normativo ASTM D1200 para o tempo de escoamento do ponto. */
  astmStatus: AstmD1200PointStatus;
  /** Indica se este ponto foi classificado como outlier em ensaio quase isotérmico. */
  isOutlier: boolean;
  /** Flag `Fixado` original, se disponível. */
  pinned: boolean | null;
  /** Timestamp original, se disponível. */
  timestamp: string | null;
  /** Observação original, se disponível. */
  note: string | null;
}

/** Resumo consolidado de conformidade ASTM D1200. */
export interface ViscometryAstmCompliance {
  orifice: FordCupOrifice;
  /** Total de pontos avaliados com tempo de escoamento disponível. */
  totalChecked: number;
  /** Pontos dentro da janela normativa [t_min, t_max]. */
  compliantCount: number;
  /** Pontos abaixo de t_min (incluindo t ≤ t₀). */
  belowRangeCount: number;
  /** Pontos acima de t_max. */
  aboveRangeCount: number;
  /** Pontos fisicamente inválidos (t ≤ t₀ da equação ASTM). */
  unphysicalCount: number;
  /** `true` se todos os pontos avaliados estão conformes; `false` se há desvios; `null` se não aplicável. */
  isCompliant: boolean | null;
  /** Orifício recomendado quando houver pontos fora da janela normativa. */
  recommendedOrifice: FordCupRecommendation;
}

/** Conferência cruzada entre valores reportados no CSV e a equação ASTM D1200. */
export interface ViscometryFormulaConsistency {
  /** Quantidade de pontos válidos (t > t₀) conferidos contra ASTM D1200. */
  checkedCount: number;
  /** Erro relativo máximo (%) encontrado entre valor reportado e equação ASTM. */
  maxRelativeErrorPct: number | null;
  /** Erro relativo médio (%) encontrado entre valor reportado e equação ASTM. */
  meanRelativeErrorPct: number | null;
  /** `true` se consistente (≤ 5%), `false` se divergente (> 5%), `null` se não aplicável. */
  isConsistent: boolean | null;
}

/** Estatística descritiva consolidada de uma grandeza do ensaio. */
export interface ViscometryQuantityStats {
  count: number;
  mean: number | null;
  std: number | null;
  cvPct: number | null;
  min: number | null;
  max: number | null;
}

/** Resultado do ajuste térmico de Arrhenius: η(T) = η₀ · exp(E_a / (R·T)). */
export interface ViscometryArrheniusFit {
  /** Energia de ativação de escoamento E_a em kJ/mol. */
  activationEnergyKjMol: number;
  /** Erro padrão de E_a em kJ/mol. */
  activationEnergyStdErrKjMol: number;
  /** Fator pré-exponencial η₀ em cP (mPa·s). */
  preExponentialEta0Cp: number;
  /** Fator pré-exponencial η₀ em Pa·s. */
  preExponentialEta0PaS: number;
  /** Coeficiente de determinação R² da regressão linear ln(η) vs 1/T. */
  r2: number;
  /** RMSE avaliado em viscosidade dinâmica η (cP). */
  rmseCp: number;
  /** Temperatura de referência T_ref (°C) usada no cálculo de η(T_ref). */
  referenceTempC: number;
  /** Viscosidade dinâmica calculada em T_ref (cP). */
  etaAtRefTempCp: number;
  /** Viscosidade dinâmica calculada em T_ref (Pa·s). */
  etaAtRefTempPaS: number;
  /** Indica se T_ref está fora do intervalo medido [T_min, T_max] por mais de 5 °C. */
  isExtrapolation: boolean;
  /** Coordenadas 1000/T (K⁻¹) dos pontos usados no ajuste. */
  invTemp1000K: number[];
  /** Coordenadas ln(η [cP]) dos pontos usados no ajuste. */
  lnViscosityCp: number[];
  /** Valores ajustados ln(η) na reta de Arrhenius. */
  fitLnViscosityCp: number[];
  /** Grade suave de temperaturas (°C) para plotagem de η(T). */
  curveTempC: number[];
  /** Curva suave de viscosidade dinâmica η(T) em cP. */
  curveViscosityCp: number[];
}

/** Resultado completo retornado por `computeViscometry`. */
export interface ViscometryResult {
  /** Pontos processados (ordenados por temperatura crescente). */
  points: ViscometryPoint[];
  /** Veredito técnico consolidado da auditoria. */
  verdict: ViscometryVerdict;
  /** Razões legíveis em português que fundamentam o veredito. */
  verdictReasons: string[];
  /** Índices (em `points`) dos pontos detectados como outliers. */
  outlierIndices: number[];
  /** Resumo de conformidade ASTM D1200. */
  astmCompliance: ViscometryAstmCompliance;
  /** Conferência cruzada entre valores do CSV e equação ASTM D1200. */
  formulaConsistency: ViscometryFormulaConsistency;

  /** Estatística descritiva completa de viscosidade dinâmica η (cP). */
  dynamicViscosityStats: ViscometryQuantityStats;
  /** Estatística descritiva completa de viscosidade cinemática ν (cSt). */
  kinematicViscosityStats: ViscometryQuantityStats;
  /** Estatística descritiva completa de temperatura T (°C). */
  temperatureStats: ViscometryQuantityStats;
  /** Estatística descritiva de tempo de escoamento t (s). */
  effluxTimeStats: ViscometryQuantityStats;
  /** Estatística descritiva de densidade ρ (g/cm³). */
  densityStats: ViscometryQuantityStats;

  /** Atalhos diretos para métricas principais. */
  meanViscosityCp: number;
  stdViscosityCp: number | null;
  cvViscosityPct: number | null;
  minViscosityCp: number;
  maxViscosityCp: number;
  meanKinematicCSt: number;
  meanTempC: number;
  stdTempC: number | null;
  minTempC: number;
  maxTempC: number;
  tempSpanC: number;
  meanEffluxTimeS: number | null;
  stdEffluxTimeS: number | null;
  meanDensityGCm3: number;

  /** Indica ensaio quase isotérmico (ΔT < 5 °C). */
  isNearlyIsothermal: boolean;
  /** Indica se o ajuste de Arrhenius é fisicamente válido e habilitado. */
  arrheniusValid: boolean;
  /** Resultado do ajuste de Arrhenius (ou `null` se não aplicável/inválido). */
  arrhenius: ViscometryArrheniusFit | null;

  /** Parâmetros efetivamente resolvidos. */
  resolvedParams: ResolvedViscometryParams;
  /** Quantidade de pontos válidos processados. */
  pointCount: number;
  /** Total de linhas recebidas antes de filtros e descartes. */
  totalInputRows: number;
  /** Linhas removidas pelo filtro `onlyPinned`. */
  filteredOutPinnedCount: number;
  /** Linhas descartadas por valores inválidos/não numéricos. */
  droppedCount: number;
  /** Indica se os pontos precisaram ser reordenados por temperatura. */
  wasSorted: boolean;
  /** Avisos e diagnósticos estruturados da auditoria técnica. */
  warnings: AnalysisWarning[];
}
