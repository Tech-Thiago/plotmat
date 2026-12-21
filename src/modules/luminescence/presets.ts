import { KB_EV_PER_K, type LuminescenceMode, type LuminescenceParams } from './schema.ts';

/**
 * Conjunto de dados didático pronto para carregamento imediato no módulo de Luminescência.
 */
export interface LuminescenceSamplePreset {
  id: string;
  name: string;
  mode: LuminescenceMode;
  description: string;
  badges: string[];
  xHeader: string;
  yHeader: string;
  xValues: number[];
  yValues: number[];
  recommendedParams: Partial<LuminescenceParams>;
}

/** Gerador determinístico simples para ruído experimental realista. */
function pseudoNoise(index: number, amplitude: number): number {
  const s = Math.sin(index * 12.9898 + 78.233) * 43758.5453;
  const frac = s - Math.floor(s);
  return (frac * 2 - 1) * amplitude;
}

function buildQuinineEmissionPreset(): LuminescenceSamplePreset {
  const xs: number[] = [];
  const ys: number[] = [];
  let idx = 0;
  for (let wl = 380; wl <= 620; wl += 1) {
    // Emissão típica de Sulfato de Quinina em H2SO4 0,1 M (λ_exc = 350 nm, λ_em ≈ 450 nm)
    const main = 950 * Math.exp(-0.5 * Math.pow((wl - 450) / 28, 2));
    const tail = 240 * Math.exp(-0.5 * Math.pow((wl - 492) / 38, 2));
    const val = Math.max(0, 6 + main + tail + pseudoNoise(idx, 4));
    xs.push(wl);
    ys.push(Math.round(val * 100) / 100);
    idx += 1;
  }
  return {
    id: 'lum-quinine-emission',
    name: 'Sulfato de Quinina (Emissão PL)',
    mode: 'spectrum',
    description:
      'Espectro de fluorescência em H₂SO₄ 0,1 M excitado a 350 nm (λ_máx ≈ 450 nm), ideal para validar Deslocamento de Stokes e coordenadas cromáticas CIE 1931 (azul-ciano).',
    badges: ['Emissão PL', 'λ_exc = 350 nm', 'Stokes + CIE 1931'],
    xHeader: 'Wavelength (nm)',
    yHeader: 'Intensity (a.u.)',
    xValues: xs,
    yValues: ys,
    recommendedParams: {
      mode: 'spectrum',
      spectrumType: 'emission',
      excitationWavelengthNm: 350,
      baselineMethod: 'none',
      normalization: 'none',
      minProminencePct: 5,
      minPeakDistanceNm: 15,
    },
  };
}

function buildEu3PhosphorPreset(): LuminescenceSamplePreset {
  const xs: number[] = [];
  const ys: number[] = [];
  const bands: Array<[number, number, number]> = [
    [580, 120, 4.5], // 5D0 -> 7F0
    [592, 340, 7.0], // 5D0 -> 7F1 (dipolo magnético)
    [612, 1080, 5.5], // 5D0 -> 7F2 (dipolo elétrico - componente 1)
    [619, 640, 6.2], // 5D0 -> 7F2 (componente Stark 2)
    [652, 165, 8.0], // 5D0 -> 7F3
    [701, 410, 7.5], // 5D0 -> 7F4
  ];

  let idx = 0;
  for (let wl = 560; wl <= 730; wl += 0.5) {
    let val = 8;
    for (const [c, amp, fwhm] of bands) {
      const half = fwhm * 0.5;
      const t = (wl - c) / half;
      const lor = amp / (1 + t * t);
      const gau = amp * Math.exp(-4 * Math.LN2 * Math.pow((wl - c) / fwhm, 2));
      val += 0.65 * lor + 0.35 * gau;
    }
    val = Math.max(0, val + pseudoNoise(idx, 3));
    xs.push(wl);
    ys.push(Math.round(val * 100) / 100);
    idx += 1;
  }

  return {
    id: 'lum-eu3-phosphor',
    name: 'Fósforo YVO₄:Eu³⁺ (Emissão f–f)',
    mode: 'spectrum',
    description:
      'Transições estreitas ⁵D₀ → ⁷F_J do íon Eu³⁺ no vermelho (~592, 612/619, 652 e 701 nm), ideal para detecção de picos estreitos, deconvolução Pseudo-Voigt e colorimetria vermelha.',
    badges: ['Terras-raras Eu³⁺', 'Deconvolução', 'CIE Vermelho'],
    xHeader: 'Wavelength (nm)',
    yHeader: 'Intensity (counts)',
    xValues: xs,
    yValues: ys,
    recommendedParams: {
      mode: 'spectrum',
      spectrumType: 'emission',
      excitationWavelengthNm: 394,
      baselineMethod: 'linear',
      minProminencePct: 4,
      minPeakDistanceNm: 5,
      minFwhmNm: 1,
      deconvolution: {
        enabled: true,
        fitMinNm: 602,
        fitMaxNm: 632,
        defaultProfile: 'pseudo_voigt',
        localBaseline: 'constant',
        maxIterations: 100,
        peaks: [
          {
            id: 'eu-612',
            label: '⁵D₀→⁷F₂ (a)',
            centerNm: 612,
            fwhmNm: 5.5,
            profile: 'pseudo_voigt',
            eta: 0.6,
          },
          {
            id: 'eu-619',
            label: '⁵D₀→⁷F₂ (b)',
            centerNm: 619,
            fwhmNm: 6.2,
            profile: 'pseudo_voigt',
            eta: 0.6,
          },
        ],
      },
    },
  };
}

