import type { MethodologyDoc } from '../../core/types/index.ts';

/**
 * Documentação científica e normativa completa do módulo de Análise Térmica (TGA / DTG e DSC).
 */
export const THERMAL_METHODOLOGY: MethodologyDoc = {
  title:
    'Análise Térmica (TGA/DTG e DSC) — Estabilidade Térmica, Entalpias, Transição Vítrea e Cristalinidade',
  summary:
    'Processamento quantitativo de termogramas de Termogravimetria (TGA/DTG) e Calorimetria Exploratória Diferencial (DSC): sanitização térmica e conversão opcional Kelvin ↔ Celsius; em TGA, normalização percentual automática (% ou mg), derivada analítica Savitzky-Golay (DTG = dm/dT), temperaturas características T_5%, T_10%, T_50%, resíduo final e etapas de decomposição com T_onset extrapolado por tangentes (ASTM E1131); em DSC, normalização para W/g (= mW/mg), suporte às convenções exo-up e exo-down, detecção e integração trapezoidal de picos endotérmicos/exotérmicos com ΔH (ASTM E794 / ISO 11357), transição vítrea Tg pelo método da meia-altura (ASTM E1356 / ISO 11357-2) com ΔCp e grau de cristalinidade Xc% com desconto automático de cristalização a frio.',
  formulas: [
    {
      name: 'Normalização de Massa Relativa e DTG Analítica (TGA)',
      expressionText:
        'm(%) = (m(T) / m0) * 100;   DTG(T) = dm/dT via derivada analítica de Savitzky-Golay',
      latex:
        'm(\\%) = \\frac{m(T)}{m_0}\\times 100, \\qquad \\text{DTG}(T) = \\frac{\\mathrm{d}m\\%}{\\mathrm{d}T}\\;\\Big|_{\\text{Savitzky-Golay}}',
      description:
        'A derivada primeira DTG é obtida analiticamente por ajuste polinomial local de Savitzky-Golay (ordem 2 ou 3), evitando amplificação de ruído instrumental típica de diferenças finitas brutas.',
    },
    {
      name: 'Onset Extrapolado de Decomposição (TGA — ASTM E1131)',
      expressionText:
        'T_onset = interseção da tangente em T_max (ponto de |DTG|_max) com a reta da massa pré-etapa',
      latex:
        'T_{\\text{onset}}:\\quad m_{\\text{base}}(T) = m(T_{\\max}) + \\left.\\frac{\\mathrm{d}m}{\\mathrm{d}T}\\right|_{T_{\\max}}(T - T_{\\max})',
      description:
        'A temperatura de início extrapolado T_onset é obtida pela interseção entre a linha de base da etapa anterior e a tangente traçada no ponto de taxa máxima de perda de massa (vale da DTG).',
    },
    {
      name: 'Entalpia de Transição de 1ª Ordem (DSC — ASTM E794 / ISO 11357)',
      expressionText:
        'Delta_H (J/g) = (60 / beta) * integral_{T_start}^{T_end} (Phi(T) - Phi_base(T)) dT',
      latex:
        '\\Delta H\\;(\\text{J/g}) = \\frac{60}{\\beta}\\int_{T_{\\text{start}}}^{T_{\\text{end}}} \\left(\\Phi(T) - \\Phi_{\\text{base}}(T)\\right)\\mathrm{d}T',
      description:
        'Onde Φ está em W/g (= mW/mg), β é a taxa de aquecimento em °C/min e o fator 60 converte minutos em segundos (W·s = J). A linha de base local Φ_base(T) liga linearmente T_start e T_end.',
    },
    {
      name: 'Transição Vítrea (Tg) e Variação de Cp (DSC — ASTM E1356 / ISO 11357-2)',
      expressionText:
        'Tg_mid = interseção de Phi(T) com 0.5*(Phi_pre(T) + Phi_post(T));  Delta_Cp = Delta_Phi * (60 / beta)',
      latex:
        '\\Phi(T_{g,\\text{mid}}) = \\frac{\\Phi_{\\text{pré}}(T_{g,\\text{mid}}) + \\Phi_{\\text{pós}}(T_{g,\\text{mid}})}{2}, \\qquad \\Delta C_p = \\Delta\\Phi\\cdot\\frac{60}{\\beta}',
      description:
        'Método da meia-altura (half-height): ajusta retas às linhas de base pré- e pós-transição fora da região de degrau e determina Tg_onset, Tg_mid, Tg_end e ΔCp em J/(g·°C).',
    },
    {
      name: 'Grau de Cristalinidade Polimérica (Xc%)',
      expressionText:
        'Xc(%) = ((|Delta_Hm| - |Delta_Hcc|) / Delta_Hm0) * 100',
      latex:
        'X_c(\\%) = \\frac{|\\Delta H_m| - |\\Delta H_{cc}|}{\\Delta H_m^\\circ}\\times 100',
      description:
        'Quando há cristalização a frio exotérmica (ΔH_cc) antes da fusão endotérmica principal (ΔH_m), sua entalpia é descontada para isolar a fração cristalina originalmente presente na amostra.',
    },
    {
      name: 'Cinética de Kissinger (ASTM E698)',
      expressionText:
        'ln(beta / Tp^2) = ln(A * R / Ea) - (Ea / R) * (1 / Tp)',
      latex:
        '\\ln\\left(\\frac{\\beta}{T_p^2}\\right) = \\ln\\left(\\frac{A R}{E_a}\\right) - \\frac{E_a}{R}\\cdot\\frac{1}{T_p}',
      description:
        'Determina a energia de ativação aparente Ea e o fator pré-exponencial A a partir do deslocamento da temperatura de pico Tp em função da taxa de aquecimento β (exige ≥ 3 taxas distintas).',
    },
    {
      name: 'Métodos Isoconversionais Integrais — OFW (ASTM E1641) e KAS',
      expressionText:
        'OFW: ln(beta) = C1 - 1.0516 * (Ea / R) * (1 / T_alpha);   KAS: ln(beta / T_alpha^2) = C2 - (Ea / R) * (1 / T_alpha)',
      latex:
        '\\text{OFW: } \\ln(\\beta) = C_1 - 1{,}0516\\frac{E_a(\\alpha)}{R T_\\alpha}, \\qquad \\text{KAS: } \\ln\\left(\\frac{\\beta}{T_\\alpha^2}\\right) = C_2 - \\frac{E_a(\\alpha)}{R T_\\alpha}',
      description:
        'Métodos livres de modelo (model-free) que avaliam Ea em função do grau de conversão α. Variações expressivas de Ea(α) (CV > 10%) indicam cinética multietapa ou mudança de mecanismo.',
    },
    {
      name: 'Cinética Isotérmica de Avrami / JMAK',
      expressionText:
        'X(t) = 1 - exp(-k * (t - t0)^n);   ln(-ln(1 - X)) = ln(k) + n * ln(t - t0);   t_1/2 = (ln(2) / k)^(1/n) + t0',
      latex:
        'X(t) = 1 - \\exp\\left[-k(t - t_0)^n\\right], \\qquad \\ln\\left[-\\ln(1 - X)\\right] = \\ln k + n\\ln(t - t_0)',
      description:
        'Modela a cristalização isotérmica e transformações de fase controladas por nucleação e crescimento, fornecendo o expoente geométrico n, a constante cinética k e o tempo de meia-transformação t_1/2.',
    },
  ],
  units: {
    T: '°C (entrada aceita °C ou K)',
    'm(%)': '%',
    DTG: '%/°C',
    Φ: 'W/g (= mW/mg)',
    β: '°C/min ou K/s',
    ΔH: 'J/g',
    ΔCp: 'J/(g·°C)',
    Xc: '%',
    Ea: 'kJ/mol (R = 8,314462618 J/(mol·K))',
    A: 'min⁻¹ ou s⁻¹',
    n: 'adimensional (expoente de Avrami)',
    k: 'min⁻ⁿ ou s⁻ⁿ',
    't_1/2': 'min ou s',
  },
  assumptions: [
    'Os experimentos são conduzidos em rampa de aquecimento linear com taxa β constante (padrão 10 °C/min para conversão entre temperatura e tempo no DSC).',
    'Na detecção automática de unidade do TGA (`massUnit = auto`), curvas com valor inicial próximo de 100 e máximo ≤ 105 são interpretadas como massa relativa (%); demais curvas positivas são tratadas como mg e normalizadas por m0.',
    'Em DSC, picos endotérmicos recebem ΔH > 0 e picos exotérmicos ΔH < 0 na saída padronizada, independentemente da convenção visual (`exo_down` ou `exo_up`) selecionada.',
    'A busca de transição vítrea (Tg) ocorre exclusivamente em segmentos livres fora das janelas de picos térmicos detectados.',
  ],
  limitations: [
    'Picos de DSC muito sobrepostos (ex.: fusão dupla com polimorfismo) são delimitados no mínimo intermediário entre máximos, sem deconvolução multi-pico.',
    'Em curvas DSC em mW sem massa de amostra informada (`sampleMassMg`), temperaturas características são extraídas normalmente, mas ΔH, ΔCp e Xc% não podem ser expressos por unidade de massa.',
    'Para materiais com degradação contínua sem platô intermediário claro, a separação entre etapas adjacentes no TGA depende do vale da DTG e do critério `minStepMassLossPct`.',
    'Em DSC modulado (MDSC) ou taxas de aquecimento variáveis durante o ensaio, a conversão simples por β constante é apenas aproximada.',
  ],
  appliedStandards: [
    {
      code: 'ASTM E1131',
      organization: 'ASTM International',
      title:
        'Standard Test Method for Compositional Analysis by Thermogravimetry',
      scope:
        'Determinação de frações de voláteis, polímeros, cargas e resíduo inorgânico por termogravimetria (TGA/DTG).',
      appliedInPlotMat:
        'Base da delimitação de etapas pela derivada DTG, temperatura de onset extrapolado por tangentes, perdas percentuais por etapa e resíduo final.',
    },
    {
      code: 'ASTM E794',
      organization: 'ASTM International',
      title:
        'Standard Test Method for Melting and Crystallization Temperatures by Thermal Analysis',
      scope:
        'Padronização da determinação de temperaturas de fusão (Tm), cristalização (Tc) e onset/endset extrapolados por tangentes em DSC.',
      appliedInPlotMat:
        'Determinação de tOnsetC e tEndsetC pela interseção das tangentes nos pontos de maior inclinação dos flancos do pico com a linha de base linear.',
    },
    {
      code: 'ASTM E1356',
      organization: 'ASTM International',
      title:
        'Standard Test Method for Assignment of the Glass Transition Temperatures by Differential Scanning Calorimetry',
      scope:
        'Procedimento normativo para determinação de Tg_onset, Tg_mid (ponto médio) e Tg_end a partir do degrau na linha de base do DSC.',
      appliedInPlotMat:
        'Ajuste linear das regiões pré- e pós-transição e cálculo de Tg_mid pela interseção da curva com a reta média (half-height).',
    },
    {
      code: 'ISO 11357-1 / 11357-2 / 11357-3',
      organization: 'ISO',
      title:
        'Plastics — Differential Scanning Calorimetry (DSC): General principles, Glass transition temperature, Melting and crystallization enthalpy',
      scope:
        'Convenções de sinal (exo-up/exo-down), integração de entalpias ΔH, determinação de ΔCp e grau de cristalinidade em polímeros.',
      appliedInPlotMat:
        'Conversão de convenções `exo_up`/`exo_down`, integração trapezoidal de ΔH, cálculo de ΔCp e fórmula de cristalinidade Xc% com desconto de ΔH_cc.',
    },
    {
      code: 'ASTM E698',
      organization: 'ASTM International',
      title:
        'Standard Test Method for Kinetic Parameters for Thermally Unstable Materials Using Differential Scanning Calorimetry and the Flynn/Wall/Ozawa Method',
      scope:
        'Determinação da energia de ativação aparente Ea e do fator pré-exponencial A pelo deslocamento de temperatura de pico Tp com a taxa de aquecimento β (Kissinger).',
      appliedInPlotMat:
        'Regressão linear de ln(β/Tp²) vs 1/Tp em Cinética Térmica com diagnósticos de faixa de taxas (β_máx/β_mín ≥ 2) e linearidade (R² ≥ 0,98).',
    },
    {
      code: 'ASTM E1641',
      organization: 'ASTM International',
      title:
        'Standard Test Method for Decomposition Kinetics by Thermogravimetry Using the Ozawa/Flynn/Wall Method',
      scope:
        'Análise cinética isoconversional de decomposição térmica por TGA multi-taxa para determinação de Ea(α) via aproximação de Doyle.',
      appliedInPlotMat:
        'Cálculo simultâneo de Ea(α) pelos métodos OFW (fator 1,0516) e KAS em grade configurável de conversão α, com detecção automática de cinética multietapa.',
    },
  ],
  bibliographicReferences: [
    {
      citation:
        'WUNDERLICH, B. Thermal Analysis of Polymeric Materials. Berlin: Springer, 2005.',
      note: 'Fundamentos de capacidade calorífica, transição vítrea (Tg), cristalização a frio e cristalinidade em polímeros por DSC.',
    },
    {
      citation:
        'HÖHNE, G. W. H.; HEMMINGER, W. F.; FLAMMERSHEIM, H.-J. Differential Scanning Calorimetry. 2. ed. Berlin: Springer, 2003.',
      note: 'Construção de linhas de base, integração de picos e convenções termodinâmicas em DSC.',
    },
    {
      citation:
        'PRIME, R. B.; BAIR, H. E.; VYAZOVKIN, S.; GALLAGHER, P. K.; RIGAUD, A. Thermogravimetric Analysis (TGA). In: MENCZEL, J. D.; PRIME, R. B. (Ed.). Thermal Analysis of Polymers: Fundamentals and Applications. Hoboken: Wiley, 2009.',
      note: 'Interpretação de curvas TGA/DTG, estabilidade térmica (T_5%, T_10%, T_50%) e análise composicional.',
    },
    {
      citation:
        'SAVITZKY, A.; GOLAY, M. J. E. Smoothing and Differentiation of Data by Simplified Least Squares Procedures. Analytical Chemistry, v. 36, n. 8, p. 1627–1639, 1964.',
      note: 'Base matemática da derivação analítica suave utilizada na curva DTG e na derivada do fluxo de calor.',
    },
    {
      citation:
        'KISSINGER, H. E. Reaction Kinetics in Differential Thermal Analysis. Analytical Chemistry, v. 29, n. 11, p. 1702–1706, 1957.',
      note: 'Formulação original do método de Kissinger para energia de ativação a partir da temperatura de taxa máxima Tp.',
    },
    {
      citation:
        'VYAZOVKIN, S. et al. ICTAC Kinetics Committee recommendations for performing kinetic computations on thermal analysis data. Thermochimica Acta, v. 520, n. 1–2, p. 1–19, 2011.',
      note: 'Diretrizes oficiais do ICTAC para métodos isoconversionais (OFW, KAS), diagnóstico de mecanismos multietapa e boas práticas em cinética térmica.',
    },
    {
      citation:
        'AVRAMI, M. Kinetics of Phase Change. I–III. Journal of Chemical Physics, v. 7–9, 1939–1941.',
      note: 'Teoria cinética JMAK (Johnson–Mehl–Avrami–Kolmogorov) de nucleação e crescimento isotérmico em polímeros e metais.',
    },
  ],
  references: [
    {
      code: 'ASTM E1131',
      title: 'Análise composicional por Termogravimetria (TGA/DTG)',
    },
    {
      code: 'ASTM E794',
      title: 'Temperaturas de fusão e cristalização por Análise Térmica (DSC)',
    },
    {
      code: 'ASTM E1356',
      title: 'Atribuição de temperatura de transição vítrea (Tg) por DSC',
    },
    {
      code: 'ISO 11357',
      title: 'Plásticos — Calorimetria Exploratória Diferencial (DSC)',
    },
    {
      code: 'ASTM E698',
      title: 'Cinética térmica pelo método de Kissinger',
    },
    {
      code: 'ASTM E1641',
      title: 'Cinética de decomposição isoconversional OFW por TGA',
    },
  ],
};

export const thermalMethodology = THERMAL_METHODOLOGY;
