import { describe, expect, it } from 'vitest';
import {
  buildLuminescenceCsvMetadataHeader,
  buildLuminescenceMaterialsMethodsText,
  buildLuminescenceSeedsFromPeaks,
  buildQuenchingInputFromBatch,
  computeCie1931FromSpectrum,
  computeLuminescence,
  computeStokesShift,
  evalGaussianNm,
  HC_EV_NM,
  KB_EV_PER_K,
  LUMINESCENCE_METHODOLOGY,
  LUMINESCENCE_SAMPLE_PRESETS,
  luminescenceModule,
} from './index.ts';

describe('Módulo de Espectroscopia de Luminescência', () => {
  it('calcula Deslocamento de Stokes em nm, cm^-1 e eV com precisão CODATA 2018', () => {
    const stokes = computeStokesShift(350, 450);
    expect(stokes).not.toBeNull();
    expect(stokes!.deltaLambdaNm).toBeCloseTo(100, 6);
    expect(stokes!.deltaWavenumberCm1).toBeCloseTo(6349.2063, 2);
    expect(stokes!.deltaEnergyEv).toBeCloseTo(
      HC_EV_NM * (1 / 350 - 1 / 450),
      6,
    );
  });

  it('executa deconvolução de duas bandas de emissão sobrepostas com R² > 0,99', () => {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let wl = 480; wl <= 620; wl += 0.5) {
      const b1 = evalGaussianNm(wl, 850, 535, 22);
      const b2 = evalGaussianNm(wl, 520, 562, 26);
      xs.push(wl);
      ys.push(b1 + b2);
    }

    const res = computeLuminescence(
      { rawX: xs, rawY: ys, sampleName: 'Duas Bandas Sintéticas' },
      {
        mode: 'spectrum',
        spectrumType: 'emission',
        excitationWavelengthNm: 450,
        deconvolution: {
          enabled: true,
          fitMinNm: 490,
          fitMaxNm: 610,
          defaultProfile: 'gaussian',
          localBaseline: 'none',
          maxIterations: 120,
          peaks: [
            { id: 'p1', label: 'B1', centerNm: 533, fwhmNm: 20, profile: 'gaussian' },
            { id: 'p2', label: 'B2', centerNm: 565, fwhmNm: 25, profile: 'gaussian' },
          ],
        },
      },
    );

    expect(res.spectrum).not.toBeNull();
    const deconv = res.spectrum!.deconvolution;
    expect(deconv).not.toBeNull();
    expect(deconv!.r2).toBeGreaterThan(0.99);
    expect(deconv!.components).toHaveLength(2);
    expect(deconv!.components[0].centerNm).toBeCloseTo(535, 0);
    expect(deconv!.components[1].centerNm).toBeCloseTo(562, 0);
    expect(deconv!.components[0].fwhmNm).toBeCloseTo(22, 0);
    expect(deconv!.components[1].fwhmNm).toBeCloseTo(26, 0);
  });

  it('calcula coordenadas cromáticas CIE 1931 para banda estreita verde (550 nm) e vermelha (615 nm)', () => {
    const makeBand = (center: number) => {
      const xs: number[] = [];
      const ys: number[] = [];
      for (let wl = 380; wl <= 780; wl += 1) {
        xs.push(wl);
        ys.push(evalGaussianNm(wl, 1000, center, 8));
      }
      return computeCie1931FromSpectrum(xs, ys);
    };

    const green = makeBand(550);
    expect(green).not.toBeNull();
    expect(green!.y).toBeGreaterThan(0.6);
    expect(green!.x).toBeGreaterThan(0.22);
    expect(green!.x).toBeLessThan(0.38);
    expect(green!.colorRegionLabel.toLowerCase()).toContain('verde');

    const red = makeBand(615);
    expect(red).not.toBeNull();
    expect(red!.x).toBeGreaterThan(0.6);
    expect(red!.y).toBeLessThan(0.35);
    expect(red!.colorRegionLabel.toLowerCase()).toContain('vermelho');
    expect(red!.cctK).toBeNull();

    // Azul saturado (454 nm, semelhante à quinina) deve retornar cctK = null (fora do locus Planckiano)
    const blue = makeBand(454);
    expect(blue).not.toBeNull();
    expect(blue!.x).toBeLessThan(0.2);
    expect(blue!.y).toBeLessThan(0.15);
    expect(blue!.cctK).toBeNull();

    // Espectro branco plano (iluminante equienérgetico E, próximo ao locus Planckiano) deve retornar CCT válida (~5450 K)
    const whiteXs: number[] = [];
    const whiteYs: number[] = [];
    for (let wl = 380; wl <= 780; wl += 2) {
      whiteXs.push(wl);
      whiteYs.push(1);
    }
    const white = computeCie1931FromSpectrum(whiteXs, whiteYs);
    expect(white).not.toBeNull();
    expect(white!.cctK).not.toBeNull();
    expect(white!.cctK!).toBeGreaterThan(4800);
    expect(white!.cctK!).toBeLessThan(6200);
  });

  it('recupera K_SV exato, k_q a partir de τ₀ e parâmetros log-log (K_a, n) em Stern-Volmer', () => {
    const f0 = 1200;
    const ksvTrueMm = 0.25; // 0,25 mM^-1 = 250 M^-1
    const tau0Ns = 10; // 10 ns -> k_q = 250 / 1e-8 = 2.5e10 M^-1 s^-1
    const qs = [0, 1, 2, 4, 8, 12, 16];
    const fs = qs.map((q) => f0 / (1 + ksvTrueMm * q));

    const res = computeLuminescence(
      { rawX: qs, rawY: fs, sampleName: 'SV Exato' },
      {
        mode: 'quenching',
        quenchingYMode: 'intensity',
        concentrationUnit: 'mM',
        tau0Ns,
        freeIntercept: true,
        showDoubleLogFit: true,
      },
    );

    const q = res.quenching!;
    expect(q).not.toBeNull();
    expect(q.ksv).toBeCloseTo(ksvTrueMm, 5);
    expect(q.ksvMolar).toBeCloseTo(250, 3);
    expect(q.intercept).toBeCloseTo(1.0, 5);
    expect(q.r2).toBeCloseTo(1.0, 6);
    expect(q.kqMolarPerS).toBeCloseTo(2.5e10, -6);

    // Em Stern-Volmer puro (F0/F = 1 + K_SV [Q]), (F0 - F)/F = K_SV [Q], logo n = 1 e K_a = K_SV
    expect(q.doubleLogFit).not.toBeNull();
    expect(q.doubleLogFit!.bindingSitesN).toBeCloseTo(1.0, 4);
    expect(q.doubleLogFit!.ka).toBeCloseTo(ksvTrueMm, 4);
    expect(q.doubleLogFit!.r2).toBeCloseTo(1.0, 6);
  });

  it('monta curva Stern-Volmer automaticamente a partir de um lote de espectros', () => {
    const makeSpec = (scale: number) => {
      const xs: number[] = [];
      const ys: number[] = [];
      for (let wl = 400; wl <= 520; wl += 2) {
        xs.push(wl);
        ys.push(evalGaussianNm(wl, 1000 * scale, 455, 30));
      }
      return { wavelengthNm: xs, intensity: ys };
    };

    const batchInput = buildQuenchingInputFromBatch([
      { concentration: 0, ...makeSpec(1.0) },
      { concentration: 5, ...makeSpec(1 / 1.5) },
      { concentration: 10, ...makeSpec(1 / 2.0) },
      { concentration: 20, ...makeSpec(1 / 3.0) },
    ]);
    const res = computeLuminescence(batchInput, {
      mode: 'quenching',
      concentrationUnit: 'mM',
    });
    expect(res.quenching!.ksv).toBeCloseTo(0.1, 4);
    expect(res.quenching!.r2).toBeCloseTo(1.0, 5);
  });

  it('recupera τ₁ em decaimento monoexponencial e τ₁, τ₂ em biexponencial com erro < 2%', () => {
    // Monoexponencial: y0 = 10, A1 = 5000, tau1 = 4.5 ns
    const tMono: number[] = [];
    const yMono: number[] = [];
    for (let t = 0; t <= 30; t += 0.25) {
      tMono.push(t);
      yMono.push(10 + 5000 * Math.exp(-t / 4.5));
    }
    const resMono = computeLuminescence(
      { rawX: tMono, rawY: yMono },
      { mode: 'lifetime', timeUnit: 'ns', decayModel: 'mono', autoDecayWindow: true },
    );
    expect(resMono.lifetime).not.toBeNull();
    expect(Math.abs(resMono.lifetime!.tau1 - 4.5) / 4.5).toBeLessThan(0.02);
    expect(resMono.lifetime!.r2).toBeGreaterThan(0.999);

    // Biexponencial: y0 = 12, A1 = 6000 (tau1 = 1.6 ns), A2 = 2500 (tau2 = 8.4 ns)
    const tBi: number[] = [];
    const yBi: number[] = [];
    for (let t = 0; t <= 45; t += 0.2) {
      tBi.push(t);
      yBi.push(12 + 6000 * Math.exp(-t / 1.6) + 2500 * Math.exp(-t / 8.4));
    }
    const resBi = computeLuminescence(
      { rawX: tBi, rawY: yBi },
      { mode: 'lifetime', timeUnit: 'ns', decayModel: 'bi', autoDecayWindow: true },
    );
    const lt = resBi.lifetime!;
    expect(lt).not.toBeNull();
    expect(Math.abs(lt.tau1 - 1.6) / 1.6).toBeLessThan(0.02);
    expect(Math.abs((lt.tau2 ?? 0) - 8.4) / 8.4).toBeLessThan(0.02);
    expect(lt.r2).toBeGreaterThan(0.999);
    expect(lt.tauAvgInt).toBeGreaterThan(lt.tauAvgAmp);
  });

  it('recupera T_m, μ_g (~0,42) e energia de ativação E_a (Chen 1969) em pico glow sintético de 1ª ordem', () => {
    const tmTrueK = 480; // 206,85 °C
    const eaTrueEv = 1.35;
    const tempsC: number[] = [];
    const ints: number[] = [];

    for (let tc = 100; tc <= 300; tc += 0.5) {
      const tk = tc + 273.15;
      const x = eaTrueEv / (KB_EV_PER_K * tk);
      const xm = eaTrueEv / (KB_EV_PER_K * tmTrueK);
      const deltaM = (2 * KB_EV_PER_K * tmTrueK) / eaTrueEv;
      const deltaT = (2 * KB_EV_PER_K * tk) / eaTrueEv;
      const exponent =
        1 +
        (eaTrueEv / (KB_EV_PER_K * tk)) * ((tk - tmTrueK) / tmTrueK) -
        ((tk * tk) / (tmTrueK * tmTrueK)) * Math.exp(xm - x) * (1 - deltaT) -
        deltaM;
      tempsC.push(tc);
      ints.push(exponent < -80 ? 0 : 1000 * Math.exp(exponent));
    }

    const res = computeLuminescence(
      { rawX: tempsC, rawY: ints, sampleName: 'Pico TL 1a Ordem' },
      {
        mode: 'thermoluminescence',
        temperatureUnit: 'C',
        heatingRateKPerS: 1,
        tlBaselineMethod: 'none',
      },
    );

    const tl = res.thermoluminescence!;
    expect(tl.peaks.length).toBeGreaterThanOrEqual(1);
    const pk = tl.mainPeak!;
    expect(Math.abs(pk.tmK - tmTrueK)).toBeLessThan(1.5);
    expect(pk.symmetryFactorMuG).toBeGreaterThan(0.39);
    expect(pk.symmetryFactorMuG).toBeLessThan(0.45);
    expect(pk.kineticOrderLabel).toContain('1ª ordem');
    expect(Math.abs(pk.eaChenMeanEv - eaTrueEv)).toBeLessThan(0.06);
  });

  it('gera sementes Auto filtrando estritamente a janela e usando fallback centralizado quando vazia', () => {
    const fakePeak = (wl: number) => ({
      index: 0,
      wavelengthNm: wl,
      energyEv: HC_EV_NM / wl,
      intensity: 500,
      rawIntensity: 500,
      relativeIntensityPct: 100,
      prominence: 400,
      prominencePct: 80,
      fwhmNm: 10,
      fwhmEv: 0.05,
      area: 5000,
      integrationWindowNm: [wl - 10, wl + 10] as [number, number],
      suggestedFluorophores: [],
    });

    const peaks = [fakePeak(592), fakePeak(612), fakePeak(619), fakePeak(701)];
    const inside = buildLuminescenceSeedsFromPeaks(peaks, 602, 632, 'pseudo_voigt');
    expect(inside).toHaveLength(2);
    expect(inside.map((s) => s.centerNm)).toEqual([612, 619]);

    // Janela sem picos detectados: 1 semente centralizada com FWHM = 15% da largura (40 nm -> 6 nm)
    const fallback = buildLuminescenceSeedsFromPeaks(peaks, 440, 480, 'gaussian');
    expect(fallback).toHaveLength(1);
    expect(fallback[0].centerNm).toBeCloseTo(460, 4);
    expect(fallback[0].fwhmNm).toBeCloseTo(6, 4);
  });

  it('gera cabeçalho CSV com metadados (#) e texto de Materiais e Métodos para todos os presets', () => {
    expect(LUMINESCENCE_SAMPLE_PRESETS).toHaveLength(5);
    expect(luminescenceModule.id).toBe('luminescence');
    expect(LUMINESCENCE_METHODOLOGY.bibliographicReferences?.length).toBeGreaterThanOrEqual(7);

    for (const preset of LUMINESCENCE_SAMPLE_PRESETS) {
      const res = computeLuminescence(
        { rawX: preset.xValues, rawY: preset.yValues, sampleName: preset.name },
        preset.recommendedParams,
      );
      const meta = buildLuminescenceCsvMetadataHeader(preset.name, res, 'pt-BR');
      expect(meta.length).toBeGreaterThanOrEqual(4);
      expect(meta.every((line) => line.startsWith('# '))).toBe(true);
      expect(meta.some((line) => line.includes(preset.name))).toBe(true);

      const methods = buildLuminescenceMaterialsMethodsText(preset.name, res);
      expect(methods).toContain('PlotMat');
      expect(methods).toContain(preset.name);
      expect(methods.length).toBeGreaterThan(80);
    }
  });

  it('converte baselineSlope da deconvolução para unidade física (u.a./nm)', () => {
    const trueSlope = 2.5; // u.a. / nm
    const trueInterceptAtMid = 150;
    const fitMin = 500;
    const fitMax = 600;
    const xMid = 0.5 * (fitMin + fitMax);

    const xs: number[] = [];
    const ys: number[] = [];
    for (let wl = fitMin; wl <= fitMax; wl += 1) {
      const base = trueInterceptAtMid + trueSlope * (wl - xMid);
      const peak = evalGaussianNm(wl, 800, 550, 18);
      xs.push(wl);
      ys.push(base + peak);
    }

    const res = computeLuminescence(
      { rawX: xs, rawY: ys },
      {
        mode: 'spectrum',
        baselineMethod: 'none',
        clampNegativeAfterBaseline: false,
        deconvolution: {
          enabled: true,
          fitMinNm: fitMin,
          fitMaxNm: fitMax,
          defaultProfile: 'gaussian',
          localBaseline: 'linear',
          maxIterations: 120,
          peaks: [
            { id: 'p1', label: 'B1', centerNm: 549, fwhmNm: 20, profile: 'gaussian' },
          ],
        },
      },
    );

    const deconv = res.spectrum!.deconvolution!;
    expect(deconv).not.toBeNull();
    expect(deconv.r2).toBeGreaterThan(0.999);
    expect(deconv.baselineSlope).toBeCloseTo(trueSlope, 2);
  });

  it('descarta picos de termoluminescência com T <= 0 K sem gerar E_a de Urbach negativo', () => {
    const tempsK: number[] = [];
    const ints: number[] = [];
    // Um pico espúrio em T = -20 K (não físico) e um pico válido em T = 400 K
    for (let t = -60; t <= 480; t += 2) {
      const badPeak = evalGaussianNm(t, 900, -20, 16);
      const goodPeak = evalGaussianNm(t, 1000, 400, 24);
      tempsK.push(t);
      ints.push(badPeak + goodPeak);
    }

    const res = computeLuminescence(
      { rawX: tempsK, rawY: ints },
      {
        mode: 'thermoluminescence',
        temperatureUnit: 'K',
        tlBaselineMethod: 'none',
      },
    );

    expect(
      res.warnings.some((w) => w.code === 'TL_NON_POSITIVE_KELVIN'),
    ).toBe(true);
    const tl = res.thermoluminescence!;
    expect(tl.peaks).toHaveLength(1);
    expect(tl.peaks[0].tmK).toBeCloseTo(400, 0);
    expect(tl.peaks.every((p) => p.tmK > 0 && p.eaUrbachEv > 0)).toBe(true);
  });
});
