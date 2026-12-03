import type { MethodologyDoc } from '../../core/types/index.ts';

/**
 * Documentação científica e normativa completa do módulo de Espectroscopia
 * no Infravermelho por Transformada de Fourier (FTIR).
 */
export const FTIR_METHODOLOGY: MethodologyDoc = {
  title:
    'Espectroscopia no Infravermelho por Transformada de Fourier (FTIR) — Beer-Lambert, Correção ATR, Rubberband/SNIP e Deconvolução de Bandas',
  summary:
    'Processamento quantitativo de espectros vibracionais FTIR (número de onda ν̃ em cm⁻¹ vs. %T ou Absorbância): sanitização e ordenação espectral, detecção automática de escala (%T, fração T ou A), conversão rigorosa para espaço de Absorbância, máscara opcional do dubleto de CO₂ atmosférico (2280–2400 cm⁻¹), correção ATR de 1ª ordem por profundidade de penetração, suavização opcional Savitzky-Golay, remoção de linha de base por Rubberband (envoltória convexa inferior), SNIP (LLS) ou linear, deconvolução local multi-bandas (Pseudo-Voigt / Gaussiano / Lorentziano), razão de bandas (ex.: Índice de Carbonila) e sugestão preliminar de atribuições vibracionais.',
  formulas: [
    {
      name: 'Lei de Beer-Lambert e Conversão %T ↔ A',
      expressionText:
        'A = epsilon * b * c = -log10(max(T, 1e-4));   %T = 100 * 10^(-A)',
      latex:
        'A(\\tilde{\\nu}) = \\varepsilon(\\tilde{\\nu})\\,b\\,c = -\\log_{10}\\!\\left(\\max\\left(T,\\;10^{-4}\\right)\\right), \\qquad \\%T = 100\\cdot 10^{-A}',
      description:
        'Todo o pré-processamento, subtração de linha de base e ajuste de perfis é executado em espaço de Absorbância (A), no qual as contribuições de absorção e linha de base são aditivas. Valores de transmitância ≤ 0 são limitados a 10⁻⁴ (A = 4,0) para evitar singularidade.',
    },
    {
      name: 'Correção ATR de 1ª Ordem (Profundidade de Penetração)',
      expressionText: 'A_corr(nu) = A(nu) * (nu / nu_ref)',
      latex:
        'A_{\\text{corr}}(\\tilde{\\nu}) = A(\\tilde{\\nu})\\cdot\\frac{\\tilde{\\nu}}{\\tilde{\\nu}_{\\text{ref}}}',
      description:
        'Como a profundidade de penetração d_p da onda evanescente em ATR é inversamente proporcional ao número de onda ν̃, bandas em alto ν̃ (ex.: O–H, C–H) ficam atenuadas em relação ao modo de transmissão; a multiplicação por ν̃ / ν̃_ref (padrão ν̃_ref = 1000 cm⁻¹) restaura as intensidades relativas de 1ª ordem.',
    },
    {
      name: 'Linha de Base Rubberband (Envoltória Convexa Inferior)',
      expressionText:
        'Lower Convex Hull via monotone chain de Andrew sobre (nu, A) + interpolação linear',
      latex:
        'B_{\\text{RB}}(\\tilde{\\nu}) = \\operatorname{interp}\\!\\left(\\operatorname{LowerHull}\\{(\\tilde{\\nu}_i, A_i)\\}\\right)',
      description:
        'Envoltória convexa inferior determinística em espaço de Absorbância: remove inclinação de espalhamento e deriva instrumental sem distorcer bandas largas de O–H ou N–H.',
    },
    {
      name: 'Linha de Base SNIP com Transformação LLS',
      expressionText:
        'v = ln(ln(sqrt(A_pos + 1) + 1) + 1);  v_next[i] = min(v[i], 0.5 * (v[i - p] + v[i + p]))',
      latex:
        'v_i = \\ln\\!\\left(\\ln\\!\\left(\\sqrt{A_i^+ + 1} + 1\\right) + 1\\right), \\qquad v_i^{(k+1)} = \\min\\!\\left(v_i^{(k)},\\; \\frac{v_{i-p}^{(k)} + v_{i+p}^{(k)}}{2}\\right)',
      description:
        'Recorte iterativo não linear com janela decrescente p escalada em cm⁻¹ para isolamento de fundos curvos.',
    },
    {
      name: 'Deconvolução Local com Perfil Pseudo-Voigt',
      expressionText:
        'A(nu) = b0 + sum_k A_k * [eta_k * L(nu) + (1 - eta_k) * G(nu)],  u = 2*(nu - nu0_k)/FWHM_k',
      latex:
        'A(\\tilde{\\nu}) = b_0 + \\sum_{k} A_k\\left[\\eta_k\\,\\frac{1}{1 + u_k^2} + (1 - \\eta_k)\\exp\\left(-\\ln(2)\\,u_k^2\\right)\\right], \\quad u_k = \\frac{2(\\tilde{\\nu} - \\tilde{\\nu}_{0,k})}{\\text{FWHM}_k}',
      description:
        'Ajuste simultâneo por Levenberg-Marquardt em clusters de bandas vizinhas para extrair posição refinada ν̃₀, absorbância líquida, FWHM e área integrada.',
    },
    {
      name: 'Razão de Bandas (ex.: Índice de Carbonila)',
      expressionText:
        'R_band = Metric(A_corr, [nu_A_min, nu_A_max]) / Metric(A_corr, [nu_B_min, nu_B_max])',
      latex:
        'R_{\\text{banda}} = \\frac{\\mathcal{M}_{\\Delta\\tilde{\\nu}_A}(A_{\\text{corr}})}{\\mathcal{M}_{\\Delta\\tilde{\\nu}_B}(A_{\\text{corr}})}',
      description:
        'Razão adimensional por área integrada (regra dos trapézios) ou altura máxima entre uma banda analítica (ex.: C=O em 1700–1760 cm⁻¹) e uma banda interna de referência (ex.: CH₂ em 1440–1485 cm⁻¹).',
    },
  ],
  units: {
    'ν̃': 'cm⁻¹',
    A: 'u.a. (absorbância)',
    '%T': '%',
    FWHM: 'cm⁻¹',
    Área: 'A·cm⁻¹',
    R_banda: 'adimensional',
  },
  assumptions: [
    'Validade da Lei de Beer-Lambert no regime linear de absorbância (bandas não saturadas; recomenda-se A < 1,5–2,0 para quantificação rigorosa).',
    'Na correção ATR de 1ª ordem, assume-se ângulo de incidência fixo e variação desprezível do índice de refração efetivo da amostra com o número de onda fora de regiões de dispersão anômala intensa.',
    'A linha de base Rubberband assume que todas as bandas reais de absorção apontam no sentido positivo da absorbância acima do fundo contínuo.',
    'As atribuições de grupos funcionais geradas por tabela são sugestões preliminares baseadas em faixas características e largura de banda (estreita, média ou larga).',
  ],
  limitations: [
    'As atribuições de grupos funcionais são sugestões preliminares e não substituem a interpretação química completa, bibliotecas espectrais de referência ou técnicas complementares (RMN, DRX, XPS, EDS).',
    'Bandas muito intensas com transmitância próxima de zero (%T ≤ 0,01%) sofrem saturação óptica e achatamento do topo, distorcendo FWHM e área integrada.',
    'Em amostras fortemente espalhadoras (pastilhas de KBr opacas ou pós grossos), o efeito Christiansen pode gerar assimetrias dispersivas que reduzem o R² do ajuste simétrico.',
    'A máscara de CO₂ interpola linearmente o trecho 2280–2400 cm⁻¹, podendo ocultar bandas genuínas de nitrilas/isocianatos/alcinos se ocorrerem exatamente nessa janela.',
  ],
  appliedStandards: [
    {
      code: 'ASTM E1252',
      organization: 'ASTM International',
      title:
        'Standard Practice for General Techniques for Obtaining Infrared Spectra for Qualitative Analysis',
      scope:
        'Boas práticas para aquisição, preparação de amostras e interpretação qualitativa de espectros no infravermelho.',
      appliedInPlotMat:
        'Diretrizes para apresentação espectral em cm⁻¹, conversão %T ↔ A e curadoria das faixas características de grupos funcionais.',
    },
    {
      code: 'ASTM E168',
      organization: 'ASTM International',
      title:
        'Standard Practices for General Techniques of Infrared Quantitative Analysis',
      scope:
        'Procedimentos para análise quantitativa no infravermelho via Lei de Beer-Lambert, linha de base e razão de bandas.',
      appliedInPlotMat:
        'Fundamentação do processamento obrigatório em espaço de Absorbância, correção de linha de base e cálculo de razão de bandas por altura ou área integrada.',
    },
    {
      code: 'ASTM E573',
      organization: 'ASTM International',
      title:
        'Standard Practices for Internal Reflection Spectroscopy',
      scope:
        'Princípios e correções de profundidade de penetração em espectroscopia por reflexão total atenuada (ATR-FTIR).',
      appliedInPlotMat:
        'Base física da correção ATR de 1ª ordem proporcional a ν̃ / ν̃_ref.',
    },
  ],
  bibliographicReferences: [
    {
      citation:
        'SILVERSTEIN, R. M.; WEBSTER, F. X.; KIEMLE, D. J.; BRYCE, D. L. Spectrometric Identification of Organic Compounds. 8. ed. Hoboken: Wiley, 2014.',
      note: 'Faixas características de absorção no infravermelho de compostos orgânicos e interpretação de largura/intensidade de bandas.',
    },
    {
      citation:
        'SOCRATES, G. Infrared and Raman Characteristic Group Frequencies: Tables and Charts. 3. ed. Chichester: Wiley, 2001.',
      note: 'Tabelas de frequências características para polímeros, compostos orgânicos e íons/óxidos inorgânicos.',
    },
    {
      citation:
        'STUART, B. H. Infrared Spectroscopy: Fundamentals and Applications. Chichester: Wiley, 2004.',
      note: 'Fundamentos de FTIR, técnica ATR, pré-processamento espectral e aplicações em polímeros e materiais inorgânicos.',
    },
    {
      citation:
        'ANDREW, A. M. Another efficient algorithm for convex hulls in two dimensions. Information Processing Letters, v. 9, n. 5, p. 216–219, 1979.',
      note: 'Algoritmo monotone chain utilizado no cálculo determinístico da linha de base Rubberband.',
    },
    {
      citation:
        'RYAN, C. G. et al.; MORHÁČ, M. et al. SNIP background estimation with LLS transformation. Nucl. Instrum. Methods Phys. Res. B/A, 1988/1997.',
      note: 'Algoritmo SNIP com transformação LLS opcional para remoção de linha de base curva.',
    },
  ],
  references: [
    {
      code: 'ASTM E1252',
      title: 'Técnicas gerais de espectroscopia no infravermelho para análise qualitativa',
    },
    {
      code: 'ASTM E168',
      title: 'Técnicas gerais de análise quantitativa no infravermelho (Beer-Lambert)',
    },
    {
      code: 'ASTM E573',
      title: 'Espectroscopia de reflexão interna (ATR) e correção por profundidade de penetração',
    },
    {
      code: 'Silverstein / Socrates / Stuart',
      title: 'Tabelas de frequências características orgânicas, poliméricas e inorgânicas',
    },
  ],
};

export const ftirMethodology = FTIR_METHODOLOGY;
