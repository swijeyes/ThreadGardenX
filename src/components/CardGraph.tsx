/**
 * Card Map graph: each card is a node, each goToCard action a directed edge.
 * Drag nodes to arrange (positions persist in the stack), click a node to
 * select its page, click a thread to select the element that makes it.
 */
import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import { buildEdges, nodePos, NODE_H, NODE_W } from '../shared/graph';
import { LIMITS } from '../shared/schema';
import { mapCard, useStore } from '../state/store';
import { CARD_H, CARD_W } from '../state/factory';
import { CardThumb } from './ElementView';

interface NodeDrag {
  id: string;
  pointerId: number;
  startX: number;
  startY: number;
  orig: { x: number; y: number };
  scale: number;
  moved: boolean;
}

const PAD = 40;
const clampMap = (v: number) => Math.round(Math.min(LIMITS.mapCoordAbsMax, Math.max(-LIMITS.mapCoordAbsMax, v)));

/** Point where the segment from the rect center towards (tx,ty) leaves the rect. */
function exitPoint(cx: number, cy: number, tx: number, ty: number, w: number, h: number) {
  const dx = tx - cx;
  const dy = ty - cy;
  if (dx === 0 && dy === 0) return { x: cx, y: cy };
  const s = Math.min(Math.abs(w / 2 / (dx || 1e-9)), Math.abs(h / 2 / (dy || 1e-9)));
  return { x: cx + dx * s, y: cy + dy * s };
}

