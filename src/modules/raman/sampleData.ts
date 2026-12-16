import type { RamanParams } from './schema.ts';

export interface RamanSamplePreset {
  id: string;
  name: string;
  description: string;
  badges: string[];
  shiftCm1: number[];
  intensity: number[];
  recommendedParams: Partial<RamanParams>;
}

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

function pseudoVoigt(
  x: number,
  center: number,
  fwhm: number,
  amp: number,
  eta = 0.65,
): number {
  return (
    eta * lorentzian(x, center, fwhm, amp) +
    (1 - eta) * gaussian(x, center, fwhm, amp)
  );
}

/** Ruído determinístico leve para espectros de demonstração reprodutíveis. */
function deterministicNoise(index: number, seed: number, amp: number): number {
  const s = Math.sin(index * 12.9898 + seed * 78.233) * 43758.5453;
  const frac = s - Math.floor(s);
  return (frac - 0.5) * 2 * amp;
}

function buildCarbonSpectrum(options: {
  dAmp: number;
  dFwhm: number;
  gAmp: number;
  gFwhm: number;
  twoDAmp: number;
  twoDFwhm: number;
  fluorescenceAmp: number;
  seed: number;
}): { shiftCm1: number[]; intensity: number[] } {
  const shiftCm1: number[] = [];
  const intensity: number[] = [];

  for (let x = 800; x <= 3100; x += 4) {
    // Fundo curvo de fluorescência típico de excitação 532 nm em carbono/GO
    const u = (x - 800) / 2300;
    const fluor =
      options.fluorescenceAmp *
      (0.35 + 1.15 * u - 0.55 * u * u + 0.18 * Math.exp(-Math.pow((x - 1950) / 700, 2)));

    const dBand = pseudoVoigt(x, 1350, options.dFwhm, options.dAmp, 0.7);
    const gBand = pseudoVoigt(x, 1584, options.gFwhm, options.gAmp, 0.7);
    const twoDBand = pseudoVoigt(x, 2690, options.twoDFwhm, options.twoDAmp, 0.65);
    const dPlusGBand = pseudoVoigt(x, 2930, 120, options.dAmp * 0.14, 0.5);

    const noise = deterministicNoise(shiftCm1.length, options.seed, 12);
    const val = Math.max(0, fluor + dBand + gBand + twoDBand + dPlusGBand + noise);

    shiftCm1.push(x);
    intensity.push(Math.round(val * 100) / 100);
  }

  return { shiftCm1, intensity };
}

function buildTiO2AnataseSpectrum(): { shiftCm1: number[]; intensity: number[] } {
  const shiftCm1: number[] = [];
  const intensity: number[] = [];

  for (let x = 100; x <= 850; x += 1.5) {
    const u = (x - 100) / 750;
    const fluor = 180 + 260 * u - 90 * u * u;

    // Bandas clássicas da fase Anatase: Eg (144), Eg (197), B1g (399), A1g/B1g (516), Eg (639)
    const p144 = pseudoVoigt(x, 144, 14, 3400, 0.75);
    const p197 = pseudoVoigt(x, 197, 16, 420, 0.7);
    const p399 = pseudoVoigt(x, 399, 22, 860, 0.7);
    const p516 = pseudoVoigt(x, 516, 24, 790, 0.65);
    const p639 = pseudoVoigt(x, 639, 26, 1120, 0.7);

    const noise = deterministicNoise(shiftCm1.length, 42, 10);
    const val = Math.max(0, fluor + p144 + p197 + p399 + p516 + p639 + noise);

    shiftCm1.push(Math.round(x * 10) / 10);
    intensity.push(Math.round(val * 100) / 100);
  }

  return { shiftCm1, intensity };
}

function buildCrystallineSiSpectrum(): { shiftCm1: number[]; intensity: number[] } {
  const shiftCm1: number[] = [];
  const intensity: number[] = [];

  for (let x = 150; x <= 1150; x += 2) {
    const fluor = 95 + 0.04 * (x - 150);

    // Silício monocristalino: 2TA (303), modo óptico principal F2g (520.7), 2TO (965)
    const p303 = pseudoVoigt(x, 303, 28, 340, 0.6);
    const p520 = lorentzian(x, 520.7, 4.8, 5200);
    const p965 = gaussian(x, 965, 65, 420);

    const noise = deterministicNoise(shiftCm1.length, 77, 8);
    const val = Math.max(0, fluor + p303 + p520 + p965 + noise);

    shiftCm1.push(x);
    intensity.push(Math.round(val * 100) / 100);
  }

  return { shiftCm1, intensity };
}

const rgoData = buildCarbonSpectrum({
  dAmp: 1520,
  dFwhm: 64,
  gAmp: 1380,
  gFwhm: 52,
  twoDAmp: 620,
  twoDFwhm: 95,
  fluorescenceAmp: 820,
  seed: 11,
});

const tio2Data = buildTiO2AnataseSpectrum();
const siData = buildCrystallineSiSpectrum();

/**
 * Conjuntos de dados de exemplo realistas para o módulo Raman.
 */
