import type { AnalysisWarning } from '../../core/types/index.ts';

/** Modo de operação do módulo de Corrosão & Eletroquímica (`electrochem`). */
export type ElectrochemMode = 'tafel' | 'pitting' | 'eis_randles';

/** Unidades de potencial elétrico suportadas em Tafel e Pite. */
export type ElectrochemPotentialUnit = 'V' | 'mV';

/** Unidades de densidade de corrente suportadas em Tafel e Pite. */
export type ElectrochemCurrentUnit = 'uA/cm2' | 'mA/cm2' | 'A/cm2';

/** Eletrodo de referência utilizado no ensaio eletroquímico. */
export type ReferenceElectrode = 'Ag/AgCl' | 'SCE' | 'SHE';

/** Unidade de impedância suportada no modo EIS (`'eis_randles'`). */
export type ImpedanceUnit = 'Ohm*cm2' | 'Ohm';

/** Convenção de sinal da parte imaginária $Z''$ em EIS. */
export type ZImSignConvention = 'standard' | 'inverted';

/** Ponto experimental de polarização potenciodinâmica (Tafel / Pite). */
export interface PolarizationPoint {
  potential: number;
  currentDensity: number;
}

/** Ponto experimental de espectroscopia de impedância eletroquímica (EIS). */
export interface EisPoint {
  freqHz: number;
  zReal: number;
  zImag: number;
}

/** Parâmetros configuráveis do módulo `electrochem`. */
export interface ElectrochemParams {
  /** Modo de análise (`'tafel'` padrão). */
  mode?: ElectrochemMode;

  // --- Compartilhados entre `'tafel'` e `'pitting'` ---
  /** Unidade do potencial de entrada (`'V'` padrão). */
  potentialUnit?: ElectrochemPotentialUnit;
  /** Unidade da densidade de corrente de entrada (`'uA/cm2'` padrão). */
  currentUnit?: ElectrochemCurrentUnit;
  /** Eletrodo de referência (`'Ag/AgCl'` padrão). */
  referenceElectrode?: ReferenceElectrode;

  // --- Modo `'tafel'` (ASTM G102 / G59) ---
  /** Janela catódica relativa a $E_{\text{corr}}$ em mV (padrão `[-220, -80]`). */
  cathodicWindowOffsetMv?: [number, number];
  /** Janela anódica relativa a $E_{\text{corr}}$ em mV (padrão `[60, 160]`). */
  anodicWindowOffsetMv?: [number, number];
  /** Peso equivalente $EW$ em g/eq (padrão `27.92` para aço carbono / Fe²⁺). */
  equivalentWeight?: number;
  /** Massa específica $\rho$ em g/cm³ (padrão `7.87` para aço carbono). */
  densityGcm3?: number;

  // --- Modo `'pitting'` (ASTM G61) ---
  /** Limiar de densidade de corrente para definição de $E_{\text{pit}}$ em $\mu\text{A/cm}^2$ (padrão `100`). */
  pittingThresholdUaCm2?: number;
  /** Janela passiva manual em V (`[Emin, Emax]`); se `null`, detecta automaticamente entre $E_{\text{corr}} + 100\text{ mV}$ e $E_{\text{pit}} - 50\text{ mV}$. */
  passiveWindowV?: [number, number] | null;

  // --- Modo `'eis_randles'` (EIS Nyquist & Bode / Randles-CPE) ---
  /** Unidade de impedância (`'Ohm*cm2'` padrão). */
  impedanceUnit?: ImpedanceUnit;
  /** Convenção de sinal de $Z''$ (`'standard'` = $Z'' < 0$ capacitivo; `'inverted'` = $-Z'' > 0$; padrão `'standard'`). */
  zImSignConvention?: ZImSignConvention;
  /** Se `true`, ajusta Randles-CPE ($Q, n \in (0{,}3; 1{,}0]$); se `false`, fixa $n = 1$ (capacitor ideal $C_{dl}$). Padrão `true`. */
  useCpe?: boolean;
}

/** Parâmetros totalmente resolvidos do módulo `electrochem`. */
export interface ResolvedElectrochemParams {
  mode: ElectrochemMode;
  potentialUnit: ElectrochemPotentialUnit;
  currentUnit: ElectrochemCurrentUnit;
  referenceElectrode: ReferenceElectrode;
  cathodicWindowOffsetMv: [number, number];
  anodicWindowOffsetMv: [number, number];
  equivalentWeight: number;
  densityGcm3: number;
  pittingThresholdUaCm2: number;
  passiveWindowV: [number, number] | null;
  impedanceUnit: ImpedanceUnit;
  zImSignConvention: ZImSignConvention;
  useCpe: boolean;
}

