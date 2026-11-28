/**
 * Run mode: plays the stack using the pure runtime in src/shared/runtime.
 * Effects returned by the runtime are applied here (transitions, URL opening
 * through the Rust `url_open` command, error toasts).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Card, Transition } from '../shared/schema';
import { dispatchChange, dispatchClick, elementValue, elementVisible, findCard, goTo, startRun, type Effect, type RunResult, type RunState } from '../shared/runtime/engine';
import { useStore } from '../state/store';
import { CARD_H, CARD_W } from '../state/factory';
import { call, inTauri } from '../ipc';
import { byZ, cardBackground, ElementBody, elementBox } from './ElementView';
import { useFitScale } from './useFitScale';

const TRANSITION_MS = 280;

const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

interface Outgoing {
  card: Card;
  state: RunState;
  transition: Transition;
  key: number;
}

export function RunView({ onExit }: { onExit: () => void }) {
  const stack = useStore((s) => s.stack);
  const startCard = useStore((s) => s.currentCardId);
  const toast = useStore((s) => s.toast);
  const [state, setState] = useState<RunState | null>(null);
  const [outgoing, setOutgoing] = useState<Outgoing | null>(null);
  const [enterTransition, setEnterTransition] = useState<{ t: Transition; key: number }>({ t: 'none', key: 0 });
  const seq = useRef(0);
  const stateRef = useRef<RunState | null>(null);
  const { ref, scale } = useFitScale(24, 3);
  const rootRef = useRef<HTMLDivElement>(null);

  const handle = useCallback(
    (result: RunResult) => {
      const prev = stateRef.current;
      stateRef.current = result.state;
      setState(result.state);
      const navs = result.effects.filter((e): e is Extract<Effect, { kind: 'navigate' }> => e.kind === 'navigate');
      const lastNav = navs[navs.length - 1];
      if (lastNav && prev && !reducedMotion() && lastNav.transition !== 'none') {
        const card = findCard(stack, prev.cardId);
        const key = ++seq.current;
        if (card) setOutgoing({ card, state: prev, transition: lastNav.transition, key });
        setEnterTransition({ t: lastNav.transition, key });
        window.setTimeout(() => setOutgoing((o) => (o && o.key === key ? null : o)), TRANSITION_MS);
      }
      const mediaEffects = result.effects.filter((e): e is Extract<Effect, { kind: 'media' }> => e.kind === 'media');
      if (mediaEffects.length) {
        // Apply after React has rendered the (possibly new) page.
        window.requestAnimationFrame(() => {
          for (const m of mediaEffects) {
            if (stateRef.current?.cardId !== m.cardId) continue;
            const node = rootRef.current?.querySelector<HTMLMediaElement>(`[data-media-id="${m.elementId}"]`);
            if (!node) continue;
            if (m.mode === 'pause') node.pause();
            else if (m.mode === 'stop') {
              node.pause();
              node.currentTime = 0;
            } else if (m.mode === 'play' || node.paused) void node.play().catch(() => toast('error', 'This media can’t be played on this computer.'));
            else node.pause();
          }
        });
      }
      for (const e of result.effects) {
        if (e.kind === 'error') toast('error', `Script error: ${e.message}`);
        if (e.kind === 'openUrl') {
          if (inTauri()) call('url_open', { url: e.url }).catch((err: Error) => toast('error', err.message));
          else toast('info', `Would open ${e.url}`);
        }
      }
    },
    [stack, toast],
  );

  useEffect(() => {
    handle(startRun(stack, startCard));
    rootRef.current?.focus();
    // Run once per Run-mode session; edits are not possible while running.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onExit();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onExit]);

  // Menu "next/prev card" while running.
  useEffect(() => {
    const onNav = (e: Event) => {
      const target = (e as CustomEvent<string>).detail;
      if (stateRef.current && (target === 'next' || target === 'prev' || target === 'back')) handle(goTo(stack, stateRef.current, target));
    };
    window.addEventListener('tgx-run-nav', onNav);
    return () => window.removeEventListener('tgx-run-nav', onNav);
  }, [stack, handle]);

  if (!state) return null;
  const card = findCard(stack, state.cardId);
  if (!card) return null;

  const renderCard = (c: Card, s: RunState, interactive: boolean) => (
    <div className="card-surface running" style={{ ...cardBackground(c, stack.assets) }} aria-hidden={!interactive}>
      {[...c.elements]
        .sort(byZ)
        .filter((el) => elementVisible(s.overrides, s.cardId, el))
        .map((el) => (
          <div key={el.id} className={`el el-${el.type}`} style={elementBox(el)} data-testid={interactive ? `run-${el.id}` : undefined}>
            <ElementBody
              el={el}
              assets={stack.assets}
              media={stack.media}
              mode={interactive ? 'run' : 'thumb'}
              value={elementValue(s, el)}
              onActivate={() => stateRef.current && handle(dispatchClick(stack, stateRef.current, el.id))}
              onCommit={(v) => stateRef.current && handle(dispatchChange(stack, stateRef.current, el.id, v))}
            />
          </div>
        ))}
    </div>
  );

  const index = stack.cards.findIndex((c) => c.id === card.id);
  return (
    <div className="run-view" role="dialog" aria-modal="true" aria-label={`Playing ${stack.name}`} ref={rootRef} tabIndex={-1}>
      <div className="run-bar">
        <span className="stack-name">{stack.name}</span>
        <span className="muted small" aria-live="polite">
          {card.name} — {index + 1} / {stack.cards.length}
        </span>
        <span className="spacer" />
        <button type="button" className="btn" disabled={state.history.length === 0} onClick={() => handle(goTo(stack, state, 'back'))}>
          ← Back
        </button>
        <button type="button" className="btn primary" onClick={onExit}>
          ■ Stop (Esc)
        </button>
      </div>
      <div className="run-stage" ref={ref}>
        <div className="card-frame run-frame" style={{ width: CARD_W * scale, height: CARD_H * scale }}>
          <div className="run-scaler" style={{ transform: `scale(${scale})` }}>
            {outgoing ? (
              <div key={`out-${outgoing.key}`} className={`run-layer exit-${outgoing.transition}`}>
                {renderCard(outgoing.card, outgoing.state, false)}
              </div>
            ) : null}
            <div key={`in-${card.id}-${enterTransition.key}`} className={`run-layer${outgoing ? ` enter-${enterTransition.t}` : ''}`}>
              {renderCard(card, state, true)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
