/**
 * Manual screenshots, each placed in a drawn macOS-style window frame
 * (title bar, window buttons, rounded corners, shadow). The frame is drawn
 * here from plain shapes; no system artwork is used.
 * Run: npm run manual:screens
 */
import { test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { emitMenu, mockTauri } from '../e2e/mock-tauri';
import { framed, open } from './helpers';

const recipe = JSON.parse(readFileSync('samples/recipe-box.threadgardenx', 'utf8'));
const counter = JSON.parse(readFileSync('samples/counter-tour.threadgardenx', 'utf8'));

test('classic, garden map, play and settings', async ({ page }) => {
  await open(page, recipe);
  await emitMenu(page, 'stack.nextCard');
  await page.locator('[data-testid="el-t-method-btn"]').click();
  await framed(page, 'classic-selected', 'recipe-box — ThreadGardenX');
  await emitMenu(page, 'view.layout.cardMap');
  await page.waitForTimeout(250);
  await framed(page, 'cardmap', 'recipe-box — ThreadGardenX');
  await emitMenu(page, 'view.layout.classic');
  await page.getByRole('button', { name: '▶ Play' }).click();
  await page.waitForTimeout(400);
  await framed(page, 'run', 'recipe-box — ThreadGardenX');
  await page.keyboard.press('Escape');
  await emitMenu(page, 'view.settings');
  await page.getByRole('radio', { name: 'Dracula', exact: true }).check();
  await page.getByRole('radio', { name: 'Glossy gel' }).check();
  await page.waitForTimeout(200);
  await framed(page, 'settings', 'recipe-box — ThreadGardenX', true);
});

test('actions', async ({ page }) => {
  await open(page, counter);
  await page.locator('[data-testid="el-inc"]').click();
  await framed(page, 'actions', 'counter-tour — ThreadGardenX');
});

test('clipart picker', async ({ page }) => {
  await mockTauri(page);
  await page.goto('/');
  for (const name of ['Add computer clipart', 'Add new! burst clipart']) {
    await page.getByRole('button', { name: 'Add clipart' }).click();
    await page.getByRole('button', { name }).click();
  }
  await page.getByRole('button', { name: 'Add clipart' }).click();
  await page.waitForTimeout(200);
  await framed(page, 'clipart', 'Untitled • — ThreadGardenX');
});
