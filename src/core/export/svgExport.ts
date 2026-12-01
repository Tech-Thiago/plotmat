import { triggerBlobDownload } from './download.ts';

export interface SvgExportOptions {
  /** Largura física alvo em milímetros. */
  widthMm: number;
  /** Altura física alvo em milímetros. */
  heightMm: number;
  /** Cor de fundo inserida na raiz do SVG (padrão: `#ffffff`). */
  backgroundColor?: string;
}

export interface PreparedSvgResult {
  svgElement: SVGSVGElement;
  svgString: string;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

function parseViewBox(svg: SVGSVGElement): [number, number, number, number] {
  const raw = svg.getAttribute('viewBox');
  if (raw) {
    const parts = raw
      .trim()
      .split(/[\s,]+/)
      .map((v) => Number(v));
    if (parts.length === 4 && parts.every((v) => Number.isFinite(v))) {
      return [parts[0], parts[1], parts[2], parts[3]];
    }
  }
  return [0, 0, 760, 450];
}

/**
 * Clona um elemento `<svg>`, remove nós puramente interativos (`data-export-ignore="true"`),
 * injeta dimensões físicas em `mm`, garante `xmlns` e insere fundo sólido opaco como primeiro filho.
 */
export function prepareExportSvg(
  svgElement: SVGSVGElement,
  options: SvgExportOptions,
): PreparedSvgResult {
  const { widthMm, heightMm, backgroundColor = '#ffffff' } = options;
  if (!Number.isFinite(widthMm) || widthMm <= 0 || !Number.isFinite(heightMm) || heightMm <= 0) {
    throw new Error('As dimensões de exportação (largura e altura em mm) devem ser maiores que zero.');
  }

  const clone = svgElement.cloneNode(true) as SVGSVGElement;

  const ignored = clone.querySelectorAll('[data-export-ignore="true"]');
  ignored.forEach((node) => node.remove());

  const existingBg = clone.querySelectorAll('[data-export-bg="true"]');
  existingBg.forEach((node) => node.remove());

  const [vbX, vbY, vbW, vbH] = parseViewBox(clone);
  clone.setAttribute('xmlns', SVG_NS);
  clone.setAttribute('viewBox', `${vbX} ${vbY} ${vbW} ${vbH}`);
  clone.setAttribute('width', `${widthMm}mm`);
  clone.setAttribute('height', `${heightMm}mm`);
  clone.style.width = '';
  clone.style.height = '';
  clone.style.display = 'block';
  clone.style.backgroundColor = backgroundColor;

  const bgRect = clone.ownerDocument.createElementNS(SVG_NS, 'rect');
  bgRect.setAttribute('x', String(vbX));
  bgRect.setAttribute('y', String(vbY));
  bgRect.setAttribute('width', String(vbW));
  bgRect.setAttribute('height', String(vbH));
  bgRect.setAttribute('fill', backgroundColor);
  clone.insertBefore(bgRect, clone.firstChild);

  const serializer = new XMLSerializer();
  const serialized = serializer.serializeToString(clone);
  const svgString = `<?xml version="1.0" encoding="UTF-8"?>\n${serialized}`;

  return { svgElement: clone, svgString };
}

/**
 * Exporta o gráfico SVG vetorial em padrão de publicação com fundo sólido.
 */
export function exportSvgFile(
  svgElement: SVGSVGElement,
  options: SvgExportOptions & { fileName: string },
): void {
  const { svgString } = prepareExportSvg(svgElement, options);
  const finalName = options.fileName.endsWith('.svg')
    ? options.fileName
    : `${options.fileName}.svg`;
  const blob = new Blob([svgString], {
    type: 'image/svg+xml;charset=utf-8',
  });
  triggerBlobDownload(blob, finalName);
}
