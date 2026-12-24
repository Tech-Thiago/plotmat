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
  computeElectromag,
  ELECTROMAG_SAMPLE_PRESETS,
  resolveElectromagParams,
  type ArrheniusPoint,
  type ArrheniusTempUnit,
  type ConductivityUnit,
  type ElectromagMode,
  type ElectromagResult,
  type ElectromagSamplePreset,
  type HysteresisCurveType,
  type HysteresisPoint,
  type IvCurrentUnit,
  type IvModel,
  type IvPoint,
  type IvVoltageUnit,
  type MagneticFieldUnit,
  type MagnetizationUnit,
  type ResolvedElectromagParams,
} from '../modules/electromag/index.ts';

export type ElectromagDelimiterOverride = 'auto' | DetectedDelimiter;
export type ElectromagDecimalOverride = 'auto' | DecimalSeparator;

function splitCsvLine(line: string, delimiter: DetectedDelimiter): string[] {
  if (delimiter === 'whitespace') {
    return line.trim().split(/\s+/);
  }
  return line.split(delimiter);
}

function isNumericToken(
  raw: string,
  delimiter: DetectedDelimiter,
  decimalOverride: ElectromagDecimalOverride,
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
  override: ElectromagDelimiterOverride,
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

/**
 * Pré-filtra linhas intermediárias corrompidas em CSVs de Propriedades Elétricas & Magnéticas:
 * - prioridade estrutural para ';' e '\t' sobre ','
 * - descarta linhas com células vazias, NaN ou texto inválido nas colunas numéricas esperadas
 * - preserva rigorosamente a ordem sequencial das linhas (essencial para laços de histerese M–H / B–H)
 */
export function sanitizeElectromagCsvText(
  rawText: string,
  delimiterOverride: ElectromagDelimiterOverride = 'auto',
  decimalOverride: ElectromagDecimalOverride = 'auto',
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
 * Infere automaticamente modo, colunas, modelo e unidades a partir dos cabeçalhos
 * e do nome de arquivo de um CSV importado no módulo `electromag`.
 */
export function inferElectromagFromTable(
  table: ParsedTable,
  fileName: string,
  fallbackMode: ElectromagMode,
): {
  mode: ElectromagMode;
  xColIndex: number;
  yColIndex: number;
  ivModel: IvModel;
  voltageUnit: IvVoltageUnit;
  currentUnit: IvCurrentUnit;
  tempUnit: ArrheniusTempUnit;
  condUnit: ConductivityUnit;
  fieldUnit: MagneticFieldUnit;
  magUnit: MagnetizationUnit;
  curveType: HysteresisCurveType;
} {
  const headers = table.columns.map((c) => normalizeHeader(c.name, c.unit));
  const rawNames = table.columns.map((c) => c.name.toLowerCase());
  const allText = `${fileName.toLowerCase()} ${headers.join(' ')}`;

  const findCol = (regex: RegExp): number =>
    headers.findIndex((h) => regex.test(h));

  // 1. Histerese Magnética (M-H / B-H)
  const fieldCol = findCol(
    /(?:campo|field|\bkoe\b|\boe\b|ka\/m|a\/m|\bh\s*\(|\bh\s*\[|^h\b)/,
  );
  const magCol = findCol(
    /(?:mag|emu|a[·.\s]*m2\/kg|induc|flux\s*density|tesla|\bb\s*\(|\bb\s*\[|^m\b|^b\b)/,
  );

  // 2. Condutividade Arrhenius
  const tempCol = findCol(/(?:temp|t_c|t_k|celsius|kelvin|\bt\s*\(|\bt\s*\[|^t$)/);
  const condCol = findCol(/(?:cond|sigma|s\/cm|s\/m|ms\/cm)/);

  // 3. Curva I-V
  const voltCol = findCol(/(?:tens|volt|\bv\s*\(|\bv\s*\[|\bmv\b|^v$)/);
  const currCol = findCol(/(?:corr|curr|amp|\bma\b|\bua\b|µa|\bi\s*\(|\bi\s*\[|^i$)/);

  let mode: ElectromagMode = fallbackMode;
  let xColIndex = 0;
  let yColIndex = Math.min(1, Math.max(0, table.columns.length - 1));

  let ivModel: IvModel = 'ohmic';
  let voltageUnit: IvVoltageUnit = 'V';
  let currentUnit: IvCurrentUnit = 'mA';
  let tempUnit: ArrheniusTempUnit = 'C';
  let condUnit: ConductivityUnit = 'S/cm';
  let fieldUnit: MagneticFieldUnit = 'Oe';
  let magUnit: MagnetizationUnit = 'emu/g';
  let curveType: HysteresisCurveType = 'MH';

  if (fieldCol >= 0 && magCol >= 0 && fieldCol !== magCol) {
    mode = 'hysteresis_mh';
    xColIndex = fieldCol;
    yColIndex = magCol;

    const fh = headers[fieldCol];
    const mh = headers[magCol];
    const rawM = rawNames[magCol];
    const fieldUnitRaw = (table.columns[fieldCol]?.unit ?? '').trim().toLowerCase();
    const magUnitRaw = (table.columns[magCol]?.unit ?? '').trim().toLowerCase();

    const isTeslaField =
      fieldUnitRaw === 't' ||
      fieldUnitRaw === 'tesla' ||
      /(?:\btesla\b|\(t\)|\[t\]|(?:_|\s)t$)/.test(fh);

    if (/\bkoe\b/.test(fh)) fieldUnit = 'kOe';
    else if (/ka\/m/.test(fh)) fieldUnit = 'kA/m';
    else if (/a\/m/.test(fh)) fieldUnit = 'A/m';
    else if (isTeslaField) fieldUnit = 'T';
    else fieldUnit = 'Oe';

    const isTeslaMag =
      magUnitRaw === 't' ||
      magUnitRaw === 'tesla' ||
      /(?:\btesla\b|\(t\)|\[t\]|(?:_|\s)t$)/.test(mh);

    if (/emu\/g/.test(mh)) magUnit = 'emu/g';
    else if (/a[·.\s]*m2\/kg|a·m²\/kg/.test(mh)) magUnit = 'A·m²/kg';
    else if (/ka\/m/.test(mh)) magUnit = 'kA/m';
    else if (isTeslaMag) magUnit = 'T';
    else magUnit = 'emu/g';

    if (
      /induc|flux\s*density|\bb\b|\bb\s*\(|\bb\s*\[/.test(mh) ||
      /^b(\b|\s|\(|\[|_)/.test(rawM)
    ) {
      curveType = 'BH';
      if (magUnit === 'emu/g' && isTeslaMag) {
        magUnit = 'T';
      }
    } else {
      curveType = 'MH';
    }
  } else if (tempCol >= 0 && condCol >= 0 && tempCol !== condCol) {
    mode = 'arrhenius_cond';
    xColIndex = tempCol;
    yColIndex = condCol;

    const th = headers[tempCol];
    const ch = headers[condCol];
    const tempUnitRaw = (table.columns[tempCol]?.unit ?? '').trim().toLowerCase();

    const isCelsius =
      tempUnitRaw === 'c' ||
      tempUnitRaw === '°c' ||
      tempUnitRaw === 'celsius' ||
      /(?:t_c|celsius|°c|\(c\)|\[c\]|(?:_|\s)c$)/.test(th);
    const isKelvin =
      !isCelsius &&
      !/ka\/m|\bkoe\b/.test(th) &&
      (tempUnitRaw === 'k' ||
        tempUnitRaw === 'kelvin' ||
        /(?:t_k|\bkelvin\b|\(k\)|\[k\]|(?:_|\s)k$)/.test(th));

    tempUnit = isKelvin ? 'K' : 'C';

    if (/ms\/cm/.test(ch)) condUnit = 'mS/cm';
    else if (/s\/m\b/.test(ch) && !/s\/cm/.test(ch)) condUnit = 'S/m';
    else condUnit = 'S/cm';
  } else if (voltCol >= 0 && currCol >= 0 && voltCol !== currCol) {
    mode = 'iv_curve';
    xColIndex = voltCol;
    yColIndex = currCol;

    const vh = headers[voltCol];
    const ch = headers[currCol];

    voltageUnit = /\bmv\b/.test(vh) ? 'mV' : 'V';
    if (/\bua\b|µa|micro/.test(ch)) currentUnit = 'uA';
    else if (/\bma\b/.test(ch)) currentUnit = 'mA';
    else if (/\(a\)|\[a\]|\bamp/.test(ch)) currentUnit = 'A';
    else currentUnit = 'mA';

    ivModel = /varistor|\bzno\b/.test(allText) ? 'varistor' : 'ohmic';
  }

  return {
    mode,
    xColIndex,
    yColIndex,
    ivModel,
    voltageUnit,
    currentUnit,
    tempUnit,
    condUnit,
    fieldUnit,
    magUnit,
    curveType,
  };
}

export interface ElectromagSampleSession {
  id: string;
  fileName: string;
  name: string;
  color: string;
  visible: boolean;
  rawText: string | null;
  parsedTable: ParsedTable | null;
  presetIvPoints: IvPoint[] | null;
  presetArrheniusPoints: ArrheniusPoint[] | null;
  presetHysteresisPoints: HysteresisPoint[] | null;
  /** Em `iv_curve`: Tensão; em `arrhenius_cond`: Temperatura; em `hysteresis_mh`: Campo H. */
  xColIndex: number;
  /** Em `iv_curve`: Corrente; em `arrhenius_cond`: Condutividade; em `hysteresis_mh`: Magnetização M / Indução B. */
  yColIndex: number;
  delimiterOverride: ElectromagDelimiterOverride;
  decimalOverride: ElectromagDecimalOverride;
  params: ResolvedElectromagParams;
  result: ElectromagResult | null;
  computeError: string | null;
  parseWarnings: AnalysisWarning[];
}

function evaluateElectromagSession(
  parsedTable: ParsedTable | null,
  presetIvPoints: readonly IvPoint[] | null,
  presetArrheniusPoints: readonly ArrheniusPoint[] | null,
  presetHysteresisPoints: readonly HysteresisPoint[] | null,
  xColIndex: number,
  yColIndex: number,
  params: ResolvedElectromagParams,
  sampleName: string,
): { result: ElectromagResult | null; computeError: string | null } {
  try {
    if (params.mode === 'iv_curve') {
      let ivPoints: IvPoint[] = [];
      if (parsedTable && parsedTable.columns.length >= 2) {
        const safeX =
          xColIndex >= 0 && xColIndex < parsedTable.columns.length
            ? xColIndex
            : 0;
        const safeY =
          yColIndex >= 0 && yColIndex < parsedTable.columns.length
            ? yColIndex
            : Math.min(1, parsedTable.columns.length - 1);
        const vVals = parsedTable.columns[safeX].values;
        const iVals = parsedTable.columns[safeY].values;
        const len = Math.min(vVals.length, iVals.length);
        for (let i = 0; i < len; i++) {
          ivPoints.push({ voltage: vVals[i], current: iVals[i] });
        }
      } else if (presetIvPoints) {
        ivPoints = [...presetIvPoints];
      } else {
        return {
          result: null,
          computeError:
            'Carregue um CSV de curva I–V (Tensão × Corrente) ou selecione um dos exemplos calibrados.',
        };
      }
      return {
        result: computeElectromag({ ivPoints, sampleName }, params),
        computeError: null,
      };
    }

    if (params.mode === 'arrhenius_cond') {
      let arrheniusPoints: ArrheniusPoint[] = [];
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
        const sVals = parsedTable.columns[safeY].values;
        const len = Math.min(tVals.length, sVals.length);
        for (let i = 0; i < len; i++) {
          arrheniusPoints.push({ temp: tVals[i], conductivity: sVals[i] });
        }
      } else if (presetArrheniusPoints) {
        arrheniusPoints = [...presetArrheniusPoints];
      } else {
        return {
          result: null,
          computeError:
            'Carregue um CSV de Arrhenius (Temperatura × Condutividade) ou selecione o preset YSZ.',
        };
      }
      return {
        result: computeElectromag({ arrheniusPoints, sampleName }, params),
        computeError: null,
      };
    }

    // hysteresis_mh — PRESERVA ESTRITAMENTE A ORDEM SEQUENCIAL DOS PONTOS!
    let hysteresisPoints: HysteresisPoint[] = [];
    if (parsedTable && parsedTable.columns.length >= 2) {
      const safeX =
        xColIndex >= 0 && xColIndex < parsedTable.columns.length
          ? xColIndex
          : 0;
      const safeY =
        yColIndex >= 0 && yColIndex < parsedTable.columns.length
          ? yColIndex
          : Math.min(1, parsedTable.columns.length - 1);
      const hVals = parsedTable.columns[safeX].values;
      const mVals = parsedTable.columns[safeY].values;
      const len = Math.min(hVals.length, mVals.length);
      for (let i = 0; i < len; i++) {
        hysteresisPoints.push({ field: hVals[i], magnetization: mVals[i] });
      }
    } else if (presetHysteresisPoints) {
      hysteresisPoints = [...presetHysteresisPoints];
    } else {
      return {
        result: null,
        computeError:
          'Carregue um CSV de histerese magnética (Campo H × Magnetização M) ou selecione o preset Ferrita.',
      };
    }

    return {
      result: computeElectromag({ hysteresisPoints, sampleName }, params),
      computeError: null,
    };
  } catch (err) {
    return {
      result: null,
      computeError:
        err instanceof Error
          ? err.message
          : 'Erro inesperado durante o cálculo de Propriedades Elétricas & Magnéticas.',
    };
  }
}

function cleanFileTitle(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '') || fileName;
}

/**
 * Gerencia o estado da bancada de Propriedades Elétricas & Magnéticas (`electromag`).
 */
export function useElectromagWorkspace() {
  const idCounterRef = useRef(1);
  const nextId = useCallback(() => {
    const id = `electromag-${idCounterRef.current}`;
    idCounterRef.current += 1;
    return id;
  }, []);

  const [samples, setSamples] = useState<ElectromagSampleSession[]>([]);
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
      preferredMode: ElectromagMode = 'iv_curve',
      extraWarnings: readonly AnalysisWarning[] = [],
    ): ElectromagSampleSession => {
      const name = cleanFileTitle(fileName);
      const { cleanedText, droppedDirtyLines } = sanitizeElectromagCsvText(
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
          message: `${droppedDirtyLines} linha(s) intermediária(s) inválida(s) foram descartadas automaticamente preservando o cabeçalho e a ordem sequencial original.`,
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
          presetIvPoints: null,
          presetArrheniusPoints: null,
          presetHysteresisPoints: null,
          xColIndex: 0,
          yColIndex: Math.min(1, Math.max(0, table.columns.length - 1)),
          delimiterOverride: 'auto',
          decimalOverride: 'auto',
          params: resolveElectromagParams({ mode: preferredMode }),
          result: null,
          computeError:
            table.warnings[0]?.message ??
            `O arquivo "${fileName}" não contém ao menos 2 colunas numéricas válidas.`,
          parseWarnings: mergedWarnings,
        };
      }

      const inferred = inferElectromagFromTable(table, fileName, preferredMode);
      const params = resolveElectromagParams({
        mode: inferred.mode,
        ivModel: inferred.ivModel,
        voltageUnit: inferred.voltageUnit,
        currentUnit: inferred.currentUnit,
        tempUnit: inferred.tempUnit,
        condUnit: inferred.condUnit,
        fieldUnit: inferred.fieldUnit,
        magUnit: inferred.magUnit,
        curveType: inferred.curveType,
      });

      const evaluated = evaluateElectromagSession(
        table,
        null,
        null,
        null,
        inferred.xColIndex,
        inferred.yColIndex,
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
        presetIvPoints: null,
        presetArrheniusPoints: null,
        presetHysteresisPoints: null,
        xColIndex: inferred.xColIndex,
        yColIndex: inferred.yColIndex,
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
      preferredMode?: ElectromagMode,
    ): Promise<ElectromagSampleSession[]> => {
      if (files.length === 0) return [];
      const readResults = await Promise.all(
        files.map((f) => readScientificFile(f)),
      );
      const modeHint = preferredMode ?? activeSample?.params.mode ?? 'iv_curve';

      let created: ElectromagSampleSession[] = [];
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
    (preset: ElectromagSamplePreset): ElectromagSampleSession[] => {
      const params = resolveElectromagParams(preset.params);
      const name = preset.input.sampleName ?? preset.name;
      const presetIvPoints = preset.input.ivPoints
        ? [...preset.input.ivPoints]
        : null;
      const presetArrheniusPoints = preset.input.arrheniusPoints
        ? [...preset.input.arrheniusPoints]
        : null;
      const presetHysteresisPoints = preset.input.hysteresisPoints
        ? [...preset.input.hysteresisPoints]
        : null;

      const evaluated = evaluateElectromagSession(
        null,
        presetIvPoints,
        presetArrheniusPoints,
        presetHysteresisPoints,
        0,
        1,
        params,
        name,
      );

      const session: ElectromagSampleSession = {
        id: nextId(),
        fileName: `${preset.id}.csv`,
        name,
        color: getSeriesColor(0),
        visible: true,
        rawText: null,
        parsedTable: null,
        presetIvPoints,
        presetArrheniusPoints,
        presetHysteresisPoints,
        xColIndex: 0,
        yColIndex: 1,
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
    () => loadSamplePreset(ELECTROMAG_SAMPLE_PRESETS[0]),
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
    (id: string, nextParams: ResolvedElectromagParams) => {
      setSamples((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const resolved = resolveElectromagParams(nextParams);
          const evaluated = evaluateElectromagSession(
            s.parsedTable,
            s.presetIvPoints,
            s.presetArrheniusPoints,
            s.presetHysteresisPoints,
            s.xColIndex,
            s.yColIndex,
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
    (id: string, nextX: number, nextY: number) => {
      setSamples((prev) =>
        prev.map((s) => {
          if (s.id !== id || !s.parsedTable) return s;
          const evaluated = evaluateElectromagSession(
            s.parsedTable,
            s.presetIvPoints,
            s.presetArrheniusPoints,
            s.presetHysteresisPoints,
            nextX,
            nextY,
            s.params,
            s.name,
          );
          return {
            ...s,
            xColIndex: nextX,
            yColIndex: nextY,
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
      delimiterOverride: ElectromagDelimiterOverride,
      decimalOverride: ElectromagDecimalOverride,
    ) => {
      setSamples((prev) =>
        prev.map((s) => {
          if (s.id !== id || !s.rawText) return s;
          const { cleanedText, droppedDirtyLines } = sanitizeElectromagCsvText(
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
              message: `${droppedDirtyLines} linha(s) intermediária(s) inválida(s) foram descartadas automaticamente preservando o cabeçalho e a ordem sequencial original.`,
            });
          }
          const inferred = inferElectromagFromTable(
            table,
            s.fileName,
            s.params.mode,
          );
          const safeX =
            s.xColIndex < table.columns.length ? s.xColIndex : inferred.xColIndex;
          const safeY =
            s.yColIndex < table.columns.length ? s.yColIndex : inferred.yColIndex;

          const evaluated = evaluateElectromagSession(
            table,
            null,
            null,
            null,
            safeX,
            safeY,
            s.params,
            s.name,
          );
          return {
            ...s,
            parsedTable: table,
            xColIndex: safeX,
            yColIndex: safeY,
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
