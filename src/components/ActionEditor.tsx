import { useId } from 'react';
import type { Action, Card, Element, Stack, Transition } from '../shared/schema';
import { isValidVarName, isWebUrl, LIMITS } from '../shared/schema';
import { checkSyntax } from '../shared/runtime/expr';
import { ELEMENT_LABELS } from '../state/factory';

const TRANSITIONS: { v: Transition; label: string }[] = [
  { v: 'none', label: 'None' },
  { v: 'fade', label: 'Fade' },
  { v: 'slideLeft', label: 'Slide left' },
  { v: 'slideRight', label: 'Slide right' },
];

const ACTION_LABELS: Record<Action['type'], string> = {
  goToCard: 'Go to page',
  showHide: 'Show / hide element',
  setValue: 'Set value',
  openUrl: 'Open web link',
  media: 'Play / pause media',
  runIf: 'If … then … else',
};

export interface ActionContext {
  stack: Stack;
  card: Card;
}

function defaultAction(type: Action['type'], ctx: ActionContext): Action {
  switch (type) {
    case 'goToCard':
      return { type, target: 'next', transition: 'none' };
    case 'showHide':
      return { type, elementId: ctx.card.elements[0]?.id ?? 'none', mode: 'toggle' };
    case 'setValue':
      return { type, targetKind: 'variable', target: Object.keys(ctx.stack.variables)[0] ?? 'count', expr: '0' };
    case 'openUrl':
      return { type, url: 'https://' };
    case 'runIf':
      return { type, expr: 'true', then: [] };
    case 'media':
      return { type, elementId: ctx.card.elements.find((e) => e.type === 'video' || e.type === 'audio')?.id ?? 'none', mode: 'toggle' };
  }
}

const elementName = (el: Element) => {
  const text = el.type === 'text' ? el.props.text : el.type === 'button' ? el.props.label : el.type === 'hotspot' ? el.props.label : '';
  return `${ELEMENT_LABELS[el.type]}${text ? `: ${text.slice(0, 24)}` : ''} (${el.id})`;
};

export function ActionList({
  label,
  actions,
  onChange,
  ctx,
  depth = 1,
}: {
  label: string;
  actions: Action[] | undefined;
  onChange: (a: Action[] | undefined) => void;
  ctx: ActionContext;
  depth?: number;
}) {
  const list = actions ?? [];
  const addId = useId();
  const set = (next: Action[]) => onChange(next.length ? next : undefined);
  const update = (i: number, a: Action) => set(list.map((x, j) => (j === i ? a : x)));
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= list.length) return;
    const next = [...list];
    const [a] = next.splice(i, 1);
    if (a) next.splice(j, 0, a);
    set(next);
  };
  const canNest = depth < LIMITS.maxActionDepth;
  return (
    <fieldset className="action-list">
      <legend>{label}</legend>
      {list.length === 0 ? <p className="hint">No actions.</p> : null}
      <ol>
        {list.map((a, i) => (
          <li key={i} className="action-item">
            <div className="action-head">
              <strong>{ACTION_LABELS[a.type]}</strong>
              <span className="action-tools">
                <button type="button" className="icon-btn" aria-label="Move action up" disabled={i === 0} onClick={() => move(i, -1)}>
                  ↑
                </button>
                <button type="button" className="icon-btn" aria-label="Move action down" disabled={i === list.length - 1} onClick={() => move(i, 1)}>
                  ↓
                </button>
                <button type="button" className="icon-btn danger" aria-label="Remove action" onClick={() => set(list.filter((_, j) => j !== i))}>
                  ✕
                </button>
              </span>
            </div>
            <ActionFields action={a} onChange={(x) => update(i, x)} ctx={ctx} depth={depth} />
          </li>
        ))}
      </ol>
      {list.length < LIMITS.maxActionsPerList ? (
        <div className="row">
          <label htmlFor={addId} className="sr-only">
            Add action to {label}
          </label>
          <select
            id={addId}
            value=""
            onChange={(e) => {
              const t = e.target.value as Action['type'];
              if (t) set([...list, defaultAction(t, ctx)]);
            }}
          >
            <option value="">+ Add action…</option>
            {(Object.keys(ACTION_LABELS) as Action['type'][])
              .filter((t) => t !== 'runIf' || canNest)
              .map((t) => (
                <option key={t} value={t}>
                  {ACTION_LABELS[t]}
                </option>
              ))}
          </select>
        </div>
      ) : null}
    </fieldset>
  );
}

function Field({ label, children, error }: { label: string; children: (id: string) => React.ReactNode; error?: string | null }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {error ? (
        <span className="field-error" role="alert">
          {error}
        </span>
      ) : null}
    </div>
  );
}

