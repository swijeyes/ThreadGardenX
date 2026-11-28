import { beforeEach, describe, expect, it } from 'vitest';
import { isDirty, MAX_UNDO, useStore } from './store';
import { makeStack } from './factory';
import { validateStack } from '../shared/schema';

const st = () => useStore.getState();

describe('editor store', () => {
  beforeEach(() => st().loadStack(makeStack(), 'Untitled'));

  it('adds elements and tracks dirty state through undo/redo', () => {
    expect(isDirty(st())).toBe(false);
    const id = st().addElement('button');
    expect(id).toBeTruthy();
    expect(isDirty(st())).toBe(true);
    st().undo();
    expect(isDirty(st())).toBe(false);
    st().redo();
    expect(st().stack.cards[0]!.elements).toHaveLength(1);
    expect(validateStack(st().stack).ok).toBe(true);
  });

  it('markSaved clears dirty', () => {
    st().addElement('text');
    st().markSaved(st().stack, 'Saved');
    expect(isDirty(st())).toBe(false);
    expect(st().displayName).toBe('Saved');
  });

  it('coalesces edits with the same key', () => {
    const id = st().addElement('text')!;
    for (const t of ['a', 'ab', 'abc']) st().updateElement(id, (e) => (e.type === 'text' ? { ...e, props: { ...e.props, text: t } } : e), 'Edit', 'k');
    expect(st().past).toHaveLength(2);
    st().undo();
    const el = st().stack.cards[0]!.elements[0]!;
    expect(el.type === 'text' && el.props.text).toBe('Text');
  });

  it('caps undo history', () => {
    for (let i = 0; i < MAX_UNDO + 20; i++) st().addElement('hotspot');
    expect(st().past.length).toBe(MAX_UNDO);
  });

  it('cards: new, duplicate, delete (and links to deleted cards are removed)', () => {
    st().newCard();
    const second = st().currentCardId;
    st().goCard('first');
    st().addElement('button', undefined, (e) => ({ ...e, events: { onClick: [{ type: 'goToCard', target: second, transition: 'none' }] } }));
    st().setCurrentCard(second);
    st().duplicateCard();
    expect(st().stack.cards).toHaveLength(3);
    st().setCurrentCard(second);
    st().deleteCard();
    expect(st().stack.cards).toHaveLength(2);
    expect(st().stack.cards[0]!.elements[0]!.events.onClick).toEqual([]);
    expect(validateStack(st().stack).ok).toBe(true);
  });

  it('cannot delete the last card', () => {
    st().deleteCard();
    expect(st().stack.cards).toHaveLength(1);
  });

  it('duplicate, paste and z-order', () => {
    const a = st().addElement('text')!;
    st().addElement('button');
    st().select(a);
    st().duplicateSelected();
    const els = st().stack.cards[0]!.elements;
    expect(els).toHaveLength(3);
    expect(new Set(els.map((e) => e.id)).size).toBe(3);
    st().zOrder(a, 'front');
    const sorted = [...st().stack.cards[0]!.elements].sort((x, y) => x.z - y.z);
    expect(sorted[sorted.length - 1]!.id).toBe(a);
    st().select(a);
    st().deleteSelected();
    expect(st().stack.cards[0]!.elements.some((e) => e.id === a)).toBe(false);
  });

  it('undo restores selection validity', () => {
    const id = st().addElement('text')!;
    st().select(id);
    st().undo();
    expect(st().selectedId).toBeNull();
  });

  it('adds clipart as an image, shares the asset and undoes in one step', () => {
    const a = st().addClipart('heart', 'Heart', 128)!;
    const el = st().stack.cards[0]!.elements.find((e) => e.id === a)!;
    expect(el).toMatchObject({ type: 'image', w: 128, h: 128, props: { assetId: 'clip-heart-128', alt: 'Heart', fit: 'contain' } });
    st().addClipart('heart', 'Heart', 128);
    st().addClipart('heart', 'Heart', 64);
    expect(Object.keys(st().stack.assets).sort()).toEqual(['clip-heart-128', 'clip-heart-64']);
    expect(validateStack(st().stack).ok).toBe(true);
    st().undo();
    st().undo();
    st().undo();
    expect(st().stack.cards[0]!.elements).toHaveLength(0);
    expect(Object.keys(st().stack.assets)).toHaveLength(0);
    expect(isDirty(st())).toBe(false);
  });
});