export const RAMAN_SAMPLE_PRESETS: readonly RamanSamplePreset[] = [
  {
    id: 'raman-rgo-carbon',
    name: 'Óxido de Grafeno Reduzido (rGO)',
    description:
      'Espectro Raman com bandas D (~1350 cm⁻¹), G (~1584 cm⁻¹) e 2D (~2690 cm⁻¹) sobre fundo curvo de fluorescência e razão I_D/I_G pronta.',
    badges: ['Bandas D, G e 2D', 'Fluorescência', 'Razão I_D/I_G'],
    shiftCm1: rgoData.shiftCm1,
    intensity: rgoData.intensity,
    recommendedParams: {
      baselineMethod: 'poly_anchor',
      baselinePolyOrder: 3,
      baselineAnchorCount: 14,
      smoothing: { enabled: true, windowSize: 9, polyOrder: 2 },
      normalization: 'none',
      minProminencePct: 6,
      minPeakDistanceCm1: 40,
      peakRatio: {
        enabled: true,
        peak1TargetCm1: 1350,
        peak2TargetCm1: 1584,
        toleranceCm1: 60,
        peak1Label: 'D',
        peak2Label: 'G',
      },
    },
  },
  {
    id: 'raman-tio2-anatase',
    name: 'TiO₂ Anatase (Nanopartículas)',
    description:
      'Modos ativos da fase anatase (Eg 144, Eg 197, B₁g 399, A₁g/B₁g 516 e Eg 639 cm⁻¹) com fundo suave de fotoluminescência.',
    badges: ['144 cm⁻¹ (Eg)', '5 modos ativos', 'Óxido metálico'],
    shiftCm1: tio2Data.shiftCm1,
    intensity: tio2Data.intensity,
    recommendedParams: {
      baselineMethod: 'poly_anchor',
      baselinePolyOrder: 2,
      baselineAnchorCount: 12,
      smoothing: { enabled: false, windowSize: 7, polyOrder: 2 },
      normalization: 'none',
      minProminencePct: 5,
      minPeakDistanceCm1: 25,
      peakRatio: {
        enabled: false,
        peak1TargetCm1: 144,
        peak2TargetCm1: 639,
        toleranceCm1: 30,
        peak1Label: 'Eg(144)',
        peak2Label: 'Eg(639)',
      },
    },
  },
  {
    id: 'raman-crystalline-si',
    name: 'Silício Monocristalino (c-Si)',
    description:
      'Padrão clássico de calibração Raman (ASTM E1840) com pico óptico estreito F₂g em 520,7 cm⁻¹ e bandas de 2ª ordem em 303 e 965 cm⁻¹.',
    badges: ['520,7 cm⁻¹', 'Padrão ASTM E1840', 'FWHM estreita'],
    shiftCm1: siData.shiftCm1,
    intensity: siData.intensity,
    recommendedParams: {
      baselineMethod: 'linear',
      smoothing: { enabled: false, windowSize: 7, polyOrder: 2 },
      normalization: 'none',
      minProminencePct: 4,
      minPeakDistanceCm1: 30,
      peakRatio: {
        enabled: false,
        peak1TargetCm1: 303,
        peak2TargetCm1: 520.7,
        toleranceCm1: 30,
        peak1Label: '2TA',
        peak2Label: 'F₂g',
      },
    },
  },
];

const grapheneLowDefect = buildCarbonSpectrum({
  dAmp: 260,
  dFwhm: 44,
  gAmp: 1450,
  gFwhm: 26,
  twoDAmp: 2450,
  twoDFwhm: 36,
  fluorescenceAmp: 350,
  seed: 21,
});

const goHighDefect = buildCarbonSpectrum({
  dAmp: 1780,
  dFwhm: 86,
  gAmp: 1420,
  gFwhm: 68,
  twoDAmp: 310,
  twoDFwhm: 140,
  fluorescenceAmp: 1150,
  seed: 31,
});

/**
 * Lote comparativo de materiais carbonosos (Grafeno -> rGO -> GO) para
 * demonstração de empilhamento e evolução da razão I_D/I_G.
 */
export const RAMAN_BATCH_PRESETS: readonly RamanSamplePreset[] = [
  {
    id: 'raman-batch-graphene',
    name: 'Grafeno CVD (baixo defeito)',
    description: 'Grafeno com banda 2D intensa e baixa banda D (I_D/I_G ≈ 0,18).',
    badges: ['Grafeno', 'I_D/I_G baixa'],
    shiftCm1: grapheneLowDefect.shiftCm1,
    intensity: grapheneLowDefect.intensity,
    recommendedParams: RAMAN_SAMPLE_PRESETS[0].recommendedParams,
  },
  {
    ...RAMAN_SAMPLE_PRESETS[0],
    id: 'raman-batch-rgo',
    name: 'rGO (reduzido termicamente)',
  },
  {
    id: 'raman-batch-go',
    name: 'Óxido de Grafeno (GO)',
    description: 'GO com elevada desordem estrutural (I_D/I_G > 1,2) e forte fluorescência.',
    badges: ['GO', 'I_D/I_G alta'],
    shiftCm1: goHighDefect.shiftCm1,
    intensity: goHighDefect.intensity,
    recommendedParams: RAMAN_SAMPLE_PRESETS[0].recommendedParams,
  },
];
