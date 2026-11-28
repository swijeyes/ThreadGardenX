/**
 * Edit-mode card canvas: select, drag, resize, nudge, inline text editing,
 * image drop. Pointer events + pointer capture behave the same in WebKit and
 * Chromium. Coordinates are logical (640×420) and divided by the view scale.
 */
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent } from 'react';
import type { Element, ElementType } from '../shared/schema';
import { LIMITS } from '../shared/schema';
import { CARD_H, CARD_W, genId } from '../state/factory';
import { currentCard, useStore } from '../state/store';
import { importImage, ImageImportError } from '../images';
import { looksLikeMedia } from '../media';
import { importMediaBytes, inTauri, IpcError } from '../ipc';
import { byZ, cardBackground, ElementBody, elementBox } from './ElementView';
import { useFitScale } from './useFitScale';

type Handle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
const HANDLES: Handle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const MIN_SIZE = 8;

interface Drag {
  id: string;
  pointerId: number;
  kind: 'move' | Handle;
  startX: number;
  startY: number;
  orig: { x: number; y: number; w: number; h: number };
  moved: boolean;
}

type Rect = { x: number; y: number; w: number; h: number };

export const PALETTE_MIME = 'application/x-threadgardenx-tool';

function applyDrag(d: Drag, dx: number, dy: number): Rect {
  const o = d.orig;
  if (d.kind === 'move') return { ...o, x: Math.round(o.x + dx), y: Math.round(o.y + dy) };
  let { x, y, w, h } = o;
  if (d.kind.includes('e')) w = Math.max(MIN_SIZE, o.w + dx);
  if (d.kind.includes('s')) h = Math.max(MIN_SIZE, o.h + dy);
  if (d.kind.includes('w')) {
    w = Math.max(MIN_SIZE, o.w - dx);
    x = o.x + o.w - w;
  }
  if (d.kind.includes('n')) {
    h = Math.max(MIN_SIZE, o.h - dy);
    y = o.y + o.h - h;
  }
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
}

const clampRect = (r: Rect): Rect => ({
  x: Math.min(Math.max(r.x, LIMITS.coordMin), LIMITS.coordMax),
  y: Math.min(Math.max(r.y, LIMITS.coordMin), LIMITS.coordMax),
  w: Math.min(Math.max(r.w, LIMITS.sizeMin), LIMITS.sizeMax),
  h: Math.min(Math.max(r.h, LIMITS.sizeMin), LIMITS.sizeMax),
});

