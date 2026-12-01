import { prepareExportSvg } from './svgExport.ts';

export interface PdfExportOptions {
  widthMm: number;
  heightMm: number;
  fileName: string;
  backgroundColor?: string;
}

/**
 * Converte o gráfico SVG em documento PDF vetorial com dimensões físicas exatas
 * em milímetros usando `jsPDF` + `svg2pdf.js` (carregados sob demanda).
 */
export async function exportPdfFile(
  svgElement: SVGSVGElement,
  options: PdfExportOptions,
): Promise<void> {
  const { widthMm, heightMm, fileName, backgroundColor = '#ffffff' } = options;
  const { svgElement: prepared } = prepareExportSvg(svgElement, {
    widthMm,
    heightMm,
    backgroundColor,
  });

  const [{ jsPDF }, { svg2pdf }] = await Promise.all([
    import('jspdf'),
    import('svg2pdf.js'),
  ]);

  const orientation = widthMm >= heightMm ? 'landscape' : 'portrait';
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: [widthMm, heightMm],
  });

  await svg2pdf(prepared, doc, {
    x: 0,
    y: 0,
    width: widthMm,
    height: heightMm,
  });

  const finalName = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  doc.save(finalName);
}
