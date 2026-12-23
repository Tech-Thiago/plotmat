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
  computeEpr,
  defaultEprParams,
  EPR_SAMPLE_PRESETS,
  resolveEprParams,
  type EprFieldUnit,
  type EprParams,
  type EprResult,
  type EprSamplePreset,
  type ResolvedEprParams,
} from '../modules/epr/index.ts';

export interface EprSpecimenSession {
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
  params: ResolvedEprParams;
  result: EprResult | null;
  computeError: string | null;
}

const FIELD_COL_RE = /(?:field|campo|magn|gauss|\bmt\b|tesla|\bb0\b|\bb\b)/i;
const SIGNAL_COL_RE = /(?:int|signal|sinal|epr|rpe|deriv|dchi|chi|abs|y\b)/i;
const GAUSS_UNIT_RE = /(?:gauss|\bgs\b|\(\s*g\s*\)|\[\s*g\s*\])/i;
const MT_UNIT_RE = /(?:\bmt\b|millitesla|militesla)/i;
const TESLA_UNIT_RE = /(?:tesla|\(\s*t\s*\)|\[\s*t\s*\])/i;

function cloneParams(params: ResolvedEprParams): ResolvedEprParams {
  return { ...params };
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

/**
 * Infere automaticamente a unidade do campo magnético (`G`, `mT` ou `T`)
 * a partir do cabeçalho da coluna X ou da faixa numérica predominante.
 */
function inferFieldUnit(
  headerText: string,
  values: readonly number[],
): EprFieldUnit {
  if (MT_UNIT_RE.test(headerText)) return 'mT';
  if (GAUSS_UNIT_RE.test(headerText)) return 'G';
  if (TESLA_UNIT_RE.test(headerText)) return 'T';

  const finite = values.filter((v) => Number.isFinite(v) && v > 0);
  if (finite.length > 0) {
    const sorted = [...finite].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    if (median >= 1000 && median <= 20000) return 'G';
    if (median >= 100 && median < 1000) return 'mT';
    if (median > 0 && median < 20) return 'T';
  }

  return 'mT';
}

function guessColumnsAndUnit(parsedTable: ParsedTable): {
  xColIndex: number;
  yColIndex: number;
  inferredFieldUnit: EprFieldUnit;
} {
  const cols = parsedTable.columns;
  if (cols.length === 0) {
    return { xColIndex: 0, yColIndex: 0, inferredFieldUnit: 'mT' };
  }

  const headers = cols.map((c) => `${c.name} ${c.unit ?? ''}`);
  let xColIndex = headers.findIndex((h) => FIELD_COL_RE.test(h));
  if (xColIndex === -1) xColIndex = 0;

  let yColIndex = headers.findIndex(
    (h, idx) => idx !== xColIndex && SIGNAL_COL_RE.test(h),
  );
  if (yColIndex === -1) {
    yColIndex = cols.findIndex((_, idx) => idx !== xColIndex);
  }
  if (yColIndex === -1) yColIndex = 0;

  const xCol = cols[xColIndex];
  const inferredFieldUnit = inferFieldUnit(
    headers[xColIndex] ?? '',
    xCol?.values ?? [],
  );

  return { xColIndex, yColIndex, inferredFieldUnit };
}

function evaluateSpecimen(
  parsedTable: ParsedTable,
  xColIndex: number,
  yColIndex: number,
  params: ResolvedEprParams,
): { result: EprResult | null; computeError: string | null } {
  if (parsedTable.rowCount < 3 || parsedTable.columns.length === 0) {
    return {
      result: null,
      computeError:
        'São necessárias pelo menos 3 linhas numéricas válidas para análise CW-EPR.',
    };
  }
  const clamped = clampColumnIndices(xColIndex, yColIndex, parsedTable);
  const xCol = parsedTable.columns[clamped.xColIndex];
  const yCol = parsedTable.columns[clamped.yColIndex];
  if (!xCol || !yCol) {
    return {
      result: null,
      computeError: 'Selecione colunas válidas para campo magnético (X) e intensidade (Y).',
    };
  }

  try {
    const result = computeEpr(
      {
        field: xCol.values,
        intensity: yCol.values,
      },
      params,
    );
    return { result, computeError: null };
  } catch (err) {
    return {
      result: null,
      computeError:
        err instanceof Error
          ? err.message
          : 'Erro inesperado durante o cálculo CW-EPR.',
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
  paramsOverride?: Partial<EprParams>;
}): EprSpecimenSession {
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

  const guessed = guessColumnsAndUnit(parsedTable);
  const clamped = clampColumnIndices(
    xColOverride ?? guessed.xColIndex,
    yColOverride ?? guessed.yColIndex,
    parsedTable,
  );

  const params = resolveEprParams({
    ...defaultEprParams,
    fieldUnit: guessed.inferredFieldUnit,
    ...paramsOverride,
  });

  const cleanName = customName?.trim() || fileName.replace(/\.[^.]+$/, '');
  const evaluated = evaluateSpecimen(
    parsedTable,
    clamped.xColIndex,
    clamped.yColIndex,
    params,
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

function buildPresetRawTsv(preset: EprSamplePreset): string {
  const lines = [`${preset.xHeader}\t${preset.yHeader}`];
  for (let i = 0; i < preset.xValues.length; i += 1) {
    lines.push(`${preset.xValues[i]}\t${preset.yValues[i]}`);
  }
  return lines.join('\n');
}

/**
 * Gerencia o estado multi-amostra da bancada de Ressonância Paramagnética Eletrônica (CW-EPR).
 */
export function useEprWorkspace() {
  const idCounterRef = useRef(1);
  const nextId = useCallback(() => {
    const id = `epr-${idCounterRef.current}`;
    idCounterRef.current += 1;
    return id;
  }, []);

  const [specimens, setSpecimens] = useState<EprSpecimenSession[]>([]);
  const [activeSpecimenId, setActiveSpecimenId] = useState<string | null>(null);

  const activeSpecimen = useMemo(
    () => specimens.find((s) => s.id === activeSpecimenId) ?? specimens[0] ?? null,
    [specimens, activeSpecimenId],
  );

  const addFiles = useCallback(
    async (files: readonly File[]): Promise<EprSpecimenSession[]> => {
      if (files.length === 0) return [];
      const readResults = await Promise.all(files.map((f) => readScientificFile(f)));

      let created: EprSpecimenSession[] = [];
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
    (preset: EprSamplePreset): EprSpecimenSession => {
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
    () => loadSamplePreset(EPR_SAMPLE_PRESETS[0]),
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
          const clamped = clampColumnIndices(
            s.xColIndex,
            s.yColIndex,
            parsedTable,
          );
          const evaluated = evaluateSpecimen(
            parsedTable,
            clamped.xColIndex,
            clamped.yColIndex,
            s.params,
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
    (id: string, nextParams: ResolvedEprParams) => {
      setSpecimens((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const cloned = cloneParams(nextParams);
          const evaluated = evaluateSpecimen(
            s.parsedTable,
            s.xColIndex,
            s.yColIndex,
            cloned,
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
