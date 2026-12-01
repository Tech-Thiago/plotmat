/**
 * Conversão e validação de unidades físicas para Engenharia de Materiais.
 *
 * Todas as funções são puras e lançam erros descritivos em português
 * quando recebem entradas não finitas ou dimensões físicas não positivas.
 */

/** Aceleração da gravidade padrão (CODATA / SI) em m/s². */
export const STANDARD_GRAVITY = 9.80665;

/** Unidades suportadas para força. */
export type ForceUnit = 'N' | 'kN' | 'kgf';

/** Unidades suportadas para comprimento e deslocamento. */
export type LengthUnit = 'mm' | 'cm' | 'm';

/** Unidades suportadas para tensão mecânica. */
export type StressUnit = 'Pa' | 'kPa' | 'MPa' | 'GPa';

/** Unidades suportadas para deformação de engenharia. */
export type StrainUnit = 'mm/mm' | '%';

/** Unidades suportadas para área de seção transversal. */
export type AreaUnit = 'mm2' | 'cm2' | 'm2';

/**
 * Geometria da seção transversal inicial ($A_0$) de um corpo de prova.
 */
export type CrossSectionGeometry =
  | {
      type: 'rectangular';
      width: number;
      thickness: number;
      unit: LengthUnit;
    }
  | {
      type: 'circular';
      diameter: number;
      unit: LengthUnit;
    }
  | {
      type: 'direct';
      area: number;
      unit: AreaUnit;
    };

const FORCE_TO_NEWTONS: Record<ForceUnit, number> = {
  N: 1,
  kN: 1000,
  kgf: STANDARD_GRAVITY,
};

const LENGTH_TO_MM: Record<LengthUnit, number> = {
  mm: 1,
  cm: 10,
  m: 1000,
};

const STRESS_TO_MPA: Record<StressUnit, number> = {
  Pa: 1e-6,
  kPa: 1e-3,
  MPa: 1,
  GPa: 1000,
};

const STRAIN_TO_RATIO: Record<StrainUnit, number> = {
  'mm/mm': 1,
  '%': 0.01,
};

const AREA_TO_MM2: Record<AreaUnit, number> = {
  mm2: 1,
  cm2: 100,
  m2: 1_000_000,
};

function assertFiniteNumber(value: number, label: string): void {
  if (!Number.isFinite(value)) {
    throw new Error(`${label} deve ser um número finito.`);
  }
}

/**
 * Valida que um valor físico é finito e estritamente positivo ($> 0$).
 */
export function validatePositiveFinite(value: number, label: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${label} deve ser um número finito maior que zero.`);
  }
}

/**
 * Converte um valor de força (`'N' | 'kN' | 'kgf'`) para Newtons (`N`).
 */
export function toNewtons(value: number, unit: ForceUnit): number {
  assertFiniteNumber(value, 'Força');
  return value * FORCE_TO_NEWTONS[unit];
}

/**
 * Converte um valor de comprimento (`'mm' | 'cm' | 'm'`) para milímetros (`mm`).
 */
export function toMillimeters(value: number, unit: LengthUnit): number {
  assertFiniteNumber(value, 'Comprimento');
  return value * LENGTH_TO_MM[unit];
}

/**
 * Converte um valor de tensão (`'Pa' | 'kPa' | 'MPa' | 'GPa'`) para megapascals (`MPa`).
 */
export function toMPa(value: number, unit: StressUnit): number {
  assertFiniteNumber(value, 'Tensão');
  return value * STRESS_TO_MPA[unit];
}

/**
 * Converte um valor de deformação (`'mm/mm' | '%'`) para razão adimensional (`mm/mm`).
 */
export function toStrainRatio(value: number, unit: StrainUnit): number {
  assertFiniteNumber(value, 'Deformação');
  return value * STRAIN_TO_RATIO[unit];
}

/**
 * Converte um valor de área (`'mm2' | 'cm2' | 'm2'`) para milímetros quadrados (`mm²`).
 */
export function toSquareMillimeters(value: number, unit: AreaUnit): number {
  assertFiniteNumber(value, 'Área');
  return value * AREA_TO_MM2[unit];
}

/**
 * Calcula e valida a área da seção transversal inicial ($A_0$) em `mm²`.
 */
export function computeCrossSectionAreaMm2(
  geometry: CrossSectionGeometry,
): number {
  switch (geometry.type) {
    case 'rectangular': {
      validatePositiveFinite(geometry.width, 'Largura da seção transversal');
      validatePositiveFinite(geometry.thickness, 'Espessura da seção transversal');
      const widthMm = toMillimeters(geometry.width, geometry.unit);
      const thicknessMm = toMillimeters(geometry.thickness, geometry.unit);
      return widthMm * thicknessMm;
    }
    case 'circular': {
      validatePositiveFinite(geometry.diameter, 'Diâmetro da seção transversal');
      const diameterMm = toMillimeters(geometry.diameter, geometry.unit);
      return (Math.PI * diameterMm * diameterMm) / 4;
    }
    case 'direct': {
      validatePositiveFinite(geometry.area, 'Área da seção transversal');
      return toSquareMillimeters(geometry.area, geometry.unit);
    }
  }
}

/**
 * Valida o comprimento útil inicial ($L_0$) e o converte para milímetros (`mm`).
 */
export function validateGaugeLengthMm(
  gaugeLength: number,
  unit: LengthUnit,
): number {
  validatePositiveFinite(gaugeLength, 'Comprimento útil inicial (L0)');
  return toMillimeters(gaugeLength, unit);
}
