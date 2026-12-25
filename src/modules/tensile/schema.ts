import type {
  AnalysisWarning,
  LinearFitResult,
  SeriesData,
} from '../../core/types/index.ts';
import type {
  CrossSectionGeometry,
  ForceUnit,
  LengthUnit,
  StrainUnit,
  StressUnit,
} from '../../core/units/index.ts';

/**
 * Modo de entrada dos vetores experimentais de tração.
 */
export type TensileInputMode = 'force-displacement' | 'stress-strain';

/**
 * Dimensões iniciais do corpo de prova necessárias para conversão
 * de força-deslocamento em tensão-deformação de engenharia.
 */
export interface TensileSpecimen {
  /** Comprimento útil inicial ($L_0$) do corpo de prova ou extensômetro. */
  gaugeLength: number;
  /** Unidade de comprimento de $L_0$. */
  gaugeLengthUnit: LengthUnit;
  /** Geometria da seção transversal inicial ($A_0$). */
  geometry: CrossSectionGeometry;
}

/**
 * Entrada de ensaio de tração no modo força-deslocamento.
 */
export interface TensileForceDisplacementInput {
  inputMode: 'force-displacement';
  /** Vetor de deslocamento ou alongamento ($\Delta L$). */
  rawX: readonly number[];
  /** Vetor de força ($F$). */
  rawY: readonly number[];
  /** Unidade do deslocamento de entrada. */
  xUnit: LengthUnit;
  /** Unidade da força de entrada. */
  yUnit: ForceUnit;
  /** Dados geométricos do corpo de prova ($L_0$ e $A_0$). */
  specimen: TensileSpecimen;
  /** Nome opcional da amostra para identificação da série. */
  sampleName?: string;
}

/**
 * Entrada de ensaio de tração já expressa em tensão-deformação.
 */
export interface TensileStressStrainInput {
  inputMode: 'stress-strain';
  /** Vetor de deformação ($\varepsilon$). */
  rawX: readonly number[];
  /** Vetor de tensão ($\sigma$). */
  rawY: readonly number[];
  /** Unidade da deformação de entrada. */
  xUnit: StrainUnit;
  /** Unidade da tensão de entrada. */
  yUnit: StressUnit;
  /** Metadados opcionais do corpo de prova. */
  specimen?: Partial<TensileSpecimen>;
  /** Nome opcional da amostra para identificação da série. */
  sampleName?: string;
}

/**
 * Entrada aceita pelo módulo de Ensaio de Tração.
 */
export type TensileInput =
  | TensileForceDisplacementInput
  | TensileStressStrainInput;

/**
 * Configuração do filtro de suavização Savitzky-Golay aplicado à tensão.
 */
export interface TensileSmoothingParams {
  enabled: boolean;
  windowSize: number;
  polyOrder: number;
}

/**
 * Método de determinação do módulo de elasticidade.
 */
export type TensileModulusMode = 'linear' | 'chord' | 'secant';

/**
 * Método de determinação do limite de escoamento.
 */
export type TensileYieldMode = 'offset' | 'zero_slope' | 'luders';

/**
 * Estado de aplicabilidade física do ajuste de Hollomon ($\sigma_v = K\varepsilon_v^n$).
 */
export interface HollomonStatus {
  applicable: boolean;
  reason: string | null;
}

/**
 * Parâmetros configuráveis da análise mecânica de tração.
 */
export interface TensileParams {
  /** Parâmetros do filtro Savitzky-Golay sobre a curva de tensão. */
  smoothing: TensileSmoothingParams;
  /** Ativa a correção da região de acomodação inicial (*toe region*, ASTM D638). */
  toeCorrection: boolean;
  /** Intervalo manual `[xMin, xMax]` (em `mm/mm`) para ajuste do módulo elástico, ou `null` para estimativa automática. */
  elasticRange: [number, number] | null;
  /** Deslocamento percentual em razão adimensional para tensão de escoamento (padrão: `0.002` = 0,2%). */
  yieldOffset: number;
  /** Ativa o recorte automático da cauda pós-fratura após queda brusca de tensão em relação ao UTS. */
  trimPostFracture: boolean;
  /** Queda percentual em relação ao pico de tensão (UTS) usada como critério de recorte pós-fratura (padrão: `80`). */
  postFractureDropPercent: number;
  /** Intervalo opcional `[epsVMin, epsVMax]` em deformação verdadeira (`mm/mm`) para o ajuste de Hollomon, ou `null` para automático (escoamento até UTS). */
  hollomonRange: [number, number] | null;
  /** Método de determinação do módulo elástico (padrão: `'linear'`). */
  modulusMode?: TensileModulusMode;
  /** Faixa de deformação `[eps1, eps2]` em `mm/mm` para módulo cordal (padrão: `[0.0005, 0.0025]`, ISO 527-1). */
  chordRange?: [number, number];
  /** Deformação alvo em `mm/mm` para módulo secante (padrão: `0.01`, ASTM D638). */
  secantStrain?: number;
  /** Método de determinação do escoamento (padrão: `'offset'`). */
  yieldMode?: TensileYieldMode;
  /** Rigidez da máquina universal em `kN/mm` para compensação de compliância no modo força × deslocamento. */
  machineStiffnessKnPerMm?: number;
  /** Subtrai a força/tensão inicial quando há pré-carga ou célula não tarada (padrão: `false`). */
  zeroInitialLoad?: boolean;
}

