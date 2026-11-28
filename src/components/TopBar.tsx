import { isDirty, useStore } from '../state/store';

export function TopBar({ onRun, onSettings }: { onRun: () => void; onSettings: () => void }) {
  const name = useStore((s) => s.stack.name);
  const displayName = useStore((s) => s.displayName);
  const dirty = useStore(isDirty);
  const layout = useStore((s) => s.layout);
  const { setLayout } = useStore.getState();
  return (
    <header className="topbar">
      <div className="topbar-title">
        <span className="stack-name">{name}</span>
        <span className="muted small">
          {displayName}
          {dirty ? ' — edited' : ''}
        </span>
      </div>
      <div className="segmented" role="group" aria-label="Layout">
        <button type="button" aria-pressed={layout === 'classic'} onClick={() => setLayout('classic')}>
          Classic
        </button>
        <button type="button" aria-pressed={layout === 'cardMap'} onClick={() => setLayout('cardMap')}>
          Garden Map
        </button>
      </div>
      <div className="topbar-actions">
        <button type="button" className="btn" onClick={onSettings} aria-label="Settings">
          ⚙︎ Settings
        </button>
        <button type="button" className="btn primary" onClick={onRun}>
          ▶ Play
        </button>
      </div>
    </header>
  );
}
