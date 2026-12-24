import type { MethodologyDoc } from '../../core/types/index.ts';

/**
 * Documentação metodológica transparente do módulo de
 * Propriedades Elétricas & Magnéticas (`electromag`).
 */
export const ELECTROMAG_METHODOLOGY: MethodologyDoc = {
  title:
    'Propriedades Elétricas & Magnéticas — Curvas I–V, Arrhenius de Condutividade e Histerese Magnética',
  summary:
    'Caracterização elétrica e magnética de materiais em três regimes clássicos: (1) curvas corrente–tensão (I–V) para condutores ôhmicos (resistência, resistividade e condutividade) e varistores não-ôhmicos (coeficiente de não-linearidade α, tensão e campo elétrico de ruptura); (2) dependência térmica da condutividade elétrica via Arrhenius (ln(σ·T) ou ln(σ) vs. 1/T) para extração da energia de ativação E_a; e (3) laços de histerese magnética M–H / B–H com extração exata de saturação M_s, remanência M_r, coercividade H_c, razão de quadratura S e perda por histerese pela fórmula de Shoelace.',
  formulas: [
    {
      name: 'Lei de Ohm e Resistividade Elétrica (Modo Ôhmico)',
      expressionText:
        'I = G·V + I_0;  R = 1 / G;  ρ = R · (A / L);  σ = 1 / ρ',
      latex:
        'I = G V + I_0,\\quad R = \\frac{1}{G},\\quad \\rho = R\\frac{A}{L},\\quad \\sigma = \\frac{1}{\\rho}',
      description:
        'Regressão linear por mínimos quadrados de I(A) em função de V(V) com propagação de incerteza σ_R = σ_G / G².',
    },
    {
      name: 'Lei de Potência de Varistor (Não-Ôhmico)',
      expressionText:
        'I = K · V^α;  log10(I_mA) = log10(K) + α·log10(V);  V_ref = 10^((log10(I_ref) - log10(K)) / α);  E_b = V_ref / (10·L_cm)',
      latex:
        'I = K V^{\\alpha},\\quad \\log_{10}(I_{\\text{mA}}) = \\log_{10}(K) + \\alpha \\log_{10}(V),\\quad E_b = \\frac{V_{\\text{ref}}}{10\\,L_{\\text{cm}}}',
      description:
        'Ajuste linear no espaço log–log sobre a janela de ruptura (I ≥ I_min) para determinar α, V_ref (ex.: V_1mA) e campo elétrico de ruptura E_b em V/mm.',
    },
    {
      name: 'Condutividade Termicamente Ativada — Arrhenius (Iônica / Polaron)',
      expressionText:
        'σ·T = σ_0 · exp(-E_a / (k_B·T))  ⇒  ln(σ·T) = ln(σ_0) - (E_a / k_B)·(1/T)',
      latex:
        '\\sigma T = \\sigma_0 \\exp\\!\\left(-\\frac{E_a}{k_B T}\\right) \\implies \\ln(\\sigma T) = \\ln(\\sigma_0) - \\frac{E_a}{k_B}\\frac{1}{T}',
      description:
        'Forma padrão para condutores iônicos (ex.: YSZ) e salto de pequenos polarons, usando k_B = 8,617333262×10⁻⁵ eV/K e R = 8,314462618 J/(mol·K) (CODATA 2018).',
    },
    {
      name: 'Condutividade Termicamente Ativada — Arrhenius Simples (Semicondutor)',
      expressionText:
        'σ = σ_0 · exp(-E_a / (k_B·T))  ⇒  ln(σ) = ln(σ_0) - (E_a / k_B)·(1/T)',
      latex:
        '\\sigma = \\sigma_0 \\exp\\!\\left(-\\frac{E_a}{k_B T}\\right) \\implies \\ln(\\sigma) = \\ln(\\sigma_0) - \\frac{E_a}{k_B}\\frac{1}{T}',
      description:
        'Forma simplificada frequentemente aplicada a semicondutores intrínsecos/extrínsecos em faixa moderada de temperatura.',
    },
    {
      name: 'Parâmetros de Histerese Magnética (M–H / B–H)',
      expressionText:
        'M_s = (M_s+ - M_s-)/2;  M_r = (|M_r+| + |M_r-|)/2;  H_c = (|H_c+| + |H_c-|)/2;  S = M_r / M_s;  H_eb = (H_c+ + H_c-)/2',
      latex:
        'M_s = \\frac{M_s^+ - M_s^-}{2},\\quad M_r = \\frac{|M_r^+| + |M_r^-|}{2},\\quad H_c = \\frac{|H_c^+| + |H_c^-|}{2},\\quad S = \\frac{M_r}{M_s}',
      description:
        'Remanência e coercividade extraídas por interpolação linear exata nos cruzamentos de H = 0 e M = 0 preservando a ordem sequencial do laço.',
    },
    {
      name: 'Perda por Histerese (Área do Laço Fechado — Shoelace)',
      expressionText:
        'Área = |∮ M dH| = (1/2) · |∑_{i=0}^{N-1} (H_i·M_{i+1} - H_{i+1}·M_i)|',
      latex:
        'W_h = \\left|\\oint M\\,dH\\right| = \\frac{1}{2}\\left|\\sum_{i=0}^{N-1} \\left(H_i M_{i+1} - H_{i+1} M_i\\right)\\right|',
      description:
        'Integração poligonal fechada (com índice N ≡ 0) proporcional à energia dissipada por ciclo de magnetização.',
    },
  ],
  units: {
    R: 'Ω',
    G: 'S',
    rho: 'Ω·cm',
    sigma: 'S/cm',
    alpha: 'adimensional',
    V_ref: 'V',
    E_b: 'V/mm',
    E_a_eV: 'eV',
    E_a_kJmol: 'kJ/mol',
    M_s: 'emu/g (ou unidade de M)',
    M_r: 'emu/g (ou unidade de M)',
    H_c: 'Oe (ou unidade de H)',
    S: 'adimensional',
    W_h: 'magUnit·fieldUnit',
  },
  assumptions: [
    'No modo I–V ôhmico, assume-se geometria uniforme (seção transversal A constante ao longo do comprimento L) e contatos elétricos ôhmicos sem aquecimento Joule significativo.',
    'No modo varistor, assume-se que os pontos acima da corrente mínima selecionada pertencem ao regime de ruptura (breakdown), onde I = K·V^α é linear no espaço log–log.',
    'Na análise de Arrhenius, assume-se um único mecanismo de condução termicamente ativado dominante na faixa de temperatura avaliada.',
    'Na histerese magnética, assume-se que os dados estão na ordem cronológica de varredura do campo (ramo descendente seguido do ascendente ou vice-versa), sem reordenação por H.',
  ],
  limitations: [
    'Efeitos de resistência de contato (2 pontas vs. 4 pontas) não são corrigidos automaticamente no modo I–V.',
    'Mudanças de inclinação no gráfico de Arrhenius (transição extrínseco/intrínseco ou contorno de grão/bulk) reduzem R² e exigem segmentação da faixa térmica.',
    'A área do laço por Shoelace é reportada no produto direto das unidades de entrada (magUnit·fieldUnit); para conversão em J/m³ ou erg/cm³, requer-se a densidade da amostra quando M está em emu/g.',
    'Laços menores (minor loops) ou curvas virgens sem cruzamento completo de H = 0 e M = 0 não permitem extrair M_r e H_c simétricos.',
  ],
  references: [
    {
      code: 'ASTM F43 / ASTM B193',
      title:
        'Standard Test Methods for Resistivity of Semiconductor and Electrical Conductor Materials',
      notes: 'Base metodológica para cálculo de resistividade ρ e condutividade σ.',
    },
    {
      code: 'IEEE Std C62.11',
      title:
        'IEEE Standard for Metal-Oxide Surge Arresters for AC Power Circuits',
      notes: 'Definição de corrente de referência (V_1mA) e coeficiente de não-linearidade α em varistores.',
    },
    {
      code: 'ASTM A773 / ASTM A596',
      title:
        'Standard Test Methods for Direct Current Magnetic Properties of Materials',
      notes: 'Determinação de laços de histerese DC, remanência, coercividade e perdas.',
    },
  ],
  appliedStandards: [
    {
      code: 'ASTM F43 / ASTM B193',
      organization: 'ASTM International',
      title:
        'Test Methods for Resistivity of Semiconductor / Electrical Conductor Materials',
      scope: 'Medição de resistência, resistividade volumétrica e condutividade elétrica.',
      appliedInPlotMat:
        'Cálculo de R, ρ = R·(A/L) e σ = 1/ρ a partir da regressão linear da curva I–V ôhmica.',
    },
    {
      code: 'IEEE Std C62.11',
      organization: 'IEEE',
      title: 'Standard for Metal-Oxide Surge Arresters for AC Power Circuits',
      scope: 'Caracterização elétrica de varistores cerâmicos (ZnO) em regime não-ôhmico.',
      appliedInPlotMat:
        'Ajuste log–log na região de ruptura para obtenção de α, tensão de referência V_ref e campo de ruptura E_b.',
    },
    {
      code: 'ASTM A773 / A596',
      organization: 'ASTM International',
      title:
        'Standard Test Methods for DC Magnetic Properties of Materials Using Ring and Permeameter Procedures',
      scope: 'Levantamento de curvas de histerese M–H e B–H, saturação, remanência e coercividade.',
      appliedInPlotMat:
        'Extração de M_s, M_r, H_c, razão de quadratura S = M_r/M_s, classificação magnética e integração da área do laço.',
    },
  ],
  bibliographicReferences: [
    {
      citation:
        'CALLISTER, W. D.; RETHWISCH, D. G. Materials Science and Engineering: An Introduction. 10. ed. Hoboken: Wiley, 2018.',
      note: 'Fundamentos de condução elétrica, resistividade, semicondutores e classificação de materiais magnéticos moles e duros.',
    },
    {
      citation:
        'CULLITY, B. D.; GRAHAM, C. D. Introduction to Magnetic Materials. 2. ed. Hoboken: Wiley-IEEE Press, 2009.',
      note: 'Teoria de histerese ferromagnética, remanência, coercividade, razão de quadratura, exchange bias e perdas por ciclo.',
    },
    {
      citation:
        'MOULSON, A. J.; HERBERT, J. M. Electroceramics: Materials, Properties, Applications. 2. ed. Chichester: Wiley, 2003.',
      note: 'Varistores cerâmicos de ZnO (coeficiente α e campo de ruptura E_b) e condutividade iônica Arrhenius (σ·T) em eletrólitos sólidos como YSZ.',
    },
  ],
};

/** Alias de conveniência para o objeto metodológico do módulo `electromag`. */
export const electromagMethodology = ELECTROMAG_METHODOLOGY;
