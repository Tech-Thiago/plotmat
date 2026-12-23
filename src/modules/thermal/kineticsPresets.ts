import {
  GAS_CONSTANT_R,
  KELVIN_OFFSET,
  type AvramiInput,
  type AvramiParams,
  type IsoconversionalCurveInput,
  type IsoconversionalInput,
  type IsoconversionalParams,
  type KineticsMode,
  type KissingerInput,
  type KissingerParams,
} from './kineticsSchema.ts';

/**
 * Preset calibrado de Cinética Térmica para testes, demonstração e validação.
 */
export type KineticsSamplePreset =
  | {
      id: string;
      name: string;
      mode: 'kissinger';
      description: string;
      input: KissingerInput;
      params: KissingerParams;
    }
  | {
      id: string;
      name: string;
      mode: 'isoconversional';
      description: string;
      input: IsoconversionalInput;
      params: IsoconversionalParams;
    }
  | {
      id: string;
      name: string;
      mode: 'avrami';
      description: string;
      input: AvramiInput;
      params: AvramiParams;
    };

/**
 * Gera uma curva TGA sintética exata de reação de 1ª ordem:
 * α(T) = 1 - exp(-(A / β) * ∫_{T0}^{T} exp(-Ea / (R * T')) dT')
 * usando regra de Simpson composta para precisão numérica elevada.
 */
function buildFirstOrderTgaCurve(
  betaCPerMin: number,
  eaJMol: number,
  preExpMinInv: number,
  tStartC = 250,
  tEndC = 550,
  stepC = 2,
  residualMassPct = 15,
): IsoconversionalCurveInput {
  const temp: number[] = [];
  const value: number[] = [];
  const subSteps = 10;

  let integral = 0;
  let prevTK = tStartC + KELVIN_OFFSET;

  const integrand = (tK: number) => Math.exp(-eaJMol / (GAS_CONSTANT_R * tK));

  for (let tC = tStartC; tC <= tEndC + 1e-9; tC += stepC) {
    const currTK = tC + KELVIN_OFFSET;
    if (tC > tStartC) {
      const h = (currTK - prevTK) / subSteps;
      for (let s = 0; s < subSteps; s += 1) {
        const a = prevTK + s * h;
        const b = a + h;
        const m = 0.5 * (a + b);
        integral += (h / 6) * (integrand(a) + 4 * integrand(m) + integrand(b));
      }
      prevTK = currTK;
    }

    const alpha = 1 - Math.exp(-(preExpMinInv / betaCPerMin) * integral);
    const massPct = 100 - (100 - residualMassPct) * alpha;
    temp.push(Number(tC.toFixed(2)));
    value.push(Number(massPct.toFixed(6)));
  }

  return {
    label: `${betaCPerMin} °C/min`,
    beta: betaCPerMin,
    temp,
    value,
  };
}

/**
 * Gera curva isotérmica de Avrami / JMAK:
 * X(t) = 1 - exp(-k * t^n), com k = ln(2) / t_half^n.
 */
function buildAvramiCurve(
  n: number,
  tHalfMin: number,
  tMaxMin = 16,
  stepMin = 0.4,
): { time: number[]; fraction: number[] } {
  const k = Math.LN2 / Math.pow(tHalfMin, n);
  const time: number[] = [];
  const fraction: number[] = [];

  for (let t = 0; t <= tMaxMin + 1e-9; t += stepMin) {
    const tRounded = Number(t.toFixed(4));
    const x = tRounded <= 0 ? 0 : 1 - Math.exp(-k * Math.pow(tRounded, n));
    time.push(tRounded);
    fraction.push(Number(x.toFixed(6)));
  }

  return { time, fraction };
}

/**
 * Preset 1: Kissinger — Degradação Térmica (ASTM E698).
 * Gabarito: Ea = 150,0 kJ/mol, A = 1,00 × 10^11 min⁻¹.
 */
export const KISSINGER_ASTM_E698_PRESET: Extract<
  KineticsSamplePreset,
  { mode: 'kissinger' }
