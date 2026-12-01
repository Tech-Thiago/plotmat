/**
 * Ponto de interseção interpolado entre uma reta e uma curva discreta.
 */
export interface LineCurveIntersection {
  /** Coordenada X da interseção. */
  x: number;
  /** Coordenada Y da interseção. */
  y: number;
  /** Índice do segmento `[segmentIndex, segmentIndex + 1]` onde ocorreu o cruzamento. */
  segmentIndex: number;
}

/**
 * Localiza o primeiro cruzamento (com `x >= minX`, quando fornecido) entre a
 * curva poligonal `(x, y)` e a reta `y = slope * x + intercept`, com interpolação
 * linear exata no segmento em que ocorre a mudança de sinal de `yCurve - yLine`.
 */
export function findLineCurveIntersection(
  x: readonly number[],
  y: readonly number[],
  slope: number,
  intercept: number,
  minX?: number,
): LineCurveIntersection | null {
  if (x.length !== y.length) {
    throw new Error(
      'Os vetores x e y devem ter o mesmo comprimento para busca de interseção.',
    );
  }
  if (!Number.isFinite(slope) || !Number.isFinite(intercept)) {
    throw new Error('Inclinação e intercepto da reta devem ser finitos.');
  }
  if (x.length < 2) {
    return null;
  }

  const lowerBound = minX ?? -Infinity;
  const lineY = (xv: number) => slope * xv + intercept;

  for (let i = 0; i < x.length - 1; i += 1) {
    const x0 = x[i];
    const y0 = y[i];
    const x1 = x[i + 1];
    const y1 = y[i + 1];

    if (
      !Number.isFinite(x0) ||
      !Number.isFinite(y0) ||
      !Number.isFinite(x1) ||
      !Number.isFinite(y1)
    ) {
      continue;
    }

    if (Math.max(x0, x1) < lowerBound) {
      continue;
    }

    const d0 = y0 - lineY(x0);
    const d1 = y1 - lineY(x1);

    if (d0 === 0 && x0 >= lowerBound) {
      return { x: x0, y: y0, segmentIndex: i };
    }

    if ((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0) || d1 === 0) {
      const denom = d0 - d1;
      if (denom === 0) {
        continue;
      }
      const t = d0 / denom;
      const xi = x0 + t * (x1 - x0);
      const yi = y0 + t * (y1 - y0);
      if (xi >= lowerBound) {
        return { x: xi, y: yi, segmentIndex: i };
      }
    }
  }

  return null;
}
