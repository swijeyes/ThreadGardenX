import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { calls, emitMenu, mockTauri } from './mock-tauri';

const sample = JSON.parse(readFileSync('fixtures/valid/full.threadgardenx', 'utf8'));

test('create a garden and link two pages', async ({ page }) => {
  await mockTauri(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Add button' }).click();
  const button = page.locator('[data-type="button"]');
  await expect(button).toHaveCount(1);

  await emitMenu(page, 'stack.newCard');
  await expect(page.getByText('Page 2 of 2')).toBeVisible();
  await page.getByRole('button', { name: 'Previous page' }).click();
  await button.click();

  await page.getByLabel('Add action to On click').selectOption('goToCard');
  await page.getByLabel('Target page').selectOption({ label: '2. Page 2' });
  await page.getByLabel('Transition').selectOption('fade');

  await emitMenu(page, 'view.layout.cardMap');
  await expect(page.getByRole('button', { name: /Thread from Page 1 to Page 2/ })).toBeAttached();

  await emitMenu(page, 'file.save');
  await expect(page.getByText('Saved Saved Stack')).toBeVisible();
  const save = (await calls(page)).find((c) => c.cmd === 'stack_save');
  const saved = (save?.args as { stack: { cards: { id: string; elements: { events: { onClick: { target: string }[] } }[] }[] } }).stack;
  expect(saved.cards).toHaveLength(2);
  expect(saved.cards[0]!.elements[0]!.events.onClick[0]!.target).toBe(saved.cards[1]!.id);
  // Undo/redo works through the menu.
  await emitMenu(page, 'edit.undo');
  await emitMenu(page, 'edit.redo');
  await expect(page.getByRole('button', { name: /Thread from Page 1 to Page 2/ })).toBeAttached();
});

test('run-mode navigation', async ({ page }) => {
  await mockTauri(page, { openResult: sample });
  await page.goto('/');
  await emitMenu(page, 'file.open');
  await expect(page.locator('.stack-name').first()).toHaveText('Every Feature');
  await page.getByRole('button', { name: '▶ Play' }).click();
  const run = page.getByRole('dialog', { name: /Playing/ });
  await expect(run.getByText('Hello Ada')).toBeVisible();
  await run.getByRole('button', { name: 'Next' }).click();
  await expect(run.getByText('Second — 2 / 2')).toBeVisible();
  await run.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(run.getByText('Home — 1 / 2')).toBeVisible();
  // onOpen ran on start: count is 1.
  await page.keyboard.press('Escape');
  await expect(run).toBeHidden();
});

test('opening a malformed file shows an error and changes nothing', async ({ page }) => {
  await mockTauri(page, { openError: 'This stack file is invalid: cards[0]: invalid id' });
  await page.goto('/');
  await page.getByRole('button', { name: 'Add text' }).click();
  await emitMenu(page, 'file.open');
  await expect(page.getByRole('alert')).toContainText('invalid id');
  await expect(page.locator('.stack-name').first()).toHaveText('Untitled Garden');
  await expect(page.locator('[data-type="text"]')).toHaveCount(1);
});

test('a hostile response from the backend is rejected by the UI validator', async ({ page }) => {
  const hostile = { ...sample, cards: [{ ...sample.cards[0], script: 'alert(1)' }] };
  await mockTauri(page, { openResult: hostile });
  await page.goto('/');
  await emitMenu(page, 'file.open');
  await expect(page.getByRole('alert')).toContainText('unexpected response');
  await expect(page.locator('.stack-name').first()).toHaveText('Untitled Garden');
});

test('all four themes apply', async ({ page }) => {
  await mockTauri(page);
  await page.goto('/');
  await emitMenu(page, 'view.settings');
  for (const [label, id] of [['Dracula', 'dracula'], ['Dracula Midnight', 'midnight'], ['Dracula Dusk', 'dusk'], ['Light', 'light']] as const) {
    await page.getByRole('radio', { name: label, exact: true }).check();
    await expect(page.locator('html')).toHaveAttribute('data-theme', id);
  }
  const sets = (await calls(page)).filter((c) => c.cmd === 'settings_set');
  expect(sets.length).toBeGreaterThan(0);
});

test('button style and control size apply live and persist', async ({ page }) => {
  await mockTauri(page);
  await page.goto('/');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-buttons', 'native');
  await expect(html).toHaveAttribute('data-size', 'compact');
  const play = page.getByRole('button', { name: '▶ Play' });
  expect(Math.round((await play.boundingBox())!.height)).toBe(28);
  await emitMenu(page, 'view.settings');
  for (const [label, id] of [['Glossy gel', 'gel'], ['Frosted glass', 'glass'], ['Native', 'native']] as const) {
    await page.getByRole('radio', { name: label }).check();
    await expect(html).toHaveAttribute('data-buttons', id);
  }
  for (const [label, id, px] of [['Roomy', 'roomy', 34], ['Touch', 'touch', 44], ['Compact', 'compact', 28]] as const) {
    await page.getByRole('radio', { name: label }).check();
    await expect(html).toHaveAttribute('data-size', id);
    expect(Math.round((await play.boundingBox())!.height)).toBe(px);
  }
  await page.getByRole('radio', { name: /^Glossy gel/ }).check();
  await page.getByRole('radio', { name: /^Touch/ }).check();
  await expect.poll(async () => {
    const sets = (await calls(page)).filter((c) => c.cmd === 'settings_set');
    return (sets[sets.length - 1]?.args as { settings: unknown }).settings;
  }).toEqual({ theme: 'light', layout: 'classic', buttonStyle: 'gel', controlSize: 'touch' });
});

test('insert clipart at the default and a chosen size, then save', async ({ page }) => {
  await mockTauri(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Add clipart' }).click();
  const dialog = page.getByRole('dialog', { name: 'Clipart' });
  await expect(dialog.getByRole('radio', { name: /128 px/ })).toBeChecked();
  await dialog.getByRole('button', { name: 'Add floppy disk clipart' }).click();
  await expect(dialog).toBeHidden();
  const img = page.locator('[data-type="image"] img');
  await expect(img).toHaveAttribute('alt', 'Floppy disk');
  await page.getByRole('button', { name: 'Add clipart' }).click();
  await page.getByRole('dialog', { name: 'Clipart' }).getByRole('radio', { name: /180 px/ }).check();
  await page.getByRole('dialog', { name: 'Clipart' }).getByRole('button', { name: 'Add under construction clipart' }).click();
  await page.getByRole('button', { name: 'Add clipart' }).click();
  await expect(page.getByRole('dialog', { name: 'Clipart' }).getByRole('radio', { name: /180 px/ })).toBeChecked();
  await page.keyboard.press('Escape');
  await emitMenu(page, 'file.save');
  await expect(page.getByText('Saved Saved Stack')).toBeVisible();
  const save = (await calls(page)).find((c) => c.cmd === 'stack_save');
  const stack = (save?.args as { stack: { assets: Record<string, unknown>; cards: { elements: { w: number }[] }[] } }).stack;
  expect(Object.keys(stack.assets).sort()).toEqual(['clip-floppy-disk-128', 'clip-under-construction-180']);
  expect(stack.cards[0]!.elements.map((e) => e.w)).toEqual([128, 180]);
});

test('add a video, control it with a media action, and save', async ({ page }) => {
  await mockTauri(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Add video or audio' }).click();
  await expect(page.locator('[data-type="video"]')).toHaveCount(1);
  await expect(page.locator('.media-info')).toContainText('Clip.mp4');
  await expect(page.getByLabel('Play when the page opens')).not.toBeChecked();
  await page.getByLabel('Loop').check();
  await page.getByRole('button', { name: 'Add button' }).click();
  await page.getByLabel('Add action to On click').selectOption('media');
  await page.getByLabel('Do', { exact: true }).selectOption('toggle');
  await emitMenu(page, 'file.save');
  await expect(page.getByText('Saved Saved Stack')).toBeVisible();
  const save = (await calls(page)).find((c) => c.cmd === 'stack_save');
  const stack = (save?.args as { stack: { media: Record<string, { name: string; kind: string }>; cards: { elements: { type: string; props: Record<string, unknown>; events: { onClick?: unknown[] } }[] }[] } }).stack;
  expect(stack.media).toEqual({ 'med-test1': { mime: 'video/mp4', kind: 'video', name: 'Clip.mp4', size: 123456 } });
  const [video, button] = stack.cards[0]!.elements;
  expect(video).toMatchObject({ type: 'video', props: { mediaId: 'med-test1', loop: true, controls: true } });
  expect(button!.events.onClick).toEqual([{ type: 'media', elementId: (video as unknown as { id: string }).id, mode: 'toggle' }]);
});
