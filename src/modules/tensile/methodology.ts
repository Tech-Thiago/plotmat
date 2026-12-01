import type { MethodologyDoc } from '../../core/types/index.ts';

/**
 * Documentação científica e normativa completa do módulo de Ensaio de Tração.
 */
export const tensileMethodology: MethodologyDoc = {
  title: 'Ensaio de Tração Uniaxial — Propriedades de Engenharia e Encruamento',
  summary:
    'Determinação do módulo de elasticidade (Young), correção opcional da região de acomodação inicial (toe region), limite de escoamento convencional (offset), módulo de resiliência, UTS, módulo de tenacidade, curva tensão–deformação verdadeira até o início da estricção e ajuste da lei de encruamento de Hollomon (ASTM E646).',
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
      name: 'Módulo de Resiliência',
      expressionText: 'U_r = sigma_0.2^2 / (2 * E)',
      latex: 'U_r = \\frac{\\sigma_{0,2}^2}{2E}',
      description:
        'Energia elástica recuperável por unidade de volume até o limite de escoamento (1 MPa²/MPa = 1 MJ/m³).',
    },
    {
      name: 'Módulo de Tenacidade',
      expressionText: 'U_T = integral_0^epsilon_f sigma(epsilon) d_epsilon',
      latex: 'U_T = \\int_{0}^{\\varepsilon_f} \\sigma(\\varepsilon)\\,d\\varepsilon',
      description:
        'Energia absorvida por unidade de volume até a fratura, calculada pela regra dos trapézios (1 MPa·mm/mm = 1 MJ/m³).',
    },
    {
      name: 'Deformação Verdadeira',
      expressionText: 'epsilon_v = ln(1 + epsilon)',
      latex: '\\varepsilon_v = \\ln(1 + \\varepsilon)',
      description:
        'Deformação logarítmica instantânea, válida na região de deformação uniforme até o UTS.',
    },
    {
      name: 'Tensão Verdadeira',
      expressionText: 'sigma_v = sigma * (1 + epsilon)',
      latex: '\\sigma_v = \\sigma (1 + \\varepsilon)',
      description:
        'Tensão real referida à área instantânea sob hipótese de conservação de volume plástico (A₀L₀ = AL) até o UTS.',
    },
    {
      name: 'Equação de Hollomon (Encruamento — ASTM E646)',
      expressionText: 'sigma_v = K * epsilon_v^n  <=>  ln(sigma_v) = ln(K) + n * ln(epsilon_v)',
      latex: '\\sigma_v = K\\,\\varepsilon_v^{n} \\iff \\ln\\sigma_v = \\ln K + n\\ln\\varepsilon_v',
      description:
        'Lei de potência ajustada por regressão linear em log–log na região plástica uniforme entre o escoamento e o UTS.',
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
    U_r: 'MJ/m³',
    U_T: 'MJ/m³',
    sigma_v: 'MPa',
    epsilon_v: 'mm/mm',
    K: 'MPa',
    n: 'adimensional',
  },
  assumptions: [
    'Tensão e deformação de engenharia baseadas na geometria inicial constante (A₀ e L₀).',
    'Ensaio uniaxial quase-estático com distribuição uniforme de tensões no trecho útil até o início da estricção.',
    'Comportamento elástico linear válido no intervalo selecionado para regressão pela Lei de Hooke.',
    'Conservação de volume plástico (A₀L₀ = AL) e seção transversal uniforme para conversão à curva verdadeira, válidas apenas até o início da estricção (σ_UTS).',
    'Estatística de lotes de réplicas calculada com desvio-padrão amostral (denominador n − 1) e coeficiente de variação CV% = (s / média) × 100.',
    'Suavização opcional por filtro polinomial de Savitzky-Golay aplicada de forma não destrutiva, preservando inclinações, picos e a série bruta original.',
  ],
  limitations: [
    'Após o UTS em materiais dúcteis ocorre estricção localizada; a hipótese de volume constante com seção uniforme deixa de valer e valores de engenharia subestimam a tensão verdadeira.',
    'A lei de potência de Hollomon é válida apenas na região plástica uniforme; pode apresentar desvios em aços inoxidáveis austeníticos (efeito TRIP) ou metais com duplo regime de encruamento.',
    'Materiais com escoamento descontínuo (platô de Lüders em aços baixo carbono) exigem interpretação adicional além do offset 0,2%.',
    'Deslocamento medido pela travessa sem extensômetro acoplado inclui a compliância da máquina e pode subestimar o módulo E.',
    'Em polímeros viscoelásticos e elastômeros, a região elástica depende fortemente da taxa de deformação e temperatura.',
    'Em curvas com poucos pontos no regime elástico, janelas grandes no filtro Savitzky-Golay (ex.: 11+ pontos) podem puxar pontos do início do regime plástico para o ajuste linear do módulo de elasticidade (E); recomenda-se usar janelas menores (5 a 7 pontos) ou desativar a suavização nesse trecho.',
  ],
  appliedStandards: [
    {
      code: 'ASTM E8 / E8M',
      organization: 'ASTM International',
      title: 'Standard Test Methods for Tension Testing of Metallic Materials',
      scope:
        'Métodos padronizados de ensaio de tração uniaxial em materiais metálicos à temperatura ambiente, cobrindo preparação de corpos de prova e determinação de propriedades elásticas, escoamento, resistência máxima e ductilidade.',
      appliedInPlotMat:
        'Aplicada na conversão de força/deslocamento para tensão e deformação de engenharia (σ = F / A₀, ε = ΔL / L₀), definição do módulo de elasticidade (E), limite de escoamento pelo método do offset (0,2%), limite de resistência à tração (σ_UTS) e alongamento na ruptura (ε_f).',
    },
    {
      code: 'ASTM D638',
      organization: 'ASTM International',
      title: 'Standard Test Method for Tensile Properties of Plastics',
      scope:
        'Procedimento de ensaio de tração para polímeros rígidos e semirrígidos, incluindo corpos de prova normalizados e compensação da região inicial não linear (Annex A1 — Toe Compensation).',
      appliedInPlotMat:
        'Aplicada no tratamento da região inicial de acomodação mecânica (toe compensation, prolongando a reta elástica até σ = 0), suporte a corpos de prova poliméricos de seção retangular/cilíndrica e cálculo de propriedades nominais.',
    },
    {
      code: 'ASTM E646',
      organization: 'ASTM International',
      title:
        'Standard Test Method for Tensile Strain-Hardening Exponents (n-Values) of Metallic Sheet Materials',
      scope:
        'Determinação experimental do expoente de encruamento (n) e do coeficiente de resistência (K) na região de deformação plástica uniforme de materiais metálicos.',
      appliedInPlotMat:
        'Aplicada na conversão para tensão e deformação verdadeiras até o início da estricção (σ_UTS) e no ajuste linear log–log da equação de Hollomon (σ_v = K · ε_v^n) para obtenção de K, n, R² e erro padrão de n.',
    },
    {
      code: 'ASTM E111',
      organization: 'ASTM International',
      title:
        "Standard Test Method for Young's Modulus, Tangent Modulus, and Chord Modulus",
      scope:
        'Diretrizes para determinação do módulo de Young, módulo tangente e módulo secante na região de comportamento elástico linear.',
      appliedInPlotMat:
        'Referência para determinação do módulo de Young (E) por regressão linear na região elástica selecionada, avaliação de linearidade via R², erro padrão da inclinação, RMSE e diagnóstico de resíduos.',
    },
    {
      code: 'ABNT NBR ISO 6892-1 / ISO 6892-1',
      organization: 'ABNT / ISO',
      title:
        'Materiais metálicos — Ensaio de tração — Parte 1: Método de ensaio à temperatura ambiente',
      scope:
        'Norma internacional e nacional de referência para ensaios de tração à temperatura ambiente, terminologia padronizada e expressão de resultados no Sistema Internacional (SI).',
      appliedInPlotMat:
        'Referência complementar de terminologia em português, unidades SI (MPa, GPa, MJ/m³) e reporte estatístico de lotes de réplicas com média, desvio-padrão amostral (n − 1) e coeficiente de variação (CV%).',
    },
  ],
  bibliographicReferences: [
    {
      citation:
        'CALLISTER, W. D.; RETHWISCH, D. G. Ciência e Engenharia de Materiais: Uma Introdução. 10. ed. Rio de Janeiro: LTC, 2020.',
      note: 'Conceitos de tensão/deformação de engenharia e verdadeira, módulo de resiliência e tenacidade.',
    },
    {
      citation:
        'DIETER, G. E. Mechanical Metallurgy. 3. ed. New York: McGraw-Hill, 1986.',
      note: 'Critério de instabilidade de Considère, estricção e lei de encruamento de Hollomon.',
    },
    {
      citation:
        'SAVITZKY, A.; GOLAY, M. J. E. Smoothing and Differentiation of Data by Simplified Least Squares Procedures. Analytical Chemistry, v. 36, n. 8, p. 1627–1639, 1964.',
      note: 'Filtro polinomial opcional de suavização preservando inclinações e picos.',
    },
  ],
  references: [
    {
      code: 'ASTM E8/E8M',
      title: 'Standard Test Methods for Tension Testing of Metallic Materials',
    },
    {
      code: 'ASTM E646',
      title: 'Standard Test Method for Tensile Strain-Hardening Exponents (n-Values) of Metallic Sheet Materials',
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
