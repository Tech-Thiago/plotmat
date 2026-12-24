import type { MethodologyDoc } from '../../core/types/index.ts';

/**
 * Documentação metodológica transparente do módulo de Ensaios Mecânicos Complementares (`mechtests`).
 */
export const MECHTESTS_METHODOLOGY: MethodologyDoc = {
  title:
    'Ensaios Mecânicos Complementares — Fadiga S-N (ASTM E739), Impacto Charpy DBTT (ASTM E23) e Perfil de Dureza (ISO 2639 / ASTM E384 / E140)',
  summary:
    'Consolida três análises clássicas de caracterização mecânica de materiais metálicos e estruturais: (1) regressão log-log de curvas S-N de fadiga com exclusão de run-outs e parâmetros de Basquin conforme ASTM E739; (2) ajuste não linear por Levenberg–Marquardt de curvas de transição dúctil-frágil Charpy (tangente hiperbólica) conforme ASTM E23; e (3) determinação de profundidade efetiva de camada endurecida (CHD) por interpolação linear conforme ISO 2639 / ASTM E384 com conversão aproximada entre escalas HV, HRC e HBW para aços conforme ASTM E140.',
  formulas: [
    {
      name: 'Regressão Linear S-N (ASTM E739)',
      expressionText: 'log10(N) = A + B · log10(S)',
      latex: '\\log_{10}(N) = A + B \\log_{10}(S)',
      description:
        'Ajuste por mínimos quadrados ordinários de log10(N) como variável dependente em função de log10(S) utilizando apenas corpos de prova que sofreram fratura (excluindo run-outs).',
    },
    {
      name: 'Equação de Basquin e Resistência à Fadiga',
      expressionText: 'S = C · N^b,  com  b = 1 / B  e  C = 10^(-A / B)',
      latex: 'S = C \\cdot N^b, \\quad b = \\frac{1}{B}, \\quad C = 10^{-A/B}',
      description:
        'Relação potência tensão-vida derivada diretamente da regressão ASTM E739, permitindo prever a resistência à fadiga S(N) em 10^6 e 10^7 ciclos.',
    },
    {
      name: 'Banda de Dispersão S-N (ASTM E739)',
      expressionText: 'log10(N_band) = A + B · log10(S) ± k_s · s_logN',
      latex: '\\log_{10}(N) = A + B\\log_{10}(S) \\pm k_s \\, s_{\\log N}, \\quad s_{\\log N} = \\sqrt{\\frac{\\mathrm{SSR}}{n - 2}}',
      description:
        'Desvio padrão residual da vida em log10(N) e bandas simétricas ponderadas pelo fator t de Student para o nível de confiança selecionado.',
    },
    {
      name: 'Curva de Transição Charpy (Tangente Hiperbólica — ASTM E23)',
      expressionText: 'E(T) = A + B · tanh((T − T0) / C)',
      latex: 'E(T) = A + B \\tanh\\!\\left(\\frac{T - T_0}{C}\\right)',
      description:
        'Modelo sigmoidal simétrico de 4 parâmetros (B > 0, C > 0) ajustado via Levenberg–Marquardt com jacobiano analítico; patamar inferior LSE = A − B, patamar superior USE = A + B e DBTT_mid = T0.',
    },
    {
      name: 'Temperatura de Transição por Critério de Energia (ex.: T27J, T41J)',
      expressionText: 'T_E = T0 + C · atanh((E_crit − A) / B)',
      latex: 'T_E = T_0 + C \\operatorname{atanh}\\!\\left(\\frac{E_{\\mathrm{crit}} - A}{B}\\right)',
      description:
        'Inversão analítica da tangente hiperbólica válida estritamente para LSE < E_crit < USE.',
    },
    {
      name: 'Profundidade Efetiva de Camada Endurecida (ISO 2639 / ASTM E384)',
      expressionText: 'CHD = x_i + ((H_lim − H_i) / (H_{i+1} − H_i)) · (x_{i+1} − x_i)',
      latex: '\\mathrm{CHD} = x_i + \\frac{H_{\\mathrm{lim}} - H_i}{H_{i+1} - H_i}(x_{i+1} - x_i)',
      description:
        'Primeiro cruzamento descendente do perfil de dureza (média por posição) com a dureza limite H_lim (ex.: 550 HV para aços cementados segundo ISO 2639 ou 50 HRC).',
    },
    {
      name: 'Conversão Aproximada entre Escalas de Dureza (ASTM E140)',
      expressionText: 'H_dest = H_0 + ((H_orig − H_orig,0) / (H_orig,1 − H_orig,0)) · (H_1 − H_0)',
      latex: 'H_{\\mathrm{dest}} = H_0 + \\frac{H_{\\mathrm{orig}} - H_{\\mathrm{orig},0}}{H_{\\mathrm{orig},1} - H_{\\mathrm{orig},0}}(H_1 - H_0)',
      description:
        'Interpolação linear por partes sobre a Tabela 1 da ASTM E140 para aços não-austeníticos (carbono e baixa liga) na faixa 240–940 HV (20,3–68,0 HRC; 228–739 HBW).',
    },
  ],
  units: {
    S: 'MPa (ou GPa, ksi)',
    N: 'ciclos',
    b: 'adimensional',
    C_Basquin: 'MPa (mesma unidade de S)',
    T: '°C (ou K)',
    E: 'J (ou ft·lbf)',
    DBTT: '°C (ou K)',
    x: 'mm (ou µm)',
    H: 'HV, HRC, HBW ou HRA',
    CHD: 'mm (ou µm)',
  },
  assumptions: [
    'Fadiga S-N (ASTM E739): assume relação linear entre log10(N) e log10(S) na região de vida finita, variância homogênea (homocedasticidade) em log10(N) e distribuição log-normal da vida em fadiga em cada nível de tensão.',
    'Fadiga S-N: corpos de prova suspensos sem fratura (run-outs) são mantidos no gráfico com marcação distinta, mas excluídos da regressão linear por mínimos quadrados ordinários.',
    'Charpy DBTT (ASTM E23): assume transição dúctil-frágil simétrica bem descrita por uma tangente hiperbólica com patamares assintóticos bem definidos (LSE e USE).',
    'Perfil de dureza (ISO 2639): assume decrescimento monotônico aproximado na zona de transição camada–núcleo para definição unívoca do primeiro cruzamento descendente.',
    'Conversão ASTM E140: válida exclusivamente como equivalência aproximada para aços carbono e baixa liga (não-austeníticos) homogêneos.',
  ],
  limitations: [
    'Fadiga S-N: a regressão linear ASTM E739 não modela diretamente o limite de fadiga horizontal (joelho da curva S-N) nem censura à direita por máxima verossimilhança (MLE).',
    'Fadiga S-N: recomenda-se no mínimo 6 falhas para pesquisa exploratória e ≥ 12 falhas distribuídas em múltiplos níveis de tensão para curvas de projeto.',
    'Charpy DBTT: materiais com transição fortemente assimétrica ou sem pontos experimentais próximos aos patamares inferior e superior apresentam maior incerteza em LSE, USE e C.',
    'Conversão ASTM E140: valores fora da faixa 240–940 HV (20,3–68,0 HRC; 228–739 HBW) não são extrapolados e retornam nulo; não aplicar a ligas não ferrosas, aços austeníticos ou camadas ultrafinas com efeito de substrato.',
  ],
  references: [
    {
      code: 'ASTM E739-10',
      title:
        'Standard Practice for Statistical Analysis of Linear or Linearized Stress-Life (S-N) and Strain-Life (ε-N) Fatigue Data',
      notes: 'Regressão log10(N) vs. log10(S), variância residual e tamanho mínimo de amostra.',
    },
    {
      code: 'ASTM E23-18',
      title:
        'Standard Test Methods for Notched Bar Impact Testing of Metallic Materials',
      notes: 'Ensaio Charpy com entalhe em V, curva energia–temperatura e critérios 27 J / 41 J.',
    },
    {
      code: 'ISO 2639',
      title:
        'Steels — Determination and verification of the depth of carburized and hardened cases',
      notes: 'Critério de profundidade efetiva de camada cementada a 550 HV (CHD_550).',
    },
    {
      code: 'ASTM E384',
      title: 'Standard Test Method for Microindentation Hardness of Materials',
      notes: 'Procedimento de microdureza Vickers/Knoop e perfis de indentação.',
    },
    {
      code: 'ASTM E140',
      title:
        'Standard Hardness Conversion Tables for Metals Relationship Among Brinell Hardness, Vickers Hardness, Rockwell Hardness, Superficial Hardness, Knoop Hardness, Scleroscope Hardness, and Leeb Hardness',
      notes: 'Tabela 1 (Non-Austenitic Steels) para equivalência aproximada HV ↔ HRC ↔ HBW.',
    },
  ],
  appliedStandards: [
    {
      code: 'ASTM E739-10',
      organization: 'ASTM International',
      title:
        'Standard Practice for Statistical Analysis of Linear or Linearized Stress-Life (S-N) and Strain-Life (ε-N) Fatigue Data',
      scope:
        'Análise estatística de dados de fadiga S-N linearizados em escala log-log.',
      appliedInPlotMat:
        'Regressão linear de log10(N) em função de log10(S) usando apenas falhas, cálculo de A ± σ_A, B ± σ_B, desvio residual s_logN, parâmetros de Basquin e bandas de dispersão.',
    },
    {
      code: 'ASTM E23-18',
      organization: 'ASTM International',
      title:
        'Standard Test Methods for Notched Bar Impact Testing of Metallic Materials',
      scope:
        'Ensaio de impacto Charpy e determinação da transição dúctil-frágil (DBTT).',
      appliedInPlotMat:
        'Ajuste não linear da curva energia vs. temperatura por tangente hiperbólica (Levenberg–Marquardt), estimação de LSE, USE, DBTT_mid e temperaturas nos critérios de energia (27 J, 41 J).',
    },
    {
      code: 'ISO 2639',
      organization: 'ISO',
      title:
        'Steels — Determination and verification of the depth of carburized and hardened cases',
      scope:
        'Determinação da profundidade efetiva de camada endurecida por cementação ou carbonitretação.',
      appliedInPlotMat:
        'Interpolação linear do primeiro cruzamento descendente do perfil de microdureza com o limite de 550 HV (ou valor configurado pelo usuário).',
    },
    {
      code: 'ASTM E384',
      organization: 'ASTM International',
      title: 'Standard Test Method for Microindentation Hardness of Materials',
      scope:
        'Medição de microdureza Vickers e Knoop em seções transversais.',
      appliedInPlotMat:
        'Agrupamento estatístico de réplicas por distância, cálculo de dureza superficial/núcleo e dispersão (CV%).',
    },
    {
      code: 'ASTM E140',
      organization: 'ASTM International',
      title: 'Standard Hardness Conversion Tables for Metals',
      scope:
        'Conversão aproximada entre escalas de dureza para aços não-austeníticos.',
      appliedInPlotMat:
        'Tabela interpolada linearmente (240–940 HV ↔ 20,3–68,0 HRC ↔ 228–739 HBW) com sinalização automática para valores fora da faixa normativa.',
    },
  ],
  bibliographicReferences: [
    {
      citation:
        'CALLISTER, W. D.; RETHWISCH, D. G. Materials Science and Engineering: An Introduction. 10. ed. Hoboken: Wiley, 2018.',
      note: 'Fundamentos de fadiga S-N, transição dúctil-frágil Charpy e ensaios de dureza.',
    },
    {
      citation:
        'DIETER, G. E. Mechanical Metallurgy. 3. ed. New York: McGraw-Hill, 1986.',
      note: 'Equação de Basquin, estatística de fadiga e mecânica da fratura em impacto.',
    },
    {
      citation:
        'DOWLING, N. E. Mechanical Behavior of Materials: Engineering Methods for Deformation, Fracture, and Fatigue. 4. ed. Boston: Pearson, 2013.',
      note: 'Modelagem S-N, razão de tensões R, bandas de dispersão e transição dúctil-frágil.',
    },
  ],
};

/** Alias semântico para consistência com os demais módulos do PlotMat. */
export const mechtestsMethodology = MECHTESTS_METHODOLOGY;
