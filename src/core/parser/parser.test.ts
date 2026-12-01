import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  decodeBuffer,
  inspectRawFile,
  parseTabularData,
} from './index.ts';

function readFixtureBytes(fileName: string): Uint8Array {
  const url = new URL(`../../../tests/fixtures/${fileName}`, import.meta.url);
  return readFileSync(url);
}

describe('core/parser — decodeBuffer', () => {
  it('decodifica string e remove UTF-8 BOM inicial quando presente', () => {
    const result = decodeBuffer('\uFEFFTempo;Força\n0,0;0,0');
    expect(result.encoding).toBe('UTF-8');
    expect(result.bomRemoved).toBe(true);
    expect(result.text.startsWith('Tempo')).toBe(true);
    expect(result.warnings).toEqual([]);
  });

  it('decodifica Uint8Array com UTF-8 BOM (EF BB BF)', () => {
    const payload = new TextEncoder().encode('Deformação;Tensão\n0,1;20,5');
    const withBom = new Uint8Array(3 + payload.length);
    withBom.set([0xef, 0xbb, 0xbf], 0);
    withBom.set(payload, 3);

    const result = decodeBuffer(withBom);
    expect(result.encoding).toBe('UTF-8');
    expect(result.bomRemoved).toBe(true);
    expect(result.text).toBe('Deformação;Tensão\n0,1;20,5');
    expect(result.warnings).toHaveLength(0);
  });

  it('faz fallback para windows-1252 em ArrayBuffer/Uint8Array não-UTF-8 e emite aviso', () => {
    // "Força;Tensão" em bytes Windows-1252: ç = 0xE7, ã = 0xE3
    const win1252Bytes = new Uint8Array([
      0x46, 0x6f, 0x72, 0xe7, 0x61, 0x3b, 0x54, 0x65, 0x6e, 0x73, 0xe3, 0x6f,
    ]);

    const fromUint8 = decodeBuffer(win1252Bytes);
    expect(fromUint8.encoding).toBe('windows-1252');
    expect(fromUint8.text).toBe('Força;Tensão');
    expect(fromUint8.warnings).toHaveLength(1);
    expect(fromUint8.warnings[0]?.code).toBe('ENCODING_FALLBACK_WIN1252');
    expect(fromUint8.warnings[0]?.level).toBe('info');

    const fromArrayBuffer = decodeBuffer(win1252Bytes.buffer);
    expect(fromArrayBuffer.encoding).toBe('windows-1252');
    expect(fromArrayBuffer.text).toBe('Força;Tensão');
  });
});

