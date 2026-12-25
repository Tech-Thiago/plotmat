import { triggerBlobDownload } from './download.ts';
import { injectPngPhysChunk } from './pngDpi.ts';
import { prepareExportSvg } from './svgExport.ts';

export type ExportDpi = 300 | 600;

export interface PixelDimensions {
  widthPx: number;
  heightPx: number;
}

export interface PngExportOptions {
  widthMm: number;
  heightMm: number;
  dpi: ExportDpi;
  fileName: string;
  backgroundColor?: string;
}

const MM_PER_INCH = 25.4;

/**
 * Converte dimensões físicas em milímetros para pixels exatos na resolução DPI informada.
 */
export function computePixelDimensions(
  widthMm: number,
  heightMm: number,
  dpi: number,
): PixelDimensions {
  if (
    !Number.isFinite(widthMm) ||
    widthMm <= 0 ||
    !Number.isFinite(heightMm) ||
    heightMm <= 0 ||
    !Number.isFinite(dpi) ||
    dpi <= 0
  ) {
    throw new Error(
      'Largura, altura e DPI devem ser números finitos maiores que zero.',
    );
  }

  return {
    widthPx: Math.round((widthMm / MM_PER_INCH) * dpi),
    heightPx: Math.round((heightMm / MM_PER_INCH) * dpi),
  };
}

/**
 * Rasteriza o SVG em `<canvas>` na resolução exata (300 ou 600 DPI) com fundo branco
 * e dispara o download do arquivo `.png`.
 */
export async function exportPngFile(
  svgElement: SVGSVGElement,
  options: PngExportOptions,
): Promise<PixelDimensions> {
  const { widthMm, heightMm, dpi, fileName, backgroundColor = '#ffffff' } = options;
  const dims = computePixelDimensions(widthMm, heightMm, dpi);

  const { svgElement: prepared } = prepareExportSvg(svgElement, {
    widthMm,
    heightMm,
    backgroundColor,
  });

  prepared.setAttribute('width', String(dims.widthPx));
  prepared.setAttribute('height', String(dims.heightPx));

  const serialized = new XMLSerializer().serializeToString(prepared);
  const svgBlob = new Blob([serialized], {
    type: 'image/svg+xml;charset=utf-8',
  });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () =>
        reject(new Error('Falha ao rasterizar a imagem SVG para PNG.'));
      image.src = svgUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = dims.widthPx;
    canvas.height = dims.heightPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Contexto 2D do canvas indisponível neste navegador.');
    }

    ctx.fillStyle = backgroundColor;
    ctx.fillRect(0, 0, dims.widthPx, dims.heightPx);
    ctx.drawImage(img, 0, 0, dims.widthPx, dims.heightPx);

    const rawPngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Falha ao codificar imagem PNG no canvas.'));
        },
        'image/png',
      );
    });

    const rawBytes = new Uint8Array(await rawPngBlob.arrayBuffer());
    const bytesWithPhys = injectPngPhysChunk(rawBytes, dpi);
    const copy = new Uint8Array(bytesWithPhys.length);
    copy.set(bytesWithPhys);
    const pngBlob = new Blob([copy.buffer], { type: 'image/png' });

    const finalName = fileName.endsWith('.png') ? fileName : `${fileName}.png`;
    triggerBlobDownload(pngBlob, finalName);
    return dims;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}
