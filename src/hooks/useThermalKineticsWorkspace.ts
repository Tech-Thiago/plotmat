import { useCallback, useMemo, useRef, useState } from 'react';
import { getSeriesColor } from '../components/plot/palette.ts';
import { parseTabularData, readScientificFile } from '../core/parser/index.ts';
import type {
  AnalysisWarning,
  DetectedDelimiter,
  ParsedTable,
} from '../core/types/index.ts';
import {
  computeAvrami,
  computeIsoconversional,
  computeKissinger,
  defaultAvramiParams,
  defaultIsoconversionalParams,
  defaultKissingerParams,
  type AvramiParams,
  type IsoconversionalParams,
  type KineticsMode,
  type KineticsResult,
  type KineticsSamplePreset,
  type KissingerParams,
  type KissingerPointInput,
  type ResolvedAvramiParams,
  type ResolvedIsoconversionalParams,
  type ResolvedKissingerParams,
} from '../modules/thermal/index.ts';

function splitCsvLine(line: string, delimiter: DetectedDelimiter): string[] {
  if (delimiter === 'whitespace') {
    return line.trim().split(/\s+/);
  }
  return line.split(delimiter);
}

function isNumericToken(raw: string, delimiter: DetectedDelimiter): boolean {
  const cleaned = raw.trim().replace(/^["']|["']$/g, '').trim();
  if (!cleaned) return false;
  if (/^(?:nan|inf|-inf|\+inf|infinity|null|n\/a|-|--)$/i.test(cleaned)) {
    return false;
  }
  let normalized = cleaned;
  if (delimiter !== ',' && cleaned.includes(',') && !cleaned.includes('.')) {
    normalized = cleaned.replace(',', '.');
  }
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(normalized)) {
    return false;
  }
  return Number.isFinite(Number(normalized));
}

function inferQuickDelimiter(lines: readonly string[]): DetectedDelimiter {
  const sample = lines
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith('#') && !l.startsWith('//'))
    .slice(0, 20);

  const candidates: DetectedDelimiter[] = [';', '\t', ','];
  let best: DetectedDelimiter = 'whitespace';
  let bestScore = 0;

  for (const delim of candidates) {
    let score = 0;
    for (const line of sample) {
      const count = line.split(delim).length - 1;
      if (count >= 1) score += count;
    }
    if (score > bestScore) {
      bestScore = score;
      best = delim;
    }
  }
  return best;
}

/**
 * Pré-filtra linhas intermediárias sujas/corrompidas em CSVs/TXTs de Cinética Térmica,
 * preservando o cabeçalho real no topo e descartando lixo no meio dos dados.
 */
export function sanitizeKineticsCsvText(rawText: string): {
  cleanedText: string;
  droppedDirtyLines: number;
} {
  const lines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const delimiter = inferQuickDelimiter(lines);

  const countNumeric = (line: string): number => {
    const cells = splitCsvLine(line, delimiter);
    let n = 0;
    for (let i = 0; i < cells.length; i += 1) {
      if (isNumericToken(cells[i], delimiter)) n += 1;
    }
    return n;
  };

  let firstDataIdx = -1;
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) continue;
    if (countNumeric(trimmed) >= 2) {
      firstDataIdx = i;
      break;
    }
  }

  if (firstDataIdx === -1) {
    return { cleanedText: rawText, droppedDirtyLines: 0 };
  }

  const kept: string[] = lines.slice(0, firstDataIdx);
  let droppedDirtyLines = 0;

  for (let i = firstDataIdx; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) continue;
    if (countNumeric(trimmed) >= 2) {
      kept.push(lines[i]);
    } else {
      droppedDirtyLines += 1;
    }
  }

  return {
    cleanedText: kept.join('\n'),
    droppedDirtyLines,
  };
}

/**
 * Tenta inferir a taxa de aquecimento β (°C/min ou K/min) a partir do nome do arquivo.
 * Exemplos reconhecidos: `5Kmin`, `10C_min`, `20deg`, `beta15`, `2.5K_min`, `40Cmin`.
 */
