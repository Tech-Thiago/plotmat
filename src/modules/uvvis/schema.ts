import type { DescriptiveStats } from '../../core/math/index.ts';

/**
 * Grandeza óptica medida no eixo Y do espectro UV-Vis.
 */
export type UvVisQuantity =
  | 'absorbance'
  | 'transmittance_pct'
  | 'transmittance_frac'
  | 'reflectance_pct'
  | 'reflectance_frac';

/**
 * Tipo de transição eletrônica usada na equação de Tauc: $(\alpha h\nu)^{1/\gamma} = B(h\nu - E_g)$.
 */
export type TaucTransitionType =
  | 'direct_allowed'
  | 'indirect_allowed'
  | 'direct_forbidden'
  | 'indirect_forbidden';

/**
 * Modo de correção de linha de base aplicado ao sinal espectral.
 */
export type UvVisBaselineMode = 'none' | 'min_shift' | 'linear_endpoints';

/**
 * Modo de extrapolação da linha de base no gráfico de Tauc (`zero` padrão ou `makula` 2018).
 */
export type UvVisTaucBaselineMode = 'zero' | 'makula';

/**
 * Parâmetros de suavização polinomial Savitzky-Golay aplicada ao espectro.
 */
export interface UvVisSmoothingParams {
  enabled: boolean;
  window: number;
  polyOrder: number;
}

/**
 * Parâmetros configuráveis da análise de Espectroscopia UV-Vis e Tauc Plot.
 */
export interface UvVisParams {
  quantity: UvVisQuantity;
  wavelengthMinNm?: number | null;
  wavelengthMaxNm?: number | null;
  baselineMode: UvVisBaselineMode;
  smoothing: UvVisSmoothingParams;
  taucEnabled: boolean;
  taucTransition: TaucTransitionType;
  thicknessCm?: number | null;
  taucFitRangeEv: [number, number] | null;
  taucBaselineMode?: UvVisTaucBaselineMode;
  taucBaselineRangeEv?: [number, number] | null;
  peakMinProminence?: number;
}

/**
 * Entrada do módulo UV-Vis compatível com `TechniqueModule`.
 */
export interface UvVisInput {
  rawWavelength: readonly number[];
  rawY: readonly number[];
  sampleName?: string;
}

/**
 * Aviso emitido durante o processamento UV-Vis / Tauc.
 */
export interface UvVisWarning {
  code: string;
  severity: 'info' | 'warning';
  message: string;
}

/**
 * Pico espectral detectado no sinal UV-Vis.
 */
export interface UvVisPeak {
  wavelengthNm: number;
  value: number;
  energyEv: number;
  prominence: number;
}

/**
 * Resultado detalhado do ajuste linear no gráfico de Tauc para determinação do band gap $E_g$.
 */
export interface UvVisTaucResult {
  transition: TaucTransitionType;
  exponent: number;
  bandGapEv: number;
  bandGapUncertaintyEv: number;
  r2: number;
  slope: number;
  intercept: number;
  fitRangeEv: [number, number];
  fitPointCount: number;
  isAutoRange: boolean;
  xLabel: string;
  yLabel: string;
  extrapolationLine: Array<{ x: number; y: number }>;
  baselineMode: UvVisTaucBaselineMode;
  intersectionY: number;
  baselineSlope?: number;
  baselineIntercept?: number;
  baselineRangeEv?: [number, number];
  baselineLine?: Array<{ x: number; y: number }>;
}

/**
 * Resultado completo do processamento físico UV-Vis / Tauc Plot.
 */
export interface UvVisComputeResult {
  wavelengthNm: number[];
  energyEv: number[];
  rawY: number[];
  signalY: number[];
  signalLabel: string;
  transmittancePct: number[] | null;
  taucY: number[];
  lambdaMaxNm: number | null;
  peakValue: number | null;
  peaks: UvVisPeak[];
  tauc: UvVisTaucResult | null;
  pointCount: number;
  wasReversed: boolean;
  duplicateXCount: number;
  warnings: UvVisWarning[];
}

/**
 * Item individual para estatística descritiva de lote UV-Vis.
 */
