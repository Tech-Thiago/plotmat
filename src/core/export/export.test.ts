import { describe, expect, it } from 'vitest';
import {
  buildReplicatesTensileTableData,
  buildSingleTensileTableData,
  computeTensile,
  defaultTensileParams,
  tensileMethodology,
} from '../../modules/tensile/index.ts';
import {
  buildBatchResultsJson,
  buildLatexTable,
  buildProcessedDataCsv,
  buildReplicatesSummaryCsv,
  buildResultsJson,
  buildResultsSummaryCsv,
  buildTsvTable,
  computeCrc32,
  computePixelDimensions,
  escapeLatexCell,
  injectPngPhysChunk,
  readPngPhysChunk,
  type BatchSpecimenExportItem,
  type ExportMeta,
} from './index.ts';

function createDuctileSampleResult() {
  const strains = [0, 0.001, 0.002, 0.003, 0.006, 0.01, 0.015, 0.02, 0.03, 0.04, 0.05, 0.06, 0.08];
  const stresses = [0, 200, 400, 410, 440, 480, 496, 508, 520, 530, 536, 540, 500];
  return computeTensile(
    {
      inputMode: 'stress-strain',
      rawX: strains,
      rawY: stresses,
      xUnit: 'mm/mm',
      yUnit: 'MPa',
      sampleName: 'Aço Teste',
    },
    {
      ...defaultTensileParams,
      elasticRange: [0, 0.002],
    },
  );
}

function createBrittleSampleResult() {
  const strains = [0, 0.0005, 0.001, 0.0015];
  const stresses = [0, 70, 140, 210];
  return computeTensile(
    {
      inputMode: 'stress-strain',
      rawX: strains,
      rawY: stresses,
      xUnit: 'mm/mm',
      yUnit: 'MPa',
      sampleName: 'Cerâmica Teste',
    },
    {
      ...defaultTensileParams,
      elasticRange: [0, 0.0015],
    },
  );
}

const BASE_META: ExportMeta = {
  fileName: 'amostra_teste.csv',
  sampleName: 'Aço Teste',
  encoding: 'UTF-8',
  techniqueId: 'tensile',
  techniqueName: 'Ensaio de Tração',
  inputMode: 'stress-strain',
  methodology: tensileMethodology,
  exportedAt: '2026-11-30T21:00:00.000Z',
};

describe('core/export — computePixelDimensions', () => {
  it('calcula dimensões exatas em pixels para 300 e 600 DPI', () => {
    const dims600 = computePixelDimensions(85, 65, 600);
    expect(dims600.widthPx).toBe(2008);
    expect(dims600.heightPx).toBe(1535);

    const dims300 = computePixelDimensions(150, 100, 300);
    expect(dims300.widthPx).toBe(1772);
    expect(dims300.heightPx).toBe(1181);
  });

  it('rejeita dimensões ou DPI não positivos', () => {
    expect(() => computePixelDimensions(0, 65, 300)).toThrow(/maiores que zero/);
    expect(() => computePixelDimensions(85, -10, 600)).toThrow(/maiores que zero/);
    expect(() => computePixelDimensions(85, 65, 0)).toThrow(/maiores que zero/);
  });
});