> = {
  id: 'kissinger-astm-e698',
  name: 'Kissinger — Degradação Térmica (ASTM E698)',
  mode: 'kissinger',
  description:
    'Cinco taxas de aquecimento (2 a 40 °C/min) calibradas para Ea = 150,0 kJ/mol e A = 1,00 × 10¹¹ min⁻¹.',
  input: {
    sampleName: 'Polímero — Degradação Térmica (ASTM E698)',
    points: [
      { beta: 2, tp: 376.12, label: '2 °C/min' },
      { beta: 5, tp: 396.7, label: '5 °C/min' },
      { beta: 10, tp: 413.13, label: '10 °C/min' },
      { beta: 20, tp: 430.35, label: '20 °C/min' },
      { beta: 40, tp: 448.43, label: '40 °C/min' },
    ],
  },
  params: {
    tempUnit: 'C',
    betaUnit: 'K_min',
  },
};

/**
 * Preset 2: Isoconversional OFW/KAS — Degradação TGA Multi-Taxa.
 * Quatro curvas TGA sintéticas (5, 10, 20, 40 °C/min; 250–550 °C) de 1ª ordem
 * com Ea = 150 kJ/mol e A = 10^11 min⁻¹.
 */
export const ISOCONVERSIONAL_TGA_PRESET: Extract<
  KineticsSamplePreset,
  { mode: 'isoconversional' }
> = {
  id: 'isoconversional-tga-multirate',
  name: 'Isoconversional OFW/KAS — Degradação TGA Multi-Taxa',
  mode: 'isoconversional',
  description:
    'Quatro curvas TGA sintéticas (5, 10, 20 e 40 °C/min; 250–550 °C) geradas a partir de reação de 1ª ordem com Ea = 150 kJ/mol e A = 10¹¹ min⁻¹.',
  input: {
    sampleName: 'TGA Multi-Taxa — Degradação 1ª Ordem',
    curves: [5, 10, 20, 40].map((beta) =>
      buildFirstOrderTgaCurve(beta, 150_000, 1e11, 250, 550, 2, 15),
    ),
  },
  params: {
    tempUnit: 'C',
    valueType: 'mass_pct',
    alphaMin: 0.1,
    alphaMax: 0.9,
    alphaStep: 0.1,
  },
};

const ppAvramiSeries = buildAvramiCurve(3.0, 8.0, 16.0, 0.4);

/**
 * Preset 3: Avrami / JMAK — Cristalização Isotérmica de PP (125 °C).
 * Curva X(t) de 0 a 16 min com n = 3,00 e t_1/2 = 8,00 min (k = 1,3538 × 10⁻³ min⁻³).
 */
export const AVRAMI_PP_ISOTHERMAL_PRESET: Extract<
  KineticsSamplePreset,
  { mode: 'avrami' }
> = {
  id: 'avrami-pp-125c',
  name: 'Avrami / JMAK — Cristalização Isotérmica de PP (125 °C)',
  mode: 'avrami',
  description:
    'Cristalização isotérmica de polipropileno a 125 °C (0–16 min) com expoente n = 3,00 e t₁/₂ = 8,00 min (k = 1,3538 × 10⁻³ min⁻³).',
  input: {
    sampleName: 'PP Isotático — Cristalização Isotérmica (125 °C)',
    time: ppAvramiSeries.time,
    fraction: ppAvramiSeries.fraction,
  },
  params: {
    timeUnit: 'min',
    fractionInput: 'fraction_0_1',
    inductionTimeT0: 0,
    fitAlphaMin: 0.05,
    fitAlphaMax: 0.9,
  },
};

/** Lista consolidada dos 3 presets calibrados de Cinética Térmica. */
export const KINETICS_SAMPLE_PRESETS: readonly KineticsSamplePreset[] = [
  KISSINGER_ASTM_E698_PRESET,
  ISOCONVERSIONAL_TGA_PRESET,
  AVRAMI_PP_ISOTHERMAL_PRESET,
];

/** Retorna os presets disponíveis para um modo cinético específico. */
export function getKineticsPresetsByMode(
  mode: KineticsMode,
): KineticsSamplePreset[] {
  return KINETICS_SAMPLE_PRESETS.filter((p) => p.mode === mode);
}
