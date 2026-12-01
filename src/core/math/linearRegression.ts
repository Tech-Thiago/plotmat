import type { LinearFitResult, ResidualPoint } from '../types/index.ts';

/**
 * Executa regressão linear por mínimos quadrados ordinários ($y = ax + b$)
 * no intervalo opcional `[xMin, xMax]`.
 */
export function linearRegression(
  x: readonly number[],
  y: readonly number[],
  range?: [number, number],
): LinearFitResult {
  if (x.length !== y.length) {
    throw new Error(
      'Os vetores x e y devem ter o mesmo comprimento para regressão linear.',
    );
  }

  let rMin = -Infinity;
  let rMax = Infinity;
  if (range !== undefined) {
    if (!Number.isFinite(range[0]) || !Number.isFinite(range[1])) {
      throw new Error('O intervalo da regressão linear deve conter limites finitos.');
    }
    rMin = Math.min(range[0], range[1]);
    rMax = Math.max(range[0], range[1]);
  }

  const xs: number[] = [];
  const ys: number[] = [];
  let actualMin = Infinity;
  let actualMax = -Infinity;

  for (let i = 0; i < x.length; i += 1) {
    const xi = x[i];
    const yi = y[i];
    if (!Number.isFinite(xi) || !Number.isFinite(yi)) {
      continue;
    }
    if (xi < rMin || xi > rMax) {
      continue;
    }
    xs.push(xi);
    ys.push(yi);
    if (xi < actualMin) actualMin = xi;
    if (xi > actualMax) actualMax = xi;
  }

  const n = xs.length;
  if (n < 3) {
    throw new Error(
      `São necessários pelo menos 3 pontos válidos no intervalo para regressão linear (encontrados: ${n}).`,
    );
  }

  let sumX = 0;
  let sumY = 0;
  for (let i = 0; i < n; i += 1) {
    sumX += xs[i];
    sumY += ys[i];
  }
  const meanX = sumX / n;
  const meanY = sumY / n;

  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (let i = 0; i < n; i += 1) {
    const dx = xs[i] - meanX;
    const dy = ys[i] - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }

  if (sxx === 0) {
    throw new Error(
      'Variância nula em x no intervalo selecionado; não é possível ajustar uma reta.',
    );
  }

  const slope = sxy / sxx;
  const intercept = meanY - slope * meanX;

  const residuals: ResidualPoint[] = [];
  let ssRes = 0;
  for (let i = 0; i < n; i += 1) {
    const yPredicted = slope * xs[i] + intercept;
    const residual = ys[i] - yPredicted;
    ssRes += residual * residual;
    residuals.push({
      x: xs[i],
      yObserved: ys[i],
      yPredicted,
      residual,
    });
  }

  const rmse = Math.sqrt(ssRes / n);
  const residualVariance = ssRes / (n - 2);
  const slopeStandardError = Math.sqrt(residualVariance / sxx);
  const r2 =
    syy === 0 ? (ssRes === 0 ? 1 : 0) : Math.min(1, 1 - ssRes / syy);

  return {
    slope,
    intercept,
    slopeStandardError,
    r2,
    rmse,
    residuals,
    range: [actualMin, actualMax],
    pointCount: n,
  };
}
