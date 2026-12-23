import {
  computeFieldFromGFactor,
  evalGaussianDerivative,
  evalLorentzianDerivative,
} from './compute.ts';
import type { EprParams } from './schema.ts';

/**
 * Conjunto de dados didático pronto para carregamento imediato no módulo CW-EPR.
 */
export interface EprSamplePreset {
  id: string;
  name: string;
  description: string;
  badges: string[];
  xHeader: string;
  yHeader: string;
  xValues: number[];
  yValues: number[];
  recommendedParams: Partial<EprParams>;
}

/** Gerador determinístico de ruído experimental suave para reprodutibilidade nos testes. */
function pseudoNoise(index: number, amplitude: number): number {
  const s = Math.sin(index * 12.9898 + 78.233) * 43758.5453;
  const frac = s - Math.floor(s);
  return (frac * 2 - 1) * amplitude;
}

/**
 * Preset 1: Radical Orgânico — DPPH (Referência Banda X, 9,500 GHz)
 * Linha Lorentziana pura em g = 2,0036 (B0 ≈ 338,77 mT), ΔB_pp = 0,18 mT.
 */
function buildDpphPreset(): EprSamplePreset {
  const freqGhz = 9.5;
  const gRef = 2.0036;
  const b0 = computeFieldFromGFactor(freqGhz, gRef); // ~338.7669 mT
  const deltaBpp = 0.18;
  const ampPp = 1000;

  const xs: number[] = [];
  const ys: number[] = [];
  const bStart = b0 - 2.5;
  const bEnd = b0 + 2.5;
  const step = 0.01;
  let idx = 0;

  for (let b = bStart; b <= bEnd + 1e-9; b += step) {
    const val =
      evalLorentzianDerivative(b, ampPp, b0, deltaBpp) + pseudoNoise(idx, 1.2);
    xs.push(Math.round(b * 10000) / 10000);
    ys.push(Math.round(val * 1000) / 1000);
    idx += 1;
  }

  return {
    id: 'epr-dpph-xband',
    name: 'Radical Orgânico — DPPH (Referência Banda X, 9,500 GHz)',
    description:
      'Padrão primário de calibração em EPR (2,2-difenil-1-picrilhidrazil) com linha Lorentziana pura estreita em g = 2,0036 (B₀ ≈ 338,77 mT, ΔB_pp = 0,18 mT).',
    badges: ['Banda X (9,500 GHz)', 'g = 2,0036', 'Lorentziana pura'],
    xHeader: 'Magnetic Field (mT)',
    yHeader: 'dχ"/dB (a.u.)',
    xValues: xs,
    yValues: ys,
    recommendedParams: {
      fieldUnit: 'mT',
      microwaveFreqGhz: freqGhz,
      inputType: 'first_derivative',
      derivativeBaseline: 'linear',
      baselineEdgeFraction: 0.1,
      absorptionBaseline: 'linear',
      smoothingEnabled: false,
      lineshapeModel: 'auto',
    },
  };
}

/**
 * Preset 2: Defeito em Cerâmica — Vacância de Oxigênio em ZnO (9,450 GHz)
 * Sinal Gaussiano em g = 1,9600 (B0 ≈ 344,48 mT), ΔB_pp = 0,85 mT,
 * com leve drift linear de linha de base para demonstrar a correção em 2 estágios.
 */
function buildZnoVacancyPreset(): EprSamplePreset {
  const freqGhz = 9.45;
  const gRef = 1.96;
  const b0 = computeFieldFromGFactor(freqGhz, gRef); // ~344.4802 mT
  const deltaBpp = 0.85;
  const ampG = 420; // I_pp = 840

  const xs: number[] = [];
  const ys: number[] = [];
  const bStart = b0 - 8.5;
  const bEnd = b0 + 8.5;
  const step = 0.05;
  let idx = 0;

  for (let b = bStart; b <= bEnd + 1e-9; b += step) {
    // Leve drift linear de cavidade/linha de base (~3%–6% da amplitude)
    const drift = 18 + 2.4 * (b - b0);
    const signal = evalGaussianDerivative(b, ampG, b0, deltaBpp);
    const val = signal + drift + pseudoNoise(idx, 2.5);
    xs.push(Math.round(b * 10000) / 10000);
    ys.push(Math.round(val * 1000) / 1000);
    idx += 1;
  }

  return {
    id: 'epr-zno-vacancy',
    name: 'Defeito em Cerâmica — Vacância de Oxigênio em ZnO (9,450 GHz)',
    description:
      'Sinal característico de vacâncias de oxigênio / doadores rasos em ZnO em g = 1,9600 (B₀ ≈ 344,48 mT, ΔB_pp = 0,85 mT) com drift linear de linha de base para demonstrar a correção em 2 estágios.',
    badges: ['Banda X (9,450 GHz)', 'g = 1,9600', 'Drift linear + 2 estágios'],
    xHeader: 'Magnetic Field (mT)',
    yHeader: 'dχ"/dB (a.u.)',
    xValues: xs,
    yValues: ys,
    recommendedParams: {
      fieldUnit: 'mT',
      microwaveFreqGhz: freqGhz,
      inputType: 'first_derivative',
      derivativeBaseline: 'linear',
      baselineEdgeFraction: 0.12,
      absorptionBaseline: 'linear',
      smoothingEnabled: false,
      lineshapeModel: 'auto',
    },
  };
}