export function CardGraph() {
  const stack = useStore((s) => s.stack);
  const currentCardId = useStore((s) => s.currentCardId);
  const selectedId = useStore((s) => s.selectedId);
  const { setCurrentCard, select, apply } = useStore.getState();
  const svgRef = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<NodeDrag | null>(null);
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null);

  const positions = useMemo(() => {
    const m = new Map<string, { x: number; y: number }>();
    stack.cards.forEach((c, i) => m.set(c.id, nodePos(c, i)));
    if (drag && dragPos) m.set(drag.id, dragPos);
    return m;
  }, [stack.cards, drag, dragPos]);

  const edges = useMemo(() => buildEdges(stack), [stack]);
  const pairs = useMemo(() => new Set(edges.map((e) => `${e.from}>${e.to}`)), [edges]);

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of positions.values()) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x + NODE_W);
    maxY = Math.max(maxY, p.y + NODE_H + 22);
  }
  if (!Number.isFinite(minX)) [minX, minY, maxX, maxY] = [0, 0, 400, 300];
  const vb = { x: minX - PAD, y: minY - PAD, w: Math.max(400, maxX - minX + PAD * 2), h: Math.max(300, maxY - minY + PAD * 2) };

  const startDrag = (e: RPointerEvent, id: string) => {
    if (e.button !== 0) return;
    const ctm = svgRef.current?.getScreenCTM();
    const scale = ctm && ctm.a ? ctm.a : 1;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    const p = positions.get(id) ?? { x: 0, y: 0 };
    setDrag({ id, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, orig: p, scale, moved: false });
  };
  const onMove = (e: RPointerEvent) => {
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = (e.clientX - drag.startX) / drag.scale;
    const dy = (e.clientY - drag.startY) / drag.scale;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
    if (!drag.moved) setDrag({ ...drag, moved: true });
    setDragPos({ x: clampMap(drag.orig.x + dx), y: clampMap(drag.orig.y + dy) });
  };
  const onUp = (e: RPointerEvent) => {
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (drag.moved && dragPos) {
      const pos = dragPos;
      const id = drag.id;
      apply('Move page on map', (s) => mapCard(s, id, (c) => ({ ...c, mapPos: pos })));
    } else {
      setCurrentCard(drag.id);
    }
    setDrag(null);
    setDragPos(null);
  };
  const nodeKey = (e: KeyboardEvent, id: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      setCurrentCard(id);
      return;
    }
    const step = e.shiftKey ? 50 : 10;
    const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = Object.prototype.hasOwnProperty.call(d, e.key) ? d[e.key] : undefined;
    if (m) {
      e.preventDefault();
      const p = positions.get(id) ?? { x: 0, y: 0 };
      apply('Move page on map', (s) => mapCard(s, id, (c) => ({ ...c, mapPos: { x: clampMap(p.x + m[0]), y: clampMap(p.y + m[1]) } })), `map-${id}`);
    }
  };

  const nameOf = (id: string) => stack.cards.find((c) => c.id === id)?.name ?? id;
  const thumbScale = NODE_W / CARD_W;

  return (
    <section className="card-graph panel" aria-label="Garden map">
      <h2 className="sr-only">Garden map</h2>
      <svg
        ref={svgRef}
        viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
        preserveAspectRatio="xMidYMin meet"
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        data-testid="card-graph"
      >
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" className="edge-head" />
          </marker>
          <marker id="arrow-sel" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" className="edge-head selected" />
          </marker>
        </defs>
        <g>
          {edges.map((edge) => {
            const a = positions.get(edge.from);
            const b = positions.get(edge.to);
            if (!a || !b) return null;
            const ac = { x: a.x + NODE_W / 2, y: a.y + NODE_H / 2 };
            const bc = { x: b.x + NODE_W / 2, y: b.y + NODE_H / 2 };
            // Bend when the reverse edge exists so both stay visible.
            const bend = pairs.has(`${edge.to}>${edge.from}`) ? 24 : 0;
            const mx = (ac.x + bc.x) / 2, my = (ac.y + bc.y) / 2;
            const len = Math.hypot(bc.x - ac.x, bc.y - ac.y) || 1;
            const cx = mx + (-(bc.y - ac.y) / len) * bend, cy = my + ((bc.x - ac.x) / len) * bend;
            const p1 = exitPoint(ac.x, ac.y, cx, cy, NODE_W + 6, NODE_H + 6);
            const p2 = exitPoint(bc.x, bc.y, cx, cy, NODE_W + 10, NODE_H + 10);
            const selected = edge.elementId !== null && edge.elementId === selectedId && edge.from === currentCardId;
            const label = `Thread from ${nameOf(edge.from)} to ${nameOf(edge.to)}`;
            const activate = () => {
              setCurrentCard(edge.from);
              if (edge.elementId) select(edge.elementId);
            };
            return (
              <g
                key={edge.id}
                className={`edge${selected ? ' selected' : ''}`}
                role="button"
                tabIndex={0}
                aria-label={label}
                onClick={activate}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), activate())}
              >
                <title>{label}</title>
                <path className="edge-hit" d={`M${p1.x},${p1.y} Q${cx},${cy} ${p2.x},${p2.y}`} />
                <path className="edge-line" d={`M${p1.x},${p1.y} Q${cx},${cy} ${p2.x},${p2.y}`} markerEnd={selected ? 'url(#arrow-sel)' : 'url(#arrow)'} />
              </g>
            );
          })}
        </g>
        <g>
          {stack.cards.map((c, i) => {
            const p = positions.get(c.id) ?? { x: 0, y: 0 };
            const current = c.id === currentCardId;
            return (
              <g
                key={c.id}
                className={`node${current ? ' current' : ''}`}
                transform={`translate(${p.x},${p.y})`}
                role="button"
                tabIndex={0}
                aria-label={`Page ${i + 1}: ${c.name}${current ? ' (selected)' : ''}. Arrow keys move it.`}
                aria-pressed={current}
                onPointerDown={(e) => startDrag(e, c.id)}
                onKeyDown={(e) => nodeKey(e, c.id)}
                data-testid={`node-${c.id}`}
              >
                <rect className="node-box" width={NODE_W} height={NODE_H} rx="8" />
                <foreignObject x="0" y="0" width={NODE_W} height={NODE_H} pointerEvents="none">
                  <div className="node-thumb" style={{ width: CARD_W, height: CARD_H, transform: `scale(${thumbScale})` }}>
                    <CardThumb card={c} assets={stack.assets} media={stack.media} />
                  </div>
                </foreignObject>
                <rect className="node-outline" width={NODE_W} height={NODE_H} rx="8" />
                <text className="node-label" x={NODE_W / 2} y={NODE_H + 16} textAnchor="middle">
                  {i + 1}. {c.name.length > 22 ? `${c.name.slice(0, 21)}…` : c.name}
                </text>
              </g>
            );
          })}
        </g>
      </svg>
      {edges.length === 0 ? <p className="hint graph-hint">Add a “Go to page” action to a button to draw a thread.</p> : null}
    </section>
  );
}
