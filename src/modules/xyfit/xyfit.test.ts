import { describe, expect, it } from 'vitest';
import { parseTabularData } from '../../core/parser/index.ts';
import {
  detectSingleColumnGumCsv,
  inferXyFitColumns,
  sanitizeXyFitCsvText,
} from '../../hooks/useXyFitWorkspace.ts';
import {
  buildXyFitComparisonLatex,
  buildXyFitComparisonTsv,
  buildXyFitDetailsLatex,
  buildXyFitDetailsTsv,
  buildXyFitMaterialsMethodsText,
  buildXyFitProcessedCsv,
  computeXyFit,
  studentTQuantile,
  XYFIT_SAMPLE_PRESETS,
  xyfitModule,
} from './index.ts';

describe('xyfit — studentTQuantile', () => {
  it('retorna valores precisos para 95%, 95,45% e 99% em ν finito e infinito', () => {
    expect(studentTQuantile(0.95, Infinity)).toBeCloseTo(1.96, 3);
    expect(studentTQuantile(0.9545, Infinity)).toBeCloseTo(2.0, 3);
    expect(studentTQuantile(0.99, Infinity)).toBeCloseTo(2.5758, 3);

    expect(studentTQuantile(0.95, 9)).toBeCloseTo(2.2622, 3);
    expect(studentTQuantile(0.9545, 9)).toBeCloseTo(2.3198, 3);
    expect(studentTQuantile(0.99, 10)).toBeCloseTo(3.1693, 3);
    // Interpolação em 1/ν para ν = 256 (ISO GUM paquímetro)
    expect(studentTQuantile(0.9545, 256)).toBeCloseTo(2.0095, 3);
  });
});

