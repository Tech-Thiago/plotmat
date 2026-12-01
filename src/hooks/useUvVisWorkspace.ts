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
  computeUvVis,
  computeUvVisBatchSummary,
  defaultUvVisParams,
  inferUvVisQuantityFromHeader,
  UVVIS_SAMPLE_PRESETS,
  UVVIS_ZNO_BATCH_PRESETS,
  type UvVisBatchItem,
  type UvVisBatchSummary,
  type UvVisComputeResult,
  type UvVisParams,
  type UvVisQuantity,
  type UvVisSamplePreset,
} from '../modules/uvvis/index.ts';

export interface UvVisSpecimenSession {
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
  params: UvVisParams;
  result: UvVisComputeResult | null;
  computeError: string | null;
}

const WAVELENGTH_HINT_RE = /(?:lambda|wavelength|comprimento|nanometer|\bnm\b)/i;
const SIGNAL_HINT_RE =
  /(?:abs|transm|reflect|reflet|%\s*t|%\s*r|kubelka|intensity|intensidade|signal|u\.a\.|a\.u\.)/i;

function cloneUvVisParams(params: UvVisParams): UvVisParams {
  return {
    ...params,
    smoothing: { ...params.smoothing },
    taucFitRangeEv: params.taucFitRangeEv ? [...params.taucFitRangeEv] : null,
    taucBaselineRangeEv: params.taucBaselineRangeEv
      ? [...params.taucBaselineRangeEv]
      : null,
  };
}

