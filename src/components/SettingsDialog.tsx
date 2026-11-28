import type { ButtonStyle, ControlSize, Layout, Theme } from '../shared/ipc';
import { useStore } from '../state/store';
import { Modal } from './Modal';

export const THEMES: { id: Theme; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'dracula', label: 'Dracula' },
  { id: 'midnight', label: 'Dracula Midnight' },
  { id: 'dusk', label: 'Dracula Dusk' },
];

export const BUTTON_STYLES: { id: ButtonStyle; label: string; hint: string }[] = [
  { id: 'native', label: 'Native', hint: 'Rounded rectangles with a soft shade' },
  { id: 'gel', label: 'Glossy gel', hint: 'Shiny pill buttons with a retro gloss' },
  { id: 'glass', label: 'Frosted glass', hint: 'Translucent, blurred capsules' },
];

export const CONTROL_SIZES: { id: ControlSize; label: string; hint: string }[] = [
  { id: 'compact', label: 'Compact', hint: '28 px, like most Mac apps' },
  { id: 'roomy', label: 'Roomy', hint: '34 px, a little more space' },
  { id: 'touch', label: 'Touch', hint: '44 px, easiest to tap and click' },
];

export function SettingsDialog({ onSave, onClose }: { onSave: (theme: Theme, layout: Layout) => void; onClose: () => void }) {
  const theme = useStore((s) => s.theme);
  const layout = useStore((s) => s.layout);
  const buttonStyle = useStore((s) => s.buttonStyle);
  const controlSize = useStore((s) => s.controlSize);
  const { setTheme, setLayout, setButtonStyle, setControlSize } = useStore.getState();
  return (
    <Modal
      title="Settings"
      onClose={onClose}
      footer={
        <button type="button" className="btn primary" onClick={() => { onSave(theme, layout); onClose(); }}>
          Done
        </button>
      }
    >
      <fieldset className="choice-group">
        <legend>Theme</legend>
        <div className="theme-grid">
          {THEMES.map((t) => (
            <label key={t.id} className={`theme-choice${theme === t.id ? ' checked' : ''}`}>
              <input type="radio" name="theme" value={t.id} checked={theme === t.id} onChange={() => { setTheme(t.id); onSave(t.id, layout); }} />
              <span className="swatches" aria-hidden="true" data-theme-preview={t.id}>
                <i className="sw-bg" />
                <i className="sw-surface" />
                <i className="sw-accent" />
                <i className="sw-select" />
              </span>
              <span>{t.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset className="choice-group">
        <legend>Button style</legend>
        {BUTTON_STYLES.map((b) => (
          <label key={b.id} className="check">
            <input type="radio" name="buttons" value={b.id} checked={buttonStyle === b.id} onChange={() => setButtonStyle(b.id)} />
            <span>
              {b.label} <span className="muted small">— {b.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset className="choice-group">
        <legend>Control size</legend>
        {CONTROL_SIZES.map((c) => (
          <label key={c.id} className="check">
            <input type="radio" name="size" value={c.id} checked={controlSize === c.id} onChange={() => setControlSize(c.id)} />
            <span>
              {c.label} <span className="muted small">— {c.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset className="choice-group">
        <legend>Default layout</legend>
        {(['classic', 'cardMap'] as const).map((l) => (
          <label key={l} className="check">
            <input type="radio" name="layout" value={l} checked={layout === l} onChange={() => { setLayout(l); onSave(theme, l); }} />
            {l === 'classic' ? 'Classic — tools, page, inspector' : 'Garden Map — page list, editor, thread map'}
          </label>
        ))}
      </fieldset>
    </Modal>
  );
}
