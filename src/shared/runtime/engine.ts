/**
 * Run-mode runtime. Pure TypeScript: no DOM, no IPC. The UI feeds it events
 * and applies the returned state and effects (navigation transitions, URL
 * open requests, error messages).
 */
import type { Action, Card, Element, Stack, Transition, Value } from '../schema';
import { Budget, ExprError, lookupVar, run as runExpr, truthy, valueToString } from './expr';

export const RUNTIME_LIMITS = {
  maxActionsPerEvent: 1000,
  maxNavigationsPerEvent: 20,
  maxHistory: 100,
} as const;

export interface ElementOverride {
  visible?: boolean;
  /** Text / label / field value / selected list item. */
  value?: string;
}

export interface RunState {
  cardId: string;
  history: readonly string[];
  vars: Readonly<Record<string, Value>>;
  overrides: Readonly<Record<string, ElementOverride>>;
}

export type Effect =
  | { kind: 'navigate'; from: string; to: string; transition: Transition }
  | { kind: 'openUrl'; url: string }
  | { kind: 'media'; cardId: string; elementId: string; mode: 'play' | 'pause' | 'toggle' | 'stop' }
  | { kind: 'error'; message: string };

export interface RunResult {
  state: RunState;
  effects: Effect[];
}

const key = (cardId: string, elementId: string) => `${cardId}/${elementId}`;

function nullProto<T>(src: Readonly<Record<string, T>>): Record<string, T> {
  const out = Object.create(null) as Record<string, T>;
  for (const k of Object.keys(src)) out[k] = src[k] as T;
  return out;
}

export function findCard(stack: Stack, id: string): Card | undefined {
  return stack.cards.find((c) => c.id === id);
}

export function findElement(card: Card | undefined, id: string): Element | undefined {
  return card?.elements.find((e) => e.id === id);
}

/** Mutable working copy used while one event is processed. */
class Ctx {
  cardId: string;
  history: string[];
  vars: Record<string, Value>;
  overrides: Record<string, ElementOverride>;
  effects: Effect[] = [];
  actions = 0;
  navigations = 0;
  budget = new Budget();

  constructor(
    readonly stack: Stack,
    s: RunState,
  ) {
    this.cardId = s.cardId;
    this.history = [...s.history];
    this.vars = nullProto(s.vars);
    this.overrides = nullProto(s.overrides);
  }

  freeze(): RunResult {
    return {
      state: { cardId: this.cardId, history: this.history, vars: this.vars, overrides: this.overrides },
      effects: this.effects,
    };
  }

  setOverride(cardId: string, elementId: string, patch: ElementOverride) {
    const k = key(cardId, elementId);
    this.overrides[k] = { ...(Object.prototype.hasOwnProperty.call(this.overrides, k) ? this.overrides[k] : {}), ...patch };
  }
}

class StopEvent extends Error {}

function runActions(ctx: Ctx, actions: readonly Action[] | undefined): void {
  if (!actions) return;
  for (const a of actions) {
    if (++ctx.actions > RUNTIME_LIMITS.maxActionsPerEvent) throw new ExprError('Too many actions ran for one event.');
    ctx.budget.tick();
    runAction(ctx, a);
  }
}

function resolveTarget(ctx: Ctx, target: string): string | undefined {
  const cards = ctx.stack.cards;
  const i = cards.findIndex((c) => c.id === ctx.cardId);
  switch (target) {
    case 'next':
      return cards[(i + 1) % cards.length]?.id;
    case 'prev':
      return cards[(i - 1 + cards.length) % cards.length]?.id;
    case 'back':
      return ctx.history[ctx.history.length - 1];
    default:
      return findCard(ctx.stack, target)?.id;
  }
}

function navigate(ctx: Ctx, target: string, transition: Transition): void {
  const to = resolveTarget(ctx, target);
  if (!to || to === ctx.cardId) return;
  if (++ctx.navigations > RUNTIME_LIMITS.maxNavigationsPerEvent)
    throw new ExprError('Too many page changes for one event (possible loop).');
  const from = ctx.cardId;
  if (target === 'back') ctx.history.pop();
  else {
    ctx.history.push(from);
    if (ctx.history.length > RUNTIME_LIMITS.maxHistory) ctx.history.shift();
  }
  ctx.cardId = to;
  ctx.effects.push({ kind: 'navigate', from, to, transition });
  runActions(ctx, findCard(ctx.stack, to)?.onOpen);
}

