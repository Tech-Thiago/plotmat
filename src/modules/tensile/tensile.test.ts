import { describe, expect, it } from 'vitest';
import {
  computeCrossSectionAreaMm2,
  STANDARD_GRAVITY,
  toMPa,
  toNewtons,
} from '../../core/units/index.ts';
import { computeTensile, defaultTensileParams } from './index.ts';

describe('core/units — conversões e geometria de corpos de prova', () => {
  it('converte força, comprimento, tensão, deformação e calcula áreas retangular, circular e direta', () => {
    expect(toNewtons(2.5, 'kN')).toBe(2500);
    expect(toNewtons(10, 'kgf')).toBeCloseTo(10 * STANDARD_GRAVITY, 10);
    expect(toMPa(200, 'GPa')).toBe(200_000);

    expect(
      computeCrossSectionAreaMm2({
        type: 'rectangular',
        width: 1.25,
        thickness: 0.3,
        unit: 'cm',
      }),
    ).toBeCloseTo(37.5, 10);

    expect(
      computeCrossSectionAreaMm2({
        type: 'circular',
        diameter: 10,
        unit: 'mm',
      }),
    ).toBeCloseTo(Math.PI * 25, 10);

    expect(
      computeCrossSectionAreaMm2({
        type: 'direct',
        area: 0.5,
        unit: 'cm2',
      }),
    ).toBeCloseTo(50, 10);
  });

  it('rejeita dimensões ou áreas não positivas com mensagens em português', () => {
    expect(() =>
      computeCrossSectionAreaMm2({
        type: 'rectangular',
        width: 0,
        thickness: 3,
        unit: 'mm',
      }),
    ).toThrow(/maior que zero/);

    expect(() =>
      computeCrossSectionAreaMm2({
        type: 'circular',
        diameter: -5,
        unit: 'mm',
      }),
    ).toThrow(/maior que zero/);

    expect(() =>
      computeTensile(
        {
          inputMode: 'force-displacement',
          rawX: [0, 0.1, 0.2],
          rawY: [0, 1, 2],
          xUnit: 'mm',
          yUnit: 'kN',
          specimen: {
            gaugeLength: 0,
            gaugeLengthUnit: 'mm',
            geometry: { type: 'direct', area: 25, unit: 'mm2' },
          },
        },
        defaultTensileParams,
      ),
    ).toThrow(/Comprimento útil inicial/);
  });
});

