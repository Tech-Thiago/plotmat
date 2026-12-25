import type { MethodologyDoc } from '../../core/types/index.ts';

/**
 * Documentação metodológica do módulo de Corrosão & Eletroquímica (`electrochem`).
 */
export const ELECTROCHEM_METHODOLOGY: MethodologyDoc = {
  title: 'Corrosão & Eletroquímica (Tafel, Passivação/Pite e EIS Randles–CPE)',
  summary:
    'Análise quantitativa de corrosão metálica e cinética interfacial por três técnicas complementares: (1) extrapolação de Tafel e taxa de corrosão (ASTM G102 / G59), (2) polarização potenciodinâmica para determinação de potencial de pite e região passiva (ASTM G61) e (3) espectroscopia de impedância eletroquímica (EIS) com ajuste não linear complexo (CNLS Levenberg–Marquardt) ao circuito equivalente de Randles com elemento de fase constante (CPE).',
  formulas: [
    {
      name: 'Equação de Butler–Volmer e Linearização de Tafel',
      expressionText:
        'i(E) = i_corr * [10^((E - E_corr) / beta_a) - 10^(-(E - E_corr) / beta_c)];  E = a + b * log10(|i|)',
      latex:
        'i(E) = i_{\\text{corr}}\\left[10^{\\frac{E - E_{\\text{corr}}}{\\beta_a}} - 10^{-\\frac{E - E_{\\text{corr}}}{\\beta_c}}\\right], \\quad E = a + b\\log_{10}|i|',
      description:
        'Sob sobrepotenciais suficientes (|E − E_corr| ≥ 50–80 mV), os ramos anódico e catódico tornam-se lineares em E vs. log10(|i|), com inclinações β_a = |b_a| e β_c = |b_c| (V/dec ou mV/dec). A interseção das duas retas define exatamente E_corr e i_corr.',
    },
    {
      name: 'Constante de Stern–Geary e Resistência de Polarização',
      expressionText:
        'B = (beta_a * beta_c) / (ln(10) * (beta_a + beta_c));  R_p = B_V / (i_corr * 10^-6)',
      latex:
        'B = \\frac{\\beta_a \\cdot \\beta_c}{\\ln(10)\\,(\\beta_a + \\beta_c)}, \\qquad R_p = \\frac{B}{i_{\\text{corr}} \\times 10^{-6}}',
      description:
        'B relaciona a resistência de polarização R_p (Ω·cm²) à densidade de corrente de corrosão i_corr (μA/cm²), com B em Volts (ou B_mV = 1000·B_V).',
    },
    {
      name: 'Taxa de Corrosão (ASTM G102)',
      expressionText:
        'CR_mm_yr = K1 * (i_corr / rho) * EW;  K1 = 3.27e-3 mm*g/(uA*cm*ano);  CR_mpy = CR_mm_yr * 39.3701',
      latex:
        'CR_{\\text{mm/ano}} = K_1 \\frac{i_{\\text{corr}}}{\\rho}\\,EW, \\quad K_1 = 3{,}27 \\times 10^{-3}\\ \\frac{\\text{mm}\\cdot\\text{g}}{\\mu\\text{A}\\cdot\\text{cm}\\cdot\\text{ano}}, \\quad CR_{\\text{mpy}} = 39{,}3701\\,CR_{\\text{mm/ano}}',
      description:
        'Converte i_corr (μA/cm²) em taxa de penetração uniforme usando o peso equivalente EW (g/eq) e a massa específica ρ (g/cm³) da liga.',
    },
    {
      name: 'Potencial de Pite e Largura da Janela Passiva (ASTM G61)',
      expressionText:
        'E_pit = E(i = i_limiar);  Delta_E_pass = E_pit - E_corr',
      latex:
        'E_{\\text{pit}} = E\\big|_{i = i_{\\text{limiar}}}, \\qquad \\Delta E_{\\text{pass}} = E_{\\text{pit}} - E_{\\text{corr}}',
      description:
        'E_pit é determinado por interpolação linear em log10(i) vs. E no primeiro cruzamento ascendente do limiar de corrente (padrão 100 μA/cm²) acima de E_corr. A corrente passiva i_pass é resumida pela mediana e média no patamar passivo.',
    },
    {
      name: 'Circuito Equivalente de Randles–CPE (EIS)',
      expressionText:
        'Z(omega) = R_s + R_ct / (1 + R_ct * Q * (j * omega)^n),  (j * omega)^n = omega^n * [cos(n*pi/2) + j*sin(n*pi/2)]',
      latex:
        'Z(\\omega) = R_s + \\frac{R_{ct}}{1 + R_{ct}\\,Q\\,(j\\omega)^n}, \\qquad (j\\omega)^n = \\omega^n\\!\\left[\\cos\\!\\left(\\frac{n\\pi}{2}\\right) + j\\sin\\!\\left(\\frac{n\\pi}{2}\\right)\\right]',
      description:
        'Modela resistência do eletrólito R_s em série com o paralelo entre transferência de carga R_ct e elemento de fase constante CPE (Q, n ∈ (0,3; 1,0]). Para n = 1, reduz-se ao capacitor ideal C_dl = Q.',
    },
    {
      name: 'Frequência Característica e Capacitância Efetiva de Hsu–Mansfeld',
      expressionText:
        'f_max = (R_ct * Q)^(-1/n) / (2 * pi);  C_eff = Q^(1/n) * R_ct^((1 - n) / n)',
      latex:
        'f_{\\max} = \\frac{(R_{ct}\\,Q)^{-1/n}}{2\\pi}, \\qquad C_{\\text{eff}} = Q^{1/n}\\,R_{ct}^{(1-n)/n}',
      description:
        'f_max corresponde à frequência do vértice do semicírculo capacitivo no diagrama de Nyquist; C_eff (Hsu & Mansfeld, 2001) converte o parâmetro de CPE Q em capacitância efetiva de dupla camada elétrica (μF/cm²).',
    },
  ],
  units: {
    E_corr: 'V (ou mV vs. eletrodo de referência)',
    i_corr: 'μA/cm²',
    beta_a: 'mV/dec (ou V/dec)',
    beta_c: 'mV/dec (ou V/dec)',
    B: 'mV',
    R_p: 'Ω·cm²',
    CR: 'mm/ano e mpy',
    E_pit: 'V (ou mV)',
    i_pass: 'μA/cm²',
    R_s: 'Ω·cm² (ou Ω)',
    R_ct: 'Ω·cm² (ou Ω)',
    Q: 'S·sⁿ/cm² (ou S·sⁿ)',
    n: 'adimensional (0,3 – 1,0)',
    f_max: 'Hz',
    C_eff: 'μF/cm² (ou μF)',
  },
  assumptions: [
    'Na extrapolação de Tafel (ASTM G102), assume-se corrosão uniforme controlada por ativação dentro das janelas anódica e catódica selecionadas, sem queda ôhmica (iR) significativa nem controle puramente difusional.',
    'Na polarização potenciodinâmica (ASTM G61), assume-se varredura anódica monotônica após estabilização do potencial de circuito aberto (OCP), com definição objetiva de ruptura passiva pelo cruzamento do limiar de densidade de corrente.',
    'Na EIS (Randles–CPE), assume-se sistema linear, causal e estacionário (pequena amplitude de perturbação AC) governado por uma única constante de tempo capacitiva deprimida, ajustada por mínimos quadrados não lineares complexos (CNLS) com ponderação proporcional ao módulo |Z_i|.',
  ],
  limitations: [
    'Janelas de Tafel muito próximas de E_corr (< 50 mV) sofrem interferência da reação reversa; janelas muito afastadas podem sofrer controle por difusão de oxigênio ou queda ôhmica.',
    'A conversão ASTM G102 (EW, ρ) aplica-se a corrosão uniforme; em corrosão localizada (pite ou fresta), a taxa média subestima a taxa real de penetração.',
    'O modelo de Randles–CPE de uma constante de tempo não captura diretamente difusão semi-infinita (elemento de Warburg em baixas frequências), filmes porosos multicamadas ou laços indutivos; valores de n < 0,70 indicam forte heterogeneidade superficial ou presença de fenômenos adicionais.',
  ],
  references: [
    {
      code: 'ASTM G102-89 (Reapproved 2015)',
      title:
        'Standard Practice for Calculation of Corrosion Rates and Related Information from Electrochemical Measurements',
      notes: 'Constantes K1, cálculo de CR (mm/ano e mpy), peso equivalente EW e equação de Stern–Geary.',
    },
    {
      code: 'ASTM G59-97 (Reapproved 2020)',
      title:
        'Standard Test Method for Conducting Potentiodynamic Polarization Resistance Measurements',
      notes: 'Protocolo de medição de resistência de polarização e curvas de polarização.',
    },
    {
      code: 'ASTM G61-86 (Reapproved 2018)',
      title:
        'Standard Test Method for Conducting Cyclic Potentiodynamic Polarization Measurements for Localized Corrosion Susceptibility of Iron-, Nickel-, or Cobalt-Based Alloys',
      notes: 'Determinação de potencial de ruptura/pite (E_pit), corrente passiva e suscetibilidade à corrosão localizada.',
    },
    {
      code: 'ASTM G106-89 (Reapproved 2015)',
      title:
        'Standard Practice for Verification of Algorithm and Equipment for Electrochemical Impedance Measurements',
      notes: 'Verificação de medições e ajustes de espectroscopia de impedância eletroquímica (EIS).',
    },
  ],
  appliedStandards: [
    {
      code: 'ASTM G102-89',
      organization: 'ASTM International',
      title:
        'Standard Practice for Calculation of Corrosion Rates and Related Information from Electrochemical Measurements',
      scope:
        'Conversão de densidade de corrente de corrosão em taxa de penetração e relação de Stern–Geary.',
      appliedInPlotMat:
        'Fornece K1 = 3,27×10⁻³ mm·g/(μA·cm·ano), fator 39,3701 mpy/(mm/ano), B de Stern–Geary e R_p no modo Tafel.',
    },
    {
      code: 'ASTM G59-97',
      organization: 'ASTM International',
      title:
        'Standard Test Method for Conducting Potentiodynamic Polarization Resistance Measurements',
      scope:
        'Procedimento experimental e tratamento de dados de resistência de polarização linear e Tafel.',
      appliedInPlotMat:
        'Orienta a normalização de potencial/corrente e os critérios diagnósticos de linearidade das retas de Tafel.',
    },
    {
      code: 'ASTM G61-86',
      organization: 'ASTM International',
      title:
        'Standard Test Method for Conducting Cyclic Potentiodynamic Polarization Measurements for Localized Corrosion Susceptibility',
      scope:
        'Avaliação de passivação e suscetibilidade a pite em ligas resistentes à corrosão.',
      appliedInPlotMat:
        'Define a extração de E_corr, patamar passivo (i_pass), potencial de pite E_pit por limiar de corrente e janela passiva ΔE_pass.',
    },
    {
      code: 'ASTM G106-89',
      organization: 'ASTM International',
      title:
        'Standard Practice for Verification of Algorithm and Equipment for Electrochemical Impedance Measurements',
      scope:
        'Validação de espectros Nyquist/Bode e algoritmos de ajuste de circuitos equivalentes.',
      appliedInPlotMat:
        'Sustenta a convenção de sinal de Z″, a ponderação proporcional por módulo |Z| no CNLS-LM e a avaliação de erro relativo complexo.',
    },
  ],
  bibliographicReferences: [
    {
      citation:
        'GENTIL, V. Corrosão. 6. ed. Rio de Janeiro: LTC, 2011.',
      note: 'Fundamentos de corrosão metálica, curvas de polarização, passivação e corrosão por pites.',
    },
    {
      citation:
        'JONES, D. A. Principles and Prevention of Corrosion. 2nd ed. Upper Saddle River: Prentice Hall, 1996.',
      note: 'Teoria do potencial misto, extrapolação de Tafel, Stern–Geary e corrosão localizada.',
    },
    {
      citation:
        'BARD, A. J.; FAULKNER, L. R. Electrochemical Methods: Fundamentals and Applications. 2nd ed. New York: John Wiley & Sons, 2001.',
      note: 'Cinética de Butler–Volmer, impedância eletroquímica e dupla camada elétrica.',
    },
    {
      citation:
        'ORAZEM, M. E.; TRIBOLLET, B. Electrochemical Impedance Spectroscopy. 2nd ed. Hoboken: John Wiley & Sons, 2017.',
      note: 'Modelagem de EIS com CPE, ponderação CNLS e capacitância efetiva de Hsu–Mansfeld (2001).',
    },
  ],
};

/** Alias em camelCase para conveniência de importação. */
export const electrochemMethodology = ELECTROCHEM_METHODOLOGY;
