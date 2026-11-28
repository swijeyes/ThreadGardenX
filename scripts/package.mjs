#!/usr/bin/env node
/** `npm run package`: run the package script for the current OS. */
import { spawnSync } from 'node:child_process';

const script = { darwin: 'package:mac', win32: 'package:win', linux: 'package:linux' }[process.platform];
if (!script) {
  console.error(`Unsupported platform: ${process.platform}`);
  process.exit(1);
}
const r = spawnSync('npm', ['run', script], { stdio: 'inherit', shell: process.platform === 'win32' });
process.exit(r.status ?? 1);