export interface UvVisBatchItem {
  id: string;
  name: string;
  result: UvVisComputeResult;
}

/**
 * Resumo estatístico amostral ($n - 1$) para múltiplas réplicas UV-Vis.
 */
export interface UvVisBatchSummary {
  sampleCount: number;
  bandGapEv: DescriptiveStats;
  lambdaMaxNm: DescriptiveStats;
  peakValue: DescriptiveStats;
}

/**
 * Metadados matemáticos de cada tipo de transição de Tauc.
 */
export interface TaucTransitionInfo {
  gamma: number;
  exponent: number;
  label: string;
  superscript: string;
}

const TAUC_TRANSITION_MAP: Record<TaucTransitionType, TaucTransitionInfo> = {
  direct_allowed: {
    gamma: 0.5,
    exponent: 2,
    label: 'Direta permitida (γ = 1/2)',
    superscript: '²',
  },
  indirect_allowed: {
    gamma: 2,
    exponent: 0.5,
    superscript: '¹/²',
    label: 'Indireta permitida (γ = 2)',
  },
  direct_forbidden: {
    gamma: 1.5,
    exponent: 2 / 3,
    label: 'Direta proibida (γ = 3/2)',
    superscript: '²/³',
  },
  indirect_forbidden: {
    gamma: 3,
    exponent: 1 / 3,
    label: 'Indireta proibida (γ = 3)',
    superscript: '¹/³',
  },
};

/**
 * Retorna expoente $1/\gamma$, fator $\gamma$ e rótulos para uma transição de Tauc.
 */
export function getTaucTransitionInfo(
  transition: TaucTransitionType,
): TaucTransitionInfo {
  return TAUC_TRANSITION_MAP[transition];
}

/**
 * Parâmetros padrão recomendados para análise UV-Vis / Tauc Plot.
 */
export const defaultUvVisParams: UvVisParams = {
  quantity: 'absorbance',
  wavelengthMinNm: null,
  wavelengthMaxNm: null,
  baselineMode: 'none',
  smoothing: {
    enabled: false,
    window: 7,
    polyOrder: 2,
  },
  taucEnabled: true,
  taucTransition: 'direct_allowed',
  thicknessCm: null,
  taucFitRangeEv: null,
  taucBaselineMode: 'zero',
  taucBaselineRangeEv: null,
};

const FRACTION_HINT_RE = /(?:frac|0\s*[-–]\s*1|ratio|decimal)/i;

/**
 * Infere a grandeza óptica (`absorbance`, `transmittance_*`, `reflectance_*`)
 * a partir do cabeçalho bruto da coluna exportada pelo espectrofotômetro.
 */
export function inferUvVisQuantityFromHeader(header: string): UvVisQuantity {
  const normalized = header
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

  if (normalized.length === 0) {
    return 'absorbance';
  }

  // Verificar absorbância primeiro para que a letra "r" de "absorbance" não dispare refletância.
  if (
    normalized.includes('absorb') ||
    /\babs\b/.test(normalized) ||
    normalized.includes('optical density') ||
    /\bod\b/.test(normalized)
  ) {
    return 'absorbance';
  }

  if (
    normalized.includes('transm') ||
    /%\s*t\b/.test(normalized) ||
    /\bt\s*%/.test(normalized) ||
    /^t(?:\s*[\(\[]|\s*$)/.test(normalized)
  ) {
    return FRACTION_HINT_RE.test(normalized)
      ? 'transmittance_frac'
      : 'transmittance_pct';
  }

  if (
    normalized.includes('reflect') ||
    normalized.includes('reflet') ||
    /%\s*r\b/.test(normalized) ||
    /\br\s*%/.test(normalized) ||
    /^r(?:\s*[\(\[]|\s*$)/.test(normalized) ||
    /\bdrs\b/.test(normalized) ||
    /diffuse\s*r/.test(normalized)
  ) {
    return FRACTION_HINT_RE.test(normalized)
      ? 'reflectance_frac'
      : 'reflectance_pct';
  }

  return 'absorbance';
}
