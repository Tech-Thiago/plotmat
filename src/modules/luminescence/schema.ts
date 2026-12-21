import type { AnalysisWarning } from '../../core/types/index.ts';

/**
 * Constante física CODATA 2018: produto hc em eV·nm.
 */
export const HC_EV_NM = 1239.841984;

/**
 * Constante de Boltzmann CODATA 2018 em eV/K.
 */
export const KB_EV_PER_K = 8.617333262e-5;

/**
 * Modos de análise suportados pelo módulo de Espectroscopia de Luminescência.
 */
export type LuminescenceMode =
  | 'spectrum'
  | 'quenching'
  | 'lifetime'
  | 'thermoluminescence';

/**
 * Tipo de espectro estacionário no modo `spectrum`.
 */
export type LuminescenceSpectrumType = 'emission' | 'excitation';

/**
 * Método de correção de linha de base.
 */
export type LuminescenceBaselineMethod = 'none' | 'linear' | 'asls' | 'poly_anchor';

/**
 * Modo de normalização do espectro.
 */
export type LuminescenceNormalization = 'none' | 'max' | 'area';

/**
 * Perfil analítico para deconvolução multi-pico.
 */
export type LuminescencePeakProfile = 'lorentzian' | 'gaussian' | 'pseudo_voigt';

/**
 * Linha de base local dentro da janela de deconvolução.
 */
export type LuminescenceDeconvolutionBaselineMode = 'none' | 'constant' | 'linear';

/**
 * Unidade de concentração de supressor [Q] no modo `quenching`.
 */
export type QuenchingConcentrationUnit = 'M' | 'mM' | 'uM' | 'nM';

/**
 * Tipo do sinal Y fornecido no modo `quenching`:
 * - `'intensity'`: intensidade de emissão F (converte internamente para F0/F).
 * - `'f0_over_f'`: razão F0/F fornecida diretamente.
 */
export type QuenchingYMode = 'intensity' | 'f0_over_f';

/**
 * Unidade de tempo no modo `lifetime`.
 */
export type LifetimeTimeUnit = 'ps' | 'ns' | 'us' | 'ms' | 's';

/**
 * Modelo exponencial de decaimento no modo `lifetime`.
 */
export type LifetimeDecayModel = 'mono' | 'bi';

/**
 * Unidade de temperatura no modo `thermoluminescence`.
 */
export type ThermoluminescenceTempUnit = 'C' | 'K';

/**
 * Configuração de suavização Savitzky-Golay.
 */
export interface LuminescenceSmoothingParams {
  enabled: boolean;
  windowSize: number;
  polyOrder: number;
}

/**
 * Semente inicial de componente para deconvolução multi-pico em comprimento de onda (nm).
 */
export interface LuminescenceDeconvolutionPeakSeed {
  id: string;
  label?: string;
  centerNm: number;
  fwhmNm: number;
  amplitude?: number;
  profile: LuminescencePeakProfile;
  eta?: number;
  lockCenter?: boolean;
  lockFwhm?: boolean;
}

/**
 * Parâmetros da deconvolução multi-pico (Levenberg-Marquardt).
 */
export interface LuminescenceDeconvolutionParams {
  enabled: boolean;
  fitMinNm: number;
  fitMaxNm: number;
  defaultProfile: LuminescencePeakProfile;
  localBaseline: LuminescenceDeconvolutionBaselineMode;
  maxIterations: number;
  peaks: LuminescenceDeconvolutionPeakSeed[];
}

/**
 * Parâmetros configuráveis do módulo de Espectroscopia de Luminescência.
 */
export interface LuminescenceParams {
  /** Modo de análise ativo (padrão: `'spectrum'`). */
  mode?: LuminescenceMode;