/** Valores padrão do módulo `electrochem`. */
export const defaultElectrochemParams: ResolvedElectrochemParams = {
  mode: 'tafel',
  potentialUnit: 'V',
  currentUnit: 'uA/cm2',
  referenceElectrode: 'Ag/AgCl',
  cathodicWindowOffsetMv: [-220, -80],
  anodicWindowOffsetMv: [60, 160],
  equivalentWeight: 27.92,
  densityGcm3: 7.87,
  pittingThresholdUaCm2: 100,
  passiveWindowV: null,
  impedanceUnit: 'Ohm*cm2',
  zImSignConvention: 'standard',
  useCpe: true,
};

/** Dados de entrada do módulo `electrochem`. */
export interface ElectrochemInput {
  /** Pontos de entrada para o modo `'tafel'`. */
  tafelPoints?: readonly PolarizationPoint[];
  /** Pontos de entrada para o modo `'pitting'`. */
  pittingPoints?: readonly PolarizationPoint[];
  /** Pontos de entrada para o modo `'eis_randles'`. */
  eisPoints?: readonly EisPoint[];
  /** Nome opcional da amostra ou liga metálica. */
  sampleName?: string;
}

// ============================================================================
// Resultados — Modo 1: Extrapolação de Tafel (ASTM G102 / G59)
// ============================================================================

/** Ponto experimental processado de Tafel. */
export interface TafelProcessedPoint {
  index: number;
  originalIndex: number;
  /** Potencial na unidade original de entrada. */
  potential: number;
  /** Densidade de corrente na unidade original de entrada. */
  currentDensity: number;
  /** Potencial convertido para Volts (V). */
  potentialV: number;
  /** Densidade de corrente convertida para $\mu\text{A/cm}^2$ (com sinal). */
  currentUaCm2: number;
  /** Módulo da densidade de corrente $|i|$ em $\mu\text{A/cm}^2$. */
  absCurrentUaCm2: number;
  /** $\log_{10}|i|$ (com $i$ em $\mu\text{A/cm}^2$), ou `null` se $|i| = 0$. */
  log10AbsCurrent: number | null;
  /** Ramo em que o ponto foi usado no ajuste linear. */
  branch: 'cathodic' | 'anodic' | 'none';
}

/** Ponto de uma reta extrapolada de Tafel para plotagem. */
export interface TafelLinePoint {
  potentialV: number;
  log10AbsCurrent: number;
  absCurrentUaCm2: number;
}

/** Resultado do ajuste linear de um ramo de Tafel ($E = a + b \log_{10}|i|$). */
export interface TafelBranchFit {
  pointCount: number;
  /** Intercepto $a$ (V). */
  interceptV: number;
  interceptVStdErr: number;
  /** Inclinação $b$ com sinal (V/dec: negativo catódico, positivo anódico). */
  slopeVPerDec: number;
  slopeVPerDecStdErr: number;
  /** Constante de Tafel $\beta = |b|$ em V/dec. */
  betaVPerDec: number;
  /** Constante de Tafel $\beta = |b| \times 1000$ em mV/dec. */
  betaMvPerDec: number;
  betaMvPerDecStdErr: number;
  r2: number;
  rmseV: number;
  windowRangeV: [number, number];
}

