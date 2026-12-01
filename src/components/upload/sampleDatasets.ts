import type { CrossSectionGeometry, ForceUnit, LengthUnit, StrainUnit, StressUnit } from '../../core/units/index.ts';
import type { TensileInputMode, TensileParams } from '../../modules/tensile/index.ts';

export interface SampleDatasetBatchItem {
  fileName: string;
  sampleName: string;
  rawText: string;
}

export interface SampleDatasetPreset {
  id: string;
  label: string;
  shortLabel: string;
  description: string;
  badges: readonly string[];
  fileName: string;
  rawText: string;
  sampleName: string;
  inputMode: TensileInputMode;
  xColumnHint: number;
  yColumnHint: number;
  xUnit: LengthUnit | StrainUnit;
  yUnit: ForceUnit | StressUnit;
  gaugeLength: number;
  gaugeLengthUnit: LengthUnit;
  geometry: CrossSectionGeometry;
  recommendedParams: Partial<TensileParams>;
  batch?: readonly SampleDatasetBatchItem[];
}

function fmtPtBr(n: number, decimals: number): string {
  return n.toFixed(decimals).replace('.', ',');
}

interface SteelReplicateVariation {
  eScale: number;
  yieldScale: number;
  utsScale: number;
  elongScale: number;
  phaseShift: number;
}

function buildSteelEmicReplicateText(
  cpLabel: string,
  variation: SteelReplicateVariation = {
    eScale: 1,
    yieldScale: 1,
    utsScale: 1,
    elongScale: 1,
    phaseShift: 0,
  },
): string {
  const header = [
    'EMIC - Máquina Universal de Ensaios DL20000',
    'Relatório de Ensaio de Tração Uniaxial',
    `Amostra: Aço SAE 1020 Laminado - ${cpLabel}`,
    'Norma: ASTM E8/E8M',
    'Comprimento útil (L0): 50,00 mm',
    'Seção retangular: 12,50 x 3,00 mm (A0 = 37,50 mm²)',
    'Velocidade da travessa: 2,00 mm/min',
    'Temperatura: 23,0 °C',
    '',
    'Tempo (s);Deslocamento (mm);Força (kN)',
  ];

  // A0 = 37.5 mm², L0 = 50 mm, E ~ 205 GPa, sigma_y ~ 320 MPa, UTS ~ 460 MPa
  const areaMm2 = 37.5;
  const L0 = 50;
  const eMod = 205_000 * variation.eScale;
  const sigmaY = 310 * variation.yieldScale;
  const sigmaUts = 460 * variation.utsScale;
  const maxStrain = 0.22 * variation.elongScale;
  const utsStrain = 0.14 * variation.elongScale;
  const rows: string[] = [];

  const totalPoints = 110;
  for (let i = 0; i <= totalPoints; i += 1) {
    let strain: number;
    if (i <= 28) {
      strain = i * 0.0001; // 0 .. 0.0028 (denso na região elástica + escoamento)
    } else {
      strain =
        0.0028 + ((i - 28) / (totalPoints - 28)) * (maxStrain - 0.0028);
    }

    const epsYield = sigmaY / eMod;
    let stress: number;
    if (strain <= epsYield) {
      stress = eMod * strain;
    } else if (strain <= utsStrain) {
      const p = (strain - epsYield) / (utsStrain - epsYield);
      stress = sigmaY + (sigmaUts - sigmaY) * Math.pow(p, 0.42);
    } else {
      const p = (strain - utsStrain) / (maxStrain - utsStrain);
      stress = sigmaUts - 78 * variation.utsScale * (p * p);
    }

    // Micro-ruído determinístico realista de célula de carga (zero em i=0)
    const jitter =
      i === 0 ? 0 : Math.sin(i * 1.9 + variation.phaseShift) * 0.85;
    const forceKn = ((stress + jitter) * areaMm2) / 1000;
    const dispMm = strain * L0;
    const timeS = dispMm / (2 / 60);

    rows.push(
      `${fmtPtBr(timeS, 2)};${fmtPtBr(dispMm, 4)};${fmtPtBr(forceKn, 4)}`,
    );
  }

  return [
    ...header,
    ...rows,
    'Fim do ensaio por ruptura do corpo de prova',
  ].join('\r\n');
}

