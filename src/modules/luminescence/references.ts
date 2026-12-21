import type { FluorophoreMatch, LuminescenceSpectrumType } from './schema.ts';

/**
 * Entrada da tabela de referência de fluoróforos orgânicos, aminoácidos aromáticos
 * e íons terras-raras luminescentes.
 */
export interface FluorophoreReferenceEntry {
  id: string;
  name: string;
  category: 'aminoacido' | 'corante_organico' | 'hidrocarboneto' | 'terra_rara';
  excitationNm: number;
  emissionNm: number;
  secondaryEmissionNm?: number[];
  quantumYield: string;
  lifetimeNote: string;
  medium: string;
}

/**
 * Tabela de referência de fluoróforos comuns em espectroscopia de luminescência
 * (Lakowicz, 2006; Blasse & Grabmaier, 1994; Garcia Solé et al., 2005).
 */
export const FLUOROPHORE_REFERENCES: readonly FluorophoreReferenceEntry[] = [
  {
    id: 'phenylalanine',
    name: 'Fenilalanina (Phe)',
    category: 'aminoacido',
    excitationNm: 258,
    emissionNm: 282,
    quantumYield: '0,024',
    lifetimeNote: '~6,8 ns',
    medium: 'Água pH 7',
  },
  {
    id: 'tyrosine',
    name: 'Tirosina (Tyr)',
    category: 'aminoacido',
    excitationNm: 275,
    emissionNm: 303,
    quantumYield: '0,14',
    lifetimeNote: '~3,6 ns',
    medium: 'Água pH 7',
  },
  {
    id: 'tryptophan',
    name: 'Triptofano (Trp)',
    category: 'aminoacido',
    excitationNm: 280,
    emissionNm: 348,
    quantumYield: '0,13',
    lifetimeNote: '~2,6–3,1 ns',
    medium: 'Água pH 7',
  },
  {
    id: 'pyrene',
    name: 'Pireno (monômero)',
    category: 'hidrocarboneto',
    excitationNm: 334,
    emissionNm: 373,
    secondaryEmissionNm: [384, 393],
    quantumYield: '0,32',
    lifetimeNote: '~200–400 ns (desoxigenado)',
    medium: 'Cicloexano / Etanol',
  },
  {
    id: 'anthracene',
    name: 'Antraceno',
    category: 'hidrocarboneto',
    excitationNm: 356,
    emissionNm: 401,
    secondaryEmissionNm: [379, 424],
    quantumYield: '0,27',
    lifetimeNote: '~4,9 ns',
    medium: 'Etanol',
  },
  {
    id: 'quinine',
    name: 'Sulfato de Quinina',
    category: 'corante_organico',
    excitationNm: 350,
    emissionNm: 450,
    quantumYield: '0,546',
    lifetimeNote: '~18,9 ns',
    medium: 'H₂SO₄ 0,1 M',
  },
  {
    id: 'dapi',
    name: 'DAPI (ligado a DNA)',
    category: 'corante_organico',
    excitationNm: 358,
    emissionNm: 461,
    quantumYield: '~0,58',
    lifetimeNote: '~2,2 ns',
    medium: 'Tampão aquoso + DNA',
  },
  {
    id: 'fluorescein',
    name: 'Fluoresceína',
    category: 'corante_organico',
    excitationNm: 490,
    emissionNm: 514,
    quantumYield: '0,92',
    lifetimeNote: '~4,1 ns',
    medium: 'NaOH 0,1 M / pH 9',
  },
  {
    id: 'alexa488',
    name: 'Alexa Fluor 488',
    category: 'corante_organico',
    excitationNm: 495,
    emissionNm: 519,
    quantumYield: '0,92',
    lifetimeNote: '~4,1 ns',
    medium: 'Tampão fosfato pH 7,2',
  },
  {
    id: 'rhodamine_b',
    name: 'Rodamina B',
    category: 'corante_organico',
    excitationNm: 543,
    emissionNm: 576,
    quantumYield: '0,31–0,70',
    lifetimeNote: '~1,7–2,8 ns',
    medium: 'Água / Etanol',
  },
  {
    id: 'tb3',
    name: 'Tb³⁺ (⁵D₄ → ⁷F₅)',
    category: 'terra_rara',
    excitationNm: 368,
    emissionNm: 544,
    secondaryEmissionNm: [489, 585, 621],
    quantumYield: 'Variável (matriz)',
    lifetimeNote: '~0,5–3 ms',
    medium: 'Fósforos inorgânicos / vidros',
  },
  {
    id: 'eu3',
    name: 'Eu³⁺ (⁵D₀ → ⁷F₂)',
    category: 'terra_rara',
    excitationNm: 394,
    emissionNm: 615,
    secondaryEmissionNm: [591, 652, 700],
    quantumYield: 'Variável (matriz)',
    lifetimeNote: '~0,5–2 ms',
    medium: 'Óxidos / fosfatos / vanadatos',
  },
  {
    id: 'nd3',
    name: 'Nd³⁺ (⁴F₃/₂ → ⁴I₁₁/₂)',
    category: 'terra_rara',
    excitationNm: 808,
    emissionNm: 1064,
    secondaryEmissionNm: [880, 1340],
    quantumYield: 'Variável (matriz)',
    lifetimeNote: '~150–350 µs',
    medium: 'YAG / vidros fosfatos',
  },
];

/**
 * Sugere fluoróforos ou íons luminescentes compatíveis com o comprimento de onda
 * de um pico detectado (emissão ou excitação).
 */
export function suggestFluorophores(
  wavelengthNm: number,
  spectrumType: LuminescenceSpectrumType = 'emission',
  toleranceNm = 18,
): FluorophoreMatch[] {
  const matches: FluorophoreMatch[] = [];

  for (const entry of FLUOROPHORE_REFERENCES) {
    const targets =
      spectrumType === 'excitation'
        ? [entry.excitationNm]
        : [entry.emissionNm, ...(entry.secondaryEmissionNm ?? [])];

    let bestDelta = Infinity;
    for (const target of targets) {
      const d = Math.abs(wavelengthNm - target);
      if (d < bestDelta) bestDelta = d;
    }

    if (bestDelta <= toleranceNm) {
      const confidence: FluorophoreMatch['confidence'] =
        bestDelta <= 5 ? 'alta' : bestDelta <= 11 ? 'media' : 'baixa';
      matches.push({
        id: entry.id,
        name: entry.name,
        category: entry.category,
        excitationNm: entry.excitationNm,
        emissionNm: entry.emissionNm,
        quantumYield: entry.quantumYield,
        lifetimeNote: entry.lifetimeNote,
        deltaNm: Math.round(bestDelta * 10) / 10,
        confidence,
      });
    }
  }

  matches.sort((a, b) => a.deltaNm - b.deltaNm);
  return matches.slice(0, 3);
}
