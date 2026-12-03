import type {
  FtirAssignmentSuggestion,
  FtirMaterialCategory,
  FtirWidthClass,
} from './schema.ts';

/**
 * Entrada individual da base curada de atribuições vibracionais FTIR
 * (Silverstein, Socrates, Stuart, ASTM E1252).
 */
export interface FtirAssignmentEntry {
  id: string;
  group: string;
  vibration: string;
  rangeCm1: [number, number];
  expectedWidths: readonly FtirWidthClass[];
  category: FtirMaterialCategory;
  examples: string;
}

/**
 * Base curada de grupos funcionais e vibrações de rede em FTIR cobrindo
 * compostos orgânicos, polímeros e materiais inorgânicos/cerâmicos.
 */
export const FTIR_ASSIGNMENTS: readonly FtirAssignmentEntry[] = [
  // Orgânicos, polímeros e hidroxilas estruturais
  {
    id: 'oh_estrutural',
    group: 'O–H estrutural',
    vibration: 'Estiramento ν(O–H) de hidroxilas estruturais/isoladas',
    rangeCm1: [3600, 3700],
    expectedWidths: ['estreita'],
    category: 'inorganico',
    examples: 'Argilominerais (caulinita), hidróxidos lamelares, silanóis superficiais',
  },
  {
    id: 'oh_livre',
    group: 'O–H livre',
    vibration: 'Estiramento ν(O–H) não associado por ligação de hidrogênio',
    rangeCm1: [3580, 3670],
    expectedWidths: ['estreita'],
    category: 'organico',
    examples: 'Álcoois diluídos, fenóis livres, grupos terminais isolados',
  },
  {
    id: 'oh_hbond',
    group: 'O–H (ligação de hidrogênio)',
    vibration: 'Estiramento ν(O–H) associado intermolecular/intramolecular',
    rangeCm1: [3200, 3550],
    expectedWidths: ['larga'],
    category: 'organico',
    examples: 'Álcoois, ácidos, umidade adsorvida, PVA, celulose, quitosana, hidrogéis',
  },
  {
    id: 'nh_stretch',
    group: 'N–H',
    vibration: 'Estiramento ν(N–H) de aminas e amidas',
    rangeCm1: [3250, 3500],
    expectedWidths: ['media'],
    category: 'polimero',
    examples: 'Poliamidas (Nylon), poliuretanos, proteínas, aminas primárias/secundárias',
  },
  {
    id: 'ch_aromatic_alkene',
    group: '=C–H / aromático',
    vibration: 'Estiramento ν(=C–H) de carbonos sp² (aromáticos e alcenos)',
    rangeCm1: [3000, 3100],
    expectedWidths: ['estreita'],
    category: 'organico',
    examples: 'Poliestireno, PET, anéis benzênicos, ligações vinílicas',
  },
  {
    id: 'ch_aliphatic',
    group: 'C–H alifático (CH₃ / CH₂)',
    vibration: 'Estiramento assimétrico e simétrico ν(C–H) sp³',
    rangeCm1: [2840, 2980],
    expectedWidths: ['estreita', 'media'],
    category: 'polimero',
    examples: 'Polietileno, polipropileno, cadeias alquílicas, poliésteres alifáticos',
  },
  {
    id: 'triple_cn_cc',
    group: 'C≡N / C≡C',
    vibration: 'Estiramento ν(C≡N) de nitrilas e ν(C≡C) de alcinos',
    rangeCm1: [2100, 2260],
    expectedWidths: ['estreita'],
    category: 'organico',
    examples: 'Poliacrilonitrila (PAN), borracha nitrílica (NBR), alcinos',
  },
  {
    id: 'co_anhydride_acyl',
    group: 'C=O (anidrido / cloreto de acila)',
    vibration: 'Estiramento ν(C=O) de alta frequência',
    rangeCm1: [1750, 1820],
    expectedWidths: ['estreita'],
    category: 'organico',
    examples: 'Anidrido maleico enxertado, policarbonatos, anidridos cíclicos',
  },
  {
    id: 'co_ester',
    group: 'C=O (éster / poliéster)',
    vibration: 'Estiramento ν(C=O) de ésteres alifáticos e aromáticos',
    rangeCm1: [1715, 1760],
    expectedWidths: ['estreita', 'media'],
    category: 'polimero',
    examples: 'PET, PLA, PCL, PMMA, acetato de celulose, ésteres',
  },
  {
    id: 'co_acid_ketone',
    group: 'C=O (ácido / cetona / aldeído)',
    vibration: 'Estiramento ν(C=O) de carbonilas oxidadas ou carboxílicas',
    rangeCm1: [1690, 1740],
    expectedWidths: ['estreita', 'media'],
    category: 'organico',
    examples: 'Ácido acrílico, cetonas, aldeídos, degradação termo-oxidativa (Índice de Carbonila)',
  },
  {
    id: 'co_amide_1',
    group: 'C=O (Amida I)',
    vibration: 'Estiramento ν(C=O) acoplado a ν(C–N) de amidas',
    rangeCm1: [1630, 1690],
    expectedWidths: ['media'],
    category: 'polimero',
    examples: 'Poliamidas (Nylon-6/6,6), poliuretanos, colágeno, proteínas',
  },
  {
    id: 'cc_alkene_aromatic',
    group: 'C=C (alceno / aromático)',
    vibration: 'Estiramento ν(C=C) olefínico ou de anel aromático',
    rangeCm1: [1580, 1660],
    expectedWidths: ['estreita', 'media'],
    category: 'organico',
    examples: 'Alcenos, poliestireno, resinas epóxi, lignina, grafeno oxidado',
  },
  {
    id: 'hoh_adsorbed_water',
    group: 'H–O–H (água adsorvida)',
    vibration: 'Dobramento angular δ(H–O–H) de água molecular adsorvida',
    rangeCm1: [1615, 1655],
    expectedWidths: ['media'],
    category: 'inorganico',
    examples: 'Óxidos, sílica hidratada, argilominerais, zeólitas, umidade superficial',
  },
  {
    id: 'nh_bend_amide_2',
    group: 'N–H flexão / Amida II',
    vibration: 'Dobramento δ(N–H) no plano acoplado a ν(C–N)',
    rangeCm1: [1510, 1570],
    expectedWidths: ['media'],
    category: 'polimero',
    examples: 'Poliamidas, poliuretanos, peptídeos, aminas secundárias',
  },
  {
    id: 'cc_aromatic_ring',
    group: 'C=C (esqueleto aromático)',
    vibration: 'Vibração de estiramento do esqueleto de anel aromático',
    rangeCm1: [1480, 1520],
    expectedWidths: ['estreita'],
    category: 'organico',
    examples: 'Poliestireno, PET, policarbonato, resinas fenólicas',
  },
  {
    id: 'ch2_ch3_bend',
    group: 'CH₂ / CH₃ (dobramento)',
    vibration: 'Dobramento em tesoura δ(CH₂) e deformação assimétrica δ_as(CH₃)',
    rangeCm1: [1430, 1475],
    expectedWidths: ['estreita', 'media'],
    category: 'polimero',
    examples: 'Poliolefinas (PE/PP — banda de referência em Índice de Carbonila), alcanos',
  },
  {
    id: 'ch3_sym_bend',
    group: 'CH₃ (dobramento simétrico)',
    vibration: 'Deformação angular simétrica δ_s(CH₃) ("banda guarda-chuva")',
    rangeCm1: [1365, 1390],
    expectedWidths: ['estreita'],
    category: 'polimero',
    examples: 'Polipropileno, PMMA, ramificações metílicas, PDMS',
  },
  {
    id: 'co_ether_ester',
    group: 'C–O / C–O–C',
    vibration: 'Estiramento ν(C–O) de ésteres, éteres, álcoois e polissacarídeos',
    rangeCm1: [1000, 1300],
    expectedWidths: ['media'],
    category: 'polimero',
    examples: 'Poliésteres (PET, PLA), PEG/PEO, epóxi, celulose, éteres',
  },
  {
    id: 'cf_stretch',
    group: 'C–F',
    vibration: 'Estiramento ν(C–F) de fluoropolímeros e compostos fluorados',
    rangeCm1: [1000, 1400],
    expectedWidths: ['media'],
    category: 'polimero',
    examples: 'PTFE (Teflon), PVDF, fluorocarbonetos',
  },
  {
    id: 'ch_aromatic_oop',
    group: '=C–H aromático (fora do plano)',
    vibration: 'Dobramento γ(=C–H) fora do plano (padrão de substituição do anel)',
    rangeCm1: [670, 900],
    expectedWidths: ['estreita', 'media'],
    category: 'organico',
    examples: 'Poliestireno (698 / 756 cm⁻¹), PET, benzenos substituídos',
  },
  {
    id: 'ch2_long_chain_rocking',
    group: 'CH₂ (rocking de cadeia alifática longa)',
    vibration: 'Balanço no plano ρ(CH₂) para sequências -(CH₂)_n- (n ≥ 4)',
    rangeCm1: [715, 735],
    expectedWidths: ['estreita', 'media'],
    category: 'polimero',
    examples: 'Polietileno (PEAD/PEBD), polipropileno, parafinas e cadeias alquílicas longas',
  },
  {
    id: 'ccl_stretch',
    group: 'C–Cl',
    vibration: 'Estiramento ν(C–Cl) de organoclorados',
    rangeCm1: [600, 800],
    expectedWidths: ['estreita', 'media'],
    category: 'polimero',
    examples: 'PVC, policloropreno, solventes clorados',
  },

  // Inorgânicos, cerâmicas, sais oxigenados e óxidos metálicos
  {
    id: 'co3_carbonate_v3',
    group: 'CO₃²⁻ (carbonato ν₃)',
    vibration: 'Estiramento assimétrico ν₃(C–O) do íon carbonato',
    rangeCm1: [1410, 1490],
    expectedWidths: ['larga', 'media'],
    category: 'inorganico',
    examples: 'Calcita/aragonita (CaCO₃), hidroxiapatita carbonatada, cargas minerais',
  },
  {
    id: 'co3_carbonate_v2',
    group: 'CO₃²⁻ (carbonato ν₂)',
    vibration: 'Dobramento fora do plano ν₂(CO₃²⁻)',
    rangeCm1: [860, 885],
    expectedWidths: ['estreita'],
    category: 'inorganico',
    examples: 'Carbonato de cálcio (875 cm⁻¹), dolomita, carbonatos minerais',
  },
  {
    id: 'so4_sulfate_v3',
    group: 'SO₄²⁻ (sulfato ν₃)',
    vibration: 'Estiramento assimétrico triplamente degenerado ν₃(S–O)',
    rangeCm1: [1080, 1160],
    expectedWidths: ['media', 'larga'],
    category: 'inorganico',
    examples: 'Gipsita (CaSO₄·2H₂O), barita (BaSO₄), sulfatos metálicos',
  },
  {
    id: 'po4_phosphate_v3',
    group: 'PO₄³⁻ (fosfato ν₃)',
    vibration: 'Estiramento assimétrico ν₃(P–O) do grupo fosfato',
    rangeCm1: [1020, 1100],
    expectedWidths: ['media'],
    category: 'inorganico',
    examples: 'Hidroxiapatita (HA), fosfatos de cálcio (TCP), biocerâmicas',
  },
  {
    id: 'po4_phosphate_v4',
    group: 'PO₄³⁻ (fosfato ν₄)',
    vibration: 'Dobramento angular ν₄(O–P–O) característico (dubleto ~565/603 cm⁻¹)',
    rangeCm1: [560, 610],
    expectedWidths: ['estreita', 'media'],
    category: 'inorganico',
    examples: 'Hidroxiapatita cristalina, apatitas biológicas, fosfatos',
  },
  {
    id: 'siosi_asym',
    group: 'Si–O–Si (assimétrico)',
    vibration: 'Estiramento assimétrico ν_as(Si–O–Si) da rede silicato',
    rangeCm1: [1000, 1120],
    expectedWidths: ['larga', 'media'],
    category: 'inorganico',
    examples: 'Sílica amorfa/quartzo (SiO₂), vidros silicatos, zeólitas, PDMS, argilas',
  },
  {
    id: 'siosi_sym',
    group: 'Si–O–Si (simétrico)',
    vibration: 'Estiramento simétrico ν_s(Si–O–Si) da rede silicato',
    rangeCm1: [780, 820],
    expectedWidths: ['media', 'estreita'],
    category: 'inorganico',
    examples: 'Sílica (SiO₂ ~800 cm⁻¹), quartzo, sílica gel',
  },
  {
    id: 'siosi_bend',
    group: 'Si–O–Si (flexão)',
    vibration: 'Dobramento / rocking δ(Si–O–Si)',
    rangeCm1: [440, 480],
    expectedWidths: ['media', 'estreita'],
    category: 'inorganico',
    examples: 'Sílica (SiO₂ ~465 cm⁻¹), vidros silicatos, aluminossilicatos',
  },
  {
    id: 'mo_oxide_lattice',
    group: 'M–O (rede de óxidos metálicos)',
    vibration: 'Vibrações de estiramento de rede metal–oxigênio (Zn–O, Ti–O, Fe–O, Al–O)',
    rangeCm1: [400, 700],
    expectedWidths: ['larga', 'media'],
    category: 'inorganico',
    examples: 'ZnO (~440 cm⁻¹), TiO₂ (500–650 cm⁻¹), Fe₃O₄/Fe₂O₃ (~570 cm⁻¹), Al₂O₃',
  },
];