export function inferBetaFromFileName(fileName: string): number | null {
  const patterns = [
    /beta[_\-\s]*(\d+(?:[.,]\d+)?)/i,
    /(\d+(?:[.,]\d+)?)\s*(?:k|c|deg|°c)[_\-\s/]*(?:min|m\b)/i,
    /(\d+(?:[.,]\d+)?)\s*(?:kmin|cmin|degmin)/i,
    /(\d+(?:[.,]\d+)?)\s*deg\b/i,
  ];

  for (const re of patterns) {
    const match = fileName.match(re);
    if (match?.[1]) {
      const val = Number(match[1].replace(',', '.'));
      if (Number.isFinite(val) && val > 0) {
        return val;
      }
    }
  }
  return null;
}

export interface KineticsIsoCurveSession {
  id: string;
  label: string;
  fileName: string;
  beta: number;
  color: string;
  temp: number[];
  value: number[];
  parsedTable: ParsedTable | null;
  xColIndex: number;
  yColIndex: number;
}

export interface ThermalKineticsWorkspace {
  mode: KineticsMode;
  setMode: (mode: KineticsMode) => void;
  activeSampleName: string;
  setActiveSampleName: (name: string) => void;
  hasData: boolean;
  result: KineticsResult | null;
  computeError: string | null;
  parseWarnings: AnalysisWarning[];
  loadPreset: (preset: KineticsSamplePreset) => void;
  resetWorkspace: () => void;

  // --- Kissinger ---
  kissingerPoints: KissingerPointInput[];
  kissingerParams: ResolvedKissingerParams;
  updateKissingerParams: (patch: Partial<KissingerParams>) => void;
  addKissingerPoint: () => void;
  removeKissingerPoint: (index: number) => void;
  updateKissingerPoint: (
    index: number,
    patch: Partial<KissingerPointInput>,
  ) => void;
  importKissingerFile: (file: File) => Promise<void>;

  // --- Isoconversional (OFW / KAS) ---
  isoCurves: KineticsIsoCurveSession[];
  isoParams: ResolvedIsoconversionalParams;
  updateIsoParams: (patch: Partial<IsoconversionalParams>) => void;
  addIsoFiles: (files: File[]) => Promise<void>;
  updateIsoCurveBeta: (id: string, beta: number) => void;
  updateIsoCurveLabel: (id: string, label: string) => void;
  updateIsoCurveColumns: (id: string, xCol: number, yCol: number) => void;
  removeIsoCurve: (id: string) => void;
  clearIsoCurves: () => void;

  // --- Avrami / JMAK ---
  avramiParams: ResolvedAvramiParams;
  updateAvramiParams: (patch: Partial<AvramiParams>) => void;
  avramiFileName: string | null;
  avramiParsedTable: ParsedTable | null;
  avramiXColIndex: number;
  avramiYColIndex: number;
  updateAvramiColumns: (xCol: number, yCol: number) => void;
  importAvramiFile: (file: File) => Promise<void>;
}

function stripExtension(name: string): string {
  return name.replace(/\.[^.]+$/, '');
}

function getColumnHeaderText(
  col: ParsedTable['columns'][number] | undefined,
): string {
  if (!col) return '';
  return `${col.name ?? ''} ${col.unit ? `(${col.unit})` : ''}`.trim();
}

function inferTempUnitFromHeader(header: string): 'C' | 'K' {
  const h = header.toLowerCase();
  const isCelsius = /°c|celsius|\(\s*c\s*\)/.test(h);
  const isKelvin = /\(\s*k\s*\)|\bkelvin\b/.test(h);
  return isKelvin && !isCelsius ? 'K' : 'C';
}

function inferBetaUnitFromHeader(header: string): 'K_min' | 'K_s' {
  const h = header.toLowerCase();
  const hasMin = /\bmin\b|\/min/.test(h);
  const hasPerSec = /k\/s|c\/s|\/s\b/.test(h);
  return hasPerSec && !hasMin ? 'K_s' : 'K_min';
}

function inferIsoValueTypeFromHeader(
  header: string,
): 'mass_pct' | 'mass_mg' | 'alpha' | null {
  const h = header.toLowerCase();
  if (/\bmg\b/.test(h)) return 'mass_mg';
  if (/%|\bpct\b/.test(h)) return 'mass_pct';
  if (/alpha|α|convers/.test(h)) return 'alpha';
  return null;
}

