# Threat model

## Assets

- The user's files: only files they explicitly open or save.
- The user's machine: no code execution, no network access, no file access
  beyond what the user picks.
- The user's trust in links: external URLs open only after a native prompt.
- App data: `settings.json`, `recent.json`, `recovery/` in the app data dir.

## Trust boundaries

| Component | Trust | Why |
|---|---|---|
| Rust process | **Trusted** | Owns window, menu, dialogs, file system, URL opening |
| Web view (UI) | **Semi-trusted** | Our code, but it renders untrusted stack content; assume it could be confused into sending hostile IPC |
| Stack files (`.threadgardenx`) | **Untrusted** | Downloaded, emailed or crafted by anyone |
| OS file-open arguments / events | **Untrusted** | Any program can launch us with arguments |
| Clipboard content | **Untrusted** | Pasted element data is validated like a file |

## Abuse cases and mitigations

| # | Abuse case | Mitigation |
|---|---|---|
| A1 | Malicious stack runs code (XSS, `javascript:` URLs, SVG scripts, inline HTML) | Text is rendered as React text only (no `dangerouslySetInnerHTML`, `innerHTML` banned by lint); images limited to PNG/JPEG/WebP/GIF by magic bytes, rendered via `data:` URLs from a mime whitelist; strict CSP (`script-src 'self'`) |
| A2 | Expression escapes sandbox (`constructor`, `__proto__`, globals) | Own parser/interpreter; whitelisted AST; null-prototype variable map with own-property lookup; no property access syntax |
| A3 | Denial of service via expressions or onOpen loops | Step, time, depth, length, action and navigation caps (EXPRESSIONS.md) |
| A4 | Prototype pollution via file keys | Rust rejects forbidden keys; TS pre-scans raw JSON for `__proto__`/`constructor`/`prototype` anywhere, uses strict schemas and null-prototype records; `freezePrototype: true` |
| A5 | Resource exhaustion via huge files / deep nesting / huge images | 50 MB cap checked before reading; serde recursion limit and TS depth limit (64); count caps (500 cards, 200 elements, 200 vars, 500 assets); 5 MB per image; header dimension cap 8192 px / 40 MP (decompression bombs) |
| A6 | CSS injection through style props | Colors are a theme token or `#RRGGBB` only, validated in Rust and TS |
| A7 | Web view reads/writes arbitrary files | No fs/dialog plugin permissions; commands never take paths; dialogs are shown by Rust |
| A8 | Web view opens arbitrary URLs / exfiltrates data | No network permissions (`connect-src` only IPC); `url_open` validates http(s), rejects credentials/control chars, and shows the full URL in a native confirm dialog; one prompt at a time and one link per event (no dialog flooding); navigation guard + new-window denial |
| A9 | Crafted argv / file-open event (e.g. a directory, device, symlink to `/dev/zero`, UNC path) | Only local `.threadgardenx` arguments are considered (UNC/`//` paths ignored); must be a regular file within the size cap; the same validation as any open |
| A10 | Path leakage to the UI or in errors | Display names are file stems; errors are fixed strings |
| A11 | Planted symlinks in the app data dir | Owned files are read with `symlink_metadata` and rejected if not regular files; writes are atomic renames (replace the link, never follow it) |
| A12 | Save races (save vs save-as vs open) | One file operation at a time (`file_op` mutex, try-lock → "busy") |
| A13 | Supply chain | Locked dependencies (`npm ci`, `cargo --locked`), minimal crates, `npm audit`, `cargo audit`, `cargo deny`; CI actions pinned by SHA |
| A15 | Hostile packaged garden (zip bombs, path traversal, lying sizes, disguised files) | Only `garden.json` and `media/<id>` for ids declared in the garden are read (never by path); declared and actual sizes must match; every copy is capped (`take`); limits 512 MB per media, 64 files, 2 GB per package; magic-byte check of every media file; unpacked into a staging folder and swapped in only when all checks pass; encrypted entries rejected; zip crate built without legacy codecs or encryption |
| A16 | Web view reads arbitrary files through the media protocol | `tgxmedia:` serves only ids registered in the current session (validated id pattern), from files the app copied itself; no paths; `nosniff`, `no-store` |
| A14 | Panics on hostile input | No `unwrap`/`expect` on untrusted data; property-based fuzzing of the parser, URL check and image sniffer |

## Residual risks

- WebKit/WebView2 vulnerabilities (image decoders, CSS engine) are outside our
  control; keep the OS and WebView2 updated.
- Unsigned builds trigger OS warnings and can't be verified by Gatekeeper /
  SmartScreen; publish `SHA256SUMS.txt` with releases.
- A user can still be socially engineered into confirming a malicious link;
  the dialog shows the full URL to make this harder.
