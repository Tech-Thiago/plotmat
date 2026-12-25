import {
  Check,
  Copy,
  FileCode2,
  FileImage,
  FileSpreadsheet,
} from 'lucide-react';
import { useState, type RefObject } from 'react';
import {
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
  buildElectrochemComparisonLatex,
  buildElectrochemComparisonTsv,
  buildElectrochemDetailsLatex,
  buildElectrochemDetailsTsv,
  buildElectrochemMaterialsMethodsText,
  buildElectrochemProcessedCsv,
  type ElectrochemComparisonEntry,
  type ElectrochemResult,
} from '../../modules/electrochem/index.ts';
import { AppSelect } from '../ui/index.ts';

export interface ElectrochemExportPanelProps {
  svgRef: RefObject<SVGSVGElement | null>;
  sampleName: string;
  result: ElectrochemResult;
  comparisonEntries?: readonly ElectrochemComparisonEntry[];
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
 * Painel de exportação reprodutível do módulo Corrosão & Eletroquímica:
 * SVG, PNG 300 / 600 DPI, CSV `#`, TSV, LaTeX (`booktabs`) e Materiais e Métodos (pt-BR).
 */
export function ElectrochemExportPanel({
  svgRef,
  sampleName,
  result,
  comparisonEntries = [],
  title,
  onChangeTitle,
}: ElectrochemExportPanelProps) {
  const [presetIdx, setPresetIdx] = useState(2);
  const [dpi, setDpi] = useState<ExportDpi>(600);
  const [csvLocale, setCsvLocale] = useState<CsvLocale>('pt-BR');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const { copiedKey, copyWithKey } = useCopyFeedback<
    'tsv' | 'latex' | 'comp-tsv' | 'comp-latex' | 'methods'
  >(2000);

  const preset = DIMENSION_PRESETS[presetIdx] ?? DIMENSION_PRESETS[2];
  const pixelDims300 = computePixelDimensions(
    preset.widthMm,
    preset.heightMm,
    300,
  );
  const pixelDims600 = computePixelDimensions(
    preset.widthMm,
    preset.heightMm,
    600,
  );
  const pixelDims = dpi === 300 ? pixelDims300 : pixelDims600;
  const baseName = sanitizeFileNameBase(sampleName, 'electrochem');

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

  const handleExportPng = async (targetDpi: ExportDpi) => {
    if (!svgRef.current) return;
    setBusyAction(`png-${targetDpi}`);
    try {
      const dims = computePixelDimensions(
        preset.widthMm,
        preset.heightMm,
        targetDpi,
      );
      await exportPngFile(svgRef.current, {
        widthMm: preset.widthMm,
        heightMm: preset.heightMm,
        dpi: targetDpi,
        fileName: `${baseName}_${result.mode}_${targetDpi}dpi.png`,
      });
      setFeedback({
        type: 'success',
        message: `Figura PNG ${targetDpi} DPI (${dims.widthPx}×${dims.heightPx} px) exportada.`,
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

  const handleExportCsv = () => {
    const content = buildElectrochemProcessedCsv(sampleName, result, csvLocale);
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    triggerBlobDownload(blob, `${baseName}_${result.mode}_tratado.csv`);
    setFeedback({
      type: 'success',
      message: 'CSV com cabeçalho de metadados (#) exportado.',
    });
  };

  const methodsText = buildElectrochemMaterialsMethodsText(sampleName, result);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Figura para publicação */}
        <section className="space-y-3 rounded-lg border border-slate-200/80 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-[#1A2234]/40">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Exportar Figura para Publicação
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Exporta o gráfico em SVG vetorial ou PNG 300 / 600 DPI pronto para
              artigos e relatórios técnicos.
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
                Resolução padrão PNG
              </span>
              <AppSelect
                value={dpi}
                onChange={(e) => setDpi(Number(e.target.value) as ExportDpi)}
                className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
              >
                <option value={300}>
                  300 DPI ({pixelDims300.widthPx}×{pixelDims300.heightPx} px)
                </option>
                <option value={600}>
                  600 DPI ({pixelDims600.widthPx}×{pixelDims600.heightPx} px)
                </option>
              </AppSelect>
            </label>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={handleExportSvg}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <FileImage className="h-3.5 w-3.5" />
              Baixar SVG
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleExportPng(300)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200"
            >
              <FileImage className="h-3.5 w-3.5" />
              PNG 300 DPI ({pixelDims300.widthPx}×{pixelDims300.heightPx})
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleExportPng(600)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200"
            >
              <FileImage className="h-3.5 w-3.5" />
              PNG 600 DPI ({pixelDims600.widthPx}×{pixelDims600.heightPx})
            </button>
          </div>
          <p className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
            Resolução selecionada: {dpi} DPI → {pixelDims.widthPx} ×{' '}
            {pixelDims.heightPx} px.
          </p>
        </section>

        {/* Dados & Tabelas */}
        <section className="space-y-3 rounded-lg border border-slate-200/80 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-[#1A2234]/40">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Dados Tratados & Tabelas Científicas
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              CSV com protocolo reprodutível (`#`), TSV para Word/Excel e LaTeX
              (`booktabs`).
            </p>
          </div>

          <label className="block">
            <span className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-300">
              Padrão numérico do CSV
            </span>
            <AppSelect
              value={csvLocale}
              onChange={(e) => setCsvLocale(e.target.value as CsvLocale)}
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-100"
            >
              <option value="pt-BR">
                Português (Brasil) — delimitador `;`, decimal `,`
              </option>
              <option value="en-US">
                Internacional (US) — delimitador `,`, decimal `.`
              </option>
            </AppSelect>
          </label>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Baixar CSV (#)
            </button>
            <button
              type="button"
              onClick={() =>
                void copyWithKey(
                  'tsv',
                  buildElectrochemDetailsTsv(sampleName, result),
                )
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200"
            >
              {copiedKey === 'tsv' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copiedKey === 'tsv' ? 'Copiado!' : 'Copiar TSV'}
            </button>
            <button
              type="button"
              onClick={() =>
                void copyWithKey(
                  'latex',
                  buildElectrochemDetailsLatex(sampleName, result),
                )
              }
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200"
            >
              {copiedKey === 'latex' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <FileCode2 className="h-3.5 w-3.5" />
              )}
              {copiedKey === 'latex' ? 'Copiado!' : 'Copiar LaTeX'}
            </button>
          </div>

          {comparisonEntries.length >= 2 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-200/80 pt-2.5 dark:border-slate-800">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Tabela Comparativa ({comparisonEntries.length} amostras):
              </span>
              <button
                type="button"
                onClick={() =>
                  void copyWithKey(
                    'comp-tsv',
                    buildElectrochemComparisonTsv(comparisonEntries),
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200"
              >
                {copiedKey === 'comp-tsv' ? 'Copiado!' : 'TSV Comparativo'}
              </button>
              <button
                type="button"
                onClick={() =>
                  void copyWithKey(
                    'comp-latex',
                    buildElectrochemComparisonLatex(comparisonEntries),
                  )
                }
                className="inline-flex cursor-pointer items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200"
              >
                {copiedKey === 'comp-latex' ? 'Copiado!' : 'LaTeX Comparativo'}
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Materiais e Métodos (pt-BR) */}
      <section className="space-y-2 rounded-lg border border-slate-200/80 bg-slate-50/50 p-4 dark:border-slate-800 dark:bg-[#1A2234]/40">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Texto Pronto — Materiais e Métodos (pt-BR)
          </h3>
          <button
            type="button"
            onClick={() => void copyWithKey('methods', methodsText)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200"
          >
            {copiedKey === 'methods' ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copiedKey === 'methods' ? 'Copiado!' : 'Copiar texto'}
          </button>
        </div>
        <p className="rounded-md border border-slate-200/80 bg-white p-3 text-xs leading-relaxed text-slate-700 dark:border-slate-800 dark:bg-[#111827] dark:text-slate-200">
          {methodsText}
        </p>
      </section>

      {feedback && (
        <div
          className={`rounded-md border px-3 py-2 text-xs ${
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
