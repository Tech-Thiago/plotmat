import type { AnalysisWarning } from '../../core/types/index.ts';

/**
 * Modo principal de análise reológica.
 */
export type RheologyMode = 'flow' | 'oscillatory';

/**
 * Grandeza fornecida no eixo Y no modo Curva de Fluxo / Viscosidade.
 */
export type FlowInputType = 'shear_stress' | 'viscosity';

/**
 * Unidade da tensão de cisalhamento τ no modo fluxo.
 */
export type FlowStressUnit = 'Pa' | 'mPa';

/**
 * Unidade da viscosidade aparente η no modo fluxo.
 */
export type FlowViscosityUnit = 'Pa_s' | 'mPa_s';

/**
 * Modelos reológicos suportados para curvas de fluxo estacionário.
 */
export type ConcreteRheologyModelId =
  | 'newtonian'
  | 'power_law'
  | 'bingham'
  | 'herschel_bulkley'
  | 'casson';

export type RheologyModelId = 'auto' | ConcreteRheologyModelId;

/**
 * Classificação do comportamento de fluxo pela Lei de Potência (índice n).
 */
export type FlowBehaviorClassification =
  | 'shear_thinning'
  | 'newtonian'
  | 'shear_thickening';

/**
 * Subtipo de ensaio oscilatório.
 */
export type OscillatorySubtype = 'frequency_sweep' | 'amplitude_sweep';

/**
 * Unidade do eixo X em varredura de frequência.
 */
export type OscillatoryFreqUnit = 'rad_s' | 'Hz';

/**
 * Unidade do eixo X em varredura de amplitude.
 */
export type OscillatoryAmpUnit = 'pct' | 'Pa';

/**
 * Unidade dos módulos viscoelásticos G' e G''.
 */
export type OscillatoryModulusUnit = 'Pa' | 'kPa';

/**
 * Diagnóstico predominante no ensaio oscilatório.
 */
export type OscillatoryDominantBehavior =
  | 'elastic_solid'
  | 'viscous_liquid'
  | 'viscoelastic_transition';

/**
 * Parâmetros configuráveis do módulo de Reologia.
 */
export interface RheologyParams {
  /** Modo de análise (`'flow'` ou `'oscillatory'`; padrão `'flow'`). */
  mode?: RheologyMode;

  // --- Modo Fluxo / Viscosidade ---
  /** Grandeza da coluna Y de entrada (`'shear_stress'` ou `'viscosity'`). */
  flowInputType?: FlowInputType;
  /** Unidade de tensão τ quando `flowInputType === 'shear_stress'`. */
  stressUnit?: FlowStressUnit;
  /** Unidade de viscosidade η quando `flowInputType === 'viscosity'`. */
  viscosityUnit?: FlowViscosityUnit;
  /** Modelo reológico selecionado (`'auto'` destaca o melhor por R²/RMSE). */
  model?: RheologyModelId;
  /** Faixa opcional de ajuste [γ̇_min, γ̇_max] em s⁻¹ (`null` = faixa completa). */
  fitRange?: [number, number] | null;

  // --- Modo Oscilatório ---
  /** Subtipo oscilatório (`'frequency_sweep'` ou `'amplitude_sweep'`). */
  oscillatorySubtype?: OscillatorySubtype;
  /** Unidade de frequência quando `oscillatorySubtype === 'frequency_sweep'`. */
  freqUnit?: OscillatoryFreqUnit;
  /** Unidade de amplitude quando `oscillatorySubtype === 'amplitude_sweep'`. */
  ampUnit?: OscillatoryAmpUnit;
  /** Unidade dos módulos G' e G'' (`'Pa'` ou `'kPa'`). */
  modulusUnit?: OscillatoryModulusUnit;
  /** Critério de desvio (%) para limite da Região Viscoelástica Linear (padrão 5%; ISO 6721-10 / ASTM D7175). */
  lvrTolerancePct?: number;
}

/**
 * Parâmetros totalmente resolvidos com valores padrão.
 */
