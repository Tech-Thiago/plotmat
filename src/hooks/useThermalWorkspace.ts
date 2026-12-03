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
  computeThermal,
  defaultThermalParams,
  THERMAL_SAMPLE_PRESETS,
  type ResolvedThermalParams,
  type ThermalMode,
  type ThermalParams,
  type ThermalResult,
  type ThermalSamplePreset,
} from '../modules/thermal/index.ts';

export interface ThermalSpecimenSession {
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
  params: ResolvedThermalParams;
  result: ThermalResult | null;
  computeError: string | null;
}

const TIME_COLUMN_RE = /\b(tempo|time|min|sec|seg)\b/i;
const TEMP_EXPLICIT_RE =
  /(?:temperatura|temperature|°\s*c|deg\s*c|\(\s*c\s*\)|\(\s*k\s*\)|kelvin|\btemp\b)/i;
const TEMP_FALLBACK_RE = /\b(t|c|k)\b/i;
const TGA_MASS_HINT_RE =
  /(?:mass|massa|weight|peso|\btga\b|\btg\b|wt\s*%|%\s*w|%\s*m|\bmg\b|%)/i;
const DSC_HEAT_FLOW_HINT_RE =
  /(?:heat|fluxo|\bdsc\b|w\s*\/\s*g|mw\s*\/\s*mg|\bmw\b|endo|exo)/i;
const KELVIN_HEADER_RE = /(?:\(\s*k\s*\)|kelvin|\btemp(?:erature|eratura)?\s*k\b)/i;
const MW_UNIT_RE = /\bmw\b/i;
const MW_PER_MG_RE = /mw\s*\/\s*mg/i;

function isTimeOnlyColumn(headerText: string): boolean {
  return (
    TIME_COLUMN_RE.test(headerText) &&
    !/(?:temperatura|temperature)/i.test(headerText)
  );
}

function cloneThermalParams(
  params: ResolvedThermalParams,
): ResolvedThermalParams {
  return {
    ...params,
    temperatureRange: params.temperatureRange
      ? [...params.temperatureRange]
      : null,
    smoothing: { ...params.smoothing },
  };
}

