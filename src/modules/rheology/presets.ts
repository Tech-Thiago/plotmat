import type { RheologyParams } from './schema.ts';

export interface RheologySamplePreset {
  id: string;
  name: string;
  description: string;
  badges: string[];
  xHeader: string;
  yHeader: string;
  y2Header?: string;
  xValues: number[];
  yValues: number[];
  y2Values?: number[];
  recommendedParams: Partial<RheologyParams>;
}

function logSpace(start: number, end: number, count: number): number[] {
  const logStart = Math.log10(start);
  const logEnd = Math.log10(end);
  const out: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const t = i / (count - 1);
    out.push(Number((10 ** (logStart + t * (logEnd - logStart))).toPrecision(5)));
  }
  return out;
}

/**
 * Ruído determinístico pequeno para realismo experimental mantendo precisão dos ajustes.
 */
function deterministicNoise(index: number, amplitude: number): number {
  return Math.sin(index * 1.91 + 0.4) * amplitude;
}

function buildPowerLawPreset(): RheologySamplePreset {
  // K = 4.5 Pa·s^n, n = 0.45, γ̇ de 0.1 a 1000 s^-1
  const K = 4.5;
  const n = 0.45;
  const xs = logSpace(0.1, 1000, 32);
  const ys = xs.map((g, i) => {
    const exact = K * g ** n;
    const noisy = exact * (1 + deterministicNoise(i, 0.004));
    return Number(noisy.toFixed(4));
  });

  return {
    id: 'flow-polymer-powerlaw',
    name: 'Fluxo — Solução Polimérica Pseudoplástica (Lei de Potência)',
    description:
      'Solução polimérica aquosa com forte afinamento por cisalhamento (shear-thinning): K = 4,5 Pa·sⁿ, n = 0,45 entre 0,1 e 1000 s⁻¹.',
    badges: ['Fluxo', 'Lei de Potência', 'K = 4,5 · n = 0,45'],
    xHeader: 'Shear_Rate (s^-1)',
    yHeader: 'Shear_Stress (Pa)',
    xValues: xs,
    yValues: ys,
    recommendedParams: {
      mode: 'flow',
      flowInputType: 'shear_stress',
      stressUnit: 'Pa',
      model: 'power_law',
      fitRange: null,
    },
  };
}

function buildHerschelBulkleyPreset(): RheologySamplePreset {
  // τ₀ = 18.0 Pa, K = 3.2 Pa·s^n, n = 0.62, γ̇ de 0.1 a 500 s^-1
  const tau0 = 18.0;
  const K = 3.2;
  const n = 0.62;
  const xs = logSpace(0.1, 500, 34);
  const ys = xs.map((g, i) => {
    const exact = tau0 + K * g ** n;
    const noisy = exact * (1 + deterministicNoise(i, 0.004));
    return Number(noisy.toFixed(4));
  });

  return {
    id: 'flow-ceramic-herschel-bulkley',
    name: 'Fluxo — Suspensão Cerâmica / Hidrogel (Herschel–Bulkley)',
    description:
      'Fluido viscoplástico com tensão de escoamento τ₀ = 18,0 Pa, K = 3,2 Pa·sⁿ e n = 0,62 entre 0,1 e 500 s⁻¹ (ajuste Levenberg–Marquardt).',
    badges: ['Fluxo', 'Herschel–Bulkley', 'τ₀ = 18 Pa'],
    xHeader: 'Shear_Rate (s^-1)',
    yHeader: 'Shear_Stress (Pa)',
    xValues: xs,
    yValues: ys,
    recommendedParams: {
      mode: 'flow',
      flowInputType: 'shear_stress',
      stressUnit: 'Pa',
      model: 'herschel_bulkley',
      fitRange: null,
    },
  };
}

