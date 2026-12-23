import type { CsvLocale } from '../../core/export/index.ts';
import type { ScientificTableData } from '../../core/export/tableExport.ts';
import { formatFlowClassificationLabel } from './compute.ts';
import type { FlowModelFit, RheologyResult } from './schema.ts';

function fmtPt(v: number | null | undefined, dec = 2): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(dec).replace('.', ',');
}

function fmtSmartPt(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  const abs = Math.abs(v);
  if (abs === 0) return '0';
  if (abs >= 1000) return v.toFixed(1).replace('.', ',');
  if (abs >= 10) return v.toFixed(2).replace('.', ',');
  if (abs >= 0.1) return v.toFixed(3).replace('.', ',');
  return v.toExponential(2).replace('.', ',');
}

function fmtLocale(
  v: number | null | undefined,
  dec: number,
  locale: CsvLocale,
): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return '';
  const s = v.toFixed(dec);
  return locale === 'pt-BR' ? s.replace('.', ',') : s;
}

/**
 * Formata resumo compacto dos parâmetros de um modelo reológico de fluxo.
 */
export function formatFlowModelParametersSummary(model: FlowModelFit): string {
  if (!model.valid) return 'Não convergiu';
  const p = model.parameters;
  switch (model.id) {
    case 'newtonian':
      return `η = ${fmtSmartPt(p.etaPaS)} Pa·s`;
    case 'power_law':
      return `K = ${fmtSmartPt(p.kPaSn)} Pa·sⁿ; n = ${fmtPt(p.n, 3)}`;
    case 'bingham':
      return `τ₀ = ${fmtSmartPt(p.tau0Pa)} Pa; η_p = ${fmtSmartPt(p.etaPlasticPaS)} Pa·s`;
    case 'herschel_bulkley':
      return `τ₀ = ${fmtSmartPt(p.tau0Pa)} Pa; K = ${fmtSmartPt(p.kPaSn)} Pa·sⁿ; n = ${fmtPt(p.n, 3)}`;
    case 'casson':
      return `τ₀ = ${fmtSmartPt(p.tau0Pa)} Pa; η_∞ = ${fmtSmartPt(p.etaInfPaS)} Pa·s`;
  }
}

/**
 * Cabeçalho de metadados comentados (`# `) para CSV reprodutível.
 */
export function buildRheologyCsvMetadataHeader(
  sampleName: string,
  result: RheologyResult,
  locale: CsvLocale = 'pt-BR',
): string[] {
  const f = (v: number | null | undefined, d: number) => fmtLocale(v, d, locale);
  const lines: string[] = [
    '# PlotMat — Protocolo Reprodutivel de Analise Reologica',
    `# Amostra: ${sampleName}`,
    `# Modo: ${
      result.mode === 'flow'
        ? 'Curva de Fluxo / Viscosidade (Cisalhamento Estacionario)'
        : 'Ensaio Oscilatorio (Viscoelasticidade)'
    }`,
    `# Pontos validos: ${result.pointCount}`,
  ];

  if (result.mode === 'flow' && result.flow) {
    const fl = result.flow;
    const sel = fl.selectedModel;
    lines.push(
      `# Faixa de ajuste (s^-1): ${f(fl.fitRange[0], 4)} a ${f(fl.fitRange[1], 4)} (${fl.fitPointCount} pontos)`,
    );
    lines.push(
      `# Modelo selecionado: ${sel.name} (${sel.equationText}) | R^2 = ${f(sel.r2, 5)} | RMSE = ${f(sel.rmsePa, 4)} Pa`,
    );
    lines.push(
      `# Parametros: ${formatFlowModelParametersSummary(sel)}`,
    );
    if (fl.powerLawClassification) {
      lines.push(
        `# Classificacao (Lei de Potencia): ${formatFlowClassificationLabel(fl.powerLawClassification)}`,
      );
    }
  } else if (result.mode === 'oscillatory' && result.oscillatory) {
    const osc = result.oscillatory;
    lines.push(
      `# Subtipo oscilatorio: ${osc.subtype === 'frequency_sweep' ? 'Varredura de Frequencia' : 'Varredura de Amplitude'} (eixo X em ${osc.xUnitLabel})`,
    );
    lines.push(`# Comportamento predominante: ${osc.dominantBehaviorLabel}`);
    lines.push(`# Mediana de tan(delta): ${f(osc.medianTanDelta, 4)}`);
    if (osc.crossover) {
      const relaxPart =
        osc.crossover.relaxationTimeS !== null
          ? `; lambda_c = ${f(osc.crossover.relaxationTimeS, 5)} s`
          : '';
      lines.push(
        `# Crossover (G' = G''): X_c = ${f(osc.crossover.xValue, 4)} ${osc.xUnitLabel}; G_c = ${f(osc.crossover.modulusPa, 3)} Pa${relaxPart}`,
      );
    }
    if (osc.lvr) {
      lines.push(
        `# Limite LVR (criterio ${f(osc.lvr.tolerancePct, 1)}%): G'0 = ${f(osc.lvr.plateauStorageModulusPa, 3)} Pa; X_LVR = ${f(osc.lvr.lvrLimitX, 4)} ${osc.xUnitLabel}`,
      );
    }
  }

  return lines;
}

