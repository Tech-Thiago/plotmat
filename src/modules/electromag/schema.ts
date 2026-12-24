import type { AnalysisWarning } from '../../core/types/index.ts';

/** Modo de operação do módulo de Propriedades Elétricas & Magnéticas (`electromag`). */
export type ElectromagMode = 'iv_curve' | 'arrhenius_cond' | 'hysteresis_mh';

/** Modelo de ajuste da curva I–V. */
export type IvModel = 'ohmic' | 'varistor';

/** Unidades de tensão suportadas no modo `'iv_curve'`. */
export type IvVoltageUnit = 'V' | 'mV';

/** Unidades de corrente suportadas no modo `'iv_curve'`. */
export type IvCurrentUnit = 'A' | 'mA' | 'uA';

/** Unidades de temperatura suportadas no modo `'arrhenius_cond'`. */
export type ArrheniusTempUnit = 'C' | 'K';

/** Unidades de condutividade suportadas no modo `'arrhenius_cond'`. */
export type ConductivityUnit = 'S/cm' | 'S/m' | 'mS/cm';

/** Forma da equação de Arrhenius para condutividade elétrica. */
export type ArrheniusForm = 'sigma_T' | 'sigma';

/** Unidades de campo magnético $H$ suportadas no modo `'hysteresis_mh'`. */
export type MagneticFieldUnit = 'Oe' | 'kOe' | 'A/m' | 'kA/m' | 'T';

/** Unidades de magnetização $M$ (ou indução $B$) suportadas no modo `'hysteresis_mh'`. */
export type MagnetizationUnit = 'emu/g' | 'A·m²/kg' | 'T' | 'kA/m';

/** Tipo de curva de histerese magnética. */
export type HysteresisCurveType = 'MH' | 'BH';

/** Classificação magnética baseada na coercividade $H_c$. */
export type MagneticClassification = 'soft' | 'semihard' | 'hard' | 'unknown';

/** Ponto experimental de curva corrente–tensão (I–V). */
export interface IvPoint {
  voltage: number;
  current: number;
}

/** Ponto experimental de condutividade elétrica em função da temperatura. */
export interface ArrheniusPoint {
  temp: number;
  conductivity: number;
}

/** Ponto experimental de laço de histerese magnética (ordem sequencial preservada). */
export interface HysteresisPoint {
  field: number;
  magnetization: number;
}

/** Parâmetros configuráveis do módulo `electromag`. */
export interface ElectromagParams {
  /** Modo de análise (`'iv_curve'` padrão). */
  mode?: ElectromagMode;

  // --- Modo `'iv_curve'` ---
  /** Modelo de ajuste (`'ohmic'` padrão). */
  ivModel?: IvModel;
  /** Unidade de tensão de entrada (`'V'` padrão). */
  voltageUnit?: IvVoltageUnit;
  /** Unidade de corrente de entrada (`'mA'` padrão). */
  currentUnit?: IvCurrentUnit;
  /** Comprimento/espessura da amostra $L$ em cm (opcional; padrão `2.5`). */
  sampleLengthCm?: number;
  /** Área da seção transversal $A$ em cm² (opcional; padrão `0.5`). */
  sampleAreaCm2?: number;
  /** Corrente mínima (em mA) para janela de ajuste de $\alpha$ no modo `'varistor'` (padrão `0.1`). */
  varistorMinCurrentMa?: number;
  /** Corrente de referência (em mA) para $V_{\text{ref}}$ no modo `'varistor'` (padrão `1.0`). */
  referenceCurrentMa?: number;

  // --- Modo `'arrhenius_cond'` ---
  /** Unidade de temperatura (`'C'` padrão). */
  tempUnit?: ArrheniusTempUnit;
  /** Unidade de condutividade (`'S/cm'` padrão). */
  condUnit?: ConductivityUnit;
  /** Forma do gráfico de Arrhenius (`'sigma_T'` padrão para iônico/pequeno polaron; `'sigma'` para semicondutor). */
  arrheniusForm?: ArrheniusForm;

