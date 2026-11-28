import { describe, expect, it } from 'vitest';
import { parseStackJson } from './schema';
import { dispatchClick, startRun } from './runtime/engine';

const samples = import.meta.glob('../../samples/*.threadgardenx', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

describe('sample stacks', () => {
  it('there are three', () => expect(Object.keys(samples)).toHaveLength(3));
  for (const [path, text] of Object.entries(samples)) {
    it(`${path.split('/').pop()} validates and runs`, () => {
      const r = parseStackJson(text);
      if (!r.ok) throw new Error(r.error);
      // Click every element on every card without script errors.
      for (const card of r.stack.cards) {
        for (const el of card.elements) {
          const res = dispatchClick(r.stack, startRun(r.stack, card.id).state, el.id);
          expect(res.effects.filter((e) => e.kind === 'error')).toEqual([]);
        }
      }
    });
  }
});
