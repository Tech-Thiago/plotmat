/**
 * Dispara o download client-side de um `Blob` no navegador.
 */
export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Normaliza um nome base para uso seguro em nomes de arquivos exportados.
 */
export function sanitizeFileNameBase(
  rawName: string,
  fallback = 'ensaio_tracao',
): string {
  const withoutExt = rawName.replace(/\.[^.]+$/, '');
  const normalized = withoutExt
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return normalized.length > 0 ? normalized : fallback;
}
