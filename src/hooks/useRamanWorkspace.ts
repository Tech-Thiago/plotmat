import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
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
  computeRaman,
  defaultRamanParams,
  RAMAN_BATCH_PRESETS,
  RAMAN_SAMPLE_PRESETS,
  type RamanComparisonItem,
  type RamanParams,
  type RamanResult,
  type RamanSamplePreset,
  type ResolvedRamanParams,
} from '../modules/raman/index.ts';

interface RamanWorkspaceBridgeSnapshot {
  visibleComparisonItems: readonly RamanComparisonItem[];
  activeSpecimenId: string | null;
  activeParams: ResolvedRamanParams | null;
  selectRatioPeak: ((slot: 1 | 2, shiftCm1: number, label?: string) => void) | null;
  updateActiveParams: ((next: ResolvedRamanParams) => void) | null;
}

const bridgeListeners = new Set<() => void>();
let bridgeSnapshot: RamanWorkspaceBridgeSnapshot = {
  visibleComparisonItems: [],
  activeSpecimenId: null,
  activeParams: null,
  selectRatioPeak: null,
  updateActiveParams: null,
};

function publishBridgeSnapshot(next: RamanWorkspaceBridgeSnapshot) {
  bridgeSnapshot = next;
  bridgeListeners.forEach((listener) => listener());
}

function subscribeBridge(listener: () => void) {
  bridgeListeners.add(listener);
  return () => {
    bridgeListeners.delete(listener);
  };
}

function getBridgeSnapshot(): RamanWorkspaceBridgeSnapshot {
  return bridgeSnapshot;
}

/**
 * Permite que componentes filhos do módulo Raman leiam a lista de amostras visíveis
 * para o comparativo multi-amostra e selecionem picos P1/P2 diretamente na tabela.
 */
export function useRamanWorkspaceBridge(): RamanWorkspaceBridgeSnapshot {
  return useSyncExternalStore(
    subscribeBridge,
    getBridgeSnapshot,
    getBridgeSnapshot,
  );
}

export interface RamanSpecimenSession {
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
  params: ResolvedRamanParams;
  result: RamanResult | null;
  computeError: string | null;
}

const RAMAN_X_HINT_RE =
  /(?:raman\s*shift|desloc|shift|wave\s*num|n[uú]mero\s*de\s*onda|cm\s*\^?\s*-?1|cm⁻¹|Δν|ν|\bnu\b)/i;
const RAMAN_Y_HINT_RE =
  /(?:intens|count|contag|cps|signal|sinal|raman|u\.?\s*a\.?|a\.?\s*u\.?|\by\b)/i;

function cloneRamanParams(params: ResolvedRamanParams): ResolvedRamanParams {
  return {
    ...params,
    shiftRange: params.shiftRange ? [...params.shiftRange] : null,
    despiking: { ...params.despiking },
    smoothing: { ...params.smoothing },
    peakRatio: { ...params.peakRatio },
    deconvolution: {
      ...params.deconvolution,
      peaks: params.deconvolution.peaks.map((p) => ({ ...p })),
    },
  };
}