/** Resultado completo do modo `'tafel'`. */
export interface TafelResult {
  valid: boolean;
  potentialUnit: ElectrochemPotentialUnit;
  currentUnit: ElectrochemCurrentUnit;
  referenceElectrode: ReferenceElectrode;
  equivalentWeight: number;
  densityGcm3: number;
  /** Estimativa inicial de $E_{\text{corr}}$ (cruzamento de zero ou mínimo de $|i|$) em V. */
  eCorrInitV: number;
  /** Potencial de corrosão $E_{\text{corr}}$ na interseção das retas de Tafel (V). */
  eCorrV: number;
  /** Potencial de corrosão $E_{\text{corr}}$ em mV. */
  eCorrMv: number;
  /** $\log_{10}(i_{\text{corr}})$ com $i_{\text{corr}}$ em $\mu\text{A/cm}^2$. */
  log10ICorr: number;
  /** Densidade de corrente de corrosão $i_{\text{corr}}$ em $\mu\text{A/cm}^2$. */
  iCorrUaCm2: number;
  /** Constante anódica de Tafel $\beta_a$ em V/dec. */
  betaAVPerDec: number;
  /** Constante anódica de Tafel $\beta_a$ em mV/dec. */
  betaAMvPerDec: number;
  betaAMvPerDecStdErr: number;
  /** Constante catódica de Tafel $\beta_c$ em V/dec. */
  betaCVPerDec: number;
  /** Constante catódica de Tafel $\beta_c$ em mV/dec. */
  betaCMvPerDec: number;
  betaCMvPerDecStdErr: number;
  /** Constante de Stern–Geary $B$ em mV. */
  sternGearyBMv: number;
  /** Constante de Stern–Geary $B$ em V. */
  sternGearyBV: number;
  /** Resistência de polarização $R_p = B_V / (i_{\text{corr}} \times 10^{-6})$ em $\Omega\cdot\text{cm}^2$. */
  polarizationResistanceOhmCm2: number;
  /** Taxa de corrosão (ASTM G102) em mm/ano. */
  corrosionRateMmYr: number;
  /** Taxa de corrosão (ASTM G102) em mpy (mils per year). */
  corrosionRateMpy: number;
  /** Ajuste detalhado do ramo catódico. */
  cathodicFit: TafelBranchFit | null;
  /** Ajuste detalhado do ramo anódico. */
  anodicFit: TafelBranchFit | null;
  /** Pontos experimentais processados (ordenados por potencial crescente). */
  points: TafelProcessedPoint[];
  /** Reta extrapolada catódica para plotagem. */
  cathodicLinePoints: TafelLinePoint[];
  /** Reta extrapolada anódica para plotagem. */
  anodicLinePoints: TafelLinePoint[];
}

// ============================================================================
// Resultados — Modo 2: Polarização Potenciodinâmica — Passivação e Pite (ASTM G61)
// ============================================================================

/** Ponto experimental processado de polarização para pite. */
export interface PittingProcessedPoint {
  index: number;
  originalIndex: number;
  potential: number;
  currentDensity: number;
  potentialV: number;
  currentUaCm2: number;
  absCurrentUaCm2: number;
  log10AbsCurrent: number | null;
  inPassiveRegion: boolean;
}

/** Resultado completo do modo `'pitting'`. */
export interface PittingResult {
  valid: boolean;
  potentialUnit: ElectrochemPotentialUnit;
  currentUnit: ElectrochemCurrentUnit;
  referenceElectrode: ReferenceElectrode;
  pittingThresholdUaCm2: number;
  /** Potencial de corrosão $E_{\text{corr}}$ em V. */
  eCorrV: number;
  /** Potencial de corrosão $E_{\text{corr}}$ em mV. */
  eCorrMv: number;
  /** Potencial de pite / ruptura $E_{\text{pit}}$ em V, ou `null` se o limiar não for atingido. */
  ePitV: number | null;
  /** Potencial de pite / ruptura $E_{\text{pit}}$ em mV, ou `null`. */
  ePitMv: number | null;
  /** Largura da janela passiva $\Delta E_{\text{pass}} = E_{\text{pit}} - E_{\text{corr}}$ em V, ou `null`. */
  passiveRangeV: number | null;
  /** Largura da janela passiva em mV, ou `null`. */
  passiveRangeMv: number | null;
  /** Intervalo de potencial efetivamente utilizado para o patamar passivo `[Emin, Emax]` em V. */
  passiveWindowUsedV: [number, number] | null;
  /** Número de pontos na região passiva. */
  passivePointCount: number;
  /** Mediana da densidade de corrente passiva $i_{\text{pass,med}}$ em $\mu\text{A/cm}^2$. */
  iPassMedianUaCm2: number | null;
  /** Média da densidade de corrente passiva $i_{\text{pass,mean}}$ em $\mu\text{A/cm}^2$. */
  iPassMeanUaCm2: number | null;
  /** Densidade de corrente máxima observada em $\mu\text{A/cm}^2$. */
  maxCurrentUaCm2: number;
  /** Pontos experimentais processados (ordenados por potencial crescente). */
  points: PittingProcessedPoint[];
}

// ============================================================================
// Resultados — Modo 3: EIS — Nyquist & Bode / Randles-CPE
// ============================================================================

