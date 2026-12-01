import { HC_EV_NM } from './compute.ts';
import type { UvVisParams } from './schema.ts';

/**
 * Conjunto de dados de demonstração realista para o módulo UV-Vis.
 */
export interface UvVisSamplePreset {
  id: string;
  name: string;
  shortLabel: string;
  description: string;
  wavelengthNm: number[];
  yValues: number[];
  recommendedParams: Partial<UvVisParams>;
}

function buildZnOSpectrum(
  eg = 3.25,
  intensityScale = 1.0,
): { wavelengthNm: number[]; yValues: number[] } {
  const wavelengthNm: number[] = [];
  const yValues: number[] = [];

  const slopeCoeff = 2.4 * intensityScale * intensityScale;
  const satMax = 2.35 * intensityScale;

  for (let wl = 250; wl <= 700; wl += 2) {
    const hv = HC_EV_NM / wl;
    let abs: number;
    if (hv <= eg) {
      // Cauda de Urbach suave abaixo da borda fundamental
      abs = (0.025 + 0.06 * Math.exp((hv - eg) / 0.11)) * intensityScale;
    } else {
      // Borda de Tauc direta permitida (A * hv)^2 = B * (hv - Eg) com saturação suave em alta energia
      const linearTaucAbs = Math.sqrt(slopeCoeff * (hv - eg)) / hv;
      const baseAndTail = 0.085 * intensityScale * Math.exp(-(hv - eg) / 0.15);
      const rawAbs = baseAndTail + linearTaucAbs;
      abs = satMax * (1 - Math.exp(-rawAbs / satMax));
    }
    wavelengthNm.push(wl);
    yValues.push(Number(abs.toFixed(6)));
  }

  return { wavelengthNm, yValues };
}

function buildDyeSpectrum(): { wavelengthNm: number[]; yValues: number[] } {
  const wavelengthNm: number[] = [];
  const yValues: number[] = [];

  for (let wl = 300; wl <= 750; wl += 2) {
    const mainPeak = 1.42 * Math.exp(-0.5 * Math.pow((wl - 525) / 26, 2));
    const secondaryPeak = 0.46 * Math.exp(-0.5 * Math.pow((wl - 365) / 18, 2));
    const baseline = 0.015;
    wavelengthNm.push(wl);
    yValues.push(Number((baseline + mainPeak + secondaryPeak).toFixed(6)));
  }

  return { wavelengthNm, yValues };
}

const znoData = buildZnOSpectrum(3.25, 1.0);
const zno400Data = buildZnOSpectrum(3.22, 0.88);
const zno500Data = buildZnOSpectrum(3.25, 1.0);
const zno600Data = buildZnOSpectrum(3.28, 1.12);
const dyeData = buildDyeSpectrum();

/**
 * Espectros sintéticos fisicamente realistas prontos para demonstração.
 */
export const UVVIS_SAMPLE_PRESETS: readonly UvVisSamplePreset[] = [
  {
    id: 'uvvis-zno-semiconductor',
    name: 'Filme Semicondutor ZnO (UV-Vis)',
    shortLabel: 'ZnO (Eg ≈ 3,25 eV)',
    description:
      'Espectro sintético de absorbância tipo ZnO com borda de absorção nítida em ~381 nm (band gap direto permitido ≈ 3,25 eV).',
    wavelengthNm: znoData.wavelengthNm,
    yValues: znoData.yValues,
    recommendedParams: {
      quantity: 'absorbance',
      taucEnabled: true,
      taucTransition: 'direct_allowed',
      baselineMode: 'none',
      taucFitRangeEv: null,
    },
  },
  {
    id: 'uvvis-dye-solution',
    name: 'Solução de Corante (λ_max ≈ 525 nm)',
    shortLabel: 'Corante (525 nm)',
    description:
      'Espectro de absorção molecular no visível com banda principal bem definida em 525 nm e pico secundário em 365 nm.',
    wavelengthNm: dyeData.wavelengthNm,
    yValues: dyeData.yValues,
    recommendedParams: {
      quantity: 'absorbance',
      taucEnabled: false,
      baselineMode: 'none',
    },
  },
];

/**
 * Lote de demonstração com 3 amostras de ZnO tratadas termicamente (400 °C, 500 °C e 600 °C)
 * para sobreposição, normalização 0–1 e estatística descritiva de lote.
 */
export const UVVIS_ZNO_BATCH_PRESETS: readonly UvVisSamplePreset[] = [
  {
    id: 'uvvis-zno-400c',
    name: 'ZnO 400 °C',
    shortLabel: 'ZnO 400 °C',
    description: 'Filme ZnO tratado a 400 °C (Eg ≈ 3,22 eV).',
    wavelengthNm: zno400Data.wavelengthNm,
    yValues: zno400Data.yValues,
    recommendedParams: {
      quantity: 'absorbance',
      taucEnabled: true,
      taucTransition: 'direct_allowed',
      baselineMode: 'none',
      taucFitRangeEv: null,
    },
  },
  {
    id: 'uvvis-zno-500c',
    name: 'ZnO 500 °C',
    shortLabel: 'ZnO 500 °C',
    description: 'Filme ZnO tratado a 500 °C (Eg ≈ 3,25 eV).',
    wavelengthNm: zno500Data.wavelengthNm,
    yValues: zno500Data.yValues,
    recommendedParams: {
      quantity: 'absorbance',
      taucEnabled: true,
      taucTransition: 'direct_allowed',
      baselineMode: 'none',
      taucFitRangeEv: null,
    },
  },
  {
    id: 'uvvis-zno-600c',
    name: 'ZnO 600 °C',
    shortLabel: 'ZnO 600 °C',
    description: 'Filme ZnO tratado a 600 °C (Eg ≈ 3,28 eV).',
    wavelengthNm: zno600Data.wavelengthNm,
    yValues: zno600Data.yValues,
    recommendedParams: {
      quantity: 'absorbance',
      taucEnabled: true,
      taucTransition: 'direct_allowed',
      baselineMode: 'none',
      taucFitRangeEv: null,
    },
  },
];
