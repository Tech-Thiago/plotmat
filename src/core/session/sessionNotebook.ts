import type { TensileResult } from '../../modules/tensile/index.ts';
import type { UvVisComputeResult } from '../../modules/uvvis/index.ts';
import type { XrdResult } from '../../modules/xrd/index.ts';
import type { FtirResult } from '../../modules/ftir/index.ts';
import type { RamanResult } from '../../modules/raman/index.ts';
import type { LuminescenceResult } from '../../modules/luminescence/index.ts';
import type { KineticsResult, ThermalResult } from '../../modules/thermal/index.ts';
import type { TmaDtaResult } from '../../modules/tmadta/index.ts';
import type { RheologyResult } from '../../modules/rheology/index.ts';
import type { ViscometryResult } from '../../modules/viscometry/index.ts';
import type { EprResult } from '../../modules/epr/index.ts';
import type { TribologyResult } from '../../modules/tribology/index.ts';
import type { XyFitResult } from '../../modules/xyfit/index.ts';
import type { MechTestsResult } from '../../modules/mechtests/index.ts';
import type { ElectromagResult } from '../../modules/electromag/index.ts';
import type { ElectrochemResult } from '../../modules/electrochem/index.ts';

export interface NotebookEntry {
  id: string;
  timestamp: string;
  sampleName: string;
  techniqueId: string;
  techniqueLabel: string;
  summaryMetrics: Record<string, string>;
  notes?: string;
}

export interface PlotMatSessionFile {
  format: 'plotmat-session';
  schemaVersion: 1;
  exportedAt: string;
  app: 'PlotMat';
  entries: NotebookEntry[];
}

export type SessionImportMode = 'merge' | 'replace';

export type SessionParseResult =
  | { ok: true; file: PlotMatSessionFile }
  | { ok: false; error: string };

export const NOTEBOOK_STORAGE_KEY = 'plotmat-session-notebook-v1';

function getDefaultStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isValidNotebookEntry(value: unknown): value is NotebookEntry {
  if (!isPlainRecord(value)) return false;

  const {
    id,
    timestamp,
    sampleName,
    techniqueId,
    techniqueLabel,
    summaryMetrics,
    notes,
  } = value;

  if (typeof id !== 'string' || id.trim().length === 0) return false;
  if (typeof timestamp !== 'string' || timestamp.trim().length === 0) return false;
  if (typeof sampleName !== 'string' || sampleName.trim().length === 0) return false;
  if (typeof techniqueId !== 'string' || techniqueId.trim().length === 0) return false;
  if (typeof techniqueLabel !== 'string' || techniqueLabel.trim().length === 0) return false;
  if (notes !== undefined && typeof notes !== 'string') return false;

  if (!isPlainRecord(summaryMetrics)) return false;
  for (const val of Object.values(summaryMetrics)) {
    if (typeof val !== 'string') return false;
  }

  return true;
}

export function loadNotebookEntries(
  storage: Pick<Storage, 'getItem'> | null = getDefaultStorage(),
): NotebookEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(NOTEBOOK_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidNotebookEntry);
  } catch {
    return [];
  }
}

export function saveNotebookEntries(
  entries: readonly NotebookEntry[],
  storage: Pick<Storage, 'setItem'> | null = getDefaultStorage(),
): { ok: boolean; error?: string } {
  if (!storage) {
    return { ok: true };
  }
  try {
    storage.setItem(NOTEBOOK_STORAGE_KEY, JSON.stringify(entries));
    return { ok: true };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Falha ao salvar no armazenamento local.';
    return { ok: false, error: message };
  }
}