export interface ResolvedRheologyParams {
  mode: RheologyMode;
  flowInputType: FlowInputType;
  stressUnit: FlowStressUnit;
  viscosityUnit: FlowViscosityUnit;
  model: RheologyModelId;
  fitRange: [number, number] | null;
  oscillatorySubtype: OscillatorySubtype;
  freqUnit: OscillatoryFreqUnit;
  ampUnit: OscillatoryAmpUnit;
  modulusUnit: OscillatoryModulusUnit;
  lvrTolerancePct: number;
}

/**
 * Valores padrão do módulo de Reologia.
 */
export const defaultRheologyParams: ResolvedRheologyParams = {
  mode: 'flow',
  flowInputType: 'shear_stress',
  stressUnit: 'Pa',
  viscosityUnit: 'Pa_s',
  model: 'auto',
  fitRange: null,
  oscillatorySubtype: 'frequency_sweep',
  freqUnit: 'rad_s',
  ampUnit: 'pct',
  modulusUnit: 'Pa',
  lvrTolerancePct: 5,
};

/**
 * Entrada de dados brutos do módulo de Reologia.
 */
export interface RheologyInput {
  /** Eixo X: taxa de cisalhamento γ̇ (flow) ou ω/f/γ/τ (oscillatory). */
  rawX: readonly number[];
  /** Eixo Y1: tensão τ ou viscosidade η (flow) ou módulo de armazenamento G' (oscillatory). */
  rawY: readonly number[];
  /** Eixo Y2: módulo de perda G'' (obrigatório em modo oscillatory). */
  rawY2?: readonly number[];
  /** Nome opcional da amostra. */
  sampleName?: string;
}

/**
 * Parâmetros ajustados de um modelo reológico de fluxo.
 */
export interface FlowModelParameters {
  /** Viscosidade Newtoniana η (Pa·s). */
  etaPaS?: number;
  /** Índice de consistência K (Pa·sⁿ). */
  kPaSn?: number;
  /** Índice de comportamento de fluxo n (adimensional). */
  n?: number;
  /** Tensão de escoamento τ₀ (Pa). */
  tau0Pa?: number;
  /** Viscosidade plástica de Bingham η_p (Pa·s). */
  etaPlasticPaS?: number;
  /** Viscosidade limite de Casson η_∞ (Pa·s). */
  etaInfPaS?: number;
}

/**
 * Resultado do ajuste de um modelo reológico sobre τ(γ̇).
 */
export interface FlowModelFit {
  id: ConcreteRheologyModelId;
  name: string;
  equationText: string;
  valid: boolean;
  parameters: FlowModelParameters;
  r2: number;
  rmsePa: number;
  /** Predição nos pontos experimentais (Pa). */
  predictedStressPa: number[];
  /** Viscosidade predita nos pontos experimentais (Pa·s). */
  predictedViscosityPaS: number[];
  /** Grade suave de taxas de cisalhamento para plotagem (s⁻¹). */
  curveShearRate: number[];
  /** Curva de tensão predita na grade suave (Pa). */
  curveStressPa: number[];
  /** Curva de viscosidade predita na grade suave (Pa·s). */
  curveViscosityPaS: number[];
  /** Classificação do comportamento (quando aplicável, ex.: Lei de Potência). */
  classification?: FlowBehaviorClassification;
  /** Nota diagnóstica opcional do ajuste. */
  note?: string;
}

/**
 * Resultado completo do modo Curva de Fluxo / Viscosidade.
 */
