import type { AnalysisWarning } from '../../core/types/index.ts';

/**
 * Fonte de radiação X utilizada no difratômetro.
 */
export type XrdRadiation =
  | 'Cu_Ka1'
  | 'Cu_Ka_avg'
  | 'Co_Ka'
  | 'Mo_Ka'
  | 'Cr_Ka'
  | 'custom';

/**
 * Metadados físicos de cada linha de emissão característica de raios X.
 */
export interface XrdRadiationInfo {
  wavelengthAngstrom: number;
  ka2WavelengthAngstrom?: number;
  label: string;
}

/**
 * Mapa de comprimentos de onda característicos ($\text{Å}$) para alvos comuns de DRX.
 */
export const XRD_RADIATION_INFO: Record<
  Exclude<XrdRadiation, 'custom'>,
  XrdRadiationInfo
> = {
  Cu_Ka1: {
    wavelengthAngstrom: 1.5406,
    ka2WavelengthAngstrom: 1.54439,
    label: 'Cu Kα₁ (1,5406 Å)',
  },
  Cu_Ka_avg: {
    wavelengthAngstrom: 1.5418,
    label: 'Cu Kα médio (1,5418 Å)',
  },
  Co_Ka: {
    wavelengthAngstrom: 1.78897,
    ka2WavelengthAngstrom: 1.79285,
    label: 'Co Kα (1,78897 Å)',
  },
  Mo_Ka: {
    wavelengthAngstrom: 0.71073,
    ka2WavelengthAngstrom: 0.71359,
    label: 'Mo Kα (0,71073 Å)',
  },
  Cr_Ka: {
    wavelengthAngstrom: 2.2897,
    ka2WavelengthAngstrom: 2.29361,
    label: 'Cr Kα (2,2897 Å)',
  },
};

/**
 * Retorna o comprimento de onda $\lambda_{\text{K}\alpha_2}$ (em Å) para fontes características
 * que possuem dubleto $\text{K}\alpha_1/\text{K}\alpha_2$ definido, ou `null` quando indisponível.
 */
export function getKa2WavelengthAngstrom(
  radiation: XrdRadiation = 'Cu_Ka1',
): number | null {
  if (radiation === 'custom') return null;
  return XRD_RADIATION_INFO[radiation].ka2WavelengthAngstrom ?? null;
}

/**
 * Resolve o comprimento de onda $\lambda$ (em Å) e rótulo descritivo a partir da radiação selecionada.
 * Faz fallback seguro para Cu Kα₁ (1,5406 Å) caso `'custom'` possua valor inválido ou ausente.
 */
export function resolveXrdWavelength(
  radiation: XrdRadiation = 'Cu_Ka1',
  customWavelengthAngstrom?: number,
): {
  wavelengthAngstrom: number;
  label: string;
  usedFallback: boolean;
} {
  if (radiation === 'custom') {
    if (
      typeof customWavelengthAngstrom === 'number' &&
      Number.isFinite(customWavelengthAngstrom) &&
      customWavelengthAngstrom > 0
    ) {
      return {
        wavelengthAngstrom: customWavelengthAngstrom,
        label: `Personalizada (${customWavelengthAngstrom.toFixed(5).replace('.', ',')} Å)`,
        usedFallback: false,
      };
    }
    return {
      wavelengthAngstrom: XRD_RADIATION_INFO.Cu_Ka1.wavelengthAngstrom,
      label: `${XRD_RADIATION_INFO.Cu_Ka1.label} [fallback]`,
      usedFallback: true,
    };
  }

  const info = XRD_RADIATION_INFO[radiation];
  return {
    wavelengthAngstrom: info.wavelengthAngstrom,
    label: info.label,
    usedFallback: false,
  };
}

/**
 * Método de estimativa e subtração de linha de base (fundo contínuo / halo amorfo).
 */
export type XrdBaselineMethod = 'none' | 'snip' | 'linear';

/**
 * Modo de normalização da intensidade do difratograma.
 */
export type XrdNormalization = 'none' | 'max100' | 'max1';

/**
 * Função de perfil analítico ajustada localmente a cada pico de difração.
 */
export type XrdPeakProfile = 'pseudo_voigt' | 'gaussian' | 'lorentzian';

/**
 * Método de desconto do alargamento instrumental $B_{\text{inst}}$ sobre o FWHM observado.
 */
export type XrdBroadeningCorrection = 'quadrature' | 'linear';

/**
 * Configuração do filtro de suavização Savitzky-Golay aplicado à intensidade bruta.
 */
export interface XrdSmoothingParams {
  enabled: boolean;
  windowSize: number;
  polyOrder: number;
}

/**
 * Parâmetros configuráveis da análise de Difração de Raios X (DRX).
 */
