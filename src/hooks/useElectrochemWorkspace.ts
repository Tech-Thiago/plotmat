import { useCallback, useMemo, useRef, useState } from 'react';
import { getNextSeriesColor, getSeriesColor } from '../components/plot/palette.ts';
import {
  parseTabularData,
  readScientificFile,
} from '../core/parser/index.ts';
import type {
  AnalysisWarning,
  DecimalSeparator,
  DetectedDelimiter,
  ParsedTable,
} from '../core/types/index.ts';
import {
  computeElectrochem,
  ELECTROCHEM_SAMPLE_PRESETS,
  resolveElectrochemParams,
  type EisPoint,
  type ElectrochemCurrentUnit,
  type ElectrochemMode,
  type ElectrochemPotentialUnit,
  type ElectrochemResult,
  type ElectrochemSamplePreset,
  type ImpedanceUnit,
  type PolarizationPoint,
  type ReferenceElectrode,
  type ResolvedElectrochemParams,
  type ZImSignConvention,
} from '../modules/electrochem/index.ts';

export type ElectrochemDelimiterOverride = 'auto' | DetectedDelimiter;
export type ElectrochemDecimalOverride = 'auto' | DecimalSeparator;

function splitCsvLine(line: string, delimiter: DetectedDelimiter): string[] {
  if (delimiter === 'whitespace') {
    return line.trim().split(/\s+/);
  }
  return line.split(delimiter);
}

function isNumericToken(
  raw: string,
  delimiter: DetectedDelimiter,
  decimalOverride: ElectrochemDecimalOverride,
): boolean {
  const cleaned = raw.trim().replace(/^["']|["']$/g, '').trim();
  if (!cleaned) return false;
  if (/^(?:nan|inf|-inf|\+inf|infinity|null|n\/a|-|--)$/i.test(cleaned)) {
    return false;
  }

  let normalized = cleaned;
  if (decimalOverride === ',') {
    if (cleaned.includes('.') && cleaned.includes(',')) {
      normalized = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      normalized = cleaned.replace(',', '.');
    }
  } else if (decimalOverride === '.') {
    normalized = cleaned;
  } else if (delimiter !== ',') {
    if (cleaned.includes(',') && !cleaned.includes('.')) {
      normalized = cleaned.replace(',', '.');
    }
  }

  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(normalized)) {
    return false;
  }
  return Number.isFinite(Number(normalized));
}

function inferQuickDelimiter(
  lines: readonly string[],
  override: ElectrochemDelimiterOverride,
): DetectedDelimiter {
  if (override !== 'auto') return override;

  const sample = lines
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('//'))
    .slice(0, 20);

  if (sample.length === 0) return 'whitespace';

  // Prioridade estrutural: ';' e '\t' nunca são separadores decimais (protege CSV PT-BR)
  const minLinesHit = Math.max(1, Math.ceil(sample.length * 0.4));
  for (const strongDelim of [';', '\t'] as const) {
    let linesWithDelim = 0;
    for (const line of sample) {
      if (line.includes(strongDelim)) linesWithDelim += 1;
    }
    if (linesWithDelim >= minLinesHit) {
      return strongDelim;
    }
  }

  let linesWithComma = 0;
  for (const line of sample) {
    if (line.includes(',')) linesWithComma += 1;
  }
  if (linesWithComma >= minLinesHit) {
    return ',';
  }

  return 'whitespace';
}

/**
 * Pré-filtra linhas intermediárias corrompidas em CSVs de Corrosão & Eletroquímica:
 * - prioridade estrutural para `;` e `\t` sobre `,`
 * - descarta linhas com células vazias, NaN ou texto inválido nas colunas numéricas esperadas
 *   (2 colunas em Tafel/Pitting; 3 colunas em EIS)
 * - preserva cabeçalho e linhas válidas.
 */
