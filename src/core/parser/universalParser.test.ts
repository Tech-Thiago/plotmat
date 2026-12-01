import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  decodeBufferToText,
  inspectRawFile,
  isJcampContent,
  normalizeXYSeries,
  parseJcampData,
  parseTabularData,
  readScientificBuffer,
  readScientificFile,
} from './index.ts';

const EXPECTED_X = [200, 260, 320, 380, 440, 500, 560, 620, 680, 740];
const EXPECTED_Y = [0.125, 0.24, 0.485, 0.91, 1.35, 0.875, 0.42, 0.195, 0.085, 0.03];

function encodeUtf16LeWithBom(text: string): Uint8Array {
  const bytes = new Uint8Array(2 + text.length * 2);
  bytes[0] = 0xff;
  bytes[1] = 0xfe;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    bytes[2 + i * 2] = code & 0xff;
    bytes[2 + i * 2 + 1] = (code >> 8) & 0xff;
  }
  return bytes;
}

function encodeUtf16BeWithBom(text: string): Uint8Array {
  const bytes = new Uint8Array(2 + text.length * 2);
  bytes[0] = 0xfe;
  bytes[1] = 0xff;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    bytes[2 + i * 2] = (code >> 8) & 0xff;
    bytes[2 + i * 2 + 1] = code & 0xff;
  }
  return bytes;
}

function encodeWindows1252(text: string): Uint8Array {
  const win1252Map: Record<string, number> = {
    ç: 0xe7,
    ã: 0xe3,
    â: 0xe2,
    á: 0xe1,
    é: 0xe9,
    ê: 0xea,
    ó: 0xf3,
    õ: 0xf5,
    ú: 0xfa,
    º: 0xba,
    '°': 0xb0,
  };
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    bytes[i] = win1252Map[ch] ?? ch.charCodeAt(0);
  }
  return bytes;
}

