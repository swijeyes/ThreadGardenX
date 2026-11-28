import { useEffect, useId, useRef, useState } from 'react';
import type { Element, Stack, TextStyle, Value } from '../shared/schema';
import { isValidVarName, LIMITS, THEME_TOKENS } from '../shared/schema';
import { ELEMENT_LABELS, genId } from '../state/factory';
import { currentCard, useStore } from '../state/store';
import { importImage, ImageImportError } from '../images';
import { ActionList } from './ActionEditor';
import { importMedia } from './Palette';
import { formatBytes } from '../media';

function Row({ label, children }: { label: string; children: (id: string) => React.ReactNode }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children(id)}
    </div>
  );
}

/** Numeric input that commits on blur / Enter and clamps to a range. */
function NumberInput({ id, value, min, max, onCommit }: { id: string; value: number; min: number; max: number; onCommit: (n: number) => void }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = () => {
    const n = Number(draft);
    if (draft.trim() === '' || !Number.isFinite(n)) return setDraft(String(value));
    const c = Math.round(Math.min(max, Math.max(min, n)));
    if (c !== value) onCommit(c);
    else setDraft(String(value));
  };
  return (
    <input
      id={id}
      type="number"
      inputMode="numeric"
      value={draft}
      min={min}
      max={max}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && commit()}
    />
  );
}

