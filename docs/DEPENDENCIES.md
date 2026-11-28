# Dependencies

Every dependency needs a line here. Keep the list short.

## Rust (`src-tauri/Cargo.toml`)

| Crate | Why |
|---|---|
| `tauri` 2 | App shell, window, menu, IPC |
| `tauri-build` 2 | Build script: context, capability + `AppManifest` permission generation, Windows resources |
| `tauri-plugin-dialog` | Native open/save/confirm dialogs, called from Rust only (no web view permission) |
| `tauri-plugin-single-instance` | Forward double-clicked files to the running app |
| `tauri-plugin-opener` | `open_url` function only (plugin not registered); used after URL validation and confirmation |
| `serde`, `serde_json` | Stack/settings (de)serialization with `deny_unknown_fields` |
| `base64` | Decode embedded images to check magic bytes, size and dimensions |
| `tempfile` | Atomic writes (temp file in the same directory, then rename) |
| `url` | WHATWG URL parsing for the http/https check |
| `zip` (no default features; pure-Rust deflate only) | Packaged gardens with audio/video (read and write) |
| `proptest` (dev) | Property-based fuzzing of the parser, URL check and image sniffer |

## npm (`package.json`)

| Package | Why |
|---|---|
| `react`, `react-dom` 18 | UI |
| `zustand` | Editor store |
| `zod` | Schema validation of files, IPC replies and clipboard data |
| `@tauri-apps/api` | `invoke` and event listening |
| `vite`, `@vitejs/plugin-react` | Build/dev server |
| `typescript`, `typescript-eslint`, `eslint`, `@eslint/js`, `eslint-plugin-react-hooks`, `eslint-plugin-security`, `globals` | Types and lint (incl. banned-API rules) |
| `prettier` | Formatting |
| `vitest`, `@vitest/coverage-v8`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom` | Unit tests |
| `fast-check` | Property-based fuzzing of the expression language |
| `@playwright/test` | UI tests in Chromium and WebKit |
| `@tauri-apps/cli` | `tauri dev/build/icon` |
| `autoprefixer`, `postcss` | Vendor prefixes for WebKit/Chromium |
| `@types/*` | Type definitions |

## Tooling (not shipped)

`cargo-audit`, `cargo-deny` (config: `src-tauri/deny.toml`), `cargo-xwin`
(optional, cross-compiling the Windows EXE from macOS/Linux).