  // --- Modo `spectrum` ---
  /** Tipo de espectro: emissão (PL) ou excitação (PLE). */
  spectrumType?: LuminescenceSpectrumType;
  /** Comprimento de onda de excitação λ_exc (nm) — usado em emissão para Stokes. */
  excitationWavelengthNm?: number | null;
  /** Comprimento de onda de emissão monitorada λ_em (nm) — usado em excitação para Stokes. */
  emissionWavelengthNm?: number | null;
  /** Recorte espectral opcional [λ_min, λ_max] em nm. */
  wavelengthRange?: [number, number] | null;
  /** Método de correção de linha de base (padrão: `'none'`). */
  baselineMethod?: LuminescenceBaselineMethod;
  /** Grau do polinômio para `'poly_anchor'` (2 a 6, padrão: 3). */
  baselinePolyOrder?: number;
  /** Número de pontos âncora para `'poly_anchor'` (padrão: 10). */
  baselineAnchorCount?: number;
  /** Expoente log10(λ) para AsLS (2 a 9, padrão: 5). */
  aslsLambdaExp?: number;
  /** Assimetria p para AsLS (0,0001 a 0,25, padrão: 0,005). */
  aslsP?: number;
  /** Iterações AsLS (padrão: 10). */
  aslsIterations?: number;
  /** Trunca negativos após subtração de linha de base (padrão: true). */
  clampNegativeAfterBaseline?: boolean;
  /** Suavização Savitzky-Golay opcional. */
  smoothing?: LuminescenceSmoothingParams;
  /** Normalização do espectro (`'none'`, `'max'`, `'area'`). */
  normalization?: LuminescenceNormalization;
  /** Proeminência mínima (%) para detecção de picos (padrão: 5). */
  minProminencePct?: number;
  /** Distância mínima entre picos em nm (padrão: 8). */
  minPeakDistanceNm?: number;
  /** FWHM mínima aceita em nm (0 desativa, padrão: 1). */
  minFwhmNm?: number;
  /** FWHM máxima aceita em nm (0 desativa, padrão: 250). */
  maxFwhmNm?: number;
  /** Número máximo de picos reportados (padrão: 20). */
  maxPeaks?: number;
  /** Deconvolução multi-pico opcional. */
  deconvolution?: Partial<LuminescenceDeconvolutionParams>;

  // --- Modo `quenching` (Stern-Volmer) ---
  /** Interpretação do eixo Y: intensidade F ou razão F0/F direta. */
  quenchingYMode?: QuenchingYMode;
  /** Unidade de concentração [Q] (padrão: `'mM'`). */
  concentrationUnit?: QuenchingConcentrationUnit;
  /** Intensidade sem supressor F0 manual (null = automático a partir de [Q] = 0). */
  manualF0?: number | null;
  /** Tempo de vida sem supressor τ0 em ns para cálculo de k_q = K_SV / τ0. */
  tau0Ns?: number | null;
  /** Se true, ajusta intercepto livre em F0/F = a + K_SV*[Q]; se false, fixa intercepto em 1. */
  freeIntercept?: boolean;
  /** Habilita ajuste logarítmico duplo log10[(F0 - F)/F] vs. log10[Q] (K_a e n). */
  showDoubleLogFit?: boolean;

  // --- Modo `lifetime` (Decaimento de Tempo de Vida) ---
  /** Unidade de tempo do eixo X (padrão: `'ns'`). */
  timeUnit?: LifetimeTimeUnit;
  /** Modelo exponencial: mono ou biexponencial (padrão: `'bi'`). */
  decayModel?: LifetimeDecayModel;
  /** Se true, inicia o ajuste automaticamente no máximo do pico (t_0). */
  autoDecayWindow?: boolean;
  /** Limite inferior manual da janela de decaimento (na unidade `timeUnit`). */
  decayStart?: number | null;
  /** Limite superior manual da janela de decaimento (na unidade `timeUnit`). */
  decayEnd?: number | null;
  /** Escala logarítmica no eixo Y para visualização. */
  logScaleY?: boolean;

