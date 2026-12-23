import {
  ASTM_D1200_FORD_CUPS,
  GAS_CONSTANT_R,
  type ViscometryParams,
  type ViscometryParsedRow,
} from './schema.ts';

export interface ViscometrySamplePreset {
  id: string;
  name: string;
  description: string;
  badges: string[];
  /** Texto CSV completo (quando aplicável, ex.: lote multi-ensaio no formato do app). */
  rawCsv?: string;
  /** Nome de arquivo sugerido ao carregar o preset. */
  fileName: string;
  /** Linhas estruturadas (para presets de ensaio único). */
  rows?: ViscometryParsedRow[];
  /** Parâmetros recomendados para o preset. */
  recommendedParams: Partial<ViscometryParams>;
}

/**
 * Preset 1: Curva Térmica — Óleo/Glicerina (Arrhenius · Copo Ford nº 4)
 * 20–60 °C, E_a = 32,0 kJ/mol, tempos 100% dentro de 20–105 s, selo Conforme.
 */
function buildArrheniusThermalPreset(): ViscometrySamplePreset {
  const eaKjMol = 32.0;
  const density = 1.18;
  const cup4 = ASTM_D1200_FORD_CUPS['4'];
  // Referência em 60 °C: η(60 °C) = 75,0 cP → ν ≈ 63,56 cSt → t ≈ 21,0 s (≥ 20 s)
  // Em 20 °C: η(20 °C) ≈ 362,8 cP → ν ≈ 307,5 cSt → t ≈ 84,4 s (≤ 105 s)
  const refTempK = 60 + 273.15;
  const etaAt60Cp = 75.0;
  const eta0Cp =
    etaAt60Cp * Math.exp(-(eaKjMol * 1000) / (GAS_CONSTANT_R * refTempK));

  const tempsC = [20, 25, 30, 35, 40, 45, 50, 55, 60];
  const rows: ViscometryParsedRow[] = tempsC.map((tC, idx) => {
    const tK = tC + 273.15;
    const exactEtaCp =
      eta0Cp * Math.exp((eaKjMol * 1000) / (GAS_CONSTANT_R * tK));
    const exactNuCst = exactEtaCp / density;
    // Arredonda o tempo de escoamento a 0,01 s (resolução típica de cronômetro/sensor)
    // e deriva ν e η pela equação ASTM D1200 para consistência perfeita (< 0,2%)
    const effluxTimeS = Number(
      (exactNuCst / cup4.slope + cup4.offsetS).toFixed(2),
    );
    const kinematicCst = Number(
      (cup4.slope * (effluxTimeS - cup4.offsetS)).toFixed(2),
    );
    const dynamicCp = Number((kinematicCst * density).toFixed(2));
    return {
      tempC: tC,
      effluxTimeS,
      kinematicCst,
      dynamicCp,
      densityGCm3: density,
      pinned: true,
      timestamp: `27/11/2026 10:${String(10 + idx * 4).padStart(2, '0')}:00`,
      note: 'Rampa térmica controlada',
      lineNumber: idx + 2,
    };
  });

  return {
    id: 'viscometry-arrhenius-glycerin-cup4',
    name: 'Curva Térmica — Óleo/Glicerina (Arrhenius · Copo Ford nº 4)',
    description:
      'Varredura térmica de 20 a 60 °C (E_a = 32,0 kJ/mol, ρ = 1,18 g/cm³) com todos os tempos de escoamento dentro da janela normativa do Copo Ford nº 4 (20–105 s).',
    badges: ['Arrhenius', 'Copo nº 4', 'E_a = 32,0 kJ/mol', 'Conforme'],
    fileName: 'oleo_glicerina_arrhenius_copo4.csv',
    rows,
    recommendedParams: {
      tempUnit: 'C',
      inputType: 'dynamic_cP',
      fordCupOrifice: '4',
      defaultDensityGCm3: density,
      referenceTempC: 25.0,
      onlyPinned: false,
    },
  };
}

/**
 * Preset 2: Replicatas Isotérmicas — Copo Ford nº 4 (Controle ASTM D1200)
 * 5 medições a 25,0 ± 0,15 °C, CV < 1,5%, selo Conforme.
 */
function buildIsothermalReplicatesPreset(): ViscometrySamplePreset {
  const cup4 = ASTM_D1200_FORD_CUPS['4'];
  const density = 1.05;
  const rawPoints: Array<{ tempC: number; timeS: number }> = [
    { tempC: 24.9, timeS: 48.2 },
    { tempC: 25.0, timeS: 48.6 },
    { tempC: 25.05, timeS: 47.9 },
    { tempC: 24.95, timeS: 48.4 },
    { tempC: 25.1, timeS: 48.1 },
  ];

  const rows: ViscometryParsedRow[] = rawPoints.map((p, idx) => {
    const kinematicCst = Number(
      (cup4.slope * (p.timeS - cup4.offsetS)).toFixed(2),
    );
    const dynamicCp = Number((kinematicCst * density).toFixed(2));
    return {
      tempC: p.tempC,
      effluxTimeS: p.timeS,
      kinematicCst,
      dynamicCp,
      densityGCm3: density,
      pinned: true,
      timestamp: `27/11/2026 14:0${idx}:15`,
      note: `Replicata #${idx + 1}`,
      lineNumber: idx + 2,
    };
  });

  return {
    id: 'viscometry-isothermal-replicates-cup4',
    name: 'Replicatas Isotérmicas — Copo Ford nº 4 (Controle ASTM D1200)',
    description:
      '5 medições replicadas a 25,0 ± 0,15 °C em Copo Ford nº 4 com excelente repetibilidade (CV < 1,5%) e total conformidade normativa ASTM D1200.',
    badges: ['Isotérmico', 'Copo nº 4', 'CV < 1,5%', 'Conforme'],
    fileName: 'replicatas_isotermicas_copo4.csv',
    rows,
    recommendedParams: {
      tempUnit: 'C',
      inputType: 'dynamic_cP',
      fordCupOrifice: '4',
      defaultDensityGCm3: density,
      referenceTempC: 25.0,
      onlyPinned: false,
    },
  };
}

