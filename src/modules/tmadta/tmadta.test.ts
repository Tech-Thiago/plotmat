import { describe, expect, it } from 'vitest';
import {
  buildTmaDtaCsvMetadataHeader,
  buildTmaDtaMaterialsMethodsText,
  computeTmaDta,
  formatTmaTgUncertainty,
  TMADTA_METHODOLOGY,
  TMADTA_SAMPLE_PRESETS,
  tmadtaModule,
} from './index.ts';

describe('Módulo TMA / Dilatometria e DTA', () => {
  it('recupera CTE secante e OLS com erro < 1% em TMA linear puro (Al₂O₃, α = 8,0 × 10⁻⁶ °C⁻¹)', () => {
    const L0 = 10.0; // mm
    const alphaTrue = 8.0e-6; // °C^-1
    const temps: number[] = [];
    const dlUm: number[] = [];
    for (let t = 30; t <= 800; t += 5) {
      temps.push(t);
      dlUm.push(alphaTrue * (t - 30) * L0 * 1000);
    }

    const res = computeTmaDta(
      { rawTemperature: temps, rawSignal: dlUm, sampleName: 'Alumina' },
      {
        mode: 'tma',
        tempUnit: 'C',
        displacementUnit: 'um',
        initialLengthMm: L0,
        smoothing: { enabled: true, windowSize: 9, polyOrder: 2 },
        tgEnabled: true,
      },
    );

    const tma = res.tma!;
    expect(tma).not.toBeNull();
    expect(Math.abs(tma.alphaSecantPpmPerC - 8.0) / 8.0).toBeLessThan(0.01);
    expect(Math.abs(tma.alphaOlsPpmPerC - 8.0) / 8.0).toBeLessThan(0.01);
    expect(tma.cteOlsR2).toBeGreaterThan(0.9999);
    // Sem mudança de inclinação -> Tg não deve ser forçada
    expect(tma.glassTransition).toBeNull();
  });

  it('recupera T_g (< 0,5 °C), α₁ e α₂ (< 2%) e σ_Tg finita em TMA com transição vítrea', () => {
    const L0 = 10.0;
    const a1 = 65e-6;
    const a2 = 185e-6;
    const tgTrue = 105;
    const w = 3.0;
    const t0 = 30;
    const softplus = (u: number) => (u > 30 ? u : Math.log(1 + Math.exp(u)));

    const temps: number[] = [];
    const dlUm: number[] = [];
    for (let t = 30; t <= 160; t += 1) {
      const strain =
        a1 * (t - t0) +
        (a2 - a1) * w * (softplus((t - tgTrue) / w) - softplus((t0 - tgTrue) / w));
      temps.push(t);
      dlUm.push(strain * L0 * 1000);
    }

    const res = computeTmaDta(
      { rawTemperature: temps, rawSignal: dlUm, sampleName: 'PMMA Sintético' },
      {
        mode: 'tma',
        tempUnit: 'C',
        displacementUnit: 'um',
        initialLengthMm: L0,
        smoothing: { enabled: true, windowSize: 7, polyOrder: 2 },
        tgEnabled: true,
      },
    );

    const tg = res.tma!.glassTransition!;
    expect(tg).not.toBeNull();
    expect(Math.abs(tg.tgC - tgTrue)).toBeLessThan(0.5);
    expect(Math.abs(tg.preFit.alphaPpmPerC - 65) / 65).toBeLessThan(0.02);
    expect(Math.abs(tg.postFit.alphaPpmPerC - 185) / 185).toBeLessThan(0.02);
    expect(Number.isFinite(tg.sigmaTgC)).toBe(true);
    expect(tg.sigmaTgC).toBeGreaterThanOrEqual(0);
    expect(tg.sigmaTgC).toBeLessThan(1.0);
  });

  it('converte corretamente entrada em Kelvin para Celsius e unidades (µm, mm, %, ppm)', () => {
    const L0 = 10.0;
    const alphaTrue = 12.0e-6; // 12 ppm/°C
    const tempsC = Array.from({ length: 51 }, (_, i) => 50 + i * 2);
    const tempsK = tempsC.map((t) => t + 273.15);

    const strains = tempsC.map((t) => alphaTrue * (t - 50));
    const cases: Array<{
      unit: 'um' | 'mm' | 'pct' | 'ppm';
      values: number[];
    }> = [
      { unit: 'um', values: strains.map((s) => s * L0 * 1000) },
      { unit: 'mm', values: strains.map((s) => s * L0) },
      { unit: 'pct', values: strains.map((s) => s * 100) },
      { unit: 'ppm', values: strains.map((s) => s * 1e6) },
    ];

    for (const c of cases) {
      const res = computeTmaDta(
        { rawTemperature: tempsK, rawSignal: c.values },
        {
          mode: 'tma',
          tempUnit: 'K',
          displacementUnit: c.unit,
          initialLengthMm: L0,
          smoothing: { enabled: false, windowSize: 5, polyOrder: 2 },
          tgEnabled: false,
        },
      );
      expect(res.tma!.temperatureC[0]).toBeCloseTo(50, 4);
      expect(res.tma!.alphaOlsPpmPerC).toBeCloseTo(12.0, 3);
    }
  });

  it('classifica corretamente eventos endo/exo em exo_up e exo_down com T_pico e T_onset precisos (< 1,5 °C)', () => {
    // Pico triangular simétrico (onset exato em t0 = 560 °C, pico em 580 °C, fim em 600 °C)
    // e segundo pico triangular em 800..820..840 °C
    const temps: number[] = [];
    const sig: number[] = [];
    for (let t = 480; t <= 920; t += 1) {
      let y = 0;
      // Pico positivo (exo em exo_up, endo em exo_down): base 560..600, pico 580
      if (t >= 560 && t <= 580) y += (t - 560) * 1.5;
      else if (t > 580 && t <= 600) y += (600 - t) * 1.5;

      // Pico negativo (endo em exo_up, exo em exo_down): base 800..840, pico 820
      if (t >= 800 && t <= 820) y -= (t - 800) * 2.0;
      else if (t > 820 && t <= 840) y -= (840 - t) * 2.0;

      temps.push(t);
      sig.push(y);
    }

    const resUp = computeTmaDta(
      { rawTemperature: temps, rawSignal: sig },
      {
        mode: 'dta',
        tempUnit: 'C',
        signalUnit: 'uV',
        exoDirection: 'exo_up',
        smoothing: { enabled: false, windowSize: 5, polyOrder: 2 },
        minPeakProminencePct: 10,
        minPeakDistanceC: 30,
        detectTgStep: false,
      },
    );

    expect(resUp.dta!.events).toHaveLength(2);
    const [ev1Up, ev2Up] = resUp.dta!.events;
    expect(ev1Up.type).toBe('exothermic');
    expect(ev2Up.type).toBe('endothermic');
    expect(Math.abs(ev1Up.tPeakC - 580)).toBeLessThan(1.0);
    expect(Math.abs(ev1Up.tOnsetC - 560)).toBeLessThan(1.5);
    expect(Math.abs(ev2Up.tPeakC - 820)).toBeLessThan(1.0);
    expect(Math.abs(ev2Up.tOnsetC - 800)).toBeLessThan(1.5);

    // Invertendo convenção para exo_down: sinais trocam de classificação
    const resDown = computeTmaDta(
      { rawTemperature: temps, rawSignal: sig },
      {
        mode: 'dta',
        tempUnit: 'C',
        signalUnit: 'uV',
        exoDirection: 'exo_down',
        smoothing: { enabled: false, windowSize: 5, polyOrder: 2 },
        minPeakProminencePct: 10,
        minPeakDistanceC: 30,
        detectTgStep: false,
      },
    );
    expect(resDown.dta!.events[0].type).toBe('endothermic');
    expect(resDown.dta!.events[1].type).toBe('exothermic');
  });

  it('gera cabeçalho CSV (#) e Materiais e Métodos válidos para todos os 4 presets didáticos', () => {
    expect(TMADTA_SAMPLE_PRESETS).toHaveLength(4);
    expect(tmadtaModule.id).toBe('tmadta');
    expect(TMADTA_METHODOLOGY.bibliographicReferences?.length).toBeGreaterThanOrEqual(5);

    for (const preset of TMADTA_SAMPLE_PRESETS) {
      const res = computeTmaDta(
        {
          rawTemperature: preset.xValues,
          rawSignal: preset.yValues,
          sampleName: preset.name,
        },
        preset.recommendedParams,
      );

      const meta = buildTmaDtaCsvMetadataHeader(preset.name, res, 'pt-BR');
      expect(meta.length).toBeGreaterThanOrEqual(5);
      expect(meta.every((line) => line.startsWith('# '))).toBe(true);
      expect(meta.some((line) => line.includes(preset.name))).toBe(true);

      const methods = buildTmaDtaMaterialsMethodsText(preset.name, res);
      expect(methods).toContain('PlotMat');
      expect(methods).toContain(preset.name);
      expect(methods.length).toBeGreaterThan(80);
    }
  });

  it('detecta degrau pequeno de T_g (-2,8 µV em 585 °C) em DTA com picos grandes (+38 µV e -52 µV)', () => {
    const temps: number[] = [];
    const sigExoUp: number[] = [];
    let idx = 0;
    for (let t = 420; t <= 1120; t += 2) {
      const base = 1.5 - 0.0015 * (t - 420);
      // Degrau endotérmico pequeno (-2,8 µV em 585 °C) na convenção exo_up
      const tgStep = -2.8 / (1 + Math.exp(-(t - 585) / 5.5));
      // Pico exotérmico grande (+38 µV em 760 °C)
      const cryst = 38 * Math.exp(-0.5 * Math.pow((t - 760) / 14, 2));
      // Pico endotérmico grande (-52 µV em 980 °C)
      const melt = -52 * Math.exp(-0.5 * Math.pow((t - 980) / 18, 2));
      // Pequeno ruído determinístico na linha de base
      const s = Math.sin(idx * 12.9898 + 78.233) * 43758.5453;
      const noise = ((s - Math.floor(s)) * 2 - 1) * 0.04;
      temps.push(t);
      sigExoUp.push(base + tgStep + cryst + melt + noise);
      idx += 1;
    }

    const resUp = computeTmaDta(
      { rawTemperature: temps, rawSignal: sigExoUp, sampleName: 'Vidro DTA Tg pequeno' },
      {
        mode: 'dta',
        tempUnit: 'C',
        signalUnit: 'uV',
        exoDirection: 'exo_up',
        smoothing: { enabled: true, windowSize: 7, polyOrder: 2 },
        minPeakProminencePct: 8,
        minPeakDistanceC: 30,
        detectTgStep: true,
      },
    );

    expect(resUp.dta!.events).toHaveLength(2);
    expect(resUp.dta!.tgStep).not.toBeNull();
    const stepUp = resUp.dta!.tgStep!;
    expect(Math.abs(stepUp.tgMidC - 585)).toBeLessThanOrEqual(3.0);
    expect(stepUp.tgOnsetC).toBeLessThan(stepUp.tgMidC);
    expect(stepUp.tgEndC).toBeGreaterThan(stepUp.tgMidC);
    expect(stepUp.stepHeight).toBeGreaterThan(1.5);

    // Invertendo sinal e convenção para exo_down: degrau positivo (+2,8 µV) deve ser detectado em ~585 °C
    const sigExoDown = sigExoUp.map((v) => -v);
    const resDown = computeTmaDta(
      { rawTemperature: temps, rawSignal: sigExoDown },
      {
        mode: 'dta',
        tempUnit: 'C',
        signalUnit: 'uV',
        exoDirection: 'exo_down',
        smoothing: { enabled: true, windowSize: 7, polyOrder: 2 },
        minPeakProminencePct: 8,
        minPeakDistanceC: 30,
        detectTgStep: true,
      },
    );
    expect(resDown.dta!.tgStep).not.toBeNull();
    expect(Math.abs(resDown.dta!.tgStep!.tgMidC - 585)).toBeLessThanOrEqual(3.0);
  });

  it('formata incerteza pequena de T_g (0 < σ_Tg < 0,05 °C) sem arredondar para ± 0,0', () => {
    expect(formatTmaTgUncertainty(0.03)).toBe('± 0,03');
    expect(formatTmaTgUncertainty(0.012)).toBe('± 0,01');
    expect(formatTmaTgUncertainty(0.002)).toBe('± < 0,01');
    expect(formatTmaTgUncertainty(0.24)).toBe('± 0,2');
    expect(formatTmaTgUncertainty(0)).toBe('± 0,0');
  });
});