export function createNotebookEntry(
  input: Omit<NotebookEntry, 'id' | 'timestamp'> & {
    id?: string;
    timestamp?: string;
  },
): NotebookEntry {
  const randomSuffix = Math.random().toString(36).slice(2, 8);
  const id = input.id?.trim() || `nb-${Date.now()}-${randomSuffix}`;
  const timestamp = input.timestamp?.trim() || new Date().toISOString();
  const sampleName = input.sampleName.trim() || 'Amostra sem nome';

  return {
    id,
    timestamp,
    sampleName,
    techniqueId: input.techniqueId,
    techniqueLabel: input.techniqueLabel,
    summaryMetrics: { ...input.summaryMetrics },
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
  };
}

export function mergeNotebookEntries(
  existing: readonly NotebookEntry[],
  incoming: readonly NotebookEntry[],
  mode: SessionImportMode,
): NotebookEntry[] {
  if (mode === 'replace') {
    return incoming.map((entry) => ({
      ...entry,
      summaryMetrics: { ...entry.summaryMetrics },
    }));
  }

  const result = existing.map((entry) => ({
    ...entry,
    summaryMetrics: { ...entry.summaryMetrics },
  }));
  const indexById = new Map<string, number>();
  result.forEach((entry, idx) => indexById.set(entry.id, idx));

  for (const item of incoming) {
    const copy: NotebookEntry = {
      ...item,
      summaryMetrics: { ...item.summaryMetrics },
    };
    const existingIdx = indexById.get(item.id);
    if (existingIdx !== undefined) {
      result[existingIdx] = copy;
    } else {
      indexById.set(item.id, result.length);
      result.push(copy);
    }
  }

  return result;
}

export function serializeSessionFile(
  entries: readonly NotebookEntry[],
  exportedAt = new Date().toISOString(),
): string {
  const payload: PlotMatSessionFile = {
    format: 'plotmat-session',
    schemaVersion: 1,
    exportedAt,
    app: 'PlotMat',
    entries: entries.map((entry) => ({
      ...entry,
      summaryMetrics: { ...entry.summaryMetrics },
    })),
  };
  return JSON.stringify(payload, null, 2);
}

export function parseSessionFile(rawJson: string): SessionParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      error: 'Arquivo JSON inválido ou malformado.',
    };
  }

  if (!isPlainRecord(parsed)) {
    return {
      ok: false,
      error: 'Estrutura raiz inválida: esperado objeto JSON.',
    };
  }

  if (parsed.format !== 'plotmat-session') {
    return {
      ok: false,
      error: 'Formato não reconhecido: esperado format "plotmat-session".',
    };
  }

  if (parsed.schemaVersion !== 1) {
    return {
      ok: false,
      error: `Versão de schema não suportada: ${String(parsed.schemaVersion)}.`,
    };
  }

  if (!Array.isArray(parsed.entries)) {
    return {
      ok: false,
      error: 'Campo "entries" ausente ou inválido no arquivo de sessão.',
    };
  }

  const validEntries: NotebookEntry[] = [];
  for (let i = 0; i < parsed.entries.length; i += 1) {
    const item = parsed.entries[i];
    if (!isValidNotebookEntry(item)) {
      return {
        ok: false,
        error: `Entrada #${i + 1} do caderno possui campos inválidos ou ausentes.`,
      };
    }
    validEntries.push({
      ...item,
      summaryMetrics: { ...item.summaryMetrics },
    });
  }

  const exportedAt =
    typeof parsed.exportedAt === 'string' && parsed.exportedAt.trim().length > 0
      ? parsed.exportedAt
      : new Date().toISOString();

  return {
    ok: true,
    file: {
      format: 'plotmat-session',
      schemaVersion: 1,
      exportedAt,
      app: 'PlotMat',
      entries: validEntries,
    },
  };
}

