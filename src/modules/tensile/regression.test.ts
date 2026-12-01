import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { parseTabularData } from '../../core/parser/index.ts';
import { computeTensile, defaultTensileParams } from './index.ts';

function loadFixture(fileName: string) {
  const filePath = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../../../tests/fixtures',
    fileName,
  );
  const bytes = readFileSync(filePath);
  return parseTabularData(bytes, { fileName });
}

const STANDARD_SPECIMEN = {
  gaugeLength: 50,
  gaugeLengthUnit: 'mm' as const,
  geometry: {
    type: 'direct' as const,
    area: 37.5,
    unit: 'mm2' as const,
  },
};

describe('modules/tensile — testes de regressão ponta a ponta com fixtures CSV', () => {
  it('aco_ficticio_cp01.csv (54 pontos): reproduz E, R², escoamento, UTS e ruptura', () => {
    const table = loadFixture('aco_ficticio_cp01.csv');
    expect(table.rowCount).toBe(54);

    const result = computeTensile(
      {
        inputMode: 'force-displacement',
        rawX: table.columns[0].values,
        rawY: table.columns[1].values,
        xUnit: 'mm',
        yUnit: 'kN',
        specimen: STANDARD_SPECIMEN,
        sampleName: 'Aço Fictício CP01',
      },
      {
        ...defaultTensileParams,
        yieldOffset: 0.002,
      },
    );

    expect(Math.abs(result.youngsModulusGPa - 200.0)).toBeLessThanOrEqual(0.2);
    expect(result.elasticFit.r2).toBeGreaterThanOrEqual(0.9999);
    expect(result.yieldStrengthMPa).not.toBeNull();
    expect(Math.abs(result.yieldStrengthMPa! - 282.18)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(result.utsMPa - 492.63)).toBeLessThanOrEqual(0.05);
    expect(result.fractureStressMPa).toBeCloseTo(380.0, 2);
    expect(result.fractureStrain).toBeCloseTo(0.2, 4);
  });

  it('aco_bilinear_cp01.csv (78 pontos): reproduz curva bilinear analítica', () => {
    const table = loadFixture('aco_bilinear_cp01.csv');
    expect(table.rowCount).toBe(78);

    const result = computeTensile(
      {
        inputMode: 'force-displacement',
        rawX: table.columns[0].values,
        rawY: table.columns[1].values,
        xUnit: 'mm',
        yUnit: 'kN',
        specimen: STANDARD_SPECIMEN,
        sampleName: 'Aço Bilinear CP01',
      },
      {
        ...defaultTensileParams,
        yieldOffset: 0.002,
      },
    );

    expect(Math.abs(result.youngsModulusGPa - 210.0)).toBeLessThanOrEqual(0.1);
    expect(result.elasticFit.r2).toBeGreaterThanOrEqual(0.9999);
    expect(result.yieldStrengthMPa).not.toBeNull();
    expect(Math.abs(result.yieldStrengthMPa! - 423.0216)).toBeLessThanOrEqual(
      0.05,
    );
    expect(result.yieldStrain).not.toBeNull();
    expect(Math.abs(result.yieldStrain! - 0.004014)).toBeLessThanOrEqual(
      0.00002,
    );
    expect(Math.abs(result.utsMPa - 597.0)).toBeLessThanOrEqual(0.05);
    expect(result.fractureStressMPa).toBeCloseTo(557.0, 2);
    expect(result.fractureStrain).toBeCloseTo(0.16, 4);
  });

  it('aco_bilinear_ruido_cp01.csv (118 pontos): emite aviso SG para janela 11 e melhora E com janela 5', () => {
    const table = loadFixture('aco_bilinear_ruido_cp01.csv');
    expect(table.rowCount).toBe(118);

    const baseInput = {
      inputMode: 'force-displacement' as const,
      rawX: table.columns[0].values,
      rawY: table.columns[1].values,
      xUnit: 'mm' as const,
      yUnit: 'kN' as const,
      specimen: STANDARD_SPECIMEN,
      sampleName: 'Aço Bilinear Ruído CP01',
    };

    const resultW11 = computeTensile(baseInput, {
      ...defaultTensileParams,
      yieldOffset: 0.002,
      smoothing: {
        enabled: true,
        windowSize: 11,
        polyOrder: 2,
      },
    });

    expect(
      resultW11.warnings.some(
        (w) =>
          w.level === 'warning' &&
          w.code === 'SG_WINDOW_TOO_WIDE_FOR_ELASTIC_RANGE',
      ),
    ).toBe(true);

    const resultW5 = computeTensile(baseInput, {
      ...defaultTensileParams,
      yieldOffset: 0.002,
      smoothing: {
        enabled: true,
        windowSize: 5,
        polyOrder: 2,
      },
    });

    const errW5 = Math.abs(resultW5.youngsModulusGPa - 210.0);
    const errW11 = Math.abs(resultW11.youngsModulusGPa - 210.0);

    expect(errW5).toBeLessThanOrEqual(210.0 * 0.03);
    expect(errW5).toBeLessThan(errW11);
  });
});
