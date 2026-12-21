import { useCallback, useMemo, useRef, useState } from 'react';
import { getNextSeriesColor, getSeriesColor } from '../components/plot/palette.ts';
import type { ParserOverrideState } from '../components/upload/index.ts';
import {
  inspectRawFile,
  parseTabularData,
  readScientificFile,
  type ParseOptions,
  type RawInput,
} from '../core/parser/index.ts';
import type {
  AnalysisWarning,
  ParsedTable,
  RawFilePreview,
} from '../core/types/index.ts';
import {
  computeTmaDta,
  defaultTmaDtaParams,
  resolveTmaDtaParams,
  TMADTA_SAMPLE_PRESETS,
  type DtaSignalUnit,
  type ResolvedTmaDtaParams,
  type TmaDisplacementUnit,
  type TmaDtaMode,
  type TmaDtaParams,
  type TmaDtaResult,
  type TmaDtaSamplePreset,
  type TmaDtaTempUnit,
} from '../modules/tmadta/index.ts';

export interface TmaDtaSpecimenSession {
  id: string;
  fileName: string;
  name: string;
  color: string;
  visible: boolean;
  includeInStats: boolean;
  rawBuffer: RawInput;
  rawPreview: RawFilePreview;
  parseOptions: ParserOverrideState;
  parsedTable: ParsedTable;
  xColIndex: number;
  yColIndex: number;
  params: ResolvedTmaDtaParams;
  result: TmaDtaResult | null;
  computeError: string | null;
}

const TEMP_X_RE = /(?:temp|°c|degc|kelvin|\bT\b)/i;
const DTA_Y_RE = /(?:dta|delta_?t|Δt|uV|µV|mV|thermocouple|termopar)/i;
const TMA_Y_RE = /(?:delta_?l|Δl|dl\/l|strain|expan|dilat|length|um|µm|mm|ppm|%)/i;

function cloneParams(params: ResolvedTmaDtaParams): ResolvedTmaDtaParams {
  return {
    ...params,
    smoothing: { ...params.smoothing },
    cteRangeC: params.cteRangeC ? [...params.cteRangeC] : null,
    tgPreRangeC: params.tgPreRangeC ? [...params.tgPreRangeC] : null,
    tgPostRangeC: params.tgPostRangeC ? [...params.tgPostRangeC] : null,
  };
}

function mergeWarnings(
  extraWarnings: readonly AnalysisWarning[] | undefined,
  baseWarnings: readonly AnalysisWarning[],
): AnalysisWarning[] {
  if (!extraWarnings || extraWarnings.length === 0) return [...baseWarnings];
  const seen = new Set(baseWarnings.map((w) => w.code));
  const merged = [...baseWarnings];
  for (const w of extraWarnings) {
    if (!seen.has(w.code)) {
      merged.unshift(w);
      seen.add(w.code);
    }
  }
  return merged;
}

function clampColumnIndices(
  xColIndex: number,
  yColIndex: number,
  parsedTable: ParsedTable,
): { xColIndex: number; yColIndex: number } {
  const count = parsedTable.columns.length;
  if (count === 0) return { xColIndex: 0, yColIndex: 0 };
  const safeX = xColIndex >= 0 && xColIndex < count ? xColIndex : 0;
  const safeY =
    yColIndex >= 0 && yColIndex < count
      ? yColIndex
      : Math.min(1, Math.max(0, count - 1));
  return { xColIndex: safeX, yColIndex: safeY };
}