/**
 * Parâmetros padrão recomendados para Ensaio de Tração.
 */
export const defaultTensileParams: TensileParams = {
  smoothing: {
    enabled: false,
    windowSize: 11,
    polyOrder: 2,
  },
  toeCorrection: false,
  elasticRange: null,
  yieldOffset: 0.002,
  trimPostFracture: false,
  postFractureDropPercent: 80,
  hollomonRange: null,
  modulusMode: 'linear',
  chordRange: [0.0005, 0.0025],
  secantStrain: 0.01,
  yieldMode: 'offset',
  zeroInitialLoad: false,
};

/**
 * Resultado do ajuste da lei de encruamento de Hollomon ($\sigma_v = K \cdot \varepsilon_v^n$, ASTM E646).
 */
export interface HollomonFitResult {
  /** Indica que o ajuste atendeu aos critérios físicos de encruamento uniforme. */
  applicable: true;
  /** Base de deformação utilizada no ajuste de Hollomon: plástica verdadeira (`'plastic'`, $\varepsilon_p = \varepsilon_t - \sigma_t / E$, ASTM E646) ou total (`'total'`, fallback). */
  strainBasis: 'plastic' | 'total';
  /** Coeficiente de resistência $K$ em `MPa`. */
  kMPa: number;
  /** Expoente de encruamento $n$ (adimensional). */
  n: number;
  /** Erro padrão de $n$ proveniente da regressão linear em log–log. */
  nStandardError: number;
  /** Intercepto $\ln K$ da regressão linear em log–log. */
  lnK: number;
  /** Coeficiente de determinação ($R^2$) no espaço $\ln\sigma_v \times \ln\varepsilon_v$. */
  r2: number;
  /** Raiz do erro quadrático médio (RMSE) no espaço $\ln\sigma_v$. */
  rmseLog: number;
  /** Quantidade de pontos válidos utilizados no ajuste de Hollomon. */
  pointCount: number;
  /** Domínio real em $\varepsilon_v$ (`mm/mm`) efetivamente utilizado no ajuste. */
  trueStrainRange: [number, number];
  /** Resultado completo da regressão linear em $\ln\sigma_v \times \ln\varepsilon_v$, incluindo resíduos. */
  logFit: LinearFitResult;
  /** Pontos da curva predita $\sigma_v = K \cdot \varepsilon_v^n$ no intervalo ajustado para sobreposição. */
  predictedTrueCurve: { x: number[]; y: number[] };
}

/**
 * Definição geométrica da reta auxiliar de escoamento (offset) para plotagem.
 */
export interface TensileOffsetLine {
  slope: number;
  intercept: number;
  startX: number;
  endX: number;
}

/**
 * Segmento representativo do módulo elástico efetivo (`linear`, `chord` ou `secant`)
 * em unidades de engenharia (`mm/mm` e `MPa`) para exibição gráfica.
 */
export interface TensileModulusLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/**
 * Resultado completo da análise de Ensaio de Tração em unidades de engenharia (`MPa`, `GPa`, `mm/mm`)
 * e grandezas verdadeiras até o início da estricção.
 */
