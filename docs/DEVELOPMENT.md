# Development guide

ThreadGardenX is a Tauri 2 desktop app: a Rust process (`src-tauri/`) and a
React 18 + TypeScript UI (`src/`). Start with `docs/ARCHITECTURE.md`.

## Commands

```bash
npm ci                 # install exact dependency versions
npm run tauri dev      # desktop app with hot reload
npm run dev            # UI only, in a browser at http://127.0.0.1:1420
npm run typecheck && npm run lint && npm test     # web checks
npm run e2e            # Playwright UI tests (Chromium + WebKit, invoke mocked)
npm run verify         # all of the above + clippy + cargo test
cargo check --manifest-path src-tauri/Cargo.toml  # fast Rust iteration
npm run package        # release build for this OS into ./release
npm run manual:screens && npm run manual:pdf      # regenerate the manual
node scripts/third-party-licenses.mjs             # refresh THIRD_PARTY_LICENSES.md
```

To test a release binary without bundling, build with
`cargo build --release --features tauri/custom-protocol` (or
`node scripts/tauri-release.mjs --no-bundle`). A plain `cargo build --release`
loads the dev-server URL instead of the built UI, so the window stays blank.
`TGX_MEDIA_LOG=1` logs media-protocol requests to stderr (diagnostics only).

## Project rules

- **No dynamic code.** Never use `eval`, `new Function`, `setTimeout(string)`,
  `dangerouslySetInnerHTML`, `innerHTML`/`outerHTML`/`insertAdjacentHTML`,
  `document.write` or dynamic `import()`. ESLint enforces this.
- **Rust:** no `unsafe` (`#![forbid(unsafe_code)]`), clippy clean with
  `-D warnings`, no `unwrap()`/`expect()` on untrusted data, and errors shown to
  the UI are short fixed strings without paths.
- **Permissions:** don't add Tauri permissions without updating
  `docs/CAPABILITIES.md`. The web view never sends or receives file paths.
- **No network access:** no `fetch`/XHR/WebSocket in the UI and no HTTP client
  crates (`cargo deny check` bans them).
- **Dependencies:** each new one needs a line in `docs/DEPENDENCIES.md` and an
  AGPL-compatible license.
- **File format:** schema changes go in **both** `src/shared/schema.ts` and
  `src-tauri/src/model.rs`, with fixtures in `fixtures/`
  (`scripts/gen-fixtures.py`) and an update to Appendix A of the manual.
  The app writes format version 2 (`pages`, `goToPage`) and still reads
  version 1 (`cards`, `goToCard`).
- **Colours** come only from theme tokens (`src/theme/themes.css`); text must
  keep 4.5:1 contrast (`src/theme/contrast.test.ts`). Button-style tokens are
  generated into `src/theme/button-tokens.css` by `scripts/gen-button-tokens.py`
  (which checks contrast); don't edit that CSS by hand.
- **Control heights** come from `--control-h` (Settings › Control size: 28, 34
  or 44 px). Don't hard-code button or field heights.
- **Browser baseline:** Safari 15 and Chromium. Avoid `Array.prototype.at`,
  `structuredClone`, `color-mix()` and other very new APIs (`lib` is ES2021).
- **Before every commit:** `npm run verify`. `./release` is build output; never
  commit binaries.
