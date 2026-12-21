import { AppSelect } from '../ui/index.ts';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
} from 'lucide-react';
import { useState, type RefObject } from 'react';
import {
  buildLatexTable,
  buildTsvTable,
  computePixelDimensions,
  exportBatchResultsJsonFile,
  exportPdfFile,
  exportPngFile,
  exportProcessedDataCsvFile,
  exportReplicatesSummaryCsvFile,
  exportResultsJsonFile,
  exportResultsSummaryCsvFile,
  exportSvgFile,
  sanitizeFileNameBase,
  type BatchSpecimenExportItem,
  type CsvLocale,
  type ExportDpi,
  type ExportMeta,
} from '../../core/export/index.ts';
import { useCopyFeedback } from '../../hooks/useCopyFeedback.ts';
import {
  buildReplicatesTensileTableData,
  buildSingleTensileTableData,
  type TensileParams,
  type TensileResult,
} from '../../modules/tensile/index.ts';
import { DecimalInput } from '../upload/DecimalInput.tsx';

export type DimensionPresetId =
  | 'article-1col'
  | 'article-2col'
  | 'abnt-dissertation'
  | 'custom';

export interface PublicationPlotConfig {
  presetId: DimensionPresetId;
  widthMm: number;
  heightMm: number;
  fontSizePt: number;
  title: string;
  legendLabel: string;
  dpi: ExportDpi;
  csvLocale: CsvLocale;
}

export const DEFAULT_PUBLICATION_CONFIG: PublicationPlotConfig = {
  presetId: 'abnt-dissertation',
  widthMm: 150,
  heightMm: 100,
  fontSizePt: 10,
  title: '',
  legendLabel: '',
  dpi: 600,
  csvLocale: 'pt-BR',
};

const DIMENSION_PRESETS: ReadonlyArray<{
  id: Exclude<DimensionPresetId, 'custom'>;
  label: string;
  widthMm: number;
  heightMm: number;
}> = [
  { id: 'article-1col', label: 'Artigo — 1 coluna (85 × 65 mm)', widthMm: 85, heightMm: 65 },
  { id: 'article-2col', label: 'Artigo — 2 colunas (175 × 110 mm)', widthMm: 175, heightMm: 110 },
  { id: 'abnt-dissertation', label: 'ABNT / Dissertação (150 × 100 mm)', widthMm: 150, heightMm: 100 },
];

export interface ExportPanelProps {
  svgRef: RefObject<SVGSVGElement | null>;
  result: TensileResult;
  params: TensileParams;
  meta: ExportMeta;
  batchSpecimens?: readonly BatchSpecimenExportItem[];
  config: PublicationPlotConfig;
  onChangeConfig: (next: PublicationPlotConfig) => void;
}

const INPUT_CLS =
  'w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm leading-snug text-slate-900 focus:border-blue-600 focus:outline-none dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:focus:border-sky-400';

/**
 * Painel de exportação científica para figuras (PNG 300/600 DPI, SVG, PDF vetorial)
 * e dados/resultados estruturados (CSV pt-BR/en-US e JSON).
 */
