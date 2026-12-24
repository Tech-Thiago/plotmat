import type {
  MechTestsInput,
  MechTestsMode,
  MechTestsParams,
} from './schema.ts';

/** Preset calibrado de demonstração e verificação para o módulo `mechtests`. */
export interface MechTestsSamplePreset {
  id: string;
  name: string;
  mode: MechTestsMode;
  material: string;
  standard: string;
  description: string;
  input: MechTestsInput;
  params: MechTestsParams;
}

/**
 * 3 presets calibrados com gabaritos analíticos verificáveis:
 * 1. Aço SAE 4340 — Curva S-N de Fadiga (ASTM E739)
 * 2. Aço Estrutural ASTM A36 — Transição Charpy DBTT (ASTM E23)
 * 3. Aço SAE 8620 Cementado — Perfil de Microdureza Vickers (ISO 2639)
 */
export const MECHTESTS_SAMPLE_PRESETS: readonly MechTestsSamplePreset[] = [
  {
    id: 'sae4340_fatigue_sn',
    name: 'Aço SAE 4340 — Curva S-N de Fadiga (ASTM E739)',
    mode: 'fatigue_sn',
    material: 'Aço SAE 4340 temperado e revenido',
    standard: 'ASTM E739-10',
    description:
      'Ensaio de fadiga por flexão rotativa (R = −1) com 12 falhas em 6 níveis de tensão (380–620 MPa) e 2 run-outs a 340 MPa / 10^7 ciclos.',
    input: {
      sampleName: 'Aço SAE 4340 — Curva S-N de Fadiga (ASTM E739)',
      fatiguePoints: [
        { stress: 620, cycles: 21611 },
        { stress: 620, cycles: 16020 },
        { stress: 560, cycles: 36341 },
        { stress: 560, cycles: 53753 },
        { stress: 500, cycles: 128456 },
        { stress: 500, cycles: 97444 },
        { stress: 450, cycles: 244171 },
        { stress: 450, cycles: 337049 },
        { stress: 410, cycles: 726670 },
        { stress: 410, cycles: 551236 },
        { stress: 380, cycles: 959046 },
        { stress: 380, cycles: 1354688 },
        { stress: 340, cycles: 10000000, isRunout: true },
        { stress: 340, cycles: 10000000, isRunout: true },
      ],
    },
    params: {
      mode: 'fatigue_sn',
      stressUnit: 'MPa',
      stressType: 'Sa',
      stressRatioR: -1,
      runoutThreshold: 1e7,
      targetCycles: [1e6, 1e7],
      confidenceLevel: 0.95,
    },
  },
  {
    id: 'astm_a36_charpy_dbtt',
    name: 'Aço Estrutural ASTM A36 — Transição Charpy DBTT (ASTM E23)',
    mode: 'charpy_dbtt',
    material: 'Aço estrutural ASTM A36 (entalhe em V)',
    standard: 'ASTM E23-18',
    description:
      'Curva de transição dúctil-frágil entre −80 °C e +80 °C com patamares bem definidos (LSE ≈ 12,0 J, USE ≈ 131,9 J, DBTT ≈ −10,07 °C).',
    input: {
      sampleName: 'Aço Estrutural ASTM A36 — Transição Charpy DBTT (ASTM E23)',
      charpyPoints: [
        { temp: -80, energy: 13.0 },
        { temp: -60, energy: 12.1 },
        { temp: -40, energy: 20.9 },
        { temp: -30, energy: 27.0 },
        { temp: -20, energy: 48.5 },
        { temp: -10, energy: 70.5 },
        { temp: 0, energy: 99.3 },
        { temp: 10, energy: 113.1 },
        { temp: 20, energy: 126.0 },
        { temp: 40, energy: 129.6 },
        { temp: 60, energy: 132.7 },
        { temp: 80, energy: 131.3 },
      ],
    },
    params: {
      mode: 'charpy_dbtt',
      tempUnit: 'C',
      energyUnit: 'J',
      energyCriteria: [27, 41],
    },
  },
  {
    id: 'sae8620_hardness_profile',
    name: 'Aço SAE 8620 Cementado — Perfil de Microdureza Vickers (ISO 2639)',
    mode: 'hardness_profile',
    material: 'Aço SAE 8620 cementado, temperado e revenido',
    standard: 'ISO 2639 / ASTM E384 / ASTM E140',
    description:
      'Perfil de microdureza Vickers da superfície (762 HV) ao núcleo (312 HV) com profundidade efetiva de camada CHD_550 = 0,8500 mm.',
    input: {
      sampleName:
        'Aço SAE 8620 Cementado — Perfil de Microdureza Vickers (ISO 2639)',
      hardnessPoints: [
        { distance: 0.05, hardness: 762 },
        { distance: 0.15, hardness: 755 },
        { distance: 0.25, hardness: 742 },
        { distance: 0.35, hardness: 718 },
        { distance: 0.5, hardness: 675 },
        { distance: 0.65, hardness: 622 },
        { distance: 0.8, hardness: 568 },
        { distance: 0.95, hardness: 514 },
        { distance: 1.1, hardness: 462 },
        { distance: 1.3, hardness: 398 },
        { distance: 1.5, hardness: 345 },
        { distance: 1.8, hardness: 316 },
        { distance: 2.0, hardness: 312 },
      ],
    },
    params: {
      mode: 'hardness_profile',
      scale: 'HV',
      distanceUnit: 'mm',
      thresholdHardness: 550,
      convertSteelE140: true,
    },
  },
];
