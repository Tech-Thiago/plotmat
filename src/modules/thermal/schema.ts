import type { AnalysisWarning } from '../../core/types/index.ts';

/**
 * Modo de análise térmica suportado pelo módulo.
 */
export type ThermalMode = 'tga' | 'dsc';

/**
 * Unidade de temperatura do eixo X de entrada.
 */
export type ThermalTemperatureUnit = 'C' | 'K';

/**
 * Unidade do sinal de massa na entrada em modo TGA.
 */
export type ThermalMassUnit = 'auto' | 'percent' | 'mg';

/**
 * Unidade de massa efetivamente detectada ou selecionada no modo TGA.
 */
export type ThermalDetectedMassUnit = Exclude<ThermalMassUnit, 'auto'>;

/**
 * Unidade do sinal de fluxo de calor na entrada em modo DSC.
 * Nota: `1 W/g === 1 mW/mg`.
 */
export type ThermalHeatFlowUnit = 'W_g' | 'mW_mg' | 'mW';

/**
 * Convenção de orientação do eixo Y no termograma DSC.
 * - `'exo_down'`: endotérmico para cima (+), exotérmico para baixo (-).
 * - `'exo_up'`: exotérmico para cima (+), endotérmico para baixo (-).
 */
export type ThermalHeatFlowConvention = 'exo_up' | 'exo_down';

/**
 * Classificação termodinâmica de um pico DSC.
 */
export type ThermalDscEventType = 'endothermic' | 'exothermic';

/**
 * Papel físico sugerido para um pico térmico DSC.
 */
export type ThermalDscPeakRole =
  | 'melting'
  | 'cold_crystallization'
  | 'crystallization'
  | 'reaction_or_other';

/**
 * Configuração do filtro de suavização polinomial de Savitzky-Golay.
 */
export interface ThermalSmoothingParams {
  enabled: boolean;
  windowSize: number;
  polyOrder: number;
}

/**
 * Parâmetros configuráveis da análise térmica (TGA e DSC).
 */
export interface ThermalParams {
  /** Técnica térmica aplicada (`'tga'` ou `'dsc'`; padrão: `'tga'`). */
  mode?: ThermalMode;
  /** Unidade de temperatura de entrada (`'C'` ou `'K'`; padrão: `'C'`). */
  temperatureUnit?: ThermalTemperatureUnit;
  /** Recorte opcional da faixa de temperatura em °C `[minC, maxC]`. */
  temperatureRange?: [number, number] | null;
  /** Suavização opcional de Savitzky-Golay (no TGA também define a janela da DTG quando `dtgWindowSize` não é informado). */
  smoothing?: ThermalSmoothingParams;

  // --- Específicos de TGA ---
  /** Unidade de entrada da curva de massa (padrão: `'auto'`). */
  massUnit?: ThermalMassUnit;
  /** Janela ímpar (>= 5) da derivada analítica DTG $\mathrm{d}m/\mathrm{d}T$ via Savitzky-Golay (padrão: `15`). */
  dtgWindowSize?: number;
  /** Perda de massa mínima em % para registrar uma etapa de decomposição (padrão: `2.0`). */
  minStepMassLossPct?: number;

  // --- Específicos de DSC ---
  /** Unidade do fluxo de calor de entrada (padrão: `'W_g'`; `1 W/g = 1 mW/mg`). */
  heatFlowUnit?: ThermalHeatFlowUnit;
  /** Convenção de sinal do fluxo de calor (padrão: `'exo_down'`, endotérmico para cima). */
  heatFlowConvention?: ThermalHeatFlowConvention;
  /** Taxa de aquecimento $\beta$ em °C/min para conversão de área em $\Delta H$ (padrão: `10`). */
  heatingRateCPerMin?: number;
  /** Massa da amostra em mg (obrigatória para calcular $\Delta H$ em J/g quando `heatFlowUnit === 'mW'`). */
  sampleMassMg?: number;
  /** Proeminência mínima de pico em % da amplitude total do sinal (padrão: `5`). */
  minPeakProminencePct?: number;
  /** Ativa a busca de degrau de transição vítrea ($T_g$) fora das janelas de picos (padrão: `true`). */
  detectTg?: boolean;
  /** Entalpia de fusão de referência $\Delta H_m^\circ$ (100% cristalino) em J/g para cálculo de $X_c\%$. */
  enthalpy100JPerG?: number;
}