function inferAvramiTimeUnitFromHeader(header: string): 'min' | 's' | null {
  const h = header.toLowerCase();
  const hasMin = /\bmin\b|\(\s*min\s*\)/.test(h);
  const hasSec = /\(\s*s\s*\)|\bseg/.test(h);
  if (hasSec && !hasMin) return 's';
  if (hasMin) return 'min';
  return null;
}

function inferAvramiFractionInputFromHeader(
  header: string,
): 'fraction_0_1' | 'percent_0_100' | 'heat_flow_integrate' {
  const h = header.toLowerCase();
  if (/fluxo|heat|\bdsc\b|\bmw\b|w\/g/.test(h)) {
    return 'heat_flow_integrate';
  }
  if (/%|\bpct\b/.test(h)) {
    return 'percent_0_100';
  }
  return 'fraction_0_1';
}

async function parseFileWithSanitization(file: File): Promise<{
  table: ParsedTable;
  warnings: AnalysisWarning[];
}> {
  const loaded = await readScientificFile(file);
  const { cleanedText, droppedDirtyLines } = sanitizeKineticsCsvText(
    loaded.text,
  );
  const table = parseTabularData(cleanedText, { fileName: loaded.fileName });
  const warnings: AnalysisWarning[] = [...loaded.warnings, ...table.warnings];
  if (droppedDirtyLines > 0) {
    warnings.push({
      level: 'info',
      code: 'KINETICS_DIRTY_LINES_FILTERED',
      message: `${droppedDirtyLines} linha(s) não numérica(s) ou corrompida(s) foram ignoradas em "${loaded.fileName}".`,
    });
  }
  return { table, warnings };
}

