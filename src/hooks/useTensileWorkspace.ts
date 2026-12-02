import { useCallback, useMemo, useRef, useState } from 'react';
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
import type {
  CrossSectionGeometry,
  ForceUnit,
  LengthUnit,
  StrainUnit,
  StressUnit,
} from '../core/units/index.ts';
import {
  defaultTensileParams,
  tensileModule,
  type TensileInput,
  type TensileParams,
  type TensileResult,
} from '../modules/tensile/index.ts';
import { getNextSeriesColor, getSeriesColor } from '../components/plot/palette.ts';
import {
  guessTensileMapping,
  type ParserOverrideState,
  type SampleDatasetPreset,
  type TensileMappingState,
} from '../components/upload/index.ts';

export interface SpecimenSession {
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
  mapping: TensileMappingState;
  params: TensileParams;
  result: TensileResult | null;
  computeError: string | null;
}

const DEFAULT_SPECIMEN_GEOMETRY: CrossSectionGeometry = {
  type: 'rectangular',
  width: 12.5,
  thickness: 3.0,
  unit: 'mm',
};

function cloneGeometry(geometry: CrossSectionGeometry): CrossSectionGeometry {
  return { ...geometry };
}

function cloneParams(params: TensileParams): TensileParams {
  return {
    ...params,
    smoothing: { ...params.smoothing },
    elasticRange: params.elasticRange ? [...params.elasticRange] : null,
    hollomonRange: params.hollomonRange ? [...params.hollomonRange] : null,
    chordRange: params.chordRange ? [...params.chordRange] : undefined,
  };
}

function clampMappingColumns(
  mapping: TensileMappingState,
  parsedTable: ParsedTable,
): TensileMappingState {
  const columnCount = parsedTable.columns.length;
  if (columnCount === 0) {
    return { ...mapping, xColIndex: 0, yColIndex: 0 };
  }
  const xColIndex = mapping.xColIndex < columnCount ? mapping.xColIndex : 0;
  const yColIndex =
    mapping.yColIndex < columnCount
      ? mapping.yColIndex
      : Math.min(1, Math.max(0, columnCount - 1));
  return { ...mapping, xColIndex, yColIndex };
}

/**
 * Executa a avaliação pura de tração para um corpo de prova já parseado e mapeado.
 */
