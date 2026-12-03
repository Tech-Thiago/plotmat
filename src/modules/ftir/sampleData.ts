import type { FtirParams } from './schema.ts';

/**
 * Conjunto de dados espectrais sintético fisicamente realista para demonstração do módulo FTIR.
 */
export interface FtirSamplePreset {
  id: string;
  name: string;
  description: string;
  badges: string[];
  wavenumberCm1: number[];
  y: number[];
  yColumnHeader: string;
  recommendedParams?: FtirParams;
}

const LN_2 = Math.LN2;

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
  fwhmCm1: number,
  eta: number,
): number {
  const u = (2 * (x - x0)) / fwhmCm1;
  const u2 = u * u;
  const g = Math.exp(-LN_2 * u2);
  const l = 1 / (1 + u2);
  return amp * (eta * l + (1 - eta) * g);
}

function buildDescendingWavenumbers(
  startCm1 = 4000,
  endCm1 = 400,
  stepCm1 = 2,
): number[] {
  const count = Math.round((startCm1 - endCm1) / stepCm1) + 1;
  const xs = new Array<number>(count);
  for (let i = 0; i < count; i += 1) {
    xs[i] = Number((startCm1 - i * stepCm1).toFixed(2));
  }
  return xs;
}

function buildPolyesterFilmTransmittance(): {
  wavenumberCm1: number[];
  y: number[];
} {
  const rng = createSeededRng(1720);
  const wavenumberCm1 = buildDescendingWavenumbers(4000, 400, 2);
  const bands = [
    { wn: 3380, amp: 0.34, fwhm: 210, eta: 0.25 }, // O–H terminal / umidade
    { wn: 2920, amp: 0.44, fwhm: 28, eta: 0.3 }, // C–H assimétrico
    { wn: 2852, amp: 0.28, fwhm: 24, eta: 0.3 }, // C–H simétrico
    { wn: 1720, amp: 0.88, fwhm: 26, eta: 0.35 }, // C=O éster (PET)
    { wn: 1505, amp: 0.24, fwhm: 22, eta: 0.35 }, // C=C esqueleto aromático
    { wn: 1455, amp: 0.26, fwhm: 24, eta: 0.3 }, // CH2 dobramento
    { wn: 1245, amp: 0.72, fwhm: 44, eta: 0.35 }, // C–O éster
    { wn: 1095, amp: 0.56, fwhm: 38, eta: 0.35 }, // C–O–C
    { wn: 725, amp: 0.46, fwhm: 22, eta: 0.3 }, // =C–H aromático fora do plano
  ];

  const y = wavenumberCm1.map((wn) => {
    const baselineAbs = 0.03 + 0.06 * ((wn - 400) / 3600);
    let absVal = baselineAbs;
    for (const b of bands) {
      absVal += pseudoVoigt(wn, b.wn, b.amp, b.fwhm, b.eta);
    }
    absVal = Math.max(0.002, absVal + gaussianNoise(rng, 0.0012));
    const tPct = 100 * Math.pow(10, -absVal);
    return Number(tPct.toFixed(3));
  });

  return { wavenumberCm1, y };
}

function buildSilicaCeramicAbsorbance(): {
  wavenumberCm1: number[];
  y: number[];
} {
  const rng = createSeededRng(1085);
  const wavenumberCm1 = buildDescendingWavenumbers(4000, 400, 2);
  const bands = [
    { wn: 3420, amp: 0.26, fwhm: 230, eta: 0.25 }, // O–H silanóis / água adsorvida
    { wn: 1085, amp: 0.92, fwhm: 78, eta: 0.4 }, // Si–O–Si assimétrico
    { wn: 800, amp: 0.38, fwhm: 38, eta: 0.35 }, // Si–O–Si simétrico
    { wn: 465, amp: 0.56, fwhm: 50, eta: 0.4 }, // Si–O–Si flexão
  ];

  const y = wavenumberCm1.map((wn) => {
    const baselineAbs = 0.02 + 0.04 * ((wn - 400) / 3600);
    let absVal = baselineAbs;
    for (const b of bands) {
      absVal += pseudoVoigt(wn, b.wn, b.amp, b.fwhm, b.eta);
    }
    return Number(Math.max(0, absVal + gaussianNoise(rng, 0.0012)).toFixed(5));
  });

  return { wavenumberCm1, y };
}