/** Ponto experimental processado de EIS (ordenado por frequência decrescente). */
export interface EisProcessedPoint {
  index: number;
  originalIndex: number;
  freqHz: number;
  omegaRadS: number;
  log10Freq: number;
  /** Parte real $Z'$. */
  zReal: number;
  /** Parte imaginária na convenção padrão ($Z'' < 0$ no quadrante capacitivo). */
  zImag: number;
  /** $-Z''$ (> 0 no quadrante capacitivo, eixo Y do diagrama de Nyquist). */
  negZImag: number;
  /** Módulo $|Z| = \sqrt{(Z')^2 + (Z'')^2}$. */
  zMod: number;
  /** Ângulo de fase $\phi = \operatorname{atan2}(Z'', Z') \cdot 180/\pi$ (graus, negativo para capacitivo). */
  phaseDeg: number;
  /** Parte real predita pelo modelo ajustado. */
  fittedZReal: number | null;
  /** Parte imaginária predita pelo modelo ajustado (convenção padrão). */
  fittedZImag: number | null;
  /** $-Z''$ predito para Nyquist. */
  fittedNegZImag: number | null;
  /** Módulo $|Z|$ predito. */
  fittedZMod: number | null;
  /** Fase $\phi$ predita (graus). */
  fittedPhaseDeg: number | null;
  /** Resíduo real $Z' - \hat{Z}'$. */
  residualReal: number | null;
  /** Resíduo imaginário $Z'' - \hat{Z}''$. */
  residualImag: number | null;
}

/** Ponto da curva suave do modelo Randles-CPE para Nyquist e Bode. */
export interface EisModelCurvePoint {
  freqHz: number;
  log10Freq: number;
  zReal: number;
  zImag: number;
  negZImag: number;
  zMod: number;
  phaseDeg: number;
}

/** Resultado completo do modo `'eis_randles'`. */
export interface EisRandlesResult {
  valid: boolean;
  converged: boolean;
  iterations: number;
  impedanceUnit: ImpedanceUnit;
  zImSignConvention: ZImSignConvention;
  useCpe: boolean;
  /** Resistência da solução / eletrólito $R_s$. */
  rs: number;
  rsStdErr: number;
  /** Resistência de transferência de carga $R_{ct}$. */
  rct: number;
  rctStdErr: number;
  /** Parâmetro do CPE $Q$ (em $\text{S}\cdot\text{s}^n/\text{cm}^2$ ou $\text{S}\cdot\text{s}^n$; igual a $C_{dl}$ se `!useCpe`). */
  q: number;
  qStdErr: number;
  /** Expoente do CPE $n \in (0{,}3; 1{,}0]$ (fixo em `1.0` se `!useCpe`). */
  n: number;
  nStdErr: number;
  /** Frequência característica do pico do semicírculo $f_{\max} = (R_{ct} Q)^{-1/n} / (2\pi)$ em Hz. */
  fMaxHz: number;
  /** Capacitância efetiva de Hsu–Mansfeld $C_{\text{eff}} = Q^{1/n} R_{ct}^{(1-n)/n}$ em $\mu\text{F/cm}^2$ (ou $\mu\text{F}$). */
  cEffUfCm2: number;
  /** Coeficiente de determinação complexo $R^2_{\text{complex}}$. */
  r2Complex: number;
  /** Erro médio relativo complexo $\chi^2_{\text{rel}}$ em `%` ($100 \sqrt{S / (2N)}$). */
  relErrorPct: number;
  /** Qui-quadrado reduzido ponderado $S / (2N - p)$. */
  reducedChi2: number;
  /** Graus de liberdade $2N - p$. */
  dof: number;
  /** Pontos experimentais processados (frequência decrescente). */
  points: EisProcessedPoint[];
  /** Curva suave do modelo (120 frequências log-espaçadas) para Nyquist e Bode. */
  curvePoints: EisModelCurvePoint[];
}

/** Resultado consolidado retornado por `computeElectrochem`. */
export interface ElectrochemResult {
  mode: ElectrochemMode;
  tafel: TafelResult | null;
  pitting: PittingResult | null;
  eisRandles: EisRandlesResult | null;
  resolvedParams: ResolvedElectrochemParams;
  pointCount: number;
  droppedCount: number;
  wasSorted: boolean;
  warnings: AnalysisWarning[];
}
