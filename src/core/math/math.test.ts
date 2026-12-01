import { describe, expect, it } from 'vitest';
import {
  computeDescriptiveStats,
  findLineCurveIntersection,
  linearRegression,
  savitzkyGolay,
  trapezoidalIntegral,
} from './index.ts';

describe('core/math — linearRegression', () => {
  it('ajusta exatamente uma reta sem ruído dentro do intervalo especificado', () => {
    const x = [0, 1, 2, 3, 4, 5, 6];
    const y = [10, 15, 20, 25, 30, 100, 200]; // linear até x=4 (y = 5x + 10)

    const fit = linearRegression(x, y, [1, 4]);
    expect(fit.slope).toBeCloseTo(5, 12);
    expect(fit.intercept).toBeCloseTo(10, 12);
    expect(fit.slopeStandardError).toBeCloseTo(0, 12);
    expect(fit.r2).toBeCloseTo(1, 12);
    expect(fit.rmse).toBeCloseTo(0, 12);
    expect(fit.range).toEqual([1, 4]);
    expect(fit.pointCount).toBe(4);
    expect(fit.residuals.every((r) => Math.abs(r.residual) < 1e-12)).toBe(true);
  });

  it('calcula métricas estatísticas consistentes com resíduos e erro padrão da inclinação', () => {
    const x = [1, 2, 3, 4, 5];
    const y = [2.1, 3.9, 6.2, 7.8, 10.1];

    const fit = linearRegression(x, y);
    // y_mean = 6.02, x_mean = 3; sxx = 10, sxy = 19.9 => slope = 1.99, intercept = 0.05
    expect(fit.slope).toBeCloseTo(1.99, 10);
    expect(fit.intercept).toBeCloseTo(0.05, 10);

    const ssRes = fit.residuals.reduce((acc, pt) => acc + pt.residual ** 2, 0);
    expect(fit.rmse).toBeCloseTo(Math.sqrt(ssRes / 5), 12);
    expect(fit.slopeStandardError).toBeCloseTo(Math.sqrt(ssRes / 3 / 10), 12);
    expect(fit.r2).toBeGreaterThan(0.99);
  });

  it('rejeita menos de 3 pontos válidos ou vetores incompatíveis', () => {
    expect(() => linearRegression([1, 2], [3, 4])).toThrow(/pelo menos 3 pontos/);
    expect(() => linearRegression([1, 2, 3], [1, 2])).toThrow(/mesmo comprimento/);
    expect(() => linearRegression([2, 2, 2], [1, 2, 3])).toThrow(/Variância nula/);
  });
});

describe('core/math — savitzkyGolay', () => {
  it('preserva exatamente polinômios de grau <= polyOrder inclusive nas bordas', () => {
    const x = Array.from({ length: 25 }, (_, i) => i * 0.1 - 1.2);
    // Polinômio cúbico exato: p(x) = 2x^3 - 3.5x^2 + 1.2x - 4
    const y = x.map((v) => 2 * v ** 3 - 3.5 * v ** 2 + 1.2 * v - 4);

    const smoothed = savitzkyGolay(y, 9, 3);
    expect(smoothed).toHaveLength(y.length);

    let maxAbsError = 0;
    for (let i = 0; i < y.length; i += 1) {
      maxAbsError = Math.max(maxAbsError, Math.abs(smoothed[i] - y[i]));
    }
    expect(maxAbsError).toBeLessThan(1e-10);
  });

  it('reduz RMSE de sinal ruidoso determinístico sem enviesar a inclinação linear', () => {
    const x = Array.from({ length: 41 }, (_, i) => i * 0.0001);
    const clean = x.map((v) => 200_000 * v);
    const noise = x.map((_, i) => (i % 2 === 0 ? 1 : -1) * 3.5);
    const noisy = clean.map((v, i) => v + noise[i]);

    const smoothed = savitzkyGolay(noisy, 11, 2);

    const rmseBefore = Math.sqrt(
      noisy.reduce((acc, v, i) => acc + (v - clean[i]) ** 2, 0) / x.length,
    );
    const rmseAfter = Math.sqrt(
      smoothed.reduce((acc, v, i) => acc + (v - clean[i]) ** 2, 0) / x.length,
    );

    expect(rmseAfter).toBeLessThan(rmseBefore * 0.45);
    const fitSmoothed = linearRegression(x, smoothed);
    expect(Math.abs(fitSmoothed.slope - 200_000) / 200_000).toBeLessThan(1e-3);
  });

  it('valida parâmetros inválidos de janela e ordem polinomial', () => {
    const y = [1, 2, 3, 4, 5];
    expect(() => savitzkyGolay(y, 4, 2)).toThrow(/ímpar/);
    expect(() => savitzkyGolay(y, 1, 1)).toThrow(/maior ou igual a 3/);
    expect(() => savitzkyGolay(y, 5, 5)).toThrow(/estritamente menor/);
    expect(() => savitzkyGolay(y, 7, 2)).toThrow(/não pode exceder/);
  });
});

