/**
 * Editor store (Zustand). All document edits go through `apply`, which
 * records an undoable command (before/after snapshots with structural
 * sharing). Dirty state is `stack !== savedStack`, so undoing back to the
 * saved version clears it.
 */
import { create } from 'zustand';
import type { ButtonStyle, ControlSize, ImportedMedia, Layout, Theme } from '../shared/ipc';
import { mediaInfoOf } from '../media';
import { LIMITS, type Card, type Element, type ElementType, type Stack } from '../shared/schema';
import { CARD_H, CARD_W, cloneElement, deepClone, genId, makeCard, makeElement, makeStack, maxZ } from './factory';
import { clipartAsset, clipartAssetId, DEFAULT_CLIPART_SIZE, type ClipartSize } from '../clipart/catalog';

export const MAX_UNDO = 100;
const COALESCE_MS = 1200;

interface HistoryEntry {
  label: string;
  before: Stack;
  after: Stack;
  key?: string;
  at: number;
  cardId: string;
}

export interface Toast {
  id: number;
  kind: 'info' | 'error';
  text: string;
}

export type Dialog = null | 'settings' | 'recent' | 'recovery' | 'clipart';

export interface EditorState {
  stack: Stack;
  savedStack: Stack | null;
  displayName: string;
  past: HistoryEntry[];
  future: HistoryEntry[];
  currentCardId: string;
  selectedId: string | null;
  mode: 'edit' | 'run';
  layout: Layout;
  theme: Theme;
  buttonStyle: ButtonStyle;
  controlSize: ControlSize;
  clipartSize: ClipartSize;
  dialog: Dialog;
  toasts: Toast[];
}

export interface EditorActions {
  apply(label: string, fn: (s: Stack) => Stack, key?: string): void;
  undo(): void;
  redo(): void;
  loadStack(stack: Stack, displayName: string, opts?: { dirty?: boolean }): void;
  markSaved(savedStack: Stack, displayName: string): void;
  setCurrentCard(id: string): void;
  select(id: string | null): void;
  setMode(mode: 'edit' | 'run'): void;
  setLayout(layout: Layout): void;
  setTheme(theme: Theme): void;
  setButtonStyle(style: ButtonStyle): void;
  setControlSize(size: ControlSize): void;
  setClipartSize(size: ClipartSize): void;
  addClipart(id: string, title: string, size: ClipartSize): string | null;
  addMedia(m: ImportedMedia, at?: { x: number; y: number }): string | null;
  setElementMedia(elementId: string, m: ImportedMedia): void;
  setDialog(d: Dialog): void;
  toast(kind: Toast['kind'], text: string): void;
  dismissToast(id: number): void;

  // Convenience edit commands
  addElement(type: ElementType, at?: { x: number; y: number }, patch?: (el: Element) => Element): string | null;
  updateElement(id: string, fn: (el: Element) => Element, label?: string, key?: string): void;
  deleteSelected(): void;
  duplicateSelected(): void;
  pasteElements(elements: Element[]): void;
  zOrder(id: string, how: 'front' | 'back' | 'forward' | 'backward'): void;
  updateCard(fn: (c: Card) => Card, label?: string, key?: string): void;
  newCard(): void;
  duplicateCard(): void;
  deleteCard(): void;
  moveCard(id: string, delta: number): void;
  goCard(which: 'next' | 'prev' | 'first' | 'last'): void;
}

export type Store = EditorState & EditorActions;

export const isDirty = (s: Pick<EditorState, 'stack' | 'savedStack'>) => s.stack !== s.savedStack;

export function currentCard(s: Pick<EditorState, 'stack' | 'currentCardId'>): Card {
  return s.stack.cards.find((c) => c.id === s.currentCardId) ?? (s.stack.cards[0] as Card);
}

export function mapCard(stack: Stack, cardId: string, fn: (c: Card) => Card): Stack {
  return { ...stack, cards: stack.cards.map((c) => (c.id === cardId ? fn(c) : c)) };
}

export function mapElement(stack: Stack, cardId: string, elId: string, fn: (e: Element) => Element): Stack {
  return mapCard(stack, cardId, (c) => ({ ...c, elements: c.elements.map((e) => (e.id === elId ? fn(e) : e)) }));
}

/** Remove references to a deleted card from every goToCard action. */
function dropCardRefs(stack: Stack, cardId: string): Stack {
  type A = NonNullable<Card['onOpen']>[number];
  const fix = (list: A[] | undefined): A[] | undefined =>
    list
      ?.filter((a) => !(a.type === 'goToCard' && a.target === cardId))
      .map((a) => (a.type === 'runIf' ? { ...a, then: fix(a.then) ?? [], else: fix(a.else) } : a));
  return {
    ...stack,
    cards: stack.cards.map((c) => ({
      ...c,
      onOpen: fix(c.onOpen),
      elements: c.elements.map((e) => ({ ...e, events: { onClick: fix(e.events.onClick), onChange: fix(e.events.onChange) } })),
    })),
  };
}