  // --- Modo `'hysteresis_mh'` ---
  /** Unidade de campo magnético $H$ (`'Oe'` padrão). */
  fieldUnit?: MagneticFieldUnit;
  /** Unidade de magnetização $M$ / indução $B$ (`'emu/g'` padrão). */
  magUnit?: MagnetizationUnit;
  /** Tipo de curva (`'MH'` padrão). */
  curveType?: HysteresisCurveType;
}

/** Parâmetros totalmente resolvidos do módulo `electromag`. */
export interface ResolvedElectromagParams {
  mode: ElectromagMode;
  // I-V
  ivModel: IvModel;
  voltageUnit: IvVoltageUnit;
  currentUnit: IvCurrentUnit;
  sampleLengthCm: number;
  sampleAreaCm2: number;
  varistorMinCurrentMa: number;
  referenceCurrentMa: number;
  // Arrhenius
  tempUnit: ArrheniusTempUnit;
  condUnit: ConductivityUnit;
  arrheniusForm: ArrheniusForm;
  // Histerese M-H
  fieldUnit: MagneticFieldUnit;
  magUnit: MagnetizationUnit;
  curveType: HysteresisCurveType;
}

/** Valores padrão do módulo `electromag`. */
export const defaultElectromagParams: ResolvedElectromagParams = {
  mode: 'iv_curve',
  ivModel: 'ohmic',
  voltageUnit: 'V',
  currentUnit: 'mA',
  sampleLengthCm: 2.5,
  sampleAreaCm2: 0.5,
  varistorMinCurrentMa: 0.1,
  referenceCurrentMa: 1.0,
  tempUnit: 'C',
  condUnit: 'S/cm',
  arrheniusForm: 'sigma_T',
  fieldUnit: 'Oe',
  magUnit: 'emu/g',
  curveType: 'MH',
};

/** Dados de entrada do módulo `electromag`. */
export interface ElectromagInput {
  /** Pontos de entrada para o modo `'iv_curve'`. */
  ivPoints?: readonly IvPoint[];
  /** Pontos de entrada para o modo `'arrhenius_cond'`. */
  arrheniusPoints?: readonly ArrheniusPoint[];
  /** Pontos de entrada para o modo `'hysteresis_mh'` (ordem preservada!). */
  hysteresisPoints?: readonly HysteresisPoint[];
  /** Nome opcional da amostra ou material. */
  sampleName?: string;
}

// ============================================================================
// Resultados — Modo 1: Curva I–V (Ôhmico / Varistor)
// ============================================================================

/** Ponto experimental processado de curva I–V. */
export interface IvProcessedPoint {
  index: number;
  originalIndex: number;
  /** Tensão na unidade original de entrada. */
  voltage: number;
  /** Corrente na unidade original de entrada. */
  current: number;
  /** Tensão convertida para Volts (V). */
  voltageV: number;
  /** Corrente convertida para Amperes (A). */
  currentA: number;
  /** Corrente convertida para miliamperes (mA). */
  currentMa: number;
  /** Indica se o ponto participou da regressão (relevante para janela do varistor). */
  inFitWindow: boolean;
  /** Corrente predita na unidade original de entrada. */
  predictedCurrent: number | null;
  /** Resíduo na unidade original de entrada (`current - predictedCurrent`). */
  residualCurrent: number | null;
}

/** Ponto suave da curva ajustada I–V (na unidade de entrada). */
export interface IvCurveFitPoint {
  voltage: number;
  current: number;
  voltageV: number;
  currentA: number;
}

/** Resultado completo do modo `'iv_curve'`. */
export interface IvCurveResult {
  valid: boolean;
  ivModel: IvModel;
  voltageUnit: IvVoltageUnit;
  currentUnit: IvCurrentUnit;
  sampleLengthCm: number;
  sampleAreaCm2: number;
  /** Número de pontos efetivamente usados na regressão. */
  fitPointCount: number;
  /** Graus de liberdade $\nu = n_{\text{fit}} - 2$. */
  dof: number;
  /** Coeficiente de determinação $R^2$ do ajuste. */
  r2: number;
  /** Erro quadrático médio ($\text{RMSE}$ em A no modo ôhmico, ou em $\log_{10}(I_{\text{mA}})$ no modo varistor). */
  rmse: number;
  /** Equação ajustada formatada em texto. */
  equationText: string;

