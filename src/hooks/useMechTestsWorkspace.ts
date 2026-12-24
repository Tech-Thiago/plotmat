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
  computeMechTests,
  MECHTESTS_SAMPLE_PRESETS,
  resolveMechTestsParams,
  type CharpyEnergyUnit,
  type CharpyPoint,
  type CharpyTempUnit,
  type FatiguePoint,
  type FatigueStressUnit,
  type HardnessDistanceUnit,
  type HardnessPoint,
  type HardnessScale,
  type MechTestsMode,
  type MechTestsResult,
  type MechTestsSamplePreset,
  type ResolvedMechTestsParams,
} from '../modules/mechtests/index.ts';

export type MechTestsDelimiterOverride = 'auto' | DetectedDelimiter;
export type MechTestsDecimalOverride = 'auto' | DecimalSeparator;

function splitCsvLine(line: string, delimiter: DetectedDelimiter): string[] {
  if (delimiter === 'whitespace') {
    return line.trim().split(/\s+/);
  }
  return line.split(delimiter);
}

function isNumericToken(
  raw: string,
  delimiter: DetectedDelimiter,
  decimalOverride: MechTestsDecimalOverride,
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

function parseRunoutToken(raw: string): '0' | '1' | null {
  const cleaned = raw.trim().replace(/^["']|["']$/g, '').trim().toLowerCase();
  if (!cleaned) return null;
  if (
    cleaned === '1' ||
    cleaned === 'true' ||
    cleaned === 'sim' ||
    cleaned === 's' ||
    cleaned === 'yes' ||
    cleaned === 'y' ||
    cleaned === 'ro' ||
    cleaned === 'runout' ||
    cleaned === 'run-out' ||
    cleaned === 'run_out' ||
    cleaned === 'suspenso'
  ) {
    return '1';
  }
  if (
    cleaned === '0' ||
    cleaned === 'false' ||
    cleaned === 'nao' ||
    cleaned === 'não' ||
    cleaned === 'n' ||
    cleaned === 'no' ||
    cleaned === 'f' ||
    cleaned === 'fail' ||
    cleaned === 'falha' ||
    cleaned === 'fratura'
  ) {
    return '0';
  }
  return null;
}

function inferQuickDelimiter(
  lines: readonly string[],
  override: MechTestsDelimiterOverride,
): DetectedDelimiter {
  if (override !== 'auto') return override;

  const sample = lines
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('//'))
    .slice(0, 20);

  if (sample.length === 0) return 'whitespace';

  // Prioridade estrutural: ';' e '\t' nunca são separadores decimais (protege CSV PT-BR com vírgula decimal)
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

const RUNOUT_HEADER_REGEX = /(?:run[\s_-]?out|suspens|censur|status|ro\b)/i;

/**
 * Pré-filtra linhas intermediárias corrompidas em CSVs de Ensaios Mecânicos:
 * - prioridade estrutural para ';' e '\t' sobre ','
 * - descarta linhas com células vazias, NaN ou texto inválido nas colunas numéricas esperadas
 * - normaliza colunas booleanas/texto de run-out (`1`, `true`, `sim`, `ro`, `runout`) para `1`/`0`
 */
export function sanitizeMechTestsCsvText(
  rawText: string,
  delimiterOverride: MechTestsDelimiterOverride = 'auto',
  decimalOverride: MechTestsDecimalOverride = 'auto',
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

  // Detecta possível índice de coluna booleana de run-out a partir do cabeçalho
  let headerIdx = -1;
  let runoutColHint: number | null = null;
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
      const roIdx = cells.findIndex((c) => RUNOUT_HEADER_REGEX.test(c));
      if (roIdx >= 0) runoutColHint = roIdx;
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
        continue;
      }
      // Aceita coluna booleana/texto de run-out (detectada pelo cabeçalho ou última coluna em linha >= 3 cols)
      const isRunoutCandidate =
        i === runoutColHint ||
        (runoutColHint === null && cells.length >= 3 && i === cells.length - 1);
      if (isRunoutCandidate) {
        const parsedBool = parseRunoutToken(cell);
        if (parsedBool !== null) {
          out.push(parsedBool);
          continue;
        }
      }
      return null;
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
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Infere automaticamente modo, colunas e unidades a partir dos cabeçalhos de um CSV importado.
 */
export function inferMechTestsFromTable(
  table: ParsedTable,
  fallbackMode: MechTestsMode,
): {
  mode: MechTestsMode;
  xColIndex: number;
  yColIndex: number;
  runoutColIndex: number | null;
  stressUnit: FatigueStressUnit;
  tempUnit: CharpyTempUnit;
  energyUnit: CharpyEnergyUnit;
  scale: HardnessScale;
  distanceUnit: HardnessDistanceUnit;
  thresholdHardness: number;
} {
  const headers = table.columns.map((c) => normalizeHeader(c.name, c.unit));

  const findCol = (regex: RegExp): number =>
    headers.findIndex((h) => regex.test(h));

  // 1. Fadiga S-N
  const cyclesCol = findCol(/(?:ciclo|cycle|n_ciclos|\bn\b|nf\b|vida|life)/);
  const stressCol = findCol(/(?:tensao|stress|mpa|gpa|ksi|\bsa\b|smax|deltas|amplitude)/);
  const runoutCol = findCol(/(?:run[\s_-]?out|suspens|censur|status|\bro\b)/);

  // 2. Charpy DBTT
  const tempCol = findCol(/(?:temp|\bt\b|celsius|kelvin|°c|\bc\b)/);
  const energyCol = findCol(/(?:energ|charpy|impact|joule|ft[\s._-]?lbf|\bj\b|kv\b)/);

  // 3. Perfil de Dureza
  const distCol = findCol(/(?:dist|prof|depth|\bpos|camada|\bx\b|mm\b|um\b|µm)/);
  const hardCol = findCol(/(?:durez|hard|\bhv\b|\bhrc\b|\bhbw\b|\bhra\b|vickers|rockwell|brinell)/);

  let mode: MechTestsMode = fallbackMode;
  let xColIndex = 0;
  let yColIndex = Math.min(1, Math.max(0, table.columns.length - 1));
  let runoutColIndex: number | null = null;

  let stressUnit: FatigueStressUnit = 'MPa';
  let tempUnit: CharpyTempUnit = 'C';
  let energyUnit: CharpyEnergyUnit = 'J';
  let scale: HardnessScale = 'HV';
  let distanceUnit: HardnessDistanceUnit = 'mm';
  let thresholdHardness = 550;

  if (cyclesCol >= 0 && stressCol >= 0 && cyclesCol !== stressCol) {
    mode = 'fatigue_sn';
    // Em fadiga: xColIndex = tensão (stress), yColIndex = ciclos (cycles)
    xColIndex = stressCol;
    yColIndex = cyclesCol;
    if (runoutCol >= 0 && runoutCol !== stressCol && runoutCol !== cyclesCol) {
      runoutColIndex = runoutCol;
    }
    const sh = headers[stressCol];
    if (/\bgpa\b/.test(sh)) stressUnit = 'GPa';
    else if (/\bksi\b/.test(sh)) stressUnit = 'ksi';
    else stressUnit = 'MPa';
  } else if (tempCol >= 0 && energyCol >= 0 && tempCol !== energyCol) {
    mode = 'charpy_dbtt';
    xColIndex = tempCol;
    yColIndex = energyCol;
    const th = headers[tempCol];
    const eh = headers[energyCol];
    if (/\bkelvin\b|\(k\)|\[k\]|\bk\b/.test(th) && !/c/.test(th)) {
      tempUnit = 'K';
    } else {
      tempUnit = 'C';
    }
    if (/ft|lbf/.test(eh)) {
      energyUnit = 'ft_lbf';
    } else {
      energyUnit = 'J';
    }
  } else if (distCol >= 0 && hardCol >= 0 && distCol !== hardCol) {
    mode = 'hardness_profile';
    xColIndex = distCol;
    yColIndex = hardCol;
    const dh = headers[distCol];
    const hh = headers[hardCol];
    if (/\bhrc\b|rockwell\s*c/.test(hh)) {
      scale = 'HRC';
      thresholdHardness = 50;
    } else if (/\bhbw\b|brinell/.test(hh)) {
      scale = 'HBW';
      thresholdHardness = 550;
    } else if (/\bhra\b|rockwell\s*a/.test(hh)) {
      scale = 'HRA';
      thresholdHardness = 75;
    } else {
      scale = 'HV';
      thresholdHardness = 550;
    }
    if (/um\b|µm|micro/.test(dh)) {
      distanceUnit = 'um';
    } else {
      distanceUnit = 'mm';
    }
  } else if (fallbackMode === 'fatigue_sn') {
    if (runoutCol >= 0 && runoutCol !== xColIndex && runoutCol !== yColIndex) {
      runoutColIndex = runoutCol;
    }
  }

  return {
    mode,
    xColIndex,
    yColIndex,
    runoutColIndex,
    stressUnit,
    tempUnit,
    energyUnit,
    scale,
    distanceUnit,
    thresholdHardness,
  };
}

export interface MechTestsSampleSession {
  id: string;
  fileName: string;
  name: string;
  color: string;
  visible: boolean;
  rawText: string | null;
  parsedTable: ParsedTable | null;
  presetFatiguePoints: FatiguePoint[] | null;
  presetCharpyPoints: CharpyPoint[] | null;
  presetHardnessPoints: HardnessPoint[] | null;
  /** Em `fatigue_sn`: Tensão; em `charpy_dbtt`: Temperatura; em `hardness_profile`: Distância. */
  xColIndex: number;
  /** Em `fatigue_sn`: Ciclos; em `charpy_dbtt`: Energia; em `hardness_profile`: Dureza. */
  yColIndex: number;
  /** Em `fatigue_sn`: coluna opcional booleana (0/1) para run-out. */
  runoutColIndex: number | null;
  delimiterOverride: MechTestsDelimiterOverride;
  decimalOverride: MechTestsDecimalOverride;
  params: ResolvedMechTestsParams;
  result: MechTestsResult | null;
  computeError: string | null;
  parseWarnings: AnalysisWarning[];
}

function evaluateMechTestsSession(
  parsedTable: ParsedTable | null,
  presetFatiguePoints: readonly FatiguePoint[] | null,
  presetCharpyPoints: readonly CharpyPoint[] | null,
  presetHardnessPoints: readonly HardnessPoint[] | null,
  xColIndex: number,
  yColIndex: number,
  runoutColIndex: number | null,
  params: ResolvedMechTestsParams,
  sampleName: string,
): { result: MechTestsResult | null; computeError: string | null } {
  try {
    if (params.mode === 'fatigue_sn') {
      let fatiguePoints: FatiguePoint[] = [];
      if (parsedTable && parsedTable.columns.length >= 2) {
        const safeX =
          xColIndex >= 0 && xColIndex < parsedTable.columns.length
            ? xColIndex
            : 0;
        const safeY =
          yColIndex >= 0 && yColIndex < parsedTable.columns.length
            ? yColIndex
            : Math.min(1, parsedTable.columns.length - 1);
        const sVals = parsedTable.columns[safeX].values;
        const nVals = parsedTable.columns[safeY].values;
        const roVals =
          runoutColIndex !== null &&
          runoutColIndex >= 0 &&
          runoutColIndex < parsedTable.columns.length
            ? parsedTable.columns[runoutColIndex].values
            : null;
        const len = Math.min(sVals.length, nVals.length);
        for (let i = 0; i < len; i++) {
          fatiguePoints.push({
            stress: sVals[i],
            cycles: nVals[i],
            isRunout: roVals ? roVals[i] >= 0.5 : undefined,
          });
        }
      } else if (presetFatiguePoints) {
        fatiguePoints = [...presetFatiguePoints];
      } else {
        return {
          result: null,
          computeError:
            'Carregue um CSV de fadiga (Tensão × Ciclos) ou selecione o preset SAE 4340.',
        };
      }
      return {
        result: computeMechTests({ fatiguePoints, sampleName }, params),
        computeError: null,
      };
    }

    if (params.mode === 'charpy_dbtt') {
      let charpyPoints: CharpyPoint[] = [];
      if (parsedTable && parsedTable.columns.length >= 2) {
        const safeX =
          xColIndex >= 0 && xColIndex < parsedTable.columns.length
            ? xColIndex
            : 0;
        const safeY =
          yColIndex >= 0 && yColIndex < parsedTable.columns.length
            ? yColIndex
            : Math.min(1, parsedTable.columns.length - 1);
        const tVals = parsedTable.columns[safeX].values;
        const eVals = parsedTable.columns[safeY].values;
        const len = Math.min(tVals.length, eVals.length);
        for (let i = 0; i < len; i++) {
          charpyPoints.push({ temp: tVals[i], energy: eVals[i] });
        }
      } else if (presetCharpyPoints) {
        charpyPoints = [...presetCharpyPoints];
      } else {
        return {
          result: null,
          computeError:
            'Carregue um CSV Charpy (Temperatura × Energia) ou selecione o preset ASTM A36.',
        };
      }
      return {
        result: computeMechTests({ charpyPoints, sampleName }, params),
        computeError: null,
      };
    }

    // hardness_profile
    let hardnessPoints: HardnessPoint[] = [];
    if (parsedTable && parsedTable.columns.length >= 2) {
      const safeX =
        xColIndex >= 0 && xColIndex < parsedTable.columns.length
          ? xColIndex
          : 0;
      const safeY =
        yColIndex >= 0 && yColIndex < parsedTable.columns.length
          ? yColIndex
          : Math.min(1, parsedTable.columns.length - 1);
      const dVals = parsedTable.columns[safeX].values;
      const hVals = parsedTable.columns[safeY].values;
      const len = Math.min(dVals.length, hVals.length);
      for (let i = 0; i < len; i++) {
        hardnessPoints.push({ distance: dVals[i], hardness: hVals[i] });
      }
    } else if (presetHardnessPoints) {
      hardnessPoints = [...presetHardnessPoints];
    } else {
      return {
        result: null,
        computeError:
          'Carregue um CSV de perfil de dureza (Distância × Dureza) ou selecione o preset SAE 8620.',
      };
    }

    return {
      result: computeMechTests({ hardnessPoints, sampleName }, params),
      computeError: null,
    };
  } catch (err) {
    return {
      result: null,
      computeError:
        err instanceof Error
          ? err.message
          : 'Erro inesperado durante o cálculo de Ensaios Mecânicos Complementares.',
    };
  }
}

function cleanFileTitle(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '') || fileName;
}

/**
 * Gerencia o estado da bancada de Ensaios Mecânicos Complementares (`mechtests`).
 */
export function useMechTestsWorkspace() {
  const idCounterRef = useRef(1);
  const nextId = useCallback(() => {
    const id = `mechtests-${idCounterRef.current}`;
    idCounterRef.current += 1;
    return id;
  }, []);

  const [samples, setSamples] = useState<MechTestsSampleSession[]>([]);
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
      preferredMode: MechTestsMode = 'fatigue_sn',
      extraWarnings: readonly AnalysisWarning[] = [],
    ): MechTestsSampleSession => {
      const name = cleanFileTitle(fileName);
      const { cleanedText, droppedDirtyLines } = sanitizeMechTestsCsvText(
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
          message: `${droppedDirtyLines} linha(s) intermediária(s) inválida(s) foram descartadas automaticamente preservando o cabeçalho original.`,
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
          presetFatiguePoints: null,
          presetCharpyPoints: null,
          presetHardnessPoints: null,
          xColIndex: 0,
          yColIndex: Math.min(1, Math.max(0, table.columns.length - 1)),
          runoutColIndex: null,
          delimiterOverride: 'auto',
          decimalOverride: 'auto',
          params: resolveMechTestsParams({ mode: preferredMode }),
          result: null,
          computeError:
            table.warnings[0]?.message ??
            `O arquivo "${fileName}" não contém ao menos 2 colunas numéricas válidas.`,
          parseWarnings: mergedWarnings,
        };
      }

      const inferred = inferMechTestsFromTable(table, preferredMode);
      const params = resolveMechTestsParams({
        mode: inferred.mode,
        stressUnit: inferred.stressUnit,
        tempUnit: inferred.tempUnit,
        energyUnit: inferred.energyUnit,
        scale: inferred.scale,
        distanceUnit: inferred.distanceUnit,
        thresholdHardness: inferred.thresholdHardness,
      });

      const evaluated = evaluateMechTestsSession(
        table,
        null,
        null,
        null,
        inferred.xColIndex,
        inferred.yColIndex,
        inferred.runoutColIndex,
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
        presetFatiguePoints: null,
        presetCharpyPoints: null,
        presetHardnessPoints: null,
        xColIndex: inferred.xColIndex,
        yColIndex: inferred.yColIndex,
        runoutColIndex: inferred.runoutColIndex,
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
      preferredMode?: MechTestsMode,
    ): Promise<MechTestsSampleSession[]> => {
      if (files.length === 0) return [];
      const readResults = await Promise.all(
        files.map((f) => readScientificFile(f)),
      );
      const modeHint = preferredMode ?? activeSample?.params.mode ?? 'fatigue_sn';

      let created: MechTestsSampleSession[] = [];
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
    (preset: MechTestsSamplePreset): MechTestsSampleSession[] => {
      const params = resolveMechTestsParams(preset.params);
      const name = preset.input.sampleName ?? preset.name;
      const presetFatiguePoints = preset.input.fatiguePoints
        ? [...preset.input.fatiguePoints]
        : null;
      const presetCharpyPoints = preset.input.charpyPoints
        ? [...preset.input.charpyPoints]
        : null;
      const presetHardnessPoints = preset.input.hardnessPoints
        ? [...preset.input.hardnessPoints]
        : null;

      const evaluated = evaluateMechTestsSession(
        null,
        presetFatiguePoints,
        presetCharpyPoints,
        presetHardnessPoints,
        0,
        1,
        null,
        params,
        name,
      );

      const session: MechTestsSampleSession = {
        id: nextId(),
        fileName: `${preset.id}.csv`,
        name,
        color: getSeriesColor(0),
        visible: true,
        rawText: null,
        parsedTable: null,
        presetFatiguePoints,
        presetCharpyPoints,
        presetHardnessPoints,
        xColIndex: 0,
        yColIndex: 1,
        runoutColIndex: null,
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
    () => loadSamplePreset(MECHTESTS_SAMPLE_PRESETS[0]),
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
    (id: string, nextParams: ResolvedMechTestsParams) => {
      setSamples((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const resolved = resolveMechTestsParams(nextParams);
          const evaluated = evaluateMechTestsSession(
            s.parsedTable,
            s.presetFatiguePoints,
            s.presetCharpyPoints,
            s.presetHardnessPoints,
            s.xColIndex,
            s.yColIndex,
            s.runoutColIndex,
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
    (
      id: string,
      nextX: number,
      nextY: number,
      nextRunout: number | null,
    ) => {
      setSamples((prev) =>
        prev.map((s) => {
          if (s.id !== id || !s.parsedTable) return s;
          const evaluated = evaluateMechTestsSession(
            s.parsedTable,
            s.presetFatiguePoints,
            s.presetCharpyPoints,
            s.presetHardnessPoints,
            nextX,
            nextY,
            nextRunout,
            s.params,
            s.name,
          );
          return {
            ...s,
            xColIndex: nextX,
            yColIndex: nextY,
            runoutColIndex: nextRunout,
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
      delimiterOverride: MechTestsDelimiterOverride,
      decimalOverride: MechTestsDecimalOverride,
    ) => {
      setSamples((prev) =>
        prev.map((s) => {
          if (s.id !== id || !s.rawText) return s;
          const { cleanedText, droppedDirtyLines } = sanitizeMechTestsCsvText(
            s.rawText,
            delimiterOverride,
            decimalOverride,
            2,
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
              message: `${droppedDirtyLines} linha(s) intermediária(s) inválida(s) foram descartadas automaticamente preservando o cabeçalho original.`,
            });
          }
          const inferred = inferMechTestsFromTable(table, s.params.mode);
          const safeX =
            s.xColIndex < table.columns.length ? s.xColIndex : inferred.xColIndex;
          const safeY =
            s.yColIndex < table.columns.length ? s.yColIndex : inferred.yColIndex;
          const safeRo =
            s.runoutColIndex !== null && s.runoutColIndex < table.columns.length
              ? s.runoutColIndex
              : inferred.runoutColIndex;

          const evaluated = evaluateMechTestsSession(
            table,
            null,
            null,
            null,
            safeX,
            safeY,
            safeRo,
            s.params,
            s.name,
          );
          return {
            ...s,
            parsedTable: table,
            xColIndex: safeX,
            yColIndex: safeY,
            runoutColIndex: safeRo,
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
