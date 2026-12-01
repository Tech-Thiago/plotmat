/**
 * Opções para normalização canônica de séries XY experimentais.
 */
export interface NormalizeXYOptions {
  /** Ordenar pares por eixo X crescente (ex.: true para UV-Vis/DRX/FTIR; false para tração). */
  sortAscending?: boolean;
  /** Estratégia para lidar com valores de X duplicados. */
  deduplicateX?: 'none' | 'average' | 'first';
}

/**
 * Resultado da normalização canônica de uma série XY numérica.
 */
export interface NormalizedXYSeries {
  x: number[];
  y: number[];
  droppedCount: number;
  wasReversed: boolean;
  wasSorted: boolean;
  duplicateXCount: number;
}

interface XYPair {
  x: number;
  y: number;
}

/**
 * Normaliza um par de vetores numéricos `(rawX, rawY)`:
 * - Remove pares com valores não finitos (`NaN`, `Infinity`).
 * - Detecta se o eixo X original estava predominantemente decrescente (`wasReversed`).
 * - Opcionalmente ordena por X crescente (`sortAscending`) e deduplica valores idênticos de X.
 */
export function normalizeXYSeries(
  rawX: readonly number[],
  rawY: readonly number[],
  options?: NormalizeXYOptions,
): NormalizedXYSeries {
  const minLength = Math.min(rawX.length, rawY.length);
  const lengthMismatchDropped = Math.abs(rawX.length - rawY.length);
  let droppedCount = lengthMismatchDropped;

  const pairs: XYPair[] = [];
  for (let i = 0; i < minLength; i += 1) {
    const x = rawX[i];
    const y = rawY[i];
    if (Number.isFinite(x) && Number.isFinite(y)) {
      pairs.push({ x, y });
    } else {
      droppedCount += 1;
    }
  }

  let ascSteps = 0;
  let descSteps = 0;
  for (let i = 1; i < pairs.length; i += 1) {
    const dx = pairs[i].x - pairs[i - 1].x;
    if (dx > 0) {
      ascSteps += 1;
    } else if (dx < 0) {
      descSteps += 1;
    }
  }
  const wasReversed = descSteps > 0 && descSteps > ascSteps;

  let wasSorted = false;
  if (options?.sortAscending) {
    let needsSort = false;
    for (let i = 1; i < pairs.length; i += 1) {
      if (pairs[i].x < pairs[i - 1].x) {
        needsSort = true;
        break;
      }
    }
    if (needsSort) {
      pairs.sort((a, b) => a.x - b.x);
      wasSorted = true;
    }
  }

  const dedupeMode = options?.deduplicateX ?? 'none';
  const outX: number[] = [];
  const outY: number[] = [];
  let duplicateXCount = 0;

  if (dedupeMode === 'none') {
    const seen = new Set<number>();
    for (const pair of pairs) {
      outX.push(pair.x);
      outY.push(pair.y);
      seen.add(pair.x);
    }
    duplicateXCount = pairs.length - seen.size;
  } else if (dedupeMode === 'first') {
    const seen = new Set<number>();
    for (const pair of pairs) {
      if (seen.has(pair.x)) {
        duplicateXCount += 1;
        continue;
      }
      seen.add(pair.x);
      outX.push(pair.x);
      outY.push(pair.y);
    }
  } else {
    const grouped = new Map<number, { sumY: number; count: number }>();
    for (const pair of pairs) {
      const existing = grouped.get(pair.x);
      if (existing) {
        existing.sumY += pair.y;
        existing.count += 1;
      } else {
        grouped.set(pair.x, { sumY: pair.y, count: 1 });
      }
    }
    for (const [xVal, agg] of grouped.entries()) {
      outX.push(xVal);
      outY.push(agg.sumY / agg.count);
      duplicateXCount += agg.count - 1;
    }
  }

  return {
    x: outX,
    y: outY,
    droppedCount,
    wasReversed,
    wasSorted,
    duplicateXCount,
  };
}
