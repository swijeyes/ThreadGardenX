# IPC contract

Source of truth: `src/shared/ipc.ts` (TypeScript + Zod) and
`src-tauri/src/commands.rs` (Rust). Every command is individually allowed in
`src-tauri/capabilities/main.json` via the permissions generated from the
`AppManifest` in `src-tauri/build.rs`.

**Rules**

- The web view never supplies a file path and never receives one. Paths come
  from native dialogs or OS file-open events and are held in `AppState`.
- Arguments are deserialized with `deny_unknown_fields` and fully validated.
- Every command returns `Result<T, String>`; the error string is short and
  safe (no paths, no OS error text). The UI validates every reply with Zod.
- File operations are serialized; a second one while one is running fails
  with "Another file operation is in progress."

| Command | Args | Returns | Notes |
|---|---|---|---|
| `stack_new` | – | `OpenedStack \| null` | Confirms discard if dirty; clears the current path |
| `stack_open` | – | `OpenedStack \| null` | Native open dialog (`.threadgardenx`); size cap checked before reading |
| `stack_open_recent` | `{ id: "r0".."r9" }` | `OpenedStack \| null` | Opaque id from `recent_list` |
| `stack_open_pending` | – | `OpenedStack \| null` | Consumes a file the OS asked to open |
| `stack_save` | `{ stack }` | `SavedInfo \| null` | Saves to the current path, or asks for one |
| `stack_save_as` | `{ stack }` | `SavedInfo \| null` | Always asks; appends `.threadgardenx` |
| `recent_list` | – | `RecentEntry[]` (≤10) | `{id, displayName}` only |
| `recovery_check` | – | `RecoveryInfo \| null` | Validated autosave, if any |
| `recovery_save` | `{ stack }` | `null` | UI autosaves every 30 s while dirty |
| `recovery_clear` | – | `null` | Also done by Rust after a successful save |
| `settings_get` | – | `Settings \| null` | `null` on first run |
| `settings_set` | `{ settings }` | `Settings` | Also updates View > Layout checkmarks |
| `url_open` | `{ url }` | `boolean` | http/https only, no credentials; native confirm dialog shows the full URL |
| `doc_set_state` | `{ args: { dirty } }` | `null` | Drives title bullet and discard prompts |
| `media_import` | – | `ImportedMedia \| null` | Native open dialog (video/audio); Rust sniffs the bytes and copies the file into the session media folder |
| `media_import_bytes` | raw body + header `x-tgx-name` (URL-encoded) | `ImportedMedia` | Media dropped onto a page (≤ 200 MB); same checks |

`ImportedMedia = {id, mime, kind: audio|video, name, size}` (no path).

Media bytes are never sent as JSON: the web view plays them from the
`tgxmedia:` protocol (`tgxmedia://localhost/<id>`, Windows
`http://tgxmedia.localhost/<id>`), which Rust serves only for ids registered
in the current session, with HTTP range support.

Types: `OpenedStack = {stack: Stack, displayName}`, `SavedInfo = {displayName}`,
`RecentEntry = {id, displayName}`, `RecoveryInfo = {stack, displayName, savedAt}`,
`Settings = {theme: light|dracula|midnight|dusk, layout: classic|cardMap, buttonStyle: native|gel|glass, controlSize: compact|roomy|touch}`
(the last two default to `native` / `compact` when missing, so 1.0.0 settings files still load).
`displayName` is a file stem (never a directory).

**Events (Rust → main window)**

| Event | Payload | Meaning |
|---|---|---|
| `menu` | one of the ids in `MenuCommandSchema` | A native menu item was chosen |
| `open-pending` | none | The OS asked to open a file; call `stack_open_pending` |