export interface FlowResult {
  /** Taxa de cisalhamento γ̇ em s⁻¹ (ordenada crescente). */
  shearRate: number[];
  /** Tensão de cisalhamento τ em Pa. */
  shearStressPa: number[];
  /** Viscosidade aparente η = τ / γ̇ em Pa·s. */
  viscosityPaS: number[];
  /** Faixa efetiva de ajuste [γ̇_min, γ̇_max] em s⁻¹. */
  fitRange: [number, number];
  /** Quantidade de pontos incluídos na faixa de ajuste. */
  fitPointCount: number;
  /** Todos os 5 modelos ajustados, ordenados por qualidade (melhor R² / menor RMSE). */
  models: FlowModelFit[];
  /** Melhor modelo segundo R² / RMSE. */
  bestModel: FlowModelFit;
  /** Modelo ativo (selecionado pelo usuário ou `bestModel` se `'auto'`). */
  selectedModel: FlowModelFit;
  /** Classificação pela Lei de Potência (pseudoplástico, Newtoniano ou dilatante). */
  powerLawClassification: FlowBehaviorClassification | null;
  /** Viscosidade aparente na menor taxa de cisalhamento (Pa·s). */
  viscosityAtMinRatePaS: number;
  /** Viscosidade aparente na maior taxa de cisalhamento (Pa·s). */
  viscosityAtMaxRatePaS: number;
  /** Tensão de cisalhamento máxima observada (Pa). */
  maxStressPa: number;
}

/**
 * Ponto de cruzamento (crossover, G' = G'', tan δ = 1) no ensaio oscilatório.
 */
export interface OscillatoryCrossover {
  /** Posição no eixo X (ω_c em rad/s, γ_c em % ou τ_c em Pa). */
  xValue: number;
  /** Módulo no cruzamento G_c = G' = G'' (Pa). */
  modulusPa: number;
  /** Tempo de relaxação característico λ_c = 1 / ω_c (s), apenas em varredura de frequência. */
  relaxationTimeS: number | null;
}

/**
 * Limite da Região Viscoelástica Linear (LVR) em varredura de amplitude.
 */
export interface OscillatoryLvrResult {
  /** Platô inicial G'₀ (Pa). */
  plateauStorageModulusPa: number;
  /** Deformação ou tensão limite da LVR (γ_LVR em % ou τ_LVR em Pa). */
  lvrLimitX: number;
  /** Valor de G' no limite da LVR (Pa). */
  lvrLimitModulusPa: number;
  /** Tolerância percentual aplicada (ex.: 5% ou 10%). */
  tolerancePct: number;
  /** Número de pontos usados para estimar o platô inicial. */
  plateauPointCount: number;
}

/**
 * Resultado completo do modo Ensaio Oscilatório.
 */
export interface OscillatoryResult {
  subtype: OscillatorySubtype;
  /** Eixo X processado: ω (rad/s) em frequency_sweep; γ (%) ou τ (Pa) em amplitude_sweep. */
  xValues: number[];
  /** Rótulo de unidade do eixo X processado. */
  xUnitLabel: string;
  /** Módulo de armazenamento G' em Pa. */
  storageModulusPa: number[];
  /** Módulo de perda G'' em Pa. */
  lossModulusPa: number[];
  /** Fator de perda tan δ = G'' / G'. */
  tanDelta: number[];
  /** Módulo complexo |G*| = √(G'² + G''²) em Pa. */
  complexModulusPa: number[];
  /** Viscosidade complexa |η*| = |G*| / ω em Pa·s (apenas em frequency_sweep). */
  complexViscosityPaS: number[] | null;
  /** Ponto de cruzamento G' = G'' (ou null se não houver cruzamento). */
  crossover: OscillatoryCrossover | null;
  /** Limite da LVR em amplitude_sweep (ou null se não detectado/não aplicável). */
  lvr: OscillatoryLvrResult | null;
  /** Diagnóstico de comportamento predominante. */
  dominantBehavior: OscillatoryDominantBehavior;
  /** Descrição textual do comportamento predominante. */
  dominantBehaviorLabel: string;
  /** Mediana de tan δ na faixa analisada. */
  medianTanDelta: number;
  /** Média de G' (Pa). */
  meanStorageModulusPa: number;
  /** Média de G'' (Pa). */
  meanLossModulusPa: number;
}

/**
 * Resultado unificado retornado por `computeRheology`.
 */
export interface RheologyResult {
  mode: RheologyMode;
  flow: FlowResult | null;
  oscillatory: OscillatoryResult | null;
  resolvedParams: ResolvedRheologyParams;
  pointCount: number;
  wasSorted: boolean;
  droppedCount: number;
  warnings: AnalysisWarning[];
}