describe('core/parser — fixtures realistas de laboratório', () => {
  it('lê emic_ptbr_win1252.txt em Windows-1252 com metadados, milhar pt-BR e rodapé', () => {
    const bytes = readFixtureBytes('emic_ptbr_win1252.txt');
    const preview = inspectRawFile(bytes, { fileName: 'emic_ptbr_win1252.txt' });

    expect(preview.encoding).toBe('windows-1252');
    expect(preview.detectedDelimiter).toBe(';');
    expect(preview.detectedDecimalSeparator).toBe(',');
    expect(preview.rawLines).toHaveLength(20);
    expect(preview.totalLines).toBe(27);
    expect(preview.headerMetadata.length).toBeGreaterThanOrEqual(10);
    expect(preview.headerMetadata[0]).toBe('EMIC - Máquina Universal de Ensaios DL20000');
    expect(preview.headerMetadata[3]).toBe('Operador: João Gonçalves');
    expect(preview.dataStartRowIndex).toBe(13);

    const table = parseTabularData(bytes, { fileName: 'emic_ptbr_win1252.txt' });
    expect(table.encoding).toBe('windows-1252');
    expect(table.detectedDelimiter).toBe(';');
    expect(table.detectedDecimalSeparator).toBe(',');
    expect(table.rowCount).toBe(12);
    expect(table.columns.map((c) => ({ name: c.name, unit: c.unit }))).toEqual([
      { name: 'Tempo', unit: 's' },
      { name: 'Deformação', unit: 'mm/mm' },
      { name: 'Força', unit: 'N' },
      { name: 'Tensão', unit: 'MPa' },
    ]);

    // Confirma separador de milhar + vírgula decimal: "1.250,50" -> 1250.5
    expect(table.rows[1]).toEqual([0.5, 0.0003, 1250.5, 44.23]);
    expect(table.rows[11]).toEqual([5.5, 0.04, 12410, 438.98]);

    // 1 aviso de fallback de encoding + 2 avisos de rodapé (linhas 26 e 27)
    const footerWarnings = table.warnings.filter(
      (w) => w.code === 'FOOTER_LINE_SKIPPED',
    );
    expect(footerWarnings).toHaveLength(2);
    expect(footerWarnings.map((w) => w.lineNumber)).toEqual([26, 27]);
  });

  it('lê instron_en_units_row.csv detectando linha separada de unidades', () => {
    const bytes = readFixtureBytes('instron_en_units_row.csv');
    const preview = inspectRawFile(bytes, { fileName: 'instron_en_units_row.csv' });

    expect(preview.encoding).toBe('UTF-8');
    expect(preview.detectedDelimiter).toBe(',');
    expect(preview.detectedDecimalSeparator).toBe('.');
    expect(preview.headerMetadata).toHaveLength(7);
    expect(preview.dataStartRowIndex).toBe(10);

    const table = parseTabularData(bytes, { fileName: 'instron_en_units_row.csv' });
    expect(table.rowCount).toBe(10);
    expect(table.columns.map((c) => ({ name: c.name, unit: c.unit }))).toEqual([
      { name: 'Time', unit: 's' },
      { name: 'Extension', unit: 'mm' },
      { name: 'Load', unit: 'N' },
      { name: 'Tensile strain', unit: 'mm/mm' },
      { name: 'Tensile stress', unit: 'MPa' },
    ]);
    expect(table.rows[1]).toEqual([0.5, 0.025, 1312.5, 0.0005, 35]);
    expect(table.warnings).toHaveLength(0);
  });

  it('lê shimadzu_tab_sci.txt com TAB, notação científica e tolerância a linha vazia/corrompida', () => {
    const bytes = readFixtureBytes('shimadzu_tab_sci.txt');
    const table = parseTabularData(bytes, { fileName: 'shimadzu_tab_sci.txt' });

    expect(table.detectedDelimiter).toBe('\t');
    expect(table.detectedDecimalSeparator).toBe('.');
    expect(table.headerMetadata).toHaveLength(5);
    expect(table.columns.map((c) => ({ name: c.name, unit: c.unit }))).toEqual([
      { name: 'Time', unit: 's' },
      { name: 'Strain', unit: 'mm/mm' },
      { name: 'Stress', unit: 'MPa' },
    ]);
    expect(table.rowCount).toBe(7);
    expect(table.rows[1]).toEqual([1, 0.005, 7.5]);
    expect(table.rows[6]).toEqual([7, 0.035, 34.5]);

    const emptyWarning = table.warnings.find((w) => w.code === 'EMPTY_LINE_SKIPPED');
    const malformedWarning = table.warnings.find(
      (w) => w.code === 'MALFORMED_DATA_ROW_SKIPPED',
    );
    expect(emptyWarning?.lineNumber).toBe(12);
    expect(malformedWarning?.lineNumber).toBe(13);
    expect(malformedWarning?.details).toContain('ERR_SENSOR');
  });

  it('lê quoted_ptbr.csv com vírgula como delimitador e vírgula decimal entre aspas', () => {
    const bytes = readFixtureBytes('quoted_ptbr.csv');
    const table = parseTabularData(bytes, { fileName: 'quoted_ptbr.csv' });

    expect(table.detectedDelimiter).toBe(',');
    expect(table.detectedDecimalSeparator).toBe(',');
    expect(table.headerMetadata).toHaveLength(3);
    expect(table.columns.map((c) => ({ name: c.name, unit: c.unit }))).toEqual([
      { name: 'Deformação', unit: '%' },
      { name: 'Tensão', unit: 'MPa' },
      { name: 'Força', unit: 'N' },
    ]);
    expect(table.rowCount).toBe(7);
    expect(table.rows[5]).toEqual([2.5, 31.2, 1020.4]);
  });

  it('lê raw_whitespace_no_header.txt sem cabeçalho gerando nomes padrão', () => {
    const bytes = readFixtureBytes('raw_whitespace_no_header.txt');
    const preview = inspectRawFile(bytes, {
      fileName: 'raw_whitespace_no_header.txt',
    });

    expect(preview.detectedDelimiter).toBe('whitespace');
    expect(preview.detectedDecimalSeparator).toBe('.');
    expect(preview.dataStartRowIndex).toBe(0);
    expect(preview.headerMetadata).toEqual([]);

    const table = parseTabularData(bytes, {
      fileName: 'raw_whitespace_no_header.txt',
    });
    expect(table.rowCount).toBe(9);
    expect(table.columns.map((c) => c.name)).toEqual(['Coluna 1', 'Coluna 2']);
    expect(table.columns.every((c) => c.unit === undefined)).toBe(true);
    expect(table.rows[0]).toEqual([0, 0]);
    expect(table.rows[8]).toEqual([0.01, 340]);
  });
});

