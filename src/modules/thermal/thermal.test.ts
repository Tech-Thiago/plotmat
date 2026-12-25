import { describe, expect, it } from 'vitest';
import {
  buildLatexTable,
  buildTsvTable,
} from '../../core/export/tableExport.ts';
import { savitzkyGolayDerivative } from '../../core/math/index.ts';
import { parseTabularData } from '../../core/parser/index.ts';
import { guessThermalColumns } from '../../hooks/useThermalWorkspace.ts';
import { techniqueRegistry } from '../registry.ts';
import {
  buildDscEventsTableData,
  buildDscSummaryTableData,
  buildTgaStepsTableData,
  buildTgaSummaryTableData,
  computeThermal,
  defaultThermalParams,
  thermalModule,
} from './index.ts';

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

function buildGrid(start: number, end: number, step: number): number[] {
  const count = Math.round((end - start) / step) + 1;
  const arr = new Array<number>(count);
  for (let i = 0; i < count; i += 1) {
    arr[i] = Number((start + i * step).toFixed(6));
  }
  return arr;
}

function gaussianPeak(x: number, center: number, area: number, sigma: number): number {
  const amp = area / (sigma * Math.sqrt(2 * Math.PI));
  const z = (x - center) / sigma;
  return amp * Math.exp(-0.5 * z * z);
}