  // --- Métricas do modelo `'ohmic'` ---
  /** Condutância $G$ em Siemens (S). */
  conductanceS: number | null;
  conductanceSStdErr: number | null;
  /** Resistência $R = 1/G$ em Ohms ($\Omega$). */
  resistanceOhm: number | null;
  resistanceOhmStdErr: number | null;
  /** Corrente de intercepto $I_0$ em Amperes (A). */
  interceptCurrentA: number | null;
  interceptCurrentAStdErr: number | null;
  /** Resistividade elétrica $\rho = R \cdot (A / L)$ em $\Omega\cdot\text{cm}$. */
  resistivityOhmCm: number | null;
  resistivityOhmCmStdErr: number | null;
  /** Condutividade elétrica $\sigma = 1 / \rho$ em $\text{S/cm}$. */
  conductivitySCm: number | null;
  conductivitySCmStdErr: number | null;

  // --- Métricas do modelo `'varistor'` ---
  /** Coeficiente de não-linearidade $\alpha$ em $I = K V^\alpha$. */
  alpha: number | null;
  alphaStdErr: number | null;
  /** Intercepto $\log_{10}(K)$ da regressão $\log_{10}(I_{\text{mA}}) = \log_{10}(K) + \alpha \log_{10}(V)$. */
  log10K: number | null;
  log10KStdErr: number | null;
  /** Constante $K = 10^{\log_{10} K}$ (em $\text{mA}/\text{V}^\alpha$). */
  varistorK: number | null;
  /** Corrente de referência utilizada (em mA). */
  referenceCurrentMa: number;
  /** Tensão de ruptura / referência $V_{\text{ref}}$ em Volts (V). */
  breakdownVoltageV: number | null;
  /** Campo elétrico de ruptura $E_b = V_{\text{ref}} / (L_{\text{cm}} \cdot 10)$ em V/mm. */
  breakdownFieldVmm: number | null;

  /** Pontos experimentais processados. */
  points: IvProcessedPoint[];
  /** Curva ajustada suave para plotagem. */
  curvePoints: IvCurveFitPoint[];
}

// ============================================================================
// Resultados — Modo 2: Condutividade Arrhenius
// ============================================================================

/** Ponto experimental processado de Arrhenius de condutividade. */
export interface ArrheniusProcessedPoint {
  index: number;
  originalIndex: number;
  /** Temperatura na unidade de entrada. */
  temp: number;
  /** Temperatura absoluta em Kelvin (K). */
  tempK: number;
  /** Condutividade na unidade de entrada. */
  conductivity: number;
  /** Condutividade normalizada em S/cm. */
  conductivitySCm: number;
  /** Variável independente $x = 1/T$ ($\text{K}^{-1}$). */
  invTempK: number;
  /** Coordenada $1000/T$ ($\text{K}^{-1}$) para plotagem usual de Arrhenius. */
  invTemp1000K: number;
  /** Variável dependente $y = \ln(\sigma T)$ ou $\ln(\sigma)$. */
  lnY: number;
  /** Valor predito $\hat{y}$ pelo ajuste linear. */
  predictedLnY: number | null;
  /** Resíduo $y - \hat{y}$. */
  residualLnY: number | null;
}

/** Ponto suave da reta ajustada de Arrhenius. */
export interface ArrheniusCurvePoint {
  invTempK: number;
  invTemp1000K: number;
  tempK: number;
  lnY: number;
}

/** Resultado completo do modo `'arrhenius_cond'`. */
export interface ArrheniusCondResult {
  valid: boolean;
  tempUnit: ArrheniusTempUnit;
  condUnit: ConductivityUnit;
  arrheniusForm: ArrheniusForm;
  /** Intercepto $a$ de $y = a + b(1/T)$. */
  interceptA: number;
  interceptAStdErr: number;
  /** Inclinação $b = -E_a / k_B$ (em K). */
  slopeB: number;
  slopeBStdErr: number;
  /** Energia de ativação $E_a$ em eV. */
  activationEnergyEv: number;
  activationEnergyEvStdErr: number;
  /** Energia de ativação $E_a$ em kJ/mol. */
  activationEnergyKjMol: number;
  activationEnergyKjMolStdErr: number;
  /** Fator pré-exponencial $\sigma_0 = e^a$ (`S·K/cm` para `sigma_T`; `S/cm` para `sigma`). */
  preExponentialSigma0: number;
  /** Unidade do fator pré-exponencial $\sigma_0$. */
  preExponentialUnit: string;
  /** Coeficiente de determinação $R^2$. */
  r2: number;
  /** Raiz do erro quadrático médio $\text{RMSE}$ em escala logarítmica natural. */
  rmse: number;
  /** Graus de liberdade $\nu = N - 2$. */
  dof: number;
  /** Equação linearizada formatada em texto. */
  equationText: string;
  /** Pontos experimentais processados. */
  points: ArrheniusProcessedPoint[];
  /** Reta ajustada suave para plotagem. */
  curvePoints: ArrheniusCurvePoint[];
}