describe('xyfit — Regressão XY (OLS / WLS / effective_xy)', () => {
  it('Preset 1: recupera gabarito WLS Linear (Célula de Carga)', () => {
    const preset = XYFIT_SAMPLE_PRESETS[0];
    const res = xyfitModule.compute(preset.input, preset.params);

    expect(res.mode).toBe('regression');
    expect(res.pointCount).toBe(8);
    expect(res.regression).not.toBeNull();

    const reg = res.regression!;
    expect(reg.valid).toBe(true);
    expect(reg.effectiveWeighting).toBe('sigma_y');
    expect(reg.dof).toBe(6);
    expect(reg.curvePoints).toHaveLength(120);

    const paramA = reg.parameters.find((p) => p.symbol === 'a')!;
    const paramB = reg.parameters.find((p) => p.symbol === 'b')!;

    expect(Math.abs(paramA.value - 0.333)).toBeLessThan(0.005);
    expect(Math.abs(paramA.stdErr - 0.418)).toBeLessThan(0.005);
    expect(Math.abs(paramB.value - 2.494)).toBeLessThan(0.001);
    expect(Math.abs(paramB.stdErr - 0.0131)).toBeLessThan(0.0005);
    expect(Math.abs(reg.chi2Red! - 0.964)).toBeLessThan(0.005);
    expect(reg.r2).toBeGreaterThan(0.9995);
  });

  it('Preset 2: recupera gabarito WLS Quadrático (Perda de Carga vs. Vazão)', () => {
    const preset = XYFIT_SAMPLE_PRESETS[1];
    const res = computeXyFit(preset.input, preset.params);

    const reg = res.regression!;
    expect(reg.valid).toBe(true);
    expect(reg.dof).toBe(6);

    const c0 = reg.parameters.find((p) => p.symbol === 'c0')!;
    const c1 = reg.parameters.find((p) => p.symbol === 'c1')!;
    const c2 = reg.parameters.find((p) => p.symbol === 'c2')!;

    expect(Math.abs(c0.value - 1.582)).toBeLessThan(0.01);
    expect(Math.abs(c1.value - 0.732)).toBeLessThan(0.01);
    expect(Math.abs(c2.value - 0.361)).toBeLessThan(0.005);
    expect(Math.abs(reg.chi2Red! - 0.881)).toBeLessThan(0.01);
  });

  it('ajusta modelos power e exponential com recuperação exata de A e B', () => {
    // Power: y = 3.5 * x^1.8
    const xp = [1, 2, 3, 4, 5, 6];
    const yp = xp.map((x) => 3.5 * Math.pow(x, 1.8));
    const syp = yp.map((y) => 0.01 * y);
    const resPower = computeXyFit(
      { x: xp, y: yp, sigmaY: syp },
      { mode: 'regression', model: 'power', weighting: 'sigma_y' },
    );
    expect(resPower.regression!.valid).toBe(true);
    expect(resPower.regression!.parameters[0].value).toBeCloseTo(3.5, 4);
    expect(resPower.regression!.parameters[1].value).toBeCloseTo(1.8, 4);

    // Exponential: y = 12.0 * exp(-0.35 * x)
    const xe = [0, 1, 2, 3, 4, 5];
    const ye = xe.map((x) => 12.0 * Math.exp(-0.35 * x));
    const sye = ye.map((y) => 0.02 * y);
    const resExp = computeXyFit(
      { x: xe, y: ye, sigmaY: sye },
      { mode: 'regression', model: 'exponential', weighting: 'sigma_y' },
    );
    expect(resExp.regression!.valid).toBe(true);
    expect(resExp.regression!.parameters[0].value).toBeCloseTo(12.0, 4);
    expect(resExp.regression!.parameters[1].value).toBeCloseTo(-0.35, 4);
  });

  it('modo effective_xy aumenta incerteza efetiva e reduz χ² quando σ_x > 0', () => {
    const preset = XYFIT_SAMPLE_PRESETS[0];
    const resSy = computeXyFit(preset.input, {
      ...preset.params,
      weighting: 'sigma_y',
    });
    const resEff = computeXyFit(
      {
        ...preset.input,
        sigmaX: [0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3, 0.3],
      },
      {
        ...preset.params,
        weighting: 'effective_xy',
      },
    );

    const regSy = resSy.regression!;
    const regEff = resEff.regression!;
    expect(regEff.valid).toBe(true);
    expect(regEff.effectiveXyIterations).toBeGreaterThan(0);

    for (let i = 0; i < regEff.points.length; i++) {
      expect(regEff.points[i].sigmaEffective!).toBeGreaterThan(
        regSy.points[i].sigmaEffective!,
      );
    }
    expect(regEff.chi2!).toBeLessThan(regSy.chi2!);
  });

  it('emite diagnósticos para χ²_red > 2,5, outlier |z_i| > 3 e matriz singular', () => {
    // 1) χ²_red alto e outlier |z_i| > 3
    const resOutlier = computeXyFit(
      {
        x: [1, 2, 3, 4, 5, 6],
        y: [2.0, 4.0, 6.0, 15.0, 10.0, 12.0],
        sigmaY: [0.2, 0.2, 0.2, 0.2, 0.2, 0.2],
      },
      { mode: 'regression', model: 'linear', weighting: 'sigma_y' },
    );
    expect(resOutlier.regression!.chi2Red!).toBeGreaterThan(2.5);
    expect(resOutlier.regression!.outlierCount).toBeGreaterThanOrEqual(1);
    expect(resOutlier.warnings.some((w) => w.code === 'HIGH_CHI2_RED')).toBe(
      true,
    );
    expect(
      resOutlier.warnings.some((w) => w.code === 'OUTLIERS_DETECTED'),
    ).toBe(true);

    // 2) Matriz singular (todos os valores de X idênticos)
    const resSingular = computeXyFit(
      {
        x: [5, 5, 5, 5],
        y: [1, 2, 3, 4],
      },
      { mode: 'regression', model: 'linear', weighting: 'none' },
    );
    expect(resSingular.regression!.valid).toBe(false);
    expect(resSingular.warnings.some((w) => w.code === 'SINGULAR_MATRIX')).toBe(
      true,
    );
  });
});

