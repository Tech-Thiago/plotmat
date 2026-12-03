import type { AnalysisWarning } from '../../core/types/index.ts';

/**
 * Modo de entrada do eixo Y do espectro FTIR.
 */
export type FtirInputMode =
  | 'auto'
  | 'transmittance_pct'
  | 'transmittance_frac'
  | 'absorbance';

/**
 * Modo de entrada efetivamente detectado ou selecionado para o espectro bruto.
 */
export type FtirDetectedMode = Exclude<FtirInputMode, 'auto'>;

/**
 * Modo de exibição principal do espectro após processamento.
 */
export type FtirDisplayMode = 'transmittance_pct' | 'absorbance';

/**
 * Método de estimativa e subtração da linha de base em espaço de Absorbância.
 */
export type FtirBaselineMethod = 'rubberband' | 'snip' | 'linear' | 'none';

/**
 * Modo de normalização aplicada à absorbância corrigida.
 */
export type FtirNormalization = 'none' | 'minmax' | 'vector' | 'band';

/**
 * Função de perfil analítico ajustada localmente às bandas de absorção.
 */
export type FtirBandProfile = 'pseudo_voigt' | 'gaussian' | 'lorentzian';

/**
 * Classificação qualitativa da intensidade relativa da banda FTIR.
 */
export type FtirIntensityClass = 'muito_forte' | 'forte' | 'media' | 'fraca';

/**
 * Classificação qualitativa da largura à meia altura (FWHM) da banda FTIR.
 */
export type FtirWidthClass = 'larga' | 'media' | 'estreita';

/**
 * Modo de quantificação na razão de bandas (ex.: Índice de Carbonila).
 */
export type FtirBandRatioMode = 'area' | 'height';

/**
 * Categoria de material associada a uma atribuição vibracional.
 */
export type FtirMaterialCategory = 'organico' | 'polimero' | 'inorganico';

/**
 * Configuração da correção ATR de 1ª ordem por profundidade de penetração.
 */
export interface FtirAtrCorrectionParams {
  enabled: boolean;
  refWavenumberCm1?: number;
}

/**
 * Configuração resolvida da correção ATR.
 */
export interface ResolvedFtirAtrCorrectionParams {
  enabled: boolean;
  refWavenumberCm1: number;
}

/**
 * Configuração do filtro de suavização Savitzky-Golay aplicado à absorbância.
 */
export interface FtirSmoothingParams {
  enabled: boolean;
  windowSize: number;
  polyOrder: number;
}

/**
 * Configuração do cálculo de razão entre duas bandas (ex.: Índice de Carbonila).
 */
export interface FtirBandRatioParams {
  enabled: boolean;
  bandARange: [number, number];
  bandBRange: [number, number];
  mode: FtirBandRatioMode;
}

/**
 * Parâmetros configuráveis da análise de Espectroscopia FTIR.
 */
export interface FtirParams {
  /** Modo de entrada do sinal Y (padrão: `'auto'`). */
  inputMode?: FtirInputMode;
  /** Modo de exibição do vetor `displayY` (padrão: `'transmittance_pct'`). */
  displayMode?: FtirDisplayMode;
  /** Faixa de análise opcional em $\text{cm}^{-1}$ (aceita `[4000, 400]` ou `[400, 4000]`). */
  wavenumberRange?: [number, number] | null;
  /** Correção ATR de 1ª ordem ($A_{\text{corr}} = A \cdot \tilde{\nu} / \tilde{\nu}_{\text{ref}}$). */
  atrCorrection?: FtirAtrCorrectionParams;
  /** Máscara linear na região do dubleto de $\text{CO}_2$ atmosférico (`2400–2280 cm⁻¹`). */
  maskCo2?: boolean;
  /** Método de estimativa de linha de base em Absorbância (padrão: `'rubberband'`). */
  baselineMethod?: FtirBaselineMethod;
  /** Número de iterações do algoritmo SNIP quando `baselineMethod === 'snip'` (padrão: `32`). */
  snipIterations?: number;
  /** Suavização polinomial de Savitzky-Golay (desligada por padrão). */
  smoothing?: FtirSmoothingParams;
  /** Normalização da absorbância corrigida (padrão: `'none'`). */
  normalization?: FtirNormalization;
  /** Número de onda de referência em $\text{cm}^{-1}$ para `normalization === 'band'`. */
  referenceWavenumberCm1?: number;
  /** Proeminência mínima em % da absorbância máxima acima da linha de base (padrão: `3`). */
  minProminencePct?: number;
  /** Distância mínima entre bandas detectadas em $\text{cm}^{-1}$ (padrão: `15`). */
  minBandDistanceCm1?: number;
  /** Número máximo de bandas extraídas por ordem de proeminência/intensidade (padrão: `30`). */
  maxBands?: number;
  /** Perfil analítico empregado na deconvolução local (padrão: `'pseudo_voigt'`). */
  bandProfile?: FtirBandProfile;
  /** Cálculo opcional de razão entre duas janelas espectrais (desligado por padrão). */
  bandRatio?: FtirBandRatioParams;
}

/**
 * Parâmetros totalmente resolvidos com valores padrão aplicados.
 */
