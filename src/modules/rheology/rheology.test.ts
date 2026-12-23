import { describe, expect, it } from 'vitest';
import { buildLatexTable, buildTsvTable } from '../../core/export/tableExport.ts';
import {
  buildRheologyCsvMetadataHeader,
  buildRheologyDetailsTableData,
  buildRheologyMaterialsMethodsText,
  buildRheologyProcessedCsv,
  classifyPowerLawIndex,
  computeRheology,
  RHEOLOGY_SAMPLE_PRESETS,
  rheologyModule,
} from './index.ts';

function logSpace(start: number, end: number, count: number): number[] {
  const a = Math.log10(start);
  const b = Math.log10(end);
  return Array.from({ length: count }, (_, i) => 10 ** (a + (i / (count - 1)) * (b - a)));
}

describe('Módulo de Reologia — Curvas de Fluxo / Viscosidade', () => {
  it('ajusta fluido Newtoniano e classifica corretamente', () => {
    const etaTrue = 0.85;
    const xs = logSpace(0.5, 500, 25);
    const ys = xs.map((g) => etaTrue * g);

    const res = computeRheology(
      { rawX: xs, rawY: ys, sampleName: 'Óleo Newtoniano' },
      { mode: 'flow', model: 'newtonian' },
    );

    expect(res.mode).toBe('flow');
    expect(res.flow).not.toBeNull();
    const sel = res.flow!.selectedModel;
    expect(sel.id).toBe('newtonian');
    expect(sel.parameters.etaPaS).toBeCloseTo(etaTrue, 4);
    expect(sel.r2).toBeGreaterThan(0.99999);
    expect(res.flow!.powerLawClassification).toBe('newtonian');
  });

  it('recupera K e n da Lei de Potência com erro < 1% e classifica pseudoplástico e dilatante', () => {
    const preset = RHEOLOGY_SAMPLE_PRESETS[0]; // K = 4.5, n = 0.45
    const res = computeRheology(
      { rawX: preset.xValues, rawY: preset.yValues, sampleName: preset.name },
      preset.recommendedParams,
    );

    const pl = res.flow!.models.find((m) => m.id === 'power_law')!;
    expect(pl.valid).toBe(true);
    expect(Math.abs(pl.parameters.kPaSn! - 4.5) / 4.5).toBeLessThan(0.01);
    expect(Math.abs(pl.parameters.n! - 0.45) / 0.45).toBeLessThan(0.01);
    expect(pl.r2).toBeGreaterThan(0.999);
    expect(pl.classification).toBe('shear_thinning');
    expect(res.flow!.powerLawClassification).toBe('shear_thinning');

    // Teste dilatante (n = 1.35)
    const xsDil = logSpace(0.2, 200, 25);
    const ysDil = xsDil.map((g) => 1.8 * g ** 1.35);
    const resDil = computeRheology(
      { rawX: xsDil, rawY: ysDil },
      { mode: 'flow', model: 'power_law' },
    );
    const plDil = resDil.flow!.selectedModel;
    expect(Math.abs(plDil.parameters.kPaSn! - 1.8) / 1.8).toBeLessThan(0.01);
    expect(Math.abs(plDil.parameters.n! - 1.35) / 1.35).toBeLessThan(0.01);
    expect(plDil.classification).toBe('shear_thickening');
    expect(classifyPowerLawIndex(0.98)).toBe('newtonian');
  });

  it('recupera τ₀ = 18 Pa, K = 3,2 e n = 0,62 em Herschel–Bulkley com erro < 3% e R² > 0,999', () => {
    const preset = RHEOLOGY_SAMPLE_PRESETS[1];
    const res = computeRheology(
      { rawX: preset.xValues, rawY: preset.yValues, sampleName: preset.name },
      preset.recommendedParams,
    );

    const hb = res.flow!.models.find((m) => m.id === 'herschel_bulkley')!;
    expect(hb.valid).toBe(true);
    expect(hb.r2).toBeGreaterThan(0.999);
    expect(Math.abs(hb.parameters.tau0Pa! - 18.0) / 18.0).toBeLessThan(0.03);
    expect(Math.abs(hb.parameters.kPaSn! - 3.2) / 3.2).toBeLessThan(0.03);
    expect(Math.abs(hb.parameters.n! - 0.62) / 0.62).toBeLessThan(0.03);
    expect(res.flow!.bestModel.id).toBe('herschel_bulkley');
  });

  it('converte entrada de viscosidade em mPa·s (cP) para tensão em Pa e descarta γ̇ ≤ 0 com aviso', () => {
    // Fluido Newtoniano com η = 250 mPa·s = 0.25 Pa·s
    const xs = [-1, 0, 1, 5, 10, 50, 100, 200];
    const etasMpaS = [250, 250, 250, 250, 250, 250, 250, 250];

    const res = computeRheology(
      { rawX: xs, rawY: etasMpaS },
      {
        mode: 'flow',
        flowInputType: 'viscosity',
        viscosityUnit: 'mPa_s',
        model: 'newtonian',
      },
    );

    expect(res.droppedCount).toBe(2);
    expect(
      res.warnings.some((w) => w.code === 'RHEOLOGY_NON_POSITIVE_SHEAR_RATE'),
    ).toBe(true);
    expect(res.flow!.shearStressPa[0]).toBeCloseTo(0.25, 6);
    expect(res.flow!.shearStressPa[res.flow!.shearStressPa.length - 1]).toBeCloseTo(
      50.0,
      5,
    );
    expect(res.flow!.selectedModel.parameters.etaPaS).toBeCloseTo(0.25, 5);
  });

  it('ajusta modelos Bingham e Casson adequadamente', () => {
    const xs = logSpace(1, 300, 20);
    const ysBingham = xs.map((g) => 12 + 0.4 * g);
    const resB = computeRheology(
      { rawX: xs, rawY: ysBingham },
      { mode: 'flow', model: 'bingham' },
    );
    expect(resB.flow!.selectedModel.parameters.tau0Pa).toBeCloseTo(12, 3);
    expect(resB.flow!.selectedModel.parameters.etaPlasticPaS).toBeCloseTo(0.4, 3);

    const ysCasson = xs.map((g) => (Math.sqrt(9) + Math.sqrt(0.25 * g)) ** 2);
    const resC = computeRheology(
      { rawX: xs, rawY: ysCasson },
      { mode: 'flow', model: 'casson' },
    );
    expect(resC.flow!.selectedModel.parameters.tau0Pa).toBeCloseTo(9, 2);
    expect(resC.flow!.selectedModel.parameters.etaInfPaS).toBeCloseTo(0.25, 3);
  });
});

