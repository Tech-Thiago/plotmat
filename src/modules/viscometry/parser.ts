import type { AnalysisWarning } from '../../core/types/index.ts';
import type {
  ConcreteFordCupOrifice,
  FordCupOrifice,
  ViscometryInput,
  ViscometryInputType,
  ViscometryParsedRow,
} from './schema.ts';

/** Formato detectado para o arquivo CSV de viscosimetria. */
export type ViscometryCsvFormat = 'app_viscometer' | 'simple_tabular';

/** Grupo (ensaio individual) separado automaticamente de um CSV de viscosimetria. */
export interface ViscometryAssayGroup {
  /** Chave determinística estável do grupo. */
  id: string;
  /** Rótulo legível pronto para exibição na interface e relatórios. */
  label: string;
  /** Identificador do lote/amostra extraído da coluna `Amostra/Lote` (ou `null`). */
  sampleLot: string | null;
  /** Data extraída de `Data/Hora` no formato `DD/MM/AAAA` (ou `null`). */
  dateStr: string | null;
  /** Orifício do Copo Ford identificado para este ensaio. */
  fordCupOrifice: FordCupOrifice;
  /** Densidade padrão sugerida (g/cm³) para o grupo. */
  defaultDensityGCm3: number;
  /** Grandeza recomendada como `inputType` para este grupo. */
  recommendedInputType: ViscometryInputType;
  /** Indica se o arquivo possuía a coluna `Fixado`. */
  hasPinnedColumn: boolean;
  /** Quantidade de linhas marcadas como `Fixado = Sim` neste grupo. */
  pinnedCount: number;
  /** Total de linhas válidas neste grupo. */
  totalRows: number;
  /** Linhas estruturadas pertencentes a este ensaio. */
  rows: ViscometryParsedRow[];
}

/** Resultado completo do parser e separador multi-ensaio de CSV de viscosimetria. */
export interface SplitViscometryCsvResult {
  /** Formato identificado do arquivo. */
  format: ViscometryCsvFormat;
  /** Nome do arquivo de origem. */
  fileName: string;
  /** Delimitador de colunas utilizado. */
  delimiter: ';' | ',' | '\t';
  /** Lista ordenada de ensaios individuais detectados no arquivo. */
  groups: ViscometryAssayGroup[];
  /** Total de linhas válidas aproveitadas em todos os grupos. */
  totalValidRows: number;
  /** Quantidade de linhas descartadas por estarem vazias ou sem dados numéricos. */
  skippedRows: number;
  /** Avisos gerados durante a leitura e separação. */
  warnings: AnalysisWarning[];
}