describe('core/parser — equivalência multi-equipamento do leitor universal', () => {
  it('1. lê .csv pt-BR (ponto e vírgula + vírgula decimal + metadados)', () => {
    const rows = EXPECTED_X.map(
      (x, i) => `${x.toFixed(1).replace('.', ',')};${EXPECTED_Y[i].toString().replace('.', ',')}`,
    );
    const csv = [
      'Espectro UV-Vis — Amostra TiO2',
      'Equipamento: Espectrofotômetro Padrão',
      '',
      'Comprimento de onda (nm);Absorbância (u.a.)',
      ...rows,
    ].join('\n');

    const table = parseTabularData(csv, { fileName: 'espectro_ptbr.csv' });
    expect(table.detectedDelimiter).toBe(';');
    expect(table.detectedDecimalSeparator).toBe(',');
    expect(table.rowCount).toBe(10);
    expect(table.columns[0].name).toBe('Comprimento de onda');
    expect(table.columns[0].unit).toBe('nm');
    expect(table.columns[1].name).toBe('Absorbância');
    expect(table.columns[1].unit).toBe('u.a.');
    expect(table.columns[0].values).toEqual(EXPECTED_X);
    expect(table.columns[1].values).toEqual(EXPECTED_Y);
  });

  it('2. lê .txt estilo Shimadzu/OceanView com 15 linhas de metadados, marcador e rodapé de resumo', () => {
    const metadataLines = Array.from(
      { length: 15 },
      (_, idx) => `Metadata_${idx + 1}: Parametro_Instrumental_${idx + 1}`,
    );
    const dataLines = EXPECTED_X.map((x, i) => `${x.toFixed(1)}\t${EXPECTED_Y[i]}`);
    const txt = [
      ...metadataLines,
      '>>>>>Begin Spectral Data<<<<<',
      'Wavelength (nm)\tAbsorbance (a.u.)',
      ...dataLines,
      '>>>>>End Spectral Data<<<<<',
      'Summary Peaks',
      'Peak_nm\tPeak_Abs',
      '440.0\t1.35',
    ].join('\n');

    const preview = inspectRawFile(txt, { fileName: 'oceanview_export.txt' });
    expect(preview.detectedDelimiter).toBe('\t');
    expect(preview.detectedDecimalSeparator).toBe('.');
    expect(preview.dataStartRowIndex).toBe(17);

    const table = parseTabularData(txt, { fileName: 'oceanview_export.txt' });
    expect(table.rowCount).toBe(10);
    expect(table.headerMetadata).toHaveLength(16);
    expect(table.columns.map((c) => ({ name: c.name, unit: c.unit }))).toEqual([
      { name: 'Wavelength', unit: 'nm' },
      { name: 'Absorbance', unit: 'a.u.' },
    ]);
    expect(table.columns[0].values).toEqual(EXPECTED_X);
    expect(table.columns[1].values).toEqual(EXPECTED_Y);
  });

  it('3. lê .dat com múltiplos espaços, notação científica e eixo X invertido, normalizando em ordem crescente', () => {
    const reversedLines = [...EXPECTED_X]
      .reverse()
      .map((x, idx) => {
        const y = EXPECTED_Y[EXPECTED_Y.length - 1 - idx];
        return `  ${x.toExponential(3)}    ${y.toExponential(4)}  `;
      });

    const dat = [
      '# Exportação em modo varredura reversa',
      'Wavelength (nm)   Absorbance (a.u.)',
      ...reversedLines,
    ].join('\n');

    const table = parseTabularData(dat, { fileName: 'espectro_reverso.dat' });
    expect(table.detectedDelimiter).toBe('whitespace');
    expect(table.detectedDecimalSeparator).toBe('.');
    expect(table.rowCount).toBe(10);
    expect(table.columns[0].name).toBe('Wavelength');
    expect(table.columns[0].unit).toBe('nm');

    const normalized = normalizeXYSeries(
      table.columns[0].values,
      table.columns[1].values,
      { sortAscending: true },
    );
    expect(normalized.wasReversed).toBe(true);
    expect(normalized.wasSorted).toBe(true);
    expect(normalized.droppedCount).toBe(0);
    expect(normalized.x).toEqual(EXPECTED_X);
    expect(normalized.y).toEqual(EXPECTED_Y);
  });

  it('4a. lê .jdx JCAMP-DX no formato ##XYDATA=(X++(Y..Y)) com XFACTOR e YFACTOR', () => {
    const jdx = [
      '##TITLE=Espectro UV-Vis Sintético',
      '##JCAMP-DX=5.00',
      '##DATA TYPE=UV/VIS SPECTRUM',
      '##XUNITS=NANOMETERS',
      '##YUNITS=ABSORBANCE',
      '##FIRSTX=200',
      '##LASTX=740',
      '##DELTAX=60',
      '##NPOINTS=10',
      '##XFACTOR=0.1',
      '##YFACTOR=0.001',
      '##XYDATA=(X++(Y..Y))',
      '2000 125 240 485 910 1350',
      '5000 875 420 195 85 30',
      '##END=',
    ].join('\n');

    expect(isJcampContent(jdx, 'uvvis.jdx')).toBe(true);
    const read = readScientificBuffer(new TextEncoder().encode(jdx), 'uvvis.jdx');
    expect(read.detectedFormat).toBe('jcamp');

    const table = parseTabularData(read.text, { fileName: read.fileName });
    expect(table.rowCount).toBe(10);
    expect(table.columns[0].name).toBe('NANOMETERS');
    expect(table.columns[0].unit).toBe('NANOMETERS');
    expect(table.columns[1].name).toBe('ABSORBANCE');
    expect(table.columns[1].unit).toBe('ABSORBANCE');
    expect(table.columns[0].values).toEqual(EXPECTED_X);
    expect(table.columns[1].values).toEqual(EXPECTED_Y);
  });

  it('4b. lê .jdx JCAMP-DX no formato ##XYPOINTS=(XY..XY)', () => {
    const pairLines: string[] = [];
    for (let i = 0; i < EXPECTED_X.length; i += 2) {
      pairLines.push(
        `${EXPECTED_X[i]}, ${EXPECTED_Y[i]}; ${EXPECTED_X[i + 1]}, ${EXPECTED_Y[i + 1]}`,
      );
    }

    const jdx = [
      '##TITLE=Espectro XYPOINTS',
      '##JCAMP-DX=4.24',
      '##XUNITS=nm',
      '##YUNITS=Abs',
      '##NPOINTS=10',
      '##XYPOINTS=(XY..XY)',
      ...pairLines,
      '##END=',
    ].join('\n');

    const table = parseJcampData(jdx, { fileName: 'pontos.dx' });
    expect(table.rowCount).toBe(10);
    expect(table.columns[0].values).toEqual(EXPECTED_X);
    expect(table.columns[1].values).toEqual(EXPECTED_Y);
  });

  it('5. decodifica buffers UTF-16LE com BOM, UTF-16BE com BOM e Windows-1252 acentuado', () => {
    const content = [
      'Comprimento (nm);Absorbância (u.a.);Força (kN)',
      ...EXPECTED_X.map(
        (x, i) =>
          `${x};${EXPECTED_Y[i].toString().replace('.', ',')};${(i + 1).toString().replace('.', ',')}`,
      ),
    ].join('\n');

    const utf16LeBytes = encodeUtf16LeWithBom(content);
    const decodedLe = decodeBufferToText(utf16LeBytes);
    expect(decodedLe.detectedEncoding).toBe('UTF-16LE');
    expect(decodedLe.text.startsWith('Comprimento (nm)')).toBe(true);

    const tableLe = parseTabularData(utf16LeBytes, { fileName: 'espectro_le.csv' });
    expect(tableLe.encoding).toBe('UTF-16LE');
    expect(tableLe.columns[0].values).toEqual(EXPECTED_X);
    expect(tableLe.columns[1].values).toEqual(EXPECTED_Y);
    expect(tableLe.columns[1].name).toBe('Absorbância');
    expect(tableLe.columns[2].name).toBe('Força');

    const utf16BeBytes = encodeUtf16BeWithBom(content);
    const decodedBe = decodeBufferToText(utf16BeBytes);
    expect(decodedBe.detectedEncoding).toBe('UTF-16BE');
    const tableBe = parseTabularData(utf16BeBytes, { fileName: 'espectro_be.csv' });
    expect(tableBe.columns[0].values).toEqual(EXPECTED_X);
    expect(tableBe.columns[1].values).toEqual(EXPECTED_Y);

    const win1252Bytes = encodeWindows1252(content);
    const readWin = readScientificBuffer(win1252Bytes, 'espectro_win1252.csv');
    expect(readWin.detectedFormat).toBe('text');
    expect(readWin.detectedEncoding).toBe('windows-1252');
    expect(readWin.warnings[0]?.code).toBe('ENCODING_FALLBACK_WIN1252');

    const tableWin = parseTabularData(win1252Bytes, {
      fileName: 'espectro_win1252.csv',
    });
    expect(tableWin.encoding).toBe('windows-1252');
    expect(tableWin.columns[1].name).toBe('Absorbância');
    expect(tableWin.columns[2].name).toBe('Força');
    expect(tableWin.columns[0].values).toEqual(EXPECTED_X);
    expect(tableWin.columns[1].values).toEqual(EXPECTED_Y);
  });

  it('6. lê planilha .xlsx em memória (selecionando a primeira aba não vazia) e preserva os dados exatos', async () => {
    const workbook = XLSX.utils.book_new();
    const emptySheet = XLSX.utils.aoa_to_sheet([]);
    const dataSheet = XLSX.utils.aoa_to_sheet([
      ['Equipamento', 'Espectrofotômetro Bancada'],
      [],
      ['Wavelength (nm)', 'Absorbance (u.a.)'],
      ...EXPECTED_X.map((x, i) => [x, EXPECTED_Y[i]]),
    ]);
    XLSX.utils.book_append_sheet(workbook, emptySheet, 'Vazia');
    XLSX.utils.book_append_sheet(workbook, dataSheet, 'Dados');

    const arrayOut = XLSX.write(workbook, {
      type: 'array',
      bookType: 'xlsx',
    }) as ArrayBuffer;

    const readResult =
      typeof File !== 'undefined'
        ? await readScientificFile(new File([arrayOut], 'espectro.xlsx'))
        : readScientificBuffer(arrayOut, 'espectro.xlsx');

    expect(readResult.detectedFormat).toBe('excel');
    expect(readResult.detectedEncoding).toBe('Excel (XLSX)');

    const table = parseTabularData(readResult.text, {
      fileName: readResult.fileName,
    });
    expect(table.rowCount).toBe(10);
    expect(table.columns.map((c) => ({ name: c.name, unit: c.unit }))).toEqual([
      { name: 'Wavelength', unit: 'nm' },
      { name: 'Absorbance', unit: 'u.a.' },
    ]);
    expect(table.columns[0].values).toEqual(EXPECTED_X);
    expect(table.columns[1].values).toEqual(EXPECTED_Y);
  });
});

