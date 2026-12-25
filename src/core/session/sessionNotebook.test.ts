import { describe, expect, it } from 'vitest';
import {
  createNotebookEntry,
  escapeLatex,
  exportNotebookToCsv,
  exportNotebookToLatex,
  exportNotebookToTsv,
  extractElectrochemMetrics,
  extractTensileMetrics,
  extractUvVisMetrics,
  extractXrdMetrics,
  loadNotebookEntries,
  mergeNotebookEntries,
  NOTEBOOK_STORAGE_KEY,
  parseSessionFile,
  saveNotebookEntries,
  serializeSessionFile,
  type NotebookEntry,
} from './sessionNotebook.ts';
import type { TensileResult } from '../../modules/tensile/index.ts';
import type { UvVisComputeResult } from '../../modules/uvvis/index.ts';
import type { XrdResult } from '../../modules/xrd/index.ts';
import type { ElectrochemResult } from '../../modules/electrochem/index.ts';

function sampleEntries(): NotebookEntry[] {
  return [
    createNotebookEntry({
      id: 'entry-1',
      timestamp: '2026-12-24T12:00:00.000Z',
      sampleName: 'Aço 1020 #1',
      techniqueId: 'tensile',
      techniqueLabel: 'Ensaio de Tração',
      summaryMetrics: {
        E: '205,40 GPa',
        UTS: '440,2 MPa',
        'ε_ruptura': '24,50 %',
      },
      notes: 'Corpo de prova padrão, taxa 2 mm/min',
    }),
    createNotebookEntry({
      id: 'entry-2',
      timestamp: '2026-12-24T13:15:00.000Z',
      sampleName: 'Filme TiO2',
      techniqueId: 'uvvis',
      techniqueLabel: 'UV-Vis',
      summaryMetrics: {
        'λ_máx': '325,0 nm',
        'E_g (Tauc)': '3,21 eV',
      },
    }),
  ];
}

