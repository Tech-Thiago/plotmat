/**
 * Calcula a integral numérica definida $\int y(x)\,dx$ pela regra dos trapézios.
 */
export function trapezoidalIntegral(
  x: readonly number[],
  y: readonly number[],
): number {
  if (x.length !== y.length) {
    throw new Error(
      'Os vetores x e y devem ter o mesmo comprimento para integração numérica.',
    );
  }
  if (x.length < 2) {
    return 0;
  }

  for (let i = 0; i < x.length; i += 1) {
    if (!Number.isFinite(x[i]) || !Number.isFinite(y[i])) {
      throw new Error(
        `Os vetores contêm valores não finitos na posição ${i} para integração.`,
      );
    }
  }

  let area = 0;
  for (let i = 0; i < x.length - 1; i += 1) {
    const dx = x[i + 1] - x[i];
    area += 0.5 * (y[i] + y[i + 1]) * dx;
  }
  return area;
}
