/**
 * Estatísticas descritivas amostrais reutilizáveis para conjuntos de réplicas
 * e séries experimentais em Engenharia de Materiais.
 */
export interface DescriptiveStats {
  /** Quantidade de valores numéricos finitos válidos considerados. */
  count: number;
  /** Média aritmética amostral ($\bar{x}$), ou `null` se `count === 0`. */
  mean: number | null;
  /** Desvio-padrão amostral com divisor $n - 1$, ou `null` quando `count < 2`. */
  sampleStdDev: number | null;
  /** Coeficiente de variação percentual `((s / |mean|) * 100)`, ou `null` quando `count < 2` ou `mean === 0`. */
  cvPercent: number | null;
  /** Valor mínimo observado, ou `null` se `count === 0`. */
  min: number | null;
  /** Valor máximo observado, ou `null` se `count === 0`. */
  max: number | null;
}

/**
 * Calcula estatística descritiva amostral (média, desvio-padrão amostral com $n - 1$,
 * CV%, mínimo e máximo), ignorando valores `null`, `undefined`, `NaN` e infinitos.
 */
export function computeDescriptiveStats(
  values: readonly (number | null | undefined)[],
): DescriptiveStats {
  const valid: number[] = [];
  for (let i = 0; i < values.length; i += 1) {
    const v = values[i];
    if (typeof v === 'number' && Number.isFinite(v)) {
      valid.push(v);
    }
  }

  const count = valid.length;
  if (count === 0) {
    return {
      count: 0,
      mean: null,
      sampleStdDev: null,
      cvPercent: null,
      min: null,
      max: null,
    };
  }

  let sum = 0;
  let min = valid[0];
  let max = valid[0];
  for (let i = 0; i < count; i += 1) {
    const v = valid[i];
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }

  const mean = sum / count;

  if (count < 2) {
    return {
      count,
      mean,
      sampleStdDev: null,
      cvPercent: null,
      min,
      max,
    };
  }

  let sumSq = 0;
  for (let i = 0; i < count; i += 1) {
    const diff = valid[i] - mean;
    sumSq += diff * diff;
  }

  const sampleStdDev = Math.sqrt(sumSq / (count - 1));
  const cvPercent = mean === 0 ? null : (sampleStdDev / Math.abs(mean)) * 100;

  return {
    count,
    mean,
    sampleStdDev,
    cvPercent,
    min,
    max,
  };
}
