import type { MethodologyDoc } from '../../core/types/index.ts';

/**
 * Documentação científica, equações, normas e referências bibliográficas
 * do módulo de Espectroscopia de Luminescência.
 */
export const LUMINESCENCE_METHODOLOGY: MethodologyDoc = {
  title:
    'Espectroscopia de Luminescência — Fluorescência/Fosforescência (PL/PLE), Supressão de Stern-Volmer, Tempo de Vida e Termoluminescência',
  summary:
    'Análise quantitativa abrangente de processos radiativos e termicamente estimulados em materiais orgânicos, biológicos e inorgânicos: espectros de emissão (PL) e excitação (PLE) com deslocamento de Stokes, deconvolução multi-pico não linear (Lorentziana, Gaussiana e Pseudo-Voigt) e colorimetria CIE 1931 (x, y) com CCT de McCamy; supressão colisional e estática pela equação de Stern-Volmer e ajuste logarítmico duplo (K_a, n); decaimento de tempo de vida mono e biexponencial por Levenberg-Marquardt com tempos médios ponderados por amplitude e intensidade; e análise cinética de curvas glow de termoluminescência pelo método de forma de pico de Chen (1969) e estimativa de Urbach.',
  formulas: [
    {
      name: 'Relação Energia–Comprimento de Onda (CODATA 2018)',
      expressionText: 'E [eV] = 1239.841984 / lambda [nm]',
      latex:
        'E\\,[\\text{eV}] = \\frac{hc}{\\lambda} = \\frac{1239{,}841984}{\\lambda\\,[\\text{nm}]}',
      description:
        'Converte o comprimento de onda λ (nm) em energia de fóton E (eV) usando hc = 1239,841984 eV·nm.',
    },
    {
      name: 'Deslocamento de Stokes (Δλ, Δν̃ e ΔE)',
      expressionText:
        'Delta_lambda = lambda_em - lambda_exc [nm];  Delta_nu = (1/lambda_exc - 1/lambda_em) * 1e7 [cm^-1];  Delta_E = 1239.841984 * (1/lambda_exc - 1/lambda_em) [eV]',
      latex:
        '\\Delta\\lambda = \\lambda_{\\text{em}} - \\lambda_{\\text{exc}}, \\qquad \\Delta\\tilde{\\nu} = \\left(\\frac{1}{\\lambda_{\\text{exc}}} - \\frac{1}{\\lambda_{\\text{em}}}\\right) \\times 10^7\\,[\\text{cm}^{-1}], \\qquad \\Delta E = hc\\left(\\frac{1}{\\lambda_{\\text{exc}}} - \\frac{1}{\\lambda_{\\text{em}}}\\right)\\,[\\text{eV}]',
      description:
        'Quantifica a perda de energia por relaxação vibracional e reorganização do solvente/rede cristalina entre a absorção (excitação) e a emissão radiativa.',
    },
    {
      name: 'Deconvolução Multi-Pico (Lorentziana, Gaussiana e Pseudo-Voigt)',
      expressionText:
        'L(x) = A / (1 + ((x - x0)/(w/2))^2);  G(x) = A * exp(-4*ln(2)*((x - x0)/w)^2);  pV(x) = eta*L(x) + (1 - eta)*G(x)',
      latex:
        'I_{\\text{pV}}(\\lambda) = \\eta\\,\\frac{A}{1 + \\left(\\frac{\\lambda - \\lambda_0}{w/2}\\right)^2} + (1 - \\eta)\\,A\\exp\\!\\left(-4\\ln 2\\left(\\frac{\\lambda - \\lambda_0}{w}\\right)^2\\right)',
      description:
        'Ajuste não linear amortecido de Levenberg–Marquardt com Jacobiano analítico e áreas exatas Area_L = (π/2)Aw e Area_G = (1/2)√(π/ln 2)Aw.',
    },
    {
      name: 'Coordenadas Cromáticas CIE 1931 (x, y) e CCT de McCamy (1992)',
      expressionText:
        'X = int I(lambda)*x_bar(lambda) dlambda;  x = X/(X+Y+Z);  y = Y/(X+Y+Z);  n = (x - 0.3320)/(0.1858 - y);  CCT = 449*n^3 + 3525*n^2 + 6823.3*n + 5520.33 [K]',
      latex:
        'x = \\frac{X}{X+Y+Z}, \\quad y = \\frac{Y}{X+Y+Z}, \\qquad \\text{CCT} = 449\\,n^3 + 3525\\,n^2 + 6823{,}3\\,n + 5520{,}33\\,[\\text{K}]',
      description:
        'Triestímulos CIE 1931 2° integrados na faixa visível (380–780 nm) utilizando a aproximação analítica de Wyman et al. (2013) para x̄(λ), ȳ(λ), z̄(λ).',
    },
    {
      name: 'Equação de Stern–Volmer e Constante Bimolecular k_q',
      expressionText:
        'F0 / F = 1 + K_SV * [Q] = 1 + k_q * tau0 * [Q];  k_q = K_SV / tau0 [M^-1 s^-1]',
      latex:
        '\\frac{F_0}{F} = 1 + K_{\\text{SV}}[Q] = 1 + k_q\\,\\tau_0\\,[Q], \\qquad k_q = \\frac{K_{\\text{SV}}}{\\tau_0}\\,[\\text{M}^{-1}\\text{s}^{-1}]',
      description:
        'Relaciona a atenuação da luminescência à concentração do supressor [Q]. Valores de k_q muito acima do limite difusional (~1–2×10¹⁰ M⁻¹s⁻¹ em água) ou curvatura positiva indicam supressão estática ou combinada.',
    },
    {
      name: 'Equação Logarítmica Dupla de Ligação (K_a e n)',
      expressionText: 'log10((F0 - F) / F) = log10(K_a) + n * log10([Q])',
      latex:
        '\\log_{10}\\!\\left(\\frac{F_0 - F}{F}\\right) = \\log_{10} K_a + n\\log_{10}[Q]',
      description:
        'Para supressão estática com formação de complexo no estado fundamental, estima a constante aparente de ligação K_a e o número médio de sítios de ligação n.',
    },
    {
      name: 'Decaimento de Tempo de Vida (Mono e Biexponencial) e Médias Ponderadas',
      expressionText:
        'I(t) = y0 + A1*exp(-(t-t0)/tau1) + A2*exp(-(t-t0)/tau2);  <tau>_amp = (A1*tau1 + A2*tau2)/(A1+A2);  <tau>_int = (A1*tau1^2 + A2*tau2^2)/(A1*tau1 + A2*tau2)',
      latex:
        'I(t) = y_0 + \\sum_{i=1}^{k} A_i\\,e^{-(t - t_0)/\\tau_i}, \\qquad \\langle\\tau\\rangle_{\\text{amp}} = \\frac{\\sum A_i\\tau_i}{\\sum A_i}, \\qquad \\langle\\tau\\rangle_{\\text{int}} = \\frac{\\sum A_i\\tau_i^2}{\\sum A_i\\tau_i}',
      description:
        'Modela a cinética de desexcitação radiativa em TCSPC ou fluorometria de pulso, distinguindo populações de emissores com tempos de vida distintos.',
    },
    {
      name: 'Termoluminescência — Método de Forma de Pico de Chen (1969) e Urbach',
      expressionText:
        'omega = T2 - T1;  delta = T2 - Tm;  tau = Tm - T1;  mu_g = delta / omega;  E_alpha = c_alpha * (k_B * Tm^2 / alpha) - b_alpha * (2 * k_B * Tm);  E_Urbach = Tm / 500 [eV]',
      latex:
        '\\mu_g = \\frac{\\delta}{\\omega} = \\frac{T_2 - T_m}{T_2 - T_1}, \\qquad E_\\alpha = c_\\alpha\\frac{k_B T_m^2}{\\alpha} - b_\\alpha (2 k_B T_m), \\qquad E_{\\text{Urbach}} \\approx \\frac{T_m\\,[\\text{K}]}{500}\\,[\\text{eV}]',
      description:
        'O fator geométrico μ_g identifica a ordem cinética (≈ 0,42 para 1ª ordem; ≈ 0,52 para 2ª ordem) e interpola os coeficientes c_α e b_α para determinação da profundidade de armadilha E_a (eV) com k_B = 8,617333262×10⁻⁵ eV/K.',
    },
  ],
  units: {
    'λ': 'nm',
    'E, ΔE': 'eV',
    'Δν̃': 'cm⁻¹',
    'I, F': 'u.a. ou contagens',
    '(x, y)': 'adimensional (CIE 1931)',
    CCT: 'K',
    '[Q]': 'M, mM, µM ou nM',
    K_SV: 'M⁻¹ (ou [Q]⁻¹)',
    k_q: 'M⁻¹ s⁻¹',
    't, τ': 'ps, ns, µs, ms ou s',
    'T, T_m': '°C ou K (cálculos internos em K)',
    'β': '°C/s ou K/s',
    'μ_g': 'adimensional',
    'E_a': 'eV',
  },
  assumptions: [
    'Nos espectros estacionários (PL/PLE), assume-se que a resposta espectral do detector foi previamente corrigida pelo instrumento para cálculos rigorosos de coordenadas CIE 1931 e áreas relativas.',
    'Na equação de Stern–Volmer linear, assume-se uma única população homogênea de fluoróforos igualmente acessível ao supressor, sem efeito de filtro interno (inner filter effect) significativo.',
    'No decaimento de tempo de vida, o ajuste direto a partir do máximo (t₀) assume que a largura do pulso de excitação (IRF) é desprezível frente aos tempos de vida medidos (τ ≫ FWHM_IRF).',
    'No método de Chen (1969) para termoluminescência, assume-se picos glow isolados ou bem resolvidos sob taxa de aquecimento linear constante β.',
  ],
  limitations: [
    'Soluções com absorbância elevada (A > 0,1) na excitação ou emissão sofrem efeito de filtro interno, distorcendo intensidades e constantes de Stern–Volmer.',
    'Em tempos de vida muito curtos (próximos à largura da IRF do laser/LED), recomenda-se reconvolução iterativa com a IRF medida experimentalmente.',
    'Em curvas glow de termoluminescência com forte sobreposição de picos, a largura à meia altura aparente (T₁, T₂) pode superestimar ω e subestimar E_a sem separação térmica prévia (cleaning) ou deconvolução glow dedicada.',
    'A fórmula de McCamy (1992) para CCT é mais precisa próximo ao locus planckiano (2000–12500 K); para emissores monocromáticos altamente saturados (ex.: Eu³⁺ puro), a CCT é apenas indicativa.',
  ],
  appliedStandards: [
    {
      code: 'ASTM E578',
      organization: 'ASTM International',
      title: 'Standard Test Method for Linearity of Fluorescence Measuring Systems',
      scope:
        'Avaliação de linearidade e faixas dinâmicas em espectrofluorímetros utilizados em análises quantitativas de emissão e supressão.',
      appliedInPlotMat:
        'Orienta os diagnósticos de linearidade (R², RMSE e desvio de curvatura) no módulo de supressão de Stern–Volmer.',
    },
    {
      code: 'ASTM E388',
      organization: 'ASTM International',
      title:
        'Standard Test Method for Wavelength Accuracy and Spectral Bandwidth of Fluorescence Spectrometers',
      scope:
        'Verificação da exatidão de comprimento de onda e largura de banda espectral (FWHM) em espectrômetros de fluorescência.',
      appliedInPlotMat:
        'Fundamenta a reportagem precisa de λ_max, FWHM (nm e eV) e deslocamento de Stokes nos espectros de emissão e excitação.',
    },
    {
      code: 'IUPAC (Glossary of Terms Used in Photochemistry)',
      organization: 'IUPAC',
      title:
        'Glossary of Terms Used in Photochemistry, 3rd Edition (Pure Appl. Chem., 2007)',
      scope:
        'Padronização de nomenclatura, símbolos e definições em fotoluminescência, deslocamento de Stokes, supressão de Stern–Volmer e tempos de vida.',
      appliedInPlotMat:
        'Define a notação oficial adotada nas equações, tabelas e textos de Materiais e Métodos gerados pelo PlotMat.',
    },
  ],
  bibliographicReferences: [
    {
      citation:
        'HOLLER, F. J.; SKOOG, D. A.; CROUCH, S. R. Princípios de Análise Instrumental. 6. ed. Porto Alegre: Bookman, 2009.',
      note: 'Fundamentos de espectroscopia de luminescência molecular (fluorescência, fosforescência, instrumentação e análise quantitativa).',
    },
    {
      citation:
        'GARCIA SOLÉ, J.; BAUSÁ, L. E.; JAQUE, D. An Introduction to the Optical Spectroscopy of Inorganic Solids. Chichester: John Wiley & Sons, 2005.',
      note: 'Transições ópticas em sólidos inorgânicos, íons terras-raras (Eu³⁺, Tb³⁺, Nd³⁺), deslocamento de Stokes e tempos de vida.',
    },
    {
      citation:
        'BLASSE, G.; GRABMAIER, B. C. Luminescent Materials. Berlin: Springer, 1994.',
      note: 'Física de fósforos luminescentes, eficiência quântica, supressão por concentração e colorimetria de emissão.',
    },
    {
      citation:
        'LAKOWICZ, J. R. Principles of Fluorescence Spectroscopy. 3. ed. New York: Springer, 2006.',
      note: 'Referência clássica para fluorescência estacionária, supressão de Stern–Volmer, ligação estática, fluoróforos padrão e decaimento multiexponencial.',
    },
    {
      citation:
        'STERN, O.; VOLMER, M. Über die Abklingungszeit der Fluoreszenz. Physikalische Zeitschrift, v. 20, p. 183–188, 1919.',
      note: 'Formulação original da equação de supressão colisional F₀/F = 1 + K_SV[Q].',
    },
    {
      citation:
        'CHEN, R. Glow curves with general order kinetics. Journal of the Electrochemical Society, v. 116, n. 9, p. 1254–1257, 1969.',
      note: 'Equações de forma de pico (τ, δ, ω e fator geométrico μ_g) para cálculo da energia de ativação E_a em termoluminescência.',
    },
    {
      citation:
        'McCAMY, C. S. Correlated color temperature as an explicit function of chromaticity coordinates. Color Research & Application, v. 17, n. 2, p. 142–144, 1992.',
      note: 'Equação cúbica explícita para cálculo da Temperatura de Cor Correlacionada (CCT) a partir das coordenadas CIE 1931 (x, y).',
    },
    {
      citation:
        'WYMAN, C.; SLOAN, P.-P.; SHIRLEY, P. Simple Analytic Approximations to the CIE XYZ Color Matching Functions. Journal of Computer Graphics Techniques, v. 2, n. 2, p. 1–11, 2013.',
      note: 'Aproximação analítica por Gaussianas por partes das funções de correspondência de cor x̄(λ), ȳ(λ), z̄(λ) CIE 1931 2°.',
    },
  ],
  references: [
    {
      code: 'ASTM E578',
      title: 'Linearidade em sistemas de medição de fluorescência',
    },
    {
      code: 'ASTM E388',
      title: 'Exatidão de comprimento de onda e largura espectral em fluorímetros',
    },
    {
      code: 'IUPAC Photochemistry',
      title: 'Glossário internacional de termos e símbolos em fotoquímica e luminescência',
    },
    {
      code: 'Stern & Volmer (1919)',
      title: 'Cinética de supressão de fluorescência',
    },
    {
      code: 'Chen (1969)',
      title: 'Análise de curvas glow de termoluminescência com cinética de ordem geral',
    },
    {
      code: 'McCamy (1992)',
      title: 'Temperatura de cor correlacionada (CCT) a partir de CIE 1931',
    },
  ],
};

export const luminescenceMethodology = LUMINESCENCE_METHODOLOGY;
