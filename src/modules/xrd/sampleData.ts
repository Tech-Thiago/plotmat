import type { XrdParams } from './schema.ts';

/**
 * Conjunto de dados sintético fisicamente realista para demonstração do módulo de DRX.
 */
export interface XrdSamplePreset {
  id: string;
  name: string;
  description: string;
  badges: string[];
  twoThetaDeg: number[];
  intensity: number[];
  recommendedParams?: XrdParams;
}

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const LN_2 = Math.LN2;
const CU_KA1_ANGSTROM = 1.5406;

function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pseudoVoigt(
  x: number,
  x0: number,
  amp: number,
  fwhmDeg: number,
  eta: number,
): number {
  const u = (2 * (x - x0)) / fwhmDeg;
  const u2 = u * u;
  const g = Math.exp(-LN_2 * u2);
  const l = 1 / (1 + u2);
  return amp * (eta * l + (1 - eta) * g);
}

function computePeakFwhmDeg(
  twoThetaDeg: number,
  crystalliteNm: number,
  microstrain = 0,
): number {
  const thetaRad = (twoThetaDeg * 0.5) * DEG_TO_RAD;
  const betaRad =
    ((0.9 * CU_KA1_ANGSTROM) / (10 * crystalliteNm) +
      4 * microstrain * Math.sin(thetaRad)) /
    Math.cos(thetaRad);
  return betaRad * RAD_TO_DEG;
}

function buildZnODiffractogram(
  crystalliteNm: number,
  microstrain: number,
  intensityScale: number,
  seed: number,
): { twoThetaDeg: number[]; intensity: number[] } {
  const rng = createSeededRng(seed);
  const peaks = [
    { twoTheta: 31.77, amp: 570 * intensityScale, eta: 0.35 },
    { twoTheta: 34.42, amp: 440 * intensityScale, eta: 0.35 },
    { twoTheta: 36.25, amp: 1000 * intensityScale, eta: 0.35 },
    { twoTheta: 47.54, amp: 230 * intensityScale, eta: 0.35 },
    { twoTheta: 56.6, amp: 320 * intensityScale, eta: 0.35 },
  ];

  const twoThetaDeg: number[] = [];
  const intensity: number[] = [];

  for (let angle = 20; angle <= 65 + 1e-6; angle += 0.04) {
    const x = Number(angle.toFixed(4));
    let y = 32 + 12 * Math.exp(-0.04 * (x - 20));
    for (const pk of peaks) {
      const fwhm = computePeakFwhmDeg(pk.twoTheta, crystalliteNm, microstrain);
      y += pseudoVoigt(x, pk.twoTheta, pk.amp, fwhm, pk.eta);
    }
    const u1 = Math.max(1e-12, rng());
    const u2 = rng();
    const noise = 2.8 * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    twoThetaDeg.push(x);
    intensity.push(Number(Math.max(0, y + noise).toFixed(2)));
  }

  return { twoThetaDeg, intensity };
}

function buildSemicrystallinePolymer(): {
  twoThetaDeg: number[];
  intensity: number[];
} {
  const rng = createSeededRng(707);
  const peaks = [
    { twoTheta: 14.1, amp: 650, fwhm: 0.48, eta: 0.3 },
    { twoTheta: 17.0, amp: 950, fwhm: 0.5, eta: 0.3 },
    { twoTheta: 25.5, amp: 520, fwhm: 0.55, eta: 0.3 },
  ];

  const twoThetaDeg: number[] = [];
  const intensity: number[] = [];

  for (let angle = 8; angle <= 45 + 1e-6; angle += 0.04) {
    const x = Number(angle.toFixed(4));
    const halo = 420 * Math.exp(-LN_2 * Math.pow((2 * (x - 21.5)) / 10.5, 2));
    let y = 25 + halo;
    for (const pk of peaks) {
      y += pseudoVoigt(x, pk.twoTheta, pk.amp, pk.fwhm, pk.eta);
    }
    const u1 = Math.max(1e-12, rng());
    const u2 = rng();
    const noise = 2.5 * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
    twoThetaDeg.push(x);
    intensity.push(Number(Math.max(0, y + noise).toFixed(2)));
  }

  return { twoThetaDeg, intensity };
}

const znoMain = buildZnODiffractogram(25, 0.0018, 1.0, 101);
const polymerData = buildSemicrystallinePolymer();
const zno300 = buildZnODiffractogram(15, 0.0028, 0.85, 301);
const zno500 = buildZnODiffractogram(28, 0.0016, 1.0, 501);
const zno700 = buildZnODiffractogram(48, 0.0008, 1.15, 701);

/**
 * Difratogramas de exemplo individuais para exploração imediata da interface de DRX.
 */
export const XRD_SAMPLE_PRESETS: readonly XrdSamplePreset[] = [
  {
    id: 'xrd-zno-wurtzite',
    name: 'ZnO Wurtzita (Cu Kα₁)',
    description:
      'Difratograma sintético de ZnO nanocristalino (D ≈ 25 nm, ε ≈ 0,18%) com 5 reflexões características para Lei de Bragg, Scherrer e Williamson-Hall.',
    badges: ['Cu Kα₁', '5 picos', 'D ≈ 25 nm'],
    twoThetaDeg: znoMain.twoThetaDeg,
    intensity: znoMain.intensity,
    recommendedParams: {
      radiation: 'Cu_Ka1',
      baselineMethod: 'snip',
      snipIterations: 24,
      peakProfile: 'pseudo_voigt',
    },
  },
  {
    id: 'xrd-semicrystalline-polymer',
    name: 'Polímero Semicristalino + Halo Amorfo',
    description:
      'Picos cristalinos sobrepostos a halo amorfo largo (~21,5°), demonstrando remoção de fundo SNIP e estimativa de índice de cristalinidade.',
    badges: ['Halo amorfo', 'SNIP', 'Cristalinidade %'],
    twoThetaDeg: polymerData.twoThetaDeg,
    intensity: polymerData.intensity,
    recommendedParams: {
      radiation: 'Cu_Ka1',
      baselineMethod: 'snip',
      snipIterations: 24,
      peakProfile: 'pseudo_voigt',
    },
  },
];

/**
 * Lote comparativo de 3 difratogramas para demonstrar sobreposição e modo empilhado (offset).
 */
export const XRD_BATCH_PRESETS: readonly XrdSamplePreset[] = [
  {
    id: 'xrd-zno-300c',
    name: 'ZnO — 300 °C',
    description: 'Picos mais largos (cristalito ~15 nm).',
    badges: ['300 °C', '~15 nm'],
    twoThetaDeg: zno300.twoThetaDeg,
    intensity: zno300.intensity,
    recommendedParams: { radiation: 'Cu_Ka1', baselineMethod: 'snip' },
  },
  {
    id: 'xrd-zno-500c',
    name: 'ZnO — 500 °C',
    description: 'Crescimento intermediário (~28 nm).',
    badges: ['500 °C', '~28 nm'],
    twoThetaDeg: zno500.twoThetaDeg,
    intensity: zno500.intensity,
    recommendedParams: { radiation: 'Cu_Ka1', baselineMethod: 'snip' },
  },
  {
    id: 'xrd-zno-700c',
    name: 'ZnO — 700 °C',
    description: 'Picos estreitos de alta cristalinidade (~48 nm).',
    badges: ['700 °C', '~48 nm'],
    twoThetaDeg: zno700.twoThetaDeg,
    intensity: zno700.intensity,
    recommendedParams: { radiation: 'Cu_Ka1', baselineMethod: 'snip' },
  },
];
