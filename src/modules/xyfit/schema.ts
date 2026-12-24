import type { AnalysisWarning } from '../../core/types/index.ts';

/** Modo de operação do módulo Ajuste Geral XY & Incerteza — ISO GUM. */
export type XyFitMode = 'regression' | 'gum_budget' | 'propagation';

/** Modelo matemático suportado no modo de regressão XY. */
export type RegressionModel =
  | 'linear'
  | 'poly2'
  | 'poly3'
  | 'power'
  | 'exponential';

/** Esquema de ponderação na regressão XY. */
export type RegressionWeighting = 'none' | 'sigma_y' | 'effective_xy';

/** Níveis de confiança bilaterais suportados (ISO GUM / t de Student). */
export type ConfidenceLevel = 0.95 | 0.9545 | 0.99;

/** Distribuição de probabilidade para fontes de incerteza Tipo B (ISO GUM). */
export type GumDistribution = 'rectangular' | 'triangular' | 'normal' | 'direct';

/** Tipo de modelo analítico para propagação de incertezas. */
export type PropagationFormulaType = 'power_product' | 'linear_sum';

/** Fonte individual de incerteza Tipo B no balanço ISO GUM. */
export interface GumTypeBSource {
  id: string;
  name: string;
  distribution: GumDistribution;
  /** Semi-amplitude `a` (retangular/triangular), incerteza expandida `U` (normal) ou `u` direto. */
  halfWidthOrU: number;
  /** Fator divisor `k` para distribuição `'normal'` (padrão `2`). */
  divisorK?: number;
  /** Graus de liberdade da fonte (`null` ou `undefined` significa infinito). */
  dof?: number | null;
}

/** Variável de entrada no modo de propagação analítica ISO GUM. */
export interface PropagationVariable {
  id: string;
  symbol: string;
  name: string;
  value: number;
  standardUncertainty: number;
  /** Expoente `p_i` em `power_product` ou coeficiente `a_i` em `linear_sum`. */
  coefficientOrPower: number;
  /** Graus de liberdade da variável (`null` ou `undefined` significa infinito). */
  dof?: number | null;
  unit?: string;
}

/** Parâmetros configuráveis do módulo `xyfit`. */
export interface XyFitParams {
  /** Modo de análise (`'regression'` padrão). */
  mode?: XyFitMode;

  // --- Modo `'regression'` ---
  /** Modelo de ajuste (`'linear'` padrão). */
  model?: RegressionModel;
  /** Esquema de ponderação (`'sigma_y'` quando houver coluna σ_y, fallback `'none'`). */
  weighting?: RegressionWeighting;
  /** Nível de confiança bilateral (`0.95` padrão em regressão; `0.9545` em GUM/propagação). */
  confidenceLevel?: ConfidenceLevel;
  /** Rótulo descritivo do eixo X. */
  xLabel?: string;
  /** Rótulo descritivo do eixo Y. */
  yLabel?: string;
  /** Unidade física do eixo X. */
  xUnit?: string;
  /** Unidade física do eixo Y. */
  yUnit?: string;

  // --- Modo `'gum_budget'` (ISO GUM — JCGM 100:2008) ---
  /** Nome do mensurando (ex.: `"Diâmetro"`). */
  measurandName?: string;
  /** Símbolo do mensurando (ex.: `"d"`). */
  measurandSymbol?: string;
  /** Unidade do mensurando (ex.: `"mm"`). */
  unit?: string;
  /** Leituras repetidas para avaliação Tipo A (pode ser vazio se houver apenas Tipo B + `nominalValue`). */
  readings?: readonly number[];
  /** Valor nominal do mensurando usado quando `readings` estiver vazio. */
  nominalValue?: number;
  /** Fontes de incerteza Tipo B. */
  typeBSources?: readonly GumTypeBSource[];