function runAction(ctx: Ctx, a: Action): void {
  switch (a.type) {
    case 'goToCard':
      navigate(ctx, a.target, a.transition);
      return;
    case 'showHide': {
      const el = findElement(findCard(ctx.stack, ctx.cardId), a.elementId);
      if (!el) return;
      const current = elementVisible(ctx.overrides, ctx.cardId, el);
      const visible = a.mode === 'show' ? true : a.mode === 'hide' ? false : !current;
      ctx.setOverride(ctx.cardId, el.id, { visible });
      return;
    }
    case 'setValue': {
      const v = runExpr(a.expr, ctx.vars, ctx.budget);
      if (a.targetKind === 'variable') ctx.vars[a.target] = v;
      else if (findElement(findCard(ctx.stack, ctx.cardId), a.target))
        ctx.setOverride(ctx.cardId, a.target, { value: valueToString(v) });
      return;
    }
    case 'openUrl':
      // At most one link prompt per event, so a stack cannot flood the user
      // with confirmation dialogs (SECURITY_AUDIT M-1).
      if (a.url && !ctx.effects.some((e) => e.kind === 'openUrl')) ctx.effects.push({ kind: 'openUrl', url: a.url });
      return;
    case 'media': {
      const el = findElement(findCard(ctx.stack, ctx.cardId), a.elementId);
      if (el && (el.type === 'video' || el.type === 'audio'))
        ctx.effects.push({ kind: 'media', cardId: ctx.cardId, elementId: el.id, mode: a.mode });
      return;
    }
    case 'runIf': {
      const cond = truthy(runExpr(a.expr, ctx.vars, ctx.budget));
      runActions(ctx, cond ? a.then : a.else);
      return;
    }
  }
}

function guarded(stack: Stack, state: RunState, body: (ctx: Ctx) => void): RunResult {
  const ctx = new Ctx(stack, state);
  try {
    body(ctx);
  } catch (e) {
    if (e instanceof StopEvent) return ctx.freeze();
    const message = e instanceof ExprError ? e.message : 'The script stopped because of an error.';
    ctx.effects.push({ kind: 'error', message });
  }
  return ctx.freeze();
}

/** Start running a stack at `cardId` (or the first card). */
export function startRun(stack: Stack, cardId?: string): RunResult {
  const start = (cardId && findCard(stack, cardId)?.id) ?? stack.cards[0]?.id ?? '';
  const initial: RunState = { cardId: start, history: [], vars: nullProto(stack.variables), overrides: Object.create(null) as Record<string, ElementOverride> };
  return guarded(stack, initial, (ctx) => runActions(ctx, findCard(stack, start)?.onOpen));
}

export function dispatchClick(stack: Stack, state: RunState, elementId: string): RunResult {
  const el = findElement(findCard(stack, state.cardId), elementId);
  if (!el || !elementVisible(state.overrides, state.cardId, el)) return { state, effects: [] };
  return guarded(stack, state, (ctx) => runActions(ctx, el.events.onClick));
}

/** A field was edited or a list item chosen in run mode. */
export function dispatchChange(stack: Stack, state: RunState, elementId: string, value: string): RunResult {
  const el = findElement(findCard(stack, state.cardId), elementId);
  if (!el || (el.type !== 'field' && el.type !== 'list')) return { state, effects: [] };
  return guarded(stack, state, (ctx) => {
    ctx.setOverride(ctx.cardId, el.id, { value });
    const variable = el.props.variable;
    if (variable) ctx.vars[variable] = value;
    runActions(ctx, el.events.onChange);
  });
}

/** Navigate directly (keyboard arrows in run mode). */
export function goTo(stack: Stack, state: RunState, target: string, transition: Transition = 'none'): RunResult {
  return guarded(stack, state, (ctx) => navigate(ctx, target, transition));
}

export function elementVisible(overrides: RunState['overrides'], cardId: string, el: Element): boolean {
  const k = key(cardId, el.id);
  const o = Object.prototype.hasOwnProperty.call(overrides, k) ? overrides[k] : undefined;
  return o?.visible ?? el.visible;
}

/** Replace `{{name}}` with the variable's value. Plain string substitution only. */
export function interpolate(text: string, vars: RunState['vars']): string {
  return text.replace(/\{\{\s*([A-Za-z_][A-Za-z0-9_]{0,63})\s*\}\}/g, (m, name: string) => {
    const v = lookupVar(vars, name);
    return v === undefined ? m : valueToString(v);
  });
}

/** The value shown for an element in run mode. */
export function elementValue(state: RunState, el: Element): string {
  const k = key(state.cardId, el.id);
  const o = Object.prototype.hasOwnProperty.call(state.overrides, k) ? state.overrides[k] : undefined;
  switch (el.type) {
    case 'text':
      return o?.value ?? interpolate(el.props.text, state.vars);
    case 'button':
      return o?.value ?? interpolate(el.props.label, state.vars);
    case 'field': {
      const bound = el.props.variable ? lookupVar(state.vars, el.props.variable) : undefined;
      return bound !== undefined ? valueToString(bound) : (o?.value ?? el.props.value);
    }
    case 'list': {
      const bound = el.props.variable ? lookupVar(state.vars, el.props.variable) : undefined;
      return bound !== undefined ? valueToString(bound) : (o?.value ?? '');
    }
    default:
      return o?.value ?? '';
  }
}