describe('xyfit — Balanço ISO GUM (JCGM 100:2008)', () => {
  it('Preset 3: recupera gabarito do Paquímetro Digital com erro < 1%', () => {
    const preset = XYFIT_SAMPLE_PRESETS[2];
    const res = computeXyFit(preset.input, preset.params);

    expect(res.mode).toBe('gum_budget');
    const gum = res.gumBudget!;
    expect(gum.bestEstimate).toBeCloseTo(12.435, 4);
    expect(gum.typeAUncertainty).toBeCloseTo(0.005, 5);
    expect(gum.typeADof).toBe(9);
    expect(gum.combinedUncertainty).toBeCloseTo(0.01155, 4);
    expect(Math.abs(gum.effectiveDof - 256) / 256).toBeLessThan(0.01);
    expect(Math.abs(gum.expandedUncertainty - 0.0232) / 0.0232).toBeLessThan(
      0.01,
    );
    expect(gum.components).toHaveLength(3);
    const totalShare = gum.components.reduce(
      (acc, c) => acc + c.varianceSharePct,
      0,
    );
    expect(totalShare).toBeCloseTo(100, 4);
  });
});

describe('xyfit — Propagação Analítica ISO GUM', () => {
  it('Preset 4: recupera densidade de cilindro metálico ρ = 7,8101 ± 0,0168 g/cm³', () => {
    const preset = XYFIT_SAMPLE_PRESETS[3];
    const res = computeXyFit(preset.input, preset.params);

    expect(res.mode).toBe('propagation');
    const prop = res.propagation!;
    expect(prop.valid).toBe(true);
    expect(Math.abs(prop.outputValue - 7.8101)).toBeLessThan(0.001);
    expect(Math.abs(prop.combinedUncertainty - 0.0168)).toBeLessThan(0.0003);
    expect(Math.abs(prop.expandedUncertainty - 0.0336)).toBeLessThan(0.0006);
    expect(prop.dominantVariableSymbol).toBe('d');
  });

  it('suporta modelo linear_sum corretamente', () => {
    const res = computeXyFit(
      {},
      {
        mode: 'propagation',
        formulaType: 'linear_sum',
        outputName: 'Comprimento Total',
        outputSymbol: 'L',
        outputUnit: 'mm',
        constantK: 10,
        variables: [
          {
            id: 'a',
            symbol: 'L1',
            name: 'Trecho 1',
            value: 20,
            standardUncertainty: 0.3,
            coefficientOrPower: 1,
          },
          {
            id: 'b',
            symbol: 'L2',
            name: 'Trecho 2',
            value: 30,
            standardUncertainty: 0.4,
            coefficientOrPower: 1,
          },
        ],
        confidenceLevel: 0.9545,
      },
    );
    const prop = res.propagation!;
    expect(prop.valid).toBe(true);
    expect(prop.outputValue).toBeCloseTo(60, 6);
    expect(prop.combinedUncertainty).toBeCloseTo(0.5, 6);
    expect(prop.expandedUncertainty).toBeCloseTo(1.0, 3);
  });
});

