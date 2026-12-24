import { describe, expect, it } from 'vitest';
import {
  buildElectromagComparisonLatex,
  buildElectromagComparisonTsv,
  buildElectromagDetailsLatex,
  buildElectromagDetailsTsv,
  buildElectromagMaterialsMethodsText,
  buildElectromagProcessedCsv,
  computeElectromag,
  ELECTROMAG_SAMPLE_PRESETS,
  electromagModule,
} from './index.ts';

describe('Módulo Propriedades Elétricas & Magnéticas (electromag)', () => {
  it('expõe metadados e metodologia completos no TechniqueModule', () => {
    expect(electromagModule.id).toBe('electromag');
    expect(electromagModule.methodology.formulas.length).toBeGreaterThanOrEqual(5);
    expect(electromagModule.methodology.references.length).toBeGreaterThanOrEqual(3);
    expect(ELECTROMAG_SAMPLE_PRESETS).toHaveLength(4);
  });

  // ==========================================================================
  // Modo 1A: Curva I–V Ôhmico
  // ==========================================================================
  it('recupera R, G, ρ, σ e R² no preset de Condutor Ôhmico', () => {
    const preset = ELECTROMAG_SAMPLE_PRESETS[0];
    const res = computeElectromag(preset.input, preset.params);

    expect(res.mode).toBe('iv_curve');
    expect(res.ivCurve).not.toBeNull();
    const iv = res.ivCurve!;
    expect(iv.valid).toBe(true);
    expect(iv.ivModel).toBe('ohmic');
    expect(iv.resistanceOhm).not.toBeNull();
    expect(iv.resistanceOhm!).toBeCloseTo(12.51, 1);
    expect(Math.abs(iv.resistanceOhm! - 12.51)).toBeLessThanOrEqual(0.02);
    expect(iv.conductanceS! * 1e3).toBeCloseTo(79.95, 1);
    expect(Math.abs(iv.resistivityOhmCm! - 2.5)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(iv.conductivitySCm! - 0.4)).toBeLessThanOrEqual(0.002);
    expect(iv.r2).toBeGreaterThan(0.9999);
    expect(res.warnings).toHaveLength(0);
  });

  it('converte corretamente unidades mV e uA no modo I–V ôhmico', () => {
    // R = 1000 Ohm => 100 mV -> 100 uA
    const res = computeElectromag(
      {
        ivPoints: [
          { voltage: 0, current: 0 },
          { voltage: 100, current: 100 },
          { voltage: 200, current: 200 },
          { voltage: 300, current: 300 },
        ],
      },
      {
        mode: 'iv_curve',
        ivModel: 'ohmic',
        voltageUnit: 'mV',
        currentUnit: 'uA',
        sampleLengthCm: 1.0,
        sampleAreaCm2: 1.0,
      },
    );
    expect(res.ivCurve!.valid).toBe(true);
    expect(res.ivCurve!.resistanceOhm!).toBeCloseTo(1000, 6);
    expect(res.ivCurve!.resistivityOhmCm!).toBeCloseTo(1000, 6);
    expect(res.ivCurve!.conductivitySCm!).toBeCloseTo(1e-3, 8);
  });

  // ==========================================================================
  // Modo 1B: Curva I–V Varistor ZnO
  // ==========================================================================
  it('recupera α, V_1mA e E_b no preset de Varistor Cerâmico de ZnO', () => {
    const preset = ELECTROMAG_SAMPLE_PRESETS[1];
    const res = computeElectromag(preset.input, preset.params);

    expect(res.mode).toBe('iv_curve');
    const iv = res.ivCurve!;
    expect(iv.valid).toBe(true);
    expect(iv.ivModel).toBe('varistor');
    expect(iv.fitPointCount).toBe(11);
    expect(Math.abs(iv.alpha! - 25.0)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(iv.breakdownVoltageV! - 180.0)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(iv.breakdownFieldVmm! - 90.0)).toBeLessThanOrEqual(0.1);
    expect(iv.r2).toBeGreaterThan(0.9999);
    expect(res.warnings).toHaveLength(0);
  });

  // ==========================================================================
  // Modo 2: Condutividade Arrhenius (YSZ)
  // ==========================================================================
  it('recupera E_a = 0,850 eV (81,99 kJ/mol) no modo sigma_T e ~0,786 eV no modo sigma para YSZ', () => {
    const preset = ELECTROMAG_SAMPLE_PRESETS[2];

    const resSigmaT = computeElectromag(preset.input, {
      ...preset.params,
      arrheniusForm: 'sigma_T',
    });
    const arT = resSigmaT.arrheniusCond!;
    expect(arT.valid).toBe(true);
    expect(Math.abs(arT.activationEnergyEv - 0.85)).toBeLessThanOrEqual(0.002);
    expect(Math.abs(arT.activationEnergyKjMol - 81.99)).toBeLessThanOrEqual(0.2);
    expect(arT.preExponentialSigma0).toBeGreaterThan(2.4e5);
    expect(arT.preExponentialSigma0).toBeLessThan(2.6e5);
    expect(arT.r2).toBeGreaterThan(0.9999);
    expect(resSigmaT.warnings).toHaveLength(0);

    const resSigma = computeElectromag(preset.input, {
      ...preset.params,
      arrheniusForm: 'sigma',
    });
    const arS = resSigma.arrheniusCond!;
    expect(arS.valid).toBe(true);
    expect(Math.abs(arS.activationEnergyEv - 0.786)).toBeLessThanOrEqual(0.005);
    expect(arS.preExponentialUnit).toBe('S/cm');
  });

  // ==========================================================================
  // Modo 3: Laço de Histerese Magnética M–H
  // ==========================================================================
  it('preserva estritamente a ordem do laço e recupera M_s, M_r, H_c, S e área na Ferrita M–H', () => {
    const preset = ELECTROMAG_SAMPLE_PRESETS[3];
    const res = computeElectromag(preset.input, preset.params);

    expect(res.mode).toBe('hysteresis_mh');
    expect(res.wasSorted).toBe(false);
    expect(res.pointCount).toBe(121);

    const hy = res.hysteresisMH!;
    expect(hy.valid).toBe(true);
    // Verifica preservação estrita da sequência do laço (3000 -> -3000 -> 3000)
    expect(hy.points[0].field).toBe(3000);
    expect(hy.points[60].field).toBe(-3000);
    expect(hy.points[120].field).toBe(3000);

    expect(Math.abs(hy.ms - 80.0)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(hy.mr! - 44.37)).toBeLessThanOrEqual(0.1);
    expect(Math.abs(hy.hc! - 250.0)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(hy.squarenessRatio! - 0.5546)).toBeLessThanOrEqual(0.002);
    expect(Math.abs(hy.loopArea - 80000)).toBeLessThanOrEqual(50);
    expect(hy.classification).toBe('hard');
    expect(res.warnings).toHaveLength(0);
  });

  it('classifica corretamente material magnético mole em kA/m', () => {
    // H_c = 0.2 kA/m (~2.51 Oe < 12.5 Oe -> soft)
    const res = computeElectromag(
      {
        hysteresisPoints: [
          { field: 2, magnetization: 10 },
          { field: 0, magnetization: 5 },
          { field: -0.2, magnetization: 0 },
          { field: -2, magnetization: -10 },
          { field: 0, magnetization: -5 },
          { field: 0.2, magnetization: 0 },
          { field: 2, magnetization: 10 },
          { field: 1.5, magnetization: 9 },
          { field: -1.5, magnetization: -9 },
          { field: 2, magnetization: 10 },
        ],
      },
      { mode: 'hysteresis_mh', fieldUnit: 'kA/m', magUnit: 'emu/g' },
    );
    expect(res.hysteresisMH!.classification).toBe('soft');
    expect(res.hysteresisMH!.hc!).toBeCloseTo(0.2, 4);
  });

  // ==========================================================================
  // Diagnósticos
  // ==========================================================================
  it('emite alertas de diagnóstico para curva não-ôhmica, condução metálica e laço incompleto', () => {
    // 1. Curva de varistor avaliada no modo ôhmico -> R² baixo
    const varistorPreset = ELECTROMAG_SAMPLE_PRESETS[1];
    const nonOhmicRes = computeElectromag(varistorPreset.input, {
      mode: 'iv_curve',
      ivModel: 'ohmic',
    });
    expect(
      nonOhmicRes.warnings.some((w) => w.code === 'IV_OHMIC_LOW_R2'),
    ).toBe(true);

    // 2. Comportamento metálico (σ diminui com T -> E_a < 0)
    const metallicRes = computeElectromag(
      {
        arrheniusPoints: [
          { temp: 25, conductivity: 5.8e5 },
          { temp: 100, conductivity: 4.5e5 },
          { temp: 200, conductivity: 3.4e5 },
          { temp: 300, conductivity: 2.7e5 },
        ],
      },
      {
        mode: 'arrhenius_cond',
        tempUnit: 'C',
        condUnit: 'S/cm',
        arrheniusForm: 'sigma',
      },
    );
    expect(metallicRes.arrheniusCond!.activationEnergyEv).toBeLessThan(0);
    expect(
      metallicRes.warnings.some((w) => w.code === 'ARRHENIUS_NON_POSITIVE_EA'),
    ).toBe(true);

    // 3. Curva virgem / laço incompleto (sem cruzamento de H = 0 ou M = 0)
    const virginRes = computeElectromag(
      {
        hysteresisPoints: [
          { field: 100, magnetization: 10 },
          { field: 200, magnetization: 25 },
          { field: 400, magnetization: 50 },
          { field: 800, magnetization: 70 },
          { field: 1500, magnetization: 79 },
        ],
      },
      { mode: 'hysteresis_mh', fieldUnit: 'Oe', magUnit: 'emu/g' },
    );
    expect(
      virginRes.warnings.some((w) => w.code === 'INCOMPLETE_HYSTERESIS_LOOP'),
    ).toBe(true);
    expect(
      virginRes.warnings.some((w) => w.code === 'HYSTERESIS_INSUFFICIENT_POINTS'),
    ).toBe(true);
  });

  it('emite INCOMPLETE_HYSTERESIS_LOOP para curva virgem partindo de (0, 0) até (3000, 75)', () => {
    const res = computeElectromag(
      {
        hysteresisPoints: [
          { field: 0, magnetization: 0 },
          { field: 200, magnetization: 18 },
          { field: 500, magnetization: 40 },
          { field: 800, magnetization: 55 },
          { field: 1200, magnetization: 64 },
          { field: 1600, magnetization: 69 },
          { field: 2000, magnetization: 72 },
          { field: 2400, magnetization: 73.5 },
          { field: 2700, magnetization: 74.4 },
          { field: 3000, magnetization: 75 },
        ],
      },
      { mode: 'hysteresis_mh', fieldUnit: 'Oe', magUnit: 'emu/g' },
    );
    expect(res.hysteresisMH!.valid).toBe(true);
    expect(
      res.warnings.some((w) => w.code === 'INCOMPLETE_HYSTERESIS_LOOP'),
    ).toBe(true);
  });

  // ==========================================================================
  // Exportações (CSV #, TSV, LaTeX, Materiais e Métodos)
  // ==========================================================================
  it('gera CSV #, TSV, LaTeX e texto Materiais e Métodos sem undefined ou NaN para todos os presets', () => {
    const entries = ELECTROMAG_SAMPLE_PRESETS.map((preset) => {
      const result = computeElectromag(preset.input, preset.params);

      const csv = buildElectromagProcessedCsv(preset.name, result, 'pt-BR');
      const tsv = buildElectromagDetailsTsv(preset.name, result);
      const latex = buildElectromagDetailsLatex(preset.name, result);
      const methods = buildElectromagMaterialsMethodsText(preset.name, result);

      expect(csv).toContain('# PlotMat');
      expect(csv).not.toContain('undefined');
      expect(csv).not.toContain('NaN');

      expect(tsv).toContain('\t');
      expect(tsv).not.toContain('undefined');
      expect(tsv).not.toContain('NaN');

      expect(latex).toContain('\\toprule');
      expect(latex).toContain('\\midrule');
      expect(latex).toContain('\\bottomrule');
      expect(latex).not.toContain('undefined');
      expect(latex).not.toContain('NaN');

      expect(methods.length).toBeGreaterThan(80);
      expect(methods).not.toContain('undefined');
      expect(methods).not.toContain('NaN');

      return { sampleName: preset.name, result };
    });

    const compTsv = buildElectromagComparisonTsv(entries);
    const compLatex = buildElectromagComparisonLatex(entries);
    expect(compTsv).not.toContain('undefined');
    expect(compTsv).not.toContain('NaN');
    expect(compLatex).toContain('\\toprule');
    expect(compLatex).not.toContain('undefined');
    expect(compLatex).not.toContain('NaN');
  });
});
