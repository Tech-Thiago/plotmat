import { AppSelect } from '../ui/index.ts';
import {
  Check,
  Copy,
  FileCode2,
  FileImage,
  FileSpreadsheet,
} from 'lucide-react';
import { useState, type RefObject } from 'react';
import {
  buildLatexTable,
  buildTsvTable,
  computePixelDimensions,
  exportPngFile,
  exportSvgFile,
  sanitizeFileNameBase,
  triggerBlobDownload,
  type CsvLocale,
  type ExportDpi,
} from '../../core/export/index.ts';
import { useCopyFeedback } from '../../hooks/useCopyFeedback.ts';
import {
  buildDscEventsTableData,
  buildDscSummaryTableData,
  buildTgaStepsTableData,
  buildTgaSummaryTableData,
  type ThermalResult,
} from '../../modules/thermal/index.ts';

export interface ThermalExportPanelProps {
  svgRef: RefObject<SVGSVGElement | null>;
  sampleName: string;
  result: ThermalResult;
  title: string;
  onChangeTitle: (next: string) => void;
}

const DIMENSION_PRESETS = [
  {
    id: 'article-1col',
    label: 'Artigo — 1 coluna (85 × 65 mm)',
    widthMm: 85,
    heightMm: 65,
  },
  {
    id: 'article-2col',
    label: 'Artigo — 2 colunas (175 × 110 mm)',
    widthMm: 175,
    heightMm: 110,
  },
  {
    id: 'abnt-dissertation',
    label: 'ABNT / Dissertação (150 × 100 mm)',
    widthMm: 150,
    heightMm: 100,
  },
] as const;

/**
 * Painel de exportação do módulo de Análise Térmica (TGA / DSC):
 * figura vetorial (SVG), PNG (300/600 DPI), CSV da curva tratada (com DTG no TGA),
 * CSV da tabela de eventos/etapas e cópia LaTeX / Word-Excel.
 */
