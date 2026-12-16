import type { AnalysisWarning } from '../../core/types/index.ts';

/**
 * Método de correção de linha de base para remoção de fundo de fluorescência em Raman.
 */
export type RamanBaselineMethod = 'none' | 'linear' | 'poly_anchor' | 'asls';

/**
 * Modo de normalização da intensidade Raman após correção de linha de base.
 */
export type RamanNormalization = 'none' | 'max' | 'area';

/**
 * Categoria de material associada a uma banda Raman de referência.
 */
export type RamanMaterialCategory =
  | 'carbono'
  | 'semicondutor'
  | 'oxido'
  | 'polimero'
  | 'inorganico';

/**
 * Configuração do removedor de raios cósmicos (despiking) de Whitaker-Hayes (2018).
 */
export interface RamanDespikingParams {
  enabled: boolean;
  /** Limiar do Z-score modificado sobre a 1ª diferença (padrão: 7,0). */
  zThreshold: number;
}

/**
 * Configuração do filtro de suavização Savitzky-Golay.
 */
export interface RamanSmoothingParams {
  enabled: boolean;
  windowSize: number;
  polyOrder: number;
}

/**
 * Configuração da seleção de dois picos para cálculo de razão (ex.: I_D / I_G).
 */
export interface RamanPeakRatioParams {
  enabled: boolean;
  /** Posição alvo (cm⁻¹) do pico numerador (ex.: 1350 para banda D). */
  peak1TargetCm1: number;
  /** Posição alvo (cm⁻¹) do pico denominador (ex.: 1580 para banda G). */
  peak2TargetCm1: number;
  /** Tolerância máxima (cm⁻¹) para associar um pico detectado à posição alvo. */
  toleranceCm1: number;
  /** Rótulo opcional do numerador (ex.: 'D'). */
  peak1Label?: string;
  /** Rótulo opcional do denominador (ex.: 'G'). */
  peak2Label?: string;
}

/**
 * Parâmetros configuráveis do processamento de Espectroscopia Raman.
 */
export interface RamanParams {
  /** Faixa opcional de deslocamento Raman [min, max] em cm⁻¹. */
  shiftRange?: [number, number] | null;
  /** Comprimento de onda do laser de excitação em nm (ex.: 514, 532, 633, 785). */
  laserWavelengthNm?: number | null;
  /** Remoção opcional de raios cósmicos (Whitaker-Hayes) antes da linha de base e suavização. */
  despiking?: RamanDespikingParams;
  /** Suavização opcional via filtro de Savitzky-Golay. */
  smoothing?: RamanSmoothingParams;
  /** Método de correção de linha de base (padrão: `'poly_anchor'`). */
  baselineMethod?: RamanBaselineMethod;
  /** Grau do polinômio para correção `'poly_anchor'` (2 a 6, padrão: 3). */
  baselinePolyOrder?: number;
  /** Número de pontos âncora / segmentos para `'poly_anchor'` (padrão: 12). */
  baselineAnchorCount?: number;
  /** Expoente log₁₀(λ) de suavidade para AsLS (3 a 8, padrão: 6 -> λ = 10⁶). */
  aslsLambdaExp?: number;
  /** Parâmetro de assimetria p para AsLS (0,0005 a 0,1, padrão: 0,001). */
  aslsP?: number;
  /** Número de iterações do algoritmo AsLS (padrão: 10). */
  aslsIterations?: number;
  /** Trunca intensidades negativas residuais em zero após subtração da linha de base (padrão: `true`). */
  clampNegativeAfterBaseline?: boolean;
  /** Normalização após correção de linha de base (padrão: `'none'`). */
  normalization?: RamanNormalization;
  /** Proeminência mínima em % da intensidade máxima corrigida (padrão: 5). */
  minProminencePct?: number;
  /** Distância mínima entre picos detectados em cm⁻¹ (padrão: 20). */
  minPeakDistanceCm1?: number;
  /** Largura mínima à meia altura (FWHM) em cm⁻¹ para aceitar um pico (0 desativa, padrão: 3). */
  minFwhmCm1?: number;
  /** Largura máxima à meia altura (FWHM) em cm⁻¹ para aceitar um pico (0 desativa, padrão: 250). */
  maxFwhmCm1?: number;
  /** Número máximo de picos retornados (padrão: 25). */
  maxPeaks?: number;
  /** Configuração opcional de razão entre dois picos selecionados (ex.: I_D / I_G). */
  peakRatio?: RamanPeakRatioParams;
}

/**
 * Parâmetros resolvidos com todos os valores padrão aplicados.
 */
export interface ResolvedRamanParams {
  shiftRange: [number, number] | null;
  laserWavelengthNm: number | null;
  despiking: RamanDespikingParams;
  smoothing: RamanSmoothingParams;
  baselineMethod: RamanBaselineMethod;
  baselinePolyOrder: number;
  baselineAnchorCount: number;
  aslsLambdaExp: number;
  aslsP: number;
  aslsIterations: number;
  clampNegativeAfterBaseline: boolean;
  normalization: RamanNormalization;
  minProminencePct: number;
  minPeakDistanceCm1: number;
  minFwhmCm1: number;
  maxFwhmCm1: number;
  maxPeaks: number;
  peakRatio: RamanPeakRatioParams;
}

/**
 * Parâmetros padrão recomendados para Espectroscopia Raman.
 */
