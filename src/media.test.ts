import { describe, expect, it } from 'vitest';
import { parseStackJson, validateStack } from './shared/schema';
import { dispatchClick, startRun } from './shared/runtime/engine';
import { pruneMedia, referencedMedia, looksLikeMedia, mediaUrl, formatBytes } from './media';
import { useStore } from './state/store';
import { makeStack } from './state/factory';
import media from '../fixtures/valid/media.threadgardenx?raw';

const stackOf = () => {
  const r = parseStackJson(media);
  if (!r.ok) throw new Error(r.error);
  return r.stack;
};

describe('media', () => {
  it('runtime: the media action becomes an effect for the current page only', () => {
    const s = stackOf();
    const r = dispatchClick(s, startRun(s).state, 'b1');
    expect(r.effects).toEqual([
      { kind: 'media', cardId: 'c1', elementId: 'a1', mode: 'toggle' },
      { kind: 'media', cardId: 'c1', elementId: 'v1', mode: 'stop' },
    ]);
  });

  it('runtime: actions pointing at non-media elements do nothing', () => {
    const s = stackOf();
    s.cards[0]!.elements[3] = { ...s.cards[0]!.elements[3]!, events: { onClick: [{ type: 'media', elementId: 'b1', mode: 'play' }] } } as never;
    expect(dispatchClick(s, startRun(s).state, 'b1').effects).toEqual([]);
  });

  it('save pruning keeps only media used by elements', () => {
    const s = stackOf();
    expect([...referencedMedia(s)].sort()).toEqual(['med-snd', 'med-vid']);
    s.cards[0]!.elements = s.cards[0]!.elements.filter((e) => e.id !== 'v1');
    const p = pruneMedia(s);
    expect(Object.keys(p.media!)).toEqual(['med-snd']);
    p.cards[0]!.elements = [];
    expect(pruneMedia(p).media).toBeUndefined();
    expect(validateStack(pruneMedia(p)).ok).toBe(true);
  });

  it('store: adding media adds the element and its metadata in one undo step', () => {
    const st = useStore.getState;
    st().loadStack(makeStack(), 'Untitled');
    const id = st().addMedia({ id: 'med-x1', mime: 'audio/mpeg', kind: 'audio', name: 'Ding.mp3', size: 99 })!;
    const el = st().stack.cards[0]!.elements[0]!;
    expect(el).toMatchObject({ id, type: 'audio', props: { mediaId: 'med-x1', controls: true } });
    expect(st().stack.media).toMatchObject({ 'med-x1': { kind: 'audio', name: 'Ding.mp3' } });
    expect(validateStack(st().stack).ok).toBe(true);
    st().setElementMedia(id, { id: 'med-x2', mime: 'audio/wav', kind: 'audio', name: 'Two.wav', size: 5 });
    expect(st().stack.cards[0]!.elements[0]).toMatchObject({ props: { mediaId: 'med-x2' } });
    st().undo();
    st().undo();
    expect(st().stack.cards[0]!.elements).toHaveLength(0);
    expect(st().stack.media).toBeUndefined();
  });

  it('helpers', () => {
    expect(mediaUrl('med-a')).toBe('tgxmedia://localhost/med-a');
    expect(looksLikeMedia(new File([], 'a.MOV'))).toBe(true);
    expect(looksLikeMedia(new File([], 'x', { type: 'audio/ogg' }))).toBe(true);
    expect(looksLikeMedia(new File([], 'a.png', { type: 'image/png' }))).toBe(false);
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
  });
});
