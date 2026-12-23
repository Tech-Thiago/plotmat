import type { MethodologyDoc } from '../../core/types/index.ts';

/**
 * Documentação científica, equações, normas e referências bibliográficas
 * do módulo de Reologia (Curvas de Fluxo/Viscosidade e Ensaios Oscilatórios).
 */
export const RHEOLOGY_METHODOLOGY: MethodologyDoc = {
  title:
    'Reologia — Curvas de Fluxo / Viscosidade e Ensaios Oscilatórios (SAOS / LAOS)',
  summary:
    'Caracterização reológica em cisalhamento estacionário e dinâmico-oscilatório de soluções poliméricas, fundidos, hidrogéis, tintas, pastas e suspensões cerâmicas. Em regime estacionário, ajusta e compara cinco equações constitutivas (Newtoniano, Lei de Potência/Ostwald–de Waele, Bingham, Herschel–Bulkley por Levenberg–Marquardt e Casson) com conversão automática entre tensão τ e viscosidade aparente η. Em regime oscilatório, determina tan δ, módulo complexo |G*|, viscosidade complexa |η*|, ponto de cruzamento (crossover G\' = G\'\', tempo de relaxação λ_c = 1/ω_c) e limite da Região Viscoelástica Linear (LVR).',
  formulas: [
    {
      name: 'Relação Fundamental de Viscosidade Aparente e Modelo Newtoniano',
      expressionText: 'eta(gamma_dot) = tau / gamma_dot;  tau = eta * gamma_dot',
      latex:
        '\\eta(\\dot{\\gamma}) = \\frac{\\tau}{\\dot{\\gamma}}, \\qquad \\tau = \\eta \\dot{\\gamma}',
      description:
        'Relaciona tensão de cisalhamento τ (Pa), taxa de cisalhamento γ̇ (s⁻¹) e viscosidade aparente η (Pa·s). Em fluidos Newtonianos, η independe de γ̇.',
    },
    {
      name: 'Lei de Potência (Ostwald–de Waele)',
      expressionText: 'tau = K * gamma_dot^n;  eta = K * gamma_dot^(n - 1)',
      latex:
        '\\tau = K \\dot{\\gamma}^{\\,n}, \\qquad \\eta(\\dot{\\gamma}) = K \\dot{\\gamma}^{\\,n-1}',
      description:
        'Descreve fluidos não Newtonianos sem tensão de escoamento: n < 0,95 indica comportamento pseudoplástico (shear-thinning), 0,95 ≤ n ≤ 1,05 Newtoniano e n > 1,05 dilatante (shear-thickening).',
    },
    {
      name: 'Modelo Plástico de Bingham',
      expressionText: 'tau = tau_0 + eta_p * gamma_dot',
      latex: '\\tau = \\tau_0 + \\eta_p \\dot{\\gamma}',
      description:
        'Caracteriza fluidos viscoplásticos com tensão de escoamento τ₀ (Pa) seguida por escoamento linear com viscosidade plástica η_p (Pa·s).',
    },
    {
      name: 'Modelo de Herschel–Bulkley',
      expressionText: 'tau = tau_0 + K * gamma_dot^n  (tau_0 >= 0, K > 0)',
      latex:
        '\\tau = \\tau_0 + K \\dot{\\gamma}^{\\,n} \\quad (\\tau_0 \\ge 0,\\; K > 0)',
      description:
        'Generaliza Bingham e Lei de Potência para suspensões, géis e emulsões estruturadas com tensão de escoamento e pseudoplasticidade/dilatância. Ajustado por Levenberg–Marquardt com restrições físicas.',
    },
    {
      name: 'Modelo de Casson',
      expressionText: 'sqrt(tau) = sqrt(tau_0) + sqrt(eta_inf * gamma_dot)',
      latex:
        '\\sqrt{\\tau} = \\sqrt{\\tau_0} + \\sqrt{\\eta_\\infty \\dot{\\gamma}}',
      description:
        'Amplamente empregado em suspensões concentradas, tintas, sangue e chocolate fundido para estimar a tensão de escoamento τ₀ e a viscosidade limite η_∞.',
    },
    {
      name: 'Viscoelasticidade Oscilatória, Crossover e LVR',
      expressionText:
        "tan(delta) = G'' / G';  |G*| = sqrt(G'^2 + G''^2);  |eta*| = |G*| / omega;  lambda_c = 1 / omega_c",
      latex:
        "\\tan\\delta = \\frac{G''}{G'}, \\quad |G^*| = \\sqrt{G'^2 + G''^2}, \\quad |\\eta^*| = \\frac{|G^*|}{\\omega}, \\quad \\lambda_c = \\frac{1}{\\omega_c}",
      description:
        "O módulo de armazenamento G' quantifica o caráter elástico e o módulo de perda G'' o caráter viscoso. O ponto de crossover (G' = G'', tan δ = 1) define o tempo de relaxação característico λ_c em varreduras de frequência ou o ponto crítico de fluxo em varreduras de amplitude. O limite da LVR corresponde ao desvio de 5% ou 10% em relação ao platô G'₀ (ISO 6721-10 / ASTM D7175).",
    },
  ],
  units: {
    'γ̇ (taxa de cisalhamento)': 's⁻¹',
    'τ, τ₀ (tensão de cisalhamento / escoamento)': 'Pa (conversão automática de mPa)',
    'η, η_p, η_∞, |η*| (viscosidade)': 'Pa·s (conversão automática de mPa·s / cP)',
    'K (índice de consistência)': 'Pa·sⁿ',
    'n (índice de fluxo)': 'adimensional',
    'ω (frequência angular)': 'rad/s (conversão automática de Hz via ω = 2πf)',
    'γ (deformação oscilatória)': '%',
    "G', G'', |G*|, G_c, G'₀": 'Pa (conversão automática de kPa)',
    'tan δ': 'adimensional',
    'λ_c (tempo de relaxação)': 's',
  },
  assumptions: [
    'Nos ensaios de fluxo estacionário, assume-se escoamento laminar isotérmico em estado estacionário, sem deslizamento de parede (wall slip), fratura de borda ou evaporação significativa do solvente.',
    'O ajuste dos modelos reológicos é avaliado na métrica de tensão de cisalhamento τ (Pa) para comparação consistente de R² e RMSE entre todas as equações constitutivas.',
    'Nos ensaios oscilatórios em varredura de frequência, assume-se que a amplitude aplicada encontra-se dentro da Região Viscoelástica Linear (LVR), garantindo resposta senoidal sem harmônicos superiores.',
  ],
  limitations: [
    'Fluidos fortemente tixotrópicos (histerese entre rampas crescente e decrescente) devem ser avaliados separadamente em cada rampa.',
    'O modelo de Herschel–Bulkley possui três parâmetros fortemente acoplados; em faixas estreitas de γ̇, a estimativa de τ₀ pode apresentar incerteza elevada se não houver pontos em taxas baixas (< 1 s⁻¹).',
    'O limite da LVR depende do critério de tolerância adotado (5% ou 10%) e da estabilidade do platô inicial em baixas deformações.',
  ],
  appliedStandards: [
    {
      code: 'ISO 3219',
      organization: 'ISO',
      title:
        'Rheology — Determination of viscosity with a rotational viscometer working at defined shear rate',
      scope:
        'Determinação de curvas de fluxo e viscosidade aparente de polímeros líquidos, emulsões e dispersões em reômetros rotacionais.',
      appliedInPlotMat:
        'Padroniza a relação τ = η·γ̇, unidades SI e análise de curvas de fluxo e viscosidade aparente.',
    },
    {
      code: 'ASTM D2196',
      organization: 'ASTM International',
      title:
        'Standard Test Methods for Rheological Properties of Non-Newtonian Materials by Rotational Viscometer',
      scope:
        'Caracterização de materiais não Newtonianos (pseudoplásticos, dilatantes e viscoplásticos) em cisalhamento rotacional.',
      appliedInPlotMat:
        'Fundamenta a classificação de comportamento não Newtoniano (n < 0,95 pseudoplástico; n > 1,05 dilatante) e modelos constitutivos.',
    },
    {
      code: 'ISO 6721-10',
      organization: 'ISO',
      title:
        'Plastics — Determination of dynamic mechanical properties — Part 10: Complex shear viscosity using a parallel-plate oscillatory rheometer',
      scope:
        'Determinação de G\', G\'\', |G*|, tan δ, |η*| e verificação da Região Viscoelástica Linear (LVR) por reometria oscilatória.',
      appliedInPlotMat:
        'Implementa cálculo de tan δ, |G*|, |η*|, detecção do crossover G\' = G\'\' e critério de LVR (5% / 10%).',
    },
    {
      code: 'ASTM D7175',
      organization: 'ASTM International',
      title:
        'Standard Test Method for Determining the Rheological Properties of Asphalt Binder Using a Dynamic Shear Rheometer',
      scope:
        'Protocolo de reometria de cisalhamento dinâmico (DSR) para módulos viscoelásticos, ângulo de fase e critério de linearidade viscoelástica.',
      appliedInPlotMat:
        'Orienta a verificação da LVR em varreduras de amplitude e a interpretação do fator de perda tan δ.',
    },
    {
      code: 'ASTM D1200',
      organization: 'ASTM International',
      title: 'Standard Test Method for Viscosity by Ford Viscosity Cup',
      scope:
        'Determinação da viscosidade cinemática de tintas, vernizes, lacas e fluidos Newtonianos ou quase Newtonianos por viscosímetro de orifício Copo Ford (nº 1 a nº 5).',
      appliedInPlotMat:
        'Aplica as equações oficiais ν(t) para cada orifício, converte ν para η via densidade ρ e valida automaticamente se os tempos de escoamento estão dentro da janela normativa.',
    },
  ],
  bibliographicReferences: [
    {
      citation:
        'MEZGER, T. G. The Rheology Handbook. 5. ed. Hanover: Vincentz Network, 2020.',
      note: 'Referência prática abrangente sobre curvas de fluxo, modelos viscoplásticos (Bingham, Herschel–Bulkley, Casson), LVR e ensaios oscilatórios.',
    },
    {
      citation:
        'MACOSKO, C. W. Rheology: Principles, Measurements, and Applications. New York: Wiley-VCH, 1994.',
      note: 'Fundamentos teóricos e experimentais de reometria rotacional, viscoelasticidade linear e análise de módulos dinâmicos.',
    },
    {
      citation:
        'BARNES, H. A.; HUTTON, J. F.; WALTERS, K. An Introduction to Rheology. Amsterdam: Elsevier, 1989.',
      note: 'Introdução clássica ao comportamento pseudoplástico, dilatante, tensão de escoamento e viscoelasticidade.',
    },
    {
      citation:
        "BRETAS, R. E. S.; D'ÁVILA, M. A. Reologia de Polímeros Fundidos. 2. ed. São Carlos: EdUFSCar, 2005.",
      note: 'Reologia de polímeros fundidos e soluções poliméricas, tempo de relaxação, crossover e viscosidade complexa.',
    },
  ],
  references: [
    { code: 'ISO 3219', title: 'Viscosidade em reômetro rotacional com taxa de cisalhamento definida' },
    { code: 'ASTM D2196', title: 'Propriedades reológicas de materiais não Newtonianos' },
    { code: 'ISO 6721-10', title: 'Viscosidade complexa e módulos dinâmicos em reômetro oscilatório' },
    { code: 'ASTM D7175', title: 'Propriedades reológicas via Dynamic Shear Rheometer (DSR)' },
    { code: 'ASTM D1200', title: 'Determinação de viscosidade por Copo Ford (orifícios nº 1 a nº 5)' },
  ],
};

export const rheologyMethodology = RHEOLOGY_METHODOLOGY;