export function sanitizeElectrochemCsvText(
  rawText: string,
  delimiterOverride: ElectrochemDelimiterOverride = 'auto',
  decimalOverride: ElectrochemDecimalOverride = 'auto',
  minNumericCells = 2,
): { cleanedText: string; droppedDirtyLines: number } {
  const lines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const delimiter = inferQuickDelimiter(lines, delimiterOverride);
  const joinDelim = delimiter === 'whitespace' ? '\t' : delimiter;

  const getCells = (line: string): string[] => {
    const rawCells = splitCsvLine(line, delimiter);
    if (
      delimiter !== 'whitespace' &&
      rawCells.length > 1 &&
      rawCells[rawCells.length - 1].trim() === ''
    ) {
      return rawCells.slice(0, -1);
    }
    return rawCells;
  };

  let headerIdx = -1;
  let expectedColsFromHeader = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) {
      continue;
    }
    const cells = getCells(trimmed);
    const hasAlpha = cells.some((c) => /[a-zA-ZÀ-ÿ]/.test(c));
    if (hasAlpha && cells.length >= minNumericCells) {
      headerIdx = i;
      expectedColsFromHeader = cells.length;
      break;
    }
    break;
  }

  const normalizeRow = (
    cells: readonly string[],
    expectedCols?: number,
  ): string[] | null => {
    const minCols = expectedCols ?? minNumericCells;
    if (cells.length < minCols) return null;
    const out: string[] = [];
    let numericCount = 0;

    for (let i = 0; i < cells.length; i += 1) {
      const cell = cells[i] ?? '';
      if (isNumericToken(cell, delimiter, decimalOverride)) {
        out.push(cell.trim());
        numericCount += 1;
      } else {
        return null;
      }
    }

    if (numericCount < minNumericCells) return null;
    return out;
  };

  let firstDataIdx = -1;
  let firstDataCols = 0;
  for (let i = Math.max(0, headerIdx + 1); i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) {
      continue;
    }
    const cells = getCells(trimmed);
    const norm = normalizeRow(cells);
    if (norm) {
      firstDataIdx = i;
      firstDataCols = norm.length;
      break;
    }
  }

  if (firstDataIdx === -1) {
    return { cleanedText: rawText, droppedDirtyLines: 0 };
  }

  const expectedCols = Math.max(expectedColsFromHeader, firstDataCols);
  const kept: string[] = lines.slice(0, firstDataIdx);
  let droppedDirtyLines = 0;

  for (let i = firstDataIdx; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#') || trimmed.startsWith('//')) continue;
    const cells = getCells(trimmed);
    const norm = normalizeRow(cells, expectedCols);
    if (norm) {
      kept.push(norm.join(joinDelim));
    } else {
      droppedDirtyLines += 1;
    }
  }

  return {
    cleanedText: kept.join('\n'),
    droppedDirtyLines,
  };
}