/**
 * Preset 3: Lote Multi-Ensaio (App Viscosímetro) — 2 Amostras no Mesmo CSV
 * Formato exato de 12 colunas do app contendo Resina A (Copo nº 4) e Solvente B (Copo nº 3).
 */
function buildMultiAssayAppCsvPreset(): ViscometrySamplePreset {
  const header =
    'Data/Hora;Amostra/Lote;Peça (ID);Peça (Descrição);Norma;Densidade (g/cm³);Tempo de Escoamento (s);Viscosidade Cinemática (cSt);Viscosidade Dinâmica (cP);Temperatura (°C);Observação;Fixado';

  const cup4 = ASTM_D1200_FORD_CUPS['4'];
  const cup3 = ASTM_D1200_FORD_CUPS['3'];

  const fmtBr = (v: number, dec = 2) => v.toFixed(dec).replace('.', ',');

  const resinATimes = [
    { ts: '27/11/2026 09:10:12', t: 54.2, temp: 24.9, pinned: 'Sim' },
    { ts: '27/11/2026 09:12:45', t: 54.8, temp: 25.0, pinned: 'Sim' },
    { ts: '27/11/2026 09:15:18', t: 54.5, temp: 25.1, pinned: 'Sim' },
    { ts: '27/11/2026 09:18:02', t: 54.3, temp: 25.0, pinned: 'Não' },
  ];

  const solventBTimes = [
    { ts: '27/11/2026 09:30:05', t: 42.1, temp: 24.9, pinned: 'Sim' },
    { ts: '27/11/2026 09:32:40', t: 42.5, temp: 25.0, pinned: 'Sim' },
    { ts: '27/11/2026 09:35:11', t: 41.9, temp: 25.05, pinned: 'Sim' },
    { ts: '27/11/2026 09:37:54', t: 42.3, temp: 25.1, pinned: 'Sim' },
  ];

  const resinRho = 1.12;
  const solventRho = 0.89;

  const lines: string[] = [header];

  for (const r of resinATimes) {
    const nu = cup4.slope * (r.t - cup4.offsetS);
    const eta = nu * resinRho;
    lines.push(
      `${r.ts};Resina A;4;Copo Ford nº 4;ASTM D1200;${fmtBr(resinRho, 3)};${fmtBr(r.t, 2)};${fmtBr(nu, 2)};${fmtBr(eta, 2)};${fmtBr(r.temp, 2)};Controle de lote;${r.pinned}`,
    );
  }

  for (const s of solventBTimes) {
    const nu = cup3.slope * (s.t - cup3.offsetS);
    const eta = nu * solventRho;
    lines.push(
      `${s.ts};Solvente B;3;Copo Ford nº 3;ASTM D1200;${fmtBr(solventRho, 3)};${fmtBr(s.t, 2)};${fmtBr(nu, 2)};${fmtBr(eta, 2)};${fmtBr(s.temp, 2)};Controle de lote;${s.pinned}`,
    );
  }

  return {
    id: 'viscometry-multi-assay-app-csv',
    name: 'Lote Multi-Ensaio (App Viscosímetro) — 2 Amostras no Mesmo CSV',
    description:
      'Arquivo CSV de 12 colunas no formato nativo do aplicativo de viscosímetro contendo Resina A (Copo nº 4) e Solvente B (Copo nº 3) para separação automática em 2 ensaios.',
    badges: ['Multi-Ensaio', 'CSV App 12 Colunas', 'Copo nº 4 + nº 3'],
    fileName: 'lote_app_viscosimetro_multi_ensaio.csv',
    rawCsv: lines.join('\n'),
    recommendedParams: {
      tempUnit: 'C',
      inputType: 'dynamic_cP',
      fordCupOrifice: '4',
      defaultDensityGCm3: resinRho,
      referenceTempC: 25.0,
      onlyPinned: false,
    },
  };
}

/** Presets oficiais do módulo de Viscosimetria / Copo Ford (ASTM D1200) & Arrhenius. */
export const VISCOMETRY_SAMPLE_PRESETS: readonly ViscometrySamplePreset[] = [
  buildArrheniusThermalPreset(),
  buildIsothermalReplicatesPreset(),
  buildMultiAssayAppCsvPreset(),
];