function buildPolyethyleneAgingSpectrum(
  carbonylAmp: number,
  seed: number,
): { wavenumberCm1: number[]; y: number[] } {
  const rng = createSeededRng(seed);
  const wavenumberCm1 = buildDescendingWavenumbers(4000, 400, 2);
  const bands = [
    { wn: 3400, amp: 0.04 + carbonylAmp * 0.22, fwhm: 180, eta: 0.25 }, // Hidroperóxidos / O–H
    { wn: 2918, amp: 0.78, fwhm: 28, eta: 0.3 }, // CH2 assimétrico
    { wn: 2850, amp: 0.58, fwhm: 24, eta: 0.3 }, // CH2 simétrico
    { wn: 1715, amp: carbonylAmp, fwhm: 28, eta: 0.3 }, // C=O oxidação
    { wn: 1465, amp: 0.34, fwhm: 22, eta: 0.3 }, // CH2 referência interna
    { wn: 720, amp: 0.24, fwhm: 20, eta: 0.3 }, // CH2 rocking
  ];

  const y = wavenumberCm1.map((wn) => {
    const baselineAbs = 0.02 + 0.025 * ((wn - 400) / 3600);
    let absVal = baselineAbs;
    for (const b of bands) {
      if (b.amp <= 0) continue;
      absVal += pseudoVoigt(wn, b.wn, b.amp, b.fwhm, b.eta);
    }
    absVal = Math.max(0.002, absVal + gaussianNoise(rng, 0.001));
    return Number((100 * Math.pow(10, -absVal)).toFixed(3));
  });

  return { wavenumberCm1, y };
}

const polyester = buildPolyesterFilmTransmittance();
const silica = buildSilicaCeramicAbsorbance();
const pe0h = buildPolyethyleneAgingSpectrum(0.04, 410);
const pe24h = buildPolyethyleneAgingSpectrum(0.32, 420);
const pe72h = buildPolyethyleneAgingSpectrum(0.68, 430);

/**
 * Espectros FTIR individuais de demonstração para exploração imediata da interface.
 */
export const FTIR_SAMPLE_PRESETS: readonly FtirSamplePreset[] = [
  {
    id: 'ftir-polyester-film',
    name: 'Filme de Poliéster / PET (%T)',
    description:
      'Espectro sintético em %T (4000 → 400 cm⁻¹) com O–H largo, dubleto C–H alifático, C=O intenso (1720 cm⁻¹) e C–O/aromático para Rubberband e atribuição automática.',
    badges: ['%T (4000→400)', 'Rubberband', 'O–H / C–H / C=O / C–O'],
    wavenumberCm1: polyester.wavenumberCm1,
    y: polyester.y,
    yColumnHeader: 'Transmittance (%T)',
    recommendedParams: {
      inputMode: 'auto',
      displayMode: 'transmittance_pct',
      baselineMethod: 'rubberband',
      bandProfile: 'pseudo_voigt',
    },
  },
  {
    id: 'ftir-silica-ceramic',
    name: 'Sílica Cerâmica — SiO₂ (Absorbância)',
    description:
      'Espectro de cerâmica silicática em Absorbância com bandas características de Si–O–Si (1085, 800 e 465 cm⁻¹) e hidroxilas superficiais.',
    badges: ['Absorbância', 'Si–O–Si', 'Inorgânico'],
    wavenumberCm1: silica.wavenumberCm1,
    y: silica.y,
    yColumnHeader: 'Absorbance (u.a.)',
    recommendedParams: {
      inputMode: 'auto',
      displayMode: 'absorbance',
      baselineMethod: 'rubberband',
      bandProfile: 'pseudo_voigt',
    },
  },
];

/**
 * Lote comparativo de 3 espectros de polietileno oxidado para demonstrar empilhamento
 * e cálculo do Índice de Carbonila (1715 / 1465 cm⁻¹).
 */
export const FTIR_BATCH_PRESETS: readonly FtirSamplePreset[] = [
  {
    id: 'ftir-pe-0h',
    name: 'PE — 0 h',
    description: 'Polietileno virgem (carbonila residual mínima).',
    badges: ['0 h', '%T'],
    wavenumberCm1: pe0h.wavenumberCm1,
    y: pe0h.y,
    yColumnHeader: 'Transmittance (%T)',
    recommendedParams: {
      inputMode: 'auto',
      displayMode: 'transmittance_pct',
      baselineMethod: 'rubberband',
      bandRatio: {
        enabled: true,
        bandARange: [1670, 1760],
        bandBRange: [1425, 1505],
        mode: 'area',
      },
    },
  },
  {
    id: 'ftir-pe-24h',
    name: 'PE — 24 h',
    description: 'Início da termo-oxidação com crescimento de C=O em 1715 cm⁻¹.',
    badges: ['24 h', '%T'],
    wavenumberCm1: pe24h.wavenumberCm1,
    y: pe24h.y,
    yColumnHeader: 'Transmittance (%T)',
    recommendedParams: {
      inputMode: 'auto',
      displayMode: 'transmittance_pct',
      baselineMethod: 'rubberband',
      bandRatio: {
        enabled: true,
        bandARange: [1670, 1760],
        bandBRange: [1425, 1505],
        mode: 'area',
      },
    },
  },
  {
    id: 'ftir-pe-72h',
    name: 'PE — 72 h',
    description: 'Oxidação avançada com alto Índice de Carbonila.',
    badges: ['72 h', '%T'],
    wavenumberCm1: pe72h.wavenumberCm1,
    y: pe72h.y,
    yColumnHeader: 'Transmittance (%T)',
    recommendedParams: {
      inputMode: 'auto',
      displayMode: 'transmittance_pct',
      baselineMethod: 'rubberband',
      bandRatio: {
        enabled: true,
        bandARange: [1670, 1760],
        bandBRange: [1425, 1505],
        mode: 'area',
      },
    },
  },
];