export interface XrdParams {
  /** Radiação característica do tubo de raios X (padrão: `'Cu_Ka1'`). */
  radiation?: XrdRadiation;
  /** Comprimento de onda customizado em Å quando `radiation === 'custom'`. */
  customWavelengthAngstrom?: number;
  /** Recorte opcional da faixa angular $2\theta$ em graus `[min, max]`. */
  twoThetaRange?: [number, number] | null;
  /** Suavização opcional por filtro polinomial de Savitzky-Golay (desligada por padrão). */
  smoothing?: XrdSmoothingParams;
  /** Método de remoção de linha de base (padrão: `'snip'`). */
  baselineMethod?: XrdBaselineMethod;
  /** Número de iterações do algoritmo SNIP (padrão: `24`). */
  snipIterations?: number;
  /** Remoção opcional da contribuição $\text{K}\alpha_2$ pelo método de Rachinger (padrão: `false`). */
  stripKa2?: boolean;
  /** Normalização da intensidade após correção de fundo (padrão: `'none'`). */
  normalization?: XrdNormalization;
  /** Proeminência mínima em % da intensidade máxima acima da linha de base (padrão: `5`). */
  minProminencePct?: number;
  /** Separação angular mínima entre picos detectados em graus (padrão: `0.25`). */
  minPeakDistanceDeg?: number;
  /** Limite máximo de picos extraídos por ordem de proeminência/intensidade (padrão: `20`). */
  maxPeaks?: number;
  /** Perfil analítico utilizado no ajuste local dos picos (padrão: `'pseudo_voigt'`). */
  peakProfile?: XrdPeakProfile;
  /** Fator de forma $K$ na equação de Scherrer (padrão: `0.90`). */
  scherrerK?: number;
  /** Alargamento instrumental $B_{\text{inst}}$ em graus $2\theta$ (padrão: `0`). */
  instrumentalBroadeningDeg?: number;
  /** Modelo de desconto de $B_{\text{inst}}$ (padrão: `'quadrature'`). */
  broadeningCorrection?: XrdBroadeningCorrection;
}

/**
 * Parâmetros totalmente resolvidos com valores padrão aplicados.
 */
export interface ResolvedXrdParams {
  radiation: XrdRadiation;
  customWavelengthAngstrom?: number;
  twoThetaRange: [number, number] | null;
  smoothing: XrdSmoothingParams;
  baselineMethod: XrdBaselineMethod;
  snipIterations: number;
  stripKa2: boolean;
  normalization: XrdNormalization;
  minProminencePct: number;
  minPeakDistanceDeg: number;
  maxPeaks: number;
  peakProfile: XrdPeakProfile;
  scherrerK: number;
  instrumentalBroadeningDeg: number;
  broadeningCorrection: XrdBroadeningCorrection;
}

/**
 * Parâmetros padrão recomendados para análise de Difração de Raios X (DRX).
 */
export const defaultXrdParams: ResolvedXrdParams = {
  radiation: 'Cu_Ka1',
  twoThetaRange: null,
  smoothing: {
    enabled: false,
    windowSize: 7,
    polyOrder: 2,
  },
  baselineMethod: 'snip',
  snipIterations: 24,
  stripKa2: false,
  normalization: 'none',
  minProminencePct: 5,
  minPeakDistanceDeg: 0.25,
  maxPeaks: 20,
  peakProfile: 'pseudo_voigt',
  scherrerK: 0.9,
  instrumentalBroadeningDeg: 0,
  broadeningCorrection: 'quadrature',
};

/**
 * Entrada de dados experimentais de DRX compatível com `TechniqueModule`.
 */
export interface XrdInput {
  /** Vetor de ângulos de difração $2\theta$ em graus. */
  rawTwoTheta: readonly number[];
  /** Vetor de contagens ou intensidade medida. */
  rawIntensity: readonly number[];
  /** Nome opcional da amostra. */
  sampleName?: string;
}

/**
 * Pico de difração individual caracterizado por lei de Bragg, ajuste de perfil e Scherrer.
 */