  // --- Modo `thermoluminescence` (Curva Glow) ---
  /** Unidade de temperatura do eixo X (`'C'` ou `'K'`, padrão: `'C'`). */
  temperatureUnit?: ThermoluminescenceTempUnit;
  /** Taxa de aquecimento β (°C/s ou K/s, padrão: 1). */
  heatingRateKPerS?: number;
  /** Linha de base opcional para desconto de emissão térmica (incandescência) em altas T. */
  tlBaselineMethod?: LuminescenceBaselineMethod;
  /** Proeminência mínima (%) para picos glow (padrão: 5). */
  tlMinProminencePct?: number;
  /** Distância mínima entre picos glow em K/°C (padrão: 15). */
  tlMinPeakDistanceK?: number;
}

/**
 * Parâmetros totalmente resolvidos com valores padrão.
 */
export interface ResolvedLuminescenceParams {
  mode: LuminescenceMode;
  spectrumType: LuminescenceSpectrumType;
  excitationWavelengthNm: number | null;
  emissionWavelengthNm: number | null;
  wavelengthRange: [number, number] | null;
  baselineMethod: LuminescenceBaselineMethod;
  baselinePolyOrder: number;
  baselineAnchorCount: number;
  aslsLambdaExp: number;
  aslsP: number;
  aslsIterations: number;
  clampNegativeAfterBaseline: boolean;
  smoothing: LuminescenceSmoothingParams;
  normalization: LuminescenceNormalization;
  minProminencePct: number;
  minPeakDistanceNm: number;
  minFwhmNm: number;
  maxFwhmNm: number;
  maxPeaks: number;
  deconvolution: LuminescenceDeconvolutionParams;
  quenchingYMode: QuenchingYMode;
  concentrationUnit: QuenchingConcentrationUnit;
  manualF0: number | null;
  tau0Ns: number | null;
  freeIntercept: boolean;
  showDoubleLogFit: boolean;
  timeUnit: LifetimeTimeUnit;
  decayModel: LifetimeDecayModel;
  autoDecayWindow: boolean;
  decayStart: number | null;
  decayEnd: number | null;
  logScaleY: boolean;
  temperatureUnit: ThermoluminescenceTempUnit;
  heatingRateKPerS: number;
  tlBaselineMethod: LuminescenceBaselineMethod;
  tlMinProminencePct: number;
  tlMinPeakDistanceK: number;
}

/**
 * Valores padrão do módulo de Espectroscopia de Luminescência.
 */
export const defaultLuminescenceParams: ResolvedLuminescenceParams = {
  mode: 'spectrum',
  spectrumType: 'emission',
  excitationWavelengthNm: null,
  emissionWavelengthNm: null,
  wavelengthRange: null,
  baselineMethod: 'none',
  baselinePolyOrder: 3,
  baselineAnchorCount: 10,
  aslsLambdaExp: 5,
  aslsP: 0.005,
  aslsIterations: 10,
  clampNegativeAfterBaseline: true,
  smoothing: {
    enabled: false,
    windowSize: 9,
    polyOrder: 2,
  },
  normalization: 'none',
  minProminencePct: 5,
  minPeakDistanceNm: 8,
  minFwhmNm: 1,
  maxFwhmNm: 250,
  maxPeaks: 20,
  deconvolution: {
    enabled: false,
    fitMinNm: 400,
    fitMaxNm: 700,
    defaultProfile: 'gaussian',
    localBaseline: 'none',
    maxIterations: 80,
    peaks: [],
  },
  quenchingYMode: 'intensity',
  concentrationUnit: 'mM',
  manualF0: null,
  tau0Ns: null,
  freeIntercept: true,
  showDoubleLogFit: true,
  timeUnit: 'ns',
  decayModel: 'bi',
  autoDecayWindow: true,
  decayStart: null,
  decayEnd: null,
  logScaleY: true,
  temperatureUnit: 'C',
  heatingRateKPerS: 1,
  tlBaselineMethod: 'none',
  tlMinProminencePct: 5,
  tlMinPeakDistanceK: 15,
};