export function ColorSelect({ id, value, onChange, allowDefault = true }: { id: string; value: string | undefined; onChange: (v: string | undefined) => void; allowDefault?: boolean }) {
  const isHex = !!value && value.startsWith('#');
  return (
    <div className="row color-row">
      <select id={id} value={isHex ? 'custom' : (value ?? '')} onChange={(e) => onChange(e.target.value === '' ? undefined : e.target.value === 'custom' ? '#888888' : e.target.value)}>
        {allowDefault ? <option value="">Default</option> : null}
        {THEME_TOKENS.map((t) => (
          <option key={t} value={t}>
            Theme: {t}
          </option>
        ))}
        <option value="custom">Custom…</option>
      </select>
      {isHex ? <input type="color" aria-label="Custom color" value={value} onChange={(e) => /^#[0-9a-fA-F]{6}$/.test(e.target.value) && onChange(e.target.value)} /> : null}
    </div>
  );
}

function ImagePicker({ label, onPicked }: { label: string; onPicked: (assetId: string, w: number, h: number) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  const { apply, toast } = useStore.getState();
  return (
    <>
      <button type="button" className="btn" onClick={() => ref.current?.click()}>
        {label}
      </button>
      <input
        ref={ref}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          try {
            const img = await importImage(file);
            const assetId = genId('img');
            apply('Add image asset', (s) => ({ ...s, assets: Object.assign(Object.create(null), s.assets, { [assetId]: { mime: img.mime, bytesBase64: img.bytesBase64 } }) }));
            onPicked(assetId, img.width, img.height);
          } catch (err) {
            toast('error', err instanceof ImageImportError ? err.message : 'The image could not be imported.');
          }
        }}
      />
    </>
  );
}

export function Inspector() {
  const stack = useStore((s) => s.stack);
  const currentCardId = useStore((s) => s.currentCardId);
  const selectedId = useStore((s) => s.selectedId);
  const card = currentCard({ stack, currentCardId });
  const el = card.elements.find((e) => e.id === selectedId);
  return (
    <aside className="inspector panel" aria-label="Inspector">
      {el ? <ElementInspector el={el} /> : <CardInspector />}
    </aside>
  );
}

function StyleFields({ style, onChange }: { style: TextStyle; onChange: (s: TextStyle) => void }) {
  return (
    <section>
      <h3>Style</h3>
      <Row label="Font size">{(id) => <NumberInput id={id} value={style.fontSize} min={LIMITS.fontMin} max={LIMITS.fontMax} onCommit={(fontSize) => onChange({ ...style, fontSize })} />}</Row>
      <Row label="Text color">{(id) => <ColorSelect id={id} value={style.textColor} onChange={(textColor) => onChange(omitUndef({ ...style, textColor }))} />}</Row>
      <Row label="Fill">{(id) => <ColorSelect id={id} value={style.fill} onChange={(fill) => onChange(omitUndef({ ...style, fill }))} />}</Row>
    </section>
  );
}

function omitUndef<T extends object>(o: T): T {
  const out = { ...o };
  for (const k of Object.keys(out) as (keyof T)[]) if (out[k] === undefined) delete out[k];
  return out;
}

function ElementInspector({ el }: { el: Element }) {
  const stack = useStore((s) => s.stack);
  const currentCardId = useStore((s) => s.currentCardId);
  const card = currentCard({ stack, currentCardId });
  const { updateElement, zOrder, duplicateSelected, deleteSelected } = useStore.getState();
  const upd = (fn: (e: Element) => Element, label = 'Edit element', key?: string) => updateElement(el.id, fn, label, key);
  const setProps = (patch: Record<string, unknown>, key?: string) =>
    upd((e) => ({ ...e, props: omitUndef({ ...e.props, ...patch }) }) as Element, 'Edit properties', key ? `${key}-${el.id}` : undefined);
  const ctx = { stack, card };

  return (
    <div className="inspector-body">
      <h2>
        {ELEMENT_LABELS[el.type]} <span className="muted small">{el.id}</span>
      </h2>

      <section>
        {el.type === 'text' ? (
          <>
            <Row label="Text">{(id) => <textarea id={id} rows={4} value={el.props.text} maxLength={LIMITS.maxTextLen} onChange={(e) => setProps({ text: e.target.value }, 'text')} />}</Row>
            <p className="hint">Use {'{{name}}'} to show a variable in Run mode.</p>
            <Row label="Align">
              {(id) => (
                <select id={id} value={el.props.align} onChange={(e) => setProps({ align: e.target.value })}>
                  <option value="left">Left</option>
                  <option value="center">Center</option>
                  <option value="right">Right</option>
                </select>
              )}
            </Row>
            <label className="check">
              <input type="checkbox" checked={el.props.bold} onChange={(e) => setProps({ bold: e.target.checked })} /> Bold
            </label>
          </>
        ) : null}
        {el.type === 'button' ? (
          <>
            <Row label="Label">{(id) => <input id={id} type="text" value={el.props.label} maxLength={LIMITS.maxNameLen} onChange={(e) => setProps({ label: e.target.value }, 'label')} />}</Row>
            <Row label="Variant">
              {(id) => (
                <select id={id} value={el.props.variant} onChange={(e) => setProps({ variant: e.target.value })}>
                  <option value="primary">Primary</option>
                  <option value="secondary">Secondary</option>
                  <option value="plain">Plain</option>
                </select>
              )}
            </Row>
          </>
        ) : null}
        {el.type === 'image' ? (
          <>
            <div className="row wrap">
              <ImagePicker label={el.props.assetId ? 'Replace image…' : 'Choose image…'} onPicked={(assetId) => setProps({ assetId })} />
              {el.props.assetId ? (
                <button type="button" className="btn" onClick={() => setProps({ assetId: undefined })}>
                  Remove image
                </button>
              ) : null}
            </div>
            <Row label="Alt text (for screen readers)">{(id) => <input id={id} type="text" value={el.props.alt} maxLength={LIMITS.maxAltLen} onChange={(e) => setProps({ alt: e.target.value }, 'alt')} />}</Row>
            <Row label="Fit">
              {(id) => (
                <select id={id} value={el.props.fit} onChange={(e) => setProps({ fit: e.target.value })}>
                  <option value="contain">Contain</option>
                  <option value="cover">Cover</option>
                  <option value="fill">Stretch</option>
                </select>
              )}
            </Row>
          </>
        ) : null}
        {el.type === 'field' ? (
          <>
            <Row label="Placeholder">{(id) => <input id={id} type="text" value={el.props.placeholder} maxLength={LIMITS.maxNameLen} onChange={(e) => setProps({ placeholder: e.target.value }, 'ph')} />}</Row>
            <Row label="Initial value">{(id) => <input id={id} type="text" value={el.props.value} onChange={(e) => setProps({ value: e.target.value.slice(0, LIMITS.maxTextLen) }, 'value')} />}</Row>
            <label className="check">
              <input type="checkbox" checked={el.props.multiline} onChange={(e) => setProps({ multiline: e.target.checked })} /> Multiple lines
            </label>
            <VariableBinding value={el.props.variable} onChange={(variable) => setProps({ variable })} />
          </>
        ) : null}
        {el.type === 'list' ? (
          <>
            <Row label="Items (one per line)">
              {(id) => (
                <textarea
                  id={id}
                  rows={5}
                  value={el.props.items.join('\n')}
                  onChange={(e) => setProps({ items: e.target.value.split('\n').slice(0, LIMITS.maxListItems).map((s) => s.slice(0, LIMITS.maxListItemLen)) }, 'items')}
                />
              )}
            </Row>
            <VariableBinding value={el.props.variable} onChange={(variable) => setProps({ variable })} />
          </>
        ) : null}
        {el.type === 'video' || el.type === 'audio' ? (
          <MediaFields el={el} setProps={setProps} />
        ) : null}
        {el.type === 'hotspot' ? (
          <>
            <Row label="Label (for screen readers)">{(id) => <input id={id} type="text" value={el.props.label} maxLength={LIMITS.maxNameLen} onChange={(e) => setProps({ label: e.target.value }, 'label')} />}</Row>
            <label className="check">
              <input type="checkbox" checked={el.props.showOutline} onChange={(e) => setProps({ showOutline: e.target.checked })} /> Show outline in Run mode
            </label>
          </>
        ) : null}
      </section>

      {el.type === 'video' || el.type === 'audio' ? null : (
      <section>
        {el.type === 'field' || el.type === 'list' ? (
          <ActionList label="On change" actions={el.events.onChange} ctx={ctx} onChange={(onChange) => upd((e) => ({ ...e, events: omitUndef({ ...e.events, onChange }) }), 'Edit actions', `act-${el.id}`)} />
        ) : (
          <ActionList label="On click" actions={el.events.onClick} ctx={ctx} onChange={(onClick) => upd((e) => ({ ...e, events: omitUndef({ ...e.events, onClick }) }), 'Edit actions', `act-${el.id}`)} />
        )}
      </section>
      )}

      {'style' in el.props ? <StyleFields style={el.props.style} onChange={(style) => setProps({ style })} /> : null}

      <section>
        <h3>Layout</h3>
        <div className="grid2">
          {(['x', 'y', 'w', 'h'] as const).map((k) => (
            <Row key={k} label={{ x: 'X', y: 'Y', w: 'Width', h: 'Height' }[k]}>
              {(id) => (
                <NumberInput
                  id={id}
                  value={el[k]}
                  min={k === 'w' || k === 'h' ? LIMITS.sizeMin : LIMITS.coordMin}
                  max={k === 'w' || k === 'h' ? LIMITS.sizeMax : LIMITS.coordMax}
                  onCommit={(n) => upd((e) => ({ ...e, [k]: n }), 'Change layout')}
                />
              )}
            </Row>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={el.visible} onChange={(e) => upd((x) => ({ ...x, visible: e.target.checked }), 'Toggle visibility')} /> Visible when page opens
        </label>
        <div className="row wrap" role="group" aria-label="Arrange">
          <button type="button" className="btn" onClick={() => zOrder(el.id, 'front')}>To front</button>
          <button type="button" className="btn" onClick={() => zOrder(el.id, 'forward')}>Forward</button>
          <button type="button" className="btn" onClick={() => zOrder(el.id, 'backward')}>Backward</button>
          <button type="button" className="btn" onClick={() => zOrder(el.id, 'back')}>To back</button>
        </div>
        <div className="row wrap">
          <button type="button" className="btn" onClick={duplicateSelected}>Duplicate</button>
          <button type="button" className="btn danger" onClick={deleteSelected}>Delete</button>
        </div>
      </section>
    </div>
  );
}

function MediaFields({
  el,
  setProps,
}: {
  el: Extract<Element, { type: 'video' | 'audio' }>;
  setProps: (patch: Record<string, unknown>) => void;
}) {
  const media = useStore((s) => s.stack.media);
  const p = el.props;
  const info = p.mediaId && media && Object.prototype.hasOwnProperty.call(media, p.mediaId) ? media[p.mediaId] : undefined;
  return (
    <>
      <p className="media-info">
        {info ? (
          <>
            <strong>{info.name}</strong>
            <span className="muted small">
              {' '}
              {info.mime.split('/')[1]?.toUpperCase()} · {formatBytes(info.size)}
            </span>
          </>
        ) : (
          <span className="muted">No file chosen yet.</span>
        )}
      </p>
      <div className="row wrap">
        <button type="button" className="btn" onClick={() => void importMedia(undefined, el.id)}>
          {info ? 'Replace file…' : 'Choose video or audio…'}
        </button>
      </div>
      <label className="check">
        <input type="checkbox" checked={p.controls} onChange={(e) => setProps({ controls: e.target.checked })} /> Show player controls
      </label>
      <label className="check">
        <input type="checkbox" checked={p.autoplay} onChange={(e) => setProps({ autoplay: e.target.checked })} /> Play when the page opens
      </label>
      <label className="check">
        <input type="checkbox" checked={p.loop} onChange={(e) => setProps({ loop: e.target.checked })} /> Loop
      </label>
      {el.type === 'video' ? (
        <label className="check">
          <input type="checkbox" checked={p.muted} onChange={(e) => setProps({ muted: e.target.checked })} /> Muted
        </label>
      ) : null}
      {!p.controls && el.type === 'audio' ? <p className="hint">Without controls the player is invisible in Play mode; start it with a “Play / pause media” action.</p> : null}
    </>
  );
}

function VariableBinding({ value, onChange }: { value: string | undefined; onChange: (v: string | undefined) => void }) {
  const [draft, setDraft] = useState(value ?? '');
  useEffect(() => setDraft(value ?? ''), [value]);
  const valid = draft === '' || isValidVarName(draft);
  return (
    <Row label="Store value in variable">
      {(id) => (
        <>
          <input
            id={id}
            type="text"
            value={draft}
            maxLength={64}
            spellCheck={false}
            placeholder="(none)"
            onChange={(e) => {
              setDraft(e.target.value);
              if (e.target.value === '') onChange(undefined);
              else if (isValidVarName(e.target.value)) onChange(e.target.value);
            }}
          />
          {!valid ? <span className="field-error" role="alert">Use letters, digits and _ (not starting with a digit).</span> : null}
        </>
      )}
    </Row>
  );
}

function CardInspector() {
  const stack = useStore((s) => s.stack);
  const currentCardId = useStore((s) => s.currentCardId);
  const card = currentCard({ stack, currentCardId });
  const { updateCard, apply } = useStore.getState();
  return (
    <div className="inspector-body">
      <h2>Page</h2>
      <section>
        <Row label="Page name">
          {(id) => (
            <input id={id} type="text" value={card.name} maxLength={LIMITS.maxNameLen} onChange={(e) => e.target.value.trim() && updateCard((c) => ({ ...c, name: e.target.value }), 'Rename page', `name-${card.id}`)} />
          )}
        </Row>
        <Row label="Background color">
          {(id) => <ColorSelect id={id} value={card.background.color} onChange={(color) => updateCard((c) => ({ ...c, background: omitUndef({ ...c.background, color }) }), 'Page background')} />}
        </Row>
        <div className="row wrap">
          <ImagePicker label={card.background.assetId ? 'Replace background image…' : 'Background image…'} onPicked={(assetId) => updateCard((c) => ({ ...c, background: { ...c.background, assetId } }), 'Page background')} />
          {card.background.assetId ? (
            <button type="button" className="btn" onClick={() => updateCard((c) => ({ ...c, background: omitUndef({ ...c.background, assetId: undefined }) }), 'Page background')}>
              Remove image
            </button>
          ) : null}
        </div>
      </section>
      <section>
        <ActionList label="When page opens" actions={card.onOpen} ctx={{ stack, card }} onChange={(onOpen) => updateCard((c) => omitUndef({ ...c, onOpen }), 'Edit actions', `open-${card.id}`)} />
      </section>
      <StackFields stack={stack} apply={apply} />
    </div>
  );
}

function parseValue(raw: string): Value {
  if (raw === 'true') return true;
  if (raw === 'false') return false;
  if (/^-?(\d+\.?\d*|\.\d+)$/.test(raw.trim())) return Number(raw);
  return raw.slice(0, LIMITS.maxValueStringLen);
}

function StackFields({ stack, apply }: { stack: Stack; apply: (l: string, f: (s: Stack) => Stack, k?: string) => void }) {
  const [newVar, setNewVar] = useState('');
  const vars = Object.keys(stack.variables);
  const setVars = (fn: (v: Record<string, Value>) => void, label: string, key?: string) =>
    apply(
      label,
      (s) => {
        const v = Object.assign(Object.create(null) as Record<string, Value>, s.variables);
        fn(v);
        return { ...s, variables: v };
      },
      key,
    );
  const newValid = isValidVarName(newVar) && !vars.includes(newVar);
  return (
    <section>
      <h3>Garden</h3>
      <Row label="Garden name">
        {(id) => <input id={id} type="text" value={stack.name} maxLength={LIMITS.maxNameLen} onChange={(e) => e.target.value.trim() && apply('Rename garden', (s) => ({ ...s, name: e.target.value }), 'stack-name')} />}
      </Row>
      <h4>Variables</h4>
      <p className="hint">Starting values each time the garden plays. Text, numbers, true or false.</p>
      <ul className="var-list">
        {vars.map((k) => (
          <li key={k} className="row">
            <Row label={k}>
              {(id) => (
                <input id={id} type="text" className="mono" value={String(stack.variables[k])} onChange={(e) => setVars((v) => (v[k] = parseValue(e.target.value)), 'Edit variable', `var-${k}`)} />
              )}
            </Row>
            <button type="button" className="icon-btn danger" aria-label={`Remove variable ${k}`} onClick={() => setVars((v) => delete v[k], 'Remove variable')}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      {vars.length < LIMITS.maxVariables ? (
        <form
          className="row"
          onSubmit={(e) => {
            e.preventDefault();
            if (!newValid) return;
            setVars((v) => (v[newVar] = 0), 'Add variable');
            setNewVar('');
          }}
        >
          <label className="sr-only" htmlFor="new-var">New variable name</label>
          <input id="new-var" type="text" className="mono" placeholder="newVariable" value={newVar} maxLength={64} spellCheck={false} onChange={(e) => setNewVar(e.target.value)} />
          <button type="submit" className="btn" disabled={!newValid}>Add</button>
        </form>
      ) : null}
    </section>
  );
}
