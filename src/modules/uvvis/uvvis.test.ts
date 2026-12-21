import { describe, expect, it } from 'vitest';
import { buildLatexTable, buildTsvTable } from '../../core/export/index.ts';
import { parseTabularData } from '../../core/parser/index.ts';
import {
  buildUvVisBatchTableData,
  buildUvVisCsvMetadataHeader,
  buildUvVisMaterialsMethodsText,
  buildUvVisProcessedCsv,
  buildUvVisSingleTableData,
  computeUvVis,
  computeUvVisBatchSummary,
  defaultUvVisParams,
  HC_EV_NM,
  inferUvVisQuantityFromHeader,
  UVVIS_METHODOLOGY,
  UVVIS_SAMPLE_PRESETS,
  uvvisModule,
} from './index.ts';

function generateExactDirectTaucSpectrum(
  egEv: number,
  slopeB: number,
  startNm = 200,
  endNm = 800,
  stepNm = 2,
): { wavelengthNm: number[]; absorbance: number[] } {
  const wavelengthNm: number[] = [];
  const absorbance: number[] = [];
  for (let wl = startNm; wl <= endNm; wl += stepNm) {
    const hv = HC_EV_NM / wl;
    const abs = hv > egEv ? Math.sqrt(slopeB * (hv - egEv)) / hv : 0;
    wavelengthNm.push(wl);
    absorbance.push(abs);
  }
  return { wavelengthNm, absorbance };
}

function generateExactIndirectTaucSpectrum(
  egEv: number,
  slopeB: number,
  startNm = 250,
  endNm = 850,
  stepNm = 2,
): { wavelengthNm: number[]; absorbance: number[] } {
  const wavelengthNm: number[] = [];
  const absorbance: number[] = [];
  for (let wl = startNm; wl <= endNm; wl += stepNm) {
    const hv = HC_EV_NM / wl;
    const abs = hv > egEv ? Math.pow(slopeB * (hv - egEv), 2) / hv : 0;
    wavelengthNm.push(wl);
    absorbance.push(abs);
  }
  return { wavelengthNm, absorbance };
}

