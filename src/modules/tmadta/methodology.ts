import type { MethodologyDoc } from '../../core/types/index.ts';

/**
 * Documentação científica, equações, normas e referências bibliográficas
 * do módulo TMA / Dilatometria e DTA.
 */
export const TMADTA_METHODOLOGY: MethodologyDoc = {
  title:
    'Análise Termomecânica (TMA / Dilatometria) e Análise Térmica Diferencial (DTA)',
  summary:
    'Caracterização termomecânica e térmica diferencial de polímeros, vidros, cerâmicas e metais: determinação do coeficiente de expansão térmica linear (CTE secante ASTM E831, regressão OLS e CTE diferencial instantâneo via Savitzky–Golay), temperatura de transição vítrea T_g por interseção de duas retas com propagação analítica de incerteza σ_Tg (ASTM E1545 / ISO 11359-2), e detecção de eventos endotérmicos, exotérmicos (T_onset ASTM E794, T_pico, T_endset, área semi-quantitativa) e degrau de T_g em curvas DTA.',
  formulas: [
    {
      name: 'Deformação Térmica Linear Relativa',
      expressionText: 'epsilon(T) = Delta_L(T) / L0;  epsilon_ppm = epsilon * 1e6 [ppm]',
      latex:
        '\\varepsilon(T) = \\frac{\\Delta L(T)}{L_0}, \\qquad \\varepsilon_{\\text{ppm}}(T) = \\frac{\\Delta L(T)}{L_0} \\times 10^6',
      description:
        'Normaliza a variação dimensional ΔL(T) pelo comprimento inicial L₀ da amostra (mm) para obter a deformação térmica adimensional, em % ou em ppm.',
    },
    {
      name: 'CTE Médio Secante (ASTM E831) e Regressão Linear (OLS)',
      expressionText:
        'alpha_sec = (epsilon(T2) - epsilon(T1)) / (T2 - T1) * 1e6 [10^-6 °C^-1];  epsilon_ppm(T) = alpha_OLS * T + b',
      latex:
        '\\alpha_{\\text{sec}} = \\frac{\\varepsilon(T_2) - \\varepsilon(T_1)}{T_2 - T_1} \\times 10^6 \\;[10^{-6}\\,^{\\circ}\\text{C}^{-1}], \\qquad \\varepsilon_{\\text{ppm}}(T) = \\alpha_{\\text{OLS}}\\,T + b',
      description:
        'O CTE secante avalia a expansão média entre os extremos T₁ e T₂, enquanto o CTE OLS estima a inclinação sobre todos os pontos da janela com erro padrão e R².',
    },
    {
      name: 'CTE Diferencial Instantâneo α(T)',
      expressionText: 'alpha(T) = (1 / L0) * (dL / dT) = d(epsilon) / dT * 1e6 [10^-6 °C^-1]',
      latex:
        '\\alpha(T) = \\frac{1}{L_0}\\frac{\\mathrm{d}L}{\\mathrm{d}T} = \\frac{\\mathrm{d}\\varepsilon}{\\mathrm{d}T} \\times 10^6 \\;[10^{-6}\\,^{\\circ}\\text{C}^{-1}]',
      description:
        'Calculado pela derivada analítica polinomial de Savitzky–Golay (1964), revelando variações contínuas de expansão, transições de fase e amolecimento.',
    },
    {
      name: 'Transição Vítrea T_g e Incerteza σ_Tg (ASTM E1545 / ISO 11359-2)',
      expressionText:
        'Tg = (b2 - b1) / (m1 - m2);  sigma_Tg = sqrt(Var(y1(Tg)) + Var(y2(Tg))) / |m1 - m2|',
      latex:
        'T_g = \\frac{b_2 - b_1}{m_1 - m_2}, \\qquad \\sigma_{T_g} = \\frac{\\sqrt{\\operatorname{Var}(\\hat{y}_1(T_g)) + \\operatorname{Var}(\\hat{y}_2(T_g))}}{|m_1 - m_2|}',
      description:
        'Interseção das retas ajustadas no estado vítreo (α₁ = m₁) e no estado borrachoso (α₂ = m₂), com propagação analítica da incerteza combinada das duas regressões.',
    },
    {
      name: 'Temperatura de Onset Extrapolado em DTA (ASTM E794)',
      expressionText:
        'T_onset = intersecao(tangente no ponto de maxima inclinacao do flanco, linha de base linear [T_start, T_end])',
      latex:
        'T_{\\text{onset}} = \\frac{(y_{\\text{base}}(T_0) - m_{\\text{base}} T_0) - (y_{\\text{infl}} - m_{\\text{infl}} T_{\\text{infl}})}{m_{\\text{infl}} - m_{\\text{base}}}',
      description:
        'Define o início extrapolado de fusões, cristalizações e transições polimórficas (ex.: quartzo α → β em 573 °C), sendo menos sensível à massa da amostra do que T_pico.',
    },
    {
      name: 'Área Semi-Quantitativa de Pico DTA',
      expressionText: 'Area_rel = integral_{T_start}^{T_end} |Delta_T(T) - Delta_T_base(T)| dT',
      latex:
        'A_{\\text{rel}} = \\int_{T_{\\text{início}}}^{T_{\\text{fim}}} \\left|\\Delta T(T) - \\Delta T_{\\text{base}}(T)\\right|\\,\\mathrm{d}T',
      description:
        'Integral trapezoidal líquida do evento em °C², µV·°C ou mV·°C. Em DTA clássico, a área é semi-quantitativa e não equivale diretamente à entalpia ΔH (J/g) sem calibração calorimétrica (DSC).',
    },
  ],
  units: {
    T: '°C (conversão automática de K)',
    'L₀': 'mm',
    'ΔL': 'µm ou mm',
    'ΔL/L₀': '% ou ppm',
    'α, α₁, α₂': '10⁻⁶ °C⁻¹ (ppm/°C)',
    'T_g, σ_Tg': '°C',
    'ΔT (DTA)': '°C, µV ou mV',
    'Área DTA': '°C², µV·°C ou mV·°C (semi-quantitativa)',
  },
  assumptions: [
    'No TMA/Dilatometria, assume-se que a amostra sofre expansão livre sob força de contato mínima, sem fluência significativa ou flambagem na faixa linear analisada.',
    'A determinação de T_g por ASTM E1545 assume dois trechos aproximadamente lineares antes e após a região de transição vítrea (idealmente R² ≥ 0,98).',
    'No DTA, a convenção de sinal (exo para cima ou exo para baixo) deve corresponder à configuração do equipamento utilizado.',
  ],
  limitations: [
    'Em materiais policristalinos densos ou metais puros (ex.: Al₂O₃), não existe transição vítrea; a variação |α₂ − α₁| será pequena e o cálculo de T_g não se aplica.',
    'Em DTA clássico, a área sob os picos depende da condutividade térmica, geometria do cadinho e taxa de aquecimento, sendo estritamente semi-quantitativa (para entalpia ΔH em J/g utilize DSC calibrado).',
    'O CTE diferencial α(T) é sensível a ruído experimental; recomenda-se manter a suavização Savitzky–Golay ativa com janela ímpar adequada à densidade de amostragem.',
  ],
  appliedStandards: [
    {
      code: 'ASTM E831',
      organization: 'ASTM International',
      title:
        'Standard Test Method for Linear Thermal Expansion of Solid Materials by Thermomechanical Analysis',
      scope:
        'Determinação do coeficiente médio de expansão térmica linear (CTE) de materiais sólidos por TMA.',
      appliedInPlotMat:
        'Implementa o cálculo do CTE secante e por regressão linear OLS em 10⁻⁶ °C⁻¹ a partir de ΔL/L₀.',
    },
    {
      code: 'ASTM E1545',
      organization: 'ASTM International',
      title:
        'Standard Test Method for Assignment of the Glass Transition Temperature by Thermomechanical Analysis',
      scope:
        'Determinação da temperatura de transição vítrea T_g pela interseção das tangentes lineares pré e pós-transição.',
      appliedInPlotMat:
        'Base para a detecção automática/manual das janelas α₁ e α₂, interseção T_g e propagação de incerteza σ_Tg.',
    },
    {
      code: 'ISO 11359-1 / ISO 11359-2',
      organization: 'ISO',
      title:
        'Plastics — Thermomechanical analysis (TMA) — Part 1: General principles; Part 2: Determination of coefficient of linear thermal expansion and glass transition temperature',
      scope:
        'Padronização de protocolos de TMA em polímeros para CTE médio, CTE diferencial e T_g.',
      appliedInPlotMat:
        'Orienta a normalização dimensional ΔL/L₀, o CTE diferencial α(T) e os critérios de linearidade.',
    },
    {
      code: 'ASTM E794',
      organization: 'ASTM International',
      title:
        'Standard Test Method for Melting and Crystallization Temperatures by Thermal Analysis',
      scope:
        'Determinação de temperaturas de fusão e cristalização por DTA/DSC via onset extrapolado e temperatura de pico.',
      appliedInPlotMat:
        'Fundamenta o algoritmo de interseção tangente-base para T_onset e T_endset dos eventos DTA.',
    },
  ],
  bibliographicReferences: [
    {
      citation:
        'BROWN, M. E. Introduction to Thermal Analysis: Techniques and Applications. 2. ed. Dordrecht: Kluwer Academic Publishers, 2001.',
      note: 'Fundamentos de DTA, TMA/dilatometria, curvas de expansão térmica, transições de fase e interpretação de eventos endo/exo.',
    },
    {
      citation:
        'HOLLER, F. J.; SKOOG, D. A.; CROUCH, S. R. Princípios de Análise Instrumental. 6. ed. Porto Alegre: Bookman, 2009.',
      note: 'Princípios instrumentais de análise térmica diferencial (DTA) e análise termomecânica (TMA).',
    },
    {
      citation:
        'HATAKEYAMA, T.; QUINN, F. X. Thermal Analysis: Fundamentals and Applications to Polymer Science. 2. ed. Chichester: John Wiley & Sons, 1999.',
      note: 'Aplicação de TMA e DTA a polímeros amorfos e semicristalinos, transição vítrea e expansão térmica.',
    },
    {
      citation:
        'WUNDERLICH, B. Thermal Analysis of Polymeric Materials. Berlin: Springer, 2005.',
      note: 'Termodinâmica da transição vítrea, variação do coeficiente de expansão térmica Δα e análise de curvas diferenciais.',
    },
    {
      citation:
        'SAVITZKY, A.; GOLAY, M. J. E. Smoothing and Differentiation of Data by Simplified Least Squares Procedures. Analytical Chemistry, v. 36, n. 8, p. 1627–1639, 1964.',
      note: 'Filtro polinomial de suavização e diferenciação usado no CTE diferencial α(T) e na derivada d(ΔT)/dT.',
    },
  ],
  references: [
    { code: 'ASTM E831', title: 'Expansão térmica linear de sólidos por TMA' },
    { code: 'ASTM E1545', title: 'Temperatura de transição vítrea T_g por TMA' },
    { code: 'ISO 11359-1 / 11359-2', title: 'Plásticos — TMA, CTE e T_g' },
    { code: 'ASTM E794', title: 'Temperaturas de fusão e cristalização por análise térmica' },
  ],
};

export const tmadtaMethodology = TMADTA_METHODOLOGY;
