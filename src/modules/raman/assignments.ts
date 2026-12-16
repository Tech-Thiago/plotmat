import type {
  RamanAssignmentSuggestion,
  RamanMaterialCategory,
} from './schema.ts';

/**
 * Entrada da tabela de referência de bandas Raman comuns em Engenharia de Materiais.
 */
export interface RamanAssignmentEntry {
  id: string;
  band: string;
  material: string;
  vibration: string;
  rangeCm1: [number, number];
  typicalCm1: number;
  category: RamanMaterialCategory;
}

/**
 * Tabela de referência de bandas Raman frequentes em materiais carbonosos,
 * semicondutores, óxidos metálicos e polímeros.
 */
export const RAMAN_ASSIGNMENTS: readonly RamanAssignmentEntry[] = [
  // Materiais carbonosos (grafeno, grafite, GO, rGO, CNTs, diamante)
  {
    id: 'carbon-rbm',
    band: 'RBM (CNTs)',
    material: 'Nanotubos de carbono (SWCNT)',
    vibration: 'Modo de respiração radial (Radial Breathing Mode)',
    rangeCm1: [120, 320],
    typicalCm1: 200,
    category: 'carbono',
  },
  {
    id: 'carbon-diamond',
    band: 'Diamante (sp³)',
    material: 'Diamante / DLC',
    vibration: 'Estiramento simétrico C–C sp³ (modo T₂g)',
    rangeCm1: [1325, 1340],
    typicalCm1: 1332,
    category: 'carbono',
  },
  {
    id: 'carbon-d',
    band: 'Banda D (Carbono)',
    material: 'Grafeno / GO / rGO / Carbono desordenado',
    vibration: 'Modo de respiração de anéis aromáticos A₁g (defeitos/bordas)',
    rangeCm1: [1320, 1375],
    typicalCm1: 1350,
    category: 'carbono',
  },
  {
    id: 'carbon-g',
    band: 'Banda G (Carbono)',
    material: 'Grafeno / Grafite / GO / CNTs',
    vibration: 'Estiramento no plano C=C sp² (modo E₂g)',
    rangeCm1: [1560, 1615],
    typicalCm1: 1582,
    category: 'carbono',
  },
  {
    id: 'carbon-d-prime',
    band: "Banda D' (Carbono)",
    material: 'Grafeno defeituoso / GO',
    vibration: 'Espalhamento intravaley induzido por defeitos',
    rangeCm1: [1610, 1635],
    typicalCm1: 1620,
    category: 'carbono',
  },
  {
    id: 'carbon-2d',
    band: 'Banda 2D / G\' (Carbono)',
    material: 'Grafeno / Grafite / CNTs',
    vibration: 'Segundo harmônico da banda D (empilhamento de camadas)',
    rangeCm1: [2640, 2740],
    typicalCm1: 2690,
    category: 'carbono',
  },
  {
    id: 'carbon-d-plus-g',
    band: 'Banda D+G (Carbono)',
    material: 'Óxido de Grafeno / rGO',
    vibration: 'Modo combinado induzido por desordem (D + G)',
    rangeCm1: [2900, 2970],
    typicalCm1: 2930,
    category: 'carbono',
  },

  // Silício e semicondutores
  {
    id: 'si-2ta',
    band: 'Si (2TA)',
    material: 'Silício cristalino (c-Si)',
    vibration: 'Fônon acústico transversal de 2ª ordem (2TA)',
    rangeCm1: [290, 315],
    typicalCm1: 303,
    category: 'semicondutor',
  },
  {
    id: 'si-amorphous',
    band: 'a-Si (TO)',
    material: 'Silício amorfo (a-Si)',
    vibration: 'Banda larga TO de silício amorfo',
    rangeCm1: [465, 495],
    typicalCm1: 480,
    category: 'semicondutor',
  },
  {
    id: 'si-crystalline',
    band: 'Si cristalino (F₂g)',
    material: 'Silício monocristalino (c-Si)',
    vibration: 'Modo óptico triplamente degenerado Si–Si de 1ª ordem',
    rangeCm1: [515, 526],
    typicalCm1: 520.7,
    category: 'semicondutor',
  },
  {
    id: 'si-2to',
    band: 'Si (2TO)',
    material: 'Silício cristalino (c-Si)',
    vibration: 'Fônon óptico transversal de 2ª ordem (2TO)',
    rangeCm1: [935, 990],
    typicalCm1: 965,
    category: 'semicondutor',
  },

  // TiO2 Anatase e Rutilo
  {
    id: 'tio2-anatase-eg1',
    band: 'TiO₂ Anatase (Eg)',
    material: 'TiO₂ Anatase',
    vibration: 'Flexão simétrica O–Ti–O (modo Eg mais intenso)',
    rangeCm1: [138, 152],
    typicalCm1: 144,
    category: 'oxido',
  },
  {
    id: 'tio2-anatase-eg2',
    band: 'TiO₂ Anatase (Eg)',
    material: 'TiO₂ Anatase',
    vibration: 'Modo vibracional Eg secundário',
    rangeCm1: [190, 206],
    typicalCm1: 197,
    category: 'oxido',
  },
  {
    id: 'tio2-anatase-b1g',
    band: 'TiO₂ Anatase (B₁g)',
    material: 'TiO₂ Anatase',
    vibration: 'Flexão simétrica O–Ti–O (modo B₁g)',
    rangeCm1: [390, 408],
    typicalCm1: 399,
    category: 'oxido',
  },
  {
    id: 'tio2-anatase-a1g',
    band: 'TiO₂ Anatase (A₁g + B₁g)',
    material: 'TiO₂ Anatase',
    vibration: 'Estiramento antissimétrico Ti–O (dubleto A₁g/B₁g)',
    rangeCm1: [508, 524],
    typicalCm1: 516,
    category: 'oxido',
  },
  {
    id: 'tio2-anatase-eg3',
    band: 'TiO₂ Anatase (Eg)',
    material: 'TiO₂ Anatase',
    vibration: 'Estiramento simétrico Ti–O (modo Eg)',
    rangeCm1: [630, 650],
    typicalCm1: 639,
    category: 'oxido',
  },
  {
    id: 'tio2-rutile-eg',
    band: 'TiO₂ Rutilo (Eg)',
    material: 'TiO₂ Rutilo',
    vibration: 'Modo vibracional Eg do rutilo',
    rangeCm1: [438, 456],
    typicalCm1: 447,
    category: 'oxido',
  },
  {
    id: 'tio2-rutile-a1g',
    band: 'TiO₂ Rutilo (A₁g)',
    material: 'TiO₂ Rutilo',
    vibration: 'Estiramento simétrico Ti–O do rutilo (A₁g)',
    rangeCm1: [602, 622],
    typicalCm1: 612,
    category: 'oxido',
  },

  // ZnO (Wurtzita)
  {
    id: 'zno-e2-low',
    band: 'ZnO (E₂ low)',
    material: 'ZnO (Wurtzita)',
    vibration: 'Vibração da sub-rede de Zn (E₂ low)',
    rangeCm1: [94, 106],
    typicalCm1: 99,
    category: 'oxido',
  },
  {
    id: 'zno-e2-high',
    band: 'ZnO (E₂ high)',
    material: 'ZnO (Wurtzita)',
    vibration: 'Vibração da sub-rede de oxigênio (modo característico E₂ high)',
    rangeCm1: [430, 444],
    typicalCm1: 437,
    category: 'oxido',
  },
  {
    id: 'zno-a1-lo',
    band: 'ZnO (A₁ LO / E₁ LO)',
    material: 'ZnO (Wurtzita)',
    vibration: 'Modo óptico longitudinal associado a vacâncias de oxigênio',
    rangeCm1: [570, 592],
    typicalCm1: 580,
    category: 'oxido',
  },

  // Outros óxidos / inorgânicos comuns
  {
    id: 'fe2o3-hematite',
    band: 'α-Fe₂O₃ (Hematita)',
    material: 'Óxido de ferro (Hematita)',
    vibration: 'Modos A₁g / Eg de hematita (225, 293 cm⁻¹)',
    rangeCm1: [218, 235],
    typicalCm1: 225,
    category: 'inorganico',
  },
  {
    id: 'fe3o4-magnetite',
    band: 'Fe₃O₄ (Magnetita A₁g)',
    material: 'Magnetita (Fe₃O₄)',
    vibration: 'Estiramento simétrico Fe–O em sítios tetraédricos (A₁g)',
    rangeCm1: [660, 682],
    typicalCm1: 670,
    category: 'inorganico',
  },
  {
    id: 'caco3-calcite',
    band: 'CaCO₃ (Calcita ν₁)',
    material: 'Carbonato de cálcio (Calcita)',
    vibration: 'Estiramento simétrico do íon carbonato CO₃²⁻',
    rangeCm1: [1080, 1094],
    typicalCm1: 1086,
    category: 'inorganico',
  },

  // Polímeros e grupos orgânicos
  {
    id: 'poly-aromatic-ring',
    band: 'Anel aromático (C=C)',
    material: 'Poliestireno / PET / Epóxi',
    vibration: 'Respiração simétrica do anel benzênico (~1001 cm⁻¹)',
    rangeCm1: [992, 1012],
    typicalCm1: 1001,
    category: 'polimero',
  },
  {
    id: 'poly-cc-stretch',
    band: 'Estiramento C–C alifático',
    material: 'Polietileno / Polipropileno / Polímeros',
    vibration: 'Estiramento esqueletal ν(C–C) da cadeia polimérica',
    rangeCm1: [1055, 1145],
    typicalCm1: 1063,
    category: 'polimero',
  },
  {
    id: 'poly-ch2-twist',
    band: 'Torção CH₂',
    material: 'Polietileno / Polímeros alifáticos',
    vibration: 'Deformação por torção τ(CH₂)',
    rangeCm1: [1285, 1310],
    typicalCm1: 1296,
    category: 'polimero',
  },
  {
    id: 'poly-ch2-bend',
    band: 'Deformação CH₂ / CH₃',
    material: 'Polietileno / Polipropileno / PMMA',
    vibration: 'Deformação angular em tesoura δ(CH₂)',
    rangeCm1: [1430, 1470],
    typicalCm1: 1445,
    category: 'polimero',
  },
  {
    id: 'poly-aromatic-cc',
    band: 'Anel aromático (ν C=C)',
    material: 'Poliestireno / PET / Policarbonato',
    vibration: 'Estiramento no plano C=C do anel aromático',
    rangeCm1: [1595, 1625],
    typicalCm1: 1612,
    category: 'polimero',
  },
  {
    id: 'poly-carbonyl',
    band: 'Carbonila (C=O)',
    material: 'PET / PMMA / Poliésteres / Policarbonato',
    vibration: 'Estiramento ν(C=O) de éster, cetona ou ácido',
    rangeCm1: [1705, 1755],
    typicalCm1: 1726,
    category: 'polimero',
  },
  {
    id: 'poly-ch-aliphatic',
    band: 'Estiramento C–H alifático',
    material: 'PE / PP / PMMA / Epóxi',
    vibration: 'Estiramento simétrico e antissimétrico ν(C–H) de CH₂/CH₃',
    rangeCm1: [2840, 2975],
    typicalCm1: 2885,
    category: 'polimero',
  },
  {
    id: 'poly-ch-aromatic',
    band: 'Estiramento =C–H aromático',
    material: 'Poliestireno / PET / Compostos aromáticos',
    vibration: 'Estiramento ν(=C–H) de anel aromático',
    rangeCm1: [3040, 3090],
    typicalCm1: 3060,
    category: 'polimero',
  },
];

