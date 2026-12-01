import type { ParsedColumn, ParsedTable } from '../../core/types/index.ts';
import type { ForceUnit, LengthUnit, StrainUnit, StressUnit } from '../../core/units/index.ts';
import type { TensileInputMode } from '../../modules/tensile/index.ts';

export interface GuessedTensileMapping {
  inputMode: TensileInputMode;
  xColIndex: number;
  yColIndex: number;
  xUnit: LengthUnit | StrainUnit;
  yUnit: ForceUnit | StressUnit;
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function detectStressUnit(unit?: string): StressUnit | null {
  if (!unit) return null;
  const u = unit.trim().toLowerCase();
  if (u === 'gpa') return 'GPa';
  if (u === 'mpa') return 'MPa';
  if (u === 'kpa') return 'kPa';
  if (u === 'pa') return 'Pa';
  return null;
}

function detectForceUnit(unit?: string): ForceUnit | null {
  if (!unit) return null;
  const u = unit.trim().toLowerCase();
  if (u === 'kn') return 'kN';
  if (u === 'kgf') return 'kgf';
  if (u === 'n') return 'N';
  return null;
}

function detectStrainUnit(unit?: string): StrainUnit | null {
  if (!unit) return null;
  const u = unit.trim().toLowerCase();
  if (u === '%' || u === 'pct') return '%';
  if (u === 'mm/mm' || u === 'm/m') return 'mm/mm';
  return null;
}

function detectLengthUnit(unit?: string): LengthUnit | null {
  if (!unit) return null;
  const u = unit.trim().toLowerCase();
  if (u === 'mm') return 'mm';
  if (u === 'cm') return 'cm';
  if (u === 'm') return 'm';
  return null;
}

function scoreStressColumn(col: ParsedColumn): number {
  const name = normalizeText(col.name);
  let score = 0;
  if (name.includes('tens') || name.includes('stress') || name.includes('sigma')) {
    score += 10;
  }
  if (detectStressUnit(col.unit) !== null) {
    score += 8;
  }
  return score;
}

function scoreForceColumn(col: ParsedColumn): number {
  const name = normalizeText(col.name);
  let score = 0;
  if (name.includes('forc') || name.includes('load') || name.includes('carga')) {
    score += 10;
  }
  if (detectForceUnit(col.unit) !== null) {
    score += 8;
  }
  return score;
}

function scoreStrainColumn(col: ParsedColumn): number {
  const name = normalizeText(col.name);
  let score = 0;
  if (name.includes('deform') || name.includes('strain') || name.includes('eps')) {
    score += 10;
  }
  if (detectStrainUnit(col.unit) !== null) {
    score += 8;
  }
  return score;
}

function scoreDisplacementColumn(col: ParsedColumn): number {
  const name = normalizeText(col.name);
  let score = 0;
  if (
    name.includes('desloc') ||
    name.includes('extens') ||
    name.includes('along') ||
    name.includes('disp') ||
    name.includes('pos')
  ) {
    score += 10;
  }
  if (detectLengthUnit(col.unit) !== null) {
    score += 8;
  }
  return score;
}

function isTimeColumn(col: ParsedColumn): boolean {
  const name = normalizeText(col.name);
  const unit = col.unit?.trim().toLowerCase();
  return name.includes('temp') || name.includes('time') || unit === 's' || unit === 'ms';
}

function pickBestIndex(
  columns: readonly ParsedColumn[],
  scorer: (col: ParsedColumn) => number,
): { index: number; score: number } {
  let bestIndex = -1;
  let bestScore = 0;
  for (const col of columns) {
    const s = scorer(col);
    if (s > bestScore) {
      bestScore = s;
      bestIndex = col.index;
    }
  }
  return { index: bestIndex, score: bestScore };
}

/**
 * Infere automaticamente o modo de entrada, colunas X/Y e unidades a partir
 * dos cabeçalhos e unidades extraídos em `ParsedTable`.
 */
export function guessTensileMapping(table: ParsedTable): GuessedTensileMapping {
  const cols = table.columns;
  if (cols.length === 0) {
    return {
      inputMode: 'stress-strain',
      xColIndex: 0,
      yColIndex: 0,
      xUnit: 'mm/mm',
      yUnit: 'MPa',
    };
  }

  const stressBest = pickBestIndex(cols, scoreStressColumn);
  const forceBest = pickBestIndex(cols, scoreForceColumn);
  const strainBest = pickBestIndex(cols, scoreStrainColumn);
  const dispBest = pickBestIndex(cols, scoreDisplacementColumn);

  const isStressStrain =
    stressBest.score > 0 &&
    (stressBest.score >= forceBest.score || strainBest.score > dispBest.score);

  if (isStressStrain) {
    const yColIndex = stressBest.index >= 0 ? stressBest.index : Math.min(1, cols.length - 1);
    const xColIndex =
      strainBest.index >= 0 && strainBest.index !== yColIndex
        ? strainBest.index
        : cols.find((c) => c.index !== yColIndex && !isTimeColumn(c))?.index ?? 0;

    return {
      inputMode: 'stress-strain',
      xColIndex,
      yColIndex,
      xUnit: detectStrainUnit(cols[xColIndex]?.unit) ?? 'mm/mm',
      yUnit: detectStressUnit(cols[yColIndex]?.unit) ?? 'MPa',
    };
  }

  if (forceBest.score > 0 || dispBest.score > 0) {
    const yColIndex =
      forceBest.index >= 0
        ? forceBest.index
        : cols.find((c) => !isTimeColumn(c) && c.index !== dispBest.index)?.index ??
          Math.min(1, cols.length - 1);
    const xColIndex =
      dispBest.index >= 0 && dispBest.index !== yColIndex
        ? dispBest.index
        : cols.find((c) => c.index !== yColIndex && !isTimeColumn(c))?.index ?? 0;

    return {
      inputMode: 'force-displacement',
      xColIndex,
      yColIndex,
      xUnit: detectLengthUnit(cols[xColIndex]?.unit) ?? 'mm',
      yUnit: detectForceUnit(cols[yColIndex]?.unit) ?? 'N',
    };
  }

  // Fallback para arquivos sem cabeçalho ou nomes genéricos
  const xFallback = cols.find((c) => !isTimeColumn(c))?.index ?? 0;
  const yFallback =
    cols.find((c) => c.index !== xFallback && !isTimeColumn(c))?.index ??
    Math.min(1, cols.length - 1);

  return {
    inputMode: 'stress-strain',
    xColIndex: xFallback,
    yColIndex: yFallback,
    xUnit: 'mm/mm',
    yUnit: 'MPa',
  };
}