  // --- Modo `'propagation'` (Propagação Analítica ISO GUM) ---
  /** Tipo de fórmula analítica (`'power_product'` padrão ou `'linear_sum'`). */
  formulaType?: PropagationFormulaType;
  /** Nome da grandeza de saída (ex.: `"Densidade"`). */
  outputName?: string;
  /** Símbolo da grandeza de saída (ex.: `"ρ"`). */
  outputSymbol?: string;
  /** Unidade da grandeza de saída (ex.: `"g/cm³"`). */
  outputUnit?: string;
  /** Constante multiplicativa `K` em `power_product` (padrão `1`) ou termo constante `c_0` em `linear_sum` (padrão `0`). */
  constantK?: number;
  /** Lista de variáveis de entrada para propagação. */
  variables?: readonly PropagationVariable[];
}

/** Parâmetros totalmente resolvidos do módulo `xyfit`. */
export interface ResolvedXyFitParams {
  mode: XyFitMode;
  model: RegressionModel;
  weighting: RegressionWeighting;
  confidenceLevel: ConfidenceLevel;
  xLabel: string;
  yLabel: string;
  xUnit: string;
  yUnit: string;
  measurandName: string;
  measurandSymbol: string;
  unit: string;
  readings: number[];
  nominalValue?: number;
  typeBSources: GumTypeBSource[];
  formulaType: PropagationFormulaType;
  outputName: string;
  outputSymbol: string;
  outputUnit: string;
  constantK: number;
  variables: PropagationVariable[];
}

/** Valores padrão do módulo `xyfit`. */
export const defaultXyFitParams: ResolvedXyFitParams = {
  mode: 'regression',
  model: 'linear',
  weighting: 'sigma_y',
  confidenceLevel: 0.95,
  xLabel: 'X',
  yLabel: 'Y',
  xUnit: '',
  yUnit: '',
  measurandName: 'Mensurando',
  measurandSymbol: 'x',
  unit: '',
  readings: [],
  typeBSources: [],
  formulaType: 'power_product',
  outputName: 'Grandeza',
  outputSymbol: 'Y',
  outputUnit: '',
  constantK: 1,
  variables: [],
};

/** Dados de entrada do módulo `xyfit`. */
export interface XyFitInput {
  /** Vetor de valores do eixo X (usado em `'regression'`). */
  x?: readonly number[];
  /** Vetor de valores do eixo Y (usado em `'regression'`). */
  y?: readonly number[];
  /** Vetor opcional de incertezas padrão em Y (`σ_y`). */
  sigmaY?: readonly (number | null | undefined)[];
  /** Vetor opcional de incertezas padrão em X (`σ_x`, usado em `'effective_xy'`). */
  sigmaX?: readonly (number | null | undefined)[];
  /** Nome opcional da amostra ou conjunto de dados. */
  sampleName?: string;
}

/** Parâmetro ajustado de um modelo de regressão. */
export interface RegressionParameter {
  /** Símbolo do parâmetro (ex.: `'a'`, `'b'`, `'c0'`, `'A'`, `'B'`). */
  symbol: string;
  /** Descrição legível em português. */
  label: string;
  /** Valor estimado. */
  value: number;
  /** Incerteza padrão (em WLS, diretamente de `(X^T W X)^{-1}`; em OLS, escalada por `s_r`). */
  stdErr: number;
  /** Em WLS: `stdErr * sqrt(max(chi2Red, 1))`; em OLS coincide com `stdErr`. */
  scaledParamStdErr: number;
  /** Meia-largura do intervalo de confiança (`t * stdErr`). */
  confidenceHalfWidth: number;
  /** Intervalo de confiança `[lower, upper]`. */
  confidenceInterval: [number, number];
}

/** Ponto individual processado na regressão XY. */
export interface RegressionPoint {
  index: number;
  originalIndex: number;
  x: number;
  y: number;
  sigmaY: number | null;
  sigmaX: number | null;
  sigmaEffective: number | null;
  weight: number;
  yPredicted: number;
  residual: number;
  standardizedResidual: number;
}