export function CardCanvas() {
  const stack = useStore((s) => s.stack);
  const currentCardId = useStore((s) => s.currentCardId);
  const selectedId = useStore((s) => s.selectedId);
  const card = currentCard({ stack, currentCardId });
  const { select, updateElement, deleteSelected, apply, addElement, toast } = useStore.getState();
  const { ref, scale } = useFitScale();
  const [drag, setDrag] = useState<Drag | null>(null);
  const [preview, setPreview] = useState<Rect | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);

  useEffect(() => setEditingId(null), [currentCardId]);

  const toLogical = useCallback(
    (clientX: number, clientY: number) => {
      const r = surfaceRef.current?.getBoundingClientRect();
      if (!r) return { x: 0, y: 0 };
      return { x: (clientX - r.left) / scale, y: (clientY - r.top) / scale };
    },
    [scale],
  );

  const startDrag = (e: RPointerEvent, el: Element, kind: Drag['kind']) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    select(el.id);
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    setDrag({
      id: el.id,
      pointerId: e.pointerId,
      kind,
      startX: e.clientX,
      startY: e.clientY,
      orig: { x: el.x, y: el.y, w: el.w, h: el.h },
      moved: false,
    });
  };

  const onPointerMove = (e: RPointerEvent) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    const dx = (e.clientX - drag.startX) / scale;
    const dy = (e.clientY - drag.startY) / scale;
    if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 2) return;
    if (!drag.moved) setDrag({ ...drag, moved: true });
    setPreview(clampRect(applyDrag(drag, dx, dy)));
  };

  const endDrag = (e: RPointerEvent) => {
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (drag.moved && preview) {
      const r = preview;
      updateElement(drag.id, (el) => ({ ...el, ...r }), drag.kind === 'move' ? 'Move element' : 'Resize element');
    }
    setDrag(null);
    setPreview(null);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (editingId || e.target !== e.currentTarget) return;
    const el = card.elements.find((x) => x.id === selectedId);
    if (!el) return;
    const step = e.shiftKey ? 10 : 1;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const m = Object.prototype.hasOwnProperty.call(moves, e.key) ? moves[e.key] : undefined;
    if (m && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      if (e.altKey) {
        updateElement(el.id, (x) => ({ ...x, ...clampRect({ x: x.x, y: x.y, w: x.w + m[0], h: x.h + m[1] }) }), 'Resize element', `nudge-size-${el.id}`);
      } else {
        updateElement(el.id, (x) => ({ ...x, ...clampRect({ x: x.x + m[0], y: x.y + m[1], w: x.w, h: x.h }) }), 'Move element', `nudge-${el.id}`);
      }
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      deleteSelected();
    } else if (e.key === 'Escape') {
      select(null);
    } else if (e.key === 'Enter' && (el.type === 'text' || el.type === 'button')) {
      e.preventDefault();
      setEditingId(el.id);
    } else if (e.key === 'Tab') {
      const sorted = [...card.elements].sort(byZ);
      const i = sorted.findIndex((x) => x.id === el.id);
      const next = sorted[(i + (e.shiftKey ? -1 : 1) + sorted.length) % sorted.length];
      if (next && sorted.length > 1) {
        e.preventDefault();
        select(next.id);
      }
    }
  };

  const onDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    const p = toLogical(e.clientX, e.clientY);
    const tool = e.dataTransfer.getData(PALETTE_MIME);
    if (tool) {
      addElement(tool as ElementType, p);
      return;
    }
    const file = e.dataTransfer.files[0];
    if (!file) return;
    if (looksLikeMedia(file)) {
      if (!inTauri()) return toast('info', 'Adding video and audio needs the desktop app.');
      if (file.size > LIMITS.maxDropMediaBytes)
        return toast('error', 'Files over 200 MB can’t be dropped; use “Video / audio…” in the tools instead (up to 512 MB).');
      try {
        const m = await importMediaBytes(new Uint8Array(await file.arrayBuffer()), file.name);
        useStore.getState().addMedia(m, p);
      } catch (err) {
        toast('error', err instanceof IpcError ? err.message : 'The file could not be added.');
      }
      return;
    }
    try {
      const img = await importImage(file);
      const assetId = genId('img');
      const w = Math.min(img.width, 320);
      const h = Math.round((img.height / img.width) * w);
      apply('Add image asset', (s) => ({ ...s, assets: Object.assign(Object.create(null), s.assets, { [assetId]: { mime: img.mime, bytesBase64: img.bytesBase64 } }) }));
      addElement('image', p, (el) => (el.type === 'image' ? { ...el, w, h, x: Math.round(p.x - w / 2), y: Math.round(p.y - h / 2), props: { ...el.props, assetId, alt: file.name.replace(/\.[^.]+$/, '').slice(0, 200) } } : el));
    } catch (err) {
      toast('error', err instanceof ImageImportError ? err.message : 'The image could not be imported.');
    }
  };

  const elements = [...card.elements].sort(byZ);

  return (
    <div className="canvas-viewport" ref={ref}>
      <div className="card-frame" style={{ width: CARD_W * scale, height: CARD_H * scale }}>
        <div
          ref={surfaceRef}
          className="card-surface editing"
          data-testid="card-canvas"
          role="application"
          aria-label={`Page editor: ${card.name}. Select an element and use arrow keys to move it.`}
          tabIndex={0}
          style={{ ...cardBackground(card, stack.assets), transform: `scale(${scale})` }}
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) select(null);
            (e.currentTarget as HTMLElement).focus({ preventScroll: true });
          }}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onKeyDown={onKeyDown}
          onDragOver={(e) => e.preventDefault()}
          onDrop={onDrop}
        >
          {elements.map((el) => {
            const selected = el.id === selectedId;
            const rect = selected && preview ? preview : el;
            return (
              <div
                key={el.id}
                className={`el el-${el.type}${selected ? ' selected' : ''}${el.visible ? '' : ' hidden-el'}`}
                data-testid={`el-${el.id}`}
                data-type={el.type}
                style={elementBox({ ...el, ...rect })}
                onPointerDown={(e) => startDrag(e, el, 'move')}
                onDoubleClick={() => (el.type === 'text' || el.type === 'button') && setEditingId(el.id)}
              >
                <ElementBody el={el} assets={stack.assets} media={stack.media} mode="edit" />
                {editingId === el.id && (el.type === 'text' || el.type === 'button') ? (
                  <InlineEditor el={el} onDone={() => setEditingId(null)} />
                ) : null}
                {selected && !editingId
                  ? HANDLES.map((h) => (
                      <div
                        key={h}
                        className={`handle handle-${h}`}
                        style={{ transform: `scale(${1 / scale})` }}
                        onPointerDown={(e) => startDrag(e, el, h)}
                        aria-hidden="true"
                      />
                    ))
                  : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function InlineEditor({ el, onDone }: { el: Extract<Element, { type: 'text' | 'button' }>; onDone: () => void }) {
  const initial = el.type === 'text' ? el.props.text : el.props.label;
  const [v, setV] = useState(initial);
  const ref = useRef<HTMLTextAreaElement & HTMLInputElement>(null);
  const done = useRef(false);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  const commit = () => {
    if (done.current) return;
    done.current = true;
    if (v !== initial) {
      useStore.getState().updateElement(
        el.id,
        (x) =>
          x.type === 'text'
            ? { ...x, props: { ...x.props, text: v.slice(0, LIMITS.maxTextLen) } }
            : x.type === 'button'
              ? { ...x, props: { ...x.props, label: v.slice(0, LIMITS.maxNameLen) } }
              : x,
        'Edit text',
      );
    }
    onDone();
  };
  const props = {
    ref,
    className: 'inline-editor',
    value: v,
    'aria-label': el.type === 'text' ? 'Edit text' : 'Edit button label',
    onChange: (e: { target: { value: string } }) => setV(e.target.value),
    onBlur: commit,
    onPointerDown: (e: RPointerEvent) => e.stopPropagation(),
    onKeyDown: (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        done.current = true;
        onDone();
      }
      if (e.key === 'Enter' && (el.type === 'button' || e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        commit();
      }
    },
  };
  return el.type === 'text' ? <textarea {...props} /> : <input type="text" {...props} />;
}
