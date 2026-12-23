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
  computeRheology,
  defaultRheologyParams,
  resolveRheologyParams,
  RHEOLOGY_SAMPLE_PRESETS,
  type FlowInputType,
  type FlowStressUnit,
  type FlowViscosityUnit,
  type OscillatoryAmpUnit,
  type OscillatoryFreqUnit,
  type OscillatoryModulusUnit,
  type OscillatorySubtype,
  type ResolvedRheologyParams,
  type RheologyMode,
  type RheologyParams,
  type RheologyResult,
  type RheologySamplePreset,
} from '../modules/rheology/index.ts';

export interface RheologySpecimenSession {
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
  y2ColIndex: number;
  params: ResolvedRheologyParams;
  result: RheologyResult | null;
  computeError: string | null;
}

const SHEAR_RATE_RE = /(?:shear_?rate|taxa|gamma_?dot|γ̇|s\^-1|1\/s)/i;
const FREQ_RE = /(?:freq|omega|ω|rad\/s|\bhz\b)/i;
const STRAIN_RE = /(?:strain|deform|amp|gamma|γ|%)/i;
const GP_RE = /(?:storage|armazen|g'|g_?p\b|g_?prime)/i;
const GPP_RE = /(?:loss|perda|g''|g_?pp\b|g_?double)/i;
const VISC_RE = /(?:visc|eta|η|pa·s|mpa·s|\bcp\b|\bcst\b)/i;
const STRESS_RE = /(?:stress|tens[aã]o|tau|τ)/i;

function cloneParams(params: ResolvedRheologyParams): ResolvedRheologyParams {
  return {
    ...params,
    fitRange: params.fitRange ? [...params.fitRange] : null,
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
  y2ColIndex: number,
  parsedTable: ParsedTable,
): { xColIndex: number; yColIndex: number; y2ColIndex: number } {
  const count = parsedTable.columns.length;
  if (count === 0) return { xColIndex: 0, yColIndex: 0, y2ColIndex: 0 };
  const safeX = xColIndex >= 0 && xColIndex < count ? xColIndex : 0;
  const safeY =
    yColIndex >= 0 && yColIndex < count
      ? yColIndex
      : Math.min(1, Math.max(0, count - 1));
  const safeY2 =
    y2ColIndex >= 0 && y2ColIndex < count
      ? y2ColIndex
      : Math.min(2, Math.max(0, count - 1));
  return { xColIndex: safeX, yColIndex: safeY, y2ColIndex: safeY2 };
}

export function guessRheologyColumnsAndUnits(
  parsedTable: ParsedTable,
  _rawPreview?: RawFilePreview,
  modeHint?: RheologyMode,
): {
  xColIndex: number;
  yColIndex: number;
  y2ColIndex: number;
  inferredMode: RheologyMode;
  inferredFlowInputType: FlowInputType;
  inferredStressUnit: FlowStressUnit;
  inferredViscosityUnit: FlowViscosityUnit;
  inferredOscSubtype: OscillatorySubtype;
  inferredFreqUnit: OscillatoryFreqUnit;
  inferredAmpUnit: OscillatoryAmpUnit;
  inferredModulusUnit: OscillatoryModulusUnit;
} {
  const cols = parsedTable.columns;
  if (cols.length === 0) {
    return {
      xColIndex: 0,
      yColIndex: 0,
      y2ColIndex: 0,
      inferredMode: modeHint ?? 'flow',
      inferredFlowInputType: 'shear_stress',
      inferredStressUnit: 'Pa',
      inferredViscosityUnit: 'Pa_s',
      inferredOscSubtype: 'frequency_sweep',
      inferredFreqUnit: 'rad_s',
      inferredAmpUnit: 'pct',
      inferredModulusUnit: 'Pa',
    };
  }

  const headers = cols.map((c) => `${c.name} ${c.unit ?? ''}`);
  const gpIdx = headers.findIndex((h) => GP_RE.test(h) && !GPP_RE.test(h));
  const gppIdx = headers.findIndex((h) => GPP_RE.test(h));

  let inferredMode: RheologyMode = modeHint ?? 'flow';
  if (!modeHint && gpIdx !== -1 && gppIdx !== -1) {
    inferredMode = 'oscillatory';
  }

  let xColIndex = headers.findIndex((h) =>
    inferredMode === 'oscillatory'
      ? FREQ_RE.test(h) || STRAIN_RE.test(h)
      : SHEAR_RATE_RE.test(h),
  );
  if (xColIndex === -1) xColIndex = 0;

  let yColIndex =
    inferredMode === 'oscillatory' && gpIdx !== -1
      ? gpIdx
      : headers.findIndex(
          (h, idx) => idx !== xColIndex && (STRESS_RE.test(h) || VISC_RE.test(h)),
        );
  if (yColIndex === -1) yColIndex = cols.findIndex((_, idx) => idx !== xColIndex);
  if (yColIndex === -1) yColIndex = 0;

  let y2ColIndex =
    gppIdx !== -1
      ? gppIdx
      : cols.findIndex((_, idx) => idx !== xColIndex && idx !== yColIndex);
  if (y2ColIndex === -1) y2ColIndex = yColIndex;

  const xH = headers[xColIndex] ?? '';
  const yH = headers[yColIndex] ?? '';

  const inferredFlowInputType: FlowInputType = VISC_RE.test(yH)
    ? 'viscosity'
    : 'shear_stress';
  const inferredStressUnit: FlowStressUnit = /\bmpa\b/i.test(yH) ? 'mPa' : 'Pa';
  const inferredViscosityUnit: FlowViscosityUnit =
    /mpa|cp\b/i.test(yH) ? 'mPa_s' : 'Pa_s';

  const inferredOscSubtype: OscillatorySubtype =
    STRAIN_RE.test(xH) && !FREQ_RE.test(xH)
      ? 'amplitude_sweep'
      : 'frequency_sweep';
  const inferredFreqUnit: OscillatoryFreqUnit = /\bhz\b/i.test(xH)
    ? 'Hz'
    : 'rad_s';
  const inferredAmpUnit: OscillatoryAmpUnit =
    /\bpa\b/i.test(xH) && !/%/.test(xH) ? 'Pa' : 'pct';
  const inferredModulusUnit: OscillatoryModulusUnit = /\bkpa\b/i.test(yH)
    ? 'kPa'
    : 'Pa';

  return {
    xColIndex,
    yColIndex,
    y2ColIndex,
    inferredMode,
    inferredFlowInputType,
    inferredStressUnit,
    inferredViscosityUnit,
    inferredOscSubtype,
    inferredFreqUnit,
    inferredAmpUnit,
    inferredModulusUnit,
  };
}

function evaluateSpecimen(
  parsedTable: ParsedTable,
  xColIndex: number,
  yColIndex: number,
  y2ColIndex: number,
  params: ResolvedRheologyParams,
  sampleName?: string,
): { result: RheologyResult | null; computeError: string | null } {
  if (parsedTable.rowCount < 3 || parsedTable.columns.length === 0) {
    return {
      result: null,
      computeError:
        'São necessárias pelo menos 3 linhas numéricas válidas para o processamento reológico.',
    };
  }
  const clamped = clampColumnIndices(xColIndex, yColIndex, y2ColIndex, parsedTable);
  const xCol = parsedTable.columns[clamped.xColIndex];
  const yCol = parsedTable.columns[clamped.yColIndex];
  const y2Col = parsedTable.columns[clamped.y2ColIndex];

  if (!xCol || !yCol) {
    return {
      result: null,
      computeError: 'Selecione colunas válidas para os eixos de Reologia.',
    };
  }

  try {
    const result = computeRheology(
      {
        rawX: xCol.values,
        rawY: yCol.values,
        rawY2: params.mode === 'oscillatory' ? y2Col?.values : undefined,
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
          : 'Erro inesperado durante o cálculo reológico.',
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
  y2ColOverride?: number;
  paramsOverride?: Partial<RheologyParams>;
}): RheologySpecimenSession {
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
    y2ColOverride,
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

  const guessed = guessRheologyColumnsAndUnits(parsedTable, rawPreview, paramsOverride?.mode);
  const clamped = clampColumnIndices(
    xColOverride ?? guessed.xColIndex,
    yColOverride ?? guessed.yColIndex,
    y2ColOverride ?? guessed.y2ColIndex,
    parsedTable,
  );

  const params = resolveRheologyParams({
    ...defaultRheologyParams,
    mode: guessed.inferredMode,
    flowInputType: guessed.inferredFlowInputType,
    stressUnit: guessed.inferredStressUnit,
    viscosityUnit: guessed.inferredViscosityUnit,
    oscillatorySubtype: guessed.inferredOscSubtype,
    freqUnit: guessed.inferredFreqUnit,
    ampUnit: guessed.inferredAmpUnit,
    modulusUnit: guessed.inferredModulusUnit,
    ...paramsOverride,
  });

  const cleanName = customName?.trim() || fileName.replace(/\.[^.]+$/, '');
  const evaluated = evaluateSpecimen(
    parsedTable,
    clamped.xColIndex,
    clamped.yColIndex,
    clamped.y2ColIndex,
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
    y2ColIndex: clamped.y2ColIndex,
    params,
    result: evaluated.result,
    computeError: evaluated.computeError,
  };
}

function buildPresetRawTsv(preset: RheologySamplePreset): string {
  if (preset.y2Header && preset.y2Values) {
    const lines = [`${preset.xHeader}\t${preset.yHeader}\t${preset.y2Header}`];
    for (let i = 0; i < preset.xValues.length; i += 1) {
      lines.push(`${preset.xValues[i]}\t${preset.yValues[i]}\t${preset.y2Values[i]}`);
    }
    return lines.join('\n');
  }
  const lines = [`${preset.xHeader}\t${preset.yHeader}`];
  for (let i = 0; i < preset.xValues.length; i += 1) {
    lines.push(`${preset.xValues[i]}\t${preset.yValues[i]}`);
  }
  return lines.join('\n');
}

/**
 * Gerencia o estado multi-amostra da bancada de Reologia.
 */
export function useRheologyWorkspace() {
  const idCounterRef = useRef(1);
  const nextId = useCallback(() => {
    const id = `rheology-${idCounterRef.current}`;
    idCounterRef.current += 1;
    return id;
  }, []);

  const [specimens, setSpecimens] = useState<RheologySpecimenSession[]>([]);
  const [activeSpecimenId, setActiveSpecimenId] = useState<string | null>(null);

  const activeSpecimen = useMemo(
    () => specimens.find((s) => s.id === activeSpecimenId) ?? specimens[0] ?? null,
    [specimens, activeSpecimenId],
  );

  const addFiles = useCallback(
    async (files: readonly File[]): Promise<RheologySpecimenSession[]> => {
      if (files.length === 0) return [];
      const readResults = await Promise.all(files.map((f) => readScientificFile(f)));

      let created: RheologySpecimenSession[] = [];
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
    (preset: RheologySamplePreset): RheologySpecimenSession => {
      const created = buildSessionFromRaw({
        id: nextId(),
        fileName: `${preset.id}.txt`,
        rawBuffer: buildPresetRawTsv(preset),
        color: getSeriesColor(0),
        customName: preset.name,
        xColOverride: 0,
        yColOverride: 1,
        y2ColOverride: preset.y2Values ? 2 : 1,
        paramsOverride: preset.recommendedParams,
      });
      setSpecimens([created]);
      setActiveSpecimenId(created.id);
      return created;
    },
    [nextId],
  );

  const loadDemoDefault = useCallback(
    () => loadSamplePreset(RHEOLOGY_SAMPLE_PRESETS[0]),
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
            s.y2ColIndex,
            parsedTable,
          );
          const evaluated = evaluateSpecimen(
            parsedTable,
            clamped.xColIndex,
            clamped.yColIndex,
            clamped.y2ColIndex,
            s.params,
            s.name,
          );
          return {
            ...s,
            parseOptions: overrides,
            parsedTable,
            xColIndex: clamped.xColIndex,
            yColIndex: clamped.yColIndex,
            y2ColIndex: clamped.y2ColIndex,
            result: evaluated.result,
            computeError: evaluated.computeError,
          };
        }),
      );
    },
    [],
  );

  const updateSpecimenColumns = useCallback(
    (id: string, nextX: number, nextY: number, nextY2?: number) => {
      setSpecimens((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const clamped = clampColumnIndices(
            nextX,
            nextY,
            nextY2 ?? s.y2ColIndex,
            s.parsedTable,
          );
          const evaluated = evaluateSpecimen(
            s.parsedTable,
            clamped.xColIndex,
            clamped.yColIndex,
            clamped.y2ColIndex,
            s.params,
            s.name,
          );
          return {
            ...s,
            xColIndex: clamped.xColIndex,
            yColIndex: clamped.yColIndex,
            y2ColIndex: clamped.y2ColIndex,
            result: evaluated.result,
            computeError: evaluated.computeError,
          };
        }),
      );
    },
    [],
  );

  const updateSpecimenParams = useCallback(
    (id: string, nextParams: ResolvedRheologyParams) => {
      setSpecimens((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const cloned = cloneParams(nextParams);
          const evaluated = evaluateSpecimen(
            s.parsedTable,
            s.xColIndex,
            s.yColIndex,
            s.y2ColIndex,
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
          s.y2ColIndex,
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