describe('core/export — chunk pHYs (DPI físico real no PNG)', () => {
  function buildMinimalPng(): Uint8Array {
    // PNG 1x1 mínimo com assinatura + IHDR + IEND
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    const makeChunk = (type: string, data: number[]): number[] => {
      const len = data.length;
      const body = [
        type.charCodeAt(0),
        type.charCodeAt(1),
        type.charCodeAt(2),
        type.charCodeAt(3),
        ...data,
      ];
      const crc = computeCrc32(new Uint8Array(body));
      return [
        (len >>> 24) & 0xff,
        (len >>> 16) & 0xff,
        (len >>> 8) & 0xff,
        len & 0xff,
        ...body,
        (crc >>> 24) & 0xff,
        (crc >>> 16) & 0xff,
        (crc >>> 8) & 0xff,
        crc & 0xff,
      ];
    };
    const ihdr = makeChunk('IHDR', [
      0, 0, 0, 1, 0, 0, 0, 1, 8, 2, 0, 0, 0,
    ]);
    const iend = makeChunk('IEND', []);
    return new Uint8Array([...sig, ...ihdr, ...iend]);
  }

  it('insere chunk pHYs após IHDR com 11811 px/m (300 DPI) e 23622 px/m (600 DPI) e CRC32 válido', () => {
    const basePng = buildMinimalPng();

    const png300 = injectPngPhysChunk(basePng, 300);
    const phys300 = readPngPhysChunk(png300);
    expect(phys300).not.toBeNull();
    expect(phys300!.pixelsPerUnitX).toBe(11811);
    expect(phys300!.pixelsPerUnitY).toBe(11811);
    expect(phys300!.unitSpecifier).toBe(1);
    expect(phys300!.crcValid).toBe(true);

    const png600 = injectPngPhysChunk(png300, 600);
    const phys600 = readPngPhysChunk(png600);
    expect(phys600).not.toBeNull();
    expect(phys600!.pixelsPerUnitX).toBe(23622);
    expect(phys600!.pixelsPerUnitY).toBe(23622);
    expect(phys600!.unitSpecifier).toBe(1);
    expect(phys600!.crcValid).toBe(true);
    // Substituição não deve duplicar o chunk (mesmo tamanho de 300 e 600 DPI)
    expect(png600.length).toBe(png300.length);
  });
});

