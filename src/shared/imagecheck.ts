/** Magic-byte sniffing + header dimensions. Mirrors src-tauri/src/imagecheck.rs. */

export const MAX_DIMENSION = 8192;
export const MAX_PIXELS = 40_000_000;

export type ImageMime = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
export interface ImageInfo {
  mime: ImageMime;
  width: number;
  height: number;
}

const at = (b: Uint8Array, i: number): number | undefined => (i >= 0 && i < b.length ? b[i] : undefined);
function be16(b: Uint8Array, i: number) {
  const x = at(b, i), y = at(b, i + 1);
  return x === undefined || y === undefined ? undefined : (x << 8) | y;
}
function le16(b: Uint8Array, i: number) {
  const x = at(b, i), y = at(b, i + 1);
  return x === undefined || y === undefined ? undefined : x | (y << 8);
}
function le24(b: Uint8Array, i: number) {
  const lo = le16(b, i), hi = at(b, i + 2);
  return lo === undefined || hi === undefined ? undefined : lo | (hi << 16);
}
function be32(b: Uint8Array, i: number) {
  const hi = be16(b, i), lo = be16(b, i + 2);
  return hi === undefined || lo === undefined ? undefined : hi * 65536 + lo;
}
const startsWith = (b: Uint8Array, sig: readonly number[], offset = 0) =>
  sig.every((v, i) => at(b, offset + i) === v);
const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

const info = (mime: ImageMime, width: number | undefined, height: number | undefined): ImageInfo | null =>
  width === undefined || height === undefined ? null : { mime, width, height };

export function sniffImage(b: Uint8Array): ImageInfo | null {
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    if (!startsWith(b, ascii('IHDR'), 12)) return null;
    return info('image/png', be32(b, 16), be32(b, 20));
  }
  if (startsWith(b, ascii('GIF87a')) || startsWith(b, ascii('GIF89a'))) {
    return info('image/gif', le16(b, 6), le16(b, 8));
  }
  if (startsWith(b, ascii('RIFF')) && startsWith(b, ascii('WEBP'), 8)) {
    if (startsWith(b, ascii('VP8 '), 12)) {
      if (!startsWith(b, [0x9d, 0x01, 0x2a], 23)) return null;
      const w = le16(b, 26), h = le16(b, 28);
      return info('image/webp', w === undefined ? w : w & 0x3fff, h === undefined ? h : h & 0x3fff);
    }
    if (startsWith(b, ascii('VP8L'), 12)) {
      if (at(b, 20) !== 0x2f) return null;
      const b0 = at(b, 21), b1 = at(b, 22), b2 = at(b, 23), b3 = at(b, 24);
      if (b0 === undefined || b1 === undefined || b2 === undefined || b3 === undefined) return null;
      const w = 1 + (((b1 & 0x3f) << 8) | b0);
      const h = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
      return info('image/webp', w, h);
    }
    if (startsWith(b, ascii('VP8X'), 12)) {
      const w = le24(b, 24), h = le24(b, 27);
      return info('image/webp', w === undefined ? w : w + 1, h === undefined ? h : h + 1);
    }
    return null;
  }
  if (startsWith(b, [0xff, 0xd8, 0xff])) {
    const d = jpegDims(b);
    return d ? { mime: 'image/jpeg', width: d[0], height: d[1] } : null;
  }
  return null;
}

function jpegDims(b: Uint8Array): [number, number] | null {
  let i = 2;
  for (;;) {
    while (at(b, i) === 0xff && at(b, i + 1) === 0xff) i++;
    if (at(b, i) !== 0xff) return null;
    const marker = at(b, i + 1);
    if (marker === undefined) return null;
    i += 2;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (marker === 0xd9 || marker === 0xda) return null;
    const len = be16(b, i);
    if (len === undefined || len < 2) return null;
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      const h = be16(b, i + 3), w = be16(b, i + 5);
      return w === undefined || h === undefined ? null : [w, h];
    }
    i += len;
  }
}