/**
 * Parâmetros totalmente resolvidos com valores padrão aplicados.
 */
export interface ResolvedThermalParams {
  mode: ThermalMode;
  temperatureUnit: ThermalTemperatureUnit;
  temperatureRange: [number, number] | null;
  smoothing: ThermalSmoothingParams;
  massUnit: ThermalMassUnit;
  dtgWindowSize: number;
  minStepMassLossPct: number;
  heatFlowUnit: ThermalHeatFlowUnit;
  heatFlowConvention: ThermalHeatFlowConvention;
  heatingRateCPerMin: number;
  sampleMassMg?: number;
  minPeakProminencePct: number;
  detectTg: boolean;
  enthalpy100JPerG?: number;
}

/**
 * Parâmetros padrão recomendados para Análise Térmica (TGA / DSC).
 */
export const defaultThermalParams: ResolvedThermalParams = {
  mode: 'tga',
  temperatureUnit: 'C',
  temperatureRange: null,
  smoothing: {
    enabled: false,
    windowSize: 11,
    polyOrder: 2,
  },
  massUnit: 'auto',
  dtgWindowSize: 15,
  minStepMassLossPct: 2.0,
  heatFlowUnit: 'W_g',
  heatFlowConvention: 'exo_down',
  heatingRateCPerMin: 10,
  sampleMassMg: undefined,
  minPeakProminencePct: 5,
  detectTg: true,
  enthalpy100JPerG: undefined,
};

/**
 * Dados de entrada experimentais de Análise Térmica compatíveis com `TechniqueModule`.
 */
export interface ThermalInput {
  /** Vetor de temperaturas experimentais (°C ou K). */
  rawTemperature: readonly number[];
  /** Vetor de massa (`%` ou `mg` em TGA) ou fluxo de calor (`W/g`, `mW/mg`, `mW` em DSC). */
  rawSignal: readonly number[];
  /** Nome opcional da amostra. */
  sampleName?: string;
}

/**
 * Etapa individual de perda de massa identificada na análise TGA/DTG (ASTM E1131).
 */
export interface TgaStep {
  /** Índice sequencial da etapa (base 1). */
  index: number;
  /** Temperatura de início da etapa onde a DTG deixa a linha de base (°C). */
  tStartC: number;
  /** Temperatura de onset extrapolada por interseção das tangentes (ASTM E1131) (°C). */
  tOnsetC: number;
  /** Temperatura de taxa máxima de perda de massa (vale da DTG) (°C). */
  tPeakDtgC: number;
  /** Temperatura final da etapa (°C). */
  tEndC: number;
  /** Massa relativa no início da etapa (%). */
  massStartPct: number;
  /** Massa relativa no fim da etapa (%). */
  massEndPct: number;
  /** Perda de massa $\Delta m$ na etapa (%). */
  massLossPct: number;
  /** Perda de massa absoluta em mg quando a entrada está em mg, ou `null`. */
  massLossMg: number | null;
  /** Módulo da taxa máxima de decomposição $|\mathrm{d}m/\mathrm{d}T|_{\max}$ (%/°C). */
  maxRatePctPerC: number;
  /** Metadados da construção geométrica da tangente de onset. */
  onsetTangent: {
    baselineMassPct: number;
    inflectionTempC: number;
    inflectionMassPct: number;
    slopePctPerC: number;
  };
}

/**
 * Resultado completo do processamento Termogravimétrico (TGA / DTG).
 */
export interface TgaAnalysis {
  detectedMassUnit: ThermalDetectedMassUnit;
  massPct: number[];
  massSmoothedPct: number[];
  dtgPctPerC: number[];
  initialMassMg: number | null;
  finalMassMg: number | null;
  t5PctC: number | null;
  t10PctC: number | null;
  t50PctC: number | null;
  residualMassPct: number;
  totalMassLossPct: number;
  steps: TgaStep[];
}

/**
 * Pico térmico individual caracterizado em DSC (ASTM E794 / ISO 11357).
 */
