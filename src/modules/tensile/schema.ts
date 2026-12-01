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
};

/**
 * Resultado do ajuste da lei de encruamento de Hollomon ($\sigma_v = K \cdot \varepsilon_v^n$, ASTM E646).
 */
export interface HollomonFitResult {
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
  /** Módulo de elasticidade (Young) em `MPa`. */
  youngsModulusMPa: number;
  /** Módulo de elasticidade (Young) em `GPa`. */
  youngsModulusGPa: number;
  /** Erro padrão associado ao módulo de elasticidade em `GPa`. */
  youngsModulusStdErrorGPa: number;
  /** Deslocamento horizontal aplicado pela correção de *toe* em `mm/mm` (`0` quando desligada). */
  toeShiftStrain: number;
  /** Tensão de escoamento convencional pelo método offset em `MPa`, ou `null` se não houver interseção. */
  yieldStrengthMPa: number | null;
  /** Deformação no ponto de escoamento convencional em `mm/mm`, ou `null` se não houver interseção. */
  yieldStrain: number | null;
  /** Parâmetros geométricos da reta auxiliar tracejada de escoamento. */
  offsetLine: TensileOffsetLine;
  /** Limite de resistência à tração (UTS) em `MPa`. */
  utsMPa: number;
  /** Deformação uniforme correspondente ao pico de tensão (UTS) em `mm/mm`. */
  uniformStrain: number;
  /** Tensão registrada no último ponto do ensaio (ruptura) em `MPa`. */
  fractureStressMPa: number;
  /** Deformação registrada no último ponto do ensaio (ruptura) em `mm/mm`. */
  fractureStrain: number;
  /** Módulo de tenacidade ($U_T$, área sob a curva processada para $\varepsilon \ge 0$) em `MJ/m³`. */
  toughnessMJm3: number;
  /** Quantidade de pontos descartados no final pelo recorte pós-fratura (`0` quando desligado ou sem queda brusca). */
  trimmedPostFracturePoints: number;
  /** Módulo de resiliência ($U_r = \sigma_{0,2}^2 / (2E)$) em `MJ/m³`, ou `null` se não houver escoamento definido. */
  resilienceMJm3: number | null;
  /** Curva tensão–deformação verdadeira ($\sigma_v \times \varepsilon_v$) limitada estritamente de $\varepsilon \ge 0$ até o índice do UTS. */
  trueSeries: SeriesData;
  /** Tensão verdadeira correspondente ao início da estricção (UTS) em `MPa`. */
  trueUtsMPa: number;
  /** Deformação verdadeira uniforme correspondente ao início da estricção (UTS) em `mm/mm`. */
  trueUniformStrain: number;
  /** Resultado do ajuste de encruamento de Hollomon (ASTM E646), ou `null` se indisponível. */
  hollomonFit: HollomonFitResult | null;
  /** Avisos informativos e diagnósticos emitidos durante o cálculo. */
  warnings: AnalysisWarning[];
}