/**
 * Dados de entrada genéricos do módulo de Luminescência.
 * - `spectrum`: X = λ (nm), Y = intensidade
 * - `quenching`: X = [Q], Y = F ou F0/F
 * - `lifetime`: X = tempo t, Y = intensidade I(t)
 * - `thermoluminescence`: X = temperatura T (°C ou K), Y = intensidade TL I(T)
 */
export interface LuminescenceInput {
  rawX: readonly number[];
  rawY: readonly number[];
  sampleName?: string;
}

/**
 * Sugestão de fluoróforo ou íon luminescente de referência.
 */
export interface FluorophoreMatch {
  id: string;
  name: string;
  category: 'aminoacido' | 'corante_organico' | 'hidrocarboneto' | 'terra_rara';
  excitationNm: number;
  emissionNm: number;
  quantumYield?: string;
  lifetimeNote?: string;
  deltaNm: number;
  confidence: 'alta' | 'media' | 'baixa';
}

/**
 * Pico espectral detectado no modo `spectrum`.
 */
export interface LuminescencePeak {
  index: number;
  wavelengthNm: number;
  energyEv: number;
  intensity: number;
  rawIntensity: number;
  relativeIntensityPct: number;
  prominence: number;
  prominencePct: number;
  fwhmNm: number;
  fwhmEv: number;
  area: number;
  integrationWindowNm: [number, number];
  suggestedFluorophores: FluorophoreMatch[];
}

/**
 * Resultado do cálculo de Deslocamento de Stokes.
 */
export interface StokesShiftResult {
  excitationNm: number;
  emissionNm: number;
  deltaLambdaNm: number;
  deltaWavenumberCm1: number;
  deltaEnergyEv: number;
}

/**
 * Coordenadas cromáticas CIE 1931 (x, y) e grandezas colorimétricas derivadas.
 */
export interface Cie1931Result {
  X: number;
  Y: number;
  Z: number;
  x: number;
  y: number;
  z: number;
  /** Temperatura de Cor Correlacionada (K) pela fórmula de McCamy (1992). */
  cctK: number | null;
  /** Pureza de excitação estimada em % (distância relativa ao iluminante E ou D65). */
  colorPurityPct: number;
  /** Cor sRGB aproximada em hexadecimal (ex.: `#38a8ff`) para swatch visual. */
  hexColor: string;
  /** Rótulo descritivo da região cromática. */
  colorRegionLabel: string;
  /** Faixa espectral efetivamente integrada dentro de 380–780 nm. */
  integratedRangeNm: [number, number];
}

/**
 * Componente individual da deconvolução multi-pico.
 */
export interface LuminescenceDeconvolutionComponent {
  id: string;
  label: string;
  profile: LuminescencePeakProfile;
  centerNm: number;
  energyEv: number;
  amplitude: number;
  fwhmNm: number;
  fwhmEv: number;
  eta: number;
  area: number;
  areaFractionPct: number;
  curve: number[];
}

/**
 * Resultado da deconvolução multi-pico (Levenberg-Marquardt).
 */
export interface LuminescenceDeconvolutionResult {
  fitMinNm: number;
  fitMaxNm: number;
  defaultProfile: LuminescencePeakProfile;
  localBaseline: LuminescenceDeconvolutionBaselineMode;
  baselineIntercept: number;
  baselineSlope: number;
  wavelengthNm: number[];
  experimental: number[];
  fittedEnvelope: number[];
  residuals: number[];
  localBaselineCurve: number[];
  components: LuminescenceDeconvolutionComponent[];
  r2: number;
  r2Adjusted: number;
  rmse: number;
  reducedChi2: number;
  iterations: number;
  converged: boolean;
}

/**
 * Resultado completo do modo `spectrum` (Emissão PL / Excitação PLE).
 */
export interface LuminescenceSpectrumResult {
  spectrumType: LuminescenceSpectrumType;
  wavelengthNm: number[];
  rawIntensity: number[];
  smoothedIntensity: number[];
  baseline: number[];
  baselineCorrected: number[];
  processedIntensity: number[];
  peaks: LuminescencePeak[];
  mainPeak: LuminescencePeak | null;
  stokesShift: StokesShiftResult | null;
  cie1931: Cie1931Result | null;
  deconvolution: LuminescenceDeconvolutionResult | null;
  totalCorrectedArea: number;
  normalizationFactor: number;
}