describe('modules/tensile — validação numérica científica', () => {
  it('recupera solução analítica exata em curva sintética elasto-plástica bilinear (erro < 1e-6)', () => {
    const E = 200_000; // 200 GPa em MPa
    const sigmaP = 400; // MPa
    const epsP = sigmaP / E; // 0.002
    const Et = 5_000; // 5 GPa em MPa
    const epsF = 0.05;

    const strains: number[] = [];
    for (let i = 0; i <= 20; i += 1) {
      strains.push(Number((i * 0.0002).toFixed(6))); // 0 .. 0.0040 incluindo 0.0020
    }
    for (let i = 5; i <= 50; i += 1) {
      strains.push(Number((i * 0.001).toFixed(6))); // 0.005 .. 0.050
    }
    const stresses = strains.map((eps) =>
      eps <= epsP ? E * eps : sigmaP + Et * (eps - epsP),
    );

    const expectedYield = 16_000 / 39; // ~410.256410256 MPa
    const expectedUts = 640; // MPa
    const expectedToughness = 25.36; // MJ/m³

    const result = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: strains,
        rawY: stresses,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
        sampleName: 'Bilinear Sintético',
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.002],
      },
    );

    expect(Math.abs(result.youngsModulusGPa - 200) / 200).toBeLessThan(1e-6);
    expect(result.yieldStrengthMPa).not.toBeNull();
    expect(
      Math.abs((result.yieldStrengthMPa ?? 0) - expectedYield) / expectedYield,
    ).toBeLessThan(1e-6);
    expect(Math.abs(result.utsMPa - expectedUts) / expectedUts).toBeLessThan(1e-6);
    expect(
      Math.abs(result.toughnessMJm3 - expectedToughness) / expectedToughness,
    ).toBeLessThan(1e-6);
    expect(result.uniformStrain).toBeCloseTo(epsF, 6);
    expect(result.fractureStressMPa).toBeCloseTo(expectedUts, 6);
  });

  it('recupera sigma_y = 350 MPa em curva de Ramberg-Osgood com erro relativo < 0,1%', () => {
    const E = 200_000; // MPa (200 GPa)
    const sigmaY = 350; // MPa
    const n = 10;

    const stresses: number[] = [];
    const strains: number[] = [];
    for (let s = 0; s <= 450; s += 2) {
      stresses.push(s);
      strains.push(s / E + 0.002 * Math.pow(s / sigmaY, n));
    }

    const withAutoRange = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: strains,
        rawY: stresses,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
      },
      defaultTensileParams,
    );

    expect(
      withAutoRange.warnings.some((w) => w.code === 'ELASTIC_RANGE_AUTO_ESTIMATED'),
    ).toBe(true);
    expect(Math.abs(withAutoRange.youngsModulusGPa - 200) / 200).toBeLessThan(
      1e-3,
    );
    expect(withAutoRange.yieldStrengthMPa).not.toBeNull();
    expect(
      Math.abs((withAutoRange.yieldStrengthMPa ?? 0) - sigmaY) / sigmaY,
    ).toBeLessThan(0.001);
  });

  it('retorna yieldStrengthMPa null e warning adequado para material frágil', () => {
    const E = 70_000; // 70 GPa
    const strains = [0, 0.0003, 0.0006, 0.0009, 0.0012, 0.0015];
    const stresses = strains.map((eps) => E * eps);

    const result = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: strains,
        rawY: stresses,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.0015],
      },
    );

    expect(result.youngsModulusGPa).toBeCloseTo(70, 6);
    expect(result.yieldStrengthMPa).toBeNull();
    expect(result.yieldStrain).toBeNull();
    expect(
      result.warnings.some(
        (w) => w.level === 'warning' && w.code === 'YIELD_OFFSET_NOT_FOUND',
      ),
    ).toBe(true);
    expect(result.fractureStressMPa).toBeCloseTo(105, 6);
  });

  it('corrige toe region artificial (ASTM D638), alinha origem e recupera parâmetros', () => {
    const eps0 = 0.0015;
    const E = 100_000; // 100 GPa em MPa
    const Et = 2_000; // 2 GPa em MPa
    const sigmaP = 350; // MPa -> eps_corr_p = 0.0035 -> eps_raw_p = 0.0050
    const epsRawToeEnd = 2 * eps0; // 0.0030 (tensão = 150 MPa < 55% UTS)
    const epsRawYieldP = eps0 + sigmaP / E; // 0.0050
    const epsRawEnd = 0.0215; // eps_corr_end = 0.0200

    const rawStrain: number[] = [];
    for (let i = 0; i <= 50; i += 1) {
      rawStrain.push(Number((i * 0.0001).toFixed(6))); // 0 .. 0.0050
    }
    for (let i = 6; i <= 21; i += 1) {
      rawStrain.push(Number((i * 0.001).toFixed(6))); // 0.0060 .. 0.0210
    }
    rawStrain.push(epsRawEnd);

    const rawStress = rawStrain.map((eps) => {
      if (eps <= epsRawToeEnd) {
        // Parábola C1: sigma(0)=0, sigma(2*eps0)=E*eps0, d_sigma/d_eps(2*eps0)=E
        return (E / (4 * eps0)) * eps * eps;
      }
      if (eps <= epsRawYieldP) {
        return E * (eps - eps0);
      }
      return sigmaP + Et * (eps - epsRawYieldP);
    });

    const result = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: rawStrain,
        rawY: rawStress,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
      },
      {
        ...defaultTensileParams,
        toeCorrection: true,
      },
    );

    expect(result.toeShiftStrain).toBeCloseTo(eps0, 6);
    expect(Math.abs(result.elasticFit.intercept)).toBeLessThan(1e-6);
    expect(result.youngsModulusGPa).toBeCloseTo(100, 4);
    expect(
      result.warnings.some((w) => w.code === 'TOE_CORRECTION_APPLIED'),
    ).toBe(true);

    // Solução analítica pós-correção de toe: 100000*(eps - 0.002) = 350 + 2000*(eps - 0.0035)
    const expectedYield = 100_000 * ((350 - 2_000 * 0.0015) / 98_000);
    expect(result.yieldStrengthMPa).not.toBeNull();
    expect(result.yieldStrengthMPa ?? 0).toBeCloseTo(expectedYield, 4);
    expect(result.utsMPa).toBeCloseTo(350 + Et * (0.02 - 0.0035), 4);
    expect(result.toughnessMJm3).toBeGreaterThan(0);
  });

  it('preserva rawSeries intacta e reduz RMSE no trecho elástico quando Savitzky-Golay está ativo', () => {
    const E = 180_000;
    const rawX = Array.from({ length: 61 }, (_, i) => Number((i * 0.0001).toFixed(6)));
    const rawY = rawX.map((eps, i) => {
      const base = eps <= 0.0025 ? E * eps : 450 + 3000 * (eps - 0.0025);
      const jitter = (i % 2 === 0 ? 1 : -1) * 4.0;
      return base + jitter;
    });

    const withoutSmooth = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX,
        rawY,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.0025],
      },
    );

    const withSmooth = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX,
        rawY,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.0025],
        smoothing: { enabled: true, windowSize: 11, polyOrder: 2 },
      },
    );

    expect(withSmooth.rawSeries.y).toEqual(rawY);
    expect(withSmooth.processedSeries.y).not.toEqual(rawY);
    expect(withSmooth.elasticFit.rmse).toBeLessThan(
      withoutSmooth.elasticFit.rmse * 0.5,
    );
    expect(Math.abs(withSmooth.youngsModulusGPa - 180) / 180).toBeLessThan(5e-3);
  });

  it('converte corretamente entradas em kN + mm com seção retangular e kgf + cm com seção circular', () => {
    // Barra retangular 10 mm x 4 mm => A0 = 40 mm², L0 = 50 mm
    // Força 0..8 kN (0..200 MPa) para deslocamento 0..0.05 mm (0..0.001 mm/mm) => E = 200 GPa
    const rectResult = computeTensile(
      {
        inputMode: 'force-displacement',
        rawX: [0, 0.01, 0.02, 0.03, 0.04, 0.05, 0.25],
        rawY: [0, 1.6, 3.2, 4.8, 6.4, 8.0, 12.0],
        xUnit: 'mm',
        yUnit: 'kN',
        specimen: {
          gaugeLength: 50,
          gaugeLengthUnit: 'mm',
          geometry: { type: 'rectangular', width: 10, thickness: 4, unit: 'mm' },
        },
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.001],
      },
    );

    expect(rectResult.youngsModulusGPa).toBeCloseTo(200, 6);
    expect(rectResult.utsMPa).toBeCloseTo(300, 6);

    // Barra circular diâmetro 1 cm (10 mm) => A0 = 25*pi mm², L0 = 10 cm (100 mm)
    const areaMm2 = Math.PI * 25;
    const expectedStressMpa = (1000 * STANDARD_GRAVITY) / areaMm2;
    const circResult = computeTensile(
      {
        inputMode: 'force-displacement',
        rawX: [0, 0.01, 0.02, 0.03], // cm -> 0, 0.001, 0.002, 0.003 mm/mm
        rawY: [0, 500, 1000, 1500], // kgf
        xUnit: 'cm',
        yUnit: 'kgf',
        specimen: {
          gaugeLength: 10,
          gaugeLengthUnit: 'cm',
          geometry: { type: 'circular', diameter: 1, unit: 'cm' },
        },
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.003],
      },
    );

    expect(circResult.processedSeries.y[2]).toBeCloseTo(expectedStressMpa, 6);
    expect(circResult.youngsModulusMPa).toBeCloseTo(
      (500 * STANDARD_GRAVITY) / areaMm2 / 0.001,
      4,
    );
  });
});