describe('core/export — CSV e JSON de dados e resultados', () => {
  it('gera CSV da curva tratada em pt-BR (BOM, ; e vírgula decimal) e en-US (, e ponto)', () => {
    const result = createDuctileSampleResult();

    const csvPt = buildProcessedDataCsv(result, { locale: 'pt-BR' });
    expect(csvPt.startsWith('\uFEFF')).toBe(true);
    const linesPt = csvPt.slice(1).trimEnd().split('\r\n');
    expect(linesPt).toHaveLength(1 + result.processedSeries.x.length);
    expect(linesPt[0]).toContain(';');
    expect(linesPt[0]).toContain('Deformacao_Verdadeira_mm_mm;Tensao_Verdadeira_MPa');
    expect(linesPt[2]).toBe('0,001000;0,1000;200,0000;200,0000;0,001000;200,2000');
    // Última linha é pós-UTS (0.08 -> 500 MPa após UTS 540 MPa) -> colunas verdadeiras vazias
    expect(linesPt[linesPt.length - 1].endsWith(';;')).toBe(true);

    const csvEn = buildProcessedDataCsv(result, { locale: 'en-US' });
    expect(csvEn.startsWith('\uFEFF')).toBe(false);
    const linesEn = csvEn.trimEnd().split('\r\n');
    expect(linesEn).toHaveLength(1 + result.processedSeries.x.length);
    expect(linesEn[0]).toContain(',');
    expect(linesEn[0]).toContain('True_strain_mm_mm,True_stress_MPa');
    expect(linesEn[2]).toBe('0.001000,0.1000,200.0000,200.0000,0.001000,200.2000');
    expect(linesEn[linesEn.length - 1].endsWith(',,')).toBe(true);
  });

  it('gera CSV de resumo de resultados para material dúctil e frágil', () => {
    const ductile = createDuctileSampleResult();
    const summaryPt = buildResultsSummaryCsv(ductile, BASE_META, {
      locale: 'pt-BR',
    });
    expect(summaryPt.startsWith('\uFEFF')).toBe(true);
    expect(summaryPt).toContain('Módulo de Elasticidade (Young);E;200,0000');
    expect(summaryPt).toContain('Limite de Resistência à Tração;σ_UTS;540,0000');
    expect(summaryPt).toContain('Módulo de Resiliência;U_r;');
    expect(summaryPt).toContain('Tensão Verdadeira no UTS;σ_v,UTS;572,4000');
    expect(summaryPt).toContain('Coeficiente de Resistência (Hollomon);K;');
    expect(summaryPt).toContain('Expoente de Encruamento (Hollomon);n;');
    expect(summaryPt).toContain('R² do Ajuste de Hollomon;R²_Hollomon;');

    const brittle = createBrittleSampleResult();
    const summaryBrittle = buildResultsSummaryCsv(
      brittle,
      { ...BASE_META, sampleName: 'Cerâmica Teste' },
      { locale: 'en-US' },
    );
    expect(summaryBrittle).toContain('Offset Yield Strength,σ_y,Not reached (brittle)');
    expect(summaryBrittle).toContain('Modulus of Resilience,U_r,Not reached (brittle)');
    expect(summaryBrittle).toContain('Strength Coefficient (Hollomon),K,N/A');
  });

  it('gera JSON completo estruturado para material dúctil (Hollomon + resiliência) e frágil', () => {
    const ductile = createDuctileSampleResult();
    const ductileJson = JSON.parse(
      buildResultsJson(
        ductile,
        { ...defaultTensileParams, elasticRange: [0, 0.002] },
        BASE_META,
      ),
    ) as {
      results: {
        trimmedPostFracturePoints: number;
        resilienceMJm3: number | null;
        trueUtsMPa: number;
        trueUniformStrain: number;
        hollomonFit: {
          kMPa: number;
          n: number;
          r2: number;
          pointCount: number;
        } | null;
      };
    };

    expect(ductileJson.results.trimmedPostFracturePoints).toBe(0);
    expect(ductileJson.results.resilienceMJm3).not.toBeNull();
    expect(ductileJson.results.trueUtsMPa).toBeCloseTo(540 * 1.06, 4);
    expect(ductileJson.results.trueUniformStrain).toBeCloseTo(Math.log(1.06), 6);
    expect(ductileJson.results.hollomonFit).not.toBeNull();
    expect(ductileJson.results.hollomonFit!.pointCount).toBeGreaterThanOrEqual(3);

    const brittle = createBrittleSampleResult();
    const jsonText = buildResultsJson(
      brittle,
      { ...defaultTensileParams, elasticRange: [0, 0.0015] },
      {
        ...BASE_META,
        sampleName: 'Cerâmica Teste',
        parserWarnings: [
          {
            level: 'info',
            code: 'ENCODING_FALLBACK_WIN1252',
            message: 'Decodificado em Windows-1252.',
          },
        ],
      },
    );

    const parsed = JSON.parse(jsonText) as {
      schemaVersion: string;
      application: string;
      metadata: { sampleName: string; techniqueId: string };
      fitQuality: { r2: number; pointCount: number };
      results: {
        youngsModulusGPa: number;
        yieldStrengthMPa: number | null;
        utsMPa: number;
        resilienceMJm3: number | null;
        hollomonFit: unknown;
      };
      warnings: { parser: unknown[]; analysis: unknown[] };
      methodology: { references: Array<{ code: string }> };
    };

    expect(parsed.schemaVersion).toBe('1.0.0');
    expect(parsed.application).toBe('PlotMat');
    expect(parsed.metadata.sampleName).toBe('Cerâmica Teste');
    expect(parsed.metadata.techniqueId).toBe('tensile');
    expect(parsed.fitQuality.pointCount).toBe(4);
    expect(parsed.results.youngsModulusGPa).toBeCloseTo(140, 6);
    expect(parsed.results.yieldStrengthMPa).toBeNull();
    expect(parsed.results.utsMPa).toBeCloseTo(210, 6);
    expect(parsed.results.resilienceMJm3).toBeNull();
    expect(parsed.results.hollomonFit).toBeNull();
    expect(parsed.warnings.parser).toHaveLength(1);
    expect(parsed.warnings.analysis.length).toBeGreaterThanOrEqual(1);
    expect(parsed.methodology.references.map((r) => r.code)).toContain('ASTM E8/E8M');
    expect(parsed.methodology.references.map((r) => r.code)).toContain('ASTM E646');
  });

  it('gera CSV comparativo de réplicas (pt-BR e en-US) e JSON de lote descontando amostra frágil e excluída', () => {
    const ductile1 = createDuctileSampleResult();
    const ductile2 = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: [0, 0.001, 0.002, 0.003, 0.006, 0.01, 0.015, 0.02, 0.03, 0.04, 0.05, 0.06, 0.08],
        rawY: [0, 210, 420, 430, 460, 500, 516, 528, 540, 550, 556, 560, 515],
        xUnit: 'mm/mm',
        yUnit: 'MPa',
        sampleName: 'Aço Teste CP02',
      },
      { ...defaultTensileParams, elasticRange: [0, 0.002] },
    );
    const brittle = createBrittleSampleResult();
    const excludedDuctile = createDuctileSampleResult();

    const batch: BatchSpecimenExportItem[] = [
      {
        id: 'sp-1',
        name: 'Aço CP01',
        fileName: 'aco_cp01.csv',
        color: '#0f172a',
        includeInStats: true,
        params: { ...defaultTensileParams, elasticRange: [0, 0.002] },
        result: ductile1,
      },
      {
        id: 'sp-2',
        name: 'Aço CP02',
        fileName: 'aco_cp02.csv',
        color: '#0072B2',
        includeInStats: true,
        params: { ...defaultTensileParams, elasticRange: [0, 0.002] },
        result: ductile2,
      },
      {
        id: 'sp-3',
        name: 'Cerâmica CP03',
        fileName: 'ceramica_cp03.csv',
        color: '#D55E00',
        includeInStats: true,
        params: { ...defaultTensileParams, elasticRange: [0, 0.0015] },
        result: brittle,
      },
      {
        id: 'sp-4',
        name: 'Outlier Excluído',
        fileName: 'outlier.csv',
        color: '#009E73',
        includeInStats: false,
        params: { ...defaultTensileParams, elasticRange: [0, 0.002] },
        result: excludedDuctile,
      },
    ];

    const csvPt = buildReplicatesSummaryCsv(batch, { locale: 'pt-BR' });
    expect(csvPt.startsWith('\uFEFF')).toBe(true);
    expect(csvPt).toContain('Aço CP01;aco_cp01.csv;Sim;');
    expect(csvPt).toContain('Outlier Excluído;outlier.csv;Não;');
    expect(csvPt).toContain('Módulo de Elasticidade (E);GPa;3;');
    expect(csvPt).toContain('Tensão de Escoamento (σ_0,2);MPa;2;');
    expect(csvPt).toContain('Coeficiente de Resistência (K);MPa;2;');

    const csvEn = buildReplicatesSummaryCsv(batch, { locale: 'en-US' });
    expect(csvEn.startsWith('\uFEFF')).toBe(false);
    expect(csvEn).toContain('Elastic Modulus (E),GPa,3,');
    expect(csvEn).toContain('Yield Strength (σ_0.2),MPa,2,');

    const batchJson = JSON.parse(
      buildBatchResultsJson(batch, { exportedAt: '2026-12-01T12:00:00.000Z' }),
    ) as {
      application: string;
      specimenCount: number;
      includedInStatsCount: number;
      specimens: Array<{ id: string; includeInStats: boolean }>;
      statistics: {
        youngsModulusGPa: { count: number; mean: number | null; sampleStdDev: number | null };
        yieldStrengthMPa: { count: number; mean: number | null };
        resilienceMJm3: { count: number };
        hollomonKMPa: { count: number };
        hollomonN: { count: number };
      };
    };

    expect(batchJson.application).toBe('PlotMat');
    expect(batchJson.specimenCount).toBe(4);
    expect(batchJson.includedInStatsCount).toBe(3);
    expect(batchJson.specimens).toHaveLength(4);
    expect(batchJson.statistics.youngsModulusGPa.count).toBe(3);
    expect(batchJson.statistics.youngsModulusGPa.mean).toBeCloseTo(
      (200 + 210 + 140) / 3,
      6,
    );
    expect(batchJson.statistics.youngsModulusGPa.sampleStdDev).not.toBeNull();
    expect(batchJson.statistics.yieldStrengthMPa.count).toBe(2);
    expect(batchJson.statistics.resilienceMJm3.count).toBe(2);
    expect(batchJson.statistics.hollomonKMPa.count).toBe(2);
    expect(batchJson.statistics.hollomonN.count).toBe(2);
  });
});