function normalizeHeader(name: string, unit?: string): string {
  return `${name} ${unit ?? ''}`
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Infere automaticamente modo (`tafel`, `pitting`, `eis_randles`), colunas,
 * unidades, eletrodo de referência e convenção de sinal de $Z''$ a partir de uma tabela importada.
 */
export function inferElectrochemFromTable(
  table: ParsedTable,
  fileName: string,
  fallbackMode: ElectrochemMode,
): {
  mode: ElectrochemMode;
  xColIndex: number;
  yColIndex: number;
  zColIndex: number;
  potentialUnit: ElectrochemPotentialUnit;
  currentUnit: ElectrochemCurrentUnit;
  referenceElectrode: ReferenceElectrode;
  impedanceUnit: ImpedanceUnit;
  zImSignConvention: ZImSignConvention;
} {
  const headers = table.columns.map((c) => normalizeHeader(c.name, c.unit));
  const rawNames = table.columns.map((c) => c.name.toLowerCase());
  const allText = `${fileName.toLowerCase()} ${headers.join(' ')}`;

  const findCol = (regex: RegExp, exclude: number[] = []): number =>
    headers.findIndex((h, idx) => !exclude.includes(idx) && regex.test(h));

  // 1. EIS: Frequência + Z' (Real) + Z'' (Imag)
  const freqCol = findCol(/(?:freq|\bhz\b|^f\s*\(|^f\s*\[|^f$)/);
  const zRealCol = findCol(
    /(?:z'|zre|z_re|z_real|zreal|\breal\b|z_r\b)/,
    freqCol >= 0 ? [freqCol] : [],
  );
  const zImagCol = findCol(
    /(?:z''|z"|zim|z_im|z_imag|zimag|\bimag\b|-z''|-zim|neg_z)/,
    [freqCol, zRealCol].filter((i) => i >= 0),
  );

  // 2. Polarização (Tafel / Pitting): Potencial + Densidade de Corrente
  const potCol = findCol(
    /(?:pot|\be\s*\(|\be\s*\[|\be_|volt|\bmv\b|\bwe\b|^e$)/,
  );
  const currCol = findCol(
    /(?:corr|curr|dens|\bi\s*\(|\bi\s*\[|\bi_|\bj\s*\(|\bj\s*\[|\bj_|\bua\b|µa|\bma\b|^i$|^j$)/,
    potCol >= 0 ? [potCol] : [],
  );

  let mode: ElectrochemMode = fallbackMode;
  let xColIndex = 0;
  let yColIndex = Math.min(1, Math.max(0, table.columns.length - 1));
  let zColIndex = Math.min(2, Math.max(0, table.columns.length - 1));

  let potentialUnit: ElectrochemPotentialUnit = 'V';
  let currentUnit: ElectrochemCurrentUnit = 'uA/cm2';
  let referenceElectrode: ReferenceElectrode = 'Ag/AgCl';
  let impedanceUnit: ImpedanceUnit = 'Ohm*cm2';
  let zImSignConvention: ZImSignConvention = 'standard';

  if (
    freqCol >= 0 &&
    zRealCol >= 0 &&
    zImagCol >= 0 &&
    table.columns.length >= 3
  ) {
    mode = 'eis_randles';
    xColIndex = freqCol;
    yColIndex = zRealCol;
    zColIndex = zImagCol;

    const zHeader = `${headers[zRealCol]} ${headers[zImagCol]} ${rawNames[zRealCol]} ${rawNames[zImagCol]}`;
    impedanceUnit =
      /cm2|cm\^2|cm²/.test(zHeader) ? 'Ohm*cm2' : 'Ohm';

    // Convenção de sinal de Z'': se maioria dos valores válidos for > 0, infere 'inverted' (-Z'' > 0)
    const zImVals = table.columns[zImagCol]?.values ?? [];
    let posCount = 0;
    let negCount = 0;
    for (const v of zImVals) {
      if (!Number.isFinite(v) || v === 0) continue;
      if (v > 0) posCount += 1;
      else negCount += 1;
    }
    zImSignConvention = posCount > negCount ? 'inverted' : 'standard';
  } else if (potCol >= 0 && currCol >= 0) {
    const isPittingHint = /(?:pit|pite|passiv|g61)/.test(allText);
    mode = isPittingHint ? 'pitting' : 'tafel';
    xColIndex = potCol;
    yColIndex = currCol;

    const ph = headers[potCol];
    const ch = headers[currCol];

    if (/\(mv\)|\[mv\]|\bmv\b/.test(ph)) {
      potentialUnit = 'mV';
    } else {
      potentialUnit = 'V';
    }

    if (/\bma\b|ma\/cm/.test(ch)) {
      currentUnit = 'mA/cm2';
    } else if (/\(a\/|\[a\/|a\/cm|a_cm/.test(ch) && !/ua|µa|ma/.test(ch)) {
      currentUnit = 'A/cm2';
    } else {
      currentUnit = 'uA/cm2';
    }

    if (/\bsce\b|calomel/.test(allText)) {
      referenceElectrode = 'SCE';
    } else if (/\bshe\b|\bnhe\b/.test(allText)) {
      referenceElectrode = 'SHE';
    } else if (/ag\/agcl|agcl/.test(allText)) {
      referenceElectrode = 'Ag/AgCl';
    }
  } else if (fallbackMode === 'eis_randles' && table.columns.length >= 3) {
    const zImVals = table.columns[2]?.values ?? [];
    let posCount = 0;
    let negCount = 0;
    for (const v of zImVals) {
      if (!Number.isFinite(v) || v === 0) continue;
      if (v > 0) posCount += 1;
      else negCount += 1;
    }
    zImSignConvention = posCount > negCount ? 'inverted' : 'standard';
  }

  return {
    mode,
    xColIndex,
    yColIndex,
    zColIndex,
    potentialUnit,
    currentUnit,
    referenceElectrode,
    impedanceUnit,
    zImSignConvention,
  };
}

export interface ElectrochemSampleSession {
  id: string;
  fileName: string;
  name: string;
  color: string;
  visible: boolean;
  rawText: string | null;
  parsedTable: ParsedTable | null;
  presetTafelPoints: PolarizationPoint[] | null;
  presetPittingPoints: PolarizationPoint[] | null;
  presetEisPoints: EisPoint[] | null;
  /** Em Tafel/Pitting: Potencial; em EIS: Frequência (Hz). */
  xColIndex: number;
  /** Em Tafel/Pitting: Densidade de corrente; em EIS: Z' (Real). */
  yColIndex: number;
  /** Em EIS: Z'' (Imaginária). */
  zColIndex: number;
  delimiterOverride: ElectrochemDelimiterOverride;
  decimalOverride: ElectrochemDecimalOverride;
  params: ResolvedElectrochemParams;
  result: ElectrochemResult | null;
  computeError: string | null;
  parseWarnings: AnalysisWarning[];
}

function evaluateElectrochemSession(
  parsedTable: ParsedTable | null,
  presetTafelPoints: readonly PolarizationPoint[] | null,
  presetPittingPoints: readonly PolarizationPoint[] | null,
  presetEisPoints: readonly EisPoint[] | null,
  xColIndex: number,
  yColIndex: number,
  zColIndex: number,
  params: ResolvedElectrochemParams,
  sampleName: string,
): { result: ElectrochemResult | null; computeError: string | null } {
  try {
    if (params.mode === 'tafel') {
      let tafelPoints: PolarizationPoint[] = [];
      if (parsedTable && parsedTable.columns.length >= 2) {
        const safeX =
          xColIndex >= 0 && xColIndex < parsedTable.columns.length
            ? xColIndex
            : 0;
        const safeY =
          yColIndex >= 0 && yColIndex < parsedTable.columns.length
            ? yColIndex
            : Math.min(1, parsedTable.columns.length - 1);
        const eVals = parsedTable.columns[safeX].values;
        const iVals = parsedTable.columns[safeY].values;
        const len = Math.min(eVals.length, iVals.length);
        for (let i = 0; i < len; i++) {
          tafelPoints.push({ potential: eVals[i], currentDensity: iVals[i] });
        }
      } else if (presetTafelPoints) {
        tafelPoints = [...presetTafelPoints];
      } else {
        return {
          result: null,
          computeError:
            'Carregue um CSV de polarização Tafel (Potencial × Densidade de Corrente) ou selecione o preset SAE 1020.',
        };
      }
      return {
        result: computeElectrochem({ tafelPoints, sampleName }, params),
        computeError: null,
      };
    }

    if (params.mode === 'pitting') {
      let pittingPoints: PolarizationPoint[] = [];
      if (parsedTable && parsedTable.columns.length >= 2) {
        const safeX =
          xColIndex >= 0 && xColIndex < parsedTable.columns.length
            ? xColIndex
            : 0;
        const safeY =
          yColIndex >= 0 && yColIndex < parsedTable.columns.length
            ? yColIndex
            : Math.min(1, parsedTable.columns.length - 1);
        const eVals = parsedTable.columns[safeX].values;
        const iVals = parsedTable.columns[safeY].values;
        const len = Math.min(eVals.length, iVals.length);
        for (let i = 0; i < len; i++) {
          pittingPoints.push({ potential: eVals[i], currentDensity: iVals[i] });
        }
      } else if (presetPittingPoints) {
        pittingPoints = [...presetPittingPoints];
      } else {
        return {
          result: null,
          computeError:
            'Carregue um CSV de polarização potenciodinâmica (Potencial × Densidade de Corrente) ou selecione o preset AISI 304.',
        };
      }
      return {
        result: computeElectrochem({ pittingPoints, sampleName }, params),
        computeError: null,
      };
    }

    // eis_randles (3 colunas: Frequência, Z', Z'')
    let eisPoints: EisPoint[] = [];
    if (parsedTable && parsedTable.columns.length >= 3) {
      const safeX =
        xColIndex >= 0 && xColIndex < parsedTable.columns.length
          ? xColIndex
          : 0;
      const safeY =
        yColIndex >= 0 && yColIndex < parsedTable.columns.length
          ? yColIndex
          : 1;
      const safeZ =
        zColIndex >= 0 && zColIndex < parsedTable.columns.length
          ? zColIndex
          : 2;
      const fVals = parsedTable.columns[safeX].values;
      const zrVals = parsedTable.columns[safeY].values;
      const ziVals = parsedTable.columns[safeZ].values;
      const len = Math.min(fVals.length, zrVals.length, ziVals.length);
      for (let i = 0; i < len; i++) {
        eisPoints.push({
          freqHz: fVals[i],
          zReal: zrVals[i],
          zImag: ziVals[i],
        });
      }
    } else if (presetEisPoints) {
      eisPoints = [...presetEisPoints];
    } else {
      return {
        result: null,
        computeError:
          'O modo EIS exige 3 colunas numéricas (Frequência, Z′ Real e Z″ Imaginária) ou o preset Randles-CPE.',
      };
    }

    return {
      result: computeElectrochem({ eisPoints, sampleName }, params),
      computeError: null,
    };
  } catch (err) {
    return {
      result: null,
      computeError:
        err instanceof Error
          ? err.message
          : 'Erro inesperado durante o cálculo de Corrosão & Eletroquímica.',
    };
  }
}

function cleanFileTitle(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '') || fileName;
}

/**
 * Gerencia o estado da bancada de Corrosão & Eletroquímica (`electrochem`).
 */
export function useElectrochemWorkspace() {
  const idCounterRef = useRef(1);
  const nextId = useCallback(() => {
    const id = `electrochem-${idCounterRef.current}`;
    idCounterRef.current += 1;
    return id;
  }, []);

  const [samples, setSamples] = useState<ElectrochemSampleSession[]>([]);
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);

  const activeSample = useMemo(
    () => samples.find((s) => s.id === activeSampleId) ?? samples[0] ?? null,
    [samples, activeSampleId],
  );

  const buildSessionFromFileText = useCallback(
    (
      rawText: string,
      fileName: string,
      colorIndex: number,
      preferredMode: ElectrochemMode = 'tafel',
      extraWarnings: readonly AnalysisWarning[] = [],
    ): ElectrochemSampleSession => {
      const name = cleanFileTitle(fileName);
      const { cleanedText, droppedDirtyLines } = sanitizeElectrochemCsvText(
        rawText,
        'auto',
        'auto',
        2,
      );
      const table = parseTabularData(cleanedText, { fileName });
      const mergedWarnings: AnalysisWarning[] = [
        ...extraWarnings,
        ...table.warnings,
      ];
      if (droppedDirtyLines > 0) {
        mergedWarnings.push({
          level: 'warning',
          code: 'DIRTY_ROWS_SANITIZED',
          message: `${droppedDirtyLines} linha(s) intermediária(s) inválida(s) foram descartadas automaticamente preservando o cabeçalho e os dados válidos.`,
        });
      }

      if (table.columns.length < 2 || table.rowCount < 2) {
        return {
          id: nextId(),
          fileName,
          name,
          color: getSeriesColor(colorIndex),
          visible: true,
          rawText,
          parsedTable: table,
          presetTafelPoints: null,
          presetPittingPoints: null,
          presetEisPoints: null,
          xColIndex: 0,
          yColIndex: Math.min(1, Math.max(0, table.columns.length - 1)),
          zColIndex: Math.min(2, Math.max(0, table.columns.length - 1)),
          delimiterOverride: 'auto',
          decimalOverride: 'auto',
          params: resolveElectrochemParams({ mode: preferredMode }),
          result: null,
          computeError:
            table.warnings[0]?.message ??
            `O arquivo "${fileName}" não contém ao menos 2 colunas numéricas válidas.`,
          parseWarnings: mergedWarnings,
        };
      }

      const inferred = inferElectrochemFromTable(table, fileName, preferredMode);
      const params = resolveElectrochemParams({
        mode: inferred.mode,
        potentialUnit: inferred.potentialUnit,
        currentUnit: inferred.currentUnit,
        referenceElectrode: inferred.referenceElectrode,
        impedanceUnit: inferred.impedanceUnit,
        zImSignConvention: inferred.zImSignConvention,
      });

      const evaluated = evaluateElectrochemSession(
        table,
        null,
        null,
        null,
        inferred.xColIndex,
        inferred.yColIndex,
        inferred.zColIndex,
        params,
        name,
      );

      return {
        id: nextId(),
        fileName,
        name,
        color: getSeriesColor(colorIndex),
        visible: true,
        rawText,
        parsedTable: table,
        presetTafelPoints: null,
        presetPittingPoints: null,
        presetEisPoints: null,
        xColIndex: inferred.xColIndex,
        yColIndex: inferred.yColIndex,
        zColIndex: inferred.zColIndex,
        delimiterOverride: 'auto',
        decimalOverride: 'auto',
        params,
        result: evaluated.result,
        computeError: evaluated.computeError,
        parseWarnings: mergedWarnings,
      };
    },
    [nextId],
  );

  const addFiles = useCallback(
    async (
      files: readonly File[],
      preferredMode?: ElectrochemMode,
    ): Promise<ElectrochemSampleSession[]> => {
      if (files.length === 0) return [];
      const readResults = await Promise.all(
        files.map((f) => readScientificFile(f)),
      );
      const modeHint = preferredMode ?? activeSample?.params.mode ?? 'tafel';

      let created: ElectrochemSampleSession[] = [];
      setSamples((prev) => {
        const batch = readResults.map((res, idx) =>
          buildSessionFromFileText(
            res.text,
            res.fileName,
            prev.length + idx,
            modeHint,
            res.warnings,
          ),
        );
        created = batch;
        return [...prev, ...batch];
      });

      setActiveSampleId((prevActive) => created[0]?.id ?? prevActive ?? null);
      return created;
    },
    [buildSessionFromFileText, activeSample?.params.mode],
  );

  const loadSamplePreset = useCallback(
    (preset: ElectrochemSamplePreset): ElectrochemSampleSession[] => {
      const params = resolveElectrochemParams(preset.params);
      const name = preset.name;
      const presetTafelPoints = preset.tafelPoints
        ? preset.tafelPoints.map((p) => ({ ...p }))
        : null;
      const presetPittingPoints = preset.pittingPoints
        ? preset.pittingPoints.map((p) => ({ ...p }))
        : null;
      const presetEisPoints = preset.eisPoints
        ? preset.eisPoints.map((p) => ({ ...p }))
        : null;

      const evaluated = evaluateElectrochemSession(
        null,
        presetTafelPoints,
        presetPittingPoints,
        presetEisPoints,
        0,
        1,
        2,
        params,
        name,
      );

      const session: ElectrochemSampleSession = {
        id: nextId(),
        fileName: `${preset.id}.csv`,
        name,
        color: getSeriesColor(0),
        visible: true,
        rawText: null,
        parsedTable: null,
        presetTafelPoints,
        presetPittingPoints,
        presetEisPoints,
        xColIndex: 0,
        yColIndex: 1,
        zColIndex: 2,
        delimiterOverride: 'auto',
        decimalOverride: 'auto',
        params,
        result: evaluated.result,
        computeError: evaluated.computeError,
        parseWarnings: [],
      };

      setSamples([session]);
      setActiveSampleId(session.id);
      return [session];
    },
    [nextId],
  );

  const loadDemoDefault = useCallback(
    () => loadSamplePreset(ELECTROCHEM_SAMPLE_PRESETS[0]),
    [loadSamplePreset],
  );

  const clearAllSamples = useCallback(() => {
    setSamples([]);
    setActiveSampleId(null);
    idCounterRef.current = 1;
  }, []);

  const renameSample = useCallback((id: string, nextName: string) => {
    const trimmed = nextName.trim();
    if (!trimmed) return;
    setSamples((prev) =>
      prev.map((s) => (s.id === id ? { ...s, name: trimmed } : s)),
    );
  }, []);

  const cycleSampleColor = useCallback((id: string) => {
    setSamples((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, color: getNextSeriesColor(s.color) } : s,
      ),
    );
  }, []);

  const toggleSampleVisibility = useCallback((id: string) => {
    setSamples((prev) =>
      prev.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s)),
    );
  }, []);

  const removeSample = useCallback((id: string) => {
    setSamples((prev) => {
      const idx = prev.findIndex((s) => s.id === id);
      if (idx === -1) return prev;
      const nextList = prev.filter((s) => s.id !== id);
      setActiveSampleId((prevActive) => {
        if (prevActive !== id) return prevActive;
        if (nextList.length === 0) return null;
        return nextList[Math.min(idx, nextList.length - 1)].id;
      });
      return nextList;
    });
  }, []);

  const updateSampleParams = useCallback(
    (id: string, nextParams: ResolvedElectrochemParams) => {
      setSamples((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const resolved = resolveElectrochemParams(nextParams);
          const evaluated = evaluateElectrochemSession(
            s.parsedTable,
            s.presetTafelPoints,
            s.presetPittingPoints,
            s.presetEisPoints,
            s.xColIndex,
            s.yColIndex,
            s.zColIndex,
            resolved,
            s.name,
          );
          return {
            ...s,
            params: resolved,
            result: evaluated.result,
            computeError: evaluated.computeError,
          };
        }),
      );
    },
    [],
  );

  const updateSampleColumns = useCallback(
    (id: string, nextX: number, nextY: number, nextZ?: number) => {
      setSamples((prev) =>
        prev.map((s) => {
          if (s.id !== id || !s.parsedTable) return s;
          const resolvedZ = nextZ ?? s.zColIndex;
          const evaluated = evaluateElectrochemSession(
            s.parsedTable,
            s.presetTafelPoints,
            s.presetPittingPoints,
            s.presetEisPoints,
            nextX,
            nextY,
            resolvedZ,
            s.params,
            s.name,
          );
          return {
            ...s,
            xColIndex: nextX,
            yColIndex: nextY,
            zColIndex: resolvedZ,
            result: evaluated.result,
            computeError: evaluated.computeError,
          };
        }),
      );
    },
    [],
  );

  const updateSampleParseOverrides = useCallback(
    (
      id: string,
      delimiterOverride: ElectrochemDelimiterOverride,
      decimalOverride: ElectrochemDecimalOverride,
    ) => {
      setSamples((prev) =>
        prev.map((s) => {
          if (s.id !== id || !s.rawText) return s;
          const minCols = s.params.mode === 'eis_randles' ? 3 : 2;
          const { cleanedText, droppedDirtyLines } = sanitizeElectrochemCsvText(
            s.rawText,
            delimiterOverride,
            decimalOverride,
            minCols,
          );
          const table = parseTabularData(cleanedText, {
            fileName: s.fileName,
            delimiter:
              delimiterOverride === 'auto' ? undefined : delimiterOverride,
            decimalSeparator:
              decimalOverride === 'auto' ? undefined : decimalOverride,
          });
          const warnings: AnalysisWarning[] = [...table.warnings];
          if (droppedDirtyLines > 0) {
            warnings.push({
              level: 'warning',
              code: 'DIRTY_ROWS_SANITIZED',
              message: `${droppedDirtyLines} linha(s) intermediária(s) inválida(s) foram descartadas automaticamente preservando o cabeçalho e os dados válidos.`,
            });
          }
          const inferred = inferElectrochemFromTable(
            table,
            s.fileName,
            s.params.mode,
          );
          const safeX =
            s.xColIndex < table.columns.length ? s.xColIndex : inferred.xColIndex;
          const safeY =
            s.yColIndex < table.columns.length ? s.yColIndex : inferred.yColIndex;
          const safeZ =
            s.zColIndex < table.columns.length ? s.zColIndex : inferred.zColIndex;

          const evaluated = evaluateElectrochemSession(
            table,
            null,
            null,
            null,
            safeX,
            safeY,
            safeZ,
            s.params,
            s.name,
          );
          return {
            ...s,
            parsedTable: table,
            xColIndex: safeX,
            yColIndex: safeY,
            zColIndex: safeZ,
            delimiterOverride,
            decimalOverride,
            parseWarnings: warnings,
            result: evaluated.result,
            computeError: evaluated.computeError,
          };
        }),
      );
    },
    [],
  );

  return {
    samples,
    activeSampleId,
    activeSample,
    setActiveSampleId,
    addFiles,
    loadSamplePreset,
    loadDemoDefault,
    clearAllSamples,
    renameSample,
    cycleSampleColor,
    toggleSampleVisibility,
    removeSample,
    updateSampleParams,
    updateSampleColumns,
    updateSampleParseOverrides,
  };
}