function ActionFields({ action: a, onChange, ctx, depth }: { action: Action; onChange: (a: Action) => void; ctx: ActionContext; depth: number }) {
  switch (a.type) {
    case 'goToCard':
      return (
        <>
          <Field label="Target page">
            {(id) => (
              <select id={id} value={a.target} onChange={(e) => onChange({ ...a, target: e.target.value })}>
                <option value="next">Next page</option>
                <option value="prev">Previous page</option>
                <option value="back">Back (last visited)</option>
                {ctx.stack.cards.map((c, i) => (
                  <option key={c.id} value={c.id}>
                    {i + 1}. {c.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Transition">
            {(id) => (
              <select id={id} value={a.transition} onChange={(e) => onChange({ ...a, transition: e.target.value as Transition })}>
                {TRANSITIONS.map((t) => (
                  <option key={t.v} value={t.v}>
                    {t.label}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </>
      );
    case 'showHide':
      return (
        <>
          <Field label="Element" error={ctx.card.elements.some((e) => e.id === a.elementId) ? null : 'Pick an element on this page.'}>
            {(id) => (
              <select id={id} value={a.elementId} onChange={(e) => onChange({ ...a, elementId: e.target.value })}>
                {ctx.card.elements.some((e) => e.id === a.elementId) ? null : <option value={a.elementId}>(missing)</option>}
                {ctx.card.elements.map((el) => (
                  <option key={el.id} value={el.id}>
                    {elementName(el)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Mode">
            {(id) => (
              <select id={id} value={a.mode} onChange={(e) => onChange({ ...a, mode: e.target.value as 'show' | 'hide' | 'toggle' })}>
                <option value="show">Show</option>
                <option value="hide">Hide</option>
                <option value="toggle">Toggle</option>
              </select>
            )}
          </Field>
        </>
      );
    case 'setValue': {
      const targetError =
        a.targetKind === 'variable'
          ? isValidVarName(a.target)
            ? null
            : 'Use letters, digits and _ (not starting with a digit).'
          : ctx.card.elements.some((e) => e.id === a.target)
            ? null
            : 'Pick an element on this page.';
      return (
        <>
          <Field label="Set">
            {(id) => (
              <select
                id={id}
                value={a.targetKind}
                onChange={(e) => {
                  const kind = e.target.value as 'variable' | 'element';
                  onChange({ ...a, targetKind: kind, target: kind === 'element' ? (ctx.card.elements[0]?.id ?? '') : (Object.keys(ctx.stack.variables)[0] ?? 'count') });
                }}
              >
                <option value="variable">Variable</option>
                <option value="element">Element text</option>
              </select>
            )}
          </Field>
          <Field label={a.targetKind === 'variable' ? 'Variable name' : 'Element'} error={targetError}>
            {(id) =>
              a.targetKind === 'variable' ? (
                <>
                  <input id={id} type="text" list={`${id}-vars`} value={a.target} maxLength={64} spellCheck={false} onChange={(e) => onChange({ ...a, target: e.target.value })} />
                  <datalist id={`${id}-vars`}>
                    {Object.keys(ctx.stack.variables).map((v) => (
                      <option key={v} value={v} />
                    ))}
                  </datalist>
                </>
              ) : (
                <select id={id} value={a.target} onChange={(e) => onChange({ ...a, target: e.target.value })}>
                  {ctx.card.elements.map((el) => (
                    <option key={el.id} value={el.id}>
                      {elementName(el)}
                    </option>
                  ))}
                </select>
              )
            }
          </Field>
          <ExprField value={a.expr} onChange={(expr) => onChange({ ...a, expr })} label="To expression" />
        </>
      );
    }
    case 'openUrl':
      return (
        <Field label="URL (http or https)" error={isWebUrl(a.url) ? null : 'Enter a full http:// or https:// address.'}>
          {(id) => (
            <input id={id} type="url" value={a.url} maxLength={LIMITS.maxUrlLen} spellCheck={false} onChange={(e) => onChange({ ...a, url: e.target.value })} />
          )}
        </Field>
      );
    case 'media': {
      const players = ctx.card.elements.filter((e) => e.type === 'video' || e.type === 'audio');
      const found = players.some((e) => e.id === a.elementId);
      return (
        <>
          <Field label="Video or audio element" error={found ? null : 'Pick a video or audio element on this page.'}>
            {(id) => (
              <select id={id} value={a.elementId} onChange={(e) => onChange({ ...a, elementId: e.target.value })}>
                {found ? null : <option value={a.elementId}>(none)</option>}
                {players.map((el) => (
                  <option key={el.id} value={el.id}>
                    {elementName(el)}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label="Do">
            {(id) => (
              <select id={id} value={a.mode} onChange={(e) => onChange({ ...a, mode: e.target.value as 'play' | 'pause' | 'toggle' | 'stop' })}>
                <option value="play">Play</option>
                <option value="pause">Pause</option>
                <option value="toggle">Play or pause</option>
                <option value="stop">Stop (back to the start)</option>
              </select>
            )}
          </Field>
        </>
      );
    }
    case 'runIf':
      return (
        <>
          <ExprField value={a.expr} onChange={(expr) => onChange({ ...a, expr })} label="If expression is true" />
          <ActionList label="Then" actions={a.then} onChange={(then) => onChange({ ...a, then: then ?? [] })} ctx={ctx} depth={depth + 1} />
          <ActionList label="Else" actions={a.else} onChange={(e) => onChange({ ...a, else: e })} ctx={ctx} depth={depth + 1} />
        </>
      );
  }
}

function ExprField({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  const error = checkSyntax(value);
  return (
    <Field label={label} error={error}>
      {(id) => (
        <input
          id={id}
          type="text"
          className="mono"
          value={value}
          maxLength={LIMITS.maxExprLen}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  );
}