describe('core/export — Tabelas científicas LaTeX / TSV e adaptadores', () => {
  it('escapeLatexCell escapa caracteres reservados e converte símbolos Unicode sem duplo escape', () => {
    expect(escapeLatexCell('99,8% & #1_a')).toBe('99,8\\% \\& \\#1\\_a');
    expect(escapeLatexCell('201,4 ± 3,2')).toBe('201,4 $\\pm$ 3,2');
    expect(escapeLatexCell('MJ/m³')).toBe('MJ/m$^3$');
    expect(escapeLatexCell('mm²')).toBe('mm$^2$');
    expect(escapeLatexCell('σ₀,₂')).toBe('$\\sigma_{0,2}$');
    expect(escapeLatexCell('—')).toBe('---');
    expect(escapeLatexCell('R²')).toBe('R$^2$');
    expect(escapeLatexCell('a\\b')).toBe('a\\textbackslash{}b');
  });

  it('escapeLatexCell converte símbolos científicos Unicode usados nos módulos para comandos seguros em pdflatex', () => {
    expect(escapeLatexCell('2θ (°)')).toBe('2$\\theta$ ($^\\circ$)');
    expect(escapeLatexCell('d_hkl (Å)')).toBe('d\\_hkl (\\AA{})');
    expect(escapeLatexCell('ν\u0303 (cm⁻¹)')).toBe('$\\tilde{\\nu}$ (cm$^{-1}$)');
    expect(escapeLatexCell('λ ν Δ α η μ τ ω')).toBe(
      '$\\lambda$ $\\nu$ $\\Delta$ $\\alpha$ $\\eta$ $\\mu$ $\\tau$ $\\omega$',
    );
    expect(escapeLatexCell('1,5 × 10⁻³ − 2⁺')).toBe(
      '1,5 $\\times$ 10$^{-}$$^3$ $-$ 2$^{+}$',
    );
    expect(escapeLatexCell('I₀ I₁ I₂ I₃')).toBe('I$_0$ I$_1$ I$_2$ I$_3$');
    expect(escapeLatexCell('≤ ≥ ≈ → ↑ ↓')).toBe(
      '$\\leq$ $\\geq$ $\\approx$ $\\rightarrow$ $\\uparrow$ $\\downarrow$',
    );
  });

  it('buildLatexTable gera estrutura booktabs completa com legenda, label e nota de rodapé', () => {
    const latex = buildLatexTable({
      caption: 'Resumo 100% — Aço_1020',
      label: 'tab:teste',
      headers: ['Grandeza', 'Valor (MJ/m³)'],
      alignments: ['l', 'r'],
      rows: [
        ['Escoamento (σ₀,₂)', '310,5 ± 4,2'],
        ['Lacuna', '—'],
      ],
      notes: ['Norma ASTM E8 & E646.'],
    });

    expect(latex).toContain('\\begin{table}[htbp]');
    expect(latex).toContain('\\centering');
    expect(latex).toContain('\\caption{Resumo 100\\% --- Aço\\_1020}');
    expect(latex).toContain('\\label{tab:teste}');
    expect(latex).toContain('\\begin{tabular}{lr}');
    expect(latex).toContain('\\toprule');
    expect(latex).toContain('Grandeza & Valor (MJ/m$^3$) \\\\');
    expect(latex).toContain('\\midrule');
    expect(latex).toContain('Escoamento ($\\sigma_{0,2}$) & 310,5 $\\pm$ 4,2 \\\\');
    expect(latex).toContain('Lacuna & --- \\\\');
    expect(latex).toContain('\\bottomrule');
    expect(latex).toContain('\\par\\vspace{4pt}{\\footnotesize Nota: Norma ASTM E8 \\& E646.}');
    expect(latex).toContain('\\end{table}');
  });

  it('buildTsvTable separa colunas por tabulação e linhas por quebra simples mantendo pt-BR', () => {
    const tsv = buildTsvTable({
      caption: 'Teste',
      label: 'tab:tsv',
      headers: ['Propriedade', 'Valor'],
      rows: [
        ['Módulo\nElástico', '201,4 ± 3,2'],
        ['Energia', '12,34'],
      ],
    });

    const lines = tsv.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toBe('Propriedade\tValor');
    expect(lines[1]).toBe('Módulo Elástico\t201,4 ± 3,2');
    expect(lines[2]).toBe('Energia\t12,34');
  });

  it('buildSingleTensileTableData gera 4 colunas e preenche "—" em material frágil', () => {
    const brittle = createBrittleSampleResult();
    const table = buildSingleTensileTableData('Cerâmica Teste', brittle);

    expect(table.headers).toEqual(['Propriedade', 'Símbolo', 'Valor', 'Unidade']);
    expect(table.label).toBe('tab:tracao-resultados');
    expect(table.rows.length).toBe(11);

    const yieldRow = table.rows.find((r) => r[0].includes('Escoamento'));
    const resilienceRow = table.rows.find((r) => r[0].includes('Resiliência'));
    const kRow = table.rows.find((r) => r[1] === 'K');
    const nRow = table.rows.find((r) => r[1] === 'n');

    expect(yieldRow?.[2]).toBe('—');
    expect(resilienceRow?.[2]).toBe('—');
    expect(kRow?.[2]).toBe('—');
    expect(nRow?.[2]).toBe('—');
  });

  it('buildReplicatesTensileTableData contabiliza n válido correto e formata Média ± DP com amostra frágil', () => {
    const ductile1 = createDuctileSampleResult();
    const ductile2 = computeTensile(
      {
        inputMode: 'stress-strain',
        rawX: [0, 0.001, 0.002, 0.003, 0.006, 0.01, 0.015, 0.02, 0.03, 0.04, 0.05, 0.06, 0.08],
        rawY: [0, 210, 420, 430, 460, 500, 516, 528, 540, 550, 556, 560, 515],
        xUnit: 'mm/mm',
        yUnit: 'MPa',
        sampleName: 'Aço CP02',
      },
      { ...defaultTensileParams, elasticRange: [0, 0.002] },
    );
    const brittle = createBrittleSampleResult();

    const table = buildReplicatesTensileTableData([
      { name: 'CP01', includeInStats: true, result: ductile1 },
      { name: 'CP02', includeInStats: true, result: ductile2 },
      { name: 'Cerâmica', includeInStats: true, result: brittle },
    ]);

    expect(table.label).toBe('tab:tracao-estatistica');
    expect(table.caption).toContain('n = 3');

    const eRow = table.rows.find((r) => r[0].includes('(E)'));
    const yieldRow = table.rows.find((r) => r[0].includes('Escoamento'));
    const kRow = table.rows.find((r) => r[0].includes('(K)'));

    expect(eRow?.[2]).toBe('3');
    expect(eRow?.[3]).toContain(' ± ');
    expect(yieldRow?.[2]).toBe('2');
    expect(yieldRow?.[3]).toContain(' ± ');
    expect(kRow?.[2]).toBe('2');
  });
});