describe('xyfit — Exportações (CSV #, TSV, LaTeX, Materiais e Métodos)', () => {
  it('gera CSV #, TSV, LaTeX e Materiais e Métodos sem undefined/NaN nos 3 modos', () => {
    const entries = XYFIT_SAMPLE_PRESETS.map((preset) => {
      const sampleName = preset.input.sampleName ?? preset.name;
      const result = computeXyFit(preset.input, preset.params);

      const csv = buildXyFitProcessedCsv(sampleName, result, 'pt-BR');
      const tsv = buildXyFitDetailsTsv(sampleName, result);
      const latex = buildXyFitDetailsLatex(sampleName, result);
      const methods = buildXyFitMaterialsMethodsText(sampleName, result);

      for (const output of [csv, tsv, latex, methods]) {
        expect(output.length).toBeGreaterThan(40);
        expect(output).not.toContain('undefined');
        expect(output).not.toContain('NaN');
      }

      expect(csv.startsWith('# PlotMat')).toBe(true);
      expect(latex).toContain('\\toprule');
      expect(latex).toContain('\\bottomrule');

      return { sampleName, result };
    });

    const compTsv = buildXyFitComparisonTsv(entries);
    const compLatex = buildXyFitComparisonLatex(entries);
    expect(compTsv).not.toContain('undefined');
    expect(compTsv).not.toContain('NaN');
    expect(compLatex).toContain('\\toprule');
    expect(compLatex).not.toContain('undefined');
    expect(compLatex).not.toContain('NaN');
  });
});

describe('xyfit — Leitura robusta de CSV (linhas sujas 4 colunas e CSV 1 coluna GUM)', () => {
  it('descarta linhas corrompidas em CSV de 4 colunas e infere sigma_y e sigma_x automaticamente', () => {
    const dirtyCsv = [
      '# Ensaio com linhas sujas no meio',
      'Tempo (s);Posicao (mm);sigma_y (mm);sigma_x (s)',
      '1,0;2,55;0,30;0,10',
      '2,0;4,90;0,30;0,10',
      '3,0;7,60;0,35;0,10',
      'ERRO_DAQ;12,5;0,3;0,25',
      ';NaN;0,3;0,25',
      '4,0;10,10;0,35;0,10',
      '5,0;12,45;0,40;0,10',
      '6,0;15,20;0,40;0,10',
      '7,0;17,40;0,45;0,10',
      '8,0;20,15;0,45;0,10',
      '9,0;22,35;0,50;0,10',
      '10,0;25,10;0,50;0,10',
    ].join('\n');

    const { cleanedText, droppedDirtyLines } = sanitizeXyFitCsvText(
      dirtyCsv,
      'auto',
      'auto',
      2,
    );
    expect(droppedDirtyLines).toBe(2);

    const table = parseTabularData(cleanedText, {
      fileName: '01_WLS_EffectiveXY_Sujo.csv',
    });
    expect(table.columns).toHaveLength(4);
    expect(table.rowCount).toBe(10);

    const inferred = inferXyFitColumns(table);
    expect(inferred.xColIndex).toBe(0);
    expect(inferred.yColIndex).toBe(1);
    expect(inferred.sigmaYColIndex).toBe(2);
    expect(inferred.sigmaXColIndex).toBe(3);
    expect(inferred.weighting).toBe('effective_xy');

    const res = computeXyFit(
      {
        x: table.columns[0].values,
        y: table.columns[1].values,
        sigmaY: table.columns[2].values,
        sigmaX: table.columns[3].values,
      },
      { mode: 'regression', model: 'linear', weighting: inferred.weighting },
    );
    expect(res.regression!.valid).toBe(true);
    expect(res.pointCount).toBe(10);
  });

  it('detecta CSV de 1 coluna com vírgula decimal PT-BR para o Balanço ISO GUM', () => {
    const singleColCsv = [
      'Espessura (mm)',
      '12,42',
      '12,45',
      '12,41',
      '12,44',
    ].join('\n');

    const detected = detectSingleColumnGumCsv(singleColCsv);
    expect(detected.isSingleColumn).toBe(true);
    expect(detected.headerName).toBe('Espessura');
    expect(detected.headerUnit).toBe('mm');
    expect(detected.readings).toEqual([12.42, 12.45, 12.41, 12.44]);

    const res = computeXyFit(
      {},
      {
        mode: 'gum_budget',
        measurandName: detected.headerName!,
        unit: detected.headerUnit,
        readings: detected.readings,
      },
    );
    expect(res.gumBudget!.bestEstimate).toBeCloseTo(12.43, 4);
    expect(res.gumBudget!.readingCount).toBe(4);
  });
});
