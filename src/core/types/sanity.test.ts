import { scaleLinear } from 'd3-scale';
import { describe, expect, it } from 'vitest';
import type {
  AnalysisWarning,
  LinearFitResult,
  MethodologyDoc,
  ParsedTable,
  RawFilePreview,
  ResidualPoint,
  SeriesData,
  TechniqueModule,
} from './index.ts';
import {
  createTechniqueRegistry,
  getTechnique,
  listTechniques,
  techniqueRegistry,
} from '../../modules/registry.ts';
import { tensileModule } from '../../modules/tensile/index.ts';

describe('Sanidade dos contratos TypeScript e registro modular', () => {
  it('permite construir os contratos centrais com tipagem estrita', () => {
    const warning: AnalysisWarning = {
      level: 'warning',
      code: 'HEADER_LINES_SKIPPED',
      message: 'Foram ignoradas 2 linhas de cabeçalho instrumental.',
      lineNumber: 1,
    };

    const preview: RawFilePreview = {
      fileName: 'aco_1020.csv',
      fileSizeBytes: 1024,
      encoding: 'UTF-8',
      rawLines: ['Ensaio: Aço 1020', 'Deformação (mm/mm);Tensão (MPa)', '0,000;0,0'],
      totalLines: 3,
      headerMetadata: ['Ensaio: Aço 1020'],
      dataStartRowIndex: 1,
      detectedDelimiter: ';',
      detectedDecimalSeparator: ',',
      warnings: [warning],
    };

    const table: ParsedTable = {
      fileName: preview.fileName,
      columns: [
        { index: 0, name: 'Deformação', unit: 'mm/mm', values: [0, 0.001] },
        { index: 1, name: 'Tensão', unit: 'MPa', values: [0, 205] },
      ],
      rows: [
        [0, 0],
        [0.001, 205],
      ],
      rowCount: 2,
      headerMetadata: preview.headerMetadata,
      detectedDelimiter: preview.detectedDelimiter,
      detectedDecimalSeparator: preview.detectedDecimalSeparator,
      encoding: preview.encoding,
      warnings: preview.warnings,
    };

    const series: SeriesData = {
      id: 'cp-01',
      name: 'Corpo de Prova 01',
      x: table.columns[0].values,
      y: table.columns[1].values,
      xLabel: 'Deformação',
      yLabel: 'Tensão de Engenharia',
      xUnit: 'mm/mm',
      yUnit: 'MPa',
    };

    const residual: ResidualPoint = {
      x: 0.001,
      yObserved: 205,
      yPredicted: 205,
      residual: 0,
    };

    const fit: LinearFitResult = {
      slope: 205000,
      intercept: 0,
      slopeStandardError: 0,
      r2: 1,
      rmse: 0,
      residuals: [residual],
      range: [0, 0.001],
      pointCount: 2,
    };

    expect(preview.detectedDelimiter).toBe(';');
    expect(table.rowCount).toBe(2);
    expect(series.x).toHaveLength(2);
    expect(fit.r2).toBe(1);
  });

  it('expõe o módulo completo de Ensaio de Tração no registro padrão', () => {
    expect(techniqueRegistry.has('tensile')).toBe(true);
    expect(listTechniques().map((m) => m.id)).toContain('tensile');

    const registered = getTechnique('tensile');
    expect(registered).toBe(tensileModule);
    expect(registered?.name).toBe('Ensaio de Tração');
    expect(registered?.methodology.references.map((r) => r.code)).toContain('ASTM E8/E8M');
    expect(registered?.methodology.references.map((r) => r.code)).toContain('ASTM D638');

    const result = tensileModule.compute(
      {
        inputMode: 'stress-strain',
        rawX: [0, 0.001, 0.002, 0.003, 0.006, 0.01],
        rawY: [0, 200, 400, 410, 440, 480],
        xUnit: 'mm/mm',
        yUnit: 'MPa',
      },
      {
        ...tensileModule.defaultParams,
        elasticRange: [0, 0.002],
      },
    );

    expect(result.youngsModulusGPa).toBeCloseTo(200, 6);
    expect(result.utsMPa).toBe(480);
  });

  it('permite registrar novas técnicas isoladamente e rejeita IDs duplicados', () => {
    const registry = createTechniqueRegistry();
    const mockMethodology: MethodologyDoc = {
      title: 'Espectroscopia UV-Vis',
      summary: 'Análise de absorbância óptica.',
      formulas: [
        {
          name: 'Lei de Beer-Lambert',
          expressionText: 'A = epsilon * l * c',
          latex: 'A = \\varepsilon \\cdot l \\cdot c',
        },
      ],
      units: { lambda: 'nm', A: 'u.a.' },
      assumptions: ['Solução diluída e homogênea.'],
      limitations: ['Desvios em altas concentrações.'],
      references: [{ code: 'ASTM E275', title: 'Describing and Measuring Performance of UV-Vis' }],
    };

    const mockUvVis: TechniqueModule<SeriesData, { baselineCorrection: boolean }, number> = {
      id: 'uv-vis',
      name: 'UV-Vis',
      shortDescription: 'Espectroscopia de absorção no ultravioleta-visível.',
      defaultParams: { baselineCorrection: true },
      methodology: mockMethodology,
      compute: (input) => input.y.length,
    };

    registry.register(mockUvVis);
    expect(registry.listIds()).toEqual(['uv-vis']);
    expect(registry.get('uv-vis')?.compute(
      {
        x: [300, 400],
        y: [0.2, 0.8],
        xLabel: 'Comprimento de onda',
        yLabel: 'Absorbância',
        xUnit: 'nm',
        yUnit: 'u.a.',
      },
      { baselineCorrection: true },
    )).toBe(2);

    expect(() => registry.register(mockUvVis)).toThrow(/já está registrada/);
  });

  it('valida integração básica com d3-scale', () => {
    const scale = scaleLinear().domain([0, 10]).range([0, 500]);
    expect(scale(5)).toBe(250);
  });
});
