import type { MethodologyDoc } from '../../core/types/index.ts';

/**
 * Documentação científica e normativa completa do módulo de Difração de Raios X (DRX).
 */
export const XRD_METHODOLOGY: MethodologyDoc = {
  title:
    'Difração de Raios X (DRX) — Lei de Bragg, Scherrer, Williamson-Hall e Linha de Base SNIP',
  summary:
    'Processamento quantitativo de difratogramas de pó (intensidade vs. 2θ): sanitização angular, suavização opcional Savitzky-Golay, remoção de fundo contínuo e halo amorfo via algoritmo SNIP com transformação LLS, estimativa do índice de cristalinidade por razão de áreas, ajuste local de perfil de pico (Pseudo-Voigt, Gaussiano ou Lorentziano) para extração de 2θ₀, d_hkl (Lei de Bragg) e FWHM, cálculo do tamanho médio de cristalito por Scherrer (com desconto de alargamento instrumental B_inst) e separação de tamanho e microdeformação via gráfico de Williamson-Hall.',
  formulas: [
    {
      name: 'Lei de Bragg (Distância Interplanar)',
      expressionText: 'n * lambda = 2 * d_hkl * sin(theta)  =>  d_hkl = lambda / (2 * sin(theta))',
      latex: 'd_{hkl} = \\frac{\\lambda}{2\\sin\\theta}',
      description:
        'Relaciona o comprimento de onda característico λ (Å) e o ângulo de incidência θ = (2θ)/2 ao espaçamento interplanar d_hkl (Å) de primeira ordem (n = 1).',
    },
    {
      name: 'Perfil Analítico Pseudo-Voigt',
      expressionText: 'PV(x) = b0 + A * [eta * L(x) + (1 - eta) * G(x)],  u = 2*(x - x0)/FWHM',
      latex:
        'I(2\\theta) = b_0 + A\\left[\\eta\\,\\frac{1}{1 + u^2} + (1 - \\eta)\\exp\\left(-\\ln(2)\\,u^2\\right)\\right], \\quad u = \\frac{2(2\\theta - 2\\theta_0)}{\\text{FWHM}}',
      description:
        'Combinação linear de componentes Lorentziana (η) e Gaussiana (1 − η) ajustada localmente por Levenberg-Marquardt para refinar posição 2θ₀, amplitude líquida A e largura à meia altura (FWHM).',
    },
    {
      name: 'Desconto do Alargamento Instrumental',
      expressionText:
        'quadrature: beta = sqrt(beta_obs^2 - B_inst^2);  linear: beta = beta_obs - B_inst',
      latex:
        '\\beta = \\sqrt{\\beta_{\\text{obs}}^2 - B_{\\text{inst}}^2} \\quad \\text{(quadratura)} \\qquad \\text{ou} \\qquad \\beta = \\beta_{\\text{obs}} - B_{\\text{inst}} \\quad \\text{(linear)}',
      description:
        'Subtração da contribuição óptica do difratômetro B_inst (medida com padrão cristalino de referência como LaB₆ ou Si) da largura observada β_obs.',
    },
    {
      name: 'Equação de Scherrer (Tamanho de Cristalito)',
      expressionText: 'D = (K * lambda) / (beta_rad * cos(theta))',
      latex: 'D = \\frac{K\\,\\lambda}{\\beta_{\\text{rad}}\\cos\\theta}',
      description:
        'Estima a dimensão coerente de difração D (convertida de Å para nm dividindo por 10), com fator de forma K (padrão 0,90) e largura corrigida β_rad em radianos.',
    },
    {
      name: 'Método de Williamson-Hall (Tamanho e Microdeformação)',
      expressionText: 'beta_rad * cos(theta) = (K * lambda) / D_WH + 4 * epsilon * sin(theta)',
      latex:
        '\\beta_{\\text{rad}}\\cos\\theta = \\frac{K\\,\\lambda}{D_{\\text{WH}}} + 4\\varepsilon\\sin\\theta',
      description:
        'Regressão linear de y = β·cos(θ) contra x = 4·sin(θ) para picos válidos (n ≥ 3, R² ≥ 0,95): a inclinação fornece a microdeformação média ε e o intercepto fornece D_WH = Kλ / (10·c). Ajustes com R² < 0,70 recebem alerta de baixa correlação.',
    },
    {
      name: 'Remoção de Kα₂ (Método de Rachinger)',
      expressionText:
        'I1(2theta) = max(0, I_obs(2theta) - 0.5 * I1(2theta - delta_2theta))',
      latex:
        'I_1(2\\theta) = I_{\\text{obs}}(2\\theta) - 0{,}5\\,I_1(2\\theta - \\Delta 2\\theta), \\qquad \\Delta 2\\theta = 2\\arcsin\\!\\left(\\frac{\\lambda_2}{\\lambda_1}\\sin\\theta\\right) - 2\\theta',
      description:
        'Subtração sequencial do dubleto Kα₂ sobre o sinal descontado da linha de base, de baixo para alto 2θ com interpolação linear e razão Kα₂/Kα₁ = 0,50.',
    },
    {
      name: 'Transformação LLS e Algoritmo SNIP de Linha de Base',
      expressionText:
        'v = ln(ln(sqrt(y + 1) + 1) + 1);  v_next[i] = min(v[i], 0.5 * (v[i - p] + v[i + p]))',
      latex:
        'v_i = \\ln\\!\\left(\\ln\\!\\left(\\sqrt{y_i + 1} + 1\\right) + 1\\right), \\qquad v_i^{(k+1)} = \\min\\!\\left(v_i^{(k)},\\; \\frac{v_{i-p}^{(k)} + v_{i+p}^{(k)}}{2}\\right)',
      description:
        'Recorte iterativo não linear com janela decrescente p para isolar o fundo contínuo e halos amorfos largos sem distorcer picos cristalinos estreitos.',
    },
    {
      name: 'Índice de Cristalinidade (Razão de Áreas com Fundo SNIP)',
      expressionText:
        'CI(%) = 100 * integral(max(0, I_bruta - I_base) d2theta) / integral(max(0, I_bruta - I_min) d2theta)',
      latex:
        'CI(\\%) = \\frac{\\int (I_{\\text{bruta}} - I_{\\text{base}})\\,d(2\\theta)}{\\int (I_{\\text{bruta}} - I_{\\min})\\,d(2\\theta)} \\times 100',
      description:
        'Estimativa semiquantitativa da fração cristalina por integração trapezoidal da área líquida acima da linha de base SNIP em relação à área total acima do mínimo.',
    },
  ],
  units: {
    '2θ': 'graus (°)',
    λ: 'Å',
    d_hkl: 'Å',
    FWHM: 'graus (°)',
    B_inst: 'graus (°)',
    D: 'nm',
    ε: 'adimensional (%)',
    CI: '%',
  },
  assumptions: [
    'Difração de pó policristalino sem textura extrema ou com orientação representativa na faixa angular medida (0° < 2θ < 180°).',
    'Na equação de Scherrer isolada, assume-se que todo o alargamento corrigido (β) decorre exclusivamente do tamanho reduzido dos domínios coerentes de difração.',
    'A correção em quadratura (β = √(β_obs² − B_inst²)) pressupõe perfis aproximadamente Gaussianos; perfis puramente Lorentzianos seguem subtração linear (β = β_obs − B_inst).',
    'No modelo isotrópico de Williamson-Hall (Uniform Deformation Model), assume-se que a microdeformação ε e o tamanho de cristalito D_WH são aproximadamente uniformes nas direções cristalográficas hkl analisadas.',
    'O índice de cristalinidade obtido via separação SNIP assume que o fundo estimado representa adequadamente o espalhamento incoerente e o halo amorfo da amostra.',
  ],
  limitations: [
    'A equação de Scherrer perde sensibilidade e confiabilidade física para cristalitos grandes (D > 100–150 nm), pois o alargamento por tamanho torna-se comparável ou inferior à resolução instrumental.',
    'Quando β_obs ≤ B_inst, o cálculo de Scherrer é fisicamente indeterminado (marcado como nulo e sinalizado com aviso).',
    'O método de Scherrer não separa efeitos de microdeformação da rede (defeitos, discordâncias, tensões residuais), o que pode subestimar D em materiais fortemente deformados; utilize Williamson-Hall quando houver ≥ 3 picos bem ajustados.',
    'Picos duplos de Kα₁/Kα₂ em altos ângulos (quando utilizado λ médio sem monocromador) ou sobreposição severa de reflexões vizinhas podem inflar artificialmente o FWHM ajustado.',
    'O índice de cristalinidade por razão de áreas é uma estimativa dependente do número de iterações SNIP e da janela angular selecionada, não substituindo o refinamento de fase completa (Rietveld com padrão interno).',
  ],
  appliedStandards: [
    {
      code: 'ASTM E915',
      organization: 'ASTM International',
      title:
        'Standard Test Method for Verifying the Alignment of X-Ray Diffraction Instrumentation for Residual Stress Measurement',
      scope:
        'Procedimentos de verificação de alinhamento angular e referência instrumental em difratômetros de raios X.',
      appliedInPlotMat:
        'Referência para validação da escala angular 2θ e consideração do alargamento instrumental B_inst obtido por padrão livre de deformação.',
    },
    {
      code: 'ASTM E1426',
      organization: 'ASTM International',
      title:
        'Standard Test Method for Determining the X-Ray Elastic Constants for Use in the Measurement of Residual Stresses Using X-Ray Diffraction Techniques',
      scope:
        'Diretrizes para análise de deslocamentos e perfis de picos de difração associados à deformação elástica da rede cristalina.',
      appliedInPlotMat:
        'Suporte conceitual à relação entre espaçamento interplanar d_hkl, microdeformação da rede ε e largura de pico.',
    },
    {
      code: 'ISO 22278 / ICDD',
      organization: 'ISO / ICDD',
      title:
        'Boas práticas para difração de pó por raios X — calibração de perfil, espaçamento d e cristalinidade',
      scope:
        'Diretrizes para determinação de posições de pico, larguras integrais/FWHM e comparação de espaçamentos interplanares d_hkl.',
      appliedInPlotMat:
        'Aplicada na conversão padronizada para d_hkl via Lei de Bragg, normalização relativa I/I₀ e ajuste analítico Pseudo-Voigt.',
    },
  ],
  bibliographicReferences: [
    {
      citation:
        'CULLITY, B. D.; STOCK, S. R. Elements of X-Ray Diffraction. 3. ed. Upper Saddle River: Prentice Hall, 2001.',
      note: 'Fundamentos da Lei de Bragg, geometria de difração de pó, fator de estrutura e alargamento de picos.',
    },
    {
      citation:
        'SCHERRER, P. Bestimmung der Größe und der inneren Struktur von Kolloidteilchen mittels Röntgenstrahlen. Nachrichten von der Gesellschaft der Wissenschaften zu Göttingen, Mathematisch-Physikalische Klasse, p. 98–100, 1918.',
      note: 'Formulação original da relação entre largura de reflexão de raios X e tamanho de cristalito.',
    },
    {
      citation:
        'WILLIAMSON, G. K.; HALL, W. H. X-ray line broadening from filed aluminium and wolfram. Acta Metallurgica, v. 1, n. 1, p. 22–31, 1953.',
      note: 'Separação gráfica das contribuições de tamanho de domínio coerente e microdeformação da rede.',
    },
    {
      citation:
        'RYAN, C. G.; CLAYTON, E.; GRIFFIN, W. L.; SIE, S. H.; COUSENS, D. R. SNIP, a statistics-sensitive background treatment for the quantitative analysis of PIXE spectra in geoscience applications. Nuclear Instruments and Methods in Physics Research B, v. 34, n. 3, p. 396–402, 1988.',
      note: 'Introdução da transformação LLS e recorte estatístico iterativo de linha de base.',
    },
    {
      citation:
        'MORHÁČ, M.; KLIMAN, J.; MATOUŠEK, V.; VESELSKÝ, M.; TURZO, I. Background elimination methods for multidimensional coincidence γ-ray spectra. Nuclear Instruments and Methods in Physics Research A, v. 401, n. 1, p. 113–132, 1997.',
      note: 'Algoritmo SNIP com janela decrescente para remoção estável de fundo contínuo sem distorção de picos.',
    },
    {
      citation:
        'RACHINGER, W. A. A Correction for the α₁ α₂ Doublet in the Measurement of Widths of X-ray Diffraction Lines. Journal of Scientific Instruments, v. 25, n. 7, p. 254–255, 1948.',
      note: 'Correção iterativa para remoção da componente Kα₂ em difratômetros sem monocromador.',
    },
  ],
  references: [
    {
      code: 'Lei de Bragg',
      title: 'Determinação de espaçamentos interplanares d_hkl = λ / (2 sin θ)',
    },
    {
      code: 'Scherrer (1918)',
      title: 'Cálculo do tamanho médio de cristalito D = Kλ / (β cos θ)',
    },
    {
      code: 'Williamson & Hall (1953)',
      title: 'Separação linear entre tamanho de cristalito D_WH e microdeformação ε',
    },
    {
      code: 'SNIP (Ryan et al., 1988; Morháč et al., 1997)',
      title: 'Estimativa iterativa de linha de base e separação de halo amorfo com transformação LLS',
    },
    {
      code: 'Rachinger (1948)',
      title: 'Remoção numérica da contribuição Kα₂ em picos de difração',
    },
  ],
};

export const xrdMethodology = XRD_METHODOLOGY;