/**
 * Ponto individual da análise de supressão de Stern-Volmer.
 */
export interface SternVolmerPoint {
  concentration: number;
  concentrationM: number;
  intensity: number;
  f0OverF: number;
  predictedF0OverF: number;
  residual: number;
  logQ: number | null;
  logDeltaFOverF: number | null;
}

/**
 * Resultado do ajuste logarítmico duplo log10[(F0 - F)/F] = log10(K_a) + n*log10[Q].
 */
export interface DoubleLogBindingResult {
  logQ: number[];
  logRatio: number[];
  predictedLogRatio: number[];
  /** Número de sítios de ligação n (inclinação). */
  bindingSitesN: number;
  /** Log10 da constante de ligação (intercepto). */
  logKa: number;
  /** Constante de ligação aparente K_a (em [unidade]^-n). */
  ka: number;
  /** Constante de ligação aparente K_a em M^-n. */
  kaMolar: number;
  r2: number;
  rmse: number;
  pointCount: number;
}

/**
 * Resultado completo do modo `quenching` (Supressão de Stern-Volmer).
 */
export interface LuminescenceQuenchingResult {
  concentrationUnit: QuenchingConcentrationUnit;
  yMode: QuenchingYMode;
  f0Used: number;
  f0Source: 'auto_zero' | 'manual' | 'direct_ratio';
  points: SternVolmerPoint[];
  /** Constante de Stern-Volmer K_SV na unidade inversa de [Q] (ex.: mM^-1). */
  ksv: number;
  /** Constante de Stern-Volmer K_SV em M^-1. */
  ksvMolar: number;
  /** Erro padrão de K_SV na unidade de [Q]^-1. */
  ksvStandardError: number;
  /** Intercepto do ajuste linear (1,0 quando fixado). */
  intercept: number;
  freeIntercept: boolean;
  r2: number;
  rmse: number;
  /** Constante bimolecular k_q = K_SV(M^-1) / τ0(s) em M^-1 s^-1 (quando τ0 > 0). */
  kqMolarPerS: number | null;
  tau0Ns: number | null;
  /** Diagnóstico de curvatura positiva (supressão combinada estática + dinâmica). */
  positiveCurvatureDetected: boolean;
  curvatureRatio: number | null;
  doubleLogFit: DoubleLogBindingResult | null;
}

/**
 * Resultado completo do modo `lifetime` (Decaimento de Tempo de Vida).
 */
export interface LuminescenceLifetimeResult {
  timeUnit: LifetimeTimeUnit;
  model: LifetimeDecayModel;
  /** Vetor completo de tempo sanitizado. */
  time: number[];
  /** Intensidade sanitizada completa. */
  rawIntensity: number[];
  /** Instante de referência t_0 (início da janela de decaimento). */
  t0: number;
  /** Limite superior da janela de decaimento. */
  tEnd: number;
  /** Vetor de tempo dentro da janela ajustada. */
  fitTime: number[];
  /** Intensidade experimental dentro da janela ajustada. */
  fitExperimental: number[];
  /** Curva exponencial ajustada dentro da janela. */
  fitCurve: number[];
  /** Resíduos (exp - fit) dentro da janela. */
  residuals: number[];
  /** Linha de base constante y0. */
  y0: number;
  /** Amplitude da componente 1. */
  a1: number;
  /** Tempo de vida τ1 (na unidade `timeUnit`). */
  tau1: number;
  /** Amplitude da componente 2 (null no modelo monoexponencial). */
  a2: number | null;
  /** Tempo de vida τ2 (null no modelo monoexponencial). */
  tau2: number | null;
  /** Fração relativa por amplitude f1_amp (%) = A1 / (A1 + A2) * 100. */
  f1AmpPct: number;
  /** Fração relativa por amplitude f2_amp (%) (null se mono). */
  f2AmpPct: number | null;
  /** Fração relativa por intensidade integrada f1_int (%) = A1*τ1 / (A1*τ1 + A2*τ2) * 100. */
  f1IntPct: number;
  /** Fração relativa por intensidade integrada f2_int (%) (null se mono). */
  f2IntPct: number | null;
  /** Tempo de vida médio ponderado por amplitude <τ>_amp. */
  tauAvgAmp: number;
  /** Tempo de vida médio ponderado por intensidade <τ>_int. */
  tauAvgInt: number;
  r2: number;
  rmse: number;
  iterations: number;
  converged: boolean;
}

