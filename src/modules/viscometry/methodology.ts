import type { MethodologyDoc } from '../../core/types/index.ts';

/**
 * Documentação científica, equações normativas ASTM D1200, modelo térmico
 * de Arrhenius, premissas, limitações e bibliografia do módulo de Viscosimetria.
 */
export const VISCOMETRY_METHODOLOGY: MethodologyDoc = {
  title:
    'Viscosimetria de Orifício — Copo Ford (ASTM D1200) & Modelo Térmico de Arrhenius',
  summary:
    'Análise quantitativa e auditoria normativa de medições de viscosidade em Copos Ford nº 1 a nº 5 segundo ASTM D1200. Realiza conversão entre tempo de escoamento t (s), viscosidade cinemática ν (cSt) e viscosidade dinâmica η (cP / Pa·s), controle estatístico de repetibilidade em ensaios isotérmicos (média, desvio-padrão amostral, CV% e detecção robusta de outliers via MAD), verificação cruzada da consistência da equação normativa e modelagem térmica de Arrhenius para determinação da energia de ativação de escoamento E_a.',
  formulas: [
    {
      name: 'Equações Empíricas ASTM D1200 — Copos Ford nº 1 a nº 5',
      expressionText:
        'nº 1: nu = 0,49*(t - 35,0) [55–100 s]; nº 2: nu = 1,44*(t - 18,0) [40–100 s]; nº 3: nu = 2,31*(t - 6,58) [30–100 s]; nº 4: nu = 3,85*(t - 4,49) [20–105 s]; nº 5: nu = 12,1*(t - 2,0) [30–100 s]',
      latex:
        '\\nu\\,[\\text{cSt}] = a\\,(t - t_0), \\quad \\text{ex.: Copo nº 4: } \\nu = 3{,}85\\,(t - 4{,}49)\\;\\;(20 \\le t \\le 105\\text{ s})',
      description:
        'Relaciona o tempo de escoamento t (s) até a primeira quebra do filete líquido à viscosidade cinemática ν (cSt = mm²/s) para cada diâmetro de orifício (nº 1: 1,90 mm; nº 2: 2,53 mm; nº 3: 3,40 mm; nº 4: 4,12 mm; nº 5: 5,20 mm).',
    },
    {
      name: 'Conversão Cinemática ↔ Dinâmica',
      expressionText: 'eta [cP] = nu [cSt] * rho [g/cm^3];  eta [Pa·s] = eta [cP] / 1000',
      latex:
        '\\eta\\,[\\text{cP}] = \\nu\\,[\\text{cSt}] \\cdot \\rho\\,[\\text{g/cm}^3], \\qquad \\eta\\,[\\text{Pa}\\cdot\\text{s}] = 10^{-3}\\,\\eta\\,[\\text{cP}]',
      description:
        'Converte viscosidade cinemática ν (mm²/s) em viscosidade dinâmica η (mPa·s = cP) usando a massa específica ρ (g/cm³) na temperatura do ensaio.',
    },
    {
      name: 'Estatística de Repetibilidade e Detecção de Outliers (MAD)',
      expressionText:
        'eta_bar = (1/N)*sum(eta_i);  s = sqrt(sum((eta_i - eta_bar)^2)/(N - 1));  CV% = (s / eta_bar) * 100;  M_i = 0,6745 * |eta_i - mediana| / MAD',
      latex:
        '\\bar{\\eta} = \\frac{1}{N}\\sum_{i=1}^{N}\\eta_i, \\quad s = \\sqrt{\\frac{1}{N-1}\\sum_{i=1}^{N}(\\eta_i - \\bar{\\eta})^2}, \\quad \\text{CV}(\\%) = 100\\frac{s}{\\bar{\\eta}}',
      description:
        'Avalia a dispersão de replicatas isotérmicas (ΔT < 5 °C). Valores com Z-score modificado M_i > 3,0 (ou Z > 2,0 quando MAD = 0 e N ≥ 4) são sinalizados como outliers.',
    },
    {
      name: 'Modelo Térmico de Arrhenius para Viscosidade',
      expressionText:
        'eta(T) = eta_0 * exp(E_a / (R * T));  ln(eta) = ln(eta_0) + (E_a / R) * (1 / T)',
      latex:
        '\\eta(T) = \\eta_0 \\exp\\!\\left(\\frac{E_a}{R\\,T}\\right) \\iff \\ln(\\eta) = \\ln(\\eta_0) + \\left(\\frac{E_a}{R}\\right)\\frac{1}{T}',
      description:
        'Determina a energia de ativação de escoamento E_a (kJ/mol) e o fator pré-exponencial η₀ (cP) via regressão linear de ln(η) versus 1/T (K⁻¹), com R = 8,314462618 J/(mol·K) (CODATA 2018). Exige N ≥ 3 e ΔT ≥ 5 °C.',
    },
  ],
  units: {
    't (tempo de escoamento)': 's',
    'ν (viscosidade cinemática)': 'cSt (mm²/s)',
    'η, η₀, η(T_ref) (viscosidade dinâmica)': 'cP (mPa·s) e Pa·s',
    'ρ (densidade)': 'g/cm³',
    'T (temperatura)': '°C e K (T[K] = T[°C] + 273,15)',
    'E_a (energia de ativação de escoamento)': 'kJ/mol',
    'R (constante dos gases ideais)': '8,314462618 J/(mol·K)',
    'CV (coeficiente de variação)': '%',
  },
  assumptions: [
    'O fluido apresenta comportamento Newtoniano ou próximo do Newtoniano na faixa de taxas de cisalhamento geradas pelo escoamento gravitacional no orifício.',
    'O escoamento no interior do orifício ocorre em regime laminar totalmente desenvolvido dentro da janela normativa [t_min, t_max] da ASTM D1200.',
    'Em ensaios de repetibilidade isotérmica, a temperatura da amostra e do copo deve ser mantida estável dentro de ±0,25 °C (ΔT ≤ 0,5 °C), com no mínimo 3 replicatas.',
    'Na modelagem de Arrhenius, assume-se ausência de transições de fase, reações químicas (cura/gelificação) ou evaporação significativa de solvente na faixa térmica analisada.',
  ],
  limitations: [
    'Tempos de escoamento abaixo de t_min (e especialmente t ≤ t₀) sofrem fortes efeitos cinéticos de entrada/saída (correção de Hagenbach–Couette) e transição para regime turbulento, invalidando as equações da ASTM D1200.',
    'Fluidos fortemente não-Newtonianos (pseudoplásticos, tixotrópicos ou com tensão de escoamento) apresentam viscosidade aparente dependente da taxa de cisalhamento; o Copo Ford fornece apenas um índice comparativo de controle de processo, devendo ser substituído por reômetro rotacional (ISO 3219 / ASTM D2196).',
    'Sistemas poliméricos próximos à temperatura de transição vítrea (T_g) desviam-se do comportamento de Arrhenius e seguem tipicamente o modelo de Williams–Landel–Ferry (WLF) ou Vogel–Fulcher–Tammann (VFT).',
    'Extrapolação de η(T_ref) para temperaturas distantes (> 5 °C) da janela experimental medida aumenta a incerteza da predição.',
  ],
  appliedStandards: [
    {
      code: 'ASTM D1200-10',
      organization: 'ASTM International',
      title:
        'Standard Test Method for Viscosity by Ford Viscosity Cup',
      scope:
        'Determinação da viscosidade de tintas, vernizes, lacas e líquidos Newtonianos ou quase-Newtonianos por tempo de escoamento em Copos Ford nº 1 a nº 5.',
      appliedInPlotMat:
        'Define as equações empíricas ν = a·(t − t₀), os diâmetros de orifício, as faixas válidas [t_min, t_max], os critérios de repetibilidade e a recomendação automática de orifício.',
    },
  ],
  bibliographicReferences: [
    {
      citation:
        'ASTM International. ASTM D1200-10 (Reapproved 2018): Standard Test Method for Viscosity by Ford Viscosity Cup. West Conshohocken, PA: ASTM International, 2018.',
      note: 'Norma primária das equações de conversão, geometrias de orifício e faixas de validade dos Copos Ford nº 1 a nº 5.',
    },
    {
      citation:
        'MEZGER, T. G. The Rheology Handbook: For Users of Rotational and Oscillatory Rheometers. 5th ed. Hanover: Vincentz Network, 2020.',
      note: 'Fundamentação de viscosimetria de orifício, correção cinética de Hagenbach–Couette e dependência térmica da viscosidade (Arrhenius e WLF).',
    },
    {
      citation:
        'BARNES, H. A.; HUTTON, J. F.; WALTERS, K. An Introduction to Rheology. Amsterdam: Elsevier, 1989.',
      note: 'Teoria clássica de escoamento laminar, fluidos Newtonianos vs. não-Newtonianos e energia de ativação de fluxo.',
    },
  ],
  references: [
    {
      code: 'ASTM D1200-10',
      title: 'Standard Test Method for Viscosity by Ford Viscosity Cup',
      notes: 'Orifícios nº 1 a nº 5, equações empíricas e faixas de tempo válidas.',
    },
    {
      code: 'Mezger (2020)',
      title: 'The Rheology Handbook (5th ed., Vincentz Network)',
      notes: 'Viscosimetria de copos de fluxo, efeitos cinéticos e Arrhenius.',
    },
    {
      code: 'Barnes et al. (1989)',
      title: 'An Introduction to Rheology (Elsevier)',
      notes: 'Fundamentos de viscosidade cinemática, dinâmica e dependência térmica.',
    },
  ],
};

export const viscometryMethodology = VISCOMETRY_METHODOLOGY;