export function formatMetricsSummary(metrics: Record<string, string>): string {
  const pairs = Object.entries(metrics);
  if (pairs.length === 0) return '';
  return pairs.map(([k, v]) => `${k}: ${v}`).join('; ');
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function exportNotebookToCsv(entries: readonly NotebookEntry[]): string {
  const header = ['Amostra', 'Técnica', 'Métricas Principais', 'Notas', 'Data/Hora'];
  const rows = entries.map((entry) => [
    entry.sampleName,
    entry.techniqueLabel,
    formatMetricsSummary(entry.summaryMetrics),
    entry.notes ?? '',
    entry.timestamp,
  ]);
  return [header, ...rows]
    .map((row) => row.map(escapeCsvCell).join(','))
    .join('\n');
}

function sanitizeTsvCell(value: string): string {
  return value.replace(/[\t\r\n]+/g, ' ').trim();
}

export function exportNotebookToTsv(entries: readonly NotebookEntry[]): string {
  const header = ['Amostra', 'Técnica', 'Métricas Principais', 'Notas', 'Data/Hora'];
  const rows = entries.map((entry) => [
    sanitizeTsvCell(entry.sampleName),
    sanitizeTsvCell(entry.techniqueLabel),
    sanitizeTsvCell(formatMetricsSummary(entry.summaryMetrics)),
    sanitizeTsvCell(entry.notes ?? ''),
    sanitizeTsvCell(entry.timestamp),
  ]);
  return [header, ...rows].map((row) => row.join('\t')).join('\n');
}

const LATEX_UNICODE_MAP: Record<string, string> = {
  '±': '$\\pm$',
  '°': '$^{\\circ}$',
  'µ': '$\\mu$',
  'μ': '$\\mu$',
  'σ': '$\\sigma$',
  'ε': '$\\varepsilon$',
  'λ': '$\\lambda$',
  'Δ': '$\\Delta$',
  'η': '$\\eta$',
  'τ': '$\\tau$',
  'θ': '$\\theta$',
  'α': '$\\alpha$',
  'β': '$\\beta$',
  'γ': '$\\gamma$',
  'χ': '$\\chi$',
  '²': '$^{2}$',
  '³': '$^{3}$',
  '·': '$\\cdot$',
  '–': '--',
  '—': '---',
};

export function escapeLatex(text: string): string {
  let out = '';
  for (const ch of text) {
    if (ch in LATEX_UNICODE_MAP) {
      out += LATEX_UNICODE_MAP[ch];
      continue;
    }
    switch (ch) {
      case '\\':
        out += '\\textbackslash{}';
        break;
      case '&':
        out += '\\&';
        break;
      case '%':
        out += '\\%';
        break;
      case '$':
        out += '\\$';
        break;
      case '#':
        out += '\\#';
        break;
      case '_':
        out += '\\_';
        break;
      case '{':
        out += '\\{';
        break;
      case '}':
        out += '\\}';
        break;
      case '~':
        out += '\\textasciitilde{}';
        break;
      case '^':
        out += '\\textasciicircum{}';
        break;
      default:
        out += ch;
    }
  }
  return out;
}

export function exportNotebookToLatex(entries: readonly NotebookEntry[]): string {
  const lines: string[] = [
    '\\begin{table}[htbp]',
    '\\centering',
    '\\caption{Resumo da sess\\~{a}o de caracteriza\\c{c}\\~{a}o (PlotMat)}',
    '\\begin{tabular}{llp{7cm}p{3.5cm}}',
    '\\toprule',
    'Amostra & T\\\'ecnica & M\\\'etricas Principais & Notas \\\\',
    '\\midrule',
  ];

  for (const entry of entries) {
    const sample = escapeLatex(entry.sampleName);
    const tech = escapeLatex(entry.techniqueLabel);
    const metrics = escapeLatex(formatMetricsSummary(entry.summaryMetrics) || '-');
    const notes = escapeLatex(entry.notes?.trim() || '-');
    lines.push(`${sample} & ${tech} & ${metrics} & ${notes} \\\\`);
  }

  lines.push('\\bottomrule', '\\end{tabular}', '\\end{table}');
  return lines.join('\n');
}

// ============================================================================
// Extratores de métricas principais por técnica (16 módulos)
// ============================================================================

function fmtNum(value: number | null | undefined, digits = 2): string | null {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return null;
  }
  const abs = Math.abs(value);
  if (abs > 0 && (abs < 1e-3 || abs >= 1e6)) {
    return value.toExponential(digits).replace('.', ',');
  }
  return value.toFixed(digits).replace('.', ',');
}

