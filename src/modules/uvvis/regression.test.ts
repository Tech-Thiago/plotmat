import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  parseTabularData,
  readScientificBuffer,
} from '../../core/parser/index.ts';
import {
  computeUvVis,
  defaultUvVisParams,
  inferUvVisQuantityFromHeader,
} from './index.ts';

function readFixtureBytes(fileName: string): Uint8Array {
  const filePath = resolve(
    dirname(fileURLToPath(import.meta.url)),
    '../../../tests/fixtures',
    fileName,
  );
  return readFileSync(filePath);
}

function loadParsedFixture(fileName: string) {
  const bytes = readFixtureBytes(fileName);
  const read = readScientificBuffer(bytes, fileName);
  return {
    read,
    table: parseTabularData(read.text, { fileName }),
  };
}

describe('modules/uvvis — testes de regressão ponta a ponta com fixtures de equipamentos', () => {
  it('1. equivalência entre 4 formatos de máquina (.txt Shimadzu, .dat PerkinElmer invertido %T, .jdx JCAMP-DX e .xlsx)', () => {
    const txtLoaded = loadParsedFixture('uvvis_shimadzu_abs_eg320.txt');
    const datLoaded = loadParsedFixture('uvvis_perkinelmer_trans_inv_eg320.dat');
    const jdxLoaded = loadParsedFixture('uvvis_jcamp_eg320.jdx');

    // Construir planilha .xlsx em memória com os mesmos 451 pontos do Shimadzu
    const workbook = XLSX.utils.book_new();
    const aoa: unknown[][] = [
      ['Equipamento', 'Shimadzu UV-2600i (Export XLSX)'],
      [],
      ['Wavelength (nm)', 'Absorbance (u.a.)'],
      ...txtLoaded.table.rows,
    ];
    const sheet = XLSX.utils.aoa_to_sheet(aoa);
    XLSX.utils.book_append_sheet(workbook, sheet, 'Espectro');
    const xlsxBuffer = XLSX.write(workbook, {
      type: 'array',
      bookType: 'xlsx',
    }) as ArrayBuffer;
    const xlsxRead = readScientificBuffer(xlsxBuffer, 'uvvis_excel_eg320.xlsx');
    const xlsxTable = parseTabularData(xlsxRead.text, {
      fileName: xlsxRead.fileName,
    });

    expect(txtLoaded.read.detectedFormat).toBe('text');
    expect(datLoaded.read.detectedFormat).toBe('text');
    expect(jdxLoaded.read.detectedFormat).toBe('jcamp');
    expect(xlsxRead.detectedFormat).toBe('excel');

    const tables = [
      { label: '.txt', table: txtLoaded.table, expectedQty: 'absorbance' as const },
      {
        label: '.dat',
        table: datLoaded.table,
        expectedQty: 'transmittance_pct' as const,
      },
      { label: '.jdx', table: jdxLoaded.table, expectedQty: 'absorbance' as const },
      { label: '.xlsx', table: xlsxTable, expectedQty: 'absorbance' as const },
    ];

    const bandGaps: number[] = [];

    for (const item of tables) {
      expect(item.table.rowCount).toBe(451);
      const yHeader = `${item.table.columns[1].name} ${item.table.columns[1].unit ?? ''}`;
      const inferredQty = inferUvVisQuantityFromHeader(yHeader);
      expect(inferredQty).toBe(item.expectedQty);

      const res = computeUvVis(
        item.table.columns[0].values,
        item.table.columns[1].values,
        {
          ...defaultUvVisParams,
          quantity: inferredQty,
          taucEnabled: true,
          taucTransition: 'direct_allowed',
          taucFitRangeEv: null,
        },
      );

      expect(res.pointCount).toBe(451);
      expect(res.tauc).not.toBeNull();
      expect(Math.abs(res.tauc!.bandGapEv - 3.2)).toBeLessThanOrEqual(0.01);
      expect(res.tauc!.r2).toBeGreaterThanOrEqual(0.9995);

      if (item.label === '.dat') {
        expect(res.wasReversed).toBe(true);
        expect(
          res.warnings.some((w) => w.code === 'UVVIS_WAVELENGTH_REVERSED'),
        ).toBe(true);
      } else {
        expect(res.wasReversed).toBe(false);
      }

      bandGaps.push(res.tauc!.bandGapEv);
    }

    const spread = Math.max(...bandGaps) - Math.min(...bandGaps);
    expect(spread).toBeLessThan(0.005);
  });

  it('2. refletância difusa (%R) + Kubelka-Munk + ruído (uvvis_drs_ruido_eg300.csv): recupera Eg = 3,00 ± 0,03 eV e valida aviso SG', () => {
    const { table } = loadParsedFixture('uvvis_drs_ruido_eg300.csv');
    expect(table.detectedDelimiter).toBe(';');
    expect(table.detectedDecimalSeparator).toBe(',');
    expect(table.rowCount).toBe(451);

    const inferredQty = inferUvVisQuantityFromHeader(
      `${table.columns[1].name} ${table.columns[1].unit ?? ''}`,
    );
    expect(inferredQty).toBe('reflectance_pct');

    const rawResult = computeUvVis(
      table.columns[0].values,
      table.columns[1].values,
      {
        ...defaultUvVisParams,
        quantity: inferredQty,
        taucEnabled: true,
        taucTransition: 'direct_allowed',
        taucFitRangeEv: null,
      },
    );
    expect(rawResult.tauc).not.toBeNull();
    expect(Math.abs(rawResult.tauc!.bandGapEv - 3.0)).toBeLessThanOrEqual(0.03);

    const sg7Result = computeUvVis(
      table.columns[0].values,
      table.columns[1].values,
      {
        ...defaultUvVisParams,
        quantity: inferredQty,
        smoothing: { enabled: true, window: 7, polyOrder: 2 },
        taucEnabled: true,
        taucTransition: 'direct_allowed',
        taucFitRangeEv: null,
      },
    );
    expect(sg7Result.tauc).not.toBeNull();
    expect(Math.abs(sg7Result.tauc!.bandGapEv - 3.0)).toBeLessThanOrEqual(0.03);

    const sgWideResult = computeUvVis(
      table.columns[0].values,
      table.columns[1].values,
      {
        ...defaultUvVisParams,
        quantity: inferredQty,
        smoothing: { enabled: true, window: 31, polyOrder: 2 },
        taucEnabled: true,
        taucTransition: 'direct_allowed',
        taucFitRangeEv: [3.15, 3.35],
      },
    );
    const sgWarning = sgWideResult.warnings.find(
      (w) => w.code === 'UVVIS_SG_WINDOW_TOO_WIDE',
    );
    expect(sgWarning).toBeDefined();
    expect(sgWarning?.severity).toBe('warning');
  });

  it('3. semicondutor modificado (uvvis_makula_doped_eg280.csv): Makuła recupera Eg = 2,80 ± 0,03 eV enquanto eixo zero subestima', () => {
    const { table } = loadParsedFixture('uvvis_makula_doped_eg280.csv');
    expect(table.detectedDelimiter).toBe(';');
    expect(table.detectedDecimalSeparator).toBe(',');
    expect(table.rowCount).toBe(451);

    const makulaResult = computeUvVis(
      table.columns[0].values,
      table.columns[1].values,
      {
        ...defaultUvVisParams,
        quantity: 'absorbance',
        taucEnabled: true,
        taucTransition: 'direct_allowed',
        taucBaselineMode: 'makula',
        taucFitRangeEv: null,
        taucBaselineRangeEv: null,
      },
    );

    expect(makulaResult.tauc).not.toBeNull();
    expect(makulaResult.tauc!.baselineMode).toBe('makula');
    expect(makulaResult.tauc!.intersectionY).toBeGreaterThan(0);
    expect(makulaResult.tauc!.baselineLine).toHaveLength(2);
    expect(Math.abs(makulaResult.tauc!.bandGapEv - 2.8)).toBeLessThanOrEqual(
      0.03,
    );

    const zeroResult = computeUvVis(
      table.columns[0].values,
      table.columns[1].values,
      {
        ...defaultUvVisParams,
        quantity: 'absorbance',
        taucEnabled: true,
        taucTransition: 'direct_allowed',
        taucBaselineMode: 'zero',
        taucFitRangeEv: null,
      },
    );

    expect(zeroResult.tauc).not.toBeNull();
    expect(zeroResult.tauc!.bandGapEv).toBeLessThan(2.8);
  });

  it('4. espectro desafio (uvvis_tauc_desafio.txt): filtra ruído nos picos, recupera Eg com min_shift/makula e valida consistência de avisos', () => {
    const { table } = loadParsedFixture('uvvis_tauc_desafio.txt');
    expect(table.rowCount).toBe(201);

    const xVals = table.columns[0].values;
    const yVals = table.columns[1].values;

    // 4a. Filtro de ruído não inunda lista de picos e preserva pico principal ~399 nm
    const minShiftAuto = computeUvVis(xVals, yVals, {
      ...defaultUvVisParams,
      baselineMode: 'min_shift',
      taucFitRangeEv: null,
    });
    expect(minShiftAuto.peaks.length).toBeGreaterThanOrEqual(1);
    expect(minShiftAuto.peaks.length).toBeLessThanOrEqual(5);
    expect(minShiftAuto.lambdaMaxNm).not.toBeNull();
    expect(Math.abs(minShiftAuto.lambdaMaxNm! - 399)).toBeLessThanOrEqual(2);

    // 4b. Janela manual [2.85, 3.00] eV com min_shift e com Makuła
    const minShiftManual = computeUvVis(xVals, yVals, {
      ...defaultUvVisParams,
      baselineMode: 'min_shift',
      taucFitRangeEv: [2.85, 3.0],
    });
    expect(minShiftManual.tauc).not.toBeNull();
    expect(
      Math.abs(minShiftManual.tauc!.bandGapEv - 2.837),
    ).toBeLessThanOrEqual(0.025);

    const makulaManual = computeUvVis(xVals, yVals, {
      ...defaultUvVisParams,
      taucBaselineMode: 'makula',
      taucFitRangeEv: [2.85, 3.0],
      taucBaselineRangeEv: null,
    });
    expect(makulaManual.tauc).not.toBeNull();
    expect(
      Math.abs(makulaManual.tauc!.bandGapEv - 2.826),
    ).toBeLessThanOrEqual(0.025);

    // 4c. Consistência exata do aviso UVVIS_TAUC_LOW_R2 (< 0.98 vs >= 0.98)
    expect(minShiftManual.tauc!.r2).toBeLessThan(0.98);
    expect(
      minShiftManual.warnings.some((w) => w.code === 'UVVIS_TAUC_LOW_R2'),
    ).toBe(true);

    const smoothedManual = computeUvVis(xVals, yVals, {
      ...defaultUvVisParams,
      baselineMode: 'min_shift',
      smoothing: { enabled: true, window: 7, polyOrder: 2 },
      taucFitRangeEv: [2.85, 3.0],
    });
    expect(smoothedManual.tauc).not.toBeNull();
    expect(smoothedManual.tauc!.r2).toBeGreaterThanOrEqual(0.98);
    expect(
      smoothedManual.warnings.some((w) => w.code === 'UVVIS_TAUC_LOW_R2'),
    ).toBe(false);

    // 4d. Janela manual [3.00, 3.20] eV englobando o pico em ~399 nm dispara UVVIS_TAUC_PEAK_INSIDE_FIT_WINDOW
    const peakInsideResult = computeUvVis(xVals, yVals, {
      ...defaultUvVisParams,
      baselineMode: 'min_shift',
      taucFitRangeEv: [3.0, 3.2],
    });
    const peakOverlapWarning = peakInsideResult.warnings.find(
      (w) => w.code === 'UVVIS_TAUC_PEAK_INSIDE_FIT_WINDOW',
    );
    expect(peakOverlapWarning).toBeDefined();
    expect(peakOverlapWarning?.severity).toBe('warning');
  });

  it('5. espectro desafio 2 (uvvis_tauc_desafio2.txt): detecta os 2 picos sutis sem ruído, avisa sobreposição e recupera Eg = 3,114 eV', () => {
    const { table } = loadParsedFixture('uvvis_tauc_desafio2.txt');
    expect(table.rowCount).toBe(241);

    const xVals = table.columns[0].values;
    const yVals = table.columns[1].values;

    const autoMinShift = computeUvVis(xVals, yVals, {
      ...defaultUvVisParams,
      baselineMode: 'min_shift',
      taucFitRangeEv: null,
    });
    expect(autoMinShift.peaks.length).toBeGreaterThanOrEqual(2);
    expect(autoMinShift.peaks.length).toBeLessThanOrEqual(6);
    expect(
      autoMinShift.peaks.some((p) => Math.abs(p.wavelengthNm - 390.5) <= 2.5),
    ).toBe(true);
    expect(
      autoMinShift.peaks.some((p) => Math.abs(p.wavelengthNm - 340) <= 2.5),
    ).toBe(true);

    const forcedPeakA = computeUvVis(xVals, yVals, {
      ...defaultUvVisParams,
      taucFitRangeEv: [3.14, 3.19],
    });
    expect(
      forcedPeakA.warnings.some(
        (w) => w.code === 'UVVIS_TAUC_PEAK_INSIDE_FIT_WINDOW',
      ),
    ).toBe(true);

    const cleanWindow = computeUvVis(xVals, yVals, {
      ...defaultUvVisParams,
      baselineMode: 'min_shift',
      taucFitRangeEv: [3.22, 3.37],
    });
    expect(cleanWindow.tauc).not.toBeNull();
    expect(Math.abs(cleanWindow.tauc!.bandGapEv - 3.114)).toBeLessThanOrEqual(
      0.03,
    );
  });

  it('6. espectro desafio 3 (uvvis_tauc_desafio3.txt): detecta picos ~392 e ~340 nm, não pula Pico B no auto-range e dispara avisos em [3.14, 3.19]', () => {
    const { table } = loadParsedFixture('uvvis_tauc_desafio3.txt');
    expect(table.rowCount).toBe(241);

    const xVals = table.columns[0].values;
    const yVals = table.columns[1].values;

    const autoDefault = computeUvVis(xVals, yVals, {
      ...defaultUvVisParams,
      taucFitRangeEv: null,
    });
    expect(
      autoDefault.peaks.some((p) => Math.abs(p.wavelengthNm - 392) <= 2),
    ).toBe(true);
    expect(
      autoDefault.peaks.some((p) => Math.abs(p.wavelengthNm - 340) <= 2),
    ).toBe(true);
    expect(autoDefault.tauc).not.toBeNull();
    expect(autoDefault.tauc!.fitRangeEv[1]).toBeLessThan(3.6);
    expect(Math.abs(autoDefault.tauc!.bandGapEv - 3.114)).toBeLessThanOrEqual(
      0.08,
    );

    const autoMinShift = computeUvVis(xVals, yVals, {
      ...defaultUvVisParams,
      baselineMode: 'min_shift',
      taucFitRangeEv: null,
    });
    expect(autoMinShift.tauc).not.toBeNull();
    expect(autoMinShift.tauc!.fitRangeEv[1]).toBeLessThan(3.6);
    expect(Math.abs(autoMinShift.tauc!.bandGapEv - 3.114)).toBeLessThanOrEqual(
      0.08,
    );

    const forcedPeakA = computeUvVis(xVals, yVals, {
      ...defaultUvVisParams,
      taucFitRangeEv: [3.14, 3.19],
    });
    expect(
      forcedPeakA.warnings.some(
        (w) => w.code === 'UVVIS_TAUC_PEAK_INSIDE_FIT_WINDOW',
      ),
    ).toBe(true);
    expect(
      forcedPeakA.warnings.some((w) => w.code === 'UVVIS_TAUC_LOW_R2'),
    ).toBe(true);
  });
});
