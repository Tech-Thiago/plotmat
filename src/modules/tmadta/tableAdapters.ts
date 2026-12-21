import type { CsvLocale } from '../../core/export/index.ts';
import type { ScientificTableData } from '../../core/export/tableExport.ts';
import type { DtaSignalUnit, TmaDtaResult } from './schema.ts';

function fmtPt(v: number, dec = 2): string {
  return v.toFixed(dec).replace('.', ',');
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

export function formatDtaUnit(unit: DtaSignalUnit): string {
  if (unit === 'C') return '°C';
  if (unit === 'uV') return 'µV';
  return 'mV';
}

export function formatDtaAreaUnit(unit: DtaSignalUnit): string {
  if (unit === 'C') return '°C²';
  if (unit === 'uV') return 'µV·°C';
  return 'mV·°C';
}

/**
 * Formata a incerteza σ_Tg (°C) evitando arredondamento enganoso para "± 0,0"
 * quando 0 < σ_Tg < 0,05 °C.
 */
export function formatTmaTgUncertainty(sigmaTgC: number): string {
  if (!Number.isFinite(sigmaTgC)) return '± —';
  if (sigmaTgC > 0 && sigmaTgC < 0.005) return '± < 0,01';
  if (sigmaTgC > 0 && sigmaTgC < 0.05) return `± ${fmtPt(sigmaTgC, 2)}`;
  return `± ${fmtPt(sigmaTgC, 1)}`;
}

/**
 * Cabeçalho de metadados comentados (`# `) para CSV reprodutível.
 */
export function buildTmaDtaCsvMetadataHeader(
  sampleName: string,
  result: TmaDtaResult,
  locale: CsvLocale = 'pt-BR',
): string[] {
  const p = result.resolvedParams;
  const f = (v: number, d: number) => fmtLocale(v, d, locale);
  const lines: string[] = [
    '# PlotMat — Protocolo Reprodutivel de Analise Termomecanica (TMA) e Termica Diferencial (DTA)',
    `# Amostra: ${sampleName}`,
    `# Modo: ${result.mode === 'tma' ? 'TMA / Dilatometria' : 'DTA (Analise Termica Diferencial)'}`,
    `# Unidade de temperatura de entrada: ${p.tempUnit === 'C' ? 'degC' : 'K'} (processada internamente em degC)`,
    p.smoothing.enabled
      ? `# Suavizacao Savitzky-Golay: ativa (janela = ${p.smoothing.windowSize}; ordem = ${p.smoothing.polyOrder})`
      : '# Suavizacao Savitzky-Golay: inativa',
  ];

  if (result.mode === 'tma' && result.tma) {
    const tma = result.tma;
    lines.push(`# Comprimento inicial L0: ${f(tma.initialLengthMm, 3)} mm`);
    lines.push(`# Unidade dimensional de entrada: ${p.displacementUnit}`);
    lines.push(
      `# Janela de CTE medio: ${f(tma.cteRangeC[0], 1)} a ${f(tma.cteRangeC[1], 1)} degC`,
    );
    lines.push(
      `# CTE secante (ASTM E831): ${f(tma.alphaSecantPpmPerC, 3)} x10^-6 degC^-1; CTE OLS: ${f(tma.alphaOlsPpmPerC, 3)} +/- ${f(tma.alphaOlsStandardError, 3)} x10^-6 degC^-1 (R^2 = ${f(tma.cteOlsR2, 5)})`,
    );
    if (tma.glassTransition) {
      const tg = tma.glassTransition;
      lines.push(
        `# Transicao vitrea (ASTM E1545): Tg = ${f(tg.tgC, 2)} +/- ${f(tg.sigmaTgC, 2)} degC; alpha1 = ${f(tg.preFit.alphaPpmPerC, 2)} ppm/degC; alpha2 = ${f(tg.postFit.alphaPpmPerC, 2)} ppm/degC`,
      );
    }
  } else if (result.mode === 'dta' && result.dta) {
    const dta = result.dta;
    lines.push(`# Unidade do sinal DTA: ${dta.signalUnit}; convencao: ${dta.exoDirection}`);
    lines.push(`# Eventos detectados: ${dta.events.length}`);
    if (dta.tgStep) {
      lines.push(
        `# Degrau Tg (DTA): onset = ${f(dta.tgStep.tgOnsetC, 1)} degC; mid = ${f(dta.tgStep.tgMidC, 1)} degC; end = ${f(dta.tgStep.tgEndC, 1)} degC`,
      );
    }
  }

  return lines;
}

/**
 * Gera CSV dos dados processados com cabeçalho `#`.
 */
export function buildTmaDtaProcessedCsv(
  sampleName: string,
  result: TmaDtaResult,
  locale: CsvLocale = 'pt-BR',
): string {
  const sep = locale === 'pt-BR' ? ';' : ',';
  const meta = buildTmaDtaCsvMetadataHeader(sampleName, result, locale);
  const f = (v: number, d = 5) => fmtLocale(v, d, locale);
  const lines = [...meta];

  if (result.mode === 'tma' && result.tma) {
    const tma = result.tma;
    lines.push(
      [
        'T_degC',
        'DeltaL_um',
        'strain_pct',
        'strain_ppm',
        'diff_CTE_ppm_per_degC',
      ].join(sep),
    );
    for (let i = 0; i < tma.temperatureC.length; i += 1) {
      lines.push(
        [
          f(tma.temperatureC[i], 2),
          f(tma.deltaLUm[i], 4),
          f(tma.strainPct[i], 5),
          f(tma.strainPpm[i], 3),
          f(tma.diffCtePpmPerC[i], 3),
        ].join(sep),
      );
    }
  } else if (result.mode === 'dta' && result.dta) {
    const dta = result.dta;
    lines.push(
      [
        'T_degC',
        `raw_signal_${dta.signalUnit}`,
        `smoothed_signal_${dta.signalUnit}`,
        `derivative_${dta.signalUnit}_per_degC`,
      ].join(sep),
    );
    for (let i = 0; i < dta.temperatureC.length; i += 1) {
      lines.push(
        [
          f(dta.temperatureC[i], 2),
          f(dta.rawSignal[i], 5),
          f(dta.signal[i], 5),
          f(dta.derivative[i], 6),
        ].join(sep),
      );
    }
  }

  return locale === 'pt-BR'
    ? `\uFEFF${lines.join('\r\n')}\r\n`
    : `${lines.join('\r\n')}\r\n`;
}

/**
 * Gera parágrafo técnico pronto para Materiais e Métodos (em português).
 */
export function buildTmaDtaMaterialsMethodsText(
  sampleName: string,
  result: TmaDtaResult,
): string {
  const p = result.resolvedParams;
  const sentences: string[] = [];

  if (result.mode === 'tma' && result.tma) {
    const tma = result.tma;
    const t0 = tma.temperatureC[0];
    const t1 = tma.temperatureC[tma.temperatureC.length - 1];
    sentences.push(
      `A curva de análise termomecânica (TMA / dilatometria) da amostra "${sampleName}" (comprimento inicial L₀ = ${fmtPt(tma.initialLengthMm, 2)} mm) foi processada no software PlotMat entre ${fmtPt(t0, 0)} e ${fmtPt(t1, 0)} °C${p.smoothing.enabled ? ` com filtro de Savitzky–Golay (janela de ${p.smoothing.windowSize} pontos e polinômio de ordem ${p.smoothing.polyOrder})` : ''}.`,
    );
    sentences.push(
      `Na janela de ${fmtPt(tma.cteRangeC[0], 0)} a ${fmtPt(tma.cteRangeC[1], 0)} °C, o coeficiente de expansão térmica linear secante (ASTM E831) foi α_sec = ${fmtPt(tma.alphaSecantPpmPerC, 2)} × 10⁻⁶ °C⁻¹, enquanto o ajuste linear por mínimos quadrados forneceu α_OLS = ${fmtPt(tma.alphaOlsPpmPerC, 2)} ± ${fmtPt(tma.alphaOlsStandardError, 2)} × 10⁻⁶ °C⁻¹ (R² = ${fmtPt(tma.cteOlsR2, 4)}).`,
    );
    if (tma.glassTransition) {
      const tg = tma.glassTransition;
      sentences.push(
        `A temperatura de transição vítrea determinada pela interseção das retas lineares pré e pós-transição (ASTM E1545 / ISO 11359-2) foi T_g = ${fmtPt(tg.tgC, 1)} ${formatTmaTgUncertainty(tg.sigmaTgC)} °C, com α₁ = ${fmtPt(tg.preFit.alphaPpmPerC, 1)} × 10⁻⁶ °C⁻¹ (R² = ${fmtPt(tg.preFit.r2, 4)}) no estado vítreo e α₂ = ${fmtPt(tg.postFit.alphaPpmPerC, 1)} × 10⁻⁶ °C⁻¹ (R² = ${fmtPt(tg.postFit.r2, 4)}) no estado borrachoso (Δα = ${fmtPt(tg.deltaAlphaPpmPerC, 1)} × 10⁻⁶ °C⁻¹).`,
      );
    }
  } else if (result.mode === 'dta' && result.dta) {
    const dta = result.dta;
    const t0 = dta.temperatureC[0];
    const t1 = dta.temperatureC[dta.temperatureC.length - 1];
    const unit = formatDtaUnit(dta.signalUnit);
    sentences.push(
      `O termograma de análise térmica diferencial (DTA) da amostra "${sampleName}" (sinal em ${unit}, convenção ${dta.exoDirection === 'exo_up' ? 'exotérmico para cima' : 'exotérmico para baixo'}) foi processado no software PlotMat entre ${fmtPt(t0, 0)} e ${fmtPt(t1, 0)} °C.`,
    );
    if (dta.tgStep) {
      sentences.push(
        `Identificou-se um degrau de transição vítrea na linha de base em T_g,mid = ${fmtPt(dta.tgStep.tgMidC, 1)} °C (faixa ${fmtPt(dta.tgStep.tgOnsetC, 1)}–${fmtPt(dta.tgStep.tgEndC, 1)} °C).`,
      );
    }
    if (dta.events.length > 0) {
      const evSummary = dta.events
        .map(
          (ev) =>
            `${ev.type === 'exothermic' ? 'exotérmico' : 'endotérmico'} (T_onset = ${fmtPt(ev.tOnsetC, 1)} °C, T_pico = ${fmtPt(ev.tPeakC, 1)} °C)`,
        )
        .join('; ');
      sentences.push(
        `Foram caracterizados ${dta.events.length} evento(s) térmico(s) segundo a norma ASTM E794: ${evSummary}. As áreas integradas dos picos DTA foram reportadas em caráter semi-quantitativo.`,
      );
    }
  }

  return sentences.join(' ');
}

/**
 * Tabela detalhada de resultados (Word/Excel TSV e LaTeX booktabs).
 */
export function buildTmaDtaDetailsTableData(
  sampleName: string,
  result: TmaDtaResult,
): ScientificTableData {
  if (result.mode === 'tma' && result.tma) {
    const tma = result.tma;
    const rows: string[][] = [
      ['Comprimento inicial', 'L₀', fmtPt(tma.initialLengthMm, 2), 'mm'],
      [
        'Faixa do CTE médio',
        'T₁–T₂',
        `${fmtPt(tma.cteRangeC[0], 1)}–${fmtPt(tma.cteRangeC[1], 1)}`,
        '°C',
      ],
      [
        'CTE Secante (ASTM E831)',
        'α_sec',
        fmtPt(tma.alphaSecantPpmPerC, 2),
        '10⁻⁶ °C⁻¹',
      ],
      [
        'CTE OLS',
        'α_OLS',
        `${fmtPt(tma.alphaOlsPpmPerC, 2)} ± ${fmtPt(tma.alphaOlsStandardError, 2)}`,
        '10⁻⁶ °C⁻¹',
      ],
      ['Linearidade CTE (OLS)', 'R²', fmtPt(tma.cteOlsR2, 5), '—'],
    ];
    if (tma.glassTransition) {
      const tg = tma.glassTransition;
      rows.push(
        [
          'Transição Vítrea (ASTM E1545)',
          'T_g',
          `${fmtPt(tg.tgC, 1)} ${formatTmaTgUncertainty(tg.sigmaTgC)}`,
          '°C',
        ],
        [
          `CTE Vítreo (${fmtPt(tg.preFit.rangeC[0], 0)}–${fmtPt(tg.preFit.rangeC[1], 0)} °C)`,
          'α₁',
          `${fmtPt(tg.preFit.alphaPpmPerC, 2)} (R²=${fmtPt(tg.preFit.r2, 4)})`,
          '10⁻⁶ °C⁻¹',
        ],
        [
          `CTE Borrachoso (${fmtPt(tg.postFit.rangeC[0], 0)}–${fmtPt(tg.postFit.rangeC[1], 0)} °C)`,
          'α₂',
          `${fmtPt(tg.postFit.alphaPpmPerC, 2)} (R²=${fmtPt(tg.postFit.r2, 4)})`,
          '10⁻⁶ °C⁻¹',
        ],
        [
          'Variação de CTE (α₂ − α₁)',
          'Δα',
          fmtPt(tg.deltaAlphaPpmPerC, 2),
          '10⁻⁶ °C⁻¹',
        ],
        [
          'Razão α₂ / α₁',
          'α₂/α₁',
          tg.alphaRatio !== null ? fmtPt(tg.alphaRatio, 2) : '—',
          'adimensional',
        ],
      );
    }

    return {
      caption: `Resultados de Análise Termomecânica (TMA) — ${sampleName}`,
      label: 'tab:tma-resultados',
      headers: ['Grandeza', 'Símbolo', 'Valor', 'Unidade'],
      alignments: ['l', 'c', 'r', 'l'],
      rows,
      notes: [
        'CTE calculado conforme ASTM E831 e ISO 11359-2; T_g por interseção de duas retas lineares conforme ASTM E1545.',
      ],
    };
  }

  // Modo DTA
  const dta = result.dta;
  const unit = dta ? formatDtaUnit(dta.signalUnit) : 'µV';
  const areaUnit = dta ? formatDtaAreaUnit(dta.signalUnit) : 'µV·°C';
  const rows = (dta?.events ?? []).map((ev, idx) => [
    String(idx + 1),
    ev.type === 'exothermic' ? 'Exotérmico' : 'Endotérmico',
    fmtPt(ev.tStartC, 1),
    fmtPt(ev.tOnsetC, 1),
    fmtPt(ev.tPeakC, 1),
    fmtPt(ev.tEndsetC, 1),
    fmtPt(ev.amplitude, 2),
    fmtPt(ev.relativeArea, 1),
  ]);

  return {
    caption: `Eventos térmicos detectados em DTA — ${sampleName}`,
    label: 'tab:dta-eventos',
    headers: [
      '#',
      'Natureza',
      'T_início (°C)',
      'T_onset (°C)',
      'T_pico (°C)',
      'T_endset (°C)',
      `Amplitude (${unit})`,
      `Área rel. (${areaUnit})`,
    ],
    alignments: ['r', 'l', 'r', 'r', 'r', 'r', 'r', 'r'],
    rows,
    notes: [
      'T_onset e T_endset determinados por interseção tangente-base (ASTM E794). Em DTA, a área integrada é semi-quantitativa (não corresponde diretamente a ΔH em J/g sem calibração calorimétrica).',
    ],
  };
}
