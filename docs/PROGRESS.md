# Progress

## Status: v1.0.0 built (2026-11-27)

All phases of PLAN.md were implemented in one session (with Opus throughout,
not the per-phase model split the plan suggests).

| Phase | Status |
|---|---|
| 0 Architecture & guardrails | Done — docs, schema (Zod + serde), IPC contract, capabilities, threat model, CLAUDE.md, 4 subagents. Plan objections in ARCHITECTURE.md |
| 1 Scaffold & shell | Done — hardened tauri.conf, CSP, navigation guard, icons from `icon/icon-macOS-Default-1024@1x.png` (1024×1024) |
| 2 Model, store, persistence | Done — all commands, atomic writes, recovery, recent, settings, file association, single instance, native menu, undo/redo |
| 3 Classic editor | Done — palette, canvas (drag/resize/nudge/inline edit/z-order/copy-paste/image import), inspector, action editor |
| 4 Run mode & actions | Done — pure runtime, transitions (reduced-motion aware), expression language with caps, `url_open` |
| 5 Card Map, View menu, Settings, themes | Done — graph with draggable nodes and clickable edges, 4 themes, contrast test |
| 6 Packaging & release | Done for macOS (both DMGs) and Windows (cross-compiled EXE); Linux AppImage via CI only |
| 7 Polish & breadth | Done — coverage, Playwright (Chromium + WebKit), samples, README, user guide, smoke test |
| 8 Pre-audit freeze | Done — tag `pre-security-audit` |
| 9 Security audit & hardening | Done — see SECURITY_AUDIT.md; tag `v1.0.0` |

## Check results (final)

| Check | Result |
|---|---|
| `npm run typecheck` | ✓ |
| `npm run lint` (incl. eslint-plugin-security, banned APIs) | ✓ 0 warnings |
| `npm test` (Vitest) | ✓ 178 tests; `src/shared` coverage 95.8 % statements / 98.3 % lines |
| `npm run e2e` (Playwright) | ✓ 5 tests × Chromium + WebKit |
| `cargo clippy --all-targets -D warnings` | ✓ |
| `cargo test` | ✓ 28 tests (unit, shared fixtures, samples, proptest fuzz) |
| `npm run build` | ✓ 315 kB JS / 15 kB CSS, no source maps |
| `npm audit` | 0 vulnerabilities |
| `cargo audit` | 0 vulnerabilities, 6 warnings (transitive, see audit I-2) |
| `cargo deny check` | advisories, bans, licenses, sources ok |

## Artifacts (`./release`)

| File | Size | How it was verified |
|---|---|---|
| `ThreadGardenX-1.0.0-mac-arm64.dmg` | 5.0 MB | Launched from the DMG on macOS (Apple Silicon): icon, file association, open via Launch Services, save via native panel, menu → UI → IPC, discard prompt on quit, hostile file rejected |
| `ThreadGardenX-1.0.0-mac-x64.dmg` | – | Not rebuilt after the Garden/Page rename (only Apple Silicon was requested); `npm run package:mac` builds both |
| `ThreadGardenX-1.0.0-win-x64-portable.exe` | 3.6 MB | Cross-compiled with cargo-xwin; imports checked (no VC++ runtime DLL). **Not yet run on Windows** |
| `ThreadGardenX-1.0.0-linux-x86_64.AppImage` | – | **Not built locally** (needs Linux); produced by `.github/workflows/release.yml` |
| `SHA256SUMS.txt` | – | `shasum -a 256 -c` OK |

## To do / notes

- Run `docs/SMOKE_TEST.md` on Windows (WebView2) and Linux (WebKitGTK), and on an Intel Mac.
- Push to GitHub and tag to let CI build the AppImage (and a native Windows EXE).
- WebKit vs WebView2 layout: Playwright runs the UI in both WebKit and
  Chromium; no differences found so far. Re-check on real WebView2.
- Local toolchain quirk: on this Mac, rustc's `rust-objcopy` cannot find
  `libLLVM.dylib`; `scripts/tauri-release.mjs` works around it. Reinstalling
  the toolchain (`rustup toolchain install 1.99.1 --force`) may fix it properly.
- Consider changing the bundle id away from `.app` before the first public release.

## Update — 2026-11-28: clipart, video and audio

- **Clipart**: 25 original 90s-style pieces (`clipart/svg`, rendered to `src/clipart/png` at 2x for 64/128/180 px). Picker in the tools and Garden menu.
- **Video and audio**: QuickTime, MP4/M4A, MP3, AAC, WAV, WebM, Ogg; magic-byte detection in Rust; streamed to the web view via the `tgxmedia:` protocol with HTTP ranges; Play / pause media action; gardens with media save as a zip package (same extension), others stay JSON.
- **Verified in the packaged macOS app** (accessibility-driven, no keystrokes): opening a 20 MB package, real-time video playback in Play mode (~0.5 MB/s requested, matching the bitrate), saving back to the package (media byte-identical), session folder removed on quit.
- **Not yet verified**: playback on Windows (WebView2) and Linux (WebKitGTK), and WebM/Ogg on macOS 12–13.
- Manual (20 pages) has framed screenshots incl. media; `npm run manual:screens` / `npm run manual:pdf` regenerate it.

## Update — 2026-11-28 (later): threads, format version 2, new icon, manual
- **Threads**: connections between pages are called threads in the manual and the app (Garden Map labels and hint, Settings).
- **File format version 2**: `pages` / `goToPage` (was `cards` / `goToCard`). Version 1 still opens and is upgraded on save; a file with both spellings is rejected. Samples are version 2. Verified in the packaged app.
- **Icon**: “Meadow” (name removed from the artwork, including the tiny title-bar text). Master: `icon/icon-meadow-1024.png`; all sizes regenerated.
- **Manual** (25 pages): Seed Packet cover with the flower-wreath icon (`manuals/cover.tex`), threads wording, Appendix A on the file format; its example is the tested fixture `fixtures/valid/appendix-example.threadgardenx`.