describe('core/session/sessionNotebook', () => {
  it('serializes and parses .plotmat.json session files roundtrip', () => {
    const entries = sampleEntries();
    const json = serializeSessionFile(entries, '2026-12-24T14:00:00.000Z');
    const parsed = parseSessionFile(json);

    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.file.format).toBe('plotmat-session');
    expect(parsed.file.schemaVersion).toBe(1);
    expect(parsed.file.exportedAt).toBe('2026-12-24T14:00:00.000Z');
    expect(parsed.file.entries).toEqual(entries);
  });

  it('rejects invalid JSON and malformed session schemas', () => {
    expect(parseSessionFile('{not valid json').ok).toBe(false);
    expect(parseSessionFile('[]').ok).toBe(false);
    expect(
      parseSessionFile(
        JSON.stringify({
          format: 'other-format',
          schemaVersion: 1,
          entries: [],
        }),
      ).ok,
    ).toBe(false);
    expect(
      parseSessionFile(
        JSON.stringify({
          format: 'plotmat-session',
          schemaVersion: 99,
          entries: [],
        }),
      ).ok,
    ).toBe(false);
    expect(
      parseSessionFile(
        JSON.stringify({
          format: 'plotmat-session',
          schemaVersion: 1,
          entries: 'not-an-array',
        }),
      ).ok,
    ).toBe(false);
    expect(
      parseSessionFile(
        JSON.stringify({
          format: 'plotmat-session',
          schemaVersion: 1,
          entries: [
            {
              id: 'e1',
              timestamp: '2026-12-24T00:00:00Z',
              sampleName: 'Amostra',
              techniqueId: 'xrd',
              techniqueLabel: 'DRX',
              summaryMetrics: { D: 42 }, // non-string value must fail
            },
          ],
        }),
      ).ok,
    ).toBe(false);
  });

  it('merges and replaces entries without duplicating matching IDs', () => {
    const existing = sampleEntries();
    const incoming: NotebookEntry[] = [
      {
        ...existing[0],
        sampleName: 'Aço 1020 #1 (revisado)',
      },
      createNotebookEntry({
        id: 'entry-3',
        timestamp: '2026-12-24T15:00:00.000Z',
        sampleName: 'Aço 1020 #1',
        techniqueId: 'electrochem',
        techniqueLabel: 'Eletroquímica',
        summaryMetrics: { E_corr: '-520,0 mV' },
      }),
    ];

    const merged = mergeNotebookEntries(existing, incoming, 'merge');
    expect(merged).toHaveLength(3);
    expect(merged[0].sampleName).toBe('Aço 1020 #1 (revisado)');
    expect(merged[2].id).toBe('entry-3');

    const replaced = mergeNotebookEntries(existing, incoming, 'replace');
    expect(replaced).toHaveLength(2);
    expect(replaced.map((e) => e.id)).toEqual(['entry-1', 'entry-3']);
  });

  it('handles localStorage load/save errors gracefully', () => {
    const store = new Map<string, string>();
    const memoryStorage: Pick<Storage, 'getItem' | 'setItem'> = {
      getItem: (k) => store.get(k) ?? null,
      setItem: (k, v) => {
        store.set(k, v);
      },
    };

    const entries = sampleEntries();
    expect(saveNotebookEntries(entries, memoryStorage)).toEqual({ ok: true });
    expect(loadNotebookEntries(memoryStorage)).toEqual(entries);

    // Corrupted JSON in localStorage
    store.set(NOTEBOOK_STORAGE_KEY, '{corrupted');
    expect(loadNotebookEntries(memoryStorage)).toEqual([]);

    // QuotaExceededError simulation
    const fullStorage: Pick<Storage, 'setItem'> = {
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const res = saveNotebookEntries(entries, fullStorage);
    expect(res.ok).toBe(false);
    expect(res.error).toContain('QuotaExceededError');
  });

  it('exports CSV with proper RFC 4180 quoting and TSV with sanitized tabs/newlines', () => {
    const entries: NotebookEntry[] = [
      createNotebookEntry({
        id: 'e-csv',
        timestamp: '2026-12-24T10:00:00.000Z',
        sampleName: 'Amostra, "Especial"',
        techniqueId: 'xrd',
        techniqueLabel: 'DRX',
        summaryMetrics: { '2θ': '25,30 °', D: '18,4 nm' },
        notes: 'Linha 1\nLinha 2\tTab',
      }),
    ];

    const csv = exportNotebookToCsv(entries);
    expect(csv).toContain('"Amostra, ""Especial"""');
    expect(csv).toContain('"Linha 1\nLinha 2\tTab"');

    const tsv = exportNotebookToTsv(entries);
    const lines = tsv.split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[1].split('\t')).toHaveLength(5);
    expect(lines[1]).toContain('Linha 1 Linha 2 Tab');
  });

  it('exports valid booktabs LaTeX table and escapes special characters', () => {
    const entries = sampleEntries();
    const latex = exportNotebookToLatex(entries);

    expect(latex).toContain('\\begin{table}[htbp]');
    expect(latex).toContain('\\toprule');
    expect(latex).toContain('\\midrule');
    expect(latex).toContain('\\bottomrule');
    expect(latex).toContain('\\end{table}');
    expect(latex).toContain('Aço 1020 \\#1');

    const escaped = escapeLatex('100% R_ct & $50 ± 2 °C');
    expect(escaped).toBe('100\\% R\\_ct \\& \\$50 $\\pm$ 2 $^{\\circ}$C');
  });

  it('extracts formatted summary metrics for representative modules', () => {
    const tensileMock = {
      youngsModulusGPa: 210.5,
      yieldStrengthMPa: 350.2,
      utsMPa: 520.8,
      fractureStrain: 0.185,
      toughnessMJm3: 75.4,
      hollomonFit: { n: 0.215 },
    } as unknown as TensileResult;
    const tensileMetrics = extractTensileMetrics(tensileMock);
    expect(tensileMetrics.E).toBe('210,50 GPa');
    expect(tensileMetrics.UTS).toBe('520,8 MPa');
    expect(tensileMetrics['ε_ruptura']).toBe('18,50 %');
    expect(tensileMetrics['n (Hollomon)']).toBe('0,215');

    const uvvisMock = {
      lambdaMaxNm: 412.3,
      peakValue: 1.452,
      tauc: { bandGapEv: 2.84, r2: 0.9987 },
    } as unknown as UvVisComputeResult;
    const uvvisMetrics = extractUvVisMetrics(uvvisMock);
    expect(uvvisMetrics['λ_máx']).toBe('412,3 nm');
    expect(uvvisMetrics['E_g (Tauc)']).toBe('2,84 eV');

    const xrdMock = {
      peaks: [
        { twoThetaDeg: 25.32, intensityNet: 1200, dSpacingAngstrom: 3.515, fwhmDeg: 0.42 },
      ],
      scherrer: { meanNm: 19.6 },
      williamsonHall: { applicable: true, crystalliteSizeNm: 22.1 },
      crystallinityIndexPct: 84.3,
    } as unknown as XrdResult;
    const xrdMetrics = extractXrdMetrics(xrdMock);
    expect(xrdMetrics['2θ principal']).toBe('25,32 °');
    expect(xrdMetrics['D (Scherrer)']).toBe('19,6 nm');
    expect(xrdMetrics.IC).toBe('84,3 %');

    const electrochemMock = {
      tafel: {
        valid: true,
        eCorrMv: -485.2,
        iCorrUaCm2: 12.45,
        betaAMvPerDec: 68.1,
        betaCMvPerDec: 112.4,
        corrosionRateMmYr: 0.145,
      },
      pitting: null,
      eisRandles: null,
    } as unknown as ElectrochemResult;
    const ecMetrics = extractElectrochemMetrics(electrochemMock);
    expect(ecMetrics.E_corr).toBe('-485,2 mV');
    expect(ecMetrics.i_corr).toBe('12,45 µA/cm²');
  });
});
