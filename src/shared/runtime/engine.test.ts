import { describe, expect, it } from 'vitest';
import type { Action, Card, Element, Stack } from '../schema';
import { validateStack } from '../schema';
import { dispatchChange, dispatchClick, elementValue, elementVisible, goTo, interpolate, startRun, RUNTIME_LIMITS } from './engine';

const btn = (id: string, onClick: Action[], label = id): Element => ({
  id, type: 'button', x: 0, y: 0, w: 100, h: 40, z: 0, visible: true,
  props: { label, variant: 'primary', style: { fontSize: 16 } }, events: { onClick },
});
const text = (id: string, t: string, visible = true): Element => ({
  id, type: 'text', x: 0, y: 0, w: 100, h: 40, z: 0, visible,
  props: { text: t, align: 'left', bold: false, style: { fontSize: 16 } }, events: {},
});
const card = (id: string, elements: Element[], onOpen?: Action[]): Card => ({ id, name: id, background: {}, elements, ...(onOpen ? { onOpen } : {}) });

/** The Phase 4 acceptance stack: 4 linked cards, a counter and show/hide. */
function sample(): Stack {
  const s: Stack = {
    schemaVersion: 1, id: 'stk', name: 'Sample', createdAt: '', updatedAt: '',
    variables: Object.assign(Object.create(null), { count: 0 }),
    assets: Object.create(null),
    cards: [
      card('home', [
        btn('inc', [{ type: 'setValue', targetKind: 'variable', target: 'count', expr: 'count + 1' }]),
        text('counter', 'Count: {{count}}'),
        text('secret', 'Hidden!', false),
        btn('toggle', [{ type: 'showHide', elementId: 'secret', mode: 'toggle' }]),
        btn('toB', [{ type: 'goToCard', target: 'b', transition: 'slideLeft' }]),
        btn('ifBig', [{ type: 'runIf', expr: 'count >= 2', then: [{ type: 'goToCard', target: 'd', transition: 'fade' }], else: [{ type: 'setValue', targetKind: 'element', target: 'counter', expr: '"too small"' }] }]),
        btn('web', [{ type: 'openUrl', url: 'https://example.com' }]),
      ]),
      card('b', [btn('next', [{ type: 'goToCard', target: 'next', transition: 'none' }]), btn('back', [{ type: 'goToCard', target: 'back', transition: 'none' }])]),
      card('c', [btn('prev', [{ type: 'goToCard', target: 'prev', transition: 'none' }])], [{ type: 'setValue', targetKind: 'variable', target: 'count', expr: 'count + 100' }]),
      card('d', [btn('wrap', [{ type: 'goToCard', target: 'next', transition: 'none' }])]),
    ],
  };
  const v = validateStack(s);
  if (!v.ok) throw new Error(v.error);
  return s;
}

