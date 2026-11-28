# Architecture

ThreadGardenX is a Tauri 2 desktop app: a **trusted Rust process** owns the
window, the native menu, every file and every dialog; a **semi-trusted web
view** (React + TypeScript) renders the editor and runs stacks. The two talk
only through the 14 IPC commands in [IPC.md](IPC.md) plus two events.

```
┌────────────────────────── Rust (trusted) ───────────────────────────┐
│ lib.rs       window + navigation guard, single-instance, run loop   │
│ menu.rs      native menu → "menu" event (fixed id whitelist)        │
│ commands.rs  IPC commands; paths live only in AppState              │
│ model.rs     serde model, deny_unknown_fields, validate_stack       │
│ files.rs     capped reads, atomic writes, settings/recent/recovery  │
│ imagecheck.rs / urlcheck.rs / timeutil.rs / state.rs / error.rs     │
└──────────────▲─────────────────────────────────────┬────────────────┘
               │ invoke (JSON, validated both sides) │ events: menu, open-pending
┌──────────────┴──────────── Web view (semi-trusted) ▼────────────────┐
│ src/ipc.ts            typed invoke wrappers, Zod-validated replies  │
│ src/state/            Zustand store, undo/redo, factories           │
│ src/components/       Classic + Card Map layouts, inspector, run    │
│ src/shared/schema.ts  Zod schema (mirror of model.rs)               │
│ src/shared/runtime/   expression language + run engine (pure TS)    │
│ src/shared/graph.ts   card-link graph                               │
└─────────────────────────────────────────────────────────────────────┘
```

## Terminology

The UI, menus, messages and manuals say **Garden** (a document), **Page**
(one screen), **Play** (running a garden) and **Garden Map** (the link-graph
layout). The code and the `.threadgardenx` JSON format keep their original
identifiers (`Stack`, `cards`, `Card`, `cardMap`, `stack_open`, …) so
existing files stay compatible. Never show those identifiers to users;
validation messages are passed through `humanize_location` /
`humanizeLocation`.

## Folder layout

| Path | Contents |
|---|---|
| `src/` | React UI (`App.tsx`, `components/`, `state/`, `styles/`, `theme/`) |
| `src/shared/` | Schema, IPC contract, image sniffing, runtime + expressions (no DOM, no IPC) |
| `src-tauri/src/` | Rust: commands, model, file IO, menu, state |
| `src-tauri/capabilities/main.json` | The only capability (see CAPABILITIES.md) |
| `src-tauri/tests/` | Fixture suite and property-based fuzz tests |
| `fixtures/valid`, `fixtures/invalid` | Shared fixtures used by **both** test suites |
| `samples/` | Three example stacks |
| `e2e/` | Playwright tests (Chromium + WebKit) with mocked `invoke` |
| `scripts/` | Release collection, packaging, fixture/sample generators |

## Garden file formats

- **Format version 2** (written since this release) stores pages under `pages`
  and the page-jump action as `goToPage`; version 1 (`cards` / `goToCard`) is
  still read and upgraded on save (serde `alias` in Rust, `fromWire` /
  `toWire` in TS). The full format is documented in Appendix A of the manual.
- **Plain garden** (no audio/video): the garden as JSON.
- **Packaged garden** (has audio/video): a zip with the same `.threadgardenx`
  extension: `garden.json` (deflated) plus `media/<id>` for each media file
  (stored). Told apart by the first bytes (`PK\x03\x04`). Saving switches
  format automatically; media no element uses are left out (`pruneMedia`).
- While a document is open its media live in `<app data>/media-session/`
  (`media.rs`); opening a package unpacks into `media-staging/` and swaps it in
  only after every check passes. The folder is deleted on a clean exit and kept
  only for crash recovery.

## Key flows

- **Open**: UI calls `stack_open` → Rust asks to discard unsaved changes (native
  dialog, if the UI reported dirty state) → native file picker → size check
  *before* reading → serde parse with `deny_unknown_fields` → `validate_stack`
  → path stored in `AppState` → `{stack, displayName}` to UI → UI re-validates
  with Zod.
- **Save**: UI validates and sends the stack → Rust validates again → atomic
  write (temp file + fsync + rename) to the path in `AppState` (or a native
  save dialog) → recovery file cleared.
- **OS file open** (double-click, argv, second instance, macOS `Opened` event):
  Rust stores the path as *pending* and emits `open-pending`; the UI calls
  `stack_open_pending`, which validates like any other open.
- **Run mode**: `src/shared/runtime/engine.ts` is pure: it takes the stack and
  a run state, returns a new state plus *effects* (navigate with transition,
  open URL, error). The UI applies effects; `openUrl` goes to Rust's
  `url_open`, which validates and asks in a native dialog.
- **Undo/redo**: every edit goes through `store.apply(label, fn, key?)`, which
  records before/after snapshots (structural sharing, 100 steps, typing is
  coalesced by key). Dirty = `stack !== savedStack`.
- **Menus**: built in Rust; clicks become a `menu` event carrying one of a
  fixed list of ids. Cut/Copy/Paste are native predefined items that raise DOM
  clipboard events, which the UI uses for both text and element copy/paste.

## Changes from PLAN.md (Phase 0 objections)

1. **Extra commands.** The plan's list lacked ways to open a recent file,
   finish an OS-requested open, write/clear the recovery file and report dirty
   state. Added `stack_open_recent(id)` (opaque id, not a path),
   `stack_open_pending`, `recovery_save`, `recovery_clear`, `doc_set_state`.
2. **Dirty-state prompts are native and live in Rust.** The UI reports dirty
   state; Rust shows the "Discard changes?" dialog for New/Open/Close/Quit, so
   Cmd+Q and window close are covered too.
3. **Windows CRT.** The plan asked for `+crt-static`. tauri-build already links
   the VC++ runtime statically (hybrid CRT: static vcruntime + the OS's UCRT),
   which meets the goal (no VC++ redistributable) and is Microsoft's
   recommended setup; `+crt-static` conflicts with it. Verified: the EXE
   imports no `VCRUNTIME*.dll`.
4. **Bundle identifier.** `com.threadgardenx.app` ends in `.app`, which Tauri
   warns about on macOS. Kept as decided; consider `com.threadgardenx.editor`
   before the first public release (changing it later moves the settings dir).
5. **Card Map positions** need a field: `Card.mapPos?: {x, y}`.
6. **Text interpolation.** Text and button labels show variables with
   `{{name}}` in Run mode (plain substitution, no expressions) so counters are
   visible without extra actions.
7. **Element props** are nested (`props.style.fontSize`, …) and each element
   type has its own strict props schema.