function resolveWithDefaults(
  override?: Partial<ThermalParams>,
): ResolvedThermalParams {
  return cloneThermalParams({
    ...defaultThermalParams,
    ...override,
    temperatureRange:
      override?.temperatureRange !== undefined
        ? override.temperatureRange
          ? [...override.temperatureRange]
          : null
        : defaultThermalParams.temperatureRange,
    smoothing: {
      ...defaultThermalParams.smoothing,
      ...(override?.smoothing ?? {}),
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
 * Infere automaticamente as colunas de Temperatura (X) e Massa / Fluxo de Calor (Y)
 * a partir dos cabeçalhos extraídos pelo parser universal.
 */
export function guessThermalColumns(
  parsedTable: ParsedTable,
  modeHint?: ThermalMode,
): {
  xColIndex: number;
  yColIndex: number;
  detectedModeHint?: ThermalMode;
} {
  const cols = parsedTable.columns;
  if (cols.length === 0) {
    return { xColIndex: 0, yColIndex: 0 };
  }

  let xColIndex = cols.findIndex((col) => {
    const headerText = `${col.name} ${col.unit ?? ''}`;
    return TEMP_EXPLICIT_RE.test(headerText) && !isTimeOnlyColumn(headerText);
  });
  if (xColIndex === -1) {
    xColIndex = cols.findIndex((col) => {
      const headerText = `${col.name} ${col.unit ?? ''}`;
      return TEMP_FALLBACK_RE.test(headerText) && !isTimeOnlyColumn(headerText);
    });
  }
  if (xColIndex === -1) {
    xColIndex = cols.findIndex(
      (col) => !isTimeOnlyColumn(`${col.name} ${col.unit ?? ''}`),
    );
  }
  if (xColIndex === -1) {
    xColIndex = 0;
  }

  const findYByRegex = (re: RegExp) =>
    cols.findIndex((col, idx) => {
      if (idx === xColIndex) return false;
      const headerText = `${col.name} ${col.unit ?? ''}`;
      return !isTimeOnlyColumn(headerText) && re.test(headerText);
    });

  const dscMatch = findYByRegex(DSC_HEAT_FLOW_HINT_RE);
  const tgaMatch = findYByRegex(TGA_MASS_HINT_RE);

  let yColIndex = -1;
  let detectedModeHint: ThermalMode | undefined;

  if (modeHint === 'dsc') {
    if (dscMatch !== -1) {
      yColIndex = dscMatch;
      detectedModeHint = 'dsc';
    } else if (tgaMatch !== -1) {
      yColIndex = tgaMatch;
      detectedModeHint = 'tga';
    }
  } else if (modeHint === 'tga') {
    if (tgaMatch !== -1) {
      yColIndex = tgaMatch;
      detectedModeHint = 'tga';
    } else if (dscMatch !== -1) {
      yColIndex = dscMatch;
      detectedModeHint = 'dsc';
    }
  } else {
    if (dscMatch !== -1) {
      yColIndex = dscMatch;
      detectedModeHint = 'dsc';
    } else if (tgaMatch !== -1) {
      yColIndex = tgaMatch;
      detectedModeHint = 'tga';
    }
  }

  if (yColIndex === -1) {
    yColIndex = cols.findIndex(
      (col, idx) =>
        idx !== xColIndex &&
        !isTimeOnlyColumn(`${col.name} ${col.unit ?? ''}`),
    );
  }
  if (yColIndex === -1) {
    yColIndex = cols.findIndex((_, idx) => idx !== xColIndex);
  }
  if (yColIndex === -1) {
    yColIndex = 0;
  }

  return { xColIndex, yColIndex, detectedModeHint };
}

function evaluateThermalSpecimen(
  parsedTable: ParsedTable,
  xColIndex: number,
  yColIndex: number,
  params: ResolvedThermalParams,
  sampleName?: string,
): { result: ThermalResult | null; computeError: string | null } {
  if (parsedTable.rowCount < 5 || parsedTable.columns.length === 0) {
    return {
      result: null,
      computeError:
        'São necessárias pelo menos 5 linhas numéricas válidas para processar a curva térmica.',
    };
  }

  const clamped = clampColumnIndices(xColIndex, yColIndex, parsedTable);
  const xCol = parsedTable.columns[clamped.xColIndex];
  const yCol = parsedTable.columns[clamped.yColIndex];
  if (!xCol || !yCol) {
    return {
      result: null,
      computeError:
        'Selecione colunas válidas para Temperatura e Massa / Fluxo de Calor.',
    };
  }

  try {
    const result = computeThermal(
      {
        rawTemperature: xCol.values,
        rawSignal: yCol.values,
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
          : 'Erro inesperado durante o cálculo da análise térmica.',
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
  paramsOverride?: Partial<ThermalParams>;
  forceMode?: boolean;
}): ThermalSpecimenSession {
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
    forceMode = false,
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

  const guessed = guessThermalColumns(parsedTable, paramsOverride?.mode);
  const clamped = clampColumnIndices(
    xColOverride ?? guessed.xColIndex,
    yColOverride ?? guessed.yColIndex,
    parsedTable,
  );

  const effectiveMode: ThermalMode = forceMode
    ? (paramsOverride?.mode ?? guessed.detectedModeHint ?? defaultThermalParams.mode)
    : (guessed.detectedModeHint ?? paramsOverride?.mode ?? defaultThermalParams.mode);

  const xCol = parsedTable.columns[clamped.xColIndex];
  const yCol = parsedTable.columns[clamped.yColIndex];

  const xHeader = xCol ? `${xCol.name} ${xCol.unit ?? ''}` : '';
  const xUnitUpper = xCol?.unit?.trim().toUpperCase();
  const finiteTemps = xCol ? xCol.values.filter(Number.isFinite) : [];
  const minTemp = finiteTemps.length > 0 ? Math.min(...finiteTemps) : NaN;
  const looksLikeKelvinHeader =
    xUnitUpper === 'K' || KELVIN_HEADER_RE.test(xHeader);
  const looksLikeKelvinValues =
    finiteTemps.length > 0 &&
    minTemp > 200 &&
    finiteTemps.every((v) => v > 250);
  const detectedTempUnit =
    paramsOverride?.temperatureUnit ??
    (looksLikeKelvinHeader || looksLikeKelvinValues ? 'K' : 'C');

  const yHeader = yCol ? `${yCol.name} ${yCol.unit ?? ''}` : '';
  const detectedHeatFlowUnit =
    paramsOverride?.heatFlowUnit ??
    (effectiveMode === 'dsc' &&
    MW_UNIT_RE.test(yHeader) &&
    !MW_PER_MG_RE.test(yHeader)
      ? 'mW'
      : undefined);

  const params = resolveWithDefaults({
    ...paramsOverride,
    mode: effectiveMode,
    temperatureUnit: detectedTempUnit,
    ...(detectedHeatFlowUnit ? { heatFlowUnit: detectedHeatFlowUnit } : {}),
  });

  const cleanName = customName?.trim() || fileName.replace(/\.[^.]+$/, '');
  const evaluated = evaluateThermalSpecimen(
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

function buildPresetRawTsv(preset: ThermalSamplePreset): string {
  const lines = [`Temperature (°C)\t${preset.signalColumnHeader}`];
  for (let i = 0; i < preset.temperatureC.length; i += 1) {
    lines.push(`${preset.temperatureC[i]}\t${preset.signal[i]}`);
  }
  return lines.join('\n');
}

/**
 * Gerencia o estado multi-amostra da bancada de Análise Térmica (TGA / DSC),
 * sincronizando leitura tabular, seleção de colunas, modo (`tga` / `dsc`) e parâmetros de `computeThermal`.
 */
export function useThermalWorkspace(initialMode: ThermalMode = 'tga') {
  const idCounterRef = useRef(1);
  const defaultModeRef = useRef<ThermalMode>(initialMode);
  const nextId = useCallback(() => {
    const id = `thermal-${idCounterRef.current}`;
    idCounterRef.current += 1;
    return id;
  }, []);

  const [specimens, setSpecimens] = useState<ThermalSpecimenSession[]>([]);
  const [activeSpecimenId, setActiveSpecimenId] = useState<string | null>(null);

  const activeSpecimen = useMemo(
    () => specimens.find((s) => s.id === activeSpecimenId) ?? specimens[0] ?? null,
    [specimens, activeSpecimenId],
  );

  const mode: ThermalMode = activeSpecimen?.params.mode ?? defaultModeRef.current;

  const addFiles = useCallback(
    async (files: readonly File[]): Promise<ThermalSpecimenSession[]> => {
      if (files.length === 0) return [];
      const readResults = await Promise.all(files.map((f) => readScientificFile(f)));

      let created: ThermalSpecimenSession[] = [];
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
            paramsOverride: { mode: defaultModeRef.current },
          }),
        );
        if (created[0]) {
          defaultModeRef.current = created[0].params.mode;
        }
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
    (preset: ThermalSamplePreset): ThermalSpecimenSession => {
      const rawText = buildPresetRawTsv(preset);
      const nextMode = preset.recommendedParams?.mode ?? defaultModeRef.current;
      defaultModeRef.current = nextMode;

      const created = buildSessionFromRaw({
        id: nextId(),
        fileName: `${preset.id}.txt`,
        rawBuffer: rawText,
        color: getSeriesColor(0),
        customName: preset.name,
        xColOverride: 0,
        yColOverride: 1,
        paramsOverride: preset.recommendedParams,
        forceMode: true,
      });

      setSpecimens([created]);
      setActiveSpecimenId(created.id);
      return created;
    },
    [nextId],
  );

  const loadDemoDefault = useCallback(
    (targetMode?: ThermalMode) => {
      const resolvedMode = targetMode ?? defaultModeRef.current;
      const match =
        THERMAL_SAMPLE_PRESETS.find(
          (p) => p.recommendedParams?.mode === resolvedMode,
        ) ?? THERMAL_SAMPLE_PRESETS[0];
      return loadSamplePreset(match);
    },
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
          const evaluated = evaluateThermalSpecimen(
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
          const evaluated = evaluateThermalSpecimen(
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
    (id: string, nextParams: ResolvedThermalParams) => {
      defaultModeRef.current = nextParams.mode;
      setSpecimens((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const cloned = cloneThermalParams(nextParams);
          const evaluated = evaluateThermalSpecimen(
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

  const setMode = useCallback(
    (nextMode: ThermalMode) => {
      defaultModeRef.current = nextMode;
      const targetId = activeSpecimen?.id;
      if (!targetId) return;
      setSpecimens((prev) =>
        prev.map((s) => {
          if (s.id !== targetId || s.params.mode === nextMode) return s;
          const nextParams = cloneThermalParams({
            ...s.params,
            mode: nextMode,
          });
          const evaluated = evaluateThermalSpecimen(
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
        }),
      );
    },
    [activeSpecimen?.id],
  );

  const applyParamsToAll = useCallback((sourceId: string) => {
    setSpecimens((prev) => {
      const source = prev.find((s) => s.id === sourceId);
      if (!source) return prev;
      defaultModeRef.current = source.params.mode;
      return prev.map((s) => {
        if (s.id === sourceId) return s;
        const cloned = cloneThermalParams(source.params);
        const evaluated = evaluateThermalSpecimen(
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
    mode,
    setMode,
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
