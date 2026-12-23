import type { AnalysisWarning } from '../../core/types/index.ts';

// ============================================================================
// Constantes Físicas Fundamentais (CODATA 2018)
// ============================================================================

/** Constante de Planck h (J·s) — CODATA 2018 (exata). */
export const PLANCK_H = 6.62607015e-34;

/** Magnéton de Bohr μ_B (J/T) — CODATA 2018. */
export const BOHR_MAGNETON = 9.2740100783e-24;

/** Fator g do elétron livre g_e (adimensional) — CODATA 2018. */
export const G_FREE_ELECTRON = 2.002319304;

/**
 * Fator de conversão h / μ_B em mT/GHz (CODATA 2018):
 * g = H_OVER_MUB_MT_PER_GHZ * (ν [GHz] / B [mT]).
 */
export const H_OVER_MUB_MT_PER_GHZ = 71.447735058;

/**
 * Fator de conversão μ_B / h em MHz/mT (CODATA 2018):
 * A [MHz] = MUB_OVER_H_MHZ_PER_MT * g * A [mT].
 */
export const MUB_OVER_H_MHZ_PER_MT = 13.996244936;

// ============================================================================
// Presets de Bandas de Micro-ondas
// ============================================================================

/** Bandas padrão de micro-ondas empregadas em CW-EPR. */
export type EprMicrowaveBand = 'S' | 'X' | 'Q' | 'W';

/** Frequências típicas (GHz) das bandas S, X, Q e W em CW-EPR. */
export const EPR_BAND_PRESETS_GHZ: Record<EprMicrowaveBand, number> = {
  S: 3.0,
  X: 9.5,
  Q: 34.0,
  W: 94.0,
};

// ============================================================================
// Tipos de Entrada e Parâmetros
// ============================================================================

/** Unidade do eixo X (campo magnético B). */
export type EprFieldUnit = 'mT' | 'G' | 'T';

/** Tipo de sinal experimental fornecido no eixo Y. */
export type EprInputType = 'first_derivative' | 'absorption';

/** Correção de linha de base do estágio 1 (sobre a 1ª derivada dχ''/dB). */
export type EprDerivativeBaselineMode = 'none' | 'constant' | 'linear';

/** Correção de linha de base do estágio 2 (sobre a curva de absorção χ''(B)). */
export type EprAbsorptionBaselineMode = 'none' | 'linear';

/** Modelo de ajuste de forma de linha na 1ª derivada. */
export type EprLineshapeModel = 'auto' | 'lorentzian' | 'gaussian' | 'none';

/** Dados de entrada brutos de um espectro CW-EPR. */
export interface EprInput {
  /** Valores do campo magnético B na unidade especificada em `params.fieldUnit`. */
  field: number[];
  /** Valores de intensidade do sinal EPR (1ª derivada dχ''/dB ou absorção χ''(B)). */
  intensity: number[];
}

/** Parâmetros configuráveis de processamento do módulo CW-EPR. */
export interface EprParams {
  /** Unidade do campo magnético B de entrada (`'mT'` padrão SI, `'G'` ou `'T'`). */
  fieldUnit?: EprFieldUnit;
  /** Frequência de micro-ondas ν em GHz (padrão `9.500` — Banda X). */
  microwaveFreqGhz?: number;
  /** Tipo de sinal de entrada: `'first_derivative'` (padrão CW-EPR) ou `'absorption'`. */
  inputType?: EprInputType;
  /** Correção de linha de base do estágio 1 (sobre dχ''/dB). */
  derivativeBaseline?: EprDerivativeBaselineMode;
  /** Fração das extremidades inicial e final usada no ajuste de linha de base (0,05 a 0,25). */
  baselineEdgeFraction?: number;
  /** Correção de linha de base do estágio 2 (sobre a curva de absorção χ''(B)). */
  absorptionBaseline?: EprAbsorptionBaselineMode;
  /** Habilita suavização Savitzky-Golay antes da análise. */
  smoothingEnabled?: boolean;
  /** Janela ímpar do filtro Savitzky-Golay (mínimo 5). */
  smoothingWindow?: number;
  /** Grau do polinômio Savitzky-Golay (1 a 4, estritamente menor que `smoothingWindow`). */
  smoothingPolyOrder?: number;
  /** Modelo de forma de linha ajustado na 1ª derivada. */
  lineshapeModel?: EprLineshapeModel;
  /** Massa da amostra em mg (opcional, para normalização quantitativa de DI). */
  sampleMassMg?: number | null;
  /** Ganho do receptor (opcional, para normalização quantitativa de DI). */
  receiverGain?: number | null;
  /** Amplitude de modulação em mT (opcional, para normalização quantitativa de DI). */
  modulationAmpMt?: number | null;
  /** Potência de micro-ondas em mW (opcional, para normalização quantitativa de DI). */
  microwavePowerMw?: number | null;
}

