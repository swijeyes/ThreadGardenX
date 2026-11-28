import { useStore } from '../state/store';
import { CardThumb } from './ElementView';

/** Page list for the Garden Map layout (left column). */
export function CardList() {
  const stack = useStore((s) => s.stack);
  const currentCardId = useStore((s) => s.currentCardId);
  const { setCurrentCard, newCard, moveCard, deleteCard, duplicateCard } = useStore.getState();
  return (
    <nav className="card-list panel" aria-label="Pages">
      <div className="card-list-head">
        <h2>Pages</h2>
        <button type="button" className="btn" onClick={newCard}>
          + New
        </button>
      </div>
      <ol>
        {stack.cards.map((c, i) => (
          <li key={c.id} className={c.id === currentCardId ? 'current' : ''}>
            <button type="button" className="card-list-item" aria-current={c.id === currentCardId} onClick={() => setCurrentCard(c.id)}>
              <span className="card-list-thumb">
                <CardThumb card={c} assets={stack.assets} media={stack.media} />
              </span>
              <span className="card-list-name">
                {i + 1}. {c.name}
              </span>
            </button>
            {c.id === currentCardId ? (
              <span className="card-list-tools">
                <button type="button" className="icon-btn" aria-label="Move page up" disabled={i === 0} onClick={() => moveCard(c.id, -1)}>↑</button>
                <button type="button" className="icon-btn" aria-label="Move page down" disabled={i === stack.cards.length - 1} onClick={() => moveCard(c.id, 1)}>↓</button>
                <button type="button" className="icon-btn" aria-label="Duplicate page" onClick={duplicateCard}>⧉</button>
                <button type="button" className="icon-btn danger" aria-label="Delete page" disabled={stack.cards.length <= 1} onClick={deleteCard}>✕</button>
              </span>
            ) : null}
          </li>
        ))}
      </ol>
    </nav>
  );
}