/**
 * Sugere atribuições Raman compatíveis com a posição de um pico (em cm⁻¹),
 * ordenadas por proximidade à posição típica da banda de referência.
 */
export function suggestRamanAssignments(
  shiftCm1: number,
  maxSuggestions = 3,
): RamanAssignmentSuggestion[] {
  if (!Number.isFinite(shiftCm1)) return [];

  const matches: RamanAssignmentSuggestion[] = [];

  for (const entry of RAMAN_ASSIGNMENTS) {
    const [lo, hi] = entry.rangeCm1;
    const halfWidth = Math.max(1, (hi - lo) / 2);
    const margin = Math.max(8, halfWidth * 0.35);

    if (shiftCm1 < lo - margin || shiftCm1 > hi + margin) {
      continue;
    }

    const inside = shiftCm1 >= lo && shiftCm1 <= hi;
    const distFromTypical = Math.abs(shiftCm1 - entry.typicalCm1);
    const normalizedDist = distFromTypical / Math.max(halfWidth, 10);

    let score = inside
      ? Math.max(0.45, 1 - 0.45 * Math.min(1, normalizedDist))
      : Math.max(0.2, 0.45 - 0.25 * Math.min(1, (Math.min(Math.abs(shiftCm1 - lo), Math.abs(shiftCm1 - hi)) / margin)));

    // Arredonda para manter estabilidade determinística
    score = Math.round(score * 1000) / 1000;

    const confidence: RamanAssignmentSuggestion['confidence'] =
      inside && normalizedDist <= 0.55
        ? 'alta'
        : inside
          ? 'media'
          : 'baixa';

    matches.push({
      id: entry.id,
      band: entry.band,
      material: entry.material,
      vibration: entry.vibration,
      rangeCm1: entry.rangeCm1,
      typicalCm1: entry.typicalCm1,
      category: entry.category,
      confidence,
      score,
    });
  }

  matches.sort((a, b) => b.score - a.score);
  return matches.slice(0, maxSuggestions);
}
