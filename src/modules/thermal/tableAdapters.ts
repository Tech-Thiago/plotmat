import type { ScientificTableData } from '../../core/export/tableExport.ts';
import type { ThermalDscEventType, ThermalResult } from './schema.ts';

function fmtPt(value: number, decimals: number): string {
  return value.toFixed(decimals).replace('.', ',');
}

function fmtOptPt(
  value: number | null | undefined,
  decimals: number,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '—';
  }
  return fmtPt(value, decimals);
}

const DSC_EVENT_TYPE_PT: Record<ThermalDscEventType, string> = {
  endothermic: 'Endotérmico',
  exothermic: 'Exotérmico',
};

const DSC_ROLE_PT: Record<string, string> = {
  melting: 'Fusão (Tm)',
  cold_crystallization: 'Cristalização a frio (Tcc)',
  crystallization: 'Cristalização (Tc)',
  reaction_or_other: 'Evento térmico',
};

/**
 * Formata a tabela de etapas de decomposição TGA/DTG (`Etapa`, `T_início`, `T_onset`,
 * `T_máx DTG`, `T_fim`, `Δm (%)`, `Δm (mg)`, `|DTG|_máx`) pronta para Word/Excel/LaTeX.
 */
export function buildTgaStepsTableData(
  sampleName: string,
  result: ThermalResult,
): ScientificTableData {
  const tga = result.tga;
  const rows: string[][] = tga
    ? tga.steps.map((step) => [
        String(step.index),
        fmtPt(step.tStartC, 1),
        fmtPt(step.tOnsetC, 1),
        fmtPt(step.tPeakDtgC, 1),
        fmtPt(step.tEndC, 1),
        fmtPt(step.massLossPct, 2),
        fmtOptPt(step.massLossMg, 3),
        fmtPt(step.maxRatePctPerC, 3),
      ])
    : [];

  const notes: string[] = [];
  if (tga) {
    notes.push(
      `Unidade de entrada: ${tga.detectedMassUnit === 'mg' ? 'mg (normalizada por m₀)' : '%'}; janela DTG Savitzky-Golay = ${result.resolvedParams.dtgWindowSize} pts.`,
    );
    notes.push(
      `Estabilidade térmica: T_5% = ${fmtOptPt(tga.t5PctC, 1)} °C; T_10% = ${fmtOptPt(tga.t10PctC, 1)} °C; T_50% = ${fmtOptPt(tga.t50PctC, 1)} °C; resíduo final = ${fmtPt(tga.residualMassPct, 2)}%.`,
    );
  }

  return {
    caption: `Etapas de decomposição térmica (TGA / DTG) — ${sampleName}`,
    label: 'tab:tga-etapas',
    headers: [
      'Etapa',
      'T_início (°C)',
      'T_onset (°C)',
      'T_máx DTG (°C)',
      'T_fim (°C)',
      'Δm (%)',
      'Δm (mg)',
      '|DTG|_máx (%/°C)',
    ],
    alignments: ['r', 'r', 'r', 'r', 'r', 'r', 'r', 'r'],
    rows,
    notes,
  };
}

/**
 * Gera tabela resumo das grandezas globais obtidas na análise Termogravimétrica (TGA/DTG).
 */
export function buildTgaSummaryTableData(
  sampleName: string,
  result: ThermalResult,
): ScientificTableData {
  const tga = result.tga;
  const rows: string[][] = tga
    ? [
        [
          'Unidade detectada na entrada',
          'Modo',
          tga.detectedMassUnit === 'mg' ? 'Massa (mg)' : 'Massa (%)',
          '—',
        ],
        [
          'Massa inicial (se em mg)',
          'm₀',
          fmtOptPt(tga.initialMassMg, 3),
          'mg',
        ],
        ['Massa final (se em mg)', 'm_f', fmtOptPt(tga.finalMassMg, 3), 'mg'],
        ['Temperatura a 5% de perda', 'T_5%', fmtOptPt(tga.t5PctC, 1), '°C'],
        ['Temperatura a 10% de perda', 'T_10%', fmtOptPt(tga.t10PctC, 1), '°C'],
        ['Temperatura a 50% de perda', 'T_50%', fmtOptPt(tga.t50PctC, 1), '°C'],
        [
          'Perda total de massa',
          'Δm_total',
          fmtPt(tga.totalMassLossPct, 2),
          '%',
        ],
        ['Resíduo final', 'm_res', fmtPt(tga.residualMassPct, 2), '%'],
        ['Etapas registradas', 'N_etapas', String(tga.steps.length), '—'],
      ]
    : [];

  return {
    caption: `Resumo da análise termogravimétrica (TGA / DTG) — ${sampleName}`,
    label: 'tab:tga-resumo',
    headers: ['Grandeza', 'Símbolo', 'Valor', 'Unidade'],
    alignments: ['l', 'c', 'r', 'l'],
    rows,
    notes: [
      `Total de pontos válidos processados: ${result.pointCount}; perda mínima por etapa: ${fmtPt(result.resolvedParams.minStepMassLossPct, 1)}%.`,
    ],
  };
}

/**
 * Formata a tabela consolidada de eventos térmicos DSC (transições vítreas Tg e picos Tc/Tcc/Tm)
 * pronta para cópia em Word/Excel (`TSV`) ou LaTeX (`booktabs`).
 */
