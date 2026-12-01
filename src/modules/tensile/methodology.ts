import type { MethodologyDoc } from '../../core/types/index.ts';

/**
 * Documentação científica e normativa completa do módulo de Ensaio de Tração.
 */
export const tensileMethodology: MethodologyDoc = {
  title: 'Ensaio de Tração Uniaxial — Propriedades Mecânicas de Engenharia',
  summary:
    'Determinação do módulo de elasticidade (Young), correção opcional da região de acomodação inicial (toe region), limite de escoamento convencional (offset), limite de resistência à tração (UTS), deformação uniforme/na ruptura e módulo de tenacidade por integração numérica.',
  formulas: [
    {
      name: 'Tensão de Engenharia',
      expressionText: 'sigma = F / A0',
      latex: '\\sigma = \\frac{F}{A_0}',
      description:
        'Razão entre a carga axial instantânea F e a área inicial da seção transversal A₀.',
    },
    {
      name: 'Deformação de Engenharia',
      expressionText: 'epsilon = deltaL / L0',
      latex: '\\varepsilon = \\frac{\\Delta L}{L_0}',
      description:
        'Razão entre o alongamento ΔL e o comprimento útil inicial L₀.',
    },
    {
      name: 'Módulo de Elasticidade (Regressão Linear)',
      expressionText: 'sigma = E * epsilon + b  (E = d_sigma / d_epsilon)',
      latex: 'E = \\frac{\\sum (\\varepsilon_i - \\bar{\\varepsilon})(\\sigma_i - \\bar{\\sigma})}{\\sum (\\varepsilon_i - \\bar{\\varepsilon})^2}',
      description:
        'Inclinação obtida por mínimos quadrados ordinários na região elástica linear.',
    },
    {
      name: 'Correção de Toe Region (ASTM D638 Annex A1)',
      expressionText: 'epsilon0 = -b / E;  epsilon_corr = epsilon - epsilon0',
      latex: '\\varepsilon_0 = -\\frac{b}{E}, \\quad \\varepsilon_{\\text{corr}} = \\varepsilon - \\varepsilon_0',
      description:
        'Prolongamento da reta elástica até tensão nula para compensar folgas de garra ou alinhamento inicial.',
    },
    {
      name: 'Tensão de Escoamento Convencional (Offset 0,2%)',
      expressionText: 'sigma_off(epsilon) = E * (epsilon - epsilon_offset) + b',
      latex: '\\sigma_{\\text{off}}(\\varepsilon) = E(\\varepsilon - \\varepsilon_{\\text{offset}}) + b',
      description:
        'Interseção da curva experimental com a reta paralela ao trecho elástico deslocada em +0,2% (0,002 mm/mm).',
    },
    {
      name: 'Módulo de Tenacidade',
      expressionText: 'U_T = integral_0^epsilon_f sigma(epsilon) d_epsilon',
      latex: 'U_T = \\int_{0}^{\\varepsilon_f} \\sigma(\\varepsilon)\\,d\\varepsilon',
      description:
        'Energia absorvida por unidade de volume até a fratura, calculada pela regra dos trapézios (1 MPa·mm/mm = 1 MJ/m³).',
    },
  ],
  units: {
    F: 'N',
    A0: 'mm²',
    L0: 'mm',
    sigma: 'MPa',
    epsilon: 'mm/mm',
    E: 'GPa',
    sigma_y: 'MPa',
    sigma_UTS: 'MPa',
    U_T: 'MJ/m³',
  },
  assumptions: [
    'Tensão e deformação de engenharia baseadas na geometria inicial constante (A₀ e L₀).',
    'Ensaio uniaxial quase-estático com distribuição uniforme de tensões no trecho útil até o início da estricção.',
    'Comportamento elástico linear válido no intervalo selecionado para regressão pela Lei de Hooke.',
  ],
  limitations: [
    'Após o UTS em materiais dúcteis ocorre estricção localizada; valores de engenharia subestimam a tensão verdadeira.',
    'Materiais com escoamento descontínuo (platô de Lüders em aços baixo carbono) exigem interpretação adicional além do offset 0,2%.',
    'Deslocamento medido pela travessa sem extensômetro acoplado inclui a compliância da máquina e pode subestimar o módulo E.',
    'Em polímeros viscoelásticos e elastômeros, a região elástica depende fortemente da taxa de deformação e temperatura.',
  ],
  references: [
    {
      code: 'ASTM E8/E8M',
      title: 'Standard Test Methods for Tension Testing of Metallic Materials',
    },
    {
      code: 'ASTM D638',
      title: 'Standard Test Method for Tensile Properties of Plastics (Annex A1 — Toe Compensation)',
    },
    {
      code: 'ISO 6892-1',
      title: 'Metallic materials — Tensile testing — Part 1: Method of test at room temperature',
    },
    {
      code: 'ISO 527',
      title: 'Plastics — Determination of tensile properties',
    },
  ],
};