/**
 * Gera CSV dos dados processados com cabeçalho `#`.
 */
export function buildRheologyProcessedCsv(
  sampleName: string,
  result: RheologyResult,
  locale: CsvLocale = 'pt-BR',
): string {
  const sep = locale === 'pt-BR' ? ';' : ',';
  const meta = buildRheologyCsvMetadataHeader(sampleName, result, locale);
  const f = (v: number | null | undefined, d = 5) => fmtLocale(v, d, locale);
  const lines = [...meta];

  if (result.mode === 'flow' && result.flow) {
    const fl = result.flow;
    const sel = fl.selectedModel;
    lines.push(
      [
        'shear_rate_s-1',
        'shear_stress_Pa',
        'apparent_viscosity_Pa_s',
        `fit_stress_${sel.id}_Pa`,
        `fit_viscosity_${sel.id}_Pa_s`,
      ].join(sep),
    );
    for (let i = 0; i < fl.shearRate.length; i += 1) {
      lines.push(
        [
          f(fl.shearRate[i], 5),
          f(fl.shearStressPa[i], 5),
          f(fl.viscosityPaS[i], 6),
          f(sel.predictedStressPa[i], 5),
          f(sel.predictedViscosityPaS[i], 6),
        ].join(sep),
      );
    }
  } else if (result.mode === 'oscillatory' && result.oscillatory) {
    const osc = result.oscillatory;
    const xColName =
      osc.subtype === 'frequency_sweep'
        ? 'angular_frequency_rad_s'
        : osc.xUnitLabel === '%'
          ? 'shear_strain_pct'
          : 'shear_stress_Pa';
    const headers = [
      xColName,
      'storage_modulus_Gp_Pa',
      'loss_modulus_Gpp_Pa',
      'tan_delta',
      'complex_modulus_Gstar_Pa',
    ];
    if (osc.complexViscosityPaS) {
      headers.push('complex_viscosity_etastar_Pa_s');
    }
    lines.push(headers.join(sep));

    for (let i = 0; i < osc.xValues.length; i += 1) {
      const row = [
        f(osc.xValues[i], 5),
        f(osc.storageModulusPa[i], 4),
        f(osc.lossModulusPa[i], 4),
        f(osc.tanDelta[i], 5),
        f(osc.complexModulusPa[i], 4),
      ];
      if (osc.complexViscosityPaS) {
        row.push(f(osc.complexViscosityPaS[i], 5));
      }
      lines.push(row.join(sep));
    }
  }

  return locale === 'pt-BR'
    ? `\uFEFF${lines.join('\r\n')}\r\n`
    : `${lines.join('\r\n')}\r\n`;
}

/**
 * Gera parágrafo técnico pronto para Materiais e Métodos (em pt-BR)
 * adaptado ao modo ativo (`flow` ou `oscillatory`).
 */
