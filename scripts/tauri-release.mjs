#!/usr/bin/env node
/**
 * Release wrapper around `tauri build`:
 * - applies src-tauri/tauri.release.conf.json (drops devUrl/devCsp from the binary);
 * - remaps absolute source paths (home dir, cargo registry, project root) so
 *   release binaries don't embed build-machine paths in panic locations;
 * - on macOS, lets rustc's `rust-objcopy` find the toolchain's libLLVM so
 *   `strip = true` actually strips (some rustup installs miss the rpath).
 * Usage: node scripts/tauri-release.mjs <extra tauri build args...>
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const cargoHome = process.env.CARGO_HOME ?? join(homedir(), '.cargo');
let sysroot = '';
try {
  sysroot = execFileSync('rustc', ['--print', 'sysroot'], { cwd: join(root, 'src-tauri'), encoding: 'utf8' }).trim();
} catch {
  /* rustc missing: tauri build will report it */
}

const remaps = [
  [join(cargoHome, 'registry', 'src'), 'crates'],
  [join(cargoHome, 'git', 'checkouts'), 'git'],
  [root, '.'],
  ...(sysroot ? [[sysroot, 'rust']] : []),
  [homedir(), '~'],
];
const flags = remaps.map(([from, to]) => `--remap-path-prefix=${from}=${to}`);
const env = { ...process.env, RUSTFLAGS: [process.env.RUSTFLAGS ?? '', ...flags].join(' ').trim() };
if (process.platform === 'darwin' && sysroot && existsSync(join(sysroot, 'lib'))) {
  env.DYLD_FALLBACK_LIBRARY_PATH = [join(sysroot, 'lib'), process.env.DYLD_FALLBACK_LIBRARY_PATH].filter(Boolean).join(':');
}

// Run the CLI with node directly (not via npx / a shell): macOS SIP removes
// DYLD_* variables when a protected binary such as /bin/sh is in the chain.
const cli = join(root, 'node_modules', '@tauri-apps', 'cli', 'tauri.js');
const args = [cli, 'build', '--config', 'src-tauri/tauri.release.conf.json', ...process.argv.slice(2)];
const r = spawnSync(process.execPath, args, { cwd: root, env, stdio: 'inherit' });
process.exit(r.status ?? 1);