function guessColumnsAndUnits(
  parsedTable: ParsedTable,
  modeHint?: TmaDtaMode,
): {
  xColIndex: number;
  yColIndex: number;
  inferredMode: TmaDtaMode;
  inferredTempUnit: TmaDtaTempUnit;
  inferredDisplacementUnit: TmaDisplacementUnit;
  inferredSignalUnit: DtaSignalUnit;
} {
  const cols = parsedTable.columns;
  if (cols.length === 0) {
    return {
      xColIndex: 0,
      yColIndex: 0,
      inferredMode: modeHint ?? 'tma',
      inferredTempUnit: 'C',
      inferredDisplacementUnit: 'um',
      inferredSignalUnit: 'uV',
    };
  }

  let xColIndex = cols.findIndex((c) => TEMP_X_RE.test(`${c.name} ${c.unit ?? ''}`));
  if (xColIndex === -1) xColIndex = 0;

  let yColIndex = cols.findIndex(
    (c, idx) =>
      idx !== xColIndex &&
      (DTA_Y_RE.test(`${c.name} ${c.unit ?? ''}`) ||
        TMA_Y_RE.test(`${c.name} ${c.unit ?? ''}`)),
  );
  if (yColIndex === -1) yColIndex = cols.findIndex((_, idx) => idx !== xColIndex);
  if (yColIndex === -1) yColIndex = 0;

  const xHeader = `${cols[xColIndex]?.name ?? ''} ${cols[xColIndex]?.unit ?? ''}`;
  const yHeader = `${cols[yColIndex]?.name ?? ''} ${cols[yColIndex]?.unit ?? ''}`;

  const inferredTempUnit: TmaDtaTempUnit = /\bkelvin\b|\(k\)|\bk\b/i.test(xHeader)
    ? 'K'
    : 'C';

  let inferredMode: TmaDtaMode = modeHint ?? 'tma';
  if (!modeHint) {
    if (DTA_Y_RE.test(yHeader)) inferredMode = 'dta';
    else inferredMode = 'tma';
  }

  let inferredDisplacementUnit: TmaDisplacementUnit = 'um';
  if (/ppm/i.test(yHeader)) inferredDisplacementUnit = 'ppm';
  else if (/%|pct/i.test(yHeader)) inferredDisplacementUnit = 'pct';
  else if (/\bmm\b/i.test(yHeader)) inferredDisplacementUnit = 'mm';

  let inferredSignalUnit: DtaSignalUnit = 'uV';
  if (/\bmv\b/i.test(yHeader)) inferredSignalUnit = 'mV';
  else if (/°c|\(c\)|degc/i.test(yHeader)) inferredSignalUnit = 'C';

  return {
    xColIndex,
    yColIndex,
    inferredMode,
    inferredTempUnit,
    inferredDisplacementUnit,
    inferredSignalUnit,
  };
}

function evaluateSpecimen(
  parsedTable: ParsedTable,
  xColIndex: number,
  yColIndex: number,
  params: ResolvedTmaDtaParams,
  sampleName?: string,
): { result: TmaDtaResult | null; computeError: string | null } {
  if (parsedTable.rowCount < 3 || parsedTable.columns.length === 0) {
    return {
      result: null,
      computeError:
        'São necessárias pelo menos 3 linhas numéricas válidas para o processamento de TMA / DTA.',
    };
  }
  const clamped = clampColumnIndices(xColIndex, yColIndex, parsedTable);
  const xCol = parsedTable.columns[clamped.xColIndex];
  const yCol = parsedTable.columns[clamped.yColIndex];
  if (!xCol || !yCol) {
    return {
      result: null,
      computeError: 'Selecione colunas válidas para Temperatura e Sinal.',
    };
  }

  try {
    const result = computeTmaDta(
      { rawTemperature: xCol.values, rawSignal: yCol.values, sampleName },
      params,
    );
    return { result, computeError: null };
  } catch (err) {
    return {
      result: null,
      computeError:
        err instanceof Error
          ? err.message
          : 'Erro inesperado durante o cálculo de TMA / DTA.',
    };
  }
}

function buildParseOptions(
  fileName: string,
  overrides: ParserOverrideState,
): ParseOptions {
  return {
    fileName,
    delimiter: overrides.delimiter,
    decimalSeparator: overrides.decimalSeparator,
    dataStartRowIndex: overrides.dataStartRowIndex,
  };
}

function buildSessionFromRaw(options: {
  id: string;
  fileName: string;
  rawBuffer: RawInput;
  color: string;
  customName?: string;
  detectedEncoding?: string;
  fileSizeBytes?: number;
  extraWarnings?: readonly AnalysisWarning[];
  xColOverride?: number;
  yColOverride?: number;
  paramsOverride?: Partial<TmaDtaParams>;
}): TmaDtaSpecimenSession {
  const {
    id,
    fileName,
    rawBuffer,
    color,
    customName,
    detectedEncoding,
    fileSizeBytes,
    extraWarnings,
    xColOverride,
    yColOverride,
    paramsOverride,
  } = options;

  const parseOptions: ParserOverrideState = {};
  const basePreview = inspectRawFile(rawBuffer, { fileName });
  const rawPreview: RawFilePreview = {
    ...basePreview,
    encoding: detectedEncoding ?? basePreview.encoding,
    fileSizeBytes: fileSizeBytes ?? basePreview.fileSizeBytes,
    warnings: mergeWarnings(extraWarnings, basePreview.warnings),
  };

  const baseTable = parseTabularData(
    rawBuffer,
    buildParseOptions(fileName, parseOptions),
  );
  const parsedTable: ParsedTable = {
    ...baseTable,
    encoding: detectedEncoding ?? baseTable.encoding,
    warnings: mergeWarnings(extraWarnings, baseTable.warnings),
  };

  const guessed = guessColumnsAndUnits(parsedTable, paramsOverride?.mode);
  const clamped = clampColumnIndices(
    xColOverride ?? guessed.xColIndex,
    yColOverride ?? guessed.yColIndex,
    parsedTable,
  );

  const params = resolveTmaDtaParams({
    ...defaultTmaDtaParams,
    mode: guessed.inferredMode,
    tempUnit: guessed.inferredTempUnit,
    displacementUnit: guessed.inferredDisplacementUnit,
    signalUnit: guessed.inferredSignalUnit,
    ...paramsOverride,
  });

  const cleanName = customName?.trim() || fileName.replace(/\.[^.]+$/, '');
  const evaluated = evaluateSpecimen(
    parsedTable,
    clamped.xColIndex,
    clamped.yColIndex,
    params,
    cleanName,
  );

  return {
    id,
    fileName,
    name: cleanName,
    color,
    visible: true,
    includeInStats: true,
    rawBuffer,
    rawPreview,
    parseOptions,
    parsedTable,
    xColIndex: clamped.xColIndex,
    yColIndex: clamped.yColIndex,
    params,
    result: evaluated.result,
    computeError: evaluated.computeError,
  };
}

