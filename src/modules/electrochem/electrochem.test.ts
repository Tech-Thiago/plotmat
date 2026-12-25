import { describe, expect, it } from 'vitest';
import {
  buildElectrochemComparisonLatex,
  buildElectrochemComparisonTsv,
  buildElectrochemDetailsLatex,
  buildElectrochemDetailsTsv,
  buildElectrochemMaterialsMethodsText,
  buildElectrochemProcessedCsv,
  computeElectrochem,
  ELECTROCHEM_SAMPLE_PRESETS,
  electrochemModule,
  evaluateRandlesCpe,
  MM_YR_TO_MPY,
  type EisPoint,
  type PolarizationPoint,
} from './index.ts';

describe('Módulo Corrosão & Eletroquímica (electrochem)', () => {
  const tafelPreset = ELECTROCHEM_SAMPLE_PRESETS.find((p) => p.mode === 'tafel')!;
  const pittingPreset = ELECTROCHEM_SAMPLE_PRESETS.find(
    (p) => p.mode === 'pitting',
  )!;
  const eisPreset = ELECTROCHEM_SAMPLE_PRESETS.find(
    (p) => p.mode === 'eis_randles',
  )!;

  describe('Modo 1 — Extrapolação de Tafel (ASTM G102 / G59)', () => {
    it('recupera E_corr, i_corr, beta_a, beta_c, R_p e CR do preset SAE 1020', () => {
      const res = electrochemModule.compute(
        { tafelPoints: tafelPreset.tafelPoints, sampleName: tafelPreset.name },
        tafelPreset.params,
      );

      expect(res.mode).toBe('tafel');
      expect(res.pointCount).toBe(46);
      expect(res.tafel).not.toBeNull();
      const tf = res.tafel!;
      expect(tf.valid).toBe(true);

      expect(tf.eCorrV).toBeCloseTo(-0.62, 2);
      expect(Math.abs(tf.eCorrV - -0.62)).toBeLessThanOrEqual(0.005);
      expect(Math.abs(tf.iCorrUaCm2 - 25.0)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(tf.betaAMvPerDec - 65.0)).toBeLessThanOrEqual(3.0);
      expect(Math.abs(tf.betaCMvPerDec - 120.0)).toBeLessThanOrEqual(4.0);
      expect(tf.polarizationResistanceOhmCm2).toBeGreaterThanOrEqual(725);
      expect(tf.polarizationResistanceOhmCm2).toBeLessThanOrEqual(760);
      expect(Math.abs(tf.corrosionRateMmYr - 0.285)).toBeLessThanOrEqual(0.02);
      expect(tf.corrosionRateMpy).toBeCloseTo(
        tf.corrosionRateMmYr * MM_YR_TO_MPY,
        4,
      );
      expect(tf.anodicFit!.r2).toBeGreaterThan(0.99);
      expect(tf.cathodicFit!.r2).toBeGreaterThan(0.99);
      expect(tf.cathodicLinePoints.length).toBeGreaterThan(10);
      expect(tf.anodicLinePoints.length).toBeGreaterThan(10);
      expect(res.warnings).toHaveLength(0);
    });

    it('converte corretamente unidades mV e mA/cm2 produzindo resultado idêntico', () => {
      const convertedPoints: PolarizationPoint[] = (
        tafelPreset.tafelPoints ?? []
      ).map((p) => ({
        potential: p.potential * 1000,
        currentDensity: p.currentDensity / 1000,
      }));

      const resRef = computeElectrochem(
        { tafelPoints: tafelPreset.tafelPoints },
        tafelPreset.params,
      );
      const resConv = computeElectrochem(
        { tafelPoints: convertedPoints.reverse() },
        {
          ...tafelPreset.params,
          potentialUnit: 'mV',
          currentUnit: 'mA/cm2',
        },
      );

      expect(resConv.wasSorted).toBe(true);
      expect(resConv.tafel!.valid).toBe(true);
      expect(resConv.tafel!.eCorrV).toBeCloseTo(resRef.tafel!.eCorrV, 6);
      expect(resConv.tafel!.iCorrUaCm2).toBeCloseTo(resRef.tafel!.iCorrUaCm2, 6);
      expect(resConv.tafel!.corrosionRateMmYr).toBeCloseTo(
        resRef.tafel!.corrosionRateMmYr,
        6,
      );
    });

    it('emite diagnóstico quando R² dos ramos de Tafel é baixo (< 0,95)', () => {
      const noisyPoints: PolarizationPoint[] = (
        tafelPreset.tafelPoints ?? []
      ).map((p, idx) => {
        // Introduz perturbação forte dentro das janelas para degradar R²
        const factor = idx % 2 === 0 ? 3.5 : 0.25;
        return {
          potential: p.potential,
          currentDensity: p.currentDensity * factor,
        };
      });

      const res = computeElectrochem(
        { tafelPoints: noisyPoints },
        tafelPreset.params,
      );

      expect(res.tafel!.valid).toBe(true);
      const codes = res.warnings.map((w) => w.code);
      expect(
        codes.includes('TAFEL_LOW_R2_ANODIC') ||
          codes.includes('TAFEL_LOW_R2_CATHODIC'),
      ).toBe(true);
    });
  });

  describe('Modo 2 — Polarização Potenciodinâmica — Passivação e Pite (ASTM G61)', () => {
    it('recupera E_corr, i_pass, E_pit e Delta_E_pass do preset AISI 304', () => {
      const res = computeElectrochem(
        {
          pittingPoints: pittingPreset.pittingPoints,
          sampleName: pittingPreset.name,
        },
        pittingPreset.params,
      );

      expect(res.mode).toBe('pitting');
      expect(res.pointCount).toBe(25);
      const pt = res.pitting!;
      expect(pt.valid).toBe(true);

      expect(Math.abs(pt.eCorrV - -0.25)).toBeLessThanOrEqual(0.005);
      expect(pt.iPassMedianUaCm2).not.toBeNull();
      expect(Math.abs(pt.iPassMedianUaCm2! - 2.1)).toBeLessThanOrEqual(0.5);
      expect(pt.ePitV).not.toBeNull();
      expect(Math.abs(pt.ePitV! - 0.321)).toBeLessThanOrEqual(0.005);
      expect(pt.passiveRangeV).not.toBeNull();
      expect(Math.abs(pt.passiveRangeV! - 0.571)).toBeLessThanOrEqual(0.01);
      expect(res.warnings).toHaveLength(0);
    });

    it('emite NO_PITTING_BREAKDOWN quando a corrente nunca atinge o limiar de pite', () => {
      const passiveOnly: PolarizationPoint[] = [
        { potential: -0.4, currentDensity: -40 },
        { potential: -0.3, currentDensity: -10 },
        { potential: -0.25, currentDensity: 0 },
        { potential: -0.1, currentDensity: 2.0 },
        { potential: 0.0, currentDensity: 2.2 },
        { potential: 0.2, currentDensity: 2.5 },
        { potential: 0.4, currentDensity: 3.1 },
      ];

      const res = computeElectrochem(
        { pittingPoints: passiveOnly },
        { mode: 'pitting', pittingThresholdUaCm2: 100 },
      );

      expect(res.pitting!.valid).toBe(true);
      expect(res.pitting!.ePitV).toBeNull();
      expect(res.pitting!.passiveRangeV).toBeNull();
      expect(res.warnings.some((w) => w.code === 'NO_PITTING_BREAKDOWN')).toBe(
        true,
      );
    });
  });

  describe('Modo 3 — EIS Nyquist & Bode / Randles-CPE (CNLS-LM)', () => {
    it('converge e recupera R_s, R_ct, Q, n, f_max e C_eff do preset Randles-CPE', () => {
      const res = computeElectrochem(
        { eisPoints: eisPreset.eisPoints, sampleName: eisPreset.name },
        eisPreset.params,
      );

      expect(res.mode).toBe('eis_randles');
      expect(res.pointCount).toBe(36);
      const eis = res.eisRandles!;
      expect(eis.valid).toBe(true);
      expect(eis.converged).toBe(true);

      expect(Math.abs(eis.rs - 25.0)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(eis.rct - 850.0)).toBeLessThanOrEqual(5.0);
      expect(Math.abs(eis.q - 4.5e-5) / 4.5e-5).toBeLessThanOrEqual(0.05);
      expect(Math.abs(eis.n - 0.88)).toBeLessThanOrEqual(0.005);
      expect(Math.abs(eis.fMaxHz - 6.49)).toBeLessThanOrEqual(0.2);
      expect(Math.abs(eis.cEffUfCm2 - 28.8)).toBeLessThanOrEqual(1.0);
      expect(eis.r2Complex).toBeGreaterThan(0.999);
      expect(eis.relErrorPct).toBeLessThan(0.5);
      expect(eis.curvePoints).toHaveLength(120);
      expect(res.warnings).toHaveLength(0);
    });

    it('suporta convenção zImSignConvention = "inverted" (-Z\'\' > 0 na entrada)', () => {
      const invertedPoints: EisPoint[] = (eisPreset.eisPoints ?? []).map((p) => ({
        freqHz: p.freqHz,
        zReal: p.zReal,
        zImag: -p.zImag,
      }));

      const res = computeElectrochem(
        { eisPoints: invertedPoints.reverse() },
        {
          ...eisPreset.params,
          zImSignConvention: 'inverted',
        },
      );

      expect(res.wasSorted).toBe(true);
      const eis = res.eisRandles!;
      expect(eis.valid).toBe(true);
      expect(eis.converged).toBe(true);
      expect(Math.abs(eis.rs - 25.0)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(eis.rct - 850.0)).toBeLessThanOrEqual(5.0);
      expect(Math.abs(eis.n - 0.88)).toBeLessThanOrEqual(0.005);
      // Internamente Z'' é normalizado para negativo no quadrante capacitivo
      expect(eis.points.some((p) => p.zImag < 0 && p.negZImag > 0)).toBe(true);
    });

    it('ajusta capacitor ideal (useCpe = false, n fixo em 1,0)', () => {
      const rsTrue = 15.0;
      const rctTrue = 500.0;
      const cdlTrue = 2.0e-5; // 20 uF/cm2
      const idealPoints: EisPoint[] = [];
      for (let k = 0; k < 30; k++) {
        const logF = 5 - (k / 29) * 6; // 100 kHz -> 0.1 Hz
        const freqHz = Math.pow(10, logF);
        const { zReal, zImag } = evaluateRandlesCpe(
          2 * Math.PI * freqHz,
          rsTrue,
          rctTrue,
          cdlTrue,
          1.0,
        );
        idealPoints.push({ freqHz, zReal, zImag });
      }

      const res = computeElectrochem(
        { eisPoints: idealPoints },
        { mode: 'eis_randles', useCpe: false },
      );

      const eis = res.eisRandles!;
      expect(eis.valid).toBe(true);
      expect(eis.converged).toBe(true);
      expect(eis.n).toBe(1.0);
      expect(eis.nStdErr).toBe(0);
      expect(Math.abs(eis.rs - rsTrue)).toBeLessThan(0.1);
      expect(Math.abs(eis.rct - rctTrue)).toBeLessThan(1.0);
      expect(Math.abs(eis.cEffUfCm2 - 20.0)).toBeLessThan(0.2);
    });

    it('emite diagnóstico EIS_LOW_CPE_EXPONENT quando n < 0,70', () => {
      const depressedPoints: EisPoint[] = [];
      for (let k = 0; k < 30; k++) {
        const logF = 5 - (k / 29) * 6;
        const freqHz = Math.pow(10, logF);
        const { zReal, zImag } = evaluateRandlesCpe(
          2 * Math.PI * freqHz,
          20.0,
          600.0,
          1.2e-4,
          0.62,
        );
        depressedPoints.push({ freqHz, zReal, zImag });
      }

      const res = computeElectrochem(
        { eisPoints: depressedPoints },
        { mode: 'eis_randles', useCpe: true },
      );

      expect(res.eisRandles!.valid).toBe(true);
      expect(res.eisRandles!.n).toBeCloseTo(0.62, 2);
      expect(res.warnings.some((w) => w.code === 'EIS_LOW_CPE_EXPONENT')).toBe(
        true,
      );
    });
  });

  describe('Exportações (CSV #, TSV, LaTeX, Materiais e Métodos)', () => {
    it('gera CSV #, TSV, LaTeX booktabs e Materiais e Métodos sem undefined ou NaN para os 3 modos', () => {
      const resTafel = computeElectrochem(
        { tafelPoints: tafelPreset.tafelPoints },
        tafelPreset.params,
      );
      const resPitting = computeElectrochem(
        { pittingPoints: pittingPreset.pittingPoints },
        pittingPreset.params,
      );
      const resEis = computeElectrochem(
        { eisPoints: eisPreset.eisPoints },
        eisPreset.params,
      );

      const cases = [
        { name: tafelPreset.name, result: resTafel },
        { name: pittingPreset.name, result: resPitting },
        { name: eisPreset.name, result: resEis },
      ];

      for (const { name, result } of cases) {
        const csv = buildElectrochemProcessedCsv(name, result, 'pt-BR');
        const tsv = buildElectrochemDetailsTsv(name, result);
        const latex = buildElectrochemDetailsLatex(name, result);
        const methods = buildElectrochemMaterialsMethodsText(name, result);

        expect(csv.startsWith('# PlotMat')).toBe(true);
        expect(tsv.includes('\t')).toBe(true);
        expect(latex).toContain('\\toprule');
        expect(latex).toContain('\\midrule');
        expect(latex).toContain('\\bottomrule');
        expect(methods.length).toBeGreaterThan(80);

        for (const out of [csv, tsv, latex, methods]) {
          expect(out).not.toContain('undefined');
          expect(out).not.toContain('NaN');
        }
      }

      const compTsv = buildElectrochemComparisonTsv(
        cases.map((c) => ({ sampleName: c.name, result: c.result })),
      );
      const compLatex = buildElectrochemComparisonLatex(
        cases.map((c) => ({ sampleName: c.name, result: c.result })),
      );
      expect(compTsv).not.toContain('undefined');
      expect(compTsv).not.toContain('NaN');
      expect(compLatex).toContain('\\toprule');
      expect(compLatex).not.toContain('undefined');
      expect(compLatex).not.toContain('NaN');
    });
  });
});
