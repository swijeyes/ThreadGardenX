import { useLayoutEffect, useRef, useState } from 'react';
import { CARD_H, CARD_W } from '../state/factory';

/** Scale factor that fits the 640×420 logical card into the container. */
export function useFitScale(padding = 32, maxScale = 2) {
  const ref = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const update = () => {
      const w = node.clientWidth - padding * 2;
      const h = node.clientHeight - padding * 2;
      const s = Math.max(0.2, Math.min(maxScale, w / CARD_W, h / CARD_H));
      setScale(Number.isFinite(s) ? s : 1);
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(update);
    ro.observe(node);
    return () => ro.disconnect();
  }, [padding, maxScale]);
  return { ref, scale };
}