function buildSternVolmerPreset(): LuminescenceSamplePreset {
  // Quinina + Iodeto (KI) em mM; K_SV ≈ 0,135 mM^-1 (= 135 M^-1), τ0 = 18,9 ns -> k_q ≈ 7,14e9 M^-1 s^-1
  const qMm = [0, 1, 2, 4, 6, 8, 10, 15, 20, 25];
  const f0 = 1000;
  const ksvTrue = 0.135;
  const fs = qMm.map((q, idx) => {
    const ratio = 1 + ksvTrue * q;
    const f = f0 / ratio + (q === 0 ? 0 : pseudoNoise(idx + 7, 3.2));
    return Math.round(f * 100) / 100;
  });

  return {
    id: 'lum-stern-volmer-ki',
    name: 'Supressão Stern-Volmer (Quinina + I⁻)',
    mode: 'quenching',
    description:
      'Supressão colisional clássica de Sulfato de Quinina (τ₀ = 18,9 ns) por iodeto de potássio (0–25 mM), determinando K_SV, k_q e parâmetros de ligação.',
    badges: ['Stern-Volmer', 'τ₀ = 18,9 ns', 'K_SV & k_q'],
    xHeader: '[KI] (mM)',
    yHeader: 'Fluorescence F (a.u.)',
    xValues: qMm,
    yValues: fs,
    recommendedParams: {
      mode: 'quenching',
      quenchingYMode: 'intensity',
      concentrationUnit: 'mM',
      tau0Ns: 18.9,
      freeIntercept: true,
      showDoubleLogFit: true,
    },
  };
}

function buildLifetimeBiexpPreset(): LuminescenceSamplePreset {
  // Decaimento TCSPC sintético em ns com pequena subida IRF em t = 2 ns, seguido por
  // y0 = 15, A1 = 6200 (τ1 = 1,8 ns) + A2 = 2800 (τ2 = 7,5 ns)
  const ts: number[] = [];
  const ints: number[] = [];
  const tPeak = 2.0;
  let idx = 0;
  for (let t = 0; t <= 40; t += 0.2) {
    let val: number;
    if (t < tPeak) {
      const frac = Math.exp(-Math.pow((t - tPeak) / 0.35, 2));
      val = 15 + 9000 * frac;
    } else {
      const dt = t - tPeak;
      val = 15 + 6200 * Math.exp(-dt / 1.8) + 2800 * Math.exp(-dt / 7.5);
    }
    const noise = pseudoNoise(idx, Math.sqrt(Math.max(10, val)) * 0.35);
    ts.push(Math.round(t * 100) / 100);
    ints.push(Math.max(1, Math.round((val + noise) * 100) / 100));
    idx += 1;
  }

  return {
    id: 'lum-lifetime-biexp',
    name: 'Decaimento TCSPC Biexponencial (ns)',
    mode: 'lifetime',
    description:
      'Curva de decaimento resolvida no tempo com duas populações emissoras (τ₁ ≈ 1,8 ns e τ₂ ≈ 7,5 ns), cálculo de ⟨τ⟩_amp, ⟨τ⟩_int e diagnóstico de resíduos.',
    badges: ['Tempo de Vida', 'Biexponencial', 'Escala Log'],
    xHeader: 'Time (ns)',
    yHeader: 'Counts',
    xValues: ts,
    yValues: ints,
    recommendedParams: {
      mode: 'lifetime',
      timeUnit: 'ns',
      decayModel: 'bi',
      autoDecayWindow: true,
      logScaleY: true,
    },
  };
}

