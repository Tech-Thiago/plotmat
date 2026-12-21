import { describe, expect, it } from 'vitest';
import { trapezoidalIntegral } from '../../core/math/integration.ts';
import {
  buildRamanComparisonTableData,
  buildRamanCsvMetadataHeader,
  buildRamanDeconvolutionCsv,
  buildRamanMaterialsMethodsText,
  buildRamanPeaksTableData,
  buildRamanSummaryTableData,
  computeCalibrationOffsetCm1,
  computeCancadoDefectMetrics,
  computeCancadoLaNm,
  computeLaserEnergyEv,
  computeRaman,
  computeRamanAslsBaseline,
  computeRamanLinearBaseline,
  computeRamanPolyAnchorBaseline,
  defaultRamanParams,
  evalPseudoVoigt,
  RAMAN_BATCH_PRESETS,
  RAMAN_SAMPLE_PRESETS,
  ramanModule,
  removeRamanCosmicRays,
  suggestRamanAssignments,
} from './index.ts';

function lorentzian(x: number, center: number, fwhm: number, amp: number): number {
  const half = fwhm / 2;
  const u = (x - center) / half;
  return amp / (1 + u * u);
}

function gaussian(x: number, center: number, fwhm: number, amp: number): number {
  const sigma = fwhm / (2 * Math.sqrt(2 * Math.LN2));
  const u = (x - center) / sigma;
  return amp * Math.exp(-0.5 * u * u);
}

