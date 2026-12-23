import type { TribologyInput, TribologyParams } from './schema.ts';

/** Preset científico calibrado para demonstração e validação do módulo de Tribologia. */
export interface TribologySamplePreset {
  id: string;
  name: string;
  description: string;
  input: TribologyInput;
  params: TribologyParams;
}

function buildPinOnDiskData(): { x: number[]; y: number[] } {
  const x: number[] = [];
  const y: number[] = [];
  const steps = 100; // 0 a 1000 m de 10 em 10 m
  for (let i = 0; i <= steps; i += 1) {
    const d = i * 10;
    x.push(d);
    // Ruído determinístico suave de amplitude ~0,02 (média ~0)
    const ripple =
      0.014 * Math.sin(i * 0.95) +
      0.008 * Math.cos(i * 2.1) -
      0.004 * Math.sin(i * 3.7);
    let cof: number;
    if (d <= 180) {
      // Running-in: sobe de 0,22 até ~0,58 em ~180 m
      const progress = 1 - Math.exp(-d / 55);
      const scale = 1 - Math.exp(-180 / 55);
      cof = 0.22 + 0.36 * (progress / scale) + (d === 0 ? 0 : ripple * 0.5);
    } else {
      cof = 0.58 + ripple;
    }
    y.push(Number(cof.toFixed(4)));
  }
  return { x, y };
}

const PIN_ON_DISK_DATA = buildPinOnDiskData();

/**
 * 3 presets calibrados do módulo de Tribologia & Usinagem:
 * 1. Pino-sobre-Disco — Aço vs. Alumina a Seco (ASTM G99)
 * 2. Vida de Ferramenta — Metal Duro em AISI 1045 (Taylor · ISO 3685)
 * 3. Desgaste de Flanco V_B — Torneamento AISI 1045 (ISO 3685)
 */
export const TRIBOLOGY_SAMPLE_PRESETS: readonly TribologySamplePreset[] = [
  {
    id: 'pin-on-disk-steel-alumina',
    name: 'Pino-sobre-Disco — Aço vs. Alumina a Seco (ASTM G99)',
    description:
      'Ensaio ASTM G99 de 0 a 1000 m com running-in até ~180 m (μ inicial 0,22 → estacionário ~0,58 ± 0,02), F_N = 10 N, Δm = 15,7 mg e ρ = 7,85 g/cm³ (V = 2,00 mm³, k = 2,00×10⁻⁴ mm³/(N·m)).',
    input: {
      x: PIN_ON_DISK_DATA.x,
      y: PIN_ON_DISK_DATA.y,
      sampleName: 'Aço AISI 52100 vs. Alumina (a seco)',
    },
    params: {
      mode: 'friction_wear',
      xAxisType: 'distance_m',
      slidingSpeedMs: 0.1,
      yInputType: 'cof',
      normalLoadN: 10.0,
      steadyStateMode: 'auto',
      wearCalcMethod: 'mass_loss',
      massLossMg: 15.7,
      densityGCm3: 7.85,
    },
  },
  {
    id: 'taylor-carbide-aisi1045',
    name: 'Vida de Ferramenta — Metal Duro em AISI 1045 (Taylor · ISO 3685)',
    description:
      'Curva de vida de Taylor com 5 velocidades de corte (150–300 m/min), n = 0,250, C = 400 m/min e V_60 ≈ 143,7 m/min.',
    input: {
      x: [150, 180, 210, 250, 300],
      y: [50.57, 24.39, 13.17, 6.55, 3.16],
      sampleName: 'Metal Duro ISO P25 — AISI 1045',
    },
    params: {
      mode: 'taylor_life',
      xColumnType: 'speed_m_min',
      targetLifeMin: 60,
    },
  },
  {
    id: 'flank-wear-aisi1045',
    name: 'Desgaste de Flanco V_B — Torneamento AISI 1045 (ISO 3685)',
    description:
      'Curva de desgaste de flanco V_B em 3 estágios (V_c = 180 m/min) cruzando o critério ISO 3685 de V_B = 0,30 mm em T ≈ 24,0 min.',
    input: {
      x: [0, 1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 25, 27, 29],
      y: [
        0.0, 0.045, 0.075, 0.105, 0.122, 0.138, 0.155, 0.172, 0.189, 0.206,
        0.224, 0.244, 0.268, 0.316, 0.365, 0.435,
      ],
      sampleName: 'Torneamento AISI 1045 (V_c = 180 m/min)',
    },
    params: {
      mode: 'flank_wear',
      vbCriterionMm: 0.3,
      cuttingSpeedMMin: 180,
    },
  },
];