describe('Módulo de Reologia — Ensaios Oscilatórios', () => {
  it('detecta crossover ω_c e λ_c = 1/ω_c com erro < 2% e calcula tan δ e |η*| com exatidão', () => {
    const preset = RHEOLOGY_SAMPLE_PRESETS[2]; // Maxwell ω_c = 10 rad/s, λ_c = 0.10 s
    const res = computeRheology(
      {
        rawX: preset.xValues,
        rawY: preset.yValues,
        rawY2: preset.y2Values,
        sampleName: preset.name,
      },
      preset.recommendedParams,
    );

    expect(res.mode).toBe('oscillatory');
    const osc = res.oscillatory!;
    expect(osc.crossover).not.toBeNull();
    expect(Math.abs(osc.crossover!.xValue - 10.0) / 10.0).toBeLessThan(0.02);
    expect(Math.abs(osc.crossover!.relaxationTimeS! - 0.1) / 0.1).toBeLessThan(0.02);
    expect(osc.complexViscosityPaS).not.toBeNull();

    // Verifica cálculo exato ponto a ponto de tan δ e |η*|
    for (let i = 0; i < osc.xValues.length; i += 1) {
      const expectedTan = osc.lossModulusPa[i] / osc.storageModulusPa[i];
      const expectedGstar = Math.hypot(
        osc.storageModulusPa[i],
        osc.lossModulusPa[i],
      );
      const expectedEtaStar = expectedGstar / osc.xValues[i];
      expect(osc.tanDelta[i]).toBeCloseTo(expectedTan, 10);
      expect(osc.complexModulusPa[i]).toBeCloseTo(expectedGstar, 8);
      expect(osc.complexViscosityPaS![i]).toBeCloseTo(expectedEtaStar, 8);
    }
  });

  it('converte frequência em Hz para rad/s (ω = 2πf) e módulos em kPa para Pa', () => {
    const freqsHz = [0.1, 0.5, 1.0, 2.0, 5.0];
    const gpKpa = [0.5, 1.2, 2.0, 3.0, 4.0];
    const gppKpa = [1.5, 1.8, 2.0, 1.6, 1.0];

    const res = computeRheology(
      { rawX: freqsHz, rawY: gpKpa, rawY2: gppKpa },
      {
        mode: 'oscillatory',
        oscillatorySubtype: 'frequency_sweep',
        freqUnit: 'Hz',
        modulusUnit: 'kPa',
      },
    );

    const osc = res.oscillatory!;
    expect(osc.xValues[2]).toBeCloseTo(2 * Math.PI, 6);
    expect(osc.storageModulusPa[2]).toBeCloseTo(2000, 6);
    expect(osc.crossover).not.toBeNull();
    expect(osc.crossover!.xValue).toBeCloseTo(2 * Math.PI, 4);
    expect(osc.crossover!.relaxationTimeS).toBeCloseTo(1 / (2 * Math.PI), 4);
  });

  it('detecta platô G\'₀, limite da LVR γ_LVR e crossover γ_c em Varredura de Amplitude', () => {
    const preset = RHEOLOGY_SAMPLE_PRESETS[3]; // G'₀ ≈ 1200 Pa, γ_LVR ≈ 10%, γ_c ≈ 85%
    const res = computeRheology(
      {
        rawX: preset.xValues,
        rawY: preset.yValues,
        rawY2: preset.y2Values,
        sampleName: preset.name,
      },
      preset.recommendedParams,
    );

    const osc = res.oscillatory!;
    expect(osc.lvr).not.toBeNull();
    expect(osc.lvr!.plateauStorageModulusPa).toBeGreaterThan(1150);
    expect(osc.lvr!.plateauStorageModulusPa).toBeLessThan(1250);
    expect(osc.lvr!.lvrLimitX).toBeGreaterThan(8);
    expect(osc.lvr!.lvrLimitX).toBeLessThan(12.5);

    expect(osc.crossover).not.toBeNull();
    expect(osc.crossover!.xValue).toBeGreaterThan(78);
    expect(osc.crossover!.xValue).toBeLessThan(92);
  });
});

