/**
 * Image import: accept PNG/JPEG/WebP/GIF only (checked by magic bytes, not
 * extension), decode, downscale if needed, and re-encode through a canvas to
 * strip metadata (EXIF, ICC text chunks, comments). GIFs become PNG stills.
 */
import { IMAGE_MIMES, LIMITS, type Asset } from './shared/schema';
import { MAX_DIMENSION, MAX_PIXELS, sniffImage } from './shared/imagecheck';

const MAX_EDGE = 2048;
export const MAX_INPUT_BYTES = 25 * 1024 * 1024;

export class ImageImportError extends Error {}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(bin);
}

function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new ImageImportError('The image could not be decoded.'));
    };
    img.src = url;
  });
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

export async function importImage(file: Blob): Promise<Asset & { width: number; height: number }> {
  if (file.size > MAX_INPUT_BYTES) throw new ImageImportError('That image is too large (limit 25 MB before compression).');
  const head = new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer());
  const info = sniffImage(head);
  if (!info) throw new ImageImportError('Only PNG, JPEG, WebP and GIF images are supported.');
  if (info.width > MAX_DIMENSION || info.height > MAX_DIMENSION || info.width * info.height > MAX_PIXELS)
    throw new ImageImportError('That image has too many pixels.');

  const img = await loadImage(new Blob([file], { type: info.mime }));
  const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ImageImportError('The image could not be processed.');
  ctx.drawImage(img, 0, 0, w, h);

  const outType = info.mime === 'image/jpeg' ? 'image/jpeg' : 'image/png';
  let blob = await toBlob(canvas, outType, 0.9);
  // Large photos saved as PNG can exceed the cap; fall back to JPEG.
  if (blob && blob.size > LIMITS.maxAssetBytes) blob = await toBlob(canvas, 'image/jpeg', 0.85);
  if (!blob) throw new ImageImportError('The image could not be processed.');
  if (blob.size > LIMITS.maxAssetBytes) throw new ImageImportError('That image is still larger than 5 MB after compression.');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const outInfo = sniffImage(bytes);
  if (!outInfo) throw new ImageImportError('The image could not be processed.');
  return { mime: outInfo.mime, bytesBase64: bytesToBase64(bytes), width: w, height: h };
}

/** Data URL for an asset. Mime is from a fixed whitelist; never SVG. */
export function assetUrl(asset: Asset | undefined): string | undefined {
  if (!asset || !IMAGE_MIMES.includes(asset.mime) || !/^[A-Za-z0-9+/]*={0,2}$/.test(asset.bytesBase64)) return undefined;
  return `data:${asset.mime};base64,${asset.bytesBase64}`;
}
