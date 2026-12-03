import { describe, expect, it } from 'vitest';
import { buildLatexTable, buildTsvTable } from '../../core/export/tableExport.ts';
import {
  buildFtirBandsTableData,
  buildFtirSummaryTableData,
  computeFtir,
  defaultFtirParams,
  ftirModule,
  suggestAssignments,
} from './index.ts';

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
  fwhm: number,
  eta: number,
): number {
  const u = (2 * (x - x0)) / fwhm;
  const u2 = u * u;
  const g = Math.exp(-LN_2 * u2);
  const l = 1 / (1 + u2);
  return amp * (eta * l + (1 - eta) * g);
}

function buildWavenumberGrid(
  startCm1: number,
  endCm1: number,
  stepCm1: number,
): number[] {
  const ascending = endCm1 >= startCm1;
  const count = Math.round(Math.abs(endCm1 - startCm1) / stepCm1) + 1;
  const xs = new Array<number>(count);
  for (let i = 0; i < count; i += 1) {
    const val = ascending
      ? startCm1 + i * stepCm1
      : startCm1 - i * stepCm1;
    xs[i] = Number(val.toFixed(4));
  }
  return xs;
}

describe('modules/ftir — Etapa 1 (Motor de Cálculo FTIR)', () => {
  it('1. Polímero em %T (4000 → 400 cm⁻¹): detecta %T, preserva O–H largo com Rubberband e recupera bandas e atribuições', () => {
    const specs = [
      { wn: 3380, amp: 0.48, fwhm: 220, eta: 0.25 }, // O–H largo
      { wn: 2920, amp: 0.55, fwhm: 30, eta: 0.3 }, // C–H assimétrico
      { wn: 2850, amp: 0.36, fwhm: 26, eta: 0.3 }, // C–H simétrico
      { wn: 1720, amp: 0.85, fwhm: 28, eta: 0.35 }, // C=O forte
      { wn: 1240, amp: 0.52, fwhm: 44, eta: 0.35 }, // C–O
    ];

    const rng = createRng(1720);
    // Ordem decrescente padrão FTIR: 4000 -> 400 cm^-1
    const wnDesc = buildWavenumberGrid(4000, 400, 2);
    const tPctDesc = wnDesc.map((wn) => {
      // Linha de base inclinada suave em absorbância (espalhamento em alto ν̃)
      const baselineAbs = 0.04 + 0.08 * ((wn - 400) / 3600);
      let absSignal = baselineAbs;
      for (const s of specs) {
        absSignal += pseudoVoigt(wn, s.wn, s.amp, s.fwhm, s.eta);
      }
      absSignal = Math.max(0.001, absSignal + gaussianNoise(rng, 0.0012));
      return 100 * Math.pow(10, -absSignal);
    });

    const result = ftirModule.compute(
      {
        rawWavenumber: wnDesc,
        rawY: tPctDesc,
        sampleName: 'Poliester_Sintetico',
      },
      defaultFtirParams,
    );

    expect(result.wasReversed).toBe(true);
    expect(result.wasSorted).toBe(true);
    expect(result.detectedInputMode).toBe('transmittance_pct');
    expect(result.warnings.some((w) => w.code === 'FTIR_INPUT_MODE_DETECTED')).toBe(
      true,
    );
    expect(result.bands).toHaveLength(specs.length);

    // Bandas devem estar ordenadas de forma decrescente (4000 -> 400 cm^-1)
    for (let i = 0; i < specs.length; i += 1) {
      const band = result.bands[i];
      const expected = specs[i];

      expect(Math.abs(band.wavenumberCm1 - expected.wn)).toBeLessThan(2);
      const fwhmRelErr =
        Math.abs(band.fwhmCm1 - expected.fwhm) / expected.fwhm;
      expect(fwhmRelErr).toBeLessThan(0.06);
      expect(band.fitR2).toBeGreaterThan(0.98);
      expect(band.fitMethod).toBe('profile_fit');
    }

    const ohBand = result.bands[0];
    expect(ohBand.widthClass).toBe('larga');
    expect(
      ohBand.suggestedAssignments.some((a) => a.group.includes('O–H')),
    ).toBe(true);

    const ch1Band = result.bands[1];
    const ch2Band = result.bands[2];
    expect(
      ch1Band.suggestedAssignments.some((a) => a.group.includes('C–H')),
    ).toBe(true);
    expect(
      ch2Band.suggestedAssignments.some((a) => a.group.includes('C–H')),
    ).toBe(true);

    const coBand = result.bands[3];
    expect(coBand.intensityClass).toBe('muito_forte');
    expect(
      coBand.suggestedAssignments.some((a) => a.group.includes('C=O')),
    ).toBe(true);

    const etherBand = result.bands[4];
    expect(
      etherBand.suggestedAssignments.some((a) => a.group.includes('C–O')),
    ).toBe(true);
  });

  it('2. Invariância %T ↔ A em cerâmica/óxido (SiO₂): mesmos centros, FWHMs e áreas (< 0,5%) e atribuições Si–O–Si / M–O', () => {
    const specs = [
      { wn: 1080, amp: 0.78, fwhm: 65, eta: 0.4 }, // Si-O-Si assimétrico
      { wn: 800, amp: 0.34, fwhm: 38, eta: 0.35 }, // Si-O-Si simétrico
      { wn: 465, amp: 0.52, fwhm: 48, eta: 0.4 }, // Si-O-Si flexão / M-O
    ];

    const wn = buildWavenumberGrid(400, 1800, 2);
    const absorbanceY = wn.map((x) => {
      let a = 0.02 + 0.03 * ((x - 400) / 1400);
      for (const s of specs) {
        a += pseudoVoigt(x, s.wn, s.amp, s.fwhm, s.eta);
      }
      return a;
    });
    const transmittanceY = absorbanceY.map((a) => 100 * Math.pow(10, -a));

    const resAbs = computeFtir(
      { rawWavenumber: wn, rawY: absorbanceY, sampleName: 'SiO2_Abs' },
      { inputMode: 'auto', baselineMethod: 'rubberband' },
    );
    const resTrans = computeFtir(
      { rawWavenumber: wn, rawY: transmittanceY, sampleName: 'SiO2_T' },
      { inputMode: 'auto', baselineMethod: 'rubberband' },
    );

    expect(resAbs.detectedInputMode).toBe('absorbance');
    expect(resTrans.detectedInputMode).toBe('transmittance_pct');
    expect(resAbs.bands).toHaveLength(3);
    expect(resTrans.bands).toHaveLength(3);

    for (let i = 0; i < 3; i += 1) {
      const bA = resAbs.bands[i];
      const bT = resTrans.bands[i];
      const centerDiff = Math.abs(bA.wavenumberCm1 - bT.wavenumberCm1);
      const fwhmRelDiff =
        Math.abs(bA.fwhmCm1 - bT.fwhmCm1) / Math.max(bA.fwhmCm1, 1e-9);
      const areaRelDiff =
        Math.abs(bA.area - bT.area) / Math.max(bA.area, 1e-9);

      expect(centerDiff).toBeLessThan(0.05);
      expect(fwhmRelDiff).toBeLessThan(0.005);
      expect(areaRelDiff).toBeLessThan(0.005);
    }

    expect(
      resAbs.bands[0].suggestedAssignments.some((a) =>
        a.group.includes('Si–O–Si'),
      ),
    ).toBe(true);
    expect(
      resAbs.bands[1].suggestedAssignments.some((a) =>
        a.group.includes('Si–O–Si'),
      ),
    ).toBe(true);
    expect(
      resAbs.bands[2].suggestedAssignments.some(
        (a) => a.group.includes('Si–O–Si') || a.group.includes('M–O'),
      ),
    ).toBe(true);
  });

  it('3. Deconvolução de bandas sobrepostas (2920/2855 cm⁻¹ e Amida I/II 1650/1550 cm⁻¹) com erro < 2 cm⁻¹ e R² > 0,98', () => {
    const specs = [
      { wn: 2920, amp: 0.72, fwhm: 40, eta: 0.35 },
      { wn: 2855, amp: 0.48, fwhm: 34, eta: 0.35 },
      { wn: 1650, amp: 0.68, fwhm: 58, eta: 0.4 },
      { wn: 1550, amp: 0.5, fwhm: 52, eta: 0.4 },
    ];

    const rng = createRng(303);
    const wn = buildWavenumberGrid(1200, 3200, 2);
    const abs = wn.map((x) => {
      let y = 0.01;
      for (const s of specs) {
        y += pseudoVoigt(x, s.wn, s.amp, s.fwhm, s.eta);
      }
      return Math.max(0, y + gaussianNoise(rng, 0.001));
    });

    const result = computeFtir(
      { rawWavenumber: wn, rawY: abs },
      { inputMode: 'absorbance', baselineMethod: 'rubberband' },
    );

    expect(result.bands).toHaveLength(4);
    for (let i = 0; i < specs.length; i += 1) {
      const band = result.bands[i];
      const expected = specs[i];
      expect(Math.abs(band.wavenumberCm1 - expected.wn)).toBeLessThan(2);
      expect(band.fitR2).toBeGreaterThan(0.98);
      expect(band.fitMethod).toBe('profile_fit');
    }

    // Verifica atribuição Amida I e Amida II
    expect(
      result.bands[2].suggestedAssignments.some((a) =>
        a.group.includes('Amida I'),
      ),
    ).toBe(true);
    expect(
      result.bands[3].suggestedAssignments.some((a) =>
        a.group.includes('Amida II'),
      ),
    ).toBe(true);
  });

  it('4. Correção ATR (escala proporcional a ν̃/ν̃_ref) e máscara de CO₂ (elimina dubleto em 2350 cm⁻¹)', () => {
    const wn = buildWavenumberGrid(400, 3400, 2);
    const abs = wn.map((x) => {
      const bandLow = pseudoVoigt(x, 1000, 0.4, 35, 0.3);
      const bandHigh = pseudoVoigt(x, 2920, 0.4, 35, 0.3);
      // Dubleto de CO2 atmosférico em 2360 e 2338 cm^-1 (confinado à janela 2280–2400 cm^-1)
      const co2_1 = pseudoVoigt(x, 2360, 0.55, 10, 0);
      const co2_2 = pseudoVoigt(x, 2338, 0.45, 10, 0);
      return bandLow + bandHigh + co2_1 + co2_2;
    });

    const withoutAtr = computeFtir(
      { rawWavenumber: wn, rawY: abs },
      {
        inputMode: 'absorbance',
        baselineMethod: 'none',
        maskCo2: true,
        atrCorrection: { enabled: false },
      },
    );

    const withAtr = computeFtir(
      { rawWavenumber: wn, rawY: abs },
      {
        inputMode: 'absorbance',
        baselineMethod: 'none',
        maskCo2: true,
        atrCorrection: { enabled: true, refWavenumberCm1: 1000 },
      },
    );

    expect(
      withAtr.warnings.some((w) => w.code === 'FTIR_CO2_MASKED'),
    ).toBe(true);
    expect(
      withAtr.warnings.some((w) => w.code === 'FTIR_ATR_CORRECTION_APPLIED'),
    ).toBe(true);

    // Nenhuma banda deve permanecer na região 2280-2400 cm^-1
    expect(
      withAtr.bands.some(
        (b) => b.wavenumberCm1 >= 2280 && b.wavenumberCm1 <= 2400,
      ),
    ).toBe(false);
    expect(withAtr.bands).toHaveLength(2);
    expect(withoutAtr.bands).toHaveLength(2);

    const ratioWithout =
      withoutAtr.bands[0].absorbanceNet / withoutAtr.bands[1].absorbanceNet;
    const ratioWith =
      withAtr.bands[0].absorbanceNet / withAtr.bands[1].absorbanceNet;

    // A razão deve aumentar pelo fator 2920 / 1000 = 2,92
    const expectedFactor = 2920 / 1000;
    const observedFactor = ratioWith / ratioWithout;
    expect(Math.abs(observedFactor - expectedFactor) / expectedFactor).toBeLessThan(
      0.015,
    );
  });

  it('5. Razão de bandas (Índice de Carbonila 1715 / 1465 cm⁻¹) recuperada com erro < 3% por área e por altura', () => {
    const wn = buildWavenumberGrid(600, 2200, 1);
    const ampA = 0.75; // C=O em 1715 cm^-1
    const fwhmA = 26;
    const ampB = 0.3; // CH2 em 1465 cm^-1
    const fwhmB = 22;

    const abs = wn.map(
      (x) =>
        pseudoVoigt(x, 1715, ampA, fwhmA, 0.2) +
        pseudoVoigt(x, 1465, ampB, fwhmB, 0.2),
    );

    const trueHeightRatio = ampA / ampB; // 2.5
    const trueAreaRatio = (ampA * fwhmA) / (ampB * fwhmB); // (0.75*26)/(0.3*22) = 2.9545

    const resArea = computeFtir(
      { rawWavenumber: wn, rawY: abs },
      {
        inputMode: 'absorbance',
        baselineMethod: 'none',
        bandRatio: {
          enabled: true,
          bandARange: [1670, 1760],
          bandBRange: [1425, 1505],
          mode: 'area',
        },
      },
    );

    const resHeight = computeFtir(
      { rawWavenumber: wn, rawY: abs },
      {
        inputMode: 'absorbance',
        baselineMethod: 'none',
        bandRatio: {
          enabled: true,
          bandARange: [1670, 1760],
          bandBRange: [1425, 1505],
          mode: 'height',
        },
      },
    );

    expect(resArea.bandRatio?.ratio).not.toBeNull();
    expect(resHeight.bandRatio?.ratio).not.toBeNull();

    const areaErr =
      Math.abs((resArea.bandRatio!.ratio as number) - trueAreaRatio) /
      trueAreaRatio;
    const heightErr =
      Math.abs((resHeight.bandRatio!.ratio as number) - trueHeightRatio) /
      trueHeightRatio;

    expect(areaErr).toBeLessThan(0.03);
    expect(heightErr).toBeLessThan(0.03);
  });

  it('6. Casos de borda: transmitância saturada T = 0%, ruído plano sem bandas, dados fora de ordem/duplicados e NaN', () => {
    // 6a. T = 0% saturado dispara FTIR_ZERO_TRANSMITTANCE_CLAMPED sem NaN/Infinity
    const wnSat = buildWavenumberGrid(400, 2000, 4);
    const tSat = wnSat.map((x) => {
      if (Math.abs(x - 1100) <= 12) return 0;
      if (Math.abs(x - 1100) <= 30) return 20;
      return 90;
    });

    const resSat = computeFtir(
      { rawWavenumber: wnSat, rawY: tSat },
      { inputMode: 'transmittance_pct' },
    );

    expect(
      resSat.warnings.some((w) => w.code === 'FTIR_ZERO_TRANSMITTANCE_CLAMPED'),
    ).toBe(true);
    expect(resSat.absorbanceRaw.every(Number.isFinite)).toBe(true);
    expect(resSat.absorbanceCorrected.every(Number.isFinite)).toBe(true);
    expect(resSat.transmittanceCorrectedPct.every(Number.isFinite)).toBe(true);

    // 6b. Espectro ruidoso plano -> 0 bandas sem quebrar
    const rng = createRng(606);
    const wnFlat = buildWavenumberGrid(400, 4000, 5);
    const absFlat = wnFlat.map(() => 0.05 + gaussianNoise(rng, 0.002));
    const resFlat = computeFtir(
      { rawWavenumber: wnFlat, rawY: absFlat },
      { inputMode: 'absorbance' },
    );

    expect(resFlat.bands).toHaveLength(0);
    expect(
      resFlat.warnings.some((w) => w.code === 'FTIR_NO_BANDS_DETECTED'),
    ).toBe(true);

    // 6c. Números de onda fora de ordem, duplicados e com NaN
    const wnMessy = [1700, 1700, 1000, NaN, 1500, 1200, 800, 600];
    const absMessy = [0.6, 0.8, 0.2, 0.5, 0.1, 0.15, 0.05, 0.05];
    const resMessy = computeFtir(
      { rawWavenumber: wnMessy, rawY: absMessy },
      { inputMode: 'absorbance', baselineMethod: 'none' },
    );

    expect(resMessy.droppedCount).toBe(1);
    expect(resMessy.duplicateXCount).toBe(1);
    expect(resMessy.wasSorted).toBe(true);
    expect(resMessy.wavenumberCm1).toEqual([600, 800, 1000, 1200, 1500, 1700]);
    const idx1700 = resMessy.wavenumberCm1.indexOf(1700);
    expect(resMessy.absorbanceRaw[idx1700]).toBeCloseTo(0.7, 6);
  });

  it('7. Cobertura adicional: fração T, faixa [4000, 400], SNIP, atribuições sensíveis à largura e adaptadores de tabela', () => {
    // 7a. Detecção automática de transmitância em fração (0-1) + recorte de faixa invertido
    const wn = buildWavenumberGrid(400, 4000, 4);
    const tFrac = wn.map((x) => {
      const a = 0.02 + pseudoVoigt(x, 1725, 0.65, 28, 0.3);
      return Math.pow(10, -a);
    });
    const resFrac = computeFtir(
      { rawWavenumber: wn, rawY: tFrac },
      {
        inputMode: 'auto',
        wavenumberRange: [2000, 1400],
        baselineMethod: 'snip',
        snipIterations: 24,
      },
    );

    expect(resFrac.detectedInputMode).toBe('transmittance_frac');
    expect(resFrac.wavenumberCm1[0]).toBeGreaterThanOrEqual(1400);
    expect(
      resFrac.wavenumberCm1[resFrac.wavenumberCm1.length - 1],
    ).toBeLessThanOrEqual(2000);
    expect(resFrac.bands).toHaveLength(1);
    expect(Math.abs(resFrac.bands[0].wavenumberCm1 - 1725)).toBeLessThan(2);

    // 7b. Atribuições priorizam largura: 3640 estreita -> O–H livre/estrutural; 3350 larga -> O–H ligação H
    const ohFreeOrStruct = suggestAssignments(3640, 'estreita', 2);
    expect(
      ohFreeOrStruct.some(
        (a) => a.id === 'oh_livre' || a.id === 'oh_estrutural',
      ),
    ).toBe(true);

    const ohBroad = suggestAssignments(3350, 'larga', 2);
    expect(ohBroad[0]?.id).toBe('oh_hbond');

    // 7c. Adaptadores de tabela geram TSV e LaTeX válidos
    const bandsTable = buildFtirBandsTableData('PET_Filme', resFrac);
    const summaryTable = buildFtirSummaryTableData('PET_Filme', resFrac);
    const tsv = buildTsvTable(bandsTable);
    const latex = buildLatexTable(bandsTable);
    const summaryLatex = buildLatexTable(summaryTable);

    expect(tsv).toContain('ν̃ (cm⁻¹)');
    expect(tsv).toContain('1725');
    expect(latex).toContain('\\begin{table}');
    expect(latex).toContain('Atribuição provável');
    expect(summaryLatex).toContain('\\toprule');
  });

  it('8. Regressão: atribuições de H–O–H (água adsorvida) e CH₂ rocking, e aviso de saturação (A > 2,0)', () => {
    const waterSuggestions = suggestAssignments(1635, 'media', 3);
    expect(
      waterSuggestions.some(
        (s) => s.id === 'hoh_adsorbed_water' || s.group.includes('H–O–H'),
      ),
    ).toBe(true);

    const rockingSuggestions = suggestAssignments(722, 'estreita', 3);
    expect(
      rockingSuggestions.some(
        (s) =>
          s.id === 'ch2_long_chain_rocking' || s.group.includes('rocking'),
      ),
    ).toBe(true);

    const wn = buildWavenumberGrid(400, 2200, 2);
    const absSaturated = wn.map(
      (x) =>
        0.02 +
        pseudoVoigt(x, 1720, 2.45, 30, 0.3) +
        pseudoVoigt(x, 1100, 0.6, 40, 0.3),
    );
    const res = computeFtir(
      { rawWavenumber: wn, rawY: absSaturated },
      { inputMode: 'absorbance', baselineMethod: 'rubberband' },
    );

    const satWarning = res.warnings.find(
      (w) => w.code === 'FTIR_BAND_SATURATION_SUSPECTED',
    );
    expect(satWarning).toBeDefined();
    expect(satWarning?.level).toBe('warning');
    expect(satWarning?.message).toContain('1720');
  });
});