describe('core/parser — notação científica pt-BR, ParseOptions e casos de borda', () => {
  it('suporta notação científica com vírgula decimal e quebras de linha CR/CRLF', () => {
    const content =
      'Tempo (s);Deformação (mm/mm);Tensão (MPa)\r' +
      '0,00E+00;0,00E+00;0,00E+00\r' +
      '1,00E+00;1,25E-03;2,50E+02\r' +
      '2,00E+00;2,50e-03;5,00e+02\r';

    const table = parseTabularData(content, { fileName: 'sci_ptbr.txt' });
    expect(table.detectedDelimiter).toBe(';');
    expect(table.detectedDecimalSeparator).toBe(',');
    expect(table.rowCount).toBe(3);
    expect(table.rows[1]).toEqual([1, 0.00125, 250]);
    expect(table.rows[2]).toEqual([2, 0.0025, 500]);
  });

  it('permite sobrescrever delimitador, separador decimal, início dos dados e cabeçalho via ParseOptions', () => {
    const raw = [
      'Linha ignorada 0',
      'X_manual [mm];Y_manual [kN]',
      '1,0;10,0',
      '2,0;20,0',
      '3,0;30,0',
    ].join('\n');

    const withHeader = parseTabularData(raw, {
      fileName: 'override.csv',
      delimiter: ';',
      decimalSeparator: ',',
      headerRowIndex: 1,
      dataStartRowIndex: 3,
    });

    expect(withHeader.headerMetadata).toEqual(['Linha ignorada 0']);
    expect(withHeader.columns.map((c) => ({ name: c.name, unit: c.unit }))).toEqual([
      { name: 'X_manual', unit: 'mm' },
      { name: 'Y_manual', unit: 'kN' },
    ]);
    expect(withHeader.rows).toEqual([
      [2, 20],
      [3, 30],
    ]);

    const withoutHeader = parseTabularData(raw, {
      delimiter: ';',
      decimalSeparator: ',',
      headerRowIndex: null,
      dataStartRowIndex: 2,
    });
    expect(withoutHeader.columns.map((c) => c.name)).toEqual(['Coluna 1', 'Coluna 2']);
    expect(withoutHeader.rowCount).toBe(3);
  });

  it('ignora comentários no meio dos dados com aviso e garante colunas sem NaN', () => {
    const raw = [
      'A,B',
      '1.0,2.0',
      '# pausa para extensometro',
      '3.0,4.0',
    ].join('\n');

    const table = parseTabularData(raw);
    expect(table.rowCount).toBe(2);
    expect(table.columns[0].values).toEqual([1, 3]);
    expect(table.columns[1].values).toEqual([2, 4]);
    expect(
      table.columns.every(
        (col) =>
          col.values.length === table.rowCount &&
          col.values.every((v) => Number.isFinite(v)),
      ),
    ).toBe(true);

    const commentWarning = table.warnings.find(
      (w) => w.code === 'COMMENT_LINE_SKIPPED',
    );
    expect(commentWarning?.lineNumber).toBe(3);
  });

  it('retorna tabela vazia com aviso de erro para arquivo vazio ou sem dados numéricos', () => {
    const emptyPreview = inspectRawFile('   \n  \r\n', { fileName: 'vazio.txt' });
    expect(emptyPreview.warnings[0]?.level).toBe('error');
    expect(emptyPreview.warnings[0]?.code).toBe('EMPTY_FILE');

    const emptyTable = parseTabularData('', { fileName: 'vazio.txt' });
    expect(emptyTable.rowCount).toBe(0);
    expect(emptyTable.columns).toEqual([]);
    expect(emptyTable.warnings.some((w) => w.level === 'error' && w.code === 'EMPTY_FILE')).toBe(
      true,
    );

    const textOnly = parseTabularData('Relatório sem números\nApenas texto\nFim', {
      fileName: 'sem_numeros.txt',
    });
    expect(textOnly.rowCount).toBe(0);
    expect(textOnly.columns).toEqual([]);
    expect(
      textOnly.warnings.some((w) => w.level === 'error' && w.code === 'NO_NUMERIC_DATA'),
    ).toBe(true);
  });
});