export function ThermalExportPanel({
  svgRef,
  sampleName,
  result,
  title,
  onChangeTitle,
}: ThermalExportPanelProps) {
  const [presetIdx, setPresetIdx] = useState(2);
  const [dpi, setDpi] = useState<ExportDpi>(600);
  const [csvLocale, setCsvLocale] = useState<CsvLocale>('pt-BR');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const { copiedKey, copyWithKey } = useCopyFeedback<'tsv' | 'latex'>(2000);

  const preset = DIMENSION_PRESETS[presetIdx] ?? DIMENSION_PRESETS[2];
  const pixelDims300 = computePixelDimensions(preset.widthMm, preset.heightMm, 300);
  const pixelDims600 = computePixelDimensions(preset.widthMm, preset.heightMm, 600);
  const pixelDims = dpi === 300 ? pixelDims300 : pixelDims600;
  const baseName = sanitizeFileNameBase(sampleName, `analise_${result.mode}`);

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    try {
      exportSvgFile(svgRef.current, {
        widthMm: preset.widthMm,
        heightMm: preset.heightMm,
        fileName: `${baseName}_${result.mode}.svg`,
      });
      setFeedback({
        type: 'success',
        message: 'Figura vetorial SVG exportada com sucesso.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao exportar SVG.',
      });
    }
  };

  const handleExportPng = async () => {
    if (!svgRef.current) return;
    setBusyAction('png');
    try {
      await exportPngFile(svgRef.current, {
        widthMm: preset.widthMm,
        heightMm: preset.heightMm,
        dpi,
        fileName: `${baseName}_${result.mode}_${dpi}dpi.png`,
      });
      setFeedback({
        type: 'success',
        message: `Figura PNG ${dpi} DPI (${pixelDims.widthPx}×${pixelDims.heightPx} px) exportada.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao exportar PNG.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const formatNum = (val: number | null | undefined, decimals = 6): string => {
    if (val === null || val === undefined || !Number.isFinite(val)) return '';
    const formatted = val.toFixed(decimals);
    return csvLocale === 'pt-BR' ? formatted.replace('.', ',') : formatted;
  };

  const handleExportCurveCsv = () => {
    const sep = csvLocale === 'pt-BR' ? ';' : ',';
    const lines: string[] = [];

    if (result.mode === 'tga' && result.tga) {
      const tga = result.tga;
      lines.push(
        (csvLocale === 'pt-BR'
          ? [
              'Temperatura (°C)',
              'Sinal bruto',
              'Massa (%)',
              'Massa suavizada (%)',
              'DTG (%/°C)',
            ]
          : [
              'Temperature (C)',
              'Raw signal',
              'Mass (%)',
              'Smoothed mass (%)',
              'DTG (%/C)',
            ]
        ).join(sep),
      );
      for (let i = 0; i < result.pointCount; i += 1) {
        lines.push(
          [
            formatNum(result.temperatureC[i], 3),
            formatNum(result.rawSignal[i], 5),
            formatNum(tga.massPct[i], 4),
            formatNum(tga.massSmoothedPct[i], 4),
            formatNum(tga.dtgPctPerC[i], 5),
          ].join(sep),
        );
      }
    } else if (result.dsc) {
      const dsc = result.dsc;
      lines.push(
        (csvLocale === 'pt-BR'
          ? [
              'Temperatura (°C)',
              'Fluxo de calor bruto',
              `Fluxo de calor (${dsc.effectiveUnit})`,
              `Fluxo suavizado (${dsc.effectiveUnit})`,
              `Derivada dPhi/dT (${dsc.effectiveUnit}/°C)`,
            ]
          : [
              'Temperature (C)',
              'Raw heat flow',
              `Heat flow (${dsc.effectiveUnit})`,
              `Smoothed heat flow (${dsc.effectiveUnit})`,
              `dPhi/dT (${dsc.effectiveUnit}/C)`,
            ]
        ).join(sep),
      );
      for (let i = 0; i < result.pointCount; i += 1) {
        lines.push(
          [
            formatNum(result.temperatureC[i], 3),
            formatNum(result.rawSignal[i], 5),
            formatNum(dsc.heatFlow[i], 6),
            formatNum(dsc.heatFlowSmoothed[i], 6),
            formatNum(dsc.dHeatFlowDt[i], 6),
          ].join(sep),
        );
      }
    }

    const content =
      csvLocale === 'pt-BR'
        ? `\uFEFF${lines.join('\r\n')}\r\n`
        : `${lines.join('\r\n')}\r\n`;
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    triggerBlobDownload(blob, `${baseName}_curva_${result.mode}.csv`);
    setFeedback({
      type: 'success',
      message: `CSV da curva ${result.mode.toUpperCase()} tratada exportado.`,
    });
  };

  const handleExportEventsCsv = () => {
    const sep = csvLocale === 'pt-BR' ? ';' : ',';
    const lines: string[] = [];

    if (result.mode === 'tga' && result.tga) {
      lines.push(
        (csvLocale === 'pt-BR'
          ? [
              'Etapa',
              'T_inicio (°C)',
              'T_onset (°C)',
              'T_max DTG (°C)',
              'T_fim (°C)',
              'Perda de massa (%)',
              'Perda de massa (mg)',
              '|DTG|_max (%/°C)',
            ]
          : [
              'Step',
              'T_start (C)',
              'T_onset (C)',
              'T_max DTG (C)',
              'T_end (C)',
              'Mass loss (%)',
              'Mass loss (mg)',
              '|DTG|_max (%/C)',
            ]
        ).join(sep),
      );
      for (const step of result.tga.steps) {
        lines.push(
          [
            String(step.index),
            formatNum(step.tStartC, 2),
            formatNum(step.tOnsetC, 2),
            formatNum(step.tPeakDtgC, 2),
            formatNum(step.tEndC, 2),
            formatNum(step.massLossPct, 3),
            formatNum(step.massLossMg, 4),
            formatNum(step.maxRatePctPerC, 4),
          ].join(sep),
        );
      }
    } else if (result.dsc) {
      lines.push(
        (csvLocale === 'pt-BR'
          ? [
              'Evento',
              'Natureza',
              'T_onset (°C)',
              'T_pico / Tg_mid (°C)',
              'T_fim (°C)',
              'Delta_H (J/g)',
              '|Delta_H| (J/g)',
              'Delta_Cp (J/g*°C)',
            ]
          : [
              'Event',
              'Type',
              'T_onset (C)',
              'T_peak / Tg_mid (C)',
              'T_end (C)',
              'Delta_H (J/g)',
              '|Delta_H| (J/g)',
              'Delta_Cp (J/g*C)',
            ]
        ).join(sep),
      );
      for (const tg of result.dsc.glassTransitions) {
        lines.push(
          [
            'Tg',
            'glass_transition',
            formatNum(tg.tOnsetC, 2),
            formatNum(tg.tMidC, 2),
            formatNum(tg.tEndC, 2),
            '',
            '',
            formatNum(tg.deltaCpJPerGC, 4),
          ].join(sep),
        );
      }
      for (const peak of result.dsc.peaks) {
        lines.push(
          [
            peak.role,
            peak.type,
            formatNum(peak.tOnsetC, 2),
            formatNum(peak.tPeakC, 2),
            formatNum(peak.tEndC, 2),
            formatNum(peak.enthalpyJPerG, 3),
            formatNum(peak.enthalpyAbsJPerG, 3),
            '',
          ].join(sep),
        );
      }
    }

    const content =
      csvLocale === 'pt-BR'
        ? `\uFEFF${lines.join('\r\n')}\r\n`
        : `${lines.join('\r\n')}\r\n`;
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    triggerBlobDownload(blob, `${baseName}_eventos_${result.mode}.csv`);
    setFeedback({
      type: 'success',
      message: 'CSV da tabela de eventos exportado.',
    });
  };

  const eventsTableData =
    result.mode === 'tga'
      ? result.tga && result.tga.steps.length > 0
        ? buildTgaStepsTableData(sampleName, result)
        : buildTgaSummaryTableData(sampleName, result)
      : result.dsc &&
          (result.dsc.peaks.length > 0 ||
            result.dsc.glassTransitions.length > 0)
        ? buildDscEventsTableData(sampleName, result)
        : buildDscSummaryTableData(sampleName, result);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Exportação de Figura */}
        <section className="space-y-3 rounded-lg border border-slate-200/80 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-[#1A2234]/40">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Exportar Figura para Publicação
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              SVG vetorial editável (Inkscape/Illustrator) ou PNG de alta
              resolução.
            </p>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Título na figura (opcional)
            </span>
            <input
              type="text"
              value={title}
              onChange={(e) => onChangeTitle(e.target.value)}
              placeholder={`Ex.: Análise ${result.mode.toUpperCase()} — ${sampleName}`}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:focus:border-sky-400"
            />
          </label>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Dimensão física
              </span>
              <AppSelect
                value={presetIdx}
                onChange={(e) => setPresetIdx(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:focus:border-sky-400"
              >
                {DIMENSION_PRESETS.map((p, idx) => (
                  <option key={p.id} value={idx}>
                    {p.label}
                  </option>
                ))}
              </AppSelect>
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Resolução PNG
              </span>
              <AppSelect
                value={dpi}
                onChange={(e) => setDpi(Number(e.target.value) as ExportDpi)}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:focus:border-sky-400"
              >
                <option value={300}>300 DPI ({pixelDims300.widthPx}×{pixelDims300.heightPx} px)</option>
                <option value={600}>600 DPI ({pixelDims600.widthPx}×{pixelDims600.heightPx} px)</option>
              </AppSelect>
            </label>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={handleExportSvg}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <FileCode2 className="h-4 w-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
              Baixar SVG Vetorial
            </button>

            <button
              type="button"
              disabled={busyAction === 'png'}
              onClick={() => void handleExportPng()}
              className="inline-flex items-center gap-1.5 rounded-md border border-blue-600 bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50 dark:border-sky-500 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              <FileImage className="h-4 w-4" aria-hidden="true" />
              {busyAction === 'png'
                ? 'Renderizando PNG…'
                : `Baixar PNG (${dpi} DPI)`}
            </button>
          </div>
        </section>

        {/* Exportação de Dados e Tabelas */}
        <section className="space-y-3 rounded-lg border border-slate-200/80 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-[#1A2234]/40">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Exportar Dados Tratados e Tabelas
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Planilhas CSV da curva tratada{result.mode === 'tga' ? ' (com DTG)' : ''} e dos eventos detectados, além de cópia rápida para Word/Excel e LaTeX.
            </p>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Padrão de separador CSV
            </span>
            <AppSelect
              value={csvLocale}
              onChange={(e) => setCsvLocale(e.target.value as CsvLocale)}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:focus:border-sky-400"
            >
              <option value="pt-BR">Português / Excel Brasil (; e vírgula decimal)</option>
              <option value="en-US">Internacional (, e ponto decimal)</option>
            </AppSelect>
          </label>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={handleExportCurveCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              CSV Curva Tratada{result.mode === 'tga' ? ' (+ DTG)' : ''}
            </button>

            <button
              type="button"
              onClick={handleExportEventsCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              CSV Tabela de Eventos
            </button>

            <button
              type="button"
              onClick={() =>
                void copyWithKey('tsv', buildTsvTable(eventsTableData))
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:hover:bg-slate-800"
            >
              {copiedKey === 'tsv' ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span className="text-emerald-700 dark:text-emerald-300">Copiado!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span>Copiar Word/Excel</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                void copyWithKey('latex', buildLatexTable(eventsTableData))
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:hover:bg-slate-800"
            >
              {copiedKey === 'latex' ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span className="text-emerald-700 dark:text-emerald-300">Copiado!</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span>Copiar LaTeX</span>
                </>
              )}
            </button>
          </div>
        </section>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-md border px-3 py-2 text-xs font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300'
          }`}
        >
          {feedback.message}
        </div>
      )}
    </div>
  );
}