export function buildRheologyMaterialsMethodsText(
  sampleName: string,
  result: RheologyResult,
): string {
  const sentences: string[] = [];

  if (result.mode === 'flow' && result.flow) {
    const fl = result.flow;
    const sel = fl.selectedModel;
    sentences.push(
      `A curva de fluxo em cisalhamento estacionário da amostra "${sampleName}" foi processada no software PlotMat (conforme ISO 3219 e ASTM D2196) na faixa de taxa de cisalhamento de ${fmtSmartPt(fl.fitRange[0])} a ${fmtSmartPt(fl.fitRange[1])} s⁻¹ (${fl.fitPointCount} pontos).`,
    );
    sentences.push(
      `Os dados experimentais de tensão de cisalhamento τ em função de γ̇ foram ajustados pelo modelo de ${sel.name} (${sel.equationText}), fornecendo ${formatFlowModelParametersSummary(sel)} com coeficiente de determinação R² = ${fmtPt(sel.r2, 5)} e RMSE = ${fmtSmartPt(sel.rmsePa)} Pa.`,
    );
    if (fl.powerLawClassification) {
      sentences.push(
        `A análise pela Lei de Potência classificou o fluido como ${formatFlowClassificationLabel(fl.powerLawClassification).toLowerCase()}, com viscosidade aparente variando de ${fmtSmartPt(fl.viscosityAtMinRatePaS)} Pa·s (em γ̇ = ${fmtSmartPt(fl.shearRate[0])} s⁻¹) a ${fmtSmartPt(fl.viscosityAtMaxRatePaS)} Pa·s (em γ̇ = ${fmtSmartPt(fl.shearRate[fl.shearRate.length - 1])} s⁻¹).`,
      );
    }
  } else if (result.mode === 'oscillatory' && result.oscillatory) {
    const osc = result.oscillatory;
    const x0 = osc.xValues[0];
    const x1 = osc.xValues[osc.xValues.length - 1];
    const sweepName =
      osc.subtype === 'frequency_sweep'
        ? 'varredura de frequência angular'
        : 'varredura de amplitude oscilatória';
    sentences.push(
      `O ensaio reológico oscilatório em ${sweepName} da amostra "${sampleName}" foi analisado no software PlotMat (conforme ISO 6721-10 e ASTM D7175) entre ${fmtSmartPt(x0)} e ${fmtSmartPt(x1)} ${osc.xUnitLabel} (${result.pointCount} pontos).`,
    );
    if (osc.lvr) {
      sentences.push(
        `Na Região Viscoelástica Linear (LVR), o módulo de armazenamento apresentou platô inicial G'₀ = ${fmtSmartPt(osc.lvr.plateauStorageModulusPa)} Pa, com limite de linearidade (critério de desvio de ${fmtPt(osc.lvr.tolerancePct, 0)}%) em ${osc.xUnitLabel === '%' ? 'γ_LVR' : 'τ_LVR'} = ${fmtSmartPt(osc.lvr.lvrLimitX)} ${osc.xUnitLabel}.`,
      );
    }
    if (osc.crossover) {
      if (osc.subtype === 'frequency_sweep') {
        sentences.push(
          `O ponto de cruzamento viscoelástico (crossover, G' = G'', tan δ = 1) ocorreu em ω_c = ${fmtSmartPt(osc.crossover.xValue)} rad/s (G_c = ${fmtSmartPt(osc.crossover.modulusPa)} Pa), correspondendo a um tempo de relaxação característico λ_c = ${fmtSmartPt(osc.crossover.relaxationTimeS)} s.`,
        );
      } else {
        sentences.push(
          `O ponto crítico de fluxo (crossover, G' = G'', tan δ = 1) foi identificado em ${osc.xUnitLabel === '%' ? 'γ_c' : 'τ_c'} = ${fmtSmartPt(osc.crossover.xValue)} ${osc.xUnitLabel} com módulo G_c = ${fmtSmartPt(osc.crossover.modulusPa)} Pa.`,
        );
      }
    } else {
      sentences.push(
        `Na faixa investigada, não foi observado cruzamento entre G' e G'', com comportamento ${osc.dominantBehaviorLabel.toLowerCase()} e mediana de tan δ = ${fmtPt(osc.medianTanDelta, 3)}.`,
      );
    }
  }

  return sentences.join(' ');
}

/**
 * Tabela científica de resultados (compatível com `buildTsvTable` e `buildLatexTable`,
 * que usa `escapeLatexCell` de `src/core/export/tableExport.ts`).
 */