describe('Módulo de Reologia — Exportação Reprodutível e Registro', () => {
  it('gera CSV com cabeçalho #, TSV, LaTeX (escapeLatexCell) e Materiais e Métodos para ambos os modos', () => {
    expect(rheologyModule.id).toBe('rheology');

    // Modo fluxo
    const flowPreset = RHEOLOGY_SAMPLE_PRESETS[1];
    const flowRes = computeRheology(
      { rawX: flowPreset.xValues, rawY: flowPreset.yValues },
      flowPreset.recommendedParams,
    );
    const flowHeader = buildRheologyCsvMetadataHeader('Hidrogel A', flowRes, 'pt-BR');
    expect(flowHeader.every((l) => l.startsWith('# '))).toBe(true);
    expect(flowHeader.join('\n')).toContain('Herschel');

    const flowCsv = buildRheologyProcessedCsv('Hidrogel A', flowRes, 'pt-BR');
    expect(flowCsv).toContain('# Amostra: Hidrogel A');
    expect(flowCsv).toContain('shear_rate_s-1;shear_stress_Pa');

    const flowTable = buildRheologyDetailsTableData('Hidrogel A', flowRes);
    const flowTsv = buildTsvTable(flowTable);
    expect(flowTsv).toContain('Herschel–Bulkley');
    const flowLatex = buildLatexTable(flowTable);
    expect(flowLatex).toContain('\\begin{table}');
    expect(flowLatex).toContain('\\toprule');
    expect(flowLatex).toContain('$\\tau$');

    const flowMethods = buildRheologyMaterialsMethodsText('Hidrogel A', flowRes);
    expect(flowMethods).toContain('ISO 3219');
    expect(flowMethods).toContain('Herschel–Bulkley');

    // Modo oscilatório
    const oscPreset = RHEOLOGY_SAMPLE_PRESETS[3];
    const oscRes = computeRheology(
      {
        rawX: oscPreset.xValues,
        rawY: oscPreset.yValues,
        rawY2: oscPreset.y2Values,
      },
      oscPreset.recommendedParams,
    );
    const oscCsv = buildRheologyProcessedCsv('Hidrogel B', oscRes, 'en-US');
    expect(oscCsv).toContain('# Limite LVR');
    expect(oscCsv).toContain('# Crossover');
    expect(oscCsv).toContain('shear_strain_pct,storage_modulus_Gp_Pa');

    const oscTable = buildRheologyDetailsTableData('Hidrogel B', oscRes);
    const oscLatex = buildLatexTable(oscTable);
    expect(oscLatex).toContain('tab:reologia-oscilatorio');
    const oscMethods = buildRheologyMaterialsMethodsText('Hidrogel B', oscRes);
    expect(oscMethods).toContain('ISO 6721-10');
    expect(oscMethods).toContain('Região Viscoelástica Linear');
  });
});
