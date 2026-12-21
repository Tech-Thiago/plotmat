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
  buildXrdPeaksTableData,
  type XrdResult,
} from '../../modules/xrd/index.ts';

export interface XrdExportPanelProps {
  svgRef: RefObject<SVGSVGElement | null>;
  sampleName: string;
  result: XrdResult;
  title: string;
  onChangeTitle: (next: string) => void;
}

const DIMENSION_PRESETS = [
  { id: 'article-1col', label: 'Artigo — 1 coluna (85 × 65 mm)', widthMm: 85, heightMm: 65 },
  { id: 'article-2col', label: 'Artigo — 2 colunas (175 × 110 mm)', widthMm: 175, heightMm: 110 },
  { id: 'abnt-dissertation', label: 'ABNT / Dissertação (150 × 100 mm)', widthMm: 150, heightMm: 100 },
] as const;

/**
 * Painel de exportação do módulo DRX: figura vetorial (SVG), PNG (300/600 DPI),
 * CSV do difratograma tratado, CSV da tabela de picos e cópia LaTeX / Word-Excel.
 */
export function XrdExportPanel({
  svgRef,
  sampleName,
  result,
  title,
  onChangeTitle,
}: XrdExportPanelProps) {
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
  const pixelDims = computePixelDimensions(preset.widthMm, preset.heightMm, dpi);
  const baseName = sanitizeFileNameBase(sampleName, 'difratograma_drx');

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    try {
      exportSvgFile(svgRef.current, {
        widthMm: preset.widthMm,
        heightMm: preset.heightMm,
        fileName: `${baseName}_drx.svg`,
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
        fileName: `${baseName}_drx_${dpi}dpi.png`,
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

  const handleExportDiffractogramCsv = () => {
    const sep = csvLocale === 'pt-BR' ? ';' : ',';
    const header =
      csvLocale === 'pt-BR'
        ? ['2theta (graus)', 'Intensidade bruta', 'Linha de base', 'Intensidade corrigida'].join(sep)
        : ['2theta (deg)', 'Raw intensity', 'Baseline', 'Corrected intensity'].join(sep);

    const lines = [header];
    for (let i = 0; i < result.pointCount; i += 1) {
      lines.push(
        [
          formatNum(result.twoThetaDeg[i], 5),
          formatNum(result.intensityTotalNormalized[i], 4),
          formatNum(result.baselineNormalized[i], 4),
          formatNum(result.intensityCorrected[i], 4),
        ].join(sep),
      );
    }

    const content =
      csvLocale === 'pt-BR'
        ? `\uFEFF${lines.join('\r\n')}\r\n`
        : `${lines.join('\r\n')}\r\n`;
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    triggerBlobDownload(blob, `${baseName}_difratograma_tratado.csv`);
    setFeedback({
      type: 'success',
      message: 'CSV do difratograma tratado exportado.',
    });
  };

  const handleExportPeaksCsv = () => {
    const sep = csvLocale === 'pt-BR' ? ';' : ',';
    const header =
      csvLocale === 'pt-BR'
        ? ['#', '2theta (graus)', 'd_hkl (A)', 'I/I0 (%)', 'FWHM (graus)', 'FWHM_corrigida (graus)', 'D_Scherrer (nm)', 'eta', 'R2'].join(sep)
        : ['#', '2theta (deg)', 'd_hkl (A)', 'I/I0 (%)', 'FWHM (deg)', 'FWHM_corrected (deg)', 'D_Scherrer (nm)', 'eta', 'R2'].join(sep);

    const lines = [header];
    result.peaks.forEach((pk, idx) => {
      lines.push(
        [
          String(idx + 1),
          formatNum(pk.twoThetaDeg, 4),
          formatNum(pk.dSpacingAngstrom, 5),
          formatNum(pk.relativeIntensityPct, 2),
          formatNum(pk.fwhmDeg, 5),
          formatNum(pk.fwhmCorrectedDeg, 5),
          formatNum(pk.crystalliteSizeNm, 3),
          formatNum(pk.eta, 3),
          formatNum(pk.fitR2, 5),
        ].join(sep),
      );
    });

    const content =
      csvLocale === 'pt-BR'
        ? `\uFEFF${lines.join('\r\n')}\r\n`
        : `${lines.join('\r\n')}\r\n`;
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    triggerBlobDownload(blob, `${baseName}_picos_drx.csv`);
    setFeedback({
      type: 'success',
      message: 'CSV da tabela de picos exportado.',
    });
  };

  const peaksTableData = buildXrdPeaksTableData(sampleName, result);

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
              Exporta exatamente o difratograma atual em SVG vetorial ou PNG de alta resolução.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Título opcional da figura
              </span>
              <input
                type="text"
                value={title}
                onChange={(e) => onChangeTitle(e.target.value)}
                placeholder="Ex.: Difratograma DRX — ZnO"
                className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100 dark:focus:border-sky-400"
              />
            </label>

            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Dimensões
              </span>
              <AppSelect
                value={presetIdx}
                onChange={(e) => setPresetIdx(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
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
                className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value={300}>300 DPI ({computePixelDimensions(preset.widthMm, preset.heightMm, 300).widthPx} px)</option>
                <option value={600}>600 DPI ({computePixelDimensions(preset.widthMm, preset.heightMm, 600).widthPx} px)</option>
              </AppSelect>
            </label>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={handleExportSvg}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileCode2 className="h-4 w-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
              Exportar SVG
            </button>

            <button
              type="button"
              disabled={busyAction === 'png'}
              onClick={() => void handleExportPng()}
              className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50 dark:border-sky-500/40 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              <FileImage className="h-4 w-4" aria-hidden="true" />
              {busyAction === 'png' ? 'Gerando PNG…' : `Exportar PNG (${dpi} DPI)`}
            </button>
          </div>
        </section>

        {/* Exportação de Dados CSV & Tabelas */}
        <section className="space-y-3 rounded-lg border border-slate-200/80 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-[#1A2234]/40">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Exportar Dados &amp; Tabela de Picos
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Baixe o difratograma tratado (2θ, bruta, linha de base, corrigida) e a lista de picos em CSV.
            </p>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Formato numérico do CSV
            </span>
            <AppSelect
              value={csvLocale}
              onChange={(e) => setCsvLocale(e.target.value as CsvLocale)}
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            >
              <option value="pt-BR">pt-BR (separador ; e vírgula decimal — Excel Brasil)</option>
              <option value="en-US">en-US (separador , e ponto decimal — Padrão internacional)</option>
            </AppSelect>
          </label>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={result.pointCount === 0}
              onClick={handleExportDiffractogramCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              CSV Difratograma Tratado
            </button>

            <button
              type="button"
              disabled={result.peaks.length === 0}
              onClick={handleExportPeaksCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="h-4 w-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
              CSV Tabela de Picos
            </button>
          </div>

          <div className="flex flex-wrap gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-800">
            <button
              type="button"
              disabled={result.peaks.length === 0}
              onClick={() => void copyWithKey('tsv', buildTsvTable(peaksTableData))}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedKey === 'tsv' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span className="text-emerald-700 dark:text-emerald-300">Copiado!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copiar Word/Excel</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={result.peaks.length === 0}
              onClick={() =>
                void copyWithKey('latex', buildLatexTable(peaksTableData))
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedKey === 'latex' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                  <span className="text-emerald-700 dark:text-emerald-300">Copiado!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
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