describe('core/math — trapezoidalIntegral e findLineCurveIntersection', () => {
  it('integra exatamente funções lineares por partes e encontra cruzamento interpolado', () => {
    const x = [0, 1, 3, 4];
    const y = [0, 2, 2, 0];
    // Área: triângulo 1 (1) + retângulo (4) + triângulo 2 (1) = 6
    expect(trapezoidalIntegral(x, y)).toBeCloseTo(6, 12);

    // Cruzamento entre curva poligonal e reta y = 0.5x + 0.5
    const hit = findLineCurveIntersection(x, y, 0.5, 0.5, 1.5);
    expect(hit).not.toBeNull();
    // No segmento [1, 3] (y=2), 2 = 0.5x + 0.5 => x = 3; no segmento [3, 4] y cai de 2 a 0
    expect(hit?.x).toBeCloseTo(3, 12);
    expect(hit?.y).toBeCloseTo(2, 12);

    const noHit = findLineCurveIntersection(x, y, 10, 50);
    expect(noHit).toBeNull();
  });
});

describe('core/math — computeDescriptiveStats', () => {
  it('calcula média exata, desvio-padrão amostral (n-1), CV%, mín e máx ignorando null e NaN', () => {
    const stats = computeDescriptiveStats([
      10,
      null,
      12,
      undefined,
      Number.NaN,
      14,
      16,
      Number.POSITIVE_INFINITY,
    ]);
    // Valores válidos: [10, 12, 14, 16] => mean = 13, s^2 = (9 + 1 + 1 + 9)/3 = 20/3
    const expectedSd = Math.sqrt(20 / 3);
    const expectedCv = (expectedSd / 13) * 100;

    expect(stats.count).toBe(4);
    expect(stats.mean).toBeCloseTo(13, 12);
    expect(stats.sampleStdDev).toBeCloseTo(expectedSd, 12);
    expect(stats.cvPercent).toBeCloseTo(expectedCv, 12);
    expect(stats.min).toBe(10);
    expect(stats.max).toBe(16);
  });

  it('retorna sampleStdDev e cvPercent nulos quando n = 1, n = 0 ou média = 0', () => {
    const single = computeDescriptiveStats([205.4, null, Number.NaN]);
    expect(single.count).toBe(1);
    expect(single.mean).toBeCloseTo(205.4, 12);
    expect(single.sampleStdDev).toBeNull();
    expect(single.cvPercent).toBeNull();
    expect(single.min).toBeCloseTo(205.4, 12);
    expect(single.max).toBeCloseTo(205.4, 12);

    const empty = computeDescriptiveStats([null, undefined, Number.NaN]);
    expect(empty).toEqual({
      count: 0,
      mean: null,
      sampleStdDev: null,
      cvPercent: null,
      min: null,
      max: null,
    });

    const zeroMean = computeDescriptiveStats([-5, 5]);
    expect(zeroMean.count).toBe(2);
    expect(zeroMean.mean).toBe(0);
    expect(zeroMean.sampleStdDev).toBeCloseTo(Math.sqrt(50), 12);
    expect(zeroMean.cvPercent).toBeNull();
  });
});