function addMetric(
  target: Record<string, string>,
  label: string,
  value: number | null | undefined,
  unit = '',
  digits = 2,
): void {
  const formatted = fmtNum(value, digits);
  if (formatted === null) return;
  target[label] = unit ? `${formatted} ${unit}` : formatted;
}

export function extractTensileMetrics(result: TensileResult): Record<string, string> {
  const metrics: Record<string, string> = {};
  addMetric(metrics, 'E', result.youngsModulusGPa, 'GPa', 2);
  addMetric(metrics, 'σ_y', result.yieldStrengthMPa, 'MPa', 1);
  addMetric(metrics, 'UTS', result.utsMPa, 'MPa', 1);
  addMetric(
    metrics,
    'ε_ruptura',
    Number.isFinite(result.fractureStrain) ? result.fractureStrain * 100 : null,
    '%',
    2,
  );
  addMetric(metrics, 'U_T', result.toughnessMJm3, 'MJ/m³', 2);
  if (result.hollomonFit) {
    addMetric(metrics, 'n (Hollomon)', result.hollomonFit.n, '', 3);
  }
  return metrics;
}

export function extractUvVisMetrics(result: UvVisComputeResult): Record<string, string> {
  const metrics: Record<string, string> = {};
  addMetric(metrics, 'λ_máx', result.lambdaMaxNm, 'nm', 1);
  addMetric(metrics, 'Pico', result.peakValue, '', 3);
  if (result.tauc) {
    addMetric(metrics, 'E_g (Tauc)', result.tauc.bandGapEv, 'eV', 2);
    addMetric(metrics, 'R² (Tauc)', result.tauc.r2, '', 4);
  }
  return metrics;
}

export function extractXrdMetrics(result: XrdResult): Record<string, string> {
  const metrics: Record<string, string> = {};
  if (result.peaks.length > 0) {
    const mainPeak = result.peaks.reduce((best, cur) =>
      cur.intensityNet > best.intensityNet ? cur : best,
    );
    addMetric(metrics, '2θ principal', mainPeak.twoThetaDeg, '°', 2);
    addMetric(metrics, 'd_hkl', mainPeak.dSpacingAngstrom, 'Å', 3);
    addMetric(metrics, 'FWHM', mainPeak.fwhmDeg, '°', 3);
  }
  addMetric(metrics, 'D (Scherrer)', result.scherrer.meanNm, 'nm', 1);
  if (result.williamsonHall.applicable) {
    addMetric(metrics, 'D (W-H)', result.williamsonHall.crystalliteSizeNm, 'nm', 1);
  }
  addMetric(metrics, 'IC', result.crystallinityIndexPct, '%', 1);
  return metrics;
}

export function extractFtirMetrics(result: FtirResult): Record<string, string> {
  const metrics: Record<string, string> = {};
  metrics['Bandas detectadas'] = String(result.bands.length);
  if (result.bands.length > 0) {
    const mainBand = result.bands.reduce((best, cur) =>
      cur.absorbanceNet > best.absorbanceNet ? cur : best,
    );
    addMetric(metrics, 'Banda principal', mainBand.wavenumberCm1, 'cm⁻¹', 1);
    addMetric(metrics, 'FWHM', mainBand.fwhmCm1, 'cm⁻¹', 1);
  }
  if (result.bandRatio) {
    addMetric(metrics, 'Razão de bandas', result.bandRatio.ratio, '', 3);
  }
  return metrics;
}

