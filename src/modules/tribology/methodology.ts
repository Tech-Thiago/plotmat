import type { MethodologyDoc } from '../../core/types/index.ts';

/**
 * Documentação metodológica transparente do módulo de Tribologia & Usinagem
 * (ASTM G99-17 e ISO 3685:1993).
 */
export const TRIBOLOGY_METHODOLOGY: MethodologyDoc = {
  title: 'Tribologia & Usinagem — ASTM G99 e ISO 3685',
  summary:
    'Análise quantitativa de ensaios tribológicos de deslizamento pino-sobre-disco (ASTM G99-17: coeficiente de atrito em regime estacionário, volume desgastado e taxa específica de Archard) e de usinagem (ISO 3685:1993: equação de vida de ferramenta de Taylor e evolução do desgaste de flanco V_B).',
  formulas: [
    {
      name: 'Coeficiente de Atrito (ASTM G99)',
      expressionText: 'μ = F_t / F_N',
      latex: '\\mu = \\frac{F_t}{F_N}',
      description:
        'Razão adimensional entre a força tangencial de atrito F_t (N) e a carga normal aplicada F_N (N).',
    },
    {
      name: 'Distância de Deslizamento',
      expressionText: 'L = v · t',
      latex: 'L = v \\cdot t',
      description:
        'Conversão de tempo de ensaio t (s) em percurso acumulado L (m) via velocidade linear v (m/s).',
    },
    {
      name: 'Volume Desgastado por Perda de Massa',
      expressionText: 'V = Δm / ρ',
      latex: 'V = \\frac{\\Delta m}{\\rho}',
      description:
        'Volume removido V (mm³) a partir da perda de massa Δm (mg) e massa específica ρ (g/cm³ = mg/mm³).',
    },
    {
      name: 'Volume da Calota Esférica (ASTM G99)',
      expressionText: 'h = R − √(R² − (d/2)²);  V = (π·h / 6)·(3·(d/2)² + h²)',
      latex:
        'h = R - \\sqrt{R^2 - \\left(\\frac{d}{2}\\right)^2}, \\qquad V = \\frac{\\pi h}{6}\\left[3\\left(\\frac{d}{2}\\right)^2 + h^2\\right]',
      description:
        'Equação geométrica exata da calota removida em esfera de raio R (mm) com cicatriz circular de diâmetro d (mm), válida para 0 < d < 2R.',
    },
    {
      name: 'Taxa de Desgaste Específico de Archard',
      expressionText: 'k = V / (F_N · L)',
      latex: 'k = \\frac{V}{F_N \\cdot L}',
      description:
        'Taxa específica de desgaste k em mm³/(N·m), normalizada pela carga normal F_N (N) e distância total L (m).',
    },
    {
      name: 'Equação de Vida de Ferramenta de Taylor (ISO 3685)',
      expressionText: 'V_c · T^n = C  ⇔  ln(V_c) = ln(C) − n·ln(T)',
      latex: 'V_c \\cdot T^n = C \\iff \\ln(V_c) = \\ln(C) - n\\ln(T)',
      description:
        'Relação empírica entre velocidade de corte V_c (m/min) e vida T (min); n é o expoente de Taylor e C a velocidade para T = 1 min.',
    },
    {
      name: 'Critério de Fim de Vida por Desgaste de Flanco (ISO 3685)',
      expressionText: 'T_vida = t(V_B = V_{B,crit}), padrão V_{B,crit} = 0,30 mm',
      latex: 'T_{\\text{vida}} = t\\big(V_B = V_{B,\\text{crit}}\\big), \\quad V_{B,\\text{crit}} = 0{,}30\\text{ mm}',
      description:
        'Determinação da vida da ferramenta por interpolação linear no cruzamento da marca média de desgaste de flanco V_B com o critério normativo.',
    },
  ],
  units: {
    μ: 'adimensional',
    F_t: 'N',
    F_N: 'N',
    v: 'm/s',
    L: 'm',
    V: 'mm³',
    Δm: 'mg',
    ρ: 'g/cm³',
    k: 'mm³/(N·m)',
    V_c: 'm/min',
    T: 'min',
    n: 'adimensional',
    C: 'm/min',
    V_B: 'mm',
    'dV_B/dt': 'µm/min',
  },
  assumptions: [
    'No ensaio pino-sobre-disco (ASTM G99), assume-se carga normal F_N constante e velocidade linear de deslizamento v uniforme durante todo o percurso.',
    'A separação automática de running-in considera que o regime estacionário ocorre quando a média móvel (~10% do percurso) se estabiliza dentro de ±8% da média do terço final.',
    'O cálculo geométrico de calota esférica (ASTM G99) assume desgaste concentrado na esfera sobre contra-corpo plano e rígido, sem deformação plástica severa na borda.',
    'A equação de Taylor (ISO 3685) assume mecanismo de desgaste dominante constante na faixa de velocidades de corte ensaiada (relação linear em escala log-log).',
    'A interpolação da vida de ferramenta na curva V_B(t) utiliza interpolação linear entre pontos experimentais adjacentes sem extrapolar além do último ponto medido.',
  ],
  limitations: [
    'Regimes com forte stick-slip, transferência de filme ou delaminação súbita podem elevar CV% acima de 15% e exigir definição manual do início do regime estacionário.',
    'A equação da calota esférica perde validade quando o diâmetro da cicatriz aproxima-se do diâmetro da esfera (d ≥ 2R) ou quando o contra-corpo sofre sulcamento profundo.',
    'A extrapolação da equação de Taylor muito fora da faixa experimental de velocidades de corte pode introduzir erros expressivos devido à transição de mecanismos (abrasão, adesão, difusão).',
    'Caso a curva V_B(t) não atinja o critério V_{B,crit} durante o ensaio, a vida T_vida não é estimada por extrapolação para evitar subestimar o estágio III (desgaste acelerado).',
  ],
  references: [
    {
      code: 'ASTM G99-17',
      title: 'Standard Test Method for Wear Testing with a Pin-on-Disk Apparatus',
      notes: 'Procedimento de atrito, cálculo de calota esférica e volume desgastado.',
    },
    {
      code: 'ISO 3685:1993',
      title: 'Tool-life testing with single-point turning tools',
      notes: 'Critério de desgaste de flanco V_B = 0,30 mm e ajuste da equação de Taylor.',
    },
  ],
  appliedStandards: [
    {
      code: 'ASTM G99-17',
      organization: 'ASTM International',
      title: 'Standard Test Method for Wear Testing with a Pin-on-Disk Apparatus',
      scope:
        'Determinação laboratorial de atrito e desgaste em contato deslizante pino-sobre-disco ou esfera-sobre-disco.',
      appliedInPlotMat:
        'Cálculo de μ = F_t/F_N, conversão distância/tempo, separação de running-in e regime estacionário, volume da calota esférica exata e taxa específica de Archard.',
    },
    {
      code: 'ISO 3685:1993',
      organization: 'ISO',
      title: 'Tool-life testing with single-point turning tools',
      scope:
        'Ensaios padronizados de vida de ferramentas de torneamento de ponta única, critérios de fim de vida V_B e modelagem V_c·T^n = C.',
      appliedInPlotMat:
        'Regressão log-log de Taylor para extração de n ± σ_n, C, V_15 e V_60, e interpolação linear de T_vida em V_{B,crit} = 0,30 mm.',
    },
  ],
  bibliographicReferences: [
    {
      citation:
        'HUTCHINGS, I.; SHIPWAY, P. Tribology: Friction and Wear of Engineering Materials. 2nd ed. Oxford: Butterworth-Heinemann, 2017.',
      note: 'Fundamentação de regimes de atrito, running-in, lei de Archard e classificação de severidade de desgaste.',
    },
    {
      citation:
        'MACHADO, Á. R.; ABRÃO, A. M.; COELHO, R. T.; DA SILVA, M. B. Teoria da Usinagem dos Materiais. 2. ed. São Paulo: Blucher, 2011.',
      note: 'Fundamentação da equação de vida de Taylor, faixas típicas de expoente n por material de ferramenta e curvas de desgaste de flanco V_B.',
    },
  ],
};

export const tribologyMethodology = TRIBOLOGY_METHODOLOGY;
