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
  buildLuminescenceDeconvolutionCsv,
  buildLuminescenceDetailsTableData,
  buildLuminescenceMaterialsMethodsText,
  buildLuminescenceProcessedCsv,
  type LuminescenceResult,
} from '../../modules/luminescence/index.ts';

export interface LuminescenceExportPanelProps {
  svgRef: RefObject<SVGSVGElement | null>;
  sampleName: string;
  result: LuminescenceResult;
  title: string;
  onChangeTitle: (next: string) => void;
}

const DIMENSION_PRESETS = [
  { id: 'article-1col', label: 'Artigo — 1 coluna (85 × 65 mm)', widthMm: 85, heightMm: 65 },
  { id: 'article-2col', label: 'Artigo — 2 colunas (175 × 110 mm)', widthMm: 175, heightMm: 110 },
  { id: 'abnt-dissertation', label: 'ABNT / Dissertação (150 × 100 mm)', widthMm: 150, heightMm: 100 },
] as const;

/**
 * Painel de exportação reprodutível do módulo de Luminescência:
 * SVG/PNG até 600 DPI, CSV com metadados `#`, Word/Excel, LaTeX e Materiais & Métodos.
 */
export function LuminescenceExportPanel({
  svgRef,
  sampleName,
  result,
  title,
  onChangeTitle,
}: LuminescenceExportPanelProps) {
  const [presetIdx, setPresetIdx] = useState(2);
  const [dpi, setDpi] = useState<ExportDpi>(600);
  const [csvLocale, setCsvLocale] = useState<CsvLocale>('pt-BR');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const { copiedKey, copyWithKey } = useCopyFeedback<'tsv' | 'latex' | 'methods'>(2000);

  const preset = DIMENSION_PRESETS[presetIdx] ?? DIMENSION_PRESETS[2];
  const pixelDims = computePixelDimensions(preset.widthMm, preset.heightMm, dpi);
  const baseName = sanitizeFileNameBase(sampleName, 'luminescencia');

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    try {
      exportSvgFile(svgRef.current, {
        widthMm: preset.widthMm,
        heightMm: preset.heightMm,
        fileName: `${baseName}_${result.mode}.svg`,
      });
      setFeedback({ type: 'success', message: 'Figura vetorial SVG exportada com sucesso.' });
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

  const handleExportProcessedCsv = () => {
    const content = buildLuminescenceProcessedCsv(sampleName, result, csvLocale);
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    triggerBlobDownload(blob, `${baseName}_${result.mode}_tratado.csv`);
    setFeedback({
      type: 'success',
      message: 'CSV com cabeçalho de metadados (#) exportado.',
    });
  };

  const handleExportDeconvCsv = () => {
    const content = buildLuminescenceDeconvolutionCsv(sampleName, result, csvLocale);
    if (!content) return;
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    triggerBlobDownload(blob, `${baseName}_deconvolucao_luminescencia.csv`);
    setFeedback({
      type: 'success',
      message: 'CSV da deconvolução multi-pico exportado.',
    });
  };

  const detailsTable = buildLuminescenceDetailsTableData(sampleName, result);
  const methodsText = buildLuminescenceMaterialsMethodsText(sampleName, result);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="space-y-3 rounded-lg border border-slate-200/80 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-[#1A2234]/40">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Exportar Figura para Publicação
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Exporta o gráfico atual em SVG vetorial ou PNG em até 600 DPI.
            </p>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Título na figura
            </span>
            <input
              type="text"
              value={title}
              onChange={(e) => onChangeTitle(e.target.value)}
              placeholder="Título opcional"
              className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            />
          </label>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
                Dimensão física
              </span>
              <AppSelect
                value={presetIdx}
                onChange={(e) => setPresetIdx(Number(e.target.value))}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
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
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value={300}>300 DPI</option>
                <option value={600}>600 DPI (Artigo)</option>
              </AppSelect>
            </label>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={handleExportSvg}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              Baixar SVG
            </button>
            <button
              type="button"
              disabled={busyAction === 'png'}
              onClick={() => void handleExportPng()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileImage className="h-3.5 w-3.5" />
              {busyAction === 'png' ? 'Gerando...' : `Baixar PNG (${dpi} DPI)`}
            </button>
          </div>
        </section>

        <section className="space-y-3 rounded-lg border border-slate-200/80 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-[#1A2234]/40">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Dados Reprodutíveis & Tabelas
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                CSV com metadados `#`, Word/Excel, LaTeX e texto técnico.
              </p>
            </div>
            <AppSelect
              value={csvLocale}
              onChange={(e) => setCsvLocale(e.target.value as CsvLocale)}
              className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-800 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200"
            >
              <option value="pt-BR">CSV pt-BR (; / ,)</option>
              <option value="en-US">CSV en-US (, / .)</option>
            </AppSelect>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportProcessedCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              CSV Tratado (# metadados)
            </button>
            {result.spectrum?.deconvolution && (
              <button
                type="button"
                onClick={handleExportDeconvCsv}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                CSV Deconvolução
              </button>
            )}
            <button
              type="button"
              onClick={() => copyWithKey('tsv', buildTsvTable(detailsTable))}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedKey === 'tsv' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copiar Word / Excel
            </button>
            <button
              type="button"
              onClick={() => copyWithKey('latex', buildLatexTable(detailsTable))}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedKey === 'latex' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              Copiar LaTeX
            </button>
          </div>

          <div className="rounded-md border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-[#111827]">
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                Materiais e Métodos (pronto para artigo)
              </span>
              <button
                type="button"
                onClick={() => copyWithKey('methods', methodsText)}
                className="inline-flex items-center gap-1 rounded bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
              >
                {copiedKey === 'methods' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedKey === 'methods' ? 'Copiado!' : 'Copiar Materiais e Métodos'}
              </button>
            </div>
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              {methodsText}
            </p>
          </div>
        </section>
      </div>

      {feedback && (
        <div
          className={`rounded-md border px-3 py-2 text-xs font-medium ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300'
          }`}
        >
          {feedback.message}
        </div>
      )}
    </div>
  );
}
