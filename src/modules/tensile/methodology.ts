import type { MethodologyDoc } from '../../core/types/index.ts';

/**
 * Documentação científica e normativa completa do módulo de Ensaio de Tração.
 */
export const tensileMethodology: MethodologyDoc = {
  title: 'Ensaio de Tração Uniaxial — Propriedades de Engenharia e Encruamento',
  summary:
    'Determinação do módulo de elasticidade (regressão linear, cordal ISO 527-1 ou secante ASTM D638), correção de região de acomodação inicial (toe region) e de artefatos de máquina (compliância do pórtico, pré-carga inicial e detecção de escorregamento de garra), limites de escoamento (offset, tangente nula dσ/dε = 0 ou bandas de Lüders R_eH/R_eL), tensões de referência para elastômeros (ASTM D412), resiliência, UTS, tenacidade, curva verdadeira até a estricção e ajuste de Hollomon (ASTM E646) com critérios de validade física.',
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
      name: 'Compensação de Rigidez da Máquina (Compliância)',
      expressionText: 'deltaL_corr = deltaL - F_kN / K_maq',
      latex: '\\Delta L_{\\text{corr}} = \\Delta L - \\frac{F}{K_{\\text{máq}}}',
      description:
        'Desconta a deflexão elástica do pórtico, células e garras (rigidez K_máq em kN/mm) do deslocamento da travessa antes do cálculo de ε.',
    },
    {
      name: 'Módulo de Elasticidade (Regressão Linear)',
      expressionText: 'sigma = E * epsilon + b  (E = d_sigma / d_epsilon)',
      latex: 'E = \\frac{\\sum (\\varepsilon_i - \\bar{\\varepsilon})(\\sigma_i - \\bar{\\sigma})}{\\sum (\\varepsilon_i - \\bar{\\varepsilon})^2}',
      description:
        'Inclinação obtida por mínimos quadrados ordinários na região elástica linear (estimada automaticamente entre ~5% e ~58% do UTS ou selecionada manualmente).',
    },
    {
      name: 'Módulo Cordal (ISO 527-1)',
      expressionText: 'E_cord = (sigma(eps2) - sigma(eps1)) / (eps2 - eps1)',
      latex: 'E_{\\text{cord}} = \\frac{\\sigma(\\varepsilon_2) - \\sigma(\\varepsilon_1)}{\\varepsilon_2 - \\varepsilon_1}',
      description:
        'Razão incremental entre dois níveis definidos de deformação (padrão ISO 527-1: 0,05% a 0,25%) por interpolação linear.',
    },
    {
      name: 'Módulo Secante (ASTM D638)',
      expressionText: 'E_sec = sigma(eps_s) / eps_s',
      latex: 'E_{\\text{sec}} = \\frac{\\sigma(\\varepsilon_s)}{\\varepsilon_s}',
      description:
        'Inclinação da secante da origem até uma deformação especificada (padrão 1% ou 2% para plásticos sem regime puramente linear).',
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
      name: 'Escoamento por Tangente Nula (ASTM D638 / ISO 527)',
      expressionText: 'd_sigma / d_epsilon = 0  (primeiro máximo local pós-elástico)',
      latex: '\\left.\\frac{d\\sigma}{d\\varepsilon}\\right|_{\\varepsilon_y} = 0',
      description:
        'Primeiro máximo local real após o trecho elástico onde a derivada suavizada cruza de positivo para negativo, típico de polímeros dúcteis antes do empescoçamento.',
    },
    {
      name: 'Escoamento Descontínuo de Lüders (ASTM E8 / ISO 6892-1)',
      expressionText: 'R_eH = pico superior pós-elástico;  R_eL = mínimo no patamar',
      latex: 'R_{eH} = \\sigma_{\\text{pico}}, \\quad R_{eL} = \\min_{\\text{patamar}} \\sigma(\\varepsilon)',
      description:
        'Limite de escoamento superior (R_eH) e limite inferior (R_eL, referência principal conforme ISO 6892-1) no patamar de escoamento descontínuo em aços baixo carbono.',
    },
    {
      name: 'Tensões de Referência para Elastômeros (ASTM D412)',
      expressionText: 'M100 = sigma(1.0);  M200 = sigma(2.0);  M300 = sigma(3.0)',
      latex: 'M_{100} = \\sigma(1{,}0), \\quad M_{200} = \\sigma(2{,}0), \\quad M_{300} = \\sigma(3{,}0)',
      description:
        'Tensões nominais de engenharia interpoladas em 100%, 200% e 300% de alongamento para borrachas vulcanizadas e elastômeros termoplásticos.',
    },
    {
      name: 'Módulo de Resiliência',
      expressionText: 'U_r = sigma_y^2 / (2 * E)',
      latex: 'U_r = \\frac{\\sigma_y^2}{2E}',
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
      expressionText: 'sigma_t = K * epsilon_p^n  (epsilon_p = epsilon_t - sigma_t / E)',
      latex: '\\sigma_t = K\\,\\varepsilon_p^{n}, \\quad \\varepsilon_p = \\varepsilon_t - \\frac{\\sigma_t}{E}',
      description:
        'Lei de potência ajustada em log–log sobre a deformação plástica verdadeira ε_p na região plástica uniforme, validada apenas com ≥ 8 pontos, Δε_p ≥ 0,01, R² ≥ 0,90 e 0 < n < 1.',
    },
  ],
  units: {
    F: 'N',
    A0: 'mm²',
    L0: 'mm',
    K_maq: 'kN/mm',
    sigma: 'MPa',
    epsilon: 'mm/mm',
    E: 'GPa',
    sigma_y: 'MPa',
    R_eH: 'MPa',
    R_eL: 'MPa',
    M_100: 'MPa',
    M_200: 'MPa',
    M_300: 'MPa',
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
    'Comportamento elástico linear válido no intervalo selecionado para regressão pela Lei de Hooke, ou avaliado por módulo cordal/secante em polímeros não lineares.',
    'Quando informada a rigidez da máquina K_máq no modo Força × Deslocamento, assume-se comportamento linear elástico do pórtico (ΔL_corr = ΔL − F / K_máq).',
    'Conservação de volume plástico (A₀L₀ = AL) e seção transversal uniforme para conversão à curva verdadeira, válidas apenas até o início da estricção (σ_UTS).',
    'Estatística de lotes de réplicas calculada com desvio-padrão amostral (denominador n − 1) e coeficiente de variação CV% = (s / média) × 100.',
    'Suavização opcional por filtro polinomial de Savitzky-Golay aplicada de forma não destrutiva, preservando inclinações, picos e a série bruta original.',
  ],
  limitations: [
    'Após o UTS em materiais dúcteis ocorre estricção localizada; a hipótese de volume constante com seção uniforme deixa de valer e valores de engenharia subestimam a tensão verdadeira.',
    'Em termoplásticos com estiramento a frio (cold drawing), o patamar pós-empescoçamento não é confundido com fratura no recorte automático, porém a curva verdadeira permanece encerrada no pico de tensão (σ_UTS).',
    'A lei de potência de Hollomon exige encruamento plástico uniforme real (mínimo de 8 pontos, Δε_v ≥ 0,01, R² ≥ 0,90 em log–log e 0 < n < 1); é marcada como não aplicável em cerâmicas frágeis, compósitos sem escoamento e polímeros em cold drawing.',
    'Deslocamento medido pela travessa sem extensômetro acoplado inclui a compliância da máquina e subestima E quando K_máq não é informado.',
    'Desvios iniciais de célula de carga (|σ₀| > 2% σ_UTS ou σ₀ < 0) e quedas abruptas na subida elástica (> 5% seguidas de recuperação, indicativas de grip slip) são sinalizados como avisos diagnósticos.',
    'Em curvas com poucos pontos no regime elástico, janelas grandes no filtro Savitzky-Golay (ex.: 11+ pontos) podem puxar pontos do início do regime plástico para o ajuste linear de E; recomenda-se usar janelas de 5 a 7 pontos.',
  ],
  appliedStandards: [
    {
      code: 'ASTM E8 / E8M',
      organization: 'ASTM International',
      title: 'Standard Test Methods for Tension Testing of Metallic Materials',
      scope:
        'Métodos padronizados de ensaio de tração uniaxial em materiais metálicos à temperatura ambiente, cobrindo preparação de corpos de prova e determinação de propriedades elásticas, escoamento (offset e descontínuo), resistência máxima e ductilidade.',
      appliedInPlotMat:
        'Aplicada na conversão de força/deslocamento para tensão e deformação de engenharia (σ = F / A₀, ε = ΔL / L₀), módulo de Young (E), escoamento por offset (0,2%) ou picos superior/inferior de Lüders (R_eH e R_eL), UTS e alongamento na ruptura.',
    },
    {
      code: 'ISO 527-1',
      organization: 'ISO',
      title: 'Plastics — Determination of tensile properties — Part 1: General principles',
      scope:
        'Princípios gerais para determinação de propriedades em tração de plásticos rígidos, semirrígidos e reforçados, incluindo módulo cordal entre 0,05% e 0,25% e escoamento no primeiro máximo de derivada nula.',
      appliedInPlotMat:
        'Aplicada no cálculo do módulo cordal na faixa configurável (padrão 0,05%–0,25% de deformação) por interpolação linear e na detecção do escoamento por tangente nula (dσ/dε = 0) em polímeros dúcteis.',
    },
    {
      code: 'ASTM D638',
      organization: 'ASTM International',
      title: 'Standard Test Method for Tensile Properties of Plastics',
      scope:
        'Procedimento de ensaio de tração para plásticos rígidos e semirrígidos, incluindo compensação da região inicial não linear (Annex A1 — Toe Compensation), módulo secante (1% / 2%) e tensão de escoamento em dσ/dε = 0.',
      appliedInPlotMat:
        'Aplicada na correção da região de acomodação inicial (toe compensation), no cálculo do módulo secante na deformação configurada (padrão 1,0%) e na detecção de escoamento por tangente nula.',
    },
    {
      code: 'ASTM D412',
      organization: 'ASTM International',
      title: 'Standard Test Methods for Vulcanized Rubber and Thermoplastic Elastomers—Tension',
      scope:
        'Ensaio de tração para elastômeros e borrachas vulcanizadas, definindo o reporte de tensões nominais em grandes alongamentos de referência (100%, 200% e 300%).',
      appliedInPlotMat:
        'Aplicada automaticamente sempre que a curva atinge deformação de engenharia ≥ 100%, calculando por interpolação linear as tensões nominais M₁₀₀, M₂₀₀ e M₃₀₀ em MPa.',
    },
    {
      code: 'ASTM E646',
      organization: 'ASTM International',
      title:
        'Standard Test Method for Tensile Strain-Hardening Exponents (n-Values) of Metallic Sheet Materials',
      scope:
        'Determinação experimental do expoente de encruamento (n) e do coeficiente de resistência (K) na região de deformação plástica uniforme de materiais metálicos.',
      appliedInPlotMat:
        'Aplicada na conversão para tensão e deformação verdadeiras até o início da estricção (σ_UTS) e no ajuste linear log–log da equação de Hollomon (σ_v = K · ε_v^n) sujeito a critérios de validade física.',
    },
    {
      code: 'ASTM E111',
      organization: 'ASTM International',
      title:
        "Standard Test Method for Young's Modulus, Tangent Modulus, and Chord Modulus",
      scope:
        'Diretrizes para determinação do módulo de Young, módulo tangente, módulo secante e módulo cordal, bem como avaliação de desvios por compliância e acomodação inicial.',
      appliedInPlotMat:
        'Referência para determinação do módulo de Young (E) por regressão linear na região elástica selecionada, cálculo cordal/secante, compensação opcional de compliância do pórtico e diagnóstico de resíduos.',
    },
    {
      code: 'ABNT NBR ISO 6892-1 / ISO 6892-1',
      organization: 'ABNT / ISO',
      title:
        'Materiais metálicos — Ensaio de tração — Parte 1: Método de ensaio à temperatura ambiente',
      scope:
        'Norma internacional e nacional de referência para ensaios de tração à temperatura ambiente, cobrindo limites superior (R_eH) e inferior (R_eL) de escoamento e expressão de resultados no SI.',
      appliedInPlotMat:
        'Referência para reporte de R_eH e R_eL em aços com bandas de Lüders (adotando R_eL como referência principal), unidades SI (MPa, GPa, MJ/m³) e estatística descritiva de réplicas.',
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
      note: 'Critério de instabilidade de Considère, estricção, escoamento descontínuo (Lüders) e lei de encruamento de Hollomon.',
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
      code: 'ISO 527-1',
      title: 'Plastics — Determination of tensile properties — Part 1: General principles',
    },
    {
      code: 'ASTM D412',
      title: 'Standard Test Methods for Vulcanized Rubber and Thermoplastic Elastomers—Tension',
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
