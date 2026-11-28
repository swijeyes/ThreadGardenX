# Security audit — ThreadGardenX 1.0.0

Scope: PLAN.md Phase 9a checklist, against [THREAT_MODEL.md](THREAT_MODEL.md).
Baseline: tag `pre-security-audit`. Fixes for M-1, M-2 and L-1–L-3 are in the commit tagged `v1.0.0`; L-4 and L-5 were fixed during the audit pass just before the baseline tag.
Auditor: Claude (Opus) in the main session. The plan's separate read-only
`security-reviewer` subagent pass is still available for an independent
review (see "Remaining risks").

## Summary

| Severity | Found | Fixed | Open |
|---|---|---|---|
| Critical | 0 | – | 0 |
| High | 0 | – | 0 |
| Medium | 2 | 2 | 0 |
| Low | 5 | 5 | 0 |
| Info | 4 | – | 4 (accepted) |

## Findings

### M-1 — Link-prompt flooding (Fixed)
- **Where**: `src/shared/runtime/engine.ts` (`openUrl`), `src-tauri/src/commands.rs` (`url_open`)
- **Scenario**: a hostile stack puts 50 `openUrl` actions on a button (or chains
  `onOpen` navigations). One click queued dozens of native "Open link?"
  dialogs, each blocking a worker thread; the user must dismiss them all.
- **Fix**: the runtime emits at most one `openUrl` effect per event, and Rust
  allows a single prompt at a time (`PromptGuard`, extra requests return
  `false`). **Tests**: `engine.test.ts` "emits at most one openUrl per event",
  `state.rs` `prompt_guard_is_single_flight`.

### M-2 — Unstripped release binaries with build-machine paths (Fixed)
- **Where**: release build pipeline.
- **Scenario**: `strip = true` silently failed (rustc's `rust-objcopy` could not
  load `libLLVM.dylib` on the build Mac), leaving ~26k symbol entries, and
  panic locations embedded ~288 absolute paths including the developer's home
  directory and user name.
- **Fix**: `scripts/tauri-release.mjs` remaps source paths with
  `--remap-path-prefix` and runs the Tauri CLI without a shell so the
  loader fix reaches `rust-objcopy`. **Verified**: 0 debug symbols and 0
  `/Users/` strings in both macOS binaries and the Windows EXE; arm64 binary
  shrank from 5.6 MB to 3.7 MB.

### L-1 — Dev server URL and dev CSP embedded in release (Fixed)
- **Where**: `tauri.conf.json` is compiled into the binary.
- **Fix**: release builds apply `src-tauri/tauri.release.conf.json`, which
  removes `build.devUrl` and `app.security.devCsp`. **Verified**: no `:1420`
  strings in release binaries.

### L-2 — UNC paths from command-line arguments (Fixed)
- **Where**: `files::stack_path_from_args`.
- **Scenario**: on Windows, launching the app with `\\attacker\share\x.threadgardenx`
  would make it read over SMB, leaking NTLM credentials.
- **Fix**: arguments beginning with `\\` or `//` are ignored. **Test**: `files::tests::args_parsing`.

### L-3 — Bidi control characters in display names (Fixed)
- **Where**: `files::display_name`.
- **Scenario**: a file named `invoice\u{202E}fdp.threadgardenx` displays reversed text in the title/toasts.
- **Fix**: bidi embedding/override/isolate marks are removed. **Test**: `display_name_hides_directories`.

### L-4 — IPC replies validated by schema only (Fixed)
- **Where**: `src/shared/ipc.ts`.
- **Scenario**: defense in depth — a stack returned by Rust was checked with
  the Zod schema but not the full validator (raw `__proto__` keys, duplicate
  ids, image magic bytes).
- **Fix**: `ValidatedStackSchema` runs `validateStack`. **Test**: `src/ipc.test.ts`.

### L-5 — Pasted clipboard JSON skipped the raw-key scan; no global drop guard (Fixed)
- **Where**: `src/App.tsx`.
- **Fix**: `scanRawJson` before schema parsing of pasted elements; window-level
  `dragover`/`drop` `preventDefault` (the Rust navigation guard already blocks
  `file://` navigation).

### Found during development (fixed before the baseline)
- TS validator silently dropped a `__proto__` variable key instead of rejecting
  it → added `scanRawJson` (forbidden keys anywhere, depth ≤ 64), fixture
  `proto-variable` now rejected by both suites.
- Saved documents were written `0600` and overwriting reset permissions →
  `write_document` keeps existing permissions or uses `0644`; app-private
  files stay `0600`. Test: `documents_keep_or_get_readable_permissions`.