function buildSteelEmicText(): string {
  return buildSteelEmicReplicateText('CP01');
}

function buildPolymerToeText(): string {
  const header = [
    'Ensaio de Tração — Polímero Termoplástico (PP)',
    'Norma: ASTM D638 Tipo I',
    'Amostra: Polipropileno PP-H03',
    '',
    'Strain,Stress',
    '(mm/mm),(MPa)',
  ];

  // Toe region até 0.008 (eps0 = 0.004), E = 1650 MPa, escoamento ~ 28 MPa, UTS ~ 35.5 MPa
  const eps0 = 0.004;
  const E = 1650;
  const epsToeEnd = 2 * eps0;
  const rows: string[] = [];

  for (let i = 0; i <= 95; i += 1) {
    const strain = i <= 40 ? i * 0.0005 : 0.02 + (i - 40) * 0.0012;
    let stress: number;
    if (strain <= epsToeEnd) {
      stress = (E / (4 * eps0)) * strain * strain;
    } else {
      const eff = strain - eps0;
      const effYield = 0.014;
      if (eff <= effYield) {
        stress = E * eff;
      } else if (eff <= 0.055) {
        const p = (eff - effYield) / (0.055 - effYield);
        stress = E * effYield + 12.4 * Math.pow(p, 0.55);
      } else {
        const p = (eff - 0.055) / (0.086 - 0.055);
        stress = E * effYield + 12.4 - 3.2 * p;
      }
    }

    rows.push(`${strain.toFixed(5)},${stress.toFixed(3)}`);
  }

  return [...header, ...rows].join('\n');
}

function buildCeramicBrittleText(): string {
  const header = [
    'Compósito Cerâmico Al2O3-ZrO2 — Tração Direta',
    'Ensaio interrompido por fratura frágil',
    '',
    'Deformação [%]\tTensão [MPa]',
  ];

  // E = 140 GPa (1400 MPa por %), fratura em 0.145% (antes do offset de 0,2%)
  const rows: string[] = [];
  for (let i = 0; i <= 45; i += 1) {
    const strainPct = (i / 45) * 0.145;
    const jitter = i === 0 ? 0 : Math.cos(i * 2.1) * 0.45;
    const stressMpa = 1400 * strainPct + jitter;
    rows.push(`${strainPct.toFixed(5)}\t${stressMpa.toFixed(3)}`);
  }

  return [...header, ...rows].join('\n');
}