export function extractRamanMetrics(result: RamanResult): Record<string, string> {
  const metrics: Record<string, string> = {};
  if (result.mainPeak) {
    addMetric(metrics, 'Pico principal', result.mainPeak.shiftCm1, 'cm⁻¹', 1);
    addMetric(metrics, 'FWHM', result.mainPeak.fwhmCm1, 'cm⁻¹', 1);
  }
  if (result.peakRatio) {
    addMetric(metrics, 'Razão I₁/I₂', result.peakRatio.intensityRatio, '', 3);
  }
  if (result.carbonMetrics) {
    addMetric(metrics, 'L_a', result.carbonMetrics.crystalliteSizeLaNm, 'nm', 1);
    if (result.carbonMetrics.grapheneLayerEstimate) {
      metrics['Camadas'] = result.carbonMetrics.grapheneLayerEstimate;
    }
  }
  return metrics;
}

export function extractLuminescenceMetrics(
  result: LuminescenceResult,
): Record<string, string> {
  const metrics: Record<string, string> = {};
  if (result.spectrum) {
    addMetric(metrics, 'λ_em', result.spectrum.mainPeak?.wavelengthNm, 'nm', 1);
    addMetric(metrics, 'Δλ Stokes', result.spectrum.stokesShift?.deltaLambdaNm, 'nm', 1);
    addMetric(metrics, 'CCT', result.spectrum.cie1931?.cctK, 'K', 0);
  } else if (result.quenching) {
    addMetric(metrics, 'K_SV', result.quenching.ksv, '', 3);
    addMetric(metrics, 'K_SV (M⁻¹)', result.quenching.ksvMolar, 'M⁻¹', 2);
    addMetric(metrics, 'R²', result.quenching.r2, '', 4);
  } else if (result.lifetime) {
    const unit = result.lifetime.timeUnit;
    addMetric(metrics, 'τ₁', result.lifetime.tau1, unit, 3);
    addMetric(metrics, 'τ₂', result.lifetime.tau2, unit, 3);
    addMetric(metrics, '<τ>_int', result.lifetime.tauAvgInt, unit, 3);
    addMetric(metrics, 'R²', result.lifetime.r2, '', 4);
  } else if (result.thermoluminescence?.mainPeak) {
    const mp = result.thermoluminescence.mainPeak;
    addMetric(metrics, 'T_m', mp.tmC, '°C', 1);
    addMetric(metrics, 'E_a (Chen)', mp.eaChenMeanEv, 'eV', 3);
    addMetric(metrics, 'Ordem b', mp.estimatedOrderB, '', 2);
  }
  return metrics;
}

export function extractThermalMetrics(result: ThermalResult): Record<string, string> {
  const metrics: Record<string, string> = {};
  if (result.tga) {
    addMetric(metrics, 'T_5%', result.tga.t5PctC, '°C', 1);
    addMetric(metrics, 'T_50%', result.tga.t50PctC, '°C', 1);
    addMetric(metrics, 'Perda total', result.tga.totalMassLossPct, '%', 2);
    addMetric(metrics, 'Resíduo', result.tga.residualMassPct, '%', 2);
  }
  if (result.dsc) {
    addMetric(metrics, 'T_g', result.dsc.primaryTg?.tMidC, '°C', 1);
    if (result.dsc.peaks.length > 0) {
      addMetric(metrics, 'T_pico (DSC)', result.dsc.peaks[0].tPeakC, '°C', 1);
      addMetric(metrics, 'ΔH', result.dsc.peaks[0].enthalpyJPerG, 'J/g', 2);
    }
    addMetric(metrics, 'X_c', result.dsc.crystallinity?.crystallinityPct, '%', 1);
  }
  return metrics;
}