function resolveWithDefaults(override?: Partial<RamanParams>): ResolvedRamanParams {
  return cloneRamanParams({
    ...defaultRamanParams,
    ...override,
    shiftRange:
      override?.shiftRange !== undefined
        ? override.shiftRange
          ? [...override.shiftRange]
          : null
        : defaultRamanParams.shiftRange,
    despiking: {
      ...defaultRamanParams.despiking,
      ...(override?.despiking ?? {}),
    },
    smoothing: {
      ...defaultRamanParams.smoothing,
      ...(override?.smoothing ?? {}),
    },
    peakRatio: {
      ...defaultRamanParams.peakRatio,
      ...(override?.peakRatio ?? {}),
    },
    deconvolution: {
      ...defaultRamanParams.deconvolution,
      ...(override?.deconvolution ?? {}),
      peaks:
        override?.deconvolution?.peaks?.map((p) => ({ ...p })) ??
        defaultRamanParams.deconvolution.peaks.map((p) => ({ ...p })),
    },
  });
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
 * Infere automaticamente as colunas de Deslocamento Raman (X) e Intensidade (Y)
 * a partir dos cabeçalhos extraídos pelo parser universal.
 */
export function guessRamanColumns(parsedTable: ParsedTable): {
  xColIndex: number;
  yColIndex: number;
} {
  const cols = parsedTable.columns;
  if (cols.length === 0) {
    return { xColIndex: 0, yColIndex: 0 };
  }

  let xColIndex = cols.findIndex((col) =>
    RAMAN_X_HINT_RE.test(`${col.name} ${col.unit ?? ''}`),
  );
  if (xColIndex === -1) {
    xColIndex = 0;
  }

  let yColIndex = cols.findIndex(
    (col, idx) =>
      idx !== xColIndex &&
      RAMAN_Y_HINT_RE.test(`${col.name} ${col.unit ?? ''}`),
  );
  if (yColIndex === -1) {
    yColIndex = cols.findIndex((_, idx) => idx !== xColIndex);
  }
  if (yColIndex === -1) {
    yColIndex = 0;
  }

  return { xColIndex, yColIndex };
}

function evaluateRamanSpecimen(
  parsedTable: ParsedTable,
  xColIndex: number,
  yColIndex: number,
  params: ResolvedRamanParams,
  sampleName?: string,
): { result: RamanResult | null; computeError: string | null } {
  if (parsedTable.rowCount < 3 || parsedTable.columns.length === 0) {
    return {
      result: null,
      computeError:
        'São necessárias pelo menos 3 linhas numéricas válidas para processar o espectro Raman.',
    };
  }

  const clamped = clampColumnIndices(xColIndex, yColIndex, parsedTable);
  const xCol = parsedTable.columns[clamped.xColIndex];
  const yCol = parsedTable.columns[clamped.yColIndex];
  if (!xCol || !yCol) {
    return {
      result: null,
      computeError:
        'Selecione colunas válidas para Deslocamento Raman (cm⁻¹) e Intensidade.',
    };
  }

  try {
    const result = computeRaman(
      {
        rawShiftCm1: xCol.values,
        rawIntensity: yCol.values,
        sampleName,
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
          : 'Erro inesperado durante o cálculo do espectro Raman.',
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
  paramsOverride?: Partial<RamanParams>;
}): RamanSpecimenSession {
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

  const guessed = guessRamanColumns(parsedTable);
  const clamped = clampColumnIndices(
    xColOverride ?? guessed.xColIndex,
    yColOverride ?? guessed.yColIndex,
    parsedTable,
  );

  const params = resolveWithDefaults(paramsOverride);
  const cleanName = customName?.trim() || fileName.replace(/\.[^.]+$/, '');
  const evaluated = evaluateRamanSpecimen(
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

function buildPresetRawTsv(preset: RamanSamplePreset): string {
  const lines = ['Raman Shift (cm^-1)\tIntensity (a.u.)'];
  for (let i = 0; i < preset.shiftCm1.length; i += 1) {
    lines.push(`${preset.shiftCm1[i]}\t${preset.intensity[i]}`);
  }
  return lines.join('\n');
}

/**
 * Gerencia o estado multi-amostra da bancada de Espectroscopia Raman,
 * sincronizando leitura tabular, seleção de colunas e parâmetros de `computeRaman`.
 */
export function useRamanWorkspace() {
  const idCounterRef = useRef(1);
  const nextId = useCallback(() => {
    const id = `raman-${idCounterRef.current}`;
    idCounterRef.current += 1;
    return id;
  }, []);

  const [specimens, setSpecimens] = useState<RamanSpecimenSession[]>([]);
  const [activeSpecimenId, setActiveSpecimenId] = useState<string | null>(null);

  const activeSpecimen = useMemo(
    () => specimens.find((s) => s.id === activeSpecimenId) ?? specimens[0] ?? null,
    [specimens, activeSpecimenId],
  );

  const addFiles = useCallback(
    async (files: readonly File[]): Promise<RamanSpecimenSession[]> => {
      if (files.length === 0) return [];
      const readResults = await Promise.all(files.map((f) => readScientificFile(f)));

      let created: RamanSpecimenSession[] = [];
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
    (preset: RamanSamplePreset): RamanSpecimenSession => {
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

  const loadDemoDefault = useCallback(
    () => loadSamplePreset(RAMAN_SAMPLE_PRESETS[0]),
    [loadSamplePreset],
  );

  const loadDemoBatch = useCallback((): RamanSpecimenSession[] => {
    const created = RAMAN_BATCH_PRESETS.map((preset, idx) =>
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
            paramsOverride: s.params,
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
          const evaluated = evaluateRamanSpecimen(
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
    (id: string, nextXColIndex: number, nextYColIndex: number) => {
      setSpecimens((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const clamped = clampColumnIndices(
            nextXColIndex,
            nextYColIndex,
            s.parsedTable,
          );
          const evaluated = evaluateRamanSpecimen(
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
    (id: string, nextParams: ResolvedRamanParams) => {
      setSpecimens((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const cloned = cloneRamanParams(nextParams);
          const evaluated = evaluateRamanSpecimen(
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
        const cloned = cloneRamanParams(source.params);
        const evaluated = evaluateRamanSpecimen(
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

  const selectRatioPeakForActive = useCallback(
    (slot: 1 | 2, shiftCm1: number, label?: string) => {
      setSpecimens((prev) => {
        const targetId = activeSpecimenId ?? prev[0]?.id ?? null;
        if (!targetId) return prev;
        return prev.map((s) => {
          if (s.id !== targetId) return s;
          const rounded = Math.round(shiftCm1 * 10) / 10;
          const inferredLabel =
            rounded >= 1315 && rounded <= 1385
              ? 'D'
              : rounded >= 1555 && rounded <= 1615
                ? 'G'
                : rounded >= 2640 && rounded <= 2740
                  ? '2D'
                  : `${Math.round(rounded)}`;
          const nextLabel = label?.trim() || inferredLabel;
          const nextParams: ResolvedRamanParams = cloneRamanParams({
            ...s.params,
            peakRatio: {
              ...s.params.peakRatio,
              enabled: true,
              ...(slot === 1
                ? { peak1TargetCm1: rounded, peak1Label: nextLabel }
                : { peak2TargetCm1: rounded, peak2Label: nextLabel }),
            },
          });
          const evaluated = evaluateRamanSpecimen(
            s.parsedTable,
            s.xColIndex,
            s.yColIndex,
            nextParams,
            s.name,
          );
          return {
            ...s,
            params: nextParams,
            result: evaluated.result,
            computeError: evaluated.computeError,
          };
        });
      });
    },
    [activeSpecimenId],
  );

  const visibleComparisonItems = useMemo<RamanComparisonItem[]>(
    () =>
      specimens
        .filter((s) => s.visible && s.result !== null)
        .map((s) => ({
          id: s.id,
          name: s.name,
          color: s.color,
          result: s.result!,
        })),
    [specimens],
  );

  const updateActiveParams = useCallback(
    (nextParams: ResolvedRamanParams) => {
      const targetId = activeSpecimen?.id ?? null;
      if (!targetId) return;
      updateSpecimenParams(targetId, nextParams);
    },
    [activeSpecimen?.id, updateSpecimenParams],
  );

  useEffect(() => {
    publishBridgeSnapshot({
      visibleComparisonItems,
      activeSpecimenId: activeSpecimen?.id ?? null,
      activeParams: activeSpecimen?.params ?? null,
      selectRatioPeak: selectRatioPeakForActive,
      updateActiveParams,
    });
  }, [
    visibleComparisonItems,
    activeSpecimen?.id,
    activeSpecimen?.params,
    selectRatioPeakForActive,
    updateActiveParams,
  ]);

  return {
    specimens,
    activeSpecimenId: activeSpecimen?.id ?? null,
    activeSpecimen,
    setActiveSpecimenId,
    addFiles,
    loadSamplePreset,
    loadDemoDefault,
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
  };
}
