import type { MethodologyDoc } from '../../core/types/index.ts';

/**
 * Documentação científica e metodológica do módulo de Espectroscopia Raman.
 */
export const RAMAN_METHODOLOGY: MethodologyDoc = {
  title:
    'Espectroscopia Raman — Remoção de Fluorescência (AsLS / Polinomial), Detecção de Picos, FWHM, Razão I_D/I_G e L_a (Cançado)',
  summary:
    'Processamento quantitativo de espectros de espalhamento inelástico Raman (deslocamento Raman Δν̃ em cm⁻¹ vs. intensidade em u.a. ou contagens): sanitização e ordenação crescente em cm⁻¹, suavização opcional via filtro de Savitzky-Golay, remoção do fundo contínuo de fluorescência por linha de base linear (extremos), polinomial por pontos âncora iterativos ou Mínimos Quadrados Assimétricos (AsLS — Eilers & Boelens), truncamento opcional de resíduos negativos em zero, normalização opcional por intensidade máxima ou área total (regra dos trapézios), detecção automática de máximos locais com refinamento parabólico, proeminência limitada a 100%, largura à meia altura (FWHM), área aproximada, cálculo de razão entre dois picos selecionados (intensidade I₁/I₂ e área A₁/A₂), estimativa do tamanho de cristalito no plano L_a pela equação de Cançado (2006) e sugestão preliminar de atribuições vibracionais.',
  formulas: [
    {
      name: 'Deslocamento Raman (Raman Shift)',
      expressionText: 'Delta_nu = (1 / lambda_0 - 1 / lambda_s) * 1e7  [cm^-1]',
      latex:
        '\\Delta\\tilde{\\nu} = \\left(\\frac{1}{\\lambda_0} - \\frac{1}{\\lambda_s}\\right) \\times 10^{7} \\quad [\\text{cm}^{-1}]',
      description:
        'Diferença em número de onda entre o laser de excitação λ₀ (nm) e a radiação espalhada inelasticamente λ_s (nm). O deslocamento Stokes é independente do comprimento de onda do laser para modos não ressonantes.',
    },
    {
      name: 'Despiking de Raios Cósmicos (Whitaker & Hayes, 2018)',
      expressionText:
        'Delta_y[i] = y[i+1] - y[i];  Z[i] = 0.6745 * (Delta_y[i] - median(Delta_y)) / MAD(Delta_y)',
      latex:
        'Z_i = \\frac{0{,}6745\\,\\left(\\Delta y_i - \\operatorname{mediana}(\\Delta y)\\right)}{\\operatorname{MAD}(\\Delta y)}, \\qquad |Z_i| > Z_{\\text{lim}}',
      description:
        'Detecta spikes impulsivos estreitos (1 a 3 pontos consecutivos) na 1ª diferença antes da suavização e da remoção de linha de base, substituindo-os por interpolação linear entre vizinhos limpos sem deformar picos Raman reais estreitos (como Si em 520,5 cm⁻¹).',
    },
    {
      name: 'Linha de Base AsLS (Asymmetric Least Squares — Eilers & Boelens)',
      expressionText:
        'min_z sum_i w_i (y_i - z_i)^2 + lambda * sum_i (Delta^2 z_i)^2;  (W + lambda D^T D) z = W y',
      latex:
        '\\min_{\\mathbf{z}} \\sum_{i} w_i (y_i - z_i)^2 + \\lambda \\sum_{i} (\\Delta^2 z_i)^2, \\qquad w_i = \\begin{cases} p, & y_i > z_i \\\\ 1 - p, & y_i \\le z_i \\end{cases}',
      description:
        'Penaliza a curvatura (2ª diferença Δ²z) controlada por λ (tipicamente 10⁴–10⁷) enquanto atribui peso pequeno p (0,001–0,05) aos pontos acima da linha de base (picos) e peso 1 − p aos pontos abaixo, isolando fundos curvos de fluorescência via fatoração de Cholesky pentadiagonal O(n).',
    },
    {
      name: 'Correção de Linha de Base Polinomial por Pontos Âncora',
      expressionText:
        'I_corr(nu) = max(0, I_suav(nu) - P_m(nu)),  P_m(nu) = sum_{k=0}^{m} c_k * u^k',
      latex:
        'I_{\\text{corr}}(\\Delta\\tilde{\\nu}) = \\max\\!\\left(0,\\; I_{\\text{suav}}(\\Delta\\tilde{\\nu}) - \\sum_{k=0}^{m} c_k\\,u^{k}\\right)',
      description:
        'Remove o fundo largo de fotoluminescência ajustando um polinômio de grau m (2 ≤ m ≤ 6) por mínimos quadrados sobre pontos âncora da envoltória inferior com refinamento iterativo.',
    },
    {
      name: 'Normalização por Máximo ou Área Total',
      expressionText:
        'I_max(nu) = I_corr(nu) / max(I_corr);   I_area(nu) = I_corr(nu) / integral(I_corr dnu)',
      latex:
        'I_{\\text{norm,máx}} = \\frac{I_{\\text{corr}}}{\\max(I_{\\text{corr}})}, \\qquad I_{\\text{norm,área}} = \\frac{I_{\\text{corr}}}{\\int I_{\\text{corr}}(\\Delta\\tilde{\\nu})\\,\\mathrm{d}(\\Delta\\tilde{\\nu})}',
      description:
        'Permite comparar espectros adquiridos com diferentes potências de laser, tempos de integração ou eficiências de coleta. A área total é calculada numericamente pela regra dos trapézios.',
    },
    {
      name: 'Largura à Meia Altura (FWHM)',
      expressionText: 'FWHM = nu_dir(I_max/2) - nu_esq(I_max/2)',
      latex:
        '\\text{FWHM} = \\Delta\\tilde{\\nu}_{\\text{dir}}\\left(\\frac{I_{\\text{pico}}}{2}\\right) - \\Delta\\tilde{\\nu}_{\\text{esq}}\\left(\\frac{I_{\\text{pico}}}{2}\\right)',
      description:
        'Largura espectral à metade da intensidade líquida do pico obtida por interpolação linear nos flancos esquerdo e direito. Picos estreitos indicam maior cristalinidade/ordem estrutural.',
    },
    {
      name: 'Razão I_D / I_G e Tamanho de Cristalito L_a (Cançado, 2006)',
      expressionText:
        'R_I = I_1 / I_2;   R_A = A_1 / A_2;   L_a = (2.4e-10) * (lambda_nm^4) * (I_D / I_G)^(-1)  [nm]',
      latex:
        'L_a\\,[\\text{nm}] = (2{,}4 \\times 10^{-10})\\,\\lambda_{\\text{laser}}^{4}\\,\\left(\\frac{I_D}{I_G}\\right)^{-1}',
      description:
        'Em materiais carbonosos grafíticos (regime nanocristalino, L_a > 2 nm), a relação empírica de Cançado et al. (2006) estima o tamanho médio do cristalito no plano basal L_a (nm) a partir do comprimento de onda do laser λ_laser (nm) e da razão I_D/I_G.',
    },
  ],
  units: {
    'Δν̃': 'cm⁻¹',
    I: 'u.a. ou contagens',
    FWHM: 'cm⁻¹',
    Área: 'u.a.·cm⁻¹',
    'I₁/I₂': 'adimensional',
    'A₁/A₂': 'adimensional',
    'λ_laser': 'nm',
    'L_a': 'nm',
  },
  assumptions: [
    'Os picos Raman correspondem a máximos locais positivos apontando para cima após eventual remoção do fundo contínuo de fluorescência.',
    'O fundo de fluorescência varia suavemente ao longo do espectro em comparação à largura dos picos vibracionais, permitindo sua modelagem por AsLS ou polinômio de baixo grau.',
    'A equação de Cançado (2006) assume regime grafítico nanocristalino (estágio 1 da trajetória de amorfização de Ferrari-Robertson, tipicamente L_a ≥ 2 nm).',
    'As atribuições vibracionais são sugestões preliminares baseadas em faixas características da literatura para materiais comuns.',
  ],
  limitations: [
    'Picos fortemente sobrepostos (ex.: bandas D e G em carbono amorfo ou D e D\') podem ter FWHM e área aproximados afetados pela superposição sem deconvolução multi-pico dedicada.',
    'Em carbonos altamente amorfos (L_a < 2 nm), I_D/I_G torna-se proporcional a L_a² (regime de Ferrari-Robertson), onde a equação inversa de Cançado deixa de se aplicar.',
    'Em AsLS, valores muito baixos de λ (ex.: < 10³) podem seguir a base de picos muito largos; recomenda-se λ entre 10⁴ e 10⁷ e p entre 0,001 e 0,05.',
    'As atribuições automáticas não substituem análise cristalográfica, espectros de referência calibrados ou técnicas complementares (DRX, FTIR, XPS).',
  ],
  appliedStandards: [
    {
      code: 'ASTM E1840',
      organization: 'ASTM International',
      title:
        'Standard Guide for Raman Shift Standards for Spectrometer Calibration',
      scope:
        'Padrões de referência e boas práticas para calibração do eixo de deslocamento Raman (cm⁻¹) em espectrômetros.',
      appliedInPlotMat:
        'Base para a convenção do eixo de deslocamento Raman crescente em cm⁻¹ e referência de bandas padrão (como Si cristalino em 520,7 cm⁻¹).',
    },
    {
      code: 'ASTM E2529',
      organization: 'ASTM International',
      title:
        'Standard Guide for Testing the Resolution of a Raman Spectrometer',
      scope:
        'Avaliação de resolução espectral de sistemas Raman por meio da largura à meia altura (FWHM) de bandas de referência.',
      appliedInPlotMat:
        'Fundamenta a determinação quantitativa da FWHM dos picos detectados em cm⁻¹.',
    },
  ],
  bibliographicReferences: [
    {
      citation:
        'WHITAKER, D. A.; HAYES, K. A simple algorithm for despiking Raman spectra. Chemometrics and Intelligent Laboratory Systems, v. 179, p. 82–84, 2018.',
      note: 'Algoritmo baseado no Z-score modificado da primeira diferença (mediana/MAD) para remoção de raios cósmicos em espectros Raman.',
    },
    {
      citation:
        'EILERS, P. H. C.; BOELENS, H. F. M. Baseline Correction with Asymmetric Least Squares Smoothing. Leiden University Medical Centre Report, 2005.',
      note: 'Formulação matemática do algoritmo AsLS para estimação suave e assimétrica de linha de base em espectros com fluorescência.',
    },
    {
      citation:
        'CANÇADO, L. G. et al. General equation for the determination of the crystallite size La of nanographite by Raman spectroscopy. Applied Physics Letters, v. 88, n. 16, 163106, 2006.',
      note: 'Equação empírica dependente do comprimento de onda do laser para cálculo de L_a (nm) a partir da razão I_D/I_G.',
    },
    {
      citation:
        'FERRARI, A. C.; ROBERTSON, J. Interpretation of Raman spectra of disordered and amorphous carbon. Physical Review B, v. 61, n. 20, p. 14095–14107, 2000.',
      note: 'Fundamentação da interpretação das bandas D, G e razão I_D/I_G em materiais carbonosos.',
    },
    {
      citation:
        'FERRARI, A. C. et al. Raman spectrum of graphene and graphene layers. Physical Review Letters, v. 97, n. 18, 187401, 2006.',
      note: 'Caracterização das bandas G e 2D e razão I_2D/I_G em grafeno de uma e múltiplas camadas.',
    },
    {
      citation:
        'FERRARO, J. R.; NAKAMOTO, K.; BROWN, C. W. Introductory Raman Spectroscopy. 2. ed. San Diego: Academic Press, 2003.',
      note: 'Princípios físicos do espalhamento Raman, instrumentação e remoção de fluorescência.',
    },
    {
      citation:
        'SOCRATES, G. Infrared and Raman Characteristic Group Frequencies: Tables and Charts. 3. ed. Chichester: Wiley, 2001.',
      note: 'Referência de frequências vibracionais Raman para polímeros e materiais inorgânicos.',
    },
  ],
  references: [
    {
      code: 'ASTM E1840',
      title: 'Padrões de deslocamento Raman para calibração de espectrômetros',
    },
    {
      code: 'ASTM E2529',
      title: 'Avaliação da resolução espectral Raman via FWHM',
    },
    {
      code: 'Whitaker & Hayes (2018)',
      title: 'Remoção de raios cósmicos (despiking) por Z-score modificado da 1ª diferença',
    },
    {
      code: 'Eilers & Boelens (2005)',
      title: 'Correção de linha de base por Mínimos Quadrados Assimétricos (AsLS)',
    },
    {
      code: 'Cançado et al. (2006)',
      title: 'Equação geral para tamanho de cristalito L_a em função do laser e I_D/I_G',
    },
  ],
};

export const ramanMethodology = RAMAN_METHODOLOGY;
