import type { Card, Element, ElementType, Stack } from '../shared/schema';

export const CARD_W = 640;
export const CARD_H = 420;

/** Random id, `prefix-xxxxxxxx`. Uses crypto when available. */
export function genId(prefix: string): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(bytes);
  else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  return `${prefix}-${Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('')}`;
}

export const nowIso = () => new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

const style = (fontSize: number) => ({ fontSize });

export const ELEMENT_LABELS: Record<ElementType, string> = {
  text: 'Text',
  button: 'Button',
  image: 'Image',
  field: 'Input field',
  list: 'List',
  hotspot: 'Link hotspot',
  video: 'Video',
  audio: 'Audio',
};

export function makeElement(type: ElementType, x: number, y: number, z: number): Element {
  const base = { id: genId(type.slice(0, 3)), x, y, z, visible: true, events: {} };
  switch (type) {
    case 'text':
      return { ...base, type, w: 240, h: 60, props: { text: 'Text', align: 'left', bold: false, style: style(18) } };
    case 'button':
      return { ...base, type, w: 140, h: 44, props: { label: 'Button', variant: 'primary', style: style(16) } };
    case 'image':
      return { ...base, type, w: 200, h: 150, props: { alt: '', fit: 'contain' } };
    case 'field':
      return {
        ...base,
        type,
        w: 220,
        h: 40,
        props: { placeholder: 'Type here', value: '', multiline: false, style: style(16) },
      };
    case 'list':
      return { ...base, type, w: 180, h: 120, props: { items: ['Item 1', 'Item 2', 'Item 3'], style: style(15) } };
    case 'hotspot':
      return { ...base, type, w: 120, h: 80, props: { label: 'Hotspot', showOutline: true } };
    case 'video':
      return { ...base, type, w: 320, h: 180, props: { controls: true, loop: false, autoplay: false, muted: false } };
    case 'audio':
      return { ...base, type, w: 280, h: 44, props: { controls: true, loop: false, autoplay: false, muted: false } };
  }
}

export function makeCard(n: number): Card {
  return { id: genId('card'), name: `Page ${n}`, background: {}, elements: [] };
}

export function makeStack(): Stack {
  const now = nowIso();
  return {
    schemaVersion: 2,
    id: genId('stk'),
    name: 'Untitled Garden',
    createdAt: now,
    updatedAt: now,
    cards: [{ id: 'card-1', name: 'Page 1', background: {}, elements: [] }],
    variables: Object.create(null) as Stack['variables'],
    assets: Object.create(null) as Stack['assets'],
  };
}

/** Deep-copy an element with a fresh id (actions are copied as-is). */
export function cloneElement(el: Element, dx: number, dy: number, z: number): Element {
  return { ...deepClone(el), id: genId(el.type.slice(0, 3)), x: el.x + dx, y: el.y + dy, z };
}

export const maxZ = (card: Card) => card.elements.reduce((m, e) => Math.max(m, e.z), 0);

/** JSON deep copy (data is plain JSON; avoids structuredClone for Safari 15.0). */
export const deepClone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