describe('modules/tensile — Bloco 2 (Física Avançada)', () => {
  it('recupera exatamente K = 800 MPa e n = 0,22 de Hollomon (erro relativo < 1e-5, R² > 0,999999)', () => {
    const E = 200_000; // MPa (200 GPa)
    const sigmaElasticLimit = 250; // MPa
    const epsElasticLimit = sigmaElasticLimit / E; // 0.00125
    const K = 800; // MPa
    const n = 0.22;
    const trueUniformTarget = 0.22;

    const strains: number[] = [];
    const stresses: number[] = [];

    // Trecho elástico: 0 .. 0.00125 mm/mm
    for (let i = 0; i <= 10; i += 1) {
      const eps = (i / 10) * epsElasticLimit;
      strains.push(eps);
      stresses.push(E * eps);
    }

    // Trecho plástico uniforme seguindo exatamente sigma_t = K * eps_p^n (ASTM E646, eps_t = eps_p + sigma_t / E)
    const plasticPoints = 80;
    const epsVStart = 0.0055;
    const epsPStart = Math.max(0.003, epsVStart - K * Math.pow(epsVStart, n) / E);
    const epsPEnd = trueUniformTarget - (K * Math.pow(trueUniformTarget, n)) / E;
    for (let i = 0; i < plasticPoints; i += 1) {
      const epsP =
        epsPStart + (i / (plasticPoints - 1)) * (epsPEnd - epsPStart);
      const sigmaV = K * Math.pow(epsP, n);
      const epsV = epsP + sigmaV / E;
      const epsEng = Math.exp(epsV) - 1;
      const sigmaEng = sigmaV / (1 + epsEng);
      strains.push(epsEng);
      stresses.push(sigmaEng);
    }

    const result = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: strains,
        rawY: stresses,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
        sampleName: 'Hollomon Sintético',
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, epsElasticLimit],
      },
    );

    expect(result.hollomonFit).not.toBeNull();
    const fit = result.hollomonFit!;
    expect(fit.strainBasis).toBe('plastic');
    expect(Math.abs(fit.kMPa - K) / K).toBeLessThan(1e-5);
    expect(Math.abs(fit.n - n) / n).toBeLessThan(1e-5);
    expect(fit.r2).toBeGreaterThan(0.999999);
    expect(fit.pointCount).toBe(plasticPoints);
    expect(fit.predictedTrueCurve.x.length).toBeGreaterThanOrEqual(50);
    expect(result.trueUniformStrain).toBeCloseTo(trueUniformTarget, 3);
  });

  it('valida Módulo de Resiliência (U_r) contra sigma_0.2² / (2E) no caso bilinear (erro relativo < 1e-6)', () => {
    const E = 200_000; // MPa
    const sigmaP = 400; // MPa
    const epsP = sigmaP / E; // 0.002
    const Et = 5_000; // MPa

    const strains: number[] = [];
    for (let i = 0; i <= 20; i += 1) {
      strains.push(Number((i * 0.0002).toFixed(6)));
    }
    for (let i = 5; i <= 50; i += 1) {
      strains.push(Number((i * 0.001).toFixed(6)));
    }
    const stresses = strains.map((eps) =>
      eps <= epsP ? E * eps : sigmaP + Et * (eps - epsP),
    );

    const expectedYield = 16_000 / 39;
    const expectedResilience = (expectedYield * expectedYield) / (2 * E);

    const result = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: strains,
        rawY: stresses,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.002],
      },
    );

    expect(result.resilienceMJm3).not.toBeNull();
    expect(
      Math.abs((result.resilienceMJm3 ?? 0) - expectedResilience) /
        expectedResilience,
    ).toBeLessThan(1e-6);
  });

  it('trunca trueSeries exatamente no UTS sem pontos de estricção e emite warning informativo', () => {
    const strains = [
      0, 0.001, 0.002, 0.005, 0.01, 0.03, 0.06, 0.1, 0.14, 0.17, 0.2,
    ];
    const stresses = [0, 200, 400, 415, 440, 480, 510, 530, 505, 470, 420];
    const utsIdx = 7; // 530 MPa em strain = 0.10

    const result = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: strains,
        rawY: stresses,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.002],
      },
    );

    expect(result.utsMPa).toBeCloseTo(530, 6);
    expect(result.trueSeries.x).toHaveLength(utsIdx + 1);
    expect(result.trueSeries.y).toHaveLength(utsIdx + 1);
    expect(result.trueUniformStrain).toBeCloseTo(Math.log(1 + 0.1), 8);
    expect(result.trueUtsMPa).toBeCloseTo(530 * 1.1, 6);
    expect(
      result.warnings.some(
        (w) =>
          w.level === 'info' && w.code === 'TRUE_CURVE_TRUNCATED_AT_UTS',
      ),
    ).toBe(true);
  });

  it('remove exatamente 10 pontos da cauda pós-fratura quando trimPostFracture está ativo e preserva tenacidade', () => {
    const baseStrains = [
      0, 0.001, 0.002, 0.005, 0.01, 0.03, 0.06, 0.1, 0.14, 0.18,
    ];
    const baseStresses = [0, 200, 400, 415, 440, 480, 510, 530, 490, 430];

    const baseline = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: baseStrains,
        rawY: baseStresses,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.002],
      },
    );

    const tailStrains = Array.from({ length: 10 }, (_, k) => 0.185 + k * 0.005);
    const tailStresses = Array.from({ length: 10 }, (_, k) =>
      Math.max(0.05, 0.5 - k * 0.05),
    );

    const trimmedResult = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: [...baseStrains, ...tailStrains],
        rawY: [...baseStresses, ...tailStresses],
        xUnit: 'mm/mm',
        yUnit: 'MPa',
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.002],
        trimPostFracture: true,
        postFractureDropPercent: 80,
      },
    );

    expect(trimmedResult.trimmedPostFracturePoints).toBe(10);
    expect(trimmedResult.processedSeries.x).toHaveLength(baseStrains.length);
    expect(trimmedResult.fractureStressMPa).toBeCloseTo(430, 6);
    expect(trimmedResult.toughnessMJm3).toBeCloseTo(baseline.toughnessMJm3, 6);
    expect(
      trimmedResult.warnings.some(
        (w) => w.level === 'info' && w.code === 'POST_FRACTURE_TRIMMED',
      ),
    ).toBe(true);
  });

  it('retorna resilienceMJm3 e hollomonFit nulos com warning HOLLOMON_UNAVAILABLE_BRITTLE em material frágil', () => {
    const E = 70_000;
    const strains = [0, 0.0003, 0.0006, 0.0009, 0.0012, 0.0015];
    const stresses = strains.map((eps) => E * eps);

    const result = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: strains,
        rawY: stresses,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.0015],
      },
    );

    expect(result.resilienceMJm3).toBeNull();
    expect(result.hollomonFit).toBeNull();
    expect(
      result.warnings.some(
        (w) =>
          w.level === 'info' && w.code === 'HOLLOMON_UNAVAILABLE_BRITTLE',
      ),
    ).toBe(true);
  });

  it('trata séries curtas (5 pontos e 4 pontos) com Savitzky-Golay ativo sem lançar exceção', () => {
    // 5 pontos + SG com windowSize = 11 > n: ajusta para janela 5 e conclui normalmente
    const res5 = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: [0, 0.0005, 0.001, 0.0015, 0.002],
        rawY: [0, 100, 200, 300, 400],
        xUnit: 'mm/mm',
        yUnit: 'MPa',
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.002],
        smoothing: { enabled: true, windowSize: 11, polyOrder: 2 },
      },
    );
    expect(res5.youngsModulusGPa).toBeCloseTo(200, 4);
    expect(
      res5.warnings.some(
        (w) => w.level === 'info' && w.code === 'SG_WINDOW_ADJUSTED',
      ),
    ).toBe(true);

    // 4 pontos (< 5) + SG ativo: pula suavização sem lançar exceção e emite aviso informativo
    const rawY4 = [0, 100, 200, 300];
    const res4 = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: [0, 0.0005, 0.001, 0.0015],
        rawY: rawY4,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.0015],
        smoothing: { enabled: true, windowSize: 7, polyOrder: 2 },
      },
    );
    expect(res4.youngsModulusGPa).toBeCloseTo(200, 4);
    expect(res4.processedSeries.y).toEqual(rawY4);
    expect(
      res4.warnings.some(
        (w) =>
          w.level === 'info' && w.code === 'SG_SMOOTHING_SKIPPED_SHORT_SERIES',
      ),
    ).toBe(true);
  });
});

