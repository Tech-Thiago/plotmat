import type { MethodologyDoc } from '../../core/types/index.ts';

/**
 * Documentação científica e normativa completa do módulo de Espectroscopia UV-Vis / Tauc Plot.
 */
export const UVVIS_METHODOLOGY: MethodologyDoc = {
  title: 'Espectroscopia UV-Vis — Absorbância, Kubelka-Munk e Band Gap (Tauc Plot)',
  summary:
    'Conversão rigorosa de espectros UV-Vis (absorbância, transmitância ou refletância difusa) para energia do fóton hν, transformação de Kubelka-Munk F(R), correção opcional de linha de base e suavização Savitzky-Golay, detecção de picos de absorção (λ_max) e determinação do band gap óptico (E_g) pelo método de Tauc com propagação de incerteza.',
  formulas: [
    {
      name: 'Conversão Comprimento de Onda para Energia (CODATA 2018)',
      expressionText: 'h*nu (eV) = 1239.841984 / lambda (nm)',
      latex: 'h\\nu\\,(\\text{eV}) = \\frac{hc}{e\\,\\lambda} = \\frac{1239{,}841984}{\\lambda\\,(\\text{nm})}',
      description:
        'Relação exata entre comprimento de onda e energia do fóton baseada nas constantes fundamentais h, c e e do NIST/CODATA 2018.',
    },
    {
      name: 'Lei de Beer-Lambert e Coeficiente de Absorção',
      expressionText: 'A = -log10(T); alpha = ln(10) * A / d = 2.302585 * A / d',
      latex: 'A = -\\log_{10}(T), \\qquad \\alpha = \\frac{\\ln(10)\\cdot A}{d} \\approx \\frac{2{,}302585\\,A}{d}',
      description:
        'Relação entre transmitância fracionária T, absorbância A e coeficiente de absorção α (cm⁻¹) para caminho óptico ou espessura d (cm).',
    },
    {
      name: 'Função de Kubelka-Munk (Refletância Difusa)',
      expressionText: 'F(R) = (1 - R)^2 / (2 * R)',
      latex: 'F(R) = \\frac{(1 - R)^2}{2R}',
      description:
        'Transformação proporcional ao coeficiente de absorção dividida pelo espalhamento para pós e amostras sólidas medidas por refletância difusa R ∈ (0, 1].',
    },
    {
      name: 'Equação de Tauc e Regimes de Transição',
      expressionText: '(alpha * h*nu)^(1/gamma) = B * (h*nu - E_g)',
      latex: '(\\alpha\\,h\\nu)^{1/\\gamma} = B\\,(h\\nu - E_g), \\quad \\gamma \\in \\left\\{\\tfrac{1}{2}\\;(\\text{dir. perm.}),\\; 2\\;(\\text{ind. perm.}),\\; \\tfrac{3}{2}\\;(\\text{dir. pro.}),\\; 3\\;(\\text{ind. pro.})\\right\\}',
      description:
        'Ajuste linear na borda de absorção com extrapolação da reta y = m(hν) + b até y = 0, fornecendo E_g = −b / m.',
    },
    {
      name: 'Correção de Linha de Base no Gráfico de Tauc (Makuła et al., 2018)',
      expressionText: 'E_g = (b_2 - b_1) / (m_1 - m_2); y_int = m_1 * E_g + b_1',
      latex: 'y_{\\text{borda}}(h\\nu) = m_1\\,h\\nu + b_1, \\quad y_{\\text{base}}(h\\nu) = m_2\\,h\\nu + b_2 \\implies E_g = \\frac{b_2 - b_1}{m_1 - m_2}',
      description:
        'Para semicondutores modificados, dopados ou com absorção sub-band-gap, o band gap é obtido pela interseção entre o ajuste linear da borda de absorção (m₁, b₁) e o ajuste linear da linha de base abaixo da borda (m₂, b₂), evitando subestimação artificial de E_g.',
    },
    {
      name: 'Propagação de Incerteza do Band Gap (E_g)',
      expressionText: 'sigma_Eg = (s_r / |m|) * sqrt(1/n + (E_g - mean_x)^2 / S_xx)',
      latex: '\\sigma_{E_g} = \\frac{s_r}{|m|}\\sqrt{\\frac{1}{n} + \\frac{(E_g - \\bar{x})^2}{S_{xx}}}',
      description:
        'Incerteza padrão combinada de E_g = −b/m considerando a covariância entre inclinação m e intercepto b da regressão linear OLS.',
    },
    {
      name: 'Estimativa Robusta de Ruído (MAD das Segundas Diferenças)',
      expressionText: 'sigma_hat = median(|Delta^2 y - median(Delta^2 y)|) / (0.6745 * sqrt(6))',
      latex: '\\hat{\\sigma} = \\frac{\\operatorname{mediana}\\!\\left(\\left|\\Delta^2 y - \\operatorname{mediana}(\\Delta^2 y)\\right|\\right)}{0{,}6745\\,\\sqrt{6}}, \\qquad \\Delta^2 y_i = y_{i+1} - 2y_i + y_{i-1}',
      description:
        'Estimador robusto de ruído de alta frequência utilizado no limiar automático de proeminência de picos.',
    },
  ],
  units: {
    lambda: 'nm',
    hv: 'eV',
    A: 'u.a.',
    T: '%',
    R: '%',
    F_R: 'u.a.',
    d: 'cm',
    alpha: 'cm⁻¹',
    E_g: 'eV',
  },
  assumptions: [
    'Comportamento linear na borda de absorção fundamental conforme o modelo parabólico de bandas de Tauc–Davis–Mott.',
    'O valor de E_g = −b/m obtido pela extrapolação linear é invariante a fatores multiplicativos constantes (como a espessura d quando A é usado diretamente).',
    'Para refletância difusa, assume-se coeficiente de espalhamento aproximadamente constante na região da borda de absorção (hipótese de Kubelka-Munk).',
    'Séries exportadas em ordem decrescente de λ (ex.: 800 → 200 nm) são ordenadas em ordem crescente de λ e deduplicadas por média antes dos cálculos.',
    'Estatística descritiva de lotes calculada com desvio-padrão amostral (n − 1) e coeficiente de variação CV%.',
    'Detecção automática de picos utiliza limiar mínimo de proeminência igual a max(3,2·σ̂, 1,5% da amplitude do sinal, 10⁻⁴), onde σ̂ é estimado pela MAD das segundas diferenças; os candidatos reais são localizados sobre versão levemente suavizada (Savitzky-Golay 7 pts) com posição e intensidade refinadas no sinal principal.',
  ],
  limitations: [
    'O método de Tauc aplica-se exclusivamente à região linear da borda de absorção fundamental; incluir a cauda exponencial de Urbach (baixas energias) ou o platô de saturação do detector (altas energias) distorce E_g.',
    'Em semicondutores dopados, heterojunções ou amostras com absorção sub-band-gap relevante, a escolha inadequada da linha de base pode gerar subestimação artificial de E_g (Makuła et al., 2018).',
    'Valores não positivos de transmitância (T ≤ 0) ou refletância (R ≤ 0) por ruído instrumental sofrem clamp seguro em 10⁻⁶ para evitar singularidades logarítmicas.',
    'Janelas largas no filtro polinomial de Savitzky-Golay podem alargar e atenuar picos estreitos de absorção (λ_max) e suavizar excessivamente bordas abruptas.',
  ],
  appliedStandards: [
    {
      code: 'ASTM E275',
      organization: 'ASTM International',
      title:
        'Standard Practice for Describing and Measuring Performance of Ultraviolet and Visible Spectrophotometers',
      scope:
        'Prática padronizada para descrição, avaliação de desempenho fotométrico, resolução espectral e exatidão de comprimento de onda em espectrofotômetros UV-Vis.',
      appliedInPlotMat:
        'Referência para validação de escala espectral (nm), tratamento de ruído fotométrico, linha de base e reporte de picos de absorção λ_max.',
    },
    {
      code: 'ASTM E169',
      organization: 'ASTM International',
      title:
        'Standard Practices for General Techniques of Ultraviolet-Visible Quantitative Analysis',
      scope:
        'Práticas gerais para análise quantitativa UV-Vis baseada na Lei de Beer-Lambert, seleção de janela espectral e correção de linha de base.',
      appliedInPlotMat:
        'Aplicada na conversão entre transmitância e absorbância (A = −log₁₀ T), correções opcionais de linha de base e recorte de janela espectral.',
    },
    {
      code: 'ASTM E925',
      organization: 'ASTM International',
      title:
        'Standard Practice for Monitoring the Calibration of Ultraviolet-Visible Spectrophotometers whose Spectral Bandwidth does not Exceed 2 nm',
      scope:
        'Monitoramento de calibração de comprimento de onda e absorbância em equipamentos UV-Vis de alta resolução (largura de banda ≤ 2 nm).',
      appliedInPlotMat:
        'Referência complementar para rastreabilidade da posição dos picos (λ_max) e estabilidade da resposta fotométrica.',
    },
    {
      code: 'CODATA 2018 (NIST)',
      organization: 'NIST / CODATA',
      title: 'CODATA Recommended Values of the Fundamental Physical Constants: 2018',
      scope:
        'Valores recomendados internacionalmente no SI revisado para a constante de Planck h, velocidade da luz c e carga elementar e.',
      appliedInPlotMat:
        'Aplicada na constante exata hc/e = 1239,841984 eV·nm usada para converter comprimento de onda λ (nm) em energia do fóton hν (eV).',
    },
  ],
  bibliographicReferences: [
    {
      citation:
        'TAUC, J.; GRIGOROVICI, R.; VANCU, A. Optical Properties and Electronic Structure of Amorphous Germanium. Physica Status Solidi (b), v. 15, n. 2, p. 627–637, 1966.',
      note: 'Formulação clássica do gráfico de Tauc para determinação do band gap óptico E_g.',
    },
    {
      citation:
        'KUBELKA, P.; MUNK, F. Ein Beitrag zur Optik der Farbanstriche. Zeitschrift für Technische Physik, v. 12, p. 593–601, 1931.',
      note: 'Função de remissão F(R) = (1 − R)² / (2R) para espectroscopia de refletância difusa.',
    },
    {
      citation:
        'MAKUŁA, P.; PACIA, M.; MACYK, W. How To Correctly Determine the Band Gap Energy of Modified Semiconductor Photocatalysts Based on UV–Vis Spectra. The Journal of Physical Chemistry Letters, v. 9, n. 23, p. 6814–6817, 2018.',
      note: 'Boas práticas de correção de linha de base e ajuste de Tauc em semicondutores reais e modificados.',
    },
  ],
  references: [
    {
      code: 'ASTM E275',
      title:
        'Standard Practice for Describing and Measuring Performance of Ultraviolet and Visible Spectrophotometers',
    },
    {
      code: 'ASTM E169',
      title:
        'Standard Practices for General Techniques of Ultraviolet-Visible Quantitative Analysis',
    },
    {
      code: 'ASTM E925',
      title:
        'Standard Practice for Monitoring the Calibration of Ultraviolet-Visible Spectrophotometers (SBW ≤ 2 nm)',
    },
    {
      code: 'CODATA 2018',
      title: 'NIST Fundamental Physical Constants (hc/e = 1239.841984 eV·nm)',
    },
  ],
};

export const uvvisMethodology = UVVIS_METHODOLOGY;
