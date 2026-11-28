import { useStore } from '../state/store';

/** Page navigation under the canvas in the Classic layout. */
export function CardStrip() {
  const cards = useStore((s) => s.stack.cards);
  const currentCardId = useStore((s) => s.currentCardId);
  const { goCard, setCurrentCard, newCard, duplicateCard, deleteCard } = useStore.getState();
  const index = cards.findIndex((c) => c.id === currentCardId);
  return (
    <div className="card-strip" role="toolbar" aria-label="Pages">
      <button type="button" className="icon-btn" aria-label="Previous page" onClick={() => goCard('prev')}>
        ◀
      </button>
      <label className="sr-only" htmlFor="card-select">
        Current page
      </label>
      <select id="card-select" value={currentCardId} onChange={(e) => setCurrentCard(e.target.value)}>
        {cards.map((c, i) => (
          <option key={c.id} value={c.id}>
            {i + 1}. {c.name}
          </option>
        ))}
      </select>
      <span className="muted small" aria-live="polite">
        Page {index + 1} of {cards.length}
      </span>
      <button type="button" className="icon-btn" aria-label="Next page" onClick={() => goCard('next')}>
        ▶
      </button>
      <span className="spacer" />
      <button type="button" className="btn" onClick={newCard}>
        + New page
      </button>
      <button type="button" className="btn" onClick={duplicateCard}>
        Duplicate
      </button>
      <button type="button" className="btn danger" onClick={deleteCard} disabled={cards.length <= 1}>
        Delete page
      </button>
    </div>
  );
}
