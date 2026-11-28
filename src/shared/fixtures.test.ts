import { describe, expect, it } from 'vitest';
import { parseStackJson, toWire } from './schema';

const valid = import.meta.glob('../../fixtures/valid/*.threadgardenx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const invalid = import.meta.glob('../../fixtures/invalid/*.threadgardenx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('shared fixtures (same files as the Rust suite)', () => {
  it('found fixtures', () => {
    expect(Object.keys(valid).length).toBeGreaterThanOrEqual(3);
    expect(Object.keys(invalid).length).toBeGreaterThanOrEqual(40);
  });

  for (const [path, text] of Object.entries(valid)) {
    it(`accepts ${path.split('/').pop()}`, () => {
      const r = parseStackJson(text);
      if (!r.ok) throw new Error(r.error);
      // Lossless round trip.
      const again = parseStackJson(JSON.stringify(r.stack));
      expect(again.ok).toBe(true);
      expect(JSON.parse(JSON.stringify(toWire(again.ok && again.stack)))).toEqual(toWire(JSON.parse(text)));
    });
  }

  for (const [path, text] of Object.entries(invalid)) {
    it(`rejects ${path.split('/').pop()}`, () => {
      const r = parseStackJson(text);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error.length).toBeLessThan(300);
    });
  }

  it('never pollutes Object.prototype', () => {
    for (const text of [...Object.values(valid), ...Object.values(invalid)]) parseStackJson(text);
    parseStackJson('{"__proto__":{"polluted":1}}');
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('records are null-prototype objects', () => {
    const r = parseStackJson(Object.values(valid)[0] as string);
    expect(r.ok && Object.getPrototypeOf(r.stack.variables)).toBeNull();
  });
});

describe('raw JSON pre-scan', () => {
  it('rejects forbidden keys at any depth and deep nesting', () => {
    expect(parseStackJson('{"cards":[{"x":{"constructor":1}}]}')).toMatchObject({ ok: false, error: expect.stringContaining('forbidden key') });
    expect(parseStackJson('['.repeat(100) + ']'.repeat(100))).toMatchObject({ ok: false, error: expect.stringContaining('nested too deeply') });
    expect(parseStackJson('['.repeat(200000) + ']'.repeat(200000)).ok).toBe(false);
  });
});

describe('format versions', () => {
  it('reads version 2 and keeps variables named like the renamed keys', () => {
    const v2 = {
      schemaVersion: 2, id: 's', name: 'S', createdAt: '', updatedAt: '', assets: {},
      variables: { pages: 3, cards: 'x', type: 'goToPage' },
      pages: [{ id: 'p1', name: 'P', background: {}, elements: [], onOpen: [{ type: 'goToPage', target: 'next', transition: 'fade' }] }],
    };
    const r = parseStackJson(JSON.stringify(v2));
    if (!r.ok) throw new Error(r.error);
    expect(r.stack.cards[0]!.onOpen).toEqual([{ type: 'goToCard', target: 'next', transition: 'fade' }]);
    expect({ ...r.stack.variables }).toEqual({ pages: 3, cards: 'x', type: 'goToPage' });
    const wire = toWire(r.stack) as { pages: unknown; variables: unknown };
    expect(wire.pages).toBeDefined();
    expect(wire.variables).toEqual({ pages: 3, cards: 'x', type: 'goToPage' });
  });
  it('rejects a garden with both key spellings, and unknown versions', () => {
    const both = { schemaVersion: 2, id: 's', name: 'S', createdAt: '', updatedAt: '', assets: {}, variables: {}, pages: [], cards: [] };
    expect(parseStackJson(JSON.stringify(both))).toMatchObject({ ok: false, error: expect.stringContaining('both') });
    expect(parseStackJson(JSON.stringify({ ...both, cards: undefined, schemaVersion: 3 })).ok).toBe(false);
  });
});