export interface XrdPeak {
  /** Índice posicional do pico no vetor sanitizado `twoThetaDeg`. */
  index: number;
  /** Posição refinada do máximo de difração $2\theta_0$ em graus. */
  twoThetaDeg: number;
  /** Intensidade líquida acima da linha de base (na escala normalizada aplicada). */
  intensityNet: number;
  /** Intensidade total (sinal suavizado/bruto na escala normalizada aplicada). */
  intensityTotal: number;
  /** Intensidade relativa $I/I_0$ em porcentagem ($100\%$ no pico mais intenso). */
  relativeIntensityPct: number;
  /** Distância interplanar $d_{hkl}$ em Å pela lei de Bragg. */
  dSpacingAngstrom: number;
  /** Largura total à meia altura observada ($\beta_{\text{obs}}$ / FWHM) em graus $2\theta$. */
  fwhmDeg: number;
  /** Largura corrigida ($\beta$) após descontar $B_{\text{inst}}$ em graus, ou `null` se $\beta_{\text{obs}} \le B_{\text{inst}}$. */
  fwhmCorrectedDeg: number | null;
  /** Fração Lorentziana $\eta \in [0, 1]$ do ajuste (`0` para Gaussiano, `1` para Lorentziano). */
  eta: number;
  /** Coeficiente de determinação ($R^2$) do ajuste local do perfil. */
  fitR2: number;
  /** Estratégia efetivamente usada para extrair posição e FWHM. */
  fitMethod: 'profile_fit' | 'direct_interpolation';
  /** Perfil configurado para o ajuste do pico. */
  profile: XrdPeakProfile;
  /** Tamanho médio de cristalito por Scherrer ($D$) em nm, ou `null` se inválido. */
  crystalliteSizeNm: number | null;
  /** Área integrada analítica do pico líquido acima do fundo local. */
  integratedArea: number;
  /** Janela angular `[minDeg, maxDeg]` utilizada no ajuste local. */
  fitWindowDeg: [number, number];
  /** Curva ajustada sobre a janela local para futura sobreposição gráfica. */
  fittedCurve: {
    twoThetaDeg: number[];
    intensityNet: number[];
  };
}

/**
 * Resumo estatístico do tamanho de cristalito de Scherrer entre os picos válidos.
 */
export interface XrdScherrerSummary {
  /** Quantidade de picos com $D_{\text{Scherrer}}$ válido. */
  validPeakCount: number;
  /** Média aritmética simples em nm. */
  meanNm: number | null;
  /** Desvio-padrão amostral ($n - 1$) em nm. */
  stdDevNm: number | null;
  /** Média ponderada pela intensidade líquida dos picos em nm. */
  weightedMeanNm: number | null;
  /** Menor valor de cristalito entre os picos válidos em nm. */
  minNm: number | null;
  /** Maior valor de cristalito entre os picos válidos em nm. */
  maxNm: number | null;
}

/**
 * Ponto individual no gráfico de Williamson-Hall ($4\sin\theta$ vs. $\beta\cos\theta$).
 */
export interface XrdWilliamsonHallPoint {
  peakIndex: number;
  twoThetaDeg: number;
  fourSinTheta: number;
  betaCosTheta: number;
  yPredicted: number | null;
}

/**
 * Resultado da análise de Williamson-Hall ($\beta\cos\theta = K\lambda/D_{\text{WH}} + 4\varepsilon\sin\theta$).
 */
export interface XrdWilliamsonHallResult {
  /** Indica se os critérios físicos e estatísticos foram atendidos ($\ge 3$ picos com $R^2 \ge 0{,}95$ e intercepto $> 0$). */
  applicable: boolean;
  /** Motivo textual quando `applicable === false`, ou `null` quando aplicável. */
  reason: string | null;
  /** Tamanho médio de cristalito $D_{\text{WH}}$ em nm, ou `null` se não aplicável. */
  crystalliteSizeNm: number | null;
  /** Microdeformação média da rede $\varepsilon$ (adimensional), ou `null` se não aplicável. */
  microstrain: number | null;
  /** Microdeformação em porcentagem ($100 \cdot \varepsilon$), ou `null` se não aplicável. */
  microstrainPct: number | null;
  /** Erro padrão da inclinação $\varepsilon$ proveniente da regressão linear. */
  microstrainStdError: number | null;
  /** Intercepto $c = K\lambda / D_{\text{WH}}$ em radianos. */
  intercept: number | null;
  /** Coeficiente de determinação ($R^2$) do ajuste linear de Williamson-Hall. */
  r2: number | null;
  /** Quantidade de picos utilizados na regressão. */
  pointCount: number;
  /** Pontos de dados para plotagem do gráfico de Williamson-Hall. */
  points: XrdWilliamsonHallPoint[];
  /** Reta ajustada `[início, fim]` no espaço $(4\sin\theta, \beta\cos\theta)$. */
  fitLine: Array<{ x: number; y: number }>;
}

/**
 * Resultado completo do processamento matemático de um difratograma de Raios X.
 */
export interface XrdResult {
  twoThetaDeg: number[];
  intensityRaw: number[];
  intensitySmoothed: number[];
  baseline: number[];
  intensityCorrected: number[];
  baselineNormalized: number[];
  intensityTotalNormalized: number[];
  wavelengthAngstrom: number;
  radiationLabel: string;
  resolvedParams: ResolvedXrdParams;
  peaks: XrdPeak[];
  scherrer: XrdScherrerSummary;
  williamsonHall: XrdWilliamsonHallResult;
  crystallinityIndexPct: number | null;
  pointCount: number;
  wasReversed: boolean;
  wasSorted: boolean;
  droppedCount: number;
  duplicateXCount: number;
  warnings: AnalysisWarning[];
}