describe('core/parser — normalizeXYSeries', () => {
  it('remove não-finitos, detecta eixo X invertido (800 -> 200), ordena e deduplica corretamente', () => {
    const rawX = [800, 600, 400, Number.NaN, 400, 200, 100];
    const rawY = [0.05, 0.25, 0.8, 1.0, 1.0, 0.12, Number.POSITIVE_INFINITY];

    const avgResult = normalizeXYSeries(rawX, rawY, {
      sortAscending: true,
      deduplicateX: 'average',
    });
    expect(avgResult.droppedCount).toBe(2);
    expect(avgResult.wasReversed).toBe(true);
    expect(avgResult.wasSorted).toBe(true);
    expect(avgResult.duplicateXCount).toBe(1);
    expect(avgResult.x).toEqual([200, 400, 600, 800]);
    expect(avgResult.y).toEqual([0.12, 0.9, 0.25, 0.05]);

    const firstResult = normalizeXYSeries(rawX, rawY, {
      sortAscending: true,
      deduplicateX: 'first',
    });
    expect(firstResult.duplicateXCount).toBe(1);
    expect(firstResult.x).toEqual([200, 400, 600, 800]);
    expect(firstResult.y).toEqual([0.12, 0.8, 0.25, 0.05]);

    const tensileResult = normalizeXYSeries([0, 0.1, 0.2, 0.1], [0, 100, 200, 150], {
      sortAscending: false,
      deduplicateX: 'none',
    });
    expect(tensileResult.wasReversed).toBe(false);
    expect(tensileResult.wasSorted).toBe(false);
    expect(tensileResult.duplicateXCount).toBe(1);
    expect(tensileResult.x).toEqual([0, 0.1, 0.2, 0.1]);
    expect(tensileResult.y).toEqual([0, 100, 200, 150]);
  });
});
