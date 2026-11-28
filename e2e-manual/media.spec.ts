/** Media screenshots in WebKit, which has the codecs the Mac app uses. Run: npm run manual:screens */
import { test } from '@playwright/test';
import { framed, open } from './helpers';

test.use({ browserName: 'webkit' });

test('video and audio', async ({ page }) => {
  // The browser can't use the app's tgxmedia: protocol, so media URLs are
  // redirected to small generated test files that the Vite dev server serves
  // (with range support). Screenshots only; the app is unchanged.
  await page.addInitScript(() => {
    const fix = (v: unknown) =>
      typeof v === 'string' && /^(tgxmedia:\/\/localhost|http:\/\/tgxmedia\.localhost)\//.test(v)
        ? `/e2e-manual/media/${v.includes('med-snd') ? 'ding.mp3' : 'clip.mp4'}`
        : v;
    const desc = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src')!;
    Object.defineProperty(HTMLMediaElement.prototype, 'src', {
      set(v) { desc.set!.call(this, fix(v)); },
      get() { return desc.get!.call(this); },
    });
    const setAttr = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (n: string, v: string) { return setAttr.call(this, n, n === 'src' ? (fix(v) as string) : v); };
  });
  const garden = {
    schemaVersion: 1, id: 'stk-media-shot', name: 'Science Fair', createdAt: '', updatedAt: '', variables: {}, assets: {},
    media: {
      'med-vid': { mime: 'video/mp4', kind: 'video', name: 'Volcano.mp4', size: 430080 },
      'med-snd': { mime: 'audio/mpeg', kind: 'audio', name: 'Applause.mp3', size: 16526 },
    },
    cards: [{ id: 'c1', name: 'Volcano', background: {}, elements: [
      { id: 't1', type: 'text', x: 32, y: 20, w: 560, h: 44, z: 1, visible: true, props: { text: 'Our baking-soda volcano', align: 'left', bold: true, style: { fontSize: 26 } }, events: {} },
      { id: 'v1', type: 'video', x: 32, y: 76, w: 384, h: 216, z: 2, visible: true, props: { mediaId: 'med-vid', controls: true, loop: false, autoplay: true, muted: true }, events: {} },
      { id: 'a1', type: 'audio', x: 32, y: 310, w: 300, h: 44, z: 3, visible: true, props: { mediaId: 'med-snd', controls: true, loop: false, autoplay: false, muted: false }, events: {} },
      { id: 'b1', type: 'button', x: 440, y: 120, w: 160, h: 44, z: 4, visible: true, props: { label: 'Applause!', variant: 'primary', style: { fontSize: 16 } },
        events: { onClick: [{ type: 'media', elementId: 'a1', mode: 'play' }] } },
    ] }],
  };
  await open(page, garden);
  await page.locator('[data-testid="el-v1"]').click();
  await page.waitForTimeout(800);
  await framed(page, 'media', 'science-fair — ThreadGardenX');
  await page.getByRole('button', { name: '▶ Play' }).click();
  await page.waitForTimeout(1500);
  await framed(page, 'media-play', 'science-fair — ThreadGardenX');
});