export interface DscPeak {
  /** Índice sequencial do pico (base 1). */
  index: number;
  /** Natureza termodinâmica do evento (`'endothermic'` ou `'exothermic'`). */
  type: ThermalDscEventType;
  /** Papel físico sugerido pela posição e sinal térmico. */
  role: ThermalDscPeakRole;
  /** Temperatura inicial do limite de integração (°C). */
  tStartC: number;
  /** Temperatura de onset extrapolada por tangente no flanco ascendente (°C). */
  tOnsetC: number;
  /** Temperatura do extremo do pico (°C). */
  tPeakC: number;
  /** Temperatura de endset extrapolada por tangente no flanco descendente (°C). */
  tEndsetC: number;
  /** Temperatura final do limite de integração (°C). */
  tEndC: number;
  /** Valor do fluxo de calor no extremo do pico (na convenção e unidade efetiva). */
  peakHeatFlow: number;
  /** Altura líquida do pico acima/abaixo da linha de base local (com sinal da convenção). */
  peakHeight: number;
  /** Entalpia $\Delta H$ com sinal (+ endotérmico, - exotérmico) em J/g, ou `null` se massa ausente em `mW`. */
  enthalpyJPerG: number | null;
  /** Módulo da entalpia $|\Delta H|$ em J/g, ou `null` se indisponível. */
  enthalpyAbsJPerG: number | null;
  /** Segmento linear da linha de base local usado na integração. */
  baseline: {
    tStartC: number;
    yStart: number;
    tEndC: number;
    yEnd: number;
  };
}

/**
 * Transição vítrea ($T_g$) caracterizada pelo método half-height (ASTM E1356 / ISO 11357-2).
 */
export interface DscGlassTransition {
  /** Temperatura inicial extrapolada $T_{g,\text{onset}}$ (°C). */
  tOnsetC: number;
  /** Temperatura média $T_{g,\text{mid}}$ pelo método da meia-altura (°C). */
  tMidC: number;
  /** Temperatura final extrapolada $T_{g,\text{end}}$ (°C). */
  tEndC: number;
  /** Degrau de fluxo de calor $\Delta\Phi$ em W/g (módulo), ou `null` se unidade efetiva for mW. */
  deltaHeatFlowWPerG: number | null;
  /** Variação de capacidade calorífica específica $\Delta C_p$ em J/(g·°C), ou `null` se indisponível. */
  deltaCpJPerGC: number | null;
  /** Reta de linha de base pré-transição na convenção do usuário. */
  preBaseline: {
    slope: number;
    intercept: number;
    rangeC: [number, number];
  };
  /** Reta de linha de base pós-transição na convenção do usuário. */
  postBaseline: {
    slope: number;
    intercept: number;
    rangeC: [number, number];
  };
}

/**
 * Grau de cristalinidade ($X_c\%$) obtido por DSC.
 */
export interface DscCrystallinity {
  crystallinityPct: number;
  meltingEnthalpyJPerG: number;
  coldCrystallizationEnthalpyJPerG: number;
  enthalpy100JPerG: number;
  meltingPeakTempC: number;
  coldCrystallizationPeakTempC: number | null;
}

/**
 * Resultado completo do processamento por Calorimetria Exploratória Diferencial (DSC).
 */
export interface DscAnalysis {
  effectiveUnit: 'W/g' | 'mW';
  convention: ThermalHeatFlowConvention;
  heatFlow: number[];
  heatFlowSmoothed: number[];
  dHeatFlowDt: number[];
  enthalpyAvailable: boolean;
  peaks: DscPeak[];
  glassTransitions: DscGlassTransition[];
  primaryTg: DscGlassTransition | null;
  crystallinity: DscCrystallinity | null;
}

/**
 * Resultado completo da Análise Térmica (TGA ou DSC) retornado por `computeThermal`.
 */
export interface ThermalResult {
  mode: ThermalMode;
  temperatureC: number[];
  rawSignal: number[];
  tga: TgaAnalysis | null;
  dsc: DscAnalysis | null;
  resolvedParams: ResolvedThermalParams;
  pointCount: number;
  wasReversed: boolean;
  wasSorted: boolean;
  droppedCount: number;
  duplicateXCount: number;
  warnings: AnalysisWarning[];
}
