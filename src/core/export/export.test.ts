import { describe, expect, it } from 'vitest';
import {
  computeTensile,
  defaultTensileParams,
  tensileMethodology,
} from '../../modules/tensile/index.ts';
import {
  buildProcessedDataCsv,
  buildResultsJson,
  buildResultsSummaryCsv,
  computePixelDimensions,
  type ExportMeta,
} from './index.ts';

function createDuctileSampleResult() {
  const strains = [0, 0.001, 0.002, 0.003, 0.006, 0.01];
  const stresses = [0, 200, 400, 410, 440, 480];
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

describe('core/export — CSV e JSON de dados e resultados', () => {
  it('gera CSV da curva tratada em pt-BR (BOM, ; e vírgula decimal) e en-US (, e ponto)', () => {
    const result = createDuctileSampleResult();

    const csvPt = buildProcessedDataCsv(result, { locale: 'pt-BR' });
    expect(csvPt.startsWith('\uFEFF')).toBe(true);
    const linesPt = csvPt.slice(1).trimEnd().split('\r\n');
    expect(linesPt).toHaveLength(1 + result.processedSeries.x.length);
    expect(linesPt[0]).toContain(';');
    expect(linesPt[2]).toBe('0,001000;0,1000;200,0000;200,0000');

    const csvEn = buildProcessedDataCsv(result, { locale: 'en-US' });
    expect(csvEn.startsWith('\uFEFF')).toBe(false);
    const linesEn = csvEn.trimEnd().split('\r\n');
    expect(linesEn).toHaveLength(1 + result.processedSeries.x.length);
    expect(linesEn[0]).toContain(',');
    expect(linesEn[2]).toBe('0.001000,0.1000,200.0000,200.0000');
  });

  it('gera CSV de resumo de resultados para material dúctil e frágil', () => {
    const ductile = createDuctileSampleResult();
    const summaryPt = buildResultsSummaryCsv(ductile, BASE_META, {
      locale: 'pt-BR',
    });
    expect(summaryPt.startsWith('\uFEFF')).toBe(true);
    expect(summaryPt).toContain('Módulo de Elasticidade (Young);E;200,0000');
    expect(summaryPt).toContain('Limite de Resistência à Tração;σ_UTS;480,0000');

    const brittle = createBrittleSampleResult();
    const summaryBrittle = buildResultsSummaryCsv(
      brittle,
      { ...BASE_META, sampleName: 'Cerâmica Teste' },
      { locale: 'en-US' },
    );
    expect(summaryBrittle).toContain('Offset Yield Strength,σ_y,Not reached (brittle)');
  });

  it('gera JSON completo estruturado inclusive para material frágil (yieldStrengthMPa null)', () => {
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
      results: { youngsModulusGPa: number; yieldStrengthMPa: number | null; utsMPa: number };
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
    expect(parsed.warnings.parser).toHaveLength(1);
    expect(parsed.warnings.analysis.length).toBeGreaterThanOrEqual(1);
    expect(parsed.methodology.references.map((r) => r.code)).toContain('ASTM E8/E8M');
  });
});
