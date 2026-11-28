import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { sniffImage } from './imagecheck';

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(parts.flatMap((p) => (typeof p === 'string' ? Array.from(p, (c) => c.charCodeAt(0)) : p)));
const riff = (chunk: string, body: number[]) => bytes('RIFF', [0, 0, 0, 0], 'WEBP', chunk, [0, 0, 0, 0], body);

describe('image sniffing (mirror of imagecheck.rs)', () => {
  it('PNG', () => {
    expect(sniffImage(bytes([0x89], 'PNG\r\n\x1a\n', [0, 0, 0, 13], 'IHDR', [0, 0, 1, 0, 0, 0, 0, 20]))).toEqual({ mime: 'image/png', width: 256, height: 20 });
    expect(sniffImage(bytes([0x89], 'PNG\r\n\x1a\n', [0, 0, 0, 13], 'XXXX', [0, 0, 1, 0, 0, 0, 0, 20]))).toBeNull();
    expect(sniffImage(bytes([0x89], 'PNG\r\n\x1a\n', [0, 0, 0, 13], 'IHDR', [0, 0]))).toBeNull();
  });
  it('GIF87a / GIF89a', () => {
    expect(sniffImage(bytes('GIF87a', [5, 0, 7, 0]))).toEqual({ mime: 'image/gif', width: 5, height: 7 });
    expect(sniffImage(bytes('GIF89a', [0xff, 0xff, 1, 0]))).toEqual({ mime: 'image/gif', width: 65535, height: 1 });
    expect(sniffImage(bytes('GIF89a', [5]))).toBeNull();
  });
  it('WebP VP8 / VP8L / VP8X', () => {
    expect(sniffImage(riff('VP8 ', [0, 0, 0, 0x9d, 0x01, 0x2a, 10, 0, 20, 0]))).toEqual({ mime: 'image/webp', width: 10, height: 20 });
    expect(sniffImage(riff('VP8 ', [0, 0, 0, 0, 0, 0, 10, 0, 20, 0]))).toBeNull();
    // VP8L: 14-bit (w-1), 14-bit (h-1): w=3, h=2 -> bits: w-1=2, h-1=1 -> b0=2, b1=(1<<6)=0x40
    expect(sniffImage(riff('VP8L', [0x2f, 0x02, 0x40, 0x00, 0x00]))).toEqual({ mime: 'image/webp', width: 3, height: 2 });
    expect(sniffImage(riff('VP8L', [0x00, 0x02, 0x40, 0x00, 0x00]))).toBeNull();
    expect(sniffImage(riff('VP8X', [0, 0, 0, 0, 9, 0, 0, 19, 0, 0]))).toEqual({ mime: 'image/webp', width: 10, height: 20 });
    expect(sniffImage(riff('ABCD', []))).toBeNull();
    expect(sniffImage(riff('VP8X', [0, 0]))).toBeNull();
  });
  it('JPEG with fill bytes, standalone markers and SOF2', () => {
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc0, 0, 11, 8, 0, 30, 0, 40, 3]))).toEqual({ mime: 'image/jpeg', width: 40, height: 30 });
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xff, 0xd0, 0xff, 0xc2, 0, 11, 8, 0, 5, 0, 6, 3]))).toEqual({ mime: 'image/jpeg', width: 6, height: 5 });
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 4]))).toBeNull();
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 1]))).toBeNull();
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0x00]))).toBeNull();
    expect(sniffImage(new Uint8Array([0xff, 0xd8, ...new Array(10_000).fill(0xff)]))).toBeNull();
  });
  it('rejects SVG, HTML and empty input', () => {
    expect(sniffImage(bytes('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffImage(bytes('<html><script>'))).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
  });
  it('never throws on random bytes, with or without valid signatures (fuzz)', () => {
    const sigs = [[], [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], [0x47, 0x49, 0x46, 0x38, 0x39, 0x61], [0xff, 0xd8, 0xff], Array.from('RIFF\0\0\0\0WEBPVP8', (c) => c.charCodeAt(0))];
    fc.assert(
      fc.property(fc.constantFrom(...sigs), fc.uint8Array({ maxLength: 256 }), (sig, rest) => {
        const r = sniffImage(new Uint8Array([...sig, ...rest]));
        if (r) expect(r.width).toBeGreaterThanOrEqual(0);
      }),
      { numRuns: 3000 },
    );
  });
});
