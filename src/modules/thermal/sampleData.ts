import type { ThermalParams } from './schema.ts';

/**
 * Conjunto de dados sintético fisicamente realista para demonstração do módulo de Análise Térmica (TGA / DSC).
 */
export interface ThermalSamplePreset {
  id: string;
  name: string;
  description: string;
  badges: string[];
  temperatureC: number[];
  signal: number[];
  signalColumnHeader: string;
  recommendedParams?: ThermalParams;
}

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

function buildTemperatureGrid(
  startC: number,
  endC: number,
  stepC: number,
): number[] {
  const count = Math.round((endC - startC) / stepC) + 1;
  const temps = new Array<number>(count);
  for (let i = 0; i < count; i += 1) {
    temps[i] = Number((startC + i * stepC).toFixed(2));
  }
  return temps;
}

function gaussianPeak(
  x: number,
  center: number,
  area: number,
  sigma: number,
): number {
  const amp = area / (sigma * Math.sqrt(2 * Math.PI));
  const z = (x - center) / sigma;
  return amp * Math.exp(-0.5 * z * z);
}

function buildTgaFilledPolymer(): {
  temperatureC: number[];
  signal: number[];
} {
  const rng = createSeededRng(420105);
  const temperatureC = buildTemperatureGrid(30, 800, 1);

  // Umidade (~5% em ~100 °C) + decomposição principal (~75% em ~420 °C) + resíduo inorgânico (~20%)
  const signal = temperatureC.map((t) => {
    const moistureStep = 5 / (1 + Math.exp((t - 100) / 7));
    const polymerStep = 75 / (1 + Math.exp((t - 420) / 10));
    const massPct = 20 + moistureStep + polymerStep + gaussianNoise(rng, 0.06);
    return Number(Math.max(0, Math.min(100.5, massPct)).toFixed(3));
  });

  return { temperatureC, signal };
}

function buildDscSemicrystallinePolymer(): {
  temperatureC: number[];
  signal: number[];
} {
  const rng = createSeededRng(250125);
  const temperatureC = buildTemperatureGrid(20, 280, 0.5);
  const beta = 10; // °C/min -> fator 60/β = 6 s·min/°C
  const betaFactor = 60 / beta;

  // PET/PLA semicristalino: Tg ~ 75 °C, Tcc ~ 125 °C (-25 J/g), Tm ~ 250 °C (+55 J/g), exo_down
  const signal = temperatureC.map((t) => {
    const baseline = 0.02 + 0.00045 * (t - 20);
    const tgStep = 0.06 * 0.5 * (1 + Math.tanh((t - 75) / 4));
    const coldCrystPeak = -gaussianPeak(t, 125, 25 / betaFactor, 6);
    const meltingPeak = gaussianPeak(t, 250, 55 / betaFactor, 5);
    const heatFlow =
      baseline +
      tgStep +
      coldCrystPeak +
      meltingPeak +
      gaussianNoise(rng, 0.0007);
    return Number(heatFlow.toFixed(5));
  });

  return { temperatureC, signal };
}

const tgaFilled = buildTgaFilledPolymer();
const dscSemicrystalline = buildDscSemicrystallinePolymer();

/**
 * Curvas térmicas sintéticas individuais de demonstração para exploração imediata da interface.
 */
export const THERMAL_SAMPLE_PRESETS: readonly ThermalSamplePreset[] = [
  {
    id: 'tga-filled-polymer',
    name: 'Polímero com Carga Inorgânica (TGA)',
    description:
      'Curva TGA sintética (30–800 °C) com perda de umidade (~5% em 100 °C), degradação principal (~75% em 420 °C) e resíduo inorgânico (~20%).',
    badges: ['TGA (30–800 °C)', '2 etapas', 'Resíduo ~20%'],
    temperatureC: tgaFilled.temperatureC,
    signal: tgaFilled.signal,
    signalColumnHeader: 'Mass (%)',
    recommendedParams: {
      mode: 'tga',
      temperatureUnit: 'C',
      massUnit: 'percent',
      dtgWindowSize: 15,
      minStepMassLossPct: 2.0,
    },
  },
  {
    id: 'dsc-semicrystalline-polymer',
    name: 'Polímero Semicristalino PET/PLA (DSC)',
    description:
      'Termograma DSC sintético (20–280 °C, 10 °C/min, exo-down) com transição vítrea (Tg ≈ 75 °C), cristalização a frio (Tcc ≈ 125 °C) e fusão (Tm ≈ 250 °C).',
    badges: ['DSC (20–280 °C)', 'Tg / Tcc / Tm', '10 °C/min'],
    temperatureC: dscSemicrystalline.temperatureC,
    signal: dscSemicrystalline.signal,
    signalColumnHeader: 'Heat Flow (W/g)',
    recommendedParams: {
      mode: 'dsc',
      temperatureUnit: 'C',
      heatFlowUnit: 'W_g',
      heatFlowConvention: 'exo_down',
      heatingRateCPerMin: 10,
      minPeakProminencePct: 5,
      detectTg: true,
      enthalpy100JPerG: 140,
    },
  },
];
