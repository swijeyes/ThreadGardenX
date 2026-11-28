/** Video/audio helpers for the UI. Bytes never live in the web view's state. */
import type { ImportedMedia } from './shared/ipc';
import type { Element, Stack } from './shared/schema';

/** URL served by the Rust `tgxmedia:` protocol for a media id. */
export function mediaUrl(id: string): string {
  const windows = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent);
  return windows ? `http://tgxmedia.localhost/${id}` : `tgxmedia://localhost/${id}`;
}

const MEDIA_EXT = /\.(mp4|m4v|mov|qt|webm|ogv|mp3|m4a|aac|wav|ogg|oga)$/i;

/** Best guess from the browser's File; Rust re-checks the actual bytes. */
export function looksLikeMedia(file: File): boolean {
  return /^(video|audio)\//.test(file.type) || MEDIA_EXT.test(file.name);
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export const mediaInfoOf = (m: ImportedMedia) => ({ mime: m.mime, kind: m.kind, name: m.name, size: m.size });

/** Media ids referenced by any element. */
export function referencedMedia(stack: Stack): Set<string> {
  const ids = new Set<string>();
  for (const c of stack.cards)
    for (const e of c.elements as Element[])
      if ((e.type === 'video' || e.type === 'audio') && e.props.mediaId) ids.add(e.props.mediaId);
  return ids;
}

/** Drop media no element uses, so saved packages don't carry dead weight. */
export function pruneMedia(stack: Stack): Stack {
  if (!stack.media) return stack;
  const used = referencedMedia(stack);
  const kept = Object.create(null) as NonNullable<Stack['media']>;
  for (const [id, m] of Object.entries(stack.media)) if (used.has(id)) kept[id] = m;
  const out: Stack = { ...stack, media: kept };
  if (Object.keys(kept).length === 0) delete out.media;
  return out;
}
