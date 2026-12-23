import type { MethodologyDoc } from '../../core/types/index.ts';

/**
 * Documentação científica e metodológica do módulo de Ressonância Paramagnética Eletrônica (CW-EPR / RPE).
 */
export const EPR_METHODOLOGY: MethodologyDoc = {
  title:
    'Ressonância Paramagnética Eletrônica (CW-EPR / RPE) — Fator g, Linha de Base em 2 Estágios, Dupla Integração, Acoplamento Hiperfino e Forma de Linha',
  summary:
    'Processamento quantitativo completo de espectros de Ressonância Paramagnética Eletrônica em onda contínua (CW-EPR): conversão de campo magnético para SI (mT) e eixo de fator g via constantes CODATA 2018, suavização Savitzky–Golay opcional, correção de linha de base em dois estágios (1ª derivada e curva de absorção conforme Eaton et al., 2010), detecção automática de linhas de ressonância (B₀, g, ΔB_pp, I_pp e razão de assimetria Dysoniana A/B), análise de multipletos hiperfinos (N = 2I + 1, A em mT, G e MHz), integração simples (absorção χ\'\'(B)) e dupla integração (DI e DI_norm) para quantificação relativa de spins, e ajuste não linear de forma de linha (Lorentziana vs. Gaussiana por Levenberg–Marquardt).',
  formulas: [
    {
      name: 'Condição de Ressonância de Zeeman e Fator g (CODATA 2018)',
      expressionText:
        'h * nu = g * mu_B * B_0;   g = 71.447735058 * (nu [GHz] / B_0 [mT])',
      latex:
        'h\\nu = g\\,\\mu_B\\,B_0 \\quad\\Longrightarrow\\quad g = 71{,}447735058\\,\\frac{\\nu\\,[\\text{GHz}]}{B_0\\,[\\text{mT}]}',
      description:
        'Relaciona a frequência de micro-ondas ν (GHz) ao campo magnético de ressonância B₀ (mT) utilizando h = 6,62607015 × 10⁻³⁴ J·s e μ_B = 9,2740100783 × 10⁻²⁴ J/T (g_e = 2,002319304 para o elétron livre).',
    },
    {
      name: 'Largura de Linha Pico-a-Pico e Assimetria Dysoniana',
      expressionText:
        'Delta_B_pp = B_min - B_max;   I_pp = y(B_max) - y(B_min);   A/B = |y(B_max) / y(B_min)|',
      latex:
        '\\Delta B_{pp} = B_{\\min} - B_{\\max}, \\qquad I_{pp} = y(B_{\\max}) - y(B_{\\min}), \\qquad \\frac{A}{B} = \\left|\\frac{y(B_{\\max})}{y(B_{\\min})}\\right|',
      description:
        'Em espectros CW-EPR na 1ª derivada (dχ\'\'/dB), ΔB_pp mede a separação entre o máximo positivo e o mínimo negativo. Valores de A/B > 1,3 indicam assimetria Dysoniana típica de materiais condutores (efeito pelicular) ou erro de fase.',
    },
    {
      name: 'Acoplamento Hiperfino e Spin Nuclear Aparente',
      expressionText:
        'N = 2I + 1  =>  I = (N - 1) / 2;   A [MHz] = 13.996244936 * g * A [mT]',
      latex:
        'N = 2I + 1, \\qquad A\\,[\\text{MHz}] = 13{,}996244936\\,g\\,A\\,[\\text{mT}]',
      description:
        'A interação entre o elétron desemparelhado e um núcleo de spin I desdobra a ressonância em N = 2I + 1 linhas igualmente espaçadas por A (em mT, G = 10·mT ou MHz).',
    },
    {
      name: 'Integração Simples (Absorção) e Dupla Integração (DI)',
      expressionText:
        'chi"(B) = int (d chi"/dB)_corr dB - base_abs(B);   DI = int chi"_corr(B) dB',
      latex:
        '\\chi\'\'(B) = \\int_{B_i}^{B} \\left(\\frac{\\mathrm{d}\\chi\'\'}{\\mathrm{d}B}\\right)_{\\text{corr}} \\mathrm{d}B\' - b_{\\text{abs}}(B), \\qquad DI = \\int_{B_i}^{B_f} \\chi\'\'_{\\text{corr}}(B)\\,\\mathrm{d}B',
      description:
        'A correção de linha de base em dois estágios (Eaton et al., 2010) remove primeiro o offset/drift da 1ª derivada e, após a 1ª integração trapezoidal, remove o drift linear residual da curva de absorção antes da 2ª integração, cuja área DI é proporcional ao número total de spins paramagnéticos.',
    },
    {
      name: 'Normalização Quantitativa da Integral Dupla',
      expressionText:
        'DI_norm = DI / (m * G_rec * B_mod * sqrt(P))',
      latex:
        'DI_{\\text{norm}} = \\frac{DI}{m \\cdot G_{\\text{rec}} \\cdot B_{\\text{mod}} \\cdot \\sqrt{P}}',
      description:
        'Permite comparação quantitativa relativa de concentração de spins entre amostras medidas com diferentes massas m (mg), ganhos do receptor G_rec, amplitudes de modulação B_mod (mT) e potências de micro-ondas P (mW) no regime não saturado.',
    },
    {
      name: '1ª Derivada Analítica Lorentziana (Alargamento Homogêneo)',
      expressionText:
        'y_L(B) = -A_L * [16 * (B - B_0) / Delta_B_pp] / [3 + 4 * ((B - B_0) / Delta_B_pp)^2]^2',
      latex:
        'y_L(B) = -A_L\\,\\frac{16\\,(B - B_0)/\\Delta B_{pp}}{\\left[3 + 4\\left(\\frac{B - B_0}{\\Delta B_{pp}}\\right)^2\\right]^2}',
      description:
        'Perfil característico de alargamento homogêneo governado por tempos de relaxação T₁ e T₂, com extremos em B₀ ∓ ΔB_pp/2 (±A_L/2) e largura à meia altura da absorção ΔB_1/2 = √3 · ΔB_pp.',
    },
    {
      name: '1ª Derivada Analítica Gaussiana (Alargamento Não Homogêneo)',
      expressionText:
        'y_G(B) = -A_G * [(B - B_0) / (Delta_B_pp / 2)] * exp(0.5 - 0.5 * ((B - B_0) / (Delta_B_pp / 2))^2)',
      latex:
        'y_G(B) = -A_G\\,\\frac{B - B_0}{\\Delta B_{pp}/2}\\,\\exp\\!\\left(\\frac{1}{2} - \\frac{1}{2}\\left(\\frac{B - B_0}{\\Delta B_{pp}/2}\\right)^2\\right)',
      description:
        'Perfil típico de alargamento não homogêneo (distribuição de campos locais, hiperfinas não resolvidas ou heterogeneidade estrutural), com extremos em B₀ ∓ ΔB_pp/2 (±A_G) e ΔB_1/2 = √(2 ln 2) · ΔB_pp.',
    },
  ],
  units: {
    B: 'mT (SI), G (1 mT = 10 G) ou T (1 T = 1000 mT)',
    ν: 'GHz',
    g: 'adimensional',
    'ΔB_pp': 'mT ou G',
    'I_pp': 'u.a.',
    'A/B': 'adimensional',
    A: 'mT, G ou MHz',
    DI: 'u.a.·mT²',
    'DI_norm': 'u.a.·mT / (mg·mW^½)',
  },
  assumptions: [
    'O sinal CW-EPR de entrada na 1ª derivada está em fase de absorção padrão (lóbulo positivo em campo mais baixo seguido de lóbulo negativo em campo mais alto).',
    'As extremidades do espectro (fração configurável de 5% a 25% em cada borda) representam essencialmente linha de base livre de asas significativas de ressonância.',
    'A normalização quantitativa por √P assume regime linear sem saturação de potência de micro-ondas e amplitude de modulação suficientemente menor que ΔB_pp (B_mod ≪ ΔB_pp).',
    'A análise hiperfina assume acoplamento isotrópico de primeira ordem com espaçamentos aproximadamente regulares (CV < 15%).',
  ],
  limitations: [
    'Espectros truncados (janela de varredura estreita em relação a ΔB_pp, especialmente para linhas Lorentzianas com asas longas) subestimam a Integral Dupla DI.',
    'Em sistemas com anisotropia do tensor g (g_x, g_y, g_z ou g_∥, g_⊥) ou multipletos fortemente sobrepostos, o ajuste de linha única (Lorentziana/Gaussiana) aplica-se apenas localmente à componente dominante.',
    'A determinação absoluta do número de spins requer calibração da cavidade com padrão de concentração conhecida (ex.: alanina irradiada, DPPH ou sulfato de cobre) nas mesmas condições de fator Q.',
    'Linhas Dysonianas (A/B > 1,3) em amostras condutoras misturam componentes de absorção e dispersão, exigindo interpretação cautelosa da dupla integração.',
  ],
  appliedStandards: [
    {
      code: 'ISO/ASTM 51607',
      organization: 'ISO / ASTM International',
      title: 'Practice for Use of an Alanine-EPR Dosimetry System',
      scope:
        'Diretrizes normativas para aquisição, calibração de campo magnético, controle de potência/modulação e quantificação reprodutível de sinais CW-EPR.',
      appliedInPlotMat:
        'Fundamenta o tratamento padronizado do eixo de campo magnético em unidades SI (mT), controle de parâmetros instrumentais (ν, B_mod, P, ganho) e rastreabilidade metrológica da quantificação por EPR.',
    },
    {
      code: 'Eaton et al. (2010)',
      organization: 'Boas Práticas de EPR Quantitativo (Springer)',
      title: 'Quantitative EPR — Baseline Correction and Double Integration Protocol',
      scope:
        'Protocolo de referência internacional para correção de linha de base em 2 estágios e cálculo confiável da Integral Dupla (DI).',
      appliedInPlotMat:
        'Implementado diretamente no pipeline de 2 estágios: subtração de linha de base na 1ª derivada seguida de subtração linear sobre a curva de absorção antes da 2ª integração.',
    },
  ],
  bibliographicReferences: [
    {
      citation:
        'WEIL, J. A.; BOLTON, J. R. Electron Paramagnetic Resonance: Elementary Theory and Practical Applications. 2. ed. Hoboken: Wiley-Interscience, 2007.',
      note: 'Fundamentação da interação de Zeeman, fator g, estrutura hiperfina (N = 2I + 1) e formas de linha Lorentziana e Gaussiana.',
    },
    {
      citation:
        'EATON, G. R.; EATON, S. S.; BARR, D. P.; WEBER, R. T. Quantitative EPR. Wien: Springer-Verlag, 2010.',
      note: 'Protocolo padrão de correção de linha de base em dois estágios, dupla integração (DI) e normalização instrumental de concentração de spins.',
    },
    {
      citation:
        'ABRAGAM, A.; BLEANEY, B. Electron Paramagnetic Resonance of Transition Ions. Oxford: Oxford University Press, 2012.',
      note: 'Teoria de íons paramagnéticos de transição (como Mn²⁺, S = 5/2, I = 5/2), acoplamento hiperfino e efeitos de campo cristalino.',
    },
    {
      citation:
        'BRUSTOLON, M.; GIAMELLO, E. (Ed.). Electron Paramagnetic Resonance: A Practitioner\'s Toolkit. Hoboken: John Wiley & Sons, 2009.',
      note: 'Guia prático de análise de defeitos em óxidos cerâmicos, radicais orgânicos/nitroxidas e diagnóstico de espectros experimentais.',
    },
  ],
  references: [
    {
      code: 'ISO/ASTM 51607',
      title: 'Prática normativa para sistemas de dosimetria e quantificação CW-EPR',
    },
    {
      code: 'Eaton et al. (2010)',
      title: 'Quantitative EPR — protocolo de linha de base em 2 estágios e dupla integração',
    },
    {
      code: 'Weil & Bolton (2007)',
      title: 'Teoria de ressonância de Zeeman, fator g, acoplamento hiperfino e formas de linha',
    },
    {
      code: 'Abragam & Bleaney (2012)',
      title: 'Ressonância paramagnética eletrônica de íons de transição',
    },
  ],
};

export const eprMethodology = EPR_METHODOLOGY;