const clampPos = (v: number, size: number, max: number) => Math.round(Math.min(Math.max(v, 0), Math.max(0, max - size)));

let toastSeq = 0;

export const useStore = create<Store>()((set, get) => {
  const initial = makeStack();

  /** Keep current card / selection valid after the stack changes. */
  const fixup = (stack: Stack, cardId: string, selectedId: string | null) => {
    const card = stack.cards.find((c) => c.id === cardId) ?? stack.cards[0];
    const cid = card?.id ?? '';
    const sel = selectedId && card?.elements.some((e) => e.id === selectedId) ? selectedId : null;
    return { currentCardId: cid, selectedId: sel };
  };

  const self: Store = {
    stack: initial,
    savedStack: initial,
    displayName: 'Untitled',
    past: [],
    future: [],
    currentCardId: initial.cards[0]?.id ?? '',
    selectedId: null,
    mode: 'edit',
    layout: 'classic',
    theme: 'light',
    buttonStyle: 'native',
    controlSize: 'compact',
    clipartSize: DEFAULT_CLIPART_SIZE,
    dialog: null,
    toasts: [],

    apply(label, fn, key) {
      const s = get();
      const before = s.stack;
      const after = fn(before);
      if (after === before) return;
      const now = Date.now();
      const last = s.past[s.past.length - 1];
      let past: HistoryEntry[];
      if (key && last && last.key === key && now - last.at < COALESCE_MS && s.future.length === 0) {
        past = [...s.past.slice(0, -1), { ...last, after, at: now }];
      } else {
        past = [...s.past, { label, before, after, key, at: now, cardId: s.currentCardId }].slice(-MAX_UNDO);
      }
      set({ stack: after, past, future: [], ...fixup(after, s.currentCardId, s.selectedId) });
    },

    undo() {
      const s = get();
      const entry = s.past[s.past.length - 1];
      if (!entry || s.mode === 'run') return;
      set({
        stack: entry.before,
        past: s.past.slice(0, -1),
        future: [...s.future, entry],
        ...fixup(entry.before, entry.cardId, s.selectedId),
      });
    },

    redo() {
      const s = get();
      const entry = s.future[s.future.length - 1];
      if (!entry || s.mode === 'run') return;
      set({
        stack: entry.after,
        future: s.future.slice(0, -1),
        past: [...s.past, entry],
        ...fixup(entry.after, entry.cardId, s.selectedId),
      });
    },

    loadStack(stack, displayName, opts) {
      set({
        stack,
        savedStack: opts?.dirty ? null : stack,
        displayName,
        past: [],
        future: [],
        currentCardId: stack.cards[0]?.id ?? '',
        selectedId: null,
        mode: 'edit',
      });
    },

    markSaved(savedStack, displayName) {
      set({ savedStack, displayName });
    },

    setCurrentCard(id) {
      if (get().stack.cards.some((c) => c.id === id)) set({ currentCardId: id, selectedId: null });
    },
    select(id) {
      set({ selectedId: id });
    },
    setMode(mode) {
      set({ mode });
    },
    setLayout(layout) {
      set({ layout });
    },
    setTheme(theme) {
      set({ theme });
    },
    setButtonStyle(buttonStyle) {
      set({ buttonStyle });
    },
    setControlSize(controlSize) {
      set({ controlSize });
    },
    setClipartSize(clipartSize) {
      set({ clipartSize });
    },

    addMedia(m, at) {
      const s = get();
      const card = currentCard(s);
      if (card.elements.length >= LIMITS.maxElementsPerCard) {
        s.toast('error', 'A page can hold at most 200 elements.');
        return null;
      }
      const media = s.stack.media ?? {};
      if (!Object.prototype.hasOwnProperty.call(media, m.id) && Object.keys(media).length >= LIMITS.maxMediaFiles) {
        s.toast('error', 'A garden can hold at most 64 media files.');
        return null;
      }
      const base = makeElement(m.kind, 0, 0, maxZ(card) + 1);
      const el = {
        ...base,
        x: clampPos(at ? at.x - base.w / 2 : CARD_W / 2 - base.w / 2, base.w, CARD_W),
        y: clampPos(at ? at.y - base.h / 2 : CARD_H / 2 - base.h / 2, base.h, CARD_H),
        props: { ...(base.props as object), mediaId: m.id },
      } as Element;
      s.apply(m.kind === 'video' ? 'Add video' : 'Add audio', (st) => {
        const next = Object.assign(Object.create(null) as NonNullable<Stack['media']>, st.media ?? {}, { [m.id]: mediaInfoOf(m) });
        return mapCard({ ...st, media: next }, card.id, (c) => ({ ...c, elements: [...c.elements, el] }));
      });
      set({ selectedId: el.id });
      return el.id;
    },

    setElementMedia(elementId, m) {
      const s = get();
      s.apply('Change media', (st) => {
        const next = Object.assign(Object.create(null) as NonNullable<Stack['media']>, st.media ?? {}, { [m.id]: mediaInfoOf(m) });
        return mapElement({ ...st, media: next }, s.currentCardId, elementId, (e) =>
          e.type === 'video' || e.type === 'audio' ? { ...e, props: { ...e.props, mediaId: m.id } } : e,
        );
      });
    },

    addClipart(id, title, size) {
      const s = get();
      const card = currentCard(s);
      if (card.elements.length >= LIMITS.maxElementsPerCard) {
        s.toast('error', 'A page can hold at most 200 elements.');
        return null;
      }
      const asset = clipartAsset(id, size);
      if (!asset) {
        s.toast('error', 'That clipart could not be added.');
        return null;
      }
      const assetId = clipartAssetId(id, size);
      const offset = (card.elements.length % 8) * 16;
      const base = makeElement('image', 0, 0, maxZ(card) + 1);
      const el = {
        ...base,
        w: size,
        h: size,
        x: clampPos(CARD_W / 2 - size / 2 + offset, size, CARD_W),
        y: clampPos(CARD_H / 2 - size / 2 + offset, size, CARD_H),
        props: { assetId, alt: title.slice(0, LIMITS.maxAltLen), fit: 'contain' },
      } as Element;
      // One undo step adds both the (shared) asset and the element.
      s.apply('Add clipart', (st) => {
        const has = Object.prototype.hasOwnProperty.call(st.assets, assetId);
        const assets = has ? st.assets : Object.assign(Object.create(null) as Stack['assets'], st.assets, { [assetId]: asset });
        return mapCard({ ...st, assets }, card.id, (c) => ({ ...c, elements: [...c.elements, el] }));
      });
      set({ selectedId: el.id });
      return el.id;
    },
    setDialog(dialog) {
      set({ dialog });
    },
    toast(kind, text) {
      const id = ++toastSeq;
      set({ toasts: [...get().toasts.slice(-3), { id, kind, text }] });
      setTimeout(() => get().dismissToast(id), kind === 'error' ? 8000 : 4000);
    },
    dismissToast(id) {
      set({ toasts: get().toasts.filter((t) => t.id !== id) });
    },

    addElement(type, at, patch) {
      const s = get();
      const card = currentCard(s);
      if (card.elements.length >= LIMITS.maxElementsPerCard) {
        s.toast('error', 'A page can hold at most 200 elements.');
        return null;
      }
      const n = card.elements.length;
      let el = makeElement(type, 0, 0, maxZ(card) + 1);
      el = {
        ...el,
        x: clampPos(at ? at.x - el.w / 2 : 40 + (n % 8) * 16, el.w, CARD_W),
        y: clampPos(at ? at.y - el.h / 2 : 40 + (n % 8) * 16, el.h, CARD_H),
      } as Element;
      if (patch) el = patch(el);
      const added = el;
      s.apply(`Add ${type}`, (st) => mapCard(st, card.id, (c) => ({ ...c, elements: [...c.elements, added] })));
      set({ selectedId: added.id });
      return added.id;
    },

    updateElement(id, fn, label = 'Edit element', key) {
      const s = get();
      s.apply(label, (st) => mapElement(st, s.currentCardId, id, fn), key);
    },

    deleteSelected() {
      const s = get();
      const id = s.selectedId;
      if (!id) return;
      s.apply('Delete element', (st) =>
        mapCard(st, s.currentCardId, (c) => ({ ...c, elements: c.elements.filter((e) => e.id !== id) })),
      );
      set({ selectedId: null });
    },

    duplicateSelected() {
      const s = get();
      const card = currentCard(s);
      const el = card.elements.find((e) => e.id === s.selectedId);
      if (!el) return;
      s.pasteElements([el]);
    },

    pasteElements(elements) {
      const s = get();
      const card = currentCard(s);
      const room = LIMITS.maxElementsPerCard - card.elements.length;
      if (room <= 0 || elements.length === 0) {
        if (room <= 0) s.toast('error', 'A page can hold at most 200 elements.');
        return;
      }
      let z = maxZ(card);
      const assets = s.stack.assets;
      const copies = elements.slice(0, room).map((el) => {
        let c = cloneElement(el, 16, 16, ++z);
        if (c.type === 'image' && c.props.assetId && !Object.prototype.hasOwnProperty.call(assets, c.props.assetId)) {
          c = { ...c, props: { ...c.props, assetId: undefined } };
        }
        return { ...c, x: clampPos(c.x, c.w, CARD_W + c.w - 20), y: clampPos(c.y, c.h, CARD_H + c.h - 20) } as Element;
      });
      s.apply(copies.length === 1 ? 'Paste element' : 'Paste elements', (st) =>
        mapCard(st, card.id, (c) => ({ ...c, elements: [...c.elements, ...copies] })),
      );
      set({ selectedId: copies[copies.length - 1]?.id ?? null });
    },

    zOrder(id, how) {
      const s = get();
      s.apply('Change order', (st) =>
        mapCard(st, s.currentCardId, (c) => {
          const sorted = [...c.elements].sort((a, b) => a.z - b.z);
          const i = sorted.findIndex((e) => e.id === id);
          if (i < 0) return c;
          const [el] = sorted.splice(i, 1);
          if (!el) return c;
          const j = how === 'front' ? sorted.length : how === 'back' ? 0 : how === 'forward' ? Math.min(i + 1, sorted.length) : Math.max(i - 1, 0);
          sorted.splice(j, 0, el);
          const zs = new Map(sorted.map((e, k) => [e.id, k]));
          return { ...c, elements: c.elements.map((e) => ({ ...e, z: zs.get(e.id) ?? e.z })) };
        }),
      );
    },

    updateCard(fn, label = 'Edit page', key) {
      const s = get();
      s.apply(label, (st) => mapCard(st, s.currentCardId, fn), key);
    },

    newCard() {
      const s = get();
      if (s.stack.cards.length >= LIMITS.maxCards) return s.toast('error', 'A garden can hold at most 500 pages.');
      const card = makeCard(s.stack.cards.length + 1);
      const idx = s.stack.cards.findIndex((c) => c.id === s.currentCardId);
      s.apply('New page', (st) => {
        const cards = [...st.cards];
        cards.splice(idx + 1, 0, card);
        return { ...st, cards };
      });
      set({ currentCardId: card.id, selectedId: null });
    },

    duplicateCard() {
      const s = get();
      if (s.stack.cards.length >= LIMITS.maxCards) return s.toast('error', 'A garden can hold at most 500 pages.');
      const src = currentCard(s);
      const copy: Card = {
        ...deepClone(src),
        id: genId('card'),
        name: `${src.name} copy`.slice(0, LIMITS.maxNameLen),
        mapPos: src.mapPos ? { x: src.mapPos.x + 30, y: src.mapPos.y + 30 } : undefined,
      };
      if (!copy.mapPos) delete copy.mapPos;
      const idx = s.stack.cards.findIndex((c) => c.id === src.id);
      s.apply('Duplicate page', (st) => {
        const cards = [...st.cards];
        cards.splice(idx + 1, 0, copy);
        return { ...st, cards };
      });
      set({ currentCardId: copy.id, selectedId: null });
    },

    deleteCard() {
      const s = get();
      if (s.stack.cards.length <= 1) return s.toast('info', 'A garden needs at least one page.');
      const id = s.currentCardId;
      const idx = s.stack.cards.findIndex((c) => c.id === id);
      s.apply('Delete page', (st) => dropCardRefs({ ...st, cards: st.cards.filter((c) => c.id !== id) }, id));
      const cards = get().stack.cards;
      set({ currentCardId: cards[Math.min(idx, cards.length - 1)]?.id ?? '', selectedId: null });
    },

    moveCard(id, delta) {
      const s = get();
      s.apply('Reorder pages', (st) => {
        const cards = [...st.cards];
        const i = cards.findIndex((c) => c.id === id);
        const j = i + delta;
        if (i < 0 || j < 0 || j >= cards.length) return st;
        const [c] = cards.splice(i, 1);
        if (c) cards.splice(j, 0, c);
        return { ...st, cards };
      });
    },

    goCard(which) {
      const s = get();
      const cards = s.stack.cards;
      const i = cards.findIndex((c) => c.id === s.currentCardId);
      const j =
        which === 'first' ? 0 : which === 'last' ? cards.length - 1 : which === 'next' ? (i + 1) % cards.length : (i - 1 + cards.length) % cards.length;
      const c = cards[j];
      if (c) set({ currentCardId: c.id, selectedId: null });
    },
  };
  return self;
});
