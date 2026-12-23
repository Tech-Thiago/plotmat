import { describe, expect, it } from 'vitest';
import {
  buildKineticsDetailsLatex,
  buildKineticsDetailsTsv,
  buildKineticsMaterialsMethodsText,
  buildKineticsProcessedCsv,
} from './kineticsAdapters.ts';
import {
  computeAvrami,
  computeIsoconversional,
  computeKissinger,
} from './kineticsCompute.ts';
import {
  AVRAMI_PP_ISOTHERMAL_PRESET,
  getKineticsPresetsByMode,
  ISOCONVERSIONAL_TGA_PRESET,
  KINETICS_SAMPLE_PRESETS,
  KISSINGER_ASTM_E698_PRESET,
} from './kineticsPresets.ts';
import { GAS_CONSTANT_R, KELVIN_OFFSET } from './kineticsSchema.ts';

describe('Cinética Térmica — Modo 1: Kissinger (ASTM E698)', () => {
  it('recupera Ea = 150,0 ± 0,5 kJ/mol, A ≈ 1e11 min⁻¹ (< 5% erro) e R² > 0,9999 no preset calibrado', () => {
    const res = computeKissinger(
      KISSINGER_ASTM_E698_PRESET.input,
      KISSINGER_ASTM_E698_PRESET.params,
    );

    expect(res.mode).toBe('kissinger');
    expect(res.pointCount).toBe(5);
    expect(res.eaKjMol).toBeGreaterThanOrEqual(149.5);
    expect(res.eaKjMol).toBeLessThanOrEqual(150.5);
    expect(Math.abs(res.preExpA - 1e11) / 1e11).toBeLessThan(0.05);
    expect(res.preExpUnit).toBe('min⁻¹');
    expect(res.r2).toBeGreaterThan(0.9999);
    expect(res.warnings).toHaveLength(0);
    expect(res.fitLine.xInvTp1000).toHaveLength(2);
    expect(res.fitLine.yFitted).toHaveLength(2);
  });

  it('suporta temperaturas em Kelvin e betaUnit = K_s com unidade coerente s⁻¹', () => {
    const res = computeKissinger(
      {
        points: KISSINGER_ASTM_E698_PRESET.input.points.map((p) => ({
          beta: p.beta / 60,
          tp: p.tp + KELVIN_OFFSET,
        })),
      },
      { tempUnit: 'K', betaUnit: 'K_s' },
    );

    expect(res.eaKjMol).toBeCloseTo(150.0, 0);
    expect(res.preExpUnit).toBe('s⁻¹');
    expect(Math.abs(res.preExpA - 1e11 / 60) / (1e11 / 60)).toBeLessThan(0.05);
  });

  it('emite diagnósticos para faixa estreita de β e exige >= 3 taxas distintas', () => {
    expect(() =>
      computeKissinger({
        points: [
          { beta: 5, tp: 396.7 },
          { beta: 10, tp: 413.13 },
        ],
      }),
    ).toThrow(/pelo menos 3/i);

    const narrow = computeKissinger({
      points: [
        { beta: 10, tp: 413.13 },
        { beta: 12, tp: 417.5 },
        { beta: 15, tp: 423.1 },
      ],
    });
    expect(
      narrow.warnings.some((w) => w.code === 'KISSINGER_NARROW_BETA_RANGE'),
    ).toBe(true);
  });
});