export function useThermalKineticsWorkspace(): ThermalKineticsWorkspace {
  const idCounter = useRef(1);
  const nextId = () => `kin-${idCounter.current++}`;

  const [mode, setMode] = useState<KineticsMode>('kissinger');
  const [parseWarnings, setParseWarnings] = useState<AnalysisWarning[]>([]);

  // --- Estado Kissinger ---
  const [kissingerName, setKissingerName] = useState(
    'Análise Cinética — Kissinger',
  );
  const [kissingerPoints, setKissingerPoints] = useState<KissingerPointInput[]>(
    [],
  );
  const [kissingerParams, setKissingerParams] =
    useState<ResolvedKissingerParams>({ ...defaultKissingerParams });

  // --- Estado Isoconversional ---
  const [isoName, setIsoName] = useState('Análise Isoconversional (OFW/KAS)');
  const [isoCurves, setIsoCurves] = useState<KineticsIsoCurveSession[]>([]);
  const [isoParams, setIsoParams] = useState<ResolvedIsoconversionalParams>({
    ...defaultIsoconversionalParams,
  });

  // --- Estado Avrami ---
  const [avramiName, setAvramiName] = useState(
    'Cristalização Isotérmica — Avrami',
  );
  const [avramiFileName, setAvramiFileName] = useState<string | null>(null);
  const [avramiParsedTable, setAvramiParsedTable] =
    useState<ParsedTable | null>(null);
  const [avramiXColIndex, setAvramiXColIndex] = useState(0);
  const [avramiYColIndex, setAvramiYColIndex] = useState(1);
  const [avramiPresetTime, setAvramiPresetTime] = useState<number[]>([]);
  const [avramiPresetFraction, setAvramiPresetFraction] = useState<number[]>(
    [],
  );
  const [avramiParams, setAvramiParams] = useState<ResolvedAvramiParams>({
    ...defaultAvramiParams,
  });

  const activeSampleName =
    mode === 'kissinger'
      ? kissingerName
      : mode === 'isoconversional'
        ? isoName
        : avramiName;

  const setActiveSampleName = useCallback(
    (name: string) => {
      if (mode === 'kissinger') setKissingerName(name);
      else if (mode === 'isoconversional') setIsoName(name);
      else setAvramiName(name);
    },
    [mode],
  );

  // --- Ações Kissinger ---
  const updateKissingerParams = useCallback(
    (patch: Partial<KissingerParams>) => {
      setKissingerParams((prev) => ({ ...prev, ...patch }));
    },
    [],
  );

  const addKissingerPoint = useCallback(() => {
    setKissingerPoints((prev) => {
      const last = prev[prev.length - 1];
      const nextBeta = last ? Number((last.beta * 2).toFixed(2)) : 10;
      const nextTp = last ? Number((last.tp + 15).toFixed(2)) : 400;
      return [
        ...prev,
        { beta: nextBeta, tp: nextTp, label: `${nextBeta} °C/min` },
      ];
    });
  }, []);

  const removeKissingerPoint = useCallback((index: number) => {
    setKissingerPoints((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const updateKissingerPoint = useCallback(
    (index: number, patch: Partial<KissingerPointInput>) => {
      setKissingerPoints((prev) =>
        prev.map((pt, i) => (i === index ? { ...pt, ...patch } : pt)),
      );
    },
    [],
  );

  const importKissingerFile = useCallback(async (file: File) => {
    const { table, warnings } = await parseFileWithSanitization(file);
    setParseWarnings(warnings);
    if (table.columns.length < 2) {
      throw new Error(
        `O arquivo "${file.name}" precisa conter pelo menos 2 colunas numéricas (β e Tp).`,
      );
    }

    const col0Header = getColumnHeaderText(table.columns[0]);
    const col1Header = getColumnHeaderText(table.columns[1]);
    const inferredBetaUnit = inferBetaUnitFromHeader(col0Header);
    const inferredTempUnit = inferTempUnitFromHeader(col1Header);

    const col0 = table.columns[0].values;
    const col1 = table.columns[1].values;
    const n = Math.min(col0.length, col1.length);
    const pts: KissingerPointInput[] = [];
    for (let i = 0; i < n; i += 1) {
      const beta = col0[i];
      const tp = col1[i];
      if (Number.isFinite(beta) && Number.isFinite(tp)) {
        pts.push({ beta, tp, label: `${beta}` });
      }
    }
    setKissingerPoints(pts);
    setKissingerParams((prev) => ({
      ...prev,
      tempUnit: inferredTempUnit,
      betaUnit: inferredBetaUnit,
    }));
    setKissingerName(stripExtension(file.name));
    setMode('kissinger');
  }, []);

  // --- Ações Isoconversional ---
  const updateIsoParams = useCallback(
    (patch: Partial<IsoconversionalParams>) => {
      setIsoParams((prev) => ({ ...prev, ...patch }));
    },
    [],
  );

  const addIsoFiles = useCallback(async (files: File[]) => {
    const allWarnings: AnalysisWarning[] = [];
    const newCurves: KineticsIsoCurveSession[] = [];

    for (let idx = 0; idx < files.length; idx += 1) {
      const file = files[idx];
      const { table, warnings } = await parseFileWithSanitization(file);
      allWarnings.push(...warnings);
      if (table.columns.length < 2) {
        allWarnings.push({
          level: 'warning',
          code: 'ISOCONV_FILE_TOO_FEW_COLS',
          message: `Arquivo "${file.name}" ignorado: requer ao menos 2 colunas (Temperatura e Massa/Conversão).`,
        });
        continue;
      }

      const inferredBeta = inferBetaFromFileName(file.name);
      const fallbackBetas = [5, 10, 20, 40, 2, 15, 30];
      const xCol = 0;
      const yCol = 1;
      const temp = [...table.columns[xCol].values];
      const value = [...table.columns[yCol].values];
      const baseName = stripExtension(file.name);
      const beta = inferredBeta ?? fallbackBetas[idx % fallbackBetas.length];

      newCurves.push({
        id: nextId(),
        label: baseName,
        fileName: file.name,
        beta,
        color: getSeriesColor(idx),
        temp,
        value,
        parsedTable: table,
        xColIndex: xCol,
        yColIndex: yCol,
      });
    }

    setParseWarnings(allWarnings);
    if (newCurves.length > 0) {
      const firstTable = newCurves[0].parsedTable;
      if (firstTable && firstTable.columns.length >= 2) {
        const xHeader = getColumnHeaderText(firstTable.columns[0]);
        const yHeader = getColumnHeaderText(firstTable.columns[1]);
        const inferredTempUnit = inferTempUnitFromHeader(xHeader);
        const inferredValueType = inferIsoValueTypeFromHeader(yHeader);
        setIsoParams((prev) => ({
          ...prev,
          tempUnit: inferredTempUnit === 'K' ? 'K' : prev.tempUnit,
          ...(inferredValueType ? { valueType: inferredValueType } : {}),
        }));
      }

      setIsoCurves((prev) => {
        const recolored = newCurves.map((c, idx) => ({
          ...c,
          color: getSeriesColor(prev.length + idx),
        }));
        return [...prev, ...recolored];
      });
      setMode('isoconversional');
    }
  }, []);

  const updateIsoCurveBeta = useCallback((id: string, beta: number) => {
    setIsoCurves((prev) =>
      prev.map((c) => (c.id === id ? { ...c, beta } : c)),
    );
  }, []);

  const updateIsoCurveLabel = useCallback((id: string, label: string) => {
    setIsoCurves((prev) =>
      prev.map((c) => (c.id === id ? { ...c, label } : c)),
    );
  }, []);

  const updateIsoCurveColumns = useCallback(
    (id: string, xCol: number, yCol: number) => {
      setIsoCurves((prev) =>
        prev.map((c) => {
          if (c.id !== id || !c.parsedTable) return c;
          const xArr = c.parsedTable.columns[xCol]?.values ?? c.temp;
          const yArr = c.parsedTable.columns[yCol]?.values ?? c.value;
          return {
            ...c,
            xColIndex: xCol,
            yColIndex: yCol,
            temp: [...xArr],
            value: [...yArr],
          };
        }),
      );
    },
    [],
  );

  const removeIsoCurve = useCallback((id: string) => {
    setIsoCurves((prev) => prev.filter((c) => c.id !== id));
  }, []);

  const clearIsoCurves = useCallback(() => {
    setIsoCurves([]);
  }, []);

  // --- Ações Avrami ---
  const updateAvramiParams = useCallback((patch: Partial<AvramiParams>) => {
    setAvramiParams((prev) => ({ ...prev, ...patch }));
  }, []);

  const updateAvramiColumns = useCallback((xCol: number, yCol: number) => {
    setAvramiXColIndex(xCol);
    setAvramiYColIndex(yCol);
  }, []);

  const importAvramiFile = useCallback(async (file: File) => {
    const { table, warnings } = await parseFileWithSanitization(file);
    setParseWarnings(warnings);
    if (table.columns.length < 2) {
      throw new Error(
        `O arquivo "${file.name}" precisa conter pelo menos 2 colunas numéricas (Tempo e X(t)/Fluxo de Calor).`,
      );
    }

    const xHeader = getColumnHeaderText(table.columns[0]);
    const yHeader = getColumnHeaderText(table.columns[1]);
    const inferredTimeUnit = inferAvramiTimeUnitFromHeader(xHeader);
    const inferredFractionInput = inferAvramiFractionInputFromHeader(yHeader);

    setAvramiParsedTable(table);
    setAvramiFileName(file.name);
    setAvramiXColIndex(0);
    setAvramiYColIndex(1);
    setAvramiPresetTime([]);
    setAvramiPresetFraction([]);
    setAvramiParams((prev) => ({
      ...prev,
      inductionTimeT0: 0,
      ...(inferredTimeUnit ? { timeUnit: inferredTimeUnit } : {}),
      fractionInput: inferredFractionInput,
    }));
    setAvramiName(stripExtension(file.name));
    setMode('avrami');
  }, []);

  // --- Carregamento de presets ---
  const loadPreset = useCallback((preset: KineticsSamplePreset) => {
    setParseWarnings([]);
    if (preset.mode === 'kissinger') {
      setKissingerName(preset.input.sampleName ?? preset.name);
      setKissingerPoints(preset.input.points.map((p) => ({ ...p })));
      setKissingerParams({
        ...defaultKissingerParams,
        ...preset.params,
      });
      setMode('kissinger');
      return;
    }

    if (preset.mode === 'isoconversional') {
      setIsoName(preset.input.sampleName ?? preset.name);
      setIsoCurves(
        preset.input.curves.map((c, idx) => ({
          id: nextId(),
          label: c.label,
          fileName: `${c.label}.csv`,
          beta: c.beta,
          color: getSeriesColor(idx),
          temp: [...c.temp],
          value: [...c.value],
          parsedTable: null,
          xColIndex: 0,
          yColIndex: 1,
        })),
      );
      setIsoParams({
        ...defaultIsoconversionalParams,
        ...preset.params,
      });
      setMode('isoconversional');
      return;
    }

    setAvramiName(preset.input.sampleName ?? preset.name);
    setAvramiFileName(null);
    setAvramiParsedTable(null);
    setAvramiPresetTime([...preset.input.time]);
    setAvramiPresetFraction([...preset.input.fraction]);
    setAvramiParams({
      ...defaultAvramiParams,
      ...preset.params,
    });
    setMode('avrami');
  }, []);

  const resetWorkspace = useCallback(() => {
    setParseWarnings([]);
    setKissingerPoints([]);
    setIsoCurves([]);
    setAvramiParsedTable(null);
    setAvramiFileName(null);
    setAvramiPresetTime([]);
    setAvramiPresetFraction([]);
  }, []);

  // Vetores efetivos de Avrami
  const avramiSeries = useMemo(() => {
    if (avramiParsedTable) {
      const time = avramiParsedTable.columns[avramiXColIndex]?.values ?? [];
      const fraction = avramiParsedTable.columns[avramiYColIndex]?.values ?? [];
      return { time, fraction };
    }
    return { time: avramiPresetTime, fraction: avramiPresetFraction };
  }, [
    avramiParsedTable,
    avramiXColIndex,
    avramiYColIndex,
    avramiPresetTime,
    avramiPresetFraction,
  ]);

  const hasData =
    mode === 'kissinger'
      ? kissingerPoints.length > 0
      : mode === 'isoconversional'
        ? isoCurves.length > 0
        : avramiSeries.time.length > 0;

  // Cálculo reativo do modo ativo
  const { result, computeError } = useMemo<{
    result: KineticsResult | null;
    computeError: string | null;
  }>(() => {
    if (!hasData) return { result: null, computeError: null };

    try {
      if (mode === 'kissinger') {
        const res = computeKissinger(
          { points: kissingerPoints, sampleName: kissingerName },
          kissingerParams,
        );
        return { result: res, computeError: null };
      }

      if (mode === 'isoconversional') {
        const res = computeIsoconversional(
          {
            curves: isoCurves.map((c) => ({
              label: c.label,
              beta: c.beta,
              temp: c.temp,
              value: c.value,
            })),
            sampleName: isoName,
          },
          isoParams,
        );
        return { result: res, computeError: null };
      }

      const res = computeAvrami(
        {
          time: avramiSeries.time,
          fraction: avramiSeries.fraction,
          sampleName: avramiName,
        },
        avramiParams,
      );
      return { result: res, computeError: null };
    } catch (err) {
      return {
        result: null,
        computeError:
          err instanceof Error
            ? err.message
            : 'Erro ao processar análise de Cinética Térmica.',
      };
    }
  }, [
    hasData,
    mode,
    kissingerPoints,
    kissingerName,
    kissingerParams,
    isoCurves,
    isoName,
    isoParams,
    avramiSeries,
    avramiName,
    avramiParams,
  ]);

  return {
    mode,
    setMode,
    activeSampleName,
    setActiveSampleName,
    hasData,
    result,
    computeError,
    parseWarnings,
    loadPreset,
    resetWorkspace,
    kissingerPoints,
    kissingerParams,
    updateKissingerParams,
    addKissingerPoint,
    removeKissingerPoint,
    updateKissingerPoint,
    importKissingerFile,
    isoCurves,
    isoParams,
    updateIsoParams,
    addIsoFiles,
    updateIsoCurveBeta,
    updateIsoCurveLabel,
    updateIsoCurveColumns,
    removeIsoCurve,
    clearIsoCurves,
    avramiParams,
    updateAvramiParams,
    avramiFileName,
    avramiParsedTable,
    avramiXColIndex,
    avramiYColIndex,
    updateAvramiColumns,
    importAvramiFile,
  };
}
