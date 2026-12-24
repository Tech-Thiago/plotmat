import type {
  ElectromagInput,
  ElectromagParams,
  HysteresisPoint,
} from './schema.ts';

/** Preset calibrado de exemplo para o módulo `electromag`. */
export interface ElectromagSamplePreset {
  id: string;
  name: string;
  description: string;
  params: ElectromagParams;
  input: ElectromagInput;
}

/**
 * Gera deterministicamente os 121 pontos do laço fechado M–H de ferrita magnética:
 * M_s = 80,0 emu/g, H_c = 250,0 Oe, H_0 = 400,0 Oe.
 * - Ramo descendente: H ∈ [3000, -3000] (61 pts, passo -100 Oe), M = M_s·tanh((H + H_c)/H_0)
 * - Ramo ascendente:  H ∈ [-2900, 3000] (60 pts, passo +100 Oe), M = M_s·tanh((H - H_c)/H_0)
 */
function buildFerriteHysteresisPoints(): HysteresisPoint[] {
  const ms = 80.0;
  const hc = 250.0;
  const h0 = 400.0;
  const pts: HysteresisPoint[] = [];

  // Ramo descendente: 61 pontos (3000 até -3000)
  for (let i = 0; i <= 60; i++) {
    const field = 3000 - i * 100;
    const magnetization = ms * Math.tanh((field + hc) / h0);
    pts.push({ field, magnetization });
  }

  // Ramo ascendente: 60 pontos (-2900 até 3000)
  for (let i = 1; i <= 60; i++) {
    const field = -3000 + i * 100;
    const magnetization = ms * Math.tanh((field - hc) / h0);
    pts.push({ field, magnetization });
  }

  return pts;
}

export const ELECTROMAG_SAMPLE_PRESETS: readonly ElectromagSamplePreset[] = [
  {
    id: 'ohmic-conductor-iv',
    name: 'Condutor Ôhmico — Curva I-V (L = 2,50 cm, A = 0,50 cm²)',
    description:
      'Condutor linear simétrico com R ≈ 12,51 Ω, G ≈ 79,95 mS, ρ ≈ 2,50 Ω·cm e σ ≈ 0,400 S/cm (R² ≈ 1,0000).',
    params: {
      mode: 'iv_curve',
      ivModel: 'ohmic',
      voltageUnit: 'V',
      currentUnit: 'mA',
      sampleLengthCm: 2.5,
      sampleAreaCm2: 0.5,
    },
    input: {
      sampleName: 'Condutor Ôhmico — Curva I-V (L = 2,50 cm, A = 0,50 cm²)',
      ivPoints: [
        { voltage: -5, current: -399.2 },
        { voltage: -4, current: -320.6 },
        { voltage: -3, current: -239.5 },
        { voltage: -2, current: -160.4 },
        { voltage: -1, current: -79.7 },
        { voltage: 0, current: 0.0 },
        { voltage: 1, current: 79.7 },
        { voltage: 2, current: 160.5 },
        { voltage: 3, current: 239.4 },
        { voltage: 4, current: 320.4 },
        { voltage: 5, current: 399.3 },
      ],
    },
  },
  {
    id: 'zno-varistor-iv',
    name: 'Varistor Cerâmico de ZnO — Curva I-V Não-Ôhmica',
    description:
      'Varistor cerâmico de ZnO (espessura 2 mm) com α = 25,00, V_1mA = 180,00 V e campo elétrico de ruptura E_b = 90,0 V/mm.',
    params: {
      mode: 'iv_curve',
      ivModel: 'varistor',
      voltageUnit: 'V',
      currentUnit: 'mA',
      sampleLengthCm: 0.2,
      sampleAreaCm2: 1.0,
      varistorMinCurrentMa: 0.1,
      referenceCurrentMa: 1.0,
    },
    input: {
      sampleName: 'Varistor Cerâmico de ZnO — Curva I-V Não-Ôhmica',
      ivPoints: [
        { voltage: 150, current: 0.01048 },
        { voltage: 160, current: 0.05262 },
        { voltage: 168, current: 0.1782 },
        { voltage: 174, current: 0.42847 },
        { voltage: 178, current: 0.75629 },
        { voltage: 180, current: 1.0 },
        { voltage: 184, current: 1.73234 },
        { voltage: 188, current: 2.96574 },
        { voltage: 192, current: 5.02017 },
        { voltage: 196, current: 8.406 },
        { voltage: 200, current: 13.92956 },
        { voltage: 204, current: 22.85291 },
        { voltage: 208, current: 37.13392 },
      ],
    },
  },
  {
    id: 'ysz-arrhenius-cond',
    name: 'Eletrólito Sólido YSZ — Condutividade Arrhenius (σ·T)',
    description:
      'Zircônia estabilizada com ítria (YSZ) entre 300 °C e 700 °C: E_a = 0,850 eV (81,99 kJ/mol), σ_0 ≈ 2,49×10⁵ S·K/cm.',
    params: {
      mode: 'arrhenius_cond',
      tempUnit: 'C',
      condUnit: 'S/cm',
      arrheniusForm: 'sigma_T',
    },
    input: {
      sampleName: 'Eletrólito Sólido YSZ — Condutividade Arrhenius (σ·T)',
      arrheniusPoints: [
        { temp: 300, conductivity: 1.4859e-5 },
        { temp: 350, conductivity: 5.2764e-5 },
        { temp: 400, conductivity: 1.6262e-4 },
        { temp: 450, conductivity: 4.0787e-4 },
        { temp: 500, conductivity: 9.4031e-4 },
        { temp: 550, conductivity: 1.8752e-3 },
        { temp: 600, conductivity: 3.6036e-3 },
        { temp: 650, conductivity: 6.1482e-3 },
        { temp: 700, conductivity: 1.0262e-2 },
      ],
    },
  },
  {
    id: 'ferrite-hysteresis-mh',
    name: 'Ferrita Magnética — Laço de Histerese M-H',
    description:
      'Laço fechado M–H de ferrita magnética (121 pts): M_s = 80,00 emu/g, M_r = 44,37 emu/g, H_c = 250,0 Oe, S = 0,5546 e área ≈ 80 000 emu·Oe/g.',
    params: {
      mode: 'hysteresis_mh',
      fieldUnit: 'Oe',
      magUnit: 'emu/g',
      curveType: 'MH',
    },
    input: {
      sampleName: 'Ferrita Magnética — Laço de Histerese M-H',
      hysteresisPoints: buildFerriteHysteresisPoints(),
    },
  },
];