export function extractThermalKineticsMetrics(
  result: KineticsResult,
): Record<string, string> {
  const metrics: Record<string, string> = {};
  if (result.mode === 'kissinger') {
    addMetric(metrics, 'E_a (Kissinger)', result.eaKjMol, 'kJ/mol', 2);
    addMetric(metrics, 'A', result.preExpA, result.preExpUnit, 2);
    addMetric(metrics, 'R²', result.r2, '', 4);
  } else if (result.mode === 'isoconversional') {
    addMetric(metrics, 'E_a médio (OFW)', result.meanEaOfw, 'kJ/mol', 2);
    addMetric(metrics, 'E_a médio (KAS)', result.meanEaKas, 'kJ/mol', 2);
    addMetric(metrics, 'Variação E_a', result.eaVariationPct, '%', 1);
  } else if (result.mode === 'avrami') {
    addMetric(metrics, 'n (Avrami)', result.avramiN, '', 3);
    addMetric(metrics, 'k', result.rateConstantK, result.rateConstantUnit, 3);
    addMetric(metrics, 't_1/2', result.tHalfModel, result.timeUnit, 2);
    addMetric(metrics, 'R²', result.r2, '', 4);
  }
  return metrics;
}

export function extractTmaDtaMetrics(result: TmaDtaResult): Record<string, string> {
  const metrics: Record<string, string> = {};
  if (result.tma) {
    addMetric(metrics, 'CTE (OLS)', result.tma.alphaOlsPpmPerC, 'ppm/°C', 2);
    addMetric(metrics, 'CTE (Secante)', result.tma.alphaSecantPpmPerC, 'ppm/°C', 2);
    addMetric(metrics, 'T_g (TMA)', result.tma.glassTransition?.tgC, '°C', 1);
  }
  if (result.dta) {
    addMetric(metrics, 'T_pico (DTA)', result.dta.mainEvent?.tPeakC, '°C', 1);
    addMetric(metrics, 'T_onset', result.dta.mainEvent?.tOnsetC, '°C', 1);
    addMetric(metrics, 'T_g (DTA)', result.dta.tgStep?.tgMidC, '°C', 1);
  }
  return metrics;
}

export function extractRheologyMetrics(result: RheologyResult): Record<string, string> {
  const metrics: Record<string, string> = {};
  if (result.flow) {
    metrics['Modelo'] = result.flow.selectedModel.name;
    addMetric(metrics, 'R²', result.flow.selectedModel.r2, '', 4);
    addMetric(metrics, 'η_mín', result.flow.viscosityAtMaxRatePaS, 'Pa·s', 3);
    addMetric(metrics, 'η_máx', result.flow.viscosityAtMinRatePaS, 'Pa·s', 3);
  }
  if (result.oscillatory) {
    metrics['Comportamento'] = result.oscillatory.dominantBehaviorLabel;
    addMetric(metrics, 'tan δ (med)', result.oscillatory.medianTanDelta, '', 3);
    if (result.oscillatory.crossover) {
      addMetric(
        metrics,
        'Crossover',
        result.oscillatory.crossover.xValue,
        result.oscillatory.xUnitLabel,
        2,
      );
    }
    if (result.oscillatory.lvr) {
      addMetric(
        metrics,
        'LVR',
        result.oscillatory.lvr.lvrLimitX,
        result.oscillatory.xUnitLabel,
        2,
      );
    }
  }
  return metrics;
}

export function extractViscometryMetrics(
  result: ViscometryResult,
): Record<string, string> {
  const metrics: Record<string, string> = {};
  addMetric(metrics, 'η médio', result.meanViscosityCp, 'cP', 2);
  addMetric(metrics, 'ν médio', result.meanKinematicCSt, 'cSt', 2);
  addMetric(metrics, 'T média', result.meanTempC, '°C', 1);
  if (result.arrhenius) {
    addMetric(metrics, 'E_a', result.arrhenius.activationEnergyKjMol, 'kJ/mol', 2);
    addMetric(metrics, 'R² (Arrhenius)', result.arrhenius.r2, '', 4);
  }
  return metrics;
}

