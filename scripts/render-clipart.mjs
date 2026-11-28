#!/usr/bin/env node
/**
 * Render clipart/svg/*.svg to transparent PNGs in src/clipart/png/ at 2x the
 * three insert sizes (64, 128, 180 px -> 128, 256, 360 px). Rendering at
 * build time keeps text in the art identical on every OS.
 * Run: node scripts/render-clipart.mjs  (needs `npx playwright install chromium`)
 */
import { chromium } from '@playwright/test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const srcDir = join(root, 'clipart', 'svg');
const outDir = join(root, 'src', 'clipart', 'png');
const SIZES = [64, 128, 180];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 2 });
let n = 0;
for (const file of readdirSync(srcDir).filter((f) => f.endsWith('.svg')).sort()) {
  const svg = readFileSync(join(srcDir, file), 'utf8');
  for (const size of SIZES) {
    const sized = svg.replace('width="128" height="128"', `width="${size}" height="${size}"`);
    await page.setContent(`<html><body style="margin:0;background:transparent">${sized}</body></html>`);
    await page.locator('svg').screenshot({ path: join(outDir, `${file.replace('.svg', '')}@${size}.png`), omitBackground: true });
    n++;
  }
}
await browser.close();
console.log(`rendered ${n} PNGs`);