export function buildDscEventsTableData(
  sampleName: string,
  result: ThermalResult,
): ScientificTableData {
  const dsc = result.dsc;
  const rows: string[][] = [];

  if (dsc) {
    for (const tg of dsc.glassTransitions) {
      rows.push([
        'Transição vítrea (Tg)',
        'Endotérmico (degrau)',
        fmtPt(tg.tOnsetC, 1),
        fmtPt(tg.tMidC, 1),
        fmtPt(tg.tEndC, 1),
        '—',
        '—',
        fmtOptPt(tg.deltaCpJPerGC, 3),
      ]);
    }

    for (const peak of dsc.peaks) {
      rows.push([
        DSC_ROLE_PT[peak.role] ?? `Pico #${peak.index}`,
        DSC_EVENT_TYPE_PT[peak.type],
        fmtPt(peak.tOnsetC, 1),
        fmtPt(peak.tPeakC, 1),
        fmtPt(peak.tEndsetC, 1),
        fmtOptPt(peak.enthalpyJPerG, 2),
        fmtOptPt(peak.enthalpyAbsJPerG, 2),
        '—',
      ]);
    }
  }

  const notes: string[] = [];
  if (dsc) {
    notes.push(
      `Convenção: ${dsc.convention === 'exo_up' ? 'Exotérmico para cima (exo-up)' : 'Exotérmico para baixo (exo-down)'}; unidade efetiva: ${dsc.effectiveUnit}; taxa β = ${fmtPt(result.resolvedParams.heatingRateCPerMin, 1)} °C/min.`,
    );
    if (dsc.crystallinity) {
      notes.push(
        `Grau de cristalinidade Xc = ${fmtPt(dsc.crystallinity.crystallinityPct, 1)}% (ΔHm° = ${fmtPt(dsc.crystallinity.enthalpy100JPerG, 1)} J/g; |ΔHm| = ${fmtPt(dsc.crystallinity.meltingEnthalpyJPerG, 2)} J/g; |ΔHcc| = ${fmtPt(dsc.crystallinity.coldCrystallizationEnthalpyJPerG, 2)} J/g).`,
      );
    }
  }

  return {
    caption: `Eventos térmicos caracterizados por DSC — ${sampleName}`,
    label: 'tab:dsc-eventos',
    headers: [
      'Evento',
      'Natureza',
      'T_onset (°C)',
      'T_pico / T_mid (°C)',
      'T_endset (°C)',
      'ΔH (J/g)',
      '|ΔH| (J/g)',
      'ΔCp (J/g·°C)',
    ],
    alignments: ['l', 'l', 'r', 'r', 'r', 'r', 'r', 'r'],
    rows,
    notes,
  };
}

/**
 * Gera tabela resumo com parâmetros globais da análise DSC (Tg, Tc/Tm, ΔH e Xc%).
 */
export function buildDscSummaryTableData(
  sampleName: string,
  result: ThermalResult,
): ScientificTableData {
  const dsc = result.dsc;
  const rows: string[][] = [];

  if (dsc) {
    const mainMelt = dsc.peaks
      .filter((p) => p.type === 'endothermic')
      .sort(
        (a, b) => (b.enthalpyAbsJPerG ?? 0) - (a.enthalpyAbsJPerG ?? 0),
      )[0];
    const mainCryst = dsc.peaks.find((p) => p.type === 'exothermic');

    rows.push([
      'Convenção / Unidade efetiva',
      '—',
      `${dsc.convention} (${dsc.effectiveUnit})`,
      '—',
    ]);
    rows.push([
      'Taxa de aquecimento',
      'β',
      fmtPt(result.resolvedParams.heatingRateCPerMin, 1),
      '°C/min',
    ]);
    rows.push([
      'Transição vítrea (ponto médio)',
      'Tg_mid',
      fmtOptPt(dsc.primaryTg?.tMidC, 1),
      '°C',
    ]);
    rows.push([
      'Variação de capacidade calorífica',
      'ΔCp',
      fmtOptPt(dsc.primaryTg?.deltaCpJPerGC, 3),
      'J/(g·°C)',
    ]);
    rows.push([
      'Pico exotérmico principal',
      'Tc / Tcc',
      fmtOptPt(mainCryst?.tPeakC, 1),
      '°C',
    ]);
    rows.push([
      'Entalpia exotérmica',
      '|ΔHc|',
      fmtOptPt(mainCryst?.enthalpyAbsJPerG, 2),
      'J/g',
    ]);
    rows.push([
      'Pico endotérmico principal (Fusão)',
      'Tm',
      fmtOptPt(mainMelt?.tPeakC, 1),
      '°C',
    ]);
    rows.push([
      'Entalpia de fusão',
      '|ΔHm|',
      fmtOptPt(mainMelt?.enthalpyAbsJPerG, 2),
      'J/g',
    ]);
    rows.push([
      'Grau de cristalinidade',
      'Xc',
      fmtOptPt(dsc.crystallinity?.crystallinityPct, 1),
      '%',
    ]);
  }

  return {
    caption: `Resumo da análise calorimétrica por DSC — ${sampleName}`,
    label: 'tab:dsc-resumo',
    headers: ['Grandeza', 'Símbolo', 'Valor', 'Unidade'],
    alignments: ['l', 'c', 'r', 'l'],
    rows,
    notes: [`Total de pontos válidos processados: ${result.pointCount}.`],
  };
}
