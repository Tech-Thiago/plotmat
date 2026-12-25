import { describe, expect, it } from 'vitest';
import {
  buildEprComparisonTableData,
  buildEprLatexTable,
  buildEprLinesTableData,
  buildEprMaterialsMethodsText,
  buildEprProcessedCsv,
  buildEprSummaryTableData,
  buildEprTsvTable,
  computeEpr,
  computeFieldFromGFactor,
  computeGFactor,
  EPR_SAMPLE_PRESETS,
  eprModule,
  evalGaussianDerivative,
  evalLorentzianDerivative,
  G_FREE_ELECTRON,
  H_OVER_MUB_MT_PER_GHZ,
  MUB_OVER_H_MHZ_PER_MT,
} from './index.ts';

function getPreset(id: string) {
  const preset = EPR_SAMPLE_PRESETS.find((p) => p.id === id);
  if (!preset) {
    throw new Error(`Preset ${id} não encontrado.`);
  }
  return preset;
}

describe('Módulo CW-EPR / RPE (src/modules/epr)', () => {
  it('calcula fator g exato (CODATA 2018) para DPPH em 9,500 GHz e converte G/T para mT', () => {
    const dpph = getPreset('epr-dpph-xband');
    const resMt = computeEpr(
      { field: dpph.xValues, intensity: dpph.yValues },
      dpph.recommendedParams,
    );

    expect(resMt.detectedBand).toBe('Banda X');
    expect(resMt.lines.length).toBe(1);
    expect(resMt.primaryLine).not.toBeNull();
    expect(Math.abs((resMt.primaryLine?.gFactor ?? 0) - 2.0036)).toBeLessThan(0.0005);

    // Verifica conversão G -> mT (1 mT = 10 G)
    const resG = computeEpr(
      {
        field: dpph.xValues.map((b) => b * 10),
        intensity: dpph.yValues,
      },
      { ...dpph.recommendedParams, fieldUnit: 'G' },
    );
    expect(Math.abs((resG.primaryLine?.b0Mt ?? 0) - (resMt.primaryLine?.b0Mt ?? 0))).toBeLessThan(1e-6);
    expect(Math.abs((resG.primaryLine?.gFactor ?? 0) - 2.0036)).toBeLessThan(0.0005);

    // Verifica conversão T -> mT (1 T = 1000 mT)
    const resT = computeEpr(
      {
        field: dpph.xValues.map((b) => b / 1000),
        intensity: dpph.yValues,
      },
      { ...dpph.recommendedParams, fieldUnit: 'T' },
    );
    expect(Math.abs((resT.primaryLine?.b0Mt ?? 0) - (resMt.primaryLine?.b0Mt ?? 0))).toBeLessThan(1e-6);
    expect(Math.abs((resT.primaryLine?.gFactor ?? 0) - 2.0036)).toBeLessThan(0.0005);

    // Confirma relação CODATA 2018 para elétron livre
    const bFree = computeFieldFromGFactor(9.5, G_FREE_ELECTRON);
    expect(computeGFactor(9.5, bFree)).toBeCloseTo(G_FREE_ELECTRON, 8);
    expect(H_OVER_MUB_MT_PER_GHZ * MUB_OVER_H_MHZ_PER_MT).toBeCloseTo(1000, 5);
  });

  it('identifica forma de linha Lorentziana no DPPH (ΔB_pp = 0,18 mT, erro < 2%, R² > 0,999)', () => {
    const dpph = getPreset('epr-dpph-xband');
    const res = computeEpr(
      { field: dpph.xValues, intensity: dpph.yValues },
      { ...dpph.recommendedParams, lineshapeModel: 'auto' },
    );

    expect(res.lineshapeFit).not.toBeNull();
    expect(res.lineshapeFit?.selectedModel).toBe('lorentzian');
    expect(res.lineshapeFit?.broadeningMechanism).toBe('homogeneous');
    expect(res.lineshapeFit?.r2 ?? 0).toBeGreaterThan(0.999);

    const relErr = Math.abs((res.lineshapeFit?.deltaBppMt ?? 0) - 0.18) / 0.18;
    expect(relErr).toBeLessThan(0.02);
  });

  it('identifica forma de linha Gaussiana em sinal sintético Gaussiano e no preset ZnO', () => {
    const b0 = 340.0;
    const wTrue = 0.75;
    const ampG = 500;
    const field: number[] = [];
    const intensity: number[] = [];
    for (let b = b0 - 6; b <= b0 + 6 + 1e-9; b += 0.04) {
      field.push(b);
      intensity.push(evalGaussianDerivative(b, ampG, b0, wTrue));
    }

    const resSynth = computeEpr(
      { field, intensity },
      {
        microwaveFreqGhz: 9.5,
        derivativeBaseline: 'none',
        absorptionBaseline: 'none',
        lineshapeModel: 'auto',
      },
    );

    expect(resSynth.lineshapeFit?.selectedModel).toBe('gaussian');
    expect(resSynth.lineshapeFit?.broadeningMechanism).toBe('inhomogeneous');
    expect(resSynth.lineshapeFit?.r2 ?? 0).toBeGreaterThan(0.9999);
    expect(Math.abs((resSynth.lineshapeFit?.deltaBppMt ?? 0) - wTrue) / wTrue).toBeLessThan(0.005);

    const zno = getPreset('epr-zno-vacancy');
    const resZno = computeEpr(
      { field: zno.xValues, intensity: zno.yValues },
      zno.recommendedParams,
    );
    expect(resZno.lineshapeFit?.selectedModel).toBe('gaussian');
    expect(Math.abs((resZno.primaryLine?.gFactor ?? 0) - 1.96)).toBeLessThan(0.001);
  });

  it('recupera a Integral Dupla (DI) com erro < 5% sob drift linear e escala linearmente com a amplitude', () => {
    const b0 = 340.0;
    const wTrue = 0.6;
    const amp = 400;
    const field: number[] = [];
    const clean: number[] = [];
    const withDrift: number[] = [];
    const doubled: number[] = [];

    for (let b = b0 - 7; b <= b0 + 7 + 1e-9; b += 0.025) {
      const y = evalGaussianDerivative(b, amp, b0, wTrue);
      const drift = 45 + 6.5 * (b - b0);
      field.push(b);
      clean.push(y);
      withDrift.push(y + drift);
      doubled.push(2 * y + drift);
    }

    const baseParams = {
      microwaveFreqGhz: 9.5,
      derivativeBaseline: 'linear' as const,
      baselineEdgeFraction: 0.12,
      absorptionBaseline: 'linear' as const,
      lineshapeModel: 'none' as const,
    };

    const resClean = computeEpr({ field, intensity: clean }, baseParams);
    const resDrift = computeEpr({ field, intensity: withDrift }, baseParams);
    const resDoubled = computeEpr({ field, intensity: doubled }, baseParams);

    expect(resClean.integration.doubleIntegral).toBeGreaterThan(0);
    expect(resDrift.integration.doubleIntegral).toBeGreaterThan(0);

    const relErrDrift =
      Math.abs(resDrift.integration.doubleIntegral - resClean.integration.doubleIntegral) /
      resClean.integration.doubleIntegral;
    expect(relErrDrift).toBeLessThan(0.05);

    // Dobrar amplitude = dobrar DI
    const ratio = resDoubled.integration.doubleIntegral / resDrift.integration.doubleIntegral;
    expect(ratio).toBeCloseTo(2.0, 2);

    // Normalização quantitativa: DI / (m * G_rec * B_mod * sqrt(P))
    const resQuant = computeEpr(
      { field, intensity: clean },
      {
        ...baseParams,
        sampleMassMg: 10,
        receiverGain: 1000,
        modulationAmpMt: 0.1,
        microwavePowerMw: 4, // sqrt(4) = 2
      },
    );
    const expectedDenom = 10 * 1000 * 0.1 * 2;
    expect(resQuant.integration.normalizationDenominator).toBeCloseTo(expectedDenom, 6);
    expect(resQuant.integration.normalizedDoubleIntegral).toBeCloseTo(
      resQuant.integration.doubleIntegral / expectedDenom,
      8,
    );
  });

  it('detecta tripleto hiperfino no TEMPO (I = 1, A ≈ 1,62 mT / 45,5 MHz) e sexteto no Mn²⁺ (I = 5/2, A ≈ 8,80 mT)', () => {
    const tempo = getPreset('epr-tempo-triplet');
    const resTempo = computeEpr(
      { field: tempo.xValues, intensity: tempo.yValues },
      tempo.recommendedParams,
    );

    expect(resTempo.lines.length).toBe(3);
    expect(resTempo.hyperfine).not.toBeNull();
    expect(resTempo.hyperfine?.lineCount).toBe(3);
    expect(resTempo.hyperfine?.nuclearSpinI).toBe(1);
    expect(resTempo.hyperfine?.nuclearSpinLabel).toBe('1');
    expect(Math.abs((resTempo.hyperfine?.couplingAMt ?? 0) - 1.62) / 1.62).toBeLessThan(0.02);
    expect(Math.abs((resTempo.hyperfine?.couplingAMhz ?? 0) - 45.5)).toBeLessThan(1.0);
    expect(Math.abs((resTempo.hyperfine?.gIso ?? 0) - 2.0058)).toBeLessThan(0.0005);

    const mn2 = getPreset('epr-mn2-sextet');
    const resMn2 = computeEpr(
      { field: mn2.xValues, intensity: mn2.yValues },
      mn2.recommendedParams,
    );

    expect(resMn2.lines.length).toBe(6);
    expect(resMn2.hyperfine).not.toBeNull();
    expect(resMn2.hyperfine?.lineCount).toBe(6);
    expect(resMn2.hyperfine?.nuclearSpinI).toBe(2.5);
    expect(resMn2.hyperfine?.nuclearSpinLabel).toBe('5/2');
    expect(Math.abs((resMn2.hyperfine?.couplingAMt ?? 0) - 8.8) / 8.8).toBeLessThan(0.02);
    expect(Math.abs((resMn2.hyperfine?.couplingAG ?? 0) - 88.0) / 88.0).toBeLessThan(0.02);
    expect(Math.abs((resMn2.hyperfine?.gIso ?? 0) - 2.001)).toBeLessThan(0.0005);
  });

  it('suporta entrada de absorção, suavização Savitzky-Golay e emite diagnósticos (B ≤ 0 e assimetria Dysoniana)', () => {
    // 1. Sinal de absorção Gaussiana puro -> deve derivar, detectar linha e integrar
    const b0 = 338.0;
    const sigma = 0.4; // ΔB_pp = 2 * sigma = 0.8 mT
    const field: number[] = [];
    const absY: number[] = [];
    for (let b = b0 - 5; b <= b0 + 5 + 1e-9; b += 0.05) {
      field.push(b);
      absY.push(100 * Math.exp(-0.5 * Math.pow((b - b0) / sigma, 2)));
    }
    const resAbs = computeEpr(
      { field, intensity: absY },
      {
        inputType: 'absorption',
        microwaveFreqGhz: 9.5,
        smoothingEnabled: true,
        smoothingWindow: 7,
        smoothingPolyOrder: 3,
      },
    );
    expect(resAbs.lines.length).toBe(1);
    expect(Math.abs((resAbs.primaryLine?.b0Mt ?? 0) - b0)).toBeLessThan(0.05);
    expect(resAbs.integration.doubleIntegral).toBeGreaterThan(0);

    // 2. B <= 0 emite aviso NON_POSITIVE_FIELD e retorna null em gAxis
    const resNegB = computeEpr(
      { field: [-1, 0, 1, 2, 3], intensity: [0, 1, 0, -1, 0] },
      { derivativeBaseline: 'none', absorptionBaseline: 'none', lineshapeModel: 'none' },
    );
    expect(resNegB.warnings.some((w) => w.code === 'NON_POSITIVE_FIELD')).toBe(true);
    expect(resNegB.gAxis[0]).toBeNull();
    expect(resNegB.gAxis[1]).toBeNull();
    expect(resNegB.gAxis[2]).not.toBeNull();

    // 3. Linha com assimetria Dysoniana (A/B > 1,3) emite aviso DYSONIAN_ASYMMETRY
    const dysonField: number[] = [];
    const dysonY: number[] = [];
    for (let b = 335; b <= 345; b += 0.05) {
      const base = evalLorentzianDerivative(b, 500, 340, 0.5);
      // Amplifica o lóbulo positivo em 2x para simular A/B ≈ 2,0
      dysonField.push(b);
      dysonY.push(base >= 0 ? base * 2.0 : base);
    }
    const resDyson = computeEpr(
      { field: dysonField, intensity: dysonY },
      { derivativeBaseline: 'none', absorptionBaseline: 'none', lineshapeModel: 'none' },
    );
    expect(resDyson.primaryLine?.asymmetryAB ?? 0).toBeGreaterThan(1.3);
    expect(resDyson.warnings.some((w) => w.code === 'DYSONIAN_ASYMMETRY')).toBe(true);
  });

  it('gera exportações CSV (#), TSV, LaTeX e Materiais e Métodos sem undefined ou NaN', () => {
    const dpph = getPreset('epr-dpph-xband');
    const tempo = getPreset('epr-tempo-triplet');

    const resDpph = computeEpr(
      { field: dpph.xValues, intensity: dpph.yValues },
      dpph.recommendedParams,
    );
    const resTempo = computeEpr(
      { field: tempo.xValues, intensity: tempo.yValues },
      tempo.recommendedParams,
    );

    // CSV com cabeçalho #
    const csvPt = buildEprProcessedCsv('DPPH Ref', resDpph, 'pt-BR');
    expect(csvPt).toContain('# PlotMat');
    expect(csvPt).toContain('# Frequencia de micro-ondas:');
    expect(csvPt).toContain('# Integral Dupla (DI):');
    expect(csvPt).toContain('B_mT;g_factor;derivative_corrected;absorption;fitted_curve');
    expect(csvPt).not.toContain('undefined');
    expect(csvPt).not.toContain('NaN');

    const csvEn = buildEprProcessedCsv('TEMPO', resTempo, 'en-US');
    expect(csvEn).toContain('# Acoplamento hiperfino:');
    expect(csvEn).toContain('B_mT,g_factor,derivative_corrected,absorption,fitted_curve');
    expect(csvEn).not.toContain('undefined');
    expect(csvEn).not.toContain('NaN');

    // Tabelas resumo, linhas e comparativo (TSV e LaTeX)
    const summaryTable = buildEprSummaryTableData('DPPH Ref', resDpph);
    const linesTable = buildEprLinesTableData('TEMPO', resTempo);
    const compTable = buildEprComparisonTableData([
      { id: '1', name: 'DPPH Ref', color: '#2563eb', result: resDpph },
      { id: '2', name: 'TEMPO', color: '#dc2626', result: resTempo },
    ]);

    for (const tbl of [summaryTable, linesTable, compTable]) {
      const tsv = buildEprTsvTable(tbl);
      const latex = buildEprLatexTable(tbl);

      expect(tsv.length).toBeGreaterThan(20);
      expect(tsv).not.toContain('undefined');
      expect(tsv).not.toContain('NaN');

      expect(latex).toContain('\\begin{table}');
      expect(latex).toContain('\\toprule');
      expect(latex).toContain('\\bottomrule');
      expect(latex).not.toContain('undefined');
      expect(latex).not.toContain('NaN');
    }

    // Materiais e Métodos (pt-BR)
    const mmText = buildEprMaterialsMethodsText('TEMPO', resTempo);
    expect(mmText).toContain('CW-EPR');
    expect(mmText).toContain('Banda X');
    expect(mmText).toContain('Eaton et al., 2010');
    expect(mmText).toContain('Integral Dupla');
    expect(mmText).toContain('Zeeman');
    expect(mmText).toContain('hiperfina');
    expect(mmText).not.toContain('undefined');
    expect(mmText).not.toContain('NaN');

    // Valida contrato do TechniqueModule
    expect(eprModule.id).toBe('epr');
    expect(eprModule.methodology.formulas.length).toBeGreaterThanOrEqual(5);
    expect(eprModule.methodology.appliedStandards?.some((s) => s.code.includes('51607'))).toBe(true);
  });

  it('não agrupa linhas de espécies paramagnéticas distintas (159 mT fraca e 325 mT forte, razão ~6:1) como multipleto hiperfino e mantém fator g na linha dominante', () => {
    const freqGhz = 9.5;
    const field: number[] = [];
    const intensity: number[] = [];

    for (let b = 100; b <= 400 + 1e-9; b += 0.2) {
      const weakLine = evalLorentzianDerivative(b, 150, 158.6, 4.0);
      const strongCuLine = evalLorentzianDerivative(b, 900, 325.3, 4.5);
      field.push(Number(b.toFixed(4)));
      intensity.push(weakLine + strongCuLine);
    }

    const res = computeEpr(
      { field, intensity },
      {
        microwaveFreqGhz: freqGhz,
        derivativeBaseline: 'linear',
        absorptionBaseline: 'linear',
        lineshapeModel: 'auto',
      },
    );

    expect(res.lines).toHaveLength(2);
    expect(res.hyperfine).toBeNull();
    expect(res.primaryLine).not.toBeNull();
    expect(Math.abs((res.primaryLine?.b0Mt ?? 0) - 325.3)).toBeLessThan(0.5);
    expect(res.primaryLine?.gFactor ?? 0).toBeGreaterThanOrEqual(2.07);
    expect(res.primaryLine?.gFactor ?? 0).toBeLessThanOrEqual(2.09);

    expect(res.lineshapeFit).not.toBeNull();
    expect(res.lineshapeFit?.gFactor ?? 0).toBeGreaterThanOrEqual(2.07);
    expect(res.lineshapeFit?.gFactor ?? 0).toBeLessThanOrEqual(2.09);

    expect(
      res.warnings.some((w) => w.code === 'MULTIPLE_PARAMAGNETIC_SPECIES'),
    ).toBe(true);
  });
});
