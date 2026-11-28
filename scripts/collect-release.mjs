#!/usr/bin/env node
/**
 * Copy build outputs into ./release with the names from PLAN.md and write
 * release/SHA256SUMS.txt. Usage: node scripts/collect-release.mjs <mac|win|linux>
 * Fails loudly if an expected file is missing.
 */
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const conf = JSON.parse(readFileSync(join(root, 'src-tauri/tauri.conf.json'), 'utf8'));
const version = conf.version;
const product = conf.productName;
const target = join(root, 'src-tauri/target');
const out = join(root, 'release');

const plans = {
  mac: [
    [`aarch64-apple-darwin/release/bundle/dmg/${product}_${version}_aarch64.dmg`, `${product}-${version}-mac-arm64.dmg`],
    [`x86_64-apple-darwin/release/bundle/dmg/${product}_${version}_x64.dmg`, `${product}-${version}-mac-x64.dmg`],
  ],
  'mac-arm64': [
    [`aarch64-apple-darwin/release/bundle/dmg/${product}_${version}_aarch64.dmg`, `${product}-${version}-mac-arm64.dmg`],
  ],
  win: [[`x86_64-pc-windows-msvc/release/threadgardenx.exe`, `${product}-${version}-win-x64-portable.exe`]],
  linux: [[`release/bundle/appimage/${product}_${version}_amd64.AppImage`, `${product}-${version}-linux-x86_64.AppImage`]],
};

const which = process.argv[2];
if (!Object.prototype.hasOwnProperty.call(plans, which)) {
  console.error('usage: collect-release.mjs <mac|mac-arm64|win|linux>');
  process.exit(2);
}

mkdirSync(out, { recursive: true });
let failed = false;
for (const [from, to] of plans[which]) {
  const src = join(target, from);
  if (!existsSync(src)) {
    console.error(`MISSING build output: src-tauri/target/${from}`);
    failed = true;
    continue;
  }
  copyFileSync(src, join(out, to));
  console.log(`release/${to}  (${(statSync(src).size / 1048576).toFixed(1)} MB)`);
}
if (failed) process.exit(1);

// Checksums cover every artifact currently in ./release.
const lines = readdirSync(out)
  .filter((f) => f !== 'SHA256SUMS.txt' && !f.startsWith('.'))
  .sort()
  .map((f) => `${createHash('sha256').update(readFileSync(join(out, f))).digest('hex')}  ${f}`);
writeFileSync(join(out, 'SHA256SUMS.txt'), lines.join('\n') + '\n');
console.log(`release/SHA256SUMS.txt (${lines.length} files)`);