function buildPresetRawTsv(preset: TmaDtaSamplePreset): string {
  const lines = [`${preset.xHeader}\t${preset.yHeader}`];
  for (let i = 0; i < preset.xValues.length; i += 1) {
    lines.push(`${preset.xValues[i]}\t${preset.yValues[i]}`);
  }
  return lines.join('\n');
}

/**
 * Gerencia o estado multi-amostra da bancada de TMA / Dilatometria e DTA.
 */
export function useTmaDtaWorkspace() {
  const idCounterRef = useRef(1);
  const nextId = useCallback(() => {
    const id = `tmadta-${idCounterRef.current}`;
    idCounterRef.current += 1;
    return id;
  }, []);

  const [specimens, setSpecimens] = useState<TmaDtaSpecimenSession[]>([]);
  const [activeSpecimenId, setActiveSpecimenId] = useState<string | null>(null);

  const activeSpecimen = useMemo(
    () => specimens.find((s) => s.id === activeSpecimenId) ?? specimens[0] ?? null,
    [specimens, activeSpecimenId],
  );

  const addFiles = useCallback(
    async (files: readonly File[]): Promise<TmaDtaSpecimenSession[]> => {
      if (files.length === 0) return [];
      const readResults = await Promise.all(files.map((f) => readScientificFile(f)));

      let created: TmaDtaSpecimenSession[] = [];
      setSpecimens((prev) => {
        const startIdx = prev.length;
        created = readResults.map((res, idx) =>
          buildSessionFromRaw({
            id: nextId(),
            fileName: res.fileName,
            rawBuffer: res.text,
            color: getSeriesColor(startIdx + idx),
            detectedEncoding: res.detectedEncoding,
            fileSizeBytes: res.fileSizeBytes,
            extraWarnings: res.warnings,
          }),
        );
        return [...prev, ...created];
      });

      setActiveSpecimenId((prevActive) => prevActive ?? created[0]?.id ?? null);
      return created;
    },
    [nextId],
  );

  const loadSamplePreset = useCallback(
    (preset: TmaDtaSamplePreset): TmaDtaSpecimenSession => {
      const created = buildSessionFromRaw({
        id: nextId(),
        fileName: `${preset.id}.txt`,
        rawBuffer: buildPresetRawTsv(preset),
        color: getSeriesColor(0),
        customName: preset.name,
        xColOverride: 0,
        yColOverride: 1,
        paramsOverride: preset.recommendedParams,
      });
      setSpecimens([created]);
      setActiveSpecimenId(created.id);
      return created;
    },
    [nextId],
  );

  const loadDemoDefault = useCallback(
    () => loadSamplePreset(TMADTA_SAMPLE_PRESETS[0]),
    [loadSamplePreset],
  );

  const replaceSpecimenFile = useCallback(
    (
      id: string,
      fileName: string,
      rawInput: RawInput,
      meta?: {
        detectedEncoding?: string;
        fileSizeBytes?: number;
        warnings?: readonly AnalysisWarning[];
      },
    ) => {
      setSpecimens((prev) =>
        prev.map((s) =>
          s.id !== id
            ? s
            : buildSessionFromRaw({
                id: s.id,
                fileName,
                rawBuffer: rawInput,
                color: s.color,
                detectedEncoding: meta?.detectedEncoding,
                fileSizeBytes: meta?.fileSizeBytes,
                extraWarnings: meta?.warnings,
                paramsOverride: s.params,
              }),
        ),
      );
    },
    [],
  );

  const clearAllSpecimens = useCallback(() => {
    setSpecimens([]);
    setActiveSpecimenId(null);
    idCounterRef.current = 1;
  }, []);

  const renameSpecimen = useCallback((id: string, nextName: string) => {
    const trimmed = nextName.trim();
    if (!trimmed) return;
    setSpecimens((prev) =>
      prev.map((s) => (s.id === id ? { ...s, name: trimmed } : s)),
    );
  }, []);

  const cycleSpecimenColor = useCallback((id: string) => {
    setSpecimens((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, color: getNextSeriesColor(s.color) } : s,
      ),
    );
  }, []);

  const toggleSpecimenVisibility = useCallback((id: string) => {
    setSpecimens((prev) =>
      prev.map((s) => (s.id === id ? { ...s, visible: !s.visible } : s)),
    );
  }, []);

  const toggleSpecimenIncludeInStats = useCallback((id: string) => {
    setSpecimens((prev) =>
      prev.map((s) =>
        s.id === id ? { ...s, includeInStats: !s.includeInStats } : s,
      ),
    );
  }, []);

  const removeSpecimen = useCallback((id: string) => {
    setSpecimens((prev) => {
      const idx = prev.findIndex((s) => s.id === id);
      if (idx === -1) return prev;
      const nextList = prev.filter((s) => s.id !== id);
      setActiveSpecimenId((prevActive) => {
        if (prevActive !== id) return prevActive;
        if (nextList.length === 0) return null;
        return nextList[Math.min(idx, nextList.length - 1)].id;
      });
      return nextList;
    });
  }, []);

  const updateSpecimenParseOptions = useCallback(
    (id: string, overrides: ParserOverrideState) => {
      setSpecimens((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const baseTable = parseTabularData(
            s.rawBuffer,
            buildParseOptions(s.fileName, overrides),
          );
          const parsedTable: ParsedTable = {
            ...baseTable,
            encoding:
              typeof s.rawBuffer === 'string'
                ? s.rawPreview.encoding
                : baseTable.encoding,
          };
          const clamped = clampColumnIndices(s.xColIndex, s.yColIndex, parsedTable);
          const evaluated = evaluateSpecimen(
            parsedTable,
            clamped.xColIndex,
            clamped.yColIndex,
            s.params,
            s.name,
          );
          return {
            ...s,
            parseOptions: overrides,
            parsedTable,
            xColIndex: clamped.xColIndex,
            yColIndex: clamped.yColIndex,
            result: evaluated.result,
            computeError: evaluated.computeError,
          };
        }),
      );
    },
    [],
  );

  const updateSpecimenColumns = useCallback(
    (id: string, nextX: number, nextY: number) => {
      setSpecimens((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const clamped = clampColumnIndices(nextX, nextY, s.parsedTable);
          const evaluated = evaluateSpecimen(
            s.parsedTable,
            clamped.xColIndex,
            clamped.yColIndex,
            s.params,
            s.name,
          );
          return {
            ...s,
            xColIndex: clamped.xColIndex,
            yColIndex: clamped.yColIndex,
            result: evaluated.result,
            computeError: evaluated.computeError,
          };
        }),
      );
    },
    [],
  );

  const updateSpecimenParams = useCallback(
    (id: string, nextParams: ResolvedTmaDtaParams) => {
      setSpecimens((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const cloned = cloneParams(nextParams);
          const evaluated = evaluateSpecimen(
            s.parsedTable,
            s.xColIndex,
            s.yColIndex,
            cloned,
            s.name,
          );
          return {
            ...s,
            params: cloned,
            result: evaluated.result,
            computeError: evaluated.computeError,
          };
        }),
      );
    },
    [],
  );

  const applyParamsToAll = useCallback((sourceId: string) => {
    setSpecimens((prev) => {
      const source = prev.find((s) => s.id === sourceId);
      if (!source) return prev;
      return prev.map((s) => {
        if (s.id === sourceId) return s;
        const cloned = cloneParams(source.params);
        const evaluated = evaluateSpecimen(
          s.parsedTable,
          s.xColIndex,
          s.yColIndex,
          cloned,
          s.name,
        );
        return {
          ...s,
          params: cloned,
          result: evaluated.result,
          computeError: evaluated.computeError,
        };
      });
    });
  }, []);

  return {
    specimens,
    activeSpecimenId: activeSpecimen?.id ?? null,
    activeSpecimen,
    setActiveSpecimenId,
    addFiles,
    loadSamplePreset,
    loadDemoDefault,
    replaceSpecimenFile,
    clearAllSpecimens,
    renameSpecimen,
    cycleSpecimenColor,
    toggleSpecimenVisibility,
    toggleSpecimenIncludeInStats,
    removeSpecimen,
    updateSpecimenParseOptions,
    updateSpecimenColumns,
    updateSpecimenParams,
    applyParamsToAll,
  };
}