describe('runtime', () => {
  it('starts at the requested card', () => {
    const s = sample();
    expect(startRun(s).state.cardId).toBe('home');
    expect(startRun(s, 'c').state.cardId).toBe('c');
    expect(startRun(s, 'nope').state.cardId).toBe('home');
  });

  it('counter variable + interpolation', () => {
    const s = sample();
    let st = startRun(s).state;
    st = dispatchClick(s, st, 'inc').state;
    st = dispatchClick(s, st, 'inc').state;
    expect(st.vars.count).toBe(2);
    expect(elementValue(st, s.cards[0]!.elements[1]!)).toBe('Count: 2');
    // The stack definition is never mutated.
    expect(s.variables.count).toBe(0);
  });

  it('show/hide toggles', () => {
    const s = sample();
    let st = startRun(s).state;
    const secret = s.cards[0]!.elements[2]!;
    expect(elementVisible(st.overrides, 'home', secret)).toBe(false);
    st = dispatchClick(s, st, 'toggle').state;
    expect(elementVisible(st.overrides, 'home', secret)).toBe(true);
    st = dispatchClick(s, st, 'toggle').state;
    expect(elementVisible(st.overrides, 'home', secret)).toBe(false);
  });

  it('hidden elements cannot be clicked', () => {
    const s = sample();
    s.cards[0]!.elements[0] = { ...s.cards[0]!.elements[0]!, visible: false };
    const st = startRun(s).state;
    expect(dispatchClick(s, st, 'inc').state.vars.count).toBe(0);
  });

  it('navigates next / prev / back with history and onOpen', () => {
    const s = sample();
    let r = dispatchClick(s, startRun(s).state, 'toB');
    expect(r.state.cardId).toBe('b');
    expect(r.effects).toContainEqual({ kind: 'navigate', from: 'home', to: 'b', transition: 'slideLeft' });
    r = dispatchClick(s, r.state, 'next');
    expect(r.state.cardId).toBe('c');
    expect(r.state.vars.count).toBe(100); // onOpen ran
    r = dispatchClick(s, r.state, 'prev');
    expect(r.state.cardId).toBe('b');
    r = goTo(s, r.state, 'back');
    expect(r.state.cardId).toBe('c');
    r = goTo(s, r.state, 'back');
    expect(r.state.cardId).toBe('b');
    r = dispatchClick(s, r.state, 'back');
    expect(r.state.cardId).toBe('home');
    expect(r.state.history).toEqual([]);
  });

  it('next wraps around', () => {
    const s = sample();
    const r = dispatchClick(s, startRun(s, 'd').state, 'wrap');
    expect(r.state.cardId).toBe('home');
  });

  it('runIf then / else and setting element text', () => {
    const s = sample();
    let r = dispatchClick(s, startRun(s).state, 'ifBig');
    expect(r.state.cardId).toBe('home');
    expect(elementValue(r.state, s.cards[0]!.elements[1]!)).toBe('too small');
    let st = r.state;
    st = dispatchClick(s, st, 'inc').state;
    st = dispatchClick(s, st, 'inc').state;
    r = dispatchClick(s, st, 'ifBig');
    expect(r.state.cardId).toBe('d');
  });

  it('openUrl becomes an effect (Rust validates and confirms)', () => {
    const s = sample();
    expect(dispatchClick(s, startRun(s).state, 'web').effects).toEqual([{ kind: 'openUrl', url: 'https://example.com' }]);
  });

  it('emits at most one openUrl per event (M-1)', () => {
    const s = sample();
    const many = Array.from({ length: 40 }, () => ({ type: 'openUrl' as const, url: 'https://example.com/x' }));
    s.cards[0]!.elements.push(btn('flood', many));
    const r = dispatchClick(s, startRun(s).state, 'flood');
    expect(r.effects.filter((e) => e.kind === 'openUrl')).toHaveLength(1);
  });

  it('script errors stop the event safely and keep earlier changes', () => {
    const s = sample();
    s.cards[0]!.elements.push(btn('bad', [
      { type: 'setValue', targetKind: 'variable', target: 'count', expr: '5' },
      { type: 'setValue', targetKind: 'variable', target: 'count', expr: 'nope + 1' },
      { type: 'setValue', targetKind: 'variable', target: 'count', expr: '99' },
    ]));
    const r = dispatchClick(s, startRun(s).state, 'bad');
    expect(r.state.vars.count).toBe(5);
    expect(r.effects).toEqual([{ kind: 'error', message: "Unknown variable 'nope'." }]);
  });

  it('onOpen navigation loops are cut off', () => {
    const s = sample();
    s.cards[1] = { ...s.cards[1]!, onOpen: [{ type: 'goToCard', target: 'c', transition: 'none' }] };
    s.cards[2] = { ...s.cards[2]!, onOpen: [{ type: 'goToCard', target: 'b', transition: 'none' }] };
    const r = dispatchClick(s, startRun(s).state, 'toB');
    expect(r.effects.filter((e) => e.kind === 'navigate').length).toBe(RUNTIME_LIMITS.maxNavigationsPerEvent);
    expect(r.effects[r.effects.length - 1]).toMatchObject({ kind: 'error' });
  });

  it('variable names like __proto__ stay inert', () => {
    const s = sample();
    const st = startRun(s).state;
    expect(interpolate('{{__proto__}} {{constructor}}', st.vars)).toBe('{{__proto__}} {{constructor}}');
  });

  it('field changes update bound variables and fire onChange', () => {
    const s = sample();
    const field: Element = {
      id: 'f', type: 'field', x: 0, y: 0, w: 10, h: 10, z: 0, visible: true,
      props: { placeholder: '', value: '', multiline: false, variable: 'who', style: { fontSize: 16 } },
      events: { onChange: [{ type: 'setValue', targetKind: 'variable', target: 'count', expr: 'length(who)' }] },
    };
    s.cards[0]!.elements.push(field);
    const r = dispatchChange(s, startRun(s).state, 'f', 'Grace');
    expect(r.state.vars.who).toBe('Grace');
    expect(r.state.vars.count).toBe(5);
    expect(elementValue(r.state, field)).toBe('Grace');
  });
});
