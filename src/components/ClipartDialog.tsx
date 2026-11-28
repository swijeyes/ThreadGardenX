import { CLIPART_GROUPS, CLIPART_SIZES, clipartUrl } from '../clipart/catalog';
import { useStore } from '../state/store';
import { Modal } from './Modal';

/** Pick a piece of built-in clipart and a size; inserts it as an image element. */
export function ClipartDialog({ onClose }: { onClose: () => void }) {
  const size = useStore((s) => s.clipartSize);
  const { setClipartSize, addClipart } = useStore.getState();
  return (
    <Modal
      title="Clipart"
      onClose={onClose}
      wide
      footer={
        <button type="button" className="btn" onClick={onClose}>
          Cancel
        </button>
      }
    >
      <fieldset className="choice-group clipart-sizes">
        <legend>Size</legend>
        {CLIPART_SIZES.map((s) => (
          <label key={s} className="check">
            <input type="radio" name="clipart-size" value={s} checked={size === s} onChange={() => setClipartSize(s)} />
            {s} px{s === 128 ? ' (default)' : ''}
          </label>
        ))}
      </fieldset>
      {CLIPART_GROUPS.map((g) => (
        <section key={g.title} className="clipart-group" aria-label={g.title}>
          <h3>{g.title}</h3>
          <div className="clipart-grid">
            {g.items.map((c) => (
              <button
                key={c.id}
                type="button"
                className="clipart-item"
                aria-label={`Add ${c.title.toLowerCase()} clipart`}
                title={c.title}
                onClick={() => {
                  addClipart(c.id, c.title, size);
                  onClose();
                }}
              >
                <img src={clipartUrl(c.id, 128)} alt="" width={64} height={64} draggable={false} />
                <span>{c.title}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </Modal>
  );
}