function buildFrequencySweepPreset(): RheologySamplePreset {
  // Modelo Maxwell com G0 = 4000 Pa, λ = 0.10 s -> crossover exato em ω_c = 10.0 rad/s, G_c = 2000 Pa
  const G0 = 4000;
  const lambda = 0.1;
  const xs = logSpace(0.1, 300, 36);
  const gp = xs.map((w, i) => {
    const wl = w * lambda;
    const exact = (G0 * wl * wl) / (1 + wl * wl);
    return Number((exact * (1 + deterministicNoise(i, 0.004))).toFixed(3));
  });
  const gpp = xs.map((w, i) => {
    const wl = w * lambda;
    const exact = (G0 * wl) / (1 + wl * wl);
    return Number((exact * (1 + deterministicNoise(i + 7, 0.004))).toFixed(3));
  });

  return {
    id: 'osc-frequency-sweep-polymer',
    name: 'Oscilatório — Varredura de Frequência (Polímero Viscoelástico)',
    description:
      'Resposta viscoelástica tipo Maxwell (0,1–300 rad/s) com crossover claro G\' = G\'\' em ω_c ≈ 10,0 rad/s (λ_c ≈ 0,10 s) e viscosidade complexa |η*|.',
    badges: ['Oscilatório', 'Frequência', 'ω_c ≈ 10 rad/s · λ_c ≈ 0,10 s'],
    xHeader: 'Angular_Frequency (rad/s)',
    yHeader: "Storage_Modulus_G' (Pa)",
    y2Header: "Loss_Modulus_G'' (Pa)",
    xValues: xs,
    yValues: gp,
    y2Values: gpp,
    recommendedParams: {
      mode: 'oscillatory',
      oscillatorySubtype: 'frequency_sweep',
      freqUnit: 'rad_s',
      modulusUnit: 'Pa',
    },
  };
}

function buildAmplitudeSweepPreset(): RheologySamplePreset {
  // Platô LVR com G'₀ ≈ 1200 Pa até γ_LVR ≈ 10% e crossover G' = G'' em γ_c ≈ 85%
  const xs = logSpace(0.1, 300, 38);
  const gp = xs.map((gamma, i) => {
    const exact = 1200 / (1 + (gamma / 42) ** 2.05);
    const noise = gamma < 8 ? deterministicNoise(i, 0.003) : deterministicNoise(i, 0.004);
    return Number((exact * (1 + noise)).toFixed(3));
  });
  const gpp = xs.map((gamma, i) => {
    const overshoot =
      185 * Math.exp(-0.5 * ((Math.log(gamma) - Math.log(55)) / 0.85) ** 2);
    const exact = (140 + overshoot) / (1 + (gamma / 220) ** 1.2);
    return Number((exact * (1 + deterministicNoise(i + 11, 0.004))).toFixed(3));
  });

  return {
    id: 'osc-amplitude-sweep-hydrogel',
    name: 'Oscilatório — Varredura de Amplitude (Hidrogel — LVR e Fluxo)',
    description:
      'Hidrogel estruturado com platô viscoelástico linear G\'₀ ≈ 1200 Pa até γ_LVR ≈ 10% (critério 5%) e ponto de fluxo (crossover) em γ_c ≈ 85%.',
    badges: ['Oscilatório', 'Amplitude', "G'₀ ≈ 1200 Pa · γ_LVR ≈ 10% · γ_c ≈ 85%"],
    xHeader: 'Shear_Strain (%)',
    yHeader: "Storage_Modulus_G' (Pa)",
    y2Header: "Loss_Modulus_G'' (Pa)",
    xValues: xs,
    yValues: gp,
    y2Values: gpp,
    recommendedParams: {
      mode: 'oscillatory',
      oscillatorySubtype: 'amplitude_sweep',
      ampUnit: 'pct',
      modulusUnit: 'Pa',
      lvrTolerancePct: 5,
    },
  };
}

export const RHEOLOGY_SAMPLE_PRESETS: readonly RheologySamplePreset[] = [
  buildPowerLawPreset(),
  buildHerschelBulkleyPreset(),
  buildFrequencySweepPreset(),
  buildAmplitudeSweepPreset(),
];