/**
 * Avalia um pico glow sintético de 1ª ordem (Randall-Wilkins) usando aproximação assintótica
 * padrão da integral exponencial: ∫ exp(-E/kT) dT ≈ (k T² / E) exp(-E/kT) (1 - 2kT/E).
 */
function evalFirstOrderGlowPeak(
  tK: number,
  tmK: number,
  eaEv: number,
  iMax: number,
): number {
  const x = eaEv / (KB_EV_PER_K * tK);
  const xm = eaEv / (KB_EV_PER_K * tmK);
  // Relação de Randall-Wilkins normalizada em T_m (Kitis et al., 1998)
  const deltaM = (2 * KB_EV_PER_K * tmK) / eaEv;
  const deltaT = (2 * KB_EV_PER_K * tK) / eaEv;
  const expTerm = Math.exp(xm - x);
  const ratioT2 = (tK * tK) / (tmK * tmK);
  const exponent =
    1 +
    (eaEv / (KB_EV_PER_K * tK)) * ((tK - tmK) / tmK) -
    ratioT2 * expTerm * (1 - deltaT) -
    deltaM;
  if (!Number.isFinite(exponent) || exponent < -80) return 0;
  return iMax * Math.exp(exponent);
}

function buildThermoluminescencePreset(): LuminescenceSamplePreset {
  // Curva glow sintética inspirada no dosímetro TLD-100 (LiF:Mg,Ti):
  // Pico 3 (~150 °C / 423 K, E ≈ 1,10 eV) e Pico dosimétrico 5 (~210 °C / 483 K, E ≈ 1,45 eV)
  const tempsC: number[] = [];
  const ints: number[] = [];
  let idx = 0;
  for (let tc = 50; tc <= 320; tc += 1) {
    const tk = tc + 273.15;
    const p3 = evalFirstOrderGlowPeak(tk, 423.15, 1.1, 420);
    const p5 = evalFirstOrderGlowPeak(tk, 483.15, 1.45, 1650);
    const bg = 12 + 0.00018 * Math.pow(Math.max(0, tc - 200), 2.3);
    const val = Math.max(0, bg + p3 + p5 + pseudoNoise(idx, 4));
    tempsC.push(tc);
    ints.push(Math.round(val * 100) / 100);
    idx += 1;
  }

  return {
    id: 'lum-tl-tld100',
    name: 'Curva Glow TLD-100 (LiF:Mg,Ti)',
    mode: 'thermoluminescence',
    description:
      'Curva de termoluminescência sintética (β = 1 °C/s) com pico dosimétrico em ~210 °C (1ª ordem, E_a ≈ 1,45 eV) e fundo térmico suave, validando Chen (1969) e Urbach.',
    badges: ['Termoluminescência', 'Chen (1969)', 'T_m ≈ 210 °C'],
    xHeader: 'Temperature (C)',
    yHeader: 'TL Intensity (a.u.)',
    xValues: tempsC,
    yValues: ints,
    recommendedParams: {
      mode: 'thermoluminescence',
      temperatureUnit: 'C',
      heatingRateKPerS: 1,
      tlBaselineMethod: 'linear',
      tlMinProminencePct: 5,
      tlMinPeakDistanceK: 20,
    },
  };
}

/**
 * Lista de 5 presets didáticos cobrindo todos os 4 modos de análise de Luminescência.
 */
export const LUMINESCENCE_SAMPLE_PRESETS: readonly LuminescenceSamplePreset[] = [
  buildQuinineEmissionPreset(),
  buildEu3PhosphorPreset(),
  buildSternVolmerPreset(),
  buildLifetimeBiexpPreset(),
  buildThermoluminescencePreset(),
];