/** Ponto da curva ajustada suave com banda de confiança. */
export interface RegressionCurvePoint {
  x: number;
  yPred: number;
  yLower: number;
  yUpper: number;
  stdErrPred: number;
}

/** Resultado completo do modo `'regression'`. */
export interface RegressionResult {
  model: RegressionModel;
  /** Esquema de ponderação solicitado. */
  requestedWeighting: RegressionWeighting;
  /** Esquema de ponderação efetivamente aplicado após validação dos dados. */
  effectiveWeighting: RegressionWeighting;
  /** Indica se a solução foi obtida com sucesso (falso se matriz singular ou dados insuficientes). */
  valid: boolean;
  /** Equação formatada em texto legível. */
  equationText: string;
  /** Parâmetros ajustados com incertezas e intervalos de confiança. */
  parameters: RegressionParameter[];
  /** Matriz de covariância dos parâmetros lineares `(X^T W X)^{-1}` (escalada por `s_r^2` em OLS). */
  covarianceMatrix: number[][];
  /** Pontos experimentais processados e resíduos. */
  points: RegressionPoint[];
  /** Curva ajustada suave (120 pontos) com banda de confiança. */
  curvePoints: RegressionCurvePoint[];
  /** Graus de liberdade `ν = N - p`. */
  dof: number;
  /** Fator t de Student utilizado nos intervalos de confiança. */
  tFactor: number;
  /** Nível de confiança utilizado. */
  confidenceLevel: ConfidenceLevel;
  /** Soma ponderada dos quadrados dos resíduos (`χ²` em WLS; `null` em OLS). */
  chi2: number | null;
  /** Qui-quadrado reduzido (`χ² / ν` em WLS; `null` em OLS ou quando `ν <= 0`). */
  chi2Red: number | null;
  /** Desvio-padrão residual `s_r = sqrt(SSR / ν)` (ou `null` se `ν <= 0`). */
  residualStdErr: number | null;
  /** Coeficiente de determinação `R²` (ponderado em WLS). */
  r2: number;
  /** Coeficiente de determinação ajustado `R²_adj`. */
  r2Adj: number | null;
  /** Raiz do erro quadrático médio `RMSE` no espaço original de Y. */
  rmse: number;
  /** Número de iterações executadas no modo `'effective_xy'` (0 nos demais modos). */
  effectiveXyIterations: number;
  /** Quantidade de possíveis outliers (`|z_i| > 3.0`). */
  outlierCount: number;
}

/** Componente individual do balanço de incertezas ISO GUM. */
export interface GumBudgetComponent {
  id: string;
  name: string;
  type: 'A' | 'B';
  distribution: 'normal_type_a' | GumDistribution;
  /** Valor de entrada (desvio-padrão amostral `s` para Tipo A, ou `halfWidthOrU` para Tipo B). */
  inputValue: number;
  /** Divisor aplicado (`sqrt(N)` para Tipo A, `sqrt(3)`, `sqrt(6)`, `k` ou `1`). */
  divisor: number;
  /** Incerteza padrão `u_i`. */
  standardUncertainty: number;
  /** Graus de liberdade `ν_i` (`Infinity` para infinito). */
  dof: number;
  /** Contribuição percentual na variância combinada `(u_i^2 / u_c^2) * 100`. */
  varianceSharePct: number;
}