/**
 * Preset 3: Radical Nitroxida — TEMPO (Tripleto Hiperfino ¹⁴N, I = 1)
 * 3 linhas em g = 2,0058, A = 1,62 mT (~45,5 MHz), ΔB_pp = 0,22 mT.
 */
function buildTempoPreset(): EprSamplePreset {
  const freqGhz = 9.5;
  const gIso = 2.0058;
  const bCenter = computeFieldFromGFactor(freqGhz, gIso); // ~338.3953 mT
  const aMt = 1.62;
  const deltaBpp = 0.22;

  // 3 componentes m_I = -1, 0, +1 (leve redução de amplitude na linha de campo alto por mobilidade)
  const components: Array<{ b0: number; ampPp: number; w: number }> = [
    { b0: bCenter - aMt, ampPp: 760, w: deltaBpp },
    { b0: bCenter, ampPp: 800, w: deltaBpp },
    { b0: bCenter + aMt, ampPp: 710, w: deltaBpp * 1.04 },
  ];

  const xs: number[] = [];
  const ys: number[] = [];
  const bStart = bCenter - 4.5;
  const bEnd = bCenter + 4.5;
  const step = 0.015;
  let idx = 0;

  for (let b = bStart; b <= bEnd + 1e-9; b += step) {
    let val = 0;
    for (const c of components) {
      val += evalLorentzianDerivative(b, c.ampPp, c.b0, c.w);
    }
    val += pseudoNoise(idx, 1.5);
    xs.push(Math.round(b * 10000) / 10000);
    ys.push(Math.round(val * 1000) / 1000);
    idx += 1;
  }

  return {
    id: 'epr-tempo-triplet',
    name: 'Radical Nitroxida — TEMPO (Tripleto Hiperfino ¹⁴N, I = 1)',
    description:
      'Sonda de spin nitroxida TEMPO em solução apresentando tripleto hiperfino do núcleo ¹⁴N (I = 1, 2I + 1 = 3 linhas) em g = 2,0058 e A = 1,62 mT (≈ 45,5 MHz).',
    badges: ['Tripleto ¹⁴N (I = 1)', 'g = 2,0058', 'A = 1,62 mT'],
    xHeader: 'Magnetic Field (mT)',
    yHeader: 'dχ"/dB (a.u.)',
    xValues: xs,
    yValues: ys,
    recommendedParams: {
      fieldUnit: 'mT',
      microwaveFreqGhz: freqGhz,
      inputType: 'first_derivative',
      derivativeBaseline: 'linear',
      baselineEdgeFraction: 0.1,
      absorptionBaseline: 'linear',
      smoothingEnabled: false,
      lineshapeModel: 'auto',
    },
  };
}

/**
 * Preset 4: Íon Paramagnético — Mn²⁺ em Matriz Óxida (Sexteto Hiperfino, I = 5/2)
 * 6 linhas em g = 2,0010, A = 8,80 mT (88,0 G), ΔB_pp = 0,90 mT.
 */
function buildMn2SextetPreset(): EprSamplePreset {
  const freqGhz = 9.5;
  const gIso = 2.001;
  const bCenter = computeFieldFromGFactor(freqGhz, gIso); // ~339.2071 mT
  const aMt = 8.8;
  const deltaBpp = 0.9;
  const mIs = [-2.5, -1.5, -0.5, 0.5, 1.5, 2.5];

  const xs: number[] = [];
  const ys: number[] = [];
  const bStart = bCenter - 32.0;
  const bEnd = bCenter + 32.0;
  const step = 0.1;
  let idx = 0;

  for (let b = bStart; b <= bEnd + 1e-9; b += step) {
    let val = 0;
    for (let k = 0; k < mIs.length; k += 1) {
      const bLine = bCenter + mIs[k] * aMt;
      const ampG = 320 + (k === 2 || k === 3 ? 25 : 0);
      val += evalGaussianDerivative(b, ampG, bLine, deltaBpp);
    }
    val += pseudoNoise(idx, 1.8);
    xs.push(Math.round(b * 10000) / 10000);
    ys.push(Math.round(val * 1000) / 1000);
    idx += 1;
  }

  return {
    id: 'epr-mn2-sextet',
    name: 'Íon Paramagnético — Mn²⁺ em Matriz Óxida (Sexteto Hiperfino, I = 5/2)',
    description:
      'Espectro característico do íon ⁵⁵Mn²⁺ (3d⁵, I = 5/2, 2I + 1 = 6 linhas hiperfinas) diluído em matriz óxida com g = 2,0010, A = 8,80 mT (88,0 G) e ΔB_pp = 0,90 mT.',
    badges: ['Sexteto ⁵⁵Mn²⁺ (I = 5/2)', 'g = 2,0010', 'A = 8,80 mT (88 G)'],
    xHeader: 'Magnetic Field (mT)',
    yHeader: 'dχ"/dB (a.u.)',
    xValues: xs,
    yValues: ys,
    recommendedParams: {
      fieldUnit: 'mT',
      microwaveFreqGhz: freqGhz,
      inputType: 'first_derivative',
      derivativeBaseline: 'linear',
      baselineEdgeFraction: 0.08,
      absorptionBaseline: 'linear',
      smoothingEnabled: false,
      lineshapeModel: 'auto',
    },
  };
}

/**
 * Lista dos 4 presets didáticos e calibrados do módulo CW-EPR.
 */
export const EPR_SAMPLE_PRESETS: readonly EprSamplePreset[] = [
  buildDpphPreset(),
  buildZnoVacancyPreset(),
  buildTempoPreset(),
  buildMn2SextetPreset(),
];
