import { describe, expect, it } from 'vitest';
import {
  assayGroupToViscometryInput,
  ASTM_D1200_FORD_CUPS,
  buildViscometryComparisonLatex,
  buildViscometryComparisonTsv,
  buildViscometryDetailsLatex,
  buildViscometryDetailsTsv,
  buildViscometryMaterialsMethodsText,
  buildViscometryProcessedCsv,
  computeFordCupKinematicCSt,
  computeViscometry,
  splitViscometryAppCsv,
  VISCOMETRY_SAMPLE_PRESETS,
  viscometryModule,
} from './index.ts';

const APP_CSV_HEADER =
  'Data/Hora;Amostra/Lote;Peça (ID);Peça (Descrição);Norma;Densidade (g/cm³);Tempo de Escoamento (s);Viscosidade Cinemática (cSt);Viscosidade Dinâmica (cP);Temperatura (°C);Observação;Fixado';

describe('viscometry — parser multi-ensaio (splitViscometryAppCsv)', () => {
  it('separa CSV com 2 lotes e orifícios diferentes (Resina A Copo 4 + Solvente B Copo 3)', () => {
    const preset3 = VISCOMETRY_SAMPLE_PRESETS[2];
    expect(preset3.rawCsv).toBeDefined();

    const parsed = splitViscometryAppCsv(preset3.rawCsv!, preset3.fileName);
    expect(parsed.format).toBe('app_viscometer');
    expect(parsed.groups).toHaveLength(2);

    const [g1, g2] = parsed.groups;
    expect(g1.sampleLot).toBe('Resina A');
    expect(g1.fordCupOrifice).toBe('4');
    expect(g1.label).toBe('Resina A (Copo nº 4)');
    expect(g1.totalRows).toBe(4);
    expect(g1.hasPinnedColumn).toBe(true);
    expect(g1.pinnedCount).toBe(3);

    expect(g2.sampleLot).toBe('Solvente B');
    expect(g2.fordCupOrifice).toBe('3');
    expect(g2.label).toBe('Solvente B (Copo nº 3)');
    expect(g2.totalRows).toBe(4);
    expect(g2.pinnedCount).toBe(4);
  });

  it('mantém 1 grupo com o nome do arquivo quando não há Amostra/Lote e todas as linhas são da mesma data e orifício', () => {
    const csv = [
      '\uFEFF' + APP_CSV_HEADER,
      '27/11/2026 10:00:00;;4;Copo Ford nº 4;ASTM D1200;1,000;45,0;155,96;155,96;25,0;;Sim',
      '27/11/2026 10:05:00;;4;Copo Ford nº 4;ASTM D1200;1,000;45,4;157,50;157,50;25,1;;Sim',
      '27/11/2026 10:10:00;;4;Copo Ford nº 4;ASTM D1200;1,000;44,8;155,19;155,19;24,9;;Não',
    ].join('\n');

    const parsed = splitViscometryAppCsv(csv, 'medicoes_dia.csv');
    expect(parsed.groups).toHaveLength(1);
    expect(parsed.groups[0].label).toBe('medicoes_dia.csv');
    expect(parsed.groups[0].fordCupOrifice).toBe('4');
    expect(parsed.groups[0].pinnedCount).toBe(2);
  });

  it('separa em 2 grupos quando não há Amostra/Lote e existem 2 datas distintas', () => {
    const csv = [
      APP_CSV_HEADER,
      '27/11/2026 10:00:00;;4;Copo Ford nº 4;ASTM D1200;1,000;45,0;155,96;155,96;25,0;;Sim',
      '28/11/2026 11:00:00;;4;Copo Ford nº 4;ASTM D1200;1,000;46,0;159,81;159,81;25,0;;Sim',
    ].join('\n');

    const parsed = splitViscometryAppCsv(csv, 'historico.csv');
    expect(parsed.groups).toHaveLength(2);
    expect(parsed.groups[0].label).toBe('historico.csv — 27/11/2026 (Copo nº 4)');
    expect(parsed.groups[1].label).toBe('historico.csv — 28/11/2026 (Copo nº 4)');
  });

  it('filtra apenas linhas Fixado = Sim quando onlyPinned = true', () => {
    const preset3 = VISCOMETRY_SAMPLE_PRESETS[2];
    const parsed = splitViscometryAppCsv(preset3.rawCsv!, preset3.fileName);
    const resinGroup = parsed.groups[0]; // 4 linhas, 3 fixadas

    const allRes = computeViscometry(assayGroupToViscometryInput(resinGroup), {
      fordCupOrifice: '4',
      onlyPinned: false,
    });
    expect(allRes.pointCount).toBe(4);
    expect(allRes.filteredOutPinnedCount).toBe(0);

    const pinnedRes = computeViscometry(
      assayGroupToViscometryInput(resinGroup),
      {
        fordCupOrifice: '4',
        onlyPinned: true,
      },
    );
    expect(pinnedRes.pointCount).toBe(3);
    expect(pinnedRes.filteredOutPinnedCount).toBe(1);
  });

  it('lê CSV tabular simples de 2 colunas (Temperatura;Viscosidade) sem quebrar', () => {
    const simpleCsv = [
      'Temperatura (°C);Viscosidade (cP)',
      '20,0;120,5',
      '30,0;82,3',
      '40,0;58,1',
    ].join('\n');

    const parsed = splitViscometryAppCsv(simpleCsv, 'simples.csv');
    expect(parsed.format).toBe('simple_tabular');
    expect(parsed.groups).toHaveLength(1);
    expect(parsed.groups[0].totalRows).toBe(3);

    const res = computeViscometry(assayGroupToViscometryInput(parsed.groups[0]), {
      fordCupOrifice: 'none',
      inputType: 'dynamic_cP',
    });
    expect(res.pointCount).toBe(3);
    expect(res.arrheniusValid).toBe(true);
  });
});