export interface ResolvedFtirParams {
  inputMode: FtirInputMode;
  displayMode: FtirDisplayMode;
  wavenumberRange: [number, number] | null;
  atrCorrection: ResolvedFtirAtrCorrectionParams;
  maskCo2: boolean;
  baselineMethod: FtirBaselineMethod;
  snipIterations: number;
  smoothing: FtirSmoothingParams;
  normalization: FtirNormalization;
  referenceWavenumberCm1?: number;
  minProminencePct: number;
  minBandDistanceCm1: number;
  maxBands: number;
  bandProfile: FtirBandProfile;
  bandRatio: FtirBandRatioParams;
}

/**
 * Parâmetros padrão recomendados para análise de Espectroscopia FTIR.
 */
export const defaultFtirParams: ResolvedFtirParams = {
  inputMode: 'auto',
  displayMode: 'transmittance_pct',
  wavenumberRange: null,
  atrCorrection: {
    enabled: false,
    refWavenumberCm1: 1000,
  },
  maskCo2: false,
  baselineMethod: 'rubberband',
  snipIterations: 32,
  smoothing: {
    enabled: false,
    windowSize: 9,
    polyOrder: 2,
  },
  normalization: 'none',
  referenceWavenumberCm1: undefined,
  minProminencePct: 3,
  minBandDistanceCm1: 15,
  maxBands: 30,
  bandProfile: 'pseudo_voigt',
  bandRatio: {
    enabled: false,
    bandARange: [1700, 1760],
    bandBRange: [1440, 1485],
    mode: 'area',
  },
};

/**
 * Dados de entrada experimentais de FTIR compatíveis com `TechniqueModule`.
 */
export interface FtirInput {
  /** Vetor de números de onda $\tilde{\nu}$ em $\text{cm}^{-1}$. */
  rawWavenumber: readonly number[];
  /** Vetor de transmitância (`%T` ou fração) ou absorbância medida. */
  rawY: readonly number[];
  /** Nome opcional da amostra. */
  sampleName?: string;
}

/**
 * Sugestão preliminar de atribuição de grupo funcional / modo vibracional para uma banda.
 */
export interface FtirAssignmentSuggestion {
  id: string;
  group: string;
  vibration: string;
  rangeCm1: [number, number];
  expectedWidths: readonly FtirWidthClass[];
  category: FtirMaterialCategory;
  examples: string;
  confidence: 'alta' | 'media' | 'baixa';
  score: number;
}

/**
 * Banda vibracional individual caracterizada por deconvolução local e atribuição preliminar.
 */
export interface FtirBand {
  /** Índice posicional da banda no vetor interno `wavenumberCm1`. */
  index: number;
  /** Número de onda refinado $\tilde{\nu}_0$ em $\text{cm}^{-1}$. */
  wavenumberCm1: number;
  /** Absorbância líquida ajustada acima da linha de base (u.a.). */
  absorbanceNet: number;
  /** Absorbância total pré-processada no ponto máximo (u.a.). */
  absorbanceTotal: number;
  /** Intensidade relativa $A / A_{\max} \times 100$ em porcentagem. */
  relativeIntensityPct: number;
  /** Transmitância equivalente no máximo da banda ($100 \cdot 10^{-A_{\text{net}}}$) em %. */
  transmittancePct: number;
  /** Largura à meia altura (FWHM) em $\text{cm}^{-1}$. */
  fwhmCm1: number;
  /** Área integrada do perfil ajustado em $\text{A}\cdot\text{cm}^{-1}$. */
  area: number;
  /** Fração Lorentziana $\eta \in [0, 1]$ do perfil ajustado. */
  eta: number;
  /** Classificação qualitativa de intensidade relativa. */
  intensityClass: FtirIntensityClass;
  /** Classificação qualitativa de largura à meia altura. */
  widthClass: FtirWidthClass;
  /** Coeficiente de determinação ($R^2$) do ajuste local. */
  fitR2: number;
  /** Estratégia efetivamente usada no ajuste local da banda. */
  fitMethod: 'profile_fit' | 'direct_interpolation';
  /** Perfil analítico configurado para o ajuste. */
  profile: FtirBandProfile;
  /** Janela espectral $[\tilde{\nu}_{\min}, \tilde{\nu}_{\max}]$ usada no ajuste. */
  fitWindowCm1: [number, number];
  /** Curva ajustada sobre a janela local para plotagem. */
  fittedCurve: {
    wavenumberCm1: number[];
    absorbanceNet: number[];
  };
  /** Sugestões preliminares de atribuição de grupos funcionais ordenadas por aderência. */
  suggestedAssignments: FtirAssignmentSuggestion[];
}

/**
 * Resultado da razão entre duas bandas espectrais (ex.: Índice de Carbonila).
 */
export interface FtirBandRatioResult {
  mode: FtirBandRatioMode;
  bandARange: [number, number];
  bandBRange: [number, number];
  valueA: number;
  valueB: number;
  ratio: number | null;
}

/**
 * Resultado completo do processamento matemático de um espectro FTIR.
 */
export interface FtirResult {
  wavenumberCm1: number[];
  rawY: number[];
  detectedInputMode: FtirDetectedMode;
  displayMode: FtirDisplayMode;
  absorbanceRaw: number[];
  absorbancePreprocessed: number[];
  baselineAbsorbance: number[];
  absorbanceCorrected: number[];
  transmittanceRawPct: number[];
  transmittanceCorrectedPct: number[];
  displayY: number[];
  bands: FtirBand[];
  bandRatio: FtirBandRatioResult | null;
  resolvedParams: ResolvedFtirParams;
  pointCount: number;
  wasReversed: boolean;
  wasSorted: boolean;
  droppedCount: number;
  duplicateXCount: number;
  warnings: AnalysisWarning[];
}