export function buildRheologyDetailsTableData(
  sampleName: string,
  result: RheologyResult,
): ScientificTableData {
  if (result.mode === 'flow' && result.flow) {
    const fl = result.flow;
    const rows = fl.models.map((m, idx) => [
      `${idx + 1}`,
      m.name + (m.id === fl.bestModel.id ? ' *' : ''),
      m.equationText,
      formatFlowModelParametersSummary(m),
      m.valid ? fmtPt(m.r2, 5) : '—',
      m.valid ? fmtSmartPt(m.rmsePa) : '—',
    ]);

    return {
      caption: `Comparação dos modelos reológicos de fluxo — ${sampleName}`,
      label: 'tab:reologia-fluxo',
      headers: ['#', 'Modelo', 'Equação', 'Parâmetros ajustados', 'R²', 'RMSE (Pa)'],
      alignments: ['r', 'l', 'l', 'l', 'r', 'r'],
      rows,
      notes: [
        `* Melhor ajuste por R² e RMSE na faixa de ${fmtSmartPt(fl.fitRange[0])} a ${fmtSmartPt(fl.fitRange[1])} s⁻¹ (ISO 3219 / ASTM D2196).`,
      ],
    };
  }

  // Modo Oscilatório
  const osc = result.oscillatory;
  const rows: string[][] = [];
  if (osc) {
    rows.push(
      [
        'Subtipo de ensaio',
        '—',
        osc.subtype === 'frequency_sweep'
          ? 'Varredura de Frequência'
          : 'Varredura de Amplitude',
        osc.xUnitLabel,
      ],
      [
        'Faixa do eixo X',
        osc.subtype === 'frequency_sweep' ? 'ω' : osc.xUnitLabel === '%' ? 'γ' : 'τ',
        `${fmtSmartPt(osc.xValues[0])}–${fmtSmartPt(osc.xValues[osc.xValues.length - 1])}`,
        osc.xUnitLabel,
      ],
      ['Módulo de armazenamento médio', "G'_méd", fmtSmartPt(osc.meanStorageModulusPa), 'Pa'],
      ['Módulo de perda médio', "G''_méd", fmtSmartPt(osc.meanLossModulusPa), 'Pa'],
      ['Fator de perda mediano', 'tan δ', fmtPt(osc.medianTanDelta, 3), 'adimensional'],
    );
    if (osc.lvr) {
      rows.push(
        ['Platô linear (LVR)', "G'₀", fmtSmartPt(osc.lvr.plateauStorageModulusPa), 'Pa'],
        [
          `Limite da LVR (±${fmtPt(osc.lvr.tolerancePct, 0)}%)`,
          osc.xUnitLabel === '%' ? 'γ_LVR' : 'τ_LVR',
          fmtSmartPt(osc.lvr.lvrLimitX),
          osc.xUnitLabel,
        ],
      );
    }
    if (osc.crossover) {
      rows.push(
        [
          "Ponto de crossover (G' = G'')",
          osc.subtype === 'frequency_sweep'
            ? 'ω_c'
            : osc.xUnitLabel === '%'
              ? 'γ_c'
              : 'τ_c',
          fmtSmartPt(osc.crossover.xValue),
          osc.xUnitLabel,
        ],
        ['Módulo no crossover', 'G_c', fmtSmartPt(osc.crossover.modulusPa), 'Pa'],
      );
      if (osc.crossover.relaxationTimeS !== null) {
        rows.push([
          'Tempo de relaxação característico',
          'λ_c',
          fmtSmartPt(osc.crossover.relaxationTimeS),
          's',
        ]);
      }
    }
  }

  return {
    caption: `Parâmetros viscoelásticos oscilatórios — ${sampleName}`,
    label: 'tab:reologia-oscilatorio',
    headers: ['Grandeza', 'Símbolo', 'Valor', 'Unidade'],
    alignments: ['l', 'c', 'r', 'l'],
    rows,
    notes: [
      "Determinação de módulos dinâmicos, crossover (G' = G'') e Região Viscoelástica Linear (LVR) conforme ISO 6721-10 e ASTM D7175.",
    ],
  };
}