describe('viscometry — auditoria crítica ASTM D1200 & qualidade experimental', () => {
  it('audita CSV real crítico (t ≈ 5,3–5,76 s, T = 26,8–29,1 °C, Copo nº 4)', () => {
    const cup4 = ASTM_D1200_FORD_CUPS['4'];
    const rows = [
      { t: 5.3, temp: 29.1 },
      { t: 5.52, temp: 27.9 },
      { t: 5.76, temp: 26.8 },
    ];
    const csvLines = [
      APP_CSV_HEADER,
      ...rows.map((r, i) => {
        const nu = cup4.slope * (r.t - cup4.offsetS);
        const eta = nu * 1.0;
        return `27/11/2026 15:0${i}:00;Amostra Fina;4;Copo Ford nº 4;ASTM D1200;1,000;${r.t.toFixed(2).replace('.', ',')};${nu.toFixed(2).replace('.', ',')};${eta.toFixed(2).replace('.', ',')};${r.temp.toFixed(1).replace('.', ',')};;Sim`;
      }),
    ].join('\n');

    const parsed = splitViscometryAppCsv(csvLines, 'real_critico.csv');
    const result = computeViscometry(
      assayGroupToViscometryInput(parsed.groups[0]),
      {
        fordCupOrifice: '4',
        inputType: 'dynamic_cP',
      },
    );

    const codes = result.warnings.map((w) => w.code);
    expect(codes).toContain('VISCOMETRY_OUT_OF_ASTM_RANGE');
    expect(codes).toContain('VISCOMETRY_TEMP_DRIFT_REPLICATES');
    expect(codes).toContain('VISCOMETRY_HIGH_CV');
    expect(result.verdict).toBe('critico');
    expect(result.arrheniusValid).toBe(false);
    expect(result.arrhenius).toBeNull();
    expect(result.astmCompliance.belowRangeCount).toBe(3);
    expect(result.astmCompliance.recommendedOrifice).toBe('below_cup_1');
  });

  it('sinaliza VISCOMETRY_UNPHYSICAL_TIME e VISCOMETRY_LOW_REPLICATES em ensaio curto com t ≤ t₀', () => {
    const res = computeViscometry(
      {
        rawTemp: [25.0, 25.1],
        rawValue: [4.2, 4.49],
        rawEffluxTimeS: [4.2, 4.49],
      },
      {
        inputType: 'efflux_time_s',
        fordCupOrifice: '4',
      },
    );

    const codes = res.warnings.map((w) => w.code);
    expect(codes).toContain('VISCOMETRY_UNPHYSICAL_TIME');
    expect(codes).toContain('VISCOMETRY_LOW_REPLICATES');
    expect(res.astmCompliance.unphysicalCount).toBe(2);
    expect(res.verdict).toBe('critico');
  });

  it('detecta outlier em 5 replicatas isotérmicas com 1 ponto discrepante', () => {
    const cup4 = ASTM_D1200_FORD_CUPS['4'];
    const times = [48.1, 48.3, 48.0, 48.2, 62.5];
    const temps = [25.0, 25.05, 24.95, 25.0, 25.02];

    const res = computeViscometry(
      {
        rawTemp: temps,
        rawValue: times.map((t) => computeFordCupKinematicCSt('4', t)),
        rawEffluxTimeS: times,
        rawKinematicCSt: times.map((t) => computeFordCupKinematicCSt('4', t)),
        rawDynamicCp: times.map((t) => cup4.slope * (t - cup4.offsetS)),
      },
      {
        inputType: 'dynamic_cP',
        fordCupOrifice: '4',
        defaultDensityGCm3: 1.0,
      },
    );

    const codes = res.warnings.map((w) => w.code);
    expect(codes).toContain('VISCOMETRY_OUTLIER_DETECTED');
    expect(res.outlierIndices).toHaveLength(1);
    const outlierPt = res.points[res.outlierIndices[0]];
    expect(outlierPt.effluxTimeS).toBeCloseTo(62.5, 2);
    expect(outlierPt.isOutlier).toBe(true);
  });

  it('dispara VISCOMETRY_FORMULA_MISMATCH quando ν do CSV diverge > 5% da equação ASTM D1200', () => {
    // Copo nº 4 a t = 50 s → ν_ASTM = 3,85 * (50 - 4,49) = 175,21 cSt
    // Reportamos 220 cSt (~25,6% de erro)
    const res = computeViscometry(
      {
        rawTemp: [25.0, 25.0, 25.0],
        rawValue: [220, 221, 219],
        rawEffluxTimeS: [50.0, 50.1, 49.9],
        rawKinematicCSt: [220, 221, 219],
        rawDynamicCp: [220, 221, 219],
      },
      {
        inputType: 'dynamic_cP',
        fordCupOrifice: '4',
        defaultDensityGCm3: 1.0,
      },
    );

    const codes = res.warnings.map((w) => w.code);
    expect(codes).toContain('VISCOMETRY_FORMULA_MISMATCH');
    expect(res.formulaConsistency.isConsistent).toBe(false);
    expect(res.formulaConsistency.maxRelativeErrorPct ?? 0).toBeGreaterThan(20);
  });
});