/** Parâmetros totalmente resolvidos e validados após normalização de defaults. */
export interface ResolvedEprParams {
  fieldUnit: EprFieldUnit;
  microwaveFreqGhz: number;
  inputType: EprInputType;
  derivativeBaseline: EprDerivativeBaselineMode;
  baselineEdgeFraction: number;
  absorptionBaseline: EprAbsorptionBaselineMode;
  smoothingEnabled: boolean;
  smoothingWindow: number;
  smoothingPolyOrder: number;
  lineshapeModel: EprLineshapeModel;
  sampleMassMg: number | null;
  receiverGain: number | null;
  modulationAmpMt: number | null;
  microwavePowerMw: number | null;
}

/** Parâmetros padrão do módulo CW-EPR (Banda X, SI em mT, linha de base em 2 estágios). */
export const defaultEprParams: ResolvedEprParams = {
  fieldUnit: 'mT',
  microwaveFreqGhz: EPR_BAND_PRESETS_GHZ.X,
  inputType: 'first_derivative',
  derivativeBaseline: 'linear',
  baselineEdgeFraction: 0.1,
  absorptionBaseline: 'linear',
  smoothingEnabled: false,
  smoothingWindow: 9,
  smoothingPolyOrder: 3,
  lineshapeModel: 'auto',
  sampleMassMg: null,
  receiverGain: null,
  modulationAmpMt: null,
  microwavePowerMw: null,
};

// ============================================================================
// Tipos de Resultado
// ============================================================================

/** Componente individual de ressonância detectada na 1ª derivada CW-EPR. */
export interface EprDetectedLine {
  /** Índice sequencial da linha (base 1). */
  index: number;
  /** Campo magnético de ressonância B₀ (cruzamento por zero) em mT. */
  b0Mt: number;
  /** Campo magnético de ressonância B₀ em Gauss (G). */
  b0G: number;
  /** Fator g no campo de ressonância (null se B₀ ≤ 0). */
  gFactor: number | null;
  /** Posição do máximo positivo B_max em mT. */
  bMaxMt: number;
  /** Posição do mínimo negativo B_min em mT. */
  bMinMt: number;
  /** Valor do máximo positivo y(B_max). */
  yMax: number;
  /** Valor do mínimo negativo y(B_min). */
  yMin: number;
  /** Largura de linha pico-a-pico ΔB_pp = B_min − B_max em mT. */
  deltaBppMt: number;
  /** Largura de linha pico-a-pico ΔB_pp em Gauss (G). */
  deltaBppG: number;
  /** Amplitude pico-a-pico I_pp = y(B_max) − y(B_min). */
  amplitudePp: number;
  /** Razão de assimetria A/B = |y(B_max) / y(B_min)| (indicador de linha Dysoniana). */
  asymmetryAB: number;
}

/** Resultado da análise automática de acoplamento hiperfino (multipletos). */
export interface EprHyperfineAnalysis {
  /** Número de linhas detectadas no multipleto (N = 2I + 1). */
  lineCount: number;
  /** Spin nuclear aparente I = (N − 1) / 2. */
  nuclearSpinI: number;
  /** Representação fracionária legível do spin nuclear (ex.: '1', '3/2', '5/2'). */
  nuclearSpinLabel: string;
  /** Campo magnético central do multipleto em mT. */
  centerFieldMt: number;
  /** Fator g isotrópico central do multipleto. */
  gIso: number | null;
  /** Constante de acoplamento hiperfino média A em mT. */
  couplingAMt: number;
  /** Desvio-padrão de A em mT. */
  couplingAStdMt: number;
  /** Constante de acoplamento hiperfino média A em Gauss (G). */
  couplingAG: number;
  /** Desvio-padrão de A em Gauss (G). */
  couplingAStdG: number;
  /** Constante de acoplamento hiperfino média A em MHz. */
  couplingAMhz: number | null;
  /** Desvio-padrão de A em MHz. */
  couplingAStdMhz: number | null;
  /** Espaçamentos individuais entre linhas consecutivas em mT. */
  spacingsMt: number[];
  /** Coeficiente de variação (%) dos espaçamentos entre linhas. */
  spacingCvPct: number;
}

/** Resultado de um ajuste individual de forma de linha (Lorentziana ou Gaussiana). */
export interface EprSingleModelFit {
  /** Tipo do modelo ajustado. */
  model: 'lorentzian' | 'gaussian';
  /** Campo de ressonância ajustado B₀ em mT. */
  b0Mt: number;
  /** Fator g correspondente ao B₀ ajustado. */
  gFactor: number | null;
  /** Largura pico-a-pico ajustada ΔB_pp em mT. */
  deltaBppMt: number;
  /** Largura pico-a-pico ajustada ΔB_pp em Gauss (G). */
  deltaBppG: number;
  /** Amplitude ajustada (I_pp para Lorentziana; A_G = I_pp/2 para Gaussiana). */
  amplitude: number;
  /** Amplitude pico-a-pico efetiva I_pp do modelo ajustado. */
  amplitudePp: number;
  /** Coeficiente de determinação R². */
  r2: number;
  /** Raiz do erro quadrático médio (RMSE). */
  rmse: number;
  /** Curva ajustada avaliada nos pontos de `fieldMt`. */
  fittedCurve: number[];
  /** Indica se o otimizador Levenberg-Marquardt convergiu. */
  converged: boolean;
  /** Número de iterações executadas. */
  iterations: number;
}