function widthCompatibilityBonus(
  widthClass: FtirWidthClass,
  expectedWidths: readonly FtirWidthClass[],
): number {
  if (expectedWidths.includes(widthClass)) {
    return 0.35;
  }
  const adjacent = expectedWidths.some(
    (exp) =>
      (exp === 'estreita' && widthClass === 'media') ||
      (exp === 'media' && (widthClass === 'estreita' || widthClass === 'larga')) ||
      (exp === 'larga' && widthClass === 'media'),
  );
  if (adjacent) {
    return 0.1;
  }
  // Largura oposta (ex.: estreita vs larga) recebe penalidade explícita
  return -0.25;
}

/**
 * Sugere até `maxResults` atribuições de grupos funcionais/modos vibracionais
 * compatíveis com o número de onda $\tilde{\nu}$ ($\text{cm}^{-1}$) e com a
 * classificação de largura (`estreita`, `media`, `larga`), ordenadas por aderência.
 */
export function suggestAssignments(
  wavenumberCm1: number,
  widthClass: FtirWidthClass,
  maxResults = 3,
): FtirAssignmentSuggestion[] {
  if (!Number.isFinite(wavenumberCm1) || maxResults <= 0) {
    return [];
  }

  const candidates = FTIR_ASSIGNMENTS.filter(
    (entry) =>
      wavenumberCm1 >= entry.rangeCm1[0] && wavenumberCm1 <= entry.rangeCm1[1],
  );

  const scored: FtirAssignmentSuggestion[] = candidates.map((entry) => {
    const [minCm1, maxCm1] = entry.rangeCm1;
    const span = Math.max(1, maxCm1 - minCm1);
    const center = 0.5 * (minCm1 + maxCm1);
    const halfWidth = 0.5 * span;
    const distNorm = Math.min(1, Math.abs(wavenumberCm1 - center) / halfWidth);

    const positionScore = 1 - 0.35 * distNorm;
    const specificityBonus = 0.15 / (1 + span / 150);
    const widthBonus = widthCompatibilityBonus(widthClass, entry.expectedWidths);

    // Normaliza para [0, 1] mantendo ordem relativa clara
    const rawScore = positionScore + specificityBonus + widthBonus;
    const score = Math.max(0, Math.min(1, rawScore / 1.45));

    const confidence: 'alta' | 'media' | 'baixa' =
      score >= 0.78 ? 'alta' : score >= 0.55 ? 'media' : 'baixa';

    return {
      id: entry.id,
      group: entry.group,
      vibration: entry.vibration,
      rangeCm1: entry.rangeCm1,
      expectedWidths: entry.expectedWidths,
      category: entry.category,
      examples: entry.examples,
      confidence,
      score,
    };
  });

  scored.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 1e-9) {
      return b.score - a.score;
    }
    return a.id.localeCompare(b.id);
  });

  return scored.slice(0, maxResults);
}