export function ExportPanel({
  svgRef,
  result,
  params,
  meta,
  batchSpecimens,
  config,
  onChangeConfig,
}: ExportPanelProps) {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [tableScope, setTableScope] = useState<'replicates' | 'single'>('replicates');
  const [showLatexPreview, setShowLatexPreview] = useState(false);
  const { copiedKey, copyWithKey } = useCopyFeedback<'table-latex' | 'table-tsv'>(
    2000,
  );
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const safeWidthMm =
    Number.isFinite(config.widthMm) && config.widthMm > 0 ? config.widthMm : 150;
  const safeHeightMm =
    Number.isFinite(config.heightMm) && config.heightMm > 0 ? config.heightMm : 100;

  const pixelDims = computePixelDimensions(safeWidthMm, safeHeightMm, config.dpi);
  const baseName = sanitizeFileNameBase(meta.sampleName || meta.fileName);

  const showSuccess = (message: string) => {
    setFeedback({ type: 'success', message });
  };

  const showError = (err: unknown) => {
    setFeedback({
      type: 'error',
      message:
        err instanceof Error
          ? err.message
          : 'Erro inesperado durante a exportação.',
    });
  };

  const handlePresetChange = (presetId: DimensionPresetId) => {
    if (presetId === 'custom') {
      onChangeConfig({ ...config, presetId: 'custom' });
      return;
    }
    const found = DIMENSION_PRESETS.find((p) => p.id === presetId);
    if (!found) return;
    onChangeConfig({
      ...config,
      presetId: found.id,
      widthMm: found.widthMm,
      heightMm: found.heightMm,
    });
  };

  const handleExportSvg = () => {
    const svg = svgRef.current;
    if (!svg) {
      showError(new Error('Gráfico SVG indisponível para exportação.'));
      return;
    }
    try {
      exportSvgFile(svg, {
        widthMm: safeWidthMm,
        heightMm: safeHeightMm,
        fileName: `${baseName}_figura.svg`,
      });
      showSuccess(`Figura vetorial SVG salva (${safeWidthMm} × ${safeHeightMm} mm).`);
    } catch (err) {
      showError(err);
    }
  };

  const handleExportPng = async () => {
    const svg = svgRef.current;
    if (!svg) {
      showError(new Error('Gráfico SVG indisponível para exportação.'));
      return;
    }
    setBusyAction('png');
    try {
      const dims = await exportPngFile(svg, {
        widthMm: safeWidthMm,
        heightMm: safeHeightMm,
        dpi: config.dpi,
        fileName: `${baseName}_${config.dpi}dpi.png`,
      });
      showSuccess(
        `Imagem PNG salva em ${dims.widthPx} × ${dims.heightPx} px (${config.dpi} DPI).`,
      );
    } catch (err) {
      showError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportPdf = async () => {
    const svg = svgRef.current;
    if (!svg) {
      showError(new Error('Gráfico SVG indisponível para exportação.'));
      return;
    }
    setBusyAction('pdf');
    try {
      await exportPdfFile(svg, {
        widthMm: safeWidthMm,
        heightMm: safeHeightMm,
        fileName: `${baseName}_figura.pdf`,
      });
      showSuccess(`PDF vetorial salvo (${safeWidthMm} × ${safeHeightMm} mm).`);
    } catch (err) {
      showError(err);
    } finally {
      setBusyAction(null);
    }
  };

  const handleExportProcessedCsv = () => {
    try {
      exportProcessedDataCsvFile(result, {
        locale: config.csvLocale,
        fileName: `${baseName}_curva_tratada.csv`,
      });
      showSuccess(`Curva tratada exportada (${config.csvLocale}).`);
    } catch (err) {
      showError(err);
    }
  };

  const handleExportSummaryCsv = () => {
    try {
      exportResultsSummaryCsvFile(result, meta, {
        locale: config.csvLocale,
        fileName: `${baseName}_resultados.csv`,
      });
      showSuccess(`Tabela de resultados exportada (${config.csvLocale}).`);
    } catch (err) {
      showError(err);
    }
  };

  const handleExportJson = () => {
    try {
      exportResultsJsonFile(
        result,
        params,
        { ...meta, exportedAt: new Date().toISOString() },
        `${baseName}_relatorio.json`,
      );
      showSuccess('Relatório completo JSON salvo.');
    } catch (err) {
      showError(err);
    }
  };

  const hasBatch = Boolean(batchSpecimens && batchSpecimens.length >= 2);
  const includedBatchCount = batchSpecimens
    ? batchSpecimens.filter((s) => s.includeInStats).length
    : 0;
  const canUseReplicatesTable = includedBatchCount >= 2;
  const effectiveTableScope =
    canUseReplicatesTable && tableScope === 'replicates'
      ? 'replicates'
      : 'single';

  const articleTableData =
    effectiveTableScope === 'replicates' && batchSpecimens
      ? buildReplicatesTensileTableData(batchSpecimens)
      : buildSingleTensileTableData(meta.sampleName || meta.fileName, result, {
          yieldOffset: params.yieldOffset,
          smoothingEnabled: params.smoothing.enabled,
        });

  const articleLatexCode = buildLatexTable(articleTableData);
  const articleTsvCode = buildTsvTable(articleTableData);

  const handleExportReplicatesCsv = () => {
    if (!batchSpecimens || batchSpecimens.length < 2) return;
    try {
      exportReplicatesSummaryCsvFile(batchSpecimens, {
        locale: config.csvLocale,
        fileName: 'plotmat_comparativo_estatistica.csv',
      });
      showSuccess(
        `Comparativo e estatística de ${batchSpecimens.length} amostras exportados (${config.csvLocale}).`,
      );
    } catch (err) {
      showError(err);
    }
  };

  const handleExportBatchJson = () => {
    if (!batchSpecimens || batchSpecimens.length < 2) return;
    try {
      exportBatchResultsJsonFile(
        batchSpecimens,
        'plotmat_relatorio_lote.json',
      );
      showSuccess(
        `Relatório consolidado JSON do lote (${batchSpecimens.length} amostras) salvo.`,
      );
    } catch (err) {
      showError(err);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Ajustes aplicados à figura exportada e à pré-visualização acima
        </span>
        <span className="tabular-nums text-xs font-medium text-slate-600 dark:text-slate-300">
          Saída PNG: {pixelDims.widthPx} × {pixelDims.heightPx} px ({config.dpi} DPI)
        </span>
      </div>

      {/* Presets e dimensões */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
        <label className="block xl:col-span-2">
          <span className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Formato / Dimensões da figura
          </span>
          <AppSelect
            value={config.presetId}
            onChange={(e) => handlePresetChange(e.target.value as DimensionPresetId)}
            className={INPUT_CLS}
          >
            {DIMENSION_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
            <option value="custom">Personalizado (mm)</option>
          </AppSelect>
        </label>

        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Largura (mm)
          </span>
          <DecimalInput
            value={config.widthMm}
            decimals={1}
            ariaLabel="Largura da figura em milímetros"
            onValueChange={(widthMm) => {
              if (widthMm > 0) {
                onChangeConfig({ ...config, presetId: 'custom', widthMm });
              }
            }}
            className="w-full"
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Altura (mm)
          </span>
          <DecimalInput
            value={config.heightMm}
            decimals={1}
            ariaLabel="Altura da figura em milímetros"
            onValueChange={(heightMm) => {
              if (heightMm > 0) {
                onChangeConfig({ ...config, presetId: 'custom', heightMm });
              }
            }}
            className="w-full"
          />
        </label>
      </div>

      {/* Título, legenda, fonte, DPI e padrão CSV */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <label className="block xl:col-span-2">
          <span className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Título opcional do gráfico (vazio oculta)
          </span>
          <input
            type="text"
            value={config.title}
            placeholder={meta.sampleName || 'Sem título'}
            onChange={(e) =>
              onChangeConfig({ ...config, title: e.target.value })
            }
            className={INPUT_CLS}
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Texto da legenda (curva)
          </span>
          <input
            type="text"
            value={config.legendLabel}
            placeholder={
              params.smoothing.enabled
                ? 'Curva suavizada (SG)'
                : 'Curva experimental'
            }
            onChange={(e) =>
              onChangeConfig({ ...config, legendLabel: e.target.value })
            }
            className={INPUT_CLS}
          />
        </label>

        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Fonte (pt) · DPI PNG
          </span>
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="number"
              min={8}
              max={14}
              step={1}
              value={config.fontSizePt}
              aria-label="Tamanho da fonte em pontos"
              onChange={(e) => {
                const n = Number.parseInt(e.target.value, 10);
                if (Number.isFinite(n)) {
                  onChangeConfig({
                    ...config,
                    fontSizePt: Math.max(8, Math.min(14, n)),
                  });
                }
              }}
              className="w-full tabular-nums rounded-md border border-slate-300 bg-white px-2.5 py-2 text-sm leading-snug text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
            />
            <AppSelect
              value={config.dpi}
              aria-label="Resolução PNG em DPI"
              onChange={(e) =>
                onChangeConfig({
                  ...config,
                  dpi: Number(e.target.value) === 300 ? 300 : 600,
                })
              }
              className="w-full tabular-nums rounded-md border border-slate-300 bg-white px-2 py-2 text-sm leading-snug text-slate-900 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100"
            >
              <option value={300}>300 DPI</option>
              <option value={600}>600 DPI</option>
            </AppSelect>
          </div>
        </label>

        <label className="block">
          <span className="mb-1 block text-[13px] font-medium text-slate-600 dark:text-slate-300">
            Padrão CSV
          </span>
          <AppSelect
            value={config.csvLocale}
            onChange={(e) =>
              onChangeConfig({
                ...config,
                csvLocale: e.target.value as CsvLocale,
              })
            }
            className={INPUT_CLS}
          >
            <option value="pt-BR">Excel pt-BR (; e ,)</option>
            <option value="en-US">Internacional (, e .)</option>
          </AppSelect>
        </label>
      </div>

      {/* Grupos de botões de download */}
      <div className="grid grid-cols-1 gap-4 border-t border-slate-200/80 pt-3.5 lg:grid-cols-2 dark:border-slate-800">
        <div className="space-y-2">
          <span className="block text-[13px] font-semibold text-slate-600 dark:text-slate-300">
            Figura para publicação
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleExportPng()}
              className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-sm leading-snug font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-50 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              <FileImage className="h-4 w-4" aria-hidden="true" />
              {busyAction === 'png' ? 'Gerando PNG...' : `PNG (${config.dpi} DPI)`}
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleExportSvg}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm leading-snug font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <FileCode2 className="h-4 w-4 text-slate-600 dark:text-slate-300" aria-hidden="true" />
              SVG
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleExportPdf()}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm leading-snug font-medium text-slate-800 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <FileText className="h-4 w-4 text-slate-600 dark:text-slate-300" aria-hidden="true" />
              {busyAction === 'pdf' ? 'Gerando PDF...' : 'PDF (vetorial)'}
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <span className="block text-[13px] font-semibold text-slate-600 dark:text-slate-300">
            {hasBatch ? 'Dados e Resultados (amostra ativa)' : 'Dados e Resultados'}
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportProcessedCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm leading-snug font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              Curva tratada (CSV)
            </button>

            <button
              type="button"
              onClick={handleExportSummaryCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm leading-snug font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <Download className="h-4 w-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
              Tabela de resultados (CSV)
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm leading-snug font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <FileCode2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />
              Relatório completo (JSON)
            </button>
          </div>
        </div>
      </div>

      {hasBatch && batchSpecimens && (
        <div className="space-y-2 border-t border-slate-200/80 pt-3.5 dark:border-slate-800">
          <span className="block text-[13px] font-semibold text-slate-600 dark:text-slate-300">
            Lote & Estatística Comparativa ({batchSpecimens.length} amostras)
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleExportReplicatesCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-50/70 px-3.5 py-2 text-sm leading-snug font-medium text-emerald-900 transition-colors hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/40 dark:text-emerald-200 dark:hover:bg-emerald-900/50"
            >
              <FileSpreadsheet className="h-4 w-4 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              Comparativo + Estatística (CSV)
            </button>

            <button
              type="button"
              onClick={handleExportBatchJson}
              className="inline-flex items-center gap-1.5 rounded-md border border-indigo-300 bg-indigo-50/70 px-3.5 py-2 text-sm leading-snug font-medium text-indigo-900 transition-colors hover:bg-indigo-100 dark:border-indigo-800/70 dark:bg-indigo-950/40 dark:text-indigo-200 dark:hover:bg-indigo-900/50"
            >
              <FileCode2 className="h-4 w-4 text-indigo-700 dark:text-indigo-400" aria-hidden="true" />
              Relatório do lote (JSON)
            </button>
          </div>
        </div>
      )}

      {/* Tabela pronta para Artigo / TCC */}
      <div className="space-y-3 border-t border-slate-200/80 pt-3.5 dark:border-slate-800">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[13px] font-semibold text-slate-700 dark:text-slate-200">
            Tabela pronta para Artigo / TCC
          </span>
          {canUseReplicatesTable && (
            <div className="inline-flex rounded-md border border-slate-200 bg-slate-100 p-0.5 dark:border-slate-700 dark:bg-[#1A2234]">
              <button
                type="button"
                onClick={() => setTableScope('replicates')}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  effectiveTableScope === 'replicates'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                }`}
              >
                Resumo estatístico do lote
              </button>
              <button
                type="button"
                onClick={() => setTableScope('single')}
                className={`rounded px-2.5 py-1 text-xs font-medium transition-colors ${
                  effectiveTableScope === 'single'
                    ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                }`}
              >
                Amostra ativa
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void copyWithKey('table-latex', articleLatexCode)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm leading-snug font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:hover:bg-slate-800"
          >
            {copiedKey === 'table-latex' ? (
              <>
                <Check
                  className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span className="text-emerald-700 dark:text-emerald-300">
                  Copiado!
                </span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 text-slate-600 dark:text-slate-300" aria-hidden="true" />
                <span>Copiar LaTeX (booktabs)</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => void copyWithKey('table-tsv', articleTsvCode)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm leading-snug font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#1A2234] dark:text-slate-100 dark:hover:bg-slate-800"
          >
            {copiedKey === 'table-tsv' ? (
              <>
                <Check
                  className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <span className="text-emerald-700 dark:text-emerald-300">
                  Copiado!
                </span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 text-slate-600 dark:text-slate-300" aria-hidden="true" />
                <span>Copiar Word / Excel (TSV)</span>
              </>
            )}
          </button>

          <button
            type="button"
            aria-expanded={showLatexPreview}
            onClick={() => setShowLatexPreview((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-300 dark:hover:bg-slate-800"
          >
            {showLatexPreview ? (
              <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>Visualizar código LaTeX</span>
          </button>
        </div>

        {showLatexPreview && (
          <pre className="overflow-x-auto rounded-md border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-[#0B0F19] dark:text-slate-200">
            <code>{articleLatexCode}</code>
          </pre>
        )}
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-md border px-3.5 py-2 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200'
              : 'border-red-200 bg-red-50 text-red-900 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-200'
          }`}
        >
          {feedback.message}
        </div>
      )}
    </div>
  );
}