describe('viscometry — Arrhenius, presets e exportações', () => {
  it('recupera E_a = 32,0 kJ/mol (< 1% erro, R² > 0,999) e emite aviso de extrapolação em T_ref = 5 °C', () => {
    const preset1 = VISCOMETRY_SAMPLE_PRESETS[0];
    const resNominal = computeViscometry(
      { rows: preset1.rows, sampleName: preset1.name },
      preset1.recommendedParams,
    );

    expect(resNominal.verdict).toBe('conforme');
    expect(resNominal.arrheniusValid).toBe(true);
    expect(resNominal.arrhenius).not.toBeNull();
    expect(resNominal.arrhenius!.r2).toBeGreaterThan(0.999);
    const relErrPct =
      (Math.abs(resNominal.arrhenius!.activationEnergyKjMol - 32.0) / 32.0) *
      100;
    expect(relErrPct).toBeLessThan(1.0);
    expect(resNominal.arrhenius!.isExtrapolation).toBe(false);

    // Extrapolação em T_ref = 5 °C (15 °C abaixo de T_min = 20 °C)
    const resExtrap = computeViscometry(
      { rows: preset1.rows, sampleName: preset1.name },
      { ...preset1.recommendedParams, referenceTempC: 5.0 },
    );
    expect(resExtrap.arrheniusValid).toBe(true);
    expect(resExtrap.arrhenius!.isExtrapolation).toBe(true);
    expect(resExtrap.warnings.map((w) => w.code)).toContain(
      'VISCOMETRY_ARRHENIUS_EXTRAPOLATION',
    );
  });

  it('valida preset 2 (Replicatas Isotérmicas) com selo Conforme e CV < 1,5%', () => {
    const preset2 = VISCOMETRY_SAMPLE_PRESETS[1];
    const res = viscometryModule.compute(
      { rows: preset2.rows, sampleName: preset2.name },
      preset2.recommendedParams,
    );

    expect(res.verdict).toBe('conforme');
    expect(res.isNearlyIsothermal).toBe(true);
    expect(res.arrheniusValid).toBe(false);
    expect(res.cvViscosityPct ?? 99).toBeLessThan(1.5);
    expect(res.astmCompliance.isCompliant).toBe(true);
  });

  it('gera exportações CSV #, TSV, LaTeX e Materiais e Métodos sem undefined/NaN', () => {
    const preset1 = VISCOMETRY_SAMPLE_PRESETS[0];
    const preset2 = VISCOMETRY_SAMPLE_PRESETS[1];

    const res1 = computeViscometry(
      { rows: preset1.rows, sampleName: 'Glicerina 70%' },
      preset1.recommendedParams,
    );
    const res2 = computeViscometry(
      { rows: preset2.rows, sampleName: 'Resina Controle' },
      preset2.recommendedParams,
    );

    const csv = buildViscometryProcessedCsv('Glicerina 70%', res1, 'pt-BR');
    const tsv = buildViscometryDetailsTsv('Glicerina 70%', res1);
    const latex = buildViscometryDetailsLatex('Glicerina 70%', res1);
    const compTsv = buildViscometryComparisonTsv([
      { sampleName: 'Glicerina 70%', result: res1 },
      { sampleName: 'Resina Controle', result: res2 },
    ]);
    const compLatex = buildViscometryComparisonLatex([
      { sampleName: 'Glicerina 70%', result: res1 },
      { sampleName: 'Resina Controle', result: res2 },
    ]);
    const methodsText = buildViscometryMaterialsMethodsText(
      'Glicerina 70%',
      res1,
    );

    for (const output of [csv, tsv, latex, compTsv, compLatex, methodsText]) {
      expect(output.length).toBeGreaterThan(50);
      expect(output).not.toContain('undefined');
      expect(output).not.toContain('NaN');
    }

    expect(csv.startsWith('# PlotMat')).toBe(true);
    expect(tsv).toContain('\t');
    expect(latex).toContain('\\toprule');
    expect(latex).toContain('\\bottomrule');
    expect(compLatex).toContain('Glicerina 70\\%');
    expect(methodsText).toContain('ASTM D1200');
    expect(methodsText).toContain('Arrhenius');
  });
});
