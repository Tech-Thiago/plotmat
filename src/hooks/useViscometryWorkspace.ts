import { useCallback, useMemo, useRef, useState } from 'react';
import { getNextSeriesColor, getSeriesColor } from '../components/plot/palette.ts';
import {
  parseTabularData,
  readScientificFile,
} from '../core/parser/index.ts';
import type { AnalysisWarning, ParsedTable } from '../core/types/index.ts';
import {
  assayGroupToViscometryInput,
  computeViscometry,
  defaultViscometryParams,
  resolveViscometryParams,
  splitViscometryAppCsv,
  VISCOMETRY_SAMPLE_PRESETS,
  type ResolvedViscometryParams,
  type ViscometryAssayGroup,
  type ViscometryCsvFormat,
  type ViscometryParams,
  type ViscometryParsedRow,
  type ViscometryResult,
  type ViscometrySamplePreset,
} from '../modules/viscometry/index.ts';

export interface ViscometrySampleSession {
  id: string;
  fileName: string;
  name: string;
  color: string;
  visible: boolean;
  format: ViscometryCsvFormat;
  /** Linhas estruturadas do formato nativo do app (ou preset). */
  rows: ViscometryParsedRow[];
  /** Tabela genérica para CSVs simples de 2–4 colunas (permite remapear eixos). */
  parsedTable: ParsedTable | null;
  xColIndex: number;
  yColIndex: number;
  hasPinnedColumn: boolean;
  pinnedCount: number;
  totalRows: number;
  params: ResolvedViscometryParams;
  result: ViscometryResult | null;
  computeError: string | null;
  parseWarnings: AnalysisWarning[];
}

