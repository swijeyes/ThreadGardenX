/**
 * Built-in retro clipart (original art, see clipart/svg and scripts/gen-clipart.py).
 * PNGs are pre-rendered at 2x for each insert size and bundled with the app,
 * so inserting clipart never touches the network or the file system.
 */
import { decodeBase64, type Asset } from '../shared/schema';
import { sniffImage } from '../shared/imagecheck';

export const CLIPART_SIZES = [64, 128, 180] as const;
export type ClipartSize = (typeof CLIPART_SIZES)[number];
export const DEFAULT_CLIPART_SIZE: ClipartSize = 128;

export interface ClipartItem {
  id: string;
  title: string;
}

export const CLIPART_GROUPS: { title: string; items: ClipartItem[] }[] = [
  {
    title: 'Computers & office',
    items: [
      { id: 'computer', title: 'Computer' },
      { id: 'floppy-disk', title: 'Floppy disk' },
      { id: 'envelope', title: 'Envelope' },
      { id: 'telephone', title: 'Telephone' },
      { id: 'pencil', title: 'Pencil' },
      { id: 'book', title: 'Book' },
      { id: 'magnifying-glass', title: 'Magnifying glass' },
      { id: 'alarm-clock', title: 'Alarm clock' },
    ],
  },
  {
    title: 'Reactions',
    items: [
      { id: 'smiley', title: 'Smiley face' },
      { id: 'thumbs-up', title: 'Thumbs up' },
      { id: 'checkmark', title: 'Check mark' },
      { id: 'cross', title: 'Cross' },
      { id: 'heart', title: 'Heart' },
      { id: 'star', title: 'Star' },
      { id: 'trophy', title: 'Trophy' },
      { id: 'new-burst', title: 'New! burst' },
    ],
  },
  {
    title: 'Everyday',
    items: [
      { id: 'house', title: 'House' },
      { id: 'globe', title: 'Globe' },
      { id: 'coffee-cup', title: 'Coffee cup' },
      { id: 'birthday-cake', title: 'Birthday cake' },
      { id: 'music-notes', title: 'Music notes' },
      { id: 'cool-sun', title: 'Sun with sunglasses' },
      { id: 'light-bulb', title: 'Light bulb' },
    ],
  },
  {
    title: 'Signs',
    items: [
      { id: 'arrow', title: 'Arrow' },
      { id: 'under-construction', title: 'Under construction' },
    ],
  },
];

const PNGS = import.meta.glob('./png/*.png', { eager: true, query: '?inline', import: 'default' }) as Record<string, string>;

/** Data URL of a clipart PNG for the given insert size. */
export function clipartUrl(id: string, size: ClipartSize): string | undefined {
  return PNGS[`./png/${id}@${size}.png`];
}

/** Stable asset id, so inserting the same clipart twice reuses one asset. */
export const clipartAssetId = (id: string, size: ClipartSize) => `clip-${id}-${size}`;

/** The clipart as a stack asset, checked like any other image. */
export function clipartAsset(id: string, size: ClipartSize): Asset | null {
  const url = clipartUrl(id, size);
  const prefix = 'data:image/png;base64,';
  if (!url || !url.startsWith(prefix)) return null;
  const bytesBase64 = url.slice(prefix.length);
  const bytes = decodeBase64(bytesBase64);
  if (!bytes || sniffImage(bytes)?.mime !== 'image/png') return null;
  return { mime: 'image/png', bytesBase64 };
}
