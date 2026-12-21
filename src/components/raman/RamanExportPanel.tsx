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
  buildRamanCsvMetadataHeader,
  buildRamanDeconvolutionCsv,
  buildRamanMaterialsMethodsText,
  buildRamanPeaksTableData,
  buildRamanSummaryTableData,
  type RamanResult,
} from '../../modules/raman/index.ts';

export interface RamanExportPanelProps {
  svgRef: RefObject<SVGSVGElement | null>;
  sampleName: string;
  result: RamanResult;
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
 * Painel de exportação do módulo Raman: figura vetorial SVG, PNG (300/600 DPI),
 * CSV do espectro tratado, CSV da tabela de picos e cópia Word/Excel / LaTeX.
 */
export function RamanExportPanel({
  svgRef,
  sampleName,
  result,
  title,
  onChangeTitle,
}: RamanExportPanelProps) {
  const [presetIdx, setPresetIdx] = useState(2);
  const [dpi, setDpi] = useState<ExportDpi>(600);
  const [csvLocale, setCsvLocale] = useState<CsvLocale>('pt-BR');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const { copiedKey, copyWithKey } = useCopyFeedback<
    'tsv' | 'latex' | 'summary-tsv' | 'methods'
  >(2000);

  const preset = DIMENSION_PRESETS[presetIdx] ?? DIMENSION_PRESETS[2];
  const pixelDims = computePixelDimensions(preset.widthMm, preset.heightMm, dpi);
  const baseName = sanitizeFileNameBase(sampleName, 'espectro_raman');

  const handleExportSvg = () => {
    if (!svgRef.current) return;
    try {
      exportSvgFile(svgRef.current, {
        widthMm: preset.widthMm,
        heightMm: preset.heightMm,
        fileName: `${baseName}_raman.svg`,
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
        fileName: `${baseName}_raman_${dpi}dpi.png`,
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

  const handleExportSpectrumCsv = () => {
    const sep = csvLocale === 'pt-BR' ? ';' : ',';
    const header =
      csvLocale === 'pt-BR'
        ? [
            'Deslocamento Raman (cm-1)',
            'Intensidade bruta',
            'Intensidade suavizada',
            'Linha de base',
            'Intensidade processada',
          ].join(sep)
        : [
            'Raman Shift (cm-1)',
            'Raw intensity',
            'Smoothed intensity',
            'Baseline',
            'Processed intensity',
          ].join(sep);

    const metaLines = buildRamanCsvMetadataHeader(sampleName, result, csvLocale);
    const lines = [...metaLines, header];
    for (let i = 0; i < result.pointCount; i += 1) {
      lines.push(
        [
          formatNum(result.shiftCm1[i], 3),
          formatNum(result.rawIntensity[i], 4),
          formatNum(result.smoothedIntensity[i], 4),
          formatNum(result.baseline[i], 4),
          formatNum(result.processedIntensity[i], 6),
        ].join(sep),
      );
    }

    const content =
      csvLocale === 'pt-BR'
        ? `\uFEFF${lines.join('\r\n')}\r\n`
        : `${lines.join('\r\n')}\r\n`;
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    triggerBlobDownload(blob, `${baseName}_raman_tratado.csv`);
    setFeedback({
      type: 'success',
      message: 'CSV do espectro Raman tratado exportado.',
    });
  };

  const handleExportPeaksCsv = () => {
    const sep = csvLocale === 'pt-BR' ? ';' : ',';
    const header =
      csvLocale === 'pt-BR'
        ? [
            '#',
            'Deslocamento Raman (cm-1)',
            'Intensidade',
            'Int. Relativa (%)',
            'Proeminencia (%)',
            'FWHM (cm-1)',
            'Area aproximada',
            'Atribuicao provavel',
          ].join(sep)
        : [
            '#',
            'Raman Shift (cm-1)',
            'Intensity',
            'Relative intensity (%)',
            'Prominence (%)',
            'FWHM (cm-1)',
            'Approx. area',
            'Suggested assignment',
          ].join(sep);

    const metaLines = buildRamanCsvMetadataHeader(sampleName, result, csvLocale);
    const lines = [...metaLines, header];
    result.peaks.forEach((p, idx) => {
      const assignment = p.suggestedAssignments
        .slice(0, 2)
        .map((a) => a.band)
        .join(' | ');
      lines.push(
        [
          String(idx + 1),
          formatNum(p.shiftCm1, 2),
          formatNum(p.intensity, 5),
          formatNum(p.relativeIntensityPct, 2),
          formatNum(p.prominencePct, 2),
          formatNum(p.fwhmCm1, 2),
          formatNum(p.area, 4),
          assignment,
        ].join(sep),
      );
    });

    // Metadados de laser e L_a (Cançado) ao final do CSV de picos
    if (result.resolvedParams.laserWavelengthNm !== null || result.peakRatio) {
      lines.push('');
      if (result.resolvedParams.laserWavelengthNm !== null) {
        lines.push(
          [
            csvLocale === 'pt-BR' ? 'Laser (nm)' : 'Laser wavelength (nm)',
            formatNum(result.resolvedParams.laserWavelengthNm, 1),
          ].join(sep),
        );
      }
      if (result.peakRatio) {
        lines.push(
          [
            `${csvLocale === 'pt-BR' ? 'Razao I1/I2' : 'Ratio I1/I2'} (${result.peakRatio.peak1Label}/${result.peakRatio.peak2Label})`,
            formatNum(result.peakRatio.intensityRatio, 4),
          ].join(sep),
        );
        lines.push(
          [
            `${csvLocale === 'pt-BR' ? 'Razao A1/A2' : 'Ratio A1/A2'} (${result.peakRatio.peak1Label}/${result.peakRatio.peak2Label})`,
            formatNum(result.peakRatio.areaRatio, 4),
          ].join(sep),
        );
        if (result.peakRatio.crystalliteSizeLaNm !== null) {
          lines.push(
            [
              csvLocale === 'pt-BR' ? 'La Cancado (nm)' : 'Cancado La (nm)',
              formatNum(result.peakRatio.crystalliteSizeLaNm, 2),
            ].join(sep),
          );
        }
      }
    }

    const content =
      csvLocale === 'pt-BR'
        ? `\uFEFF${lines.join('\r\n')}\r\n`
        : `${lines.join('\r\n')}\r\n`;
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    triggerBlobDownload(blob, `${baseName}_picos_raman.csv`);
    setFeedback({
      type: 'success',
      message: 'CSV da tabela de picos Raman exportado.',
    });
  };

  const handleExportDeconvolutionCsv = () => {
    const content = buildRamanDeconvolutionCsv(sampleName, result, csvLocale);
    if (!content) return;
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    triggerBlobDownload(blob, `${baseName}_deconvolucao_raman.csv`);
    setFeedback({
      type: 'success',
      message: 'CSV completo da deconvolução multi-pico exportado.',
    });
  };

  const peaksTableData = buildRamanPeaksTableData(sampleName, result);
  const summaryTableData = buildRamanSummaryTableData(sampleName, result);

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
              Exporta o espectro Raman atual em SVG vetorial ou PNG de alta
              resolução.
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
                placeholder="Ex.: Espectro Raman — Óxido de Grafeno Reduzido"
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
                <option value={300}>
                  300 DPI (
                  {
                    computePixelDimensions(preset.widthMm, preset.heightMm, 300)
                      .widthPx
                  }{' '}
                  px)
                </option>
                <option value={600}>
                  600 DPI (
                  {
                    computePixelDimensions(preset.widthMm, preset.heightMm, 600)
                      .widthPx
                  }{' '}
                  px)
                </option>
              </AppSelect>
            </label>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={handleExportSvg}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileCode2
                className="h-4 w-4 text-blue-600 dark:text-sky-400"
                aria-hidden="true"
              />
              Exportar SVG
            </button>

            <button
              type="button"
              disabled={busyAction === 'png'}
              onClick={() => void handleExportPng()}
              className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-600 px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50 dark:border-sky-500/40 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              <FileImage className="h-4 w-4" aria-hidden="true" />
              {busyAction === 'png'
                ? 'Gerando PNG…'
                : `Exportar PNG (${dpi} DPI)`}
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
              Baixe o espectro tratado (Δν̃, bruta, suavizada, linha de base e
              corrigida) e a lista de picos em CSV.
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
              <option value="pt-BR">
                pt-BR (separador ; e vírgula decimal — Excel Brasil)
              </option>
              <option value="en-US">
                en-US (separador , e ponto decimal — Padrão internacional)
              </option>
            </AppSelect>
          </label>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={result.pointCount === 0}
              onClick={handleExportSpectrumCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet
                className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              CSV Espectro Tratado
            </button>

            <button
              type="button"
              disabled={result.peaks.length === 0}
              onClick={handleExportPeaksCsv}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <FileSpreadsheet
                className="h-4 w-4 text-blue-600 dark:text-sky-400"
                aria-hidden="true"
              />
              CSV Tabela de Picos
            </button>

            {result.deconvolution && (
              <button
                type="button"
                onClick={handleExportDeconvolutionCsv}
                className="inline-flex items-center gap-1.5 rounded-md border border-teal-300 bg-teal-50/70 px-3 py-2 text-xs font-semibold text-teal-800 transition-colors hover:bg-teal-100 dark:border-teal-800 dark:bg-teal-950/40 dark:text-teal-300 dark:hover:bg-teal-900/50"
              >
                <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
                CSV Deconvolução
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2 border-t border-slate-200/80 pt-3 dark:border-slate-800">
            <button
              type="button"
              disabled={result.peaks.length === 0}
              onClick={() =>
                void copyWithKey('tsv', buildTsvTable(peaksTableData))
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedKey === 'tsv' ? (
                <>
                  <Check
                    className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span className="text-emerald-700 dark:text-emerald-300">
                    Copiado!
                  </span>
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
                  <Check
                    className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span className="text-emerald-700 dark:text-emerald-300">
                    Copiado!
                  </span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copiar LaTeX</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                void copyWithKey(
                  'summary-tsv',
                  buildTsvTable(summaryTableData),
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-[#111827] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {copiedKey === 'summary-tsv' ? (
                <>
                  <Check
                    className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span className="text-emerald-700 dark:text-emerald-300">
                    Copiado!
                  </span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copiar Resumo (λ / L_a)</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                void copyWithKey(
                  'methods',
                  buildRamanMaterialsMethodsText(sampleName, result),
                )
              }
              className="inline-flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50/70 px-2.5 py-1.5 text-xs font-semibold text-blue-800 transition-colors hover:bg-blue-100 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300 dark:hover:bg-sky-900/50"
            >
              {copiedKey === 'methods' ? (
                <>
                  <Check
                    className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <span className="text-emerald-700 dark:text-emerald-300">
                    Copiado!
                  </span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copiar Materiais e Métodos</span>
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