describe('modules/thermal — Etapa 1 (Motor de Cálculo TGA / DSC)', () => {
  it('1. TGA com 2 etapas (umidade 8% em 100 °C e polímero 77% em 420 °C) + resíduo 15% e ruído', () => {
    const rng = createRng(420100);
    const tempC = buildGrid(30, 800, 1);

    const massPct = tempC.map((T) => {
      const step1 = 8 / (1 + Math.exp((T - 100) / 7));
      const step2 = 77 / (1 + Math.exp((T - 420) / 10));
      return 15 + step1 + step2 + gaussianNoise(rng, 0.08);
    });

    const result = thermalModule.compute(
      {
        rawTemperature: tempC,
        rawSignal: massPct,
        sampleName: 'Compositos_Polimero_Carga',
      },
      {
        ...defaultThermalParams,
        mode: 'tga',
      },
    );

    expect(result.mode).toBe('tga');
    expect(result.tga).not.toBeNull();
    const tga = result.tga!;

    expect(tga.detectedMassUnit).toBe('percent');
    expect(tga.initialMassMg).toBeNull();
    expect(tga.steps).toHaveLength(2);

    // Etapa 1: umidade ~8% centrada em 100 °C
    const s1 = tga.steps[0];
    expect(Math.abs(s1.tPeakDtgC - 100)).toBeLessThan(2);
    expect(Math.abs(s1.massLossPct - 8)).toBeLessThan(1.5);
    expect(s1.tStartC).toBeLessThanOrEqual(s1.tOnsetC);
    expect(s1.tOnsetC).toBeLessThan(s1.tPeakDtgC);
    expect(s1.tPeakDtgC).toBeLessThan(s1.tEndC);

    // Etapa 2: decomposição polimérica ~77% centrada em 420 °C
    const s2 = tga.steps[1];
    expect(Math.abs(s2.tPeakDtgC - 420)).toBeLessThan(2);
    expect(Math.abs(s2.massLossPct - 77)).toBeLessThan(1.5);
    expect(s2.tStartC).toBeLessThanOrEqual(s2.tOnsetC);
    expect(s2.tOnsetC).toBeLessThan(s2.tPeakDtgC);
    expect(s2.tPeakDtgC).toBeLessThan(s2.tEndC);

    // Temperaturas de estabilidade térmica e resíduo final
    const trueT5 = 100 + 7 * Math.log(5 / 3); // ~103.58 °C
    const trueT10 = 420 - 10 * Math.log(75 / 2); // ~383.76 °C
    const trueT50 = 420 + 10 * Math.log(42 / 35); // ~421.82 °C

    expect(tga.t5PctC).not.toBeNull();
    expect(tga.t10PctC).not.toBeNull();
    expect(tga.t50PctC).not.toBeNull();
    expect(Math.abs((tga.t5PctC as number) - trueT5)).toBeLessThan(2);
    expect(Math.abs((tga.t10PctC as number) - trueT10)).toBeLessThan(2);
    expect(Math.abs((tga.t50PctC as number) - trueT50)).toBeLessThan(2);
    expect(Math.abs(tga.residualMassPct - 15)).toBeLessThanOrEqual(0.5);
  });

  it('2. TGA em mg (12,5 mg) com temperatura em Kelvin produz exatamente o mesmo resultado percentual e em °C', () => {
    const rng = createRng(9912);
    const tempC = buildGrid(30, 800, 1);
    const rawMassPct = tempC.map((T) => {
      const step1 = 8 / (1 + Math.exp((T - 100) / 7));
      const step2 = 77 / (1 + Math.exp((T - 420) / 10));
      return 15 + step1 + step2 + gaussianNoise(rng, 0.05);
    });
    const m0Pct = rawMassPct[0];
    const massPct = rawMassPct.map((p) => (p / m0Pct) * 100);

    const initialMg = 12.5;
    const tempK = tempC.map((t) => t + 273.15);
    const massMg = massPct.map((p) => (p / 100) * initialMg);

    const resPctC = computeThermal(
      { rawTemperature: tempC, rawSignal: massPct },
      { mode: 'tga', temperatureUnit: 'C', massUnit: 'auto' },
    );
    const resMgK = computeThermal(
      { rawTemperature: tempK, rawSignal: massMg },
      { mode: 'tga', temperatureUnit: 'K', massUnit: 'auto' },
    );

    expect(resMgK.warnings.some((w) => w.code === 'THERMAL_TEMPERATURE_CONVERTED_K_TO_C')).toBe(
      true,
    );
    expect(resMgK.tga!.detectedMassUnit).toBe('mg');
    expect(resMgK.tga!.initialMassMg).toBeCloseTo(massMg[0], 9);
    expect(resMgK.tga!.finalMassMg).toBeCloseTo(massMg[massMg.length - 1], 9);

    expect(resMgK.tga!.t5PctC).toBeCloseTo(resPctC.tga!.t5PctC as number, 6);
    expect(resMgK.tga!.t10PctC).toBeCloseTo(resPctC.tga!.t10PctC as number, 6);
    expect(resMgK.tga!.t50PctC).toBeCloseTo(resPctC.tga!.t50PctC as number, 6);
    expect(resMgK.tga!.residualMassPct).toBeCloseTo(resPctC.tga!.residualMassPct, 6);
    expect(resMgK.tga!.steps).toHaveLength(resPctC.tga!.steps.length);

    for (let i = 0; i < resPctC.tga!.steps.length; i += 1) {
      const a = resPctC.tga!.steps[i];
      const b = resMgK.tga!.steps[i];
      expect(b.tOnsetC).toBeCloseTo(a.tOnsetC, 6);
      expect(b.tPeakDtgC).toBeCloseTo(a.tPeakDtgC, 6);
      expect(b.massLossPct).toBeCloseTo(a.massLossPct, 6);
      expect(b.massLossMg).toBeCloseTo(
        (b.massLossPct / 100) * (resMgK.tga!.initialMassMg as number),
        6,
      );
    }
  });

  it('3. DSC de polímero semicristalino (PET/PLA): recupera Tg=75 °C, Tcc=125 °C (-25 J/g), Tm=250 °C (55 J/g) e Xc=21,4%', () => {
    const rng = createRng(25075);
    const tempC = buildGrid(20, 280, 0.5);
    const beta = 10; // °C/min -> 60/beta = 6 s·min/°C
    const betaFactor = 60 / beta;

    const ccSigma = 6; // onset analítico = 125 - 2*6 = 113 °C
    const mSigma = 5; // onset analítico = 250 - 2*5 = 240 °C

    const heatFlowWg = tempC.map((T) => {
      const base = 0.02 + 0.0005 * (T - 20);
      const tgStep = 0.06 * 0.5 * (1 + Math.tanh((T - 75) / 4));
      const ccPeak = -gaussianPeak(T, 125, 25 / betaFactor, ccSigma);
      const meltPeak = gaussianPeak(T, 250, 55 / betaFactor, mSigma);
      return base + tgStep + ccPeak + meltPeak + gaussianNoise(rng, 0.0008);
    });

    const result = computeThermal(
      {
        rawTemperature: tempC,
        rawSignal: heatFlowWg,
        sampleName: 'PET_Semicristalino',
      },
      {
        mode: 'dsc',
        heatFlowUnit: 'W_g',
        heatFlowConvention: 'exo_down',
        heatingRateCPerMin: beta,
        detectTg: true,
        enthalpy100JPerG: 140,
      },
    );

    expect(result.mode).toBe('dsc');
    const dsc = result.dsc!;
    expect(dsc.enthalpyAvailable).toBe(true);
    expect(dsc.effectiveUnit).toBe('W/g');

    // Tg_mid em 75 °C (erro < 2,5 °C)
    expect(dsc.primaryTg).not.toBeNull();
    expect(Math.abs(dsc.primaryTg!.tMidC - 75)).toBeLessThan(2.5);
    expect(dsc.primaryTg!.deltaCpJPerGC).not.toBeNull();
    expect(Math.abs((dsc.primaryTg!.deltaCpJPerGC as number) - 0.36)).toBeLessThan(
      0.08,
    );

    // Picos Tcc (exotérmico) e Tm (endotérmico)
    expect(dsc.peaks).toHaveLength(2);

    const pCc = dsc.peaks[0];
    expect(pCc.type).toBe('exothermic');
    expect(pCc.role).toBe('cold_crystallization');
    expect(Math.abs(pCc.tPeakC - 125)).toBeLessThan(2);
    expect(Math.abs(pCc.tOnsetC - (125 - 2 * ccSigma))).toBeLessThan(2);
    expect(Math.abs((pCc.enthalpyAbsJPerG as number) - 25) / 25).toBeLessThan(
      0.04,
    );
    expect(pCc.enthalpyJPerG as number).toBeLessThan(0);

    const pMelt = dsc.peaks[1];
    expect(pMelt.type).toBe('endothermic');
    expect(pMelt.role).toBe('melting');
    expect(Math.abs(pMelt.tPeakC - 250)).toBeLessThan(2);
    expect(Math.abs(pMelt.tOnsetC - (250 - 2 * mSigma))).toBeLessThan(2);
    expect(Math.abs((pMelt.enthalpyAbsJPerG as number) - 55) / 55).toBeLessThan(
      0.04,
    );
    expect(pMelt.enthalpyJPerG as number).toBeGreaterThan(0);

    // Grau de cristalinidade Xc% = (55 - 25) / 140 * 100 = 21,43%
    expect(dsc.crystallinity).not.toBeNull();
    const expectedXc = ((55 - 25) / 140) * 100;
    expect(
      Math.abs(dsc.crystallinity!.crystallinityPct - expectedXc),
    ).toBeLessThan(2);
    expect(
      result.warnings.some(
        (w) => w.code === 'DSC_COLD_CRYSTALLIZATION_SUBTRACTED',
      ),
    ).toBe(true);
  });

  it('4. Invariância de convenção exo_up vs exo_down no DSC', () => {
    const tempC = buildGrid(20, 280, 0.5);
    const betaFactor = 6;
    const heatFlowExoDown = tempC.map((T) => {
      const base = 0.015 + 0.0003 * (T - 20);
      const tgStep = 0.05 * 0.5 * (1 + Math.tanh((T - 75) / 4));
      const ccPeak = -gaussianPeak(T, 125, 25 / betaFactor, 6);
      const meltPeak = gaussianPeak(T, 250, 55 / betaFactor, 5);
      return base + tgStep + ccPeak + meltPeak;
    });
    const heatFlowExoUp = heatFlowExoDown.map((v) => -v);

    const resDown = computeThermal(
      { rawTemperature: tempC, rawSignal: heatFlowExoDown },
      {
        mode: 'dsc',
        heatFlowConvention: 'exo_down',
        heatingRateCPerMin: 10,
        enthalpy100JPerG: 140,
      },
    );
    const resUp = computeThermal(
      { rawTemperature: tempC, rawSignal: heatFlowExoUp },
      {
        mode: 'dsc',
        heatFlowConvention: 'exo_up',
        heatingRateCPerMin: 10,
        enthalpy100JPerG: 140,
      },
    );

    expect(resUp.dsc!.peaks).toHaveLength(resDown.dsc!.peaks.length);
    for (let i = 0; i < resDown.dsc!.peaks.length; i += 1) {
      const d = resDown.dsc!.peaks[i];
      const u = resUp.dsc!.peaks[i];
      expect(u.type).toBe(d.type);
      expect(u.role).toBe(d.role);
      expect(u.tStartC).toBeCloseTo(d.tStartC, 9);
      expect(u.tOnsetC).toBeCloseTo(d.tOnsetC, 9);
      expect(u.tPeakC).toBeCloseTo(d.tPeakC, 9);
      expect(u.tEndsetC).toBeCloseTo(d.tEndsetC, 9);
      expect(u.tEndC).toBeCloseTo(d.tEndC, 9);
      expect(u.enthalpyJPerG).toBeCloseTo(d.enthalpyJPerG as number, 9);
      expect(u.enthalpyAbsJPerG).toBeCloseTo(d.enthalpyAbsJPerG as number, 9);
    }

    expect(resUp.dsc!.primaryTg!.tMidC).toBeCloseTo(
      resDown.dsc!.primaryTg!.tMidC,
      9,
    );
    expect(resUp.dsc!.primaryTg!.deltaCpJPerGC).toBeCloseTo(
      resDown.dsc!.primaryTg!.deltaCpJPerGC as number,
      9,
    );
    expect(resUp.dsc!.crystallinity!.crystallinityPct).toBeCloseTo(
      resDown.dsc!.crystallinity!.crystallinityPct,
      9,
    );
  });

  it('5. Conversão mW → W/g, ausência de massa (DSC_MISSING_MASS_FOR_ENTHALPY), curvas planas e sanitização', () => {
    const tempC = buildGrid(40, 290, 0.5);
    const massMg = 8.4;
    const heatFlowWg = tempC.map((T) => gaussianPeak(T, 200, 40 / 6, 5));
    const heatFlowMw = heatFlowWg.map((v) => v * massMg);

    const resWg = computeThermal(
      { rawTemperature: tempC, rawSignal: heatFlowWg },
      { mode: 'dsc', heatFlowUnit: 'W_g', heatingRateCPerMin: 10, detectTg: false },
    );
    const resMwWithMass = computeThermal(
      { rawTemperature: tempC, rawSignal: heatFlowMw },
      {
        mode: 'dsc',
        heatFlowUnit: 'mW',
        sampleMassMg: massMg,
        heatingRateCPerMin: 10,
        detectTg: false,
      },
    );

    expect(resMwWithMass.dsc!.effectiveUnit).toBe('W/g');
    expect(resMwWithMass.dsc!.enthalpyAvailable).toBe(true);
    expect(resMwWithMass.dsc!.peaks[0].enthalpyAbsJPerG).toBeCloseTo(
      resWg.dsc!.peaks[0].enthalpyAbsJPerG as number,
      6,
    );

    const resMwNoMass = computeThermal(
      { rawTemperature: tempC, rawSignal: heatFlowMw },
      {
        mode: 'dsc',
        heatFlowUnit: 'mW',
        heatingRateCPerMin: 10,
        enthalpy100JPerG: 140,
      },
    );

    expect(
      resMwNoMass.warnings.some((w) => w.code === 'DSC_MISSING_MASS_FOR_ENTHALPY'),
    ).toBe(true);
    expect(resMwNoMass.dsc!.effectiveUnit).toBe('mW');
    expect(resMwNoMass.dsc!.enthalpyAvailable).toBe(false);
    expect(resMwNoMass.dsc!.peaks).toHaveLength(1);
    expect(resMwNoMass.dsc!.peaks[0].enthalpyJPerG).toBeNull();
    expect(resMwNoMass.dsc!.peaks[0].enthalpyAbsJPerG).toBeNull();
    expect(resMwNoMass.dsc!.crystallinity).toBeNull();

    // Curva plana ruidosa em DSC e TGA: 0 eventos e nenhum NaN
    const rng = createRng(777);
    const flatDsc = computeThermal(
      {
        rawTemperature: tempC,
        rawSignal: tempC.map(() => 0.05 + gaussianNoise(rng, 0.001)),
      },
      { mode: 'dsc' },
    );
    expect(flatDsc.dsc!.peaks).toHaveLength(0);
    expect(flatDsc.dsc!.glassTransitions).toHaveLength(0);
    expect(flatDsc.dsc!.heatFlow.every(Number.isFinite)).toBe(true);
    expect(flatDsc.dsc!.dHeatFlowDt.every(Number.isFinite)).toBe(true);

    const flatTga = computeThermal(
      {
        rawTemperature: tempC,
        rawSignal: tempC.map(() => 100 + gaussianNoise(rng, 0.03)),
      },
      { mode: 'tga' },
    );
    expect(flatTga.tga!.steps).toHaveLength(0);
    expect(flatTga.tga!.dtgPctPerC.every(Number.isFinite)).toBe(true);

    // Sanitização: fora de ordem, duplicados e NaN
    const messyRes = computeThermal(
      {
        rawTemperature: [120, 100, 100, Number.NaN, 80, 60, 40],
        rawSignal: [99.8, 99.9, 100.1, 50, 100.0, 100.0, 100.0],
      },
      { mode: 'tga' },
    );
    expect(messyRes.droppedCount).toBe(1);
    expect(messyRes.duplicateXCount).toBe(1);
    expect(messyRes.wasSorted).toBe(true);
    expect(messyRes.temperatureC).toEqual([40, 60, 80, 100, 120]);
    expect(messyRes.tga!.massPct[3]).toBeCloseTo(100, 6);
  });

  it('6. Cobertura de derivada Savitzky-Golay não uniforme, registro modular e adaptadores de tabela (TSV/LaTeX)', () => {
    expect(techniqueRegistry.has('thermal')).toBe(true);

    // Derivada Savitzky-Golay em malha não uniforme recupera exatamente p'(x) de polinômio cúbico
    const xNonUniform = [0, 0.3, 0.9, 1.4, 2.2, 3.1, 4.0, 5.2, 6.1, 7.5, 8.8];
    const yCubic = xNonUniform.map((x) => 0.4 * x ** 3 - 1.5 * x ** 2 + 2.2 * x - 3);
    const dyExact = xNonUniform.map((x) => 1.2 * x ** 2 - 3.0 * x + 2.2);
    const dyNum = savitzkyGolayDerivative(xNonUniform, yCubic, 5, 3);
    for (let i = 0; i < xNonUniform.length; i += 1) {
      expect(dyNum[i]).toBeCloseTo(dyExact[i], 8);
    }

    // Tabelas TGA e DSC para Word/Excel/LaTeX
    const tempTga = buildGrid(30, 700, 2);
    const resTga = computeThermal(
      {
        rawTemperature: tempTga,
        rawSignal: tempTga.map((T) => 20 + 80 / (1 + Math.exp((T - 400) / 10))),
      },
      { mode: 'tga' },
    );
    const tgaStepsTab = buildTgaStepsTableData('PP_Carga', resTga);
    const tgaSummaryTab = buildTgaSummaryTableData('PP_Carga', resTga);
    expect(buildTsvTable(tgaStepsTab)).toContain('T_onset (°C)');
    expect(buildLatexTable(tgaStepsTab)).toContain('\\begin{table}');
    expect(buildLatexTable(tgaSummaryTab)).toContain('Resíduo final');

    const tempDsc = buildGrid(30, 280, 0.5);
    const resDsc = computeThermal(
      {
        rawTemperature: tempDsc,
        rawSignal: tempDsc.map(
          (T) =>
            0.05 * 0.5 * (1 + Math.tanh((T - 75) / 4)) +
            gaussianPeak(T, 240, 50 / 6, 5),
        ),
      },
      { mode: 'dsc', enthalpy100JPerG: 140 },
    );
    const dscEventsTab = buildDscEventsTableData('PET_Filme', resDsc);
    const dscSummaryTab = buildDscSummaryTableData('PET_Filme', resDsc);
    const dscTsv = buildTsvTable(dscEventsTab);
    expect(dscTsv).toContain('Transição vítrea (Tg)');
    expect(dscTsv).toContain('Fusão (Tm)');
    expect(buildLatexTable(dscSummaryTab)).toContain('\\toprule');
  });

  it('7. guessThermalColumns ignora coluna de Tempo e seleciona Temperatura (°C) e Massa (mg) + dupla fusão DSC sem falso exotérmico', () => {
    const csv3Cols = [
      'Tempo (min);Temperatura (°C);Massa (mg)',
      '0,0;30,0;10,00',
      '1,0;40,0;9,98',
      '2,0;50,0;9,95',
      '3,0;60,0;9,92',
      '4,0;70,0;9,90',
    ].join('\n');

    const parsed = parseTabularData(csv3Cols, { fileName: 'tga_3col.csv' });
    const guessed = guessThermalColumns(parsed);
    expect(guessed.xColIndex).toBe(1);
    expect(guessed.yColIndex).toBe(2);
    expect(guessed.detectedModeHint).toBe('tga');

    // Dupla fusão endotérmica sobreposta (235 °C e 255 °C): não deve gerar falso pico exotérmico no vale
    const tempDsc = buildGrid(150, 290, 0.5);
    const doubleMelt = tempDsc.map(
      (T) =>
        0.02 +
        gaussianPeak(T, 235, 25 / 6, 4.5) +
        gaussianPeak(T, 255, 35 / 6, 4.5),
    );
    const resDouble = computeThermal(
      { rawTemperature: tempDsc, rawSignal: doubleMelt },
      { mode: 'dsc', heatFlowConvention: 'exo_down', detectTg: true },
    );
    expect(resDouble.dsc!.peaks.every((p) => p.type === 'endothermic')).toBe(true);
    expect(resDouble.dsc!.peaks.length).toBe(2);

    // Cenário completo: Tg ~ 62 °C, Tcc ~ 105 °C e dupla fusão (152 °C e 168 °C)
    const tempBoss = buildGrid(25, 220, 0.5);
    const bossSignal = tempBoss.map((T) => {
      const base = 0.01 + 0.0003 * (T - 25);
      const tg = 0.07 * 0.5 * (1 + Math.tanh((T - 62) / 3.5));
      const tcc = -gaussianPeak(T, 105, 18 / 6, 5.5);
      const tm1 = gaussianPeak(T, 152, 22 / 6, 4.5);
      const tm2 = gaussianPeak(T, 168, 34 / 6, 4.5);
      return base + tg + tcc + tm1 + tm2;
    });
    const resBoss = computeThermal(
      { rawTemperature: tempBoss, rawSignal: bossSignal },
      { mode: 'dsc', heatFlowConvention: 'exo_down', heatingRateCPerMin: 10, detectTg: true },
    );

    expect(resBoss.dsc!.primaryTg).not.toBeNull();
    expect(Math.abs(resBoss.dsc!.primaryTg!.tMidC - 62)).toBeLessThan(3);

    const endoBoss = resBoss.dsc!.peaks.filter((p) => p.type === 'endothermic');
    const exoBoss = resBoss.dsc!.peaks.filter((p) => p.type === 'exothermic');
    expect(exoBoss).toHaveLength(1);
    expect(Math.abs(exoBoss[0].tPeakC - 105)).toBeLessThan(2);
    expect(endoBoss).toHaveLength(2);
    expect(Math.abs(endoBoss[0].tPeakC - 152)).toBeLessThan(2);
    expect(Math.abs(endoBoss[1].tPeakC - 168)).toBeLessThan(2);
    expect(endoBoss[0].tEndC).toBeCloseTo(endoBoss[1].tStartC, 6);

    // Convenção exo_up (+) com linha de base inclinada/curvada + Tg moderada + Tcc + Tm
    const exoUpCurved = tempBoss.map((T) => {
      const base = 0.05 - 0.0012 * (T - 25) - 0.000004 * (T - 25) ** 2;
      const tgEndoDown = -0.04 * 0.5 * (1 + Math.tanh((T - 65) / 4));
      const tccExoUp = gaussianPeak(T, 110, 20 / 6, 5);
      const tmEndoDown = -gaussianPeak(T, 165, 45 / 6, 5);
      return base + tgEndoDown + tccExoUp + tmEndoDown;
    });
    const resExoUp = computeThermal(
      { rawTemperature: tempBoss, rawSignal: exoUpCurved },
      { mode: 'dsc', heatFlowConvention: 'exo_up', heatingRateCPerMin: 10, detectTg: true },
    );
    expect(resExoUp.dsc!.primaryTg).not.toBeNull();
    expect(Math.abs(resExoUp.dsc!.primaryTg!.tMidC - 65)).toBeLessThan(3);
    expect(resExoUp.dsc!.peaks.some((p) => p.type === 'exothermic')).toBe(true);
    expect(resExoUp.dsc!.peaks.some((p) => p.type === 'endothermic')).toBe(true);
  });

  it('8. TGA em mg com rawSignal[0] <= 0 usa m0Candidate positivo como initialMassMg e evita massLossMg <= 0', () => {
    const tempC = buildGrid(30, 700, 2);
    const massMg = tempC.map((T, idx) => {
      if (idx === 0) return -0.25; // artefato inicial de tara <= 0
      return 2.0 + 8.0 / (1 + Math.exp((T - 400) / 10));
    });
    const maxY = Math.max(...massMg);

    const res = computeThermal(
      { rawTemperature: tempC, rawSignal: massMg },
      { mode: 'tga', massUnit: 'mg' },
    );

    const tga = res.tga!;
    expect(tga.detectedMassUnit).toBe('mg');
    expect(tga.initialMassMg).toBeCloseTo(maxY, 9);
    expect(tga.initialMassMg as number).toBeGreaterThan(0);
    expect(tga.steps.length).toBeGreaterThanOrEqual(1);
    for (const step of tga.steps) {
      expect(step.massLossMg).not.toBeNull();
      expect(step.massLossMg as number).toBeGreaterThan(0);
      expect(step.massLossMg as number).toBeCloseTo(
        (step.massLossPct / 100) * (tga.initialMassMg as number),
        6,
      );
    }
  });

  it('9. TGA com estabilização isotérmica inicial ruidosa (27,0–27,2 °C) não gera spike artificial na DTG e detecta perda real de ~6% entre 55 °C e 125 °C', () => {
    const rng = createRng(27100);
    const rawTemperature: number[] = [];
    const rawSignal: number[] = [];

    // ~20 pontos oscilando em 27,0–27,2 °C com pequena deriva de massa
    for (let i = 0; i < 20; i += 1) {
      const tOsc = 27.1 + 0.08 * Math.sin(i * 1.1) + (rng() - 0.5) * 0.04;
      const mDrift = 100.0 - 0.005 * i + gaussianNoise(rng, 0.01);
      rawTemperature.push(tOsc);
      rawSignal.push(mDrift);
    }

    // Rampa de aquecimento de 28 °C a 250 °C com perda real de ~6,0% entre 55 °C e 125 °C (total ~6,1%)
    const rampT = buildGrid(28, 250, 1);
    for (const T of rampT) {
      const stepLoss = 6.0 / (1 + Math.exp((T - 90) / 10));
      rawTemperature.push(T);
      rawSignal.push(93.9 + stepLoss + gaussianNoise(rng, 0.015));
    }

    const res = computeThermal(
      { rawTemperature, rawSignal, sampleName: 'Amostra_Isotermica_Inicial' },
      { mode: 'tga', minStepMassLossPct: 2.0 },
    );

    const tga = res.tga!;
    expect(tga.dtgPctPerC.every(Number.isFinite)).toBe(true);

    // Pico máximo de |DTG| e de perda (-DTG) deve estar na faixa física da decomposição (55–125 °C)
    let maxAbsIdx = 0;
    let maxLossIdx = 0;
    let maxDtgLowT = 0;
    for (let i = 0; i < res.temperatureC.length; i += 1) {
      const absDtg = Math.abs(tga.dtgPctPerC[i]);
      const lossDtg = -tga.dtgPctPerC[i];
      if (absDtg > Math.abs(tga.dtgPctPerC[maxAbsIdx])) maxAbsIdx = i;
      if (lossDtg > -tga.dtgPctPerC[maxLossIdx]) maxLossIdx = i;
      if (res.temperatureC[i] <= 30 && absDtg > maxDtgLowT) {
        maxDtgLowT = absDtg;
      }
    }

    expect(res.temperatureC[maxAbsIdx]).toBeGreaterThanOrEqual(55);
    expect(res.temperatureC[maxAbsIdx]).toBeLessThanOrEqual(125);
    expect(res.temperatureC[maxLossIdx]).toBeGreaterThanOrEqual(55);
    expect(res.temperatureC[maxLossIdx]).toBeLessThanOrEqual(125);
    expect(maxDtgLowT).toBeLessThan(Math.abs(tga.dtgPctPerC[maxLossIdx]));
    expect(maxDtgLowT).toBeLessThan(0.5);

    expect(tga.steps.length).toBeGreaterThanOrEqual(1);
    const mainStep = tga.steps[0];
    expect(mainStep.tPeakDtgC).toBeGreaterThanOrEqual(55);
    expect(mainStep.tPeakDtgC).toBeLessThanOrEqual(125);
    expect(mainStep.massLossPct).toBeGreaterThan(4.5);
    expect(mainStep.massLossPct).toBeLessThan(7.5);
  });
});