function mergeWarnings(
  extraWarnings: readonly AnalysisWarning[] | undefined,
  baseWarnings: readonly AnalysisWarning[],
): AnalysisWarning[] {
  if (!extraWarnings || extraWarnings.length === 0) {
    return [...baseWarnings];
  }
  const seenCodes = new Set(baseWarnings.map((w) => w.code));
  const merged = [...baseWarnings];
  for (const warning of extraWarnings) {
    if (!seenCodes.has(warning.code)) {
      merged.unshift(warning);
      seenCodes.add(warning.code);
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
  if (count === 0) {
    return { xColIndex: 0, yColIndex: 0 };
  }
  const safeX = xColIndex >= 0 && xColIndex < count ? xColIndex : 0;
  const safeY =
    yColIndex >= 0 && yColIndex < count
      ? yColIndex
      : Math.min(1, Math.max(0, count - 1));
  return { xColIndex: safeX, yColIndex: safeY };
}

/**
 * Infere automaticamente as colunas de comprimento de onda (X), sinal óptico (Y)
 * e a grandeza física medida a partir dos cabeçalhos extraídos pelo parser.
 */
export function guessUvVisColumns(parsedTable: ParsedTable): {
  xColIndex: number;
  yColIndex: number;
  quantity: UvVisQuantity;
} {
  const cols = parsedTable.columns;
  if (cols.length === 0) {
    return { xColIndex: 0, yColIndex: 0, quantity: 'absorbance' };
  }

  let xColIndex = cols.findIndex((col) =>
    WAVELENGTH_HINT_RE.test(`${col.name} ${col.unit ?? ''}`),
  );
  if (xColIndex === -1) {
    xColIndex = 0;
  }

  let yColIndex = cols.findIndex(
    (col, idx) =>
      idx !== xColIndex && SIGNAL_HINT_RE.test(`${col.name} ${col.unit ?? ''}`),
  );
  if (yColIndex === -1) {
    yColIndex = cols.findIndex((_, idx) => idx !== xColIndex);
  }
  if (yColIndex === -1) {
    yColIndex = 0;
  }

  const yCol = cols[yColIndex];
  const quantity = yCol
    ? inferUvVisQuantityFromHeader(`${yCol.name} ${yCol.unit ?? ''}`)
    : 'absorbance';

  return { xColIndex, yColIndex, quantity };
}

function evaluateUvVisSpecimen(
  parsedTable: ParsedTable,
  xColIndex: number,
  yColIndex: number,
  params: UvVisParams,
): { result: UvVisComputeResult | null; computeError: string | null } {
  if (parsedTable.rowCount < 3 || parsedTable.columns.length === 0) {
    return {
      result: null,
      computeError:
        'São necessárias pelo menos 3 linhas numéricas válidas para analisar o espectro UV-Vis.',
    };
  }

  const clamped = clampColumnIndices(xColIndex, yColIndex, parsedTable);
  const xCol = parsedTable.columns[clamped.xColIndex];
  const yCol = parsedTable.columns[clamped.yColIndex];
  if (!xCol || !yCol) {
    return {
      result: null,
      computeError: 'Selecione colunas válidas para comprimento de onda e sinal.',
    };
  }

  try {
    const result = computeUvVis(xCol.values, yCol.values, params);
    return { result, computeError: null };
  } catch (err) {
    return {
      result: null,
      computeError:
        err instanceof Error
          ? err.message
          : 'Erro inesperado durante o processamento do espectro UV-Vis.',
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
  paramsOverride?: Partial<UvVisParams>;
}): UvVisSpecimenSession {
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

  const guessed = guessUvVisColumns(parsedTable);
  const clamped = clampColumnIndices(
    xColOverride ?? guessed.xColIndex,
    yColOverride ?? guessed.yColIndex,
    parsedTable,
  );

  const params = cloneUvVisParams({
    ...defaultUvVisParams,
    quantity: guessed.quantity,
    ...paramsOverride,
    smoothing: {
      ...defaultUvVisParams.smoothing,
      ...(paramsOverride?.smoothing ?? {}),
    },
  });

  const cleanName = customName?.trim() || fileName.replace(/\.[^.]+$/, '');
  const evaluated = evaluateUvVisSpecimen(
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

function buildPresetRawTsv(preset: UvVisSamplePreset): string {
  const lines = ['Wavelength (nm)\tAbsorbance (u.a.)'];
  for (let i = 0; i < preset.wavelengthNm.length; i += 1) {
    lines.push(`${preset.wavelengthNm[i]}\t${preset.yValues[i]}`);
  }
  return lines.join('\n');
}

/**
 * Gerencia o estado multi-amostra da bancada de Espectroscopia UV-Vis / Tauc Plot,
 * suportando múltiplas curvas, inferência de grandeza óptica e resumo estatístico de lote.
 */
export function useUvVisWorkspace() {
  const idCounterRef = useRef(1);
  const nextId = useCallback(() => {
    const id = `uvvis-${idCounterRef.current}`;
    idCounterRef.current += 1;
    return id;
  }, []);

  const [specimens, setSpecimens] = useState<UvVisSpecimenSession[]>([]);
  const [activeSpecimenId, setActiveSpecimenId] = useState<string | null>(null);

  const activeSpecimen = useMemo(
    () => specimens.find((s) => s.id === activeSpecimenId) ?? specimens[0] ?? null,
    [specimens, activeSpecimenId],
  );

  const addFiles = useCallback(
    async (files: readonly File[]): Promise<UvVisSpecimenSession[]> => {
      if (files.length === 0) return [];
      const readResults = await Promise.all(files.map((f) => readScientificFile(f)));

      let created: UvVisSpecimenSession[] = [];
      setSpecimens((prev) => {
        const startColorIdx = prev.length;
        created = readResults.map((result, idx) =>
          buildSessionFromRaw({
            id: nextId(),
            fileName: result.fileName,
            rawBuffer: result.text,
            color: getSeriesColor(startColorIdx + idx),
            detectedEncoding: result.detectedEncoding,
            fileSizeBytes: result.fileSizeBytes,
            extraWarnings: result.warnings,
          }),
        );
        return [...prev, ...created];
      });

      setActiveSpecimenId((prevActive) => {
        if (prevActive !== null) return prevActive;
        return created[0]?.id ?? null;
      });

      return created;
    },
    [nextId],
  );

  const loadSamplePreset = useCallback(
    (preset: UvVisSamplePreset): UvVisSpecimenSession => {
      const rawText = buildPresetRawTsv(preset);
      const created = buildSessionFromRaw({
        id: nextId(),
        fileName: `${preset.id}.txt`,
        rawBuffer: rawText,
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

  const loadDemoZnO = useCallback(
    () => loadSamplePreset(UVVIS_SAMPLE_PRESETS[0]),
    [loadSamplePreset],
  );

  const loadDemoDye = useCallback(
    () => loadSamplePreset(UVVIS_SAMPLE_PRESETS[1]),
    [loadSamplePreset],
  );

  const loadDemoBatch = useCallback((): UvVisSpecimenSession[] => {
    const created = UVVIS_ZNO_BATCH_PRESETS.map((preset, idx) =>
      buildSessionFromRaw({
        id: nextId(),
        fileName: `${preset.id}.txt`,
        rawBuffer: buildPresetRawTsv(preset),
        color: getSeriesColor(idx),
        customName: preset.name,
        xColOverride: 0,
        yColOverride: 1,
        paramsOverride: preset.recommendedParams,
      }),
    );

    setSpecimens(created);
    setActiveSpecimenId(created[0]?.id ?? null);
    return created;
  }, [nextId]);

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
        prev.map((s) => {
          if (s.id !== id) return s;
          return buildSessionFromRaw({
            id: s.id,
            fileName,
            rawBuffer: rawInput,
            color: s.color,
            detectedEncoding: meta?.detectedEncoding,
            fileSizeBytes: meta?.fileSizeBytes,
            extraWarnings: meta?.warnings,
          });
        }),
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
        const fallbackIdx = Math.min(idx, nextList.length - 1);
        return nextList[fallbackIdx].id;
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
          const evaluated = evaluateUvVisSpecimen(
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
    (
      id: string,
      nextXColIndex: number,
      nextYColIndex: number,
      autoInferQuantity = true,
    ) => {
      setSpecimens((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const clamped = clampColumnIndices(
            nextXColIndex,
            nextYColIndex,
            s.parsedTable,
          );
          const yCol = s.parsedTable.columns[clamped.yColIndex];
          const nextQuantity =
            autoInferQuantity && yCol
              ? inferUvVisQuantityFromHeader(`${yCol.name} ${yCol.unit ?? ''}`)
              : s.params.quantity;
          const nextParams = cloneUvVisParams({
            ...s.params,
            quantity: nextQuantity,
          });
          const evaluated = evaluateUvVisSpecimen(
            s.parsedTable,
            clamped.xColIndex,
            clamped.yColIndex,
            nextParams,
          );
          return {
            ...s,
            xColIndex: clamped.xColIndex,
            yColIndex: clamped.yColIndex,
            params: nextParams,
            result: evaluated.result,
            computeError: evaluated.computeError,
          };
        }),
      );
    },
    [],
  );

  const updateSpecimenParams = useCallback(
    (id: string, nextParams: UvVisParams) => {
      setSpecimens((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const cloned = cloneUvVisParams(nextParams);
          const evaluated = evaluateUvVisSpecimen(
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
        const cloned = cloneUvVisParams(source.params);
        const evaluated = evaluateUvVisSpecimen(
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

  const visibleBatchItems: UvVisBatchItem[] = useMemo(
    () =>
      specimens
        .filter((s) => s.visible && s.includeInStats && s.result !== null)
        .map((s) => ({
          id: s.id,
          name: s.name,
          result: s.result!,
        })),
    [specimens],
  );

  const batchSummary: UvVisBatchSummary | null = useMemo(() => {
    if (visibleBatchItems.length < 2) return null;
    return computeUvVisBatchSummary(visibleBatchItems);
  }, [visibleBatchItems]);

  return {
    specimens,
    activeSpecimenId: activeSpecimen?.id ?? null,
    activeSpecimen,
    setActiveSpecimenId,
    addFiles,
    loadSamplePreset,
    loadDemoZnO,
    loadDemoDye,
    loadDemoBatch,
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
    visibleBatchItems,
    batchSummary,
  };
}