describe('Cinética Térmica — Modo 2: Isoconversional (OFW · ASTM E1641 + KAS)', () => {
  it('recupera Ea_KAS dentro de ±2% e Ea_OFW dentro de ±4% de 150 kJ/mol em α = 0,2, 0,5 e 0,8', () => {
    const res = computeIsoconversional(
      ISOCONVERSIONAL_TGA_PRESET.input,
      ISOCONVERSIONAL_TGA_PRESET.params,
    );

    expect(res.mode).toBe('isoconversional');
    expect(res.curveCount).toBe(4);
    expect(res.levels).toHaveLength(9);
    expect(res.isMultiStepSuggested).toBe(false);

    for (const targetAlpha of [0.2, 0.5, 0.8]) {
      const level = res.levels.find(
        (l) => Math.abs(l.alpha - targetAlpha) < 1e-6,
      );
      expect(level).toBeDefined();
      expect(Math.abs(level!.eaKasKjMol - 150) / 150).toBeLessThan(0.02);
      expect(Math.abs(level!.eaOfwKjMol - 150) / 150).toBeLessThan(0.04);
      expect(level!.r2Kas).toBeGreaterThan(0.999);
      expect(level!.r2Ofw).toBeGreaterThan(0.999);
    }

    expect(res.cvKasPct).toBeLessThan(2);
    expect(res.cvOfwPct).toBeLessThan(2);
  });

  it('dispara alerta explícito de cinética multietapa quando Ea(α) varia fortemente', () => {
    // Gera 4 curvas sintéticas com duas etapas de degradação de energias distintas
    // Etapa 1 (50% da massa): Ea1 = 100 kJ/mol, A1 = 1e8 min⁻¹
    // Etapa 2 (50% da massa): Ea2 = 220 kJ/mol, A2 = 1e14 min⁻¹
    const betas = [5, 10, 20, 40];
    const curves = betas.map((beta) => {
      const temp: number[] = [];
      const value: number[] = [];
      let int1 = 0;
      let int2 = 0;
      const tStart = 180;
      const tEnd = 650;
      const step = 2;
      let prevTK = tStart + KELVIN_OFFSET;
      const f1 = (tk: number) => Math.exp(-100_000 / (GAS_CONSTANT_R * tk));
      const f2 = (tk: number) => Math.exp(-220_000 / (GAS_CONSTANT_R * tk));

      for (let tC = tStart; tC <= tEnd; tC += step) {
        const currTK = tC + KELVIN_OFFSET;
        if (tC > tStart) {
          const h = (currTK - prevTK) / 10;
          for (let s = 0; s < 10; s += 1) {
            const a = prevTK + s * h;
            const b = a + h;
            const m = 0.5 * (a + b);
            int1 += (h / 6) * (f1(a) + 4 * f1(m) + f1(b));
            int2 += (h / 6) * (f2(a) + 4 * f2(m) + f2(b));
          }
          prevTK = currTK;
        }
        const a1 = 1 - Math.exp(-(1e8 / beta) * int1);
        const a2 = 1 - Math.exp(-(1e14 / beta) * int2);
        const alphaTotal = 0.5 * a1 + 0.5 * a2;
        temp.push(tC);
        value.push(alphaTotal);
      }

      return { label: `${beta} °C/min`, beta, temp, value };
    });

    const res = computeIsoconversional(
      { curves, sampleName: 'Degradação Duas Etapas' },
      { valueType: 'alpha', alphaMin: 0.1, alphaMax: 0.9, alphaStep: 0.1 },
    );

    expect(res.isMultiStepSuggested).toBe(true);
    expect(
      res.warnings.some((w) => w.code === 'ISOCONV_MULTISTEP_MECHANISM'),
    ).toBe(true);
    expect(res.cvKasPct).toBeGreaterThan(10);
  });
});