describe('Módulo de Espectroscopia Raman', () => {
  it('expõe metadados compatíveis com TechniqueModule', () => {
    expect(ramanModule.id).toBe('raman');
    expect(ramanModule.name).toContain('Raman');
    expect(ramanModule.methodology.formulas.length).toBeGreaterThanOrEqual(4);
  });

  it('ordena deslocamentos fora de ordem e consolida posições duplicadas', () => {
    const xs = [600, 520, 520, 400, 500, 540, 700];
    const ys = [10, 90, 110, 10, 20, 20, 10];
    const res = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      { baselineMethod: 'none', minProminencePct: 5 },
    );

    expect(res.wasSorted).toBe(true);
    expect(res.duplicateXCount).toBe(1);
    expect(res.shiftCm1).toEqual([400, 500, 520, 540, 600, 700]);
    expect(res.rawIntensity[2]).toBeCloseTo(100, 6);
  });

  it('aplica suavização Savitzky-Golay reduzindo ruído de alta frequência', () => {
    const xs: number[] = [];
    const ysNoisy: number[] = [];
    const ysClean: number[] = [];

    for (let x = 200; x <= 800; x += 2) {
      const clean = gaussian(x, 520, 30, 1000);
      const noise = ((x / 2) % 2 === 0 ? 1 : -1) * 35;
      xs.push(x);
      ysClean.push(clean);
      ysNoisy.push(clean + noise);
    }

    const res = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ysNoisy },
      {
        smoothing: { enabled: true, windowSize: 9, polyOrder: 2 },
        baselineMethod: 'none',
      },
    );

    const rmseRaw = Math.sqrt(
      ysNoisy.reduce((acc, v, i) => acc + (v - ysClean[i]) ** 2, 0) / xs.length,
    );
    const rmseSmooth = Math.sqrt(
      res.smoothedIntensity.reduce((acc, v, i) => acc + (v - ysClean[i]) ** 2, 0) /
        xs.length,
    );

    expect(rmseSmooth).toBeLessThan(rmseRaw * 0.5);
    expect(Math.abs((res.mainPeak?.shiftCm1 ?? 0) - 520)).toBeLessThan(2);
  });

  it('remove linha de base linear conectando os extremos', () => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let x = 100; x <= 900; x += 5) {
      const base = 200 + 0.5 * (x - 100);
      const peak = gaussian(x, 500, 25, 800);
      xs.push(x);
      ys.push(base + peak);
    }

    const baseline = computeRamanLinearBaseline(xs, ys);
    expect(baseline[0]).toBeCloseTo(200, 2);
    expect(baseline[baseline.length - 1]).toBeCloseTo(600, 2);

    const res = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      { baselineMethod: 'linear', normalization: 'none' },
    );

    expect(res.baselineCorrected[0]).toBeCloseTo(0, 2);
    expect(res.baselineCorrected[res.pointCount - 1]).toBeCloseTo(0, 2);
    expect(res.mainPeak?.shiftCm1).toBeCloseTo(500, 1);
    expect(res.mainPeak?.intensity).toBeCloseTo(800, 0);
  });

  it('remove fundo curvo de fluorescência via linha de base polinomial por pontos âncora', () => {
    const xs: number[] = [];
    const ys: number[] = [];
    const trueFluor: number[] = [];

    for (let x = 800; x <= 3000; x += 5) {
      const u = (x - 800) / 2200;
      const fluor = 400 + 900 * u - 500 * u * u;
      const dBand = lorentzian(x, 1350, 50, 1200);
      const gBand = lorentzian(x, 1580, 45, 1000);
      xs.push(x);
      trueFluor.push(fluor);
      ys.push(fluor + dBand + gBand);
    }

    const { baseline, anchorPoints } = computeRamanPolyAnchorBaseline(xs, ys, 3, 14);
    expect(anchorPoints.length).toBe(14);
    // Verifica que a linha de base acompanha o fundo de fluorescência fora dos picos
    expect(Math.abs(baseline[0] - trueFluor[0])).toBeLessThan(60);
    expect(Math.abs(baseline[baseline.length - 1] - trueFluor[trueFluor.length - 1])).toBeLessThan(60);

    const res = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      { baselineMethod: 'poly_anchor', baselinePolyOrder: 3, baselineAnchorCount: 14 },
    );

    // Após subtração, a intensidade nos extremos sem pico deve ficar próxima de zero
    expect(Math.abs(res.baselineCorrected[0])).toBeLessThan(60);
    expect(res.peaks.length).toBeGreaterThanOrEqual(2);
  });

  it('normaliza corretamente pelo máximo (= 1) e pela área total (= 1)', () => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let x = 200; x <= 1000; x += 2) {
      xs.push(x);
      ys.push(gaussian(x, 520, 20, 2500) + gaussian(x, 760, 40, 1250));
    }

    const resMax = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      { baselineMethod: 'none', normalization: 'max' },
    );
    expect(Math.max(...resMax.processedIntensity)).toBeCloseTo(1, 5);
    expect(resMax.normalizationFactor).toBeCloseTo(2500, 1);

    const resArea = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      { baselineMethod: 'none', normalization: 'area' },
    );
    const integralNorm = trapezoidalIntegral(
      resArea.shiftCm1,
      resArea.processedIntensity.map((v) => Math.max(0, v)),
    );
    expect(integralNorm).toBeCloseTo(1, 3);
  });

  it('detecta picos apontando para cima e estima FWHM com precisão', () => {
    const expectedFwhm = 32;
    const xs: number[] = [];
    const ys: number[] = [];

    for (let x = 300; x <= 750; x += 1) {
      xs.push(x);
      ys.push(gaussian(x, 520.5, expectedFwhm, 1000));
    }

    const res = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      { baselineMethod: 'none', minProminencePct: 5 },
    );

    expect(res.peaks.length).toBe(1);
    expect(res.peaks[0].shiftCm1).toBeCloseTo(520.5, 1);
    expect(res.peaks[0].fwhmCm1).toBeCloseTo(expectedFwhm, 0);
    expect(res.peaks[0].intensity).toBeCloseTo(1000, 1);
    expect(res.peaks[0].prominence).toBeGreaterThan(998);
    expect(res.peaks[0].prominence).toBeLessThanOrEqual(1000);
  });

  it('calcula a razão I_D / I_G por intensidade e por área aproximada', () => {
    const xs: number[] = [];
    const ys: number[] = [];
    // D: altura 1200, FWHM 60; G: altura 1000, FWHM 40 -> I_D/I_G = 1.2; A_D/A_G = (1200*60)/(1000*40) = 1.8
    for (let x = 900; x <= 2100; x += 2) {
      xs.push(x);
      ys.push(gaussian(x, 1350, 60, 1200) + gaussian(x, 1582, 40, 1000));
    }

    const res = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      {
        baselineMethod: 'none',
        minProminencePct: 5,
        minPeakDistanceCm1: 50,
        peakRatio: {
          enabled: true,
          peak1TargetCm1: 1350,
          peak2TargetCm1: 1582,
          toleranceCm1: 40,
          peak1Label: 'D',
          peak2Label: 'G',
        },
      },
    );

    expect(res.peakRatio).not.toBeNull();
    expect(res.peakRatio?.intensityRatio).toBeCloseTo(1.2, 1);
    expect(res.peakRatio?.areaRatio).toBeGreaterThan(1.55);
    expect(res.peakRatio?.areaRatio).toBeLessThan(2.05);
  });

  it('sugere atribuições corretas para carbono, silício, TiO2, ZnO e polímeros', () => {
    expect(suggestRamanAssignments(1350)[0]?.id).toBe('carbon-d');
    expect(suggestRamanAssignments(1582)[0]?.id).toBe('carbon-g');
    expect(suggestRamanAssignments(2690)[0]?.id).toBe('carbon-2d');
    expect(suggestRamanAssignments(520.7)[0]?.id).toBe('si-crystalline');
    expect(suggestRamanAssignments(144)[0]?.id).toBe('tio2-anatase-eg1');
    expect(suggestRamanAssignments(437)[0]?.id).toBe('zno-e2-high');
    expect(suggestRamanAssignments(1726)[0]?.id).toBe('poly-carbonyl');
    expect(suggestRamanAssignments(1001)[0]?.id).toBe('poly-aromatic-ring');
  });

  it('processa os conjuntos de dados de exemplo e gera tabelas de exportação', () => {
    expect(RAMAN_SAMPLE_PRESETS.length).toBeGreaterThanOrEqual(2);

    for (const preset of RAMAN_SAMPLE_PRESETS) {
      const res = computeRaman(
        {
          rawShiftCm1: preset.shiftCm1,
          rawIntensity: preset.intensity,
          sampleName: preset.name,
        },
        preset.recommendedParams,
      );

      expect(res.peaks.length).toBeGreaterThanOrEqual(1);
      const peaksTable = buildRamanPeaksTableData(preset.name, res);
      const summaryTable = buildRamanSummaryTableData(preset.name, res);
      expect(peaksTable.rows.length).toBe(res.peaks.length);
      expect(summaryTable.rows.length).toBeGreaterThanOrEqual(5);
    }

    // Verifica que o preset rGO detecta D, G, 2D e calcula I_D/I_G
    const rgo = RAMAN_SAMPLE_PRESETS[0];
    const rgoRes = computeRaman(
      { rawShiftCm1: rgo.shiftCm1, rawIntensity: rgo.intensity },
      rgo.recommendedParams,
    );
    expect(rgoRes.peakRatio?.intensityRatio).not.toBeNull();
    expect(rgoRes.peakRatio!.intensityRatio!).toBeGreaterThan(0.8);
    expect(rgoRes.peakRatio!.intensityRatio!).toBeLessThan(1.4);
  });

  it('mantém proeminência relativa <= 100% e trunca negativos pós-linha de base', () => {
    const xs: number[] = [];
    const ys: number[] = [];
    // Cria uma queda abaixo da linha reta entre extremos para provocar resíduo negativo
    for (let x = 200; x <= 1000; x += 5) {
      const dip = -180 * Math.exp(-Math.pow((x - 350) / 40, 2));
      const peak = gaussian(x, 650, 30, 500);
      xs.push(x);
      ys.push(300 + dip + peak);
    }

    const resClamped = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      { baselineMethod: 'linear', clampNegativeAfterBaseline: true },
    );
    expect(Math.min(...resClamped.baselineCorrected)).toBeGreaterThanOrEqual(0);
    for (const peak of resClamped.peaks) {
      expect(peak.prominencePct).toBeLessThanOrEqual(100);
      expect(peak.prominencePct).toBeGreaterThan(0);
    }

    const resUnclamped = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      { baselineMethod: 'linear', clampNegativeAfterBaseline: false },
    );
    expect(Math.min(...resUnclamped.baselineCorrected)).toBeLessThan(0);
    for (const peak of resUnclamped.peaks) {
      expect(peak.prominencePct).toBeLessThanOrEqual(100);
      expect(peak.prominencePct).toBeGreaterThan(0);
    }
  });

  it('remove fundo de fluorescência com AsLS (Eilers & Boelens)', () => {
    const xs: number[] = [];
    const ys: number[] = [];
    const trueFluor: number[] = [];

    for (let x = 800; x <= 3000; x += 4) {
      const u = (x - 800) / 2200;
      const fluor = 350 + 1100 * u - 650 * u * u;
      const dBand = lorentzian(x, 1350, 50, 1300);
      const gBand = lorentzian(x, 1582, 42, 1100);
      xs.push(x);
      trueFluor.push(fluor);
      ys.push(fluor + dBand + gBand);
    }

    const aslsBase = computeRamanAslsBaseline(ys, 1e5, 0.01, 10);
    expect(aslsBase.length).toBe(ys.length);
    // Verifica aderência ao fundo fora dos picos
    expect(Math.abs(aslsBase[20] - trueFluor[20])).toBeLessThan(80);
    expect(Math.abs(aslsBase[aslsBase.length - 20] - trueFluor[trueFluor.length - 20])).toBeLessThan(80);

    const res = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      {
        baselineMethod: 'asls',
        aslsLambdaExp: 5,
        aslsP: 0.01,
        clampNegativeAfterBaseline: true,
        minProminencePct: 5,
      },
    );

    expect(res.peaks.length).toBeGreaterThanOrEqual(2);
    expect(res.peaks.some((p) => Math.abs(p.shiftCm1 - 1350) < 5)).toBe(true);
    expect(res.peaks.some((p) => Math.abs(p.shiftCm1 - 1582) < 5)).toBe(true);
    expect(res.baselineCorrected[20]).toBeLessThan(80);
  });

  it('calcula L_a pela equação de Cançado (2006) para 532 nm e I_D/I_G conhecido', () => {
    const expectedAt1 = 2.4e-10 * Math.pow(532, 4); // ~19.2256 nm
    expect(computeCancadoLaNm(532, 1.0)).toBeCloseTo(expectedAt1, 3);
    expect(computeCancadoLaNm(532, 1.2)).toBeCloseTo(expectedAt1 / 1.2, 3);

    const xs: number[] = [];
    const ys: number[] = [];
    // D = 1200, G = 1000 -> I_D / I_G = 1.2 -> L_a ≈ 16.02 nm em 532 nm
    for (let x = 900; x <= 2000; x += 2) {
      xs.push(x);
      ys.push(gaussian(x, 1350, 50, 1200) + gaussian(x, 1582, 40, 1000));
    }

    const res = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      {
        baselineMethod: 'none',
        laserWavelengthNm: 532,
        peakRatio: {
          enabled: true,
          peak1TargetCm1: 1350,
          peak2TargetCm1: 1582,
          toleranceCm1: 40,
          peak1Label: 'D',
          peak2Label: 'G',
        },
      },
    );

    expect(res.peakRatio?.laserWavelengthNm).toBe(532);
    expect(res.peakRatio?.crystalliteSizeLaNm).not.toBeNull();
    expect(res.peakRatio!.crystalliteSizeLaNm!).toBeCloseTo(expectedAt1 / 1.2, 0);

    const summaryTable = buildRamanSummaryTableData('Carbono 532nm', res);
    expect(summaryTable.rows.some((r) => r[1] === 'λ_laser')).toBe(true);
    expect(summaryTable.rows.some((r) => r[1] === 'L_a')).toBe(true);
  });

  it('gera tabela comparativa multi-amostra consistente para o lote de carbonos', () => {
    const items = RAMAN_BATCH_PRESETS.map((preset, idx) => ({
      id: preset.id,
      name: preset.name,
      color: ['#2563EB', '#0D9488', '#D97706'][idx] ?? '#2563EB',
      result: computeRaman(
        { rawShiftCm1: preset.shiftCm1, rawIntensity: preset.intensity },
        { ...preset.recommendedParams, laserWavelengthNm: 532 },
      ),
    }));

    const table = buildRamanComparisonTableData(items);
    expect(table.headers).toEqual([
      'Amostra',
      'Pico principal (cm⁻¹)',
      'FWHM (cm⁻¹)',
      'I₁ / I₂',
      'A₁ / A₂',
      'L_a (nm)',
    ]);
    expect(table.rows.length).toBe(items.length);
    for (const row of table.rows) {
      expect(row.length).toBe(6);
      // I_D/I_G e L_a preenchidos (não '—') para todas as amostras do lote de carbonos
      expect(row[3]).not.toBe('—');
      expect(row[5]).not.toBe('—');
    }
  });

  it('remove raio cósmico de 1 ponto (+2800 em 2150 cm⁻¹) sem destruir pico estreito de Si (520,5 cm⁻¹, FWHM 10 cm⁻¹)', () => {
    const xs: number[] = [];
    const ys: number[] = [];

    for (let x = 200; x <= 2600; x += 2) {
      const base = 120 + 0.02 * x;
      const siPeak = lorentzian(x, 520.5, 10, 3200);
      // Pequena variação senoidal suave para MAD realista
      const noise = Math.sin(x * 0.73) * 6;
      const cosmicRay = x === 2150 ? 2800 : 0;
      xs.push(x);
      ys.push(base + siPeak + noise + cosmicRay);
    }

    const despikeOnly = removeRamanCosmicRays(xs, ys, 7);
    expect(despikeOnly.despikedCount).toBe(1);
    const idx2150 = xs.indexOf(2150);
    expect(despikeOnly.intensity[idx2150]).toBeLessThan(250);

    const res = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      {
        despiking: { enabled: true, zThreshold: 7 },
        baselineMethod: 'linear',
        minProminencePct: 5,
      },
    );

    expect(res.despikedCount).toBe(1);
    expect(res.warnings.some((w) => w.code === 'RAMAN_COSMIC_RAYS_REMOVED')).toBe(
      true,
    );
    // Raio cósmico em 2150 cm⁻¹ não deve aparecer como pico
    expect(res.peaks.some((p) => Math.abs(p.shiftCm1 - 2150) < 10)).toBe(false);
    // Pico estreito real de Silício em 520,5 cm⁻¹ deve permanecer intacto
    const siDetected = res.peaks.find((p) => Math.abs(p.shiftCm1 - 520.5) < 2);
    expect(siDetected).toBeDefined();
    expect(siDetected!.intensity).toBeGreaterThan(2900);
    expect(siDetected!.fwhmCm1).toBeCloseTo(10, 0);
  });

  it('recupera razão I_D / I_G com o padrão AsLS (10^6, p = 0,001) sob fluorescência exponencial forte', () => {
    expect(defaultRamanParams.aslsLambdaExp).toBe(6);
    expect(defaultRamanParams.aslsP).toBe(0.001);

    const xs: number[] = [];
    const ys: number[] = [];
    // GO sintético: D (1350, amp 1320, FWHM 90) e G (1585, amp 1100, FWHM 70) -> I_D/I_G real ≈ 1,20
    for (let x = 800; x <= 3100; x += 4) {
      const u = (x - 800) / 2300;
      const expFluor = 250 + 2400 * Math.exp(-2.2 * Math.pow(u - 0.55, 2));
      const dBand = gaussian(x, 1350, 90, 1320);
      const gBand = gaussian(x, 1585, 70, 1100);
      const twoDBand = gaussian(x, 2690, 140, 420);
      xs.push(x);
      ys.push(expFluor + dBand + gBand + twoDBand);
    }

    const res = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      {
        baselineMethod: 'asls',
        // usa padrão 10^6 e p = 0,001
        clampNegativeAfterBaseline: true,
        minProminencePct: 5,
        peakRatio: {
          enabled: true,
          peak1TargetCm1: 1350,
          peak2TargetCm1: 1585,
          toleranceCm1: 50,
          peak1Label: 'D',
          peak2Label: 'G',
        },
      },
    );

    expect(res.peakRatio?.intensityRatio).not.toBeNull();
    expect(res.peakRatio!.intensityRatio!).toBeGreaterThan(1.05);
    expect(res.peakRatio!.intensityRatio!).toBeLessThan(1.35);
  });

  it('rejeita barriga residual larga (FWHM > 250 cm⁻¹) e spike estreito (FWHM < 3 cm⁻¹) pelos filtros de FWHM', () => {
    const xs: number[] = [];
    const ys: number[] = [];

    for (let x = 200; x <= 2600; x += 1) {
      const wideBelly = gaussian(x, 700, 380, 600);
      const realPeak = gaussian(x, 1580, 45, 900);
      const narrowSpike = x === 2150 ? 1100 : 0; // FWHM ≈ 1 cm⁻¹
      xs.push(x);
      ys.push(wideBelly + realPeak + narrowSpike);
    }

    const res = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      {
        despiking: { enabled: false, zThreshold: 7 },
        baselineMethod: 'none',
        minProminencePct: 5,
        minFwhmCm1: 3,
        maxFwhmCm1: 250,
      },
    );

    // Somente o pico real em 1580 cm⁻¹ deve passar pelos filtros de FWHM
    expect(res.peaks.length).toBe(1);
    expect(res.peaks[0].shiftCm1).toBeCloseTo(1580, 0);
    // Deve emitir aviso sugerindo ativar o removedor de raios cósmicos
    expect(res.warnings.some((w) => w.code === 'RAMAN_POSSIBLE_COSMIC_RAY')).toBe(
      true,
    );
  });

  it('calcula FWHM consistente para pico apoiado sobre degrau residual não nulo', () => {
    const xs: number[] = [];
    const ys: number[] = [];

    // Degrau de linha de base residual de +250 na região 2200–3100 cm⁻¹ + banda 2D com FWHM real = 40 cm⁻¹
    for (let x = 1000; x <= 3200; x += 2) {
      const step = 250 / (1 + Math.exp(-(x - 2100) / 30));
      const band2D = gaussian(x, 2690, 40, 500);
      xs.push(x);
      ys.push(step + band2D);
    }

    const res = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      {
        baselineMethod: 'none',
        minProminencePct: 5,
        minFwhmCm1: 3,
        maxFwhmCm1: 250,
      },
    );

    const peak2D = res.peaks.find((p) => Math.abs(p.shiftCm1 - 2690) < 5);
    expect(peak2D).toBeDefined();
    // Com a ancoragem na base local (~250), a FWHM deve ficar próxima de 40 cm⁻¹ (e não inflada > 200 cm⁻¹)
    expect(peak2D!.fwhmCm1).toBeGreaterThan(36);
    expect(peak2D!.fwhmCm1).toBeLessThan(44);
  });

  it("deconvolui duas Lorentzianas sobrepostas (G em 1585 cm⁻¹ e ombro D' em 1622 cm⁻¹) com precisão e R² > 0,99", () => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let x = 1400; x <= 1800; x += 2) {
      xs.push(x);
      ys.push(
        lorentzian(x, 1585, 34, 1200) + lorentzian(x, 1622, 22, 420),
      );
    }

    const res = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      {
        baselineMethod: 'none',
        deconvolution: {
          enabled: true,
          fitMinCm1: 1450,
          fitMaxCm1: 1750,
          defaultProfile: 'lorentzian',
          localBaseline: 'none',
          maxIterations: 100,
          peaks: [
            {
              id: 'g-seed',
              label: 'G',
              centerCm1: 1580,
              fwhmCm1: 40,
              profile: 'lorentzian',
            },
            {
              id: 'dp-seed',
              label: "D'",
              centerCm1: 1626,
              fwhmCm1: 28,
              profile: 'lorentzian',
            },
          ],
          useForPeakRatio: true,
        },
      },
    );

    expect(res.deconvolution).not.toBeNull();
    const d = res.deconvolution!;
    expect(d.converged).toBe(true);
    expect(d.r2).toBeGreaterThan(0.99);
    expect(d.components.length).toBe(2);
    expect(Math.abs(d.components[0].centerCm1 - 1585)).toBeLessThanOrEqual(2);
    expect(Math.abs(d.components[1].centerCm1 - 1622)).toBeLessThanOrEqual(2);
    expect(d.residuals.length).toBe(d.shiftCm1.length);
  });

  it('ajusta componente Pseudo-Voigt recuperando η ∈ [0, 1] e área analítica consistente com a integral numérica', () => {
    const xs: number[] = [];
    const ys: number[] = [];
    const trueEta = 0.65;
    for (let x = 1100; x <= 1900; x += 2) {
      xs.push(x);
      ys.push(evalPseudoVoigt(x, 900, 1500, 40, trueEta));
    }

    const res = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      {
        baselineMethod: 'none',
        deconvolution: {
          enabled: true,
          fitMinCm1: 1100,
          fitMaxCm1: 1900,
          defaultProfile: 'pseudo_voigt',
          localBaseline: 'none',
          maxIterations: 100,
          peaks: [
            {
              id: 'pv-1',
              label: 'Pico PV',
              centerCm1: 1495,
              fwhmCm1: 50,
              profile: 'pseudo_voigt',
              eta: 0.3,
            },
          ],
          useForPeakRatio: false,
        },
      },
    );

    expect(res.deconvolution).not.toBeNull();
    const d = res.deconvolution!;
    expect(d.converged).toBe(true);
    expect(d.r2).toBeGreaterThan(0.999);
    const comp = d.components[0];
    expect(comp.eta).toBeGreaterThanOrEqual(0);
    expect(comp.eta).toBeLessThanOrEqual(1);
    expect(comp.eta).toBeCloseTo(trueEta, 1);

    // Integral numérica ampla sobre a componente deve ficar próxima à área analítica exata
    const numArea = trapezoidalIntegral(d.shiftCm1, comp.curve);
    expect(Math.abs(numArea - comp.area) / comp.area).toBeLessThan(0.05);
  });

  it('calibra o eixo X deslocando espectro de Si de 518,0 para 520,5 cm⁻¹', () => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let x = 300; x <= 750; x += 1) {
      xs.push(x);
      ys.push(lorentzian(x, 518.0, 12, 2000));
    }

    const uncalibrated = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      { baselineMethod: 'none' },
    );
    expect(uncalibrated.mainPeak?.shiftCm1).toBeCloseTo(518.0, 1);

    const offset = computeCalibrationOffsetCm1(uncalibrated.peaks, 520.5, 40, 0);
    expect(offset).not.toBeNull();
    expect(offset!).toBeCloseTo(2.5, 1);

    const calibrated = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      { baselineMethod: 'none', shiftOffsetCm1: offset! },
    );
    expect(calibrated.mainPeak?.shiftCm1).toBeCloseTo(520.5, 1);
  });

  it('aplica normalização SNV (média ~0, DP ~1) e normalização por pico de referência (= 1 no pico alvo)', () => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let x = 1000; x <= 2000; x += 2) {
      xs.push(x);
      ys.push(gaussian(x, 1350, 50, 1600) + gaussian(x, 1585, 40, 1000));
    }

    const resSnv = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      { baselineMethod: 'none', normalization: 'snv' },
    );
    const n = resSnv.processedIntensity.length;
    const mean = resSnv.processedIntensity.reduce((a, b) => a + b, 0) / n;
    const variance =
      resSnv.processedIntensity.reduce((a, v) => a + (v - mean) ** 2, 0) / n;
    expect(mean).toBeCloseTo(0, 5);
    expect(Math.sqrt(variance)).toBeCloseTo(1, 5);

    const resRef = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      {
        baselineMethod: 'none',
        normalization: 'reference_peak',
        referencePeakTargetCm1: 1585,
        referencePeakToleranceCm1: 30,
      },
    );
    const idxG = resRef.shiftCm1.indexOf(1586);
    const idxGExact = resRef.shiftCm1.findIndex((v) => Math.abs(v - 1585) <= 1.5);
    expect(resRef.processedIntensity[idxGExact >= 0 ? idxGExact : idxG]).toBeCloseTo(
      1,
      2,
    );
    const peakD = resRef.peaks.find((p) => Math.abs(p.shiftCm1 - 1350) < 5);
    expect(peakD?.intensity).toBeCloseTo(1.6, 1);
  });

  it('calcula E_L (eV), L_D e n_D (Cançado 2011) para 532 nm e razão I_D/I_G conhecida', () => {
    expect(computeLaserEnergyEv(532)).toBeCloseTo(1239.84193 / 532, 4);

    const ratio = 0.5;
    const lambda4 = Math.pow(532, 4);
    const expectedLd = Math.sqrt((1.8e-9 * lambda4) / ratio);
    const expectedNd = (1.8e22 / lambda4) * ratio;

    const metrics = computeCancadoDefectMetrics(532, ratio);
    expect(metrics).not.toBeNull();
    expect(metrics!.defectDistanceLdNm).toBeCloseTo(expectedLd, 3);
    expect(metrics!.defectDensityNdCm2).toBeCloseTo(expectedNd, 1);
    expect(metrics!.isLowDefectRegime).toBe(true);

    const xs: number[] = [];
    const ys: number[] = [];
    for (let x = 1100; x <= 2900; x += 2) {
      xs.push(x);
      ys.push(
        gaussian(x, 1350, 45, 500) +
          gaussian(x, 1585, 35, 1000) +
          gaussian(x, 2690, 32, 2400),
      );
    }

    const res = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      { baselineMethod: 'none', laserWavelengthNm: 532 },
    );
    expect(res.laserEnergyEv).toBeCloseTo(2.3305, 3);
    expect(res.carbonMetrics?.defectDistanceLdNm).toBeCloseTo(expectedLd, 0);
    expect(res.carbonMetrics?.defectDensityNdCm2).toBeCloseTo(expectedNd, -8);
    expect(res.carbonMetrics?.i2dIgRatio).toBeCloseTo(2.4, 1);
    expect(res.carbonMetrics?.grapheneLayerEstimate).toContain('Monocamada');
  });

  it('gera cabeçalho de metadados CSV, CSV da deconvolução e texto de Materiais e Métodos', () => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let x = 1100; x <= 1800; x += 4) {
      xs.push(x);
      ys.push(lorentzian(x, 1350, 60, 900) + lorentzian(x, 1585, 45, 1000));
    }

    const res = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys, sampleName: 'Grafeno-RGO' },
      {
        laserWavelengthNm: 532,
        shiftOffsetCm1: 1.5,
        despiking: { enabled: true, zThreshold: 7 },
        smoothing: { enabled: true, windowSize: 7, polyOrder: 2 },
        baselineMethod: 'asls',
        aslsLambdaExp: 6,
        aslsP: 0.001,
        normalization: 'max',
        deconvolution: {
          enabled: true,
          fitMinCm1: 1200,
          fitMaxCm1: 1700,
          defaultProfile: 'lorentzian',
          localBaseline: 'none',
          peaks: [
            { id: 'd', label: 'D', centerCm1: 1350, fwhmCm1: 60, profile: 'lorentzian' },
            { id: 'g', label: 'G', centerCm1: 1585, fwhmCm1: 45, profile: 'lorentzian' },
          ],
          useForPeakRatio: true,
        },
      },
    );

    const header = buildRamanCsvMetadataHeader('Grafeno-RGO', res, 'en-US');
    expect(header.every((line) => line.startsWith('# '))).toBe(true);
    const joinedHeader = header.join('\n');
    expect(joinedHeader).toContain('532.0 nm');
    expect(joinedHeader).toContain('eV');
    expect(joinedHeader).toContain('+1.50 cm^-1');
    expect(joinedHeader).toContain('Whitaker-Hayes');
    expect(joinedHeader).toContain('AsLS');
    expect(joinedHeader).toContain('Savitzky-Golay');
    expect(joinedHeader).toContain('Deconvolucao multi-pico');

    const deconvCsv = buildRamanDeconvolutionCsv('Grafeno-RGO', res, 'en-US');
    expect(deconvCsv).not.toBeNull();
    expect(deconvCsv!).toContain(
      'raman_shift_cm1,experimental,fit_envelope,residual,peak_1,peak_2',
    );

    const methodsText = buildRamanMaterialsMethodsText('Grafeno-RGO', res);
    expect(methodsText).toContain('Grafeno-RGO');
    expect(methodsText).toContain('532 nm');
    expect(methodsText).toContain('AsLS');
    expect(methodsText).toContain('Levenberg–Marquardt');
    expect(methodsText).toContain('Savitzky–Golay');
    expect(methodsText).toContain('Whitaker–Hayes');
  });

  it('preserva I_1/I_2, I_D/I_G, I_2D/I_G, L_a, L_D e n_D sob normalização SNV usando espectro pré-SNV e hc/e CODATA 2018', () => {
    expect(computeLaserEnergyEv(532)).toBeCloseTo(1239.841984 / 532, 8);

    const xs: number[] = [];
    const ys: number[] = [];
    for (let x = 1000; x <= 3000; x += 2) {
      xs.push(x);
      ys.push(
        gaussian(x, 1350, 50, 600) +
          gaussian(x, 1585, 40, 1000) +
          gaussian(x, 2690, 35, 1800),
      );
    }

    const common = {
      baselineMethod: 'none' as const,
      laserWavelengthNm: 532,
      peakRatio: {
        enabled: true,
        peak1TargetCm1: 1350,
        peak2TargetCm1: 1585,
        toleranceCm1: 40,
        peak1Label: 'D',
        peak2Label: 'G',
      },
    };

    const resNone = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      { ...common, normalization: 'none' },
    );
    const resSnv = computeRaman(
      { rawShiftCm1: xs, rawIntensity: ys },
      { ...common, normalization: 'snv' },
    );

    expect(
      resSnv.warnings.some(
        (w) => w.code === 'RAMAN_SNV_RATIOS_PRE_SNV' && w.level === 'info',
      ),
    ).toBe(true);
    expect(resSnv.peakRatio!.intensityRatio!).toBeCloseTo(
      resNone.peakRatio!.intensityRatio!,
      6,
    );
    expect(resSnv.carbonMetrics!.idIgRatio!).toBeCloseTo(
      resNone.carbonMetrics!.idIgRatio!,
      6,
    );
    expect(resSnv.carbonMetrics!.i2dIgRatio!).toBeCloseTo(
      resNone.carbonMetrics!.i2dIgRatio!,
      6,
    );
    expect(resSnv.carbonMetrics!.crystalliteSizeLaNm!).toBeCloseTo(
      resNone.carbonMetrics!.crystalliteSizeLaNm!,
      6,
    );
    expect(resSnv.carbonMetrics!.defectDistanceLdNm!).toBeCloseTo(
      resNone.carbonMetrics!.defectDistanceLdNm!,
      6,
    );
    expect(resSnv.carbonMetrics!.defectDensityNdCm2!).toBeCloseTo(
      resNone.carbonMetrics!.defectDensityNdCm2!,
      2,
    );
  });
});