### Info (accepted)
- **I-1** macOS builds are ad-hoc signed; the hardened runtime is only enforced
  once signed with a Developer ID (RELEASING.md covers it). Entitlements file is empty.
- **I-2** `cargo audit`: 0 vulnerabilities; 6 warnings — unmaintained `chrono`,
  `proc-macro-error`, `zbus_names`, `zvariant`, `zvariant_derive` and unsound
  `glib 0.18` (`VariantStrIter`), all transitive via Tauri/GTK; none reachable
  from stack content. Re-check when Tauri updates.
- **I-3** serde error messages may echo up to 160 printable ASCII characters
  from the file (e.g. an unknown field name). Rendered as plain text only.
- **I-4** Bundle id `com.threadgardenx.app` triggers a Tauri warning on macOS
  (ends in `.app`); kept per the plan.

## Checklist results

| Area | Result |
|---|---|
| CSP | Strict; `connect-src ipc: http://ipc.localhost` only; no `unsafe-*` in production |
| `freezePrototype`, `withGlobalTauri: false`, asset protocol off, no `dangerous*` | ✓ |
| Remote domains in capabilities | None |
| DevTools in release | Off (`devtools(cfg!(debug_assertions))`, no `devtools` feature) |
| Navigation guard / new windows | App origin only (+dev server in debug) / all denied — unit tested |
| File drag-and-drop | OS handler disabled; no paths reach the web view |
| Single instance / argv / open-file events | Treated as untrusted; same validation as Open |
| Web view plugin permissions | Only `core:event:allow-listen/unlisten` + 14 app commands |
| Command input validation | `deny_unknown_fields`, size/length/count limits, `validate_stack` |
| Paths to/from web view | Never |
| `unwrap`/`expect` on untrusted data | None outside tests |
| Errors | Fixed strings, no paths |
| Main thread blocking | All commands async; dialogs run off the main thread |
| Mutex poisoning | Recovered (`lock`), file ops serialized with try-lock |
| `unsafe` | `#![forbid(unsafe_code)]` in lib and bin |
| Size arithmetic | Checked/saturating; caps compared as `u64` |
| Symlinks | App-owned files reject symlinks; atomic rename never follows links |
| Stack file limits | 50 MB pre-read cap, depth, counts, 5 MB assets, 8192 px / 40 MP |
| Prototype pollution | Rejected in Rust and TS; null-prototype records |
| ReDoS | All regexes anchored/linear; interpolation regex bounded |
| Image validation | Magic bytes + header dimensions in Rust and TS; SVG rejected |
| Rust/TS validator agreement | 50 shared fixtures + 3 samples pass identically |
| Code execution / XSS | No `eval`/`Function`/`innerHTML`/`dangerouslySetInnerHTML`/`document.write`/dynamic `import()` (lint-enforced, grep-verified) |
| Expression sandbox | Cannot reach globals/prototypes/constructors (tests + fuzz) |
| URLs | http/https only, no credentials/control chars, native confirm with full URL |
| CSS injection | Colors are tokens or `#RRGGBB` only |
| Source maps / dev URLs in bundle | None |
| Windows CRT | No `VCRUNTIME140.dll` import (hybrid CRT) |
| `npm audit` | 0 vulnerabilities |
| `cargo deny check` | advisories ok, bans ok (no HTTP clients), licenses ok, sources ok |
| HTTP client in tree (desktop targets) | None (`cargo tree` per target) |
| UI network APIs | None (`fetch`/XHR/WebSocket/EventSource banned by lint) |
| Lockfiles | Committed; CI uses `npm ci` and `cargo --locked` |
| GitHub Actions | Pinned to commit SHAs; `contents: read` except the publish job |

## Fuzzing

- Rust `proptest` (`src-tauri/tests/fuzz.rs`): random bytes, mutated valid
  files (round-trip must re-validate), URL strings, forbidden keys, deep
  nesting (100k levels, < 2 s), 1 MB strings — 2,000 cases per property.
- TS `fast-check`: expression interpreter (token soup and arbitrary unicode,
  5,000 cases), image sniffer (3,000 cases).

## Remaining risks / sign-off

No open critical, high, medium or low findings. Not covered here: a Linux
AppImage build and runtime check (needs Linux/CI), and running the Windows EXE
on real Windows (it was cross-compiled). An independent pass with the
`security-reviewer` subagent on the diff since `pre-security-audit` is
recommended before a public release.
