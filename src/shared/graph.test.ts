import { describe, expect, it } from 'vitest';
import { buildEdges, nodePos } from './graph';
import { parseStackJson } from './schema';
import full from '../../fixtures/valid/full.threadgardenx?raw';

describe('card graph', () => {
  it('builds edges from goToCard actions', () => {
    const r = parseStackJson(full);
    if (!r.ok) throw new Error(r.error);
    const edges = buildEdges(r.stack);
    expect(edges).toContainEqual(expect.objectContaining({ from: 'c1', to: 'c2', elementId: 'b1' }));
    // 'back' has no static target.
    expect(edges.some((e) => e.from === 'c2')).toBe(false);
  });

  it('uses stored map positions or a grid', () => {
    const c = { id: 'a', name: 'a', background: {}, elements: [] };
    expect(nodePos({ ...c, mapPos: { x: 5, y: 6 } }, 3)).toEqual({ x: 5, y: 6 });
    expect(nodePos(c, 5)).toEqual({ x: 250, y: 200 });
  });
});