/** Resultado completo do modo `'gum_budget'` (ISO GUM — JCGM 100:2008). */
export interface GumBudgetResult {
  measurandName: string;
  measurandSymbol: string;
  unit: string;
  /** Melhor estimativa do mensurando (`x̄` ou `nominalValue`). */
  bestEstimate: number;
  /** Quantidade de leituras repetidas válidas. */
  readingCount: number;
  /** Desvio-padrão amostral `s` das leituras (ou `null` se `N < 2`). */
  sampleStdDev: number | null;
  /** Incerteza padrão Tipo A `u_A = s / sqrt(N)` (ou `null` se `N < 2`). */
  typeAUncertainty: number | null;
  /** Graus de liberdade Tipo A `ν_A = N - 1` (ou `null` se `N < 2`). */
  typeADof: number | null;
  /** Lista completa de componentes (Tipo A + Tipo B). */
  components: GumBudgetComponent[];
  /** Incerteza padrão combinada `u_c`. */
  combinedUncertainty: number;
  /** Graus de liberdade efetivos `ν_eff` (Welch–Satterthwaite; `Infinity` se todos `ν_i = ∞`). */
  effectiveDof: number;
  /** Nível de confiança selecionado. */
  confidenceLevel: ConfidenceLevel;
  /** Fator de abrangência `k = t(p, ν_eff)`. */
  coverageFactorK: number;
  /** Incerteza expandida `U = k · u_c`. */
  expandedUncertainty: number;
  /** Incerteza relativa combinada `u_c / |y| * 100%` (ou `null` se `bestEstimate === 0`). */
  relativeUncertaintyPct: number | null;
  /** Nome da fonte dominante em variância. */
  dominantSourceName: string | null;
  /** Participação percentual da fonte dominante. */
  dominantSourceSharePct: number;
}

/** Linha da tabela de sensibilidade no modo `'propagation'`. */
export interface PropagationSensitivityRow {
  id: string;
  symbol: string;
  name: string;
  unit: string;
  value: number;
  standardUncertainty: number;
  coefficientOrPower: number;
  dof: number;
  /** Coeficiente de sensibilidade exato `c_i = ∂Y / ∂X_i`. */
  sensitivityCoeff: number;
  /** Contribuição absoluta `|c_i · u_i|`. */
  contribution: number;
  /** Participação percentual na variância combinada `( (c_i u_i)^2 / u_c^2 ) * 100`. */
  varianceSharePct: number;
}

/** Resultado completo do modo `'propagation'` (Propagação Analítica ISO GUM). */
export interface PropagationResult {
  formulaType: PropagationFormulaType;
  outputName: string;
  outputSymbol: string;
  outputUnit: string;
  constantK: number;
  /** Expressão simbólica legível do modelo. */
  formulaText: string;
  /** Indica se o cálculo foi válido (falso se houver divisão por zero ou variáveis ausentes). */
  valid: boolean;
  /** Melhor estimativa da grandeza de saída `Y`. */
  outputValue: number;
  /** Incerteza padrão combinada `u_c(Y)`. */
  combinedUncertainty: number;
  /** Incerteza relativa combinada `u_c(Y) / |Y| * 100%` (ou `null` se `Y === 0`). */
  relativeUncertaintyPct: number | null;
  /** Graus de liberdade efetivos `ν_eff` (Welch–Satterthwaite). */
  effectiveDof: number;
  /** Nível de confiança selecionado. */
  confidenceLevel: ConfidenceLevel;
  /** Fator de abrangência `k = t(p, ν_eff)`. */
  coverageFactorK: number;
  /** Incerteza expandida `U = k · u_c(Y)`. */
  expandedUncertainty: number;
  /** Tabela de sensibilidade por variável. */
  sensitivityRows: PropagationSensitivityRow[];
  /** Símbolo da variável dominante em variância. */
  dominantVariableSymbol: string | null;
  /** Participação percentual da variável dominante. */
  dominantVariableSharePct: number;
}

/** Resultado consolidado retornado por `computeXyFit`. */
export interface XyFitResult {
  mode: XyFitMode;
  regression: RegressionResult | null;
  gumBudget: GumBudgetResult | null;
  propagation: PropagationResult | null;
  resolvedParams: ResolvedXyFitParams;
  pointCount: number;
  droppedCount: number;
  wasSorted: boolean;
  warnings: AnalysisWarning[];
}
