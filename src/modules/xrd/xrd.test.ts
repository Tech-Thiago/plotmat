import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { buildLatexTable, buildTsvTable } from '../../core/export/tableExport.ts';
import { parseTabularData, readScientificBuffer } from '../../core/parser/index.ts';
import {
  buildXrdPeaksTableData,
  buildXrdSummaryTableData,
  computeXrd,
  defaultXrdParams,
  XRD_RADIATION_INFO,
  xrdModule,
} from './index.ts';

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const LN_2 = Math.LN2;

function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function gaussianNoise(rng: () => number, sigma: number): number {
  if (sigma <= 0) return 0;
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return sigma * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function pseudoVoigt(
  x: number,
  x0: number,
  amp: number,
  fwhmDeg: number,
  eta: number,
): number {
  const u = (2 * (x - x0)) / fwhmDeg;
  const u2 = u * u;
  const g = Math.exp(-LN_2 * u2);
  const l = 1 / (1 + u2);
  return amp * (eta * l + (1 - eta) * g);
}

function scherrerFwhmDeg(
  twoThetaDeg: number,
  crystalliteNm: number,
  wavelengthAngstrom = 1.5406,
  k = 0.9,
): number {
  const thetaRad = (twoThetaDeg * 0.5) * DEG_TO_RAD;
  const betaRad = (k * wavelengthAngstrom) / (10 * crystalliteNm * Math.cos(thetaRad));
  return betaRad * RAD_TO_DEG;
}

function braggDSpacing(twoThetaDeg: number, wavelengthAngstrom: number): number {
  const thetaRad = (twoThetaDeg * 0.5) * DEG_TO_RAD;
  return wavelengthAngstrom / (2 * Math.sin(thetaRad));
}

function buildGrid(startDeg: number, endDeg: number, stepDeg: number): number[] {
  const count = Math.round((endDeg - startDeg) / stepDeg) + 1;
  const xs = new Array<number>(count);
  for (let i = 0; i < count; i += 1) {
    xs[i] = Number((startDeg + i * stepDeg).toFixed(6));
  }
  return xs;
}

describe('modules/xrd — Etapa 1 (Motor de Cálculo DRX)', () => {
  it('1. Recupera 2θ, d_hkl, FWHM e D_Scherrer = 25 nm em padrão cristalino estilo ZnO wurtzita (Cu Kα₁)', () => {
    const lambda = XRD_RADIATION_INFO.Cu_Ka1.wavelengthAngstrom;
    const trueD = 25;
    const specs = [
      { twoTheta: 31.77, amp: 570, eta: 0.35 },
      { twoTheta: 34.42, amp: 440, eta: 0.35 },
      { twoTheta: 36.25, amp: 1000, eta: 0.35 },
      { twoTheta: 47.54, amp: 230, eta: 0.35 },
    ].map((s) => ({
      ...s,
      fwhm: scherrerFwhmDeg(s.twoTheta, trueD, lambda, 0.9),
      d: braggDSpacing(s.twoTheta, lambda),
    }));

    const rng = createRng(101);
    const twoTheta = buildGrid(20, 60, 0.02);
    const intensity = twoTheta.map((x) => {
      let y = 30;
      for (const p of specs) {
        y += pseudoVoigt(x, p.twoTheta, p.amp, p.fwhm, p.eta);
      }
      return Math.max(0, y + gaussianNoise(rng, 2.5));
    });

    const result = xrdModule.compute(
      { rawTwoTheta: twoTheta, rawIntensity: intensity, sampleName: 'ZnO_25nm' },
      defaultXrdParams,
    );

    expect(result.peaks).toHaveLength(4);
    expect(result.wavelengthAngstrom).toBeCloseTo(1.5406, 5);

    const maxRelPeak = result.peaks.reduce((a, b) =>
      b.relativeIntensityPct > a.relativeIntensityPct ? b : a,
    );
    expect(maxRelPeak.relativeIntensityPct).toBeCloseTo(100, 6);
    expect(maxRelPeak.twoThetaDeg).toBeCloseTo(36.25, 1);

    for (let i = 0; i < specs.length; i += 1) {
      const measured = result.peaks[i];
      const expected = specs[i];

      expect(Math.abs(measured.twoThetaDeg - expected.twoTheta)).toBeLessThan(0.03);

      const dRelErr =
        Math.abs(measured.dSpacingAngstrom - expected.d) / expected.d;
      expect(dRelErr).toBeLessThan(0.002);

      const fwhmRelErr = Math.abs(measured.fwhmDeg - expected.fwhm) / expected.fwhm;
      expect(fwhmRelErr).toBeLessThan(0.05);

      expect(measured.crystalliteSizeNm).not.toBeNull();
      const dSizeRelErr =
        Math.abs((measured.crystalliteSizeNm as number) - trueD) / trueD;
      expect(dSizeRelErr).toBeLessThan(0.05);
      expect(measured.fitR2).toBeGreaterThan(0.98);
      expect(measured.fitMethod).toBe('profile_fit');
    }

    expect(result.scherrer.validPeakCount).toBe(4);
    expect(result.scherrer.meanNm).not.toBeNull();
    expect(Math.abs((result.scherrer.meanNm as number) - trueD) / trueD).toBeLessThan(
      0.05,
    );
  });

  it('2. Desconta alargamento instrumental B_inst e aplica travas físicas (SCHERRER_BROADENING_TOO_SMALL e > 150 nm)', () => {
    const lambda = 1.5406;
    const trueD = 25;
    const bInst = 0.1;

    const specs = [
      { twoTheta: 28.44, amp: 800 },
      { twoTheta: 47.3, amp: 550 },
      { twoTheta: 56.12, amp: 400 },
    ].map((s) => {
      const fwhmSize = scherrerFwhmDeg(s.twoTheta, trueD, lambda, 0.9);
      const fwhmObs = Math.sqrt(fwhmSize * fwhmSize + bInst * bInst);
      return { ...s, fwhmSize, fwhmObs };
    });

    const rng = createRng(202);
    const twoTheta = buildGrid(20, 65, 0.015);
    const intensity = twoTheta.map((x) => {
      let y = 15;
      for (const p of specs) {
        y += pseudoVoigt(x, p.twoTheta, p.amp, p.fwhmObs, 0.25);
      }
      return Math.max(0, y + gaussianNoise(rng, 2));
    });

    const correctedRes = computeXrd(
      { rawTwoTheta: twoTheta, rawIntensity: intensity },
      {
        radiation: 'Cu_Ka1',
        instrumentalBroadeningDeg: bInst,
        broadeningCorrection: 'quadrature',
      },
    );

    expect(correctedRes.peaks).toHaveLength(3);
    for (const peak of correctedRes.peaks) {
      expect(peak.crystalliteSizeNm).not.toBeNull();
      expect(
        Math.abs((peak.crystalliteSizeNm as number) - trueD) / trueD,
      ).toBeLessThan(0.05);
    }

    // Trava 1: beta_obs <= B_inst dispara SCHERRER_BROADENING_TOO_SMALL e marca crystalliteSizeNm = null
    const tooSmallRes = computeXrd(
      { rawTwoTheta: twoTheta, rawIntensity: intensity },
      {
        radiation: 'Cu_Ka1',
        instrumentalBroadeningDeg: 0.45,
        broadeningCorrection: 'quadrature',
      },
    );
    expect(tooSmallRes.peaks.length).toBeGreaterThanOrEqual(1);
    for (const peak of tooSmallRes.peaks) {
      expect(peak.fwhmCorrectedDeg).toBeNull();
      expect(peak.crystalliteSizeNm).toBeNull();
    }
    expect(tooSmallRes.scherrer.validPeakCount).toBe(0);
    expect(
      tooSmallRes.warnings.some((w) => w.code === 'SCHERRER_BROADENING_TOO_SMALL'),
    ).toBe(true);

    // Trava 2: D > 150 nm mantém valor e emite SCHERRER_LIMIT_EXCEEDED
    const largeD = 220;
    const sharpFwhm = scherrerFwhmDeg(30.0, largeD, lambda, 0.9);
    const fineGrid = buildGrid(26, 34, 0.005);
    const fineIntensity = fineGrid.map(
      (x) => 10 + pseudoVoigt(x, 30.0, 1000, sharpFwhm, 0.2),
    );
    const largeRes = computeXrd(
      { rawTwoTheta: fineGrid, rawIntensity: fineIntensity },
      {
        radiation: 'Cu_Ka1',
        baselineMethod: 'none',
        instrumentalBroadeningDeg: 0,
      },
    );

    expect(largeRes.peaks).toHaveLength(1);
    expect(largeRes.peaks[0].crystalliteSizeNm).not.toBeNull();
    expect(largeRes.peaks[0].crystalliteSizeNm as number).toBeGreaterThan(150);
    expect(
      largeRes.warnings.some((w) => w.code === 'SCHERRER_LIMIT_EXCEEDED'),
    ).toBe(true);
  });

  it('3. Remove halo amorfo largo via SNIP, preserva picos cristalinos e estima índice de cristalinidade coerente', () => {
    const twoTheta = buildGrid(8, 45, 0.02);
    const rng = createRng(303);

    const crystalPeaks = [
      { twoTheta: 14.1, amp: 650, fwhm: 0.45, eta: 0.3 },
      { twoTheta: 17.0, amp: 950, fwhm: 0.48, eta: 0.3 },
      { twoTheta: 25.5, amp: 520, fwhm: 0.52, eta: 0.3 },
    ];

    let trueCrystallineArea = 0;
    let trueHaloArea = 0;
    const step = 0.02;

    const intensity = twoTheta.map((x) => {
      const halo = 420 * Math.exp(-LN_2 * Math.pow((2 * (x - 21.5)) / 10.5, 2));
      let cryst = 0;
      for (const p of crystalPeaks) {
        cryst += pseudoVoigt(x, p.twoTheta, p.amp, p.fwhm, p.eta);
      }
      trueCrystallineArea += cryst * step;
      trueHaloArea += halo * step;
      return Math.max(0, 25 + halo + cryst + gaussianNoise(rng, 2));
    });

    const analyticalCiPct =
      (trueCrystallineArea / (trueCrystallineArea + trueHaloArea)) * 100;

    const result = computeXrd(
      { rawTwoTheta: twoTheta, rawIntensity: intensity },
      {
        baselineMethod: 'snip',
        snipIterations: 24,
      },
    );

    expect(result.peaks).toHaveLength(3);
    for (let i = 0; i < crystalPeaks.length; i += 1) {
      expect(
        Math.abs(result.peaks[i].twoThetaDeg - crystalPeaks[i].twoTheta),
      ).toBeLessThan(0.03);
    }

    // Linha de base SNIP deve acompanhar o halo amorfo ao redor de 21,5° (muito acima do fundo plano de 25)
    const idxHaloRegion = result.twoThetaDeg.findIndex((a) => a >= 21.5);
    expect(idxHaloRegion).toBeGreaterThan(-1);
    expect(result.baseline[idxHaloRegion]).toBeGreaterThan(300);
    expect(result.baseline[idxHaloRegion]).toBeLessThan(460);

    expect(result.crystallinityIndexPct).not.toBeNull();
    expect(result.crystallinityIndexPct as number).toBeGreaterThan(10);
    expect(result.crystallinityIndexPct as number).toBeLessThan(70);
    expect(
      Math.abs((result.crystallinityIndexPct as number) - analyticalCiPct),
    ).toBeLessThan(8);
    expect(
      result.warnings.some((w) => w.code === 'XRD_CRYSTALLINITY_ESTIMATE'),
    ).toBe(true);
  });

  it('4. Mantém invariância de d_hkl ao trocar radiação de Cu Kα₁ para Co Kα', () => {
    const trueDSpacings = [2.814, 2.603, 2.476];
    const amps = [600, 480, 1000];

    const simulateForLambda = (lambda: number) => {
      const grid = buildGrid(20, 65, 0.02);
      const peakPositions = trueDSpacings.map(
        (d) => 2 * Math.asin(lambda / (2 * d)) * RAD_TO_DEG,
      );
      const y = grid.map((x) => {
        let val = 20;
        for (let i = 0; i < peakPositions.length; i += 1) {
          val += pseudoVoigt(x, peakPositions[i], amps[i], 0.35, 0.3);
        }
        return val;
      });
      return { grid, y, peakPositions };
    };

    const cuSim = simulateForLambda(XRD_RADIATION_INFO.Cu_Ka1.wavelengthAngstrom);
    const coSim = simulateForLambda(XRD_RADIATION_INFO.Co_Ka.wavelengthAngstrom);

    const resCu = computeXrd(
      { rawTwoTheta: cuSim.grid, rawIntensity: cuSim.y },
      { radiation: 'Cu_Ka1', baselineMethod: 'snip' },
    );
    const resCo = computeXrd(
      { rawTwoTheta: coSim.grid, rawIntensity: coSim.y },
      { radiation: 'Co_Ka', baselineMethod: 'snip' },
    );

    expect(resCu.peaks).toHaveLength(3);
    expect(resCo.peaks).toHaveLength(3);

    for (let i = 0; i < trueDSpacings.length; i += 1) {
      // As posições 2θ devem ser claramente distintas entre Cu e Co
      expect(
        Math.abs(resCo.peaks[i].twoThetaDeg - resCu.peaks[i].twoThetaDeg),
      ).toBeGreaterThan(4);

      const errCu =
        Math.abs(resCu.peaks[i].dSpacingAngstrom - trueDSpacings[i]) /
        trueDSpacings[i];
      const errCo =
        Math.abs(resCo.peaks[i].dSpacingAngstrom - trueDSpacings[i]) /
        trueDSpacings[i];
      const crossDiff =
        Math.abs(resCu.peaks[i].dSpacingAngstrom - resCo.peaks[i].dSpacingAngstrom) /
        trueDSpacings[i];

      expect(errCu).toBeLessThan(0.002);
      expect(errCo).toBeLessThan(0.002);
      expect(crossDiff).toBeLessThan(0.002);
    }
  });

  it('5. Recupera D_WH = 30 nm e microdeformação ε = 0,0025 (0,25%) via Williamson-Hall', () => {
    const lambda = 1.5406;
    const k = 0.9;
    const trueD = 30;
    const trueStrain = 0.0025;

    const peakCenters = [22, 38, 56, 76];
    const amps = [800, 1000, 620, 450];

    const grid = buildGrid(15, 85, 0.02);
    const rng = createRng(505);

    const trueFwhms = peakCenters.map((twoTheta) => {
      const thetaRad = (twoTheta * 0.5) * DEG_TO_RAD;
      const betaRad =
        ((k * lambda) / (10 * trueD) + 4 * trueStrain * Math.sin(thetaRad)) /
        Math.cos(thetaRad);
      return betaRad * RAD_TO_DEG;
    });

    const intensity = grid.map((x) => {
      let y = 25;
      for (let i = 0; i < peakCenters.length; i += 1) {
        y += pseudoVoigt(x, peakCenters[i], amps[i], trueFwhms[i], 0.35);
      }
      return Math.max(0, y + gaussianNoise(rng, 2.5));
    });

    const result = computeXrd(
      { rawTwoTheta: grid, rawIntensity: intensity },
      {
        radiation: 'Cu_Ka1',
        scherrerK: k,
        baselineMethod: 'snip',
      },
    );

    expect(result.peaks).toHaveLength(4);
    expect(result.williamsonHall.applicable).toBe(true);
    expect(result.williamsonHall.reason).toBeNull();
    expect(result.williamsonHall.pointCount).toBe(4);
    expect(result.williamsonHall.points).toHaveLength(4);
    expect(result.williamsonHall.r2).not.toBeNull();
    expect(result.williamsonHall.r2 as number).toBeGreaterThan(0.98);

    const whD = result.williamsonHall.crystalliteSizeNm as number;
    const whStrain = result.williamsonHall.microstrain as number;

    expect(Math.abs(whD - trueD) / trueD).toBeLessThan(0.1);
    expect(Math.abs(whStrain - trueStrain) / trueStrain).toBeLessThan(0.1);
    expect(result.williamsonHall.microstrainPct).toBeCloseTo(whStrain * 100, 8);

    // Menos de 3 picos não deve aplicar Williamson-Hall
    const twoPeaksOnly = computeXrd(
      { rawTwoTheta: grid, rawIntensity: intensity },
      { twoThetaRange: [18, 45] },
    );
    expect(twoPeaksOnly.peaks).toHaveLength(2);
    expect(twoPeaksOnly.williamsonHall.applicable).toBe(false);
    expect(twoPeaksOnly.williamsonHall.reason).toBeTruthy();
  });

  it('6. Trata ruído plano sem quebrar, ordena 2θ fora de ordem, recorta faixa e gera tabelas LaTeX/TSV', () => {
    // Caso 6a: apenas ruído plano -> 0 picos e aviso XRD_NO_PEAKS_DETECTED
    const noiseGrid = buildGrid(10, 60, 0.05);
    const rngNoise = createRng(606);
    const flatNoise = noiseGrid.map(() => 100 + gaussianNoise(rngNoise, 3));

    const noiseResult = computeXrd(
      { rawTwoTheta: noiseGrid, rawIntensity: flatNoise },
      defaultXrdParams,
    );
    expect(noiseResult.peaks).toHaveLength(0);
    expect(noiseResult.scherrer.validPeakCount).toBe(0);
    expect(noiseResult.williamsonHall.applicable).toBe(false);
    expect(
      noiseResult.warnings.some((w) => w.code === 'XRD_NO_PEAKS_DETECTED'),
    ).toBe(true);

    // Caso 6b: dados fora de ordem, duplicados, NaN e recorte twoThetaRange
    const orderedX = buildGrid(20, 50, 0.025);
    const orderedY = orderedX.map(
      (x) =>
        20 +
        pseudoVoigt(x, 28.0, 500, 0.35, 0.3) +
        pseudoVoigt(x, 35.0, 900, 0.4, 0.3) +
        pseudoVoigt(x, 44.0, 600, 0.38, 0.3),
    );

    // Embaralhar deterministicamente e injetar duplicata + NaN
    const shuffledX: number[] = [];
    const shuffledY: number[] = [];
    for (let i = orderedX.length - 1; i >= 0; i -= 1) {
      shuffledX.push(orderedX[i]);
      shuffledY.push(orderedY[i]);
    }
    // Duplicata em 35.0° e NaN
    shuffledX.push(35.0, Number.NaN);
    shuffledY.push(920, 100);

    const croppedResult = computeXrd(
      { rawTwoTheta: shuffledX, rawIntensity: shuffledY },
      {
        twoThetaRange: [30, 40],
        normalization: 'max100',
      },
    );

    expect(croppedResult.wasReversed).toBe(true);
    expect(croppedResult.duplicateXCount).toBe(1);
    expect(croppedResult.droppedCount).toBe(1);
    expect(croppedResult.twoThetaDeg[0]).toBeGreaterThanOrEqual(30);
    expect(
      croppedResult.twoThetaDeg[croppedResult.twoThetaDeg.length - 1],
    ).toBeLessThanOrEqual(40);
    expect(croppedResult.peaks).toHaveLength(1);
    expect(croppedResult.peaks[0].twoThetaDeg).toBeCloseTo(35.0, 1);

    // Caso 6c: adaptadores de tabela e exportadores
    const peaksTable = buildXrdPeaksTableData('Amostra Teste', croppedResult);
    expect(peaksTable.headers).toEqual([
      '#',
      '2θ (°)',
      'd_hkl (Å)',
      'I/I₀ (%)',
      'FWHM (°)',
      'D_Scherrer (nm)',
      'R²',
    ]);
    expect(peaksTable.rows).toHaveLength(1);

    const tsv = buildTsvTable(peaksTable);
    expect(tsv).toContain('2θ (°)\td_hkl (Å)');
    const latex = buildLatexTable(peaksTable);
    expect(latex).toContain('\\begin{table}');
    expect(latex).toContain('\\label{tab:drx-picos}');

    const summaryTable = buildXrdSummaryTableData('Amostra Teste', croppedResult);
    expect(summaryTable.label).toBe('tab:drx-resumo');
    expect(summaryTable.rows.length).toBeGreaterThanOrEqual(7);
  });

  it('7. Deconvolui picos sobrepostos separados por 0,43° com erro < 0,04° e FWHM coerente', () => {
    const grid = buildGrid(50, 58, 0.02);
    const rng = createRng(707);
    const p1 = { twoTheta: 53.89, amp: 1200, fwhm: 0.35, eta: 0.35 };
    const p2 = { twoTheta: 54.32, amp: 1450, fwhm: 0.36, eta: 0.35 };

    const intensity = grid.map((x) => {
      const y =
        40 +
        pseudoVoigt(x, p1.twoTheta, p1.amp, p1.fwhm, p1.eta) +
        pseudoVoigt(x, p2.twoTheta, p2.amp, p2.fwhm, p2.eta) +
        gaussianNoise(rng, 4);
      return Math.max(0, y);
    });

    const result = computeXrd(
      { rawTwoTheta: grid, rawIntensity: intensity },
      defaultXrdParams,
    );

    expect(defaultXrdParams.minPeakDistanceDeg).toBe(0.25);
    expect(result.peaks).toHaveLength(2);

    expect(Math.abs(result.peaks[0].twoThetaDeg - p1.twoTheta)).toBeLessThan(0.04);
    expect(Math.abs(result.peaks[1].twoThetaDeg - p2.twoTheta)).toBeLessThan(0.04);

    expect(
      Math.abs(result.peaks[0].fwhmDeg - p1.fwhm) / p1.fwhm,
    ).toBeLessThan(0.1);
    expect(
      Math.abs(result.peaks[1].fwhmDeg - p2.fwhm) / p2.fwhm,
    ).toBeLessThan(0.1);
    expect(result.peaks[0].fitR2).toBeGreaterThan(0.95);
    expect(result.peaks[1].fitR2).toBeGreaterThan(0.95);
  });

  it('8. Remove contribuição Kα₂ pelo método de Rachinger em alto ângulo (~69°)', () => {
    const lambda1 = 1.5406;
    const lambda2 = 1.54439;
    const ka1Center = 69.01;
    const theta1 = (ka1Center * 0.5) * DEG_TO_RAD;
    const ka2Center = 2 * Math.asin((lambda2 / lambda1) * Math.sin(theta1)) * RAD_TO_DEG;
    const trueFwhm = 0.24;

    const grid = buildGrid(66, 72, 0.02);
    const intensity = grid.map(
      (x) =>
        30 +
        pseudoVoigt(x, ka1Center, 1000, trueFwhm, 0.3) +
        pseudoVoigt(x, ka2Center, 500, trueFwhm, 0.3),
    );

    const withoutStrip = computeXrd(
      { rawTwoTheta: grid, rawIntensity: intensity },
      { radiation: 'Cu_Ka1', stripKa2: false, baselineMethod: 'snip' },
    );
    const withStrip = computeXrd(
      { rawTwoTheta: grid, rawIntensity: intensity },
      { radiation: 'Cu_Ka1', stripKa2: true, baselineMethod: 'snip' },
    );

    expect(
      withStrip.warnings.some((w) => w.code === 'XRD_KA2_STRIPPED'),
    ).toBe(true);
    expect(withStrip.peaks).toHaveLength(1);
    expect(withoutStrip.peaks.length).toBeGreaterThanOrEqual(1);

    const strippedPeak = withStrip.peaks[0];
    const unstrippedPeak = withoutStrip.peaks[0];

    expect(Math.abs(strippedPeak.twoThetaDeg - ka1Center)).toBeLessThan(0.03);
    expect(strippedPeak.fwhmDeg).toBeLessThan(unstrippedPeak.fwhmDeg);
    expect(Math.abs(strippedPeak.fwhmDeg - trueFwhm) / trueFwhm).toBeLessThan(0.15);
  });

  it('9. Dispara XRD_WILLIAMSON_HALL_LOW_R2 em mistura multifásica com R² < 0,70', () => {
    // Simula mistura de duas fases: picos largos (~12 nm) e picos estreitos (~55 nm) alternados
    const grid = buildGrid(18, 78, 0.02);
    const specs = [
      { twoTheta: 24, amp: 900, fwhm: 0.72 },
      { twoTheta: 35, amp: 950, fwhm: 0.19 },
      { twoTheta: 48, amp: 850, fwhm: 0.85 },
      { twoTheta: 60, amp: 900, fwhm: 0.22 },
      { twoTheta: 72, amp: 800, fwhm: 0.18 },
    ];

    const intensity = grid.map((x) => {
      let y = 20;
      for (const s of specs) {
        y += pseudoVoigt(x, s.twoTheta, s.amp, s.fwhm, 0.25);
      }
      return y;
    });

    const result = computeXrd(
      { rawTwoTheta: grid, rawIntensity: intensity },
      { radiation: 'Cu_Ka1', baselineMethod: 'snip' },
    );

    expect(result.peaks).toHaveLength(5);
    expect(result.williamsonHall.applicable).toBe(true);
    expect(result.williamsonHall.r2).not.toBeNull();
    expect(result.williamsonHall.r2 as number).toBeLessThan(0.7);
    expect(
      result.warnings.some((w) => w.code === 'XRD_WILLIAMSON_HALL_LOW_R2'),
    ).toBe(true);
  });

  it('10. Valida fixture drx_desafio_sobreposicao.csv (13 picos, 53,89°/54,32°, W-H baixo R² e Rachinger em 69,01°/70,31°)', () => {
    const fixturePath = resolve(
      dirname(fileURLToPath(import.meta.url)),
      '../../../tests/fixtures/drx_desafio_sobreposicao.csv',
    );
    let bytes: Uint8Array;
    try {
      bytes = readFileSync(fixturePath);
    } catch {
      return;
    }
    const read = readScientificBuffer(bytes, 'drx_desafio_sobreposicao.csv');
    const table = parseTabularData(read.text, {
      fileName: 'drx_desafio_sobreposicao.csv',
    });

    const xCol = table.columns[0].values;
    const yCol = table.columns[1].values;

    const baselineRes = computeXrd(
      { rawTwoTheta: xCol, rawIntensity: yCol },
      defaultXrdParams,
    );

    expect(baselineRes.peaks).toHaveLength(13);

    const p5389 = baselineRes.peaks.find(
      (p) => Math.abs(p.twoThetaDeg - 53.89) < 0.08,
    );
    const p5432 = baselineRes.peaks.find(
      (p) => Math.abs(p.twoThetaDeg - 54.32) < 0.08,
    );
    expect(p5389).toBeDefined();
    expect(p5432).toBeDefined();
    expect(
      baselineRes.warnings.some((w) => w.code === 'XRD_WILLIAMSON_HALL_LOW_R2'),
    ).toBe(true);

    const strippedRes = computeXrd(
      { rawTwoTheta: xCol, rawIntensity: yCol },
      { ...defaultXrdParams, stripKa2: true },
    );

    expect(
      strippedRes.warnings.some((w) => w.code === 'XRD_KA2_STRIPPED'),
    ).toBe(true);

    const p69Before = baselineRes.peaks.find(
      (p) => Math.abs(p.twoThetaDeg - 69.01) < 0.15,
    );
    const p69After = strippedRes.peaks.find(
      (p) => Math.abs(p.twoThetaDeg - 69.01) < 0.15,
    );
    const p70Before = baselineRes.peaks.find(
      (p) => Math.abs(p.twoThetaDeg - 70.31) < 0.15,
    );
    const p70After = strippedRes.peaks.find(
      (p) => Math.abs(p.twoThetaDeg - 70.31) < 0.15,
    );

    expect(p69Before).toBeDefined();
    expect(p69After).toBeDefined();
    expect(p70Before).toBeDefined();
    expect(p70After).toBeDefined();

    expect(p69After!.fwhmDeg).toBeLessThan(p69Before!.fwhmDeg);
    expect(p70After!.fwhmDeg).toBeLessThan(p70Before!.fwhmDeg);
    expect(Math.abs(p69After!.twoThetaDeg - 69.01)).toBeLessThanOrEqual(
      Math.abs(p69Before!.twoThetaDeg - 69.01) + 0.02,
    );
    expect(Math.abs(p70After!.twoThetaDeg - 70.31)).toBeLessThanOrEqual(
      Math.abs(p70Before!.twoThetaDeg - 70.31) + 0.02,
    );
  });

  it('11. Usa Mo Kα₁ exato (0,70930 Å) no Rachinger, aplica relação exata em alto ângulo e avisa quando stripKa2 é ignorado', () => {
    expect(XRD_RADIATION_INFO.Mo_Ka.wavelengthAngstrom).toBeCloseTo(0.7093, 5);
    expect(XRD_RADIATION_INFO.Mo_Ka.ka2WavelengthAngstrom).toBeCloseTo(0.71359, 5);

    const lambda1 = XRD_RADIATION_INFO.Mo_Ka.wavelengthAngstrom;
    const lambda2 = XRD_RADIATION_INFO.Mo_Ka.ka2WavelengthAngstrom!;
    const ka1Center = 60.0;
    const theta1 = (ka1Center * 0.5) * DEG_TO_RAD;
    const ka2Center = 2 * Math.asin((lambda2 / lambda1) * Math.sin(theta1)) * RAD_TO_DEG;
    const trueFwhm = 0.2;

    const grid = buildGrid(57, 63, 0.01);
    const intensity = grid.map(
      (x) =>
        20 +
        pseudoVoigt(x, ka1Center, 1000, trueFwhm, 0.3) +
        pseudoVoigt(x, ka2Center, 500, trueFwhm, 0.3),
    );

    const strippedMo = computeXrd(
      { rawTwoTheta: grid, rawIntensity: intensity },
      { radiation: 'Mo_Ka', stripKa2: true, baselineMethod: 'snip' },
    );

    expect(strippedMo.wavelengthAngstrom).toBeCloseTo(0.7093, 5);
    expect(strippedMo.warnings.some((w) => w.code === 'XRD_KA2_STRIPPED')).toBe(true);
    expect(strippedMo.peaks).toHaveLength(1);
    expect(Math.abs(strippedMo.peaks[0].twoThetaDeg - ka1Center)).toBeLessThan(0.02);
    expect(
      Math.abs(strippedMo.peaks[0].fwhmDeg - trueFwhm) / trueFwhm,
    ).toBeLessThan(0.15);

    // stripKa2: true com Cu_Ka_avg e custom deve emitir aviso informativo XRD_KA2_STRIP_IGNORED
    const avgRes = computeXrd(
      { rawTwoTheta: grid, rawIntensity: intensity },
      { radiation: 'Cu_Ka_avg', stripKa2: true, baselineMethod: 'none' },
    );
    expect(
      avgRes.warnings.some(
        (w) => w.code === 'XRD_KA2_STRIP_IGNORED' && w.level === 'info',
      ),
    ).toBe(true);

    const customRes = computeXrd(
      { rawTwoTheta: grid, rawIntensity: intensity },
      {
        radiation: 'custom',
        customWavelengthAngstrom: 1.54,
        stripKa2: true,
        baselineMethod: 'none',
      },
    );
    expect(
      customRes.warnings.some(
        (w) => w.code === 'XRD_KA2_STRIP_IGNORED' && w.level === 'info',
      ),
    ).toBe(true);
  });
});