export const SAMPLE_DATASETS: readonly SampleDatasetPreset[] = [
  {
    id: 'steel-emic',
    label: 'Aço dúctil (EMIC pt-BR)',
    shortLabel: 'Aço dúctil (EMIC)',
    description:
      'Saída estilo EMIC em pt-BR com metadados, Força (kN) × Deslocamento (mm), seção retangular e ruído experimental.',
    badges: ['EMIC pt-BR', 'Força × Desloc.', 'kN / mm'],
    fileName: 'aco_sae1020_emic.txt',
    rawText: buildSteelEmicText(),
    sampleName: 'Aço SAE 1020 (CP01)',
    inputMode: 'force-displacement',
    xColumnHint: 1,
    yColumnHint: 2,
    xUnit: 'mm',
    yUnit: 'kN',
    gaugeLength: 50,
    gaugeLengthUnit: 'mm',
    geometry: {
      type: 'rectangular',
      width: 12.5,
      thickness: 3.0,
      unit: 'mm',
    },
    recommendedParams: {
      smoothing: { enabled: false, windowSize: 11, polyOrder: 2 },
      toeCorrection: false,
      elasticRange: null,
      yieldOffset: 0.002,
    },
  },
  {
    id: 'polymer-toe',
    label: 'Polímero com toe region',
    shortLabel: 'Polímero (toe region)',
    description:
      'Curva de polipropileno com região côncava inicial (toe region) e linha dedicada de unidades para validar ASTM D638.',
    badges: ['ASTM D638', 'Toe region', 'CSV'],
    fileName: 'polipropileno_toe.csv',
    rawText: buildPolymerToeText(),
    sampleName: 'Polipropileno PP-H03',
    inputMode: 'stress-strain',
    xColumnHint: 0,
    yColumnHint: 1,
    xUnit: 'mm/mm',
    yUnit: 'MPa',
    gaugeLength: 50,
    gaugeLengthUnit: 'mm',
    geometry: { type: 'direct', area: 40, unit: 'mm2' },
    recommendedParams: {
      smoothing: { enabled: false, windowSize: 11, polyOrder: 2 },
      toeCorrection: true,
      elasticRange: null,
      yieldOffset: 0.002,
    },
  },
  {
    id: 'ceramic-brittle',
    label: 'Cerâmica / Compósito frágil',
    shortLabel: 'Cerâmica frágil',
    description:
      'Material frágil separado por TAB com deformação em % que rompe antes do limite convencional de offset 0,2%.',
    badges: ['Fratura frágil', 'TAB', '% / MPa'],
    fileName: 'composito_ceramico_fragil.txt',
    rawText: buildCeramicBrittleText(),
    sampleName: 'Compósito Al₂O₃-ZrO₂',
    inputMode: 'stress-strain',
    xColumnHint: 0,
    yColumnHint: 1,
    xUnit: '%',
    yUnit: 'MPa',
    gaugeLength: 50,
    gaugeLengthUnit: 'mm',
    geometry: { type: 'direct', area: 25, unit: 'mm2' },
    recommendedParams: {
      smoothing: { enabled: false, windowSize: 11, polyOrder: 2 },
      toeCorrection: false,
      elasticRange: null,
      yieldOffset: 0.002,
    },
  },
  {
    id: 'steel-emic-batch',
    label: 'Lote de 3 réplicas — Aço SAE 1020 (EMIC pt-BR)',
    shortLabel: 'Lote de 3 réplicas — Aço SAE 1020',
    description:
      'Conjunto de 3 corpos de prova (CP01–CP03) com dispersão experimental realista de 2–4% em E, σ₀,₂, UTS e alongamento para testar sobreposição e estatística.',
    badges: ['3 réplicas', 'EMIC pt-BR', 'Estatística', 'kN / mm'],
    fileName: 'aco_sae1020_cp01.txt',
    rawText: buildSteelEmicReplicateText('CP01'),
    sampleName: 'Aço SAE 1020 (CP01)',
    inputMode: 'force-displacement',
    xColumnHint: 1,
    yColumnHint: 2,
    xUnit: 'mm',
    yUnit: 'kN',
    gaugeLength: 50,
    gaugeLengthUnit: 'mm',
    geometry: {
      type: 'rectangular',
      width: 12.5,
      thickness: 3.0,
      unit: 'mm',
    },
    recommendedParams: {
      smoothing: { enabled: false, windowSize: 11, polyOrder: 2 },
      toeCorrection: false,
      elasticRange: null,
      yieldOffset: 0.002,
    },
    batch: [
      {
        fileName: 'aco_sae1020_cp01.txt',
        sampleName: 'Aço SAE 1020 — CP01',
        rawText: buildSteelEmicReplicateText('CP01', {
          eScale: 1.0,
          yieldScale: 1.0,
          utsScale: 1.0,
          elongScale: 1.0,
          phaseShift: 0,
        }),
      },
      {
        fileName: 'aco_sae1020_cp02.txt',
        sampleName: 'Aço SAE 1020 — CP02',
        rawText: buildSteelEmicReplicateText('CP02', {
          eScale: 0.978,
          yieldScale: 1.028,
          utsScale: 1.022,
          elongScale: 0.962,
          phaseShift: 1.4,
        }),
      },
      {
        fileName: 'aco_sae1020_cp03.txt',
        sampleName: 'Aço SAE 1020 — CP03',
        rawText: buildSteelEmicReplicateText('CP03', {
          eScale: 1.026,
          yieldScale: 0.972,
          utsScale: 0.981,
          elongScale: 1.036,
          phaseShift: 2.7,
        }),
      },
    ],
  },
];