describe('modules/tensile — Rigor Metrológico (ASTM E8 / E111 / E646)', () => {
  it('retorna youngsModulusStdErrorGPa = null (nunca 0) nos modos cordal e secante', () => {
    const strains = [0, 0.0005, 0.001, 0.002, 0.0025, 0.005, 0.01, 0.02];
    const stresses = [0, 15, 30, 58, 70, 120, 180, 220];

    const chordRes = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: strains,
        rawY: stresses,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
        sampleName: 'Polímero Cordal',
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.0025],
        modulusMode: 'chord',
        chordRange: [0.0005, 0.0025],
      },
    );
    expect(chordRes.youngsModulusStdErrorGPa).toBeNull();

    const secantRes = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: strains,
        rawY: stresses,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
        sampleName: 'Polímero Secante',
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.0025],
        modulusMode: 'secant',
        secantStrain: 0.01,
      },
    );
    expect(secantRes.youngsModulusStdErrorGPa).toBeNull();
  });

  it('detecta deformação fora de ordem e duplicidades sem reordenar silenciosamente os dados originais', () => {
    const rawX = [0, 0.001, 0.001, 0.0008, 0.002, 0.003, 0.005];
    const rawY = [0, 200, 202, 160, 400, 415, 430];

    const result = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX,
        rawY,
        xUnit: 'mm/mm',
        yUnit: 'MPa',
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.002],
      },
    );

    expect(result.rawSeries.x).toEqual(rawX);
    expect(result.processedSeries.x).toEqual(rawX);
    expect(
      result.warnings.some(
        (w) => w.level === 'warning' && w.code === 'STRAIN_NON_MONOTONIC',
      ),
    ).toBe(true);
    expect(
      result.warnings.some(
        (w) => w.level === 'info' && w.code === 'STRAIN_DUPLICATES_DETECTED',
      ),
    ).toBe(true);
  });

  it('diferencia último ponto sem queda pós-UTS (fractureConfirmed = false) de ruptura confirmada (fractureConfirmed = true)', () => {
    const interruptedRes = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: [0, 0.001, 0.002, 0.01, 0.03, 0.05],
        rawY: [0, 200, 400, 450, 500, 520],
        xUnit: 'mm/mm',
        yUnit: 'MPa',
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.002],
      },
    );
    expect(interruptedRes.fractureConfirmed).toBe(false);
    expect(
      interruptedRes.warnings.some((w) => w.code === 'FRACTURE_NOT_CONFIRMED'),
    ).toBe(true);

    const fracturedRes = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: [0, 0.001, 0.002, 0.01, 0.03, 0.05, 0.06],
        rawY: [0, 200, 400, 450, 520, 480, 120],
        xUnit: 'mm/mm',
        yUnit: 'MPa',
      },
      {
        ...defaultTensileParams,
        elasticRange: [0, 0.002],
      },
    );
    expect(fracturedRes.fractureConfirmed).toBe(true);
    expect(
      fracturedRes.warnings.some((w) => w.code === 'FRACTURE_NOT_CONFIRMED'),
    ).toBe(false);
  });
});