/**
 * Pico glow individual detectado no modo `thermoluminescence`.
 */
export interface ThermoluminescencePeak {
  index: number;
  /** Temperatura do máximo em K. */
  tmK: number;
  /** Temperatura do máximo em °C. */
  tmC: number;
  /** Temperatura à meia altura esquerda em K. */
  t1K: number;
  /** Temperatura à meia altura esquerda em °C. */
  t1C: number;
  /** Temperatura à meia altura direita em K. */
  t2K: number;
  /** Temperatura à meia altura direita em °C. */
  t2C: number;
  /** Intensidade líquida no máximo. */
  intensity: number;
  /** Largura total à meia altura ω = T2 - T1 (K). */
  omegaK: number;
  /** Semilargura direita δ = T2 - Tm (K). */
  deltaK: number;
  /** Semilargura esquerda τ = Tm - T1 (K). */
  tauK: number;
  /** Fator geométrico de simetria μ_g = δ / ω. */
  symmetryFactorMuG: number;
  /** Ordem cinética estimada b (interpolada a partir de μ_g). */
  estimatedOrderB: number;
  /** Classificação textual da ordem cinética. */
  kineticOrderLabel: string;
  /** Energia de ativação pelo método de Chen (1969) via τ (eV). */
  eaChenTauEv: number;
  /** Energia de ativação pelo método de Chen (1969) via δ (eV). */
  eaChenDeltaEv: number;
  /** Energia de ativação pelo método de Chen (1969) via ω (eV). */
  eaChenOmegaEv: number;
  /** Média das três estimativas de Chen (eV). */
  eaChenMeanEv: number;
  /** Estimativa empírica rápida de Urbach: E_a ≈ T_m(K) / 500 (eV). */
  eaUrbachEv: number;
  /** Área integrada do pico glow. */
  area: number;
}

/**
 * Resultado completo do modo `thermoluminescence` (Curva Glow).
 */
export interface LuminescenceThermoluminescenceResult {
  temperatureUnit: ThermoluminescenceTempUnit;
  heatingRateKPerS: number;
  /** Temperatura na unidade selecionada pelo usuário (°C ou K). */
  temperatureDisplay: number[];
  /** Temperatura em Kelvin (usada internamente nos cálculos físicos). */
  temperatureK: number[];
  /** Intensidade bruta sanitizada. */
  rawIntensity: number[];
  /** Linha de base térmica estimada. */
  baseline: number[];
  /** Intensidade líquida após subtração da linha de base. */
  processedIntensity: number[];
  /** Picos glow detectados e caracterizados. */
  peaks: ThermoluminescencePeak[];
  /** Pico glow mais intenso. */
  mainPeak: ThermoluminescencePeak | null;
  /** Área total sob a curva glow corrigida. */
  totalArea: number;
}

/**
 * Resultado unificado retornado por `computeLuminescence`.
 */
export interface LuminescenceResult {
  mode: LuminescenceMode;
  spectrum: LuminescenceSpectrumResult | null;
  quenching: LuminescenceQuenchingResult | null;
  lifetime: LuminescenceLifetimeResult | null;
  thermoluminescence: LuminescenceThermoluminescenceResult | null;
  resolvedParams: ResolvedLuminescenceParams;
  pointCount: number;
  wasSorted: boolean;
  droppedCount: number;
  duplicateXCount: number;
  warnings: AnalysisWarning[];
}