export const defaultRamanParams: ResolvedRamanParams = {
  shiftRange: null,
  laserWavelengthNm: 532,
  despiking: {
    enabled: false,
    zThreshold: 7,
  },
  smoothing: {
    enabled: false,
    windowSize: 9,
    polyOrder: 2,
  },
  baselineMethod: 'poly_anchor',
  baselinePolyOrder: 3,
  baselineAnchorCount: 12,
  aslsLambdaExp: 6,
  aslsP: 0.001,
  aslsIterations: 10,
  clampNegativeAfterBaseline: true,
  normalization: 'none',
  minProminencePct: 5,
  minPeakDistanceCm1: 20,
  minFwhmCm1: 3,
  maxFwhmCm1: 250,
  maxPeaks: 25,
  peakRatio: {
    enabled: false,
    peak1TargetCm1: 1350,
    peak2TargetCm1: 1580,
    toleranceCm1: 60,
    peak1Label: 'D',
    peak2Label: 'G',
  },
};

/**
 * Dados de entrada experimentais de Espectroscopia Raman.
 */
export interface RamanInput {
  /** Deslocamento Raman (cm⁻¹). */
  rawShiftCm1: readonly number[];
  /** Intensidade Raman (u.a. ou contagens). */
  rawIntensity: readonly number[];
  /** Nome opcional da amostra. */
  sampleName?: string;
}

/**
 * Sugestão de atribuição vibracional para um pico Raman detectado.
 */
export interface RamanAssignmentSuggestion {
  id: string;
  band: string;
  material: string;
  vibration: string;
  rangeCm1: [number, number];
  typicalCm1: number;
  category: RamanMaterialCategory;
  confidence: 'alta' | 'media' | 'baixa';
  score: number;
}

/**
 * Pico Raman individual detectado e caracterizado.
 */
export interface RamanPeak {
  /** Índice do ponto discreto mais próximo no vetor `shiftCm1`. */
  index: number;
  /** Posição refinada do pico em cm⁻¹ (interpolação parabólica local). */
  shiftCm1: number;
  /** Intensidade processada (corrigida e normalizada, se ativo) no máximo do pico. */
  intensity: number;
  /** Intensidade na curva pré-linha-de-base (bruta ou suavizada) no índice do pico. */
  rawIntensity: number;
  /** Intensidade relativa em % do pico mais intenso. */
  relativeIntensityPct: number;
  /** Proeminência absoluta acima dos vales adjacentes (na escala processada). */
  prominence: number;
  /** Proeminência relativa em % (limitada fisicamente ao intervalo [0, 100]). */
  prominencePct: number;
  /** Largura à meia altura (FWHM) em cm⁻¹. */
  fwhmCm1: number;
  /** Área aproximada do pico integrada pela regra dos trapézios. */
  area: number;
  /** Intervalo [xMin, xMax] em cm⁻¹ utilizado na integração da área do pico. */
  integrationWindowCm1: [number, number];
  /** Sugestões de atribuição de bandas Raman ordenadas por aderência. */
  suggestedAssignments: RamanAssignmentSuggestion[];
}

/**
 * Resultado do cálculo de razão entre dois picos selecionados (ex.: I_D / I_G).
 */
export interface RamanPeakRatioResult {
  peak1Label: string;
  peak2Label: string;
  peak1TargetCm1: number;
  peak2TargetCm1: number;
  peak1: RamanPeak | null;
  peak2: RamanPeak | null;
  /** Razão por altura/intensidade: I_1 / I_2. */
  intensityRatio: number | null;
  /** Razão por área aproximada: A_1 / A_2. */
  areaRatio: number | null;
  /** Comprimento de onda do laser (nm) usado para Cançado, quando definido. */
  laserWavelengthNm: number | null;
  /** Tamanho médio do cristalito no plano L_a (nm) pela equação de Cançado (2006), quando aplicável a D/G. */
  crystalliteSizeLaNm: number | null;
}

/**
 * Resultado completo do processamento matemático de um espectro Raman.
 */
export interface RamanResult {
  /** Deslocamento Raman ordenado em ordem crescente (cm⁻¹). */
  shiftCm1: number[];
  /** Intensidade original sanitizada e ordenada. */
  rawIntensity: number[];
  /** Intensidade após suavização Savitzky-Golay (ou cópia da bruta se desligada). */
  smoothedIntensity: number[];
  /** Linha de base estimada (na mesma escala de `smoothedIntensity`). */
  baseline: number[];
  /** Intensidade após subtração da linha de base (antes da normalização). */
  baselineCorrected: number[];
  /** Intensidade final após correção de linha de base e normalização opcional. */
  processedIntensity: number[];
  /** Pontos âncora [shiftCm1, intensity] usados quando `baselineMethod === 'poly_anchor'`. */
  anchorPoints: Array<[number, number]>;
  /** Picos detectados ordenados por posição crescente em cm⁻¹. */
  peaks: RamanPeak[];
  /** Pico de maior intensidade (ou `null` se nenhum pico foi detectado). */
  mainPeak: RamanPeak | null;
  /** Resultado da razão entre dois picos selecionados (quando habilitada). */
  peakRatio: RamanPeakRatioResult | null;
  /** Área total sob o espectro corrigido antes da normalização. */
  totalCorrectedArea: number;
  /** Fator escalar aplicado na normalização (1 se `'none'`). */
  normalizationFactor: number;
  /** Parâmetros efetivamente aplicados no cálculo. */
  resolvedParams: ResolvedRamanParams;
  /** Quantidade de pontos válidos processados. */
  pointCount: number;
  /** Indica se os pontos precisaram ser reordenados em X crescente. */
  wasSorted: boolean;
  /** Quantidade de pontos descartados (NaN/Infinito/fora da faixa). */
  droppedCount: number;
  /** Quantidade de posições X duplicadas consolidadas por média. */
  duplicateXCount: number;
  /** Quantidade de spikes (raios cósmicos) removidos pelo filtro de Whitaker-Hayes. */
  despikedCount: number;
  /** Avisos gerados durante o processamento. */
  warnings: AnalysisWarning[];
}