describe('modules/uvvis — motor científico UV-Vis e Tauc Plot', () => {
  it('1. determina Eg = 3.20 eV exato em Tauc direto permitido (ajuste manual e automático)', () => {
    const { wavelengthNm, absorbance } = generateExactDirectTaucSpectrum(3.2, 4.0);

    const autoResult = computeUvVis(wavelengthNm, absorbance, {
      ...defaultUvVisParams,
      quantity: 'absorbance',
      taucEnabled: true,
      taucTransition: 'direct_allowed',
      taucFitRangeEv: null,
    });

    expect(autoResult.tauc).not.toBeNull();
    expect(autoResult.tauc!.isAutoRange).toBe(true);
    expect(autoResult.tauc!.exponent).toBe(2);
    expect(autoResult.tauc!.bandGapEv).toBeCloseTo(3.2, 4);
    expect(Math.abs(autoResult.tauc!.bandGapEv - 3.2)).toBeLessThanOrEqual(0.01);
    expect(autoResult.tauc!.r2).toBeGreaterThan(0.9999);
    expect(
      autoResult.warnings.some((w) => w.code === 'UVVIS_TAUC_AUTO_RANGE'),
    ).toBe(true);

    const manualResult = computeUvVis(wavelengthNm, absorbance, {
      ...defaultUvVisParams,
      quantity: 'absorbance',
      taucEnabled: true,
      taucTransition: 'direct_allowed',
      taucFitRangeEv: [3.3, 5.5],
    });

    expect(manualResult.tauc).not.toBeNull();
    expect(manualResult.tauc!.isAutoRange).toBe(false);
    expect(manualResult.tauc!.bandGapEv).toBeCloseTo(3.2, 6);
    expect(manualResult.tauc!.r2).toBeGreaterThan(0.999999);
    expect(manualResult.tauc!.extrapolationLine[0]).toEqual({
      x: manualResult.tauc!.bandGapEv,
      y: 0,
    });
  });

  it('2. determina Eg = 2.10 eV exato em Tauc indireto permitido (manual e automático)', () => {
    const { wavelengthNm, absorbance } = generateExactIndirectTaucSpectrum(2.1, 1.2);

    const autoResult = computeUvVis(wavelengthNm, absorbance, {
      ...defaultUvVisParams,
      quantity: 'absorbance',
      taucEnabled: true,
      taucTransition: 'indirect_allowed',
      taucFitRangeEv: null,
    });

    expect(autoResult.tauc).not.toBeNull();
    expect(autoResult.tauc!.exponent).toBe(0.5);
    expect(Math.abs(autoResult.tauc!.bandGapEv - 2.1)).toBeLessThanOrEqual(0.01);
    expect(autoResult.tauc!.r2).toBeGreaterThan(0.9999);

    const manualResult = computeUvVis(wavelengthNm, absorbance, {
      ...defaultUvVisParams,
      quantity: 'absorbance',
      taucEnabled: true,
      taucTransition: 'indirect_allowed',
      taucFitRangeEv: [2.2, 4.2],
    });

    expect(manualResult.tauc!.bandGapEv).toBeCloseTo(2.1, 6);
    expect(manualResult.tauc!.r2).toBeGreaterThan(0.999999);
  });

  it('3. converte refletância difusa (%R) via Kubelka-Munk F(R) e recupera Eg = 3.00 eV', () => {
    const egEv = 3.0;
    const slopeB = 5.0;
    const wavelengthNm: number[] = [];
    const reflectancePct: number[] = [];
    const expectedFR: number[] = [];

    for (let wl = 220; wl <= 700; wl += 2) {
      const hv = HC_EV_NM / wl;
      const fr = hv > egEv ? Math.sqrt(slopeB * (hv - egEv)) / hv : 1e-4;
      // Inversão exata de Kubelka-Munk F(R) = (1 - R)^2 / (2R) => R = 1 + F - sqrt(F^2 + 2F)
      const rFrac = 1 + fr - Math.sqrt(fr * fr + 2 * fr);
      wavelengthNm.push(wl);
      reflectancePct.push(rFrac * 100);
      expectedFR.push(fr);
    }

    const result = computeUvVis(wavelengthNm, reflectancePct, {
      ...defaultUvVisParams,
      quantity: 'reflectance_pct',
      taucEnabled: true,
      taucTransition: 'direct_allowed',
      taucFitRangeEv: null,
    });

    expect(result.transmittancePct).toBeNull();
    expect(result.signalLabel).toContain('Kubelka-Munk');
    for (let i = 0; i < expectedFR.length; i += 1) {
      expect(result.signalY[i]).toBeCloseTo(expectedFR[i], 8);
    }
    expect(result.tauc).not.toBeNull();
    expect(Math.abs(result.tauc!.bandGapEv - 3.0)).toBeLessThanOrEqual(0.01);
    expect(result.tauc!.r2).toBeGreaterThan(0.9999);
    expect(result.tauc!.yLabel).toBe('(F(R)·hν)² (eV)²');
  });

  it('4. garante equivalência exata entre Absorbância (TAB, 200->800 nm) e Transmitância %T (pt-BR ;, 800->200 nm invertido)', () => {
    const wlAsc: number[] = [];
    const absAsc: number[] = [];
    for (let wl = 200; wl <= 800; wl += 4) {
      const hv = HC_EV_NM / wl;
      const taucEdge = hv > 3.2 ? Math.sqrt(3.6 * (hv - 3.2)) / hv : 0;
      const dyePeak = 0.75 * Math.exp(-0.5 * Math.pow((wl - 520) / 22, 2));
      wlAsc.push(wl);
      absAsc.push(Number((taucEdge + dyePeak).toFixed(8)));
    }

    const absTsv = [
      'Wavelength (nm)\tAbsorbance (u.a.)',
      ...wlAsc.map((wl, i) => `${wl}\t${absAsc[i]}`),
    ].join('\n');

    const trCsvPtBr = [
      'Comprimento de onda (nm);Transmitância (%T)',
      ...[...wlAsc]
        .reverse()
        .map((wl, idx) => {
          const abs = absAsc[absAsc.length - 1 - idx];
          const trPct = 100 * Math.pow(10, -abs);
          return `${wl.toString().replace('.', ',')};${trPct.toFixed(10).replace('.', ',')}`;
        }),
    ].join('\n');

    const absTable = parseTabularData(absTsv, { fileName: 'espectro_abs.txt' });
    const trTable = parseTabularData(trCsvPtBr, { fileName: 'espectro_tr.csv' });

    const absQuantity = inferUvVisQuantityFromHeader(absTable.columns[1].name);
    const trQuantity = inferUvVisQuantityFromHeader(trTable.columns[1].name);
    expect(absQuantity).toBe('absorbance');
    expect(trQuantity).toBe('transmittance_pct');

    const absResult = computeUvVis(
      absTable.columns[0].values,
      absTable.columns[1].values,
      {
        ...defaultUvVisParams,
        quantity: absQuantity,
        taucFitRangeEv: [3.35, 5.2],
      },
    );

    const trResult = computeUvVis(
      trTable.columns[0].values,
      trTable.columns[1].values,
      {
        ...defaultUvVisParams,
        quantity: trQuantity,
        taucFitRangeEv: [3.35, 5.2],
      },
    );

    expect(trResult.wasReversed).toBe(true);
    expect(
      trResult.warnings.some((w) => w.code === 'UVVIS_WAVELENGTH_REVERSED'),
    ).toBe(true);
    expect(trResult.lambdaMaxNm).toBe(absResult.lambdaMaxNm);
    expect(trResult.tauc!.bandGapEv).toBeCloseTo(absResult.tauc!.bandGapEv, 6);
  });

  it('5. preserva invariância exata de Eg ao informar espessura thicknessCm = 0.1 cm', () => {
    const { wavelengthNm, absorbance } = generateExactDirectTaucSpectrum(3.2, 4.0);

    const withoutThickness = computeUvVis(wavelengthNm, absorbance, {
      ...defaultUvVisParams,
      thicknessCm: null,
      taucFitRangeEv: [3.3, 5.5],
    });

    const withThickness = computeUvVis(wavelengthNm, absorbance, {
      ...defaultUvVisParams,
      thicknessCm: 0.1,
      taucFitRangeEv: [3.3, 5.5],
    });

    expect(withoutThickness.tauc!.yLabel).toBe('(A·hν)² (eV)²');
    expect(withThickness.tauc!.yLabel).toBe('(α·hν)² (cm⁻¹·eV)²');
    expect(withThickness.taucY[0]).toBeGreaterThan(withoutThickness.taucY[0]);
    expect(withThickness.tauc!.bandGapEv).toBeCloseTo(
      withoutThickness.tauc!.bandGapEv,
      8,
    );
  });

  it('6. detecta pico principal em 530 nm e pico secundário em 380 nm ordenados por intensidade', () => {
    const wavelengthNm: number[] = [];
    const absorbance: number[] = [];
    for (let wl = 300; wl <= 700; wl += 2) {
      const p1 = 1.6 * Math.exp(-0.5 * Math.pow((wl - 530) / 18, 2));
      const p2 = 0.7 * Math.exp(-0.5 * Math.pow((wl - 380) / 15, 2));
      wavelengthNm.push(wl);
      absorbance.push(0.02 + p1 + p2);
    }

    const result = computeUvVis(wavelengthNm, absorbance, {
      ...defaultUvVisParams,
      taucEnabled: false,
    });

    expect(result.lambdaMaxNm).toBe(530);
    expect(result.peakValue).toBeCloseTo(1.62, 2);
    expect(result.peaks).toHaveLength(2);
    expect(result.peaks[0].wavelengthNm).toBe(530);
    expect(result.peaks[1].wavelengthNm).toBe(380);
  });

  it('7. calcula estatística descritiva amostral (n - 1) em lote de 3 réplicas com Eg conhecidos', () => {
    const targetEgs = [3.1, 3.2, 3.3];
    const batchItems = targetEgs.map((eg, idx) => {
      const { wavelengthNm, absorbance } = generateExactDirectTaucSpectrum(eg, 4.0);
      const res = computeUvVis(wavelengthNm, absorbance, {
        ...defaultUvVisParams,
        taucFitRangeEv: [eg + 0.15, 5.4],
      });
      return {
        id: `rep-${idx + 1}`,
        name: `Amostra ${idx + 1}`,
        result: res,
      };
    });

    const summary = computeUvVisBatchSummary(batchItems);
    expect(summary.sampleCount).toBe(3);
    expect(summary.bandGapEv.mean).toBeCloseTo(3.2, 5);
    expect(summary.bandGapEv.sampleStdDev).toBeCloseTo(0.1, 5);
    expect(summary.bandGapEv.cvPercent).toBeCloseTo((0.1 / 3.2) * 100, 4);
  });

  it('8. valida inferUvVisQuantityFromHeader, presets de demonstração e metodologia UV-Vis', () => {
    expect(inferUvVisQuantityFromHeader('Absorbance (u.a.)')).toBe('absorbance');
    expect(inferUvVisQuantityFromHeader('Transmitância (%T)')).toBe('transmittance_pct');
    expect(inferUvVisQuantityFromHeader('Transmittance fraction (0-1)')).toBe('transmittance_frac');
    expect(inferUvVisQuantityFromHeader('Reflectance (%R)')).toBe('reflectance_pct');
    expect(inferUvVisQuantityFromHeader('Diffuse R ratio')).toBe('reflectance_frac');

    const znoPreset = UVVIS_SAMPLE_PRESETS[0];
    const znoResult = uvvisModule.compute(
      {
        rawWavelength: znoPreset.wavelengthNm,
        rawY: znoPreset.yValues,
        sampleName: znoPreset.name,
      },
      {
        ...uvvisModule.defaultParams,
        ...znoPreset.recommendedParams,
      },
    );
    expect(znoResult.tauc).not.toBeNull();
    expect(znoResult.tauc!.bandGapEv).toBeGreaterThan(3.15);
    expect(znoResult.tauc!.bandGapEv).toBeLessThan(3.35);

    const dyePreset = UVVIS_SAMPLE_PRESETS[1];
    const dyeResult = uvvisModule.compute(
      {
        rawWavelength: dyePreset.wavelengthNm,
        rawY: dyePreset.yValues,
      },
      {
        ...uvvisModule.defaultParams,
        ...dyePreset.recommendedParams,
      },
    );
    expect(dyeResult.lambdaMaxNm).toBe(524);
    expect(UVVIS_METHODOLOGY.appliedStandards?.map((s) => s.code)).toContain('ASTM E275');
    expect(UVVIS_METHODOLOGY.appliedStandards?.map((s) => s.code)).toContain('ASTM E169');
    expect(UVVIS_METHODOLOGY.appliedStandards?.map((s) => s.code)).toContain('ASTM E925');
    expect(UVVIS_METHODOLOGY.appliedStandards?.map((s) => s.code)).toContain('CODATA 2018 (NIST)');
  });

  it('9. método de Makuła et al. (2018) recupera Eg = 2,80 eV exato com linha de base inclinada enquanto modo zero subestima', () => {
    const egTrue = 2.8;
    const wavelengthNm: number[] = [];
    const absorbance: number[] = [];

    for (let wl = 280; wl <= 800; wl += 2) {
      const hv = HC_EV_NM / wl;
      const taucBaseline = 0.2 + 0.35 * hv;
      const taucSq =
        hv > egTrue ? taucBaseline + 6.0 * (hv - egTrue) : taucBaseline;
      const abs = Math.sqrt(taucSq) / hv;
      wavelengthNm.push(wl);
      absorbance.push(abs);
    }

    const zeroResult = computeUvVis(wavelengthNm, absorbance, {
      ...defaultUvVisParams,
      taucBaselineMode: 'zero',
      taucFitRangeEv: [2.9, 4.1],
    });
    expect(zeroResult.tauc).not.toBeNull();
    expect(zeroResult.tauc!.baselineMode).toBe('zero');
    expect(zeroResult.tauc!.intersectionY).toBe(0);
    expect(zeroResult.tauc!.bandGapEv).toBeLessThan(2.7);

    const makulaAuto = computeUvVis(wavelengthNm, absorbance, {
      ...defaultUvVisParams,
      taucBaselineMode: 'makula',
      taucFitRangeEv: null,
      taucBaselineRangeEv: null,
    });
    expect(makulaAuto.tauc).not.toBeNull();
    expect(makulaAuto.tauc!.baselineMode).toBe('makula');
    expect(makulaAuto.tauc!.intersectionY).toBeGreaterThan(0);
    expect(makulaAuto.tauc!.baselineLine).toHaveLength(2);
    expect(Math.abs(makulaAuto.tauc!.bandGapEv - egTrue)).toBeLessThanOrEqual(
      0.02,
    );

    const makulaManual = computeUvVis(wavelengthNm, absorbance, {
      ...defaultUvVisParams,
      taucBaselineMode: 'makula',
      taucFitRangeEv: [2.9, 4.1],
      taucBaselineRangeEv: [1.6, 2.6],
    });
    expect(makulaManual.tauc).not.toBeNull();
    expect(makulaManual.tauc!.bandGapEv).toBeCloseTo(egTrue, 4);
  });

  it('10. emite aviso UVVIS_DETECTOR_SATURATION quando absorbância ultrapassa 2,5', () => {
    const wavelengthNm: number[] = [];
    const absorbance: number[] = [];
    for (let wl = 300; wl <= 700; wl += 2) {
      const peak = 3.2 * Math.exp(-0.5 * Math.pow((wl - 500) / 20, 2));
      wavelengthNm.push(wl);
      absorbance.push(0.05 + peak);
    }

    const result = computeUvVis(wavelengthNm, absorbance, {
      ...defaultUvVisParams,
      taucEnabled: false,
    });

    const satWarning = result.warnings.find(
      (w) => w.code === 'UVVIS_DETECTOR_SATURATION',
    );
    expect(satWarning).toBeDefined();
    expect(satWarning?.severity).toBe('warning');
  });

  it('11. emite aviso UVVIS_SG_WINDOW_TOO_WIDE quando janela Savitzky-Golay é larga frente ao ajuste Tauc', () => {
    const { wavelengthNm, absorbance } = generateExactDirectTaucSpectrum(
      3.2,
      4.0,
      200,
      800,
      4,
    );

    const result = computeUvVis(wavelengthNm, absorbance, {
      ...defaultUvVisParams,
      smoothing: {
        enabled: true,
        window: 21,
        polyOrder: 2,
      },
      taucFitRangeEv: [3.3, 3.8],
    });

    const sgWarning = result.warnings.find(
      (w) => w.code === 'UVVIS_SG_WINDOW_TOO_WIDE',
    );
    expect(sgWarning).toBeDefined();
    expect(sgWarning?.severity).toBe('warning');
  });

  it('12. gera CSV com cabeçalho # (E_g e R²), tabelas TSV/LaTeX (amostra única e lote), Materiais e Métodos e fórmulas de Makuła (2018)', () => {
    const { wavelengthNm, absorbance } = generateExactDirectTaucSpectrum(
      3.25,
      4.0,
      200,
      800,
      2,
    );
    const params = {
      ...defaultUvVisParams,
      thicknessCm: 1.0,
      taucFitRangeEv: [3.35, 3.85] as [number, number],
    };
    const res1 = computeUvVis(wavelengthNm, absorbance, params);

    // 1. CSV com cabeçalho de metadados (#) contendo E_g e R²
    const metaPt = buildUvVisCsvMetadataHeader('ZnO Filme', params, res1, 'pt-BR');
    expect(metaPt.every((line) => line.startsWith('# '))).toBe(true);
    const joinedMeta = metaPt.join('\n');
    expect(joinedMeta).toContain('E_g');
    expect(joinedMeta).toContain('R²');
    expect(joinedMeta).toContain('ZnO Filme');

    const csvPt = buildUvVisProcessedCsv('ZnO Filme', params, res1, 'pt-BR');
    expect(csvPt.startsWith('\uFEFF# ')).toBe(true);
    expect(csvPt).toContain('Comprimento de onda (nm);Energia hν (eV);Sinal processado;Tauc Y');
    expect(csvPt).not.toContain('undefined');
    expect(csvPt).not.toContain('NaN');

    const csvEn = buildUvVisProcessedCsv('ZnO Filme', params, res1, 'en-US');
    expect(csvEn.startsWith('# ')).toBe(true);
    expect(csvEn).toContain('Wavelength (nm),Photon energy (eV),Processed signal,Tauc Y');

    // 2. Tabelas TSV e LaTeX para amostra única
    const singleTable = buildUvVisSingleTableData('ZnO Filme', params, res1);
    const singleTsv = buildTsvTable(singleTable);
    const singleLatex = buildLatexTable(singleTable);
    expect(singleTsv).toContain('E_g');
    expect(singleTsv).not.toContain('undefined');
    expect(singleTsv).not.toContain('NaN');
    expect(singleLatex).toContain('\\begin{table}');
    expect(singleLatex).toContain('\\toprule');
    expect(singleLatex).toContain('$\\pm$');
    expect(singleLatex).toContain('$\\lambda$');
    expect(singleLatex).not.toContain('undefined');
    expect(singleLatex).not.toContain('NaN');

    // 3. Tabelas TSV e LaTeX para lote (>= 2 amostras)
    const spec2 = generateExactDirectTaucSpectrum(3.15, 3.8, 200, 800, 2);
    const res2 = computeUvVis(spec2.wavelengthNm, spec2.absorbance, params);
    const batchItems = [
      { id: 's1', name: 'ZnO_400C', result: res1 },
      { id: 's2', name: 'ZnO_600C', result: res2 },
    ];
    const batchSummary = computeUvVisBatchSummary(batchItems);
    const batchTable = buildUvVisBatchTableData(batchItems, batchSummary);
    const batchTsv = buildTsvTable(batchTable);
    const batchLatex = buildLatexTable(batchTable);
    expect(batchTsv).toContain('Média ± DP (n − 1)');
    expect(batchTsv).toContain('CV (%)');
    expect(batchTsv).not.toContain('undefined');
    expect(batchTsv).not.toContain('NaN');
    expect(batchLatex).toContain('\\label{tab:uvvis-lote}');
    expect(batchLatex).toContain('ZnO\\_400C');
    expect(batchLatex).toContain('$\\pm$');
    expect(batchLatex).not.toContain('undefined');
    expect(batchLatex).not.toContain('NaN');

    // 4. Texto de Materiais e Métodos em português
    const methods = buildUvVisMaterialsMethodsText('ZnO Filme', params, res1);
    expect(methods).toContain('PlotMat');
    expect(methods).toContain('ZnO Filme');
    expect(methods).toContain('Tauc');
    expect(methods).toContain('E_g =');
    expect(methods).toContain('R² =');

    // 5. Fórmulas de Makuła (2018) documentadas em UVVIS_METHODOLOGY
    const makulaFormula = UVVIS_METHODOLOGY.formulas.find((f) =>
      f.name.includes('Makuła'),
    );
    expect(makulaFormula).toBeDefined();
    expect(makulaFormula!.expressionText).toContain('E_g = (b_2 - b_1) / (m_1 - m_2)');
    expect(makulaFormula!.latex).toContain('\\frac{b_2 - b_1}{m_1 - m_2}');
  });
});
