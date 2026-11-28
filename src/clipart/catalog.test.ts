import { describe, expect, it } from 'vitest';
import { checkAsset, isValidId } from '../shared/schema';
import { sniffImage } from '../shared/imagecheck';
import { decodeBase64 } from '../shared/schema';
import { CLIPART_GROUPS, CLIPART_SIZES, clipartAsset, clipartAssetId } from './catalog';

const all = CLIPART_GROUPS.flatMap((g) => g.items);

describe('clipart catalog', () => {
  it('has all 25 pieces with unique ids', () => {
    expect(all).toHaveLength(25);
    expect(new Set(all.map((c) => c.id)).size).toBe(25);
  });

  for (const c of all) {
    it(`${c.id}: every size is a valid, 2x PNG asset`, () => {
      for (const size of CLIPART_SIZES) {
        const a = clipartAsset(c.id, size);
        expect(a, `${c.id}@${size}`).not.toBeNull();
        expect(checkAsset(a!)).toBeNull();
        const info = sniffImage(decodeBase64(a!.bytesBase64)!);
        expect(info).toMatchObject({ mime: 'image/png', width: size * 2, height: size * 2 });
        expect(isValidId(clipartAssetId(c.id, size))).toBe(true);
      }
    });
  }
});