export interface TensileResult {
  /** Série original convertida para `MPa` vs `mm/mm`, sem suavização nem correção de *toe*. */
  rawSeries: SeriesData;
  /** Série efetivamente processada (após suavização, eventual deslocamento de *toe* e eventual recorte pós-fratura). */
  processedSeries: SeriesData;
  /** Resultado da regressão linear no regime elástico (`MPa` vs `mm/mm`). */
  elasticFit: LinearFitResult;
  /** Método efetivamente utilizado para o módulo elástico. */
  modulusMode: TensileModulusMode;
  /** Método efetivamente utilizado para o limite de escoamento. */
  yieldMode: TensileYieldMode;
  /** Módulo de elasticidade (Young, cordal ou secante) em `MPa`. */
  youngsModulusMPa: number;
  /** Módulo de elasticidade (Young, cordal ou secante) em `GPa`. */
  youngsModulusGPa: number;
  /** Erro padrão associado ao módulo de elasticidade em `GPa`, ou `null` quando não estimado estatisticamente (cordal/secante). */
  youngsModulusStdErrorGPa: number | null;
  /** Deslocamento horizontal aplicado pela correção de *toe* em `mm/mm` (`0` quando desligada). */
  toeShiftStrain: number;
  /** Tensão de escoamento em `MPa` (no modo `'luders'`, corresponde ao limite inferior $R_{eL}$ conforme ISO 6892-1), ou `null` se não houver interseção/detecção. */
  yieldStrengthMPa: number | null;
  /** Deformação no ponto de escoamento em `mm/mm`, ou `null` se não houver interseção/detecção. */
  yieldStrain: number | null;
  /** Limite de escoamento superior ($R_{eH}$) em `MPa` no modo `'luders'`, ou `null` nos demais modos. */
  upperYieldMpa: number | null;
  /** Deformação no limite de escoamento superior ($R_{eH}$) em `mm/mm` no modo `'luders'`, ou `null`. */
  upperYieldStrain: number | null;
  /** Limite de escoamento inferior ($R_{eL}$) em `MPa` no modo `'luders'`, ou `null` nos demais modos. */
  lowerYieldMpa: number | null;
  /** Parâmetros geométricos da reta auxiliar tracejada de escoamento. */
  offsetLine: TensileOffsetLine;
  /** Segmento efetivo utilizado para o cálculo do módulo elástico (`linear`, `chord` ou `secant`). */
  modulusLine: TensileModulusLine;
  /** Limite de resistência à tração (UTS) em `MPa`. */
  utsMPa: number;
  /** Deformação uniforme correspondente ao pico de tensão (UTS) em `mm/mm`. */
  uniformStrain: number;
  /** Tensão registrada no último ponto do ensaio (ou ruptura) em `MPa`. */
  fractureStressMPa: number;
  /** Deformação registrada no último ponto do ensaio (ou ruptura) em `mm/mm`. */
  fractureStrain: number;
  /** Indica se houve ruptura confirmada pós-UTS (queda brusca $\ge 25\%$ ou recorte pós-fratura), diferenciando ruptura real de ensaio interrompido. */
  fractureConfirmed: boolean;
  /** Tensão nominal a 100% de deformação ($\varepsilon = 1{,}0$, ASTM D412), ou `null` se não atingida. */
  modulus100Mpa: number | null;
  /** Tensão nominal a 200% de deformação ($\varepsilon = 2{,}0$, ASTM D412), ou `null` se não atingida. */
  modulus200Mpa: number | null;
  /** Tensão nominal a 300% de deformação ($\varepsilon = 3{,}0$, ASTM D412), ou `null` se não atingida. */
  modulus300Mpa: number | null;
  /** Módulo de tenacidade ($U_T$, área sob a curva processada para $\varepsilon \ge 0$) em `MJ/m³`. */
  toughnessMJm3: number;
  /** Quantidade de pontos descartados no final pelo recorte pós-fratura (`0` quando desligado ou sem queda brusca). */
  trimmedPostFracturePoints: number;
  /** Módulo de resiliência ($U_r = \sigma_y^2 / (2E)$) em `MJ/m³`, ou `null` se não houver escoamento definido. */
  resilienceMJm3: number | null;
  /** Curva tensão–deformação verdadeira ($\sigma_v \times \varepsilon_v$) limitada estritamente de $\varepsilon \ge 0$ até o índice do UTS. */
  trueSeries: SeriesData;
  /** Tensão verdadeira correspondente ao início da estricção (UTS) em `MPa`. */
  trueUtsMPa: number;
  /** Deformação verdadeira uniforme correspondente ao início da estricção (UTS) em `mm/mm`. */
  trueUniformStrain: number;
  /** Resultado do ajuste de encruamento de Hollomon (ASTM E646), ou `null` se não aplicável ou indisponível. */
  hollomonFit: HollomonFitResult | null;
  /** Estado de aplicabilidade do modelo de Hollomon e eventual motivo de rejeição física. */
  hollomonStatus: HollomonStatus;
  /** Avisos informativos e diagnósticos emitidos durante o cálculo. */
  warnings: AnalysisWarning[];
}
