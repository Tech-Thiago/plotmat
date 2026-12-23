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
  computeTribology,
  defaultTribologyParams,
  resolveTribologyParams,
  TRIBOLOGY_SAMPLE_PRESETS,
  type ResolvedTribologyParams,
  type TribologyMode,
  type TribologyParams,
  type TribologyResult,
  type TribologySamplePreset,
} from '../modules/tribology/index.ts';

export type TribologyDelimiterOverride = 'auto' | DetectedDelimiter;
export type TribologyDecimalOverride = 'auto' | DecimalSeparator;

function splitCsvLine(line: string, delimiter: DetectedDelimiter): string[] {
  if (delimiter === 'whitespace') {
    return line.trim().split(/\s+/);
  }
  return line.split(delimiter);
}

function isNumericToken(
  raw: string,
  delimiter: DetectedDelimiter,
  decimalOverride: TribologyDecimalOverride,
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
    // Modo auto com delimitador != vírgula: aceita ponto ou vírgula decimal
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
  override: TribologyDelimiterOverride,
): DetectedDelimiter {
  if (override !== 'auto') return override;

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
 * Pré-filtra linhas intermediárias corrompidas em CSVs de Tribologia:
 * preserva o cabeçalho real no topo (antes da primeira linha com ≥ 2 números válidos)
 * e descarta linhas sujas no meio dos dados para evitar que o parser confunda lixo
 * intermediário com cabeçalho e descarte os dados válidos anteriores.
 */
export function sanitizeTribologyCsvText(
  rawText: string,
  delimiterOverride: TribologyDelimiterOverride = 'auto',
  decimalOverride: TribologyDecimalOverride = 'auto',
): { cleanedText: string; droppedDirtyLines: number } {
  const lines = rawText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const delimiter = inferQuickDelimiter(lines, delimiterOverride);

  const countNumeric = (line: string): number => {
    const cells = splitCsvLine(line, delimiter);
    let n = 0;
    for (let i = 0; i < cells.length; i += 1) {
      if (isNumericToken(cells[i], delimiter, decimalOverride)) {
        n += 1;
      }
    }
    return n;
  };

  let firstDataIdx = -1;
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) {
      continue;
    }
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
    if (!trimmed) continue;
    if (trimmed.startsWith('#') || trimmed.startsWith('//')) {
      continue;
    }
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

export interface TribologySampleSession {
  id: string;
  fileName: string;
  name: string;
  color: string;
  visible: boolean;
  /** Texto bruto original do arquivo (permite re-parse com delimitador/decimal manuais). */
  rawText: string | null;
  /** Tabela numérica parseada (para arquivos tabulares CSV/TXT). */
  parsedTable: ParsedTable | null;
  /** Vetores diretos usados por presets. */
  presetX: number[] | null;
  presetY: number[] | null;
  xColIndex: number;
  yColIndex: number;
  delimiterOverride: TribologyDelimiterOverride;
  decimalOverride: TribologyDecimalOverride;
  params: ResolvedTribologyParams;
  result: TribologyResult | null;
  computeError: string | null;
  parseWarnings: AnalysisWarning[];
}

/**
 * Infere automaticamente o modo de Tribologia & Usinagem a partir dos cabeçalhos
 * das colunas e metadados do arquivo importado.
 */
export function inferTribologyModeFromTable(
  table: ParsedTable,
  fileName: string,
): { mode: TribologyMode; paramsPatch: Partial<TribologyParams> } {
  const joinedHeaders = table.columns
    .map((c) => `${c.name} ${c.unit ?? ''}`)
    .join(' ')
    .toLowerCase();
  const context = `${joinedHeaders} ${fileName.toLowerCase()}`;

  // 1. Desgaste de flanco V_B (ISO 3685)
  if (/\bvb\b|v_b|flanco|flank/.test(context)) {
    return { mode: 'flank_wear', paramsPatch: { mode: 'flank_wear' } };
  }

  // 2. Vida de ferramenta — Equação de Taylor (ISO 3685)
  const hasSpeed = /velocidade|speed|\bvc\b|v_c|m\/min/.test(context);
  const hasLife = /\bvida\b|\blife\b|tool\s*life/.test(context);
  if ((hasSpeed && hasLife) || /\btaylor\b/.test(context) || /\bvc\b|v_c/.test(joinedHeaders)) {
    const col0 = `${table.columns[0]?.name ?? ''} ${table.columns[0]?.unit ?? ''}`.toLowerCase();
    const xColumnType =
      /\bvida\b|\blife\b|\bt\b|\(min\)/.test(col0) && !/vc|v_c|velocidade|speed|m\/min/.test(col0)
        ? 'life_min'
        : 'speed_m_min';
    return {
      mode: 'taylor_life',
      paramsPatch: { mode: 'taylor_life', xColumnType },
    };
  }

  // 3. Atrito & Desgaste (ASTM G99)
  const col0 = `${table.columns[0]?.name ?? ''} ${table.columns[0]?.unit ?? ''}`.toLowerCase();
  const col1 = `${table.columns[1]?.name ?? ''} ${table.columns[1]?.unit ?? ''}`.toLowerCase();
  const xAxisType =
    /tempo|time|\(s\)|\[s\]/.test(col0) && !/dist/.test(col0)
      ? 'time_s'
      : 'distance_m';
  const yInputType =
    /for[cç]a|force|\bft\b|f_t|\(n\)|\[n\]/.test(col1) && !/cof|atrito|friction|\bmu\b|μ/.test(col1)
      ? 'friction_force_N'
      : 'cof';

  return {
    mode: 'friction_wear',
    paramsPatch: {
      mode: 'friction_wear',
      xAxisType,
      yInputType,
    },
  };
}

function evaluateTribologySession(
  parsedTable: ParsedTable | null,
  presetX: readonly number[] | null,
  presetY: readonly number[] | null,
  xColIndex: number,
  yColIndex: number,
  params: ResolvedTribologyParams,
  sampleName: string,
): { result: TribologyResult | null; computeError: string | null } {
  try {
    let xValues: readonly number[] = [];
    let yValues: readonly number[] = [];

    if (parsedTable && parsedTable.columns.length >= 2) {
      const safeX =
        xColIndex >= 0 && xColIndex < parsedTable.columns.length ? xColIndex : 0;
      const safeY =
        yColIndex >= 0 && yColIndex < parsedTable.columns.length
          ? yColIndex
          : Math.min(1, parsedTable.columns.length - 1);
      xValues = parsedTable.columns[safeX].values;
      yValues = parsedTable.columns[safeY].values;
    } else if (presetX && presetY) {
      xValues = presetX;
      yValues = presetY;
    } else {
      return {
        result: null,
        computeError: 'Nenhuma coluna numérica válida encontrada para cálculo.',
      };
    }

    const result = computeTribology(
      { x: xValues, y: yValues, sampleName },
      params,
    );
    return { result, computeError: null };
  } catch (err) {
    return {
      result: null,
      computeError:
        err instanceof Error
          ? err.message
          : 'Erro inesperado durante o cálculo de Tribologia & Usinagem.',
    };
  }
}

function cleanFileTitle(fileName: string): string {
  return fileName.replace(/\.[^.]+$/, '') || fileName;
}

/**
 * Gerencia o estado multi-amostra da bancada de Tribologia & Usinagem (ASTM G99 & ISO 3685).
 */
export function useTribologyWorkspace() {
  const idCounterRef = useRef(1);
  const nextId = useCallback(() => {
    const id = `tribology-${idCounterRef.current}`;
    idCounterRef.current += 1;
    return id;
  }, []);

  const [samples, setSamples] = useState<TribologySampleSession[]>([]);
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
      extraWarnings: readonly AnalysisWarning[] = [],
    ): TribologySampleSession => {
      const { cleanedText, droppedDirtyLines } = sanitizeTribologyCsvText(
        rawText,
        'auto',
        'auto',
      );
      const table = parseTabularData(cleanedText, { fileName });
      const mergedWarnings: AnalysisWarning[] = [...extraWarnings, ...table.warnings];
      if (droppedDirtyLines > 0) {
        mergedWarnings.push({
          level: 'warning',
          code: 'DIRTY_ROWS_SANITIZED',
          message: `${droppedDirtyLines} linha(s) intermediária(s) corrompida(s) ou não numérica(s) foram descartadas automaticamente preservando o cabeçalho original.`,
        });
      }
      const name = cleanFileTitle(fileName);

      if (table.columns.length < 2 || table.rowCount < 2) {
        return {
          id: nextId(),
          fileName,
          name,
          color: getSeriesColor(colorIndex),
          visible: true,
          rawText,
          parsedTable: table,
          presetX: null,
          presetY: null,
          xColIndex: 0,
          yColIndex: Math.min(1, Math.max(0, table.columns.length - 1)),
          delimiterOverride: 'auto',
          decimalOverride: 'auto',
          params: resolveTribologyParams({
            ...defaultTribologyParams,
            wearCalcMethod: 'none',
          }),
          result: null,
          computeError:
            table.warnings[0]?.message ??
            `O arquivo "${fileName}" não contém ao menos 2 colunas numéricas válidas.`,
          parseWarnings: mergedWarnings,
        };
      }

      const inferred = inferTribologyModeFromTable(table, fileName);
      const params = resolveTribologyParams({
        wearCalcMethod: 'none',
        ...inferred.paramsPatch,
      });
      const evaluated = evaluateTribologySession(
        table,
        null,
        null,
        0,
        1,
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
        presetX: null,
        presetY: null,
        xColIndex: 0,
        yColIndex: 1,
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
    async (files: readonly File[]): Promise<TribologySampleSession[]> => {
      if (files.length === 0) return [];
      const readResults = await Promise.all(
        files.map((f) => readScientificFile(f)),
      );

      let created: TribologySampleSession[] = [];
      setSamples((prev) => {
        const batch = readResults.map((res, idx) =>
          buildSessionFromFileText(
            res.text,
            res.fileName,
            prev.length + idx,
            res.warnings,
          ),
        );
        created = batch;
        return [...prev, ...batch];
      });

      setActiveSampleId((prevActive) => prevActive ?? created[0]?.id ?? null);
      return created;
    },
    [buildSessionFromFileText],
  );

  const loadSamplePreset = useCallback(
    (preset: TribologySamplePreset): TribologySampleSession[] => {
      const params = resolveTribologyParams(preset.params);
      const name = preset.input.sampleName ?? preset.name;
      const presetX = [...preset.input.x];
      const presetY = [...preset.input.y];
      const evaluated = evaluateTribologySession(
        null,
        presetX,
        presetY,
        0,
        1,
        params,
        name,
      );

      const session: TribologySampleSession = {
        id: nextId(),
        fileName: `${preset.id}.csv`,
        name,
        color: getSeriesColor(0),
        visible: true,
        rawText: null,
        parsedTable: null,
        presetX,
        presetY,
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
    () => loadSamplePreset(TRIBOLOGY_SAMPLE_PRESETS[0]),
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
    (id: string, nextParams: ResolvedTribologyParams) => {
      setSamples((prev) =>
        prev.map((s) => {
          if (s.id !== id) return s;
          const resolved = resolveTribologyParams(nextParams);
          const evaluated = evaluateTribologySession(
            s.parsedTable,
            s.presetX,
            s.presetY,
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
          const evaluated = evaluateTribologySession(
            s.parsedTable,
            s.presetX,
            s.presetY,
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
      delimiterOverride: TribologyDelimiterOverride,
      decimalOverride: TribologyDecimalOverride,
    ) => {
      setSamples((prev) =>
        prev.map((s) => {
          if (s.id !== id || !s.rawText) return s;
          const { cleanedText, droppedDirtyLines } = sanitizeTribologyCsvText(
            s.rawText,
            delimiterOverride,
            decimalOverride,
          );
          const table = parseTabularData(cleanedText, {
            fileName: s.fileName,
            delimiter: delimiterOverride === 'auto' ? undefined : delimiterOverride,
            decimalSeparator:
              decimalOverride === 'auto' ? undefined : decimalOverride,
          });
          const warnings: AnalysisWarning[] = [...table.warnings];
          if (droppedDirtyLines > 0) {
            warnings.push({
              level: 'warning',
              code: 'DIRTY_ROWS_SANITIZED',
              message: `${droppedDirtyLines} linha(s) intermediária(s) corrompida(s) ou não numérica(s) foram descartadas automaticamente preservando o cabeçalho original.`,
            });
          }
          const safeX =
            s.xColIndex < table.columns.length ? s.xColIndex : 0;
          const safeY =
            s.yColIndex < table.columns.length
              ? s.yColIndex
              : Math.min(1, Math.max(0, table.columns.length - 1));
          const evaluated = evaluateTribologySession(
            table,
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