export function extractEprMetrics(result: EprResult): Record<string, string> {
  const metrics: Record<string, string> = {};
  if (result.primaryLine) {
    addMetric(metrics, 'B₀', result.primaryLine.b0Mt, 'mT', 2);
    addMetric(metrics, 'Fator g', result.primaryLine.gFactor, '', 4);
    addMetric(metrics, 'ΔB_pp', result.primaryLine.deltaBppMt, 'mT', 2);
  }
  addMetric(metrics, 'DI', result.integration.doubleIntegral, '', 3);
  if (result.hyperfine) {
    addMetric(metrics, 'A_iso', result.hyperfine.couplingAMt, 'mT', 2);
  }
  return metrics;
}

export function extractTribologyMetrics(
  result: TribologyResult,
): Record<string, string> {
  const metrics: Record<string, string> = {};
  if (result.frictionWear) {
    addMetric(metrics, 'μ_est', result.frictionWear.cofSteadyMean, '', 3);
    addMetric(
      metrics,
      'k (Archard)',
      result.frictionWear.wear?.specificWearRateMm3Nm,
      'mm³/(N·m)',
      3,
    );
  }
  if (result.taylorLife) {
    addMetric(metrics, 'n (Taylor)', result.taylorLife.taylorN, '', 3);
    addMetric(metrics, 'C (Taylor)', result.taylorLife.taylorC, 'm/min', 1);
    addMetric(metrics, 'V_60', result.taylorLife.v60MMin, 'm/min', 1);
  }
  if (result.flankWear) {
    addMetric(metrics, 'T_vida', result.flankWear.toolLifeMin, 'min', 1);
    addMetric(metrics, 'dV_B/dt', result.flankWear.linearWearRateUmMin, 'µm/min', 2);
  }
  return metrics;
}

export function extractXyFitMetrics(result: XyFitResult): Record<string, string> {
  const metrics: Record<string, string> = {};
  if (result.regression && result.regression.valid) {
    metrics['Equação'] = result.regression.equationText;
    addMetric(metrics, 'R²', result.regression.r2, '', 4);
    addMetric(metrics, 'RMSE', result.regression.rmse, '', 3);
  }
  if (result.gumBudget) {
    const u = result.gumBudget.unit;
    addMetric(metrics, 'Estimativa', result.gumBudget.bestEstimate, u, 3);
    addMetric(metrics, 'u_c', result.gumBudget.combinedUncertainty, u, 3);
    addMetric(metrics, 'U', result.gumBudget.expandedUncertainty, u, 3);
  }
  if (result.propagation && result.propagation.valid) {
    const u = result.propagation.outputUnit;
    addMetric(metrics, 'Saída Y', result.propagation.outputValue, u, 3);
    addMetric(metrics, 'u_c(Y)', result.propagation.combinedUncertainty, u, 3);
    addMetric(metrics, 'U(Y)', result.propagation.expandedUncertainty, u, 3);
  }
  return metrics;
}

export function extractMechTestsMetrics(
  result: MechTestsResult,
): Record<string, string> {
  const metrics: Record<string, string> = {};
  if (result.fatigueSN && result.fatigueSN.valid) {
    const u = result.fatigueSN.stressUnit;
    addMetric(metrics, 'b (Basquin)', result.fatigueSN.basquinExponentB, '', 4);
    addMetric(metrics, 'S(10⁶)', result.fatigueSN.fatigueStrength1e6, u, 1);
    addMetric(metrics, 'R²', result.fatigueSN.r2, '', 4);
  }
  if (result.charpyDbtt && result.charpyDbtt.valid) {
    const tu = result.charpyDbtt.tempUnit;
    const eu = result.charpyDbtt.energyUnit;
    addMetric(metrics, 'DBTT_mid', result.charpyDbtt.dbttMid, tu, 1);
    addMetric(metrics, 'LSE', result.charpyDbtt.lse, eu, 1);
    addMetric(metrics, 'USE', result.charpyDbtt.use, eu, 1);
  }
  if (result.hardnessProfile && result.hardnessProfile.valid) {
    const sc = result.hardnessProfile.scale;
    addMetric(metrics, 'Dureza sup.', result.hardnessProfile.surfaceHardness, sc, 1);
    addMetric(metrics, 'Dureza núcleo', result.hardnessProfile.coreHardness, sc, 1);
    addMetric(
      metrics,
      'Prof. camada',
      result.hardnessProfile.caseDepth,
      result.hardnessProfile.distanceUnit,
      2,
    );
  }
  return metrics;
}

