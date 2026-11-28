import { useEffect, useState } from 'react';
import type { RecentEntry } from '../shared/ipc';
import { Modal } from './Modal';

export function RecentDialog({ load, onOpen, onClose }: { load: () => Promise<RecentEntry[]>; onOpen: (id: string) => void; onClose: () => void }) {
  const [items, setItems] = useState<RecentEntry[] | null>(null);
  useEffect(() => {
    load().then(setItems, () => setItems([]));
  }, [load]);
  return (
    <Modal title="Open Recent" onClose={onClose} footer={<button type="button" className="btn" onClick={onClose}>Cancel</button>}>
      {items === null ? <p className="muted">Loading…</p> : null}
      {items?.length === 0 ? <p className="muted">No recent gardens yet.</p> : null}
      <ul className="recent-list">
        {items?.map((r) => (
          <li key={r.id}>
            <button type="button" className="btn wide" onClick={() => onOpen(r.id)}>
              {r.displayName}
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}
