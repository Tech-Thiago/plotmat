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
};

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
 * Resultado completo da análise de Ensaio de Tração em unidades de engenharia (`MPa`, `GPa`, `mm/mm`).
 */
export interface TensileResult {
  /** Série original convertida para `MPa` vs `mm/mm`, sem suavização nem correção de *toe*. */
  rawSeries: SeriesData;
  /** Série efetivamente processada (após suavização e eventual deslocamento de *toe*). */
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
  /** Avisos informativos e diagnósticos emitidos durante o cálculo. */
  warnings: AnalysisWarning[];
}
