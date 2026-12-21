import type { TmaDtaMode, TmaDtaParams } from './schema.ts';

/**
 * Conjunto de dados didático pronto para carregamento imediato no módulo TMA / DTA.
 */
export interface TmaDtaSamplePreset {
  id: string;
  name: string;
  mode: TmaDtaMode;
  description: string;
  badges: string[];
  xHeader: string;
  yHeader: string;
  xValues: number[];
  yValues: number[];
  recommendedParams: Partial<TmaDtaParams>;
}

function pseudoNoise(index: number, amplitude: number): number {
  const s = Math.sin(index * 12.9898 + 78.233) * 43758.5453;
  const frac = s - Math.floor(s);
  return (frac * 2 - 1) * amplitude;
}

function buildPmmaTmaPreset(): TmaDtaSamplePreset {
  // L0 = 10 mm -> 1 ppm = 0,01 um.
  // α1 = 65 ppm/°C (0,65 um/°C), α2 = 185 ppm/°C (1,85 um/°C), Tg = 105 °C com transição suave de largura w = 5 °C.
  // Integral suave: y'(T) = α1 + (α2 - α1) * sigmoid((T - Tg)/w)
  // y(T) = α1*(T - T0) + (α2 - α1)*w*ln(1 + exp((T - Tg)/w)) - offset(T0)
  const L0Mm = 10.0;
  const a1 = 65e-6;
  const a2 = 185e-6;
  const tg = 105;
  const w = 4.0;
  const t0 = 30;
  const softplus = (u: number) => (u > 30 ? u : Math.log(1 + Math.exp(u)));
  const evalStrain = (t: number) =>
    a1 * (t - t0) + (a2 - a1) * w * (softplus((t - tg) / w) - softplus((t0 - tg) / w));

  const xs: number[] = [];
  const ys: number[] = [];
  let idx = 0;
  for (let t = 30; t <= 160; t += 1) {
    const dlUm = evalStrain(t) * L0Mm * 1000 + pseudoNoise(idx, 0.12);
    xs.push(t);
    ys.push(Math.round(dlUm * 1000) / 1000);
    idx += 1;
  }

  return {
    id: 'tma-pmma-tg',
    name: 'TMA — Polímero Amorfo (PMMA)',
    mode: 'tma',
    description:
      'Dilatometria de PMMA (L₀ = 10,0 mm) entre 30 e 160 °C com transição vítrea clara em T_g ≈ 105 °C (α₁ ≈ 65 × 10⁻⁶ °C⁻¹, α₂ ≈ 185 × 10⁻⁶ °C⁻¹).',
    badges: ['TMA', 'T_g ≈ 105 °C', 'ASTM E1545'],
    xHeader: 'Temperature (C)',
    yHeader: 'Delta_L (um)',
    xValues: xs,
    yValues: ys,
    recommendedParams: {
      mode: 'tma',
      tempUnit: 'C',
      displacementUnit: 'um',
      initialLengthMm: 10.0,
      smoothing: { enabled: true, windowSize: 9, polyOrder: 2 },
      tgEnabled: true,
      showDiffCte: true,
    },
  };
}

function buildAluminaTmaPreset(): TmaDtaSamplePreset {
  // Al2O3: L0 = 10 mm, expansão quase linear com α ≈ 8,0 ppm/°C de 30 a 800 °C, sem Tg
  const L0Mm = 10.0;
  const alpha = 8.0e-6;
  const t0 = 30;
  const xs: number[] = [];
  const ys: number[] = [];
  let idx = 0;
  for (let t = 30; t <= 800; t += 5) {
    // Leve curvatura quadrática realista (< 2%) mantendo média em ~8,0 ppm/°C
    const dt = t - t0;
    const strain = alpha * dt + 0.0002e-6 * dt * (dt - 770);
    const dlUm = strain * L0Mm * 1000 + pseudoNoise(idx, 0.04);
    xs.push(t);
    ys.push(Math.round(dlUm * 1000) / 1000);
    idx += 1;
  }

  return {
    id: 'tma-alumina-cte',
    name: 'TMA — Cerâmica / Alumina (Al₂O₃)',
    mode: 'tma',
    description:
      'Curva dilatométrica de Al₂O₃ densa (L₀ = 10,0 mm, 30–800 °C) com expansão térmica quase linear (α ≈ 8,0 × 10⁻⁶ °C⁻¹), sem transição vítrea.',
    badges: ['Dilatometria', 'α ≈ 8,0 ppm/°C', 'ASTM E831'],
    xHeader: 'Temperature (C)',
    yHeader: 'Delta_L (um)',
    xValues: xs,
    yValues: ys,
    recommendedParams: {
      mode: 'tma',
      tempUnit: 'C',
      displacementUnit: 'um',
      initialLengthMm: 10.0,
      smoothing: { enabled: true, windowSize: 9, polyOrder: 2 },
      tgEnabled: false,
      showDiffCte: true,
    },
  };
}

