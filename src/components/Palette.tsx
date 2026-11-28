import { ELEMENT_TYPES, type ElementType } from '../shared/schema';
import { ELEMENT_LABELS } from '../state/factory';
import { useStore } from '../state/store';
import { PALETTE_MIME } from './CardCanvas';
import { call, inTauri, IpcError } from '../ipc';

/** Native dialog in Rust -> media copied into the session store -> new element. */
export async function importMedia(at?: { x: number; y: number }, replaceIn?: string) {
  const st = useStore.getState();
  if (!inTauri()) return st.toast('info', 'Adding video and audio needs the desktop app.');
  try {
    const m = await call('media_import', {});
    if (!m) return;
    if (replaceIn) st.setElementMedia(replaceIn, m);
    else st.addMedia(m, at);
  } catch (e) {
    st.toast('error', e instanceof IpcError ? e.message : 'The file could not be added.');
  }
}

const ICONS: Record<ElementType, string> = {
  text: 'T',
  button: '▭',
  image: '▨',
  field: '⌶',
  list: '☰',
  hotspot: '◌',
  video: '▶',
  audio: '♪',
};

/** Element tool palette. Click to add at a default spot, or drag onto the card. */
export function Palette({ orientation = 'vertical' }: { orientation?: 'vertical' | 'horizontal' }) {
  const addElement = useStore((s) => s.addElement);
  return (
    <nav className={`palette ${orientation}`} aria-label="Add element">
      {orientation === 'vertical' ? <h2 className="palette-title">Tools</h2> : null}
      {ELEMENT_TYPES.filter((t) => t !== 'video' && t !== 'audio').map((t) => (
        <button
          key={t}
          type="button"
          className="tool"
          draggable
          onDragStart={(e) => {
            e.dataTransfer.setData(PALETTE_MIME, t);
            e.dataTransfer.effectAllowed = 'copy';
          }}
          onClick={() => addElement(t)}
          aria-label={`Add ${ELEMENT_LABELS[t].toLowerCase()}`}
          title={`Add ${ELEMENT_LABELS[t].toLowerCase()} (or drag onto the page)`}
        >
          <span className="tool-icon" aria-hidden="true">
            {ICONS[t]}
          </span>
          <span className="tool-label">{ELEMENT_LABELS[t]}</span>
        </button>
      ))}
      <button
        type="button"
        className="tool"
        onClick={() => void importMedia()}
        aria-label="Add video or audio"
        title="Add a video or audio file (QuickTime, MP4, M4A, MP3, AAC, WAV, WebM, Ogg)"
      >
        <span className="tool-icon" aria-hidden="true">
          ▶
        </span>
        <span className="tool-label">Video / audio…</span>
      </button>
      <button
        type="button"
        className="tool"
        onClick={() => useStore.getState().setDialog('clipart')}
        aria-label="Add clipart"
        title="Add clipart from the built-in collection"
      >
        <span className="tool-icon" aria-hidden="true">
          ★
        </span>
        <span className="tool-label">Clipart…</span>
      </button>
    </nav>
  );
}