/** Resultado consolidado do ajuste de forma de linha na 1ª derivada. */
export interface EprLineshapeFitResult {
  /** Modelo vencedor selecionado. */
  selectedModel: 'lorentzian' | 'gaussian';
  /** Interpretação física do mecanismo de alargamento. */
  broadeningMechanism: 'homogeneous' | 'inhomogeneous';
  /** Descrição textual em pt-BR do mecanismo de alargamento. */
  broadeningLabel: string;
  /** Campo de ressonância ajustado B₀ em mT. */
  b0Mt: number;
  /** Fator g ajustado. */
  gFactor: number | null;
  /** Largura pico-a-pico ajustada ΔB_pp em mT. */
  deltaBppMt: number;
  /** Largura pico-a-pico ajustada ΔB_pp em Gauss (G). */
  deltaBppG: number;
  /** Amplitude pico-a-pico ajustada I_pp. */
  amplitudePp: number;
  /** Coeficiente de determinação R² do modelo selecionado. */
  r2: number;
  /** RMSE do modelo selecionado. */
  rmse: number;
  /** Curva ajustada avaliada em todos os pontos de `fieldMt`. */
  fittedCurve: number[];
  /** Resíduos (experimental − ajustado) em todos os pontos. */
  residuals: number[];
  /** Ajuste Lorentziano (quando avaliado). */
  lorentzianFit: EprSingleModelFit | null;
  /** Ajuste Gaussiano (quando avaliado). */
  gaussianFit: EprSingleModelFit | null;
}

/** Resultado da integração simples (absorção) e dupla integração (DI). */
export interface EprIntegrationResult {
  /** Curva de absorção bruta χ''(B) após a 1ª integração (antes da linha de base do estágio 2). */
  rawAbsorption: number[];
  /** Linha de base linear ajustada sobre a absorção (zeros se `'none'`). */
  absorptionBaselineCurve: number[];
  /** Curva de absorção corrigida χ''_corr(B). */
  absorption: number[];
  /** Curva acumulada da dupla integração ao longo de B. */
  cumulativeDoubleIntegral: number[];
  /** Valor total da Integral Dupla DI (proporcional ao número de spins paramagnéticos). */
  doubleIntegral: number;
  /**
   * Integral Dupla normalizada DI_norm = DI / (m · G_rec · B_mod · √P),
   * calculada quando parâmetros quantitativos positivos são informados.
   */
  normalizedDoubleIntegral: number | null;
  /** Fator denominador aplicado na normalização quantitativa (null se inativa). */
  normalizationDenominator: number | null;
}

/** Resultado completo do processamento CW-EPR. */
export interface EprResult {
  /** Campo magnético sanitizado e ordenado em mT (SI). */
  fieldMt: number[];
  /** Campo magnético em Gauss (G). */
  fieldG: number[];
  /** Fator g(B) ponto a ponto (null onde B ≤ 0). */
  gAxis: Array<number | null>;
  /** Sinal bruto de entrada após sanitização e ordenação. */
  rawSignal: number[];
  /** 1ª derivada antes da subtração de linha de base (após suavização opcional). */
  derivativeRaw: number[];
  /** Linha de base subtraída da 1ª derivada no estágio 1. */
  derivativeBaselineCurve: number[];
  /** 1ª derivada corrigida dχ''/dB pronta para análise e plotagem. */
  derivativeCorrected: number[];
  /** Resultado da 1ª e 2ª integrações (absorção e Integral Dupla DI). */
  integration: EprIntegrationResult;
  /** Lista de linhas de ressonância detectadas na 1ª derivada. */
  lines: EprDetectedLine[];
  /** Linha dominante (maior amplitude pico-a-pico), ou null se nenhuma linha for detectada. */
  primaryLine: EprDetectedLine | null;
  /** Análise de acoplamento hiperfino (quando ≥ 2 linhas regulares são detectadas). */
  hyperfine: EprHyperfineAnalysis | null;
  /** Resultado do ajuste de forma de linha na 1ª derivada (ou null se `'none'` ou inviável). */
  lineshapeFit: EprLineshapeFitResult | null;
  /** Banda de micro-ondas aproximada identificada a partir de `microwaveFreqGhz`. */
  detectedBand: string;
  /** Quantidade de pontos válidos processados. */
  pointCount: number;
  /** Parâmetros efetivamente resolvidos e aplicados. */
  resolvedParams: ResolvedEprParams;
  /** Avisos e diagnósticos automáticos emitidos durante o cálculo. */
  warnings: AnalysisWarning[];
}