function buildGlassCeramicDtaPreset(): TmaDtaSamplePreset {
  // DTA em µV (exo_up): degrau endotérmico de Tg em ~723 °C, pico exotérmico de cristalização em ~814 °C,
  // pico endotérmico de fusão em ~1220 °C.
  const xs: number[] = [];
  const ys: number[] = [];
  let idx = 0;
  for (let t = 500; t <= 1350; t += 2) {
    const base = 2.0 - 0.002 * (t - 500);
    // Degrau de Tg (endotérmico -> para baixo em exo_up) em 723 °C
    const tgStep = -4.2 / (1 + Math.exp(-(t - 723) / 6.5));
    // Pico exotérmico de cristalização em 814 °C
    const cryst = 34 * Math.exp(-0.5 * Math.pow((t - 814) / 14, 2));
    // Pico endotérmico de fusão em 1220 °C
    const melt = -46 * Math.exp(-0.5 * Math.pow((t - 1220) / 18, 2));
    const val = base + tgStep + cryst + melt + pseudoNoise(idx, 0.12);
    xs.push(t);
    ys.push(Math.round(val * 1000) / 1000);
    idx += 1;
  }

  return {
    id: 'dta-glass-ceramic',
    name: 'DTA — Vidro Cerâmico (Cristalização e Fusão)',
    mode: 'dta',
    description:
      'Termograma DTA em µV (exo para cima) exibindo degrau de T_g (~723 °C), pico exotérmico de cristalização (~814 °C) e fusão endotérmica (~1220 °C).',
    badges: ['DTA (µV)', 'T_g + Cristalização', 'Fusão ~1220 °C'],
    xHeader: 'Temperature (C)',
    yHeader: 'DTA Signal (uV)',
    xValues: xs,
    yValues: ys,
    recommendedParams: {
      mode: 'dta',
      tempUnit: 'C',
      signalUnit: 'uV',
      exoDirection: 'exo_up',
      smoothing: { enabled: true, windowSize: 7, polyOrder: 2 },
      minPeakProminencePct: 8,
      minPeakDistanceC: 30,
      detectTgStep: true,
    },
  };
}

function buildQuartzDtaPreset(): TmaDtaSamplePreset {
  // DTA em °C (exo_up): transição polimórfica aguda α -> β do quartzo em 573 °C (endotérmica)
  const xs: number[] = [];
  const ys: number[] = [];
  let idx = 0;
  for (let t = 450; t <= 680; t += 1) {
    const base = 0.05 - 0.0003 * (t - 450);
    // Pico endotérmico agudo assimétrico centrado em 573 °C
    const sigma = t < 573 ? 4.2 : 5.8;
    const peak = -3.8 * Math.exp(-0.5 * Math.pow((t - 573) / sigma, 2));
    const val = base + peak + pseudoNoise(idx, 0.015);
    xs.push(t);
    ys.push(Math.round(val * 10000) / 10000);
    idx += 1;
  }

  return {
    id: 'dta-quartz-alpha-beta',
    name: 'DTA — Quartzo (Transição α → β)',
    mode: 'dta',
    description:
      'Padrão clássico de calibração DTA em °C (exo para cima): transição polimórfica endotérmica aguda e reversível do quartzo (SiO₂) em 573 °C.',
    badges: ['DTA (°C)', 'Quartzo 573 °C', 'ASTM E794'],
    xHeader: 'Temperature (C)',
    yHeader: 'Delta_T (C)',
    xValues: xs,
    yValues: ys,
    recommendedParams: {
      mode: 'dta',
      tempUnit: 'C',
      signalUnit: 'C',
      exoDirection: 'exo_up',
      smoothing: { enabled: true, windowSize: 5, polyOrder: 2 },
      minPeakProminencePct: 10,
      minPeakDistanceC: 20,
      detectTgStep: false,
    },
  };
}

/**
 * 4 presets didáticos realistas cobrindo TMA (PMMA, Alumina) e DTA (Vidro Cerâmico, Quartzo).
 */
export const TMADTA_SAMPLE_PRESETS: readonly TmaDtaSamplePreset[] = [
  buildPmmaTmaPreset(),
  buildAluminaTmaPreset(),
  buildGlassCeramicDtaPreset(),
  buildQuartzDtaPreset(),
];
