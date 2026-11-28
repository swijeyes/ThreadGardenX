/** Card link graph for the Card Map: nodes are cards, edges are goToCard actions. */
import type { Action, Card, Stack } from './schema';

export interface GraphEdge {
  id: string;
  from: string;
  to: string;
  /** Source element id, or null when the link comes from the card's onOpen. */
  elementId: string | null;
}

function targetsOf(actions: readonly Action[] | undefined, out: string[]): void {
  for (const a of actions ?? []) {
    if (a.type === 'goToCard') out.push(a.target);
    else if (a.type === 'runIf') {
      targetsOf(a.then, out);
      targetsOf(a.else, out);
    }
  }
}

function resolve(stack: Stack, from: number, target: string): string | undefined {
  const n = stack.cards.length;
  if (target === 'next') return stack.cards[(from + 1) % n]?.id;
  if (target === 'prev') return stack.cards[(from - 1 + n) % n]?.id;
  if (target === 'back') return undefined;
  return stack.cards.some((c) => c.id === target) ? target : undefined;
}

export function buildEdges(stack: Stack): GraphEdge[] {
  const edges: GraphEdge[] = [];
  const seen = new Set<string>();
  const add = (from: string, to: string | undefined, elementId: string | null) => {
    if (!to || to === from) return;
    const id = `${from}>${to}>${elementId ?? ''}`;
    if (seen.has(id)) return;
    seen.add(id);
    edges.push({ id, from, to, elementId });
  };
  stack.cards.forEach((card: Card, i) => {
    const onOpen: string[] = [];
    targetsOf(card.onOpen, onOpen);
    onOpen.forEach((t) => add(card.id, resolve(stack, i, t), null));
    for (const el of card.elements) {
      const ts: string[] = [];
      targetsOf(el.events.onClick, ts);
      targetsOf(el.events.onChange, ts);
      ts.forEach((t) => add(card.id, resolve(stack, i, t), el.id));
    }
  });
  return edges;
}

export const NODE_W = 150;
export const NODE_H = 98;

/** Position of a card on the map: stored, or a default grid slot. */
export function nodePos(card: Card, index: number): { x: number; y: number } {
  if (card.mapPos) return card.mapPos;
  return { x: 40 + (index % 4) * 210, y: 40 + Math.floor(index / 4) * 160 };
}