function evaluateViscometrySession(
  format: ViscometryCsvFormat,
  rows: readonly ViscometryParsedRow[],
  parsedTable: ParsedTable | null,
  xColIndex: number,
  yColIndex: number,
  params: ResolvedViscometryParams,
  sampleName: string,
): { result: ViscometryResult | null; computeError: string | null } {
  try {
    if (format === 'simple_tabular' && parsedTable && parsedTable.columns.length >= 2) {
      const safeX =
        xColIndex >= 0 && xColIndex < parsedTable.columns.length ? xColIndex : 0;
      const safeY =
        yColIndex >= 0 && yColIndex < parsedTable.columns.length
          ? yColIndex
          : Math.min(1, parsedTable.columns.length - 1);
      const xCol = parsedTable.columns[safeX];
      const yCol = parsedTable.columns[safeY];
      const result = computeViscometry(
        {
          rawTemp: xCol.values,
          rawValue: yCol.values,
          sampleName,
        },
        params,
      );
      return { result, computeError: null };
    }

    const result = computeViscometry(
      {
        rows,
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
          : 'Erro inesperado durante o cálculo de Viscosimetria.',
    };
  }
}

function buildSessionFromGroup(options: {
  id: string;
  fileName: string;
  group: ViscometryAssayGroup;
  format: ViscometryCsvFormat;
  color: string;
  rawText?: string;
  parseWarnings?: readonly AnalysisWarning[];
  paramsOverride?: Partial<ViscometryParams>;
}): ViscometrySampleSession {
  const {
    id,
    fileName,
    group,
    format,
    color,
    rawText,
    parseWarnings = [],
    paramsOverride,
  } = options;

  let parsedTable: ParsedTable | null = null;
  let xColIndex = 0;
  let yColIndex = 1;

  if (format === 'simple_tabular' && rawText) {
    const tbl = parseTabularData(rawText, { fileName });
    if (tbl.columns.length >= 2 && tbl.rowCount > 0) {
      parsedTable = tbl;
      const tempIdx = tbl.columns.findIndex(
        (c) =>
          !/tempo/i.test(c.name) &&
          /(?:temperatura|\btemp\b|°\s*c|\(\s*c\s*\)|\(\s*k\s*\))/i.test(
            `${c.name} ${c.unit ?? ''}`,
          ),
      );
      xColIndex = tempIdx >= 0 ? tempIdx : 0;
      const yIdx = tbl.columns.findIndex((_, idx) => idx !== xColIndex);
      yColIndex = yIdx >= 0 ? yIdx : 0;
    }
  }

  const params = resolveViscometryParams({
    ...defaultViscometryParams,
    inputType: group.recommendedInputType,
    fordCupOrifice: group.fordCupOrifice,
    defaultDensityGCm3: group.defaultDensityGCm3,
    ...paramsOverride,
  });

  const inputFromGroup = assayGroupToViscometryInput(group);
  const rows = [...(inputFromGroup.rows ?? group.rows)];
  const evaluated = evaluateViscometrySession(
    format,
    rows,
    parsedTable,
    xColIndex,
    yColIndex,
    params,
    group.label,
  );

  return {
    id,
    fileName,
    name: group.label,
    color,
    visible: true,
    format,
    rows,
    parsedTable,
    xColIndex,
    yColIndex,
    hasPinnedColumn: group.hasPinnedColumn,
    pinnedCount: group.pinnedCount,
    totalRows: group.totalRows,
    params,
    result: evaluated.result,
    computeError: evaluated.computeError,
    parseWarnings: [...parseWarnings],
  };
}

/**
 * Gerencia o estado multi-amostra da bancada de Viscosimetria (ASTM D1200 & Arrhenius),
 * com separação automática de múltiplos ensaios presentes no mesmo CSV.
 */
export function useViscometryWorkspace() {
  const idCounterRef = useRef(1);
  const nextId = useCallback(() => {
    const id = `viscometry-${idCounterRef.current}`;
    idCounterRef.current += 1;
    return id;
  }, []);

  const [samples, setSamples] = useState<ViscometrySampleSession[]>([]);
  const [activeSampleId, setActiveSampleId] = useState<string | null>(null);

  const activeSample = useMemo(
    () => samples.find((s) => s.id === activeSampleId) ?? samples[0] ?? null,
    [samples, activeSampleId],
  );

  const buildSessionsFromText = useCallback(
    (
      csvText: string,
      fileName: string,
      colorStartIndex: number,
      extraWarnings: readonly AnalysisWarning[] = [],
      paramsOverride?: Partial<ViscometryParams>,
    ): ViscometrySampleSession[] => {
      const split = splitViscometryAppCsv(csvText, fileName);
      const mergedWarnings = [...extraWarnings, ...split.warnings];

      if (split.groups.length === 0) {
        // Cria sessão com erro amigável para que o usuário veja o aviso
        return [
          {
            id: nextId(),
            fileName,
            name: fileName,
            color: getSeriesColor(colorStartIndex),
            visible: true,
            format: split.format,
            rows: [],
            parsedTable: null,
            xColIndex: 0,
            yColIndex: 1,
            hasPinnedColumn: false,
            pinnedCount: 0,
            totalRows: 0,
            params: resolveViscometryParams(paramsOverride),
            result: null,
            computeError:
              split.warnings[0]?.message ??
              `Nenhuma medição válida encontrada em "${fileName}".`,
            parseWarnings: mergedWarnings,
          },
        ];
      }

      return split.groups.map((group, idx) =>
        buildSessionFromGroup({
          id: nextId(),
          fileName,
          group,
          format: split.format,
          color: getSeriesColor(colorStartIndex + idx),
          rawText: csvText,
          parseWarnings: mergedWarnings,
          paramsOverride,
        }),
      );
    },
    [nextId],
  );

  const addFiles = useCallback(
    async (files: readonly File[]): Promise<ViscometrySampleSession[]> => {
      if (files.length === 0) return [];
      const readResults = await Promise.all(
        files.map((f) => readScientificFile(f)),
      );

      let created: ViscometrySampleSession[] = [];
      setSamples((prev) => {
        let colorCursor = prev.length;
        const batch: ViscometrySampleSession[] = [];
        for (const res of readResults) {
          const sessions = buildSessionsFromText(
            res.text,
            res.fileName,
            colorCursor,
            res.warnings,
          );
          batch.push(...sessions);
          colorCursor += sessions.length;
        }
        created = batch;
        return [...prev, ...batch];
      });

      setActiveSampleId((prevActive) => prevActive ?? created[0]?.id ?? null);
      return created;
    },
    [buildSessionsFromText],
  );

  const loadFile = useCallback(
    async (file: File): Promise<ViscometrySampleSession[]> => {
      const res = await readScientificFile(file);
      const created = buildSessionsFromText(
        res.text,
        res.fileName,
        0,
        res.warnings,
      );
      setSamples(created);
      setActiveSampleId(created[0]?.id ?? null);
      return created;
    },
    [buildSessionsFromText],
  );

  const loadSamplePreset = useCallback(
    (preset: ViscometrySamplePreset): ViscometrySampleSession[] => {
      if (preset.rawCsv) {
        const created = buildSessionsFromText(preset.rawCsv, preset.fileName, 0);
        setSamples(created);
        setActiveSampleId(created[0]?.id ?? null);
        return created;
      }

      const rows = [...(preset.rows ?? [])];
      const params = resolveViscometryParams(preset.recommendedParams);
      const hasPinnedColumn = rows.some((r) => r.pinned !== null);
      const pinnedCount = rows.filter((r) => r.pinned === true).length;
      const evaluated = evaluateViscometrySession(
        'app_viscometer',
        rows,
        null,
        0,
        1,
        params,
        preset.name,
      );

      const session: ViscometrySampleSession = {
        id: nextId(),
        fileName: preset.fileName,
        name: preset.name,
        color: getSeriesColor(0),
        visible: true,
        format: 'app_viscometer',
        rows,
        parsedTable: null,
        xColIndex: 0,
        yColIndex: 1,
        hasPinnedColumn,
        pinnedCount,
        totalRows: rows.length,
        params,
        result: evaluated.result,
        computeError: evaluated.computeError,
        parseWarnings: [],
      };

      setSamples([session]);
      setActiveSampleId(session.id);
      return [session];
    },
    [buildSessionsFromText, nextId],
  );

  const loadDemoDefault = useCallback(
    () => loadSamplePreset(VISCOMETRY_SAMPLE_PRESETS[0]),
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
    (id: string, nextParams: ResolvedViscometryParams) => {
      setSamples((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const resolved = resolveViscometryParams(nextParams);
          const evaluated = evaluateViscometrySession(
            s.format,
            s.rows,
            s.parsedTable,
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
          const evaluated = evaluateViscometrySession(
            s.format,
            s.rows,
            s.parsedTable,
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

  return {
    samples,
    activeSampleId,
    activeSample,
    setActiveSampleId,
    addFiles,
    loadFile,
    loadSamplePreset,
    loadDemoDefault,
    clearAllSamples,
    renameSample,
    cycleSampleColor,
    toggleSampleVisibility,
    removeSample,
    updateSampleParams,
    updateSampleColumns,
  };
}