// ============================================================================
// Resultados — Modo 3: Laço de Histerese Magnética (M–H / B–H)
// ============================================================================

/** Ponto experimental processado de histerese magnética (ordem preservada). */
export interface HysteresisProcessedPoint {
  index: number;
  originalIndex: number;
  field: number;
  magnetization: number;
}

/** Resultado completo do modo `'hysteresis_mh'`. */
export interface HysteresisMHResult {
  valid: boolean;
  fieldUnit: MagneticFieldUnit;
  magUnit: MagnetizationUnit;
  curveType: HysteresisCurveType;
  /** Saturação positiva $M_s^+ = \max(M)$. */
  msPlus: number;
  /** Saturação negativa $M_s^- = \min(M)$. */
  msMinus: number;
  /** Magnetização de saturação simétrica $M_s = (M_s^+ - M_s^-) / 2$. */
  ms: number;
  /** Campo magnético máximo aplicado $H_{\max} = \max(|H|)$. */
  hMax: number;
  /** Todos os cruzamentos de $M$ em $H = 0$ encontrados ao longo do laço. */
  remanenceCrossings: number[];
  /** Remanência positiva $M_r^+$ (maior cruzamento positivo em $H = 0$). */
  mrPlus: number | null;
  /** Remanência negativa $M_r^-$ (menor cruzamento negativo em $H = 0$). */
  mrMinus: number | null;
  /** Remanência média $M_r = (|M_r^+| + |M_r^-|) / 2$. */
  mr: number | null;
  /** Todos os cruzamentos de $H$ em $M = 0$ encontrados ao longo do laço. */
  coercivityCrossings: number[];
  /** Coercividade positiva $H_c^+$. */
  hcPlus: number | null;
  /** Coercividade negativa $H_c^-$. */
  hcMinus: number | null;
  /** Coercividade média $H_c = (|H_c^+| + |H_c^-|) / 2$. */
  hc: number | null;
  /** Coercividade convertida para Oe (para classificação magnética), quando aplicável. */
  hcInOe: number | null;
  /** Deslocamento de *exchange bias* $H_{eb} = (H_c^+ + H_c^-) / 2$. */
  exchangeBias: number | null;
  /** Assimetria relativa $|H_c^+ + H_c^-| / H_c$. */
  coercivityAsymmetry: number | null;
  /** Razão de quadratura $S = M_r / M_s$. */
  squarenessRatio: number | null;
  /** Perda por histerese (área do laço fechado por Shoelace). */
  loopArea: number;
  /** Unidade da área do laço (`${magUnit}·${fieldUnit}`). */
  loopAreaUnit: string;
  /** Classificação magnética (mole / semiduro / duro). */
  classification: MagneticClassification;
  /** Rótulo legível em português da classificação magnética. */
  classificationLabel: string;
  /** Pontos experimentais preservando estritamente a ordem sequencial do laço. */
  points: HysteresisProcessedPoint[];
}

/** Resultado consolidado retornado por `computeElectromag`. */
export interface ElectromagResult {
  mode: ElectromagMode;
  ivCurve: IvCurveResult | null;
  arrheniusCond: ArrheniusCondResult | null;
  hysteresisMH: HysteresisMHResult | null;
  resolvedParams: ResolvedElectromagParams;
  pointCount: number;
  droppedCount: number;
  wasSorted: boolean;
  warnings: AnalysisWarning[];
}