describe('Cinética Térmica — Modo 3: Avrami / JMAK (Cristalização Isotérmica)', () => {
  it('recupera n = 3,00 ± 0,02, t_1/2 = 8,00 ± 0,05 min e R² > 0,999 no preset PP 125 °C', () => {
    const res = computeAvrami(
      AVRAMI_PP_ISOTHERMAL_PRESET.input,
      AVRAMI_PP_ISOTHERMAL_PRESET.params,
    );

    expect(res.mode).toBe('avrami');
    expect(Math.abs(res.avramiN - 3.0)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(res.tHalfModel - 8.0)).toBeLessThanOrEqual(0.05);
    expect(res.tHalfExperimental).not.toBeNull();
    expect(Math.abs(res.tHalfExperimental! - 8.0)).toBeLessThanOrEqual(0.05);
    expect(res.r2).toBeGreaterThan(0.999);
    expect(res.mechanismHint).toMatch(/3D/i);
    expect(res.warnings).toHaveLength(0);
  });

  it('valida modo heat_flow_integrate (integração cumulativa por trapézios)', () => {
    // Fluxo de calor proporcional a dX/dt = k * n * t^(n-1) * exp(-k * t^n)
    const nTrue = 2.5;
    const tHalfTrue = 6.0;
    const kTrue = Math.LN2 / Math.pow(tHalfTrue, nTrue);
    const time: number[] = [];
    const heatFlow: number[] = [];

    for (let t = 0; t <= 20; t += 0.1) {
      time.push(Number(t.toFixed(3)));
      const dXdt =
        t <= 0
          ? 0
          : kTrue *
            nTrue *
            Math.pow(t, nTrue - 1) *
            Math.exp(-kTrue * Math.pow(t, nTrue));
      // Multiplicado por entalpia arbitrária (-85 J/g, pico exotérmico para baixo)
      heatFlow.push(-85 * dXdt);
    }

    const res = computeAvrami(
      { time, fraction: heatFlow },
      {
        timeUnit: 'min',
        fractionInput: 'heat_flow_integrate',
        inductionTimeT0: 0,
        fitAlphaMin: 0.05,
        fitAlphaMax: 0.9,
      },
    );

    expect(Math.abs(res.avramiN - nTrue)).toBeLessThan(0.05);
    expect(Math.abs(res.tHalfModel - tHalfTrue)).toBeLessThan(0.1);
    expect(res.r2).toBeGreaterThan(0.999);
  });

  it('valida inductionTimeT0 > 0 e entrada em porcentagem (percent_0_100)', () => {
    const t0 = 2.5;
    const nTrue = 3.0;
    const tHalfEffTrue = 5.0; // t_1/2 total = 7.5 min
    const kTrue = Math.LN2 / Math.pow(tHalfEffTrue, nTrue);

    const time: number[] = [];
    const pct: number[] = [];
    for (let t = 0; t <= 15; t += 0.25) {
      time.push(t);
      const tEff = t - t0;
      const x = tEff <= 0 ? 0 : 1 - Math.exp(-kTrue * Math.pow(tEff, nTrue));
      pct.push(x * 100);
    }

    const res = computeAvrami(
      { time, fraction: pct },
      {
        timeUnit: 'min',
        fractionInput: 'percent_0_100',
        inductionTimeT0: t0,
        fitAlphaMin: 0.05,
        fitAlphaMax: 0.9,
      },
    );

    expect(Math.abs(res.avramiN - nTrue)).toBeLessThan(0.02);
    expect(Math.abs(res.tHalfModelEff - tHalfEffTrue)).toBeLessThan(0.05);
    expect(Math.abs(res.tHalfModel - (t0 + tHalfEffTrue))).toBeLessThan(0.05);
    expect(res.r2).toBeGreaterThan(0.9999);
  });
});

describe('Cinética Térmica — Presets e Exportações (CSV #, TSV, LaTeX, Materiais e Métodos)', () => {
  it('disponibiliza os 3 presets calibrados e gera exportações válidas sem undefined/NaN', () => {
    expect(KINETICS_SAMPLE_PRESETS).toHaveLength(3);
    expect(getKineticsPresetsByMode('kissinger')).toHaveLength(1);
    expect(getKineticsPresetsByMode('isoconversional')).toHaveLength(1);
    expect(getKineticsPresetsByMode('avrami')).toHaveLength(1);

    const results = [
      {
        name: KISSINGER_ASTM_E698_PRESET.name,
        res: computeKissinger(
          KISSINGER_ASTM_E698_PRESET.input,
          KISSINGER_ASTM_E698_PRESET.params,
        ),
        citation: /ASTM E698/i,
      },
      {
        name: ISOCONVERSIONAL_TGA_PRESET.name,
        res: computeIsoconversional(
          ISOCONVERSIONAL_TGA_PRESET.input,
          ISOCONVERSIONAL_TGA_PRESET.params,
        ),
        citation: /ASTM E1641.*KAS|Ozawa–Flynn–Wall/i,
      },
      {
        name: AVRAMI_PP_ISOTHERMAL_PRESET.name,
        res: computeAvrami(
          AVRAMI_PP_ISOTHERMAL_PRESET.input,
          AVRAMI_PP_ISOTHERMAL_PRESET.params,
        ),
        citation: /Avrami \/ JMAK/i,
      },
    ];

    for (const item of results) {
      const csv = buildKineticsProcessedCsv(item.name, item.res, 'pt-BR');
      const tsv = buildKineticsDetailsTsv(item.name, item.res);
      const latex = buildKineticsDetailsLatex(item.name, item.res);
      const methods = buildKineticsMaterialsMethodsText(item.name, item.res);

      expect(csv.startsWith('# ')).toBe(true);
      expect(tsv).toContain('\t');
      expect(latex).toContain('\\toprule');
      expect(latex).toContain('\\midrule');
      expect(latex).toContain('\\bottomrule');
      expect(methods).toMatch(item.citation);

      for (const out of [csv, tsv, latex, methods]) {
        expect(out).not.toContain('undefined');
        expect(out).not.toContain('NaN');
      }
    }
  });
});