export function extractElectromagMetrics(
  result: ElectromagResult,
): Record<string, string> {
  const metrics: Record<string, string> = {};
  if (result.ivCurve && result.ivCurve.valid) {
    addMetric(metrics, 'R', result.ivCurve.resistanceOhm, 'Ω', 3);
    addMetric(metrics, 'ρ', result.ivCurve.resistivityOhmCm, 'Ω·cm', 3);
    addMetric(metrics, 'α (varistor)', result.ivCurve.alpha, '', 2);
    addMetric(metrics, 'V_ref', result.ivCurve.breakdownVoltageV, 'V', 2);
    addMetric(metrics, 'R²', result.ivCurve.r2, '', 4);
  }
  if (result.arrheniusCond && result.arrheniusCond.valid) {
    addMetric(metrics, 'E_a', result.arrheniusCond.activationEnergyEv, 'eV', 3);
    addMetric(metrics, 'σ₀', result.arrheniusCond.preExponentialSigma0, result.arrheniusCond.preExponentialUnit, 2);
    addMetric(metrics, 'R²', result.arrheniusCond.r2, '', 4);
  }
  if (result.hysteresisMH && result.hysteresisMH.valid) {
    const mu = result.hysteresisMH.magUnit;
    const fu = result.hysteresisMH.fieldUnit;
    addMetric(metrics, 'M_s', result.hysteresisMH.ms, mu, 2);
    addMetric(metrics, 'M_r', result.hysteresisMH.mr, mu, 2);
    addMetric(metrics, 'H_c', result.hysteresisMH.hc, fu, 2);
    addMetric(metrics, 'M_r/M_s', result.hysteresisMH.squarenessRatio, '', 3);
  }
  return metrics;
}

export function extractElectrochemMetrics(
  result: ElectrochemResult,
): Record<string, string> {
  const metrics: Record<string, string> = {};
  if (result.tafel && result.tafel.valid) {
    addMetric(metrics, 'E_corr', result.tafel.eCorrMv, 'mV', 1);
    addMetric(metrics, 'i_corr', result.tafel.iCorrUaCm2, 'µA/cm²', 2);
    addMetric(metrics, 'β_a', result.tafel.betaAMvPerDec, 'mV/dec', 1);
    addMetric(metrics, 'β_c', result.tafel.betaCMvPerDec, 'mV/dec', 1);
    addMetric(metrics, 'Taxa corr.', result.tafel.corrosionRateMmYr, 'mm/ano', 3);
  }
  if (result.pitting && result.pitting.valid) {
    addMetric(metrics, 'E_corr', result.pitting.eCorrMv, 'mV', 1);
    addMetric(metrics, 'E_pit', result.pitting.ePitMv, 'mV', 1);
    addMetric(metrics, 'ΔE_pass', result.pitting.passiveRangeMv, 'mV', 1);
    addMetric(metrics, 'i_pass', result.pitting.iPassMedianUaCm2, 'µA/cm²', 2);
  }
  if (result.eisRandles && result.eisRandles.valid) {
    const u = result.eisRandles.impedanceUnit;
    addMetric(metrics, 'R_s', result.eisRandles.rs, u, 2);
    addMetric(metrics, 'R_ct', result.eisRandles.rct, u, 2);
    addMetric(metrics, 'C_eff', result.eisRandles.cEffUfCm2, 'µF/cm²', 2);
    addMetric(metrics, 'n (CPE)', result.eisRandles.n, '', 3);
    addMetric(metrics, 'R²', result.eisRandles.r2Complex, '', 4);
  }
  return metrics;
}
