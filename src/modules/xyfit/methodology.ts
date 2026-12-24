import type { MethodologyDoc } from '../../core/types/index.ts';

/**
 * Documentação metodológica completa do módulo Ajuste Geral XY & Incerteza — ISO GUM.
 */
export const xyfitMethodology: MethodologyDoc = {
  title: 'Ajuste Geral XY (OLS/WLS) & Incerteza de Medição — ISO GUM',
  summary:
    'Combina ajuste de curvas por mínimos quadrados ordinários e ponderados (WLS, incluindo incerteza efetiva com σ_x), balanço metrológico de incertezas Tipo A e Tipo B segundo o JCGM 100:2008 (ISO GUM) com fórmula de Welch–Satterthwaite, e propagação analítica exata de incertezas por coeficientes de sensibilidade.',
  formulas: [
    {
      name: 'Mínimos Quadrados Ponderados (WLS)',
      expressionText: 'beta = (X^T W X)^{-1} X^T W y,  Cov(beta) = (X^T W X)^{-1}',
      latex:
        '\\hat{\\boldsymbol{\\beta}} = (\\mathbf{X}^T \\mathbf{W} \\mathbf{X})^{-1} \\mathbf{X}^T \\mathbf{W} \\mathbf{y}, \\quad \\mathbf{C}_{\\beta} = (\\mathbf{X}^T \\mathbf{W} \\mathbf{X})^{-1}, \\quad w_i = \\frac{1}{\\sigma_{\\text{eff},i}^2}',
      description:
        'Estimador linear de variância mínima quando os erros em Y são independentes e têm desvios-padrão conhecidos σ_i.',
    },
    {
      name: 'Variância Efetiva com Incerteza em X (Método da Variância Efetiva)',
      expressionText: 'sigma_eff,i^2 = sigma_y,i^2 + (f\'(x_i) * sigma_x,i)^2',
      latex:
        '\\sigma_{\\text{eff},i}^2 = \\sigma_{y,i}^2 + \\left(f\'(x_i)\\,\\sigma_{x,i}\\right)^2',
      description:
        'Projeta a incerteza da variável independente σ_x sobre o eixo Y usando a derivada local f\'(x_i) em um esquema iterativo até convergência.',
    },
    {
      name: 'Qui-Quadrado Reduzido (Qualidade do Ajuste WLS)',
      expressionText: 'chi2_red = (1 / (N - p)) * sum((y_i - y_hat_i)^2 / sigma_eff,i^2)',
      latex:
        '\\chi^2_{\\text{red}} = \\frac{\\chi^2}{\\nu} = \\frac{1}{N - p} \\sum_{i=1}^{N} \\frac{(y_i - \\hat{y}_i)^2}{\\sigma_{\\text{eff},i}^2}',
      description:
        'Valores próximos de 1 indicam boa consistência entre o modelo físico e as incertezas experimentais declaradas; valores > 2,5 sugerem subajuste ou subestimação de σ.',
    },
    {
      name: 'Avaliação de Incerteza Tipo A (Repetibilidade)',
      expressionText: 'u_A = s / sqrt(N),  nu_A = N - 1',
      latex:
        'u_A = \\frac{s}{\\sqrt{N}} = \\sqrt{\\frac{1}{N(N-1)} \\sum_{i=1}^{N} (x_i - \\bar{x})^2}, \\quad \\nu_A = N - 1',
      description:
        'Avaliação estatística da incerteza padrão da média a partir de N leituras repetidas independentes.',
    },
    {
      name: 'Avaliação de Incerteza Tipo B (Distribuições de Probabilidade)',
      expressionText: 'u_B = a / sqrt(3) [retangular] | a / sqrt(6) [triangular] | U / k [normal]',
      latex:
        'u_B = \\begin{cases} a / \\sqrt{3} & \\text{(retangular)} \\\\ a / \\sqrt{6} & \\text{(triangular)} \\\\ U / k & \\text{(normal)} \\end{cases}',
      description:
        'Conversão de semi-amplitudes de resolução, especificações de fabricante ou certificados de calibração em incerteza padrão.',
    },
    {
      name: 'Incerteza Combinada, Welch–Satterthwaite e Incerteza Expandida',
      expressionText: 'u_c = sqrt(sum(u_i^2)),  nu_eff = u_c^4 / sum(u_i^4 / nu_i),  U = t(p, nu_eff) * u_c',
      latex:
        'u_c = \\sqrt{\\sum_i u_i^2}, \\qquad \\nu_{\\text{eff}} = \\frac{u_c^4}{\\sum_{\\nu_i < \\infty} \\frac{u_i^4}{\\nu_i}}, \\qquad U = k\\,u_c = t_{p,\\nu_{\\text{eff}}}\\,u_c',
      description:
        'Combinação em quadratura de fontes não correlacionadas e cálculo dos graus de liberdade efetivos para determinar o fator de abrangência k.',
    },
    {
      name: 'Propagação Analítica de Incertezas (Lei de Propagação do GUM)',
      expressionText: 'u_c(Y) = sqrt(sum((c_i * u_i)^2)),  c_i = dY / dX_i',
      latex:
        'u_c(Y) = \\sqrt{\\sum_{i=1}^{m} \\left(\\frac{\\partial Y}{\\partial X_i}\\,u(X_i)\\right)^2}, \\qquad c_i = \\frac{\\partial Y}{\\partial X_i}',
      description:
        'Para produtos de potências Y = K Π X_i^{p_i}, tem-se c_i = p_i·(Y / X_i); para somas lineares Y = c_0 + Σ a_i X_i, tem-se c_i = a_i.',
    },
  ],
  units: {
    'x, y': 'Unidades livres definidas pelo usuário',
    'sigma_x, sigma_y, sigma_eff': 'Mesma unidade da variável correspondente',
    'chi2_red': 'Adimensional',
    'R^2, R^2_adj': 'Adimensional',
    'u_A, u_B, u_c, U': 'Unidade do mensurando',
    'nu_eff, k': 'Adimensional',
    'c_i': '[Unidade de Y] / [Unidade de X_i]',
  },
  assumptions: [
    'As observações experimentais e fontes de incerteza são estatisticamente independentes (covariância nula entre fontes distintas).',
    'Nos modelos potência (y = A·x^B) e exponencial (y = A·e^{B·x}), a linearização logarítmica propaga pesos via w\'_i = w_i·y_i^2, válida para incertezas relativas pequenas (σ_y / y << 1).',
    'Na propagação analítica (JCGM 100:2008), assume-se linearidade local da função de medição na vizinhança de ±u(X_i).',
    'Os intervalos de abrangência U = k·u_c assumem que a distribuição resultante do mensurando é adequadamente aproximada por uma distribuição t de Student com ν_eff graus de liberdade.',
  ],
  limitations: [
    'Não modela covariâncias/correlações entre variáveis de entrada ou entre pontos experimentais.',
    'Modelos potência exigem x > 0 e y > 0; modelos exponenciais exigem y > 0.',
    'Em regressão WLS, incertezas subestimadas elevam χ²_red acima de 2,5 e tornam os erros não escalados otimistas; recomenda-se inspecionar tanto σ_β quanto σ_β escalado por sqrt(max(χ²_red, 1)).',
    'Em balanços ISO GUM com uma única fonte retangular dominante (> 90% da variância), a distribuição resultante afasta-se da normal e o fator t de Student pode ser conservador.',
  ],
  references: [
    {
      code: 'JCGM 100:2008 (ISO GUM)',
      title: 'Evaluation of measurement data — Guide to the expression of uncertainty in measurement',
      notes: 'Referência internacional primária para avaliação Tipo A/B, Welch–Satterthwaite e propagação de incertezas.',
    },
    {
      code: 'INMETRO / VIM (JCGM 200:2012)',
      title: 'Vocabulário Internacional de Metrologia — Conceitos fundamentais e gerais e termos associados',
      notes: 'Terminologia metrológica oficial em língua portuguesa adotada pelo INMETRO.',
    },
  ],
  appliedStandards: [
    {
      code: 'JCGM 100:2008 (ISO GUM)',
      organization: 'BIPM / JCGM (ISO/IEC Guide 98-3)',
      title: 'Evaluation of measurement data — Guide to the expression of uncertainty in measurement',
      scope: 'Estabelece regras gerais para avaliação e expressão da incerteza de medição (Tipo A, Tipo B, incerteza combinada, Welch–Satterthwaite e incerteza expandida).',
      appliedInPlotMat: 'Implementado integralmente nos modos Balanço ISO GUM e Propagação Analítica, incluindo divisores de distribuição, graus de liberdade efetivos e fator de abrangência t de Student.',
    },
    {
      code: 'INMETRO / VIM (JCGM 200:2012)',
      organization: 'INMETRO / BIPM',
      title: 'Vocabulário Internacional de Metrologia (VIM)',
      scope: 'Padroniza definições de mensurando, incerteza padrão, incerteza padrão combinada, fator de abrangência e incerteza expandida.',
      appliedInPlotMat: 'Adotado na nomenclatura, símbolos e relatórios gerados para a seção Materiais e Métodos.',
    },
  ],
  bibliographicReferences: [
    {
      citation: 'VUOLO, J. H. Fundamentos da Teoria de Erros. 2. ed. São Paulo: Edgard Blücher, 1996.',
      note: 'Fundamentação de mínimos quadrados ponderados, método da variância efetiva (σ_x) e diagnóstico via χ² reduzido.',
    },
    {
      citation: 'TAYLOR, J. R. An Introduction to Error Analysis: The Study of Uncertainties in Physical Measurements. 2nd ed. Sausalito: University Science Books, 1997.',
      note: 'Propagação de incertezas, linearização de curvas e análise de resíduos padronizados.',
    },
    {
      citation: 'BEVINGTON, P. R.; ROBINSON, D. K. Data Reduction and Error Analysis for the Physical Sciences. 3rd ed. New York: McGraw-Hill, 2003.',
      note: 'Formulações matriciais de WLS, matriz de covariância e intervalos de confiança de parâmetros.',
    },
  ],
};

export const XYFIT_METHODOLOGY: MethodologyDoc = xyfitMethodology;