function normalizeHeaderToken(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

function parseLocaleNumber(raw: string | undefined): number | null {
  if (raw === undefined) return null;
  const cleaned = raw.trim().replace(/^["']|["']$/g, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '—' || cleaned.toLowerCase() === 'nan') {
    return null;
  }

  // Trata formatos com milhar e decimal (ex.: "1.234,56" ou "1,234.56" ou "5,76")
  const hasComma = cleaned.includes(',');
  const hasDot = cleaned.includes('.');
  let normalized = cleaned.replace(/\s+/g, '');

  if (hasComma && hasDot) {
    if (normalized.lastIndexOf(',') > normalized.lastIndexOf('.')) {
      // pt-BR: ponto é milhar, vírgula é decimal
      normalized = normalized.replace(/\./g, '').replace(',', '.');
    } else {
      // en-US: vírgula é milhar, ponto é decimal
      normalized = normalized.replace(/,/g, '');
    }
  } else if (hasComma) {
    normalized = normalized.replace(',', '.');
  }

  const value = Number(normalized);
  return Number.isFinite(value) ? value : null;
}

function parsePinnedFlag(raw: string | undefined): boolean | null {
  if (raw === undefined) return null;
  const norm = normalizeHeaderToken(raw);
  if (!norm) return null;
  if (
    norm === 'sim' ||
    norm === 's' ||
    norm === 'true' ||
    norm === '1' ||
    norm === 'yes' ||
    norm === 'y' ||
    norm === 'x' ||
    norm === 'fixado'
  ) {
    return true;
  }
  if (
    norm === 'nao' ||
    norm === 'n' ||
    norm === 'false' ||
    norm === '0' ||
    norm === 'no'
  ) {
    return false;
  }
  return null;
}

/**
 * Extrai o número do orifício do Copo Ford ('1' a '5') a partir de `Peça (ID)`
 * ou `Peça (Descrição)` (ex.: `"4"`, `"FORD-4"`, `"Copo Ford nº 4"`, `"Orifício 3"`).
 */
export function extractFordCupOrifice(
  partId?: string | null,
  partDescription?: string | null,
): FordCupOrifice {
  const candidates = [partId ?? '', partDescription ?? ''];
  for (const raw of candidates) {
    const trimmed = raw.trim();
    if (!trimmed) continue;

    // Caso exato "1".."5"
    if (/^[1-5]$/.test(trimmed)) {
      return trimmed as ConcreteFordCupOrifice;
    }

    // Padrões como "nº 4", "n° 4", "no. 4", "#4", "ford 4", "ford-4", "copo 4", "orificio 4"
    const match = trimmed.match(
      /(?:n[º°o.]?\s*|#\s*|ford[\s_-]*|copo[\s_-]*|orif[ií]cio[\s_-]*)([1-5])\b/i,
    );
    if (match?.[1]) {
      return match[1] as ConcreteFordCupOrifice;
    }

    // Último recurso: dígito 1..5 isolado na string
    const fallbackMatch = trimmed.match(/\b([1-5])\b/);
    if (fallbackMatch?.[1]) {
      return fallbackMatch[1] as ConcreteFordCupOrifice;
    }
  }
  return 'none';
}

/**
 * Extrai data no formato `DD/MM/AAAA` de strings como
 * `"27/11/2026 14:32:10"`, `"27/11/2026"`, `"2026-11-27 14:32:10"` ou `"2026-11-27T14:32:10"`.
 */
export function extractDateDDMMYYYY(timestamp?: string | null): string | null {
  if (!timestamp) return null;
  const trimmed = timestamp.trim();
  if (!trimmed) return null;

  const brMatch = trimmed.match(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})\b/);
  if (brMatch) {
    const dd = brMatch[1].padStart(2, '0');
    const mm = brMatch[2].padStart(2, '0');
    const yyyy = brMatch[3];
    return `${dd}/${mm}/${yyyy}`;
  }

  const isoMatch = trimmed.match(/\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b/);
  if (isoMatch) {
    const yyyy = isoMatch[1];
    const mm = isoMatch[2].padStart(2, '0');
    const dd = isoMatch[3].padStart(2, '0');
    return `${dd}/${mm}/${yyyy}`;
  }

  return null;
}

/**
 * Faz parsing de uma linha CSV respeitando aspas duplas.
 */
function splitCsvLine(line: string, delimiter: ';' | ',' | '\t'): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function detectDelimiter(headerLine: string): ';' | ',' | '\t' {
  const semiCount = (headerLine.match(/;/g) ?? []).length;
  const tabCount = (headerLine.match(/\t/g) ?? []).length;
  const commaCount = (headerLine.match(/,/g) ?? []).length;

  if (semiCount >= commaCount && semiCount >= tabCount && semiCount > 0) {
    return ';';
  }
  if (tabCount > commaCount && tabCount > 0) {
    return '\t';
  }
  return commaCount > 0 ? ',' : ';';
}

interface AppColumnMap {
  timestamp: number;
  sampleLot: number;
  partId: number;
  partDesc: number;
  standard: number;
  density: number;
  effluxTime: number;
  kinematic: number;
  dynamic: number;
  temp: number;
  note: number;
  pinned: number;
}

function matchAppViscometerColumns(headers: string[]): AppColumnMap | null {
  const norm = headers.map(normalizeHeaderToken);

  const findIdx = (pred: (h: string) => boolean): number =>
    norm.findIndex(pred);

  const timestamp = findIdx(
    (h) => h.includes('data/hora') || h === 'data' || h.includes('timestamp'),
  );
  const sampleLot = findIdx(
    (h) =>
      h.includes('amostra/lote') ||
      h.includes('amostra') ||
      h.includes('lote') ||
      h === 'sample',
  );
  const partId = findIdx(
    (h) =>
      (h.includes('peca') && h.includes('id')) ||
      h === 'id peca' ||
      h === 'orificio (id)',
  );
  const partDesc = findIdx(
    (h) =>
      (h.includes('peca') && h.includes('desc')) ||
      h.includes('copo') ||
      h.includes('orificio'),
  );
  const standard = findIdx((h) => h.includes('norma') || h.includes('standard'));
  const density = findIdx((h) => h.includes('densidade') || h.includes('density'));
  const effluxTime = findIdx(
    (h) =>
      h.includes('tempo de escoamento') ||
      h.includes('tempo escoamento') ||
      h.includes('efflux') ||
      h === 'tempo (s)' ||
      h === 't (s)',
  );
  const kinematic = findIdx(
    (h) => h.includes('cinematica') || h.includes('kinematic') || h.includes('cst'),
  );
  const dynamic = findIdx(
    (h) => h.includes('dinamica') || h.includes('dynamic') || h.includes('(cp)'),
  );
  const temp = findIdx(
    (h) =>
      !h.includes('tempo') &&
      (h.includes('temperatura') ||
        h.includes('temperature') ||
        /\btemp\b/.test(h) ||
        h === 't (c)' ||
        h === 't (°c)'),
  );
  const note = findIdx(
    (h) => h.includes('observacao') || h.includes('obs') || h.includes('nota') || h.includes('note'),
  );
  const pinned = findIdx((h) => h.includes('fixado') || h.includes('pinned'));

  // Considera formato do app quando tem pelo menos 4 colunas características do app
  // (ou cabeçalho de metadados do app como Peça / Amostra/Lote / Fixado / Norma).
  const appSignatureHits = [
    timestamp >= 0,
    sampleLot >= 0,
    partId >= 0 || partDesc >= 0,
    standard >= 0,
    pinned >= 0,
    effluxTime >= 0 && (kinematic >= 0 || dynamic >= 0),
  ].filter(Boolean).length;

  const hasCoreMeasure =
    temp >= 0 && (effluxTime >= 0 || kinematic >= 0 || dynamic >= 0);

  if (!hasCoreMeasure || appSignatureHits < 2) {
    return null;
  }

  return {
    timestamp,
    sampleLot,
    partId,
    partDesc,
    standard,
    density,
    effluxTime,
    kinematic,
    dynamic,
    temp,
    note,
    pinned,
  };
}

function resolveGroupRecommendedInputType(
  rows: readonly ViscometryParsedRow[],
  orifice: FordCupOrifice,
): ViscometryInputType {
  const hasDynamic = rows.some((r) => r.dynamicCp !== null && r.dynamicCp > 0);
  const hasKinematic = rows.some(
    (r) => r.kinematicCst !== null && r.kinematicCst > 0,
  );
  const hasEfflux = rows.some((r) => r.effluxTimeS !== null && r.effluxTimeS > 0);

  if (hasDynamic) return 'dynamic_cP';
  if (hasKinematic) return 'kinematic_cSt';
  if (hasEfflux && orifice !== 'none') return 'efflux_time_s';
  if (hasEfflux) return 'efflux_time_s';
  return 'dynamic_cP';
}

function computeDefaultDensity(rows: readonly ViscometryParsedRow[]): number {
  const densities = rows
    .map((r) => r.densityGCm3)
    .filter((d): d is number => d !== null && Number.isFinite(d) && d > 0);
  if (densities.length === 0) return 1.0;
  const mean = densities.reduce((acc, v) => acc + v, 0) / densities.length;
  return Number(mean.toFixed(4));
}

function formatOrificeSuffix(orifice: FordCupOrifice): string {
  return orifice !== 'none' ? ` (Copo nº ${orifice})` : '';
}

function parseSimpleTabularCsv(
  lines: string[],
  headerLineIndex: number,
  delimiter: ';' | ',' | '\t',
  fileName: string,
  warnings: AnalysisWarning[],
): SplitViscometryCsvResult {
  const firstRowCells = splitCsvLine(lines[headerLineIndex], delimiter);
  const looksLikeHeader = firstRowCells.some(
    (c) => parseLocaleNumber(c) === null && c.trim().length > 0,
  );

  let tempIdx = 0;
  let valueIdx = 1;
  let effluxIdx = -1;
  let kinematicIdx = -1;
  let dynamicIdx = -1;
  let densityIdx = -1;
  let detectedType: ViscometryInputType = 'dynamic_cP';
  let dataStart = headerLineIndex;

  if (looksLikeHeader) {
    dataStart = headerLineIndex + 1;
    const norm = firstRowCells.map(normalizeHeaderToken);

    const foundTemp = norm.findIndex(
      (h) =>
        !h.includes('tempo') &&
        (h.includes('temperatura') ||
          h.includes('temperature') ||
          /\btemp\b/.test(h) ||
          h === 't' ||
          h.includes('°c') ||
          h.includes('(c)') ||
          h.includes('(k)')),
    );
    if (foundTemp >= 0) tempIdx = foundTemp;

    effluxIdx = norm.findIndex(
      (h) => h.includes('tempo') || h.includes('escoamento') || h.includes('efflux') || h === 't (s)',
    );
    kinematicIdx = norm.findIndex(
      (h) => h.includes('cinemat') || h.includes('kinemat') || h.includes('cst'),
    );
    dynamicIdx = norm.findIndex(
      (h) =>
        h.includes('dinam') ||
        h.includes('dynam') ||
        h.includes('visc') ||
        h.includes('eta') ||
        h.includes('cp') ||
        h.includes('pa.s') ||
        h.includes('pa*s') ||
        h.includes('pa·s'),
    );
    densityIdx = norm.findIndex(
      (h) => h.includes('dens') || h.includes('rho') || h.includes('g/cm'),
    );

    if (dynamicIdx >= 0) {
      valueIdx = dynamicIdx;
      const h = norm[dynamicIdx];
      detectedType =
        (h.includes('pa.s') || h.includes('pa*s') || h.includes('pa·s') || h.includes('pas')) &&
        !h.includes('mpa')
          ? 'dynamic_Pas'
          : 'dynamic_cP';
    } else if (kinematicIdx >= 0) {
      valueIdx = kinematicIdx;
      detectedType = 'kinematic_cSt';
    } else if (effluxIdx >= 0) {
      valueIdx = effluxIdx;
      detectedType = 'efflux_time_s';
    } else {
      valueIdx = tempIdx === 0 ? 1 : 0;
    }
  }

  const rows: ViscometryParsedRow[] = [];
  let skippedRows = 0;

  for (let i = dataStart; i < lines.length; i += 1) {
    const rawLine = lines[i].trim();
    if (!rawLine || rawLine.startsWith('#')) continue;
    const cells = splitCsvLine(rawLine, delimiter);

    const tempVal = parseLocaleNumber(cells[tempIdx]);
    const mainVal = parseLocaleNumber(cells[valueIdx]);
    if (tempVal === null || mainVal === null) {
      skippedRows += 1;
      continue;
    }

    const effluxVal =
      effluxIdx >= 0
        ? parseLocaleNumber(cells[effluxIdx])
        : detectedType === 'efflux_time_s'
          ? mainVal
          : null;
    const kinVal =
      kinematicIdx >= 0
        ? parseLocaleNumber(cells[kinematicIdx])
        : detectedType === 'kinematic_cSt'
          ? mainVal
          : null;
    const dynVal =
      dynamicIdx >= 0
        ? detectedType === 'dynamic_Pas'
          ? mainVal * 1000
          : mainVal
        : detectedType === 'dynamic_cP'
          ? mainVal
          : null;
    const densVal = densityIdx >= 0 ? parseLocaleNumber(cells[densityIdx]) : null;

    rows.push({
      tempC: tempVal,
      effluxTimeS: effluxVal,
      kinematicCst: kinVal,
      dynamicCp: dynVal,
      densityGCm3: densVal,
      pinned: null,
      timestamp: null,
      note: null,
      lineNumber: i + 1,
    });
  }

  if (rows.length === 0) {
    warnings.push({
      level: 'error',
      code: 'VISCOMETRY_CSV_NO_VALID_ROWS',
      message: `Nenhuma linha numérica válida encontrada no arquivo "${fileName}".`,
    });
  }

  const group: ViscometryAssayGroup = {
    id: 'tabular::default',
    label: fileName,
    sampleLot: null,
    dateStr: null,
    fordCupOrifice: '4',
    defaultDensityGCm3: computeDefaultDensity(rows),
    recommendedInputType: detectedType,
    hasPinnedColumn: false,
    pinnedCount: 0,
    totalRows: rows.length,
    rows,
  };

  return {
    format: 'simple_tabular',
    fileName,
    delimiter,
    groups: rows.length > 0 ? [group] : [],
    totalValidRows: rows.length,
    skippedRows,
    warnings,
  };
}

/**
 * Faz o parsing e a separação determinística de múltiplos ensaios presentes
 * no mesmo CSV exportado pelo aplicativo de viscosímetro (12 colunas) ou em
 * CSVs tabulares simples (2–4 colunas).
 *
 * Regras de agrupamento (formato do app):
 * - Chave primária: `Amostra/Lote` (`trim()`).
 * - Subchave obrigatória: orifício (`Peça (ID)` ou extraído de `Peça (Descrição)`),
 *   impedindo a mistura de orifícios diferentes no mesmo ensaio.
 * - Fallback quando `Amostra/Lote` está vazia: `orifício` + data (`DD/MM/AAAA` de `Data/Hora`).
 */
export function splitViscometryAppCsv(
  csvText: string,
  fileName: string,
): SplitViscometryCsvResult {
  const warnings: AnalysisWarning[] = [];
  const cleanText = csvText.replace(/^\uFEFF/, '');
  const rawLines = cleanText.split(/\r?\n/);

  // Localiza primeira linha não vazia e não comentada (`#`)
  let headerLineIndex = -1;
  for (let i = 0; i < rawLines.length; i += 1) {
    const trimmed = rawLines[i].trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    headerLineIndex = i;
    break;
  }

  if (headerLineIndex < 0) {
    warnings.push({
      level: 'error',
      code: 'VISCOMETRY_CSV_EMPTY',
      message: `O arquivo "${fileName}" está vazio ou contém apenas comentários.`,
    });
    return {
      format: 'simple_tabular',
      fileName,
      delimiter: ';',
      groups: [],
      totalValidRows: 0,
      skippedRows: 0,
      warnings,
    };
  }

  const headerLine = rawLines[headerLineIndex];
  const delimiter = detectDelimiter(headerLine);
  const headers = splitCsvLine(headerLine, delimiter);
  const appCols = matchAppViscometerColumns(headers);

  if (!appCols) {
    return parseSimpleTabularCsv(
      rawLines,
      headerLineIndex,
      delimiter,
      fileName,
      warnings,
    );
  }

  interface GroupAccumulator {
    key: string;
    sampleLot: string | null;
    dateStr: string | null;
    orifice: FordCupOrifice;
    rows: ViscometryParsedRow[];
  }

  const groupMap = new Map<string, GroupAccumulator>();
  const groupOrder: string[] = [];
  let totalValidRows = 0;
  let skippedRows = 0;
  const hasPinnedColumn = appCols.pinned >= 0;

  for (let i = headerLineIndex + 1; i < rawLines.length; i += 1) {
    const rawLine = rawLines[i].trim();
    if (!rawLine || rawLine.startsWith('#')) continue;

    const cells = splitCsvLine(rawLine, delimiter);
    const tempC = parseLocaleNumber(cells[appCols.temp]);
    const effluxTimeS =
      appCols.effluxTime >= 0 ? parseLocaleNumber(cells[appCols.effluxTime]) : null;
    const kinematicCst =
      appCols.kinematic >= 0 ? parseLocaleNumber(cells[appCols.kinematic]) : null;
    const dynamicCp =
      appCols.dynamic >= 0 ? parseLocaleNumber(cells[appCols.dynamic]) : null;

    if (
      tempC === null ||
      (effluxTimeS === null && kinematicCst === null && dynamicCp === null)
    ) {
      skippedRows += 1;
      continue;
    }

    const densityGCm3 =
      appCols.density >= 0 ? parseLocaleNumber(cells[appCols.density]) : null;
    const timestampRaw =
      appCols.timestamp >= 0 ? (cells[appCols.timestamp]?.trim() || null) : null;
    const sampleLotRaw =
      appCols.sampleLot >= 0 ? (cells[appCols.sampleLot]?.trim() || null) : null;
    const partIdRaw =
      appCols.partId >= 0 ? (cells[appCols.partId]?.trim() || null) : null;
    const partDescRaw =
      appCols.partDesc >= 0 ? (cells[appCols.partDesc]?.trim() || null) : null;
    const noteRaw =
      appCols.note >= 0 ? (cells[appCols.note]?.trim() || null) : null;
    const pinnedVal =
      appCols.pinned >= 0 ? parsePinnedFlag(cells[appCols.pinned]) : null;

    const orifice = extractFordCupOrifice(partIdRaw, partDescRaw);
    const dateStr = extractDateDDMMYYYY(timestampRaw);

    const groupKey = sampleLotRaw
      ? `lot:${sampleLotRaw.toLowerCase()}::cup:${orifice}`
      : `date:${dateStr ?? 'sem-data'}::cup:${orifice}`;

    let acc = groupMap.get(groupKey);
    if (!acc) {
      acc = {
        key: groupKey,
        sampleLot: sampleLotRaw,
        dateStr,
        orifice,
        rows: [],
      };
      groupMap.set(groupKey, acc);
      groupOrder.push(groupKey);
    }

    acc.rows.push({
      tempC,
      effluxTimeS,
      kinematicCst,
      dynamicCp,
      densityGCm3,
      pinned: pinnedVal,
      timestamp: timestampRaw,
      note: noteRaw,
      lineNumber: i + 1,
    });
    totalValidRows += 1;
  }

  if (totalValidRows === 0) {
    warnings.push({
      level: 'error',
      code: 'VISCOMETRY_CSV_NO_VALID_ROWS',
      message: `Nenhuma medição válida encontrada no arquivo "${fileName}".`,
    });
  }

  const totalGroups = groupOrder.length;
  const groups: ViscometryAssayGroup[] = groupOrder.map((key) => {
    const acc = groupMap.get(key)!;
    const suffix = formatOrificeSuffix(acc.orifice);

    let label: string;
    if (acc.sampleLot) {
      label = `${acc.sampleLot}${suffix}`;
    } else if (totalGroups === 1) {
      label = fileName;
    } else {
      const dateLabel = acc.dateStr ?? 'Sem data';
      label = `${fileName} — ${dateLabel}${suffix}`;
    }

    const pinnedCount = acc.rows.filter((r) => r.pinned === true).length;

    return {
      id: acc.key,
      label,
      sampleLot: acc.sampleLot,
      dateStr: acc.dateStr,
      fordCupOrifice: acc.orifice,
      defaultDensityGCm3: computeDefaultDensity(acc.rows),
      recommendedInputType: resolveGroupRecommendedInputType(
        acc.rows,
        acc.orifice,
      ),
      hasPinnedColumn,
      pinnedCount,
      totalRows: acc.rows.length,
      rows: acc.rows,
    };
  });

  if (groups.length > 1) {
    warnings.push({
      level: 'info',
      code: 'VISCOMETRY_MULTI_ASSAY_SPLIT',
      message: `O arquivo "${fileName}" foi separado automaticamente em ${groups.length} ensaios distintos (por Amostra/Lote, orifício e data).`,
    });
  }

  return {
    format: 'app_viscometer',
    fileName,
    delimiter,
    groups,
    totalValidRows,
    skippedRows,
    warnings,
  };
}

/**
 * Converte um grupo retornado por `splitViscometryAppCsv` diretamente em `ViscometryInput`.
 */
export function assayGroupToViscometryInput(
  group: ViscometryAssayGroup,
): ViscometryInput {
  return {
    rows: group.rows,
    sampleName: group.label,
  };
}