export function evaluateSpecimen(
  parsedTable: ParsedTable,
  fileName: string,
  mapping: TensileMappingState,
  params: TensileParams,
): { result: TensileResult | null; computeError: string | null } {
  if (parsedTable.rowCount < 3 || parsedTable.columns.length === 0) {
    return {
      result: null,
      computeError:
        'São necessárias pelo menos 3 linhas numéricas válidas para executar a análise.',
    };
  }

  const effective = clampMappingColumns(mapping, parsedTable);
  const xCol = parsedTable.columns[effective.xColIndex];
  const yCol = parsedTable.columns[effective.yColIndex];
  if (!xCol || !yCol) {
    return {
      result: null,
      computeError: 'Selecione colunas válidas para os eixos X e Y.',
    };
  }

  const sampleName = effective.sampleName.trim() || fileName;

  const tensileInput: TensileInput =
    effective.inputMode === 'force-displacement'
      ? {
          inputMode: 'force-displacement',
          rawX: xCol.values,
          rawY: yCol.values,
          xUnit: effective.xUnit as LengthUnit,
          yUnit: effective.yUnit as ForceUnit,
          specimen: {
            gaugeLength: effective.gaugeLength,
            gaugeLengthUnit: effective.gaugeLengthUnit,
            geometry: cloneGeometry(effective.geometry),
          },
          sampleName,
        }
      : {
          inputMode: 'stress-strain',
          rawX: xCol.values,
          rawY: yCol.values,
          xUnit: effective.xUnit as StrainUnit,
          yUnit: effective.yUnit as StressUnit,
          sampleName,
        };

  try {
    const result = tensileModule.compute(tensileInput, params);
    return { result, computeError: null };
  } catch (err) {
    return {
      result: null,
      computeError:
        err instanceof Error
          ? err.message
          : 'Erro inesperado durante o cálculo mecânico.',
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

function buildSessionFromRaw(options: {
  id: string;
  fileName: string;
  rawBuffer: RawInput;
  color: string;
  customName?: string;
  detectedEncoding?: string;
  fileSizeBytes?: number;
  extraWarnings?: readonly AnalysisWarning[];
  mappingOverride?: Partial<TensileMappingState>;
  paramsOverride?: Partial<TensileParams>;
}): SpecimenSession {
  const {
    id,
    fileName,
    rawBuffer,
    color,
    customName,
    detectedEncoding,
    fileSizeBytes,
    extraWarnings,
    mappingOverride,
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
  const baseTable = parseTabularData(rawBuffer, buildParseOptions(fileName, parseOptions));
  const parsedTable: ParsedTable = {
    ...baseTable,
    encoding: detectedEncoding ?? baseTable.encoding,
    warnings: mergeWarnings(extraWarnings, baseTable.warnings),
  };
  const guessed = guessTensileMapping(parsedTable);
  const cleanName = customName?.trim() || fileName.replace(/\.[^.]+$/, '');

  const mapping: TensileMappingState = clampMappingColumns(
    {
      sampleName: cleanName,
      inputMode: mappingOverride?.inputMode ?? guessed.inputMode,
      xColIndex: mappingOverride?.xColIndex ?? guessed.xColIndex,
      yColIndex: mappingOverride?.yColIndex ?? guessed.yColIndex,
      xUnit: mappingOverride?.xUnit ?? guessed.xUnit,
      yUnit: mappingOverride?.yUnit ?? guessed.yUnit,
      gaugeLength: mappingOverride?.gaugeLength ?? 50,
      gaugeLengthUnit: mappingOverride?.gaugeLengthUnit ?? 'mm',
      geometry: mappingOverride?.geometry
        ? cloneGeometry(mappingOverride.geometry)
        : cloneGeometry(DEFAULT_SPECIMEN_GEOMETRY),
    },
    parsedTable,
  );

  const params = cloneParams({
    ...defaultTensileParams,
    ...paramsOverride,
    smoothing: {
      ...defaultTensileParams.smoothing,
      ...(paramsOverride?.smoothing ?? {}),
    },
  });

  const evaluated = evaluateSpecimen(parsedTable, fileName, mapping, params);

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
    mapping,
    params,
    result: evaluated.result,
    computeError: evaluated.computeError,
  };
}

/**
 * Gerencia o estado multi-amostra da bancada de Ensaio de Tração,
 * suportando sobreposição, visibilidade, seleção para estatística e ações em lote.
 */
export function useTensileWorkspace() {
  const idCounterRef = useRef(1);
  const nextId = useCallback(() => {
    const id = `specimen-${idCounterRef.current}`;
    idCounterRef.current += 1;
    return id;
  }, []);

  const [specimens, setSpecimens] = useState<SpecimenSession[]>([]);
  const [activeSpecimenId, setActiveSpecimenId] = useState<string | null>(null);

  const activeSpecimen = useMemo(
    () => specimens.find((s) => s.id === activeSpecimenId) ?? specimens[0] ?? null,
    [specimens, activeSpecimenId],
  );

  const addFiles = useCallback(
    async (files: readonly File[]): Promise<SpecimenSession[]> => {
      if (files.length === 0) return [];
      const readResults = await Promise.all(files.map((f) => readScientificFile(f)));

      let created: SpecimenSession[] = [];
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

  const loadPreset = useCallback(
    (preset: SampleDatasetPreset): SpecimenSession[] => {
      const items =
        preset.batch && preset.batch.length > 0
          ? preset.batch
          : [
              {
                fileName: preset.fileName,
                sampleName: preset.sampleName,
                rawText: preset.rawText,
              },
            ];

      const created = items.map((item, idx) =>
        buildSessionFromRaw({
          id: nextId(),
          fileName: item.fileName,
          rawBuffer: item.rawText,
          color: getSeriesColor(idx),
          customName: item.sampleName,
          mappingOverride: {
            sampleName: item.sampleName,
            inputMode: preset.inputMode,
            xColIndex: preset.xColumnHint,
            yColIndex: preset.yColumnHint,
            xUnit: preset.xUnit,
            yUnit: preset.yUnit,
            gaugeLength: preset.gaugeLength,
            gaugeLengthUnit: preset.gaugeLengthUnit,
            geometry: cloneGeometry(preset.geometry),
          },
          paramsOverride: preset.recommendedParams,
        }),
      );

      setSpecimens(created);
      setActiveSpecimenId(created[0]?.id ?? null);
      return created;
    },
    [nextId],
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

  const clearSession = clearAllSpecimens;

  const renameSpecimen = useCallback((id: string, nextName: string) => {
    const trimmed = nextName.trim();
    if (!trimmed) return;
    setSpecimens((prev) =>
      prev.map((s) => {
        if (s.id !== id) return s;
        const nextMapping: TensileMappingState = {
          ...s.mapping,
          sampleName: trimmed,
        };
        const evaluated = evaluateSpecimen(
          s.parsedTable,
          s.fileName,
          nextMapping,
          s.params,
        );
        return {
          ...s,
          name: trimmed,
          mapping: nextMapping,
          result: evaluated.result,
          computeError: evaluated.computeError,
        };
      }),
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
          const clampedMapping = clampMappingColumns(s.mapping, parsedTable);
          const evaluated = evaluateSpecimen(
            parsedTable,
            s.fileName,
            clampedMapping,
            s.params,
          );
          return {
            ...s,
            parseOptions: overrides,
            parsedTable,
            mapping: clampedMapping,
            result: evaluated.result,
            computeError: evaluated.computeError,
          };
        }),
      );
    },
    [],
  );

  const updateSpecimenMapping = useCallback(
    (id: string, nextMapping: TensileMappingState) => {
      setSpecimens((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const clampedMapping = clampMappingColumns(nextMapping, s.parsedTable);
          const nextName = clampedMapping.sampleName.trim() || s.name;
          const evaluated = evaluateSpecimen(
            s.parsedTable,
            s.fileName,
            clampedMapping,
            s.params,
          );
          return {
            ...s,
            name: nextName,
            mapping: clampedMapping,
            result: evaluated.result,
            computeError: evaluated.computeError,
          };
        }),
      );
    },
    [],
  );

  const updateSpecimenParams = useCallback(
    (id: string, nextParams: TensileParams) => {
      setSpecimens((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const cloned = cloneParams(nextParams);
          const evaluated = evaluateSpecimen(
            s.parsedTable,
            s.fileName,
            s.mapping,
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

  const applyGeometryToAll = useCallback((sourceId: string) => {
    setSpecimens((prev) => {
      const source = prev.find((s) => s.id === sourceId);
      if (!source) return prev;
      return prev.map((s) => {
        if (s.id === sourceId) return s;
        const nextMapping: TensileMappingState = clampMappingColumns(
          {
            ...s.mapping,
            inputMode: source.mapping.inputMode,
            xUnit: source.mapping.xUnit,
            yUnit: source.mapping.yUnit,
            gaugeLength: source.mapping.gaugeLength,
            gaugeLengthUnit: source.mapping.gaugeLengthUnit,
            geometry: cloneGeometry(source.mapping.geometry),
          },
          s.parsedTable,
        );
        const evaluated = evaluateSpecimen(
          s.parsedTable,
          s.fileName,
          nextMapping,
          s.params,
        );
        return {
          ...s,
          mapping: nextMapping,
          result: evaluated.result,
          computeError: evaluated.computeError,
        };
      });
    });
  }, []);

  const applyTreatmentToAll = useCallback((sourceId: string) => {
    setSpecimens((prev) => {
      const source = prev.find((s) => s.id === sourceId);
      if (!source) return prev;
      return prev.map((s) => {
        if (s.id === sourceId) return s;
        const resetElasticRange =
          s.params.toeCorrection !== source.params.toeCorrection ||
          s.params.zeroInitialLoad !== source.params.zeroInitialLoad ||
          s.params.machineStiffnessKnPerMm !==
            source.params.machineStiffnessKnPerMm;
        const nextParams: TensileParams = {
          ...s.params,
          smoothing: { ...source.params.smoothing },
          toeCorrection: source.params.toeCorrection,
          yieldOffset: source.params.yieldOffset,
          trimPostFracture: source.params.trimPostFracture,
          postFractureDropPercent: source.params.postFractureDropPercent,
          modulusMode: source.params.modulusMode,
          chordRange: source.params.chordRange
            ? [...source.params.chordRange]
            : undefined,
          secantStrain: source.params.secantStrain,
          yieldMode: source.params.yieldMode,
          zeroInitialLoad: source.params.zeroInitialLoad,
          machineStiffnessKnPerMm: source.params.machineStiffnessKnPerMm,
          elasticRange: resetElasticRange ? null : s.params.elasticRange,
        };
        const evaluated = evaluateSpecimen(
          s.parsedTable,
          s.fileName,
          s.mapping,
          nextParams,
        );
        return {
          ...s,
          params: nextParams,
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
    loadPreset,
    replaceSpecimenFile,
    clearAllSpecimens,
    clearSession,
    renameSpecimen,
    cycleSpecimenColor,
    toggleSpecimenVisibility,
    toggleSpecimenIncludeInStats,
    removeSpecimen,
    updateSpecimenParseOptions,
    updateSpecimenMapping,
    updateSpecimenParams,
    applyGeometryToAll,
    applyTreatmentToAll,
  };
}
