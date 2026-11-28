/** Shared helpers for manual screenshots: a drawn macOS-style window frame. */
import type { Page } from '@playwright/test';
import { emitMenu, mockTauri } from '../e2e/mock-tauri';

export async function framed(page: Page, name: string, title: string, dark = false) {
  const shot = (await page.screenshot()).toString('base64');
  const frame = await page.context().newPage();
  const bar = dark ? 'linear-gradient(#3b3b3d,#323234)' : 'linear-gradient(#ececec,#dcdcdc)';
  const ink = dark ? '#d8d8d8' : '#3c3c3c';
  const edge = dark ? '#000' : '#b4b4b4';
  const dot = (c: string, b: string) => `<i style="display:block;width:12px;height:12px;border-radius:50%;background:${c};box-shadow:inset 0 0 0 .5px ${b}"></i>`;
  await frame.setViewportSize({ width: 1360, height: 900 });
  await frame.setContent(`<html><body style="margin:0;background:transparent">
    <div id="win" style="display:inline-block;margin:30px 40px 50px;border-radius:10px;overflow:hidden;border:1px solid ${edge};
      box-shadow:0 22px 50px rgba(0,0,0,.35),0 0 0 .5px rgba(0,0,0,.2)">
      <div style="height:28px;background:${bar};display:flex;align-items:center;position:relative;border-bottom:1px solid ${dark ? '#1c1c1e' : '#c4c4c4'}">
        <div style="display:flex;gap:8px;padding-left:12px">${dot('#ff5f57', '#e0443e')}${dot('#febc2e', '#dea123')}${dot('#28c840', '#1aab29')}</div>
        <div style="position:absolute;left:0;right:0;text-align:center;font:600 13px -apple-system,BlinkMacSystemFont,'Helvetica Neue',sans-serif;color:${ink}">${title}</div>
      </div>
      <img src="data:image/png;base64,${shot}" style="display:block;width:1280px;height:800px">
    </div></body></html>`);
  await frame.locator('body').screenshot({ path: `manuals/images/${name}.png`, omitBackground: true });
  await frame.close();
}

export async function open(page: Page, stack: unknown) {
  await mockTauri(page, { openResult: stack });
  await page.goto('/');
  await emitMenu(page, 'file.open');
  await page.getByRole('button', { name: 'Dismiss' }).click();
}
