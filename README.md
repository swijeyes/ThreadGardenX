# ThreadGardenX

<img src="icon/icon-meadow-1024.png" width="96" align="right" alt="ThreadGardenX icon">

ThreadGardenX is a visual, no-code tool for building interactive documents from linked pages.

It is available on macOS, Windows and Linux. Build **collections (termed "gardens")** of **pages** with text, buttons, images, input fields, lists and link hotspots;
link pages together, add simple actions and variables, then play your garden.

Gardens are saved as single `.threadgardenx` files. No online accounts are needed. Indeed, ThreadGardenX runs locally on your computer, has no cloud connectivity, does not collect any telemetry and does not need any network access.

- Two editor layouts are available: **Classic** and **Garden Map** (with a live graph of page links)
- Four themes: Light, Dracula, Dracula Midnight, Dracula Dusk
- Visual actions plus a tiny sandboxed expression language
- Undo/redo, copy/paste, crash recovery, recent files, file associations

Built with Tauri 2 (Rust) and React + TypeScript. See the
[user guide](docs/USER_GUIDE.md) and the three examples in [`samples/`](samples).

## Install

Download from the [Releases page](https://github.com/swijeyes/ThreadGardenX/releases) (or build, below):

| OS | File |
|---|---|
| macOS 12+ (Apple Silicon) | `ThreadGardenX-1.0.0-mac-arm64.dmg` |
| Windows 10 1809+ / 11 (x64) | `ThreadGardenX-1.0.0-win-x64-portable.exe` (needs WebView2) |
| macOS (Intel), Linux x86_64 | Built by the [release workflow](.github/workflows/release.yml), or build them yourself (below) |

The user manual is [`manuals/ThreadGardenX-User-Manual.pdf`](manuals/ThreadGardenX-User-Manual.pdf);
Appendix A documents the `.threadgardenx` file format.

The builds are unsigned; see [RELEASING.md](docs/RELEASING.md#unsigned-app-warnings)
for the one-time Gatekeeper / SmartScreen steps, and verify downloads against
`SHA256SUMS.txt`.

## Develop

Prerequisites: Node 22+, Rust (the version in `rust-toolchain.toml` installs
automatically via rustup) and the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/).

```bash
npm ci
npm run tauri dev     # desktop app with hot reload
npm run dev           # UI only, in a browser at http://127.0.0.1:1420
npm run verify        # typecheck, lint, unit tests, clippy, cargo test
npm run e2e           # Playwright UI tests (Chromium + WebKit)
```

## Build

```bash
npm run package       # builds for this OS into ./release (+ SHA256SUMS.txt)
```

Details per OS, CI and signing: [docs/RELEASING.md](docs/RELEASING.md).

## Project docs

[Architecture](docs/ARCHITECTURE.md) · [IPC contract](docs/IPC.md) ·
[Capabilities](docs/CAPABILITIES.md) · [Expressions](docs/EXPRESSIONS.md) ·
[Threat model](docs/THREAT_MODEL.md) · [Security audit](docs/SECURITY_AUDIT.md) ·
[Dependencies](docs/DEPENDENCIES.md) · [Smoke test](docs/SMOKE_TEST.md) ·
[Development](docs/DEVELOPMENT.md)

## License

ThreadGardenX is free software: you can redistribute it and/or modify it under
the terms of the **GNU Affero General Public License, version 3**, as published
by the Free Software Foundation. See [`LICENSE`](LICENSE).

ThreadGardenX is distributed in the hope that it will be useful, but WITHOUT
ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS
FOR A PARTICULAR PURPOSE. See the GNU Affero General Public License for details.

Copyright © 2026 swijeyes and the ThreadGardenX contributors.

The app bundles open-source components under their own (AGPL-compatible)
licenses; see [`THIRD_PARTY_LICENSES.md`](THIRD_PARTY_LICENSES.md). The app
icon, clipart, sample gardens and manual artwork are part of ThreadGardenX and
are covered by the same license.
