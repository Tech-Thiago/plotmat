const PNG_SIGNATURE = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);
const METERS_PER_INCH = 0.0254;

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

/**
 * Calcula CRC32 IEEE 802.3 (polinômio 0xEDB88320) sobre um buffer de bytes.
 */
export function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) |
      (bytes[offset + 1] << 16) |
      (bytes[offset + 2] << 8) |
      bytes[offset + 3]) >>>
    0
  );
}

function writeUint32BE(target: Uint8Array, offset: number, value: number): void {
  const v = value >>> 0;
  target[offset] = (v >>> 24) & 0xff;
  target[offset + 1] = (v >>> 16) & 0xff;
  target[offset + 2] = (v >>> 8) & 0xff;
  target[offset + 3] = v & 0xff;
}

function buildPhysChunk(dpi: number): Uint8Array {
  if (!Number.isFinite(dpi) || dpi <= 0) {
    throw new Error('O valor de DPI deve ser um número finito maior que zero.');
  }
  const pixelsPerMeter = Math.round(dpi / METERS_PER_INCH);

  // 4 bytes length + 4 bytes type ('pHYs') + 9 bytes data + 4 bytes CRC = 21 bytes
  const chunk = new Uint8Array(21);
  writeUint32BE(chunk, 0, 9);
  chunk[4] = 0x70; // 'p'
  chunk[5] = 0x48; // 'H'
  chunk[6] = 0x59; // 'Y'
  chunk[7] = 0x73; // 's'
  writeUint32BE(chunk, 8, pixelsPerMeter);
  writeUint32BE(chunk, 12, pixelsPerMeter);
  chunk[16] = 1; // unitSpecifier = 1 (metro)

  const crc = computeCrc32(chunk.subarray(4, 17));
  writeUint32BE(chunk, 17, crc);
  return chunk;
}

function hasPngSignature(bytes: Uint8Array): boolean {
  if (bytes.length < PNG_SIGNATURE.length) return false;
  for (let i = 0; i < PNG_SIGNATURE.length; i += 1) {
    if (bytes[i] !== PNG_SIGNATURE[i]) return false;
  }
  return true;
}

/**
 * Insere ou substitui o chunk `pHYs` em um buffer PNG válido para gravar
 * a resolução física real (pixels por metro, `unitSpecifier = 1`).
 * Para 300 DPI → 11811 px/m; para 600 DPI → 23622 px/m.
 */
export function injectPngPhysChunk(
  pngBytes: Uint8Array,
  dpi: number,
): Uint8Array {
  if (!hasPngSignature(pngBytes)) {
    throw new Error('Buffer PNG inválido: assinatura PNG ausente.');
  }

  const physChunk = buildPhysChunk(dpi);
  const chunks: Uint8Array[] = [pngBytes.subarray(0, 8)];
  let offset = 8;
  let inserted = false;

  while (offset + 12 <= pngBytes.length) {
    const length = readUint32BE(pngBytes, offset);
    const totalLen = 12 + length;
    if (offset + totalLen > pngBytes.length) {
      throw new Error('Buffer PNG truncado ao ler chunks.');
    }

    const type = String.fromCharCode(
      pngBytes[offset + 4],
      pngBytes[offset + 5],
      pngBytes[offset + 6],
      pngBytes[offset + 7],
    );

    if (type === 'pHYs') {
      if (!inserted) {
        chunks.push(physChunk);
        inserted = true;
      }
    } else {
      chunks.push(pngBytes.subarray(offset, offset + totalLen));
      if (type === 'IHDR' && !inserted) {
        chunks.push(physChunk);
        inserted = true;
      }
    }

    offset += totalLen;
    if (type === 'IEND') break;
  }

  if (!inserted) {
    throw new Error('Buffer PNG inválido: chunk IHDR não encontrado.');
  }

  const totalSize = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(totalSize);
  let cursor = 0;
  for (const c of chunks) {
    out.set(c, cursor);
    cursor += c.length;
  }
  return out;
}

/**
 * Lê o chunk `pHYs` de um buffer PNG e valida seu CRC32, ou retorna `null` se ausente.
 */
export function readPngPhysChunk(pngBytes: Uint8Array): {
  pixelsPerUnitX: number;
  pixelsPerUnitY: number;
  unitSpecifier: number;
  crcValid: boolean;
} | null {
  if (!hasPngSignature(pngBytes)) return null;

  let offset = 8;
  while (offset + 12 <= pngBytes.length) {
    const length = readUint32BE(pngBytes, offset);
    const totalLen = 12 + length;
    if (offset + totalLen > pngBytes.length) return null;

    const type = String.fromCharCode(
      pngBytes[offset + 4],
      pngBytes[offset + 5],
      pngBytes[offset + 6],
      pngBytes[offset + 7],
    );

    if (type === 'pHYs' && length === 9) {
      const pixelsPerUnitX = readUint32BE(pngBytes, offset + 8);
      const pixelsPerUnitY = readUint32BE(pngBytes, offset + 12);
      const unitSpecifier = pngBytes[offset + 16];
      const storedCrc = readUint32BE(pngBytes, offset + 17);
      const computedCrc = computeCrc32(
        pngBytes.subarray(offset + 4, offset + 17),
      );
      return {
        pixelsPerUnitX,
        pixelsPerUnitY,
        unitSpecifier,
        crcValid: storedCrc === computedCrc,
      };
    }

    offset += totalLen;
    if (type === 'IEND') break;
  }

  return null;
}
